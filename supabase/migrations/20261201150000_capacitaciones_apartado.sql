-- =====================================================================
-- Cambio de plan de Multisoft (01/12, pedido de Agustín)
-- Antes (20261201130000): una herramienta "Multisoft" con el asistente
-- adentro, y el asistente oculto del inicio (columna en_inicio).
-- Ahora:
--   1. La tarjeta "Capacitaciones de IA" pasa a ser "Capacitaciones": abre
--      un apartado donde se elige entre Capacitaciones de IA y de Multisoft.
--   2. El "Asistente de Multisoft" es una tarjeta más del inicio, pegada al
--      Asistente de Infomedical (orden 905: después del 900 y antes de
--      "Cargar horas extra", 910).
--   3. Se borra la herramienta "multisoft" (ya no hay página Multisoft) y la
--      columna en_inicio, que ya no usa nada.
-- Lo que NO cambia: políticas, capacitaciones.serie y guardar_capacitacion.
-- =====================================================================

update public.herramientas
   set nombre = 'Capacitaciones',
       descripcion = 'Videos de capacitación: de IA (con preguntas de repaso) y de Multisoft (grabaciones).'
 where slug = 'capacitaciones';

update public.herramientas
   set orden = 905
 where slug = 'asistente-multisoft';

-- Su registro de uso (uso_herramientas) se borra en cascada: era de prueba.
delete from public.herramientas where slug = 'multisoft';

alter table public.herramientas drop column en_inicio;
