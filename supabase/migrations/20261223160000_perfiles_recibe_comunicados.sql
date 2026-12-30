-- =====================================================================
-- Recibe comunicados (23/12/2026)
-- Qué hace:
--   1. Agrega public.perfiles.recibe_comunicados (boolean default true)
--      para poder excluir a usuarios internos puntuales solo de Comunicados
--      (sin ocultar Efemérides ni Cumpleaños).
--   2. Suma recibe_comunicados a private.bloquear_autoasignacion() para
--      que nadie se lo cambie a sí mismo.
--   3. Crea private.recibe_comunicados(): interno activo con la bandera
--      en true.
--   4. Ajusta las 3 políticas RLS de comunicados y comunicado_lecturas
--      (no toca efemerides, cumpleanos ni cumpleanos_proximos).
--      public.buscar es SECURITY INVOKER, así que también queda cubierto.
--
-- Publicación: solo agrega una columna con default true y actualiza
-- funciones/políticas de forma compatible.
-- =====================================================================

-- 1) Columna nueva en perfiles
alter table public.perfiles
  add column recibe_comunicados boolean not null default true;

comment on column public.perfiles.recibe_comunicados is
  'Si el usuario interno recibe comunicados en Novedades, Inicio y Buscador (true por defecto; los admins siempre ven todos).';

-- 2) Bloquear autoasignación (copiada de 20261221120000_consultas_externos.sql + recibe_comunicados)
create or replace function private.bloquear_autoasignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id = (select auth.uid()) and (
       old.carga_recibos        is distinct from new.carga_recibos
    or old.ve_datos_salud       is distinct from new.ve_datos_salud
    or old.habilita_vencidas    is distinct from new.habilita_vencidas
    or old.gestiona_coberturas  is distinct from new.gestiona_coberturas
    or old.edita_prestadores    is distinct from new.edita_prestadores
    or old.autoriza_formularios is distinct from new.autoriza_formularios
    or old.asigna_tareas        is distinct from new.asigna_tareas
    or old.consultas_externos   is distinct from new.consultas_externos
    or old.recibe_comunicados   is distinct from new.recibe_comunicados
    or old.rol                  is distinct from new.rol
    or old.tipo                 is distinct from new.tipo
    or old.externo_id           is distinct from new.externo_id
    or old.debe_cambiar_clave   is distinct from new.debe_cambiar_clave
  ) then
    raise exception 'no_podes_cambiar_tus_permisos'
      using hint = 'Los permisos propios los cambia otro admin.';
  end if;
  return new;
end;
$$;
revoke execute on function private.bloquear_autoasignacion() from public, anon, authenticated;
comment on function private.bloquear_autoasignacion() is
  'Impide que alguien con sesión se cambie su rol, tipo, externo_id, permisos o debe_cambiar_clave.';

-- 3) Helper private.recibe_comunicados()
create or replace function private.recibe_comunicados()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid())
      and activo
      and tipo = 'interno'
      and recibe_comunicados
  );
$$;
revoke execute on function private.recibe_comunicados() from public, anon;
grant execute on function private.recibe_comunicados() to authenticated;
comment on function private.recibe_comunicados() is
  'Verdadero si quien llama es un usuario interno activo con perfiles.recibe_comunicados = true.';

-- 4) Actualizar las 3 políticas RLS (solo comunicados y sus lecturas)
alter policy "comunicados: activos leen los publicados; admin todos" on public.comunicados
  using ((estado = 'publicado' and (select private.recibe_comunicados())) or (select private.es_admin()));

alter policy "comunicado_lecturas: las propias o admin" on public.comunicado_lecturas
  using ((perfil_id = (select auth.uid()) and (select private.recibe_comunicados())) or (select private.es_admin()));

alter policy "comunicado_lecturas: anotar la propia de un publicado" on public.comunicado_lecturas
  with check (
    perfil_id = (select auth.uid())
    and ((select private.recibe_comunicados()) or (select private.es_admin()))
    and private.comunicado_publicado(comunicado_id)
  );
