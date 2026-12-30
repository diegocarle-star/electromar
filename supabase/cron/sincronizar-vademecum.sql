-- =====================================================================
-- Programación de la sincronización automática del Vademécum Alfa Beta
-- (pg_cron + pg_net).
--
-- NO es una migración: se aplica A MANO, una vez por proyecto (cuando
-- el usuario apruebe pasar a producción), desde el SQL Editor de Supabase.
--
-- Qué hace: de lunes a sábado a las 09:30 UTC (06:30 AR) y a las 16:30 UTC
-- (13:30 AR, por si Alfa Beta publica una 2.ª actualización diaria) llama a
-- la Edge Function "sincronizar-vademecum" con el header x-vademecum-secreto.
-- Si Alfa Beta no publicó un archivo nuevo, la función corta en < 1 s.
--
-- Antes de correrlo:
--   1. Desplegar la función:
--        npx supabase@2.120.0 functions deploy sincronizar-vademecum
--      (supabase/config.toml ya le pone verify_jwt = false).
--   2. Cargar los secretos de la función (Dashboard > Edge Functions > Secrets):
--        - ALFABETA_USUARIO
--        - ALFABETA_CLAVE
--        - ALFABETA_SYNC_SECRETO (32+ caracteres al azar)
--   3. Guardar en Vault la URL y el MISMO secreto:
--        select vault.create_secret('https://<ref>.supabase.co/functions/v1/sincronizar-vademecum',
--                                   'vademecum_alfabeta_url');
--        select vault.create_secret('<el mismo ALFABETA_SYNC_SECRETO>',
--                                   'vademecum_alfabeta_secreto');
--
-- Para sacarlo: select cron.unschedule('sincronizar-vademecum');
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'sincronizar-vademecum',
  '30 9,16 * * 1-6',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'vademecum_alfabeta_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-vademecum-secreto', (select decrypted_secret from vault.decrypted_secrets where name = 'vademecum_alfabeta_secreto')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- Comprobar: select jobname, schedule, active from cron.job where jobname = 'sincronizar-vademecum';
-- Últimas corridas: select status, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'sincronizar-vademecum')
--   order by start_time desc limit 5;
