-- =====================================================================
-- Notificaciones push con el portal cerrado (27/11, plan: C:\dev\PLAN_NOTIFICACIONES_PORTAL.md)
-- Qué hace:
--   1. Tabla "push_suscripciones": guarda la suscripción Web Push de cada
--      dispositivo (endpoint https, p256dh y auth).
--   2. RLS: cada usuario activo ve, guarda y borra SOLO sus suscripciones.
--      Nadie puede insertar a nombre de otro (perfil_id usa auth.uid() y
--      no tiene grant de insert ni update).
--   3. Tope de 10 suscripciones por persona: al guardar la 11ª, se borran
--      las más viejas.
--   4. Dos RPC solo para admins activos:
--      - suscripciones_de(p_perfil): lee las suscripciones de la persona
--        asignada (si está activa) al enviar el push y actualiza ultimo_uso_en.
--      - borrar_suscripcion_vencida(p_endpoint): limpia las que devolvieron
--        404 o 410 al enviar.
--
-- Publicación: aditiva. El código viejo sigue andando sin cambios.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tabla de suscripciones por dispositivo
-- ---------------------------------------------------------------------
create table public.push_suscripciones (
  id            bigint generated always as identity primary key,
  perfil_id     uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  endpoint      text not null unique
                check (char_length(endpoint) between 12 and 2048 and endpoint ~ '^https://\S+$'),
  p256dh        text not null
                check (char_length(p256dh) between 16 and 256 and p256dh ~ '^[A-Za-z0-9+/=_-]+$'),
  auth          text not null
                check (char_length(auth) between 8 and 128 and auth ~ '^[A-Za-z0-9+/=_-]+$'),
  creado_en     timestamptz not null default now(),
  ultimo_uso_en timestamptz not null default now()
);

create index push_suscripciones_perfil_idx
  on public.push_suscripciones (perfil_id, creado_en desc, id desc);

comment on table public.push_suscripciones is
  'Suscripciones Web Push de cada usuario activo (hasta 10 dispositivos por persona).';
comment on column public.push_suscripciones.endpoint is
  'URL HTTPS del servicio push del navegador.';
comment on column public.push_suscripciones.p256dh is
  'Clave pública P-256 del navegador para cifrar el mensaje push.';
comment on column public.push_suscripciones.auth is
  'Secreto de autenticación Web Push del navegador.';

alter table public.push_suscripciones enable row level security;
revoke all on public.push_suscripciones from public, anon, authenticated;
grant select (id, perfil_id, endpoint, creado_en, ultimo_uso_en)
  on public.push_suscripciones to authenticated;
grant insert (endpoint, p256dh, auth)
  on public.push_suscripciones to authenticated;
grant delete
  on public.push_suscripciones to authenticated;

create policy "push_suscripciones: ver las propias (activo)" on public.push_suscripciones
  for select to authenticated
  using (perfil_id = (select auth.uid()) and (select private.es_activo()));

create policy "push_suscripciones: guardar la propia (activo)" on public.push_suscripciones
  for insert to authenticated
  with check (perfil_id = (select auth.uid()) and (select private.es_activo()));

create policy "push_suscripciones: borrar las propias (activo)" on public.push_suscripciones
  for delete to authenticated
  using (perfil_id = (select auth.uid()) and (select private.es_activo()));

-- ---------------------------------------------------------------------
-- 2) Tope de 10 suscripciones por persona (borra las más viejas)
-- ---------------------------------------------------------------------
create or replace function private.limitar_suscripciones_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_suscripciones
   where id in (
     select s.id
       from public.push_suscripciones s
      where s.perfil_id = new.perfil_id
      order by s.creado_en desc, s.id desc
      offset 10
   );
  return null;
end;
$$;

revoke execute on function private.limitar_suscripciones_push() from public, anon, authenticated;
comment on function private.limitar_suscripciones_push() is
  'Mantiene como máximo las 10 suscripciones más recientes por persona.';

create trigger limitar_suscripciones_push
  after insert on public.push_suscripciones
  for each row execute function private.limitar_suscripciones_push();

-- ---------------------------------------------------------------------
-- 3) RPC solo para admins activos: leer suscripciones al crear tarea
-- ---------------------------------------------------------------------
create or replace function public.suscripciones_de(p_perfil uuid)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_perfil is null then
    return;
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
    from public.perfiles p
   where s.perfil_id = p_perfil
     and p.id = s.perfil_id
     and p.activo = true
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;

revoke execute on function public.suscripciones_de(uuid) from public, anon;
grant execute on function public.suscripciones_de(uuid) to authenticated;
comment on function public.suscripciones_de(uuid) is
  'Devuelve endpoint, p256dh y auth de una persona activa para enviarle push (solo admins activos).';

-- ---------------------------------------------------------------------
-- 4) RPC solo para admins activos: limpiar suscripciones vencidas (404/410)
-- ---------------------------------------------------------------------
create or replace function public.borrar_suscripcion_vencida(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_endpoint is null or char_length(p_endpoint) = 0 then
    return;
  end if;

  delete from public.push_suscripciones where endpoint = p_endpoint;
end;
$$;

revoke execute on function public.borrar_suscripcion_vencida(text) from public, anon;
grant execute on function public.borrar_suscripcion_vencida(text) to authenticated;
comment on function public.borrar_suscripcion_vencida(text) is
  'Borra una suscripción vencida cuando el servicio de push responde 404 o 410 (solo admins activos).';
