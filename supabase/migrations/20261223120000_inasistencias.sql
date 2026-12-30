-- =====================================================================
-- Inasistencias: el empleado avisa que falta y sube certificados
-- (21/12/2026, spec: docs/SPEC_INASISTENCIAS.md, sección 5).
-- Qué hace:
--   1. Tablas nuevas (RLS activo, sin escritura directa desde el cliente):
--      - public.inasistencias: el aviso (fechas, motivo, estado).
--      - public.inasistencia_archivos: los certificados (inmutable).
--      - public.inasistencia_eventos: historial (inmutable, también desde
--        el panel de Supabase).
--      Las lee el dueño (activo) y cualquier admin activo; nadie más.
--   2. Bucket privado "certificados" (ruta <quien sube>/<uuid>.<ext>). Se
--      sube solo a la carpeta propia y se lee solo si el archivo está en un
--      aviso que se puede ver (o es propio y todavía sin registrar). Sin
--      update ni delete.
--   3. RPC (security definer): avisar_inasistencia, agregar_certificado_
--      inasistencia, resolver_inasistencia, pedir_certificado_inasistencia,
--      cancelar_inasistencia, inasistencias_dias (para Presencia: nunca
--      devuelve motivo, comentario ni archivos) e inasistencia_suscripciones
--      (push acotado a quien acaba de actuar).
--   4. Timbre {tipo:'inasistencia', id} al dueño y al canal admins, y el
--      prefijo 'inasistencia' en avisos_leidos_clave_check.
--
-- DATOS DE SALUD: los certificados y los motivos solo los ven el dueño y los
-- admins (decidido el 21/12). Nada de esto viaja en logs, timbre ni push.
-- Las pruebas usan siempre datos inventados.
--
-- Publicación: agrega tablas, un bucket, funciones y reemplaza solo la
-- restricción avisos_leidos_clave_check (suma un prefijo, no quita ninguno):
-- el código viejo sigue andando igual.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tablas
-- ---------------------------------------------------------------------
create table public.inasistencias (
  id                    bigint generated always as identity primary key,
  perfil_id             uuid not null references public.perfiles (id) on delete restrict,
  desde                 date not null,
  hasta                 date not null,
  motivo                text not null
                        check (motivo in ('enfermedad', 'turno_medico', 'familiar_enfermo', 'examen', 'tramite',
                                          'mudanza', 'fallecimiento_familiar', 'otro')),
  comentario            text check (comentario is null or char_length(comentario) between 1 and 500),
  estado                text not null default 'avisada'
                        check (estado in ('avisada', 'justificada', 'no_justificada', 'cancelada')),
  -- "Foto" de quién la cargó: un empleado no lee perfiles ajenos.
  cargada_por           uuid not null references public.perfiles (id) on delete restrict,
  cargada_por_nombre    text not null check (char_length(cargada_por_nombre) between 1 and 120),
  certificado_pedido_en timestamptz,
  resuelta_por          uuid references public.perfiles (id) on delete restrict,
  resuelta_por_nombre   text check (resuelta_por_nombre is null or char_length(resuelta_por_nombre) between 1 and 120),
  resuelta_en           timestamptz,
  motivo_resolucion     text check (motivo_resolucion is null or char_length(motivo_resolucion) between 1 and 500),
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  -- Hasta 60 días por aviso (los dos extremos cuentan).
  constraint inasistencias_fechas_check check (hasta >= desde and hasta - desde <= 59),
  constraint inasistencias_otro_con_comentario_check
    check (motivo <> 'otro' or (comentario is not null and char_length(btrim(comentario)) >= 3)),
  constraint inasistencias_resuelta_coherente_check
    check (estado not in ('justificada', 'no_justificada')
           or (resuelta_por is not null and resuelta_por_nombre is not null and resuelta_en is not null)),
  constraint inasistencias_no_justificada_con_motivo_check
    check (estado <> 'no_justificada' or motivo_resolucion is not null),
  constraint inasistencias_avisada_sin_resolucion_check
    check (estado <> 'avisada' or (resuelta_por is null and resuelta_en is null and motivo_resolucion is null))
);

