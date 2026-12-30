-- =====================================================================
-- Presencia (04/12, spec docs/SPEC_PRESENCIA.md §5–§9, plan docs/PLAN_PRESENCIA.md)
-- Migración 1: sesiones de presencia + caché de IP + aceptaciones + control de limpieza.
--
-- Qué hace:
--   1. presencia_sesiones: una sesión por conexión; corte por hueco >120 s o
--      por cambio de día calendario en America/Argentina/Buenos_Aires; tiempo
--      activo/inactivo acumulado con now()/now() del SERVIDOR;
--      ubicación (ip/ciudad/provincia/pais/lat/lng; lat/lng se purgan a 30 días,
--      la sesión a 90 días); fuente 'gps' | 'ip' | 'ninguna'.
--      Índice único parcial UNIQUE (perfil_id) WHERE ended_at IS NULL:
--      UNA sola sesión abierta por persona (multi-dispositivo alimenta la misma).
--   2. presencia_ips: caché IP -> ciudad/país con TTL 24 h (solo por RPC).
--   3. presencia_aceptaciones: aviso de privacidad aceptado una vez por versión.
--   4. presencia_limpieza: control de la purga diaria (1 corrida por día).
--   5. RPCs (las únicas puertas de escritura; todas security definer,
--      search_path = '', permiso/usuario PRIMERO, códigos cortos, revoke):
--      - presencia_iniciar: cierra la sesión abierta si hay; inserta la nueva.
--      - presencia_latida(p_visible, p_lat, p_lng): con reloj del servidor;
--        si hueco >120 s o cambió el día, cierra (ended_at = last_heartbeat_at)
--        y abre otra sin contar el hueco; si no, suma el delta a
--        active_seconds (visible) o inactive_seconds; guarda p_lat/p_lng y
--        fuente='gps' si vienen. Devuelve la sesión (datos crudos).
--        (El descarte de coordenadas fuera de horario se agrega en la Task 2.)
--      - presencia_cerrar: cierra la sesión abierta (idempotente).
--      - presencia_limpiar: borra sesiones >90 días; lat/lng a null en
--        sesiones >30 días; borra presencia_ips >24 h; registra la fecha.
--        NO materializa presencia_diaria (eso es TS).
--      - presencia_acepta(p_version): registra la aceptación (idempotente).
--      - presencia_lista (admin): perfiles activos + última sesión + latidos.
--      - presencia_mi_estado: lo suyo.
--      - presencia_ip_leer / presencia_ip_guardar: caché mínima de IP.
--   Los cálculos de estados/cortes/almuerzo/% NO viven acá: son TS
--   (src/lib/presencia/). SQL persiste, valida integridad y devuelve crudo.
--
-- SEGURIDAD: RLS en todas las tablas; admin lee todo; el empleado solo lo
-- suyo; escritura SOLO por RPC; perfil_id siempre sale de auth.uid(), nunca
-- del cliente; revoke all de anon + revoke execute de anon.
-- Publicación: solo AGREGA tablas, índices y funciones nuevas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) presencia_sesiones
-- ---------------------------------------------------------------------
create table public.presencia_sesiones (
  id                bigint generated always as identity primary key,
  perfil_id         uuid not null references public.perfiles (id),
  started_at        timestamptz not null default now(),
  ended_at          timestamptz,
  last_heartbeat_at timestamptz not null default now(),
  last_visible_at   timestamptz,
  active_seconds    double precision not null default 0 check (active_seconds >= 0),
  inactive_seconds  double precision not null default 0 check (inactive_seconds >= 0),
  ip                text,
  ciudad            text,
  provincia         text,
  pais              text,
  lat               double precision,
  lng               double precision,
  fuente            text not null default 'ninguna' check (fuente in ('gps', 'ip', 'ninguna'))
);

comment on table public.presencia_sesiones is
  'Presencia: sesiones de conexión (corte por hueco >120 s o cambio de día AR). Solo se escribe por RPC presencia_*; se purgan a 90 días; lat/lng se anulan a 30 días.';
