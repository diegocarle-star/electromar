-- =====================================================================
-- Tareas: un usuario con permiso asigna a las personas que elija un admin
-- (17/12/2026). Spec: docs/SPEC_ASIGNAR_TAREAS.md.
-- Qué hace:
--   1. Permiso nuevo perfiles.asigna_tareas ("Puede asignar tareas"). Nadie
--      se lo da a sí mismo y cada alta o baja queda en permiso_eventos, como
--      los demás permisos. Ser admin no lo da ni hace falta: el admin asigna
--      a cualquiera sin lista.
--   2. Tabla tarea_asignables: la lista de personas a las que cada asignador
--      puede asignarles tareas. Se lee con RLS (el propio asignador activo y
--      los admins) y se escribe SOLO con guardar_asignables (todo o nada).
--   3. tareas.visto_por_asignador_en: el "visto" de quien asignó va aparte,
--      para que un admin que abre el chat no le apague el aviso (ni al revés).
--   4. crear_tareas (misma firma): con el permiso, solo a personas de su
--      lista y activas; si alguna no está, asignado_no_permitido y no se crea
--      ninguna. Sin permiso, no_autorizado.
--   5. Quien creó la tarea, mientras tenga el permiso y esté activo, la ve
--      (tarea, historial, chat y adjuntos), escribe en el chat y marca
--      leído. NO cambia estado, plazo ni empresa, ni habilita vencidas: esas
--      funciones no se tocan y le responden tarea_no_encontrada.
--   6. personas_asignables: los nombres para armar "Nueva tarea" sin abrir la
--      lectura de perfiles. suscripciones_de_tarea: el push de tarea nueva
--      para quien la creó (10 minutos); suscripciones_de sigue siendo de admins.
--   7. El timbre de Realtime de un mensaje llega también a quien asignó la
--      tarea (si no es admin ni el asignado), con solo {tipo, id}.
--
-- Publicación: va ANTES que el código nuevo. Agrega una columna con default
-- falso, una tabla y funciones; las funciones que reemplaza (crear_tareas,
-- enviar_mensaje_tarea, marcar_tarea_leida, puede_ver_chat, al_crear_mensaje_tarea
-- y bloquear_autoasignacion) conservan firma y comportamiento para quien no
-- tiene el permiso, así que el código viejo sigue andando igual.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Permiso "Puede asignar tareas"
-- ---------------------------------------------------------------------
alter table public.perfiles
  add column asigna_tareas boolean not null default false;

comment on column public.perfiles.asigna_tareas is
  'Puede asignar tareas a las personas de su lista (tarea_asignables) y seguir y chatear solo las que creó. No cambia plazo, empresa ni estado. Solo lo cambia un admin, nunca a sí mismo; cada cambio queda en permiso_eventos.';

-- ¿Quien llama está activo y tiene el permiso?
create or replace function private.asigna_tareas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and asigna_tareas and activo
  );
$$;
revoke execute on function private.asigna_tareas() from public, anon;
grant execute on function private.asigna_tareas() to authenticated;
comment on function private.asigna_tareas() is
  'Verdadero si quien llama está activo y tiene perfiles.asigna_tareas. Sirve a las políticas y a las funciones de tareas.';

-- Nadie se cambia sus propios permisos: se suma asigna_tareas (parte de la
-- versión de 20261215200000_coberturas_formularios_medico).
create or replace function private.bloquear_autoasignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id = (select auth.uid()) and (
       old.carga_recibos        is distinct from new.carga_recibos
    or old.ve_datos_salud       is distinct from new.ve_datos_salud
    or old.habilita_vencidas    is distinct from new.habilita_vencidas
    or old.gestiona_coberturas  is distinct from new.gestiona_coberturas
    or old.edita_prestadores    is distinct from new.edita_prestadores
    or old.autoriza_formularios is distinct from new.autoriza_formularios
    or old.asigna_tareas        is distinct from new.asigna_tareas
    or old.rol                  is distinct from new.rol
    or old.debe_cambiar_clave   is distinct from new.debe_cambiar_clave
  ) then
    raise exception 'no_podes_cambiar_tus_permisos'
      using hint = 'Los permisos propios los cambia otro admin.';
  end if;
  return new;