create index inasistencias_perfil_idx on public.inasistencias (perfil_id, desde);
create index inasistencias_rango_idx on public.inasistencias (desde, hasta) where estado <> 'cancelada';
create index inasistencias_cargada_por_idx on public.inasistencias (cargada_por);
create index inasistencias_resuelta_por_idx on public.inasistencias (resuelta_por);

comment on table public.inasistencias is
  'Avisos de inasistencia (DATOS DE SALUD: los ve el dueño y cualquier admin). Se escribe solo con las RPC de inasistencias; nadie escribe directo.';

create table public.inasistencia_archivos (
  id               uuid primary key default gen_random_uuid(),
  inasistencia_id  bigint not null references public.inasistencias (id) on delete restrict,
  ruta             text not null unique,
  mime             text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes            integer not null check (bytes between 1 and 4194304),
  nombre           text not null check (char_length(nombre) between 1 and 120 and nombre !~ '[[:cntrl:]/\\]'),
  subido_por       uuid not null references public.perfiles (id) on delete restrict,
  creado_en        timestamptz not null default now()
);

create index inasistencia_archivos_inasistencia_idx on public.inasistencia_archivos (inasistencia_id);
create index inasistencia_archivos_subido_por_idx on public.inasistencia_archivos (subido_por);

comment on table public.inasistencia_archivos is
  'Certificados de cada aviso (hasta 5), en el bucket privado "certificados". Inmutable: un archivo no se borra ni se reemplaza. Solo lo escriben las RPC.';

create table public.inasistencia_eventos (
  id               bigint generated always as identity primary key,
  inasistencia_id  bigint not null references public.inasistencias (id) on delete restrict,
  tipo             text not null
                   check (tipo in ('avisada', 'certificado_agregado', 'certificado_pedido', 'justificada',
                                   'no_justificada', 'cancelada')),
  motivo           text check (motivo is null or char_length(motivo) between 1 and 500),
  autor_id         uuid references public.perfiles (id) on delete restrict,
  autor_nombre     text,
  creado_en        timestamptz not null default now()
);

create index inasistencia_eventos_inasistencia_idx on public.inasistencia_eventos (inasistencia_id, creado_en);
create index inasistencia_eventos_autor_idx on public.inasistencia_eventos (autor_id);

comment on table public.inasistencia_eventos is
  'Historial inmutable de cada aviso de inasistencia (quién, qué y cuándo). Solo lo escriben las RPC.';

-- Nada se edita, borra ni vacía. Frena también al panel de Supabase.
create or replace function private.inasistencia_historial_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.inasistencia_historial_inmutable() from public, anon, authenticated;
comment on function private.inasistencia_historial_inmutable() is
  'Frena toda edición, borrado o vaciado de los archivos y eventos de inasistencias.';

create trigger inasistencia_archivos_no_se_editan
  before update or delete on public.inasistencia_archivos
  for each row execute function private.inasistencia_historial_inmutable();
create trigger inasistencia_archivos_no_se_vacian
  before truncate on public.inasistencia_archivos
  for each statement execute function private.inasistencia_historial_inmutable();
create trigger inasistencia_eventos_no_se_editan
  before update or delete on public.inasistencia_eventos
  for each row execute function private.inasistencia_historial_inmutable();
create trigger inasistencia_eventos_no_se_vacian
  before truncate on public.inasistencia_eventos
  for each statement execute function private.inasistencia_historial_inmutable();

-- ---------------------------------------------------------------------
-- 2) Quién puede ver un aviso y RLS
-- ---------------------------------------------------------------------
-- Un admin activo (interno) o el dueño activo (interno). es_admin() y
-- es_activo() ya excluyen inactivos y externos.
create or replace function private.puede_ver_inasistencia(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.es_admin()), false)
      or (
        coalesce((select private.es_activo()), false)
        and exists (
          select 1 from public.inasistencias i
           where i.id = p_id and i.perfil_id = (select auth.uid())
        )
      );
$$;
revoke execute on function private.puede_ver_inasistencia(bigint) from public, anon;
grant execute on function private.puede_ver_inasistencia(bigint) to authenticated;
comment on function private.puede_ver_inasistencia(bigint) is
  'Verdadero si quien llama es admin activo, o el dueño activo del aviso. Lo usan las políticas de lectura.';

