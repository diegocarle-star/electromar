-- =====================================================================
-- Portal de empleados: migración inicial
-- Qué hace:
--   1. Cierra a la API la función rls_auto_enable (aviso del asesor de seguridad).
--   2. Crea las tablas: areas, perfiles, perfil_areas, herramientas,
--      uso_herramientas y reportes.
--   3. Activa RLS en todas y define quién puede leer/escribir qué.
--   4. Crea el perfil automáticamente cuando un admin da de alta un usuario.
--   5. Carga dos áreas de ejemplo y las dos herramientas iniciales.
--
-- Reglas de seguridad (v1):
--   - Sin sesión (rol anon): no ve nada.
--   - Usuario logueado y activo: ve SOLO las herramientas que un admin le
--     asignó, su propio perfil, y puede registrar uso y enviar reportes.
--   - Un usuario nuevo nace INACTIVO: solo queda activo cuando lo crea un
--     admin desde el portal. Si alguien se registra solo, no ve nada.
--   - Solo un admin modifica perfiles, roles, áreas y herramientas.
--   - Nadie puede cambiarse su propio rol.
-- =====================================================================

-- 1) Función creada por Supabase al tildar "RLS automático": la dejamos
--    funcionando (se dispara sola al crear tablas) pero nadie la puede
--    llamar desde la API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 2) Esquema "private": NO está expuesto en la API. Ahí van las funciones
--    auxiliares que usan las políticas.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table public.areas (
  id         bigint generated always as identity primary key,
  nombre     text not null unique check (char_length(nombre) between 2 and 60),
  creado_en  timestamptz not null default now()
);

create table public.perfiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  -- Nombre de usuario para entrar (ej. "laura"). Por dentro, Supabase lo
  -- guarda como el mail ficticio laura@portal.interno.
  usuario    text not null unique check (char_length(usuario) between 3 and 120),
  nombre     text check (char_length(nombre) <= 80),
  rol        text not null default 'usuario' check (rol in ('usuario', 'admin')),
  activo     boolean not null default false,
  -- true mientras tenga la contraseña provisoria que le puso un admin
  debe_cambiar_clave boolean not null default true,
  creado_en  timestamptz not null default now()
);

create table public.perfil_areas (
  perfil_id  uuid   not null references public.perfiles (id) on delete cascade,
  area_id    bigint not null references public.areas (id) on delete cascade,
  primary key (perfil_id, area_id)
);
create index perfil_areas_area_idx on public.perfil_areas (area_id);

create table public.herramientas (
  id           bigint generated always as identity primary key,
  slug         text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  nombre       text not null check (char_length(nombre) between 2 and 80),
  descripcion  text check (char_length(descripcion) <= 280),
  area_id      bigint references public.areas (id) on delete set null,
  tipo         text not null check (tipo in ('interna', 'enlace')),
  -- interna: ruta dentro del portal (empieza con "/")
  -- enlace:  URL externa, solo https
  destino      text,
  activa       boolean not null default true,
  orden        integer not null default 100,
  creado_en    timestamptz not null default now(),
  constraint destino_valido check (
    destino is null
    or (tipo = 'interna' and destino ~ '^/[a-zA-Z0-9/_-]*$')
    or (tipo = 'enlace'  and destino ~ '^https://')
  )
);
create index herramientas_area_idx on public.herramientas (area_id);

-- Qué herramientas puede usar cada persona (lo decide un admin).
create table public.perfil_herramientas (
  perfil_id       uuid   not null references public.perfiles (id) on delete cascade,
  herramienta_id  bigint not null references public.herramientas (id) on delete cascade,
  primary key (perfil_id, herramienta_id)
);
create index perfil_herramientas_herramienta_idx on public.perfil_herramientas (herramienta_id);

-- Registro de uso: quién abrió qué y cuándo. Sin datos de archivos ni de afiliados.
create table public.uso_herramientas (
  id              bigint generated always as identity primary key,
  perfil_id       uuid   not null default auth.uid() references public.perfiles (id) on delete cascade,
  herramienta_id  bigint not null references public.herramientas (id) on delete cascade,
  creado_en       timestamptz not null default now()
);
create index uso_herramientas_perfil_idx on public.uso_herramientas (perfil_id);
create index uso_herramientas_herramienta_idx on public.uso_herramientas (herramienta_id);

-- Botón "Reportar un problema"
create table public.reportes (
  id              bigint generated always as identity primary key,
  perfil_id       uuid   not null default auth.uid() references public.perfiles (id) on delete cascade,
  herramienta_id  bigint references public.herramientas (id) on delete set null,
  mensaje         text   not null check (char_length(mensaje) between 5 and 2000),
  estado          text   not null default 'abierto' check (estado in ('abierto', 'en_curso', 'resuelto')),
  creado_en       timestamptz not null default now()
);
create index reportes_perfil_idx on public.reportes (perfil_id);
create index reportes_herramienta_idx on public.reportes (herramienta_id);

-- ---------------------------------------------------------------------
-- RLS: lo activamos explícitamente (además del automático) para que la
-- migración sea segura aunque alguien desactive el RLS automático.
-- ---------------------------------------------------------------------
alter table public.areas            enable row level security;
alter table public.perfiles         enable row level security;
alter table public.perfil_areas     enable row level security;
alter table public.herramientas     enable row level security;
alter table public.perfil_herramientas enable row level security;
alter table public.uso_herramientas enable row level security;
alter table public.reportes         enable row level security;

