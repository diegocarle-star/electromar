-- =====================================================================
-- Módulo de Horas extra (16/12, plan: docs/PLAN_HORAS_EXTRA.md, Fase 1)
-- Qué hace:
--   1. Tablas nuevas (con RLS activo, sin escritura directa desde el cliente):
--      - public.horas_extra: pedidos anticipados o retroactivos, resolución
--        de admins (nunca propia), rendición de lo realizado y estado de chat.
--      - public.hora_extra_eventos: historial append-only inmutable.
--      - public.hora_extra_mensajes: chat de devoluciones inmutable.
--   2. Extiende adjuntos de chat (bucket privado "chats" + mensaje_adjuntos)
--      para soportar el tipo 'hora_extra', el freno de 30 mensajes/hora y la
--      tabla avisos_leidos con el prefijo 'hora-extra:'.
--   3. Desactiva la tarjeta vieja del Google Form (herramientas.slug =
--      'horas-extra').
--   4. RPC públicas (security definer, search_path vacío) para todo el ciclo:
--      crear_hora_extra, resolver_hora_extra, rendir_hora_extra,
--      reabrir_rendicion_hora_extra, cancelar_hora_extra, anular_hora_extra,
--      enviar_mensaje_hora_extra, marcar_hora_extra_leida y suscripciones_admins.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tabla principal: horas_extra
-- ---------------------------------------------------------------------
create table public.horas_extra (
  id                    bigint generated always as identity primary key,
  perfil_id             uuid not null references public.perfiles (id) on delete restrict,
  -- "Foto" del nombre al crear el pedido: un usuario común no lee perfiles ajenos.
  autor_nombre          text,
  fecha                 date not null,
  hora_desde            time without time zone not null,
  hora_hasta            time without time zone not null,
  cruza_medianoche      boolean not null default false,
  inicio_en             timestamptz not null,
  fin_en                timestamptz not null,
  -- Mínimo 15 minutos, máximo 16 horas por pedido.
  duracion_min          integer not null check (duracion_min between 15 and 960),
  tarea                 text not null check (char_length(tarea) between 3 and 500 and tarea ~ '\S'),
  solicitado_por        text check (solicitado_por is null or (char_length(solicitado_por) between 1 and 120 and solicitado_por !~ '[\r\n]')),
  observaciones         text check (observaciones is null or char_length(observaciones) between 1 and 1000),
  estado                text not null default 'pendiente'
                        check (estado in ('pendiente', 'aprobada', 'rechazada', 'rendida', 'cancelada', 'anulada')),
  retroactiva           boolean not null default false,
  resuelto_por          uuid references public.perfiles (id) on delete restrict,
  resuelto_por_nombre   text,
  resuelto_en           timestamptz,
  motivo_resolucion     text check (motivo_resolucion is null or char_length(motivo_resolucion) between 1 and 500),
  rendicion_texto       text check (rendicion_texto is null or (char_length(rendicion_texto) between 5 and 2000 and rendicion_texto ~ '\S')),
  rendida_en            timestamptz,
  anulada_por           uuid references public.perfiles (id) on delete restrict,
  anulada_por_nombre    text,
  anulada_en            timestamptz,
  motivo_anulacion      text check (motivo_anulacion is null or char_length(motivo_anulacion) between 1 and 500),
  ultimo_mensaje_en     timestamptz,
  ultimo_mensaje_de     text check (ultimo_mensaje_de in ('usuario', 'admin')),
  visto_por_usuario_en  timestamptz,
  visto_por_admin_en    timestamptz,
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  check (fin_en > inicio_en),
  check (estado <> 'rechazada' or (resuelto_en is not null and motivo_resolucion is not null)),
  check (estado <> 'aprobada' or resuelto_en is not null),
  check (estado <> 'rendida' or (resuelto_en is not null and rendicion_texto is not null and rendida_en is not null)),
  check ((estado = 'anulada') = (anulada_en is not null and motivo_anulacion is not null))
);

