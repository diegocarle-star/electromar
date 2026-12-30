-- =====================================================================
-- Coberturas especiales: Vademécum Nacional Alfa Beta (Manual Digital).
--
-- Separa el padrón nacional (~40k+ presentaciones, ~4k monodrogas) de las
-- reglas propias de Coberturas (cob_drogas: recupero SUR, alternativo y
-- precio Mis Validaciones) para:
--   1) No inflar los desplegables ni el prompt de Gemini con 40k filas.
--   2) Actualizar automáticamente cob_drogas.precio_guia cuando una droga
--      está vinculada por alfabeta_registro, sin pisar recupero_sur.
--   3) Permitir que el control de droga (private.cob_control_buscar)
--      reconozca una marca comercial o troquel y lo traduzca a su
--      monodroga inequívoca cuando el texto no matchea directo.
--   4) Buscar en milisegundos con índices nativos de Postgres (sin
--      extensiones externas, 100 % compatible con PGlite).
--
-- Permisos:
--   - SELECT en tablas cob_alfabeta_*: solo usuarios internos activos con
--     private.gestiona_coberturas().
--   - Escritura: solo por RPC SECURITY DEFINER (set search_path = '').
--   - cob_alfabeta_sync_*: solo service_role (Edge Function / pg_cron).
--   - cob_alfabeta_manual_*, cob_alfabeta_buscar, cob_alfabeta_resumen y
--     cob_alfabeta_puede_sincronizar: authenticated con gestiona_coberturas().
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tablas
-- ---------------------------------------------------------------------
create table public.cob_alfabeta_monodrogas (
  fuente         text not null check (fuente in ('monodro', 'nuevadro')),
  codigo         integer not null check (codigo > 0),
  descripcion    text not null check (char_length(descripcion) between 1 and 80),
  clave          text not null,
  actualizado_en timestamptz not null default now(),
  primary key (fuente, codigo)
);
create index cob_ab_monodrogas_clave_idx on public.cob_alfabeta_monodrogas (clave text_pattern_ops);
create index cob_ab_monodrogas_tsv_idx on public.cob_alfabeta_monodrogas using gin (to_tsvector('simple', clave));
comment on table public.cob_alfabeta_monodrogas is
  'Catálogo de monodrogas y principios activos de Alfa Beta (monodro.txt y nuevadro.txt). Se escribe solo por RPC.';

create table public.cob_alfabeta_catalogos (
  tipo           text not null check (tipo in ('forma', 'upotenci', 'tipounid', 'via', 'acciofar', 'laboratorio')),
  codigo         integer not null check (codigo >= 0),
  descripcion    text not null check (char_length(descripcion) between 1 and 80),
  actualizado_en timestamptz not null default now(),
  primary key (tipo, codigo)
);
comment on table public.cob_alfabeta_catalogos is
  'Tablas auxiliares de Alfa Beta (formas, unidades de potencia, tipos de unidad, vías, acciones y laboratorios). Se escribe solo por RPC.';

create table public.cob_alfabeta_productos (
  nro_registro         integer primary key check (nro_registro > 0),
  troquel              text check (troquel is null or char_length(troquel) between 1 and 20),
  cod_barra            text check (cod_barra is null or char_length(cod_barra) between 1 and 20),
  nombre_comercial     text not null check (char_length(nombre_comercial) between 1 and 120),
  presentacion         text check (presentacion is null or char_length(presentacion) between 1 and 120),
  laboratorio          text check (laboratorio is null or char_length(laboratorio) between 1 and 80),
  cod_laboratorio      integer check (cod_laboratorio is null or cod_laboratorio > 0),
  monodroga_codigo     integer check (monodroga_codigo is null or monodroga_codigo > 0),
  monodroga_texto      text check (monodroga_texto is null or char_length(monodroga_texto) between 1 and 120),
  drogas_texto         text check (drogas_texto is null or char_length(drogas_texto) between 1 and 400),
  potencia             text check (potencia is null or char_length(potencia) between 1 and 32),
  unidad_potencia      text check (unidad_potencia is null or char_length(unidad_potencia) between 1 and 80),
  forma                text check (forma is null or char_length(forma) between 1 and 80),
  via                  text check (via is null or char_length(via) between 1 and 80),
  accion_farmacologica text check (accion_farmacologica is null or char_length(accion_farmacologica) between 1 and 80),
  unidades             integer check (unidades is null or unidades > 0),
  precio_sugerido      numeric(12, 2) check (precio_sugerido is null or precio_sugerido > 0),
  fecha_vigencia       date,
  tipo_venta           smallint check (tipo_venta is null or tipo_venta between 1 and 9),
  controlado           text check (controlado is null or char_length(controlado) between 1 and 4),
  heladera             boolean not null default false,
  importado            boolean not null default false,
  activo               boolean not null default true,
  clave_nombre         text not null,
  clave_monodroga      text not null,
  texto_busqueda       text not null,
  actualizado_en       timestamptz not null default now()
);
create index cob_ab_prod_tsv_idx on public.cob_alfabeta_productos using gin (to_tsvector('simple', texto_busqueda));
create index cob_ab_prod_nombre_idx on public.cob_alfabeta_productos (clave_nombre text_pattern_ops);
create index cob_ab_prod_monodroga_idx on public.cob_alfabeta_productos (clave_monodroga text_pattern_ops);
create index cob_ab_prod_troquel_idx on public.cob_alfabeta_productos (troquel) where troquel is not null;
create index cob_ab_prod_barra_idx on public.cob_alfabeta_productos (cod_barra) where cod_barra is not null;
comment on table public.cob_alfabeta_productos is
  'Presentaciones comerciales del Manual Farmacéutico Digital de Alfa Beta (clave: nro_registro). Se escribe solo por RPC.';