end;
$$;
revoke execute on function private.bloquear_autoasignacion() from public, anon, authenticated;
comment on function private.bloquear_autoasignacion() is
  'Impide que alguien con sesión se cambie su propio rol, carga_recibos, ve_datos_salud, habilita_vencidas, gestiona_coberturas, edita_prestadores, autoriza_formularios, asigna_tareas o debe_cambiar_clave.';

alter table public.permiso_eventos drop constraint permiso_eventos_permiso_check;
alter table public.permiso_eventos
  add constraint permiso_eventos_permiso_check
  check (permiso in ('carga_recibos', 'habilita_vencidas', 'gestiona_coberturas', 'edita_prestadores', 'autoriza_formularios', 'asigna_tareas'));

create or replace function private.registrar_cambio_asigna_tareas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  insert into public.permiso_eventos (permiso, valor, perfil_id, perfil_usuario, cambiado_por, cambiado_por_usuario)
  values (
    'asigna_tareas', new.asigna_tareas, new.id, new.usuario, v_uid,
    (select p.usuario from public.perfiles p where p.id = v_uid)
  );
  return new;
end;
$$;
revoke execute on function private.registrar_cambio_asigna_tareas() from public, anon, authenticated;
comment on function private.registrar_cambio_asigna_tareas() is
  'Anota en permiso_eventos cada cambio de perfiles.asigna_tareas (a quién, quién y cuándo).';

create trigger al_cambiar_asigna_tareas
  before update on public.perfiles
  for each row
  when (old.asigna_tareas is distinct from new.asigna_tareas)
  execute function private.registrar_cambio_asigna_tareas();

-- ---------------------------------------------------------------------
-- 2) La lista de personas de cada asignador
-- ---------------------------------------------------------------------
create table public.tarea_asignables (
  asignador_id uuid not null references public.perfiles (id) on delete cascade,
  persona_id   uuid not null references public.perfiles (id) on delete cascade,
  -- Quién la agregó. "set null": si se borra a ese admin, la lista no se pierde.
  agregado_por uuid references public.perfiles (id) on delete set null,
  agregado_en  timestamptz not null default now(),
  primary key (asignador_id, persona_id),
  -- Nadie está en su propia lista: el permiso es para asignar a otros.
  check (asignador_id <> persona_id)
);
create index tarea_asignables_persona_idx on public.tarea_asignables (persona_id);
create index tarea_asignables_agregado_por_idx on public.tarea_asignables (agregado_por);

comment on table public.tarea_asignables is
  'Personas a las que cada asignador (perfiles.asigna_tareas) puede asignarles tareas. Pueden estar inactivas; no se les asigna mientras lo estén. Se escribe solo con guardar_asignables; la leen el propio asignador activo y los admins.';

alter table public.tarea_asignables enable row level security;
revoke all on public.tarea_asignables from public, anon, authenticated;
grant select on public.tarea_asignables to authenticated;

create policy "tarea_asignables: mi lista (con permiso) o admin" on public.tarea_asignables
  for select to authenticated
  using (
    (select private.es_admin())
    or (asignador_id = (select auth.uid()) and (select private.asigna_tareas()))
  );
comment on policy "tarea_asignables: mi lista (con permiso) o admin" on public.tarea_asignables is
  'Lee la lista el propio asignador mientras tenga el permiso y esté activo, y cualquier admin activo. Sin políticas de insert, update ni delete.';

-- ---------------------------------------------------------------------
-- 3) El "visto" de quien asignó, aparte del de los admins
-- (sin grant de escritura: solo lo mueve marcar_tarea_leida)
-- ---------------------------------------------------------------------
alter table public.tareas
  add column visto_por_asignador_en timestamptz;

