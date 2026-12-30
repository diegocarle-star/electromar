-- Coberturas especiales: mejoras operativas (09/12/2026).
--   1) cob_crear_pedido fija siempre fecha_recepcion = private.hoy_ar() (día de carga en el portal).
--      El importador histórico cob_importar_pedidos no se toca y conserva las fechas de los Excels.
--   2) cob_guardar_observaciones_pedido permite cargar/editar observaciones en cualquier pedido
--      (incluso históricos importados cerrados o anulados) sin abrir a edición el resto del pedido,
--      registrando el evento append-only 'observaciones_actualizadas'.

-- ---------------------------------------------------------------------
-- 1) Ampliar tipos de evento de pedido para trazabilidad de observaciones
-- ---------------------------------------------------------------------
alter table public.cob_pedido_eventos
  drop constraint cob_pedido_eventos_tipo_check;

alter table public.cob_pedido_eventos
  add constraint cob_pedido_eventos_tipo_check check (tipo in (
    'creado',
    'estado_cambiado',
    'cotizacion_guardada',
    'adjudicado',
    'dispensado',
    'anulado',
    'seguimiento_actualizado',
    'observaciones_actualizadas'
  ));

-- ---------------------------------------------------------------------
-- 2) cob_crear_pedido: fecha_recepcion siempre igual al día de carga (hoy AR)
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
  end loop;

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
    pedido_id, droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur
  )
  select v_id, t.droga_id, t.descripcion, t.cantidad, t.cantidad_autorizada, t.laboratorio, t.aplica_sur
    from unnest(v_droga_ids, v_descs, v_cants, v_cants_aut, v_labs, v_surs)
      as t (droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur);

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

  return jsonb_build_object(
    'id', v_id,
    'numero', v_numero,
    'cronicidad_estado', v_cron,
    'alerta_cronicidad_vencida', v_cron = 'vencido',
    'alerta_dispensa_reciente', v_ultima_disp is not null,
    'ultima_dispensa_fecha', v_ultima_disp
  );
end;
$$;
revoke execute on function public.cob_crear_pedido(jsonb) from public, anon, authenticated;
grant execute on function public.cob_crear_pedido(jsonb) to authenticated;
comment on function public.cob_crear_pedido(jsonb) is
  'Crea un pedido con sus ítems en estado recibida, fecha_recepcion fija en hoy (Argentina), registra el evento inicial y devuelve alertas de cronicidad vencida y dispensa reciente. Solo con gestiona_coberturas.';

-- ---------------------------------------------------------------------
-- 3) cob_guardar_observaciones_pedido: editar observaciones en cualquier pedido
-- ---------------------------------------------------------------------
create or replace function public.cob_guardar_observaciones_pedido(
  p_pedido_id bigint,
  p_observaciones text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ped record;
  v_obs text := nullif(private.limpiar_texto(p_observaciones), '');
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;

  if p_pedido_id is null then
    raise exception 'pedido_no_encontrado';
  end if;

  select p.id, p.estado
    into v_ped
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;

  if v_obs is not null and char_length(v_obs) > 2000 then
    raise exception 'observaciones_largas';
  end if;

  update public.cob_pedidos
     set observaciones = v_obs,
         actualizado_por = v_uid,
         actualizado_en = now()
   where id = p_pedido_id;

  perform private.cob_anotar_evento_pedido(
    p_pedido_id,
    'observaciones_actualizadas',
    v_ped.estado,
    v_ped.estado,
    null
  );
  return p_pedido_id;
end;
$$;
revoke execute on function public.cob_guardar_observaciones_pedido(bigint, text) from public, anon, authenticated;
grant execute on function public.cob_guardar_observaciones_pedido(bigint, text) to authenticated;
comment on function public.cob_guardar_observaciones_pedido(bigint, text) is
  'Actualiza únicamente las observaciones de un pedido (incluso históricos importados cerrados o anulados) y registra el evento en cob_pedido_eventos. Solo con gestiona_coberturas.';