alter table public.inasistencias enable row level security;
alter table public.inasistencia_archivos enable row level security;
alter table public.inasistencia_eventos enable row level security;
revoke all on public.inasistencias, public.inasistencia_archivos, public.inasistencia_eventos from public, anon, authenticated;
grant select on public.inasistencias, public.inasistencia_archivos, public.inasistencia_eventos to authenticated;

create policy "inasistencias: el dueño (activo) o admin" on public.inasistencias
  for select to authenticated
  using (
    (perfil_id = (select auth.uid()) and (select private.es_activo()))
    or (select private.es_admin())
  );
create policy "inasistencia_archivos: el dueño (activo) o admin" on public.inasistencia_archivos
  for select to authenticated
  using (private.puede_ver_inasistencia(inasistencia_id));
create policy "inasistencia_eventos: el dueño (activo) o admin" on public.inasistencia_eventos
  for select to authenticated
  using (private.puede_ver_inasistencia(inasistencia_id));
-- Sin políticas de insert, update ni delete: se escribe solo con las RPC.

-- ---------------------------------------------------------------------
-- 3) Bucket privado "certificados"
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificados', 'certificados', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- La forma de la ruta: <uuid de quien sube>/<uuid>.<ext>. Devuelve
-- {quien sube, extensión} o null.
create or replace function private.inasistencia_partes_ruta(p_ruta text)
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
revoke execute on function private.inasistencia_partes_ruta(text) from public, anon, authenticated;
comment on function private.inasistencia_partes_ruta(text) is
  'Quién subió y la extensión de una ruta del bucket certificados (null si no tiene la forma exacta).';

-- Sube solo un interno activo y solo a su carpeta.
create or replace function private.puede_subir_ruta_certificado(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.es_activo()), false)
     and coalesce((private.inasistencia_partes_ruta(p_ruta))[1] = (select auth.uid())::text, false);
$$;
revoke execute on function private.puede_subir_ruta_certificado(text) from public, anon;
grant execute on function private.puede_subir_ruta_certificado(text) to authenticated;
comment on function private.puede_subir_ruta_certificado(text) is
  'Sube certificados solo un interno activo y solo a su propia carpeta, con la ruta exacta.';

-- Lee quien puede ver el aviso donde está registrado el archivo, o quien lo
-- subió (su carpeta) mientras siga siendo un interno activo y el archivo
-- todavía no esté registrado: así ve lo que subió antes de que exista el aviso.
-- Una vez registrado manda solo el aviso (quien subió y ya no es admin deja de
-- verlo). Un admin no lee archivos sin registrar de otros.
create or replace function private.puede_leer_ruta_certificado(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.inasistencia_partes_ruta(p_ruta) is not null
     and (
       (
         coalesce((select private.es_activo()), false)
         and (private.inasistencia_partes_ruta(p_ruta))[1] = (select auth.uid())::text
         and not exists (select 1 from public.inasistencia_archivos r where r.ruta = p_ruta)
       )
       or exists (
         select 1 from public.inasistencia_archivos a
          where a.ruta = p_ruta and private.puede_ver_inasistencia(a.inasistencia_id)
       )
     );
$$;
revoke execute on function private.puede_leer_ruta_certificado(text) from public, anon;
grant execute on function private.puede_leer_ruta_certificado(text) to authenticated;
comment on function private.puede_leer_ruta_certificado(text) is
  'Lee un certificado quien puede ver el aviso donde está registrado, o quien lo subió (carpeta propia, si sigue activo) mientras no esté registrado.';

create policy "certificados: subir a la propia carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'certificados' and private.puede_subir_ruta_certificado(name));
create policy "certificados: leer" on storage.objects
  for select to authenticated
  using (bucket_id = 'certificados' and private.puede_leer_ruta_certificado(name));
-- Sin políticas de update ni delete: un archivo subido no se pisa ni se borra.

-- ---------------------------------------------------------------------
-- 4) Ayudas internas de las RPC
-- ---------------------------------------------------------------------
create or replace function private.inasistencia_nombre_perfil(p_perfil uuid)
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
revoke execute on function private.inasistencia_nombre_perfil(uuid) from public, anon, authenticated;
comment on function private.inasistencia_nombre_perfil(uuid) is
  'Nombre (o usuario) de una persona, para dejarlo escrito en los registros de inasistencias.';

