-- =====================================================================
-- Presencia (04/12, spec docs/SPEC_PRESENCIA.md §5–§9, plan docs/PLAN_PRESENCIA.md)
-- Migración 2: horarios con historial, excepciones y feriados.
--
-- Tablas nuevas (RLS + escritura SOLO por RPC `horario_*` / `feriado_*`;
-- admin lee todo; el empleado lee solo lo suyo; revoke de anon):
--   - horarios: configuración (nombre, tolerancias, almuerzo, archivado_en).
--   - horario_dias: ventana por día ISO 1–7; salida > entrada; sin turnos
--     que cruzan medianoche (spec §3); unique(horario_id, dia).
--   - horario_asignaciones: historial por persona; valid_from inclusive;
--     valid_to EXCLUSIVO ('[)'); una sola vigente por persona;
--     unique(perfil_id, valid_from); anti-solapamiento.
--       Anti-solapamiento mecanismo: FALLBACK trigger
--       BEFORE INSERT OR UPDATE + pg_advisory_xact_lock (btree_gist NO
--       disponible en PGlite; ver plan Preflight ruling §13.1). El check
--       verifica `daterange(valid_from, valid_to, '[)') && ...`.
--   - horario_excepciones: por persona y fecha; tipo trabaja|libre|feriado;
--     'trabaja' exige entrada/salida con salida > entrada; unique(perfil,fecha).
--   - feriados: fecha global + motivo.
--
-- RPCs (security definer, search_path = '', permiso admin PRIMERO, códigos
-- cortos, revoke + grant, comment on; sin service_role; nada en logs):
--   horario_guardar, horario_dias_guardar, horario_archivar, horario_asignar,
--   horario_asignacion_anular, horario_excepcion_guardar,
--   horario_excepcion_borrar, feriado_guardar, feriado_borrar.
--
-- presencia_latida: redeclarada con create or replace (NO se edita la
-- migración 1): se conserva TODO el comportamiento previo (reloj del servidor,
-- corte por hueco >120 s con ended_at = last_heartbeat_at, corte por día
-- calendario America/Argentina/Buenos_Aires, acumulación active/inactive,
-- rutas con/sin sesión abierta, sesión nueva o reabierta) y se agrega:
--   p_lat / p_lng se DESCARTAN (quedan null; no se pasa fuente a 'gps') si
--   `now()` cae FUERA de la ventana del día vigente:
--     - se resuelve el horario vigente para hoy (horario_asignaciones +
--       horario_dias) con horario_dias.dia = extract(isodow de hoy AR);
--     - no hay horario_dias para ese día (o no hay asignación vigente) →
--       se descartan;
--     - hora actual AR fuera de [entrada - tolerancia_llegada_min,
--       salida + tolerancia_salida_min] → se descartan.
--   Las excepciones/feriados no alteran este check mínimo (spec Task 2).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tablas
-- ---------------------------------------------------------------------
create table public.horarios (
  id                     bigint generated always as identity primary key,
  nombre                 text not null check (char_length(trim(nombre)) between 1 and 80),
  tolerancia_llegada_min integer not null default 0 check (tolerancia_llegada_min >= 0),
  tolerancia_salida_min  integer not null default 0 check (tolerancia_salida_min >= 0),
  almuerzo_desde         time,
  almuerzo_hasta         time,
  descontar_almuerzo     boolean not null default false,
  archivado_en           timestamptz,
  check (
    (almuerzo_desde is null and almuerzo_hasta is null)
    or (
      almuerzo_desde is not null
      and almuerzo_hasta is not null
      and almuerzo_hasta > almuerzo_desde
    )
  )
);

comment on table public.horarios is
  'Horarios de presencia: nombre, tolerancias, almuerzo y archivado. Solo se escribe por RPC horario_*.';
comment on column public.horarios.tolerancia_llegada_min is 'Minutos de tolerancia para la llegada; no reduce minutos esperados.';
comment on column public.horarios.tolerancia_salida_min is 'Minutos de tolerancia para la salida; no reduce minutos esperados.';
comment on column public.horarios.almuerzo_desde is 'Inicio de la franja de almuerzo (opcional); salida/entrada por día no se ve afectada.';
comment on column public.horarios.almuerzo_hasta is 'Fin de la franja de almuerzo (opcional); exige almuerzo_desde y ser posterior.';
comment on column public.horarios.descontar_almuerzo is 'Si es true, se descuenta solo el solapamiento real con la franja.';
comment on column public.horarios.archivado_en is 'Fecha/hora de archivado; null = activo.';