comment on column public.presencia_sesiones.perfil_id is 'Perfil (perfiles.id); siempre sale de auth.uid(), nunca del cliente.';
comment on column public.presencia_sesiones.started_at is 'Inicio de la sesión (reloj del servidor).';
comment on column public.presencia_sesiones.ended_at is 'Fin de la sesión; null = abierta. Al cortar por hueco, ended_at = last_heartbeat_at.';
comment on column public.presencia_sesiones.last_heartbeat_at is 'Último latido recibido (reloj del servidor).';
comment on column public.presencia_sesiones.last_visible_at is 'Último latido con pestaña visible.';
comment on column public.presencia_sesiones.active_seconds is 'Segundos acumulados con pestaña visible (delta con reloj del servidor; nunca reloj del cliente).';
comment on column public.presencia_sesiones.inactive_seconds is 'Segundos acumulados sin pestaña visible (delta con reloj del servidor).';
comment on column public.presencia_sesiones.ip is 'IP autorreportada por el servidor (no se verifica); se purga con la sesión a 90 días.';
comment on column public.presencia_sesiones.fuente is 'Origen de la ubicación: gps | ip | ninguna.';

-- Una sola sesión abierta por persona (multi-dispositivo alimenta la misma; sin doble conteo).
create unique index presencia_sesiones_una_abierta
  on public.presencia_sesiones (perfil_id)
  where ended_at is null;

create index presencia_sesiones_perfil_idx on public.presencia_sesiones (perfil_id, started_at desc, id desc);
create index presencia_sesiones_abierta_idx on public.presencia_sesiones (last_heartbeat_at) where ended_at is null;

-- ---------------------------------------------------------------------
-- 2) presencia_ips (caché IP -> ciudad/país, TTL 24 h; solo por RPC)
-- ---------------------------------------------------------------------
create table public.presencia_ips (
  ip            text primary key,
  ciudad        text,
  provincia     text,
  pais          text,
  lat           double precision,
  lng           double precision,
  consultado_en timestamptz not null default now()
);
comment on table public.presencia_ips is 'Caché de IP -> ciudad/país con TTL 24 h. Sin grants; solo por RPC presencia_ip_leer/presencia_ip_guardar. Se purga a 24 h.';

-- ---------------------------------------------------------------------
-- 3) presencia_aceptaciones (aviso de privacidad una vez por versión)
-- ---------------------------------------------------------------------
create table public.presencia_aceptaciones (
  perfil_id   uuid not null references public.perfiles (id) on delete cascade,
  version     text not null check (char_length(version) between 1 and 40),
  aceptado_en timestamptz not null default now(),
  primary key (perfil_id, version)
);
comment on table public.presencia_aceptaciones is 'Aceptación del aviso de privacidad de presencia, una vez por versión. Solo se inserta por RPC presencia_acepta; cada uno lee solo lo suyo.';

-- ---------------------------------------------------------------------
-- 4) presencia_limpieza (control de purga diaria; solo por RPC)
-- ---------------------------------------------------------------------
create table public.presencia_limpieza (
  ultima_corrida date primary key
);
comment on table public.presencia_limpieza is 'Control de la purga diaria de presencia: 1 corrida por día. Sin grants; solo por RPC presencia_limpiar.';

-- ---------------------------------------------------------------------
-- RLS + privilegios mínimos por columna (patrón push_suscripciones)
-- ---------------------------------------------------------------------
alter table public.presencia_sesiones enable row level security;
alter table public.presencia_ips enable row level security;
alter table public.presencia_aceptaciones enable row level security;
alter table public.presencia_limpieza enable row level security;

revoke all on public.presencia_sesiones from public, anon, authenticated;
revoke all on public.presencia_ips from public, anon, authenticated;
revoke all on public.presencia_aceptaciones from public, anon, authenticated;
revoke all on public.presencia_limpieza from public, anon, authenticated;

grant select (
  id, perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at,
  active_seconds, inactive_seconds, ip, ciudad, provincia, pais, lat, lng, fuente
) on public.presencia_sesiones to authenticated;

grant select (perfil_id, version, aceptado_en) on public.presencia_aceptaciones to authenticated;

-- presencia_ips y presencia_limpieza: sin grants (solo las RPC security definer).

create policy "presencia_sesiones: ver las propias o admin" on public.presencia_sesiones
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));

create policy "presencia_aceptaciones: ver las propias" on public.presencia_aceptaciones
  for select to authenticated
  using (perfil_id = (select auth.uid()));

-- presencia_ips y presencia_limpieza: RLS activo sin políticas (nada se lee por API).

-- ---------------------------------------------------------------------
-- RPCs (security definer, search_path = '', permiso/usuario PRIMERO)
-- ---------------------------------------------------------------------

