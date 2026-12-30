-- =====================================================================
-- Asistentes juntos en el inicio (01/12, pedido de Agustín)
-- Qué hace: pone el Asistente de Infomedical y el de Multisoft como los dos
-- PRIMEROS de la sección "General" (orden 1 y 2), así en la grilla quedan
-- siempre uno al lado del otro (o uno abajo del otro en el celular), tenga
-- cada persona las herramientas generales que tenga.
-- Ojo: desde este cambio el portal pone "General" siempre al final del
-- inicio (src/lib/herramientas.ts), así que un orden bajo ya no la sube.
-- =====================================================================

update public.herramientas set orden = 1 where slug = 'dudas-infomedical';
update public.herramientas set orden = 2 where slug = 'asistente-multisoft';