create table public.horario_dias (
  horario_id bigint not null references public.horarios (id) on delete cascade,
  dia        smallint not null check (dia between 1 and 7),
  entrada    time not null,
  salida     time not null check (salida > entrada),
  unique (horario_id, dia)
);

comment on table public.horario_dias is
  'Días y ventanas del horario. dia ISO 1–7 (lunes..domingo); entrada/salida time; salida > entrada; sin cruzar medianoche.';
comment on column public.horario_dias.dia is 'Día ISO de la semana: 1 = lunes ... 7 = domingo.';
comment on column public.horario_dias.entrada is 'Hora de entrada del día.';
comment on column public.horario_dias.salida is 'Hora de salida del día; exige salida > entrada.';

create table public.horario_asignaciones (
  perfil_id  uuid not null references public.perfiles (id),
  horario_id bigint not null references public.horarios (id),
  valid_from date not null,
  valid_to   date,
  unique (perfil_id, valid_from),
  check (valid_to is null or valid_to > valid_from)
);

comment on table public.horario_asignaciones is
  'Asignación de horario por persona con historial. valid_from inclusive; valid_to EXCLUSIVO; null = sin fin. Una sola vigente por persona; anti-solapamiento.';
comment on column public.horario_asignaciones.perfil_id is 'Persona (perfiles.id).';
comment on column public.horario_asignaciones.horario_id is 'Horario asignado (horarios.id).';
comment on column public.horario_asignaciones.valid_from is 'Fecha desde la que aplica (inclusive).';
comment on column public.horario_asignaciones.valid_to is 'Fecha hasta la que aplica (exclusive; null = sin fin). Rango ''[)''.';

create index horario_asignaciones_horario_idx on public.horario_asignaciones (horario_id);
create index horario_asignaciones_vigente_idx on public.horario_asignaciones (perfil_id, valid_from, valid_to);

create table public.horario_excepciones (
  perfil_id uuid not null references public.perfiles (id),
  fecha     date not null,
  tipo      text not null check (tipo in ('trabaja', 'libre', 'feriado')),
  entrada   time,
  salida    time,
  unique (perfil_id, fecha)
);

comment on table public.horario_excepciones is
  'Excepciones por persona y fecha. tipo trabaja|libre|feriado. ''trabaja'' exige entrada/salida con salida > entrada; otros tipos van null.';
comment on column public.horario_excepciones.tipo is 'trabaja | libre | feriado.';
comment on column public.horario_excepciones.entrada is 'Entrada propia del día si tipo = trabaja; si no, null.';
comment on column public.horario_excepciones.salida is 'Salida propia del día si tipo = trabaja; si no, null; exige salida > entrada.';

create table public.feriados (
  fecha  date primary key,
  motivo text
);

comment on table public.feriados is 'Feriados globales cargados a mano; no cuentan como ausencia.';
comment on column public.feriados.motivo is 'Motivo opcional del feriado.';

-- ---------------------------------------------------------------------
-- Anti-solapamiento FALLBACK (btree_gist no disponible en PGlite):
-- trigger BEFORE INSERT/UPDATE + pg_advisory_xact_lock por perfil.
-- Semántica de rango daterange(valid_from, valid_to, '[)') WITH &&.
-- ---------------------------------------------------------------------
create or replace function private.horario_asignaciones_sin_solapar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- serializa por persona dentro de la transacción (sin extensión btree_gist)
  perform pg_advisory_xact_lock(hashtextextended(new.perfil_id::text, 0));

  if exists (
    select 1
      from public.horario_asignaciones ha
     where ha.perfil_id = new.perfil_id
       and not (ha.perfil_id = new.perfil_id and ha.valid_from = new.valid_from)
       and daterange(ha.valid_from, ha.valid_to, '[)')
        && daterange(new.valid_from, new.valid_to, '[)')
  ) then
    raise exception 'horario_asignacion_solapada';
  end if;

  return new;
end;
$$;

revoke execute on function private.horario_asignaciones_sin_solapar() from public, anon, authenticated;
comment on function private.horario_asignaciones_sin_solapar() is
  'Anti-solapamiento de horario_asignaciones (fallback sin btree_gist): advisory lock por perfil + check daterange ''[)''. Rechaza rangos que se solapan; permite contiguas.';

