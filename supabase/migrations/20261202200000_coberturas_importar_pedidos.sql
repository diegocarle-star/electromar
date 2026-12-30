-- =====================================================================
-- Coberturas especiales, etapa 2 (tarea 2.3): importador de pedidos (02/12)
-- Qué hace:
--   1. cob_pedidos.importacion_clave (text, única cuando no es null): clave
--      determinista sin PII para que reimportar el Excel de cotizaciones
--      sea 100 % idempotente sin duplicar pedidos, ítems ni cotizaciones.
--   2. private.cob_importar_pedido(p_datos jsonb) + public.cob_importar_pedidos(p_lote jsonb):
--      importa un lote (1..100) con exigir gestiona_coberturas() primero,
--      subtransacción aislada por fila, vinculación al afiliado existente
--      sin modificar el padrón, o alta mínima del afiliado histórico ausente
--      (bloqueando HIV nuevo sin código), creación idempotente de droguerías
--      y carga de ítems, cotizaciones y evento inicial.
--
-- DATOS DE SALUD: solo quien tiene gestiona_coberturas, nada en logs ni
-- respuestas con PII (problemas solo devuelven posición y código).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Clave de idempotencia en cob_pedidos
-- ---------------------------------------------------------------------
alter table public.cob_pedidos
  add column importacion_clave text
  check (importacion_clave is null or (char_length(importacion_clave) between 3 and 80 and importacion_clave !~ '[\r\n]'));

create unique index cob_pedidos_importacion_clave_idx
  on public.cob_pedidos (importacion_clave)
  where importacion_clave is not null;

comment on column public.cob_pedidos.importacion_clave is
  'Clave determinista sin PII generada al importar pedidos históricos del Excel (idempotencia por fila).';

