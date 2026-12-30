-- =====================================================================
-- Aranceles y Convenios (30/12/2026): base definitiva y consulta por
-- prestador, período (con vigencia por arrastre) y práctica.
-- Qué hace:
--   1. Agrega la herramienta interna 'aranceles' en General (area_id null,
--      para_todos = false: la ven los admins y quienes la tengan asignada
--      desde Usuarios, por ahora Carolina y Azul).
--   2. Crea private.puede_ver_aranceles().
--   3. Crea las 4 tablas definitivas con RLS activo, sin escritura directa:
--      - public.arancel_lotes
--      - public.arancel_convenios
--      - public.arancel_vigencias
--      - public.arancel_items
--   4. Crea las 3 RPC públicas:
--      - public.aranceles_iniciar_lote(...)        (solo admin, security definer)
--      - public.aranceles_importar_convenio(...)   (solo admin, security definer)
--      - public.aranceles_buscar(...)              (security invoker, respeta RLS)
--
-- Publicación: solo AGREGA la herramienta, 4 tablas, índices y funciones.
-- Compatible con versiones anteriores.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Herramienta interna en General (asignable desde Usuarios)
-- ---------------------------------------------------------------------
insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id, para_todos) values
  ('aranceles', 'Aranceles y convenios',
   'Consulta de aranceles vigentes por prestador, período y práctica.',
   'interna', '/herramientas/aranceles', 45, null, false)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- 2) Función auxiliar de acceso (esquema private)
-- ---------------------------------------------------------------------
create or replace function private.puede_ver_aranceles()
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
        where h.slug = 'aranceles'
          and h.activa
          and (h.para_todos or ph.perfil_id is not null)
      )
    );
$$;
revoke execute on function private.puede_ver_aranceles() from public, anon;
grant execute on function private.puede_ver_aranceles() to authenticated;
comment on function private.puede_ver_aranceles() is
  'Verdadero si quien llama es admin activo o usuario activo con acceso a la herramienta aranceles.';

-- ---------------------------------------------------------------------
-- 3) Tablas definitivas
-- ---------------------------------------------------------------------
create table public.arancel_lotes (
  id                   bigint generated always as identity primary key,
  archivo_nombre       text not null check (length(btrim(archivo_nombre)) between 1 and 200),
  fecha_corte          date not null,
  resumen              jsonb not null default '{}'::jsonb,
  pendientes           jsonb not null default '[]'::jsonb,
  sin_aranceles        jsonb not null default '[]'::jsonb,
  excluidos            jsonb not null default '[]'::jsonb,
  importado_por        uuid references public.perfiles (id) on delete set null,
  importado_por_nombre text not null,
  importado_en         timestamptz not null default now()
);

comment on table public.arancel_lotes is
  'Historial de cargas/importaciones de aranceles. Solo se escribe por aranceles_iniciar_lote.';

create index arancel_lotes_en_idx
  on public.arancel_lotes (importado_en desc, id desc);

create table public.arancel_convenios (
  id                   bigint generated always as identity primary key,
  nombre               text not null check (length(btrim(nombre)) between 1 and 200),
  nombre_norm          text not null,
  region               text not null check (region in ('AMBA', 'CORDOBA', 'MENDOZA')),
  origen_drive_carpeta text,
  activo               boolean not null default true,
  alertas              jsonb not null default '[]'::jsonb,
  notas                text,
  creado_en            timestamptz not null default now(),
  actualizado_en       timestamptz not null default now(),
  unique (region, nombre_norm)
);

comment on table public.arancel_convenios is
  'Prestadores o redes con convenio de aranceles. Base definitiva preparada para vincular con prestadores en enero.';

create index arancel_convenios_region_nombre_idx
  on public.arancel_convenios (region, nombre_norm);

create table public.arancel_vigencias (
  id                     bigint generated always as identity primary key,
  convenio_id            bigint not null references public.arancel_convenios (id) on delete cascade,
  lote_id                bigint references public.arancel_lotes (id) on delete set null,
  periodo                date not null,
  archivo_origen         text not null,
  ruta_drive             text,
  tipo_origen            text not null check (tipo_origen in ('excel', 'pdf', 'docx', 'manual')),
  es_arrastre_previo_sep boolean not null default false,
  revision_manual        boolean not null default false,
  notas                  text,
  cantidad_items         integer not null default 0 check (cantidad_items >= 0),
  cantidad_sin_codigo    integer not null default 0 check (cantidad_sin_codigo >= 0),
  importado_en           timestamptz not null default now(),
  unique (convenio_id, periodo, tipo_origen)
);