create table public.cob_alfabeta_producto_drogas (
  nro_registro    integer not null references public.cob_alfabeta_productos (nro_registro) on delete cascade,
  droga_codigo    integer not null check (droga_codigo > 0),
  droga_texto     text not null check (char_length(droga_texto) between 1 and 80),
  potencia        text check (potencia is null or char_length(potencia) between 1 and 32),
  unidad_potencia text check (unidad_potencia is null or char_length(unidad_potencia) between 1 and 80),
  primary key (nro_registro, droga_codigo)
);
comment on table public.cob_alfabeta_producto_drogas is
  'Composición detallada por principio activo de cada producto Alfa Beta (regnueva.txt / multidro.txt).';

create table public.cob_alfabeta_sincronizaciones (
  id                         bigint generated always as identity primary key,
  iniciado_en                timestamptz not null default now(),
  finalizado_en              timestamptz,
  origen                     text not null check (origen in ('cron', 'manual_remoto', 'manual_archivo')),
  ejecutado_por              uuid references public.perfiles (id) on delete set null,
  edicion_manual             integer,
  alfabeta_id                integer,
  tipo_catalogo              text check (tipo_catalogo is null or tipo_catalogo in ('mensual', 'diario', 'mixto')),
  nombre_archivo             text check (nombre_archivo is null or char_length(nombre_archivo) between 1 and 120),
  estado                     text not null check (estado in ('en_curso', 'ok', 'sin_cambios', 'error')),
  productos_procesados       integer not null default 0,
  monodrogas_procesadas      integer not null default 0,
  drogas_precio_actualizado  integer not null default 0,
  error_codigo               text check (error_codigo is null or char_length(error_codigo) between 1 and 80)
);
create index cob_ab_sync_iniciado_idx on public.cob_alfabeta_sincronizaciones (iniciado_en desc);
comment on table public.cob_alfabeta_sincronizaciones is
  'Bitácora de sincronizaciones con Alfa Beta (solo conteos, edición e id; nunca credenciales ni datos de afiliados).';

-- Vínculo opcional en cob_drogas para mantener actualizado precio_guia sin pisar recupero_sur.
alter table public.cob_drogas
  add column if not exists alfabeta_registro integer
  references public.cob_alfabeta_productos (nro_registro) on delete set null;
create index if not exists cob_drogas_alfabeta_registro_idx
  on public.cob_drogas (alfabeta_registro) where alfabeta_registro is not null;
comment on column public.cob_drogas.alfabeta_registro is
  'Nro. de registro Alfa Beta vinculado (opcional). Cuando entra una actualización, actualiza precio_guia sin tocar recupero_sur ni permite_alternativo.';

-- ---------------------------------------------------------------------
-- 2) RLS y privilegios de tabla
-- ---------------------------------------------------------------------
alter table public.cob_alfabeta_monodrogas enable row level security;
alter table public.cob_alfabeta_catalogos enable row level security;
alter table public.cob_alfabeta_productos enable row level security;
alter table public.cob_alfabeta_producto_drogas enable row level security;
alter table public.cob_alfabeta_sincronizaciones enable row level security;

revoke all on table
  public.cob_alfabeta_monodrogas,
  public.cob_alfabeta_catalogos,
  public.cob_alfabeta_productos,
  public.cob_alfabeta_producto_drogas,
  public.cob_alfabeta_sincronizaciones
from public, anon, authenticated;

grant select on table
  public.cob_alfabeta_monodrogas,
  public.cob_alfabeta_catalogos,
  public.cob_alfabeta_productos,
  public.cob_alfabeta_producto_drogas,
  public.cob_alfabeta_sincronizaciones
to authenticated;

create policy cob_ab_monodrogas_ver on public.cob_alfabeta_monodrogas
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy cob_ab_catalogos_ver on public.cob_alfabeta_catalogos
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy cob_ab_productos_ver on public.cob_alfabeta_productos
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy cob_ab_prod_drogas_ver on public.cob_alfabeta_producto_drogas
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy cob_ab_sync_ver on public.cob_alfabeta_sincronizaciones
  for select to authenticated using ((select private.gestiona_coberturas()));

