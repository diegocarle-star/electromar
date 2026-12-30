-- =====================================================================
-- Datos de afiliados del bot (07/12/2026, pedido de Baltazar)
-- Agrega al inicio un enlace a la planilla de Google donde el bot de
-- Botmaker guarda los pedidos de actualización de datos (teléfono, mail y
-- domicilio). El portal NO lee ni guarda esos datos: solo lleva a la planilla.
-- Como tiene datos personales, NO es para todos: la ven los admins y quien la
-- tenga asignada (Admin > Usuarios). Además, la planilla se comparte en
-- Google solo con esas cuentas, nunca con "cualquiera con el enlace".
-- Sin "?authuser=": ese número elige la cuenta del navegador de quien copió
-- el link y a otra persona le abriría la cuenta equivocada.
-- =====================================================================

insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id, para_todos) values
  ('datos-afiliados-bot', 'Datos de afiliados (bot)',
   'Planilla con los datos de contacto que los afiliados actualizan desde el bot.',
   'enlace', 'https://docs.google.com/spreadsheets/d/1pPYLjcpvsRuaDr74eQLQtBr5WSysjMJVDCxKeo4AgGo/edit', 30, null, false);
