-- Coberturas especiales: "Repartir entre droguerías" (01/01). Un pedido se adjudica medicamento por
-- medicamento a cotizaciones de droguerías distintas, sin dividir el pedido (RPC cob_repartir_adjudicacion).
-- cob_bandeja_pedidos parte de la versión de 20270101120000_coberturas_acuerdo_medico.sql y solo
-- cambia la droguería mostrada y buscada en los repartidos. El código ya publicado sigue andando igual.

-- El SELECT de cob_pedidos y cob_pedido_items se otorga por tabla (20261202180000), así que las
-- columnas nuevas ya quedan legibles igual que las otras.
alter table public.cob_pedido_items
  add column cotizacion_adjudicada_id bigint references public.cob_cotizaciones (id) on delete restrict,
  add column importe_adjudicado numeric(12, 2),
  add constraint cob_pedido_items_adjudicacion_coherente check (
    (cotizacion_adjudicada_id is null) = (importe_adjudicado is null)
    and (importe_adjudicado is null or importe_adjudicado > 0)
  );
create index cob_pedido_items_cotizacion_adj_idx on public.cob_pedido_items (cotizacion_adjudicada_id);
comment on column public.cob_pedido_items.cotizacion_adjudicada_id is
  'Cotización elegida para este ítem cuando el pedido se repartió entre droguerías.';
comment on column public.cob_pedido_items.importe_adjudicado is
  'Precio de este ítem (por la cantidad total pedida) según el desglose de la cotización elegida.';

alter table public.cob_pedidos
  add column adjudicacion_repartida boolean not null default false,
  add constraint cob_pedidos_repartida_coherente check (
    not adjudicacion_repartida or (
      cotizacion_adjudicada_id is null and drogueria_adjudicada_id is null
      and monto_adjudicado is not null and not acuerdo_medico
    )
  );
comment on column public.cob_pedidos.adjudicacion_repartida is
  'El pedido se adjudicó repartido entre droguerías: la elección está en cada ítem y monto_adjudicado es la suma.';

create or replace function public.cob_repartir_adjudicacion(p_pedido_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_hoy           date := private.hoy_ar();
  v_ped           record;
  v_elem          jsonb;
  v_item_id       bigint;
  v_cot_id        bigint;
  v_cot           record;
  v_precio        numeric;
  v_minimo        numeric;
  v_items         bigint[] := '{}';
  v_cots          bigint[] := '{}';
  v_precios       numeric[] := '{}';
  v_droguerias    bigint[] := '{}';
  v_total         numeric := 0;
  v_requiere      boolean := false;
  v_motivo        text;
  v_aut_por       text;
  v_fecha_aut     date;
  v_con_sur       bigint[] := '{}';
  v_nombres       text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'reparto', 'motivo_eleccion', 'autorizado_por_texto', 'fecha_autorizacion', 'montos_sur']);

  select p.id, p.estado, p.importado, p.exige_marca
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

  if coalesce(jsonb_typeof(p_datos -> 'reparto'), 'null') <> 'array' then
    raise exception 'desglose_invalido';
  end if;
  if jsonb_array_length(p_datos -> 'reparto') not between 1 and 50 then
    raise exception 'desglose_invalido';
  end if;

  -- Primero los ítems: cada uno del pedido, una sola vez.
  for v_elem in select x from jsonb_array_elements(p_datos -> 'reparto') x loop
    if jsonb_typeof(v_elem) <> 'object'
       or exists (select 1 from jsonb_object_keys(v_elem) k where k <> all (array['item_id', 'cotizacion_id'])) then
      raise exception 'desglose_invalido';
    end if;
    v_item_id := private.cob_id_opcional(v_elem, 'item_id', 'desglose_invalido');
    if v_item_id is null or v_item_id = any (v_items)
       or not exists (select 1 from public.cob_pedido_items i where i.id = v_item_id and i.pedido_id = p_pedido_id) then
      raise exception 'desglose_invalido';
    end if;
    v_items := v_items || v_item_id;
  end loop;
  if cardinality(v_items) <> (select count(*) from public.cob_pedido_items i where i.pedido_id = p_pedido_id) then
    raise exception 'desglose_invalido';
  end if;

  -- Después cada cotización. El precio sale siempre del desglose guardado, nunca del cliente.
  for v_elem in select x from jsonb_array_elements(p_datos -> 'reparto') x loop
    v_item_id := private.cob_id_opcional(v_elem, 'item_id', 'desglose_invalido');
    v_cot_id := private.cob_id_opcional(v_elem, 'cotizacion_id', 'cotizacion_no_encontrada');
    select c.drogueria_id, c.estado, c.tipo_oferta, c.desglose
      into v_cot
      from public.cob_cotizaciones c
     where c.id = v_cot_id and c.pedido_id = p_pedido_id;
    if not found then
      raise exception 'cotizacion_no_encontrada';
    end if;
    if v_cot.estado = 'no_cotiza' then
      raise exception 'cotizacion_no_adjudicable';
    end if;
    if v_ped.exige_marca and v_cot.tipo_oferta = 'alternativo' then
      raise exception 'alternativo_no_permitido';
    end if;

    select (e.elem ->> 'importe')::numeric
      into v_precio
      from jsonb_array_elements(v_cot.desglose) e (elem)
     where (e.elem ->> 'item_id')::bigint = v_item_id;
    if v_precio is null then
      raise exception 'cotizacion_no_adjudicable';
    end if;

    select min((e.elem ->> 'importe')::numeric)
      into v_minimo
      from public.cob_cotizaciones c
     cross join lateral jsonb_array_elements(c.desglose) e (elem)
     where c.pedido_id = p_pedido_id
       and c.estado <> 'no_cotiza'
       and (not v_ped.exige_marca or c.tipo_oferta = 'marca')
       and (e.elem ->> 'item_id')::bigint = v_item_id;
    v_requiere := v_requiere or v_precio > v_minimo;

    v_cots := v_cots || v_cot_id;
    v_precios := v_precios || v_precio;
    v_droguerias := v_droguerias || v_cot.drogueria_id;
    v_total := v_total + v_precio;
  end loop;

  -- Para una sola droguería está la adjudicación común.
  if (select count(distinct x) from unnest(v_droguerias) x) < 2 then
    raise exception 'cotizacion_no_adjudicable';
  end if;
  if v_total >= 10000000000 then
    raise exception 'importe_invalido';
  end if;

  v_motivo := private.cob_texto(p_datos, 'motivo_eleccion', 500, 'motivo_invalido', false);
  if v_requiere and (v_motivo is null or char_length(v_motivo) < 3) then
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
      -- Lo que se mandó a mano (también un borrado) se respeta; el resto se precarga abajo.
      v_con_sur := array(
        select private.cob_id_opcional(x, 'item_id', 'monto_sur_invalido')
          from jsonb_array_elements(p_datos -> 'montos_sur') x
      );
    end if;
  end if;

  -- No toca cantidad: no salta cob_pedido_items_cantidad_texto ni se recalcula el control.
  update public.cob_pedido_items i
     set cotizacion_adjudicada_id = t.cot_id,
         importe_adjudicado = t.precio,
         monto_sur = case
           when i.aplica_sur and i.id <> all (v_con_sur) then coalesce(i.monto_sur, t.precio)
           else i.monto_sur
         end
    from unnest(v_items, v_cots, v_precios) as t (item_id, cot_id, precio)
   where i.id = t.item_id and i.pedido_id = p_pedido_id;

  update public.cob_pedidos
     set estado = 'adjudicado',
         adjudicacion_repartida = true,
         drogueria_adjudicada_id = null,
         cotizacion_adjudicada_id = null,
         monto_adjudicado = v_total,
         motivo_eleccion = v_motivo,
         autorizado_por_texto = coalesce(v_aut_por, autorizado_por_texto),
         fecha_autorizacion = v_fecha_aut,
         actualizado_por = v_uid,
         actualizado_en = now()
   where id = p_pedido_id;

  select string_agg(d.nombre, ' + ' order by d.nombre)
    into v_nombres
    from public.cob_droguerias d
   where d.id = any (v_droguerias);
  perform private.cob_anotar_evento_pedido(
    p_pedido_id, 'adjudicado', v_ped.estado, 'adjudicado', left('Repartido: ' || v_nombres, 500));
  return p_pedido_id;
