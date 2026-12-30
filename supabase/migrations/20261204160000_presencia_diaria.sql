-- =====================================================================
-- Presencia (04/12, spec docs/SPEC_PRESENCIA.md §5–§9, plan docs/PLAN_PRESENCIA.md)
-- Migración 3: presencia_diaria + presencia_guardar_diaria + presencia_reporte
-- + presencia_limpieza_hoy (gate diario). 
--
-- presencia_diaria: agregado por persona y día CERRADO (y hoy recalculado),
-- YA CALCULADO EN TS (src/lib/presencia/materializar.ts); acá solo se persiste
-- lo que el llamador manda. Upsert por (perfil_id, fecha). Sin recálculo en
-- SQL. Retención indefinida. Sin datos de afiliados; sin coordenadas.
--
-- RPCs (security definer, search_path = '', permiso PRIMERO, códigos cortos,
-- revoke + grant + comment on; sin service_role; nada en logs):
--   presencia_guardar_diaria(p_filas jsonb)
--     admin: cualquier fila; no admin: SOLO filas suyas (los días cerrados
--     propios se auto-sanan si el admin no abrió el portal). `perfil_id` nunca
--     sale del cliente para un no admin: se exige perfil_id = auth.uid().
--   presencia_reporte(p_desde, p_hasta) (solo admins activos)
--     filas de presencia_diaria + datos de perfil; rango inclusivo.
--   presencia_limpieza_hoy()
--     ¿presencia_limpieza ya tiene hoy? (gate diario; ver presencia_iniciar).
--
-- presencia_limpieza controla la purga diaria; `presencia_limpiar` registra la
-- fecha. El gate diario materializa días cerrados pendientes ANTES de limpiar
-- (flujo en src/lib/presencia.ts; spec §5 P0 Privacidad y retención).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) presencia_diaria
-- ---------------------------------------------------------------------
create table public.presencia_diaria (
  perfil_id         uuid not null references public.perfiles (id),
  fecha             date not null,
  minutos_total     double precision not null default 0 check (minutos_total >= 0),
  minutos_activo    double precision not null default 0 check (minutos_activo >= 0),
  minutos_inactivo  double precision not null default 0 check (minutos_inactivo >= 0),
  minutos_esperados double precision not null default 0 check (minutos_esperados >= 0),
  primera_vista     timestamptz,
  ultima_vista      timestamptz,
  estado            text not null check (
    estado in (
      'feriado',
      'libre',
      'sin_horario',
      'ausente',
      'llegada_tarde',
      'salida_anticipada',
      'incompleto',
      'a_tiempo'
    )
  ),
  cumplimiento_pct  integer check (cumplimiento_pct is null or (cumplimiento_pct between 0 and 100)),
  primary key (perfil_id, fecha)
);

comment on table public.presencia_diaria is
  'Presencia diaria por persona y día, calculada en TS (materializar.ts); persistida solo por RPC presencia_guardar_diaria. Retención indefinida; sin PII.';
comment on column public.presencia_diaria.perfil_id is 'Perfil (perfiles.id).';
comment on column public.presencia_diaria.fecha is 'Día calendario en America/Argentina/Buenos_Aires.';
comment on column public.presencia_diaria.minutos_total is 'Minutos conectados menos solapamiento real de almuerzo.';
comment on column public.presencia_diaria.minutos_activo is 'Minutos con pestaña visible (aproporcionados por día).';
comment on column public.presencia_diaria.minutos_inactivo is 'Minutos con pestaña no visible (aproporcionados por día).';
comment on column public.presencia_diaria.minutos_esperados is 'Minutos esperados del día según horario vigente + excepciones + feriados.';
comment on column public.presencia_diaria.primera_vista is 'Primer instante conectado del día.';
comment on column public.presencia_diaria.ultima_vista is 'Último instante conectado del día.';
comment on column public.presencia_diaria.estado is
  'feriado > libre > sin_horario > ausente > llegada_tarde > salida_anticipada > incompleto > a_tiempo.';
comment on column public.presencia_diaria.cumplimiento_pct is 'round(100 * reales / esperados) tope 100; null sin esperados.';

create index presencia_diaria_fecha_idx on public.presencia_diaria (fecha);

-- ---------------------------------------------------------------------
-- 2) RLS + privilegios mínimos: lectura; escritura solo por RPC
-- ---------------------------------------------------------------------
alter table public.presencia_diaria enable row level security;

