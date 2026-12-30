-- =====================================================================
-- Adjuntos en los chats de tareas y consultas (pedido de Baltazar, F4;
-- plan docs/PLAN-PEDIDO-BALTA.md)
-- Qué hace:
--   1. Bucket privado "chats": fotos (JPG, PNG, WebP) y PDF de hasta 4 MB.
--      Ruta: <tipo>/<id del chat>/<uuid>.<ext>, con tipo = tarea o consulta.
--   2. Solo suben y leen archivos quienes ya ven ese chat (el asignado de la
--      tarea o el dueño de la consulta, y los admins): private.puede_ver_chat.
--   3. Tabla mensaje_adjuntos: un adjunto por mensaje. No se edita ni se borra.
--   4. enviar_mensaje_tarea y enviar_mensaje_consulta suman tres parámetros
--      opcionales (ruta, nombre y tipo del archivo). En la misma transacción
--      comprueban que la ruta sea de ESE chat, que el archivo exista y lo haya
--      subido quien escribe, que no se haya usado antes y que pese 4 MB o
--      menos. Un mensaje con solo un adjunto guarda "📎 <nombre>" como texto
--      (así no se tocan los checks de texto de los mensajes).
--   5. private.adjuntos_huerfanos(): lista los archivos subidos hace más de
--      24 h que nunca se mandaron. Se corre a mano en el SQL Editor y se borran
--      desde Storage (Supabase no deja borrar archivos con SQL directo).
-- Riesgo: en una foto o un PDF pueden venir datos de afiliados. Los ven solo
-- los participantes del chat y los admins; el aviso de privacidad del chat
-- sigue pidiendo no mandarlos.
-- Publicación: va ANTES que el código nuevo. Las funciones de mensajes se
-- recrean con parámetros opcionales: el código viejo sigue andando.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Bucket privado "chats"
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chats', 'chats', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- 2) ¿Quien llama ve este chat? (activo y: admin, el asignado de la tarea o
-- el dueño de la consulta)
-- ---------------------------------------------------------------------
create or replace function private.puede_ver_chat(p_tipo text, p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.es_activo()), false)
     and (
          coalesce((select private.es_admin()), false)
       or (p_tipo = 'tarea' and private.es_mi_tarea(p_id))
       or (p_tipo = 'consulta' and private.es_mi_consulta(p_id))
     );
$$;
revoke execute on function private.puede_ver_chat(text, bigint) from public, anon;
grant execute on function private.puede_ver_chat(text, bigint) to authenticated;