create trigger horario_asignaciones_sin_solapar
  before insert or update on public.horario_asignaciones
  for each row execute function private.horario_asignaciones_sin_solapar();

-- ---------------------------------------------------------------------
-- 2) RLS + privilegios mínimos: lectura; escritura solo por RPC
-- ---------------------------------------------------------------------
alter table public.horarios enable row level security;
alter table public.horario_dias enable row level security;
alter table public.horario_asignaciones enable row level security;
alter table public.horario_excepciones enable row level security;
alter table public.feriados enable row level security;

revoke all on public.horarios from public, anon, authenticated;
revoke all on public.horario_dias from public, anon, authenticated;
revoke all on public.horario_asignaciones from public, anon, authenticated;
revoke all on public.horario_excepciones from public, anon, authenticated;
revoke all on public.feriados from public, anon, authenticated;

grant select on public.horarios to authenticated;
grant select on public.horario_dias to authenticated;
grant select on public.horario_asignaciones to authenticated;
grant select on public.horario_excepciones to authenticated;
grant select on public.feriados to authenticated;

create policy "horarios: ver los asignados o admin" on public.horarios
  for select to authenticated
  using (
    (select private.es_admin())
    or exists (
      select 1 from public.horario_asignaciones ha
       where ha.horario_id = horarios.id
         and ha.perfil_id = (select auth.uid())
    )
  );

create policy "horario_dias: ver los asignados o admin" on public.horario_dias
  for select to authenticated
  using (
    (select private.es_admin())
    or exists (
      select 1 from public.horario_asignaciones ha
       where ha.horario_id = horario_dias.horario_id
         and ha.perfil_id = (select auth.uid())
    )
  );

create policy "horario_asignaciones: ver las propias o admin" on public.horario_asignaciones
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));

create policy "horario_excepciones: ver las propias o admin" on public.horario_excepciones
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));

create policy "feriados: ver todos" on public.feriados
  for select to authenticated
  using (true);

-- ---------------------------------------------------------------------
-- 3) RPCs (security definer, search_path = '', permiso admin PRIMERO)
-- ---------------------------------------------------------------------

-- Alta o edición de un horario.
create or replace function public.horario_guardar(
  p_id bigint default null,
  p_nombre text default null,
  p_tolerancia_llegada_min integer default 0,
  p_tolerancia_salida_min integer default 0,
  p_almuerzo_desde time default null,
  p_almuerzo_hasta time default null,
  p_descontar_almuerzo boolean default false
) returns public.horarios
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text;
  v_fila   public.horarios;
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  v_nombre := trim(coalesce(p_nombre, ''));
  if v_nombre = '' or char_length(v_nombre) > 80 then
    raise exception 'nombre_invalido';
  end if;
  if coalesce(p_tolerancia_llegada_min, 0) < 0 then
    raise exception 'tolerancia_invalida';
  end if;
  if coalesce(p_tolerancia_salida_min, 0) < 0 then
    raise exception 'tolerancia_invalida';
  end if;
  if (p_almuerzo_desde is null) <> (p_almuerzo_hasta is null) then
    raise exception 'almuerzo_invalido';
  end if;
  if p_almuerzo_desde is not null and p_almuerzo_hasta <= p_almuerzo_desde then
    raise exception 'almuerzo_invalido';
  end if;

  if p_id is null then
    insert into public.horarios (
      nombre, tolerancia_llegada_min, tolerancia_salida_min,
      almuerzo_desde, almuerzo_hasta, descontar_almuerzo
    ) values (
      v_nombre, coalesce(p_tolerancia_llegada_min, 0), coalesce(p_tolerancia_salida_min, 0),
      p_almuerzo_desde, p_almuerzo_hasta, coalesce(p_descontar_almuerzo, false)
    )
    returning * into v_fila;
  else
    update public.horarios
       set nombre                 = v_nombre,
           tolerancia_llegada_min = coalesce(p_tolerancia_llegada_min, 0),
           tolerancia_salida_min  = coalesce(p_tolerancia_salida_min, 0),
           almuerzo_desde         = p_almuerzo_desde,
           almuerzo_hasta         = p_almuerzo_hasta,
           descontar_almuerzo     = coalesce(p_descontar_almuerzo, false)
     where id = p_id
    returning * into v_fila;
    if not found then
      raise exception 'horario_no_encontrado';
    end if;
  end if;

  return v_fila;
