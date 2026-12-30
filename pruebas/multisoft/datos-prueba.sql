-- =====================================================================
-- Datos INVENTADOS para probar Multisoft en la base de PRUEBAS
-- (portal-pruebas, cpdzdonxgoqxcuabdezy). NUNCA en producción.
--
-- Carga:
--   - 3 capacitaciones de Multisoft (2 publicadas y 1 borrador), sin preguntas.
--   - 1 capacitación de IA con una pregunta, para comprobar que el
--     apartado de IA sigue mostrando solo las suyas y que el cuestionario anda.
-- Los videos son públicos y conocidos de YouTube (nada de la empresa).
-- Se puede volver a correr: primero borra lo que cargó antes (todo lo que
-- empieza con "Prueba ·").
-- Correr en el SQL Editor de Supabase (como superusuario).
-- =====================================================================

delete from public.capacitaciones where titulo like 'Prueba · %';

insert into public.capacitaciones (titulo, descripcion, video_id, publicada, orden, serie) values
  ('Prueba · Carga manual de compras',
   'Grabación inventada para probar el apartado. Cómo cargar una factura de compra a mano.',
   'aqz-KE-bpKQ', true, 10, 'multisoft'),
  ('Prueba · Importación desde ARCA',
   'Grabación inventada para probar el apartado. Traer los comprobantes de golpe.',
   'eRsGyueVLvQ', true, 20, 'multisoft'),
  ('Prueba · Análisis de deuda (borrador)',
   'Borrador inventado: solo lo ven los admins.',
   'jNQXAC9IVRw', false, 30, 'multisoft');

with c as (
  insert into public.capacitaciones (titulo, descripcion, video_id, publicada, orden, serie)
  values ('Prueba · IA con cuestionario',
          'Capacitación de IA inventada, con una pregunta de repaso.',
          'jNQXAC9IVRw', true, 10, 'ia')
  returning id
), p as (
  insert into public.capacitacion_preguntas (capacitacion_id, enunciado, orden)
  select id, '¿Hay que revisar lo que responde la IA?', 1 from c
  returning id
), o as (
  insert into public.capacitacion_opciones (pregunta_id, texto, orden)
  select p.id, x.texto, x.orden from p, (values ('No', 1), ('Sí, siempre', 2)) as x(texto, orden)
  returning id, pregunta_id, texto
)
insert into public.capacitacion_correctas (pregunta_id, opcion_id)
select pregunta_id, id from o where texto = 'Sí, siempre';

select serie, titulo, publicada from public.capacitaciones where titulo like 'Prueba · %' order by serie, orden;
