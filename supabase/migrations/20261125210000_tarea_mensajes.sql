-- =====================================================================
-- Mensajería en Tareas (25/11, plan: docs/PLAN_MENSAJERIA.md, Fase 2)
-- Qué hace:
--   1. "tarea_mensajes": el chat de cada tarea. Escriben y leen el asignado
--      activo y cualquier admin (los mismos que ya ven la tarea). Los
--      mensajes no se editan ni se borran: un disparador lo frena, venga de
--      donde venga (también el panel de Supabase).
--   2. Cuatro columnas nuevas en "tareas" para la lista y el "visto":
--      ultimo_mensaje_en, ultimo_mensaje_de ('asignado' o 'admin'),
--      visto_por_asignado_en y visto_por_admin_en.
--   3. enviar_mensaje_tarea y marcar_tarea_leida: las únicas puertas de
--      escritura. Nadie escribe directo en las tablas.
--   4. El freno de 30 mensajes por hora pasa a contar las dos tablas
--      (reporte_mensajes y tarea_mensajes): es un límite por persona.
--   5. "Timbre" de Realtime: cada mensaje avisa, SIN el texto, al canal
--      del asignado (u:<id>) y al de los admins (admins) con {tipo, id}.
--      Usa private.tocar_timbre (Fase 1): si el aviso falla, el mensaje se
--      guarda igual. Las políticas de realtime.messages ya existen.
--
-- Publicación: va ANTES que el código nuevo. Solo agrega cosas (y ensancha
-- el freno), así que el código viejo sigue funcionando.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Mensajes de una tarea
-- ---------------------------------------------------------------------
create table public.tarea_mensajes (
  id            bigint generated always as identity primary key,
  -- "on delete restrict" (como tarea_eventos): una tarea con conversación no
  -- se borra. Las tareas se anulan, no se borran.
  tarea_id      bigint not null references public.tareas (id) on delete restrict,
  -- "on delete restrict" (como tarea_eventos.autor_id): a quien escribió no se
  -- lo puede borrar, solo desactivar. "set null" no sirve: el borrado haría un
  -- UPDATE y el disparador de inmutabilidad lo frenaría igual.
  autor_id      uuid references public.perfiles (id) on delete restrict,
  -- "Foto" del nombre al momento de escribir: el empleado no puede leer el perfil de otro.
  autor_nombre  text,
  -- true = lo escribió un admin que NO es el asignado. Decide de qué lado va la burbuja.
  de_admin      boolean not null,
  -- Texto plano. Al menos un carácter que no sea espacio.
  texto         text not null check (char_length(texto) between 1 and 2000 and texto ~ '\S'),
  creado_en     timestamptz not null default now()
);
create index tarea_mensajes_tarea_idx on public.tarea_mensajes (tarea_id, creado_en);

comment on table public.tarea_mensajes is
  'Chat de cada tarea (texto plano, sin adjuntos). Solo se agregan filas, por enviar_mensaje_tarea; nadie edita ni borra.';
comment on column public.tarea_mensajes.de_admin is
  'true si lo escribió un admin que no es el asignado de la tarea.';
comment on column public.tarea_mensajes.autor_nombre is
  'Nombre de quien escribió, tal como estaba al escribir.';

alter table public.tarea_mensajes enable row level security;
-- Nadie escribe directo: todo entra por enviar_mensaje_tarea.
revoke all on public.tarea_mensajes from anon, authenticated;
grant select on public.tarea_mensajes to authenticated;

create policy "tarea_mensajes: los de mis tareas (activo) o admin" on public.tarea_mensajes
  for select to authenticated
  using (
    (select private.es_admin())
    or ((select private.es_activo()) and private.es_mi_tarea(tarea_id))
  );
comment on policy "tarea_mensajes: los de mis tareas (activo) o admin" on public.tarea_mensajes is
  'Lee el asignado activo y cualquier admin activo: los mismos que ven la tarea. Sin políticas de insert, update ni delete.';