end;
$$;

revoke execute on function public.horario_guardar(bigint, text, integer, integer, time, time, boolean)
  from public, anon, authenticated;
grant execute on function public.horario_guardar(bigint, text, integer, integer, time, time, boolean)
  to authenticated;
comment on function public.horario_guardar(bigint, text, integer, integer, time, time, boolean) is
  'Solo admins activos: alta (p_id null) o edición de un horario. Nombre, tolerancias, almuerzo, descontar. Códigos cortos.';

-- Reemplaza los días (1–7) del horario. p_dias: [{dia, entrada, salida}].
create or replace function public.horario_dias_guardar(
  p_horario_id bigint,
  p_dias jsonb
) returns setof public.horario_dias
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item    jsonb;
  v_dia     integer;
  v_entrada time;
  v_salida  time;
  v_dias    jsonb;
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_horario_id is null or not exists (select 1 from public.horarios h where h.id = p_horario_id) then
    raise exception 'horario_no_encontrado';
  end if;

  v_dias := coalesce(p_dias, '[]'::jsonb);
  if jsonb_typeof(v_dias) <> 'array' then
    raise exception 'dias_invalidos';
  end if;

  -- validar antes de tocar nada
  for v_item in select value from jsonb_array_elements(v_dias) loop
    if coalesce(jsonb_typeof(v_item), 'null') <> 'object' then
      raise exception 'dia_invalido';
    end if;
    begin
      v_dia := (v_item ->> 'dia')::integer;
      v_entrada := (v_item ->> 'entrada')::time;
      v_salida := (v_item ->> 'salida')::time;
    exception when others then
      raise exception 'dia_invalido';
    end;
    if v_dia is null or v_dia < 1 or v_dia > 7 then
      raise exception 'dia_invalido';
    end if;
    if v_entrada is null or v_salida is null then
      raise exception 'dia_invalido';
    end if;
    if v_salida <= v_entrada then
      raise exception 'salida_no_mayor';
    end if;
  end loop;

  delete from public.horario_dias where horario_id = p_horario_id;

  insert into public.horario_dias (horario_id, dia, entrada, salida)
  select p_horario_id,
         (value ->> 'dia')::integer,
         (value ->> 'entrada')::time,
         (value ->> 'salida')::time
    from jsonb_array_elements(v_dias);

  return query
    select * from public.horario_dias
     where horario_id = p_horario_id
     order by dia;
end;
$$;

revoke execute on function public.horario_dias_guardar(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.horario_dias_guardar(bigint, jsonb) to authenticated;
comment on function public.horario_dias_guardar(bigint, jsonb) is
  'Solo admins activos: reemplaza los días del horario. p_dias [{dia 1-7, entrada, salida}]; exige salida > entrada; uno por día.';

-- Archiva un horario (no se borra; no se asigna a nuevos).
create or replace function public.horario_archivar(p_horario_id bigint)
returns public.horarios
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fila public.horarios;
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_horario_id is null then
    raise exception 'horario_no_encontrado';
  end if;

  update public.horarios
     set archivado_en = coalesce(archivado_en, now())
   where id = p_horario_id
  returning * into v_fila;
  if not found then
    raise exception 'horario_no_encontrado';
  end if;

  return v_fila;
end;
$$;

revoke execute on function public.horario_archivar(bigint) from public, anon, authenticated;
grant execute on function public.horario_archivar(bigint) to authenticated;
comment on function public.horario_archivar(bigint) is
  'Solo admins activos: marca el horario como archivado_en=now() (no lo borra; no toca asignaciones).';

-- Asignación masiva: p_perfiles uuid[] y/o p_area_id; p_desde con fecha de efectividad.
-- Cierra la asignación anterior vigente con valid_to = p_desde y crea la nueva
-- con valid_from = p_desde y valid_to null; valid_to es EXCLUSIVO ('[)').
create or replace function public.horario_asignar(
  p_perfiles uuid[],
  p_area_id bigint,
  p_horario_id bigint,
  p_desde date
) returns setof public.horario_asignaciones
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perfiles   uuid[] := array[]::uuid[];
  v_perfil_id  uuid;
  v_pasado     uuid[];
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_desde is null then
    raise exception 'fecha_invalida';
  end if;

  if p_horario_id is null
     or not exists (
       select 1 from public.horarios h
        where h.id = p_horario_id and h.archivado_en is null
     ) then
    raise exception 'horario_invalido';
  end if;

  -- perfiles individuales + (opcional) área entera; sin nulos; sin repetidos
  select coalesce(array_agg(distinct x), array[]::uuid[])
    into v_perfiles
    from unnest(coalesce(p_perfiles, array[]::uuid[])) x
   where x is not null;

  if p_area_id is not null then
    for v_perfil_id in
      select pa.perfil_id
        from public.perfil_areas pa
       where pa.area_id = p_area_id
    loop
      if not (v_perfil_id = any (v_perfiles)) then
        v_perfiles := array_append(v_perfiles, v_perfil_id);
      end if;
    end loop;
  end if;

  if coalesce(array_length(v_perfiles, 1), 0) = 0 then
    raise exception 'sin_perfiles';
  end if;

  -- validar perfiles existentes
  select coalesce(array_agg(x), array[]::uuid[])
    into v_pasado
    from unnest(v_perfiles) x
   where not exists (select 1 from public.perfiles p where p.id = x);
  if coalesce(array_length(v_pasado, 1), 0) > 0 then
    raise exception 'perfil_invalido';
  end if;

  foreach v_perfil_id in array v_perfiles loop
    -- si ya hay una asignación que arranca ese día, se reemplaza
    delete from public.horario_asignaciones ha
     where ha.perfil_id = v_perfil_id
       and ha.valid_from = p_desde;

    -- cerrar la vigente/solapada anterior desde p_desde
    update public.horario_asignaciones ha
       set valid_to = p_desde
     where ha.perfil_id = v_perfil_id
       and ha.valid_from < p_desde
       and (ha.valid_to is null or ha.valid_to > p_desde);

    insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to)
    values (v_perfil_id, p_horario_id, p_desde, null);
  end loop;

  return query
    select ha.* from public.horario_asignaciones ha
     where ha.perfil_id = any (v_perfiles)
       and ha.valid_from = p_desde;
