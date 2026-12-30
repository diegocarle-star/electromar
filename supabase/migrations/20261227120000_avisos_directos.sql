-- =====================================================================
-- Avisos directos: avisos privados de una persona a otra, con histórico
-- (22/12/2026, spec: SPEC_AVISOS_DIRECTOS).
-- Qué hace:
--   1. Tablas nuevas (RLS activo, sin escritura directa desde el cliente):
--      - public.avisos_directos_pares: quién le puede avisar a quién. No se
--        lee desde el portal; los pares se cargan a mano al publicar.
--      - public.avisos_directos: el aviso (lo escrito no cambia).
--      - public.avisos_directos_mensajes, _archivos y _eventos (inmutables,
--        también desde el panel de Supabase).
--      Las leen SOLO quien manda y quien recibe cada aviso, activos e
--      internos. Ningún rol ve avisos ajenos.
--   2. Bucket privado "avisos-directos" (ruta <quien sube>/<uuid>.<ext>).
--      Sin update ni delete.
--   3. RPC para todo el ciclo, campana, listado y push acotado.
--   4. Timbre {tipo:'aviso_directo', id} solo a las dos partes.
--
-- DATOS DE SALUD: título, detalle, respuestas, motivos, nombres de archivo y
-- de personas nunca viajan en logs, timbre ni push, ni los mira el buscador
-- general. Las pruebas usan siempre datos inventados.
--
-- Publicación: solo agrega (tablas, un bucket y funciones): el código viejo
-- sigue andando igual.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tablas
-- ---------------------------------------------------------------------
create table public.avisos_directos_pares (
  remitente_id    uuid not null references public.perfiles (id) on delete cascade,
  destinatario_id uuid not null references public.perfiles (id) on delete cascade,
  creado_en       timestamptz not null default now(),
  primary key (remitente_id, destinatario_id),
  constraint avisos_directos_pares_distintos_check check (remitente_id <> destinatario_id)
);

create index avisos_directos_pares_destinatario_idx on public.avisos_directos_pares (destinatario_id);

comment on table public.avisos_directos_pares is
  'Quién le puede mandar avisos directos a quién. No se lee ni se escribe desde el portal (solo por las RPC); los pares se cargan a mano.';

create table public.avisos_directos (
  id                       bigint generated always as identity primary key,
  remitente_id             uuid not null references public.perfiles (id) on delete restrict,
  -- "Fotos" de los nombres: un empleado no lee perfiles ajenos.
  remitente_nombre         text not null check (char_length(remitente_nombre) between 1 and 120),
  destinatario_id          uuid not null references public.perfiles (id) on delete restrict,
  destinatario_nombre      text not null check (char_length(destinatario_nombre) between 1 and 120),
  tema                     text not null check (tema in ('general', 'afiliado', 'plata', 'tarea_vencida')),
  titulo                   text not null check (char_length(titulo) between 3 and 120),
  detalle                  text not null check (char_length(detalle) between 1 and 4000),
  pide_decision            boolean not null default false,
  estado                   text not null default 'enviado'
                           check (estado in ('enviado', 'aprobado', 'rechazado', 'anulado')),
  visto_en                 timestamptz,
  decidido_en              timestamptz,
  motivo                   text check (motivo is null or char_length(motivo) between 1 and 500),
  novedad_remitente_en     timestamptz,
  novedad_destinatario_en  timestamptz,
  creado_en                timestamptz not null default now(),
  actualizado_en           timestamptz not null default now(),
  constraint avisos_directos_distintos_check check (remitente_id <> destinatario_id),
  constraint avisos_directos_decidido_coherente_check
    check (estado not in ('aprobado', 'rechazado')
           or (pide_decision and decidido_en is not null and visto_en is not null)),
  constraint avisos_directos_cierre_con_motivo_check
    check (estado not in ('rechazado', 'anulado') or motivo is not null)
);

create index avisos_directos_remitente_idx on public.avisos_directos (remitente_id, creado_en desc);
create index avisos_directos_destinatario_idx on public.avisos_directos (destinatario_id, creado_en desc);

comment on table public.avisos_directos is
  'Avisos privados entre dos personas (pueden llevar DATOS DE SALUD): los ven solo quien manda y quien recibe. Lo escrito no se cambia ni se borra. Se escribe solo con las RPC.';

create table public.avisos_directos_mensajes (
  id           bigint generated always as identity primary key,
  aviso_id     bigint not null references public.avisos_directos (id) on delete restrict,
  autor_id     uuid not null references public.perfiles (id) on delete restrict,
  autor_nombre text not null check (char_length(autor_nombre) between 1 and 120),
  -- Nulo: la respuesta es solo un archivo.
  texto        text check (texto is null or char_length(texto) between 1 and 2000),
  creado_en    timestamptz not null default now()
);

create index avisos_directos_mensajes_aviso_idx on public.avisos_directos_mensajes (aviso_id, id);
create index avisos_directos_mensajes_autor_idx on public.avisos_directos_mensajes (autor_id);

comment on table public.avisos_directos_mensajes is
  'Conversación de cada aviso directo. Inmutable. Solo lo escriben las RPC.';

