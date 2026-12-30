-- =====================================================================
-- Presencia (08/12): ola de seguridad y de coherencia. Solo AGREGA o redefine
-- funciones con create or replace; no edita las 3 migraciones de presencia.
--
--  1. presencia_limpiar y presencia_guardar_diaria: solo admin activo. Antes
--     cualquier activo podía purgar sesiones de todos o pisar días de otros.
--  2. presencia_ips: la caché pasa a ser por (perfil_id, ip). Cada perfil lee y
--     guarda solo lo suyo, ni siendo admin. Es una caché de 24 h: se borran las
--     filas viejas (>24 h). Las frescas anteriores no tienen dueño: nadie las
--     puede leer ni pisar y vencen solas en menos de 24 h; la columna no puede
--     ser NOT NULL todavía sin descartarlas, así que se exige a toda fila nueva
--     con un check NOT VALID (no revisa las existentes) y un índice único.
--  3. private.presencia_en_horario: ¿el perfil está en horario en un instante?
--     Mismo día efectivo y mismos límites que el TS (horario-fecha.ts,
--     estados.ts): feriado global > excepción > asignación vigente; ventana
--     [entrada - tolerancia de llegada, salida + tolerancia de salida]. La usan
--     presencia_iniciar y presencia_latida: fuera de horario se descartan
--     lat/lng y la fuente no queda 'gps'. Coordenadas incompletas o fuera de
--     rango se descartan sin romper. ip/ciudad/provincia/pais se acotan.
--  4. presencia_iniciar y presencia_cerrar: si la sesión abierta lleva más de
--     120 s sin latido, termina en su último latido (no suma el hueco).
--  5. presencia_diaria: estado 'en_curso' (hoy, sin terminar) y calculado_en,
--     que pone la base con now() en cada upsert (nunca el cliente). Un día
--     cerrado es definitivo solo si se calculó en una fecha posterior.
--
-- Toda función: set search_path = '', permiso primero, revoke de
-- public/anon/authenticated y recién ahí el grant que corresponda.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) presencia_ips por (perfil_id, ip)
-- ---------------------------------------------------------------------
delete from public.presencia_ips where consultado_en < now() - interval '24 hours';

alter table public.presencia_ips
  add column perfil_id uuid references public.perfiles (id) on delete cascade;

alter table public.presencia_ips drop constraint presencia_ips_pkey;

create unique index presencia_ips_perfil_ip_idx on public.presencia_ips (perfil_id, ip);

alter table public.presencia_ips
  add constraint presencia_ips_perfil_obligatorio check (perfil_id is not null) not valid;

comment on column public.presencia_ips.perfil_id is
  'Dueño de la caché (perfiles.id); sale de auth.uid(). Obligatorio en toda fila nueva (check NOT VALID); las filas anteriores sin dueño vencen solas a las 24 h.';
comment on table public.presencia_ips is
  'Caché de IP -> ciudad/país por perfil, con TTL 24 h. Sin grants; solo por RPC presencia_ip_leer/presencia_ip_guardar, y cada perfil solo ve lo suyo. Se purga a 24 h.';

-- ---------------------------------------------------------------------
-- 2) ¿Está el perfil en horario en ese instante? (helper privado)
-- ---------------------------------------------------------------------
create or replace function private.presencia_en_horario(p_perfil uuid, p_instante timestamptz)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_zona          constant text := 'America/Argentina/Buenos_Aires';
  v_local         timestamp;
  v_dia           date;
  v_horario_id    bigint;
  v_tol_llegada   integer := 0;
  v_tol_salida    integer := 0;
  v_tipo          text;
  v_exc_entrada   time;
  v_exc_salida    time;
  v_entrada       time;
  v_salida        time;
