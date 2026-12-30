-- Facturas recibidas dentro del portal.
-- 1. Permiso por usuario para ver datos de afiliados (nombre, plan,
--    autorización). Arranca en "no": lo habilita un admin, uno por uno.
-- 2. La herramienta "Facturas recibidas" (interna). Nadie la tiene asignada
--    todavía (los admins la ven igual).
alter table public.perfiles
  add column ve_datos_salud boolean not null default false;

comment on column public.perfiles.ve_datos_salud is
  'Puede ver datos de afiliados en las herramientas (ej. detalle de facturas). Solo lo cambia un admin.';

insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id) values
  ('facturas-portal', 'Facturas recibidas (en prueba)',
   'Las facturas que llegan por mail, leídas de la planilla y ordenadas: filtros, totales por prestador y exportación a Excel.',
   'interna', '/herramientas/facturas', 18,
   (select id from public.areas where nombre = 'Facturación'));
