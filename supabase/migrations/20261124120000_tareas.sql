-- =====================================================================
-- Tareas v1 (24/11, plan: docs/PLAN_TAREAS.md, sección "Diseño técnico")
-- Qué hace:
--   1. "tareas": una fila por tarea de UNA persona. Solo los admins crean
--      (si eligen a varias personas, sale una tarea por cada una).
--   2. "tarea_eventos": el historial. Solo se agregan filas: un disparador
--      frena cualquier cambio o borrado, venga de donde venga.
--   3. Tres funciones (las únicas puertas de escritura): crear_tareas,
--      cambiar_estado_tarea y cambiar_plazo_tarea. Validan quién puede
--      hacer qué y anotan el evento en el mismo paso (todo o nada).
--   4. "Vencida" NO se guarda: se calcula en el código (abierta y con la
--      fecha límite pasada). No hay cron ni procesos programados.
--   5. Las horas: el admin elige día y hora de Argentina; la base la pasa a
--      un instante real (timestamptz) con la zona de Buenos Aires.
--
-- Publicación: la migración solo AGREGA cosas (no toca tablas ni funciones
-- que ya existen), así que el código viejo sigue andando con la base nueva.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tareas
-- ---------------------------------------------------------------------
create table public.tareas (
  id                bigint generated always as identity primary key,
  -- Una sola línea, 3 a 120 caracteres (las funciones sacan los espacios de los bordes).
  titulo            text not null check (char_length(titulo) between 3 and 120 and titulo !~ '[\r\n]'),
  descripcion       text check (descripcion is null or char_length(descripcion) between 1 and 1000),
  -- "on delete restrict" (como en recibos): a quien tiene tareas no se lo
  -- puede borrar, solo desactivar. Así el historial nunca pierde filas.
  asignado_id       uuid not null references public.perfiles (id) on delete restrict,
  estado            text not null default 'pendiente'
                    check (estado in ('pendiente', 'bloqueada', 'completada', 'anulada')),
  -- Fecha y hora límite VIGENTE. Si un admin la cambia, la anterior queda en el historial.
  vence_en          timestamptz not null,
  motivo_bloqueo    text check (motivo_bloqueo is null or char_length(motivo_bloqueo) between 1 and 500),
  completada_en     timestamptz,
  motivo_anulacion  text check (motivo_anulacion is null or char_length(motivo_anulacion) between 1 and 500),
  creado_por        uuid references public.perfiles (id) on delete restrict,
  -- "Foto" del nombre de quien la creó: el empleado no puede leer el perfil de otro.
  creado_por_nombre text,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  -- Estado y columnas atados: ni un error de código deja una tarea "a medias".
  check ((estado = 'bloqueada') = (motivo_bloqueo is not null)),
  check ((estado = 'completada') = (completada_en is not null)),
  check ((estado = 'anulada') = (motivo_anulacion is not null))
);
create index tareas_asignado_idx on public.tareas (asignado_id, estado, vence_en);
create index tareas_estado_idx on public.tareas (estado, vence_en);
create index tareas_completada_idx on public.tareas (completada_en) where completada_en is not null;
create index tareas_creado_por_idx on public.tareas (creado_por);

alter table public.tareas enable row level security;
-- Nadie escribe directo: todo entra por las funciones de abajo.
revoke all on public.tareas from anon, authenticated;
grant select on public.tareas to authenticated;

create policy "tareas: la propia (activo) o admin" on public.tareas
  for select to authenticated
  using (
    (asignado_id = (select auth.uid()) and (select private.es_activo()))
    or (select private.es_admin())
  );
-- Sin políticas de insert, update ni delete.

-- ---------------------------------------------------------------------
-- 2) Historial de cada tarea (solo se agregan filas)
-- ---------------------------------------------------------------------
create table public.tarea_eventos (
  id            bigint generated always as identity primary key,
  tarea_id      bigint not null references public.tareas (id) on delete restrict,
  tipo          text not null
                check (tipo in ('creada', 'bloqueada', 'desbloqueada', 'completada', 'plazo_cambiado', 'anulada')),
  motivo        text check (motivo is null or char_length(motivo) between 1 and 500),
  -- "De → a" cuando se cambia el plazo; al crear, el plazo inicial va en vence_despues.
  vence_antes   timestamptz,
  vence_despues timestamptz,
  autor_id      uuid references public.perfiles (id) on delete restrict,
  autor_nombre  text,
  creado_en     timestamptz not null default now(),
  check ((tipo in ('bloqueada', 'anulada')) = (motivo is not null)),
  check ((tipo = 'plazo_cambiado') = (vence_antes is not null)),
  check ((tipo in ('creada', 'plazo_cambiado')) = (vence_despues is not null))
);
create index tarea_eventos_tarea_idx on public.tarea_eventos (tarea_id, creado_en);
create index tarea_eventos_autor_idx on public.tarea_eventos (autor_id);

