-- =====================================================================
-- Herramienta "Multisoft" y su asistente (01/12, plan docs/PLAN_MULTISOFT.md)
-- Qué hace:
--   1. Agrega a las herramientas la marca "en_inicio" (por defecto true).
--      Una herramienta con en_inicio = false NO se muestra como tarjeta en el
--      inicio, pero sigue funcionando por /ir/<slug> (registra el uso y valida
--      el destino) y la sigue decidiendo la misma política de lectura. Sirve
--      para enlaces que viven DENTRO de otra pantalla.
--   2. Carga dos herramientas, visibles para todos los activos:
--      - "Multisoft" (página interna /herramientas/multisoft): tarjeta del
--        inicio, sección "General".
--      - "Asistente de Multisoft" (enlace a NotebookLM): solo se abre desde
--        el botón de la página Multisoft (en_inicio = false). Queda SIN
--        enlace: el link real lo pasa Agustín y se carga en una migración
--        aparte. Mientras tanto, la página muestra el botón deshabilitado.
-- Lo que NO cambia: las políticas de herramientas (para_todos, activa y
-- asignaciones siguen igual); en_inicio no da ni quita acceso.
-- =====================================================================

alter table public.herramientas
  add column en_inicio boolean not null default true;

comment on column public.herramientas.en_inicio is
  'false = no se muestra como tarjeta en el inicio (se abre desde otra pantalla por /ir/<slug>). No cambia quién puede verla.';

-- orden 895/896: en "General", después de Capacitaciones de IA (890) y antes
-- del Asistente de Infomedical (900).
insert into public.herramientas
  (slug, nombre, descripcion, tipo, destino, orden, area_id, activa, para_todos, en_inicio) values
  ('multisoft', 'Multisoft',
   'El asistente de Multisoft y las capacitaciones grabadas del sistema contable.',
   'interna', '/herramientas/multisoft', 895, null, true, true, true),
  ('asistente-multisoft', 'Asistente de Multisoft',
   'Un asistente (NotebookLM) armado con las capacitaciones de Multisoft. No escribas datos de afiliados, de sueldos ni datos personales.',
   'enlace', null, 896, null, true, true, false);