revoke all on public.presencia_diaria from public, anon, authenticated;

grant select (
  perfil_id, fecha, minutos_total, minutos_activo, minutos_inactivo,
  minutos_esperados, primera_vista, ultima_vista, estado, cumplimiento_pct
) on public.presencia_diaria to authenticated;

create policy "presencia_diaria: ver las propias o admin" on public.presencia_diaria
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));

-- ---------------------------------------------------------------------
-- 3) RPC presencia_guardar_diaria
-- ---------------------------------------------------------------------
create or replace function public.presencia_guardar_diaria(p_filas jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_admin     boolean;
  v_fila      jsonb;
  v_perfil_id uuid;
  v_fecha     date;
  v_estado    text;
  v_total     double precision;
  v_activo    double precision;
  v_inactivo  double precision;
  v_esperados double precision;
  v_primera   timestamptz;
  v_ultima    timestamptz;
  v_cumpl     integer;
  v_campo     text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_admin := (select private.es_admin());

  if p_filas is null then
    return;
  end if;
  if jsonb_typeof(p_filas) <> 'array' then
    raise exception 'filas_invalidas';
  end if;

  for v_fila in select value from jsonb_array_elements(p_filas) loop
    if coalesce(jsonb_typeof(v_fila), 'null') <> 'object' then
      raise exception 'fila_invalida';
    end if;

    -- perfil_id ------------------------------------------------------
    begin
      v_perfil_id := nullif(trim(coalesce(v_fila ->> 'perfil_id', '')), '')::uuid;
    exception when others then
      raise exception 'perfil_invalido';
    end;
    if v_perfil_id is null then
      raise exception 'perfil_invalido';
    end if;
    if not v_admin and v_perfil_id <> v_uid then
      raise exception 'no_autorizado';
    end if;
    if not exists (select 1 from public.perfiles p where p.id = v_perfil_id) then
      raise exception 'perfil_invalido';
    end if;

    -- fecha ----------------------------------------------------------
    begin
      v_fecha := (v_fila ->> 'fecha')::date;
    exception when others then
      raise exception 'fecha_invalida';
    end;
    if v_fecha is null then
      raise exception 'fecha_invalida';
    end if;

    -- minutos (números no negativos; NaN/Infinito rechazados) -------
    v_campo := 'minutos_total';
    begin
      v_total := (v_fila ->> v_campo)::double precision;
    exception when others then
      raise exception 'minutos_invalidos';
    end;
    if v_total is null or v_total < 0 or v_total::text in ('NaN', 'Infinity', '-Infinity') then
      raise exception 'minutos_invalidos';
    end if;

    v_campo := 'minutos_activo';
    begin
      v_activo := (v_fila ->> v_campo)::double precision;
    exception when others then
      raise exception 'minutos_invalidos';
    end;
    if v_activo is null or v_activo < 0 or v_activo::text in ('NaN', 'Infinity', '-Infinity') then
      raise exception 'minutos_invalidos';
    end if;

    v_campo := 'minutos_inactivo';
    begin
      v_inactivo := (v_fila ->> v_campo)::double precision;
    exception when others then
      raise exception 'minutos_invalidos';
    end;
    if v_inactivo is null or v_inactivo < 0 or v_inactivo::text in ('NaN', 'Infinity', '-Infinity') then
      raise exception 'minutos_invalidos';
    end if;

    v_campo := 'minutos_esperados';
    begin
      v_esperados := (v_fila ->> v_campo)::double precision;
    exception when others then
      raise exception 'minutos_invalidos';
    end;
    if v_esperados is null or v_esperados < 0 or v_esperados::text in ('NaN', 'Infinity', '-Infinity') then
      raise exception 'minutos_invalidos';
    end if;

    -- primera/última vista (opcionales) ------------------------------
    begin
      v_primera := nullif(trim(coalesce(v_fila ->> 'primera_vista', '')), '')::timestamptz;
    exception when others then
      raise exception 'primera_vista_invalida';
    end;

    begin
      v_ultima := nullif(trim(coalesce(v_fila ->> 'ultima_vista', '')), '')::timestamptz;
    exception when others then
      raise exception 'ultima_vista_invalida';
    end;

    -- estado ---------------------------------------------------------
    v_estado := trim(coalesce(v_fila ->> 'estado', ''));
    if v_estado not in (
      'feriado', 'libre', 'sin_horario', 'ausente', 'llegada_tarde',
      'salida_anticipada', 'incompleto', 'a_tiempo'
    ) then
      raise exception 'estado_invalido';
    end if;

    -- cumplimiento_pct (opcional; null = sin esperados) -------------
    if v_fila ? 'cumplimiento_pct'
       and jsonb_typeof(v_fila -> 'cumplimiento_pct') <> 'null' then
      begin
        v_cumpl := (v_fila ->> 'cumplimiento_pct')::integer;
      exception when others then
        raise exception 'cumplimiento_invalido';
      end;
      if v_cumpl is null or v_cumpl < 0 or v_cumpl > 100 then
        raise exception 'cumplimiento_invalido';
      end if;
    else
      v_cumpl := null;
    end if;

    -- upsert ---------------------------------------------------------
    insert into public.presencia_diaria (
      perfil_id, fecha, minutos_total, minutos_activo, minutos_inactivo,
      minutos_esperados, primera_vista, ultima_vista, estado, cumplimiento_pct
    ) values (
      v_perfil_id, v_fecha, v_total, v_activo, v_inactivo,
      v_esperados, v_primera, v_ultima, v_estado, v_cumpl
    )
    on conflict (perfil_id, fecha) do update
       set minutos_total     = excluded.minutos_total,
           minutos_activo    = excluded.minutos_activo,
           minutos_inactivo  = excluded.minutos_inactivo,
           minutos_esperados = excluded.minutos_esperados,
           primera_vista     = excluded.primera_vista,
           ultima_vista      = excluded.ultima_vista,
           estado            = excluded.estado,
           cumplimiento_pct  = excluded.cumplimiento_pct;
  end loop;
end;
$$;

revoke execute on function public.presencia_guardar_diaria(jsonb) from public, anon, authenticated;
grant execute on function public.presencia_guardar_diaria(jsonb) to authenticated;
comment on function public.presencia_guardar_diaria(jsonb) is
  'Persiste filas de presencia_diaria ya calculadas en TS (upsert por perfil_id+fecha). Admin: cualquier perfil_id; no admin: solo perfil_id = auth.uid(). Validación; códigos cortos.';

-- ---------------------------------------------------------------------
-- 4) RPC presencia_reporte (solo admins activos; rango inclusivo)
-- ---------------------------------------------------------------------
create or replace function public.presencia_reporte(p_desde date, p_hasta date)
returns table (
  perfil_id     uuid,
  fecha         date,
  minutos_total     double precision,
  minutos_activo    double precision,
  minutos_inactivo  double precision,
  minutos_esperados double precision,
  primera_vista timestamptz,
  ultima_vista  timestamptz,
  estado        text,
  cumplimiento_pct integer,
  usuario       text,
  nombre        text,
  rol           text,
  activo        boolean
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'fecha_invalida';
  end if;

  return query
    select d.perfil_id,
           d.fecha,
           d.minutos_total,
           d.minutos_activo,
           d.minutos_inactivo,
           d.minutos_esperados,
           d.primera_vista,
           d.ultima_vista,
           d.estado,
           d.cumplimiento_pct,
           p.usuario,
           p.nombre,
           p.rol,
           p.activo
      from public.presencia_diaria d
      join public.perfiles p on p.id = d.perfil_id
     where d.fecha >= p_desde
       and d.fecha <= p_hasta
     order by p.nombre nulls last, p.usuario, d.fecha, d.perfil_id;
end;
$$;

revoke execute on function public.presencia_reporte(date, date) from public, anon, authenticated;
grant execute on function public.presencia_reporte(date, date) to authenticated;
comment on function public.presencia_reporte(date, date) is
  'Solo admins activos: filas de presencia_diaria + datos de perfil, rango inclusivo. Los cálculos NO se hacen acá.';

-- ---------------------------------------------------------------------
-- 5) presencia_limpieza_hoy (gate diario; ¿ya corrió hoy?)
-- ---------------------------------------------------------------------
create or replace function public.presencia_limpieza_hoy()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  return exists (
    select 1
      from public.presencia_limpieza l
     where l.ultima_corrida = private.hoy_ar()
  );
end;
$$;

revoke execute on function public.presencia_limpieza_hoy() from public, anon, authenticated;
grant execute on function public.presencia_limpieza_hoy() to authenticated;
comment on function public.presencia_limpieza_hoy() is
  '¿presencia_limpieza ya tiene hoy (día de Argentina)? Gate diario 1 corrida/día; security definer.';
