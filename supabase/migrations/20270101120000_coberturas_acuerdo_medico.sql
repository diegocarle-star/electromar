-- Coberturas especiales: "Acuerdo con el médico" (01/01). Se adjudica un pedido por un importe
-- acordado, sin droguería ni cotización (acuerdo_medico + RPC cob_acordar_con_medico).
-- cob_bandeja_pedidos parte de la versión de 20261226120000_coberturas_importar_items.sql y solo
-- cambia la droguería mostrada y buscada en los acuerdos. El código ya publicado sigue andando igual.

-- El SELECT de cob_pedidos se otorga por tabla (20261202180000), así que la columna nueva ya
-- queda legible igual que las otras y no hace falta un grant de columna.
alter table public.cob_pedidos
  add column acuerdo_medico boolean not null default false,
  add constraint cob_pedidos_acuerdo_medico_coherente check (
    not acuerdo_medico or (
      cotizacion_adjudicada_id is null and drogueria_adjudicada_id is null
      and monto_adjudicado is not null and motivo_eleccion is not null
    )
  );
comment on column public.cob_pedidos.acuerdo_medico is
  'No se usó ninguna cotización: se acordó un importe con el médico. monto_adjudicado es ese importe y motivo_eleccion, el detalle del acuerdo.';

create or replace function public.cob_acordar_con_medico(p_pedido_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_hoy       date := private.hoy_ar();
  v_ped       record;
  v_monto     numeric;
  v_detalle   text;
  v_aut_por   text;
  v_fecha_aut date;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'monto', 'detalle', 'autorizado_por_texto', 'fecha_autorizacion', 'montos_sur']);

  select p.id, p.estado, p.importado
    into v_ped
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_ped.importado and v_ped.estado in ('dispensado', 'anulado') then
    raise exception 'pedido_solo_lectura';
  end if;
  if v_ped.estado not in ('en_cotizacion', 'en_autorizacion') then
    raise exception 'transicion_invalida';
  end if;
  -- El área cotiza siempre: sirve cualquier cotización, también un "no cotiza".
  if not exists (select 1 from public.cob_cotizaciones c where c.pedido_id = p_pedido_id) then
    raise exception 'acuerdo_sin_cotizaciones';
  end if;

  v_monto := private.cob_precio(p_datos, 'monto');
  if v_monto is null then
    raise exception 'precio_invalido';
  end if;
  v_detalle := private.cob_texto(p_datos, 'detalle', 500, 'motivo_invalido', false);
  if v_detalle is null or char_length(v_detalle) < 3 then
    raise exception 'motivo_requerido';
  end if;

  v_aut_por := private.cob_texto(p_datos, 'autorizado_por_texto', 120, 'autorizado_por_invalido');
  v_fecha_aut := coalesce(private.cob_fecha_pedido(p_datos, 'fecha_autorizacion', v_hoy), v_hoy);

  if coalesce(jsonb_typeof(p_datos -> 'montos_sur'), 'null') <> 'null' then
    if jsonb_typeof(p_datos -> 'montos_sur') <> 'array' then
      raise exception 'monto_sur_invalido';
    end if;
    if jsonb_array_length(p_datos -> 'montos_sur') > 0 then
      perform private.cob_aplicar_montos_sur(p_pedido_id, p_datos -> 'montos_sur');
    end if;
  end if;

  update public.cob_pedidos
     set estado = 'adjudicado',
         acuerdo_medico = true,
         drogueria_adjudicada_id = null,
         cotizacion_adjudicada_id = null,
         monto_adjudicado = v_monto,
         motivo_eleccion = v_detalle,
         autorizado_por_texto = coalesce(v_aut_por, autorizado_por_texto),
         fecha_autorizacion = v_fecha_aut,
         actualizado_por = v_uid,
         actualizado_en = now()
   where id = p_pedido_id;

  perform private.cob_anotar_evento_pedido(
    p_pedido_id, 'adjudicado', v_ped.estado, 'adjudicado', left('Acuerdo con el médico: ' || v_detalle, 500));
  return p_pedido_id;
end;
$$;
revoke execute on function public.cob_acordar_con_medico(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_acordar_con_medico(bigint, jsonb) to authenticated;
comment on function public.cob_acordar_con_medico(bigint, jsonb) is
  'Adjudica un pedido por un importe acordado con el médico, sin droguería ni cotización. Exige al menos una cotización cargada y el detalle del acuerdo. No se puede deshacer. Solo con gestiona_coberturas.';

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
      case when p.acuerdo_medico then 'Acuerdo con el médico' else d.nombre end as drogueria,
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
        or private.normalizar(case when p.acuerdo_medico then 'Acuerdo con el médico' else d.nombre end) like v_patron escape '\'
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
  'Bandeja de pedidos de Coberturas (solo lectura, security invoker): incluye a_revisar dentro de los ítems sin autorizar (a_revisar, vencido, no_esta, sin_formulario o formulario_anterior). En un acuerdo con el médico la droguería dice "Acuerdo con el médico"; el detalle no se devuelve.';
