-- =====================================================================
-- Cuadros Tarifarios SSS (21/11/2026)
-- Herramienta interna: corre en el portal, detrás del login
-- (/herramientas/cuadros-tarifarios). Lee el Excel de precios de Bienestar
-- y Eminente en el navegador y arma el CSV que pide la Superintendencia de
-- Servicios de Salud (Res. 645/2025). No guarda nada en la base.
-- Sin área por ahora (aparece en el grupo "General" del inicio). Como el
-- convertidor Farmanexus, la ven los admins y quien la tenga asignada.
-- Plan: docs/PLAN_CUADROS_TARIFARIOS.md
-- =====================================================================

insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id) values
  ('cuadros-tarifarios', 'Cuadros Tarifarios SSS',
   'Pasa el Excel de precios de Bienestar y Eminente al archivo que pide la Superintendencia para el trámite de Cuadros Tarifarios.',
   'interna', '/herramientas/cuadros-tarifarios', 20, null);
