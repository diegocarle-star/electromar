-- =====================================================================
-- Coberturas especiales: control de dosis y cobertura en días por receta
-- (17/12/2026).
--
-- Permite cargar de forma estructurada la dosis diaria y el contenido por
-- envase en el formulario del médico (comprimidos, ml, UI de insulinas,
-- mg/mcg o unidades, o marcar "a demanda") y cruzar cada ítem de una
-- receta nueva contra el formulario autorizado y las entregas previas:
--   - Calcula cuántos días cubre la receta (envases × contenido ÷ dosis).
--   - Avisa si el afiliado todavía tiene medicación de una dispensa
--     anterior (margen de renovación: 10 días).
--   - Avisa si la receta supera 1 mes (tolerancia 35 días), aceptando 1
--     solo envase indiviso del tamaño autorizado (ej. jarabe de 60 días)
--     si no hay stock previo.
--   - Avisa aparte si ya hay un pedido en curso para la misma droga.
--   - Siempre avisa, nunca bloquea el pedido.
--   - Retrocompatible: formularios y pedidos anteriores quedan con estos
--     campos en NULL sin inventar datos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Columnas estructuradas en cob_formularios_medicamentos
-- ---------------------------------------------------------------------
alter table public.cob_formularios_medicamentos
  add column a_demanda boolean not null default false,
  add column dosis_cantidad numeric(10, 3),
  add column dosis_unidad text,
  add column envase_cantidad numeric(10, 3),
  add column envase_unidad text,
  add column concentracion_valor numeric(10, 3),
  add column concentracion_unidad text,
  add constraint cob_form_med_dosis_cantidad_chk check (dosis_cantidad is null or (dosis_cantidad > 0 and dosis_cantidad <= 100000)),
  add constraint cob_form_med_dosis_unidad_chk check (dosis_unidad is null or dosis_unidad in ('comprimidos', 'ml', 'ui', 'mg', 'mcg', 'unidades')),
  add constraint cob_form_med_envase_cantidad_chk check (envase_cantidad is null or (envase_cantidad > 0 and envase_cantidad <= 100000)),
  add constraint cob_form_med_envase_unidad_chk check (envase_unidad is null or envase_unidad in ('comprimidos', 'ml', 'ui', 'mg', 'mcg', 'unidades')),
  add constraint cob_form_med_conc_valor_chk check (concentracion_valor is null or (concentracion_valor > 0 and concentracion_valor <= 100000)),
  add constraint cob_form_med_conc_unidad_chk check (concentracion_unidad is null or concentracion_unidad in ('mg', 'mcg', 'g', 'ui_ml')),
  add constraint cob_form_med_dosis_coherente check (
    (dosis_cantidad is null) = (dosis_unidad is null)
    and (envase_cantidad is null) = (envase_unidad is null)
    and (concentracion_valor is null) = (concentracion_unidad is null)
    and not (a_demanda and dosis_cantidad is not null)
  );

comment on column public.cob_formularios_medicamentos.a_demanda is
  'Verdadero si la medicación es a demanda / sin dosis diaria fija.';
comment on column public.cob_formularios_medicamentos.dosis_cantidad is
  'Dosis diaria numérica autorizada por el médico (junto con dosis_unidad). Null en formularios anteriores o a demanda.';
comment on column public.cob_formularios_medicamentos.dosis_unidad is
  'Unidad de la dosis diaria: comprimidos, ml, ui, mg, mcg o unidades.';
comment on column public.cob_formularios_medicamentos.envase_cantidad is
  'Contenido por envase de referencia autorizado (ej. 30 comp., 120 ml, 300 UI).';
comment on column public.cob_formularios_medicamentos.envase_unidad is
  'Unidad del contenido del envase: comprimidos, ml, ui, mg, mcg o unidades.';
comment on column public.cob_formularios_medicamentos.concentracion_valor is
  'Concentración opcional por unidad del envase (ej. 50 mg/comp. o 100 UI/ml).';
comment on column public.cob_formularios_medicamentos.concentracion_unidad is
  'Unidad de la concentración por unidad: mg, mcg, g o ui_ml.';