-- ---------------------------------------------------------------------
-- 2) Importar UN pedido (lo llama solo cob_importar_pedidos)
-- ---------------------------------------------------------------------
create or replace function private.cob_importar_pedido(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid              uuid := (select auth.uid());
  v_hoy              date := private.hoy_ar();
  v_clave            text;
  v_dni              text;
  v_af_id            bigint;
  v_af_obj           jsonb;
  v_af_creado        boolean := false;
  v_os_nombre        text;
  v_os_id            bigint;
  v_conf             boolean;
  v_codigo           text;
  v_circuito         text;
  v_estado           text;
  v_situacion        text;
  v_fecha_rec        date;
  v_fecha_mail       date;
  v_fecha_presup     date;
  v_fecha_aut        date;
  v_fecha_disp       date;
  v_aut_por          text;
  v_exige_marca      boolean;
  v_guia             numeric;
  v_mis              numeric;
  v_monto_adj        numeric;
  v_adj_num          numeric;
  v_adj_idx          int;
  v_motivo_el        text;
  v_lugar            text;
  v_inf_cob          boolean;
  v_fact_rec         boolean;
  v_obs              text;
  v_item_obj         jsonb;
  v_desc             text;
  v_cant             numeric;
  v_cant_aut         numeric;
  v_lab              text;
  v_aplica_sur       boolean;
  v_ped_id           bigint;
  v_cots_raw         jsonb;
  v_cot              jsonb;
  v_idx              int := 0;
  v_drog_nombre      text;
  v_drog_id          bigint;
  v_drogs_creadas    int := 0;
  v_cot_estado       text;
  v_cot_tipo         text;
  v_cot_importe      numeric;
  v_cot_obs          text;
  v_cot_id           bigint;
  v_cots_creadas     int := 0;
  v_adj_drog_id      bigint;
  v_adj_cot_id       bigint;
  v_adj_importe      numeric;
  v_nombre_autor     text;
begin
  perform private.cob_revisar_claves(p_datos, array[
    'importacion_clave', 'dni', 'afiliado', 'circuito', 'estado', 'situacion_sss',
    'fecha_recepcion', 'fecha_pedido_droguerias', 'fecha_presupuestos',
    'fecha_autorizacion', 'fecha_dispensa', 'autorizado_por_texto', 'exige_marca',
    'precio_guia', 'precio_mis_validaciones', 'monto_adjudicado',
    'cotizacion_adjudicada_indice', 'motivo_eleccion', 'lugar_entrega',
    'informado_coberturas', 'factura_recibida', 'observaciones', 'item', 'cotizaciones']);

  v_clave := private.cob_texto(p_datos, 'importacion_clave', 80, 'clave_importacion_invalida');
  if v_clave is null or char_length(v_clave) < 3 then
    raise exception 'clave_importacion_invalida';
  end if;

  if exists (select 1 from public.cob_pedidos p where p.importacion_clave = v_clave) then
    return jsonb_build_object(
      'resultado', 'sin_cambios',
      'afiliado_creado', false,
      'droguerias_creadas', 0,
      'cotizaciones_creadas', 0
    );
  end if;

  v_dni := private.cob_texto(p_datos, 'dni', 20, 'dni_invalido');
  if v_dni is null or v_dni !~ '^[1-9][0-9]{6,7}$' then
    raise exception 'dni_invalido';
  end if;

  select a.id into v_af_id from public.cob_afiliados a where a.dni = v_dni;
  if v_af_id is null then
    v_af_obj := p_datos -> 'afiliado';
    if v_af_obj is null or jsonb_typeof(v_af_obj) <> 'object' then
      raise exception 'afiliado_no_encontrado';
    end if;
    perform private.cob_revisar_claves(v_af_obj, array[
      'cuil', 'cuil_titular', 'apellido_nombre', 'es_confidencial', 'codigo_confidencial',
      'obra_social', 'plan', 'provincia', 'localidad', 'circuito', 'activo']);

    v_conf := private.cob_booleano(v_af_obj, 'es_confidencial', false);
    v_codigo := upper(private.cob_texto(v_af_obj, 'codigo_confidencial', 20, 'codigo_invalido'));
    if v_conf and v_codigo is null then
      raise exception 'codigo_requerido';
    end if;

    v_os_nombre := private.cob_texto(v_af_obj, 'obra_social', 80, 'obra_social_no_encontrada');
    if v_os_nombre is not null then
      if char_length(v_os_nombre) < 2 then
        raise exception 'obra_social_no_encontrada';
      end if;
      select o.id into v_os_id from public.cob_obras_sociales o
       where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
      if v_os_id is null then
        begin
          insert into public.cob_obras_sociales (nombre) values (v_os_nombre) returning id into v_os_id;
        exception when unique_violation then
          select o.id into v_os_id from public.cob_obras_sociales o
           where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
          if v_os_id is null then
            raise exception 'obra_social_no_encontrada';
          end if;
        end;
      end if;
    end if;

    v_af_id := public.cob_guardar_afiliado(null, jsonb_build_object(
      'dni', v_dni,
      'cuil', v_af_obj -> 'cuil',
      'cuil_titular', v_af_obj -> 'cuil_titular',
      'apellido_nombre', v_af_obj -> 'apellido_nombre',
      'es_confidencial', v_conf,
      'codigo_confidencial', v_codigo,
      'condicion', null,
      'obra_social_id', v_os_id,
      'plan', v_af_obj -> 'plan',
      'provincia', v_af_obj -> 'provincia',
      'localidad', v_af_obj -> 'localidad',
      'circuito', coalesce(v_af_obj -> 'circuito', to_jsonb('estandar'::text)),
      'lugar_retiro', null,
      'activo', private.cob_booleano(v_af_obj, 'activo', true),
      'notas', 'Creado desde importación de pedidos históricos',
      'formulario_sin_fecha', false,
      'programas', '[]'::jsonb
    ));
    v_af_creado := true;
  end if;

  v_circuito := private.cob_texto(p_datos, 'circuito', 20, 'circuito_invalido');
  if v_circuito is null or v_circuito not in ('estandar', 'richardet', 'osyc_ec', 'bienestar') then
    raise exception 'circuito_invalido';
  end if;

  v_estado := private.cob_texto(p_datos, 'estado', 30, 'estado_pedido_invalido');
  if v_estado is null or v_estado not in ('recibida', 'en_cotizacion', 'en_autorizacion', 'adjudicado', 'disponible', 'dispensado', 'anulado') then
    raise exception 'estado_pedido_invalido';
  end if;
  if v_estado = 'anulado' then
    raise exception 'estado_pedido_invalido';
  end if;

  v_fecha_rec := private.cob_fecha_pedido(p_datos, 'fecha_recepcion', v_hoy);
  if v_fecha_rec is null then
    raise exception 'fecha_invalida';
  end if;
  v_fecha_mail := private.cob_fecha_pedido(p_datos, 'fecha_pedido_droguerias', v_hoy);
  v_fecha_presup := private.cob_fecha_pedido(p_datos, 'fecha_presupuestos', v_hoy);
  v_fecha_aut := private.cob_fecha_pedido(p_datos, 'fecha_autorizacion', v_hoy);
  v_fecha_disp := private.cob_fecha_pedido(p_datos, 'fecha_dispensa', v_hoy);

  v_situacion := private.cob_texto(p_datos, 'situacion_sss', 80, 'situacion_sss_invalida');
  v_aut_por := private.cob_texto(p_datos, 'autorizado_por_texto', 120, 'autorizado_por_invalido');
  v_exige_marca := private.cob_booleano(p_datos, 'exige_marca', false);
  v_guia := private.cob_precio(p_datos, 'precio_guia');
  v_mis := private.cob_precio(p_datos, 'precio_mis_validaciones');
  v_monto_adj := private.cob_precio(p_datos, 'monto_adjudicado');
  v_cots_raw := coalesce(p_datos -> 'cotizaciones', '[]'::jsonb);
  if jsonb_typeof(v_cots_raw) <> 'array' or jsonb_array_length(v_cots_raw) > 10 then
    raise exception 'datos_invalidos';
  end if;

  v_adj_num := private.cob_numero(p_datos, 'cotizacion_adjudicada_indice', 'datos_invalidos');
  if v_adj_num is not null then
    if v_adj_num <> trunc(v_adj_num) or v_adj_num < 0 or v_adj_num >= jsonb_array_length(v_cots_raw) then
      raise exception 'datos_invalidos';
    end if;
    if v_estado not in ('adjudicado', 'disponible', 'dispensado') then
      raise exception 'datos_invalidos';
    end if;
    v_adj_idx := v_adj_num::int;
  end if;
  v_motivo_el := private.cob_texto(p_datos, 'motivo_eleccion', 500, 'motivo_invalido', false);
  v_lugar := private.cob_texto(p_datos, 'lugar_entrega', 120, 'lugar_entrega_invalido');
  v_inf_cob := private.cob_booleano(p_datos, 'informado_coberturas', false);
  v_fact_rec := private.cob_booleano(p_datos, 'factura_recibida', false);
  v_obs := private.cob_texto(p_datos, 'observaciones', 2000, 'observaciones_largas', false);

  -- Ítem único de la fila del Excel
  v_item_obj := p_datos -> 'item';
  if v_item_obj is null or jsonb_typeof(v_item_obj) <> 'object' then
    raise exception 'items_requeridos';
  end if;
  perform private.cob_revisar_claves(v_item_obj, array[
    'descripcion', 'cantidad', 'cantidad_autorizada', 'laboratorio', 'aplica_sur']);

  v_desc := private.cob_texto(v_item_obj, 'descripcion', 200, 'descripcion_invalida');
  if v_desc is null or char_length(v_desc) < 2 then
    raise exception 'descripcion_invalida';
  end if;
  v_cant := round(private.cob_numero(v_item_obj, 'cantidad', 'cantidad_item_invalida'), 2);
  if v_cant is null or v_cant <= 0 or v_cant > 10000 then
    raise exception 'cantidad_item_invalida';
  end if;
  v_cant_aut := round(private.cob_numero(v_item_obj, 'cantidad_autorizada', 'cantidad_item_invalida'), 2);
  if v_cant_aut is not null and (v_cant_aut <= 0 or v_cant_aut > 10000) then
    raise exception 'cantidad_item_invalida';
  end if;
  v_lab := private.cob_texto(v_item_obj, 'laboratorio', 120, 'laboratorio_invalido');
  v_aplica_sur := private.cob_booleano(v_item_obj, 'aplica_sur', false);

  insert into public.cob_pedidos (
    afiliado_id, circuito, estado, operador_id, situacion_sss,
    fecha_recepcion, fecha_pedido_droguerias, fecha_presupuestos, fecha_autorizacion, fecha_dispensa,
    autorizado_por_texto, exige_marca, precio_guia, precio_mis_validaciones, monto_adjudicado,
    motivo_eleccion, lugar_entrega, informado_coberturas, factura_recibida, sur_estado,
    observaciones, importado, importacion_clave, creado_por, actualizado_por
  ) values (
    v_af_id, v_circuito, v_estado, v_uid, v_situacion,
    v_fecha_rec, v_fecha_mail, v_fecha_presup, v_fecha_aut, v_fecha_disp,
    v_aut_por, v_exige_marca, v_guia, v_mis,
    case when v_estado in ('adjudicado', 'disponible', 'dispensado') then v_monto_adj else null end,
    v_motivo_el, v_lugar, v_inf_cob, v_fact_rec,
    case when v_aplica_sur then 'pendiente' else 'no_aplica' end,
    v_obs, true, v_clave, v_uid, v_uid
  )
  returning id into v_ped_id;

  insert into public.cob_pedido_items (
    pedido_id, droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur
  ) values (
    v_ped_id, null, v_desc, v_cant, v_cant_aut, v_lab, v_aplica_sur
  );

  -- Cotizaciones del histórico
  select coalesce(p.nombre, p.usuario) into v_nombre_autor from public.perfiles p where p.id = v_uid;

  for v_cot in select x from jsonb_array_elements(v_cots_raw) x loop
    perform private.cob_revisar_claves(v_cot, array['drogueria', 'estado', 'tipo_oferta', 'importe', 'observaciones']);
    v_drog_nombre := private.cob_texto(v_cot, 'drogueria', 80, 'datos_invalidos');
    if v_drog_nombre is null or char_length(v_drog_nombre) < 2 then
      raise exception 'datos_invalidos';
    end if;

    v_drog_id := null;
    select d.id into v_drog_id from public.cob_droguerias d
     where private.cob_clave(d.nombre) = private.cob_clave(v_drog_nombre);
    if v_drog_id is null then
      begin
        insert into public.cob_droguerias (nombre) values (v_drog_nombre) returning id into v_drog_id;
        v_drogs_creadas := v_drogs_creadas + 1;
      exception when unique_violation then
        select d.id into v_drog_id from public.cob_droguerias d
         where private.cob_clave(d.nombre) = private.cob_clave(v_drog_nombre);
      end;
    end if;

    v_cot_estado := private.cob_texto(v_cot, 'estado', 30, 'cotizacion_estado_invalido');
    if v_cot_estado is null or v_cot_estado not in ('completa', 'parcial', 'no_cotiza') then
      raise exception 'cotizacion_estado_invalido';
    end if;
    v_cot_tipo := coalesce(private.cob_texto(v_cot, 'tipo_oferta', 20, 'tipo_oferta_invalido'), 'marca');
    if v_cot_tipo not in ('marca', 'alternativo') then
      raise exception 'tipo_oferta_invalido';
    end if;
    v_cot_importe := round(private.cob_numero(v_cot, 'importe', 'precio_invalido'), 2);
    if v_cot_estado = 'no_cotiza' then
      if v_cot_importe is not null then
        raise exception 'precio_invalido';
      end if;
    elsif v_cot_importe is null or v_cot_importe <= 0 or v_cot_importe >= 10000000000 then
      raise exception 'precio_invalido';
    end if;
    v_cot_obs := private.cob_texto(v_cot, 'observaciones', 500, 'observaciones_largas', false);

    if v_adj_idx is not null and v_idx = v_adj_idx then
      if v_cot_estado = 'no_cotiza' then
        raise exception 'cotizacion_no_adjudicable';
      end if;
      if v_exige_marca and v_cot_tipo = 'alternativo' then
        raise exception 'alternativo_no_permitido';
      end if;
    end if;

    v_cot_id := null;
    insert into public.cob_cotizaciones (
      pedido_id, drogueria_id, estado, tipo_oferta, importe, observaciones, cargado_por, cargado_por_nombre, actualizado_por
    ) values (
      v_ped_id, v_drog_id, v_cot_estado, v_cot_tipo, v_cot_importe, v_cot_obs, v_uid, v_nombre_autor, v_uid
    )
    on conflict (pedido_id, drogueria_id, tipo_oferta) do nothing
    returning id into v_cot_id;

    if v_cot_id is not null then
      v_cots_creadas := v_cots_creadas + 1;
      if v_adj_idx is not null and v_idx = v_adj_idx then
        v_adj_drog_id := v_drog_id;
        v_adj_cot_id := v_cot_id;
        v_adj_importe := v_cot_importe;
      end if;
    end if;
    v_idx := v_idx + 1;
  end loop;

  if v_adj_idx is not null and v_adj_cot_id is null then
    raise exception 'datos_invalidos';
  end if;

  if v_adj_cot_id is not null and v_estado in ('adjudicado', 'disponible', 'dispensado') then
    update public.cob_pedidos
       set drogueria_adjudicada_id = v_adj_drog_id,
           cotizacion_adjudicada_id = v_adj_cot_id,
           monto_adjudicado = coalesce(v_monto_adj, v_adj_importe)
     where id = v_ped_id;
  end if;

  perform private.cob_anotar_evento_pedido(v_ped_id, 'creado', null, v_estado, 'Importado desde Excel histórico');

  return jsonb_build_object(
    'resultado', 'creado',
    'afiliado_creado', v_af_creado,
    'droguerias_creadas', v_drogs_creadas,
    'cotizaciones_creadas', v_cots_creadas
  );
end;
$$;
revoke execute on function private.cob_importar_pedido(jsonb) from public, anon, authenticated;
comment on function private.cob_importar_pedido(jsonb) is
  'Importa UN pedido histórico del Excel de cotizaciones de forma idempotente (por importacion_clave), vinculando o creando afiliados y droguerías. Solo lo llama cob_importar_pedidos.';

-- ---------------------------------------------------------------------
-- 3) RPC pública de importación en lote
-- ---------------------------------------------------------------------
create or replace function public.cob_importar_pedidos(p_lote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item         jsonb;
  v_indice       int := 0;
  v_creados      int := 0;
  v_sin_cambios  int := 0;
  v_af_creados   int := 0;
  v_drog_creadas int := 0;
  v_cot_creadas  int := 0;
  v_problemas    jsonb := '[]'::jsonb;
  v_res          jsonb;
  v_codigo       text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if p_lote is null or jsonb_typeof(p_lote) <> 'array' or jsonb_array_length(p_lote) = 0 or jsonb_array_length(p_lote) > 100 then
    raise exception 'lote_invalido';
  end if;

  for v_item in select x from jsonb_array_elements(p_lote) x loop
    v_indice := v_indice + 1;
    begin
      v_res := private.cob_importar_pedido(v_item);
      if (v_res ->> 'resultado') = 'creado' then
        v_creados := v_creados + 1;
      else
        v_sin_cambios := v_sin_cambios + 1;
      end if;
      if coalesce((v_res ->> 'afiliado_creado')::boolean, false) then
        v_af_creados := v_af_creados + 1;
      end if;
      v_drog_creadas := v_drog_creadas + coalesce((v_res ->> 'droguerias_creadas')::int, 0);
      v_cot_creadas := v_cot_creadas + coalesce((v_res ->> 'cotizaciones_creadas')::int, 0);
    exception when others then
      v_codigo := case when sqlerrm ~ '^[a-z][a-z_]{2,40}$' then sqlerrm else 'error_interno' end;
      v_problemas := v_problemas || jsonb_build_object('indice', v_indice, 'codigo', v_codigo);
    end;
  end loop;

  return jsonb_build_object(
    'creados', v_creados,
    'sin_cambios', v_sin_cambios,
    'con_problemas', jsonb_array_length(v_problemas),
    'afiliados_creados', v_af_creados,
    'droguerias_creadas', v_drog_creadas,
    'cotizaciones_creadas', v_cot_creadas,
    'problemas', v_problemas
  );
end;
$$;
revoke execute on function public.cob_importar_pedidos(jsonb) from public, anon, authenticated;
grant execute on function public.cob_importar_pedidos(jsonb) to authenticated;
comment on function public.cob_importar_pedidos(jsonb) is
  'Importa un lote (1..100) de pedidos históricos de forma idempotente (por importacion_clave). Solo con gestiona_coberturas; cada pedido corre en su propia subtransacción y los errores se informan solo por posición y código.';
