-- =====================================================================
-- Coberturas especiales, etapa 1: importador del padrón (02/12)
-- Qué hace:
--   1. cob_medicacion_habitual.aplica_sur: la línea de medicación está en
--      la hoja "RECUPERO SUR" del Excel (se recupera por el SUR).
--   2. cob_importar_padron(p_lote jsonb): carga un lote (hasta 100) de
--      afiliados ya limpios por el navegador. IDEMPOTENTE por DNI: volver a
--      importar el mismo archivo no duplica afiliados, programas,
--      formularios con la misma fecha ni líneas de medicación con la misma
--      descripción. Cada afiliado va en su propia subtransacción: si uno
--      falla, los demás igual se cargan y se informa su posición y un código
--      (nunca el DNI ni el nombre).
-- Reglas al importar sobre un afiliado que ya existe (no se pisa lo que se
-- cargó a mano):
--   - nombre, circuito, lugar de retiro y "activo" no se tocan;
--   - CUIL, condición, obra social, plan, provincia y localidad solo se
--     completan si estaban vacíos;
--   - los programas se SUMAN (no se reemplazan) y el diagnóstico y el
--     porcentaje solo se completan si estaban vacíos;
--   - las notas se SUMAN línea por línea (si la línea completa ya está, no se repite);
--   - un afiliado que el Excel marca confidencial (HIV) pasa a confidencial;
--     uno ya confidencial no deja de serlo;
--   - la obra social se busca por nombre (sin tildes ni mayúsculas) y, si no
--     está en el catálogo, se crea.
-- Datos de salud: mismas condiciones que la migración del padrón (permiso
-- gestiona_coberturas, nada en logs). No cambia ninguna política ni tabla
-- salvo la columna nueva.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Marca SUR de la medicación habitual
-- ---------------------------------------------------------------------
alter table public.cob_medicacion_habitual
  add column aplica_sur boolean not null default false;
comment on column public.cob_medicacion_habitual.aplica_sur is
  'La línea figuraba en la hoja RECUPERO SUR del Excel del padrón: se recupera por el SUR. La pone el importador (cob_importar_padron); la edición manual no la cambia.';

