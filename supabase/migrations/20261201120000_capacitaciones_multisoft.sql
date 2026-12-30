-- =====================================================================
-- Capacitaciones de Multisoft (01/12, plan docs/PLAN_MULTISOFT.md)
-- Qué hace:
--   1. Las capacitaciones pasan a tener una SERIE: 'ia' (las de siempre,
--      "Capacitaciones de IA") o 'multisoft' (grabaciones del sistema
--      contable, sin cuestionario). Las que ya existen quedan en 'ia'.
--   2. guardar_capacitacion recibe la serie y RECHAZA preguntas si la serie
--      es 'multisoft' (error 'multisoft_sin_preguntas'). Si la llamada no
--      trae serie (el portal viejo, durante la publicación), al crear queda
--      'ia' y al editar se conserva la que tenía.
-- Lo que NO cambia:
--   - Las políticas RLS: leer sigue siendo "publicadas para cualquier activo,
--     todo para admins"; escribir, solo admins. La serie no da ni quita acceso.
--   - responder_capacitacion: una capacitación sin preguntas ya da
--     'sin_preguntas', así que una de Multisoft no se puede "responder".
-- Publicación: agrega una columna con valor por defecto (no toca los datos
-- existentes más que para ponerles 'ia') y reemplaza una función.
-- =====================================================================

alter table public.capacitaciones
  add column serie text not null default 'ia'
  constraint capacitaciones_serie_valida check (serie in ('ia', 'multisoft'));

comment on column public.capacitaciones.serie is
  'Apartado donde se muestra: ia = Capacitaciones de IA (con cuestionario opcional), multisoft = apartado Multisoft (sin cuestionario).';

-- ---------------------------------------------------------------------
-- guardar_capacitacion: igual que antes + serie.
-- p_datos: { "titulo", "descripcion", "video_id", "publicada", "orden",
--            "serie" (opcional), "preguntas": [ ... ] }
-- ---------------------------------------------------------------------
create or replace function public.guardar_capacitacion(p_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id        bigint;
  v_serie     text;
  v_preguntas jsonb := coalesce(p_datos -> 'preguntas', '[]'::jsonb);
  v_pregunta  jsonb;
  v_opcion    text;
  v_pos_p     bigint;
  v_pos_o     bigint;
  v_pid       bigint;
  v_oid       bigint;
  v_cant      integer;
  v_correcta  integer;
begin
  if not (select private.es_admin()) then
    raise exception 'solo_admin';
  end if;
  if jsonb_typeof(v_preguntas) <> 'array' or jsonb_array_length(v_preguntas) > 20 then
    raise exception 'preguntas_invalidas';
  end if;

  if p_id is null then
    insert into public.capacitaciones (titulo, descripcion, video_id, publicada, orden, serie)
    values (
      btrim(p_datos ->> 'titulo'),
      coalesce(btrim(p_datos ->> 'descripcion'), ''),
      p_datos ->> 'video_id',
      coalesce((p_datos ->> 'publicada')::boolean, false),
      coalesce((p_datos ->> 'orden')::integer, 100),
      coalesce(p_datos ->> 'serie', 'ia')
    )
    returning id, serie into v_id, v_serie;
  else
    update public.capacitaciones c
       set titulo         = btrim(p_datos ->> 'titulo'),
           descripcion    = coalesce(btrim(p_datos ->> 'descripcion'), ''),
           video_id       = p_datos ->> 'video_id',
           publicada      = coalesce((p_datos ->> 'publicada')::boolean, false),
           orden          = coalesce((p_datos ->> 'orden')::integer, 100),
           serie          = coalesce(p_datos ->> 'serie', c.serie),
           actualizado_en = now()
     where c.id = p_id
    returning c.id, c.serie into v_id, v_serie;
    if v_id is null then
      raise exception 'no_existe';
    end if;
  end if;

  -- Multisoft no lleva cuestionario. Al cortar acá se deshace todo lo de
  -- arriba (la función es una sola transacción).
  if v_serie = 'multisoft' and jsonb_array_length(v_preguntas) > 0 then
    raise exception 'multisoft_sin_preguntas';
  end if;

  -- El cuestionario se reemplaza entero (borra en cascada opciones y correctas).
  -- Los intentos ya hechos no se tocan: guardan su propio puntaje.
  delete from public.capacitacion_preguntas where capacitacion_id = v_id;

  for v_pregunta, v_pos_p in
    select t.valor, t.pos from jsonb_array_elements(v_preguntas) with ordinality as t(valor, pos)
  loop
    if jsonb_typeof(v_pregunta -> 'opciones') is distinct from 'array' then
      raise exception 'opciones_invalidas';
    end if;
    v_cant     := jsonb_array_length(v_pregunta -> 'opciones');
    v_correcta := (v_pregunta ->> 'correcta')::integer;
    if v_cant < 2 or v_cant > 6 or v_correcta is null or v_correcta < 0 or v_correcta >= v_cant then
      raise exception 'opciones_invalidas';
    end if;

    insert into public.capacitacion_preguntas (capacitacion_id, enunciado, orden)
    values (v_id, btrim(v_pregunta ->> 'enunciado'), v_pos_p)
    returning id into v_pid;

    for v_opcion, v_pos_o in
      select t.valor, t.pos
      from jsonb_array_elements_text(v_pregunta -> 'opciones') with ordinality as t(valor, pos)
    loop
      insert into public.capacitacion_opciones (pregunta_id, texto, orden)
      values (v_pid, btrim(v_opcion), v_pos_o)
      returning id into v_oid;
      if v_pos_o - 1 = v_correcta then
        insert into public.capacitacion_correctas (pregunta_id, opcion_id) values (v_pid, v_oid);
      end if;
    end loop;
  end loop;

  return v_id;
end;
$$;
revoke execute on function public.guardar_capacitacion(bigint, jsonb) from public, anon;
grant execute on function public.guardar_capacitacion(bigint, jsonb) to authenticated;
