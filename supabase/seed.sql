-- SOLO LOCAL (se aplica con `supabase db reset`). Nunca se corre contra proyectos hospedados.
-- Usuarios de prueba con dominio @prueba.local. Las claves en texto plano están en
-- CLAUDE.local.md (ignorado por git); acá solo van sus hashes bcrypt.
-- Entran escribiendo el mail completo en el campo "usuario".
-- La operadora de coberturas tiene el permiso gestiona_coberturas (Etapa 1); el admin, no.
-- El médico tiene solo autoriza_formularios.
-- Afiliados, DNI y CUIL de abajo son INVENTADOS. Los catálogos de droguerías y obras
-- sociales son los reales (no son datos personales). Desde el 16/12 el padrón usa ente y
-- entidad; la obra social quedó solo como dato histórico.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'admin@prueba.local', '$2a$06$abHtek6Zew1wEXFQVb2vS.7Va62vr07bdMd3BLrWAhYMRRlLqdIbO', now(),
   '{"provider":"email","providers":["email"]}', '{"nombre":"Admin de prueba"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'coberturas@prueba.local', '$2a$06$olLFjczXj5j0T7a7yKPIWeVa3YwuBh9Wg1TDXAYtLdxV2uEwXh1/u', now(),
   '{"provider":"email","providers":["email"]}', '{"nombre":"Operadora de coberturas (prueba)"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   'empleado@prueba.local', '$2a$06$7d5omWYKSigwbgr5m2IfaOHMEf80CP4aiCfvKdUazBYL0iuqDl4Za', now(),
   '{"provider":"email","providers":["email"]}', '{"nombre":"Empleado de prueba"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated',
   'medico@prueba.local', '$2a$06$nyPIEMBslJ2lY29UWuaJdOiY.WTGYmuY0Rl0Gr8M7Gd9IZWNwwDoi', now(),
   '{"provider":"email","providers":["email"]}', '{"nombre":"Médico de prueba"}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       now(), now(), now()
from auth.users u
where u.email like '%@prueba.local';

-- El trigger crea cada perfil inactivo y con clave provisoria: se activan acá.
update public.perfiles
   set activo = true, debe_cambiar_clave = false,
       rol = case when usuario = 'admin@prueba.local' then 'admin' else 'usuario' end
 where usuario like '%@prueba.local';

update public.perfiles set gestiona_coberturas = true where usuario = 'coberturas@prueba.local';
update public.perfiles set autoriza_formularios = true where usuario = 'medico@prueba.local';

-- ---------------------------------------------------------------------
-- Coberturas especiales: catálogos
-- ---------------------------------------------------------------------
insert into public.cob_droguerias (nombre) values
  ('Rosfar'), ('Mediterránea'), ('Líder'), ('C&C Medical'), ('GLM Group-Pampa'), ('20 de Junio'),
  ('Divaro'), ('Suizo Argentina'), ('Kellerhoff'), ('Mis Validaciones'), ('Cofarsur');

insert into public.cob_obras_sociales (nombre) values
  ('OSFOT'), ('OSYC'), ('OSMITA'), ('UP'), ('EMINENTE'), ('OS VAREADORES'), ('ACCESMED'), ('PARTICULAR');

-- Vademécum de ejemplo (precios inventados).
insert into public.cob_drogas (nombre, presentacion, recupero_sur, permite_alternativo, precio_guia, precio_mis_validaciones) values
  ('Metformina', '850 mg x 30 comp.', 'no', true, 4500.00, 4200.00),
  ('Insulina glargina', '100 UI/ml x 5 lapiceras', 'condicional', true, 98000.00, null),
  ('Levonorgestrel + etinilestradiol', 'x 28 comp.', 'no', true, 7800.00, null),
  ('Tenofovir + emtricitabina', '300/200 mg x 30 comp.', 'si', false, 350000.00, 330000.00),
  ('Tamoxifeno', '20 mg x 30 comp.', 'si', true, 52000.00, null);

-- ---------------------------------------------------------------------
-- Coberturas especiales: 8 afiliados INVENTADOS, con fechas relativas a hoy
-- (día de Argentina) para ver todos los estados del semáforo.
-- ---------------------------------------------------------------------
insert into public.cob_afiliados
  (dni, cuil, apellido_nombre, es_confidencial, codigo_confidencial, condicion, obra_social_id, ente, entidad, plan,
   provincia, localidad, circuito, lugar_retiro, formulario_sin_fecha, notas)