comment on table public.arancel_vigencias is
  'Vigencia mensual (primer día del mes) por convenio y tipo de archivo fuente.';

create index arancel_vigencias_conv_per_idx
  on public.arancel_vigencias (convenio_id, periodo desc);

create table public.arancel_items (
  id                bigint generated always as identity primary key,
  vigencia_id       bigint not null references public.arancel_vigencias (id) on delete cascade,
  convenio_id       bigint not null references public.arancel_convenios (id) on delete cascade,
  periodo           date not null,
  solapa            text not null,
  codigo            text,
  sin_codigo        boolean not null default false,
  codigo_secundario text,
  descripcion       text not null,
  importe           numeric(14,2),
  valor_texto       text,
  unidad            text,
  detalle_extra     text,
  busqueda_norm     text not null
);

comment on table public.arancel_items is
  'Prácticas e importes por vigencia. Permite ítems sin código PMO (sin_codigo = true) y valores de texto (ej. SIN COBERTURA).';

create index arancel_items_vig_id_idx
  on public.arancel_items (vigencia_id, id);

create index arancel_items_conv_per_idx
  on public.arancel_items (convenio_id, periodo);

create index arancel_items_codigo_idx
  on public.arancel_items (codigo)
  where codigo is not null;

-- ---------------------------------------------------------------------
-- 4) RLS y permisos mínimos (solo lectura vía puede_ver_aranceles;
--    escritura exclusiva por RPC de admin)
-- ---------------------------------------------------------------------
alter table public.arancel_lotes     enable row level security;
alter table public.arancel_convenios enable row level security;
alter table public.arancel_vigencias enable row level security;
alter table public.arancel_items     enable row level security;

revoke all on table public.arancel_lotes     from public, anon, authenticated;
revoke all on table public.arancel_convenios from public, anon, authenticated;
revoke all on table public.arancel_vigencias from public, anon, authenticated;
revoke all on table public.arancel_items     from public, anon, authenticated;

grant select on table public.arancel_lotes     to authenticated;
grant select on table public.arancel_convenios to authenticated;
grant select on table public.arancel_vigencias to authenticated;
grant select on table public.arancel_items     to authenticated;

create policy "arancel_lotes: lectura habilitados"
  on public.arancel_lotes for select
  to authenticated
  using ((select private.puede_ver_aranceles()));

create policy "arancel_convenios: lectura habilitados"
  on public.arancel_convenios for select
  to authenticated
  using ((select private.puede_ver_aranceles()));

create policy "arancel_vigencias: lectura habilitados"
  on public.arancel_vigencias for select
  to authenticated
  using ((select private.puede_ver_aranceles()));

create policy "arancel_items: lectura habilitados"
  on public.arancel_items for select
  to authenticated
  using ((select private.puede_ver_aranceles()));

-- ---------------------------------------------------------------------
-- 5) RPC públicas
-- ---------------------------------------------------------------------

