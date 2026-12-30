-- =====================================================================
-- Enlace del Asistente de Multisoft (01/12, lo pasó Agustín)
-- Qué hace: le carga el link del cuaderno de NotebookLM a la herramienta
-- "asistente-multisoft" (creada sin enlace en 20261201130000).
-- Sin "?authuser=1": ese número elige la cuenta de Google del navegador de
-- quien copió el link; a otra persona le abriría la cuenta equivocada.
-- =====================================================================

update public.herramientas
   set destino = 'https://notebook.google.com/notebook/347e66ac-89d9-4a8a-997c-1c718b560f4f'
 where slug = 'asistente-multisoft';