end;
$$;
revoke execute on function public.cob_repartir_adjudicacion(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_repartir_adjudicacion(bigint, jsonb) to authenticated;
comment on function public.cob_repartir_adjudicacion(bigint, jsonb) is
  'Adjudica un pedido repartido entre droguerías: una cotización por ítem, con el precio de su desglose. Exige todos los ítems, al menos dos droguerías y motivo si algún ítem no va a su precio más bajo. No se puede deshacer. Solo con gestiona_coberturas.';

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
      dr.drogueria,
      coalesce(s.total_sur, 0) as total_sur
    from public.cob_pedidos p
    join public.cob_afiliados a on a.id = p.afiliado_id
    left join public.cob_obras_sociales o on o.id = a.obra_social_id
    left join public.cob_droguerias d on d.id = p.drogueria_adjudicada_id
    -- La droguería que se muestra y se busca. En un pedido repartido son las de sus ítems; el CASE
    -- hace que esa consulta solo corra para los repartidos.
    cross join lateral (
      select case
        when p.acuerdo_medico then 'Acuerdo con el médico'
        when p.adjudicacion_repartida then (
          select string_agg(n.nombre, ' + ' order by n.nombre)
          from (
            select distinct rd.nombre
            from public.cob_pedido_items ri
            join public.cob_cotizaciones rc on rc.id = ri.cotizacion_adjudicada_id
            join public.cob_droguerias rd on rd.id = rc.drogueria_id
            where ri.pedido_id = p.id
          ) n
        )
        else d.nombre
      end as drogueria
    ) dr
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
        or private.normalizar(dr.drogueria) like v_patron escape '\'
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
  'Bandeja de pedidos de Coberturas (solo lectura, security invoker): incluye a_revisar dentro de los ítems sin autorizar (a_revisar, vencido, no_esta, sin_formulario o formulario_anterior). En un acuerdo con el médico la droguería dice "Acuerdo con el médico" (el detalle no se devuelve) y en un pedido repartido, las droguerías de sus ítems unidas con " + ".';
