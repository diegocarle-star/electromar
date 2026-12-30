-- =====================================================================
-- Presencia (15/12): GPS obligatorio 24/7 y retención permanente.
-- Solo AGREGA / redefine funciones con create or replace; no edita
-- migraciones ya aplicadas.
--
-- Cambios respecto de 20261208120000_presencia_seguridad.sql:
--   1. presencia_iniciar y presencia_latida guardan p_lat / p_lng con
--      fuente = 'gps' siempre que sean válidas y estén en rango, también
--      fuera de horario laboral y para usuarios sin horario fijo.
--   2. presencia_limpiar deja de purgar presencia_sesiones (>90 días) y
--      deja de anular lat / lng (>30 días): las sesiones, coordenadas,
--      horarios y horas trabajadas se conservan de forma permanente.
--      Solo limpia la caché temporal de IP (>24 h) y anota la corrida.
--
-- Toda función: security definer, set search_path = '', permiso primero,
-- revoke de public/anon/authenticated y grant explícito a authenticated.
-- =====================================================================

comment on table public.presencia_sesiones is
  'Presencia: sesiones de conexión (corte por hueco >120 s o cambio de día AR). Solo se escribe por RPC presencia_*; sesiones y coordenadas GPS se conservan de forma permanente.';

comment on column public.presencia_sesiones.ip is
  'IP autorreportada por el servidor (no se verifica); se conserva con la sesión.';

-- ---------------------------------------------------------------------
-- 1) presencia_iniciar: coordenadas válidas siempre (24/7)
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

  -- coordenadas completas y en rango se guardan siempre (también fuera de horario)
  if p_lat is not null and p_lng is not null
     and p_lat between -90 and 90 and p_lng between -180 and 180 then
    v_lat := p_lat;
    v_lng := p_lng;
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
  'Abre sesión de presencia a nombre propio (auth.uid()). Cierra la abierta (en su último latido si pasaron >120 s). Guarda lat/lng válidas siempre (24/7); fuente gps solo con coordenadas válidas. Acota ip/ciudad/provincia/pais.';

-- ---------------------------------------------------------------------
-- 2) presencia_latida: coordenadas válidas siempre (24/7)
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

  -- coordenadas completas y en rango se guardan siempre (también fuera de horario)
  if p_lat is not null and p_lng is not null
     and p_lat between -90 and 90 and p_lng between -180 and 180 then
    v_guardar_coord := true;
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
      -- la sesión nueva solo toma coordenadas frescas de este latido (no hereda viejas)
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
  'Latido con reloj del servidor; acumula delta; corta por hueco >120 s o día calendario AR. Guarda p_lat/p_lng (fuente gps) siempre que sean completas y en rango (24/7).';

-- ---------------------------------------------------------------------
-- 3) presencia_limpiar: solo admin activo; conserva sesiones y coordenadas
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

  -- sesiones y coordenadas se conservan para siempre; solo se purga caché de IP >24 h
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
  'Solo admins activos. Mantenimiento diario: purga caché temporal presencia_ips >24 h y registra la fecha. Conserva presencia_sesiones y coordenadas lat/lng de forma permanente.';
