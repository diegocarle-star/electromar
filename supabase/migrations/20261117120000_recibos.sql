-- =====================================================================
-- Recibos de sueldo, etapa 1: solo consulta (17/11, pedido de Agustín)
-- Qué hace:
--   1. Permiso nuevo por usuario: perfiles.carga_recibos ("Puede cargar
--      recibos"). Es independiente del rol admin.
--   2. Deja anotado cada cambio de ese permiso (quién, a quién, cuándo),
--      también cuando un admin se lo da a sí mismo.
--   3. Tablas: recibo_lotes (una carga de un período), recibos (un PDF por
--      persona) y recibo_eventos (registro de quién hizo qué).
--   4. Bucket privado "recibos" en Storage, con tope de tamaño y solo PDF.
--   5. Funciones que se llaman desde el portal: empleados_para_recibos,
--      publicar_lote, agregar_recibo_publicado, marcar_recibo_visto y
--      registrar_descarga.
--
-- Reglas de seguridad:
--   - Sin sesión: no se ve nada.
--   - Empleado activo: lee SOLO sus recibos de lotes publicados. No escribe
--     en ninguna tabla: "visto" lo anota la base con una función.
--   - Quien tiene carga_recibos (y está activo): ve todo; crea lotes, sube,
--     asigna y borra SOLO mientras el lote está en borrador.
--   - Ser admin NO da acceso a ningún recibo ajeno, ni a los lotes, ni a
--     los archivos, ni al registro de eventos.
--   - Un lote publicado no se edita: no se reasigna, no se borra y no se
--     reemplaza ningún recibo ni archivo. Lo único que se puede hacer es
--     AGREGAR el recibo de alguien que todavía no tiene uno en ese lote
--     (agregar_recibo_publicado): sale publicado al momento y queda anotado.
--   - Usuario inactivo: no ve nada.
--   - El portal no guarda importes: solo el archivo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Permiso "Puede cargar recibos"
-- ---------------------------------------------------------------------
alter table public.perfiles
  add column carga_recibos boolean not null default false;

comment on column public.perfiles.carga_recibos is
  'Puede cargar y publicar recibos de sueldo, y ver los de todos. Solo lo cambia un admin; cada cambio queda en permiso_eventos.';

-- ¿Quien consulta tiene el permiso y está activo?
create or replace function private.carga_recibos()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and carga_recibos and activo
  );
$$;
revoke execute on function private.carga_recibos() from public, anon;
grant execute on function private.carga_recibos() to authenticated;

-- ---------------------------------------------------------------------
-- 2) Registro de cambios del permiso
-- Guarda una "foto" del nombre de usuario (igual que los reportes), así el
-- registro se entiende aunque después se borre a alguien.
-- ---------------------------------------------------------------------
create table public.permiso_eventos (
  id                   bigint generated always as identity primary key,
  permiso              text not null check (permiso in ('carga_recibos')),
  valor                boolean not null,  -- true = se lo dieron, false = se lo sacaron
  perfil_id            uuid references public.perfiles (id) on delete set null,
  perfil_usuario       text,
  -- null = el cambio se hizo por fuera del portal (panel de Supabase).
  cambiado_por         uuid references public.perfiles (id) on delete set null,
  cambiado_por_usuario text,
  en                   timestamptz not null default now()
);
create index permiso_eventos_perfil_idx on public.permiso_eventos (perfil_id);
create index permiso_eventos_cambiado_por_idx on public.permiso_eventos (cambiado_por);

alter table public.permiso_eventos enable row level security;
revoke all on public.permiso_eventos from anon, authenticated;
-- Solo lectura: las filas las escribe el trigger de abajo.
grant select on public.permiso_eventos to authenticated;

create policy "permiso_eventos: solo admin lee" on public.permiso_eventos
  for select to authenticated using ((select private.es_admin()));

create or replace function private.registrar_cambio_carga_recibos()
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
    'carga_recibos', new.carga_recibos, new.id, new.usuario, v_uid,
    (select p.usuario from public.perfiles p where p.id = v_uid)
  );
  return new;
end;
$$;
revoke execute on function private.registrar_cambio_carga_recibos() from public, anon, authenticated;

create trigger al_cambiar_carga_recibos
  before update on public.perfiles
  for each row
  when (old.carga_recibos is distinct from new.carga_recibos)
  execute function private.registrar_cambio_carga_recibos();

