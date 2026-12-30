-- =====================================================================
-- Reportes para administradores
-- Qué hace:
--   1. Cada reporte guarda una "foto" de quién lo mandó: usuario, nombre y
--      áreas en ese momento. Así queda el registro aunque después le cambien
--      el área o se borre el usuario.
--   2. Si se borra un usuario, sus reportes NO se borran (quedan sin vínculo
--      pero con la foto del autor).
--   3. Los admins solo pueden cambiar el ESTADO de un reporte, no el mensaje
--      ni el autor.
--   4. Se registra cuándo cambió de estado por última vez y qué admin lo hizo.
--   5. Carga el enlace de la planilla de facturas.
-- =====================================================================

alter table public.reportes
  add column autor_usuario  text,
  add column autor_nombre   text,
  add column autor_areas    text,
  add column actualizado_en timestamptz,
  add column actualizado_por text;

-- Que borrar un usuario no borre sus reportes.
alter table public.reportes alter column perfil_id drop not null;
alter table public.reportes drop constraint reportes_perfil_id_fkey;
alter table public.reportes
  add constraint reportes_perfil_id_fkey
  foreign key (perfil_id) references public.perfiles (id) on delete set null;

create index reportes_estado_idx on public.reportes (estado, creado_en desc);

-- ---------------------------------------------------------------------
-- Al crear un reporte, la base completa los datos del autor. Lo que mande
-- el navegador en esas columnas se ignora: no se puede falsificar.
-- ---------------------------------------------------------------------
create or replace function private.completar_reporte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select p.usuario, p.nombre
    into new.autor_usuario, new.autor_nombre
    from public.perfiles p
   where p.id = new.perfil_id;

  select string_agg(a.nombre, ', ' order by a.nombre)
    into new.autor_areas
    from public.perfil_areas pa
    join public.areas a on a.id = pa.area_id
   where pa.perfil_id = new.perfil_id;

  new.actualizado_en  := null;
  new.actualizado_por := null;
  return new;
end;
$$;
revoke execute on function private.completar_reporte() from public, anon, authenticated;

create trigger al_crear_reporte
  before insert on public.reportes
  for each row execute function private.completar_reporte();

-- Al cambiar el estado, anotar cuándo y quién.
create or replace function private.marcar_reporte_actualizado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado is distinct from old.estado then
    new.actualizado_en := now();
    new.actualizado_por := (select p.usuario from public.perfiles p where p.id = (select auth.uid()));
  end if;
  return new;
end;
$$;
revoke execute on function private.marcar_reporte_actualizado() from public, anon, authenticated;

create trigger al_actualizar_reporte
  before update on public.reportes
  for each row execute function private.marcar_reporte_actualizado();

-- ---------------------------------------------------------------------
-- Permisos por columna: un usuario logueado solo puede ESCRIBIR el mensaje
-- y la herramienta al crear, y un admin solo puede CAMBIAR el estado.
-- (Las políticas RLS siguen decidiendo QUIÉN puede hacerlo.)
-- ---------------------------------------------------------------------
revoke insert, update on public.reportes from authenticated;
grant insert (mensaje, herramienta_id) on public.reportes to authenticated;
grant update (estado) on public.reportes to authenticated;

-- La política de alta ya no puede comparar perfil_id con auth.uid() de forma
-- útil si alguien lo omite: perfil_id tiene default auth.uid() y no se puede
-- escribir (permiso por columna), así que siempre es el usuario logueado.
drop policy "reportes: enviar a nombre propio" on public.reportes;
create policy "reportes: enviar a nombre propio" on public.reportes
  for insert to authenticated
  with check (perfil_id = (select auth.uid()) and estado = 'abierto' and (select private.es_activo()));

-- ---------------------------------------------------------------------
-- Enlace de la planilla de facturas.
-- ---------------------------------------------------------------------
update public.herramientas
   set destino = 'https://docs.google.com/spreadsheets/d/1wXfOXZQ3GesF6P0xBcylzpLwycP3PofIz_WpMriOyqE/edit?gid=1690011715#gid=1690011715'
 where slug = 'facturas';