-- Lo mismo a partir de la ruta del archivo. Si la ruta no tiene la forma
-- exacta, false (y no se intenta leer el número).
create or replace function private.puede_ver_ruta_chat(p_ruta text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m text[] := regexp_match(
    coalesce(p_ruta, ''),
    '^(consulta|tarea)/([0-9]{1,18})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
begin
  if v_m is null then
    return false;
  end if;
  return private.puede_ver_chat(v_m[1], v_m[2]::bigint);
end;
$$;
revoke execute on function private.puede_ver_ruta_chat(text) from public, anon;
grant execute on function private.puede_ver_ruta_chat(text) to authenticated;

-- Subir y leer: solo quien ve el chat, solo con la ruta exacta.
create policy "chats: subir archivo a un chat propio o admin" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chats' and private.puede_ver_ruta_chat(name));
create policy "chats: leer archivo de un chat propio o admin" on storage.objects
  for select to authenticated
  using (bucket_id = 'chats' and private.puede_ver_ruta_chat(name));
-- Sin políticas de update ni delete: un archivo subido no se pisa ni se borra.

-- ---------------------------------------------------------------------
-- 3) Adjuntos (uno por mensaje). Solo los crea la función de mensajes.
-- ---------------------------------------------------------------------
create table public.mensaje_adjuntos (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null check (tipo in ('consulta', 'tarea')),
  chat_id     bigint not null,
  mensaje_id  bigint not null,
  ruta        text not null unique,
  mime        text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes       integer not null check (bytes between 1 and 4194304),
  -- Nombre para mostrar y para la descarga: sin barras ni caracteres de control.
  nombre      text not null check (char_length(nombre) between 1 and 120 and nombre !~ '[[:cntrl:]/\\]'),
  autor_id    uuid references public.perfiles (id) on delete restrict,
  creado_en   timestamptz not null default now(),
  unique (tipo, mensaje_id)
);
create index mensaje_adjuntos_chat_idx on public.mensaje_adjuntos (tipo, chat_id);
create index mensaje_adjuntos_autor_idx on public.mensaje_adjuntos (autor_id);

comment on table public.mensaje_adjuntos is
  'Adjunto (foto o PDF, hasta 4 MB) de un mensaje de tarea o de consulta. El archivo vive en el bucket privado "chats". Lo crean solo enviar_mensaje_tarea y enviar_mensaje_consulta; nadie lo edita ni lo borra. Lo ven quienes ven ese chat.';
comment on column public.mensaje_adjuntos.ruta is
  'Ruta en el bucket "chats": <tipo>/<id del chat>/<uuid>.<jpg|png|webp|pdf>.';

alter table public.mensaje_adjuntos enable row level security;
revoke all on public.mensaje_adjuntos from anon, authenticated;
grant select on public.mensaje_adjuntos to authenticated;

create policy "mensaje_adjuntos: los de un chat que veo" on public.mensaje_adjuntos
  for select to authenticated
  using (private.puede_ver_chat(tipo, chat_id));
-- Sin políticas de insert, update ni delete.

create or replace function private.adjunto_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'adjunto_no_se_modifica';
end;
$$;
revoke execute on function private.adjunto_inmutable() from public, anon, authenticated;

create trigger mensaje_adjuntos_no_se_editan
  before update or delete on public.mensaje_adjuntos
  for each row execute function private.adjunto_inmutable();
create trigger mensaje_adjuntos_no_se_vacian
  before truncate on public.mensaje_adjuntos
  for each statement execute function private.adjunto_inmutable();

-- ---------------------------------------------------------------------
-- 4) Revisar un adjunto antes de guardar el mensaje. Devuelve el nombre
-- limpio y el tamaño real (el que anotó Storage, no el que dice el navegador).
-- ---------------------------------------------------------------------
create or replace function private.validar_adjunto(
  p_tipo text,
  p_chat_id bigint,
  p_ruta text,
  p_nombre text,
  p_mime text,
  out nombre text,
  out bytes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m        text[];
  v_ext      text;
  v_tam      bigint;
  v_obj_mime text;
begin
  v_m := regexp_match(
    coalesce(p_ruta, ''),
    '^(consulta|tarea)/([0-9]{1,18})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
  -- La ruta tiene que ser de ESTE chat.
  if v_m is null or v_m[1] <> p_tipo or v_m[2]::bigint <> p_chat_id then
    raise exception 'adjunto_invalido';
  end if;
  v_ext := v_m[3];
  -- El tipo declarado tiene que coincidir con la extensión.
  if p_mime is null or not ((p_mime, v_ext) in (
       ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
    raise exception 'adjunto_invalido';
  end if;
  -- El archivo existe y lo subió quien escribe.
  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
    into v_tam, v_obj_mime
    from storage.objects o
   where o.bucket_id = 'chats'
     and o.name = p_ruta
     and coalesce(o.owner_id, o.owner::text) = (select auth.uid())::text;
  if not found then
    raise exception 'adjunto_no_encontrado';
  end if;
  -- Un archivo, un mensaje.
  if exists (select 1 from public.mensaje_adjuntos a where a.ruta = p_ruta) then
    raise exception 'adjunto_usado';
  end if;
  if v_tam is null or v_tam < 1 or v_tam > 4194304 then
    raise exception 'adjunto_grande';
  end if;
  if v_obj_mime is not null and v_obj_mime <> p_mime then
    raise exception 'adjunto_invalido';
  end if;

  nombre := left(btrim(regexp_replace(coalesce(p_nombre, ''), '[[:cntrl:]/\\]', '', 'g')), 120);
  if nombre = '' then
    nombre := 'archivo.' || v_ext;
  end if;
  bytes := v_tam;
end;
$$;
revoke execute on function private.validar_adjunto(text, bigint, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5) enviar_mensaje_tarea con adjunto opcional (misma lógica que antes).
-- Cambia la lista de parámetros: se borra y se crea de nuevo.
-- ---------------------------------------------------------------------
drop function public.enviar_mensaje_tarea(bigint, text);

create function public.enviar_mensaje_tarea(
  p_tarea_id bigint,
  p_texto text,
  p_adjunto_ruta text default null,
  p_adjunto_nombre text default null,
  p_adjunto_mime text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_texto     text := private.limpiar_texto(p_texto);
  v_es_admin  boolean;
  v_asignado  uuid;
  v_estado    text;
  v_es_mia    boolean;
  v_de_admin  boolean;
  v_nombre    text;
  v_id        bigint;
  v_adj_nom   text;
  v_adj_bytes integer;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  select t.asignado_id, t.estado into v_asignado, v_estado
    from public.tareas t
   where t.id = p_tarea_id
     for update;

  v_es_mia := found and v_asignado = v_uid;
  if not found or not (v_es_mia or v_es_admin) then
    raise exception 'tarea_no_encontrada';
  end if;
  if v_estado = 'anulada' then
    raise exception 'tarea_anulada';
  end if;

  if p_adjunto_ruta is not null then
    select a.nombre, a.bytes into v_adj_nom, v_adj_bytes
      from private.validar_adjunto('tarea', p_tarea_id, p_adjunto_ruta, p_adjunto_nombre, p_adjunto_mime) a;
    if char_length(v_texto) < 1 then
      v_texto := '📎 ' || v_adj_nom;
    end if;
  end if;

  if char_length(v_texto) < 1 then
    raise exception 'texto_vacio';
  end if;
  if char_length(v_texto) > 2000 then
    raise exception 'texto_largo';
  end if;
  perform private.frenar_mensajes(v_uid);

  v_de_admin := v_es_admin and not v_es_mia;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  insert into public.tarea_mensajes (tarea_id, autor_id, autor_nombre, de_admin, texto)
  values (p_tarea_id, v_uid, v_nombre, v_de_admin, v_texto)
  returning id into v_id;

  if p_adjunto_ruta is not null then
    insert into public.mensaje_adjuntos (tipo, chat_id, mensaje_id, ruta, mime, bytes, nombre, autor_id)
    values ('tarea', p_tarea_id, v_id, p_adjunto_ruta, p_adjunto_mime, v_adj_bytes, v_adj_nom, v_uid);
  end if;

  update public.tareas t
     set ultimo_mensaje_en = now(),
         ultimo_mensaje_de = case when v_de_admin then 'admin' else 'asignado' end
   where t.id = p_tarea_id;

  return v_id;
end;
$$;
revoke execute on function public.enviar_mensaje_tarea(bigint, text, text, text, text) from public, anon;
grant execute on function public.enviar_mensaje_tarea(bigint, text, text, text, text) to authenticated;
comment on function public.enviar_mensaje_tarea(bigint, text, text, text, text) is
  'Escribe en el chat de una tarea (asignado activo o admin), con un adjunto opcional ya subido al bucket "chats". Limpia y valida el texto (1 a 2000; con solo un adjunto, "📎 <nombre>"), frena a los 30 por hora, no escribe en anuladas y actualiza ultimo_mensaje_*. Devuelve el id del mensaje.';

-- ---------------------------------------------------------------------
-- 6) enviar_mensaje_consulta con adjunto opcional (misma lógica que antes).
-- ---------------------------------------------------------------------
drop function public.enviar_mensaje_consulta(bigint, text);

create function public.enviar_mensaje_consulta(
  p_reporte_id bigint,
  p_texto text,
  p_adjunto_ruta text default null,
  p_adjunto_nombre text default null,
  p_adjunto_mime text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_texto     text := private.limpiar_texto(p_texto);
  v_es_admin  boolean;
  v_dueno     uuid;
  v_estado    text;
  v_es_dueno  boolean;
  v_de_admin  boolean;
  v_usuario   text;
  v_nombre    text;
  v_id        bigint;
  v_adj_nom   text;
  v_adj_bytes integer;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  select r.perfil_id, r.estado into v_dueno, v_estado
  from public.reportes r
  where r.id = p_reporte_id
  for update;

  v_es_dueno := found and coalesce(v_dueno = v_uid, false);
  if not found or not (v_es_dueno or v_es_admin) then
    raise exception 'consulta_no_encontrada';
  end if;

  if p_adjunto_ruta is not null then
    select a.nombre, a.bytes into v_adj_nom, v_adj_bytes
      from private.validar_adjunto('consulta', p_reporte_id, p_adjunto_ruta, p_adjunto_nombre, p_adjunto_mime) a;
    if char_length(v_texto) < 1 then
      v_texto := '📎 ' || v_adj_nom;
    end if;
  end if;

  if char_length(v_texto) < 1 then
    raise exception 'texto_vacio';
  end if;
  if char_length(v_texto) > 2000 then
    raise exception 'texto_largo';
  end if;
  perform private.frenar_mensajes(v_uid);

  v_de_admin := v_es_admin and not v_es_dueno;

  select p.usuario, p.nombre into v_usuario, v_nombre
  from public.perfiles p where p.id = v_uid;

  insert into public.reporte_mensajes
    (reporte_id, autor_id, autor_usuario, autor_nombre, de_admin, texto)
  values
    (p_reporte_id, v_uid, v_usuario, v_nombre, v_de_admin, v_texto)
  returning id into v_id;

  if p_adjunto_ruta is not null then
    insert into public.mensaje_adjuntos (tipo, chat_id, mensaje_id, ruta, mime, bytes, nombre, autor_id)
    values ('consulta', p_reporte_id, v_id, p_adjunto_ruta, p_adjunto_mime, v_adj_bytes, v_adj_nom, v_uid);
  end if;

  update public.reportes r
     set ultimo_mensaje_en = now(),
         ultimo_mensaje_de = case when v_de_admin then 'admin' else 'empleado' end,
         estado = case
                    when v_de_admin and r.estado = 'abierto' then 'en_curso'
                    when v_es_dueno and r.estado = 'resuelto' then 'abierto'
                    else r.estado
                  end
   where r.id = p_reporte_id;

  return v_id;
end;
$$;
revoke execute on function public.enviar_mensaje_consulta(bigint, text, text, text, text) from public, anon;
grant execute on function public.enviar_mensaje_consulta(bigint, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7) Archivos huérfanos: subidos hace más de 24 h y nunca mandados. Solo para
-- correr a mano en el SQL Editor (nadie con sesión la puede usar).
-- ---------------------------------------------------------------------
create or replace function private.adjuntos_huerfanos()
returns table (ruta text, subido_en timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, o.created_at
    from storage.objects o
   where o.bucket_id = 'chats'
     and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from public.mensaje_adjuntos a where a.ruta = o.name)
   order by o.created_at;
$$;
revoke execute on function private.adjuntos_huerfanos() from public, anon, authenticated;