-- ---------------------------------------------------------------------
-- 3) Tablas
-- "on delete restrict" = no se puede borrar a un usuario que tiene recibos
-- o que participó de una carga. Para darlo de baja: perfiles.activo = false.
-- ---------------------------------------------------------------------
create table public.recibo_lotes (
  id            bigint generated always as identity primary key,
  -- Siempre el día 1 del mes (2026-10-01 = octubre de 2026).
  periodo       date not null check (extract(day from periodo) = 1 and periodo >= date '2000-01-01'),
  tipo          text not null default 'mensual' check (tipo in ('mensual', 'aguinaldo', 'otro')),
  -- borrador: solo lo ve quien carga. publicado: cada uno ve el suyo.
  estado        text not null default 'borrador' check (estado in ('borrador', 'publicado')),
  creado_por    uuid not null default auth.uid() references public.perfiles (id) on delete restrict,
  creado_en     timestamptz not null default now(),
  publicado_por uuid references public.perfiles (id) on delete restrict,
  publicado_en  timestamptz,
  unique (periodo, tipo),
  check ((estado = 'publicado') = (publicado_en is not null))
);
create index recibo_lotes_creado_por_idx on public.recibo_lotes (creado_por);
create index recibo_lotes_publicado_por_idx on public.recibo_lotes (publicado_por);

create table public.recibos (
  -- uuid y no un número correlativo: no se puede adivinar el de otro.
  id              uuid primary key default gen_random_uuid(),
  lote_id         bigint not null references public.recibo_lotes (id) on delete restrict,
  -- null mientras no se sepa de quién es ("Para revisar").
  perfil_id       uuid references public.perfiles (id) on delete restrict,
  -- Ruta dentro del bucket: lotes/<id del lote>/<uuid>.pdf
  -- El nombre original NO va en la ruta (puede traer nombre y apellido).
  archivo_path    text not null unique,
  nombre_original text not null check (char_length(nombre_original) between 1 and 200),
  -- Mismo tope que el bucket (4 MB).
  tamano_bytes    integer not null check (tamano_bytes between 1 and 4194304),
  subido_por      uuid not null default auth.uid() references public.perfiles (id) on delete restrict,
  subido_en       timestamptz not null default now(),
  -- Primera vez que lo abrió su dueño. Lo anota marcar_recibo_visto.
  visto_en        timestamptz,
  -- Un recibo por persona por lote (los "sin asignar" no cuentan).
  unique (lote_id, perfil_id),
  constraint archivo_path_valido check (
    archivo_path ~ '^lotes/[0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    and split_part(archivo_path, '/', 2) = lote_id::text
  )
);
create index recibos_perfil_idx on public.recibos (perfil_id);
create index recibos_subido_por_idx on public.recibos (subido_por);

-- Registro de eventos: solo se agrega, nunca se edita ni se borra.
-- lote_id y recibo_id van sin clave foránea a propósito: el registro tiene
-- que sobrevivir aunque se borre el recibo o el lote en borrador.
create table public.recibo_eventos (
  id         bigint generated always as identity primary key,
  tipo       text not null check (tipo in
               ('subido', 'asignado', 'publicado', 'agregado', 'visto', 'descargado', 'eliminado')),
  lote_id    bigint,
  recibo_id  uuid,
  -- De quién era el recibo en ese momento (null = sin asignar o evento del lote).
  dueno_id   uuid references public.perfiles (id) on delete restrict,
  -- Quién lo hizo (null = por fuera del portal).
  hecho_por  uuid references public.perfiles (id) on delete restrict,
  en         timestamptz not null default now()
);
create index recibo_eventos_recibo_idx on public.recibo_eventos (recibo_id);
create index recibo_eventos_lote_idx on public.recibo_eventos (lote_id);
create index recibo_eventos_dueno_idx on public.recibo_eventos (dueno_id);
create index recibo_eventos_hecho_por_idx on public.recibo_eventos (hecho_por, en desc);

-- ---------------------------------------------------------------------
-- RLS y permisos de base
-- ---------------------------------------------------------------------
alter table public.recibo_lotes   enable row level security;
alter table public.recibos        enable row level security;
alter table public.recibo_eventos enable row level security;

revoke all on public.recibo_lotes, public.recibos, public.recibo_eventos from anon, authenticated;

-- Permisos por columna (las políticas de abajo deciden QUIÉN):
--   lotes:   al crear solo se eligen período y tipo. No hay "update": se
--            publica con publicar_lote.
--   recibos: al crear se mandan los datos del archivo; después lo único que
--            se puede cambiar a mano es a quién está asignado.
--            visto_en no se puede escribir a mano.
--   eventos: solo lectura.
grant select, delete on public.recibo_lotes to authenticated;
grant insert (periodo, tipo) on public.recibo_lotes to authenticated;
grant select, delete on public.recibos to authenticated;
grant insert (lote_id, perfil_id, archivo_path, nombre_original, tamano_bytes) on public.recibos to authenticated;
grant update (perfil_id) on public.recibos to authenticated;
grant select on public.recibo_eventos to authenticated;