begin
  if p_perfil is null or p_instante is null then
    return false;
  end if;

  v_local := p_instante at time zone v_zona;
  v_dia := v_local::date;

  -- 1. feriado global: pisa todo (también una excepción 'trabaja')
  if exists (select 1 from public.feriados f where f.fecha = v_dia) then
    return false;
  end if;

  -- asignación vigente ese día (valid_to exclusivo): da el horario fijo y las
  -- tolerancias, que la excepción 'trabaja' hereda
  select ha.horario_id, h.tolerancia_llegada_min, h.tolerancia_salida_min
    into v_horario_id, v_tol_llegada, v_tol_salida
    from public.horario_asignaciones ha
    join public.horarios h on h.id = ha.horario_id
   where ha.perfil_id = p_perfil
     and ha.valid_from <= v_dia
     and (ha.valid_to is null or ha.valid_to > v_dia)
   order by ha.valid_from desc
   limit 1;
  v_tol_llegada := coalesce(v_tol_llegada, 0);
  v_tol_salida := coalesce(v_tol_salida, 0);

  -- 2. excepción del día: 'libre' y 'feriado' no trabajan; 'trabaja' con una
  -- ventana válida pisa al horario fijo
  select e.tipo, e.entrada, e.salida
    into v_tipo, v_exc_entrada, v_exc_salida
    from public.horario_excepciones e
   where e.perfil_id = p_perfil and e.fecha = v_dia;
  if found then
    if v_tipo in ('libre', 'feriado') then
      return false;
    end if;
    if v_tipo = 'trabaja'
       and v_exc_entrada is not null and v_exc_salida is not null
       and v_exc_salida > v_exc_entrada then
      v_entrada := v_exc_entrada;
      v_salida := v_exc_salida;
    end if;
  end if;

  -- 3. sin excepción efectiva: el día del horario asignado
  if v_entrada is null then
    if v_horario_id is null then
      return false;
    end if;
    select hd.entrada, hd.salida into v_entrada, v_salida
      from public.horario_dias hd
     where hd.horario_id = v_horario_id
       and hd.dia = extract(isodow from v_dia)::integer
     limit 1;
    if not found then
      return false;
    end if;
  end if;

  return v_local >= (v_dia + v_entrada) - make_interval(mins => v_tol_llegada)
     and v_local <= (v_dia + v_salida) + make_interval(mins => v_tol_salida);
end;
$$;

revoke execute on function private.presencia_en_horario(uuid, timestamptz) from public, anon, authenticated;
comment on function private.presencia_en_horario(uuid, timestamptz) is
  'Helper de presencia_iniciar/presencia_latida: ¿el perfil está en horario en ese instante? Feriado global > excepción > asignación vigente; ventana con tolerancias (inclusiva). Sin execute para authenticated.';

-- ---------------------------------------------------------------------
-- 3) presencia_iniciar: coordenadas solo en horario; cierre sin sumar el hueco
-- ---------------------------------------------------------------------
create or replace function public.presencia_iniciar(
  p_ip text,
  p_ciudad text,
  p_provincia text,
  p_pais text,
  p_lat double precision,
  p_lng double precision,
  p_fuente text
) returns public.presencia_sesiones
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_ahora     timestamptz;
  v_fuente    text;
  v_ip        text;
  v_ciudad    text;
  v_provincia text;
  v_pais      text;
  v_lat       double precision;
  v_lng       double precision;
  v_fila      public.presencia_sesiones;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_ahora := now();
  v_fuente := coalesce(nullif(trim(coalesce(p_fuente, '')), ''), 'ninguna');
  if v_fuente not in ('gps', 'ip', 'ninguna') then
    raise exception 'fuente_invalida';
  end if;

  v_ip        := left(nullif(trim(coalesce(p_ip, '')), ''), 64);
  v_ciudad    := left(nullif(trim(coalesce(p_ciudad, '')), ''), 120);
  v_provincia := left(nullif(trim(coalesce(p_provincia, '')), ''), 120);
  v_pais      := left(nullif(trim(coalesce(p_pais, '')), ''), 120);

  -- coordenadas completas, en rango y dentro del horario; si no, se descartan
  if p_lat is not null and p_lng is not null
     and p_lat between -90 and 90 and p_lng between -180 and 180 then
    if private.presencia_en_horario(v_uid, v_ahora) then
      v_lat := p_lat;
      v_lng := p_lng;
    end if;
  end if;

  -- sin coordenadas la fuente no puede ser 'gps': queda 'ip' si hay ciudad
  if v_fuente = 'gps' and v_lat is null then
    v_fuente := case
      when v_ciudad is not null or v_provincia is not null or v_pais is not null then 'ip'
      else 'ninguna'
    end;
  end if;

  -- cerrar la sesión abierta (una sola por perfil): sin latidos hace más de
  -- 120 s terminó en su último latido; si no, ahora
  update public.presencia_sesiones
     set ended_at = case
       when v_ahora - last_heartbeat_at > interval '120 seconds' then last_heartbeat_at
       else v_ahora
     end
   where perfil_id = v_uid and ended_at is null;

  insert into public.presencia_sesiones (
    perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at,
    active_seconds, inactive_seconds, ip, ciudad, provincia, pais, lat, lng, fuente
  ) values (
    v_uid, v_ahora, null, v_ahora, v_ahora,
    0, 0,
    v_ip, v_ciudad, v_provincia, v_pais, v_lat, v_lng, v_fuente
  )
  returning * into v_fila;

  return v_fila;