-- ---------------------------------------------------------------------
-- 2) Columnas de envase y cobertura calculada en cob_pedido_items
-- ---------------------------------------------------------------------
alter table public.cob_pedido_items
  add column envase_cantidad numeric(10, 3),
  add column envase_unidad text,
  add column concentracion_valor numeric(10, 3),
  add column concentracion_unidad text,
  add column cobertura_dias integer,
  add column cobertura_estado text,
  add column cobertura_pedido_anterior_id bigint references public.cob_pedidos (id) on delete restrict,
  add column cobertura_hasta_anterior date,
  add constraint cob_pedido_items_envase_cantidad_chk check (envase_cantidad is null or (envase_cantidad > 0 and envase_cantidad <= 100000)),
  add constraint cob_pedido_items_envase_unidad_chk check (envase_unidad is null or envase_unidad in ('comprimidos', 'ml', 'ui', 'mg', 'mcg', 'unidades')),
  add constraint cob_pedido_items_conc_valor_chk check (concentracion_valor is null or (concentracion_valor > 0 and concentracion_valor <= 100000)),
  add constraint cob_pedido_items_conc_unidad_chk check (concentracion_unidad is null or concentracion_unidad in ('mg', 'mcg', 'g', 'ui_ml')),
  add constraint cob_pedido_items_cobertura_dias_chk check (cobertura_dias is null or cobertura_dias between 1 and 3650),
  add constraint cob_pedido_items_cobertura_estado_chk check (
    cobertura_estado is null
    or cobertura_estado in ('ok', 'exceso_receta', 'pedido_anticipado', 'a_demanda', 'unidades_incompatibles', 'sin_datos_dosis')),
  add constraint cob_pedido_items_envase_coherente check (
    (envase_cantidad is null) = (envase_unidad is null)
    and (concentracion_valor is null) = (concentracion_unidad is null)
  ),
  add constraint cob_pedido_items_cobertura_coherente check (
    case
      when cobertura_estado is null then num_nonnulls(cobertura_dias, cobertura_pedido_anterior_id, cobertura_hasta_anterior) = 0
      when cobertura_estado = 'pedido_anticipado' then cobertura_dias is not null and cobertura_pedido_anterior_id is not null and cobertura_hasta_anterior is not null
      when cobertura_estado in ('ok', 'exceso_receta') then cobertura_dias is not null
      else cobertura_dias is null and cobertura_pedido_anterior_id is null and cobertura_hasta_anterior is null
    end
  );

create index cob_pedido_items_cobertura_med_idx on public.cob_pedido_items (control_medicamento_id)
  where cobertura_dias is not null;
create index cob_pedido_items_cobertura_ant_idx on public.cob_pedido_items (cobertura_pedido_anterior_id)
  where cobertura_pedido_anterior_id is not null;

comment on column public.cob_pedido_items.envase_cantidad is
  'Contenido de cada envase pedido en la receta (ej. 30 comp., 120 ml, 300 UI).';
comment on column public.cob_pedido_items.cobertura_dias is
  'Días de cobertura calculados para este ítem al crear el pedido según la dosis diaria autorizada.';
comment on column public.cob_pedido_items.cobertura_estado is
  'Resultado del control de dosis al crear el pedido: ok, exceso_receta, pedido_anticipado, a_demanda, unidades_incompatibles o sin_datos_dosis.';
comment on column public.cob_pedido_items.cobertura_pedido_anterior_id is
  'Último pedido dispensado de la misma droga con el que se cruzó la cobertura restante.';
comment on column public.cob_pedido_items.cobertura_hasta_anterior is
  'Fecha estimada hasta la que alcanzaba la entrega anterior (fecha_dispensa + cobertura_dias).';

-- ---------------------------------------------------------------------
-- 3) Funciones puras de conversión de unidades y cálculo de cobertura
-- ---------------------------------------------------------------------