-- Funciones auxiliares de las políticas. Son "security definer" para que
-- una política pueda mirar otra tabla sin entrar en un círculo (la de
-- recibos mira lotes y la de lotes mira recibos).
create or replace function private.estado_lote(p_lote bigint)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select l.estado from public.recibo_lotes l where l.id = p_lote;
$$;

-- ¿Quien consulta tiene un recibo en este lote?
create or replace function private.tiene_recibo_en_lote(p_lote bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.recibos r
    where r.lote_id = p_lote and r.perfil_id = (select auth.uid())
  );
$$;

-- ¿Este archivo es un recibo publicado de quien consulta? (para Storage)
create or replace function private.es_mi_archivo_publicado(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.recibos r
    join public.recibo_lotes l on l.id = r.lote_id
    where r.archivo_path = p_path
      and r.perfil_id = (select auth.uid())
      and l.estado = 'publicado'
  );
$$;

-- ¿Este archivo es el de un recibo de un lote ya publicado? (no se borra)
create or replace function private.archivo_en_uso_publicado(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.recibos r
    join public.recibo_lotes l on l.id = r.lote_id
    where r.archivo_path = p_path
      and l.estado = 'publicado'
  );
$$;

revoke execute on function private.estado_lote(bigint), private.tiene_recibo_en_lote(bigint),
  private.es_mi_archivo_publicado(text), private.archivo_en_uso_publicado(text) from public, anon;
grant execute on function private.estado_lote(bigint), private.tiene_recibo_en_lote(bigint),
  private.es_mi_archivo_publicado(text), private.archivo_en_uso_publicado(text) to authenticated;

-- recibo_lotes
create policy "recibo_lotes: leer si cargás o si tenés un recibo publicado" on public.recibo_lotes
  for select to authenticated
  using (
    (select private.carga_recibos())
    or (
      estado = 'publicado'
      and (select private.es_activo())
      and private.tiene_recibo_en_lote(id)
    )
  );
create policy "recibo_lotes: crear solo quien carga" on public.recibo_lotes
  for insert to authenticated
  with check ((select private.carga_recibos()) and estado = 'borrador' and creado_por = (select auth.uid()));
create policy "recibo_lotes: borrar solo borradores" on public.recibo_lotes
  for delete to authenticated
  using ((select private.carga_recibos()) and estado = 'borrador');

-- recibos
create policy "recibos: leer los propios publicados o todos si cargás" on public.recibos
  for select to authenticated
  using (
    (select private.carga_recibos())
    or (
      perfil_id = (select auth.uid())
      and (select private.es_activo())
      and private.estado_lote(lote_id) = 'publicado'
    )
  );
create policy "recibos: subir solo en borrador" on public.recibos
  for insert to authenticated
  with check (
    (select private.carga_recibos())
    and private.estado_lote(lote_id) = 'borrador'
    and subido_por = (select auth.uid())
  );
create policy "recibos: asignar solo en borrador" on public.recibos
  for update to authenticated
  using ((select private.carga_recibos()) and private.estado_lote(lote_id) = 'borrador')
  with check ((select private.carga_recibos()) and private.estado_lote(lote_id) = 'borrador');
create policy "recibos: borrar solo en borrador" on public.recibos
  for delete to authenticated
  using ((select private.carga_recibos()) and private.estado_lote(lote_id) = 'borrador');

-- recibo_eventos: lee solo quien carga. Nadie escribe a mano.
create policy "recibo_eventos: leer solo quien carga" on public.recibo_eventos
  for select to authenticated using ((select private.carga_recibos()));

-- ---------------------------------------------------------------------
-- Eventos automáticos: subir, asignar y eliminar quedan anotados solos.
-- ---------------------------------------------------------------------
create or replace function private.anotar_evento_recibo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    insert into public.recibo_eventos (tipo, lote_id, recibo_id, dueno_id, hecho_por)
    values ('subido', new.lote_id, new.id, new.perfil_id, v_uid);
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.recibo_eventos (tipo, lote_id, recibo_id, dueno_id, hecho_por)
    values ('asignado', new.lote_id, new.id, new.perfil_id, v_uid);
    return new;
  else
    insert into public.recibo_eventos (tipo, lote_id, recibo_id, dueno_id, hecho_por)
    values ('eliminado', old.lote_id, old.id, old.perfil_id, v_uid);
    return old;
  end if;
