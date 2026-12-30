-- =====================================================================
-- Coberturas especiales: ajustes del control de droga y de dosis (19/12/2026).
--
-- Principio: el control avisa y nunca bloquea; nunca dice "Autorizada" si hay algo
-- escrito que el formulario no respalda. Callar no es contradecir: si el ítem no
-- dice la concentración o la forma, sigue como antes.
--
-- Sobre 20261217140000 (comparación) y 20261217160000 (dosis):
--   1) Modificadores (prolongada, entérica, sublingual, efervescente, masticable,
--      dispersable): si los conjuntos de los dos lados no son iguales -> a_revisar.
--      Todas las siglas de liberación prolongada son la misma familia.
--   2) Formas y vías: inyectable, frasco solo, nasal, tópico, solución y emulsión.
--      Si el ítem dice una forma o vía que no es sólida oral común y el formulario no
--      dice ninguna -> a_revisar. Una vía inyectable contradice una forma oral.
--   3) Sales: si las dos partes nombran sales y ninguna contiene a la otra -> a_revisar.
--   4) Concentración escrita en el ítem y ninguna en el formulario -> a_revisar. En
--      cob_control_buscar se suma la concentración de los campos estructurados cuando
--      nombre y presentación no dicen ninguna (la presentación mostrada es la original).
--   5) Pedido en curso por ítem (también a_revisar, no_esta, vencido, sin_formulario,
--      formulario_anterior) en la clave nueva `en_curso`; cobertura.en_curso se mantiene.
--   6) Otra presentación sin los mg de las dos (dosis en comprimidos / ml / unidades):
--      sin_datos_dosis, sin días ni exceso. cob_calcular_cobertura suma un parámetro, y
--      se borra la firma anterior.
--   8) Los días se topan en numeric antes de pasar a entero (sin error con números enormes).
-- Las abreviaturas con punto ("lib. prol.", "iny.", "f.a.", "fco.", "subling.", "comp. rec.")
-- se reconocen en cob_control_preparar.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Normalización: abreviaturas con punto y siglas de liberación prolongada
-- ---------------------------------------------------------------------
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
  -- Abreviaturas con punto: "f.a." es frasco ampolla (vial) y "subling." es sublingual.
  v := regexp_replace(v, '(^|[^a-z0-9])f\.\s?a\.?(?![a-z0-9])', '\1fa', 'g');
  v := regexp_replace(v, '(^|[^a-z0-9])subling\.?(?![a-z0-9])', '\1sublingual', 'g');
  -- Todas las siglas y frases de liberación prolongada son la misma familia: 'lp'
  -- ("liberación prolongada/modificada/controlada", "lib. prol.", XR, ER, SR, CR, MR, retard).
  v := regexp_replace(v, '(^|[^a-z0-9])(?:liberacion|lib\.?)\s*(?:prolongada|prolong\.?|prol\.?|extendida|extend\.?|ext\.?|modificada|modif\.?|controlada|control\.?|sostenida|sost\.?)(?![a-z0-9])', '\1lp', 'g');
  v := regexp_replace(v, '(^|[^a-z0-9])(?:xr|er|sr|cr|mr|retard|prolongada)(?![a-z0-9])', '\1lp', 'g');
  return btrim(regexp_replace(v, '\s+', ' ', 'g'));
end;
$$;
revoke execute on function private.cob_control_preparar(text) from public, anon, authenticated;
comment on function private.cob_control_preparar(text) is
  'Normaliza un texto de medicación (tildes, microgramos, decimales sin cero, dosis pegadas, U100/U300, frasco ampolla, abreviaturas con punto y siglas de liberación prolongada) antes de compararlo.';


-- ---------------------------------------------------------------------
-- 2) Funciones nuevas (puras salvo el pedido en curso)
-- ---------------------------------------------------------------------

