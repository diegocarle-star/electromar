-- =====================================================================
-- Programación del aviso diario de Coberturas especiales (pg_cron + pg_net)
--
-- NO es una migración: se aplica A MANO, una vez por proyecto (pruebas y
-- después producción, con OK), desde el SQL Editor de Supabase. No va en
-- supabase/migrations porque depende de la URL de cada proyecto y de un
-- secreto, y porque la prueba de permisos (PGlite) no trae estas extensiones.
--
-- Qué hace: todos los días a las 11:00 UTC (8:00 de Argentina) llama a la Edge
-- Function "avisos-coberturas" con el secreto en el header x-aviso-secreto.
-- Si el cron se dispara de más, la función no repite el aviso del día
-- (cob_avisos_reservar_dia).
--
-- Antes de correrlo:
--   1. Desplegar la función: npx supabase@2.120.0 functions deploy avisos-coberturas
--      (supabase/config.toml ya le pone verify_jwt = false).
--   2. Cargar los secretos de la función (Dashboard > Edge Functions > Secrets,
--      o "supabase secrets set"): AVISOS_COBERTURAS_SECRETO (32 caracteres o
--      más, al azar), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT (los
--      mismos valores que NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y
--      VAPID_SUBJECT de Vercel).
--   3. Guardar en Vault la URL de la función y el MISMO secreto (reemplazar
--      los <...>; nunca commitear los valores reales):
--
--        select vault.create_secret('https://<ref>.supabase.co/functions/v1/avisos-coberturas',
--                                   'avisos_coberturas_url');
--        select vault.create_secret('<el mismo AVISOS_COBERTURAS_SECRETO>',
--                                   'avisos_coberturas_secreto');
--
-- Para cambiar el secreto: vault.update_secret(...) y el secreto de la función.
-- Para sacarlo: select cron.unschedule('avisos-coberturas');
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Si ya estaba programado, se reemplaza (cron.schedule con el mismo nombre
-- actualiza el horario y el comando).
select cron.schedule(
  'avisos-coberturas',
  '0 11 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_coberturas_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-aviso-secreto', (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_coberturas_secreto')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- Comprobar: select jobname, schedule, active from cron.job where jobname = 'avisos-coberturas';
-- Últimas corridas: select status, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'avisos-coberturas')
--   order by start_time desc limit 5;
-- Respuesta de la función: select status_code, content from net._http_response order by created desc limit 5;
