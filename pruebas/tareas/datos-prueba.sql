-- =====================================================================
-- NO CORRER EN PRODUCCIÓN.
-- Tareas INVENTADAS, solo para la base de pruebas (portal-pruebas,
-- cpdzdonxgoqxcuabdezy). Las horas se calculan desde "ahora", así siempre hay
-- una por vencer, una vencida, una bloqueada, una completada tarde, etc.
-- Usa los usuarios de prueba admin.pruebas, emp.uno, emp.dos y emp.tres.
-- Se puede correr más de una vez: borra antes lo que cargó la vez anterior
-- (todo lo de prueba lleva "(prueba)" al final del título).
--
-- Por qué se cargan directo y no con crear_tareas: la función no deja crear
-- tareas ya vencidas ni completadas (y está bien que no deje). Acá, como
-- dueños de la base, se arman con su historial para poder ver cada estado.
-- =====================================================================

-- Freno: si no está el usuario de pruebas, no es la base de pruebas.
do $$
begin
  if not exists (select 1 from public.perfiles where usuario = 'admin.pruebas') then
    raise exception 'Esta no parece la base de pruebas (no existe admin.pruebas). No se cargó nada.';
  end if;
  if (select count(*) from public.perfiles where usuario in ('emp.uno', 'emp.dos', 'emp.tres') and activo) < 3 then
    raise exception 'Faltan emp.uno, emp.dos o emp.tres (activos). No se cargó nada.';
  end if;
end;
$$;

-- Limpieza de una carga anterior. El historial no se borra desde el portal
-- (disparador); acá se apaga un momento solo para los datos de prueba.
alter table public.tarea_eventos disable trigger tarea_eventos_no_se_editan;
delete from public.tarea_eventos where tarea_id in (select id from public.tareas where titulo like '%(prueba)');
alter table public.tarea_eventos enable trigger tarea_eventos_no_se_editan;
delete from public.tareas where titulo like '%(prueba)';

-- Arma una tarea con su historial. Solo existe mientras dura esta conexión.
create or replace function pg_temp.tarea_prueba(
  p_usuario text, p_titulo text, p_descripcion text, p_estado text,
  p_creada interval,   -- hace cuánto se creó
  p_vence interval,    -- fecha límite, desde ahora (negativo = ya pasó)
  p_motivo text default null,
  p_cerrada interval default null  -- hace cuánto se completó o anuló (o se bloqueó)
) returns bigint language plpgsql as $$
declare
  v_admin uuid := (select id from public.perfiles where usuario = 'admin.pruebas');
  v_nombre_admin text := (select coalesce(nombre, usuario) from public.perfiles where usuario = 'admin.pruebas');
  v_persona uuid := (select id from public.perfiles where usuario = p_usuario);
  v_nombre text := (select coalesce(nombre, usuario) from public.perfiles where usuario = p_usuario);
  v_creada timestamptz := now() - p_creada;
  v_vence timestamptz := date_trunc('minute', now() + p_vence);
  v_cuando timestamptz := now() - coalesce(p_cerrada, interval '0');
  v_id bigint;
begin
  insert into public.tareas (titulo, descripcion, asignado_id, estado, vence_en, motivo_bloqueo, completada_en,
                             motivo_anulacion, creado_por, creado_por_nombre, creado_en, actualizado_en)
  values (p_titulo, p_descripcion, v_persona, p_estado, v_vence,
          case when p_estado = 'bloqueada' then p_motivo end,
          case when p_estado = 'completada' then v_cuando end,
          case when p_estado = 'anulada' then p_motivo end,
          v_admin, v_nombre_admin, v_creada, greatest(v_creada, v_cuando))
  returning id into v_id;

  insert into public.tarea_eventos (tarea_id, tipo, vence_despues, autor_id, autor_nombre, creado_en)
  values (v_id, 'creada', v_vence, v_admin, v_nombre_admin, v_creada);

  if p_estado in ('bloqueada', 'completada') then
    insert into public.tarea_eventos (tarea_id, tipo, motivo, autor_id, autor_nombre, creado_en)
    values (v_id, p_estado, case when p_estado = 'bloqueada' then p_motivo end, v_persona, v_nombre, v_cuando);
  elsif p_estado = 'anulada' then
    insert into public.tarea_eventos (tarea_id, tipo, motivo, autor_id, autor_nombre, creado_en)
    values (v_id, 'anulada', p_motivo, v_admin, v_nombre_admin, v_cuando);
  end if;
  return v_id;
end;
$$;

-- emp.uno: por vencer, vencida, con tiempo y una anulada
select pg_temp.tarea_prueba('emp.uno', 'Revisar facturas del trámite 4521 (prueba)',
  'Texto inventado. Controlar que estén todas las facturas del trámite.', 'pendiente', '1 day', '5 hours');
select pg_temp.tarea_prueba('emp.uno', 'Cargar autorizaciones de la semana (prueba)',
  null, 'pendiente', '4 days', '-2 days');
select pg_temp.tarea_prueba('emp.uno', 'Preparar resumen de reintegros (prueba)',
  'Texto inventado. Resumen para la reunión del viernes.', 'pendiente', '2 hours', '3 days');
select pg_temp.tarea_prueba('emp.uno', 'Tarea cargada por error (prueba)',
  null, 'anulada', '2 days', '1 day', 'Se cargó dos veces (texto inventado)', '1 day');

-- emp.dos: bloqueada por vencer y completada tarde (aviso a los admins por 24 h)
select pg_temp.tarea_prueba('emp.dos', 'Responder reclamo del trámite 7788 (prueba)',
  null, 'bloqueada', '1 day', '20 hours', 'Espero los datos de Auditoría por el trámite 7788 (texto inventado)', '3 hours');
select pg_temp.tarea_prueba('emp.dos', 'Actualizar planilla de prestadores (prueba)',
  null, 'completada', '2 days', '-6 hours', null, '3 hours');

-- emp.tres: con tiempo y una completada a tiempo
select pg_temp.tarea_prueba('emp.tres', 'Leer el instructivo del portal (prueba)',
  'Texto inventado. Mirar el video de bienvenida y las capacitaciones.', 'pendiente', '1 hour', '7 days');
select pg_temp.tarea_prueba('emp.tres', 'Archivar trámites cerrados (prueba)',
  null, 'completada', '3 days', '2 days', null, '1 hour');

-- admin.pruebas: una propia (para probar los botones de empleado en el detalle de admin)
select pg_temp.tarea_prueba('admin.pruebas', 'Revisar las tareas del equipo (prueba)',
  null, 'pendiente', '1 hour', '2 days');

-- Control: una fila por estado
select p.usuario, t.estado, t.titulo,
       (t.vence_en at time zone 'America/Argentina/Buenos_Aires')::text as vence_ar
  from public.tareas t join public.perfiles p on p.id = t.asignado_id
 where t.titulo like '%(prueba)'
 order by p.usuario, t.vence_en;
