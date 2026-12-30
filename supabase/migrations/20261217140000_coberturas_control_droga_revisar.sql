-- =====================================================================
-- Coberturas especiales: sin falsos "Autorizada" en el control de droga
-- contra el formulario autorizado (17/12/2026).
--
-- Principio: nunca decir "autorizada" si hay algo en el texto que no se
-- explica (el genérico completo, una concentración compatible, sin formas
-- ni vías contradictorias, sin paréntesis ni palabras desconocidas, y sin
-- contradicción entre la droga elegida del vademécum y lo escrito).
--
-- Cambios sobre 20261217120000_coberturas_control_droga:
--   - Estado nuevo `a_revisar` (cuenta como sin autorizar en el resumen,
--     la marca, el filtro y el Excel; nunca bloquea) y columna opcional
--     `control_motivo` ('droga_y_texto' cuando vademécum y descripción
--     se contradicen).
--   - Números sueltos tras el nombre se comparan con la concentración del
--     formulario ("Atorvastatina 40" contra 20 mg -> otra_presentacion).
--   - Unidades equivalentes: g <-> mg <-> mcg (1 g = 1000 mg, 0,1 mg =
--     100 mcg), µg/mcgs/mgr, u/ml y U100/U200/U300, decimales ".5"/"12.50".
--   - Lista cerrada de sales y adjetivos (clorhidrato, potásico/a, sódico/a,
--     cálcico/a, maleato, besilato, sulfato, "de", etc.), dosis pegadas
--     ("Metformina850") y posología conocida ("cada 12 hs", "por 3 meses").
--   - Paréntesis: si lo de adentro no es presentación/concentración conocida
--     ni figura en el formulario -> a_revisar (también si el genérico va
--     adentro, ej. "Glucophage (metformina) 850").
--   - Dos drogas en un renglón, texto extra desconocido o forma/vía/talle
--     contradictorio -> a_revisar (o no_esta si ninguna droga coincide).
--   - Con droga del vademécum elegida y descripción escrita, se controlan
--     las dos; si se contradicen -> a_revisar con motivo 'droga_y_texto'.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Estado nuevo a_revisar y motivo opcional en cob_pedido_items
-- ---------------------------------------------------------------------
alter table public.cob_pedido_items
  add column control_motivo text,
  drop constraint cob_pedido_items_control_estado_valido,
  drop constraint cob_pedido_items_control_coherente,
  add constraint cob_pedido_items_control_estado_valido check (
    control_estado is null
    or control_estado in ('autorizada', 'otra_presentacion', 'a_revisar', 'vencido', 'no_esta', 'sin_formulario', 'formulario_anterior')),
  add constraint cob_pedido_items_control_motivo_valido check (
    control_motivo is null or control_motivo in ('droga_y_texto')),
  add constraint cob_pedido_items_control_coherente check (
    case
      when control_estado is null then num_nonnulls(control_solicitud_id, control_medicamento_id, control_en_pendiente, control_motivo) = 0
      when control_estado in ('autorizada', 'otra_presentacion', 'vencido') then num_nulls(control_solicitud_id, control_medicamento_id, control_en_pendiente) = 0 and control_motivo is null
      when control_estado = 'a_revisar' then control_solicitud_id is not null and control_en_pendiente is not null
      when control_estado = 'no_esta' then control_solicitud_id is not null and control_medicamento_id is null and control_en_pendiente is not null and control_motivo is null
      else control_solicitud_id is null and control_medicamento_id is null and control_en_pendiente is not null and control_motivo is null
    end);

drop index if exists public.cob_pedido_items_sin_autorizar_idx;
create index cob_pedido_items_sin_autorizar_idx on public.cob_pedido_items (pedido_id)
  where control_estado in ('a_revisar', 'vencido', 'no_esta', 'sin_formulario', 'formulario_anterior');

comment on column public.cob_pedido_items.control_motivo is
  'Motivo puntual de a_revisar (droga_y_texto: la droga elegida del vademécum y la descripción escrita no coinciden). Null en el resto.';

-- ---------------------------------------------------------------------
-- 2) Helpers puros de normalización y análisis de texto
-- ---------------------------------------------------------------------

