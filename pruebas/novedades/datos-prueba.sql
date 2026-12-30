-- =====================================================================
-- NO CORRER EN PRODUCCIÓN.
-- Datos INVENTADOS de Novedades, solo para la base de pruebas
-- (portal-pruebas, cpdzdonxgoqxcuabdezy). Las fechas se calculan desde
-- "hoy" en Argentina, así siempre hay algo de hoy y de dentro de 3 días.
-- Usa los usuarios de prueba admin.pruebas, liq.prueba, emp.uno y emp.dos.
-- Se puede correr más de una vez: borra antes lo que cargó la vez anterior.
-- =====================================================================

-- Freno: si no está el usuario de pruebas, no es la base de pruebas.
do $$
begin
  if not exists (select 1 from public.perfiles where usuario = 'admin.pruebas') then
    raise exception 'Esta no parece la base de pruebas (no existe admin.pruebas). No se cargó nada.';
  end if;
end;
$$;

-- Limpieza de una carga anterior (todo lo de prueba lleva "(prueba)" en el título).
delete from public.comunicados where titulo like '%(prueba)%' and estado = 'borrador';
-- Publicados y archivados no se borran desde el portal; acá sí (somos el dueño de la base).
alter table public.comunicados disable trigger al_guardar_comunicado;
delete from public.comunicados where titulo like '%(prueba)%';
alter table public.comunicados enable trigger al_guardar_comunicado;
delete from public.efemerides where titulo like '%(prueba)%';
delete from public.cumpleanos
 where perfil_id in (select id from public.perfiles where usuario in ('emp.uno', 'emp.dos', 'liq.prueba'));

-- Comunicados: se crean como borrador y se publican (como lo haría el portal).
insert into public.comunicados (titulo, cuerpo, pide_confirmacion) values
  ('Nuevo horario de atención (prueba)',
   'Texto inventado para probar el portal.' || chr(10) || chr(10) ||
   'Desde el lunes, la atención es de 8 a 16. Este comunicado pide confirmar la lectura.',
   true),
  ('Corte de luz programado (prueba)',
   'Texto inventado. El jueves puede haber un corte de luz de una hora. Guardá tu trabajo.',
   false),
  ('Recordatorio viejo (prueba)',
   'Texto inventado de un comunicado que ya no está destacado.',
   false),
  ('Borrador sin publicar (prueba)',
   'Texto inventado. Este nunca se publica: solo lo ve un admin.',
   false),
  ('Comunicado archivado (prueba)',
   'Texto inventado de un comunicado que se publicó y después se archivó.',
   false);

update public.comunicados set enlace = 'https://example.com/'
 where titulo = 'Corte de luz programado (prueba)';

update public.comunicados set estado = 'publicado'
 where titulo in ('Nuevo horario de atención (prueba)', 'Recordatorio viejo (prueba)', 'Comunicado archivado (prueba)');
update public.comunicados set estado = 'publicado', destacar_hasta = private.hoy_ar() + 3
 where titulo = 'Corte de luz programado (prueba)';
update public.comunicados set destacar_hasta = private.hoy_ar() - 1
 where titulo = 'Recordatorio viejo (prueba)';
update public.comunicados set estado = 'archivado'
 where titulo = 'Comunicado archivado (prueba)';

-- Efemérides inventadas (no son días mundiales reales): hoy, en 3 días,
-- el 29/2 y una apagada.
insert into public.efemerides (dia, mes, titulo, descripcion, enlace, activa)
select extract(day from private.hoy_ar())::smallint, extract(month from private.hoy_ar())::smallint,
       'Día inventado de la hidratación (prueba)', 'Efeméride inventada para probar el recuadro "Hoy".',
       'https://example.com/', true
union all
select extract(day from private.hoy_ar() + 3)::smallint, extract(month from private.hoy_ar() + 3)::smallint,
       'Día inventado del descanso (prueba)', null, null, true
union all
select 29, 2, 'Día inventado del año bisiesto (prueba)', 'Cae el 29/2; en años no bisiestos se muestra el 28/2.', null, true
union all
select extract(day from private.hoy_ar() + 1)::smallint, extract(month from private.hoy_ar() + 1)::smallint,
       'Efeméride apagada (prueba)', 'No tiene que aparecer: está desactivada.', null, false;

-- Cumpleaños (solo día y mes): emp.uno hoy, emp.dos en 3 días, liq.prueba el 29/2.
insert into public.cumpleanos (perfil_id, dia, mes)
select id, extract(day from private.hoy_ar())::smallint, extract(month from private.hoy_ar())::smallint
  from public.perfiles where usuario = 'emp.uno'
union all
select id, extract(day from private.hoy_ar() + 3)::smallint, extract(month from private.hoy_ar() + 3)::smallint
  from public.perfiles where usuario = 'emp.dos'
union all
select id, 29, 2 from public.perfiles where usuario = 'liq.prueba';
