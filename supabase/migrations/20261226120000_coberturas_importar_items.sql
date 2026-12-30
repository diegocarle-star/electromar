-- =====================================================================
-- Coberturas especiales: el importador de pedidos reinterpreta la planilla
--   - cantidad_texto: CANTIDAD suele ser la presentación ("X 30 Comp").
--   - cobertura_auditoria: la columna de auditoría es un porcentaje, no unidades.
--   - varios ítems por fila y pedidos anulados (compra no realizada).
-- Solo agrega columnas nulables y reemplaza dos funciones partiendo de su última versión
-- (cob_importar_pedido: 20261216180000; cob_bandeja_pedidos: 20261217140000). Las claves
-- nuevas son opcionales: el código ya publicado sigue andando igual.
-- =====================================================================

alter table public.cob_pedido_items
  add column cantidad_texto text,
  add constraint cob_pedido_items_cantidad_texto_valida check (
    cantidad_texto is null or (char_length(cantidad_texto) between 1 and 200 and cantidad_texto !~ '[\r\n]')
  );
comment on column public.cob_pedido_items.cantidad_texto is
  'Texto original de la cantidad del Excel (presentación o detalle); si está, se muestra en lugar de cantidad.';

alter table public.cob_pedidos
  add column cobertura_auditoria text,
  add constraint cob_pedidos_cobertura_auditoria_valida check (
    cobertura_auditoria is null or (char_length(cobertura_auditoria) between 1 and 40 and cobertura_auditoria !~ '[\r\n]')
  );
comment on column public.cob_pedidos.cobertura_auditoria is
  'Cobertura que definió auditoría médica en el Excel histórico ("100 %", "Parcial"…).';

-- Si alguien cambia la cantidad de un ítem, el texto importado deja de describirla.
create or replace function private.cob_limpiar_cantidad_texto()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.cantidad is distinct from old.cantidad and new.cantidad_texto is not distinct from old.cantidad_texto then
    new.cantidad_texto := null;
  end if;
  return new;
end;
$$;
revoke execute on function private.cob_limpiar_cantidad_texto() from public, anon, authenticated;
comment on function private.cob_limpiar_cantidad_texto() is
  'Borra cantidad_texto cuando cambia la cantidad de un ítem de pedido.';

create trigger cob_pedido_items_cantidad_texto
  before update of cantidad on public.cob_pedido_items
  for each row execute function private.cob_limpiar_cantidad_texto();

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
  v_ente             text;
  v_entidad          text;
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
  v_cuil_nuevo       text;
  v_cuil_tit_nuevo   text;
  v_loc_nueva        text;
  v_cobertura        text;
  v_motivo_anul      text;
  v_cant_texto       text;
  v_items            jsonb;
  v_adicionales      jsonb;