-- Un evento no se edita ni se borra. Frena también al panel de Supabase.
create or replace function private.tarea_evento_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.tarea_evento_inmutable() from public, anon, authenticated;

create trigger tarea_eventos_no_se_editan
  before update or delete on public.tarea_eventos
  for each row execute function private.tarea_evento_inmutable();
create trigger tarea_eventos_no_se_vacian
  before truncate on public.tarea_eventos
  for each statement execute function private.tarea_evento_inmutable();

-- ¿La tarea es de quien está logueado? (para la política de los eventos,
-- sin depender de lo que deja leer RLS)
create or replace function private.es_mi_tarea(p_tarea_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tareas t
    where t.id = p_tarea_id and t.asignado_id = (select auth.uid())
  );
$$;
revoke execute on function private.es_mi_tarea(bigint) from public, anon;
grant execute on function private.es_mi_tarea(bigint) to authenticated;

alter table public.tarea_eventos enable row level security;
revoke all on public.tarea_eventos from anon, authenticated;
grant select on public.tarea_eventos to authenticated;

create policy "tarea_eventos: los de mis tareas (activo) o admin" on public.tarea_eventos
  for select to authenticated
  using (
    (select private.es_admin())
    or ((select private.es_activo()) and private.es_mi_tarea(tarea_id))
  );
-- Sin políticas de insert, update ni delete.

