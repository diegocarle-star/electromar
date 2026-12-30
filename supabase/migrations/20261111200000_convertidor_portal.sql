-- Convertidor Farmanexus dentro del portal (versión en prueba).
-- Es una herramienta "interna": corre en el portal, detrás del login.
-- No reemplaza al convertidor actual: Laura sigue usando el enlace de siempre
-- hasta que se pruebe con planillas reales. Nadie la tiene asignada todavía
-- (los admins la ven igual).
insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id) values
  ('convertidor-portal', 'Convertidor Farmanexus (nueva versión, en prueba)',
   'El mismo TXT para Presmed, pero dentro del portal y con una revisión que avisa qué datos llegarían mal antes de descargar.',
   'interna', '/herramientas/convertidor-farmanexus', 15,
   (select id from public.areas where nombre = 'Facturación'));