-- Normaliza el texto antes de extraer drogas, dosis, formas y tokens:
-- minúsculas sin tildes, µ/μ -> u, decimales ".5" -> "0.5", dosis pegadas
-- ("Metformina850" -> "metformina 850"), "u300" -> "300 ui", "frasco ampolla" -> "fa".
create or replace function private.cob_control_preparar(p_texto text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text;
begin
  v := private.cob_clave(p_texto);
  v := translate(v, 'µμ', 'uu');
  v := regexp_replace(v, '(^|[^0-9])[.,]([0-9]+)', '\10.\2', 'g');
  -- Dosis pegada a un nombre de al menos 3 letras (no parte "b12" ni "d3").
  v := regexp_replace(v, '([a-z]{3,})-?([0-9])', '\1 \2', 'g');
  -- Insulinas U100 / U200 / U300.
  v := regexp_replace(v, '(^|[^a-z0-9])u(100|200|300)(?![a-z0-9])', '\1\2 ui', 'g');
  -- "frasco ampolla" es un vial, no una ampolla común.
  v := regexp_replace(v, '(^|[^a-z0-9])(?:frascos?|fco\.?)\s+ampollas?(?![a-z0-9])', '\1fa', 'g');
  return btrim(regexp_replace(v, '\s+', ' ', 'g'));
end;
$$;
revoke execute on function private.cob_control_preparar(text) from public, anon, authenticated;
comment on function private.cob_control_preparar(text) is
  'Normaliza un texto de medicación (tildes, microgramos, decimales sin cero, dosis pegadas, U100/U300 y frasco ampolla) antes de compararlo.';

-- Número limpio sin ceros sobrantes a la derecha (12.50 -> 12.5, 1000.000 -> 1000).
create or replace function private.cob_control_numero_limpio(p_num numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(regexp_replace(p_num::text, '(\.[0-9]*?)0+$', '\1'), '\.$', '');
$$;
revoke execute on function private.cob_control_numero_limpio(numeric) from public, anon, authenticated;
comment on function private.cob_control_numero_limpio(numeric) is
  'Formatea un número de dosis sin ceros finales innecesarios (12.50 -> 12.5, 1000.0 -> 1000).';

-- Las drogas que nombra un texto (genérico completo sin sales/adjetivos de la lista
-- cerrada, sin dosis ni presentación ni paréntesis), ordenadas.
create or replace function private.cob_droga_claves(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_cortes constant text[] := array[
    'x', 'y', 'e', 'mg', 'mgs', 'mgr', 'mgrs', 'mcg', 'mcgs', 'ug', 'ugs', 'g', 'gr', 'grs', 'gramo', 'gramos',
    'ml', 'cc', 'ui', 'iu', 'u', '%',
    'comp', 'compr', 'comprimido', 'comprimidos', 'rec', 'recub', 'recubierto', 'recubiertos',
    'ran', 'ranurado', 'ranurados', 'masticable', 'masticables', 'dispersable', 'dispersables',
    'sublingual', 'sublinguales', 'efervescente', 'efervescentes', 'gastrorresistente', 'gastrorresistentes',
    'enterico', 'entericos', 'lp', 'xr', 'er', 'sr', 'cr', 'retard', 'prolongada', 'liberacion', 'modificada',
    'tab', 'tabs', 'tableta', 'tabletas', 'caps', 'cap', 'capsula', 'capsulas', 'blanda', 'blandas', 'dura', 'duras',
    'gragea', 'grageas', 'pildora', 'pildoras', 'polvo', 'granulado', 'sobre', 'sobres', 'sachet', 'sachets',
    'amp', 'ampolla', 'ampollas', 'jbe', 'jarabe', 'sol', 'solucion', 'oral', 'gotas', 'gts', 'elixir', 'emulsion',
    'bebible', 'bebibles', 'iny', 'inyectable', 'inyectables', 'vial', 'viales', 'fco', 'frasco', 'frascos', 'fa',
    'jeringa', 'jeringas', 'prellenada', 'prellenadas', 'precargada', 'precargadas',
    'lapicera', 'lapiceras', 'pen', 'pluma', 'plumas', 'cartucho', 'cartuchos', 'autoinyector', 'liofilizado',
    'iv', 'ev', 'im', 'sc', 'vo', 'sl', 'subcutanea', 'subcutaneo', 'intravenosa', 'intravenoso', 'intramuscular',
    'infusion', 'endovenosa', 'endovenoso',
    'parche', 'parches', 'transdermico', 'transdermica', 'crema', 'unguento', 'pomada', 'gel', 'locion', 'espuma',
    'topico', 'topica', 'spray', 'aerosol', 'inh', 'inhalador', 'inhalacion', 'inhalatorio', 'nebulizar', 'nebulizacion',
    'puff', 'puffs', 'disparos', 'dosis', 'nasal', 'susp', 'suspension', 'supositorio', 'supositorios',
    'ovulo', 'ovulos', 'enema', 'colirio', 'oftalmico', 'oftalmica', 'gotero',
    'unidad', 'unidades', 'un', 'ud', 'uds', 'env', 'envase', 'envases', 'caja', 'cajas', 'blister', 'blisters',
    'estuche', 'tubo', 'pomo', 'bolsa', 'bolsas', 'paquete', 'paquetes', 'pack',
    'cada', 'por', 'durante', 'hs', 'hr', 'hrs', 'h', 'hora', 'horas', 'dia', 'dias', 'diario', 'diaria',
    'diarios', 'diarias', 'semana', 'semanas', 'semanal', 'mes', 'meses', 'mensual', 'mensuales', 'ano', 'anos',
    'vez', 'veces', 'toma', 'tomas', 'segun', 'indicacion', 'medica', 'cronico', 'cronica', 'continuo', 'continua',
    'biosimilar', 'talle'];
  -- Lista cerrada de sales y conectores que no cambian el principio activo.
  c_sales constant text[] := array[
    'de', 'del', 'clorhidrato', 'hcl', 'potasico', 'potasica', 'sodico', 'sodica',
    'calcico', 'calcica', 'magnesico', 'magnesica', 'maleato', 'besilato', 'mesilato',
    'tosilato', 'fumarato', 'tartrato', 'succinato', 'citrato', 'fosfato', 'sulfato',
    'acetato', 'bromuro', 'gluconato', 'lactato', 'oxalato', 'pamoato', 'propionato',
    'dipropionato', 'furoato', 'monohidrato', 'dihidrato', 'trihidrato', 'anhidro', 'anhidra', 'hemihidrato'];
  v_texto text;
  v_segmento text;
  v_token text;
  v_palabras text[];
  v_limpias text[];
  v_nombre text;
  v_nombres text[] := '{}';
begin
  v_texto := private.cob_control_preparar(p_texto);
  v_texto := regexp_replace(v_texto, '\([^()]*\)', ' ', 'g');
  v_texto := translate(v_texto, '()', '  ');
  -- "A/B" entre letras es una combinación; "//" no es combinación.
  v_texto := regexp_replace(v_texto, '([a-z])\s*/\s*(?=[a-z])', '\1 + ', 'g');
  foreach v_segmento in array string_to_array(v_texto, '+') loop
    v_palabras := '{}';
    foreach v_token in array regexp_split_to_array(btrim(v_segmento), '[\s,;:]+') loop
      v_token := regexp_replace(v_token, '^[.\-]+|[.\-]+$', '', 'g');
      continue when v_token = '';
      -- "Omega 3", "Omega 6", "Omega 9": el número forma parte del nombre.
      if cardinality(v_palabras) = 1 and v_palabras[1] = 'omega' and v_token in ('3', '6', '9') then
        v_palabras := v_palabras || v_token;
        continue;
      end if;
      exit when v_token ~ '^[0-9]' or v_token ~ '^x[0-9]' or v_token ~ '^/' or v_token = any (c_cortes);
      v_palabras := v_palabras || v_token;
    end loop;
    if cardinality(v_palabras) > 0 then
      select coalesce(array_agg(w order by i), '{}') into v_limpias
        from unnest(v_palabras) with ordinality as t(w, i)
       where not (w = any (c_sales));
      if cardinality(v_limpias) = 0 then
        v_limpias := v_palabras;
      end if;
      v_nombre := array_to_string(v_limpias, ' ');
      if v_nombre <> '' then
        v_nombres := v_nombres || v_nombre;
      end if;
    end if;
  end loop;
  return coalesce((select array_agg(distinct n order by n) from unnest(v_nombres) n), '{}');
end;
$$;
revoke execute on function private.cob_droga_claves(text) from public, anon, authenticated;
comment on function private.cob_droga_claves(text) is
  'Las drogas (nombre completo sin tildes, sin sales de la lista cerrada, dosis, presentación ni paréntesis) que nombra un texto, ordenadas.';

-- Concentraciones explícitas normalizadas a unidad canónica (masa en mg: 1 g = 1000 mg,
-- 100 mcg = 0.1 mg; UI/IU/u/ml en ui; ml/cc en ml; %).
create or replace function private.cob_droga_concentraciones(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto text;
  v_m text[];
  v_numero text;
  v_val numeric;
  v_unidad text;
  v_salida text[] := '{}';
begin
  v_texto := private.cob_control_preparar(p_texto);
  -- "x 3 ml" y "x 30 g" son el tamaño del envase, no la concentración.
  v_texto := regexp_replace(v_texto, '(^|\s)x\s*\d+(?:[.,]\d+)?\s*(?:ml|cc|grs?|g)(?![a-z0-9])', ' ', 'g');
  for v_m in
    select m from regexp_matches(
      v_texto,
      '(\d+(?:[.,]\d+)?(?:/\d+(?:[.,]\d+)?)*)\s*(mg|mgs|mgr|mgrs|mcg|mcgs|ug|ugs|gr|grs|g|gramo|gramos|ml|cc|ui/ml|iu/ml|u/ml|ui|iu|%)(?![a-z0-9])', 'g') as m
  loop
    v_unidad := case
      when v_m[2] in ('g', 'gr', 'grs', 'gramo', 'gramos') then 'g_a_mg'
      when v_m[2] in ('mg', 'mgs', 'mgr', 'mgrs') then 'mg'
      when v_m[2] in ('mcg', 'mcgs', 'ug', 'ugs') then 'mcg_a_mg'
      when v_m[2] in ('ui', 'iu', 'ui/ml', 'iu/ml', 'u/ml') then 'ui'
      when v_m[2] in ('ml', 'cc') then 'ml'
      else v_m[2]
    end;
    for v_numero in select regexp_split_to_table(replace(v_m[1], ',', '.'), '/') loop
      v_val := v_numero::numeric;
      if v_unidad = 'g_a_mg' then
        v_salida := v_salida || (private.cob_control_numero_limpio(v_val * 1000) || ' mg');
      elsif v_unidad = 'mcg_a_mg' then
        v_salida := v_salida || (private.cob_control_numero_limpio(v_val / 1000) || ' mg');
      else
        v_salida := v_salida || (private.cob_control_numero_limpio(v_val) || ' ' || v_unidad);
      end if;
    end loop;
  end loop;
  return coalesce((select array_agg(distinct c order by c) from unnest(v_salida) c), '{}');
end;
$$;
revoke execute on function private.cob_droga_concentraciones(text) from public, anon, authenticated;
comment on function private.cob_droga_concentraciones(text) is
  'Concentraciones explícitas normalizadas (masa en mg con 1 g = 1000 mg y 100 mcg = 0.1 mg; ui; ml; %) ordenadas. La cantidad por caja no cuenta.';

-- Magnitudes numéricas de las concentraciones explícitas (tanto en su unidad original
-- como en mg si es masa) para comparar contra números sueltos sin unidad ("Levotiroxina 100" vs "100 mcg").
create or replace function private.cob_droga_magnitudes(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto text;
  v_m text[];
  v_numero text;
  v_val numeric;
  v_salida text[] := '{}';
begin
  v_texto := private.cob_control_preparar(p_texto);
  v_texto := regexp_replace(v_texto, '(^|\s)x\s*\d+(?:[.,]\d+)?\s*(?:ml|cc|grs?|g)(?![a-z0-9])', ' ', 'g');
  for v_m in
    select m from regexp_matches(
      v_texto,
      '(\d+(?:[.,]\d+)?(?:/\d+(?:[.,]\d+)?)*)\s*(mg|mgs|mgr|mgrs|mcg|mcgs|ug|ugs|gr|grs|g|gramo|gramos|ml|cc|ui/ml|iu/ml|u/ml|ui|iu|%)(?![a-z0-9])', 'g') as m
  loop
    for v_numero in select regexp_split_to_table(replace(v_m[1], ',', '.'), '/') loop
      v_val := v_numero::numeric;
      v_salida := v_salida || private.cob_control_numero_limpio(v_val);
      if v_m[2] in ('g', 'gr', 'grs', 'gramo', 'gramos') then
        v_salida := v_salida || private.cob_control_numero_limpio(v_val * 1000);
      elsif v_m[2] in ('mcg', 'mcgs', 'ug', 'ugs') then
        v_salida := v_salida || private.cob_control_numero_limpio(v_val / 1000);
      elsif v_m[2] in ('mg', 'mgs', 'mgr', 'mgrs') then
        v_salida := v_salida || private.cob_control_numero_limpio(v_val * 1000);
        if v_val >= 1000 then
          v_salida := v_salida || private.cob_control_numero_limpio(v_val / 1000);
        end if;
      end if;
    end loop;
  end loop;
  return coalesce((select array_agg(distinct c order by c) from unnest(v_salida) c), '{}');
end;
$$;
revoke execute on function private.cob_droga_magnitudes(text) from public, anon, authenticated;
comment on function private.cob_droga_magnitudes(text) is
  'Números de concentración de un texto (en su unidad original y equivalentes de masa) para comparar contra dosis escritas sin unidad.';

-- Números sueltos sin unidad (excluyendo cantidades por caja, posología y "Omega 3/6/9").
create or replace function private.cob_droga_numeros_sueltos(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto text;
  v_m text[];
  v_numero text;
  v_salida text[] := '{}';
begin
  v_texto := private.cob_control_preparar(p_texto);
  -- "Omega 3/6/9" es parte del nombre, no una dosis.
  v_texto := regexp_replace(v_texto, '(^|[^a-z0-9])omega\s+[369](?![a-z0-9])', '\1omega', 'g');
  -- Sacar concentraciones ya reconocidas con unidad (con separador '|' para no pegar tokens vecinos).
  v_texto := regexp_replace(
    v_texto,
    '\d+(?:[.,]\d+)?(?:/\d+(?:[.,]\d+)?)*\s*(?:mg|mgs|mgr|mgrs|mcg|mcgs|ug|ugs|gr|grs|g|gramo|gramos|ml|cc|ui/ml|iu/ml|u/ml|ui|iu|%)(?![a-z0-9])',
    ' | ', 'g');
  -- Sacar cantidades por caja ("x 30", "x30 comp") y posología ("cada 12 hs", "por 3 meses", "30 comp").
  v_texto := regexp_replace(v_texto, '(^|[^a-z0-9])x\s*\d+(?:[.,]\d+)?(?![a-z0-9])', '\1| ', 'g');
  v_texto := regexp_replace(
    v_texto,
    '(^|[^a-z0-9])(?:cada|por|durante)\s+\d+(?:[.,]\d+)?\s*(?:hs|hrs?|h|horas?|dias?|semanas?|mes|meses|anos?|veces?|tomas?)(?![a-z0-9])',
    '\1| ', 'g');
  v_texto := regexp_replace(
    v_texto,
    '(^|[^a-z0-9])\d+(?:[.,]\d+)?\s*(?:comp|compr|comprimidos?|tabs?|tabletas?|caps?|capsulas?|grageas?|pildoras?|amp|ampollas?|viales?|fco|frascos?|fa|sobres?|sachets?|lapiceras?|pen|plumas?|cartuchos?|parches?|un|ud|uds|u|unidades?|env|envases?|cajas?|blisters?|dosis|puffs?|disparos?|hs|hrs?|h|horas?|dias?|semanas?|mes|meses|anos?|vez|veces|tomas?)(?![a-z0-9])',
    '\1| ', 'g');
  for v_m in
    select m from regexp_matches(v_texto, '(?:^|[^a-z0-9])(\d+(?:[.,]\d+)?(?:/\d+(?:[.,]\d+)?)*)(?![a-z0-9])', 'g') as m
  loop
    for v_numero in select regexp_split_to_table(replace(v_m[1], ',', '.'), '/') loop
      v_salida := v_salida || private.cob_control_numero_limpio(v_numero::numeric);
    end loop;
  end loop;
  return coalesce((select array_agg(distinct c order by c) from unnest(v_salida) c), '{}');
end;
$$;
revoke execute on function private.cob_droga_numeros_sueltos(text) from public, anon, authenticated;
comment on function private.cob_droga_numeros_sueltos(text) is
  'Números sueltos sin unidad (posible concentración, sin contar envases ni posología) de un texto de medicación.';

-- Familias de forma farmacéutica, vías de administración y talle (para detectar contradicciones).
create or replace function private.cob_droga_formas(p_texto text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto text := private.cob_control_preparar(p_texto);
  v_token text;
  v_formas text[] := '{}';
  v_vias text[] := '{}';
  v_talle text;
  v_m text[];
begin
  -- Detectar "talle XG" / "talle G" / "talle mediano" en pañales e insumos.
  v_m := regexp_match(v_texto, '(?:^|[^a-z0-9])talle\s+(extra\s+grande|xxxg|xxg|xg|xxl|xl|xs|grande|mediano|chico|p|m|g|l|s)(?![a-z0-9])');
  if v_m is not null then
    v_talle := regexp_replace(v_m[1], '\s+', ' ', 'g');
  end if;

  foreach v_token in array regexp_split_to_array(translate(v_texto, '()[]', '    '), '[\s,;:+/]+') loop
    v_token := regexp_replace(v_token, '^[.\-]+|[.\-]+$', '', 'g');
    continue when v_token = '';
    if v_token in ('comp', 'compr', 'comprimido', 'comprimidos', 'tab', 'tabs', 'tableta', 'tabletas', 'gragea', 'grageas', 'pildora', 'pildoras') then
      v_formas := array_append(v_formas, 'comprimido');
    elsif v_token in ('cap', 'caps', 'capsula', 'capsulas') then
      v_formas := array_append(v_formas, 'capsula');
    elsif v_token in ('jbe', 'jarabe', 'elixir', 'susp', 'suspension', 'bebible', 'bebibles') then
      v_formas := array_append(v_formas, 'jarabe');
    elsif v_token in ('gotas', 'gts') then
      v_formas := array_append(v_formas, 'gotas');
    elsif v_token in ('sobre', 'sobres', 'sachet', 'sachets', 'polvo', 'granulado') then
      v_formas := array_append(v_formas, 'sobre');
    elsif v_token in ('lapicera', 'lapiceras', 'pen', 'pluma', 'plumas', 'autoinyector') then
      v_formas := array_append(v_formas, 'lapicera');
    elsif v_token in ('cartucho', 'cartuchos') then
      v_formas := array_append(v_formas, 'cartucho');
    elsif v_token in ('vial', 'viales', 'fa') then
      v_formas := array_append(v_formas, 'vial');
    elsif v_token in ('amp', 'ampolla', 'ampollas') then
      v_formas := array_append(v_formas, 'ampolla');
    elsif v_token in ('jeringa', 'jeringas', 'prellenada', 'prellenadas', 'precargada', 'precargadas') then
      v_formas := array_append(v_formas, 'jeringa');
    elsif v_token in ('spray', 'aerosol', 'inh', 'inhalador', 'inhalacion', 'inhalatorio', 'nebulizar', 'nebulizacion') then
      v_formas := array_append(v_formas, 'inhalador');
    elsif v_token in ('colirio', 'oftalmico', 'oftalmica') then
      v_formas := array_append(v_formas, 'colirio');
    elsif v_token in ('crema', 'unguento', 'pomada', 'gel', 'locion', 'espuma') then
      v_formas := array_append(v_formas, 'topico');
    elsif v_token in ('parche', 'parches', 'transdermico', 'transdermica') then
      v_formas := array_append(v_formas, 'parche');
    elsif v_token in ('supositorio', 'supositorios', 'enema') then
      v_formas := array_append(v_formas, 'supositorio');
    elsif v_token in ('ovulo', 'ovulos') then
      v_formas := array_append(v_formas, 'ovulo');
    end if;

    if v_token in ('iv', 'ev', 'intravenosa', 'intravenoso', 'endovenosa', 'endovenoso') then
      v_vias := array_append(v_vias, 'iv');
    elsif v_token in ('sc', 'subcutanea', 'subcutaneo') then
      v_vias := array_append(v_vias, 'sc');
    elsif v_token in ('im', 'intramuscular') then
      v_vias := array_append(v_vias, 'im');
    elsif v_token in ('oral', 'vo') then
      v_vias := array_append(v_vias, 'oral');
    end if;
  end loop;

  return jsonb_build_object(
    'formas', coalesce((select jsonb_agg(distinct f order by f) from unnest(v_formas) f), '[]'::jsonb),
    'vias', coalesce((select jsonb_agg(distinct v order by v) from unnest(v_vias) v), '[]'::jsonb),
    'talle', v_talle);
end;
$$;
revoke execute on function private.cob_droga_formas(text) from public, anon, authenticated;
comment on function private.cob_droga_formas(text) is
  'Extrae familias de forma farmacéutica, vía y talle de un texto para detectar contradicciones (jarabe vs comprimidos, vial vs lapicera, etc.).';

-- ¿Un token (ya normalizado) pertenece al vocabulario conocido de unidades, presentaciones,
-- posología, sales o talles? Usado para no decir "autorizada" si sobra algo desconocido.
create or replace function private.cob_control_token_conocido(p_token text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    p_token ~ '^[0-9]+(?:[.,][0-9]+)?(?:mg|mgs|mgr|mgrs|mcg|mcgs|ug|ugs|gr|grs|g|gramo|gramos|ml|cc|ui|iu|u|%)?$'
    or p_token ~ '^x[0-9]+(?:[.,][0-9]+)?$'
    or p_token = any (array[
      'x', 'mg', 'mgs', 'mgr', 'mgrs', 'mcg', 'mcgs', 'ug', 'ugs', 'g', 'gr', 'grs', 'gramo', 'gramos',
      'ml', 'cc', 'ui', 'iu', 'u', '%', 'litro', 'litros',
      'comp', 'compr', 'comprimido', 'comprimidos', 'rec', 'recub', 'recubierto', 'recubiertos',
      'ran', 'ranurado', 'ranurados', 'masticable', 'masticables', 'dispersable', 'dispersables',
      'sublingual', 'sublinguales', 'efervescente', 'efervescentes', 'gastrorresistente', 'gastrorresistentes',
      'enterico', 'entericos', 'lp', 'xr', 'er', 'sr', 'cr', 'retard', 'prolongada', 'liberacion', 'modificada',
      'tab', 'tabs', 'tableta', 'tabletas', 'caps', 'cap', 'capsula', 'capsulas', 'blanda', 'blandas', 'dura', 'duras',
      'gragea', 'grageas', 'pildora', 'pildoras', 'polvo', 'granulado', 'sobre', 'sobres', 'sachet', 'sachets',
      'amp', 'ampolla', 'ampollas', 'jbe', 'jarabe', 'sol', 'solucion', 'oral', 'gotas', 'gts', 'elixir', 'emulsion',
      'bebible', 'bebibles', 'iny', 'inyectable', 'inyectables', 'vial', 'viales', 'fco', 'frasco', 'frascos', 'fa',
      'jeringa', 'jeringas', 'prellenada', 'prellenadas', 'precargada', 'precargadas',
      'lapicera', 'lapiceras', 'pen', 'pluma', 'plumas', 'cartucho', 'cartuchos', 'autoinyector', 'liofilizado',
      'iv', 'ev', 'im', 'sc', 'vo', 'sl', 'subcutanea', 'subcutaneo', 'intravenosa', 'intravenoso', 'intramuscular',
      'infusion', 'endovenosa', 'endovenoso',
      'parche', 'parches', 'transdermico', 'transdermica', 'crema', 'unguento', 'pomada', 'gel', 'locion', 'espuma',
      'topico', 'topica', 'spray', 'aerosol', 'inh', 'inhalador', 'inhalacion', 'inhalatorio', 'nebulizar', 'nebulizacion',
      'puff', 'puffs', 'disparos', 'dosis', 'nasal', 'susp', 'suspension', 'supositorio', 'supositorios',
      'ovulo', 'ovulos', 'enema', 'colirio', 'oftalmico', 'oftalmica', 'gotero',
      'unidad', 'unidades', 'un', 'ud', 'uds', 'env', 'envase', 'envases', 'caja', 'cajas', 'blister', 'blisters',
      'estuche', 'tubo', 'pomo', 'bolsa', 'bolsas', 'paquete', 'paquetes', 'pack', 'tira', 'tiras',
      'cada', 'por', 'durante', 'con', 'en', 'hs', 'hr', 'hrs', 'h', 'hora', 'horas', 'dia', 'dias',
      'diario', 'diaria', 'diarios', 'diarias', 'semana', 'semanas', 'semanal', 'mes', 'meses', 'mensual', 'mensuales',
      'ano', 'anos', 'vez', 'veces', 'al', 'a', 'la', 'el', 'los', 'las', 'noche', 'manana', 'tarde',
      'toma', 'tomas', 'segun', 'indicacion', 'medica', 'cronico', 'cronica', 'continuo', 'continua',
      'biosimilar',
      -- Sales y conectores cerrados
      'de', 'del', 'clorhidrato', 'hcl', 'potasico', 'potasica', 'sodico', 'sodica',
      'calcico', 'calcica', 'magnesico', 'magnesica', 'maleato', 'besilato', 'mesilato',
      'tosilato', 'fumarato', 'tartrato', 'succinato', 'citrato', 'fosfato', 'sulfato',
      'acetato', 'bromuro', 'gluconato', 'lactato', 'oxalato', 'pamoato', 'propionato',
      'dipropionato', 'furoato', 'monohidrato', 'dihidrato', 'trihidrato', 'anhidro', 'anhidra', 'hemihidrato',
      -- Talles (comparados aparte en cob_droga_formas)
      'talle', 'xxxg', 'xxg', 'xg', 'xxl', 'xl', 'xs', 'extra', 'grande', 'mediano', 'chico', 'p', 'm', 'l', 's',
      'adulto', 'adultos', 'pediatrico', 'pediatricos', 'juvenil']);
$$;
revoke execute on function private.cob_control_token_conocido(text) from public, anon, authenticated;
comment on function private.cob_control_token_conocido(text) is
  'Vocabulario cerrado de unidades, presentaciones, vías, envases, posología, sales y talles reconocidos por el control de droga.';

-- ---------------------------------------------------------------------
-- 3) Comparación principal: igual | otra_presentacion | a_revisar | distinta
-- ---------------------------------------------------------------------
create or replace function private.cob_control_comparar(p_texto text, p_nombre text, p_presentacion text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- Raíces genéricas de familia y calificadores farmacológicos que cambian el principio activo
  -- (nunca se toman como marca: "Insulina" nunca es "Insulina glargina").
  c_familias constant text[] := array[
    'insulina', 'acido', 'vitamina', 'omega', 'factor', 'vacuna', 'suero',
    'cloruro', 'sulfato', 'gluconato', 'acetato', 'hidroxido', 'carbonato', 'bicarbonato'];
  c_calificadores constant text[] := array[
    'glargina', 'detemir', 'degludec', 'lispro', 'aspart', 'glulisina', 'nph',
    'corriente', 'regular', 'rapida', 'ultrarrapida', 'lenta', 'intermedia', 'humana',
    'arginina', 'clavulanico', 'folico', 'valproico', 'salicilico', 'acetilsalicilico',
    'ursodesoxicolico', 'alendronico', 'ibandronico', 'zoledronico', 'micofenolico',
    'tranexamico', 'ascorbico', 'hialuronico', 'ciproterona', 'drospirenona', 'levonorgestrel',
    'gestodeno', 'desogestrel', 'etinilestradiol', 'valerato', 'enantato', 'undecanoato',
    'palmitato', 'decanoato', 'acetonida', 'hexacetonida', 'acido'];
  v_item text := private.cob_control_preparar(p_texto);
  v_form_todo text := private.cob_control_preparar(coalesce(p_nombre, '') || ' ' || coalesce(p_presentacion, ''));
  v_claves_form text[] := private.cob_droga_claves(p_nombre);
  v_sin_parens text;
  v_claves_item text[];
  v_duda boolean := false;
  v_match_tipo text := 'ninguno';
  v_m text[];
  v_adentro text;
  v_tok text;
  v_paren_explicado boolean;
  v_parens_duda text[] := '{}';
  v_ci text;
  v_cf text;
  v_extra text;
  v_clausulas text[];
  v_clausula text;
  v_palabras_form text[];
  v_seg text;
  v_en_post boolean;
  v_conc_item text[];
  v_conc_form text[];
  v_sueltos_item text[];
  v_sueltos_form text[];
  v_mag_form text[];
  v_mag_item text[];
  v_num text;
  v_otra_pres boolean := false;
  v_formas_item jsonb;
  v_formas_form jsonb;
  v_fi text[];
  v_ff text[];
  v_vi text[];
  v_vf text[];
  v_ti text;
  v_tf text;
begin
  if v_item = '' or cardinality(v_claves_form) = 0 then
    return 'distinta';
  end if;

  -- 1) Paréntesis: solo se aceptan sin dudar si contienen únicamente presentación/concentración
  --    conocida o si aparecen tal cual en el formulario.
  if length(replace(v_item, '(', '')) <> length(replace(v_item, ')', ''))
     or v_item ~ '\([^()]*\(' then
    v_duda := true;
  end if;
  for v_m in select m from regexp_matches(v_item, '\(([^()]*)\)', 'g') as m loop
    v_adentro := btrim(v_m[1]);
    continue when v_adentro = '';
    v_paren_explicado := true;
    foreach v_tok in array regexp_split_to_array(v_adentro, '[\s,;:+/]+') loop
      v_tok := regexp_replace(v_tok, '^[.\-]+|[.\-]+$', '', 'g');
      continue when v_tok = '';
      if not private.cob_control_token_conocido(v_tok) then
        v_paren_explicado := false;
        exit;
      end if;
    end loop;
    if not v_paren_explicado then
      v_parens_duda := array_append(v_parens_duda, v_adentro);
      -- Si lo del paréntesis figura como texto completo en el formulario, no marca duda por sí solo.
      if position(' ' || v_adentro || ' ' in ' ' || translate(v_form_todo, '(),.;:', '      ') || ' ') = 0 then
        v_duda := true;
      end if;
    end if;
  end loop;

  -- 2) Comparación de nombre(s) de droga fuera de paréntesis.
  v_sin_parens := btrim(regexp_replace(translate(regexp_replace(v_item, '\([^()]*\)', ' ', 'g'), '()', '  '), '\s+', ' ', 'g'));
  v_claves_item := private.cob_droga_claves(v_sin_parens);

  if cardinality(v_claves_item) > 0 and v_claves_item = v_claves_form then
    v_match_tipo := 'exacto';
  elsif cardinality(v_claves_item) = 1 and cardinality(v_claves_form) = 1 then
    -- Genérico completo seguido de posible marca ("Insulina glargina Lantus" -> a_revisar).
    v_ci := v_claves_item[1];
    v_cf := v_claves_form[1];
    if v_ci like v_cf || ' %' and not (v_cf = any (c_familias)) then
      v_extra := btrim(substring(v_ci from length(v_cf) + 2));
      if not exists (
        select 1 from unnest(regexp_split_to_array(v_extra, '\s+')) w
        where w = any (c_calificadores)
      ) then
        v_match_tipo := 'dudoso';
        v_duda := true;
      end if;
    end if;
  end if;

  -- 2c) Marca adelante con el genérico entre paréntesis ("Glucophage (metformina) 850" -> a_revisar).
  if v_match_tipo = 'ninguno' and cardinality(v_parens_duda) > 0 then
    foreach v_adentro in array v_parens_duda loop
      if private.cob_droga_claves(v_adentro) = v_claves_form then
        v_match_tipo := 'dudoso';
        v_duda := true;
        exit;
      end if;
    end loop;
  end if;

  -- 2d) Dos drogas en el mismo renglón separadas por ",", ";", "//", "y" o "e".
  if v_match_tipo = 'ninguno' and v_sin_parens ~ '(,|;|//|\s+[ye]\s+)' then
    v_clausulas := regexp_split_to_array(v_sin_parens, '(?:,|;|//|\s+[ye]\s+)');
    if cardinality(v_clausulas) >= 2 then
      foreach v_clausula in array v_clausulas loop
        v_clausula := btrim(v_clausula);
        continue when v_clausula = '';
        if private.cob_droga_claves(v_clausula) = v_claves_form then
          v_match_tipo := 'dudoso';
          v_duda := true;
          exit;
        end if;
      end loop;
    end if;
  end if;

  if v_match_tipo = 'ninguno' then
    return 'distinta';
  end if;

  -- 3) Todo el resto escrito fuera de paréntesis tiene que ser conocido; si sobra algo -> a_revisar.
  if not v_duda then
    if v_sin_parens ~ '(;|//|\s+[ye]\s+)' then
      v_duda := true;
    else
      select coalesce(array_agg(distinct w), '{}') into v_palabras_form
        from unnest(v_claves_form) c, unnest(regexp_split_to_array(c, '\s+')) w;
      -- Revisar segmento por segmento (separando combinaciones por "+" o "/" entre letras).
      foreach v_seg in array string_to_array(regexp_replace(v_sin_parens, '([a-z])\s*/\s*(?=[a-z])', '\1 + ', 'g'), '+') loop
        v_en_post := false;
        foreach v_tok in array regexp_split_to_array(btrim(v_seg), '[\s,:;/]+') loop
          v_tok := regexp_replace(v_tok, '^[.\-]+|[.\-]+$', '', 'g');
          continue when v_tok = '';
          if not v_en_post and v_tok = any (v_palabras_form) then
            continue;
          end if;
          if private.cob_control_token_conocido(v_tok) then
            -- Las sales pueden ir antes del genérico ("Clorhidrato de metformina");
            -- una dosis o presentación sí pasa a la fase posterior al nombre.
            if v_tok ~ '^[0-9]' or v_tok ~ '^x[0-9]' then
              v_en_post := true;
            end if;
            continue;
          end if;
          v_duda := true;
          exit;
        end loop;
        exit when v_duda;
      end loop;
    end if;
  end if;

  -- 4) Forma farmacéutica, vía de administración o talle contradictorios -> a_revisar.
  if not v_duda then
    v_formas_item := private.cob_droga_formas(v_item);
    v_formas_form := private.cob_droga_formas(v_form_todo);
    select coalesce(array_agg(x), '{}') into v_fi from jsonb_array_elements_text(v_formas_item -> 'formas') x;
    select coalesce(array_agg(x), '{}') into v_ff from jsonb_array_elements_text(v_formas_form -> 'formas') x;
    if cardinality(v_fi) > 0 and cardinality(v_ff) > 0 and not (v_fi && v_ff) then
      v_duda := true;
    end if;
    select coalesce(array_agg(x), '{}') into v_vi from jsonb_array_elements_text(v_formas_item -> 'vias') x;
    select coalesce(array_agg(x), '{}') into v_vf from jsonb_array_elements_text(v_formas_form -> 'vias') x;
    if not v_duda and cardinality(v_vi) > 0 and cardinality(v_vf) > 0 and not (v_vi && v_vf) then
      v_duda := true;
    end if;
    v_ti := v_formas_item ->> 'talle';
    v_tf := v_formas_form ->> 'talle';
    if not v_duda and v_ti is not null and v_tf is not null and v_ti <> v_tf then
      v_duda := true;
    end if;
  end if;

  -- 5) Concentraciones (explícitas con unidades equivalentes + números sueltos sin unidad).
  v_conc_item := private.cob_droga_concentraciones(v_item);
  v_conc_form := private.cob_droga_concentraciones(v_form_todo);
  v_sueltos_item := private.cob_droga_numeros_sueltos(v_item);
  v_sueltos_form := private.cob_droga_numeros_sueltos(v_form_todo);

  if cardinality(v_conc_item) > 0 and cardinality(v_sueltos_item) > 0 then
    v_duda := true;
  end if;

  if cardinality(v_conc_item) > 0 and cardinality(v_conc_form) > 0 then
    if v_conc_item <> v_conc_form then
      v_otra_pres := true;
    end if;
  elsif cardinality(v_conc_item) = 0 and cardinality(v_sueltos_item) > 0 and cardinality(v_conc_form) > 0 then
    v_mag_form := private.cob_droga_magnitudes(v_form_todo);
    if cardinality(v_sueltos_item) > cardinality(v_conc_form) then
      v_otra_pres := true;
    else
      foreach v_num in array v_sueltos_item loop
        if not (v_num = any (v_mag_form)) then
          v_otra_pres := true;
          exit;
        end if;
      end loop;
    end if;
  elsif cardinality(v_conc_item) > 0 and cardinality(v_conc_form) = 0 and cardinality(v_sueltos_form) > 0 then
    v_mag_item := private.cob_droga_magnitudes(v_item);
    if cardinality(v_sueltos_form) > cardinality(v_conc_item) then
      v_otra_pres := true;
    else
      foreach v_num in array v_sueltos_form loop
        if not (v_num = any (v_mag_item)) then
          v_otra_pres := true;
          exit;
        end if;
      end loop;
    end if;
  elsif cardinality(v_conc_item) = 0 and cardinality(v_conc_form) = 0
        and cardinality(v_sueltos_item) > 0 and cardinality(v_sueltos_form) > 0 then
    if v_sueltos_item <> v_sueltos_form then
      v_otra_pres := true;
    end if;
  end if;

  if v_duda then
    return 'a_revisar';
  end if;
  if v_otra_pres then
    return 'otra_presentacion';
  end if;
  return 'igual';
end;
$$;
revoke execute on function private.cob_control_comparar(text, text, text) from public, anon, authenticated;
comment on function private.cob_control_comparar(text, text, text) is
  'Compara el texto de un ítem con un medicamento del formulario: igual (todo lo escrito se explica), otra_presentacion, a_revisar (duda, paréntesis o forma contradictoria) o distinta.';

-- Prioridad al buscar el medicamento que mejor coincide: igual > otra_presentacion > a_revisar.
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
   order by (case c.r when 'igual' then 1 when 'otra_presentacion' then 2 else 3 end), m.orden
   limit 1;
$$;
revoke execute on function private.cob_control_buscar(bigint, text) from public, anon, authenticated;
comment on function private.cob_control_buscar(bigint, text) is
  'El medicamento de una solicitud de formulario que mejor coincide con el texto (igual > otra_presentacion > a_revisar), o ninguno.';

-- ---------------------------------------------------------------------
-- 4) Control de ítems: evalúa vademécum Y descripción si vienen los dos
-- ---------------------------------------------------------------------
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
  v_desc text;
  v_droga_nombre text;
  v_droga_pres text;
  v_droga_texto text;
  v_tiene_droga boolean;
  v_tiene_desc boolean;
  v_med_id bigint;
  v_med_nombre text;
  v_med_presentacion text;
  v_med_resultado text;
  v_d_med_id bigint;
  v_d_med_nombre text;
  v_d_med_pres text;
  v_d_res text;
  v_t_med_id bigint;
  v_t_med_nombre text;
  v_t_med_pres text;
  v_t_res text;
  v_estado text;
  v_motivo text;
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
    v_desc := btrim(coalesce(v_item ->> 'descripcion', ''));
    v_tiene_desc := v_desc <> '';
    v_tiene_droga := false;
    v_droga_nombre := null;
    v_droga_pres := null;
    v_droga_texto := null;

    if coalesce(jsonb_typeof(v_item -> 'droga_id'), 'null') = 'number' then
      select d.nombre, d.presentacion into v_droga_nombre, v_droga_pres
        from public.cob_drogas d where d.id = (v_item ->> 'droga_id')::bigint;
      if found then
        v_droga_texto := btrim(v_droga_nombre || ' ' || coalesce(v_droga_pres, ''));
        v_tiene_droga := v_droga_texto <> '';
      end if;
    end if;

    if not v_tiene_droga and not v_tiene_desc then
      v_salida := v_salida || jsonb_build_array(jsonb_build_object('estado', null));
      continue;
    end if;

    v_med_id := null;
    v_med_nombre := null;
    v_med_presentacion := null;
    v_med_resultado := null;
    v_motivo := null;

    if v_solicitud is null then
      v_estado := case when v_previo then 'formulario_anterior' else 'sin_formulario' end;
    elsif v_tiene_droga and v_tiene_desc then
      -- Con vademécum y descripción: se controlan los dos. Autorizada solo si ambos
      -- coinciden con el mismo medicamento y sin contradicción.
      v_d_med_id := null; v_d_med_nombre := null; v_d_med_pres := null; v_d_res := null;
      v_t_med_id := null; v_t_med_nombre := null; v_t_med_pres := null; v_t_res := null;
      select b.medicamento_id, b.nombre_generico, b.presentacion, b.resultado
        into v_d_med_id, v_d_med_nombre, v_d_med_pres, v_d_res
        from private.cob_control_buscar(v_solicitud, v_droga_texto) b;
      select b.medicamento_id, b.nombre_generico, b.presentacion, b.resultado
        into v_t_med_id, v_t_med_nombre, v_t_med_pres, v_t_res
        from private.cob_control_buscar(v_solicitud, v_desc) b;

      if v_d_med_id is not null and v_t_med_id is not null and v_d_med_id = v_t_med_id then
        v_med_id := v_d_med_id;
        v_med_nombre := v_d_med_nombre;
        v_med_presentacion := v_d_med_pres;
        if not v_vigente then
          v_estado := 'vencido';
        elsif v_d_res = 'igual' and v_t_res = 'igual' then
          v_estado := 'autorizada';
        elsif v_d_res = 'otra_presentacion' and v_t_res = 'otra_presentacion' then
          v_estado := 'otra_presentacion';
        elsif (v_d_res = 'igual' and v_t_res = 'otra_presentacion')
              or (v_d_res = 'otra_presentacion' and v_t_res = 'igual') then
          v_estado := 'a_revisar';
          v_motivo := 'droga_y_texto';
        else
          v_estado := 'a_revisar';
        end if;
      elsif v_d_med_id is not null or v_t_med_id is not null then
        v_med_id := coalesce(v_d_med_id, v_t_med_id);
        v_med_nombre := coalesce(v_d_med_nombre, v_t_med_nombre);
        v_med_presentacion := coalesce(v_d_med_pres, v_t_med_pres);
        v_estado := 'a_revisar';
        v_motivo := 'droga_y_texto';
      else
        -- Ninguno coincide con el formulario: si además se contradicen entre sí, avisar.
        if private.cob_control_comparar(v_desc, v_droga_nombre, coalesce(v_droga_pres, '')) = 'distinta' then
          v_estado := 'a_revisar';
          v_motivo := 'droga_y_texto';
        else
          v_estado := 'no_esta';
        end if;
      end if;
    else
      select b.medicamento_id, b.nombre_generico, b.presentacion, b.resultado
        into v_med_id, v_med_nombre, v_med_presentacion, v_med_resultado
        from private.cob_control_buscar(v_solicitud, case when v_tiene_droga then v_droga_texto else v_desc end) b;
      v_estado := case
        when v_med_id is null then 'no_esta'
        when not v_vigente then 'vencido'
        when v_med_resultado = 'igual' then 'autorizada'
        when v_med_resultado = 'otra_presentacion' then 'otra_presentacion'
        else 'a_revisar'
      end;
    end if;

    v_en_pendiente := v_pendiente is not null and (
      case
        when v_tiene_droga and v_tiene_desc then
          exists (select 1 from private.cob_control_buscar(v_pendiente, v_droga_texto))
          and exists (select 1 from private.cob_control_buscar(v_pendiente, v_desc))
        else
          exists (select 1 from private.cob_control_buscar(v_pendiente, case when v_tiene_droga then v_droga_texto else v_desc end))
      end);

    v_salida := v_salida || jsonb_build_array(jsonb_build_object(
      'estado', v_estado,
      'motivo', v_motivo,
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
  'Controla cada ítem {droga_id, descripcion} contra el último formulario autorizado del afiliado (incluyendo a_revisar y motivo droga_y_texto si vademécum y descripción se contradicen).';

-- ---------------------------------------------------------------------
-- 5) cob_crear_pedido: guarda control_motivo y cuenta a_revisar como sin autorizar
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
    control_estado, control_motivo, control_solicitud_id, control_medicamento_id, control_en_pendiente
  )
  select v_id, t.droga_id, t.descripcion, t.cantidad, t.cantidad_autorizada, t.laboratorio, t.aplica_sur,
         c.j ->> 'estado', c.j ->> 'motivo', (c.j ->> 'solicitud_id')::bigint,
         (c.j ->> 'medicamento_id')::bigint, (c.j ->> 'en_pendiente')::boolean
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
   where e ->> 'estado' in ('a_revisar', 'vencido', 'no_esta', 'sin_formulario', 'formulario_anterior');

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
  'Crea un pedido con sus ítems en estado recibida, fecha_recepcion fija en hoy (Argentina), registra el evento inicial y controla cada droga contra el último formulario autorizado (incluyendo a_revisar y motivo) devolviendo alertas e items_sin_autorizar. Solo con gestiona_coberturas.';

-- ---------------------------------------------------------------------
-- 6) cob_bandeja_pedidos: incluye a_revisar en el filtro y el conteo sin autorizar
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
  v_signo := case when p_estado = 'en_curso' then 1 else -1 end;

  with base as (
    select
      p.id, p.numero, p.afiliado_id, p.circuito, p.estado,
      p.fecha_recepcion, p.fecha_autorizacion, p.fecha_dispensa,
      p.precio_guia, p.drogueria_adjudicada_id, p.monto_adjudicado, p.sur_estado,
      p.lugar_entrega, p.observaciones, p.importado,
      a.es_confidencial,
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
        where i.pedido_id = p.id
          and i.control_estado in ('a_revisar', 'vencido', 'no_esta', 'sin_formulario', 'formulario_anterior')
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
            where i.pedido_id = g.id
              and i.control_estado in ('a_revisar', 'vencido', 'no_esta', 'sin_formulario', 'formulario_anterior')),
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
  'Bandeja de pedidos de Coberturas (solo lectura, security invoker): incluye a_revisar dentro de los ítems sin autorizar (a_revisar, vencido, no_esta, sin_formulario o formulario_anterior).';
