-- =====================================================================
-- Prestadores (15/12/2026): listado unificado importado desde Excel (.xlsx)
-- Plan: docs/PLAN_PRESTADORES.md.
-- Qué hace:
--   1. Agrega la herramienta interna 'prestadores' en General (area_id null,
--      para_todos = false: la ven los admins y quienes la tengan asignada
--      desde Usuarios).
--   2. Tablas public.prestadores_importaciones y public.prestadores con RLS:
--      lectura solo para quienes pueden ver la herramienta 'prestadores'
--      (private.puede_ver_prestadores()); escritura EXCLUSIVA por RPC de admin.
--   3. RPC public.prestadores_reemplazar(p_archivo, p_filas): reemplaza el
--      listado completo en una sola transacción (todo o nada) y guarda
--      auditoría de quién y cuándo actualizó.
--
-- Publicación: solo AGREGA la herramienta, las dos tablas, índices y funciones.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Herramienta interna en General (asignable desde Usuarios)
-- ---------------------------------------------------------------------
insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id, para_todos) values
  ('prestadores', 'Prestadores',
   'Listado de prestadores, redes, planes y datos operativos.',
   'interna', '/herramientas/prestadores', 40, null, false)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- 2) Función auxiliar de acceso (esquema private)
-- ---------------------------------------------------------------------
create or replace function private.puede_ver_prestadores()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select private.es_admin())
    or (
      (select private.es_activo())
      and exists (
        select 1
        from public.herramientas h
        left join public.perfil_herramientas ph
          on ph.herramienta_id = h.id
         and ph.perfil_id = (select auth.uid())
        where h.slug = 'prestadores'
          and h.activa
          and (h.para_todos or ph.perfil_id is not null)
      )
    );
$$;
revoke execute on function private.puede_ver_prestadores() from public, anon;
grant execute on function private.puede_ver_prestadores() to authenticated;
comment on function private.puede_ver_prestadores() is
  'Verdadero si quien llama es admin activo o usuario activo con acceso a la herramienta prestadores.';

-- ---------------------------------------------------------------------
-- 3) Tabla de auditoría de importaciones
-- ---------------------------------------------------------------------
create table public.prestadores_importaciones (
  id                   bigint generated always as identity primary key,
  archivo_nombre       text not null check (length(btrim(archivo_nombre)) between 1 and 200),
  cantidad             integer not null check (cantidad > 0 and cantidad <= 2000),
  importado_por        uuid references public.perfiles (id) on delete set null,
  importado_por_nombre text not null,
  importado_en         timestamptz not null default now()
);

comment on table public.prestadores_importaciones is
  'Registro de cada actualización del listado de prestadores desde Excel. Solo se escribe por prestadores_reemplazar.';

create index prestadores_importaciones_en_idx
  on public.prestadores_importaciones (importado_en desc, id desc);

-- ---------------------------------------------------------------------
-- 4) Tabla unificada de prestadores (relevamiento vigente)
-- ---------------------------------------------------------------------
create table public.prestadores (
  id                bigint generated always as identity primary key,
  importacion_id    bigint not null references public.prestadores_importaciones (id) on delete cascade,
  orden             integer not null check (orden >= 0),
  origen            text not null check (origen in ('prestadores', 'fecliba', 'aclinor', 'prestadores+fecliba')),
  nombre            text not null check (length(btrim(nombre)) between 1 and 200),
  razon_social      text,
  cuit              text,
  cuit_digitos      text,
  bienestar_salud   text,
  pensando_salud    text,
  tiene_bienestar   boolean not null default false,
  tiene_pensando    boolean not null default false,
  planes_texto      text,
  red               text,
  zona              text,
  localidad         text,
  provincia         text,
  direccion         text,
  distrito          text,
  codigo_prestador  text,
  convenio          text,
  usuario_presmed   text,
  plazo_pago        text,
  telefonos         text,
  mails             text,
  ultimo_aumento    text,
  contrato_pensando text,
  ambas_firmas      text,
  carta_adhesion    text,
  normas_bs         text,
  normas_ps         text,
  observaciones     text
);

comment on table public.prestadores is
  'Listado vigente de prestadores importado desde Excel (PRESTADORES, FECLIBA y ACLINOR unificados). Escritura solo por RPC prestadores_reemplazar.';

create index prestadores_importacion_idx on public.prestadores (importacion_id);
create index prestadores_orden_idx on public.prestadores (orden);
create index prestadores_provincia_idx on public.prestadores (provincia);
create index prestadores_red_idx on public.prestadores (red);

-- ---------------------------------------------------------------------
-- 5) Seguridad: RLS + permisos mínimos (sin escritura directa)
-- ---------------------------------------------------------------------
alter table public.prestadores_importaciones enable row level security;
alter table public.prestadores enable row level security;

revoke all on public.prestadores_importaciones from public, anon, authenticated;
revoke all on public.prestadores from public, anon, authenticated;

grant select on public.prestadores_importaciones to authenticated;
grant select on public.prestadores to authenticated;

create policy "prestadores_importaciones: leer si puede ver prestadores"
  on public.prestadores_importaciones
  for select to authenticated
  using ((select private.puede_ver_prestadores()));