end;
$$;
revoke execute on function private.anotar_evento_recibo() from public, anon, authenticated;

create trigger al_subir_recibo
  after insert on public.recibos
  for each row execute function private.anotar_evento_recibo();
create trigger al_asignar_recibo
  after update on public.recibos
  for each row
  when (old.perfil_id is distinct from new.perfil_id)
  execute function private.anotar_evento_recibo();
create trigger al_eliminar_recibo
  after delete on public.recibos
  for each row execute function private.anotar_evento_recibo();

-- ---------------------------------------------------------------------
-- 4) Storage: bucket privado "recibos"
-- Privado = no hay link público: cada archivo se pide con sesión y pasa
-- por las políticas de abajo. Tope de 4 MB (Vercel corta en 4,5 MB lo que
-- devuelve una función) y solo PDF.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recibos', 'recibos', false, 4194304, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Leer: quien carga, o el dueño de un recibo publicado.
create policy "recibos: leer archivo propio publicado o si cargás" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'recibos'
    and (
      (select private.carga_recibos())
      or ((select private.es_activo()) and private.es_mi_archivo_publicado(name))
    )
  );
-- Subir: solo quien carga, solo bajo lotes/<número>/<uuid>.pdf
create policy "recibos: subir archivo solo quien carga" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'recibos'
    and (select private.carga_recibos())
    and name ~ '^lotes/[0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
  );
-- Borrar: solo quien carga, y nunca el archivo de un recibo ya publicado.
create policy "recibos: borrar archivo solo quien carga" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'recibos'
    and (select private.carga_recibos())
    and not private.archivo_en_uso_publicado(name)
  );
-- No hay política de "update": un archivo subido no se pisa ni se mueve.

-- ---------------------------------------------------------------------
-- 5) Funciones que llama el portal
-- ---------------------------------------------------------------------

-- Lista de personas para asignar recibos. Quien carga no es admin, así que
-- no puede leer la tabla perfiles: esta función le da SOLO id, usuario,
-- nombre y si está activo (ni el rol ni los otros permisos).
create or replace function public.empleados_para_recibos()
returns table (id uuid, usuario text, nombre text, activo boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.carga_recibos()) then
    raise exception 'sin_permiso';
  end if;
  return query
    select p.id, p.usuario, coalesce(p.nombre, p.usuario), p.activo
    from public.perfiles p
    order by 3;
end;
$$;
revoke execute on function public.empleados_para_recibos() from public, anon;
grant execute on function public.empleados_para_recibos() to authenticated;

