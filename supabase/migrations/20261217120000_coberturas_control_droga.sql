-- =====================================================================
-- Coberturas especiales: control de la droga del pedido contra el formulario
-- autorizado por el médico (17/12/2026).
--
-- Al crear un pedido, la base compara cada ítem con los medicamentos del ÚLTIMO
-- formulario autorizado del afiliado y guarda el resultado en el ítem. La
-- pantalla pregunta lo mismo con cob_controlar_medicacion (misma función
-- privada), así lo que se ve al escribir es lo que queda guardado. Avisa y
-- deja seguir: nunca frena el pedido.
--
-- Estados por ítem (control_estado):
--   autorizada          misma droga que un medicamento del formulario y formulario vigente
--   otra_presentacion   misma droga, otra concentración (se guarda cuál se autorizó)
--   vencido             misma droga, pero el formulario venció
--   no_esta             hay formulario autorizado y la droga no figura
--   sin_formulario      el afiliado no tiene formulario autorizado en el circuito del médico
--   formulario_anterior sin autorizado, pero con uno anterior al circuito (solo fecha) y
--                       vigente: no se sabe qué droga cubre
--   null                importados y pedidos creados antes: no se inventa nada
--
-- Coincidencia (private.cob_control_comparar; ante la duda NO coincide):
--   - Se compara el genérico COMPLETO. Del texto se saca el nombre (lo que va antes de la
--     primera dosis o palabra de presentación), sin tildes ni mayúsculas, sin lo que va entre
--     paréntesis (marca). "+" y "/" entre letras separan las drogas de una combinación, que
--     se ordenan: "Emtricitabina + Tenofovir" = "Tenofovir + Emtricitabina". Se exige
--     igualdad de conjuntos: "Insulina" no es "Insulina glargina" y "Metformina" no es
--     "Metformina + Glimepirida".
--   - Si coincide la droga y las dos partes dicen concentración (mg, mcg, g, ml, UI, %) y es
--     distinta, es otra presentación. Si una de las dos no la dice, no hay contradicción.
--     La cantidad por caja (x 30 comp) no cuenta.
--   - Con una droga del vademécum elegida, el texto es el de la droga (nombre y presentación).
--
-- Cambia dos funciones (partiendo de su última versión):
--   - cob_crear_pedido (20261209120000): suma el control; devuelve además items_sin_autorizar.
--   - cob_bandeja_pedidos (20261216180000): filtro p_sin_autorizar y items_sin_autorizar por
--     fila. Tiene un parámetro más, así que la firma de 7 queda como un envoltorio que llama
--     a la nueva con falso (si no, habría dos funciones con valores por defecto, ambiguas).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Lo que guarda cada ítem del pedido
-- ---------------------------------------------------------------------
alter table public.cob_pedido_items
  add column control_estado text,
  add column control_solicitud_id bigint references public.cob_formularios_solicitudes (id) on delete restrict,
  add column control_medicamento_id bigint references public.cob_formularios_medicamentos (id) on delete restrict,
  add column control_en_pendiente boolean,
  add constraint cob_pedido_items_control_estado_valido check (
    control_estado is null
    or control_estado in ('autorizada', 'otra_presentacion', 'vencido', 'no_esta', 'sin_formulario', 'formulario_anterior')),
  add constraint cob_pedido_items_control_coherente check (
    case
      when control_estado is null then num_nonnulls(control_solicitud_id, control_medicamento_id, control_en_pendiente) = 0
      when control_estado in ('autorizada', 'otra_presentacion', 'vencido') then num_nulls(control_solicitud_id, control_medicamento_id, control_en_pendiente) = 0
      when control_estado = 'no_esta' then control_solicitud_id is not null and control_medicamento_id is null and control_en_pendiente is not null
      else control_solicitud_id is null and control_medicamento_id is null and control_en_pendiente is not null
    end);
create index cob_pedido_items_control_solicitud_idx on public.cob_pedido_items (control_solicitud_id) where control_solicitud_id is not null;
create index cob_pedido_items_control_medicamento_idx on public.cob_pedido_items (control_medicamento_id) where control_medicamento_id is not null;
create index cob_pedido_items_sin_autorizar_idx on public.cob_pedido_items (pedido_id)
  where control_estado in ('vencido', 'no_esta', 'sin_formulario', 'formulario_anterior');
comment on column public.cob_pedido_items.control_estado is
  'Control de la droga contra el último formulario autorizado, tal como quedó al crear el pedido (null: importado o anterior al control). No se actualiza después.';
comment on column public.cob_pedido_items.control_solicitud_id is
  'El formulario autorizado con el que se comparó (solo si había uno).';
comment on column public.cob_pedido_items.control_medicamento_id is
  'El medicamento del formulario con el que coincidió la droga (autorizada, otra_presentacion y vencido).';