-- ---------------------------------------------------------------------
-- 3) Helpers internos (esquema private, nunca expuestos)
-- ---------------------------------------------------------------------
create or replace function private.cob_alfabeta_upsert_maestros(p_datos jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_monodrogas integer := 0;
  v_n          integer := 0;
  v_tipo       text;
  v_fuente     text;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'datos_invalidos';
  end if;

  foreach v_fuente in array array['monodro', 'nuevadro'] loop
    if jsonb_typeof(p_datos -> v_fuente) = 'array' and jsonb_array_length(p_datos -> v_fuente) > 0 then
      insert into public.cob_alfabeta_monodrogas (fuente, codigo, descripcion, clave, actualizado_en)
      select distinct on (x.codigo)
             v_fuente,
             x.codigo,
             left(btrim(x.descripcion), 80),
             private.cob_clave(left(btrim(x.descripcion), 80)),
             now()
        from jsonb_to_recordset(p_datos -> v_fuente) as x(codigo integer, descripcion text)
       where x.codigo is not null and x.codigo > 0
         and x.descripcion is not null and btrim(x.descripcion) <> ''
       order by x.codigo
      on conflict (fuente, codigo) do update
         set descripcion = excluded.descripcion,
             clave = excluded.clave,
             actualizado_en = now()
       where public.cob_alfabeta_monodrogas.descripcion is distinct from excluded.descripcion;
      get diagnostics v_n = row_count;
      v_monodrogas := v_monodrogas + v_n;
    end if;
  end loop;

  foreach v_tipo in array array['forma', 'upotenci', 'tipounid', 'via', 'acciofar', 'laboratorio'] loop
    if jsonb_typeof(p_datos -> v_tipo) = 'array' and jsonb_array_length(p_datos -> v_tipo) > 0 then
      insert into public.cob_alfabeta_catalogos (tipo, codigo, descripcion, actualizado_en)
      select distinct on (x.codigo)
             v_tipo,
             x.codigo,
             left(btrim(x.descripcion), 80),
             now()
        from jsonb_to_recordset(p_datos -> v_tipo) as x(codigo integer, descripcion text)
       where x.codigo is not null and x.codigo >= 0
         and x.descripcion is not null and btrim(x.descripcion) <> ''
       order by x.codigo
      on conflict (tipo, codigo) do update
         set descripcion = excluded.descripcion,
             actualizado_en = now()
       where public.cob_alfabeta_catalogos.descripcion is distinct from excluded.descripcion;
    end if;
  end loop;

  return v_monodrogas;
end;
$$;
revoke execute on function private.cob_alfabeta_upsert_maestros(jsonb) from public, anon, authenticated;

create or replace function private.cob_alfabeta_upsert_productos(p_lote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prod    integer := 0;
  v_precios integer := 0;
begin
  if p_lote is null or jsonb_typeof(p_lote) <> 'array' then
    raise exception 'datos_invalidos';
  end if;
  if jsonb_array_length(p_lote) = 0 then
    return jsonb_build_object('productos', 0, 'precios_actualizados', 0);
  end if;
  if jsonb_array_length(p_lote) > 3000 then
    raise exception 'lote_demasiado_grande';
  end if;

  with entrada as (
    select distinct on (r.nro_registro)
           r.nro_registro,
           nullif(left(btrim(coalesce(r.troquel, '')), 20), '') as troquel,
           nullif(left(btrim(coalesce(r.cod_barra, '')), 20), '') as cod_barra,
           left(btrim(coalesce(r.nombre_comercial, '')), 120) as nombre_comercial,
           nullif(left(btrim(coalesce(r.presentacion, '')), 120), '') as presentacion,
           nullif(left(btrim(coalesce(r.laboratorio, '')), 80), '') as laboratorio,
           case when r.cod_laboratorio > 0 then r.cod_laboratorio else null end as cod_laboratorio,
           case when r.monodroga_codigo > 0 then r.monodroga_codigo else null end as monodroga_codigo,
           nullif(left(btrim(coalesce(r.monodroga_texto, '')), 120), '') as monodroga_texto,
           nullif(left(btrim(coalesce(r.drogas_texto, '')), 400), '') as drogas_texto,
           nullif(left(btrim(coalesce(r.potencia, '')), 32), '') as potencia,
           nullif(left(btrim(coalesce(r.unidad_potencia, '')), 80), '') as unidad_potencia,
           nullif(left(btrim(coalesce(r.forma, '')), 80), '') as forma,
           nullif(left(btrim(coalesce(r.via, '')), 80), '') as via,
           nullif(left(btrim(coalesce(r.accion_farmacologica, '')), 80), '') as accion_farmacologica,
           case when r.unidades > 0 then r.unidades else null end as unidades,
           case when r.precio_sugerido > 0 then round(r.precio_sugerido, 2) else null end as precio_sugerido,
           r.fecha_vigencia,
           case when r.tipo_venta between 1 and 9 then r.tipo_venta else null end as tipo_venta,
           nullif(left(btrim(coalesce(r.controlado, '')), 4), '') as controlado,
           coalesce(r.heladera, false) as heladera,
           coalesce(r.importado, false) as importado,
           coalesce(r.activo, true) as activo
      from jsonb_to_recordset(p_lote) as r(
        nro_registro integer,
        troquel text,
        cod_barra text,
        nombre_comercial text,
        presentacion text,
        laboratorio text,
        cod_laboratorio integer,
        monodroga_codigo integer,
        monodroga_texto text,
        drogas_texto text,
        potencia text,
        unidad_potencia text,
        forma text,
        via text,
        accion_farmacologica text,
        unidades integer,
        precio_sugerido numeric,
        fecha_vigencia date,
        tipo_venta smallint,
        controlado text,
        heladera boolean,
        importado boolean,
        activo boolean
      )
     where r.nro_registro is not null and r.nro_registro > 0
       and r.nombre_comercial is not null and btrim(r.nombre_comercial) <> ''
     order by r.nro_registro
  )
  insert into public.cob_alfabeta_productos (
    nro_registro, troquel, cod_barra, nombre_comercial, presentacion, laboratorio,
    cod_laboratorio, monodroga_codigo, monodroga_texto, drogas_texto, potencia,
    unidad_potencia, forma, via, accion_farmacologica, unidades, precio_sugerido,
    fecha_vigencia, tipo_venta, controlado, heladera, importado, activo,
    clave_nombre, clave_monodroga, texto_busqueda, actualizado_en
  )
  select e.nro_registro, e.troquel, e.cod_barra, e.nombre_comercial, e.presentacion, e.laboratorio,
         e.cod_laboratorio, e.monodroga_codigo, e.monodroga_texto, e.drogas_texto, e.potencia,
         e.unidad_potencia, e.forma, e.via, e.accion_farmacologica, e.unidades, e.precio_sugerido,
         e.fecha_vigencia, e.tipo_venta, e.controlado, e.heladera, e.importado, e.activo,
         private.cob_clave(e.nombre_comercial),
         private.cob_clave(coalesce(e.drogas_texto, e.monodroga_texto, '')),
         private.cob_clave(
           e.nombre_comercial || ' ' ||
           coalesce(e.drogas_texto, e.monodroga_texto, '') || ' ' ||
           coalesce(e.presentacion, '') || ' ' ||
           coalesce(e.laboratorio, '') || ' ' ||
           coalesce(e.troquel, '')
         ),
         now()
    from entrada e
  on conflict (nro_registro) do update
     set troquel = excluded.troquel,
         cod_barra = excluded.cod_barra,
         nombre_comercial = excluded.nombre_comercial,
         presentacion = excluded.presentacion,
         laboratorio = excluded.laboratorio,
         cod_laboratorio = excluded.cod_laboratorio,
         -- En actualizaciones diarias sin manextra completo, preservar droga previa si viene null.
         monodroga_codigo = coalesce(excluded.monodroga_codigo, public.cob_alfabeta_productos.monodroga_codigo),
         monodroga_texto = coalesce(excluded.monodroga_texto, public.cob_alfabeta_productos.monodroga_texto),
         drogas_texto = coalesce(excluded.drogas_texto, public.cob_alfabeta_productos.drogas_texto),
         potencia = coalesce(excluded.potencia, public.cob_alfabeta_productos.potencia),
         unidad_potencia = coalesce(excluded.unidad_potencia, public.cob_alfabeta_productos.unidad_potencia),
         forma = coalesce(excluded.forma, public.cob_alfabeta_productos.forma),
         via = coalesce(excluded.via, public.cob_alfabeta_productos.via),
         accion_farmacologica = coalesce(excluded.accion_farmacologica, public.cob_alfabeta_productos.accion_farmacologica),
         unidades = excluded.unidades,
         precio_sugerido = coalesce(excluded.precio_sugerido, public.cob_alfabeta_productos.precio_sugerido),
         fecha_vigencia = coalesce(excluded.fecha_vigencia, public.cob_alfabeta_productos.fecha_vigencia),
         tipo_venta = excluded.tipo_venta,
         controlado = excluded.controlado,
         heladera = excluded.heladera,
         importado = excluded.importado,
         activo = excluded.activo,
         clave_nombre = excluded.clave_nombre,
         clave_monodroga = case
           when excluded.clave_monodroga <> '' then excluded.clave_monodroga
           else public.cob_alfabeta_productos.clave_monodroga
         end,
         texto_busqueda = private.cob_clave(
           excluded.nombre_comercial || ' ' ||
           coalesce(excluded.drogas_texto, excluded.monodroga_texto, public.cob_alfabeta_productos.drogas_texto, public.cob_alfabeta_productos.monodroga_texto, '') || ' ' ||
           coalesce(excluded.presentacion, '') || ' ' ||
           coalesce(excluded.laboratorio, '') || ' ' ||
           coalesce(excluded.troquel, '')
         ),
         actualizado_en = now();
  get diagnostics v_prod = row_count;

  -- Reemplazar composición detallada solo para los productos que traen drogas en el lote.
  delete from public.cob_alfabeta_producto_drogas pd
   using (
     select (elem ->> 'nro_registro')::integer as nro_registro
       from jsonb_array_elements(p_lote) elem
      where jsonb_typeof(elem -> 'drogas') = 'array'
        and jsonb_array_length(elem -> 'drogas') > 0
        and (elem ->> 'nro_registro') ~ '^[0-9]+$'
   ) con_drogas
   where pd.nro_registro = con_drogas.nro_registro;

  insert into public.cob_alfabeta_producto_drogas (nro_registro, droga_codigo, droga_texto, potencia, unidad_potencia)
  select distinct on ((elem ->> 'nro_registro')::integer, d.droga_codigo)
         (elem ->> 'nro_registro')::integer,
         d.droga_codigo,
         left(btrim(d.droga_texto), 80),
         nullif(left(btrim(coalesce(d.potencia, '')), 32), ''),
         nullif(left(btrim(coalesce(d.unidad_potencia, '')), 80), '')
    from jsonb_array_elements(p_lote) elem
   cross join lateral jsonb_to_recordset(elem -> 'drogas') as d(
     droga_codigo integer, droga_texto text, potencia text, unidad_potencia text
   )
   where jsonb_typeof(elem -> 'drogas') = 'array'
     and (elem ->> 'nro_registro') ~ '^[0-9]+$'
     and d.droga_codigo is not null and d.droga_codigo > 0
     and d.droga_texto is not null and btrim(d.droga_texto) <> ''
   order by (elem ->> 'nro_registro')::integer, d.droga_codigo
  on conflict (nro_registro, droga_codigo) do update
     set droga_texto = excluded.droga_texto,
         potencia = excluded.potencia,
         unidad_potencia = excluded.unidad_potencia;

  -- Actualizar precio_guia en cob_drogas vinculadas SIN tocar recupero_sur ni permite_alternativo.
  with registros as (
    select distinct (elem ->> 'nro_registro')::integer as nro_registro
      from jsonb_array_elements(p_lote) elem
     where (elem ->> 'nro_registro') ~ '^[0-9]+$'
  )
  update public.cob_drogas d
     set precio_guia = p.precio_sugerido,
         actualizado_en = now()
    from registros r
    join public.cob_alfabeta_productos p on p.nro_registro = r.nro_registro
   where d.alfabeta_registro = p.nro_registro
     and p.precio_sugerido is not null
     and p.precio_sugerido > 0
     and d.precio_guia is distinct from p.precio_sugerido;
  get diagnostics v_precios = row_count;

  return jsonb_build_object('productos', v_prod, 'precios_actualizados', v_precios);
end;
$$;
revoke execute on function private.cob_alfabeta_upsert_productos(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) Resolución de marca comercial / troquel -> monodroga inequívoca
-- ---------------------------------------------------------------------
create or replace function private.cob_alfabeta_resolver_texto(p_texto text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_raw          text := btrim(coalesce(p_texto, ''));
  v_limpio       text;
  v_sin_paren    text;
  v_troquel      text;
  v_prefijo      text;
  v_resto        text;
  v_m            text[];
  v_drogas_dist  integer := 0;
  v_droga        text;
  v_pres_unica   text;
  v_total_prod   integer := 0;
begin
  if v_raw = '' then
    return null;
  end if;
  -- Si la tabla aún está vacía, cortar enseguida.
  if not exists (select 1 from public.cob_alfabeta_productos limit 1) then
    return null;
  end if;

  v_limpio := private.cob_clave(v_raw);
  if v_limpio = '' then
    return null;
  end if;

  -- Caso 1: texto es un troquel numérico (5 a 8 dígitos).
  if v_limpio ~ '^[0-9]{5,8}$' then
    v_troquel := regexp_replace(v_limpio, '^0+', '');
    select count(*)::integer,
           count(distinct private.cob_droga_claves(coalesce(nullif(p.drogas_texto, ''), p.monodroga_texto)))::integer,
           min(coalesce(nullif(p.drogas_texto, ''), p.monodroga_texto)),
           case when count(distinct coalesce(p.presentacion, '')) = 1 then min(p.presentacion) else null end
      into v_total_prod, v_drogas_dist, v_droga, v_pres_unica
      from public.cob_alfabeta_productos p
     where p.troquel = v_troquel
       and coalesce(nullif(p.drogas_texto, ''), p.monodroga_texto) is not null;

    if v_total_prod > 0 and v_drogas_dist = 1 and v_droga is not null then
      return btrim(v_droga || ' ' || coalesce(v_pres_unica, ''));
    end if;
    return null;
  end if;

  -- Caso 2: nombre comercial (opcionalmente seguido de dosis/presentación).
  v_sin_paren := btrim(regexp_replace(v_limpio, '\([^()]*\)', ' ', 'g'));
  -- Tomar el primer bloque antes de la primera dosis o palabra de forma/presentación.
  v_m := regexp_match(
    v_sin_paren,
    '^([a-z][a-z0-9\s\-]{2,}?)(?:\s+(?:[0-9]+(?:[.,][0-9]+)?\s*(?:mg|mcg|ug|g|gr|ml|ui|iu|u|cc|%)|x\s*[0-9]+|comp|compr|comprimidos?|caps|capsulas?|tab|tabletas?|amp|ampollas?|jbe|jarabe|sol|solucion|iny|inyectable|fco|frasco|fa|gotas|gts|crema|gel|pomada|spray|aerosol|susp|suspension|sobre|sobres|lapicera|pen|cartucho|parche|colirio|subling|lp|xr|er|sr|cr|mr|xl|retard)(?![a-z0-9]).*|$)'
  );
  if v_m is not null then
    v_prefijo := btrim(v_m[1]);
    v_resto := btrim(substring(v_sin_paren from char_length(v_prefijo) + 1));
  else
    v_prefijo := v_sin_paren;
    v_resto := '';
  end if;

  if char_length(v_prefijo) < 3 then
    return null;
  end if;

  -- 2a) Coincidencia exacta por nombre comercial (primero activos).
  with candidatas as (
    select p.drogas_texto, p.monodroga_texto, p.activo
      from public.cob_alfabeta_productos p
     where p.clave_nombre = v_prefijo
       and coalesce(nullif(p.drogas_texto, ''), p.monodroga_texto) is not null
     limit 50
  ),
  filtradas as (
    select * from candidatas
     where activo = true or not exists (select 1 from candidatas where activo = true)
  )
  select count(*)::integer,
         count(distinct private.cob_droga_claves(coalesce(nullif(f.drogas_texto, ''), f.monodroga_texto)))::integer,
         min(coalesce(nullif(f.drogas_texto, ''), f.monodroga_texto))
    into v_total_prod, v_drogas_dist, v_droga
    from filtradas f;

  if v_total_prod > 0 and v_drogas_dist = 1 and v_droga is not null then
    return btrim(v_droga || ' ' || v_resto);
  end if;
  if v_total_prod > 0 and v_drogas_dist > 1 then
    return null;
  end if;

  -- 2b) Coincidencia por prefijo de marca seguido de espacio (ej. "AMOXITRAL" -> "AMOXITRAL 500").
  with candidatas as (
    select p.drogas_texto, p.monodroga_texto, p.activo
      from public.cob_alfabeta_productos p
     where p.clave_nombre like v_prefijo || ' %'
       and coalesce(nullif(p.drogas_texto, ''), p.monodroga_texto) is not null
     limit 50
  ),
  filtradas as (
    select * from candidatas
     where activo = true or not exists (select 1 from candidatas where activo = true)
  )
  select count(*)::integer,
         count(distinct private.cob_droga_claves(coalesce(nullif(f.drogas_texto, ''), f.monodroga_texto)))::integer,
         min(coalesce(nullif(f.drogas_texto, ''), f.monodroga_texto))
    into v_total_prod, v_drogas_dist, v_droga
    from filtradas f;

  if v_total_prod > 0 and v_drogas_dist = 1 and v_droga is not null then
    return btrim(v_droga || ' ' || v_resto);
  end if;

  return null;
end;
$$;
revoke execute on function private.cob_alfabeta_resolver_texto(text) from public, anon, authenticated;
comment on function private.cob_alfabeta_resolver_texto(text) is
  'Si un texto de ítem identifica de forma inequívoca un producto Alfa Beta (por troquel o marca comercial) con una sola droga, devuelve la droga + resto del texto original. Si es ambiguo o no existe, devuelve null.';

-- Integración mínima y retrocompatible en private.cob_control_buscar:
-- primero la búsqueda directa exacta de 20261219120000; solo si no hay
-- coincidencia intenta traducir marca comercial / troquel con Alfa Beta.
create or replace function private.cob_control_buscar(p_solicitud_id bigint, p_texto text)
returns table (medicamento_id bigint, nombre_generico text, presentacion text, resultado text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_resuelto text;
begin
  return query
    select m.id, m.nombre_generico, m.presentacion, c.r
      from public.cob_formularios_medicamentos m
     cross join lateral (
       select private.cob_control_comparar(
         p_texto, m.nombre_generico,
         private.cob_presentacion_comparable(m.nombre_generico, m.presentacion, m.concentracion_valor, m.concentracion_unidad)) as r
     ) c
     where m.solicitud_id = p_solicitud_id and c.r <> 'distinta'
     order by (case c.r when 'igual' then 1 when 'otra_presentacion' then 2 else 3 end), m.orden
     limit 1;

  if found then
    return;
  end if;

  v_resuelto := private.cob_alfabeta_resolver_texto(p_texto);
  if v_resuelto is null or v_resuelto = '' then
    return;
  end if;

  return query
    select m.id, m.nombre_generico, m.presentacion, c.r
      from public.cob_formularios_medicamentos m
     cross join lateral (
       select private.cob_control_comparar(
         v_resuelto, m.nombre_generico,
         private.cob_presentacion_comparable(m.nombre_generico, m.presentacion, m.concentracion_valor, m.concentracion_unidad)) as r
     ) c
     where m.solicitud_id = p_solicitud_id and c.r <> 'distinta'
     order by (case c.r when 'igual' then 1 when 'otra_presentacion' then 2 else 3 end), m.orden
     limit 1;
end;
$$;
revoke execute on function private.cob_control_buscar(bigint, text) from public, anon, authenticated;
comment on function private.cob_control_buscar(bigint, text) is
  'Busca el medicamento del formulario que mejor coincide con el texto. Si no matchea directo, intenta resolver marca comercial o troquel contra Alfa Beta sin inventar cuando hay ambigüedad.';

-- ---------------------------------------------------------------------
-- 5) Actualizar cob_guardar_droga para aceptar alfabeta_registro opcional
-- ---------------------------------------------------------------------
create or replace function public.cob_guardar_droga(p_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre       text;
  v_presentacion text;
  v_sur          text;
  v_alternativo  boolean;
  v_guia         numeric;
  v_mis          numeric;
  v_activo       boolean;
  v_ab_reg       integer := null;
  v_ab_raw       text;
  v_id           bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'nombre', 'presentacion', 'recupero_sur', 'permite_alternativo',
    'precio_guia', 'precio_mis_validaciones', 'activo', 'alfabeta_registro']);

  v_nombre := private.cob_texto(p_datos, 'nombre', 120, 'nombre_invalido');
  if v_nombre is null or char_length(v_nombre) < 2 then
    raise exception 'nombre_invalido';
  end if;
  v_presentacion := private.cob_texto(p_datos, 'presentacion', 120, 'presentacion_invalida');
  v_sur := private.cob_texto(p_datos, 'recupero_sur', 20, 'recupero_sur_invalido');
  if v_sur is null or v_sur not in ('si', 'no', 'condicional') then
    raise exception 'recupero_sur_invalido';
  end if;
  v_alternativo := private.cob_booleano(p_datos, 'permite_alternativo', true);
  v_guia := private.cob_precio(p_datos, 'precio_guia');
  v_mis := private.cob_precio(p_datos, 'precio_mis_validaciones');
  v_activo := private.cob_booleano(p_datos, 'activo', true);

  if p_datos ? 'alfabeta_registro' and jsonb_typeof(p_datos -> 'alfabeta_registro') <> 'null' then
    if jsonb_typeof(p_datos -> 'alfabeta_registro') = 'number' then
      v_ab_raw := p_datos ->> 'alfabeta_registro';
      if v_ab_raw !~ '^[1-9][0-9]{0,8}$' then
        raise exception 'alfabeta_invalido';
      end if;
      v_ab_reg := v_ab_raw::integer;
    elsif jsonb_typeof(p_datos -> 'alfabeta_registro') = 'string' then
      v_ab_raw := btrim(p_datos ->> 'alfabeta_registro');
      if v_ab_raw <> '' then
        if v_ab_raw !~ '^[1-9][0-9]{0,8}$' then
          raise exception 'alfabeta_invalido';
        end if;
        v_ab_reg := v_ab_raw::integer;
      end if;
    else
      raise exception 'alfabeta_invalido';
    end if;
    if v_ab_reg is not null and not exists (select 1 from public.cob_alfabeta_productos p where p.nro_registro = v_ab_reg) then
      raise exception 'alfabeta_no_encontrado';
    end if;
  end if;

  if p_id is not null and not exists (select 1 from public.cob_drogas d where d.id = p_id) then
    raise exception 'droga_no_encontrada';
  end if;
  if exists (select 1 from public.cob_drogas d
              where private.cob_clave(d.nombre) = private.cob_clave(v_nombre)
                and private.cob_clave(d.presentacion) = private.cob_clave(v_presentacion)
                and d.id is distinct from p_id) then
    raise exception 'droga_repetida';
  end if;

  begin
    if p_id is null then
      insert into public.cob_drogas (nombre, presentacion, recupero_sur, permite_alternativo, precio_guia, precio_mis_validaciones, activo, alfabeta_registro)
      values (v_nombre, v_presentacion, v_sur, v_alternativo, v_guia, v_mis, v_activo, v_ab_reg)
      returning id into v_id;
    else
      update public.cob_drogas d
         set nombre = v_nombre, presentacion = v_presentacion, recupero_sur = v_sur,
             permite_alternativo = v_alternativo, precio_guia = v_guia,
             precio_mis_validaciones = v_mis, activo = v_activo,
             alfabeta_registro = case when p_datos ? 'alfabeta_registro' then v_ab_reg else d.alfabeta_registro end,
             actualizado_en = now()
       where d.id = p_id
      returning d.id into v_id;
    end if;
  exception when unique_violation then
    raise exception 'droga_repetida';
  end;
  return v_id;