-- ---------------------------------------------------------------------
-- 3) Funciones auxiliares
-- ---------------------------------------------------------------------
-- Anota una fila del historial con la "foto" de quien la hace.
create or replace function private.anotar_evento_tarea(
  p_tarea_id bigint,
  p_tipo text,
  p_motivo text default null,
  p_vence_antes timestamptz default null,
  p_vence_despues timestamptz default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.tarea_eventos (tarea_id, tipo, motivo, vence_antes, vence_despues, autor_id, autor_nombre)
  select p_tarea_id, p_tipo, p_motivo, p_vence_antes, p_vence_despues, p.id, coalesce(p.nombre, p.usuario)
    from (select (select auth.uid()) as uid) yo
    left join public.perfiles p on p.id = yo.uid;
$$;
revoke execute on function private.anotar_evento_tarea(bigint, text, text, timestamptz, timestamptz)
  from public, anon, authenticated;

-- El día y la hora que elige el admin (hora de Argentina) como instante real.
create or replace function private.hora_ar(p_local timestamp)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select p_local at time zone 'America/Argentina/Buenos_Aires';
$$;
revoke execute on function private.hora_ar(timestamp) from public, anon, authenticated;

-- Revisa un motivo (bloqueo o anulación) y lo devuelve limpio.
create or replace function private.motivo_valido(p_motivo text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := private.limpiar_texto(p_motivo);
begin
  if char_length(v) = 0 then
    raise exception 'motivo_obligatorio';
  end if;
  if char_length(v) > 500 then
    raise exception 'motivo_largo';
  end if;
  return v;
end;
$$;
revoke execute on function private.motivo_valido(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) crear_tareas: una tarea por persona elegida, todo o nada.
-- Devuelve los números (id) de las tareas creadas.
-- ---------------------------------------------------------------------
create or replace function public.crear_tareas(
  p_titulo text,
  p_descripcion text,
  p_asignados uuid[],
  p_vence timestamp
)
returns setof bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_titulo text := private.limpiar_texto(p_titulo);
  v_desc   text := nullif(private.limpiar_texto(p_descripcion), '');
  v_vence  timestamptz;
  v_nombre text;
  v_cant   integer := coalesce(cardinality(p_asignados), 0);
  v_persona uuid;
  v_id     bigint;
begin
  if v_uid is null or not (select private.es_admin()) then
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

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  foreach v_persona in array p_asignados loop
    insert into public.tareas (titulo, descripcion, asignado_id, vence_en, creado_por, creado_por_nombre)
    values (v_titulo, v_desc, v_persona, v_vence, v_uid, v_nombre)
    returning id into v_id;
    perform private.anotar_evento_tarea(v_id, 'creada', null, null, v_vence);
    return next v_id;
  end loop;
end;
$$;
revoke execute on function public.crear_tareas(text, text, uuid[], timestamp) from public, anon;
grant execute on function public.crear_tareas(text, text, uuid[], timestamp) to authenticated;

-- ---------------------------------------------------------------------
-- 5) cambiar_estado_tarea
--   - el asignado: pendiente → bloqueada (con motivo), bloqueada → pendiente,
--     pendiente o bloqueada → completada (no se reabre);
--   - un admin: pendiente o bloqueada → anulada (con motivo).
-- A quien no es el asignado ni admin le da el mismo error que si la tarea
-- no existiera (no se revela qué números existen).
-- ---------------------------------------------------------------------
create or replace function public.cambiar_estado_tarea(p_tarea_id bigint, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_es_admin boolean;
  v_asignado uuid;
  v_estado   text;
  v_es_mia   boolean;
  v_motivo   text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  -- "for update" bloquea la fila: dos clics juntos se procesan uno después del otro.
  select t.asignado_id, t.estado into v_asignado, v_estado
    from public.tareas t
   where t.id = p_tarea_id
     for update;

  v_es_mia := found and v_asignado = v_uid;
  if not found or not (v_es_mia or v_es_admin) then
    raise exception 'tarea_no_encontrada';
  end if;

  if p_estado is null or p_estado not in ('pendiente', 'bloqueada', 'completada', 'anulada') then
    raise exception 'estado_invalido';
  end if;

  -- Quién puede pedir cada estado.
  if p_estado = 'anulada' and not v_es_admin then
    raise exception 'solo_admin';
  end if;
  if p_estado <> 'anulada' and not v_es_mia then
    raise exception 'solo_asignado';
  end if;

  -- Desde dónde se puede llegar.
  if not (
       (p_estado = 'bloqueada' and v_estado = 'pendiente')
    or (p_estado = 'pendiente' and v_estado = 'bloqueada')
    or (p_estado in ('completada', 'anulada') and v_estado in ('pendiente', 'bloqueada'))
  ) then
    raise exception 'transicion_invalida';
  end if;

  if p_estado in ('bloqueada', 'anulada') then
    v_motivo := private.motivo_valido(p_motivo);
  end if;

  update public.tareas t
     set estado           = p_estado,
         motivo_bloqueo   = case when p_estado = 'bloqueada' then v_motivo end,
         completada_en    = case when p_estado = 'completada' then now() end,
         motivo_anulacion = case when p_estado = 'anulada' then v_motivo end,
         actualizado_en   = now()
   where t.id = p_tarea_id;

  perform private.anotar_evento_tarea(
    p_tarea_id,
    case p_estado when 'pendiente' then 'desbloqueada' else p_estado end,
    v_motivo
  );
end;
$$;
revoke execute on function public.cambiar_estado_tarea(bigint, text, text) from public, anon;
grant execute on function public.cambiar_estado_tarea(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6) cambiar_plazo_tarea: solo admin, solo tareas abiertas, a una fecha
-- futura y distinta. El retraso se calcula siempre contra la vigente.
-- ---------------------------------------------------------------------
create or replace function public.cambiar_plazo_tarea(p_tarea_id bigint, p_vence timestamp)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_estado text;
  v_antes  timestamptz;
  v_nuevo  timestamptz;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if not (select private.es_admin()) then
    -- Un empleado no puede ni saber si la tarea existe.
    if private.es_mi_tarea(p_tarea_id) then
      raise exception 'solo_admin';
    end if;
    raise exception 'tarea_no_encontrada';
  end if;

  select t.estado, t.vence_en into v_estado, v_antes
    from public.tareas t
   where t.id = p_tarea_id
     for update;
  if not found then
    raise exception 'tarea_no_encontrada';
  end if;
  if v_estado not in ('pendiente', 'bloqueada') then
    raise exception 'transicion_invalida';
  end if;
  if p_vence is null then
    raise exception 'plazo_pasado';
  end if;
  v_nuevo := private.hora_ar(p_vence);
  if v_nuevo <= now() then
    raise exception 'plazo_pasado';
  end if;
  if v_nuevo = v_antes then
    raise exception 'plazo_igual';
  end if;

  update public.tareas t
     set vence_en = v_nuevo, actualizado_en = now()
   where t.id = p_tarea_id;

  perform private.anotar_evento_tarea(p_tarea_id, 'plazo_cambiado', null, v_antes, v_nuevo);
end;
$$;
revoke execute on function public.cambiar_plazo_tarea(bigint, timestamp) from public, anon;
grant execute on function public.cambiar_plazo_tarea(bigint, timestamp) to authenticated;