-- Cierra la sesión abierta si hay; inserta la nueva. Devuelve la sesión (crudo).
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
  v_uid    uuid := (select auth.uid());
  v_ahora  timestamptz;
  v_fuente text;
  v_fila   public.presencia_sesiones;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_ahora := now();
  v_fuente := coalesce(nullif(trim(coalesce(p_fuente, '')), ''), 'ninguna');
  if v_fuente not in ('gps', 'ip', 'ninguna') then
    raise exception 'fuente_invalida';
  end if;

  -- cerrar la sesión abierta si hay (una sola por perfil)
  update public.presencia_sesiones
     set ended_at = v_ahora
   where perfil_id = v_uid and ended_at is null;

  insert into public.presencia_sesiones (
    perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at,
    active_seconds, inactive_seconds, ip, ciudad, provincia, pais, lat, lng, fuente
  ) values (
    v_uid, v_ahora, null, v_ahora, v_ahora,
    0, 0,
    nullif(trim(coalesce(p_ip, '')), ''), p_ciudad, p_provincia, p_pais, p_lat, p_lng, v_fuente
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
  'Abre sesión de presencia a nombre propio (auth.uid()); cierra la abierta si hay. fuente: gps|ip|ninguna.';

-- Latido. Con reloj del servidor; corte por hueco >120 s o cambio de día AR;
-- sin contar el hueco; suma el delta a active_seconds (visible) o inactive_seconds.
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
  v_con_coord boolean;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_visible   := coalesce(p_visible, false);
  v_ahora     := now();
  v_con_coord := p_lat is not null and p_lng is not null;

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
      case when v_con_coord then p_lat else null end,
      case when v_con_coord then p_lng else null end,
      case when v_con_coord then 'gps' else 'ninguna' end
    )
    returning * into v_sesion;
    return v_sesion;
  end if;

  v_hueco := extract(epoch from (v_ahora - v_sesion.last_heartbeat_at));
  v_dia_antes := (v_sesion.last_heartbeat_at at time zone 'America/Argentina/Buenos_Aires')::date;
  v_dia_ahora := (v_ahora at time zone 'America/Argentina/Buenos_Aires')::date;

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
      case when v_con_coord then p_lat else v_sesion.lat end,
      case when v_con_coord then p_lng else v_sesion.lng end,
      case when v_con_coord then 'gps' else v_sesion.fuente end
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
         lat               = case when v_con_coord then p_lat else lat end,
         lng               = case when v_con_coord then p_lng else lng end,
         fuente            = case when v_con_coord then 'gps' else fuente end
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
  'Latido a nombre propio con reloj del servidor; acumula delta; corta por hueco >120 s o día calendario AR; guarda p_lat/p_lng (fuente gps) si vienen. Devuelve la sesión.';

-- Cerrar la sesión abierta propia (idempotente).
create or replace function public.presencia_cerrar()
returns void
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

  update public.presencia_sesiones
     set ended_at = now()
   where perfil_id = v_uid and ended_at is null;
end;
$$;

revoke execute on function public.presencia_cerrar() from public, anon, authenticated;
grant execute on function public.presencia_cerrar() to authenticated;
comment on function public.presencia_cerrar() is 'Cierra la sesión de presencia abierta propia (ended_at=now()); dos veces seguidas no rompe.';

-- Purga diaria. No materializa presencia_diaria (eso es TS).
create or replace function public.presencia_limpiar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ahora timestamptz;
begin
  if (select auth.uid()) is null or not (select private.es_activo()) then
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
  'Purga diaria: borra sesiones >90 días, lat/lng a null >30 días, borra presencia_ips >24 h, registra la fecha. No materializa (TS).';

