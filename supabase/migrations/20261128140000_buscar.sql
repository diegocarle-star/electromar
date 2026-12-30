-- =====================================================================
-- Buscador general (pedido de Baltazar, F3; plan docs/PLAN-PEDIDO-BALTA.md)
-- Qué hace:
--   public.buscar(p_q, p_limite): busca en tareas (título, descripción y los
--   mensajes de su chat), consultas (el mensaje inicial y los mensajes),
--   comunicados (título y cuerpo) y capacitaciones (título y descripción).
--   Es SECURITY INVOKER: corre con los permisos de quien busca, así que RLS
--   decide qué ve cada uno (un empleado no encuentra nada ajeno ni borradores).
--   Sin extensiones: compara en minúsculas y sin tildes (private.normalizar).
--   Los comodines que escribe la persona (% y _) se escapan: se buscan tal cual.
-- Costo: like '%x%' recorre las tablas; con el volumen actual (unas pocas
-- personas) es aceptable. Si crece, pg_trgm o búsqueda de texto completo.
-- Publicación: solo agrega.
-- =====================================================================

-- Minúsculas y sin tildes. translate cambia una letra por otra, así que el
-- largo no cambia (las posiciones sirven para el extracto).
create or replace function private.normalizar(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(lower(coalesce(p_texto, '')), 'áéíóúüñàèìòùâêîôûäëïö', 'aeiouunaeiouaeiouaeio');
$$;
revoke execute on function private.normalizar(text) from public, anon;
-- La usa buscar(), que corre con los permisos de quien llama.
grant execute on function private.normalizar(text) to authenticated;

-- Un pedazo de ~120 caracteres alrededor de lo encontrado (en una línea).
create or replace function private.extracto_busqueda(p_texto text, p_buscado text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto  text := btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g'));
  v_pos    integer := strpos(private.normalizar(v_texto), p_buscado);
  v_inicio integer := greatest(v_pos - 40, 1);
begin
  if v_pos = 0 then
    v_inicio := 1;
  end if;
  return case when v_inicio > 1 then '…' else '' end
      || substr(v_texto, v_inicio, 120)
      || case when char_length(v_texto) >= v_inicio + 120 then '…' else '' end;
end;
$$;
revoke execute on function private.extracto_busqueda(text, text) from public, anon;
grant execute on function private.extracto_busqueda(text, text) to authenticated;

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
  );
end;
$$;
revoke execute on function public.buscar(text, integer) from public, anon;
grant execute on function public.buscar(text, integer) to authenticated;