create table public.avisos_directos_archivos (
  id         uuid primary key default gen_random_uuid(),
  aviso_id   bigint not null references public.avisos_directos (id) on delete restrict,
  -- Nulo: el archivo es del aviso, no de una respuesta.
  mensaje_id bigint references public.avisos_directos_mensajes (id) on delete restrict,
  ruta       text not null unique,
  mime       text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes      integer not null check (bytes between 1 and 4194304),
  nombre     text not null check (char_length(nombre) between 1 and 120 and nombre !~ '[[:cntrl:]/\\]'),
  subido_por uuid not null references public.perfiles (id) on delete restrict,
  creado_en  timestamptz not null default now()
);

create index avisos_directos_archivos_aviso_idx on public.avisos_directos_archivos (aviso_id);
create index avisos_directos_archivos_mensaje_idx on public.avisos_directos_archivos (mensaje_id);
create index avisos_directos_archivos_subido_por_idx on public.avisos_directos_archivos (subido_por);

comment on table public.avisos_directos_archivos is
  'Archivos de cada aviso (hasta 5) y de sus respuestas (1 cada una), en el bucket privado "avisos-directos". Inmutable. Solo lo escriben las RPC.';

create table public.avisos_directos_eventos (
  id           bigint generated always as identity primary key,
  aviso_id     bigint not null references public.avisos_directos (id) on delete restrict,
  tipo         text not null check (tipo in ('creado', 'visto', 'aprobado', 'rechazado', 'anulado')),
  autor_id     uuid not null references public.perfiles (id) on delete restrict,
  autor_nombre text not null check (char_length(autor_nombre) between 1 and 120),
  creado_en    timestamptz not null default now()
);

create index avisos_directos_eventos_aviso_idx on public.avisos_directos_eventos (aviso_id, id);
create index avisos_directos_eventos_autor_idx on public.avisos_directos_eventos (autor_id);

comment on table public.avisos_directos_eventos is
  'Historial inmutable de cada aviso directo (quién, qué y cuándo). Solo lo escriben las RPC.';

-- Nada se edita, borra ni vacía. Frena también al panel de Supabase.
create or replace function private.avisos_directos_historial_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.avisos_directos_historial_inmutable() from public, anon, authenticated;
comment on function private.avisos_directos_historial_inmutable() is
  'Frena toda edición, borrado o vaciado del historial de los avisos directos.';

-- Del aviso cambia solo su avance (estado, visto, novedades). Lo escrito no
-- cambia nunca, y lo que se anota una vez (visto, decisión, motivo) tampoco.
create or replace function private.aviso_directo_solo_avanza()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.remitente_id, new.remitente_nombre, new.destinatario_id, new.destinatario_nombre,
      new.tema, new.titulo, new.detalle, new.pide_decision, new.creado_en)
     is distinct from
     (old.id, old.remitente_id, old.remitente_nombre, old.destinatario_id, old.destinatario_nombre,
      old.tema, old.titulo, old.detalle, old.pide_decision, old.creado_en)
     or (old.estado <> 'enviado' and new.estado is distinct from old.estado)
     or (old.visto_en is not null and new.visto_en is distinct from old.visto_en)
     or (old.decidido_en is not null and new.decidido_en is distinct from old.decidido_en)
     or (old.motivo is not null and new.motivo is distinct from old.motivo) then
    raise exception 'historial_no_se_modifica';
  end if;
  return new;
end;
$$;
revoke execute on function private.aviso_directo_solo_avanza() from public, anon, authenticated;
comment on function private.aviso_directo_solo_avanza() is
  'En un aviso directo no se cambia lo escrito ni lo ya anotado (visto, decisión, motivo, estado final).';

create trigger avisos_directos_solo_avanzan
  before update on public.avisos_directos
  for each row execute function private.aviso_directo_solo_avanza();
create trigger avisos_directos_no_se_borran
  before delete on public.avisos_directos
  for each row execute function private.avisos_directos_historial_inmutable();
create trigger avisos_directos_no_se_vacian
  before truncate on public.avisos_directos
  for each statement execute function private.avisos_directos_historial_inmutable();
create trigger avisos_directos_mensajes_no_se_editan
  before update or delete on public.avisos_directos_mensajes
  for each row execute function private.avisos_directos_historial_inmutable();
create trigger avisos_directos_mensajes_no_se_vacian
  before truncate on public.avisos_directos_mensajes
  for each statement execute function private.avisos_directos_historial_inmutable();
create trigger avisos_directos_archivos_no_se_editan
  before update or delete on public.avisos_directos_archivos
  for each row execute function private.avisos_directos_historial_inmutable();
create trigger avisos_directos_archivos_no_se_vacian
  before truncate on public.avisos_directos_archivos
  for each statement execute function private.avisos_directos_historial_inmutable();
create trigger avisos_directos_eventos_no_se_editan
  before update or delete on public.avisos_directos_eventos
  for each row execute function private.avisos_directos_historial_inmutable();
create trigger avisos_directos_eventos_no_se_vacian
  before truncate on public.avisos_directos_eventos
  for each statement execute function private.avisos_directos_historial_inmutable();