end;
$$;

revoke execute on function public.presencia_iniciar(text, text, text, text, double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.presencia_iniciar(text, text, text, text, double precision, double precision, text)
  to authenticated;
comment on function public.presencia_iniciar(text, text, text, text, double precision, double precision, text) is
  'Abre sesión de presencia a nombre propio (auth.uid()). Cierra la abierta (en su último latido si pasaron >120 s). Descarta lat/lng fuera de horario, incompletas o fuera de rango; fuente gps solo con coordenadas. Acota ip/ciudad/provincia/pais.';

-- ---------------------------------------------------------------------
-- 4) presencia_latida: parte de la versión de horarios; el horario sale del helper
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
  v_uid           uuid := (select auth.uid());
  v_visible       boolean;
  v_ahora         timestamptz;
  v_sesion        public.presencia_sesiones;
  v_hueco         numeric;
  v_delta         numeric;
  v_dia_antes     date;
  v_dia_ahora     date;
  v_guardar_coord boolean := false;
  v_zona          text := 'America/Argentina/Buenos_Aires';
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_visible := coalesce(p_visible, false);
  v_ahora   := now();

  -- coordenadas completas, en rango y dentro del horario; si no, se descartan
  if p_lat is not null and p_lng is not null
     and p_lat between -90 and 90 and p_lng between -180 and 180 then
    v_guardar_coord := private.presencia_en_horario(v_uid, v_ahora);
  end if;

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
      -- las coordenadas de la sesión vieja no se heredan: ya puede estar fuera de horario
      case when v_guardar_coord then p_lat else null end,
      case when v_guardar_coord then p_lng else null end,
      case
        when v_guardar_coord then 'gps'
        when coalesce(v_sesion.ciudad, v_sesion.provincia, v_sesion.pais) is not null then 'ip'
        else 'ninguna'
      end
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
  'Latido con reloj del servidor; acumula delta; corta por hueco >120 s o día calendario AR. Guarda p_lat/p_lng (fuente gps) solo si están completas, en rango y el perfil está en horario (feriado > excepción > asignación, con tolerancias); si no, las descarta.';

-- ---------------------------------------------------------------------
-- 5) presencia_cerrar: sin latidos hace más de 120 s termina en su último latido
-- ---------------------------------------------------------------------
create or replace function public.presencia_cerrar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_ahora timestamptz;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  -- Si otra carga abrió una sesión después de este pedido (F5), no se la cierra.
  v_ahora := now();
  update public.presencia_sesiones
     set ended_at = case
       when v_ahora - last_heartbeat_at > interval '120 seconds' then last_heartbeat_at
       else v_ahora
     end
   where perfil_id = v_uid and ended_at is null and started_at <= v_ahora;
end;
$$;

revoke execute on function public.presencia_cerrar() from public, anon, authenticated;
grant execute on function public.presencia_cerrar() to authenticated;
comment on function public.presencia_cerrar() is
  'Cierra la sesión de presencia abierta propia: ended_at = now(), o el último latido si pasaron >120 s sin latidos. Dos veces seguidas no rompe.';