-- Publica un lote. Solo salen los recibos asignados; los que quedaron sin
-- asignar siguen en el lote, invisibles para los empleados.
-- Devuelve { "publicados": n, "sin_asignar": n }.
create or replace function public.publicar_lote(p_lote bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid := (select auth.uid());
  v_estado      text;
  v_asignados   integer;
  v_sin_asignar integer;
begin
  if v_uid is null or not (select private.carga_recibos()) then
    raise exception 'sin_permiso';
  end if;

  -- "for update" traba el lote: dos personas no lo publican a la vez.
  select l.estado into v_estado from public.recibo_lotes l where l.id = p_lote for update;
  if v_estado is null then
    raise exception 'no_existe';
  end if;
  if v_estado <> 'borrador' then
    raise exception 'ya_publicado';
  end if;

  select count(r.perfil_id), count(*) - count(r.perfil_id)
    into v_asignados, v_sin_asignar
    from public.recibos r where r.lote_id = p_lote;
  if v_asignados = 0 then
    raise exception 'sin_asignados';
  end if;

  update public.recibo_lotes
     set estado = 'publicado', publicado_por = v_uid, publicado_en = now()
   where id = p_lote;

  insert into public.recibo_eventos (tipo, lote_id, hecho_por) values ('publicado', p_lote, v_uid);

  return jsonb_build_object('publicados', v_asignados, 'sin_asignar', v_sin_asignar);
end;
$$;
revoke execute on function public.publicar_lote(bigint) from public, anon;
grant execute on function public.publicar_lote(bigint) to authenticated;

-- Agrega el recibo de una persona a un lote YA publicado (por ejemplo, si
-- liquidación se olvidó de alguien). Solo agrega: la persona tiene que estar
-- activa y no tener todavía un recibo en ese lote. El archivo ya tiene que
-- estar subido a Storage. El recibo queda visible para su dueño al momento,
-- y queda anotado quién lo agregó y cuándo (evento "agregado").
-- Devuelve el id del recibo nuevo.
create or replace function public.agregar_recibo_publicado(
  p_lote bigint, p_perfil uuid, p_path text, p_nombre text, p_tamano integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_estado text;
  v_id     uuid;
begin
  if v_uid is null or not (select private.carga_recibos()) then
    raise exception 'sin_permiso';
  end if;

  -- Traba el lote mientras se agrega: dos personas no agregan a la vez.
  select l.estado into v_estado from public.recibo_lotes l where l.id = p_lote for update;
  if v_estado is null then
    raise exception 'no_existe';
  end if;
  if v_estado <> 'publicado' then
    -- En un borrador se carga con el flujo normal.
    raise exception 'no_publicado';
  end if;
  if p_perfil is null or not exists (select 1 from public.perfiles p where p.id = p_perfil and p.activo) then
    raise exception 'empleado_invalido';
  end if;
  if exists (select 1 from public.recibos r where r.lote_id = p_lote and r.perfil_id = p_perfil) then
    raise exception 'ya_tiene_recibo';
  end if;

  -- Las restricciones de la tabla validan la ruta (formato, que sea de este
  -- lote y que no la use otro recibo), el nombre y el tamaño.
  insert into public.recibos (lote_id, perfil_id, archivo_path, nombre_original, tamano_bytes, subido_por)
  values (p_lote, p_perfil, p_path, p_nombre, p_tamano, v_uid)
  returning id into v_id;

  insert into public.recibo_eventos (tipo, lote_id, recibo_id, dueno_id, hecho_por)
  values ('agregado', p_lote, v_id, p_perfil, v_uid);

  return v_id;
end;
$$;
revoke execute on function public.agregar_recibo_publicado(bigint, uuid, text, text, integer) from public, anon;
grant execute on function public.agregar_recibo_publicado(bigint, uuid, text, text, integer) to authenticated;

-- Freno simple contra el abuso (igual que en capacitaciones): como mucho
-- 300 aperturas o descargas por hora por persona.
create or replace function private.frenar_eventos_recibo(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.recibo_eventos e
    where e.hecho_por = p_uid and e.tipo in ('visto', 'descargado') and e.en > now() - interval '1 hour'
  ) >= 300 then
    raise exception 'demasiados_pedidos';
  end if;
end;
$$;
revoke execute on function private.frenar_eventos_recibo(uuid) from public, anon, authenticated;

-- El dueño abrió su recibo. Anota la fecha SOLO la primera vez.
-- Devuelve true si era la primera vez.
create or replace function public.marcar_recibo_visto(p_recibo uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_lote   bigint;
  v_visto  timestamptz;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select r.lote_id, r.visto_en into v_lote, v_visto
    from public.recibos r
    join public.recibo_lotes l on l.id = r.lote_id
   where r.id = p_recibo and r.perfil_id = v_uid and l.estado = 'publicado'
     for update of r;
  -- Mismo error si no existe, si es de otro o si está en borrador:
  -- así no se puede averiguar si un recibo existe.
  if v_lote is null then
    raise exception 'no_disponible';
  end if;
  if v_visto is not null then
    return false;
  end if;

  perform private.frenar_eventos_recibo(v_uid);
  update public.recibos set visto_en = now() where id = p_recibo;
  insert into public.recibo_eventos (tipo, lote_id, recibo_id, dueno_id, hecho_por)
  values ('visto', v_lote, p_recibo, v_uid, v_uid);
  return true;
end;
$$;
revoke execute on function public.marcar_recibo_visto(uuid) from public, anon;
grant execute on function public.marcar_recibo_visto(uuid) to authenticated;

-- Anota que alguien abrió o descargó el archivo: el dueño (si está
-- publicado) o quien carga recibos.
create or replace function public.registrar_descarga(p_recibo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_carga boolean := (select private.carga_recibos());
  v_lote  bigint;
  v_dueno uuid;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select r.lote_id, r.perfil_id into v_lote, v_dueno
    from public.recibos r
    join public.recibo_lotes l on l.id = r.lote_id
   where r.id = p_recibo
     and (v_carga or (r.perfil_id = v_uid and l.estado = 'publicado'));
  if v_lote is null then
    raise exception 'no_disponible';
  end if;

  perform private.frenar_eventos_recibo(v_uid);
  insert into public.recibo_eventos (tipo, lote_id, recibo_id, dueno_id, hecho_por)
  values ('descargado', v_lote, p_recibo, v_dueno, v_uid);
end;
$$;
revoke execute on function public.registrar_descarga(uuid) from public, anon;
grant execute on function public.registrar_descarga(uuid) to authenticated;
