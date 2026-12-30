-- =====================================================================
-- Coberturas especiales — Etapa 3, Tarea 3.1: adjuntos privados de pedidos
-- =====================================================================
-- Qué hace:
--   1. Bucket privado "coberturas": fotos (JPG, PNG, WebP) y PDF hasta 4 MB.
--      Ruta exacta: pedido/<pedido_id>/<uuid>.<jpg|png|webp|pdf>.
--   2. Políticas de Storage: solo perfiles con private.gestiona_coberturas();
--      lectura en pedidos existentes y subida solo en pedidos editables.
--   3. Tabla inmutable public.cob_adjuntos (RLS solo private.gestiona_coberturas()).
--   4. RPC public.cob_registrar_adjunto (tope 20 por pedido, valida dueño y tamaño real).
--   5. private.cob_adjuntos_huerfanos() para limpieza manual desde SQL Editor.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Bucket privado "coberturas"
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coberturas', 'coberturas', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- 2) Control de rutas en Storage (solo private.gestiona_coberturas())
-- ---------------------------------------------------------------------
create or replace function private.cob_puede_leer_ruta_adjunto(p_ruta text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m text[] := regexp_match(
    coalesce(p_ruta, ''),
    '^pedido/([1-9][0-9]{0,17})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
begin
  if v_m is null or not coalesce((select private.gestiona_coberturas()), false) then
    return false;
  end if;
  return exists (select 1 from public.cob_pedidos p where p.id = v_m[1]::bigint);
end;
$$;
revoke execute on function private.cob_puede_leer_ruta_adjunto(text) from public, anon;
grant execute on function private.cob_puede_leer_ruta_adjunto(text) to authenticated;

create or replace function private.cob_puede_subir_ruta_adjunto(p_ruta text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m text[] := regexp_match(
    coalesce(p_ruta, ''),
    '^pedido/([1-9][0-9]{0,17})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
begin
  if v_m is null or not coalesce((select private.gestiona_coberturas()), false) then
    return false;
  end if;
  return exists (
    select 1 from public.cob_pedidos p
     where p.id = v_m[1]::bigint
       and p.estado <> 'anulado'
       and not (p.importado and p.estado in ('dispensado', 'anulado'))
  );
end;
$$;
revoke execute on function private.cob_puede_subir_ruta_adjunto(text) from public, anon;
grant execute on function private.cob_puede_subir_ruta_adjunto(text) to authenticated;

create policy "coberturas: subir adjunto de pedido" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'coberturas' and private.cob_puede_subir_ruta_adjunto(name));

create policy "coberturas: leer adjunto de pedido" on storage.objects
  for select to authenticated
  using (bucket_id = 'coberturas' and private.cob_puede_leer_ruta_adjunto(name));
-- Sin políticas de update ni delete: un archivo subido no se pisa ni se borra.

-- ---------------------------------------------------------------------
-- 3) Tabla inmutable public.cob_adjuntos
-- ---------------------------------------------------------------------
create table public.cob_adjuntos (
  id                 uuid primary key default gen_random_uuid(),
  pedido_id          bigint not null references public.cob_pedidos (id) on delete restrict,
  cotizacion_id      bigint references public.cob_cotizaciones (id) on delete restrict,
  tipo               text not null check (tipo in ('receta', 'cotizacion', 'otro')),
  ruta               text not null unique,
  mime               text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes              integer not null check (bytes between 1 and 4194304),
  nombre             text not null check (char_length(nombre) between 1 and 120 and nombre !~ '[[:cntrl:]/\\]'),
  cargado_por        uuid references public.perfiles (id) on delete restrict,
  cargado_por_nombre text not null check (char_length(cargado_por_nombre) between 1 and 120),
  creado_en          timestamptz not null default now(),
  constraint cob_adjuntos_cotizacion_solo_cotizacion check (cotizacion_id is null or tipo = 'cotizacion')
);

create index cob_adjuntos_pedido_idx on public.cob_adjuntos (pedido_id, creado_en desc);
create index cob_adjuntos_cotizacion_idx on public.cob_adjuntos (cotizacion_id) where cotizacion_id is not null;

comment on table public.cob_adjuntos is
  'Coberturas especiales: adjuntos privados (recetas, cotizaciones o comprobantes) vinculados a cob_pedidos. Vive en el bucket privado "coberturas"; solo se crea vía cob_registrar_adjunto y es inmutable.';
comment on column public.cob_adjuntos.ruta is
  'Ruta en el bucket privado "coberturas": pedido/<pedido_id>/<uuid>.<jpg|png|webp|pdf>.';

alter table public.cob_adjuntos enable row level security;
revoke all on public.cob_adjuntos from anon, authenticated;
grant select on public.cob_adjuntos to authenticated;

create policy "cob_adjuntos: ver solo con permiso coberturas" on public.cob_adjuntos
  for select to authenticated
  using (private.gestiona_coberturas());

create trigger cob_adjuntos_no_se_editan
  before update or delete on public.cob_adjuntos
  for each row execute function private.adjunto_inmutable();
create trigger cob_adjuntos_no_se_vacian
  before truncate on public.cob_adjuntos
  for each statement execute function private.adjunto_inmutable();

-- ---------------------------------------------------------------------
-- 4) RPC public.cob_registrar_adjunto
-- ---------------------------------------------------------------------
create or replace function public.cob_registrar_adjunto(
  p_pedido_id bigint,
  p_tipo text,
  p_ruta text,
  p_nombre text,
  p_mime text,
  p_cotizacion_id bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_estado     text;
  v_importado  boolean;
  v_cant       integer;
  v_m          text[];
  v_ext        text;
  v_tam        bigint;
  v_obj_mime   text;
  v_nombre     text;
  v_autor_nom  text;
  v_id         uuid;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;

  if p_pedido_id is null then
    raise exception 'pedido_no_encontrado';
  end if;

  select p.estado, p.importado
    into v_estado, v_importado
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;

  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_importado and v_estado in ('dispensado', 'anulado') then
    raise exception 'pedido_solo_lectura';
  end if;
  if v_estado = 'anulado' then
    raise exception 'pedido_no_editable';
  end if;

  if p_tipo is null or p_tipo not in ('receta', 'cotizacion', 'otro') then
    raise exception 'tipo_archivo_invalido';
  end if;

  if p_cotizacion_id is not null then
    if p_tipo <> 'cotizacion' then
      raise exception 'adjunto_invalido';
    end if;
    if not exists (
      select 1 from public.cob_cotizaciones c
       where c.id = p_cotizacion_id and c.pedido_id = p_pedido_id
    ) then
      raise exception 'cotizacion_no_encontrada';
    end if;
  end if;

  select count(*) into v_cant from public.cob_adjuntos a where a.pedido_id = p_pedido_id;
  if v_cant >= 20 then
    raise exception 'limite_adjuntos';
  end if;

  v_m := regexp_match(
    coalesce(p_ruta, ''),
    '^pedido/([1-9][0-9]{0,17})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
  if v_m is null or v_m[1]::bigint <> p_pedido_id then
    raise exception 'adjunto_invalido';
  end if;
  v_ext := v_m[2];

  if p_mime is null or not ((p_mime, v_ext) in (
       ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
    raise exception 'adjunto_invalido';
  end if;

  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
    into v_tam, v_obj_mime
    from storage.objects o
   where o.bucket_id = 'coberturas'
     and o.name = p_ruta
     and coalesce(o.owner_id, o.owner::text) = v_uid::text;

  if not found then
    raise exception 'adjunto_no_encontrado';
  end if;

  if exists (select 1 from public.cob_adjuntos a where a.ruta = p_ruta) then
    raise exception 'adjunto_usado';
  end if;

  if v_tam is null or v_tam < 1 then
    raise exception 'adjunto_invalido';
  end if;
  if v_tam > 4194304 then
    raise exception 'adjunto_grande';
  end if;

  if v_obj_mime is not null and v_obj_mime <> p_mime then
    raise exception 'adjunto_invalido';
  end if;

  v_nombre := left(btrim(regexp_replace(coalesce(p_nombre, ''), '[[:cntrl:]/\\]', '', 'g')), 120);
  if v_nombre in ('', '.', '..') then
    v_nombre := 'archivo.' || v_ext;
  end if;

  select left(coalesce(nullif(btrim(p.nombre), ''), nullif(btrim(p.usuario), ''), 'Sistema'), 120)
    into v_autor_nom
    from public.perfiles p
   where p.id = v_uid;

  insert into public.cob_adjuntos (
    pedido_id, cotizacion_id, tipo, ruta, mime, bytes, nombre, cargado_por, cargado_por_nombre
  ) values (
    p_pedido_id, p_cotizacion_id, p_tipo, p_ruta, p_mime, v_tam::integer, v_nombre, v_uid, coalesce(v_autor_nom, 'Sistema')
  )
  returning id into v_id;

  return v_id;
end;
$$;
revoke execute on function public.cob_registrar_adjunto(bigint, text, text, text, text, bigint) from public, anon;
grant execute on function public.cob_registrar_adjunto(bigint, text, text, text, text, bigint) to authenticated;

comment on function public.cob_registrar_adjunto(bigint, text, text, text, text, bigint) is
  'Registra en public.cob_adjuntos un archivo previamente subido por el usuario al bucket privado "coberturas". Exige gestiona_coberturas(), controla tope de 20 adjuntos y verifica dueño y tamaño real en Storage.';

-- ---------------------------------------------------------------------
-- 5) Limpieza de huérfanos en Storage (> 24 h sin fila en cob_adjuntos)
-- ---------------------------------------------------------------------
create or replace function private.cob_adjuntos_huerfanos()
returns table (ruta text, subido_en timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, o.created_at
    from storage.objects o
   where o.bucket_id = 'coberturas'
     and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from public.cob_adjuntos a where a.ruta = o.name)
   order by o.created_at;
$$;
revoke execute on function private.cob_adjuntos_huerfanos() from public, anon, authenticated;

comment on function private.cob_adjuntos_huerfanos() is
  'Lista objetos del bucket "coberturas" subidos hace más de 24 h que no fueron registrados en public.cob_adjuntos. Uso manual en SQL Editor.';