-- ---------------------------------------------------------------------
-- 2) Quién puede ver un aviso y RLS
-- ---------------------------------------------------------------------
-- es_activo() ya excluye inactivos y externos.
create or replace function private.puede_ver_aviso_directo(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.es_activo()), false)
     and exists (
       select 1 from public.avisos_directos a
        where a.id = p_id and (select auth.uid()) in (a.remitente_id, a.destinatario_id)
     );
$$;
revoke execute on function private.puede_ver_aviso_directo(bigint) from public, anon, authenticated;
grant execute on function private.puede_ver_aviso_directo(bigint) to authenticated;
comment on function private.puede_ver_aviso_directo(bigint) is
  'Verdadero solo si quien llama está activo, es interno y es quien manda o quien recibe ese aviso. Lo usan las políticas de lectura.';

alter table public.avisos_directos_pares enable row level security;
alter table public.avisos_directos enable row level security;
alter table public.avisos_directos_mensajes enable row level security;
alter table public.avisos_directos_archivos enable row level security;
alter table public.avisos_directos_eventos enable row level security;
revoke all on public.avisos_directos_pares, public.avisos_directos, public.avisos_directos_mensajes,
  public.avisos_directos_archivos, public.avisos_directos_eventos from public, anon, authenticated;
grant select on public.avisos_directos, public.avisos_directos_mensajes,
  public.avisos_directos_archivos, public.avisos_directos_eventos to authenticated;

create policy "avisos_directos: solo las dos partes" on public.avisos_directos
  for select to authenticated
  using (
    (select private.es_activo())
    and (select auth.uid()) in (remitente_id, destinatario_id)
  );
create policy "avisos_directos_mensajes: solo las dos partes" on public.avisos_directos_mensajes
  for select to authenticated
  using (private.puede_ver_aviso_directo(aviso_id));
create policy "avisos_directos_archivos: solo las dos partes" on public.avisos_directos_archivos
  for select to authenticated
  using (private.puede_ver_aviso_directo(aviso_id));
create policy "avisos_directos_eventos: solo las dos partes" on public.avisos_directos_eventos
  for select to authenticated
  using (private.puede_ver_aviso_directo(aviso_id));
-- Los pares no tienen grants ni políticas. Sin políticas de insert, update ni
-- delete en ninguna: se escribe solo con las RPC.

-- ---------------------------------------------------------------------
-- 3) Acceso al módulo y bucket privado "avisos-directos"
-- ---------------------------------------------------------------------
create or replace function public.avisos_directos_acceso()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.es_activo()), false)
     and (
       exists (select 1 from public.avisos_directos_pares p
                where (select auth.uid()) in (p.remitente_id, p.destinatario_id))
       or exists (select 1 from public.avisos_directos a
                   where (select auth.uid()) in (a.remitente_id, a.destinatario_id))
     );
$$;
revoke execute on function public.avisos_directos_acceso() from public, anon, authenticated;
grant execute on function public.avisos_directos_acceso() to authenticated;
comment on function public.avisos_directos_acceso() is
  'Verdadero si quien llama (activo e interno) está en algún par o en algún aviso: decide el menú y quién sube archivos.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avisos-directos', 'avisos-directos', false, 4194304,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- La forma de la ruta: <uuid de quien sube>/<uuid>.<ext>. Devuelve