comment on column public.tareas.visto_por_asignador_en is
  'Cuándo leyó el chat quien creó la tarea sin ser admin ni el asignado. Aparte de visto_por_admin_en para que el aviso de uno no se apague cuando abre el otro. Lo pone marcar_tarea_leida.';

-- ¿La creó quien llama, sin ser el asignado, y hoy tiene el permiso? Si es el
-- asignado manda ese lado (el de la persona asignada), aunque la haya creado.
create or replace function private.es_tarea_que_asigne(p_tarea_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.asigna_tareas())
     and exists (
       select 1 from public.tareas t
       where t.id = p_tarea_id
         and t.creado_por = (select auth.uid())
         and t.asignado_id <> (select auth.uid())
     );
$$;
revoke execute on function private.es_tarea_que_asigne(bigint) from public, anon;
grant execute on function private.es_tarea_que_asigne(bigint) to authenticated;
comment on function private.es_tarea_que_asigne(bigint) is
  'Verdadero si quien llama creó la tarea, no es su asignado y hoy está activo y con asigna_tareas. Para las políticas, el chat y los adjuntos.';

-- Políticas nuevas de lectura: se SUMAN a las que ya hay (no se tocan).
create policy "tareas: las que asigné (con permiso)" on public.tareas
  for select to authenticated
  using (creado_por = (select auth.uid()) and (select private.asigna_tareas()));
comment on policy "tareas: las que asigné (con permiso)" on public.tareas is
  'Quien creó la tarea la ve mientras tenga el permiso de asignar y esté activo. Si se lo sacan deja de verla; si se lo vuelven a dar, la vuelve a ver.';

create policy "tarea_eventos: los de las que asigné (con permiso)" on public.tarea_eventos
  for select to authenticated
  using (private.es_tarea_que_asigne(tarea_id));
comment on policy "tarea_eventos: los de las que asigné (con permiso)" on public.tarea_eventos is
  'Historial de las tareas que creó quien llama, mientras tenga el permiso de asignar y esté activo.';

create policy "tarea_mensajes: los de las que asigné (con permiso)" on public.tarea_mensajes
  for select to authenticated
  using (private.es_tarea_que_asigne(tarea_id));
comment on policy "tarea_mensajes: los de las que asigné (con permiso)" on public.tarea_mensajes is
  'Chat de las tareas que creó quien llama, mientras tenga el permiso de asignar y esté activo.';

-- Adjuntos del chat: puede_ver_chat decide quién sube, lee y ve cada adjunto.
-- Parte de la versión de 20261216120000_horas_extra (con hora_extra); suma
-- a quien asignó la tarea.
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
       or (p_tipo = 'tarea' and (private.es_mi_tarea(p_id) or private.es_tarea_que_asigne(p_id)))
       or (p_tipo = 'consulta' and private.es_mi_consulta(p_id))
       or (p_tipo = 'hora_extra' and private.es_mi_hora_extra(p_id))
     );
$$;
revoke execute on function private.puede_ver_chat(text, bigint) from public, anon;
grant execute on function private.puede_ver_chat(text, bigint) to authenticated;
comment on function private.puede_ver_chat(text, bigint) is
  'Verdadero si quien llama, activo, ve ese chat: un admin, el asignado o quien creó la tarea con el permiso de asignar (tarea), el dueño (consulta) o el de la hora extra. Decide quién sube, lee y ve los adjuntos.';

