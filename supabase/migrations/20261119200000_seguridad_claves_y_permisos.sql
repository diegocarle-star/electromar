-- =====================================================================
-- Seguridad (auditoría del 19/11/2026, docs en SECURITY_AUDIT.md):
--
--   1. M-05: la marca "debe cambiar la clave" ya no se apaga a mano.
--      Antes cualquiera con sesión llamaba a marcar_clave_cambiada() y la
--      apagaba sin cambiar la clave. Ahora la apaga un disparador cuando
--      Auth de Supabase cambia de verdad la clave en auth.users.
--   2. H-01: nadie se cambia a sí mismo los permisos (carga_recibos,
--      ve_datos_salud, rol) ni su propia marca de clave provisoria. Antes
--      un admin podía darse "Puede cargar recibos" y leer todos los recibos.
--
-- Compatible con el código anterior: el portal viejo llamaba a
-- marcar_clave_cambiada() después de cambiar la clave e ignoraba el
-- resultado. Con esta migración esa llamada falla en silencio y la marca
-- igual se apaga (por el disparador). Por eso se aplica ANTES del deploy.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) La marca de clave provisoria la apaga el cambio de clave real
-- ---------------------------------------------------------------------
create or replace function private.al_cambiar_clave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Corre cuando Auth guarda una clave nueva: el usuario desde "Mi cuenta"
  -- o un admin que la resetea. En el reset, la Edge Function vuelve a
  -- prender la marca justo después (debe cambiarla en el próximo ingreso).
  update public.perfiles set debe_cambiar_clave = false where id = new.id;
  return new;
end;
$$;
revoke execute on function private.al_cambiar_clave() from public, anon, authenticated;
comment on function private.al_cambiar_clave() is
  'Apaga perfiles.debe_cambiar_clave cuando cambia la clave en auth.users. Solo la usa el disparador.';

create trigger al_cambiar_clave
  after update of encrypted_password on auth.users
  for each row
  when (old.encrypted_password is distinct from new.encrypted_password)
  execute function private.al_cambiar_clave();

-- Ya no hace falta: apagaba la marca sin comprobar que la clave cambió.
drop function public.marcar_clave_cambiada();

-- ---------------------------------------------------------------------
-- 2) Nadie se cambia sus propios permisos
-- ---------------------------------------------------------------------
create or replace function private.bloquear_autoasignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- auth.uid() es null cuando escribe Auth, la Edge Function (service_role)
  -- o alguien desde el panel de Supabase: esos cambios siguen permitidos.
  if new.id = (select auth.uid()) and (
       old.carga_recibos      is distinct from new.carga_recibos
    or old.ve_datos_salud     is distinct from new.ve_datos_salud
    or old.rol                is distinct from new.rol
    or old.debe_cambiar_clave is distinct from new.debe_cambiar_clave
  ) then
    raise exception 'no_podes_cambiar_tus_permisos'
      using hint = 'Los permisos propios los cambia otro admin.';
  end if;
  return new;
end;
$$;
revoke execute on function private.bloquear_autoasignacion() from public, anon, authenticated;
comment on function private.bloquear_autoasignacion() is
  'Impide que alguien con sesión se cambie su propio rol, carga_recibos, ve_datos_salud o debe_cambiar_clave.';

create trigger antes_de_cambiar_permisos
  before update on public.perfiles
  for each row
  execute function private.bloquear_autoasignacion();