create index horas_extra_perfil_idx on public.horas_extra (perfil_id, estado, fecha desc);
create index horas_extra_estado_idx on public.horas_extra (estado, fecha desc);
create index horas_extra_fecha_idx on public.horas_extra (fecha desc);
create index horas_extra_rango_activo_idx
  on public.horas_extra (perfil_id, inicio_en, fin_en)
  where estado in ('pendiente', 'aprobada', 'rendida');
create index horas_extra_resuelto_por_idx on public.horas_extra (resuelto_por);
create index horas_extra_anulada_por_idx on public.horas_extra (anulada_por);

comment on table public.horas_extra is
  'Pedidos de horas extra por usuario. Toda escritura pasa por las RPC; nadie escribe directo.';

alter table public.horas_extra enable row level security;
revoke all on public.horas_extra from public, anon, authenticated;
grant select on public.horas_extra to authenticated;

create policy "horas_extra: propios (activo) o admin" on public.horas_extra
  for select to authenticated
  using (
    (perfil_id = (select auth.uid()) and (select private.es_activo()))
    or (select private.es_admin())
  );

-- ---------------------------------------------------------------------
-- 2) Helper de pertenencia para RLS y chat
-- ---------------------------------------------------------------------
create or replace function private.es_mi_hora_extra(p_hora_extra_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.horas_extra h
     where h.id = p_hora_extra_id
       and h.perfil_id = (select auth.uid())
  );
$$;
revoke execute on function private.es_mi_hora_extra(bigint) from public, anon;
grant execute on function private.es_mi_hora_extra(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 3) Historial append-only: hora_extra_eventos
-- ---------------------------------------------------------------------
create table public.hora_extra_eventos (
  id             bigint generated always as identity primary key,
  hora_extra_id  bigint not null references public.horas_extra (id) on delete restrict,
  tipo           text not null
                 check (tipo in ('creada', 'aprobada', 'rechazada', 'rendida', 'rendicion_reabierta', 'cancelada', 'anulada')),
  motivo         text check (motivo is null or char_length(motivo) between 1 and 2000),
  autor_id       uuid references public.perfiles (id) on delete restrict,
  autor_nombre   text,
  creado_en      timestamptz not null default now(),
  check (tipo not in ('rechazada', 'rendicion_reabierta', 'anulada') or motivo is not null)
);

create index hora_extra_eventos_he_idx on public.hora_extra_eventos (hora_extra_id, creado_en);
create index hora_extra_eventos_autor_idx on public.hora_extra_eventos (autor_id);

comment on table public.hora_extra_eventos is
  'Historial inmutable de cada pedido de horas extra. Solo lo escriben las RPC.';

create or replace function private.hora_extra_evento_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.hora_extra_evento_inmutable() from public, anon, authenticated;

create trigger hora_extra_eventos_no_se_editan
  before update or delete on public.hora_extra_eventos
  for each row execute function private.hora_extra_evento_inmutable();
create trigger hora_extra_eventos_no_se_vacian
  before truncate on public.hora_extra_eventos
  for each statement execute function private.hora_extra_evento_inmutable();

alter table public.hora_extra_eventos enable row level security;
revoke all on public.hora_extra_eventos from public, anon, authenticated;
grant select on public.hora_extra_eventos to authenticated;

create policy "hora_extra_eventos: los propios (activo) o admin" on public.hora_extra_eventos
  for select to authenticated
  using (
    (select private.es_admin())
    or ((select private.es_activo()) and private.es_mi_hora_extra(hora_extra_id))
  );