-- ---------------------------------------------------------------------
-- 6) presencia_limpiar: solo admin activo
-- ---------------------------------------------------------------------
create or replace function public.presencia_limpiar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ahora timestamptz;
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  v_ahora := now();

  -- sesiones >90 días
  delete from public.presencia_sesiones
   where started_at < v_ahora - interval '90 days';

  -- coordenadas >30 días: lat/lng a null (se conserva el resto de la sesión)
  update public.presencia_sesiones
     set lat = null, lng = null
   where started_at < v_ahora - interval '30 days'
     and (lat is not null or lng is not null);

  -- caché de IP >24 h
  delete from public.presencia_ips
   where consultado_en < v_ahora - interval '24 hours';

  -- registrar la corrida (1 por día, día de Argentina)
  insert into public.presencia_limpieza (ultima_corrida)
  values ((v_ahora at time zone 'America/Argentina/Buenos_Aires')::date)
  on conflict (ultima_corrida) do nothing;
end;
$$;

revoke execute on function public.presencia_limpiar() from public, anon, authenticated;
grant execute on function public.presencia_limpiar() to authenticated;
comment on function public.presencia_limpiar() is
  'Solo admins activos. Purga diaria: borra sesiones >90 días, lat/lng a null >30 días, borra presencia_ips >24 h, registra la fecha. No materializa (TS).';

