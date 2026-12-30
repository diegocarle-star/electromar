-- =====================================================================
-- Capacitaciones de Botmaker (16/12, pedido de Baltazar)
-- Qué hace:
--   1. Suma 'botmaker' a las series permitidas de capacitaciones: un tercer
--      apartado, para los asesores que atienden chats. Lleva preguntas de
--      repaso opcionales, igual que 'ia'.
--   2. La tarjeta "Capacitaciones" del inicio nombra a Botmaker, así el
--      buscador también la encuentra por esa palabra.
-- Lo que NO cambia: las políticas RLS (publicadas para cualquier activo,
-- borradores solo para admins), guardar_capacitacion (ya guarda la serie que
-- recibe y solo le prohíbe preguntas a 'multisoft') ni las capacitaciones
-- que ya existen.
-- Publicación: va ANTES del push a main. El portal viejo no se entera.
-- =====================================================================

alter table public.capacitaciones
  drop constraint capacitaciones_serie_valida,
  add constraint capacitaciones_serie_valida check (serie in ('ia', 'multisoft', 'botmaker'));

comment on column public.capacitaciones.serie is
  'Apartado donde se muestra: ia = Capacitaciones de IA y botmaker = Capacitaciones de Botmaker (las dos con cuestionario opcional), multisoft = apartado Multisoft (sin cuestionario).';

update public.herramientas
   set descripcion = 'Videos de capacitación: de IA y de Botmaker (con preguntas de repaso) y de Multisoft (grabaciones).'
 where slug = 'capacitaciones';