create or replace function private.anotar_evento_hora_extra(
  p_hora_extra_id bigint,
  p_tipo text,
  p_motivo text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.hora_extra_eventos (hora_extra_id, tipo, motivo, autor_id, autor_nombre)
  select p_hora_extra_id, p_tipo, p_motivo, p.id, coalesce(p.nombre, p.usuario)
    from (select (select auth.uid()) as uid) yo
    left join public.perfiles p on p.id = yo.uid;
$$;
revoke execute on function private.anotar_evento_hora_extra(bigint, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) Chat de devoluciones: hora_extra_mensajes (inmutable + timbre)
-- ---------------------------------------------------------------------
create table public.hora_extra_mensajes (
  id             bigint generated always as identity primary key,
  hora_extra_id  bigint not null references public.horas_extra (id) on delete restrict,
  autor_id       uuid references public.perfiles (id) on delete restrict,
  autor_nombre   text,
  de_admin       boolean not null,
  texto          text not null check (char_length(texto) between 1 and 2000 and texto ~ '\S'),
  creado_en      timestamptz not null default now()
);

create index hora_extra_mensajes_he_idx on public.hora_extra_mensajes (hora_extra_id, creado_en);
create index hora_extra_mensajes_autor_idx on public.hora_extra_mensajes (autor_id);

comment on table public.hora_extra_mensajes is
  'Chat de cada pedido de horas extra. Inmutable; solo se inserta vía enviar_mensaje_hora_extra.';

create or replace function private.hora_extra_mensaje_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'mensaje_no_se_modifica';
end;
$$;
revoke execute on function private.hora_extra_mensaje_inmutable() from public, anon, authenticated;

create trigger hora_extra_mensajes_no_se_editan
  before update or delete on public.hora_extra_mensajes
  for each row execute function private.hora_extra_mensaje_inmutable();
create trigger hora_extra_mensajes_no_se_vacian
  before truncate on public.hora_extra_mensajes
  for each statement execute function private.hora_extra_mensaje_inmutable();

alter table public.hora_extra_mensajes enable row level security;
revoke all on public.hora_extra_mensajes from public, anon, authenticated;
grant select on public.hora_extra_mensajes to authenticated;

create policy "hora_extra_mensajes: los propios (activo) o admin" on public.hora_extra_mensajes
  for select to authenticated
  using (
    (select private.es_admin())
    or ((select private.es_activo()) and private.es_mi_hora_extra(hora_extra_id))
  );

create or replace function private.al_crear_mensaje_hora_extra()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dueno uuid;
begin
  select h.perfil_id into v_dueno from public.horas_extra h where h.id = new.hora_extra_id;
  if v_dueno is not null then
    perform private.tocar_timbre('u:' || v_dueno::text, 'hora_extra', new.hora_extra_id);
  end if;
  perform private.tocar_timbre('admins', 'hora_extra', new.hora_extra_id);
  return null;
end;
$$;
revoke execute on function private.al_crear_mensaje_hora_extra() from public, anon, authenticated;

create trigger al_crear_mensaje_hora_extra
  after insert on public.hora_extra_mensajes
  for each row execute function private.al_crear_mensaje_hora_extra();

-- Actualizar freno anti-abuso (30 mensajes/hora sumando consultas, tareas y horas extra)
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
    + (select count(*) from public.hora_extra_mensajes m
      where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour')
  ) >= 30 then
    raise exception 'demasiados_mensajes';
  end if;
end;
$$;
revoke execute on function private.frenar_mensajes(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5) Extender adjuntos de chat, avisos_leidos y desactivar tarjeta vieja
-- ---------------------------------------------------------------------
alter table public.mensaje_adjuntos
  drop constraint if exists mensaje_adjuntos_tipo_check;
alter table public.mensaje_adjuntos
  add constraint mensaje_adjuntos_tipo_check
  check (tipo in ('consulta', 'tarea', 'hora_extra'));

create or replace function private.puede_ver_chat(p_tipo text, p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.es_activo()), false)
     and (
          coalesce((select private.es_admin()), false)
       or (p_tipo = 'tarea' and private.es_mi_tarea(p_id))
       or (p_tipo = 'consulta' and private.es_mi_consulta(p_id))
       or (p_tipo = 'hora_extra' and private.es_mi_hora_extra(p_id))
     );
$$;
revoke execute on function private.puede_ver_chat(text, bigint) from public, anon;
grant execute on function private.puede_ver_chat(text, bigint) to authenticated;