-- Permisos de base: anon (sin sesión) no toca nada; authenticated pasa
-- por las políticas de abajo.
revoke all on public.areas, public.perfiles, public.perfil_areas, public.herramientas,
              public.perfil_herramientas, public.uso_herramientas, public.reportes from anon;
grant select, insert, update, delete on public.areas, public.perfiles, public.perfil_areas,
              public.herramientas, public.perfil_herramientas, public.uso_herramientas, public.reportes to authenticated;

-- ---------------------------------------------------------------------
-- Funciones auxiliares (security definer = corren con permisos del dueño,
-- para poder leer perfiles sin caer en recursión de políticas).
-- ---------------------------------------------------------------------
create or replace function private.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and rol = 'admin' and activo
  );
$$;

create or replace function private.es_activo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and activo
  );
$$;

revoke execute on function private.es_admin(), private.es_activo() from public, anon;
grant execute on function private.es_admin(), private.es_activo() to authenticated;

-- ---------------------------------------------------------------------
-- Políticas
-- ---------------------------------------------------------------------
-- areas
create policy "areas: leer si estás activo" on public.areas
  for select to authenticated using ((select private.es_activo()));
create policy "areas: solo admin modifica" on public.areas
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- perfiles (no hay política de insert: los crea el trigger)
create policy "perfiles: leer el propio o admin" on public.perfiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.es_admin()));
create policy "perfiles: solo admin modifica" on public.perfiles
  for update to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));
create policy "perfiles: solo admin borra" on public.perfiles
  for delete to authenticated using ((select private.es_admin()));

-- perfil_areas
create policy "perfil_areas: leer las propias o admin" on public.perfil_areas
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));
create policy "perfil_areas: solo admin modifica" on public.perfil_areas
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- herramientas: cada uno ve solo las que tiene asignadas; el admin ve todas
create policy "herramientas: leer las asignadas o admin" on public.herramientas
  for select to authenticated
  using (
    (select private.es_admin())
    or (
      activa
      and (select private.es_activo())
      and exists (
        select 1 from public.perfil_herramientas ph
        where ph.herramienta_id = herramientas.id and ph.perfil_id = (select auth.uid())
      )
    )
  );
create policy "herramientas: solo admin modifica" on public.herramientas
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- perfil_herramientas
create policy "perfil_herramientas: leer las propias o admin" on public.perfil_herramientas
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));
create policy "perfil_herramientas: solo admin modifica" on public.perfil_herramientas
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- uso_herramientas
create policy "uso: registrar el propio" on public.uso_herramientas
  for insert to authenticated
  with check (perfil_id = (select auth.uid()) and (select private.es_activo()));
create policy "uso: solo admin lee" on public.uso_herramientas
  for select to authenticated using ((select private.es_admin()));

-- reportes
create policy "reportes: enviar a nombre propio" on public.reportes
  for insert to authenticated
  with check (perfil_id = (select auth.uid()) and estado = 'abierto' and (select private.es_activo()));
create policy "reportes: leer los propios o admin" on public.reportes
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));
create policy "reportes: solo admin cambia estado" on public.reportes
  for update to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- ---------------------------------------------------------------------
-- Perfil automático al crear un usuario en Authentication.
-- El rol SIEMPRE arranca en 'usuario' y la cuenta INACTIVA (no se toma nada
-- de los metadatos): la activa el alta hecha por un admin desde el portal.
-- ---------------------------------------------------------------------
create or replace function private.crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (id, usuario, nombre)
  values (
    new.id,
    case when new.email like '%@portal.interno' then split_part(new.email, '@', 1) else new.email end,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'nombre', ''), split_part(new.email, '@', 1)), 80)
  );
  return new;
end;
$$;
revoke execute on function private.crear_perfil() from public, anon, authenticated;

create trigger al_crear_usuario
  after insert on auth.users
  for each row execute function private.crear_perfil();

-- ---------------------------------------------------------------------
-- El usuario avisa que ya cambió su contraseña provisoria.
-- Solo puede tocar su propia fila y solo ese campo.
-- ---------------------------------------------------------------------
create or replace function public.marcar_clave_cambiada()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.perfiles set debe_cambiar_clave = false where id = (select auth.uid());
$$;
revoke execute on function public.marcar_clave_cambiada() from public, anon;
grant execute on function public.marcar_clave_cambiada() to authenticated;

-- ---------------------------------------------------------------------
-- Datos iniciales: dos áreas de ejemplo y las dos herramientas.
-- ---------------------------------------------------------------------
insert into public.areas (nombre) values ('Facturación'), ('Contabilidad');

insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id) values
  ('convertidor', 'Convertidor Farmanexus a Presmed',
   'Pasa el Excel de Farmanexus al formato que pide Presmed para importar y te devuelve el archivo listo para subir.',
   'enlace', 'https://convertidor-farmanexus.vercel.app', 10,
   (select id from public.areas where nombre = 'Facturación')),
  ('facturas', 'Planilla de facturas',
   'El Google Sheets donde se cargan solas las facturas que llegan por mail, con su PDF.',
   'enlace', null, 20,
   (select id from public.areas where nombre = 'Facturación'));