-- ---------------------------------------------------------------------
-- 4) guardar_asignables: solo un admin, todo o nada
--   - p_puede = true: prende el permiso y deja la lista EXACTAMENTE como se
--     manda (1 a 200 personas, sin repetidos ni vacíos, existentes, sin el
--     propio asignador; pueden estar inactivas);
--   - p_puede = false: apaga el permiso y vacía la lista (p_personas se ignora).
-- Bloquea la fila del perfil: dos admins guardando a la vez se ordenan.
-- ---------------------------------------------------------------------
create or replace function public.guardar_asignables(p_perfil uuid, p_puede boolean, p_personas uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_cant integer := coalesce(cardinality(p_personas), 0);
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_perfil is not distinct from v_uid then
    raise exception 'no_podes_cambiar_tus_permisos';
  end if;
  if p_perfil is null or p_puede is null then
    raise exception 'asignables_invalidos';
  end if;

  perform 1 from public.perfiles p where p.id = p_perfil for update;
  if not found then
    raise exception 'asignables_invalidos';
  end if;

  if not p_puede then
    -- Solo se toca el perfil si el valor cambia: así no se anotan eventos de más.
    update public.perfiles p set asigna_tareas = false where p.id = p_perfil and p.asigna_tareas;
    delete from public.tarea_asignables a where a.asignador_id = p_perfil;
    return;
  end if;

  if v_cant < 1 then
    raise exception 'asignables_vacios';
  end if;
  if v_cant > 200
     or array_position(p_personas, null) is not null
     or (select count(distinct x) from unnest(p_personas) x) <> v_cant
     or p_perfil = any (p_personas)
     or (select count(*) from public.perfiles p where p.id = any (p_personas)) <> v_cant then
    raise exception 'asignables_invalidos';
  end if;

  update public.perfiles p set asigna_tareas = true where p.id = p_perfil and not p.asigna_tareas;
  -- Reemplaza la lista: sale quien ya no está y entra quien falta. Quien sigue
  -- conserva quién lo agregó y cuándo.
  delete from public.tarea_asignables a
   where a.asignador_id = p_perfil and a.persona_id <> all (p_personas);
  insert into public.tarea_asignables (asignador_id, persona_id, agregado_por)
  select p_perfil, x, v_uid from unnest(p_personas) x
  on conflict (asignador_id, persona_id) do nothing;
end;
$$;
revoke execute on function public.guardar_asignables(uuid, boolean, uuid[]) from public, anon;
grant execute on function public.guardar_asignables(uuid, boolean, uuid[]) to authenticated;
comment on function public.guardar_asignables(uuid, boolean, uuid[]) is
  'Solo admin, nunca sobre sí mismo. Con p_puede=true prende asigna_tareas y reemplaza la lista de personas (1 a 200, existentes, sin repetidos ni el propio asignador; pueden estar inactivas); con false apaga el permiso y vacía la lista. Todo o nada. Códigos: no_autorizado, no_podes_cambiar_tus_permisos, asignables_vacios, asignables_invalidos.';

-- ---------------------------------------------------------------------
-- 5) personas_asignables: las personas para "Nueva tarea" de quien asigna
-- Su lista más las de tareas que ya creó (asignable = false si ya no están en
-- la lista), sin él mismo. Sin permiso, cero filas. No se abre la lectura de perfiles.
-- ---------------------------------------------------------------------
create or replace function public.personas_asignables()
returns table (id uuid, nombre text, usuario text, activo boolean, asignable boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nombre, p.usuario, p.activo, (a.persona_id is not null)
    from public.perfiles p
    left join public.tarea_asignables a
      on a.asignador_id = (select auth.uid()) and a.persona_id = p.id
   where (select private.asigna_tareas())
     and p.id <> (select auth.uid())
     and (
          a.persona_id is not null
       or exists (
            select 1 from public.tareas t
             where t.creado_por = (select auth.uid()) and t.asignado_id = p.id
          )
     )
   order by coalesce(p.nombre, p.usuario), p.id;
$$;
revoke execute on function public.personas_asignables() from public, anon;
grant execute on function public.personas_asignables() to authenticated;
comment on function public.personas_asignables() is
  'Para quien tiene asigna_tareas: las personas de su lista y las de tareas que creó (asignable=false si ya no están en la lista). Sin permiso, cero filas.';

-- ---------------------------------------------------------------------
-- 6) suscripciones_de_tarea: el push de tarea nueva para quien la creó
-- Solo con el permiso y dentro de los 10 minutos siguientes de crearla;
-- devuelve las suscripciones de la persona asignada (si está activa).
-- ---------------------------------------------------------------------
create or replace function public.suscripciones_de_tarea(p_tarea_id bigint)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asignado uuid;
begin
  if (select auth.uid()) is null or not (select private.asigna_tareas()) then
    raise exception 'no_autorizado';
  end if;

  select t.asignado_id into v_asignado
    from public.tareas t
   where t.id = p_tarea_id
     and t.creado_por = (select auth.uid())
     and t.creado_en > now() - interval '10 minutes';
  -- Una tarea ajena, vieja o inexistente da lo mismo: no se revela cuál es cuál.
  if not found then
    raise exception 'no_autorizado';
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
    from public.perfiles p
   where s.perfil_id = v_asignado
     and p.id = s.perfil_id
     and p.activo = true
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.suscripciones_de_tarea(bigint) from public, anon;
grant execute on function public.suscripciones_de_tarea(bigint) to authenticated;
comment on function public.suscripciones_de_tarea(bigint) is
  'Suscripciones push de la persona asignada (si está activa) a una tarea, solo para quien la creó con el permiso de asignar y dentro de los 10 minutos siguientes. Actualiza ultimo_uso_en. Código: no_autorizado. suscripciones_de sigue siendo solo de admins.';