-- Un mensaje no se edita ni se borra. Frena también al panel de Supabase.
create or replace function private.tarea_mensaje_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'mensaje_no_se_modifica';
end;
$$;
revoke execute on function private.tarea_mensaje_inmutable() from public, anon, authenticated;
comment on function private.tarea_mensaje_inmutable() is
  'Frena cualquier update, delete o truncate de tarea_mensajes (los mensajes quedan como se escribieron).';

create trigger tarea_mensajes_no_se_editan
  before update or delete on public.tarea_mensajes
  for each row execute function private.tarea_mensaje_inmutable();
create trigger tarea_mensajes_no_se_vacian
  before truncate on public.tarea_mensajes
  for each statement execute function private.tarea_mensaje_inmutable();

-- ---------------------------------------------------------------------
-- 2) Columnas nuevas en tareas (se leen con el mismo permiso de siempre;
-- sin grant de escritura: solo las mueven las funciones de abajo)
-- ---------------------------------------------------------------------
alter table public.tareas
  add column ultimo_mensaje_en     timestamptz,
  add column ultimo_mensaje_de     text check (ultimo_mensaje_de in ('asignado', 'admin')),
  add column visto_por_asignado_en timestamptz,
  add column visto_por_admin_en    timestamptz;

comment on column public.tareas.ultimo_mensaje_en is
  'Cuándo se escribió el último mensaje del chat (null si no hay). Lo pone enviar_mensaje_tarea.';
comment on column public.tareas.ultimo_mensaje_de is
  'De quién fue el último mensaje: asignado o admin (un admin que no es el asignado). Null si no hay mensajes.';
comment on column public.tareas.visto_por_asignado_en is
  'Cuándo leyó el chat el asignado por última vez. Lo pone marcar_tarea_leida.';
comment on column public.tareas.visto_por_admin_en is
  'Cuándo leyó el chat un admin que no es el asignado (hay un solo "visto" del lado admin). Lo pone marcar_tarea_leida.';