-- Modificadores de liberación o de uso de un texto (lista cerrada), ordenados.
create or replace function private.cob_droga_modificadores(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto text := private.cob_control_preparar(p_texto);
  v_token text;
  v_mods text[] := '{}';
  v_xl boolean := false;
begin
  foreach v_token in array regexp_split_to_array(translate(v_texto, '()[]', '    '), '[\s,;:+/]+') loop
    v_token := regexp_replace(v_token, '^[.\-]+|[.\-]+$', '', 'g');
    continue when v_token = '';
    if v_token = 'lp' then
      v_mods := array_append(v_mods, 'prolongada');
    elsif v_token = 'xl' then
      v_xl := true;
    elsif v_token in ('gastrorresistente', 'gastrorresistentes', 'enterico', 'entericos') then
      v_mods := array_append(v_mods, 'enterica');
    elsif v_token in ('sublingual', 'sublinguales', 'sl') then
      v_mods := array_append(v_mods, 'sublingual');
    elsif v_token in ('efervescente', 'efervescentes') then
      v_mods := array_append(v_mods, 'efervescente');
    elsif v_token in ('masticable', 'masticables') then
      v_mods := array_append(v_mods, 'masticable');
    elsif v_token in ('dispersable', 'dispersables') then
      v_mods := array_append(v_mods, 'dispersable');
    end if;
  end loop;
  -- XL es liberación prolongada solo con concentración y si no es un talle de pañal.
  if v_xl
     and v_texto !~ '(^|[^a-z0-9])talle(?![a-z0-9])'
     and (cardinality(private.cob_droga_concentraciones(v_texto)) > 0 or cardinality(private.cob_droga_numeros_sueltos(v_texto)) > 0) then
    v_mods := array_append(v_mods, 'prolongada');
  end if;
  return coalesce((select array_agg(distinct m order by m) from unnest(v_mods) m), '{}');
end;
$$;
revoke execute on function private.cob_droga_modificadores(text) from public, anon, authenticated;
comment on function private.cob_droga_modificadores(text) is
  'Modificadores de liberación o de uso que dice un texto (prolongada, enterica, sublingual, efervescente, masticable, dispersable), ordenados; todas las siglas de liberación prolongada son una sola.';

-- Sales que nombra un texto (hcl = clorhidrato, masculino = femenino; sin hidratos ni anhidro).
create or replace function private.cob_droga_sales(p_texto text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_sales constant text[] := array[
    'clorhidrato', 'potasico', 'sodico', 'calcico', 'magnesico', 'maleato', 'besilato', 'mesilato',
    'tosilato', 'fumarato', 'tartrato', 'succinato', 'citrato', 'fosfato', 'sulfato', 'acetato',
    'bromuro', 'gluconato', 'lactato', 'oxalato', 'pamoato', 'propionato', 'dipropionato', 'furoato'];
  v_token text;
  v_sal text;
  v_salida text[] := '{}';
begin
  foreach v_token in array regexp_split_to_array(translate(private.cob_control_preparar(p_texto), '()[]', '    '), '[\s,;:+/]+') loop
    v_token := regexp_replace(v_token, '^[.\-]+|[.\-]+$', '', 'g');
    v_sal := case
      when v_token = 'hcl' then 'clorhidrato'
      when v_token in ('potasica') then 'potasico'
      when v_token in ('sodica') then 'sodico'
      when v_token in ('calcica') then 'calcico'
      when v_token in ('magnesica') then 'magnesico'
      else v_token
    end;
    if v_sal = any (c_sales) then
      v_salida := array_append(v_salida, v_sal);
    end if;
  end loop;
  return coalesce((select array_agg(distinct s order by s) from unnest(v_salida) s), '{}');
end;
$$;
revoke execute on function private.cob_droga_sales(text) from public, anon, authenticated;
comment on function private.cob_droga_sales(text) is
  'Sales que nombra un texto (clorhidrato = hcl, masculino = femenino; sin hidratos ni anhidro), ordenadas.';

-- ¿Dos formas farmacéuticas pueden ser lo mismo? Iguales, o de la misma familia:
-- inyectable con vial/ampolla/jeringa/lapicera/cartucho; frasco solo con jarabe/gotas/vial y otros
-- envases de líquidos (no con comprimido, cápsula, lapicera, cartucho ni jeringa); solución con los líquidos.
create or replace function private.cob_formas_compatibles(p_a text, p_b text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_a = p_b or exists (
    select 1
      from (values
        ('inyectable', 'vial'), ('inyectable', 'ampolla'), ('inyectable', 'jeringa'),
        ('inyectable', 'lapicera'), ('inyectable', 'cartucho'), ('inyectable', 'solucion'),
        ('frasco', 'jarabe'), ('frasco', 'gotas'), ('frasco', 'vial'), ('frasco', 'solucion'), ('frasco', 'colirio'), ('frasco', 'nasal'),
        ('frasco', 'topico'), ('frasco', 'inyectable'),
        ('solucion', 'jarabe'), ('solucion', 'gotas'), ('solucion', 'vial'), ('solucion', 'ampolla'),
        ('solucion', 'jeringa'), ('solucion', 'lapicera'), ('solucion', 'cartucho'),
        ('solucion', 'colirio'), ('solucion', 'nasal'), ('solucion', 'topico')
      ) as t (x, y)
     where (t.x = p_a and t.y = p_b) or (t.x = p_b and t.y = p_a));
$$;
revoke execute on function private.cob_formas_compatibles(text, text) from public, anon, authenticated;
comment on function private.cob_formas_compatibles(text, text) is
  'Dos formas farmacéuticas (familias de cob_droga_formas) que pueden ser lo mismo: iguales o de la misma familia (inyectable con vial/ampolla/jeringa/lapicera/cartucho, frasco solo con jarabe/gotas/vial, solución con los líquidos).';

-- ¿Lo escrito en el ítem sobre forma o vía contradice al formulario o no tiene respaldo?
create or replace function private.cob_formas_contradicen(p_item text, p_form text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_oral_comun constant text[] := array['comprimido', 'capsula'];
  c_vias_iny constant text[] := array['iv', 'sc', 'im'];
  c_orales constant text[] := array['comprimido', 'capsula', 'jarabe', 'gotas'];
  c_formas_iny constant text[] := array['inyectable', 'vial', 'ampolla', 'jeringa', 'lapicera', 'cartucho'];
  v_i jsonb := private.cob_droga_formas(p_item);
  v_f jsonb := private.cob_droga_formas(p_form);
  v_fi text[];
  v_ff text[];
  v_vi text[];
  v_vf text[];
begin
  select coalesce(array_agg(x), '{}') into v_fi from jsonb_array_elements_text(v_i -> 'formas') x;
  select coalesce(array_agg(x), '{}') into v_ff from jsonb_array_elements_text(v_f -> 'formas') x;
  select coalesce(array_agg(x), '{}') into v_vi from jsonb_array_elements_text(v_i -> 'vias') x;
  select coalesce(array_agg(x), '{}') into v_vf from jsonb_array_elements_text(v_f -> 'vias') x;

  -- Formas de los dos lados sin ningún par compatible.
  if cardinality(v_fi) > 0 and cardinality(v_ff) > 0
     and not exists (select 1 from unnest(v_fi) a, unnest(v_ff) b where private.cob_formas_compatibles(a, b)) then
    return true;
  end if;
  -- Vías de los dos lados sin ninguna en común.
  if cardinality(v_vi) > 0 and cardinality(v_vf) > 0 and not (v_vi && v_vf) then
    return true;
  end if;
  -- Una vía inyectable contradice una forma oral (comprimido, cápsula, jarabe, gotas) del otro lado.
  if (v_vi && c_vias_iny and v_ff && c_orales) or (v_vf && c_vias_iny and v_fi && c_orales) then
    return true;
  end if;
  -- Y la vía oral contradice una forma inyectable del otro lado.
  if (v_vi && array['oral'] and v_ff && c_formas_iny) or (v_vf && array['oral'] and v_fi && c_formas_iny) then
    return true;
  end if;
  -- El ítem dice una forma o vía que no es sólida oral común y el formulario no dice ninguna.
  if cardinality(v_ff) = 0 and cardinality(v_vf) = 0
     and (exists (select 1 from unnest(v_fi) f where not (f = any (c_oral_comun)))
          or exists (select 1 from unnest(v_vi) v where v <> 'oral')) then
    return true;
  end if;
  return false;
end;
$$;
revoke execute on function private.cob_formas_contradicen(text, text) from public, anon, authenticated;
comment on function private.cob_formas_contradicen(text, text) is
  'Verdadero si la forma o vía escrita en el ítem contradice al formulario o no tiene respaldo (forma o vía no sólida oral común con el formulario callado). Un ítem comprimido con el formulario callado no contradice.';

-- La presentación del formulario con la concentración de los campos estructurados SOLO si
-- nombre y presentación no dicen ninguna; sirve para comparar, la pantalla muestra la original.
create or replace function private.cob_presentacion_comparable(p_nombre text, p_presentacion text, p_valor numeric, p_unidad text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto text := coalesce(p_nombre, '') || ' ' || coalesce(p_presentacion, '');
begin
  if p_valor is null or p_unidad is null then
    return p_presentacion;
  end if;
  if cardinality(private.cob_droga_concentraciones(v_texto)) > 0 or cardinality(private.cob_droga_numeros_sueltos(v_texto)) > 0 then
    return p_presentacion;
  end if;
  return btrim(coalesce(p_presentacion, '') || ' ' || private.cob_control_numero_limpio(p_valor) || ' '
    || case p_unidad when 'ui_ml' then 'UI/ml' else p_unidad end);
end;
$$;
revoke execute on function private.cob_presentacion_comparable(text, text, numeric, text) from public, anon, authenticated;
comment on function private.cob_presentacion_comparable(text, text, numeric, text) is
  'Presentación de un medicamento del formulario para comparar: suma la concentración estructurada solo si nombre y presentación no dicen ninguna.';

-- El pedido en curso (no dispensado ni anulado) del afiliado para la misma droga: por medicamento
-- si hay y por las claves de la droga si no. Null si no hay.
create or replace function private.cob_pedido_en_curso(p_afiliado_id bigint, p_medicamento_id bigint, p_claves text[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('pedido_id', p.id, 'numero', p.numero, 'fecha_recepcion', p.fecha_recepcion)
    from public.cob_pedidos p
    join public.cob_pedido_items i on i.pedido_id = p.id
   where p.afiliado_id = p_afiliado_id
     and p.estado not in ('dispensado', 'anulado')
     and (
       (p_medicamento_id is not null and i.control_medicamento_id = p_medicamento_id)
       or (cardinality(p_claves) > 0 and private.cob_droga_claves(i.descripcion) = p_claves)
       or (
         cardinality(p_claves) > 0
         and i.droga_id is not null
         and exists (
           select 1 from public.cob_drogas d
            where d.id = i.droga_id and private.cob_droga_claves(d.nombre) = p_claves
         )
       )
     )
   order by p.fecha_recepcion desc, p.id desc
   limit 1;
$$;
revoke execute on function private.cob_pedido_en_curso(bigint, bigint, text[]) from public, anon, authenticated;
comment on function private.cob_pedido_en_curso(bigint, bigint, text[]) is
  'El último pedido en curso (no dispensado ni anulado) del afiliado con la misma droga (por medicamento del formulario o por las claves de la droga), o null.';

-- ---------------------------------------------------------------------
-- 3) Funciones vigentes con los cambios mínimos
-- ---------------------------------------------------------------------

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
  v_frasco boolean := false;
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
    elsif v_token in ('iny', 'inyectable', 'inyectables') then
      v_formas := array_append(v_formas, 'inyectable');
    elsif v_token in ('frasco', 'frascos', 'fco') then
      -- Un frasco solo cuenta si el mismo texto no dice otra forma ("frasco x 30 comprimidos").
      v_frasco := true;
    elsif v_token = 'nasal' then
      v_formas := array_append(v_formas, 'nasal');
    elsif v_token in ('topico', 'topica') then
      v_formas := array_append(v_formas, 'topico');
    elsif v_token in ('sol', 'solucion', 'emulsion') then
      v_formas := array_append(v_formas, 'solucion');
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
  if v_frasco and cardinality(v_formas) = 0 then
    v_formas := array['frasco'];
  end if;

  return jsonb_build_object(
    'formas', coalesce((select jsonb_agg(distinct f order by f) from unnest(v_formas) f), '[]'::jsonb),
    'vias', coalesce((select jsonb_agg(distinct v order by v) from unnest(v_vias) v), '[]'::jsonb),
    'talle', v_talle);
end;
$$;
revoke execute on function private.cob_droga_formas(text) from public, anon, authenticated;
comment on function private.cob_droga_formas(text) is
  'Extrae familias de forma farmacéutica (incluye inyectable, frasco solo, nasal, tópico y solución), vía y talle de un texto para detectar contradicciones (jarabe vs comprimidos, vial vs lapicera, etc.).';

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
  v_ti text;
  v_tf text;
  v_sales_item text[];
  v_sales_form text[];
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
    v_duda := private.cob_formas_contradicen(v_item, v_form_todo);
    v_ti := v_formas_item ->> 'talle';
    v_tf := v_formas_form ->> 'talle';
    if not v_duda and v_ti is not null and v_tf is not null and v_ti <> v_tf then
      v_duda := true;
    end if;
  end if;

  -- 4b) Modificadores de liberación o de uso (prolongada, entérica, sublingual, efervescente,
  --     masticable, dispersable): si los conjuntos no son iguales, en cualquier sentido, se revisa.
  if not v_duda and private.cob_droga_modificadores(v_item) <> private.cob_droga_modificadores(v_form_todo) then
    v_duda := true;
  end if;

  -- 4c) Sales: si las dos partes nombran sales y ninguno de los conjuntos contiene al otro, se revisa.
  --     Si falta de un lado se ignora ("Metoprolol 100 mg" contra "Metoprolol tartrato").
  if not v_duda then
    v_sales_item := private.cob_droga_sales(v_item);
    v_sales_form := private.cob_droga_sales(v_form_todo);
    if cardinality(v_sales_item) > 0 and cardinality(v_sales_form) > 0
       and not (v_sales_item <@ v_sales_form) and not (v_sales_form <@ v_sales_item) then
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

  -- Una concentración escrita en el ítem que el formulario no respalda con ninguna (ni explícita ni suelta).
  -- Un volumen solo (ml, cc, litros) no es una concentración.
  if (exists (select 1 from unnest(v_conc_item) c where c not like '% ml')
      or cardinality(private.cob_droga_numeros_sueltos(regexp_replace(v_item, '\d+(?:[.,]\d+)?\s*(?:litros?|lts?)(?![a-z0-9])', ' ', 'g'))) > 0)
     and cardinality(v_conc_form) = 0 and cardinality(v_sueltos_form) = 0 then
    v_duda := true;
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
  'Compara el texto de un ítem con un medicamento del formulario: igual (todo lo escrito se explica y el formulario lo respalda), otra_presentacion, a_revisar (duda, paréntesis, forma, modificador, sal o concentración sin respaldo) o distinta.';

create or replace function private.cob_control_buscar(p_solicitud_id bigint, p_texto text)
returns table (medicamento_id bigint, nombre_generico text, presentacion text, resultado text)
language sql
stable
security definer
set search_path = ''
as $$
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
$$;
revoke execute on function private.cob_control_buscar(bigint, text) from public, anon, authenticated;
comment on function private.cob_control_buscar(bigint, text) is
  'El medicamento de una solicitud de formulario que mejor coincide con el texto (igual > otra_presentacion > a_revisar), o ninguno. Compara con la concentración de los campos estructurados si la presentación no dice ninguna; devuelve la presentación original.';

-- La firma anterior (8 parámetros) se borra: la nueva suma p_otra_presentacion.
drop function if exists private.cob_calcular_cobertura(bigint, bigint, numeric, numeric, text, numeric, text, date);

create or replace function private.cob_calcular_cobertura(
  p_afiliado_id bigint,
  p_medicamento_id bigint,
  p_cantidad numeric,
  p_envase_cant numeric,
  p_envase_unid text,
  p_conc_val numeric,
  p_conc_unid text,
  p_hoy date,
  p_otra_presentacion boolean
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_margen_renovacion constant integer := 10;
  c_tope_mensual constant integer := 35;
  v_med record;
  v_claves_med text[];
  v_total_item numeric;
  v_total_envase_form numeric;
  v_conc_item_mg numeric;
  v_conc_form_mg numeric;
  v_dias integer;
  v_hasta date;
  v_exceso boolean := false;
  v_ant record;
  v_ant_hasta date;
  v_restantes integer;
  v_anticipado boolean := false;
  v_en_curso jsonb;
  v_estado text;
begin
  if p_medicamento_id is null then
    return null;
  end if;

  select m.id, m.nombre_generico, m.a_demanda, m.dosis_cantidad, m.dosis_unidad,
         m.envase_cantidad, m.envase_unidad, m.concentracion_valor, m.concentracion_unidad
    into v_med
    from public.cob_formularios_medicamentos m
   where m.id = p_medicamento_id;
  if not found then
    return null;
  end if;

  v_claves_med := private.cob_droga_claves(v_med.nombre_generico);

  -- ¿Ya hay un pedido en curso (no dispensado ni anulado) para la misma droga?
  v_en_curso := private.cob_pedido_en_curso(p_afiliado_id, p_medicamento_id, v_claves_med);

  if v_med.a_demanda then
    return jsonb_build_object(
      'estado', 'a_demanda',
      'dias', null,
      'hasta', null,
      'exceso_receta', false,
      'anterior', null,
      'en_curso', v_en_curso
    );
  end if;

  if v_med.dosis_cantidad is null or v_med.dosis_unidad is null or p_envase_cant is null or p_envase_unid is null then
    return jsonb_build_object(
      'estado', 'sin_datos_dosis',
      'dias', null,
      'hasta', null,
      'exceso_receta', false,
      'anterior', null,
      'en_curso', v_en_curso
    );
  end if;

  v_total_item := private.cob_dosis_total_en_unidad(
    coalesce(p_cantidad, 1), p_envase_cant, p_envase_unid, p_conc_val, p_conc_unid, v_med.dosis_unidad);
  if v_total_item is null then
    return jsonb_build_object(
      'estado', 'unidades_incompatibles',
      'dias', null,
      'hasta', null,
      'exceso_receta', false,
      'anterior', null,
      'en_curso', v_en_curso
    );
  end if;

  -- Otra presentación: con la dosis en comprimidos / ml / unidades hacen falta las DOS concentraciones de
  -- la misma magnitud (masa o UI/ml); sin ellas no se calculan días ni exceso.
  if p_otra_presentacion and v_med.dosis_unidad in ('comprimidos', 'unidades', 'ml') then
    v_conc_item_mg := private.cob_conc_a_mg(p_conc_val, p_conc_unid);
    v_conc_form_mg := private.cob_conc_a_mg(v_med.concentracion_valor, v_med.concentracion_unidad);
    if not (
      (v_conc_item_mg is not null and v_conc_form_mg is not null)
      or (p_conc_unid = 'ui_ml' and v_med.concentracion_unidad = 'ui_ml'
          and p_conc_val is not null and v_med.concentracion_valor is not null)
    ) then
      return jsonb_build_object(
        'estado', 'sin_datos_dosis',
        'dias', null,
        'hasta', null,
        'exceso_receta', false,
        'anterior', null,
        'en_curso', v_en_curso
      );
    end if;
  end if;

  -- Si la dosis está en unidades contables (ej. comp./día) y tanto el formulario como la receta
  -- informan concentración en masa (ej. 50 mg vs 100 mg), escalar los días por la relación de masa.
  if v_med.dosis_unidad in ('comprimidos', 'unidades', 'ml') and p_envase_unid = v_med.dosis_unidad then
    v_conc_item_mg := private.cob_conc_a_mg(p_conc_val, p_conc_unid);
    v_conc_form_mg := private.cob_conc_a_mg(v_med.concentracion_valor, v_med.concentracion_unidad);
    if v_conc_item_mg is not null and v_conc_form_mg is not null and v_conc_form_mg > 0 then
      v_total_item := v_total_item * (v_conc_item_mg / v_conc_form_mg);
    elsif p_conc_unid = 'ui_ml' and v_med.concentracion_unidad = 'ui_ml'
          and p_conc_val is not null and v_med.concentracion_valor > 0 then
      v_total_item := v_total_item * (p_conc_val / v_med.concentracion_valor);
    end if;
  end if;

  -- Se topa en numeric antes de pasar a entero: con números enormes el cast directo da error.
  v_dias := least(3650, greatest(1, round(v_total_item / v_med.dosis_cantidad)))::integer;
  v_hasta := p_hoy + v_dias;

  if v_med.envase_cantidad is not null and v_med.envase_unidad is not null then
    v_total_envase_form := private.cob_dosis_total_en_unidad(
      1, v_med.envase_cantidad, v_med.envase_unidad, v_med.concentracion_valor, v_med.concentracion_unidad, v_med.dosis_unidad);
  end if;

  -- Exceso de receta: supera 35 días, salvo que sea 1 solo envase indiviso de tamaño <= al autorizado.
  if v_dias > c_tope_mensual then
    if coalesce(p_cantidad, 1) > 1 then
      v_exceso := true;
    elsif v_total_envase_form is null or v_total_item > (v_total_envase_form * 1.0001) then
      v_exceso := true;
    end if;
  end if;

  -- Último pedido DISPENSADO del mismo afiliado y misma droga con cobertura calculada.
  select p.id as pedido_id, p.numero, p.fecha_dispensa, i.cobertura_dias
    into v_ant
    from public.cob_pedidos p
    join public.cob_pedido_items i on i.pedido_id = p.id
   where p.afiliado_id = p_afiliado_id
     and p.estado = 'dispensado'
     and p.fecha_dispensa is not null
     and p.fecha_dispensa <= p_hoy
     and i.cobertura_dias is not null
     and (
       i.control_medicamento_id = p_medicamento_id
       or (cardinality(v_claves_med) > 0 and private.cob_droga_claves(i.descripcion) = v_claves_med)
       or (
         cardinality(v_claves_med) > 0
         and i.droga_id is not null
         and exists (
           select 1 from public.cob_drogas d
            where d.id = i.droga_id and private.cob_droga_claves(d.nombre) = v_claves_med
         )
       )
     )
   order by (p.fecha_dispensa + i.cobertura_dias) desc, p.fecha_dispensa desc, p.id desc
   limit 1;

  if v_ant.pedido_id is not null then
    v_ant_hasta := v_ant.fecha_dispensa + v_ant.cobertura_dias;
    v_restantes := v_ant_hasta - p_hoy;
    if v_restantes > c_margen_renovacion then
      v_anticipado := true;
    end if;
  end if;

  v_estado := case
    when v_anticipado then 'pedido_anticipado'
    when v_exceso then 'exceso_receta'
    else 'ok'
  end;

  return jsonb_build_object(
    'estado', v_estado,
    'dias', v_dias,
    'hasta', v_hasta,
    'exceso_receta', v_exceso,
    'anterior', case when v_ant.pedido_id is not null then jsonb_build_object(
      'pedido_id', v_ant.pedido_id,
      'numero', v_ant.numero,
      'fecha_dispensa', v_ant.fecha_dispensa,
      'dias', v_ant.cobertura_dias,
      'hasta', v_ant_hasta,
      'dias_restantes', greatest(0, v_restantes)) end,
    'en_curso', v_en_curso
  );
end;
$$;
revoke execute on function private.cob_calcular_cobertura(bigint, bigint, numeric, numeric, text, numeric, text, date, boolean) from public, anon, authenticated;
comment on function private.cob_calcular_cobertura(bigint, bigint, numeric, numeric, text, numeric, text, date, boolean) is
  'Calcula los días de cobertura de un ítem contra el medicamento autorizado, el margen de 10 días respecto de la última dispensa, el tope mensual de 35 días y si hay un pedido en curso. Con otra presentación y sin los mg de las dos no calcula (sin_datos_dosis).';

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
  v_med_extra record;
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
  v_cobertura jsonb;
  v_en_curso jsonb;
  v_cantidad numeric;
  v_env_cant numeric;
  v_env_unid text;
  v_conc_val numeric;
  v_conc_unid text;
  v_salida jsonb := '[]'::jsonb;
begin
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

    -- Pedido en curso de la misma droga: por medicamento si hay y, si no, por las claves de lo escrito.
    if v_estado = 'a_revisar' then
      -- Un ítem a revisar puede no ser lo del formulario: se busca por lo escrito (descripción y, si no, droga del vademécum).
      v_en_curso := private.cob_pedido_en_curso(p_afiliado_id, null, private.cob_droga_claves(v_desc));
      if v_en_curso is null and v_tiene_droga then
        v_en_curso := private.cob_pedido_en_curso(p_afiliado_id, null, private.cob_droga_claves(v_droga_nombre));
      end if;
    else
      v_en_curso := private.cob_pedido_en_curso(
        p_afiliado_id, v_med_id,
        private.cob_droga_claves(case when v_med_id is not null then v_med_nombre when v_tiene_droga then v_droga_nombre else v_desc end));
    end if;

    v_cobertura := null;
    -- Se arma la estructura del registro vacío: con `:= null` un ítem sin medicamento ANTES de uno con
    -- medicamento daba "record v_med_extra is not assigned yet".
    select null::boolean as a_demanda, null::numeric as dosis_cantidad, null::text as dosis_unidad,
           null::numeric as envase_cantidad, null::text as envase_unidad,
           null::numeric as concentracion_valor, null::text as concentracion_unidad
      into v_med_extra;
    if v_med_id is not null then
      select m.a_demanda, m.dosis_cantidad, m.dosis_unidad, m.envase_cantidad, m.envase_unidad,
             m.concentracion_valor, m.concentracion_unidad
        into v_med_extra
        from public.cob_formularios_medicamentos m
       where m.id = v_med_id;

      if v_estado in ('autorizada', 'otra_presentacion') then
        v_cantidad := case when coalesce(jsonb_typeof(v_item -> 'cantidad'), 'null') = 'number'
                           then (v_item ->> 'cantidad')::numeric else 1 end;
        v_env_cant := case when coalesce(jsonb_typeof(v_item -> 'envase_cantidad'), 'null') = 'number'
                           then (v_item ->> 'envase_cantidad')::numeric else null end;
        v_env_unid := nullif(btrim(coalesce(v_item ->> 'envase_unidad', '')), '');
        v_conc_val := case when coalesce(jsonb_typeof(v_item -> 'concentracion_valor'), 'null') = 'number'
                           then (v_item ->> 'concentracion_valor')::numeric else null end;
        v_conc_unid := nullif(btrim(coalesce(v_item ->> 'concentracion_unidad', '')), '');

        v_cobertura := private.cob_calcular_cobertura(
          p_afiliado_id, v_med_id, v_cantidad, v_env_cant, v_env_unid, v_conc_val, v_conc_unid, p_hoy, v_estado = 'otra_presentacion');
      end if;
    end if;

    v_salida := v_salida || jsonb_build_array(jsonb_build_object(
      'estado', v_estado,
      'motivo', v_motivo,
      'solicitud_id', v_solicitud,
      'medicamento_id', v_med_id,
      'en_pendiente', v_en_pendiente,
      'autorizado', case when v_med_id is null then null
                         else jsonb_build_object(
                           'nombre_generico', v_med_nombre,
                           'presentacion', v_med_presentacion,
                           'a_demanda', coalesce(v_med_extra.a_demanda, false),
                           'dosis_cantidad', v_med_extra.dosis_cantidad,
                           'dosis_unidad', v_med_extra.dosis_unidad,
                           'envase_cantidad', v_med_extra.envase_cantidad,
                           'envase_unidad', v_med_extra.envase_unidad,
                           'concentracion_valor', v_med_extra.concentracion_valor,
                           'concentracion_unidad', v_med_extra.concentracion_unidad) end,
      'vence', v_vence,
      'cobertura', v_cobertura,
      'en_curso', v_en_curso));
  end loop;
  return v_salida;
end;
$$;
revoke execute on function private.cob_control_items(bigint, jsonb, date) from public, anon, authenticated;
comment on function private.cob_control_items(bigint, jsonb, date) is
  'Controla cada ítem contra el último formulario autorizado (droga + cobertura en días por dosis diaria y entregas previas + pedido en curso de la misma droga, también sin autorizar). Una sola regla para vista previa y cob_crear_pedido.';