-- ---------------------------------------------------------------------
-- 7) crear_tareas: misma firma que 20261127180000_tareas_empresa; se suma el
-- permiso. Las validaciones que ya estaban conservan su orden y su código;
-- recién después se comprueba la lista del asignador.
-- ---------------------------------------------------------------------
create or replace function public.crear_tareas(
  p_titulo text,
  p_descripcion text,
  p_asignados uuid[],
  p_vence timestamp,
  p_empresa text default null
)
returns setof bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_titulo   text := private.limpiar_texto(p_titulo);
  v_desc     text := nullif(private.limpiar_texto(p_descripcion), '');
  v_vence    timestamptz;
  v_nombre   text;
  v_cant     integer := coalesce(cardinality(p_asignados), 0);
  v_persona  uuid;
  v_id       bigint;
  v_empresa  text;
  v_es_admin boolean;
begin
  if v_uid is null then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());
  -- Un admin como siempre; los demás, solo con el permiso de asignar.
  if not v_es_admin and not (select private.asigna_tareas()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_titulo) < 3 or char_length(v_titulo) > 120 or v_titulo ~ '[\r\n]' then
    raise exception 'titulo_invalido';
  end if;
  if v_desc is not null and char_length(v_desc) > 1000 then
    raise exception 'descripcion_larga';
  end if;
  -- De 1 a 50 personas, sin vacíos ni repetidos, todas activas.
  if v_cant < 1 or v_cant > 50
     or array_position(p_asignados, null) is not null
     or (select count(distinct x) from unnest(p_asignados) x) <> v_cant
     or (select count(*) from public.perfiles p where p.id = any (p_asignados) and p.activo) <> v_cant then
    raise exception 'asignados_invalidos';
  end if;
  if p_vence is null then
    raise exception 'plazo_pasado';
  end if;
  v_vence := private.hora_ar(p_vence);
  if v_vence <= now() then
    raise exception 'plazo_pasado';
  end if;
  v_empresa := private.empresa_valida(p_empresa);
  -- Quien no es admin: todas las personas tienen que estar en su lista. Una
  -- sola que falte y no se crea ninguna.
  if not v_es_admin and exists (
       select 1 from unnest(p_asignados) x
        where not exists (
          select 1 from public.tarea_asignables a
           where a.asignador_id = v_uid and a.persona_id = x
        )
     ) then
    raise exception 'asignado_no_permitido';
  end if;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  foreach v_persona in array p_asignados loop
    insert into public.tareas (titulo, descripcion, asignado_id, vence_en, creado_por, creado_por_nombre, empresa)
    values (v_titulo, v_desc, v_persona, v_vence, v_uid, v_nombre, v_empresa)
    returning id into v_id;
    perform private.anotar_evento_tarea(v_id, 'creada', null, null, v_vence);
    return next v_id;
  end loop;
