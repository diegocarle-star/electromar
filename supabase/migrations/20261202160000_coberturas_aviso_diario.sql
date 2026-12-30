-- =====================================================================
-- Coberturas especiales, etapa 1: aviso push diario al equipo (02/12)
-- Qué hace:
--   1. Tabla "cob_avisos_enviados": una fila por día en que se mandó (o se
--      empezó a mandar) el aviso. La fecha es la clave: así el aviso no sale
--      dos veces el mismo día aunque el cron se dispare de más.
--   2. Cuatro RPC SOLO para service_role (las usa la Edge Function
--      "avisos-coberturas"; el portal nunca tiene esa clave):
--      - cob_avisos_contar(p_hoy): solo el NÚMERO de afiliados activos con el
--        formulario vencido o por vencer (lo mismo que cuenta el menú). Nunca
--        devuelve filas, nombres ni DNI.
--      - cob_avisos_suscripciones(): endpoint, p256dh y auth de las personas
--        activas con gestiona_coberturas.
--      - cob_avisos_reservar_dia(p_fecha, p_cantidad): registra el día de forma
--        atómica y dice si esta llamada lo ganó (la segunda recibe false).
--      - cob_avisos_borrar_suscripcion(p_endpoint): limpia una suscripción que
--        respondió 404 o 410 (borrar_suscripcion_vencida exige un admin con
--        sesión y no sirve desde la función).
--
-- La programación diaria (pg_cron + pg_net + Vault) NO va acá: depende de la
-- URL del proyecto y de un secreto, y PGlite (pruebas/permisos) no trae esas
-- extensiones. Está en supabase/cron/avisos-coberturas.sql, para aplicar a
-- mano en cada proyecto.
--
-- Publicación: solo AGREGA.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Registro de los días avisados
-- ---------------------------------------------------------------------
create table public.cob_avisos_enviados (
  fecha      date primary key,
  cantidad   integer not null check (cantidad >= 0),
  enviado_en timestamptz not null default now()
);

comment on table public.cob_avisos_enviados is
  'Coberturas especiales: un registro por día en que salió el aviso push diario (fecha de Argentina). Evita mandarlo dos veces el mismo día. Sin datos de afiliados. Solo la usa service_role por las RPC cob_avisos_*.';
comment on column public.cob_avisos_enviados.fecha is
  'Día de Argentina del aviso (clave: uno por día).';
comment on column public.cob_avisos_enviados.cantidad is
  'Cuántos formularios vencidos o por vencer decía el aviso.';
comment on column public.cob_avisos_enviados.enviado_en is
  'Cuándo se reservó el día, justo antes de mandar.';

alter table public.cob_avisos_enviados enable row level security;
revoke all on public.cob_avisos_enviados from public, anon, authenticated;
-- Sin políticas: ningún usuario del portal la lee ni la escribe. La usan solo
-- las RPC de abajo (security definer).

-- ---------------------------------------------------------------------
-- 2) Cuántos formularios vencidos o por vencer hay (solo el número)
-- ---------------------------------------------------------------------
create or replace function public.cob_avisos_contar(p_hoy date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_hoy is null then 0
    else (
      select count(*)::integer
        from public.cob_afiliados a
        left join public.cob_formulario_vigente v on v.afiliado_id = a.id
       where a.activo
         and public.cob_estado_cronicidad(v.fecha, p_hoy, a.formulario_sin_fecha) in ('vencido', 'por_vencer')
    )
  end;
$$;
revoke execute on function public.cob_avisos_contar(date) from public, anon, authenticated;
grant execute on function public.cob_avisos_contar(date) to service_role;
comment on function public.cob_avisos_contar(date) is
  'Coberturas especiales: cantidad de afiliados activos con el formulario de cronicidad vencido o por vencer en p_hoy (lo mismo que cuenta el menú). Solo el número, nunca filas. Solo service_role (Edge Function avisos-coberturas).';

-- ---------------------------------------------------------------------
-- 3) A qué dispositivos mandar: personas activas con el permiso
-- ---------------------------------------------------------------------
create or replace function public.cob_avisos_suscripciones()
returns table (endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth
    from public.push_suscripciones s
    join public.perfiles p on p.id = s.perfil_id
   where p.activo and p.gestiona_coberturas;
$$;
revoke execute on function public.cob_avisos_suscripciones() from public, anon, authenticated;
grant execute on function public.cob_avisos_suscripciones() to service_role;
comment on function public.cob_avisos_suscripciones() is
  'Coberturas especiales: suscripciones push (endpoint, p256dh, auth) de las personas activas con gestiona_coberturas, para el aviso diario. Solo service_role (Edge Function avisos-coberturas).';

-- ---------------------------------------------------------------------
-- 4) Reservar el día (atómico: si dos disparos llegan juntos, gana uno)
-- ---------------------------------------------------------------------
create or replace function public.cob_avisos_reservar_dia(p_fecha date, p_cantidad integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservado boolean;
begin
  if p_fecha is null or p_cantidad is null or p_cantidad < 0 then
    raise exception 'datos_invalidos';
  end if;

  insert into public.cob_avisos_enviados (fecha, cantidad)
  values (p_fecha, p_cantidad)
  on conflict (fecha) do nothing
  returning true into v_reservado;

  return coalesce(v_reservado, false);
end;
$$;
revoke execute on function public.cob_avisos_reservar_dia(date, integer) from public, anon, authenticated;
grant execute on function public.cob_avisos_reservar_dia(date, integer) to service_role;
comment on function public.cob_avisos_reservar_dia(date, integer) is
  'Coberturas especiales: registra que el aviso del día p_fecha sale con p_cantidad. Devuelve true si esta llamada reservó el día y false si ya estaba (no se manda de nuevo). Se llama ANTES de mandar: si el envío falla, ese día no se reintenta. Solo service_role.';

-- ---------------------------------------------------------------------
-- 5) Limpiar una suscripción vencida (el servicio de push dio 404 o 410)
-- ---------------------------------------------------------------------
create or replace function public.cob_avisos_borrar_suscripcion(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_endpoint is null or char_length(p_endpoint) = 0 then
    return;
  end if;

  delete from public.push_suscripciones where endpoint = p_endpoint;
end;
$$;
revoke execute on function public.cob_avisos_borrar_suscripcion(text) from public, anon, authenticated;
grant execute on function public.cob_avisos_borrar_suscripcion(text) to service_role;
comment on function public.cob_avisos_borrar_suscripcion(text) is
  'Coberturas especiales: borra la suscripción push con ese endpoint cuando el servicio respondió 404 o 410 al aviso diario. Solo service_role (Edge Function avisos-coberturas).';