-- {quien sube, extensión} o null.
create or replace function private.aviso_directo_partes_ruta(p_ruta text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select regexp_match(
    coalesce(p_ruta, ''),
    '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
$$;
revoke execute on function private.aviso_directo_partes_ruta(text) from public, anon, authenticated;
comment on function private.aviso_directo_partes_ruta(text) is
  'Quién subió y la extensión de una ruta del bucket avisos-directos (null si no tiene la forma exacta).';

create or replace function private.puede_subir_ruta_aviso_directo(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.avisos_directos_acceso()
     and coalesce((private.aviso_directo_partes_ruta(p_ruta))[1] = (select auth.uid())::text, false);
$$;
revoke execute on function private.puede_subir_ruta_aviso_directo(text) from public, anon, authenticated;
grant execute on function private.puede_subir_ruta_aviso_directo(text) to authenticated;
comment on function private.puede_subir_ruta_aviso_directo(text) is
  'Sube archivos solo quien tiene acceso a avisos directos, y solo a su propia carpeta, con la ruta exacta.';

-- Una vez registrado manda solo el aviso; antes, lo lee quien lo subió.
create or replace function private.puede_leer_ruta_aviso_directo(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.aviso_directo_partes_ruta(p_ruta) is not null
     and (
       (
         coalesce((select private.es_activo()), false)
         and (private.aviso_directo_partes_ruta(p_ruta))[1] = (select auth.uid())::text
         and not exists (select 1 from public.avisos_directos_archivos r where r.ruta = p_ruta)
       )
       or exists (
         select 1 from public.avisos_directos_archivos a
          where a.ruta = p_ruta and private.puede_ver_aviso_directo(a.aviso_id)
       )
     );
$$;
revoke execute on function private.puede_leer_ruta_aviso_directo(text) from public, anon, authenticated;
grant execute on function private.puede_leer_ruta_aviso_directo(text) to authenticated;
comment on function private.puede_leer_ruta_aviso_directo(text) is
  'Lee un archivo quien puede ver el aviso donde está registrado, o quien lo subió (si sigue activo) mientras no esté registrado.';

create policy "avisos-directos: subir a la propia carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avisos-directos' and private.puede_subir_ruta_aviso_directo(name));
create policy "avisos-directos: leer" on storage.objects
  for select to authenticated
  using (bucket_id = 'avisos-directos' and private.puede_leer_ruta_aviso_directo(name));
-- Sin políticas de update ni delete: un archivo subido no se pisa ni se borra.

-- ---------------------------------------------------------------------
-- 4) Ayudas internas de las RPC
-- ---------------------------------------------------------------------
create or replace function private.aviso_directo_nombre(p_perfil uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select left(coalesce(nullif(btrim(p.nombre), ''), nullif(btrim(p.usuario), '')), 120)
       from public.perfiles p where p.id = p_perfil),
    'Sin nombre');
$$;
revoke execute on function private.aviso_directo_nombre(uuid) from public, anon, authenticated;
comment on function private.aviso_directo_nombre(uuid) is
  'Nombre (o usuario) de una persona, para dejarlo escrito en los avisos directos.';

create or replace function private.anotar_evento_aviso_directo(p_id bigint, p_tipo text, p_cuando timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.avisos_directos_eventos (aviso_id, tipo, autor_id, autor_nombre, creado_en)
  values (p_id, p_tipo, (select auth.uid()), private.aviso_directo_nombre((select auth.uid())), p_cuando);
$$;
revoke execute on function private.anotar_evento_aviso_directo(bigint, text, timestamptz) from public, anon, authenticated;
comment on function private.anotar_evento_aviso_directo(bigint, text, timestamptz) is
  'Suma un evento al historial de un aviso directo con quien llama como autor.';

-- Timbre con solo {tipo, id}: a las dos partes y a nadie más.
create or replace function private.timbre_aviso_directo(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.avisos_directos%rowtype;
begin
  select * into v_row from public.avisos_directos a where a.id = p_id;
  perform private.tocar_timbre('u:' || v_row.remitente_id::text, 'aviso_directo', p_id);
  perform private.tocar_timbre('u:' || v_row.destinatario_id::text, 'aviso_directo', p_id);
end;
$$;
revoke execute on function private.timbre_aviso_directo(bigint) from public, anon, authenticated;
comment on function private.timbre_aviso_directo(bigint) is
  'Avisa por Realtime {tipo: aviso_directo, id} a u:<quien manda> y u:<quien recibe>. Nunca lleva texto.';

-- La única definición de "pendiente": la usan la campana y el listado.
-- Anulado sin ver: nunca pendiente para quien recibe.
create or replace function private.aviso_directo_pendiente(p_aviso public.avisos_directos, p_uid uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_uid = (p_aviso).destinatario_id then
      not ((p_aviso).estado = 'anulado' and (p_aviso).visto_en is null)
      and ((p_aviso).visto_en is null
           or ((p_aviso).pide_decision and (p_aviso).estado = 'enviado')
           or (p_aviso).novedad_destinatario_en is not null)
    when p_uid = (p_aviso).remitente_id then (p_aviso).novedad_remitente_en is not null
    else false
  end;
$$;
revoke execute on function private.aviso_directo_pendiente(public.avisos_directos, uuid) from public, anon, authenticated;
grant execute on function private.aviso_directo_pendiente(public.avisos_directos, uuid) to authenticated;
comment on function private.aviso_directo_pendiente(public.avisos_directos, uuid) is
  'Si un aviso le pide algo a esa persona. Para quien recibe: sin ver, con decisión sin tomar o con novedad (nunca si se anuló sin verlo). Para quien manda: con novedad. No lee tablas.';

-- Controla una lista [{ruta, nombre, mime}] y devuelve [{ruta, nombre, mime, bytes}].
create or replace function private.validar_archivos_aviso_directo(p_archivos jsonb, p_maximo integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_item     jsonb;
  v_ruta     text;
  v_mime     text;
  v_ext      text;
  v_nombre   text;
  v_tam      bigint;
  v_obj_mime text;
  v_rutas    text[] := '{}';
  v_salida   jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_archivos) is distinct from 'array' then
    raise exception 'archivos_invalidos';
  end if;
  if jsonb_array_length(p_archivos) > p_maximo then
    raise exception 'demasiados_archivos';
  end if;

  for v_item in select x from jsonb_array_elements(p_archivos) as t (x) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or (select array_agg(k order by k) from jsonb_object_keys(v_item) as k) is distinct from array['mime', 'nombre', 'ruta']
       or jsonb_typeof(v_item -> 'ruta') is distinct from 'string'
       or jsonb_typeof(v_item -> 'nombre') is distinct from 'string'
       or jsonb_typeof(v_item -> 'mime') is distinct from 'string' then
      raise exception 'archivos_invalidos';
    end if;
    v_ruta := v_item ->> 'ruta';
    v_mime := v_item ->> 'mime';
    v_ext := (private.aviso_directo_partes_ruta(v_ruta))[2];
    if v_ext is null or not ((v_mime, v_ext) in (
         ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
      raise exception 'archivos_invalidos';
    end if;

    -- Que exista y lo haya subido quien llama.
    select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
      into v_tam, v_obj_mime
      from storage.objects o
     where o.bucket_id = 'avisos-directos'
       and o.name = v_ruta
       and coalesce(o.owner_id, o.owner::text) = v_uid::text;
    if not found then
      raise exception 'archivo_no_encontrado';
    end if;
    if v_ruta = any (v_rutas) or exists (select 1 from public.avisos_directos_archivos a where a.ruta = v_ruta) then
      raise exception 'archivo_usado';
    end if;
    if v_tam is null or v_tam < 1 or v_obj_mime is distinct from v_mime then
      raise exception 'archivos_invalidos';
    end if;
    if v_tam > 4194304 then
      raise exception 'archivo_grande';
    end if;

    v_nombre := left(btrim(regexp_replace(v_item ->> 'nombre', '[[:cntrl:]/\\]', '', 'g')), 120);
    if v_nombre in ('', '.', '..') then
      v_nombre := 'archivo.' || v_ext;
    end if;
    v_rutas := v_rutas || v_ruta;
    v_salida := v_salida || jsonb_build_object('ruta', v_ruta, 'nombre', v_nombre, 'mime', v_mime, 'bytes', v_tam);
  end loop;
  return v_salida;
end;
$$;
revoke execute on function private.validar_archivos_aviso_directo(jsonb, integer) from public, anon, authenticated;
comment on function private.validar_archivos_aviso_directo(jsonb, integer) is
  'Controla archivos: forma, que existan y los haya subido quien llama, que no estén usados, 4 MB y el tope pedido. Códigos: archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

create or replace function private.guardar_archivos_aviso_directo(p_id bigint, p_mensaje bigint, p_archivos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.avisos_directos_archivos (aviso_id, mensaje_id, ruta, mime, bytes, nombre, subido_por)
  select p_id, p_mensaje, f.ruta, f.mime, f.bytes, f.nombre, (select auth.uid())
    from jsonb_to_recordset(p_archivos) as f (ruta text, mime text, bytes integer, nombre text);
exception when unique_violation then
  raise exception 'archivo_usado';
end;
$$;
revoke execute on function private.guardar_archivos_aviso_directo(bigint, bigint, jsonb) from public, anon, authenticated;
comment on function private.guardar_archivos_aviso_directo(bigint, bigint, jsonb) is
  'Registra archivos ya validados en un aviso o una respuesta. Si otro los usó en el medio, archivo_usado.';

-- El control de acceso de las RPC que cambian un aviso, en un solo lugar. La
-- fila se toma "for update" filtrando por las dos partes: un ajeno no la traba
-- y recibe lo mismo que si no existiera.
create or replace function private.tomar_aviso_directo(p_id bigint)
returns public.avisos_directos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.avisos_directos%rowtype;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.avisos_directos a
   where a.id = p_id and v_uid in (a.remitente_id, a.destinatario_id)
     for update;
  if not found then
    raise exception 'aviso_no_encontrado';
  end if;
  return v_row;
end;
$$;
revoke execute on function private.tomar_aviso_directo(bigint) from public, anon, authenticated;
comment on function private.tomar_aviso_directo(bigint) is
  'Valida a quien llama, toma el aviso (for update) solo si es una de las dos partes y lo devuelve. Códigos: no_autorizado, aviso_no_encontrado.';

-- ---------------------------------------------------------------------
-- 5) RPC
-- ---------------------------------------------------------------------
create or replace function public.avisos_directos_destinatarios()
returns table (id uuid, nombre text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  return query
  select p.id, private.aviso_directo_nombre(p.id)
    from public.avisos_directos_pares par
    join public.perfiles p on p.id = par.destinatario_id
   where par.remitente_id = (select auth.uid())
     and p.activo and p.tipo = 'interno'
   order by 2, 1;
end;
$$;
revoke execute on function public.avisos_directos_destinatarios() from public, anon, authenticated;
grant execute on function public.avisos_directos_destinatarios() to authenticated;
comment on function public.avisos_directos_destinatarios() is
  'A quiénes les puede mandar avisos directos quien llama (activos e internos). Código: no_autorizado.';

create or replace function public.crear_aviso_directo(
  p_destinatario uuid,
  p_tema text,
  p_titulo text,
  p_detalle text,
  p_pide_decision boolean,
  p_archivos jsonb default '[]'
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_titulo   text := private.limpiar_texto(p_titulo);
  v_detalle  text := private.limpiar_texto(p_detalle);
  v_archivos jsonb;
  v_id       bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if not exists (
    select 1 from public.avisos_directos_pares par
      join public.perfiles p on p.id = par.destinatario_id
     where par.remitente_id = v_uid and par.destinatario_id = p_destinatario
       and p.activo and p.tipo = 'interno'
  ) then
    raise exception 'destinatario_invalido';
  end if;
  if p_tema is null or p_tema not in ('general', 'afiliado', 'plata', 'tarea_vencida') then
    raise exception 'tema_invalido';
  end if;
  if char_length(v_titulo) not between 3 and 120 then
    raise exception 'titulo_invalido';
  end if;
  if char_length(v_detalle) not between 1 and 4000 then
    raise exception 'detalle_invalido';
  end if;
  v_archivos := private.validar_archivos_aviso_directo(p_archivos, 5);

  insert into public.avisos_directos (remitente_id, remitente_nombre, destinatario_id, destinatario_nombre,
                                      tema, titulo, detalle, pide_decision)
  values (v_uid, private.aviso_directo_nombre(v_uid), p_destinatario, private.aviso_directo_nombre(p_destinatario),
          p_tema, v_titulo, v_detalle, coalesce(p_pide_decision, false))
  returning avisos_directos.id into v_id;

  perform private.anotar_evento_aviso_directo(v_id, 'creado', now());
  perform private.guardar_archivos_aviso_directo(v_id, null, v_archivos);
  perform private.timbre_aviso_directo(v_id);
  return v_id;
end;
$$;
revoke execute on function public.crear_aviso_directo(uuid, text, text, text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.crear_aviso_directo(uuid, text, text, text, boolean, jsonb) to authenticated;
comment on function public.crear_aviso_directo(uuid, text, text, text, boolean, jsonb) is
  'Crea un aviso directo (exige el par) y devuelve su id. p_archivos: [{ruta, nombre, mime}], hasta 5. Códigos: no_autorizado, destinatario_invalido, tema_invalido, titulo_invalido, detalle_invalido, archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

-- Las RPC que cambian un aviso toman la fila con private.tomar_aviso_directo.
-- La hora (clock_timestamp) se toma ya con la fila: así las novedades de un
-- mismo aviso quedan en el orden en que de verdad ocurrieron.
create or replace function public.confirmar_visto_aviso_directo(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_row   public.avisos_directos%rowtype;
  v_ahora timestamptz;
begin
  v_row := private.tomar_aviso_directo(p_id);
  if v_row.destinatario_id <> v_uid then
    raise exception 'no_autorizado';
  end if;
  if v_row.estado = 'anulado' then
    raise exception 'transicion_invalida';
  end if;
  if v_row.visto_en is not null then
    return;
  end if;

  v_ahora := clock_timestamp();
  update public.avisos_directos a
     set visto_en = v_ahora, actualizado_en = v_ahora
   where a.id = p_id;
  perform private.anotar_evento_aviso_directo(p_id, 'visto', v_ahora);
  perform private.timbre_aviso_directo(p_id);
end;
$$;
revoke execute on function public.confirmar_visto_aviso_directo(bigint) from public, anon, authenticated;
grant execute on function public.confirmar_visto_aviso_directo(bigint) to authenticated;
comment on function public.confirmar_visto_aviso_directo(bigint) is
  'Quien recibe marca visto; repetirlo no hace nada. Códigos: no_autorizado, aviso_no_encontrado, transicion_invalida.';

create or replace function public.decidir_aviso_directo(p_id bigint, p_decision text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.avisos_directos%rowtype;
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
  v_ahora  timestamptz;
begin
  v_row := private.tomar_aviso_directo(p_id);
  if v_row.destinatario_id <> v_uid then
    raise exception 'no_autorizado';
  end if;
  if p_decision is null or p_decision not in ('aprobado', 'rechazado') then
    raise exception 'decision_invalida';
  end if;
  if v_row.estado <> 'enviado' or not v_row.pide_decision then
    raise exception 'transicion_invalida';
  end if;
  if p_decision = 'aprobado' then
    v_motivo := null;
  elsif v_motivo is null then
    raise exception 'motivo_obligatorio';
  elsif char_length(v_motivo) > 500 then
    raise exception 'motivo_largo';
  end if;

  v_ahora := clock_timestamp();
  update public.avisos_directos a
     set estado = p_decision,
         motivo = v_motivo,
         visto_en = coalesce(a.visto_en, v_ahora),
         decidido_en = v_ahora,
         novedad_remitente_en = v_ahora,
         actualizado_en = v_ahora
   where a.id = p_id;
  if v_row.visto_en is null then
    perform private.anotar_evento_aviso_directo(p_id, 'visto', v_ahora);
  end if;
  perform private.anotar_evento_aviso_directo(p_id, p_decision, v_ahora);
  perform private.timbre_aviso_directo(p_id);
end;
$$;
revoke execute on function public.decidir_aviso_directo(bigint, text, text) from public, anon, authenticated;
grant execute on function public.decidir_aviso_directo(bigint, text, text) to authenticated;
comment on function public.decidir_aviso_directo(bigint, text, text) is
  'Quien recibe decide una sola vez: p_decision aprobado o rechazado (con motivo). También marca visto. Códigos: no_autorizado, aviso_no_encontrado, decision_invalida, transicion_invalida, motivo_obligatorio, motivo_largo.';

create or replace function public.responder_aviso_directo(p_id bigint, p_texto text, p_archivos jsonb default '[]')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_row      public.avisos_directos%rowtype;
  v_texto    text := nullif(private.limpiar_texto(p_texto), '');
  v_archivos jsonb;
  v_mensaje  bigint;
  v_ahora    timestamptz;
  v_recibe   boolean;
begin
  v_row := private.tomar_aviso_directo(p_id);
  if v_row.estado = 'anulado' then
    raise exception 'transicion_invalida';
  end if;
  if char_length(coalesce(v_texto, '')) > 2000 then
    raise exception 'respuesta_larga';
  end if;
  v_archivos := private.validar_archivos_aviso_directo(p_archivos, 1);
  if v_texto is null and jsonb_array_length(v_archivos) = 0 then
    raise exception 'respuesta_vacia';
  end if;

  v_recibe := v_row.destinatario_id = v_uid;
  v_ahora := clock_timestamp();
  insert into public.avisos_directos_mensajes (aviso_id, autor_id, autor_nombre, texto, creado_en)
  values (p_id, v_uid, private.aviso_directo_nombre(v_uid), v_texto, v_ahora)
  returning id into v_mensaje;
  perform private.guardar_archivos_aviso_directo(p_id, v_mensaje, v_archivos);

  update public.avisos_directos a
     set visto_en = case when v_recibe then coalesce(a.visto_en, v_ahora) else a.visto_en end,
         novedad_remitente_en = case when v_recibe then v_ahora else a.novedad_remitente_en end,
         novedad_destinatario_en = case when v_recibe then a.novedad_destinatario_en else v_ahora end,
         actualizado_en = v_ahora
   where a.id = p_id;
  if v_recibe and v_row.visto_en is null then
    perform private.anotar_evento_aviso_directo(p_id, 'visto', v_ahora);
  end if;
  perform private.timbre_aviso_directo(p_id);
end;
$$;
revoke execute on function public.responder_aviso_directo(bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.responder_aviso_directo(bigint, text, jsonb) to authenticated;
comment on function public.responder_aviso_directo(bigint, text, jsonb) is
  'Responde cualquiera de las dos partes, con texto, un archivo o los dos (no si está anulado). Si responde quien recibe, marca visto. Códigos: no_autorizado, aviso_no_encontrado, transicion_invalida, respuesta_larga, respuesta_vacia, archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

create or replace function public.anular_aviso_directo(p_id bigint, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.avisos_directos%rowtype;
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
  v_ahora  timestamptz;
begin
  v_row := private.tomar_aviso_directo(p_id);
  if v_row.remitente_id <> v_uid then
    raise exception 'no_autorizado';
  end if;
  if v_row.estado <> 'enviado' then
    raise exception 'transicion_invalida';
  end if;
  if v_motivo is null then
    raise exception 'motivo_obligatorio';
  end if;
  if char_length(v_motivo) > 500 then
    raise exception 'motivo_largo';
  end if;

  v_ahora := clock_timestamp();
  update public.avisos_directos a
     set estado = 'anulado',
         motivo = v_motivo,
         novedad_destinatario_en = case when a.visto_en is null then a.novedad_destinatario_en else v_ahora end,
         actualizado_en = v_ahora
   where a.id = p_id;
  perform private.anotar_evento_aviso_directo(p_id, 'anulado', v_ahora);
  perform private.timbre_aviso_directo(p_id);
end;
$$;
revoke execute on function public.anular_aviso_directo(bigint, text) from public, anon, authenticated;
grant execute on function public.anular_aviso_directo(bigint, text) to authenticated;
comment on function public.anular_aviso_directo(bigint, text) is
  'Quien mandó anula, con motivo, mientras siga enviado. Si ya lo habían visto, crea novedad. Códigos: no_autorizado, aviso_no_encontrado, transicion_invalida, motivo_obligatorio, motivo_largo.';

create or replace function public.marcar_leido_aviso_directo(p_id bigint, p_hasta timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.avisos_directos%rowtype;
begin
  v_row := private.tomar_aviso_directo(p_id);

  -- Una novedad posterior a lo que la persona tenía en pantalla (o p_hasta
  -- nulo) no cumple la condición y queda prendida.
  if v_row.remitente_id = v_uid then
    update public.avisos_directos a
       set novedad_remitente_en = null
     where a.id = p_id and a.novedad_remitente_en <= p_hasta;
  else
    update public.avisos_directos a
       set novedad_destinatario_en = null
     where a.id = p_id and a.novedad_destinatario_en <= p_hasta;
  end if;
end;
$$;
revoke execute on function public.marcar_leido_aviso_directo(bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.marcar_leido_aviso_directo(bigint, timestamptz) to authenticated;
comment on function public.marcar_leido_aviso_directo(bigint, timestamptz) is
  'Apaga la novedad de quien llama solo si es de p_hasta o anterior (p_hasta nulo: nada). Códigos: no_autorizado, aviso_no_encontrado.';

create or replace function public.contar_avisos_directos()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  return (
    select count(*)::integer from public.avisos_directos a
     where v_uid in (a.remitente_id, a.destinatario_id)
       and private.aviso_directo_pendiente(a, v_uid)
  );
end;
$$;
revoke execute on function public.contar_avisos_directos() from public, anon, authenticated;
grant execute on function public.contar_avisos_directos() to authenticated;
comment on function public.contar_avisos_directos() is
  'Cuántos avisos directos le piden algo a quien llama. Código: no_autorizado.';

-- security invoker: RLS decide qué filas entran (solo las propias). El texto
-- viaja por el cuerpo del pedido, nunca en la dirección.
create or replace function public.listar_avisos_directos(
  p_tema text,
  p_estado text,
  p_desde date,
  p_hasta date,
  p_texto text,
  p_pagina integer
)
returns table (
  id bigint,
  soy_remitente boolean,
  remitente_nombre text,
  destinatario_nombre text,
  tema text,
  titulo text,
  pide_decision boolean,
  estado text,
  visto_en timestamptz,
  creado_en timestamptz,
  pendiente boolean,
  total bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid    uuid := (select auth.uid());
  v_texto  text := btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g'));
  v_pagina integer := coalesce(p_pagina, 1);
  v_patron text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(p_texto) > 200
     or v_pagina < 1
     or p_tema not in ('general', 'afiliado', 'plata', 'tarea_vencida')
     or p_estado not in ('sin_ver', 'visto', 'espera_decision', 'aprobado', 'rechazado', 'anulado')
     or p_hasta < p_desde then
    raise exception 'filtro_invalido';
  end if;
  if v_texto <> '' then
    -- \ % _ se escapan: se busca tal cual lo escrito.
    v_patron := '%' || replace(replace(replace(private.normalizar(v_texto), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select a.id,
         a.remitente_id = v_uid,
         a.remitente_nombre,
         a.destinatario_nombre,
         a.tema,
         a.titulo,
         a.pide_decision,
         a.estado,
         a.visto_en,
         a.creado_en,
         private.aviso_directo_pendiente(a, v_uid),
         count(*) over ()
    from public.avisos_directos a
   where (p_tema is null or a.tema = p_tema)
     -- El estado que se ve en pantalla.
     and (p_estado is null or p_estado = case
            when a.estado <> 'enviado' then a.estado
            when a.visto_en is null then 'sin_ver'
            when a.pide_decision then 'espera_decision'
            else 'visto'
          end)
     and (p_desde is null or (a.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= p_desde)
     and (p_hasta is null or (a.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <= p_hasta)
     and (v_patron is null
          or private.normalizar(a.titulo) like v_patron escape '\'
          or private.normalizar(a.detalle) like v_patron escape '\'
          or exists (select 1 from public.avisos_directos_mensajes m
                      where m.aviso_id = a.id and private.normalizar(m.texto) like v_patron escape '\'))
   order by private.aviso_directo_pendiente(a, v_uid) desc, a.creado_en desc, a.id desc
   limit 20 offset (v_pagina - 1)::bigint * 20;
end;
$$;
revoke execute on function public.listar_avisos_directos(text, text, date, date, text, integer) from public, anon, authenticated;
grant execute on function public.listar_avisos_directos(text, text, date, date, text, integer) to authenticated;
comment on function public.listar_avisos_directos(text, text, date, date, text, integer) is
  'Histórico propio, de a 20 (p_pagina desde 1), pendientes primero; sin el detalle. Filtro nulo = sin filtro; p_estado es el de pantalla (sin_ver, visto, espera_decision, aprobado, rechazado, anulado). Códigos: no_autorizado, filtro_invalido.';

-- Push acotado: las de la otra parte, solo a quien acaba de actuar.
create or replace function public.aviso_directo_suscripciones(p_id bigint)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_row  public.avisos_directos%rowtype;
  v_otro uuid;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.avisos_directos a
   where a.id = p_id and v_uid in (a.remitente_id, a.destinatario_id);
  if not found then
    raise exception 'aviso_no_encontrado';
  end if;
  -- Las respuestas no dejan evento: cuentan igual.
  if not exists (
       select 1 from public.avisos_directos_eventos e
        where e.aviso_id = p_id and e.autor_id = v_uid and e.creado_en > now() - interval '10 minutes')
     and not exists (
       select 1 from public.avisos_directos_mensajes m
        where m.aviso_id = p_id and m.autor_id = v_uid and m.creado_en > now() - interval '10 minutes') then
    raise exception 'no_autorizado';
  end if;

  v_otro := case when v_row.remitente_id = v_uid then v_row.destinatario_id else v_row.remitente_id end;
  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
    from public.perfiles p
   where p.id = s.perfil_id and p.id = v_otro and p.activo and p.tipo = 'interno'
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.aviso_directo_suscripciones(bigint) from public, anon, authenticated;
grant execute on function public.aviso_directo_suscripciones(bigint) to authenticated;
comment on function public.aviso_directo_suscripciones(bigint) is
  'Suscripciones push de la otra parte, solo si quien llama dejó un evento o una respuesta en el aviso en los últimos 10 minutos. Códigos: no_autorizado, aviso_no_encontrado.';
