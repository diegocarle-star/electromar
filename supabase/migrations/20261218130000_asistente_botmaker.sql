-- =====================================================================
-- Asistente de Botmaker (16/12, pedido de Baltazar)
-- Qué hace: suma la herramienta "asistente-botmaker", un enlace al cuaderno
-- de NotebookLM con las guías de Botmaker para asesores. La ven todos los
-- usuarios activos y queda tercera en "General" (orden 3), pegada a los
-- asistentes de Infomedical (1) y de Multisoft (2).
-- Lo que NO cambia: las políticas de herramientas ni las demás tarjetas.
-- =====================================================================

insert into public.herramientas
  (slug, nombre, descripcion, tipo, destino, orden, area_id, activa, para_todos) values
  ('asistente-botmaker', 'Asistente de Botmaker',
   'Un asistente (NotebookLM) al que le preguntás cómo se hace algo en Botmaker y te responde con las guías para asesores. No escribas datos de afiliados ni datos personales.',
   'enlace', 'https://notebook.google.com/notebook/8eefad23-edac-42ec-930f-c8fc9f1250f3', 3, null, true, true);