end;
$$;
revoke execute on function public.crear_tareas(text, text, uuid[], timestamp, text) from public, anon;
grant execute on function public.crear_tareas(text, text, uuid[], timestamp, text) to authenticated;
comment on function public.crear_tareas(text, text, uuid[], timestamp, text) is
  'Crea una tarea por persona, todo o nada. Un admin, a cualquiera; quien tiene asigna_tareas, solo a personas activas de su lista (asignado_no_permitido si alguna no está). Sin permiso, no_autorizado. Devuelve los ids.';

-- ---------------------------------------------------------------------
-- 8) enviar_mensaje_tarea: misma firma que 20261128160000_adjuntos_chat; suma
-- a quien asignó la tarea. Su mensaje sale del lado "admin" (de_admin = true),
-- salvo que sea el asignado: en ese caso manda el lado de la persona asignada.
-- ---------------------------------------------------------------------
create or replace function public.enviar_mensaje_tarea(
  p_tarea_id bigint,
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
  v_asignado  uuid;
  v_estado    text;
  v_existe    boolean;
  v_es_mia    boolean;
  v_asigno    boolean;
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

  -- "for update" bloquea la fila: dos mensajes juntos se procesan uno
  -- después del otro y "último mensaje" queda siempre bien.
  select t.asignado_id, t.estado into v_asignado, v_estado
    from public.tareas t
   where t.id = p_tarea_id
     for update;
  v_existe := found;

  v_es_mia := v_existe and v_asignado = v_uid;
  v_asigno := v_existe and private.es_tarea_que_asigne(p_tarea_id);
  if not v_existe or not (v_es_mia or v_es_admin or v_asigno) then
    raise exception 'tarea_no_encontrada';
  end if;
  if v_estado = 'anulada' then
    raise exception 'tarea_anulada';
  end if;

  if p_adjunto_ruta is not null then
    select a.nombre, a.bytes into v_adj_nom, v_adj_bytes
      from private.validar_adjunto('tarea', p_tarea_id, p_adjunto_ruta, p_adjunto_nombre, p_adjunto_mime) a;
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

  -- Quien no es el asignado escribe del lado "admin": un admin, o quien asignó.
  v_de_admin := not v_es_mia;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  insert into public.tarea_mensajes (tarea_id, autor_id, autor_nombre, de_admin, texto)
  values (p_tarea_id, v_uid, v_nombre, v_de_admin, v_texto)
  returning id into v_id;

  if p_adjunto_ruta is not null then
    insert into public.mensaje_adjuntos (tipo, chat_id, mensaje_id, ruta, mime, bytes, nombre, autor_id)
    values ('tarea', p_tarea_id, v_id, p_adjunto_ruta, p_adjunto_mime, v_adj_bytes, v_adj_nom, v_uid);
  end if;

  update public.tareas t
     set ultimo_mensaje_en = now(),
         ultimo_mensaje_de = case when v_de_admin then 'admin' else 'asignado' end
   where t.id = p_tarea_id;

  return v_id;
end;
$$;
revoke execute on function public.enviar_mensaje_tarea(bigint, text, text, text, text) from public, anon;
grant execute on function public.enviar_mensaje_tarea(bigint, text, text, text, text) to authenticated;
comment on function public.enviar_mensaje_tarea(bigint, text, text, text, text) is
  'Escribe en el chat de una tarea (asignado activo, admin o quien la creó con el permiso de asignar), con un adjunto opcional ya subido al bucket "chats". Limpia y valida el texto (1 a 2000; con solo un adjunto, "📎 <nombre>"), frena a los 30 por hora, no escribe en anuladas y actualiza ultimo_mensaje_*. Quien no es el asignado escribe del lado admin. Devuelve el id del mensaje.';

-- ---------------------------------------------------------------------
-- 9) marcar_tarea_leida: cada lado marca lo suyo (parte de 20261125210000).
--   - el asignado (también un admin en su propia tarea) → visto_por_asignado_en;
--   - un admin que no es el asignado → visto_por_admin_en;
--   - quien la creó sin ser admin ni el asignado → visto_por_asignador_en;
--   - cualquier otro: tarea_no_encontrada.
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
  v_existe   boolean;
  v_es_mia   boolean;
  v_es_admin boolean;
  v_asigno   boolean;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select t.asignado_id into v_asignado from public.tareas t where t.id = p_tarea_id;
  v_existe := found;
  v_es_mia := v_existe and v_asignado = v_uid;
  v_es_admin := (select private.es_admin());
  v_asigno := v_existe and private.es_tarea_que_asigne(p_tarea_id);
  if not v_existe or not (v_es_mia or v_es_admin or v_asigno) then
    raise exception 'tarea_no_encontrada';
  end if;

  update public.tareas t
     set visto_por_asignado_en  = case when v_es_mia then now() else t.visto_por_asignado_en end,
         visto_por_admin_en     = case when not v_es_mia and v_es_admin then now() else t.visto_por_admin_en end,
         visto_por_asignador_en = case when not v_es_mia and not v_es_admin then now() else t.visto_por_asignador_en end
   where t.id = p_tarea_id;