-- 5.1 Iniciar un lote de importación (solo admin activo)
create or replace function public.aranceles_iniciar_lote(
  p_archivo       text,
  p_fecha_corte   date,
  p_resumen       jsonb default '{}'::jsonb,
  p_pendientes    jsonb default '[]'::jsonb,
  p_sin_aranceles jsonb default '[]'::jsonb,
  p_excluidos     jsonb default '[]'::jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_archivo text := btrim(coalesce(p_archivo, ''));
  v_nombre  text;
  v_id      bigint;
begin
  if not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if length(v_archivo) < 1 or length(v_archivo) > 200 then
    raise exception 'archivo_invalido';
  end if;
  if p_fecha_corte is null then
    raise exception 'fecha_invalida';
  end if;

  select p.nombre into v_nombre
  from public.perfiles p
  where p.id = v_uid;

  insert into public.arancel_lotes (
    archivo_nombre, fecha_corte, resumen, pendientes, sin_aranceles, excluidos,
    importado_por, importado_por_nombre
  ) values (
    v_archivo,
    p_fecha_corte,
    coalesce(p_resumen, '{}'::jsonb),
    coalesce(p_pendientes, '[]'::jsonb),
    coalesce(p_sin_aranceles, '[]'::jsonb),
    coalesce(p_excluidos, '[]'::jsonb),
    v_uid,
    coalesce(nullif(btrim(v_nombre), ''), 'Administrador')
  )
  returning id into v_id;

  return v_id;
end;
$$;
revoke execute on function public.aranceles_iniciar_lote(text, date, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.aranceles_iniciar_lote(text, date, jsonb, jsonb, jsonb, jsonb) to authenticated;

-- 5.2 Importar o reemplazar un convenio completo con sus vigencias e ítems (solo admin activo)
create or replace function public.aranceles_importar_convenio(
  p_lote_id  bigint,
  p_convenio jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre      text;
  v_nombre_norm text;
  v_region      text;
  v_conv_id     bigint;
  v_vig         jsonb;
  v_vig_id      bigint;
  v_periodo_txt text;
  v_periodo     date;
  v_tipo        text;
  v_archivo     text;
  v_items       jsonb;
  v_cant_items  integer := 0;
  v_cant_vigs   integer := 0;
  v_vig_items   integer;
  v_vig_sc      integer;
begin
  if not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_lote_id is null or not exists (select 1 from public.arancel_lotes where id = p_lote_id) then
    raise exception 'lote_no_encontrado';
  end if;
  if p_convenio is null or jsonb_typeof(p_convenio) <> 'object' then
    raise exception 'convenio_invalido';
  end if;

  v_nombre := btrim(coalesce(p_convenio ->> 'nombre', ''));
  v_region := upper(btrim(coalesce(p_convenio ->> 'region', '')));
  if length(v_nombre) < 1 or length(v_nombre) > 200 then
    raise exception 'nombre_invalido';
  end if;
  if v_region not in ('AMBA', 'CORDOBA', 'MENDOZA') then
    raise exception 'region_invalida';
  end if;

  v_nombre_norm := (select private.normalizar(v_nombre));

  insert into public.arancel_convenios (
    nombre, nombre_norm, region, origen_drive_carpeta, activo, alertas, notas, actualizado_en
  ) values (
    v_nombre,
    v_nombre_norm,
    v_region,
    nullif(btrim(coalesce(p_convenio ->> 'origen_drive_carpeta', '')), ''),
    true,
    coalesce(p_convenio -> 'alertas', '[]'::jsonb),
    nullif(btrim(coalesce(p_convenio ->> 'notas', '')), ''),
    now()
  )
  on conflict (region, nombre_norm) do update set
    nombre               = excluded.nombre,
    origen_drive_carpeta = excluded.origen_drive_carpeta,
    activo               = true,
    alertas              = excluded.alertas,
    notas                = coalesce(excluded.notas, public.arancel_convenios.notas),
    actualizado_en       = now()
  returning id into v_conv_id;

  -- Reemplazar vigencias e ítems de este convenio (idempotente por convenio)
  delete from public.arancel_vigencias where convenio_id = v_conv_id;

  for v_vig in
    select value from jsonb_array_elements(coalesce(p_convenio -> 'vigencias', '[]'::jsonb))
  loop
    v_periodo_txt := btrim(coalesce(v_vig ->> 'periodo', ''));
    if v_periodo_txt ~ '^\d{4}-\d{2}$' then
      v_periodo := (v_periodo_txt || '-01')::date;
    elsif v_periodo_txt ~ '^\d{4}-\d{2}-\d{2}$' then
      v_periodo := date_trunc('month', v_periodo_txt::date)::date;
    else
      raise exception 'periodo_invalido';
    end if;

    v_tipo := lower(btrim(coalesce(v_vig ->> 'tipo_origen', '')));
    if v_tipo not in ('excel', 'pdf', 'docx', 'manual') then
      raise exception 'tipo_origen_invalido';
    end if;

    v_archivo := left(btrim(coalesce(v_vig ->> 'archivo_origen', 'Sin archivo')), 500);
    v_items := coalesce(v_vig -> 'items', '[]'::jsonb);

    insert into public.arancel_vigencias (
      convenio_id, lote_id, periodo, archivo_origen, ruta_drive, tipo_origen,
      es_arrastre_previo_sep, revision_manual, notas, cantidad_items, cantidad_sin_codigo
    ) values (
      v_conv_id,
      p_lote_id,
      v_periodo,
      v_archivo,
      nullif(btrim(coalesce(v_vig ->> 'ruta_drive', '')), ''),
      v_tipo,
      coalesce((v_vig ->> 'es_arrastre_previo_sep')::boolean, v_periodo < date '2026-09-01'),
      coalesce((v_vig ->> 'revision_manual')::boolean, false),
      nullif(btrim(coalesce(v_vig ->> 'notas', '')), ''),
      0,
      0
    )
    returning id into v_vig_id;

    insert into public.arancel_items (
      vigencia_id, convenio_id, periodo, solapa, codigo, sin_codigo,
      codigo_secundario, descripcion, importe, valor_texto, unidad, detalle_extra, busqueda_norm
    )
    select
      v_vig_id,
      v_conv_id,
      v_periodo,
      left(coalesce(nullif(btrim(it ->> 'solapa'), ''), 'General'), 120),
      nullif(btrim(coalesce(it ->> 'codigo', '')), ''),
      coalesce((it ->> 'sin_codigo')::boolean, nullif(btrim(coalesce(it ->> 'codigo', '')), '') is null),
      nullif(btrim(coalesce(it ->> 'codigo_secundario', '')), ''),
      left(coalesce(nullif(btrim(it ->> 'descripcion'), ''), '(Sin descripción)'), 500),
      case
        when jsonb_typeof(it -> 'importe') = 'number' then round((it ->> 'importe')::numeric, 2)
        else null
      end,
      nullif(left(btrim(coalesce(it ->> 'valor_texto', '')), 200), ''),
      nullif(left(btrim(coalesce(it ->> 'unidad', '')), 40), ''),
      nullif(left(btrim(coalesce(it ->> 'detalle_extra', '')), 300), ''),
      private.normalizar(
        coalesce(it ->> 'codigo', '') || ' ' ||
        coalesce(it ->> 'codigo_secundario', '') || ' ' ||
        coalesce(it ->> 'descripcion', '') || ' ' ||
        coalesce(it ->> 'solapa', '')
      )
    from jsonb_array_elements(v_items) as it;

    select count(*)::integer,
           count(*) filter (where sin_codigo)::integer
      into v_vig_items, v_vig_sc
    from public.arancel_items
    where vigencia_id = v_vig_id;

    update public.arancel_vigencias
       set cantidad_items = v_vig_items,
           cantidad_sin_codigo = v_vig_sc
     where id = v_vig_id;

    v_cant_vigs := v_cant_vigs + 1;
    v_cant_items := v_cant_items + v_vig_items;
  end loop;

  return jsonb_build_object(
    'convenio_id', v_conv_id,
    'vigencias', v_cant_vigs,
    'items', v_cant_items
  );
end;
$$;
revoke execute on function public.aranceles_importar_convenio(bigint, jsonb) from public, anon;
grant execute on function public.aranceles_importar_convenio(bigint, jsonb) to authenticated;

-- 5.2b Anexar un lote chico de ítems a una vigencia ya creada (evita superar el límite de 1 MB por request)
create or replace function public.aranceles_anexar_items(
  p_convenio_id bigint,
  p_periodo     date,
  p_tipo_origen text,
  p_items       jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vig_id     bigint;
  v_periodo    date := date_trunc('month', p_periodo)::date;
  v_tipo       text := lower(btrim(coalesce(p_tipo_origen, '')));
  v_agregados  integer := 0;
  v_tot        integer := 0;
  v_sc         integer := 0;
begin
  if not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if v_tipo not in ('excel', 'pdf', 'docx', 'manual') then
    raise exception 'tipo_origen_invalido';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'items_invalidos';
  end if;

  select id into v_vig_id
  from public.arancel_vigencias
  where convenio_id = p_convenio_id
    and periodo = v_periodo
    and tipo_origen = v_tipo;

  if v_vig_id is null then
    raise exception 'vigencia_no_encontrada';
  end if;

  insert into public.arancel_items (
    vigencia_id, convenio_id, periodo, solapa, codigo, sin_codigo,
    codigo_secundario, descripcion, importe, valor_texto, unidad, detalle_extra, busqueda_norm
  )
  select
    v_vig_id,
    p_convenio_id,
    v_periodo,
    left(coalesce(nullif(btrim(it ->> 'solapa'), ''), 'General'), 120),
    nullif(btrim(coalesce(it ->> 'codigo', '')), ''),
    coalesce((it ->> 'sin_codigo')::boolean, nullif(btrim(coalesce(it ->> 'codigo', '')), '') is null),
    nullif(btrim(coalesce(it ->> 'codigo_secundario', '')), ''),
    left(coalesce(nullif(btrim(it ->> 'descripcion'), ''), '(Sin descripción)'), 500),
    case
      when jsonb_typeof(it -> 'importe') = 'number' then round((it ->> 'importe')::numeric, 2)
      else null
    end,
    nullif(left(btrim(coalesce(it ->> 'valor_texto', '')), 200), ''),
    nullif(left(btrim(coalesce(it ->> 'unidad', '')), 40), ''),
    nullif(left(btrim(coalesce(it ->> 'detalle_extra', '')), 300), ''),
    private.normalizar(
      coalesce(it ->> 'codigo', '') || ' ' ||
      coalesce(it ->> 'codigo_secundario', '') || ' ' ||
      coalesce(it ->> 'descripcion', '') || ' ' ||
      coalesce(it ->> 'solapa', '')
    )
  from jsonb_array_elements(p_items) as it;

  get diagnostics v_agregados = row_count;

  select count(*)::integer,
         count(*) filter (where sin_codigo)::integer
    into v_tot, v_sc
  from public.arancel_items
  where vigencia_id = v_vig_id;

  update public.arancel_vigencias
     set cantidad_items = v_tot,
         cantidad_sin_codigo = v_sc
   where id = v_vig_id;

  return v_agregados;
end;
$$;
revoke execute on function public.aranceles_anexar_items(bigint, date, text, jsonb) from public, anon;
grant execute on function public.aranceles_anexar_items(bigint, date, text, jsonb) to authenticated;

-- 5.3 Buscador con resolución de vigencia por arrastre (security invoker -> respeta RLS)
create or replace function public.aranceles_buscar(
  p_convenio_id     bigint  default null,
  p_region          text    default null,
  p_periodo         date    default null,
  p_texto           text    default null,
  p_solo_sin_codigo boolean default false,
  p_pagina          integer default 1,
  p_por_pagina      integer default 50
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_region     text := upper(nullif(btrim(coalesce(p_region, '')), ''));
  v_periodo    date := case when p_periodo is null then null else date_trunc('month', p_periodo)::date end;
  v_tope       date := coalesce(v_periodo, date '2099-12-01');
  v_texto_norm text := btrim(regexp_replace(private.normalizar(coalesce(p_texto, '')), '\s+', ' ', 'g'));
  v_tokens     text[] := '{}';
  v_pagina     integer := greatest(coalesce(p_pagina, 1), 1);
  v_por_pag    integer := least(greatest(coalesce(p_por_pagina, 50), 1), 100);
  v_offset     integer := (v_pagina - 1) * v_por_pag;
  v_total      integer := 0;
  v_es_arr     boolean := false;
  v_vigs_ap    jsonb := '[]'::jsonb;
  v_vigs_disp  jsonb := '[]'::jsonb;
  v_items      jsonb := '[]'::jsonb;
begin
  -- Sin convenio seleccionado exigimos texto >= 2 caracteres para no devolver 20k filas
  if p_convenio_id is null and length(v_texto_norm) < 2 then
    return jsonb_build_object(
      'total', 0,
      'pagina', v_pagina,
      'por_pagina', v_por_pag,
      'es_arrastre', false,
      'vigencias_aplicadas', '[]'::jsonb,
      'vigencias_disponibles', '[]'::jsonb,
      'items', '[]'::jsonb
    );
  end if;

  -- Partir búsqueda en palabras y escapar %, _ y \ para LIKE
  if length(v_texto_norm) > 0 then
    select coalesce(
      array_agg(
        '%' || replace(replace(replace(tok, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      ),
      '{}'
    )
      into v_tokens
    from unnest(string_to_array(v_texto_norm, ' ')) as tok
    where length(tok) > 0;
  end if;

  if p_convenio_id is not null then
    select coalesce(jsonb_agg(to_char(v.periodo, 'YYYY-MM') order by v.periodo), '[]'::jsonb)
      into v_vigs_disp
    from (
      select distinct periodo from public.arancel_vigencias where convenio_id = p_convenio_id
    ) v;

    with elegidas as (
      select distinct on (v.tipo_origen)
             v.id, v.convenio_id, v.periodo, v.tipo_origen, v.archivo_origen,
             v.es_arrastre_previo_sep, v.revision_manual, v.notas, v.cantidad_items
      from public.arancel_vigencias v
      join public.arancel_convenios c on c.id = v.convenio_id
      where v.convenio_id = p_convenio_id
        and c.activo
        and v.periodo <= v_tope
      order by v.tipo_origen, v.periodo desc, v.id desc
    )
    select
      coalesce(jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'periodo', to_char(e.periodo, 'YYYY-MM'),
          'tipo_origen', e.tipo_origen,
          'archivo_origen', e.archivo_origen,
          'es_arrastre', (v_periodo is not null and e.periodo < v_periodo) or e.es_arrastre_previo_sep,
          'revision_manual', e.revision_manual,
          'notas', e.notas,
          'cantidad_items', e.cantidad_items
        ) order by e.periodo desc, e.tipo_origen
      ), '[]'::jsonb),
      coalesce(bool_or(v_periodo is not null and e.periodo < v_periodo), false)
      into v_vigs_ap, v_es_arr
    from elegidas e;
  end if;

  with elegidas as (
    select distinct on (v.convenio_id, v.tipo_origen)
           v.id as vigencia_id,
           v.convenio_id,
           c.nombre as convenio_nombre,
           c.region,
           v.periodo,
           v.tipo_origen,
           v.archivo_origen,
           v.revision_manual
    from public.arancel_vigencias v
    join public.arancel_convenios c on c.id = v.convenio_id
    where c.activo
      and (p_convenio_id is null or v.convenio_id = p_convenio_id)
      and (v_region is null or c.region = v_region)
      and v.periodo <= v_tope
    order by v.convenio_id, v.tipo_origen, v.periodo desc, v.id desc
  ),
  filtradas as (
    select
      i.id,
      e.convenio_id,
      e.convenio_nombre,
      e.region,
      to_char(e.periodo, 'YYYY-MM') as periodo,
      (v_periodo is not null and e.periodo < v_periodo) as es_arrastre,
      e.tipo_origen,
      e.archivo_origen,
      e.revision_manual,
      i.solapa,
      i.codigo,
      i.sin_codigo,
      i.codigo_secundario,
      i.descripcion,
      i.importe,
      i.valor_texto,
      i.unidad,
      i.detalle_extra
    from elegidas e
    join public.arancel_items i on i.vigencia_id = e.vigencia_id
    where (not coalesce(p_solo_sin_codigo, false) or i.sin_codigo)
      and (
        cardinality(v_tokens) = 0
        or (
          select bool_and(i.busqueda_norm like pat escape '\')
          from unnest(v_tokens) as pat
        )
      )
  )
  select
    count(*)::integer
    into v_total
  from filtradas;

  with elegidas as (
    select distinct on (v.convenio_id, v.tipo_origen)
           v.id as vigencia_id,
           v.convenio_id,
           c.nombre as convenio_nombre,
           c.region,
           v.periodo,
           v.tipo_origen,
           v.archivo_origen,
           v.revision_manual
    from public.arancel_vigencias v
    join public.arancel_convenios c on c.id = v.convenio_id
    where c.activo
      and (p_convenio_id is null or v.convenio_id = p_convenio_id)
      and (v_region is null or c.region = v_region)
      and v.periodo <= v_tope
    order by v.convenio_id, v.tipo_origen, v.periodo desc, v.id desc
  ),
  filtradas as (
    select
      i.id,
      e.convenio_id,
      e.convenio_nombre,
      e.region,
      to_char(e.periodo, 'YYYY-MM') as periodo,
      (v_periodo is not null and e.periodo < v_periodo) as es_arrastre,
      e.tipo_origen,
      e.archivo_origen,
      e.revision_manual,
      i.solapa,
      i.codigo,
      i.sin_codigo,
      i.codigo_secundario,
      i.descripcion,
      i.importe,
      i.valor_texto,
      i.unidad,
      i.detalle_extra
    from elegidas e
    join public.arancel_items i on i.vigencia_id = e.vigencia_id
    where (not coalesce(p_solo_sin_codigo, false) or i.sin_codigo)
      and (
        cardinality(v_tokens) = 0
        or (
          select bool_and(i.busqueda_norm like pat escape '\')
          from unnest(v_tokens) as pat
        )
      )
    order by
      e.convenio_nombre asc,
      e.periodo desc,
      case when i.codigo is null then 1 else 0 end,
      i.codigo asc,
      i.id asc
    limit v_por_pag offset v_offset
  )
  select coalesce(jsonb_agg(to_jsonb(filtradas)), '[]'::jsonb)
    into v_items
  from filtradas;

  return jsonb_build_object(
    'total', v_total,
    'pagina', v_pagina,
    'por_pagina', v_por_pag,
    'es_arrastre', v_es_arr,
    'vigencias_aplicadas', v_vigs_ap,
    'vigencias_disponibles', v_vigs_disp,
    'items', v_items
  );
end;
$$;
revoke execute on function public.aranceles_buscar(bigint, text, date, text, boolean, integer, integer) from public, anon;
grant execute on function public.aranceles_buscar(bigint, text, date, text, boolean, integer, integer) to authenticated;