end;
$$;
revoke execute on function public.cob_guardar_droga(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_guardar_droga(bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 6) RPCs de sincronización automática (SOLO service_role)
-- ---------------------------------------------------------------------
create or replace function public.cob_alfabeta_sync_estado()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'total_productos', (select count(*)::integer from public.cob_alfabeta_productos),
    'ultima_edicion_mensual', (
      select s.edicion_manual
        from public.cob_alfabeta_sincronizaciones s
       where s.estado = 'ok' and s.tipo_catalogo in ('mensual', 'mixto') and s.edicion_manual is not null
       order by s.edicion_manual desc, s.finalizado_en desc nulls last
       limit 1
    ),
    'ultimo_alfabeta_id', (
      select s.alfabeta_id
        from public.cob_alfabeta_sincronizaciones s
       where s.estado in ('ok', 'sin_cambios') and s.alfabeta_id is not null
       order by s.alfabeta_id desc, s.finalizado_en desc nulls last
       limit 1
    )
  );
$$;
revoke execute on function public.cob_alfabeta_sync_estado() from public, anon, authenticated;
grant execute on function public.cob_alfabeta_sync_estado() to service_role;

create or replace function public.cob_alfabeta_sync_iniciar(
  p_origen text,
  p_ejecutado_por uuid,
  p_edicion integer,
  p_alfabeta_id integer,
  p_tipo text,
  p_archivo text
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_origen not in ('cron', 'manual_remoto', 'manual_archivo') then
    raise exception 'datos_invalidos';
  end if;
  insert into public.cob_alfabeta_sincronizaciones (
    origen, ejecutado_por, edicion_manual, alfabeta_id, tipo_catalogo, nombre_archivo, estado
  )
  values (
    p_origen, p_ejecutado_por, p_edicion, p_alfabeta_id, p_tipo, left(nullif(btrim(coalesce(p_archivo, '')), ''), 120), 'en_curso'
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.cob_alfabeta_sync_iniciar(text, uuid, integer, integer, text, text) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_sync_iniciar(text, uuid, integer, integer, text, text) to service_role;

create or replace function public.cob_alfabeta_sync_maestros(p_datos jsonb)
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.cob_alfabeta_upsert_maestros(p_datos);
$$;
revoke execute on function public.cob_alfabeta_sync_maestros(jsonb) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_sync_maestros(jsonb) to service_role;

create or replace function public.cob_alfabeta_sync_lote(p_lote jsonb)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.cob_alfabeta_upsert_productos(p_lote);
$$;
revoke execute on function public.cob_alfabeta_sync_lote(jsonb) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_sync_lote(jsonb) to service_role;

create or replace function public.cob_alfabeta_sync_cerrar(
  p_sync_id bigint,
  p_estado text,
  p_productos integer,
  p_monodrogas integer,
  p_precios integer,
  p_error text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_estado not in ('ok', 'sin_cambios', 'error') then
    raise exception 'datos_invalidos';
  end if;
  update public.cob_alfabeta_sincronizaciones
     set estado = p_estado,
         finalizado_en = now(),
         productos_procesados = greatest(0, coalesce(p_productos, 0)),
         monodrogas_procesadas = greatest(0, coalesce(p_monodrogas, 0)),
         drogas_precio_actualizado = greatest(0, coalesce(p_precios, 0)),
         error_codigo = left(nullif(btrim(coalesce(p_error, '')), ''), 80)
   where id = p_sync_id;
end;
$$;
revoke execute on function public.cob_alfabeta_sync_cerrar(bigint, text, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_sync_cerrar(bigint, text, integer, integer, integer, text) to service_role;

-- ---------------------------------------------------------------------
-- 7) RPCs para el portal (authenticated con gestiona_coberturas())
-- ---------------------------------------------------------------------
create or replace function public.cob_alfabeta_puede_sincronizar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.gestiona_coberturas());
$$;
revoke execute on function public.cob_alfabeta_puede_sincronizar() from public, anon, authenticated;
grant execute on function public.cob_alfabeta_puede_sincronizar() to authenticated;

create or replace function public.cob_alfabeta_resumen()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  return jsonb_build_object(
    'total_productos', (select count(*)::integer from public.cob_alfabeta_productos),
    'productos_activos', (select count(*)::integer from public.cob_alfabeta_productos where activo),
    'total_monodrogas', (select count(*)::integer from public.cob_alfabeta_monodrogas where fuente = 'monodro'),
    'total_principios', (select count(*)::integer from public.cob_alfabeta_monodrogas where fuente = 'nuevadro'),
    'vinculadas_sur', (select count(*)::integer from public.cob_drogas where alfabeta_registro is not null),
    'ultima_edicion_mensual', (
      select s.edicion_manual
        from public.cob_alfabeta_sincronizaciones s
       where s.estado = 'ok' and s.tipo_catalogo in ('mensual', 'mixto') and s.edicion_manual is not null
       order by s.edicion_manual desc, s.finalizado_en desc nulls last
       limit 1
    ),
    'ultima_sync', (
      select jsonb_build_object(
        'id', s.id,
        'origen', s.origen,
        'estado', s.estado,
        'edicion_manual', s.edicion_manual,
        'alfabeta_id', s.alfabeta_id,
        'tipo_catalogo', s.tipo_catalogo,
        'nombre_archivo', s.nombre_archivo,
        'productos_procesados', s.productos_procesados,
        'monodrogas_procesadas', s.monodrogas_procesadas,
        'drogas_precio_actualizado', s.drogas_precio_actualizado,
        'iniciado_en', s.iniciado_en,
        'finalizado_en', s.finalizado_en,
        'error_codigo', s.error_codigo
      )
      from public.cob_alfabeta_sincronizaciones s
      order by s.id desc
      limit 1
    ),
    'historial', coalesce((
      select jsonb_agg(row_to_json(h) order by h.id desc)
        from (
          select s.id, s.origen, s.estado, s.edicion_manual, s.alfabeta_id,
                 s.tipo_catalogo, s.nombre_archivo, s.productos_procesados,
                 s.monodrogas_procesadas, s.drogas_precio_actualizado,
                 s.iniciado_en, s.finalizado_en, s.error_codigo
            from public.cob_alfabeta_sincronizaciones s
           order by s.id desc
           limit 5
        ) h
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.cob_alfabeta_resumen() from public, anon, authenticated;
grant execute on function public.cob_alfabeta_resumen() to authenticated;

create or replace function public.cob_alfabeta_buscar(
  p_consulta text,
  p_solo_activos boolean default true,
  p_limite integer default 20
) returns table (
  nro_registro integer,
  troquel text,
  cod_barra text,
  nombre_comercial text,
  presentacion text,
  laboratorio text,
  monodroga_texto text,
  drogas_texto text,
  potencia text,
  unidad_potencia text,
  forma text,
  via text,
  unidades integer,
  precio_sugerido numeric,
  fecha_vigencia date,
  heladera boolean,
  activo boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q      text;
  v_lim    integer := least(greatest(coalesce(p_limite, 20), 1), 50);
  v_tsq    tsquery;
  v_troq   text;
  v_num    integer := null;
  v_tokens text[];
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;

  v_q := private.cob_clave(p_consulta);
  if char_length(v_q) < 2 then
    return;
  end if;

  if v_q ~ '^[0-9]{1,9}$' then
    v_troq := regexp_replace(v_q, '^0+', '');
    begin
      v_num := v_q::integer;
    exception when numeric_value_out_of_range then
      v_num := null;
    end;
    return query
      select p.nro_registro, p.troquel, p.cod_barra, p.nombre_comercial, p.presentacion,
             p.laboratorio, p.monodroga_texto, p.drogas_texto, p.potencia, p.unidad_potencia,
             p.forma, p.via, p.unidades, p.precio_sugerido, p.fecha_vigencia, p.heladera, p.activo
        from public.cob_alfabeta_productos p
       where (not coalesce(p_solo_activos, true) or p.activo)
         and (p.troquel = v_troq or p.nro_registro = v_num or p.troquel like v_troq || '%' or p.cod_barra like '%' || v_q)
       order by
         (case when p.troquel = v_troq then 0 when p.nro_registro = v_num then 1 else 2 end),
         p.activo desc,
         p.nombre_comercial,
         p.presentacion
       limit v_lim;
    return;
  end if;

  -- Armar tsquery de prefijos con palabras alfanuméricas limpias (sin romper por símbolos).
  select array_agg(tok || ':*')
    into v_tokens
    from (
      select distinct t as tok
        from regexp_split_to_table(v_q, '[^a-z0-9]+') t
       where char_length(t) >= 2
       limit 8
    ) s;

  if v_tokens is not null and cardinality(v_tokens) > 0 then
    v_tsq := to_tsquery('simple', array_to_string(v_tokens, ' & '));
  end if;

  return query
    select p.nro_registro, p.troquel, p.cod_barra, p.nombre_comercial, p.presentacion,
           p.laboratorio, p.monodroga_texto, p.drogas_texto, p.potencia, p.unidad_potencia,
           p.forma, p.via, p.unidades, p.precio_sugerido, p.fecha_vigencia, p.heladera, p.activo
      from public.cob_alfabeta_productos p
     where (not coalesce(p_solo_activos, true) or p.activo)
       and (
         (v_tsq is not null and to_tsvector('simple', p.texto_busqueda) @@ v_tsq)
         or p.clave_nombre like v_q || '%'
         or p.clave_monodroga like v_q || '%'
       )
     order by
       (case
          when p.clave_nombre = v_q then 0
          when p.clave_monodroga = v_q then 1
          when p.clave_nombre like v_q || '%' then 2
          when p.clave_monodroga like v_q || '%' then 3
          else 4
        end),
       p.activo desc,
       p.nombre_comercial,
       p.presentacion
     limit v_lim;
end;
$$;
revoke execute on function public.cob_alfabeta_buscar(text, boolean, integer) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_buscar(text, boolean, integer) to authenticated;

-- Importación manual de .zip desde /coberturas/vademecum (mismo núcleo privado).
create or replace function public.cob_alfabeta_manual_iniciar(
  p_tipo text,
  p_archivo text
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if p_tipo not in ('mensual', 'diario', 'mixto') then
    raise exception 'datos_invalidos';
  end if;
  insert into public.cob_alfabeta_sincronizaciones (
    origen, ejecutado_por, tipo_catalogo, nombre_archivo, estado
  )
  values (
    'manual_archivo', (select auth.uid()), p_tipo, left(nullif(btrim(coalesce(p_archivo, '')), ''), 120), 'en_curso'
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.cob_alfabeta_manual_iniciar(text, text) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_manual_iniciar(text, text) to authenticated;

create or replace function public.cob_alfabeta_manual_maestros(p_datos jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  return private.cob_alfabeta_upsert_maestros(p_datos);
end;
$$;
revoke execute on function public.cob_alfabeta_manual_maestros(jsonb) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_manual_maestros(jsonb) to authenticated;

create or replace function public.cob_alfabeta_manual_lote(p_lote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  return private.cob_alfabeta_upsert_productos(p_lote);
end;
$$;
revoke execute on function public.cob_alfabeta_manual_lote(jsonb) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_manual_lote(jsonb) to authenticated;

create or replace function public.cob_alfabeta_manual_cerrar(
  p_sync_id bigint,
  p_estado text,
  p_productos integer,
  p_monodrogas integer,
  p_precios integer,
  p_error text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if p_estado not in ('ok', 'sin_cambios', 'error') then
    raise exception 'datos_invalidos';
  end if;
  update public.cob_alfabeta_sincronizaciones
     set estado = p_estado,
         finalizado_en = now(),
         productos_procesados = greatest(0, coalesce(p_productos, 0)),
         monodrogas_procesadas = greatest(0, coalesce(p_monodrogas, 0)),
         drogas_precio_actualizado = greatest(0, coalesce(p_precios, 0)),
         error_codigo = left(nullif(btrim(coalesce(p_error, '')), ''), 80)
   where id = p_sync_id
     and origen = 'manual_archivo'
     and ejecutado_por = (select auth.uid());
end;
$$;
revoke execute on function public.cob_alfabeta_manual_cerrar(bigint, text, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.cob_alfabeta_manual_cerrar(bigint, text, integer, integer, integer, text) to authenticated;
