-- =====================================================================
-- Vacaciones: pedir y conceder sin fecha de ingreso
-- (29/12/2026, spec: docs/SPEC_VACACIONES.md, D9 y D18).
-- Qué hace: cambia solo private.vacaciones_controlar_saldo. Sin fecha de
-- ingreso no hay saldo, así que no frena: decide un administrador. Con fecha,
-- controla como antes. Fechas, superposición y permisos no cambian.
-- Va después de 20261228120000 y 20261231120000. No toca datos.
-- =====================================================================
create or replace function private.vacaciones_controlar_saldo(
  p_perfil uuid, p_anio integer, p_dias integer, p_restar_pendientes boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ingreso date;
  v_libre   integer;
begin
  select s.fecha_ingreso, s.disponible - case when p_restar_pendientes then s.pendientes else 0 end
    into v_ingreso, v_libre
    from private.vacaciones_saldo(p_perfil, p_anio) s;
  if v_ingreso is null then
    return;
  end if;
  -- Con fecha siempre hay saldo; si faltara, no se deja pasar.
  if v_libre is null or p_dias > v_libre then
    raise exception 'saldo_insuficiente';
  end if;
end;
$$;
revoke execute on function private.vacaciones_controlar_saldo(uuid, integer, integer, boolean) from public, anon, authenticated;
comment on function private.vacaciones_controlar_saldo(uuid, integer, integer, boolean) is
  'Frena lo que no entra en el saldo del año. Sin fecha de ingreso no hay saldo y no frena: decide un administrador. Código: saldo_insuficiente.';

comment on function public.pedir_vacaciones(uuid, date, date, text) is
  'Crea un pedido y devuelve su id. p_perfil nulo o propio: pendiente, desde hoy. Otra persona (solo admin): aprobado, desde el 1/10 del período en curso. Siempre hasta hoy + 365. Sin fecha de ingreso no controla el saldo. Códigos: no_autorizado, persona_invalida, fechas_invalidas, observaciones_largas, fechas_superpuestas, saldo_insuficiente.';
comment on function public.resolver_vacaciones(bigint, text, text) is
  'Un admin aprueba o rechaza un pedido pendiente (nunca el propio), con motivo opcional. Al aprobar vuelve a controlar el saldo, salvo que falte la fecha de ingreso. Códigos: no_autorizado, estado_invalido, motivo_largo, pedido_no_encontrado, no_resolves_lo_tuyo, transicion_invalida, saldo_insuficiente.';