begin
  perform private.cob_revisar_claves(p_datos, array[
    'importacion_clave', 'dni', 'afiliado', 'circuito', 'estado', 'situacion_sss',
    'fecha_recepcion', 'fecha_pedido_droguerias', 'fecha_presupuestos',
    'fecha_autorizacion', 'fecha_dispensa', 'autorizado_por_texto', 'exige_marca',
    'precio_guia', 'precio_mis_validaciones', 'monto_adjudicado',
    'cotizacion_adjudicada_indice', 'motivo_eleccion', 'lugar_entrega',
    'informado_coberturas', 'factura_recibida', 'observaciones', 'item', 'cotizaciones',
    'items_adicionales', 'cobertura_auditoria', 'motivo_anulacion']);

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
      'obra_social', 'ente', 'entidad', 'plan', 'provincia', 'localidad', 'circuito', 'activo']);

    v_conf := private.cob_booleano(v_af_obj, 'es_confidencial', false);
    v_codigo := upper(private.cob_texto(v_af_obj, 'codigo_confidencial', 20, 'codigo_invalido'));
    if v_conf and v_codigo is null then
      raise exception 'codigo_requerido';
    end if;

    v_ente := private.cob_texto(v_af_obj, 'ente', 20, 'ente_invalido');
    v_entidad := private.cob_texto(v_af_obj, 'entidad', 20, 'entidad_invalida');
    if not private.cob_ente_entidad_valido(v_ente, v_entidad) then
      raise exception 'entidad_no_corresponde';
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
    perform private.cob_completar_ente_entidad(v_af_id, v_ente, v_entidad);
    v_af_creado := true;
  else
    -- Afiliado existente: solo se completan datos vacíos; un dato inválido se ignora.
    v_af_obj := p_datos -> 'afiliado';
    if v_af_obj is not null and jsonb_typeof(v_af_obj) = 'object' then
      if jsonb_typeof(v_af_obj -> 'cuil') = 'string' then
        v_cuil_nuevo := private.limpiar_texto(v_af_obj ->> 'cuil');
        if not private.cob_cuil_valido(v_cuil_nuevo) or substr(v_cuil_nuevo, 3, 8) <> lpad(v_dni, 8, '0')
           or exists (select 1 from public.cob_afiliados o where o.cuil = v_cuil_nuevo and o.id <> v_af_id) then
          v_cuil_nuevo := null;
        end if;
      end if;
      if jsonb_typeof(v_af_obj -> 'cuil_titular') = 'string' then
        v_cuil_tit_nuevo := private.limpiar_texto(v_af_obj ->> 'cuil_titular');
        if not private.cob_cuil_valido(v_cuil_tit_nuevo) then
          v_cuil_tit_nuevo := null;
        end if;
      end if;
      if jsonb_typeof(v_af_obj -> 'localidad') = 'string' then
        v_loc_nueva := nullif(private.limpiar_texto(v_af_obj ->> 'localidad'), '');
        if char_length(v_loc_nueva) > 80 or v_loc_nueva ~ '[\r\n]' then
          v_loc_nueva := null;
        end if;
      end if;
      begin
        update public.cob_afiliados a
           set cuil = case when coalesce(a.cuil, '') = '' then coalesce(v_cuil_nuevo, a.cuil) else a.cuil end,
               cuil_titular = case when coalesce(a.cuil_titular, '') = '' then coalesce(v_cuil_tit_nuevo, a.cuil_titular) else a.cuil_titular end,
               localidad = case when coalesce(a.localidad, '') = '' then coalesce(v_loc_nueva, a.localidad) else a.localidad end,
               actualizado_por = v_uid, actualizado_en = now()
         where a.id = v_af_id
           and ((coalesce(a.cuil, '') = '' and v_cuil_nuevo is not null)
             or (coalesce(a.cuil_titular, '') = '' and v_cuil_tit_nuevo is not null)
             or (coalesce(a.localidad, '') = '' and v_loc_nueva is not null));
      exception when unique_violation then
        null; -- si algún día el CUIL pasa a ser único, un CUIL repetido no rechaza el pedido
      end;
      -- Ente y entidad: solo si el afiliado no los tenía; un par que no valida se ignora.
      v_ente := case when jsonb_typeof(v_af_obj -> 'ente') = 'string' then nullif(private.limpiar_texto(v_af_obj ->> 'ente'), '') end;
      v_entidad := case when jsonb_typeof(v_af_obj -> 'entidad') = 'string' then nullif(private.limpiar_texto(v_af_obj ->> 'entidad'), '') end;
      if private.cob_ente_entidad_valido(v_ente, v_entidad) then
        perform private.cob_completar_ente_entidad(v_af_id, v_ente, v_entidad);
      end if;
    end if;
  end if;

  v_circuito := private.cob_texto(p_datos, 'circuito', 20, 'circuito_invalido');
  if v_circuito is null or v_circuito not in ('estandar', 'richardet', 'osyc_ec', 'bienestar') then
    raise exception 'circuito_invalido';
  end if;

  v_estado := private.cob_texto(p_datos, 'estado', 30, 'estado_pedido_invalido');
  if v_estado is null or v_estado not in ('recibida', 'en_cotizacion', 'en_autorizacion', 'adjudicado', 'disponible', 'dispensado', 'anulado') then
    raise exception 'estado_pedido_invalido';
  end if;
  -- "anulado" solo con motivo_anulacion, y motivo_anulacion solo en los anulados.
  v_motivo_anul := private.cob_texto(p_datos, 'motivo_anulacion', 500, 'motivo_invalido', false);
  if (v_estado = 'anulado') <> (v_motivo_anul is not null) then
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
  if v_estado = 'anulado' and v_fecha_disp is not null then
    raise exception 'datos_invalidos';
  end if;
  v_cobertura := private.cob_texto(p_datos, 'cobertura_auditoria', 40, 'datos_invalidos');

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

  -- El primer ítem va en "item"; los demás, si los hay, en "items_adicionales".
  v_item_obj := p_datos -> 'item';
  if v_item_obj is null or jsonb_typeof(v_item_obj) <> 'object' then
    raise exception 'items_requeridos';
  end if;
  v_adicionales := coalesce(nullif(p_datos -> 'items_adicionales', 'null'::jsonb), '[]'::jsonb);
  if jsonb_typeof(v_adicionales) <> 'array' or jsonb_array_length(v_adicionales) > 29 then
    raise exception 'datos_invalidos';
  end if;
  v_items := jsonb_build_array(v_item_obj) || v_adicionales;
  v_aplica_sur := false;
  for v_item_obj in select x from jsonb_array_elements(v_items) x loop
    if jsonb_typeof(v_item_obj) <> 'object' then
      raise exception 'items_requeridos';
    end if;
    v_aplica_sur := private.cob_booleano(v_item_obj, 'aplica_sur', false) or v_aplica_sur;
  end loop;

  insert into public.cob_pedidos (
    afiliado_id, circuito, estado, operador_id, situacion_sss,
    fecha_recepcion, fecha_pedido_droguerias, fecha_presupuestos, fecha_autorizacion, fecha_dispensa,
    autorizado_por_texto, exige_marca, precio_guia, precio_mis_validaciones, monto_adjudicado,
    motivo_eleccion, lugar_entrega, informado_coberturas, factura_recibida, sur_estado,
    observaciones, importado, importacion_clave, creado_por, actualizado_por,
    cobertura_auditoria, motivo_anulacion
  ) values (
    v_af_id, v_circuito, v_estado, v_uid, v_situacion,
    v_fecha_rec, v_fecha_mail, v_fecha_presup, v_fecha_aut, v_fecha_disp,
    v_aut_por, v_exige_marca, v_guia, v_mis,
    case when v_estado in ('adjudicado', 'disponible', 'dispensado') then v_monto_adj else null end,
    v_motivo_el, v_lugar, v_inf_cob, v_fact_rec,
    case when v_aplica_sur then 'pendiente' else 'no_aplica' end,
    v_obs, true, v_clave, v_uid, v_uid,
    v_cobertura, v_motivo_anul
  )
  returning id into v_ped_id;

  -- En el orden recibido: el id marca cuál es el primer ítem.
  for v_item_obj in select t.x from jsonb_array_elements(v_items) with ordinality as t(x, n) order by t.n loop
    perform private.cob_revisar_claves(v_item_obj, array[
      'descripcion', 'cantidad', 'cantidad_texto', 'cantidad_autorizada', 'laboratorio', 'aplica_sur']);

    v_desc := private.cob_texto(v_item_obj, 'descripcion', 200, 'descripcion_invalida');
    if v_desc is null or char_length(v_desc) < 2 then
      raise exception 'descripcion_invalida';
    end if;
    v_cant := round(private.cob_numero(v_item_obj, 'cantidad', 'cantidad_item_invalida'), 2);
    if v_cant is null or v_cant <= 0 or v_cant > 10000 then
      raise exception 'cantidad_item_invalida';
    end if;
    v_cant_texto := private.cob_texto(v_item_obj, 'cantidad_texto', 200, 'cantidad_item_invalida');
    v_cant_aut := round(private.cob_numero(v_item_obj, 'cantidad_autorizada', 'cantidad_item_invalida'), 2);
    if v_cant_aut is not null and (v_cant_aut <= 0 or v_cant_aut > 10000) then
      raise exception 'cantidad_item_invalida';
    end if;
    v_lab := private.cob_texto(v_item_obj, 'laboratorio', 120, 'laboratorio_invalido');

    insert into public.cob_pedido_items (
      pedido_id, droga_id, descripcion, cantidad, cantidad_texto, cantidad_autorizada, laboratorio, aplica_sur
    ) values (
      v_ped_id, null, v_desc, v_cant, v_cant_texto, v_cant_aut, v_lab,
      private.cob_booleano(v_item_obj, 'aplica_sur', false)
    );
  end loop;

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
  'Importa UN pedido histórico del Excel de cotizaciones de forma idempotente (por importacion_clave), con uno o varios ítems y, si la compra no se hizo, anulado con su motivo; vincula o crea afiliados y droguerías y de un afiliado existente solo completa cuil, cuil_titular y localidad si están vacíos. Solo lo llama cob_importar_pedidos.';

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
            select jsonb_build_object('descripcion', i.descripcion, 'cantidad', i.cantidad, 'cantidad_texto', i.cantidad_texto)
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