-- Aceptación del aviso de privacidad (una vez por versión, a nombre propio).
create or replace function public.presencia_acepta(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_version text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_version := nullif(trim(coalesce(p_version, '')), '');
  if v_version is null or char_length(v_version) > 40 then
    raise exception 'version_invalida';
  end if;

  insert into public.presencia_aceptaciones (perfil_id, version)
  values (v_uid, v_version)
  on conflict (perfil_id, version) do nothing;
end;
$$;

revoke execute on function public.presencia_acepta(text) from public, anon, authenticated;
grant execute on function public.presencia_acepta(text) to authenticated;
comment on function public.presencia_acepta(text) is 'Registra la aceptación del aviso de privacidad de presencia a nombre propio; idempotente por versión.';

-- Admin: perfiles activos + última sesión + latidos (datos crudos).
create or replace function public.presencia_lista()
returns table (
  perfil_id uuid,
  usuario text,
  nombre text,
  rol text,
  sesion_id bigint,
  started_at timestamptz,
  ended_at timestamptz,
  last_heartbeat_at timestamptz,
  last_visible_at timestamptz,
  active_seconds double precision,
  inactive_seconds double precision,
  ip text,
  ciudad text,
  provincia text,
  pais text,
  lat double precision,
  lng double precision,
  fuente text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  return query
  select p.id, p.usuario, p.nombre, p.rol,
         s.id, s.started_at, s.ended_at, s.last_heartbeat_at, s.last_visible_at,
         s.active_seconds, s.inactive_seconds,
         s.ip, s.ciudad, s.provincia, s.pais, s.lat, s.lng, s.fuente
    from public.perfiles p
    left join lateral (
      select s2.* from public.presencia_sesiones s2
       where s2.perfil_id = p.id
       order by s2.started_at desc, s2.id desc
       limit 1
    ) s on true
   where p.activo = true
   order by p.nombre nulls last, p.usuario;
end;
$$;

revoke execute on function public.presencia_lista() from public, anon, authenticated;
grant execute on function public.presencia_lista() to authenticated;
comment on function public.presencia_lista() is 'Solo admins activos: perfiles activos + última sesión de presencia + latidos (datos crudos).';

-- Lo suyo (perfil propio + última sesión propia).
create or replace function public.presencia_mi_estado()
returns table (
  perfil_id uuid,
  usuario text,
  nombre text,
  rol text,
  activo boolean,
  sesion_id bigint,
  started_at timestamptz,
  ended_at timestamptz,
  last_heartbeat_at timestamptz,
  last_visible_at timestamptz,
  active_seconds double precision,
  inactive_seconds double precision,
  ip text,
  ciudad text,
  provincia text,
  pais text,
  lat double precision,
  lng double precision,
  fuente text,
  sesion_abierta boolean
)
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
  select p.id, p.usuario, p.nombre, p.rol, p.activo,
         s.id, s.started_at, s.ended_at, s.last_heartbeat_at, s.last_visible_at,
         s.active_seconds, s.inactive_seconds,
         s.ip, s.ciudad, s.provincia, s.pais, s.lat, s.lng, s.fuente,
         coalesce(s.id is not null and s.ended_at is null, false)
    from public.perfiles p
    left join lateral (
      select s2.* from public.presencia_sesiones s2
       where s2.perfil_id = p.id
       order by s2.started_at desc, s2.id desc
       limit 1
    ) s on true
   where p.id = v_uid;
end;
$$;

revoke execute on function public.presencia_mi_estado() from public, anon, authenticated;
grant execute on function public.presencia_mi_estado() to authenticated;
comment on function public.presencia_mi_estado() is 'Lo suyo: perfil propio + última sesión de presencia propia (datos crudos).';

-- ---------------------------------------------------------------------
-- Caché de IP mínima (presencia_ips) — solo por RPC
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
  v_ip text;
begin
  if (select auth.uid()) is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_ip := nullif(trim(coalesce(p_ip, '')), '');
  if v_ip is null then
    return;
  end if;

  return query
  select i.ip, i.ciudad, i.provincia, i.pais, i.lat, i.lng, i.consultado_en
    from public.presencia_ips i
   where i.ip = v_ip
     and i.consultado_en > now() - interval '24 hours';
end;
$$;

revoke execute on function public.presencia_ip_leer(text) from public, anon, authenticated;
grant execute on function public.presencia_ip_leer(text) to authenticated;
comment on function public.presencia_ip_leer(text) is 'Caché de IP: devuelve la fila si es fresca (<24 h). security definer; sin grants en presencia_ips.';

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
  v_ip text;
begin
  if (select auth.uid()) is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  v_ip := nullif(trim(coalesce(p_ip, '')), '');
  if v_ip is null then
    raise exception 'ip_invalida';
  end if;

  insert into public.presencia_ips (ip, ciudad, provincia, pais, lat, lng, consultado_en)
  values (v_ip, p_ciudad, p_provincia, p_pais, p_lat, p_lng, now())
  on conflict (ip) do update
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
  'Caché de IP: upsert con consultado_en=now(); security definer; sin grants en presencia_ips.';