end;
$$;
revoke execute on function public.marcar_tarea_leida(bigint) from public, anon;
grant execute on function public.marcar_tarea_leida(bigint) to authenticated;
comment on function public.marcar_tarea_leida(bigint) is
  'El asignado marca visto_por_asignado_en; un admin que no es el asignado, visto_por_admin_en; quien creó la tarea con el permiso de asignar (sin ser admin ni el asignado), visto_por_asignador_en. Cualquier otro: tarea_no_encontrada.';

-- ---------------------------------------------------------------------
-- 10) Timbre (parte de 20261125210000): el aviso de un mensaje llega a la
-- asignada, a los admins y, si la creó alguien que no es admin ni el asignado
-- y hoy sigue con el permiso, también a quien la asignó. Solo {tipo, id}.
-- ---------------------------------------------------------------------
create or replace function private.al_crear_mensaje_tarea()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asignado uuid;
  v_creador  uuid;
begin
  select t.asignado_id, t.creado_por into v_asignado, v_creador
    from public.tareas t where t.id = new.tarea_id;
  if v_asignado is not null then
    perform private.tocar_timbre('u:' || v_asignado::text, 'tarea', new.tarea_id);
  end if;
  -- Un admin que creó la tarea ya escucha "admins": no se le repite.
  if v_creador is not null and v_creador is distinct from v_asignado and exists (
       select 1 from public.perfiles p
        where p.id = v_creador and p.activo and p.asigna_tareas and p.rol <> 'admin'
     ) then
    perform private.tocar_timbre('u:' || v_creador::text, 'tarea', new.tarea_id);
  end if;
  perform private.tocar_timbre('admins', 'tarea', new.tarea_id);
  return null;
end;
$$;
revoke execute on function private.al_crear_mensaje_tarea() from public, anon, authenticated;
comment on function private.al_crear_mensaje_tarea() is
  'Después de cada mensaje de una tarea: manda el aviso de Realtime (solo tipo e id) al asignado, a los admins y a quien la asignó (si no es admin ni el asignado y sigue con el permiso). Si el aviso falla, el mensaje se guarda igual.';
