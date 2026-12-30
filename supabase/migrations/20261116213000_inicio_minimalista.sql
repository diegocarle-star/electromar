-- =====================================================================
-- Inicio más simple (16/11, pedido de Agustín)
-- Qué hace:
--   1. Saca la descripción de todas las herramientas del inicio: queda solo
--      el nombre y el botón "Abrir".
--   2. El enlace a NotebookLM pasa a llamarse "Asistente de Infomedical".
--      (El slug sigue siendo 'dudas-infomedical': es el identificador interno.)
-- No cambia permisos ni quién ve cada herramienta.
-- =====================================================================

update public.herramientas set descripcion = null where descripcion is not null;

update public.herramientas set nombre = 'Asistente de Infomedical' where slug = 'dudas-infomedical';
