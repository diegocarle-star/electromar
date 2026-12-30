-- =====================================================================
-- Coberturas especiales: bandeja de pedidos rápida (búsqueda, filtros,
-- paginado, contadores e indicadores resueltos en la base).
--
-- Antes la pantalla traía TODOS los pedidos, ítems, cotizaciones y afiliados
-- al servidor y mandaba todo al navegador, que filtraba en memoria. Con 1.285
-- pedidos eso eran 6 MB de HTML y 7 segundos. Ahora el navegador pide una
-- página (50 filas) y la base devuelve, en una sola llamada:
--   - total      : pedidos que cumplen TODOS los filtros;
--   - conteo     : pedidos por estado con texto, circuito y SUR aplicados
--                  (sin el filtro de estado), como los botones de estado;
--   - kpis y sur : indicadores de lo que cumple todos los filtros
--                  (los mismos bordes que src/lib/coberturas/kpis.ts y sur.ts);
--   - filas      : la página pedida.
--
-- Qué NO cambia:
--   - security invoker: decide RLS (solo private.gestiona_coberturas()). El
--     médico, un admin sin el permiso, un empleado o un inactivo reciben todo
--     en cero y sin filas; sin sesión (anon) no se puede ni llamar.
--   - Privacidad: un afiliado confidencial sale solo con su código y sin DNI.
--     El nombre y el DNI reales NO entran en ninguna comparación (ni en el
--     buscador, ni en el total ni en los contadores): buscarlos da cero.
--   - Búsqueda sin tildes ni mayúsculas con private.normalizar (la del
--     buscador del portal), escapando %, _ y \. Sin extensiones.
-- =====================================================================

create or replace function public.cob_bandeja_pedidos(
  p_texto text default '',
  p_estado text default '',
  p_circuito text default '',
  p_sur text default '',
  p_limite integer default 50,
  p_desde integer default 0,
  p_con_resumen boolean default true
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
     or p_limite is null or p_desde is null or p_con_resumen is null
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

revoke execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) to authenticated;

comment on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) is
  'Bandeja de pedidos de Coberturas (solo lectura, security invoker: decide RLS): una página de filas más total, contadores por estado, indicadores y resumen SUR de lo que cumple los filtros (texto sin tildes ni mayúsculas, circuito, SUR, estado o en_curso). Un confidencial sale con su código y sin DNI y no se encuentra por su nombre ni su DNI. Límite 1 a 500; códigos: datos_invalidos.';