-- Convierte una concentración de masa a mg por unidad (null si es ui_ml o nula).
create or replace function private.cob_conc_a_mg(p_val numeric, p_unid text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_val is null or p_unid is null then null
    when p_unid = 'mg' then p_val
    when p_unid = 'g' then p_val * 1000
    when p_unid = 'mcg' then p_val / 1000
    else null
  end;
$$;
revoke execute on function private.cob_conc_a_mg(numeric, text) from public, anon, authenticated;
comment on function private.cob_conc_a_mg(numeric, text) is
  'Convierte una concentración de masa (g, mg, mcg) a mg por unidad; devuelve null si es ui_ml o nula.';

-- Convierte el total pedido (p_envases × p_envase_cant en p_envase_unid, con
-- concentración opcional p_conc_val/p_conc_unid) a la unidad de dosis p_objetivo_unid.
-- Devuelve null si las unidades son incompatibles (nunca inventa).
create or replace function private.cob_dosis_total_en_unidad(
  p_envases numeric,
  p_envase_cant numeric,
  p_envase_unid text,
  p_conc_val numeric,
  p_conc_unid text,
  p_objetivo_unid text
) returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_total numeric;
  v_conc_mg numeric;
begin
  if p_envases is null or p_envases <= 0 or p_envase_cant is null or p_envase_cant <= 0
     or p_envase_unid is null or p_objetivo_unid is null then
    return null;
  end if;
  v_total := p_envases * p_envase_cant;

  -- Misma unidad directa (comp., ml, ui, mg, mcg, unidades).
  if p_envase_unid = p_objetivo_unid then
    return v_total;
  end if;

  -- Conversión directa de masa entre envase y dosis.
  if p_envase_unid = 'mg' and p_objetivo_unid = 'mcg' then
    return v_total * 1000;
  elsif p_envase_unid = 'mcg' and p_objetivo_unid = 'mg' then
    return v_total / 1000;
  end if;

  -- Insulinas: envase en ml con concentración en UI/ml -> total en UI.
  if p_objetivo_unid = 'ui' and p_envase_unid = 'ml' and p_conc_unid = 'ui_ml' and p_conc_val is not null then
    return v_total * p_conc_val;
  end if;

  -- Envase en unidades/comprimidos/ml con concentración de masa -> dosis en mg o mcg.
  if p_objetivo_unid in ('mg', 'mcg') and p_envase_unid in ('comprimidos', 'unidades', 'ml') then
    v_conc_mg := private.cob_conc_a_mg(p_conc_val, p_conc_unid);
    if v_conc_mg is not null then
      return case when p_objetivo_unid = 'mg' then v_total * v_conc_mg else v_total * v_conc_mg * 1000 end;
    end if;
  end if;

  return null;
end;
$$;
revoke execute on function private.cob_dosis_total_en_unidad(numeric, numeric, text, numeric, text, text) from public, anon, authenticated;
comment on function private.cob_dosis_total_en_unidad(numeric, numeric, text, numeric, text, text) is
  'Convierte el total de envases y contenido a la unidad de la dosis diaria (incluyendo mg<->mcg, ml × UI/ml -> UI y comp./ml × masa -> mg/mcg). Null si son incompatibles.';

-- Calcula la cobertura de un ítem contra el medicamento autorizado del formulario
-- y las entregas/pedidos previos del mismo afiliado (margen de renovación: 10 días;
-- referencia mensual: 30 días, tolerancia 35 días, aceptando 1 envase indiviso del
-- tamaño autorizado cuando no hay stock previo).
create or replace function private.cob_calcular_cobertura(
  p_afiliado_id bigint,
  p_medicamento_id bigint,
  p_cantidad numeric,
  p_envase_cant numeric,
  p_envase_unid text,
  p_conc_val numeric,
  p_conc_unid text,
  p_hoy date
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
  v_en_curso record;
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
  select p.id as pedido_id, p.numero, p.fecha_recepcion
    into v_en_curso
    from public.cob_pedidos p
    join public.cob_pedido_items i on i.pedido_id = p.id
   where p.afiliado_id = p_afiliado_id
     and p.estado not in ('dispensado', 'anulado')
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
   order by p.fecha_recepcion desc, p.id desc
   limit 1;

  if v_med.a_demanda then
    return jsonb_build_object(
      'estado', 'a_demanda',
      'dias', null,
      'hasta', null,
      'exceso_receta', false,
      'anterior', null,
      'en_curso', case when v_en_curso.pedido_id is not null then jsonb_build_object(
        'pedido_id', v_en_curso.pedido_id, 'numero', v_en_curso.numero, 'fecha_recepcion', v_en_curso.fecha_recepcion) end
    );
  end if;

  if v_med.dosis_cantidad is null or v_med.dosis_unidad is null or p_envase_cant is null or p_envase_unid is null then
    return jsonb_build_object(
      'estado', 'sin_datos_dosis',
      'dias', null,
      'hasta', null,
      'exceso_receta', false,
      'anterior', null,
      'en_curso', case when v_en_curso.pedido_id is not null then jsonb_build_object(
        'pedido_id', v_en_curso.pedido_id, 'numero', v_en_curso.numero, 'fecha_recepcion', v_en_curso.fecha_recepcion) end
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
      'en_curso', case when v_en_curso.pedido_id is not null then jsonb_build_object(
        'pedido_id', v_en_curso.pedido_id, 'numero', v_en_curso.numero, 'fecha_recepcion', v_en_curso.fecha_recepcion) end
    );
  end if;

  -- Si la dosis está en unidades contables (ej. comp./día) y tanto el formulario como la receta
  -- informan concentración en masa (ej. 50 mg vs 100 mg), escalar los días por la relación de masa.
  if v_med.dosis_unidad in ('comprimidos', 'unidades', 'ml') and p_envase_unid = v_med.dosis_unidad then
    v_conc_item_mg := private.cob_conc_a_mg(p_conc_val, p_conc_unid);
    v_conc_form_mg := private.cob_conc_a_mg(v_med.concentracion_valor, v_med.concentracion_unidad);
    if v_conc_item_mg is not null and v_conc_form_mg is not null and v_conc_form_mg > 0 then
      v_total_item := v_total_item * (v_conc_item_mg / v_conc_form_mg);
    end if;
  end if;

  v_dias := least(3650, greatest(1, round(v_total_item / v_med.dosis_cantidad)::integer));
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
    'en_curso', case when v_en_curso.pedido_id is not null then jsonb_build_object(
      'pedido_id', v_en_curso.pedido_id, 'numero', v_en_curso.numero, 'fecha_recepcion', v_en_curso.fecha_recepcion) end
  );
end;
$$;
revoke execute on function private.cob_calcular_cobertura(bigint, bigint, numeric, numeric, text, numeric, text, date) from public, anon, authenticated;
comment on function private.cob_calcular_cobertura(bigint, bigint, numeric, numeric, text, numeric, text, date) is
  'Calcula los días de cobertura de un ítem contra el medicamento autorizado, el margen de 10 días respecto de la última dispensa, el tope mensual de 35 días y si hay un pedido en curso.';

-- ---------------------------------------------------------------------
-- 4) cob_enviar_formulario: acepta campos estructurados de dosis y envase
-- ---------------------------------------------------------------------
create or replace function public.cob_enviar_formulario(p_afiliado_id bigint, p_medicamentos jsonb, p_archivos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_unidades constant text[] := array['comprimidos', 'ml', 'ui', 'mg', 'mcg', 'unidades'];
  c_conc_unidades constant text[] := array['mg', 'mcg', 'g', 'ui_ml'];
  v_uid         uuid := (select auth.uid());
  v_activo      boolean;
  v_item        jsonb;
  v_orden       int;
  v_nombre      text;
  v_present     text;
  v_dosis       text;
  v_cambio      boolean;
  v_posologia   text;
  v_a_demanda   boolean;
  v_dosis_cant  numeric;
  v_dosis_unid  text;
  v_env_cant    numeric;
  v_env_unid    text;
  v_conc_val    numeric;
  v_conc_unid   text;
  v_meds        jsonb := '[]'::jsonb;
  v_ruta        text;
  v_mime        text;
  v_ext         text;
  v_tam         bigint;
  v_obj_mime    text;
  v_archivos    jsonb := '[]'::jsonb;
  v_rutas       text[] := '{}';
  v_claves      text[] := '{}';
  v_clave       text;
  v_id          bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;

  select a.activo into v_activo from public.cob_afiliados a where a.id = p_afiliado_id for update;
  if not found then
    raise exception 'afiliado_no_encontrado';
  end if;
  if not v_activo then
    raise exception 'afiliado_dado_de_baja';
  end if;
  if exists (select 1 from public.cob_formularios_solicitudes s where s.afiliado_id = p_afiliado_id and s.estado = 'pendiente') then
    raise exception 'formulario_en_espera';
  end if;

  if jsonb_typeof(p_medicamentos) is distinct from 'array' or jsonb_typeof(p_archivos) is distinct from 'array' then
    raise exception 'datos_invalidos';
  end if;
  if jsonb_array_length(p_medicamentos) = 0 then
    raise exception 'medicamentos_requeridos';
  end if;
  if jsonb_array_length(p_medicamentos) > 20 then
    raise exception 'demasiados_medicamentos';
  end if;
  if jsonb_array_length(p_archivos) = 0 then
    raise exception 'archivos_requeridos';
  end if;
  if jsonb_array_length(p_archivos) > 5 then
    raise exception 'demasiados_archivos';
  end if;

  for v_item, v_orden in select x, o from jsonb_array_elements(p_medicamentos) with ordinality t (x, o) loop
    perform private.cob_revisar_claves(v_item, array[
      'nombre_generico', 'presentacion', 'dosis_diaria', 'cambio_dosis', 'posologia',
      'a_demanda', 'dosis_cantidad', 'dosis_unidad', 'envase_cantidad', 'envase_unidad',
      'concentracion_valor', 'concentracion_unidad']);

    v_nombre := private.cob_texto(v_item, 'nombre_generico', 100, 'generico_invalido');
    if v_nombre is null or char_length(v_nombre) < 2 then
      raise exception 'generico_invalido';
    end if;
    v_present := private.cob_texto(v_item, 'presentacion', 90, 'presentacion_requerida');
    if v_present is null then
      raise exception 'presentacion_requerida';
    end if;
    v_dosis := private.cob_texto(v_item, 'dosis_diaria', 80, 'dosis_invalida');
    if v_dosis is null then
      raise exception 'dosis_invalida';
    end if;
    v_cambio := private.cob_booleano(v_item, 'cambio_dosis', null);
    if v_cambio is null then
      raise exception 'cambio_dosis_requerido';
    end if;
    v_posologia := private.cob_texto(v_item, 'posologia', 500, 'posologia_invalida', false);
    if v_posologia is null then
      raise exception 'posologia_invalida';
    end if;

    v_a_demanda := private.cob_booleano(v_item, 'a_demanda', false);
    v_dosis_cant := round(private.cob_numero(v_item, 'dosis_cantidad', 'dosis_valor_invalido'), 3);
    if v_dosis_cant is not null and (v_dosis_cant <= 0 or v_dosis_cant > 100000) then
      raise exception 'dosis_valor_invalido';
    end if;
    v_dosis_unid := private.cob_texto(v_item, 'dosis_unidad', 20, 'dosis_unidad_invalida');
    if v_dosis_unid is not null and not (v_dosis_unid = any (c_unidades)) then
      raise exception 'dosis_unidad_invalida';
    end if;
    if (v_dosis_cant is null) <> (v_dosis_unid is null) then
      raise exception 'dosis_valor_invalido';
    end if;
    if v_a_demanda and v_dosis_cant is not null then
      raise exception 'dosis_valor_invalido';
    end if;

    v_env_cant := round(private.cob_numero(v_item, 'envase_cantidad', 'envase_valor_invalido'), 3);
    if v_env_cant is not null and (v_env_cant <= 0 or v_env_cant > 100000) then
      raise exception 'envase_valor_invalido';
    end if;
    v_env_unid := private.cob_texto(v_item, 'envase_unidad', 20, 'envase_unidad_invalida');
    if v_env_unid is not null and not (v_env_unid = any (c_unidades)) then
      raise exception 'envase_unidad_invalida';
    end if;
    if (v_env_cant is null) <> (v_env_unid is null) then
      raise exception 'envase_valor_invalido';
    end if;

    v_conc_val := round(private.cob_numero(v_item, 'concentracion_valor', 'concentracion_invalida'), 3);
    if v_conc_val is not null and (v_conc_val <= 0 or v_conc_val > 100000) then
      raise exception 'concentracion_invalida';
    end if;
    v_conc_unid := private.cob_texto(v_item, 'concentracion_unidad', 20, 'concentracion_invalida');
    if v_conc_unid is not null and not (v_conc_unid = any (c_conc_unidades)) then
      raise exception 'concentracion_invalida';
    end if;
    if (v_conc_val is null) <> (v_conc_unid is null) then
      raise exception 'concentracion_invalida';
    end if;

    v_clave := private.cob_clave(btrim(v_nombre)) || '|' || private.cob_clave(btrim(v_present)) || '|'
            || private.cob_clave(btrim(v_dosis)) || '|' || private.cob_clave(btrim(v_posologia));
    if v_clave = any (v_claves) then
      raise exception 'medicamento_repetido';
    end if;
    v_claves := v_claves || v_clave;
    v_meds := v_meds || jsonb_build_object(
      'orden', v_orden, 'nombre', v_nombre, 'presentacion', v_present,
      'dosis', v_dosis, 'cambio', v_cambio, 'posologia', v_posologia,
      'a_demanda', v_a_demanda, 'dosis_cantidad', v_dosis_cant, 'dosis_unidad', v_dosis_unid,
      'envase_cantidad', v_env_cant, 'envase_unidad', v_env_unid,
      'concentracion_valor', v_conc_val, 'concentracion_unidad', v_conc_unid);
  end loop;

  for v_item, v_orden in select x, o from jsonb_array_elements(p_archivos) with ordinality t (x, o) loop
    perform private.cob_revisar_claves(v_item, array['ruta', 'nombre', 'mime']);
    v_ruta := private.cob_texto(v_item, 'ruta', 200, 'adjunto_invalido');
    v_mime := private.cob_texto(v_item, 'mime', 40, 'adjunto_invalido');
    v_ext := (private.cob_partes_ruta_formulario(v_ruta))[2];
    if v_ext is null or v_mime is null or not ((v_mime, v_ext) in (
         ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
      raise exception 'adjunto_invalido';
    end if;
    select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
      into v_tam, v_obj_mime
      from storage.objects o
     where o.bucket_id = 'coberturas-formularios'
       and o.name = v_ruta
       and coalesce(o.owner_id, o.owner::text) = v_uid::text;
    if not found then
      raise exception 'adjunto_no_encontrado';
    end if;
    if v_ruta = any (v_rutas) or exists (select 1 from public.cob_formularios_archivos f where f.ruta = v_ruta) then
      raise exception 'adjunto_usado';
    end if;
    if v_tam is null or v_tam < 1 or v_obj_mime is distinct from v_mime then
      raise exception 'adjunto_invalido';
    end if;
    if v_tam > 4194304 then
      raise exception 'adjunto_grande';
    end if;
    if jsonb_typeof(v_item -> 'nombre') is distinct from 'string' then
      raise exception 'datos_invalidos';
    end if;
    v_nombre := left(btrim(regexp_replace(v_item ->> 'nombre', '[[:cntrl:]/\\]', '', 'g')), 120);
    if v_nombre in ('', '.', '..') then
      v_nombre := 'archivo.' || v_ext;
    end if;
    v_rutas := v_rutas || v_ruta;
    v_archivos := v_archivos || jsonb_build_object('orden', v_orden, 'ruta', v_ruta, 'mime', v_mime, 'bytes', v_tam, 'nombre', v_nombre);
  end loop;

  begin
    insert into public.cob_formularios_solicitudes (afiliado_id, cargado_por, cargado_por_nombre)
    values (p_afiliado_id, v_uid, private.cob_nombre_perfil(v_uid))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'formulario_en_espera';
  end;

  insert into public.cob_formularios_medicamentos (
    solicitud_id, orden, nombre_generico, presentacion, dosis_diaria, cambio_dosis, posologia,
    a_demanda, dosis_cantidad, dosis_unidad, envase_cantidad, envase_unidad,
    concentracion_valor, concentracion_unidad
  )
  select v_id, m.orden, m.nombre, m.presentacion, m.dosis, m.cambio, m.posologia,
         m.a_demanda, m.dosis_cantidad, m.dosis_unidad, m.envase_cantidad, m.envase_unidad,
         m.concentracion_valor, m.concentracion_unidad
    from jsonb_to_recordset(v_meds) as m (
      orden smallint, nombre text, presentacion text, dosis text, cambio boolean, posologia text,
      a_demanda boolean, dosis_cantidad numeric, dosis_unidad text, envase_cantidad numeric, envase_unidad text,
      concentracion_valor numeric, concentracion_unidad text)
   order by m.orden;

  begin
    insert into public.cob_formularios_archivos (solicitud_id, orden, ruta, mime, bytes, nombre)
    select v_id, f.orden, f.ruta, f.mime, f.bytes, f.nombre
      from jsonb_to_recordset(v_archivos) as f (orden smallint, ruta text, mime text, bytes integer, nombre text)
     order by f.orden;
  exception when unique_violation then
    raise exception 'adjunto_usado';
  end;

  return v_id;
end;
$$;
revoke execute on function public.cob_enviar_formulario(bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.cob_enviar_formulario(bigint, jsonb, jsonb) to authenticated;
comment on function public.cob_enviar_formulario(bigint, jsonb, jsonb) is
  'Crea una solicitud de formulario de cronicidad pendiente para el médico (1 a 20 medicamentos con dosis y envase estructurados opcionales, 1 a 5 archivos). Solo con gestiona_coberturas.';

-- ---------------------------------------------------------------------
-- 5) cob_formulario_detalle: incluye dosis y envase estructurados para el médico
-- ---------------------------------------------------------------------
create or replace function public.cob_formulario_detalle(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_sol   public.cob_formularios_solicitudes%rowtype;
  v_corte timestamptz;
begin
  if not (select private.autoriza_formularios()) then
    raise exception 'no_autorizado';
  end if;
  select * into v_sol from public.cob_formularios_solicitudes s where s.id = p_id and s.estado <> 'cancelado';
  if not found then
    raise exception 'solicitud_no_encontrada';
  end if;
  v_corte := coalesce(v_sol.decidido_en, now());

  insert into public.cob_formularios_accesos (solicitud_id, perfil_id, perfil_nombre)
  values (v_sol.id, v_uid, private.cob_nombre_perfil(v_uid));

  return jsonb_build_object(
    'solicitud', jsonb_build_object(
      'id', v_sol.id, 'estado', v_sol.estado, 'cargado_por', v_sol.cargado_por_nombre, 'cargado_en', v_sol.cargado_en,
      'decidido_por', v_sol.decidido_por_nombre, 'decidido_en', v_sol.decidido_en, 'motivo_rechazo', v_sol.motivo_rechazo,
      'propia', v_sol.cargado_por = v_uid),
    'afiliado', (
      select jsonb_build_object(
               'nombre', a.apellido_nombre, 'dni', a.dni, 'confidencial', a.es_confidencial, 'codigo', a.codigo_confidencial,
               'obra_social', (select o.nombre from public.cob_obras_sociales o where o.id = a.obra_social_id),
               'ente', a.ente,
               'entidad', a.entidad,
               'programas', coalesce((
                 select jsonb_agg(jsonb_build_object('programa', p.programa, 'diagnostico', p.diagnostico) order by p.id)
                   from public.cob_afiliado_programas p where p.afiliado_id = a.id), '[]'::jsonb))
        from public.cob_afiliados a where a.id = v_sol.afiliado_id),
    'medicamentos', (
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'nombre_generico', m.nombre_generico, 'presentacion', m.presentacion, 'dosis_diaria', m.dosis_diaria,
               'cambio_dosis', m.cambio_dosis, 'posologia', m.posologia,
               'a_demanda', m.a_demanda, 'dosis_cantidad', m.dosis_cantidad, 'dosis_unidad', m.dosis_unidad,
               'envase_cantidad', m.envase_cantidad, 'envase_unidad', m.envase_unidad,
               'concentracion_valor', m.concentracion_valor, 'concentracion_unidad', m.concentracion_unidad) order by m.orden)
        from public.cob_formularios_medicamentos m where m.solicitud_id = v_sol.id),
    'archivos', (
      select jsonb_agg(jsonb_build_object('id', f.id, 'nombre', f.nombre, 'mime', f.mime, 'bytes', f.bytes) order by f.orden)
        from public.cob_formularios_archivos f where f.solicitud_id = v_sol.id),
    'formulario_anterior', (
      select jsonb_build_object(
               'fecha', c.fecha, 'vence', (c.fecha + interval '6 months')::date,
               'estado', public.cob_estado_cronicidad(c.fecha, private.hoy_ar()))
        from public.cob_formularios_cronicidad c
       where c.afiliado_id = v_sol.afiliado_id and c.id is distinct from v_sol.formulario_id and c.cargado_en <= v_corte
       order by c.fecha desc, c.id desc
       limit 1),
    'medicacion_anterior', private.cob_medicacion_anterior(v_sol.id, v_sol.afiliado_id, v_corte));
end;
$$;
revoke execute on function public.cob_formulario_detalle(bigint) from public, anon, authenticated;
grant execute on function public.cob_formulario_detalle(bigint) to authenticated;
comment on function public.cob_formulario_detalle(bigint) is
  'Detalle de una solicitud para el médico (incluye dosis y envase estructurados de cada medicamento). CADA llamada queda anotada en cob_formularios_accesos. Solo con autoriza_formularios.';

-- ---------------------------------------------------------------------
-- 6) cob_control_items y cob_controlar_medicacion: suman cobertura de dosis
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

    v_cobertura := null;
    v_med_extra := null;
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
          p_afiliado_id, v_med_id, v_cantidad, v_env_cant, v_env_unid, v_conc_val, v_conc_unid, p_hoy);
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
      'cobertura', v_cobertura));
  end loop;
  return v_salida;