select a.dni, a.cuil, a.nombre, a.conf, a.codigo, a.condicion, o.id,
       -- Como la migración de datos: OSFOT y EMINENTE -> Pensando, OSYC -> Bienestar, OSMITA sin ente,
       -- cualquier otra (UP, PARTICULAR) con los dos vacíos.
       case a.obra_social when 'OSFOT' then 'Pensando' when 'EMINENTE' then 'Pensando' when 'OSYC' then 'Bienestar' end,
       case a.obra_social when 'OSFOT' then 'OSFOT' when 'OSYC' then 'OSYC' when 'OSMITA' then 'OSMITA' when 'EMINENTE' then 'Eminente' end,
       a.plan,
       'Santa Fe', a.localidad, a.circuito, a.retiro, a.sin_fecha, 'Afiliado inventado para pruebas locales.'
from (values
  ('30111222', '20301112220', 'Inventado, Juan Prueba',  false, null,    'titular',   'OSFOT',      null,       'Rosario',  'estandar',  'Farmacia central', false),
  ('30111223', '27301112233', 'Ficticia, Ana Prueba',    false, null,    'adherente', 'OSFOT',      'ACCESMED', 'Rosario',  'estandar',  null,               false),
  ('30111224', null,          'Ejemplo, Carlos Prueba',  false, null,    'titular',   'OSYC',       null,       'Santa Fe', 'osyc_ec',   null,               false),
  ('30111225', '23301112254', 'Simulada, Marta Prueba',  true,  'FMXYZ', 'titular',   'OSFOT',      null,       'Rosario',  'richardet', null,               false),
  ('30111226', null,          'Demo, Laura Prueba',      false, null,    'titular',   'OSMITA',     null,       'Funes',    'estandar',  null,               true),
  ('30111227', '20301112271', 'Muestra, Pedro Prueba',   false, null,    'adherente', 'EMINENTE',   null,       'Rosario',  'bienestar', null,               false),
  ('30111229', null,          'Supuesto, Elena Prueba',  false, null,    'titular',   'UP',         null,       'Rosario',  'estandar',  null,               false),
  ('2911122',  '20029111228', 'Imaginario, Raúl Prueba', false, null,    'titular',   'PARTICULAR', null,       'Rosario',  'estandar',  null,               false)
) as a (dni, cuil, nombre, conf, codigo, condicion, obra_social, plan, localidad, circuito, retiro, sin_fecha)
join public.cob_obras_sociales o on o.nombre = a.obra_social;

insert into public.cob_afiliado_programas (afiliado_id, programa, diagnostico, porcentaje)
select af.id, p.programa, p.diagnostico, p.porcentaje
from (values
  ('30111222', 'diabetes',        'Diabetes tipo 2 (inventado)', null::smallint),
  ('30111223', 'anticonceptivos', null,                          null),
  ('30111224', 'oncologia',       'Diagnóstico inventado',       null),
  ('30111224', 'discapacidad',    null,                          null),
  ('30111225', 'hiv',             null,                          null),
  ('30111226', 'diabetes',        'Diabetes tipo 1 (inventado)', null),
  ('30111227', 'cobertura_70_40', 'Diagnóstico inventado',       70),
  ('30111229', 'otras',           'Diagnóstico inventado',       null),
  ('2911122',  'diabetes',        null,                          null)
) as p (dni, programa, diagnostico, porcentaje)
join public.cob_afiliados af on af.dni = p.dni;

-- El vigente es el de fecha más alta (vista cob_formulario_vigente). 30111224 tiene dos.
-- Estados (lejos de los bordes, por si el reloj del servidor está en UTC):
--   30111222 vigente (hace 2 meses) · 30111223 por vencer (vence en 15 días)
--   30111224 vencido (hace 8 meses; tiene uno más viejo en el historial)
--   30111225 vigente (confidencial) · 30111226 sin dato ("SI" sin fecha)
--   30111227 por vencer (vence en 5 días) · 30111229 sin formulario · 2911122 vencido
insert into public.cob_formularios_cronicidad (afiliado_id, fecha, cargado_por_nombre)
select af.id, f.fecha, 'Carga de prueba'
from (values
  ('30111224', (private.hoy_ar() - interval '14 months')::date),
  ('30111222', (private.hoy_ar() - interval '2 months')::date),
  ('30111223', (private.hoy_ar() - interval '6 months' + interval '15 days')::date),
  ('30111224', (private.hoy_ar() - interval '8 months')::date),
  ('30111225', (private.hoy_ar() - interval '1 month')::date),
  ('30111227', (private.hoy_ar() - interval '6 months' + interval '5 days')::date),
  ('2911122',  (private.hoy_ar() - interval '7 months')::date)
) as f (dni, fecha)
join public.cob_afiliados af on af.dni = f.dni
order by f.fecha;