comment on column public.cob_pedido_items.control_en_pendiente is
  'Verdadero si la droga está en un formulario que esperaba al médico cuando se creó el pedido.';

-- ---------------------------------------------------------------------
-- 2) Comparación de textos (puras)
-- ---------------------------------------------------------------------
-- Las drogas que nombra un texto, sin dosis ni presentación, ordenadas.
create or replace function private.cob_droga_claves(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_cortes constant text[] := array[
    'x', 'mg', 'mcg', 'ug', 'g', 'gr', 'ml', 'ui', 'iu', 'u', 'cc', 'comp', 'compr', 'comprimido', 'comprimidos',
    'tab', 'tabs', 'tableta', 'tabletas', 'caps', 'cap', 'capsula', 'capsulas', 'amp', 'ampolla', 'ampollas',
    'jbe', 'jarabe', 'sol', 'solucion', 'gotas', 'gts', 'iny', 'inyectable', 'fco', 'frasco', 'fa', 'sobre', 'sobres',
    'lapicera', 'lapiceras', 'pen', 'cartucho', 'cartuchos', 'parche', 'parches', 'crema', 'unguento', 'pomada', 'gel',
    'spray', 'aerosol', 'inh', 'inhalador', 'polvo', 'susp', 'suspension', 'supositorio', 'supositorios', 'ovulo', 'ovulos',
    'colirio', 'unidad', 'unidades', 'un', 'ud', 'uds', 'env', 'envase', 'caja', 'blister'];
  v_texto text;
  v_segmento text;
  v_token text;
  v_nombre text;
  v_nombres text[] := '{}';
begin
  v_texto := private.cob_clave(p_texto);
  -- La marca entre paréntesis no es parte del nombre.
  v_texto := regexp_replace(v_texto, '\([^()]*\)', ' ', 'g');
  v_texto := translate(v_texto, '()', '  ');
  -- "A/B" entre letras es una combinación; "mg/ml" queda con un segmento vacío que se ignora.
  v_texto := regexp_replace(v_texto, '([a-z])\s*/\s*(?=[a-z])', '\1 + ', 'g');
  foreach v_segmento in array string_to_array(v_texto, '+') loop
    v_nombre := '';
    foreach v_token in array regexp_split_to_array(btrim(v_segmento), '[\s,;:]+') loop
      v_token := regexp_replace(v_token, '^[.\-]+|[.\-]+$', '', 'g');
      continue when v_token = '';
      exit when v_token ~ '^[0-9]' or v_token ~ '^x[0-9]' or v_token = any (c_cortes);
      v_nombre := case when v_nombre = '' then v_token else v_nombre || ' ' || v_token end;
    end loop;
    if v_nombre <> '' then
      v_nombres := v_nombres || v_nombre;
    end if;
  end loop;
  return coalesce((select array_agg(distinct n order by n) from unnest(v_nombres) n), '{}');
end;
$$;
revoke execute on function private.cob_droga_claves(text) from public, anon, authenticated;
comment on function private.cob_droga_claves(text) is
  'Las drogas (nombre completo, sin tildes ni mayúsculas, sin dosis, presentación ni marca entre paréntesis) que nombra un texto, ordenadas: una combinación da varias. Para comparar un ítem con el formulario.';

-- Las concentraciones que dice un texto ("50 mg", "100 ui", "200/300 mg"), normalizadas y ordenadas.
create or replace function private.cob_droga_concentraciones(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_m text[];
  v_numero text;
  v_unidad text;
  v_salida text[] := '{}';
begin
  for v_m in
    select m from regexp_matches(
      -- "x 3 ml" y "x 30 g" son el tamaño del envase, no la concentración.
      regexp_replace(private.cob_clave(p_texto), '(^|\s)x\s*\d+(?:[.,]\d+)?\s*(?:ml|gr|g)(?![a-z0-9])', ' ', 'g'),
      '(\d+(?:[.,]\d+)?(?:/\d+(?:[.,]\d+)?)*)\s*(mg|mcg|ug|gr|g|ml|ui|iu|%)(?![a-z0-9])', 'g') as m
  loop
    v_unidad := case v_m[2] when 'ug' then 'mcg' when 'iu' then 'ui' when 'gr' then 'g' else v_m[2] end;
    -- "200/300 mg" son dos concentraciones: así el orden de una combinación no importa.
    for v_numero in select regexp_split_to_table(replace(v_m[1], ',', '.'), '/') loop
      v_salida := v_salida || (regexp_replace(v_numero, '\.0+$', '') || ' ' || v_unidad);
    end loop;
  end loop;
  return coalesce((select array_agg(distinct c order by c) from unnest(v_salida) c), '{}');
end;
$$;
revoke execute on function private.cob_droga_concentraciones(text) from public, anon, authenticated;
comment on function private.cob_droga_concentraciones(text) is
  'Las concentraciones (número y unidad: mg, mcg, g, ml, ui, %) que dice un texto, normalizadas y ordenadas. La cantidad por caja no cuenta.';

-- ¿Un ítem es la droga de un medicamento del formulario? igual | otra_presentacion | distinta.
create or replace function private.cob_control_comparar(p_texto text, p_nombre text, p_presentacion text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_claves text[] := private.cob_droga_claves(p_texto);
  v_en_item text[];
  v_en_formulario text[];
begin
  if cardinality(v_claves) = 0 or v_claves <> private.cob_droga_claves(p_nombre) then
    return 'distinta';
  end if;
  v_en_item := private.cob_droga_concentraciones(p_texto);
  v_en_formulario := private.cob_droga_concentraciones(p_nombre || ' ' || p_presentacion);
  if cardinality(v_en_item) > 0 and cardinality(v_en_formulario) > 0 and v_en_item <> v_en_formulario then
    return 'otra_presentacion';
  end if;
  return 'igual';
end;
$$;
revoke execute on function private.cob_control_comparar(text, text, text) from public, anon, authenticated;
comment on function private.cob_control_comparar(text, text, text) is
  'Compara el texto de un ítem con un medicamento del formulario (genérico y presentación): igual, otra_presentacion (misma droga, concentración distinta) o distinta. Ante la duda, distinta.';

-- El medicamento de una solicitud que coincide con el texto: primero el de la misma
-- presentación, y a igual presentación el de menor orden.
create or replace function private.cob_control_buscar(p_solicitud_id bigint, p_texto text)
returns table (medicamento_id bigint, nombre_generico text, presentacion text, resultado text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.nombre_generico, m.presentacion, c.r
    from public.cob_formularios_medicamentos m
   cross join lateral (select private.cob_control_comparar(p_texto, m.nombre_generico, m.presentacion) as r) c
   where m.solicitud_id = p_solicitud_id and c.r <> 'distinta'
   order by (c.r = 'igual') desc, m.orden
   limit 1;
$$;
revoke execute on function private.cob_control_buscar(bigint, text) from public, anon, authenticated;
comment on function private.cob_control_buscar(bigint, text) is
  'El medicamento de una solicitud de formulario que coincide con el texto de un ítem (o ninguno).';

-- ---------------------------------------------------------------------
-- 3) El control de los ítems de un afiliado
-- ---------------------------------------------------------------------
-- p_items: arreglo de {droga_id, descripcion} ya validados. Devuelve un arreglo del mismo
-- largo y orden con {estado, solicitud_id, medicamento_id, en_pendiente, autorizado, vence}.
-- "Hoy" es parámetro: la función no lee el reloj.
create or replace function private.cob_control_items(p_afiliado_id bigint, p_items jsonb, p_hoy date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_vigentes constant text[] := array['vigente', 'por_vencer'];
  v_solicitud bigint;
  v_fecha date;
  v_vence date;
  v_vigente boolean := false;
  v_previo boolean := false;
  v_pendiente bigint;
  v_item jsonb;
  v_texto text;
  v_nombre text;
  v_presentacion text;
  v_med_id bigint;
  v_med_nombre text;
  v_med_presentacion text;
  v_med_resultado text;
  v_estado text;
  v_en_pendiente boolean;
  v_salida jsonb := '[]'::jsonb;
begin
  -- El último formulario autorizado: el que se decidió último.
  select s.id, f.fecha
    into v_solicitud, v_fecha
    from public.cob_formularios_solicitudes s
    join public.cob_formularios_cronicidad f on f.id = s.formulario_id
   where s.afiliado_id = p_afiliado_id and s.estado = 'autorizado'
   order by s.decidido_en desc, s.id desc
   limit 1;
  if v_solicitud is not null then
    v_vence := (v_fecha + interval '6 months')::date;
    v_vigente := public.cob_estado_cronicidad(v_fecha, p_hoy) = any (c_vigentes);
  else
    -- Sin autorizado en el circuito: ¿hay uno anterior (solo fecha) y vigente?
    select f.fecha into v_fecha
      from public.cob_formularios_cronicidad f
     where f.afiliado_id = p_afiliado_id
     order by f.fecha desc, f.id desc
     limit 1;
    v_previo := v_fecha is not null and public.cob_estado_cronicidad(v_fecha, p_hoy) = any (c_vigentes);
  end if;
  select s.id into v_pendiente
    from public.cob_formularios_solicitudes s
   where s.afiliado_id = p_afiliado_id and s.estado = 'pendiente';

  for v_item in select x from jsonb_array_elements(p_items) x loop
    v_texto := v_item ->> 'descripcion';
    -- La droga del vademécum manda: su nombre y su presentación son el texto.
    if coalesce(jsonb_typeof(v_item -> 'droga_id'), 'null') = 'number' then
      select d.nombre, d.presentacion into v_nombre, v_presentacion
        from public.cob_drogas d where d.id = (v_item ->> 'droga_id')::bigint;
      if found then
        v_texto := v_nombre || ' ' || coalesce(v_presentacion, '');
      end if;
    end if;

    if btrim(coalesce(v_texto, '')) = '' then
      v_salida := v_salida || jsonb_build_array(jsonb_build_object('estado', null));
      continue;
    end if;

    v_med_id := null;
    v_med_nombre := null;
    v_med_presentacion := null;
    v_med_resultado := null;
    if v_solicitud is null then
      v_estado := case when v_previo then 'formulario_anterior' else 'sin_formulario' end;
    else
      select b.medicamento_id, b.nombre_generico, b.presentacion, b.resultado
        into v_med_id, v_med_nombre, v_med_presentacion, v_med_resultado
        from private.cob_control_buscar(v_solicitud, v_texto) b;
      v_estado := case
        when v_med_id is null then 'no_esta'
        when not v_vigente then 'vencido'
        when v_med_resultado = 'igual' then 'autorizada'
        else 'otra_presentacion'
      end;
    end if;
    v_en_pendiente := v_pendiente is not null
      and exists (select 1 from private.cob_control_buscar(v_pendiente, v_texto));

    v_salida := v_salida || jsonb_build_array(jsonb_build_object(
      'estado', v_estado,
      'solicitud_id', v_solicitud,
      'medicamento_id', v_med_id,
      'en_pendiente', v_en_pendiente,
      'autorizado', case when v_med_id is null then null
                         else jsonb_build_object('nombre_generico', v_med_nombre, 'presentacion', v_med_presentacion) end,
      'vence', v_vence));
  end loop;
  return v_salida;
end;
$$;
revoke execute on function private.cob_control_items(bigint, jsonb, date) from public, anon, authenticated;
comment on function private.cob_control_items(bigint, jsonb, date) is
  'Controla cada ítem {droga_id, descripcion} contra el último formulario autorizado del afiliado (estado, solicitud, medicamento, si está en uno pendiente, el medicamento autorizado y el vencimiento). La usan cob_crear_pedido y cob_controlar_medicacion: una sola regla.';

-- Lo que usa la pantalla del pedido nuevo (y el detalle, para "hoy está autorizada").
create or replace function public.cob_controlar_medicacion(p_afiliado_id bigint, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_droga bigint;
  v_limpios jsonb := '[]'::jsonb;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if p_afiliado_id is null or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'datos_invalidos';
  end if;
  if not exists (select 1 from public.cob_afiliados a where a.id = p_afiliado_id) then
    raise exception 'afiliado_no_encontrado';
  end if;
  for v_item in select x from jsonb_array_elements(p_items) x loop
    perform private.cob_revisar_claves(v_item, array['droga_id', 'descripcion']);
    v_droga := private.cob_id_opcional(v_item, 'droga_id', 'droga_no_encontrada');
    if v_droga is not null and not exists (select 1 from public.cob_drogas d where d.id = v_droga) then
      raise exception 'droga_no_encontrada';
    end if;
    v_limpios := v_limpios || jsonb_build_array(jsonb_build_object(
      'droga_id', v_droga,
      'descripcion', private.cob_texto(v_item, 'descripcion', 200, 'descripcion_invalida')));
  end loop;
  return private.cob_control_items(p_afiliado_id, v_limpios, private.hoy_ar());
end;
$$;
revoke execute on function public.cob_controlar_medicacion(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_controlar_medicacion(bigint, jsonb) to authenticated;
comment on function public.cob_controlar_medicacion(bigint, jsonb) is
  'Solo lectura: controla ítems {droga_id, descripcion} contra el último formulario autorizado del afiliado, igual que al crear el pedido. Devuelve un arreglo del mismo orden con {estado, solicitud_id, medicamento_id, en_pendiente, autorizado, vence}. Solo con gestiona_coberturas. Códigos: no_autorizado, datos_invalidos, afiliado_no_encontrado, droga_no_encontrada, descripcion_invalida.';

-- ---------------------------------------------------------------------
-- 4) cob_crear_pedido (última versión: 20261209120000) con el control
-- ---------------------------------------------------------------------
create or replace function public.cob_crear_pedido(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_hoy           date := private.hoy_ar();
  v_af_id         bigint;
  v_af            record;
  v_circuito      text;
  v_situacion     text;
  v_fecha_rec     date := v_hoy;
  v_exige_marca   boolean;
  v_guia          numeric;
  v_mis           numeric;
  v_lugar         text;
  v_obs           text;
  v_item          jsonb;
  v_droga_id      bigint;
  v_droga_sur     text;
  v_desc          text;
  v_cant          numeric;
  v_cant_aut      numeric;
  v_lab           text;
  v_sur_item      boolean;
  v_droga_ids     bigint[] := '{}';
  v_descs         text[] := '{}';
  v_cants         numeric[] := '{}';
  v_cants_aut     numeric[] := '{}';
  v_labs          text[] := '{}';
  v_surs          boolean[] := '{}';
  v_tiene_sur     boolean := false;
  v_id            bigint;
  v_numero        bigint;
  v_vigente_fecha date;
  v_cron          text;
  v_ultima_disp   date;
  v_para_control  jsonb := '[]'::jsonb;
  v_control       jsonb;
  v_sin_autorizar integer;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'afiliado_id', 'circuito', 'situacion_sss', 'fecha_recepcion', 'exige_marca',
    'precio_guia', 'precio_mis_validaciones', 'lugar_entrega', 'observaciones', 'items']);

  v_af_id := private.cob_id_opcional(p_datos, 'afiliado_id', 'afiliado_no_encontrado');
  if v_af_id is null then
    raise exception 'afiliado_no_encontrado';
  end if;
  select a.id, a.circuito, a.lugar_retiro, a.formulario_sin_fecha
    into v_af
    from public.cob_afiliados a
   where a.id = v_af_id;
  if not found then
    raise exception 'afiliado_no_encontrado';
  end if;

  v_circuito := coalesce(private.cob_texto(p_datos, 'circuito', 20, 'circuito_invalido'), v_af.circuito);
  if v_circuito not in ('estandar', 'richardet', 'osyc_ec', 'bienestar') then
    raise exception 'circuito_invalido';
  end if;
  v_situacion := private.cob_texto(p_datos, 'situacion_sss', 80, 'situacion_sss_invalida');
  -- Regla operativa: la fecha de recepción de todo pedido cargado en el portal es siempre el día de carga.
  v_fecha_rec := v_hoy;
  v_exige_marca := private.cob_booleano(p_datos, 'exige_marca', false);
  v_guia := private.cob_precio(p_datos, 'precio_guia');
  v_mis := private.cob_precio(p_datos, 'precio_mis_validaciones');
  v_lugar := coalesce(private.cob_texto(p_datos, 'lugar_entrega', 120, 'lugar_entrega_invalido'), v_af.lugar_retiro);
  v_obs := private.cob_texto(p_datos, 'observaciones', 2000, 'observaciones_largas', false);

  if coalesce(jsonb_typeof(p_datos -> 'items'), 'null') = 'null' then
    raise exception 'items_requeridos';
  end if;
  if jsonb_typeof(p_datos -> 'items') <> 'array' or jsonb_array_length(p_datos -> 'items') > 50 then
    raise exception 'datos_invalidos';
  end if;
  if jsonb_array_length(p_datos -> 'items') = 0 then
    raise exception 'items_requeridos';
  end if;

  for v_item in select x from jsonb_array_elements(p_datos -> 'items') x loop
    perform private.cob_revisar_claves(v_item, array[
      'droga_id', 'descripcion', 'cantidad', 'cantidad_autorizada', 'laboratorio', 'aplica_sur']);

    v_droga_id := private.cob_id_opcional(v_item, 'droga_id', 'droga_no_encontrada');
    v_droga_sur := null;
    if v_droga_id is not null then
      select d.recupero_sur into v_droga_sur from public.cob_drogas d where d.id = v_droga_id;
      if not found then
        raise exception 'droga_no_encontrada';
      end if;
    end if;

    v_desc := private.cob_texto(v_item, 'descripcion', 200, 'descripcion_invalida');
    if v_desc is null or char_length(v_desc) < 2 then
      raise exception 'descripcion_invalida';
    end if;

    v_cant := round(private.cob_numero(v_item, 'cantidad', 'cantidad_item_invalida'), 2);
    if v_cant is null or v_cant <= 0 or v_cant > 10000 then
      raise exception 'cantidad_item_invalida';
    end if;

    v_cant_aut := round(private.cob_numero(v_item, 'cantidad_autorizada', 'cantidad_item_invalida'), 2);
    if v_cant_aut is not null and (v_cant_aut <= 0 or v_cant_aut > 10000) then
      raise exception 'cantidad_item_invalida';
    end if;

    v_lab := private.cob_texto(v_item, 'laboratorio', 120, 'laboratorio_invalido');
    v_sur_item := private.cob_booleano(v_item, 'aplica_sur', coalesce(v_droga_sur = 'si', false));
    if v_sur_item then
      v_tiene_sur := true;
    end if;

    v_droga_ids := v_droga_ids || v_droga_id;
    v_descs := v_descs || v_desc;
    v_cants := v_cants || v_cant;
    v_cants_aut := v_cants_aut || v_cant_aut;
    v_labs := v_labs || v_lab;
    v_surs := v_surs || v_sur_item;
    v_para_control := v_para_control || jsonb_build_array(jsonb_build_object('droga_id', v_droga_id, 'descripcion', v_desc));
  end loop;

  -- Control de cada droga contra el último formulario autorizado: avisa, nunca frena.
  v_control := private.cob_control_items(v_af_id, v_para_control, v_hoy);

  insert into public.cob_pedidos (
    afiliado_id, circuito, estado, operador_id, situacion_sss, fecha_recepcion,
    exige_marca, precio_guia, precio_mis_validaciones, lugar_entrega,
    sur_estado, observaciones, creado_por, actualizado_por
  ) values (
    v_af_id, v_circuito, 'recibida', v_uid, v_situacion, v_fecha_rec,
    v_exige_marca, v_guia, v_mis, v_lugar,
    case when v_tiene_sur then 'pendiente' else 'no_aplica' end,
    v_obs, v_uid, v_uid
  )
  returning id, numero into v_id, v_numero;

  insert into public.cob_pedido_items (
    pedido_id, droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur,
    control_estado, control_solicitud_id, control_medicamento_id, control_en_pendiente
  )
  select v_id, t.droga_id, t.descripcion, t.cantidad, t.cantidad_autorizada, t.laboratorio, t.aplica_sur,
         c.j ->> 'estado', (c.j ->> 'solicitud_id')::bigint, (c.j ->> 'medicamento_id')::bigint, (c.j ->> 'en_pendiente')::boolean
    from unnest(v_droga_ids, v_descs, v_cants, v_cants_aut, v_labs, v_surs)
      with ordinality as t (droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur, n)
    join jsonb_array_elements(v_control) with ordinality as c (j, n) on c.n = t.n
   order by t.n;

  perform private.cob_anotar_evento_pedido(v_id, 'creado', null, 'recibida', null);

  select v.fecha into v_vigente_fecha from public.cob_formulario_vigente v where v.afiliado_id = v_af_id;
  v_cron := public.cob_estado_cronicidad(v_vigente_fecha, v_hoy, v_af.formulario_sin_fecha);

  select max(p.fecha_dispensa)
    into v_ultima_disp
    from public.cob_pedidos p
   where p.afiliado_id = v_af_id
     and p.id <> v_id
     and p.estado = 'dispensado'
     and p.fecha_dispensa >= (v_hoy - 30)
     and p.fecha_dispensa <= v_hoy;

  select count(*) into v_sin_autorizar
    from jsonb_array_elements(v_control) e
   where e ->> 'estado' in ('vencido', 'no_esta', 'sin_formulario', 'formulario_anterior');

  return jsonb_build_object(
    'id', v_id,
    'numero', v_numero,
    'cronicidad_estado', v_cron,
    'alerta_cronicidad_vencida', v_cron = 'vencido',
    'alerta_dispensa_reciente', v_ultima_disp is not null,
    'ultima_dispensa_fecha', v_ultima_disp,
    'items_sin_autorizar', v_sin_autorizar
  );
end;
$$;
revoke execute on function public.cob_crear_pedido(jsonb) from public, anon, authenticated;
grant execute on function public.cob_crear_pedido(jsonb) to authenticated;
comment on function public.cob_crear_pedido(jsonb) is
  'Crea un pedido con sus ítems en estado recibida, fecha_recepcion fija en hoy (Argentina), registra el evento inicial y controla cada droga contra el último formulario autorizado (guarda el resultado en el ítem) y devuelve alertas de cronicidad vencida y dispensa reciente, más items_sin_autorizar. Solo con gestiona_coberturas.';

-- ---------------------------------------------------------------------
-- 5) cob_bandeja_pedidos (última versión: 20261216180000) con el filtro y la cuenta
-- ---------------------------------------------------------------------
create or replace function public.cob_bandeja_pedidos(
  p_texto text,
  p_estado text,
  p_circuito text,
  p_sur text,
  p_limite integer,
  p_desde integer,
  p_con_resumen boolean,
  p_sin_autorizar boolean
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  c_estados constant text[] := array['recibida','en_cotizacion','en_autorizacion','adjudicado','disponible','dispensado','anulado'];
  c_circuitos constant text[] := array['estandar','richardet','osyc_ec','bienestar'];
  c_sur constant text[] := array['no_aplica','pendiente','presentado','cobrado'];
  c_largo_texto constant integer := 100;
  c_tope_limite constant integer := 500;
  c_tope_desde constant integer := 1000000;
  v_texto text := btrim(coalesce(p_texto, ''));
  v_n text;
  v_numero text;
  v_dni text;
  v_patron text;
  v_busca_numero boolean;
  v_busca_dni boolean;
  v_signo integer;
  v_resultado jsonb;
begin
  if p_estado is null or p_circuito is null or p_sur is null
     or p_limite is null or p_desde is null or p_con_resumen is null or p_sin_autorizar is null
     or char_length(v_texto) > c_largo_texto
     or (p_estado <> '' and p_estado <> 'en_curso' and not p_estado = any (c_estados))
     or (p_circuito <> '' and not p_circuito = any (c_circuitos))
     or (p_sur <> '' and not p_sur = any (c_sur))
     or p_limite not between 1 and c_tope_limite
     or p_desde not between 0 and c_tope_desde then
    raise exception 'datos_invalidos';
  end if;

  v_n := private.normalizar(v_texto);
  v_numero := regexp_replace(v_n, '^#', '');
  v_dni := regexp_replace(v_n, '[.\s]', '', 'g');
  v_busca_numero := v_numero ~ '^[0-9]+$';
  v_busca_dni := v_dni ~ '^[0-9]+$';
  v_patron := '%' || replace(replace(replace(v_n, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  -- "En curso" va del que más espera al más nuevo; el resto, del más nuevo al más viejo.
  v_signo := case when p_estado = 'en_curso' then 1 else -1 end;

  with base as (
    select
      p.id, p.numero, p.afiliado_id, p.circuito, p.estado,
      p.fecha_recepcion, p.fecha_autorizacion, p.fecha_dispensa,
      p.precio_guia, p.drogueria_adjudicada_id, p.monto_adjudicado, p.sur_estado,
      p.lugar_entrega, p.observaciones, p.importado,
      a.es_confidencial,
      -- Un solo lugar define qué se ve de un afiliado: lo que sale y lo que se compara.
      case when a.es_confidencial then a.codigo_confidencial else a.apellido_nombre end as nombre_visible,
      case when a.es_confidencial then null else a.dni end as dni_visible,
      o.nombre as obra_social,
      a.ente,
      a.entidad,
      d.nombre as drogueria,
      coalesce(s.total_sur, 0) as total_sur
    from public.cob_pedidos p
    join public.cob_afiliados a on a.id = p.afiliado_id
    left join public.cob_obras_sociales o on o.id = a.obra_social_id
    left join public.cob_droguerias d on d.id = p.drogueria_adjudicada_id
    left join (
      select i.pedido_id, sum(i.monto_sur) filter (where i.aplica_sur and i.monto_sur > 0) as total_sur
      from public.cob_pedido_items i
      group by i.pedido_id
    ) s on s.pedido_id = p.id
    where (p_circuito = '' or p.circuito = p_circuito)
      and (p_sur = '' or p.sur_estado = p_sur)
      and (not p_sin_autorizar or exists (
        select 1 from public.cob_pedido_items i
        where i.pedido_id = p.id and i.control_estado in ('vencido', 'no_esta', 'sin_formulario', 'formulario_anterior')
      ))
      and (
        v_n = ''
        or (v_busca_numero and p.numero::text like '%' || v_numero || '%')
        or (v_busca_dni and not a.es_confidencial and a.dni like '%' || v_dni || '%')
        or private.normalizar(case when a.es_confidencial then a.codigo_confidencial else a.apellido_nombre end)
             like v_patron escape '\'
        or private.normalizar(d.nombre) like v_patron escape '\'
        or exists (
          select 1 from public.cob_pedido_items i
          where i.pedido_id = p.id and private.normalizar(i.descripcion) like v_patron escape '\'
        )
      )
  ),
  sel as (
    select b.* from base b
    where p_estado = ''
       or (p_estado = 'en_curso' and b.estado not in ('dispensado', 'anulado'))
       or b.estado = p_estado
  ),
  pagina as (
    select b.* from sel b
    order by (b.fecha_recepcion - date '2000-01-01') * v_signo, b.numero * v_signo
    limit p_limite offset p_desde
  )
  select jsonb_build_object(
    'total', (select count(*) from sel),
    'conteo', case when p_con_resumen then (
      select jsonb_build_object(
        'todos', count(*),
        'en_curso', count(*) filter (where b.estado not in ('dispensado', 'anulado')),
        'recibida', count(*) filter (where b.estado = 'recibida'),
        'en_cotizacion', count(*) filter (where b.estado = 'en_cotizacion'),
        'en_autorizacion', count(*) filter (where b.estado = 'en_autorizacion'),
        'adjudicado', count(*) filter (where b.estado = 'adjudicado'),
        'disponible', count(*) filter (where b.estado = 'disponible'),
        'dispensado', count(*) filter (where b.estado = 'dispensado'),
        'anulado', count(*) filter (where b.estado = 'anulado')
      ) from base b
    ) end,
    'kpis', case when p_con_resumen then (
      select jsonb_build_object(
        'activos', count(*) filter (where b.estado <> 'anulado'),
        'dispensados', count(*) filter (where b.estado = 'dispensado'),
        'promedioDiasCompra', round(avg(b.fecha_autorizacion - b.fecha_recepcion)
          filter (where b.estado <> 'anulado' and b.fecha_autorizacion >= b.fecha_recepcion), 1),
        'promedioDiasDispensa', round(avg(b.fecha_dispensa - b.fecha_recepcion)
          filter (where b.estado <> 'anulado' and b.fecha_dispensa >= b.fecha_recepcion), 1),
        'ahorroTotalVsGuia', coalesce(round(sum(b.precio_guia - b.monto_adjudicado)
          filter (where b.estado <> 'anulado' and b.precio_guia > 0 and b.monto_adjudicado > 0), 2), 0)
      ) from sel b
    ) end,
    'sur', case when p_con_resumen then (
      select jsonb_build_object(
        'pendiente', jsonb_build_object(
          'cantidad', count(*) filter (where b.sur_estado = 'pendiente'),
          'monto', coalesce(sum(b.total_sur) filter (where b.sur_estado = 'pendiente'), 0)),
        'presentado', jsonb_build_object(
          'cantidad', count(*) filter (where b.sur_estado = 'presentado'),
          'monto', coalesce(sum(b.total_sur) filter (where b.sur_estado = 'presentado'), 0)),
        'cobrado', jsonb_build_object(
          'cantidad', count(*) filter (where b.sur_estado = 'cobrado'),
          'monto', coalesce(sum(b.total_sur) filter (where b.sur_estado = 'cobrado'), 0)),
        'totalRecuperable', coalesce(sum(b.total_sur), 0)
      ) from sel b where b.estado <> 'anulado' and b.sur_estado <> 'no_aplica'
    ) end,
    'filas', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'numero', g.numero,
          'afiliado_id', g.afiliado_id,
          'afiliado_nombre', g.nombre_visible,
          'afiliado_dni', g.dni_visible,
          'es_confidencial', g.es_confidencial,
          'obra_social', g.obra_social,
          'ente', g.ente,
          'entidad', g.entidad,
          'circuito', g.circuito,
          'estado', g.estado,
          'fecha_recepcion', g.fecha_recepcion,
          'fecha_autorizacion', g.fecha_autorizacion,
          'fecha_dispensa', g.fecha_dispensa,
          'precio_guia', g.precio_guia,
          'drogueria_adjudicada', g.drogueria,
          'monto_adjudicado', g.monto_adjudicado,
          'cantidad_cotizaciones', (select count(*) from public.cob_cotizaciones c where c.pedido_id = g.id),
          'sur_estado', g.sur_estado,
          'total_sur', g.total_sur,
          'cantidad_items', (select count(*) from public.cob_pedido_items i where i.pedido_id = g.id),
          'items_controlados', (select count(*) from public.cob_pedido_items i where i.pedido_id = g.id and i.control_estado is not null),
          'items_sin_autorizar', (
            select count(*) from public.cob_pedido_items i
            where i.pedido_id = g.id and i.control_estado in ('vencido', 'no_esta', 'sin_formulario', 'formulario_anterior')),
          'primer_item', (
            select jsonb_build_object('descripcion', i.descripcion, 'cantidad', i.cantidad)
            from public.cob_pedido_items i where i.pedido_id = g.id order by i.id limit 1
          ),
          'lugar_entrega', g.lugar_entrega,
          'observaciones', g.observaciones,
          'importado', g.importado
        )
        order by (g.fecha_recepcion - date '2000-01-01') * v_signo, g.numero * v_signo
      ) from pagina g
    ), '[]'::jsonb)
  ) into v_resultado;

  return v_resultado;
end;
$$;

revoke execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean, boolean) to authenticated;

comment on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean, boolean) is
  'Bandeja de pedidos de Coberturas (solo lectura, security invoker: decide RLS): una página de filas más total, contadores por estado, indicadores y resumen SUR de lo que cumple los filtros (texto sin tildes ni mayúsculas, circuito, SUR, estado o en_curso). Un confidencial sale con su código y sin DNI y no se encuentra por su nombre ni su DNI. Con p_sin_autorizar, solo los pedidos con algún ítem sin autorizar (vencido, no_esta, sin_formulario o formulario_anterior), y cada fila trae items_controlados e items_sin_autorizar. Límite 1 a 500; códigos: datos_invalidos.';

-- La firma de 7 parámetros (con valores por defecto) queda como envoltorio: sin filtro.
create or replace function public.cob_bandeja_pedidos(
  p_texto text default '',
  p_estado text default '',
  p_circuito text default '',
  p_sur text default '',
  p_limite integer default 50,
  p_desde integer default 0,
  p_con_resumen boolean default true
) returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.cob_bandeja_pedidos(p_texto, p_estado, p_circuito, p_sur, p_limite, p_desde, p_con_resumen, false);
$$;
revoke execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) to authenticated;
comment on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) is
  'Bandeja de pedidos sin el filtro de medicación sin autorizar: llama a la de 8 parámetros con falso. Solo lectura, security invoker.';
