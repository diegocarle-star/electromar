-- =====================================================================
-- Convertidor: queda solo el integrado al portal (16/11, pedido de Agustín)
-- Qué hace:
--   1. El convertidor que corre dentro del portal deja de estar "en prueba":
--      toma el nombre y el lugar del enlace viejo.
--   2. Se borra del portal el enlace al convertidor externo.
--      El sitio viejo (convertidor-farmanexus.vercel.app) NO se toca: sigue
--      funcionando para quien entre con el link directo.
-- Nota: el slug sigue siendo 'convertidor-portal' porque la página del
-- convertidor lo usa para comprobar el permiso.
-- Al borrar la herramienta vieja se borra también su registro de uso
-- (eran solo aperturas de prueba de los admins).
-- =====================================================================

update public.herramientas
   set nombre      = 'Convertidor Farmanexus a Presmed',
       descripcion = 'Pasa el Excel de Farmanexus al formato que pide Presmed para importar. Antes de descargar revisa los datos y te avisa cuáles llegarían mal.',
       orden       = 10
 where slug = 'convertidor-portal';

delete from public.herramientas where slug = 'convertidor';