end;
$$;

revoke execute on function public.horario_asignar(uuid[], bigint, bigint, date) from public, anon, authenticated;
grant execute on function public.horario_asignar(uuid[], bigint, bigint, date) to authenticated;
comment on function public.horario_asignar(uuid[], bigint, bigint, date) is
  'Solo admins activos: asigna p_horario_id a p_perfiles[] y/o a todo un p_area_id desde p_desde. Cierra la anterior con valid_to=p_desde; crea la nueva con valid_from=p_desde; valid_to exclusivo; sin solapar.';

-- Anula (quita) una asignación puntual identificada por perfil + valid_from.
create or replace function public.horario_asignacion_anular(p_perfil_id uuid, p_valid_from date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_perfil_id is null or p_valid_from is null then
    raise exception 'asignacion_no_encontrada';
  end if;

  delete from public.horario_asignaciones ha
   where ha.perfil_id = p_perfil_id
     and ha.valid_from = p_valid_from;
  if not found then
    raise exception 'asignacion_no_encontrada';
  end if;
end;
$$;

revoke execute on function public.horario_asignacion_anular(uuid, date) from public, anon, authenticated;
grant execute on function public.horario_asignacion_anular(uuid, date) to authenticated;
comment on function public.horario_asignacion_anular(uuid, date) is
  'Solo admins activos: quita la asignación de perfil con valid_from = p_valid_from. No borra historial ajeno.';

-- Excepción por persona y fecha. tipo trabaja|libre|feriado.
create or replace function public.horario_excepcion_guardar(
  p_perfil_id uuid,
  p_fecha date,
  p_tipo text,
  p_entrada time default null,
  p_salida time default null
) returns public.horario_excepciones
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fila public.horario_excepciones;
  v_tipo text;
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_perfil_id is null or not exists (select 1 from public.perfiles p where p.id = p_perfil_id) then
    raise exception 'perfil_invalido';
  end if;
  if p_fecha is null then
    raise exception 'fecha_invalida';
  end if;

  v_tipo := trim(coalesce(p_tipo, ''));
  if v_tipo not in ('trabaja', 'libre', 'feriado') then
    raise exception 'tipo_invalido';
  end if;

  if v_tipo = 'trabaja' then
    if p_entrada is null or p_salida is null then
      raise exception 'entrada_salida_invalida';
    end if;
    if p_salida <= p_entrada then
      raise exception 'salida_no_mayor';
    end if;
  end if;

  insert into public.horario_excepciones (perfil_id, fecha, tipo, entrada, salida)
  values (
    p_perfil_id, p_fecha, v_tipo,
    case when v_tipo = 'trabaja' then p_entrada else null end,
    case when v_tipo = 'trabaja' then p_salida else null end
  )
  on conflict (perfil_id, fecha) do update
     set tipo    = excluded.tipo,
         entrada = excluded.entrada,
         salida  = excluded.salida
  returning * into v_fila;

  return v_fila;
end;
$$;

revoke execute on function public.horario_excepcion_guardar(uuid, date, text, time, time) from public, anon, authenticated;
grant execute on function public.horario_excepcion_guardar(uuid, date, text, time, time) to authenticated;
comment on function public.horario_excepcion_guardar(uuid, date, text, time, time) is
  'Solo admins activos: upsert de excepción por persona y fecha. tipo trabaja|libre|feriado; trabaja exige entrada/salida salida>entrada.';

create or replace function public.horario_excepcion_borrar(p_perfil_id uuid, p_fecha date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_perfil_id is null or p_fecha is null then
    raise exception 'fecha_invalida';
  end if;

  delete from public.horario_excepciones ha
   where ha.perfil_id = p_perfil_id
     and ha.fecha = p_fecha;
end;
$$;

revoke execute on function public.horario_excepcion_borrar(uuid, date) from public, anon, authenticated;
grant execute on function public.horario_excepcion_borrar(uuid, date) to authenticated;
comment on function public.horario_excepcion_borrar(uuid, date) is
  'Solo admins activos: quita la excepción de perfil en fecha. Sin excepción, no rompe.';

-- Feriado global.
create or replace function public.feriado_guardar(p_fecha date, p_motivo text default null)
returns public.feriados
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fila public.feriados;
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_fecha is null then
    raise exception 'fecha_invalida';
  end if;

  insert into public.feriados (fecha, motivo)
  values (p_fecha, nullif(trim(coalesce(p_motivo, '')), ''))
  on conflict (fecha) do update
     set motivo = excluded.motivo
  returning * into v_fila;

  return v_fila;
end;
$$;

revoke execute on function public.feriado_guardar(date, text) from public, anon, authenticated;
grant execute on function public.feriado_guardar(date, text) to authenticated;
comment on function public.feriado_guardar(date, text) is
  'Solo admins activos: upsert de feriado global (fecha + motivo opcional).';

create or replace function public.feriado_borrar(p_fecha date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_fecha is null then
    raise exception 'fecha_invalida';
  end if;

  delete from public.feriados f where f.fecha = p_fecha;
end;
$$;

revoke execute on function public.feriado_borrar(date) from public, anon, authenticated;
grant execute on function public.feriado_borrar(date) to authenticated;
comment on function public.feriado_borrar(date) is
  'Solo admins activos: quita un feriado global. Sin feriado, no rompe.';

-- ---------------------------------------------------------------------
-- presencia_latida redeclarada (create or replace): todo lo anterior +
-- descarte de coordenadas fuera de horario. SIN tocar la migración 1.
-- ---------------------------------------------------------------------
create or replace function public.presencia_latida(
  p_visible boolean,
  p_lat double precision,
  p_lng double precision
) returns public.presencia_sesiones
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_visible   boolean;
  v_ahora     timestamptz;
  v_sesion    public.presencia_sesiones;
  v_hueco     numeric;
  v_delta     numeric;
  v_dia_antes date;
  v_dia_ahora date;
  v_recibio_coord boolean;
  v_guardar_coord boolean;
  v_en_horario    boolean := false;
  v_zona          text := 'America/Argentina/Buenos_Aires';
  v_dia_semana    integer;
  v_hora_dia      record;
  v_ahora_local   timestamp;
  v_inicio        timestamp;
  v_fin           timestamp;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_visible   := coalesce(p_visible, false);
  v_ahora     := now();
  v_recibio_coord := p_lat is not null and p_lng is not null;

  -- ¿estamos dentro de la ventana del día vigente (con tolerancias)?
  if v_recibio_coord then
    v_dia_ahora := (v_ahora at time zone v_zona)::date;
    v_dia_semana := extract(isodow from v_dia_ahora)::integer;
    v_ahora_local := v_ahora at time zone v_zona;

    select hd.dia, hd.entrada, hd.salida,
           h.tolerancia_llegada_min, h.tolerancia_salida_min
      into v_hora_dia
      from public.horario_asignaciones ha
      join public.horarios h on h.id = ha.horario_id
      join public.horario_dias hd on hd.horario_id = ha.horario_id
       and hd.dia = v_dia_semana
     where ha.perfil_id = v_uid
       and ha.valid_from <= v_dia_ahora
       and (ha.valid_to is null or ha.valid_to > v_dia_ahora)
     limit 1;

    if found then
      v_inicio := v_dia_ahora + v_hora_dia.entrada - make_interval(mins => v_hora_dia.tolerancia_llegada_min);
      v_fin   := v_dia_ahora + v_hora_dia.salida  + make_interval(mins => v_hora_dia.tolerancia_salida_min);
      v_en_horario := v_ahora_local >= v_inicio and v_ahora_local <= v_fin;
    end if;
  else
    v_dia_ahora := (v_ahora at time zone v_zona)::date;
  end if;

  v_guardar_coord := v_recibio_coord and v_en_horario;

  select s.* into v_sesion
    from public.presencia_sesiones s
   where s.perfil_id = v_uid and s.ended_at is null
   order by s.started_at desc, s.id desc
   limit 1
     for update;

  -- sin sesión abierta: abrir una nueva (no contar nada todavía)
  if not found then
    insert into public.presencia_sesiones (
      perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at,
      active_seconds, inactive_seconds, ip, ciudad, provincia, pais, lat, lng, fuente
    ) values (
      v_uid, v_ahora, null, v_ahora,
      case when v_visible then v_ahora else null end,
      0, 0, null, null, null, null,
      case when v_guardar_coord then p_lat else null end,
      case when v_guardar_coord then p_lng else null end,
      case when v_guardar_coord then 'gps' else 'ninguna' end
    )
    returning * into v_sesion;
    return v_sesion;
  end if;

  v_hueco := extract(epoch from (v_ahora - v_sesion.last_heartbeat_at));
  v_dia_antes := (v_sesion.last_heartbeat_at at time zone v_zona)::date;
  -- v_dia_ahora ya está calculado; mantener nombre de Task 1
  v_dia_ahora := (v_ahora at time zone v_zona)::date;

  -- corte por hueco >120 s o por cambio de día calendario: cerrar y abrir otra; sin contar el hueco
  if v_hueco > 120 or v_dia_ahora <> v_dia_antes then
    update public.presencia_sesiones
       set ended_at = v_sesion.last_heartbeat_at
     where id = v_sesion.id;

    insert into public.presencia_sesiones (
      perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at,
      active_seconds, inactive_seconds, ip, ciudad, provincia, pais, lat, lng, fuente
    ) values (
      v_uid, v_ahora, null, v_ahora,
      case when v_visible then v_ahora else null end,
      0, 0,
      v_sesion.ip, v_sesion.ciudad, v_sesion.provincia, v_sesion.pais,
      case when v_guardar_coord then p_lat else v_sesion.lat end,
      case when v_guardar_coord then p_lng else v_sesion.lng end,
      case when v_guardar_coord then 'gps' else v_sesion.fuente end
    )
    returning * into v_sesion;
    return v_sesion;
  end if;

  -- acumular el delta con el reloj del servidor
  v_delta := greatest(v_hueco, 0);
  update public.presencia_sesiones
     set last_heartbeat_at = v_ahora,
         last_visible_at   = case when v_visible then v_ahora else last_visible_at end,
         active_seconds    = active_seconds + case when v_visible then v_delta else 0 end,
         inactive_seconds  = inactive_seconds + case when v_visible then 0 else v_delta end,
         lat               = case when v_guardar_coord then p_lat else lat end,
         lng               = case when v_guardar_coord then p_lng else lng end,
         fuente            = case when v_guardar_coord then 'gps' else fuente end
   where id = v_sesion.id
   returning * into v_sesion;

  return v_sesion;
end;
$$;

revoke execute on function public.presencia_latida(boolean, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.presencia_latida(boolean, double precision, double precision)
  to authenticated;
comment on function public.presencia_latida(boolean, double precision, double precision) is
  'Latido con reloj del servidor; acumula delta; corta por hueco >120 s o día calendario AR; conserva todo lo previo; guarda p_lat/p_lng (fuente gps) SOLO si now() cae dentro de [entrada - tolerancia_llegada, salida + tolerancia_salida] del día vigente; si no hay horario_dias ese día o se está fuera de ventana, se descartan.';