end;
$$;
revoke execute on function private.cob_control_items(bigint, jsonb, date) from public, anon, authenticated;
comment on function private.cob_control_items(bigint, jsonb, date) is
  'Controla cada ítem contra el último formulario autorizado (droga + cobertura en días por dosis diaria y entregas previas). Una sola regla para vista previa y cob_crear_pedido.';

create or replace function public.cob_controlar_medicacion(p_afiliado_id bigint, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_unidades constant text[] := array['comprimidos', 'ml', 'ui', 'mg', 'mcg', 'unidades'];
  c_conc_unidades constant text[] := array['mg', 'mcg', 'g', 'ui_ml'];
  v_item jsonb;
  v_droga bigint;
  v_cant numeric;
  v_env_cant numeric;
  v_env_unid text;
  v_conc_val numeric;
  v_conc_unid text;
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
    perform private.cob_revisar_claves(v_item, array[
      'droga_id', 'descripcion', 'cantidad', 'envase_cantidad', 'envase_unidad',
      'concentracion_valor', 'concentracion_unidad']);
    v_droga := private.cob_id_opcional(v_item, 'droga_id', 'droga_no_encontrada');
    if v_droga is not null and not exists (select 1 from public.cob_drogas d where d.id = v_droga) then
      raise exception 'droga_no_encontrada';
    end if;
    v_cant := round(private.cob_numero(v_item, 'cantidad', 'datos_invalidos'), 2);
    if v_cant is not null and (v_cant <= 0 or v_cant > 10000) then
      raise exception 'datos_invalidos';
    end if;
    v_env_cant := round(private.cob_numero(v_item, 'envase_cantidad', 'datos_invalidos'), 3);
    if v_env_cant is not null and (v_env_cant <= 0 or v_env_cant > 100000) then
      raise exception 'datos_invalidos';
    end if;
    v_env_unid := private.cob_texto(v_item, 'envase_unidad', 20, 'datos_invalidos');
    if v_env_unid is not null and not (v_env_unid = any (c_unidades)) then
      raise exception 'datos_invalidos';
    end if;
    if (v_env_cant is null) <> (v_env_unid is null) then
      raise exception 'datos_invalidos';
    end if;
    v_conc_val := round(private.cob_numero(v_item, 'concentracion_valor', 'datos_invalidos'), 3);
    if v_conc_val is not null and (v_conc_val <= 0 or v_conc_val > 100000) then
      raise exception 'datos_invalidos';
    end if;
    v_conc_unid := private.cob_texto(v_item, 'concentracion_unidad', 20, 'datos_invalidos');
    if v_conc_unid is not null and not (v_conc_unid = any (c_conc_unidades)) then
      raise exception 'datos_invalidos';
    end if;
    if (v_conc_val is null) <> (v_conc_unid is null) then
      raise exception 'datos_invalidos';
    end if;

    v_limpios := v_limpios || jsonb_build_array(jsonb_build_object(
      'droga_id', v_droga,
      'descripcion', private.cob_texto(v_item, 'descripcion', 200, 'descripcion_invalida'),
      'cantidad', coalesce(v_cant, 1),
      'envase_cantidad', v_env_cant,
      'envase_unidad', v_env_unid,
      'concentracion_valor', v_conc_val,
      'concentracion_unidad', v_conc_unid));
  end loop;
  return private.cob_control_items(p_afiliado_id, v_limpios, private.hoy_ar());
end;
$$;
revoke execute on function public.cob_controlar_medicacion(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_controlar_medicacion(bigint, jsonb) to authenticated;
comment on function public.cob_controlar_medicacion(bigint, jsonb) is
  'Solo lectura: controla ítems {droga_id, descripcion, cantidad?, envase_cantidad?, envase_unidad?, concentracion_valor?, concentracion_unidad?} contra el último formulario autorizado y entregas previas. Solo con gestiona_coberturas.';

-- ---------------------------------------------------------------------
-- 7) cob_crear_pedido: guarda envase y cobertura calculada en cada ítem
-- ---------------------------------------------------------------------
create or replace function public.cob_crear_pedido(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_unidades constant text[] := array['comprimidos', 'ml', 'ui', 'mg', 'mcg', 'unidades'];
  c_conc_unidades constant text[] := array['mg', 'mcg', 'g', 'ui_ml'];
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
  v_env_cant      numeric;
  v_env_unid      text;
  v_conc_val      numeric;
  v_conc_unid     text;
  v_droga_ids     bigint[] := '{}';
  v_descs         text[] := '{}';
  v_cants         numeric[] := '{}';
  v_cants_aut     numeric[] := '{}';
  v_labs          text[] := '{}';
  v_surs          boolean[] := '{}';
  v_env_cants     numeric[] := '{}';
  v_env_unids     text[] := '{}';
  v_conc_vals     numeric[] := '{}';
  v_conc_unids    text[] := '{}';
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
      'droga_id', 'descripcion', 'cantidad', 'cantidad_autorizada', 'laboratorio', 'aplica_sur',
      'envase_cantidad', 'envase_unidad', 'concentracion_valor', 'concentracion_unidad']);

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

    v_env_cant := round(private.cob_numero(v_item, 'envase_cantidad', 'cantidad_item_invalida'), 3);
    if v_env_cant is not null and (v_env_cant <= 0 or v_env_cant > 100000) then
      raise exception 'cantidad_item_invalida';
    end if;
    v_env_unid := private.cob_texto(v_item, 'envase_unidad', 20, 'datos_invalidos');
    if v_env_unid is not null and not (v_env_unid = any (c_unidades)) then
      raise exception 'datos_invalidos';
    end if;
    if (v_env_cant is null) <> (v_env_unid is null) then
      raise exception 'datos_invalidos';
    end if;

    v_conc_val := round(private.cob_numero(v_item, 'concentracion_valor', 'datos_invalidos'), 3);
    if v_conc_val is not null and (v_conc_val <= 0 or v_conc_val > 100000) then
      raise exception 'datos_invalidos';
    end if;
    v_conc_unid := private.cob_texto(v_item, 'concentracion_unidad', 20, 'datos_invalidos');
    if v_conc_unid is not null and not (v_conc_unid = any (c_conc_unidades)) then
      raise exception 'datos_invalidos';
    end if;
    if (v_conc_val is null) <> (v_conc_unid is null) then
      raise exception 'datos_invalidos';
    end if;

    v_droga_ids := v_droga_ids || v_droga_id;
    v_descs := v_descs || v_desc;
    v_cants := v_cants || v_cant;
    v_cants_aut := v_cants_aut || v_cant_aut;
    v_labs := v_labs || v_lab;
    v_surs := v_surs || v_sur_item;
    v_env_cants := v_env_cants || v_env_cant;
    v_env_unids := v_env_unids || v_env_unid;
    v_conc_vals := v_conc_vals || v_conc_val;
    v_conc_unids := v_conc_unids || v_conc_unid;
    v_para_control := v_para_control || jsonb_build_array(jsonb_build_object(
      'droga_id', v_droga_id, 'descripcion', v_desc, 'cantidad', v_cant,
      'envase_cantidad', v_env_cant, 'envase_unidad', v_env_unid,
      'concentracion_valor', v_conc_val, 'concentracion_unidad', v_conc_unid));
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
    envase_cantidad, envase_unidad, concentracion_valor, concentracion_unidad,
    control_estado, control_motivo, control_solicitud_id, control_medicamento_id, control_en_pendiente,
    cobertura_dias, cobertura_estado, cobertura_pedido_anterior_id, cobertura_hasta_anterior
  )
  select v_id, t.droga_id, t.descripcion, t.cantidad, t.cantidad_autorizada, t.laboratorio, t.aplica_sur,
         t.envase_cantidad, t.envase_unidad, t.concentracion_valor, t.concentracion_unidad,
         c.j ->> 'estado', c.j ->> 'motivo', (c.j ->> 'solicitud_id')::bigint,
         (c.j ->> 'medicamento_id')::bigint, (c.j ->> 'en_pendiente')::boolean,
         ((c.j -> 'cobertura') ->> 'dias')::integer,
         (c.j -> 'cobertura') ->> 'estado',
         (((c.j -> 'cobertura') -> 'anterior') ->> 'pedido_id')::bigint,
         (((c.j -> 'cobertura') -> 'anterior') ->> 'hasta')::date
    from unnest(
      v_droga_ids, v_descs, v_cants, v_cants_aut, v_labs, v_surs,
      v_env_cants, v_env_unids, v_conc_vals, v_conc_unids
    ) with ordinality as t (
      droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur,
      envase_cantidad, envase_unidad, concentracion_valor, concentracion_unidad, n
    )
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
  'Crea un pedido con sus ítems en estado recibida, fecha_recepcion fija en hoy (Argentina), controla cada droga y calcula/guarda la cobertura en días según dosis diaria y entregas previas. Solo con gestiona_coberturas.';