create or replace function private.puede_ver_ruta_chat(p_ruta text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m text[] := regexp_match(
    coalesce(p_ruta, ''),
    '^(consulta|tarea|hora_extra)/([0-9]{1,18})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
begin
  if v_m is null then
    return false;
  end if;
  return private.puede_ver_chat(v_m[1], v_m[2]::bigint);
end;
$$;
revoke execute on function private.puede_ver_ruta_chat(text) from public, anon;
grant execute on function private.puede_ver_ruta_chat(text) to authenticated;

create or replace function private.validar_adjunto(
  p_tipo text,
  p_chat_id bigint,
  p_ruta text,
  p_nombre text,
  p_mime text,
  out nombre text,
  out bytes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m        text[];
  v_ext      text;
  v_tam      bigint;
  v_obj_mime text;
begin
  v_m := regexp_match(
    coalesce(p_ruta, ''),
    '^(consulta|tarea|hora_extra)/([0-9]{1,18})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
  if v_m is null or v_m[1] <> p_tipo or v_m[2]::bigint <> p_chat_id then
    raise exception 'adjunto_invalido';
  end if;
  v_ext := v_m[3];
  if p_mime is null or not ((p_mime, v_ext) in (
       ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
    raise exception 'adjunto_invalido';
  end if;
  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
    into v_tam, v_obj_mime
    from storage.objects o
   where o.bucket_id = 'chats'
     and o.name = p_ruta
     and coalesce(o.owner_id, o.owner::text) = (select auth.uid())::text;
  if not found then
    raise exception 'adjunto_no_encontrado';
  end if;
  if exists (select 1 from public.mensaje_adjuntos a where a.ruta = p_ruta) then
    raise exception 'adjunto_usado';
  end if;
  if v_tam is null or v_tam < 1 or v_tam > 4194304 then
    raise exception 'adjunto_grande';
  end if;
  if v_obj_mime is not null and v_obj_mime <> p_mime then
    raise exception 'adjunto_invalido';
  end if;

  nombre := left(btrim(regexp_replace(coalesce(p_nombre, ''), '[[:cntrl:]/\\]', '', 'g')), 120);
  if nombre = '' then
    nombre := 'archivo.' || v_ext;
  end if;
  bytes := v_tam;
end;
$$;
revoke execute on function private.validar_adjunto(text, bigint, text, text, text) from public, anon, authenticated;

alter table public.avisos_leidos
  drop constraint if exists avisos_leidos_clave_check;
alter table public.avisos_leidos
  add constraint avisos_leidos_clave_check
  check (
    char_length(clave) between 1 and 200
    and clave !~ '[\r\n]'
    and clave ~ '^(tarea|efemeride|cumple|cumple-propio|hora-extra):'
  );

update public.herramientas
   set activa = false,
       destino = null
 where slug = 'horas-extra';

-- ---------------------------------------------------------------------
-- 6) RPC públicas de Horas extra
-- ---------------------------------------------------------------------
create or replace function public.crear_hora_extra(
  p_fecha date,
  p_hora_desde time without time zone,
  p_hora_hasta time without time zone,
  p_tarea text,
  p_solicitado_por text default null,
  p_observaciones text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_hoy        date;
  v_cruza      boolean;
  v_inicio     timestamptz;
  v_fin        timestamptz;
  v_duracion   integer;
  v_tarea      text;
  v_solicitado text;
  v_obs        text;
  v_nombre     text;
  v_id         bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if p_fecha is null or p_hora_desde is null or p_hora_hasta is null then
    raise exception 'datos_invalidos';
  end if;

  v_hoy := private.hoy_ar();
  if p_fecha < v_hoy - 365 or p_fecha > v_hoy + 180 then
    raise exception 'fecha_fuera_de_rango';
  end if;

  v_cruza := (p_hora_hasta <= p_hora_desde);
  v_inicio := private.hora_ar(p_fecha + p_hora_desde);
  v_fin := private.hora_ar((case when v_cruza then p_fecha + 1 else p_fecha end) + p_hora_hasta);
  v_duracion := round(extract(epoch from (v_fin - v_inicio)) / 60.0)::integer;
  if v_duracion < 15 or v_duracion > 960 then
    raise exception 'duracion_invalida';
  end if;

  v_tarea := private.limpiar_texto(p_tarea);
  if char_length(v_tarea) < 3 or char_length(v_tarea) > 500 or v_tarea !~ '\S' then
    raise exception 'tarea_invalida';
  end if;

  v_solicitado := nullif(private.limpiar_texto(p_solicitado_por), '');
  if v_solicitado is not null and (char_length(v_solicitado) > 120 or v_solicitado ~ '[\r\n]') then
    raise exception 'solicitado_invalido';
  end if;

  v_obs := nullif(private.limpiar_texto(p_observaciones), '');
  if v_obs is not null and char_length(v_obs) > 1000 then
    raise exception 'observaciones_largas';
  end if;

  perform pg_advisory_xact_lock(hashtext('horas_extra:' || v_uid::text));

  if exists (
    select 1
      from public.horas_extra h
     where h.perfil_id = v_uid
       and h.estado in ('pendiente', 'aprobada', 'rendida')
       and h.inicio_en < v_fin
       and h.fin_en > v_inicio
  ) then
    raise exception 'horario_superpuesto';
  end if;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  insert into public.horas_extra (
    perfil_id, autor_nombre, fecha, hora_desde, hora_hasta, cruza_medianoche,
    inicio_en, fin_en, duracion_min, tarea, solicitado_por, observaciones,
    estado, retroactiva
  )
  values (
    v_uid, v_nombre, p_fecha, p_hora_desde, p_hora_hasta, v_cruza,
    v_inicio, v_fin, v_duracion, v_tarea, v_solicitado, v_obs,
    'pendiente', (p_fecha < v_hoy)
  )
  returning id into v_id;

  perform private.anotar_evento_hora_extra(v_id, 'creada', null);
  perform private.tocar_timbre('admins', 'hora_extra_nueva', v_id);

  return v_id;
end;
$$;
revoke execute on function public.crear_hora_extra(date, time without time zone, time without time zone, text, text, text) from public, anon;
grant execute on function public.crear_hora_extra(date, time without time zone, time without time zone, text, text, text) to authenticated;

create or replace function public.resolver_hora_extra(
  p_id bigint,
  p_decision text,
  p_motivo text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_row     public.horas_extra%rowtype;
  v_motivo  text;
  v_nombre  text;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_decision not in ('aprobada', 'rechazada') then
    raise exception 'decision_invalida';
  end if;

  select * into v_row from public.horas_extra h where h.id = p_id for update;
  if not found then
    raise exception 'hora_extra_no_encontrada';
  end if;
  if v_row.perfil_id = v_uid then
    raise exception 'no_podes_resolver_la_propia';
  end if;
  if v_row.estado <> 'pendiente' then
    raise exception 'estado_invalido';
  end if;

  if p_decision = 'rechazada' then
    v_motivo := private.motivo_valido(p_motivo);
  else
    v_motivo := nullif(private.limpiar_texto(p_motivo), '');
    if v_motivo is not null and char_length(v_motivo) > 500 then
      raise exception 'motivo_largo';
    end if;
  end if;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  update public.horas_extra
     set estado = p_decision,
         resuelto_por = v_uid,
         resuelto_por_nombre = v_nombre,
         resuelto_en = now(),
         motivo_resolucion = v_motivo,
         actualizado_en = now()
   where id = p_id;

  perform private.anotar_evento_hora_extra(p_id, p_decision, v_motivo);
  perform private.tocar_timbre('u:' || v_row.perfil_id::text, 'hora_extra_resuelta', p_id);
  perform private.tocar_timbre('admins', 'hora_extra', p_id);
end;
$$;
revoke execute on function public.resolver_hora_extra(bigint, text, text) from public, anon;
grant execute on function public.resolver_hora_extra(bigint, text, text) to authenticated;

create or replace function public.rendir_hora_extra(
  p_id bigint,
  p_rendicion text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_row       public.horas_extra%rowtype;
  v_rendicion text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.horas_extra h where h.id = p_id for update;
  if not found or v_row.perfil_id <> v_uid then
    raise exception 'hora_extra_no_encontrada';
  end if;
  if v_row.estado <> 'aprobada' then
    raise exception 'estado_invalido';
  end if;

  v_rendicion := private.limpiar_texto(p_rendicion);
  if char_length(v_rendicion) < 5 or char_length(v_rendicion) > 2000 or v_rendicion !~ '\S' then
    raise exception 'rendicion_invalida';
  end if;

  update public.horas_extra
     set estado = 'rendida',
         rendicion_texto = v_rendicion,
         rendida_en = now(),
         actualizado_en = now()
   where id = p_id;

  perform private.anotar_evento_hora_extra(p_id, 'rendida', v_rendicion);
  perform private.tocar_timbre('admins', 'hora_extra', p_id);
end;
$$;
revoke execute on function public.rendir_hora_extra(bigint, text) from public, anon;
grant execute on function public.rendir_hora_extra(bigint, text) to authenticated;

create or replace function public.reabrir_rendicion_hora_extra(
  p_id bigint,
  p_motivo text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.horas_extra%rowtype;
  v_motivo text;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.horas_extra h where h.id = p_id for update;
  if not found then
    raise exception 'hora_extra_no_encontrada';
  end if;
  if v_row.perfil_id = v_uid then
    raise exception 'no_podes_resolver_la_propia';
  end if;
  if v_row.estado <> 'rendida' then
    raise exception 'estado_invalido';
  end if;

  v_motivo := private.motivo_valido(p_motivo);

  update public.horas_extra
     set estado = 'aprobada',
         rendida_en = null,
         actualizado_en = now()
   where id = p_id;

  perform private.anotar_evento_hora_extra(p_id, 'rendicion_reabierta', v_motivo);
  perform private.tocar_timbre('u:' || v_row.perfil_id::text, 'hora_extra_resuelta', p_id);
  perform private.tocar_timbre('admins', 'hora_extra', p_id);
end;
$$;
revoke execute on function public.reabrir_rendicion_hora_extra(bigint, text) from public, anon;
grant execute on function public.reabrir_rendicion_hora_extra(bigint, text) to authenticated;

create or replace function public.cancelar_hora_extra(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.horas_extra%rowtype;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.horas_extra h where h.id = p_id for update;
  if not found or v_row.perfil_id <> v_uid then
    raise exception 'hora_extra_no_encontrada';
  end if;
  if v_row.estado <> 'pendiente' then
    raise exception 'estado_invalido';
  end if;

  update public.horas_extra
     set estado = 'cancelada',
         actualizado_en = now()
   where id = p_id;

  perform private.anotar_evento_hora_extra(p_id, 'cancelada', null);
  perform private.tocar_timbre('admins', 'hora_extra', p_id);
end;
$$;
revoke execute on function public.cancelar_hora_extra(bigint) from public, anon;
grant execute on function public.cancelar_hora_extra(bigint) to authenticated;

create or replace function public.anular_hora_extra(
  p_id bigint,
  p_motivo text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.horas_extra%rowtype;
  v_motivo text;
  v_nombre text;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.horas_extra h where h.id = p_id for update;
  if not found then
    raise exception 'hora_extra_no_encontrada';
  end if;
  if v_row.estado not in ('aprobada', 'rendida') then
    raise exception 'estado_invalido';
  end if;

  v_motivo := private.motivo_valido(p_motivo);
  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  update public.horas_extra
     set estado = 'anulada',
         anulada_por = v_uid,
         anulada_por_nombre = v_nombre,
         anulada_en = now(),
         motivo_anulacion = v_motivo,
         actualizado_en = now()
   where id = p_id;

  perform private.anotar_evento_hora_extra(p_id, 'anulada', v_motivo);
  perform private.tocar_timbre('u:' || v_row.perfil_id::text, 'hora_extra_resuelta', p_id);
  perform private.tocar_timbre('admins', 'hora_extra', p_id);
end;
$$;
revoke execute on function public.anular_hora_extra(bigint, text) from public, anon;
grant execute on function public.anular_hora_extra(bigint, text) to authenticated;

create or replace function public.enviar_mensaje_hora_extra(
  p_hora_extra_id bigint,
  p_texto text,
  p_adjunto_ruta text default null,
  p_adjunto_nombre text default null,
  p_adjunto_mime text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_texto     text := private.limpiar_texto(p_texto);
  v_es_admin  boolean;
  v_dueno     uuid;
  v_estado    text;
  v_es_mia    boolean;
  v_de_admin  boolean;
  v_nombre    text;
  v_id        bigint;
  v_adj_nom   text;
  v_adj_bytes integer;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  select h.perfil_id, h.estado into v_dueno, v_estado
    from public.horas_extra h
   where h.id = p_hora_extra_id
     for update;

  v_es_mia := found and v_dueno = v_uid;
  if not found or not (v_es_mia or v_es_admin) then
    raise exception 'hora_extra_no_encontrada';
  end if;
  if v_estado in ('cancelada', 'anulada') then
    raise exception 'hora_extra_cerrada';
  end if;

  if p_adjunto_ruta is not null then
    select a.nombre, a.bytes into v_adj_nom, v_adj_bytes
      from private.validar_adjunto('hora_extra', p_hora_extra_id, p_adjunto_ruta, p_adjunto_nombre, p_adjunto_mime) a;
    if char_length(v_texto) < 1 then
      v_texto := '📎 ' || v_adj_nom;
    end if;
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

  insert into public.hora_extra_mensajes (hora_extra_id, autor_id, autor_nombre, de_admin, texto)
  values (p_hora_extra_id, v_uid, v_nombre, v_de_admin, v_texto)
  returning id into v_id;

  if p_adjunto_ruta is not null then
    insert into public.mensaje_adjuntos (tipo, chat_id, mensaje_id, ruta, mime, bytes, nombre, autor_id)
    values ('hora_extra', p_hora_extra_id, v_id, p_adjunto_ruta, p_adjunto_mime, v_adj_bytes, v_adj_nom, v_uid);
  end if;

  update public.horas_extra h
     set ultimo_mensaje_en = now(),
         ultimo_mensaje_de = case when v_de_admin then 'admin' else 'usuario' end
   where h.id = p_hora_extra_id;

  return v_id;
end;
$$;
revoke execute on function public.enviar_mensaje_hora_extra(bigint, text, text, text, text) from public, anon;
grant execute on function public.enviar_mensaje_hora_extra(bigint, text, text, text, text) to authenticated;

create or replace function public.marcar_hora_extra_leida(p_hora_extra_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_dueno  uuid;
  v_es_mia boolean;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select h.perfil_id into v_dueno from public.horas_extra h where h.id = p_hora_extra_id;
  v_es_mia := found and v_dueno = v_uid;
  if not found or not (v_es_mia or (select private.es_admin())) then
    raise exception 'hora_extra_no_encontrada';
  end if;

  update public.horas_extra h
     set visto_por_usuario_en = case when v_es_mia then now() else h.visto_por_usuario_en end,
         visto_por_admin_en   = case when v_es_mia then h.visto_por_admin_en else now() end
   where h.id = p_hora_extra_id;
end;
$$;
revoke execute on function public.marcar_hora_extra_leida(bigint) from public, anon;
grant execute on function public.marcar_hora_extra_leida(bigint) to authenticated;

create or replace function public.suscripciones_admins()
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
    from public.perfiles p
   where s.perfil_id = p.id
     and p.rol = 'admin'
     and p.activo = true
     and p.id <> v_uid
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.suscripciones_admins() from public, anon;
grant execute on function public.suscripciones_admins() to authenticated;
comment on function public.suscripciones_admins() is
  'Devuelve endpoint, p256dh y auth de admins activos (excluyendo al que llama) para enviar push desde el servidor.';