insert into public.cob_medicacion_habitual (afiliado_id, droga_id, descripcion, cantidad_mensual)
select af.id, d.id, m.descripcion, m.cantidad
from (values
  ('30111222', 'Metformina',                       'Metformina 850 mg',           2.00),
  ('30111226', 'Insulina glargina',                'Insulina glargina 100 UI/ml', 1.00),
  ('30111225', 'Tenofovir + emtricitabina',        'Tenofovir + emtricitabina',   1.00),
  ('30111224', 'Tamoxifeno',                       'Tamoxifeno 20 mg',            1.00),
  ('30111223', 'Levonorgestrel + etinilestradiol', 'Anticonceptivo oral',         1.00)
) as m (dni, droga, descripcion, cantidad)
join public.cob_afiliados af on af.dni = m.dni
left join public.cob_drogas d on d.nombre = m.droga;

-- ---------------------------------------------------------------------
-- Autorización médica: 3 formularios INVENTADOS, hechos con las mismas RPC
-- que usa la app (así quedan igual que los de verdad): uno pendiente de un
-- afiliado confidencial, uno autorizado (hoy) y uno rechazado.
-- Los PDF están en supabase/archivos-prueba y los sube `supabase db reset`
-- (config.toml, [storage.buckets.coberturas-formularios]); acá va la fila que
-- deja Storage al subir, con quién lo subió.
-- ---------------------------------------------------------------------
insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
select 'coberturas-formularios', '00000000-0000-4000-8000-000000000002/' || f.archivo || '.pdf',
       '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002',
       jsonb_build_object('mimetype', 'application/pdf', 'size', f.bytes)
from (values
  ('a1a1a1a1-0000-4000-8000-000000000001', 710),
  ('a1a1a1a1-0000-4000-8000-000000000002', 710),
  ('a1a1a1a1-0000-4000-8000-000000000003', 710)
) as f (archivo, bytes);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', false); -- la operadora
select public.cob_enviar_formulario(
  (select id from public.cob_afiliados where dni = '30111225'),
  '[{"nombre_generico": "Tenofovir + emtricitabina", "presentacion": "300/200 mg x 30 comp.", "dosis_diaria": "1 comprimido", "cambio_dosis": false, "posologia": "1 por día, a la misma hora"}]',
  '[{"ruta": "00000000-0000-4000-8000-000000000002/a1a1a1a1-0000-4000-8000-000000000001.pdf", "nombre": "formulario-inventado-1.pdf", "mime": "application/pdf"}]');
select public.cob_enviar_formulario(
  (select id from public.cob_afiliados where dni = '30111222'),
  '[{"nombre_generico": "Metformina", "presentacion": "850 mg x 30 comp.", "dosis_diaria": "2 comprimidos", "cambio_dosis": true, "posologia": "1 con el almuerzo y 1 con la cena"},
    {"nombre_generico": "Enalapril", "presentacion": "10 mg x 30 comp.", "dosis_diaria": "1 comprimido", "cambio_dosis": false, "posologia": "1 a la mañana"}]',
  '[{"ruta": "00000000-0000-4000-8000-000000000002/a1a1a1a1-0000-4000-8000-000000000002.pdf", "nombre": "formulario-inventado-2.pdf", "mime": "application/pdf"}]');
select public.cob_enviar_formulario(
  (select id from public.cob_afiliados where dni = '2911122'),
  '[{"nombre_generico": "Metformina", "presentacion": "850 mg x 30 comp.", "dosis_diaria": "1 comprimido", "cambio_dosis": false, "posologia": "1 con la cena"}]',
  '[{"ruta": "00000000-0000-4000-8000-000000000002/a1a1a1a1-0000-4000-8000-000000000003.pdf", "nombre": "formulario-inventado-3.pdf", "mime": "application/pdf"}]');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', false); -- el médico
select public.cob_decidir_formulario(s.id, true, null)
  from public.cob_formularios_solicitudes s join public.cob_afiliados a on a.id = s.afiliado_id where a.dni = '30111222';
select public.cob_decidir_formulario(s.id, false, 'Falta la firma del médico tratante (inventado).')
  from public.cob_formularios_solicitudes s join public.cob_afiliados a on a.id = s.afiliado_id where a.dni = '2911122';
select set_config('request.jwt.claim.sub', '', false);