-- ---------------------------------------------------------------------
-- 7) caché de IP por perfil: cada uno lee y guarda solo lo suyo
-- ---------------------------------------------------------------------
create or replace function public.presencia_ip_leer(p_ip text)
returns table (
  ip text,
  ciudad text,
  provincia text,
  pais text,
  lat double precision,
  lng double precision,
  consultado_en timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ip  text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_ip := left(nullif(trim(coalesce(p_ip, '')), ''), 64);
  if v_ip is null then
    return;
  end if;

  return query
  select i.ip, i.ciudad, i.provincia, i.pais, i.lat, i.lng, i.consultado_en
    from public.presencia_ips i
   where i.perfil_id = v_uid
     and i.ip = v_ip
     and i.consultado_en > now() - interval '24 hours';
end;
$$;

revoke execute on function public.presencia_ip_leer(text) from public, anon, authenticated;
grant execute on function public.presencia_ip_leer(text) to authenticated;
comment on function public.presencia_ip_leer(text) is
  'Caché de IP propia: devuelve la fila del perfil que llama (auth.uid(), ni siendo admin) si es fresca (<24 h). security definer; sin grants en presencia_ips.';

create or replace function public.presencia_ip_guardar(
  p_ip text,
  p_ciudad text,
  p_provincia text,
  p_pais text,
  p_lat double precision,
  p_lng double precision
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_ip        text;
  v_lat       double precision;
  v_lng       double precision;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_ip := left(nullif(trim(coalesce(p_ip, '')), ''), 64);
  if v_ip is null then
    raise exception 'ip_invalida';
  end if;

  -- coordenadas completas y en rango; si no, se guardan sin ellas
  if p_lat is not null and p_lng is not null
     and p_lat between -90 and 90 and p_lng between -180 and 180 then
    v_lat := p_lat;
    v_lng := p_lng;
  end if;

  insert into public.presencia_ips (perfil_id, ip, ciudad, provincia, pais, lat, lng, consultado_en)
  values (
    v_uid, v_ip,
    left(nullif(trim(coalesce(p_ciudad, '')), ''), 120),
    left(nullif(trim(coalesce(p_provincia, '')), ''), 120),
    left(nullif(trim(coalesce(p_pais, '')), ''), 120),
    v_lat, v_lng, now()
  )
  on conflict (perfil_id, ip) do update
     set ciudad = excluded.ciudad,
         provincia = excluded.provincia,
         pais = excluded.pais,
         lat = excluded.lat,
         lng = excluded.lng,
         consultado_en = excluded.consultado_en;
end;
$$;

revoke execute on function public.presencia_ip_guardar(text, text, text, text, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.presencia_ip_guardar(text, text, text, text, double precision, double precision)
  to authenticated;
comment on function public.presencia_ip_guardar(text, text, text, text, double precision, double precision) is
  'Caché de IP propia: upsert por (auth.uid(), ip) con consultado_en=now(); nadie pisa la caché de otro. Acota los textos y descarta coordenadas incompletas o fuera de rango.';

-- ---------------------------------------------------------------------
-- 8) presencia_diaria: estado 'en_curso' y calculado_en
-- ---------------------------------------------------------------------
alter table public.presencia_diaria drop constraint presencia_diaria_estado_check;
alter table public.presencia_diaria add constraint presencia_diaria_estado_check check (
  estado in (
    'feriado', 'libre', 'sin_horario', 'ausente', 'llegada_tarde',
    'salida_anticipada', 'incompleto', 'a_tiempo', 'en_curso'
  )
);

alter table public.presencia_diaria add column calculado_en timestamptz;

comment on column public.presencia_diaria.calculado_en is
  'Cuándo se calculó la fila: lo pone la base con now() en cada upsert, nunca el cliente. Un día cerrado es definitivo solo si cae en una fecha (AR) posterior a fecha. null = fila anterior a esta columna: se recalcula una vez.';
comment on column public.presencia_diaria.estado is
  'feriado > libre > sin_horario > ausente > llegada_tarde > salida_anticipada > incompleto > a_tiempo. en_curso: hoy, la jornada todavía no terminó.';

grant select (calculado_en) on public.presencia_diaria to authenticated;

-- ---------------------------------------------------------------------
-- 9) presencia_guardar_diaria: solo admin activo; acepta en_curso; calculado_en lo pone la base
-- ---------------------------------------------------------------------
create or replace function public.presencia_guardar_diaria(p_filas jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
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
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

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
      'salida_anticipada', 'incompleto', 'a_tiempo', 'en_curso'
    ) then
      raise exception 'estado_invalido';
    end if;

    -- cumplimiento_pct (opcional; null = sin esperados o día en curso) -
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

    -- upsert: calculado_en lo pone la base, nunca el cliente ---------
    insert into public.presencia_diaria (
      perfil_id, fecha, minutos_total, minutos_activo, minutos_inactivo,
      minutos_esperados, primera_vista, ultima_vista, estado, cumplimiento_pct,
      calculado_en
    ) values (
      v_perfil_id, v_fecha, v_total, v_activo, v_inactivo,
      v_esperados, v_primera, v_ultima, v_estado, v_cumpl,
      now()
    )
    on conflict (perfil_id, fecha) do update
       set minutos_total     = excluded.minutos_total,
           minutos_activo    = excluded.minutos_activo,
           minutos_inactivo  = excluded.minutos_inactivo,
           minutos_esperados = excluded.minutos_esperados,
           primera_vista     = excluded.primera_vista,
           ultima_vista      = excluded.ultima_vista,
           estado            = excluded.estado,
           cumplimiento_pct  = excluded.cumplimiento_pct,
           calculado_en      = now();
  end loop;
end;
$$;

revoke execute on function public.presencia_guardar_diaria(jsonb) from public, anon, authenticated;
grant execute on function public.presencia_guardar_diaria(jsonb) to authenticated;
comment on function public.presencia_guardar_diaria(jsonb) is
  'Solo admins activos. Persiste filas de presencia_diaria ya calculadas en TS (upsert por perfil_id+fecha); calculado_en = now() de la base. Acepta el estado en_curso. Validación; códigos cortos.';

-- ---------------------------------------------------------------------
-- 8) horario_asignaciones.creado_en: una asignación con fecha retroactiva no
--    genera ausencias de días anteriores a su carga (lo decide el TS)
-- ---------------------------------------------------------------------
alter table public.horario_asignaciones
  add column if not exists creado_en timestamptz not null default now();
comment on column public.horario_asignaciones.creado_en is
  'Cuándo se cargó la asignación (reloj de la base). Antes de esa fecha no se inventan ausencias.';