-- ---------------------------------------------------------------------
-- 3) Freno contra el abuso: 30 mensajes por hora por persona, sumando
-- consultas y tareas. Mantiene su comportamiento para las consultas.
-- ---------------------------------------------------------------------
create or replace function private.frenar_mensajes(p_uid uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (
    (select count(*) from public.reporte_mensajes m
      where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour')
    + (select count(*) from public.tarea_mensajes m
      where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour')
  ) >= 30 then
    raise exception 'demasiados_mensajes';
  end if;
end;
$$;
revoke execute on function private.frenar_mensajes(uuid) from public, anon, authenticated;
comment on function private.frenar_mensajes(uuid) is
  'Corta con demasiados_mensajes si la persona ya escribió 30 mensajes en la última hora, sumando reporte_mensajes y tarea_mensajes.';

-- ---------------------------------------------------------------------
-- 4) enviar_mensaje_tarea
--   - escribe el asignado activo o cualquier admin; a cualquier otro le da
--     el mismo error que si la tarea no existiera;
--   - en una tarea anulada no se escribe (en una completada sí);
--   - de_admin: admin que NO es el asignado (el admin asignado cuenta como asignado).
-- Devuelve el id del mensaje.
-- ---------------------------------------------------------------------
create or replace function public.enviar_mensaje_tarea(p_tarea_id bigint, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_texto    text := private.limpiar_texto(p_texto);
  v_es_admin boolean;
  v_asignado uuid;
  v_estado   text;
  v_es_mia   boolean;
  v_de_admin boolean;
  v_nombre   text;
  v_id       bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  -- "for update" bloquea la fila: dos mensajes juntos se procesan uno
  -- después del otro y "último mensaje" queda siempre bien.
  select t.asignado_id, t.estado into v_asignado, v_estado
    from public.tareas t
   where t.id = p_tarea_id
     for update;

  v_es_mia := found and v_asignado = v_uid;
  if not found or not (v_es_mia or v_es_admin) then
    raise exception 'tarea_no_encontrada';
  end if;
  if v_estado = 'anulada' then
    raise exception 'tarea_anulada';
  end if;

  if char_length(v_texto) < 1 then
    raise exception 'texto_vacio';
  end if;
  if char_length(v_texto) > 2000 then
    raise exception 'texto_largo';
  end if;
  perform private.frenar_mensajes(v_uid);

  v_de_admin := v_es_admin and not v_es_mia;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  insert into public.tarea_mensajes (tarea_id, autor_id, autor_nombre, de_admin, texto)
  values (p_tarea_id, v_uid, v_nombre, v_de_admin, v_texto)
  returning id into v_id;

  -- No toca actualizado_en: el chat no cambia el estado ni el plazo.
  update public.tareas t
     set ultimo_mensaje_en = now(),
         ultimo_mensaje_de = case when v_de_admin then 'admin' else 'asignado' end
   where t.id = p_tarea_id;

  return v_id;
end;
$$;
revoke execute on function public.enviar_mensaje_tarea(bigint, text) from public, anon;
grant execute on function public.enviar_mensaje_tarea(bigint, text) to authenticated;
comment on function public.enviar_mensaje_tarea(bigint, text) is
  'Escribe en el chat de una tarea (asignado activo o admin). Limpia y valida el texto (1 a 2000), frena a los 30 por hora, no escribe en anuladas y actualiza ultimo_mensaje_*. Devuelve el id del mensaje.';

-- ---------------------------------------------------------------------
-- 5) marcar_tarea_leida: cada lado marca lo suyo.
--   - el asignado (también un admin en su propia tarea) → visto_por_asignado_en;
--   - un admin que no es el asignado → visto_por_admin_en;
--   - cualquier otro: tarea_no_encontrada.
-- No cambia el estado, así que no toca actualizado_en.
-- ---------------------------------------------------------------------
create or replace function public.marcar_tarea_leida(p_tarea_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_asignado uuid;
  v_es_mia   boolean;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select t.asignado_id into v_asignado from public.tareas t where t.id = p_tarea_id;
  v_es_mia := found and v_asignado = v_uid;
  if not found or not (v_es_mia or (select private.es_admin())) then
    raise exception 'tarea_no_encontrada';
  end if;

  update public.tareas t
     set visto_por_asignado_en = case when v_es_mia then now() else t.visto_por_asignado_en end,
         visto_por_admin_en    = case when v_es_mia then t.visto_por_admin_en else now() end
   where t.id = p_tarea_id;
end;
$$;
revoke execute on function public.marcar_tarea_leida(bigint) from public, anon;
grant execute on function public.marcar_tarea_leida(bigint) to authenticated;
comment on function public.marcar_tarea_leida(bigint) is
  'El asignado marca visto_por_asignado_en; un admin que no es el asignado marca visto_por_admin_en. Cualquier otro: tarea_no_encontrada.';

-- ---------------------------------------------------------------------
-- 6) Timbre: mensaje nuevo → aviso al asignado y a los admins
-- ---------------------------------------------------------------------
create or replace function private.al_crear_mensaje_tarea()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asignado uuid;
begin
  select t.asignado_id into v_asignado from public.tareas t where t.id = new.tarea_id;
  if v_asignado is not null then
    perform private.tocar_timbre('u:' || v_asignado::text, 'tarea', new.tarea_id);
  end if;
  perform private.tocar_timbre('admins', 'tarea', new.tarea_id);
  return null;
end;
$$;
revoke execute on function private.al_crear_mensaje_tarea() from public, anon, authenticated;
comment on function private.al_crear_mensaje_tarea() is
  'Después de cada mensaje de una tarea: manda el aviso de Realtime (solo tipo e id) al asignado y a los admins. Si el aviso falla, el mensaje se guarda igual.';

create trigger al_crear_mensaje_tarea
  after insert on public.tarea_mensajes
  for each row execute function private.al_crear_mensaje_tarea();