create policy "prestadores: leer si puede ver prestadores"
  on public.prestadores
  for select to authenticated
  using ((select private.puede_ver_prestadores()));

-- ---------------------------------------------------------------------
-- 6) RPC de escritura: reemplazo atómico del listado (solo admin activo)
-- ---------------------------------------------------------------------
create or replace function public.prestadores_reemplazar(
  p_archivo text,
  p_filas   jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_archivo       text;
  v_total         integer;
  v_autor_nombre  text;
  v_imp_id        bigint;
  v_imp_en        timestamptz;
  v_fila          jsonb;
  v_idx           integer := 0;
  v_nombre        text;
  v_origen        text;
  v_cuit_digitos  text;
begin
  if not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  v_archivo := left(btrim(coalesce(p_archivo, '')), 200);
  if v_archivo = '' then
    raise exception 'archivo_invalido';
  end if;

  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'filas_invalidas';
  end if;

  v_total := jsonb_array_length(p_filas);
  if v_total < 1 then
    raise exception 'sin_filas';
  end if;
  if v_total > 2000 then
    raise exception 'demasiadas_filas';
  end if;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Admin')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  insert into public.prestadores_importaciones (archivo_nombre, cantidad, importado_por, importado_por_nombre)
  values (v_archivo, v_total, v_uid, coalesce(v_autor_nombre, 'Admin'))
  returning id, importado_en into v_imp_id, v_imp_en;

  delete from public.prestadores;

  for v_fila in select value from jsonb_array_elements(p_filas) loop
    if jsonb_typeof(v_fila) <> 'object' then
      raise exception 'fila_invalida';
    end if;

    v_nombre := btrim(coalesce(v_fila->>'nombre', ''));
    if v_nombre = '' or length(v_nombre) > 200 then
      raise exception 'nombre_invalido';
    end if;

    v_origen := btrim(coalesce(v_fila->>'origen', ''));
    if v_origen not in ('prestadores', 'fecliba', 'aclinor', 'prestadores+fecliba') then
      raise exception 'origen_invalido';
    end if;

    v_cuit_digitos := nullif(regexp_replace(coalesce(v_fila->>'cuit_digitos', ''), '\D', '', 'g'), '');
    if v_cuit_digitos is not null and length(v_cuit_digitos) > 20 then
      raise exception 'cuit_invalido';
    end if;

    insert into public.prestadores (
      importacion_id, orden, origen,
      nombre, razon_social, cuit, cuit_digitos,
      bienestar_salud, pensando_salud, tiene_bienestar, tiene_pensando, planes_texto,
      red, zona, localidad, provincia, direccion, distrito,
      codigo_prestador, convenio, usuario_presmed, plazo_pago,
      telefonos, mails, ultimo_aumento, contrato_pensando, ambas_firmas,
      carta_adhesion, normas_bs, normas_ps, observaciones
    ) values (
      v_imp_id,
      v_idx,
      v_origen,
      v_nombre,
      nullif(left(btrim(coalesce(v_fila->>'razon_social', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'cuit', '')), 30), ''),
      v_cuit_digitos,
      nullif(left(btrim(coalesce(v_fila->>'bienestar_salud', '')), 100), ''),
      nullif(left(btrim(coalesce(v_fila->>'pensando_salud', '')), 100), ''),
      coalesce((v_fila->>'tiene_bienestar')::boolean, false),
      coalesce((v_fila->>'tiene_pensando')::boolean, false),
      nullif(left(btrim(coalesce(v_fila->>'planes_texto', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'red', '')), 120), ''),
      nullif(left(btrim(coalesce(v_fila->>'zona', '')), 100), ''),
      nullif(left(btrim(coalesce(v_fila->>'localidad', '')), 120), ''),
      nullif(left(btrim(coalesce(v_fila->>'provincia', '')), 100), ''),
      nullif(left(btrim(coalesce(v_fila->>'direccion', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'distrito', '')), 60), ''),
      nullif(left(btrim(coalesce(v_fila->>'codigo_prestador', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'convenio', '')), 80), ''),
      nullif(left(btrim(coalesce(v_fila->>'usuario_presmed', '')), 80), ''),
      nullif(left(btrim(coalesce(v_fila->>'plazo_pago', '')), 60), ''),
      nullif(left(btrim(coalesce(v_fila->>'telefonos', '')), 150), ''),
      nullif(left(btrim(coalesce(v_fila->>'mails', '')), 500), ''),
      nullif(left(btrim(coalesce(v_fila->>'ultimo_aumento', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'contrato_pensando', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'ambas_firmas', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'carta_adhesion', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'normas_bs', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'normas_ps', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'observaciones', '')), 500), '')
    );

    v_idx := v_idx + 1;
  end loop;

  return jsonb_build_object(
    'importacion_id', v_imp_id,
    'cantidad', v_total,
    'importado_en', v_imp_en
  );
end;
$$;

revoke execute on function public.prestadores_reemplazar(text, jsonb) from public, anon;
grant execute on function public.prestadores_reemplazar(text, jsonb) to authenticated;
comment on function public.prestadores_reemplazar(text, jsonb) is
  'Reemplaza el listado vigente de prestadores desde un Excel ya parseado en el navegador. Solo admins activos.';