-- ---------------------------------------------------------------------
-- 2) Importar un afiliado (lo llama solo cob_importar_padron)
-- ---------------------------------------------------------------------
-- Devuelve {resultado: creado|actualizado|sin_cambios, notas_omitidas: n}.
-- Todo error es un código corto (raise exception 'codigo').
create or replace function private.cob_importar_afiliado(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dni        text;
  v_cuil       text;
  v_nombre     text;
  v_conf       boolean;
  v_codigo     text;
  v_condicion  text;
  v_os_nombre  text;
  v_os_id      bigint;
  v_plan       text;
  v_provincia  text;
  v_localidad  text;
  v_sin_fecha  boolean;
  v_notas_item text;
  v_e          public.cob_afiliados%rowtype;
  v_existe     boolean;
  v_id         bigint;
  v_notas      text;
  v_omitidas   int := 0;
  v_linea      text;
  v_candidata  text;
  v_programa   jsonb;
  v_prog       text;
  v_porc       numeric;
  v_progs      text[] := '{}';
  v_diags      text[] := '{}';
  v_porcs      smallint[] := '{}';
  v_merged     jsonb;
  v_fechas     date[] := '{}';
  v_fecha      date;
  v_texto      text;
  v_descs      text[] := '{}';
  v_surs       boolean[] := '{}';
  v_elem       jsonb;
  v_desc       text;
  v_med_id     bigint;
  v_med_sur    boolean;
  v_actual     jsonb;
  v_nuevo      jsonb;
  v_cambio     boolean := false;
  v_flag       boolean;
  v_i          int;
begin
  perform private.cob_revisar_claves(p_datos, array[
    'dni', 'cuil', 'apellido_nombre', 'es_confidencial', 'codigo_confidencial', 'condicion', 'obra_social',
    'plan', 'provincia', 'localidad', 'notas', 'formularios', 'formulario_sin_fecha', 'programas', 'medicaciones']);

  v_dni := private.cob_texto(p_datos, 'dni', 20, 'dni_invalido');
  if v_dni is null or v_dni !~ '^[1-9][0-9]{6,7}$' then
    raise exception 'dni_invalido';
  end if;
  v_cuil := private.cob_texto(p_datos, 'cuil', 20, 'cuil_invalido');
  v_nombre := private.cob_texto(p_datos, 'apellido_nombre', 120, 'nombre_afiliado_invalido');
  v_conf := private.cob_booleano(p_datos, 'es_confidencial', false);
  v_codigo := upper(private.cob_texto(p_datos, 'codigo_confidencial', 20, 'codigo_invalido'));
  v_condicion := private.cob_texto(p_datos, 'condicion', 20, 'condicion_invalida');
  v_plan := private.cob_texto(p_datos, 'plan', 60, 'plan_invalido');
  v_provincia := private.cob_texto(p_datos, 'provincia', 60, 'provincia_invalida');
  v_localidad := private.cob_texto(p_datos, 'localidad', 80, 'localidad_invalida');
  v_notas_item := private.cob_texto(p_datos, 'notas', 5000, 'notas_largas', false);
  v_sin_fecha := private.cob_booleano(p_datos, 'formulario_sin_fecha', false);

  -- Obra social: por nombre; si no está en el catálogo, se crea.
  v_os_nombre := private.cob_texto(p_datos, 'obra_social', 80, 'obra_social_no_encontrada');
  if v_os_nombre is not null then
    if char_length(v_os_nombre) < 2 or v_os_nombre ~ '[\r\n]' then
      raise exception 'obra_social_no_encontrada';
    end if;
    select o.id into v_os_id from public.cob_obras_sociales o
     where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
    if v_os_id is null then
      begin
        insert into public.cob_obras_sociales (nombre) values (v_os_nombre) returning id into v_os_id;
      exception when unique_violation then
        -- Otro lote la creó justo antes: se vuelve a leer en lugar de fallar.
        select o.id into v_os_id from public.cob_obras_sociales o
         where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
        if v_os_id is null then
          raise exception 'obra_social_no_encontrada';
        end if;
      end;
    end if;
  end if;

  -- Programas: lista (puede estar vacía) de {programa, diagnostico, porcentaje}.
  if jsonb_typeof(p_datos -> 'programas') is distinct from 'array' or jsonb_array_length(p_datos -> 'programas') > 20 then
    raise exception 'datos_invalidos';
  end if;
  for v_programa in select x from jsonb_array_elements(p_datos -> 'programas') x loop
    perform private.cob_revisar_claves(v_programa, array['programa', 'diagnostico', 'porcentaje']);
    v_prog := private.cob_texto(v_programa, 'programa', 30, 'programa_invalido');
    if v_prog is null then
      raise exception 'programa_invalido';
    end if;
    if v_prog = any (v_progs) then
      raise exception 'programa_repetido';
    end if;
    v_porc := private.cob_numero(v_programa, 'porcentaje', 'porcentaje_invalido');
    if v_porc is not null and (v_porc <> trunc(v_porc) or v_porc < 1 or v_porc > 100) then
      raise exception 'porcentaje_invalido';
    end if;
    v_progs := v_progs || v_prog;
    v_diags := v_diags || private.cob_texto(v_programa, 'diagnostico', 200, 'diagnostico_invalido');
    v_porcs := v_porcs || v_porc::smallint;
  end loop;

  -- Formularios: lista de fechas AAAA-MM-DD (desde 2000, no futuras).
  if jsonb_typeof(coalesce(p_datos -> 'formularios', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_datos -> 'formularios', '[]'::jsonb)) > 20 then
    raise exception 'datos_invalidos';
  end if;
  for v_elem in select x from jsonb_array_elements(coalesce(p_datos -> 'formularios', '[]'::jsonb)) x loop
    if jsonb_typeof(v_elem) <> 'string' or (v_elem #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'fecha_invalida';
    end if;
    begin
      v_fecha := (v_elem #>> '{}')::date;
    exception when others then
      raise exception 'fecha_invalida';
    end;
    if v_fecha < date '2000-01-01' then
      raise exception 'fecha_invalida';
    end if;
    if v_fecha > private.hoy_ar() then
      raise exception 'fecha_futura';
    end if;
    if not (v_fecha = any (v_fechas)) then
      v_fechas := v_fechas || v_fecha;
    end if;
  end loop;

  -- Medicaciones: lista de {descripcion, aplica_sur}.
  if jsonb_typeof(coalesce(p_datos -> 'medicaciones', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_datos -> 'medicaciones', '[]'::jsonb)) > 50 then
    raise exception 'datos_invalidos';
  end if;
  for v_elem in select x from jsonb_array_elements(coalesce(p_datos -> 'medicaciones', '[]'::jsonb)) x loop
    perform private.cob_revisar_claves(v_elem, array['descripcion', 'aplica_sur']);
    v_texto := private.cob_texto(v_elem, 'descripcion', 200, 'descripcion_invalida');
    if v_texto is null or char_length(v_texto) < 2 then
      raise exception 'descripcion_invalida';
    end if;
    v_descs := v_descs || v_texto;
    v_surs := v_surs || private.cob_booleano(v_elem, 'aplica_sur', false);
  end loop;

  select * into v_e from public.cob_afiliados a where a.dni = v_dni for update;
  v_existe := found;
  v_id := case when v_existe then v_e.id else null end;

  -- Notas: se suman línea por línea, sin repetir las que ya están.
  v_notas := case when v_existe then v_e.notas else null end;
  for v_linea in select nullif(btrim(l), '') from unnest(string_to_array(coalesce(v_notas_item, ''), E'\n')) l loop
    -- Se compara la línea completa (no un pedazo de otra).
    continue when v_linea is null
      or exists (select 1 from unnest(string_to_array(coalesce(v_notas, ''), E'\n')) e where btrim(e) = v_linea);
    v_candidata := case when v_notas is null then v_linea else v_notas || E'\n' || v_linea end;
    if char_length(v_candidata) <= 1000 then
      v_notas := v_candidata;
    else
      v_omitidas := v_omitidas + 1;
    end if;
  end loop;

  -- Programas: los del Excel se suman a los que ya tiene.
  select coalesce(jsonb_agg(jsonb_build_object('programa', m.programa, 'diagnostico', m.diagnostico, 'porcentaje', m.porcentaje) order by m.programa), '[]'::jsonb)
    into v_merged
    from (select coalesce(e.programa, n.programa) as programa,
                 coalesce(e.diagnostico, n.diagnostico) as diagnostico,
                 coalesce(e.porcentaje, n.porcentaje) as porcentaje
            from (select p.programa, p.diagnostico, p.porcentaje
                    from public.cob_afiliado_programas p where p.afiliado_id = v_id) e
            full join unnest(v_progs, v_diags, v_porcs) as n (programa, diagnostico, porcentaje)
              on n.programa = e.programa) m;

  -- "SI" sin fecha: solo si el afiliado no tiene ningún formulario (ni viene uno con fecha).
  v_flag := case when v_existe then v_e.formulario_sin_fecha else false end;
  if v_sin_fecha and cardinality(v_fechas) = 0 and not v_flag
     and not exists (select 1 from public.cob_formularios_cronicidad f where f.afiliado_id = v_id) then
    v_flag := true;
  end if;

  v_nuevo := jsonb_build_object(
    'dni', v_dni,
    'cuil', case when v_existe then coalesce(v_e.cuil, v_cuil) else v_cuil end,
    'cuil_titular', case when v_existe then v_e.cuil_titular else null end,
    'apellido_nombre', case when v_existe then v_e.apellido_nombre else v_nombre end,
    'es_confidencial', case when v_existe then (v_e.es_confidencial or v_conf) else v_conf end,
    'codigo_confidencial', case when v_existe then coalesce(v_e.codigo_confidencial, v_codigo) else v_codigo end,
    'condicion', case when v_existe then coalesce(v_e.condicion, v_condicion) else v_condicion end,
    'obra_social_id', case when v_existe then coalesce(v_e.obra_social_id, v_os_id) else v_os_id end,
    'plan', case when not v_existe then v_plan
                 when v_e.plan is not null then v_e.plan
                 when v_e.obra_social_id is null or v_e.obra_social_id = v_os_id then v_plan
                 else null end,
    'provincia', case when v_existe then coalesce(v_e.provincia, v_provincia) else v_provincia end,
    'localidad', case when v_existe then coalesce(v_e.localidad, v_localidad) else v_localidad end,
    'circuito', case when v_existe then v_e.circuito else 'estandar' end,
    'lugar_retiro', case when v_existe then v_e.lugar_retiro else null end,
    'activo', case when v_existe then v_e.activo else true end,
    'notas', v_notas,
    'formulario_sin_fecha', v_flag,
    'programas', v_merged);

  if not v_existe then
    v_id := public.cob_guardar_afiliado(null, v_nuevo);
    v_cambio := true;
  else
    -- Lo que hay hoy, con las mismas claves: si es igual, no se escribe nada.
    select jsonb_build_object(
      'dni', v_e.dni, 'cuil', v_e.cuil, 'cuil_titular', v_e.cuil_titular, 'apellido_nombre', v_e.apellido_nombre,
      'es_confidencial', v_e.es_confidencial, 'codigo_confidencial', v_e.codigo_confidencial, 'condicion', v_e.condicion,
      'obra_social_id', v_e.obra_social_id, 'plan', v_e.plan, 'provincia', v_e.provincia, 'localidad', v_e.localidad,
      'circuito', v_e.circuito, 'lugar_retiro', v_e.lugar_retiro, 'activo', v_e.activo, 'notas', v_e.notas,
      'formulario_sin_fecha', v_e.formulario_sin_fecha,
      'programas', coalesce((select jsonb_agg(jsonb_build_object('programa', p.programa, 'diagnostico', p.diagnostico, 'porcentaje', p.porcentaje) order by p.programa)
                               from public.cob_afiliado_programas p where p.afiliado_id = v_e.id), '[]'::jsonb))
      into v_actual;
    if v_actual is distinct from v_nuevo then
      perform public.cob_guardar_afiliado(v_id, v_nuevo);
      v_cambio := true;
    end if;
  end if;

  -- Formularios: uno por fecha; si esa fecha ya está cargada, no se repite.
  foreach v_fecha in array v_fechas loop
    if not exists (select 1 from public.cob_formularios_cronicidad f where f.afiliado_id = v_id and f.fecha = v_fecha) then
      perform public.cob_registrar_formulario(v_id, v_fecha);
      v_cambio := true;
    end if;
  end loop;

  -- Medicación habitual: una línea por descripción (sin tildes ni mayúsculas).
  for v_i in 1 .. coalesce(cardinality(v_descs), 0) loop
    v_desc := private.limpiar_texto(v_descs[v_i]);
    v_med_sur := v_surs[v_i];
    select m.id into v_med_id from public.cob_medicacion_habitual m
     where m.afiliado_id = v_id and private.cob_clave(m.descripcion) = private.cob_clave(v_desc)
     order by m.id limit 1;
    if v_med_id is null then
      v_med_id := public.cob_guardar_medicacion(null, v_id, null, v_desc, null, false);
      if v_med_sur then
        update public.cob_medicacion_habitual m set aplica_sur = true where m.id = v_med_id;
      end if;
      v_cambio := true;
    elsif v_med_sur then
      update public.cob_medicacion_habitual m set aplica_sur = true where m.id = v_med_id and not m.aplica_sur;
      if found then
        v_cambio := true;
      end if;
    end if;
    v_med_id := null;
  end loop;

  return jsonb_build_object(
    'resultado', case when not v_existe then 'creado' when v_cambio then 'actualizado' else 'sin_cambios' end,
    'notas_omitidas', v_omitidas);
end;
$$;
revoke execute on function private.cob_importar_afiliado(jsonb) from public, anon, authenticated;
comment on function private.cob_importar_afiliado(jsonb) is
  'Importa UN afiliado del Excel del padrón (alta, o suma sobre el existente sin pisar lo cargado a mano). Lo llama solo cob_importar_padron, que ya revisó el permiso. Idempotente por DNI.';

-- ---------------------------------------------------------------------
-- 3) La RPC pública
-- ---------------------------------------------------------------------
-- p_lote: arreglo de 1 a 100 afiliados (claves: dni, cuil, apellido_nombre,
-- es_confidencial, codigo_confidencial, condicion, obra_social, plan,
-- provincia, localidad, notas, formularios, formulario_sin_fecha, programas,
-- medicaciones). Devuelve {creados, actualizados, sin_cambios, con_problemas,
-- notas_omitidas, problemas: [{indice, codigo}]}; "indice" es la posición
-- (desde 1) en el lote.
create or replace function public.cob_importar_padron(p_lote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item       jsonb;
  v_indice     int := 0;
  v_creados    int := 0;
  v_actualiz   int := 0;
  v_sin_camb   int := 0;
  v_omitidas   int := 0;
  v_problemas  jsonb := '[]'::jsonb;
  v_res        jsonb;
  v_codigo     text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if p_lote is null or jsonb_typeof(p_lote) <> 'array' or jsonb_array_length(p_lote) = 0 then
    raise exception 'lote_invalido';
  end if;
  if jsonb_array_length(p_lote) > 100 then
    raise exception 'lote_muy_grande';
  end if;

  for v_item in select x from jsonb_array_elements(p_lote) x loop
    v_indice := v_indice + 1;
    begin
      v_res := private.cob_importar_afiliado(v_item);
      case v_res ->> 'resultado'
        when 'creado' then v_creados := v_creados + 1;
        when 'actualizado' then v_actualiz := v_actualiz + 1;
        else v_sin_camb := v_sin_camb + 1;
      end case;
      v_omitidas := v_omitidas + (v_res ->> 'notas_omitidas')::int;
    exception when others then
      -- Solo el código corto: lo que no es de los nuestros no se muestra.
      v_codigo := case when sqlerrm ~ '^[a-z][a-z_]{2,40}$' then sqlerrm else 'error_interno' end;
      v_problemas := v_problemas || jsonb_build_object('indice', v_indice, 'codigo', v_codigo);
    end;
  end loop;

  return jsonb_build_object(
    'creados', v_creados,
    'actualizados', v_actualiz,
    'sin_cambios', v_sin_camb,
    'con_problemas', jsonb_array_length(v_problemas),
    'notas_omitidas', v_omitidas,
    'problemas', v_problemas);
end;
$$;
revoke execute on function public.cob_importar_padron(jsonb) from public, anon, authenticated;
grant execute on function public.cob_importar_padron(jsonb) to authenticated;
comment on function public.cob_importar_padron(jsonb) is
  'Importa un lote (1 a 100) de afiliados del Excel del padrón. Idempotente por DNI: no duplica afiliados, programas, formularios de la misma fecha ni medicación de la misma descripción, y no pisa lo cargado a mano. Cada afiliado va aparte: los que fallan se informan por posición y código. Solo con gestiona_coberturas. Códigos del lote: no_autorizado, lote_invalido, lote_muy_grande. Por afiliado: los de cob_guardar_afiliado, cob_registrar_formulario y cob_guardar_medicacion, más error_interno.';