create or replace function private.anotar_evento_inasistencia(p_id bigint, p_tipo text, p_motivo text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.inasistencia_eventos (inasistencia_id, tipo, motivo, autor_id, autor_nombre)
  values (p_id, p_tipo, p_motivo, (select auth.uid()), private.inasistencia_nombre_perfil((select auth.uid())));
$$;
revoke execute on function private.anotar_evento_inasistencia(bigint, text, text) from public, anon, authenticated;
comment on function private.anotar_evento_inasistencia(bigint, text, text) is
  'Suma un evento al historial de un aviso con quien llama como autor.';

-- Timbre con solo {tipo, id}: al dueño y al canal de admins.
create or replace function private.timbre_inasistencia(p_id bigint, p_perfil uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.tocar_timbre('u:' || p_perfil::text, 'inasistencia', p_id);
  perform private.tocar_timbre('admins', 'inasistencia', p_id);
end;
$$;
revoke execute on function private.timbre_inasistencia(bigint, uuid) from public, anon, authenticated;
comment on function private.timbre_inasistencia(bigint, uuid) is
  'Avisa por Realtime {tipo: inasistencia, id} a u:<dueño> y a admins. Nunca lleva texto.';

-- Controla una lista [{ruta, nombre, mime}] y devuelve [{ruta, nombre, mime, bytes}].
-- p_ya: cuántos archivos tiene ya el aviso (el tope de 5 es en total).
create or replace function private.validar_archivos_inasistencia(p_archivos jsonb, p_ya integer)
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
  if jsonb_array_length(p_archivos) + coalesce(p_ya, 0) > 5 then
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
    v_ext := (private.inasistencia_partes_ruta(v_ruta))[2];
    if v_ext is null or not ((v_mime, v_ext) in (
         ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
      raise exception 'archivos_invalidos';
    end if;

    -- Que exista y lo haya subido quien llama.
    select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
      into v_tam, v_obj_mime
      from storage.objects o
     where o.bucket_id = 'certificados'
       and o.name = v_ruta
       and coalesce(o.owner_id, o.owner::text) = v_uid::text;
    if not found then
      raise exception 'archivo_no_encontrado';
    end if;
    if v_ruta = any (v_rutas) or exists (select 1 from public.inasistencia_archivos a where a.ruta = v_ruta) then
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
revoke execute on function private.validar_archivos_inasistencia(jsonb, integer) from public, anon, authenticated;
comment on function private.validar_archivos_inasistencia(jsonb, integer) is
  'Controla los archivos de un aviso: forma, que existan y los haya subido quien llama, que no estén usados, 4 MB y tope de 5 en total. Códigos: archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

create or replace function private.guardar_archivos_inasistencia(p_id bigint, p_archivos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.inasistencia_archivos (inasistencia_id, ruta, mime, bytes, nombre, subido_por)
  select p_id, f.ruta, f.mime, f.bytes, f.nombre, (select auth.uid())
    from jsonb_to_recordset(p_archivos) as f (ruta text, mime text, bytes integer, nombre text);
exception when unique_violation then
  raise exception 'archivo_usado';
end;
$$;
revoke execute on function private.guardar_archivos_inasistencia(bigint, jsonb) from public, anon, authenticated;
comment on function private.guardar_archivos_inasistencia(bigint, jsonb) is
  'Registra archivos ya validados en un aviso. Si otro aviso los usó en el medio, archivo_usado.';

-- ---------------------------------------------------------------------
-- 5) RPC
-- ---------------------------------------------------------------------
-- p_perfil nulo = la propia; otra persona, solo un admin y siempre un interno activo.
create or replace function public.avisar_inasistencia(
  p_perfil uuid,
  p_desde date,
  p_hasta date,
  p_motivo text,
  p_comentario text,
  p_archivos jsonb default '[]'
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_dueno    uuid := coalesce(p_perfil, (select auth.uid()));
  v_hoy      date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_comentario text;
  v_archivos jsonb := '[]'::jsonb;
  v_id       bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if v_dueno <> v_uid then
    if not (select private.es_admin()) then
      raise exception 'no_autorizado';
    end if;
    if not exists (
      select 1 from public.perfiles p where p.id = v_dueno and p.activo and p.tipo = 'interno'
    ) then
      raise exception 'persona_invalida';
    end if;
  end if;

  if p_desde is null or p_hasta is null or p_hasta < p_desde
     or p_desde < v_hoy - 30 or p_hasta > v_hoy + 365 or p_hasta - p_desde > 59 then
    raise exception 'fechas_invalidas';
  end if;

  if p_motivo is null or p_motivo <> all (array['enfermedad', 'turno_medico', 'familiar_enfermo', 'examen',
                                                'tramite', 'mudanza', 'fallecimiento_familiar', 'otro']) then
    raise exception 'motivo_invalido';
  end if;

  v_comentario := nullif(private.limpiar_texto(p_comentario), '');
  if char_length(coalesce(v_comentario, '')) > 500 then
    raise exception 'comentario_largo';
  end if;
  if p_motivo = 'otro' and char_length(coalesce(v_comentario, '')) < 3 then
    raise exception 'comentario_obligatorio';
  end if;

  if p_archivos is null then
    raise exception 'archivos_invalidos';
  end if;
  if jsonb_typeof(p_archivos) is distinct from 'array' or jsonb_array_length(p_archivos) > 0 then
    v_archivos := private.validar_archivos_inasistencia(p_archivos, 0);
  end if;

  -- Un candado por persona ordena dos avisos simultáneos.
  perform pg_advisory_xact_lock(hashtext('inasistencias:' || v_dueno::text));
  if exists (
    select 1 from public.inasistencias i
     where i.perfil_id = v_dueno
       and i.estado in ('avisada', 'justificada', 'no_justificada')
       and i.desde <= p_hasta
       and i.hasta >= p_desde
  ) then
    raise exception 'fechas_superpuestas';
  end if;

  insert into public.inasistencias (perfil_id, desde, hasta, motivo, comentario, cargada_por, cargada_por_nombre)
  values (v_dueno, p_desde, p_hasta, p_motivo, v_comentario, v_uid, private.inasistencia_nombre_perfil(v_uid))
  returning id into v_id;

  perform private.anotar_evento_inasistencia(v_id, 'avisada', null);
  if jsonb_array_length(v_archivos) > 0 then
    perform private.guardar_archivos_inasistencia(v_id, v_archivos);
  end if;
  perform private.timbre_inasistencia(v_id, v_dueno);
  return v_id;
end;
$$;
revoke execute on function public.avisar_inasistencia(uuid, date, date, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.avisar_inasistencia(uuid, date, date, text, text, jsonb) to authenticated;
comment on function public.avisar_inasistencia(uuid, date, date, text, text, jsonb) is
  'Crea un aviso de inasistencia y devuelve su id. p_perfil nulo = la propia; por otra persona, solo un admin. p_archivos: [{ruta, nombre, mime}], hasta 5. Códigos: no_autorizado, persona_invalida, fechas_invalidas, motivo_invalido, comentario_largo, comentario_obligatorio, fechas_superpuestas, archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

create or replace function public.agregar_certificado_inasistencia(p_id bigint, p_archivos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_row      public.inasistencias%rowtype;
  v_archivos jsonb;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.inasistencias i where i.id = p_id for update;
  -- Ajeno e inexistente dan lo mismo: no se revela cuál es cuál.
  if not found or (v_row.perfil_id <> v_uid and not (select private.es_admin())) then
    raise exception 'inasistencia_no_encontrada';
  end if;
  if v_row.estado = 'cancelada' then
    raise exception 'transicion_invalida';
  end if;
  if jsonb_typeof(p_archivos) is distinct from 'array' or jsonb_array_length(p_archivos) = 0 then
    raise exception 'archivos_invalidos';
  end if;

  v_archivos := private.validar_archivos_inasistencia(
    p_archivos, (select count(*)::int from public.inasistencia_archivos a where a.inasistencia_id = p_id));
  perform private.guardar_archivos_inasistencia(p_id, v_archivos);

  update public.inasistencias i
     set certificado_pedido_en = null, actualizado_en = now()
   where i.id = p_id;
  perform private.anotar_evento_inasistencia(p_id, 'certificado_agregado', null);
  perform private.timbre_inasistencia(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.agregar_certificado_inasistencia(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.agregar_certificado_inasistencia(bigint, jsonb) to authenticated;
comment on function public.agregar_certificado_inasistencia(bigint, jsonb) is
  'Suma certificados a un aviso no cancelado (el dueño o un admin) y apaga el pedido de certificado. Hasta 5 en total. Códigos: no_autorizado, inasistencia_no_encontrada, transicion_invalida, archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

create or replace function public.resolver_inasistencia(p_id bigint, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.inasistencias%rowtype;
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_estado is null or p_estado not in ('justificada', 'no_justificada') then
    raise exception 'estado_invalido';
  end if;
  if char_length(coalesce(v_motivo, '')) > 500 then
    raise exception 'motivo_largo';
  end if;

  select * into v_row from public.inasistencias i where i.id = p_id for update;
  if not found then
    raise exception 'inasistencia_no_encontrada';
  end if;
  if v_row.perfil_id = v_uid then
    raise exception 'no_resolves_la_tuya';
  end if;
  if v_row.estado = 'cancelada' or v_row.estado = p_estado then
    raise exception 'transicion_invalida';
  end if;
  -- No justificar exige motivo, y también cambiar una decisión ya tomada.
  if v_motivo is null and (p_estado = 'no_justificada' or v_row.estado in ('justificada', 'no_justificada')) then
    raise exception 'motivo_obligatorio';
  end if;

  update public.inasistencias i
     set estado = p_estado,
         resuelta_por = v_uid,
         resuelta_por_nombre = private.inasistencia_nombre_perfil(v_uid),
         resuelta_en = now(),
         motivo_resolucion = v_motivo,
         actualizado_en = now()
   where i.id = p_id;
  perform private.anotar_evento_inasistencia(p_id, p_estado, v_motivo);
  perform private.timbre_inasistencia(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.resolver_inasistencia(bigint, text, text) from public, anon, authenticated;
grant execute on function public.resolver_inasistencia(bigint, text, text) to authenticated;
comment on function public.resolver_inasistencia(bigint, text, text) is
  'Un admin marca un aviso como justificada o no_justificada (nunca el propio). Motivo obligatorio para no_justificada y para cambiar una decisión. Códigos: no_autorizado, estado_invalido, motivo_largo, inasistencia_no_encontrada, no_resolves_la_tuya, transicion_invalida, motivo_obligatorio.';

create or replace function public.pedir_certificado_inasistencia(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.inasistencias%rowtype;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.inasistencias i where i.id = p_id for update;
  if not found then
    raise exception 'inasistencia_no_encontrada';
  end if;
  if v_row.perfil_id = v_uid then
    raise exception 'no_resolves_la_tuya';
  end if;
  if v_row.estado = 'cancelada' then
    raise exception 'transicion_invalida';
  end if;

  update public.inasistencias i
     set certificado_pedido_en = now(), actualizado_en = now()
   where i.id = p_id;
  perform private.anotar_evento_inasistencia(p_id, 'certificado_pedido', null);
  perform private.timbre_inasistencia(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.pedir_certificado_inasistencia(bigint) from public, anon, authenticated;
grant execute on function public.pedir_certificado_inasistencia(bigint) to authenticated;
comment on function public.pedir_certificado_inasistencia(bigint) is
  'Un admin le pide el certificado a quien avisó (nunca sobre el propio aviso, ni sobre uno cancelado). Códigos: no_autorizado, inasistencia_no_encontrada, no_resolves_la_tuya, transicion_invalida.';

create or replace function public.cancelar_inasistencia(p_id bigint, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.inasistencias%rowtype;
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(coalesce(v_motivo, '')) > 500 then
    raise exception 'motivo_largo';
  end if;

  select * into v_row from public.inasistencias i where i.id = p_id for update;
  if not found then
    raise exception 'inasistencia_no_encontrada';
  end if;

  if v_row.perfil_id = v_uid then
    -- Como dueño (también un admin sobre la propia): solo mientras nadie la resolvió.
    if v_row.estado <> 'avisada' then
      raise exception 'transicion_invalida';
    end if;
  else
    if not (select private.es_admin()) then
      raise exception 'inasistencia_no_encontrada';
    end if;
    if v_row.estado = 'cancelada' then
      raise exception 'transicion_invalida';
    end if;
    if v_motivo is null then
      raise exception 'motivo_obligatorio';
    end if;
  end if;

  update public.inasistencias i
     set estado = 'cancelada', actualizado_en = now()
   where i.id = p_id;
  perform private.anotar_evento_inasistencia(p_id, 'cancelada', v_motivo);
  perform private.timbre_inasistencia(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.cancelar_inasistencia(bigint, text) from public, anon, authenticated;
grant execute on function public.cancelar_inasistencia(bigint, text) to authenticated;
comment on function public.cancelar_inasistencia(bigint, text) is
  'Cancela un aviso. El dueño (también un admin sobre el propio) solo si sigue avisada, sin motivo; un admin sobre uno ajeno, siempre que no esté cancelado y con motivo. Códigos: no_autorizado, motivo_largo, inasistencia_no_encontrada, transicion_invalida, motivo_obligatorio.';

-- Para Presencia: qué días cubre cada aviso vigente. Un admin ve a todos; un
-- empleado, solo lo suyo. Nunca devuelve motivo, comentario ni archivos.
create or replace function public.inasistencias_dias(p_desde date, p_hasta date)
returns table (perfil_id uuid, desde date, hasta date, estado text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_admin boolean;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'fechas_invalidas';
  end if;
  v_admin := (select private.es_admin());

  return query
  select i.perfil_id, i.desde, i.hasta, i.estado
    from public.inasistencias i
   where i.estado <> 'cancelada'
     and i.desde <= p_hasta
     and i.hasta >= p_desde
     and (v_admin or i.perfil_id = v_uid)
   order by i.desde, i.perfil_id;
end;
$$;
revoke execute on function public.inasistencias_dias(date, date) from public, anon, authenticated;
grant execute on function public.inasistencias_dias(date, date) to authenticated;
comment on function public.inasistencias_dias(date, date) is
  'Avisos vigentes (no cancelados) que tocan el rango: persona, fechas y estado. Un admin ve a todos; un empleado, solo lo suyo. Nunca devuelve motivo, comentario ni archivos. Códigos: no_autorizado, fechas_invalidas.';

-- Push acotado: solo para quien acaba de actuar (evento propio de los últimos
-- 10 minutos). Si actuó el dueño, las de los admins activos menos él; si actuó
-- un admin que no es el dueño, las del dueño.
create or replace function public.inasistencia_suscripciones(p_id bigint)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid          uuid := (select auth.uid());
  v_dueno        uuid;
  v_destinatarios uuid[];
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select i.perfil_id into v_dueno
    from public.inasistencias i
   where i.id = p_id
     and exists (
       select 1 from public.inasistencia_eventos e
        where e.inasistencia_id = i.id
          and e.autor_id = v_uid
          and e.creado_en > now() - interval '10 minutes'
     );
  -- Ajeno, viejo o inexistente dan lo mismo.
  if not found then
    raise exception 'no_autorizado';
  end if;

  if v_dueno = v_uid then
    v_destinatarios := array(
      select p.id from public.perfiles p
       where p.rol = 'admin' and p.activo and p.tipo = 'interno' and p.id <> v_uid);
  elsif (select private.es_admin()) then
    v_destinatarios := array(
      select p.id from public.perfiles p
       where p.id = v_dueno and p.activo and p.tipo = 'interno');
  else
    raise exception 'no_autorizado';
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
   where s.perfil_id = any (v_destinatarios)
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.inasistencia_suscripciones(bigint) from public, anon, authenticated;
grant execute on function public.inasistencia_suscripciones(bigint) to authenticated;
comment on function public.inasistencia_suscripciones(bigint) is
  'Suscripciones push para avisar de un aviso, solo a quien acaba de actuar (10 minutos): si actuó el dueño, las de los admins activos menos él; si actuó un admin ajeno, las del dueño. Código: no_autorizado.';

-- ---------------------------------------------------------------------
-- 6) avisos_leidos: suma el prefijo inasistencia (sin perder los que ya están)
-- ---------------------------------------------------------------------
alter table public.avisos_leidos
  drop constraint if exists avisos_leidos_clave_check;
alter table public.avisos_leidos
  add constraint avisos_leidos_clave_check
  check (
    char_length(clave) between 1 and 200
    and clave !~ '[\r\n]'
    and clave ~ '^(tarea|efemeride|cumple|cumple-propio|hora-extra|inasistencia):'
  );
