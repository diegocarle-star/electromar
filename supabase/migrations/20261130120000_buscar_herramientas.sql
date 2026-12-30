-- =====================================================================
-- Buscador: ahora también encuentra HERRAMIENTAS (nombre y descripción)
-- Qué hace:
--   Reemplaza public.buscar (misma firma y mismas columnas) sumando una rama
--   'herramienta'. Sigue siendo SECURITY INVOKER: la lectura de
--   public.herramientas la decide su política (un empleado ve solo las activas
--   asignadas o para todos; un admin, todas), la misma regla que usa el inicio.
--   Las demás ramas (tareas, consultas, comunicados, capacitaciones) no cambian.
-- Publicación: solo reemplaza la función (create or replace); no toca datos.
-- =====================================================================

create or replace function public.buscar(p_q text, p_limite integer default 5)
returns table (tipo text, id bigint, titulo text, extracto text, fecha timestamptz, mio boolean)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid    uuid := (select auth.uid());
  v_q      text := btrim(regexp_replace(coalesce(p_q, ''), '\s+', ' ', 'g'));
  v_n      text;
  v_patron text;
  v_lim    integer := least(greatest(coalesce(p_limite, 5), 1), 20);
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_q) < 2 or char_length(v_q) > 80 then
    raise exception 'busqueda_invalida';
  end if;
  v_n := private.normalizar(v_q);
  -- \ % _ se escapan: quien busca "50%" busca eso, no "50 y cualquier cosa".
  v_patron := '%' || replace(replace(replace(v_n, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
  (
    -- Tareas: título, descripción o algún mensaje del chat (una fila por tarea).
    select 'tarea'::text, t.id, t.titulo,
           private.extracto_busqueda(
             coalesce(
               case when private.normalizar(t.titulo) like v_patron escape '\' then t.titulo end,
               case when private.normalizar(t.descripcion) like v_patron escape '\' then t.descripcion end,
               (select m.texto from public.tarea_mensajes m
                 where m.tarea_id = t.id and private.normalizar(m.texto) like v_patron escape '\'
                 order by m.id desc limit 1)
             ), v_n),
           t.actualizado_en, t.asignado_id = v_uid
      from public.tareas t
     where private.normalizar(t.titulo) like v_patron escape '\'
        or private.normalizar(t.descripcion) like v_patron escape '\'
        or exists (select 1 from public.tarea_mensajes m
                    where m.tarea_id = t.id and private.normalizar(m.texto) like v_patron escape '\')
     order by t.actualizado_en desc
     limit v_lim
  )
  union all
  (
    -- Consultas: el mensaje inicial o algún mensaje de la conversación.
    select 'consulta'::text, r.id,
           left(btrim(regexp_replace(r.mensaje, '\s+', ' ', 'g')), 80),
           private.extracto_busqueda(
             coalesce(
               case when private.normalizar(r.mensaje) like v_patron escape '\' then r.mensaje end,
               (select m.texto from public.reporte_mensajes m
                 where m.reporte_id = r.id and private.normalizar(m.texto) like v_patron escape '\'
                 order by m.id desc limit 1)
             ), v_n),
           r.creado_en, r.perfil_id = v_uid
      from public.reportes r
     where private.normalizar(r.mensaje) like v_patron escape '\'
        or exists (select 1 from public.reporte_mensajes m
                    where m.reporte_id = r.id and private.normalizar(m.texto) like v_patron escape '\')
     order by r.creado_en desc
     limit v_lim
  )
  union all
  (
    -- Comunicados que RLS deja ver (un empleado, solo los publicados).
    select 'comunicado'::text, c.id, c.titulo,
           private.extracto_busqueda(
             case when private.normalizar(c.titulo) like v_patron escape '\' then c.titulo else c.cuerpo end, v_n),
           coalesce(c.publicado_en, c.creado_en), false
      from public.comunicados c
     where private.normalizar(c.titulo) like v_patron escape '\'
        or private.normalizar(c.cuerpo) like v_patron escape '\'
     order by coalesce(c.publicado_en, c.creado_en) desc
     limit v_lim
  )
  union all
  (
    -- Capacitaciones que RLS deja ver (un empleado, solo las publicadas).
    select 'capacitacion'::text, k.id, k.titulo,
           private.extracto_busqueda(
             case when private.normalizar(k.titulo) like v_patron escape '\' then k.titulo else k.descripcion end, v_n),
           k.actualizado_en, false
      from public.capacitaciones k
     where private.normalizar(k.titulo) like v_patron escape '\'
        or private.normalizar(k.descripcion) like v_patron escape '\'
     order by k.actualizado_en desc
     limit v_lim
  )
  union all
  (
    -- Herramientas que RLS deja ver: un empleado, solo las activas que tiene
    -- asignadas o son para todos; un admin, todas (igual que el inicio). Se
    -- descartan las sin destino cargado: no se pueden abrir (/ir/<slug> avisa
    -- "no disponible"), así que no tiene sentido ofrecerlas.
    select 'herramienta'::text, h.id, h.nombre,
           private.extracto_busqueda(
             case when private.normalizar(h.descripcion) like v_patron escape '\' then h.descripcion else h.nombre end, v_n),
           h.creado_en, false
      from public.herramientas h
     where h.destino is not null
       and (private.normalizar(h.nombre) like v_patron escape '\'
         or private.normalizar(h.descripcion) like v_patron escape '\')
     order by h.orden, h.nombre
     limit v_lim
  );
end;
$$;
revoke execute on function public.buscar(text, integer) from public, anon;
grant execute on function public.buscar(text, integer) to authenticated;

comment on function public.buscar(text, integer) is
  'Buscador general: tareas, consultas, comunicados, capacitaciones y herramientas. Security invoker: RLS decide qué ve cada uno.';
