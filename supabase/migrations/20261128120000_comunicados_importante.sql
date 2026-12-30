-- =====================================================================
-- Comunicados "Importante" (pedido de Baltazar, F2; plan docs/PLAN-PEDIDO-BALTA.md)
-- Qué hace:
--   1. comunicados.importante: marca roja "Importante" y va primero en el inicio.
--      Se elige en el borrador; una vez publicado no cambia (igual que el texto
--      y "pide confirmación").
--   2. private.controlar_comunicado() se recrea COMPLETA (copiada de
--      20261117200000_novedades.sql) sumando "importante" a lo que no se edita
--      después de publicar.
-- Lo demás de la F2 (que un comunicado que pide confirmación siga en el inicio
-- hasta confirmarlo y la vista de pendientes para admins) es código: no hace
-- falta RPC nueva (un admin ya lee todas las lecturas por RLS).
-- Publicación: solo agrega; el código viejo sigue andando.
-- =====================================================================

alter table public.comunicados
  add column importante boolean not null default false;

comment on column public.comunicados.importante is
  'Comunicado importante: etiqueta roja y primero en el inicio. Se elige en el borrador; publicado ya no cambia (lo controla private.controlar_comunicado).';

-- Mismo permiso por columna que pide_confirmacion (RLS: solo admin).
grant insert (importante) on public.comunicados to authenticated;
grant update (importante) on public.comunicados to authenticated;

-- Controla todo lo que no puede hacer nadie, ni un admin desde la API:
-- crear algo que no sea borrador, saltear estados, volver atrás o cambiar
-- el texto (o si es importante) de un comunicado ya publicado.
create or replace function private.controlar_comunicado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_editable boolean := true; -- ¿se puede tocar el texto en este cambio?
begin
  if tg_op = 'INSERT' then
    if new.estado is distinct from 'borrador' then
      raise exception 'estado_invalido';
    end if;
    new.creado_por     := (select auth.uid());
    new.autor_nombre   := (select p.nombre from public.perfiles p where p.id = (select auth.uid()));
    new.creado_en      := now();
    new.actualizado_en := now();
    new.publicado_en   := null;
  else
    -- id, creado_por, autor_nombre, creado_en y publicado_en no los puede
    -- cambiar el navegador (no tiene permiso sobre esas columnas). No se
    -- "protegen" acá: si se borra el usuario autor, la base tiene que poder
    -- dejar creado_por vacío (on delete set null).
    v_editable := old.estado = 'borrador';

    if not v_editable and (
         new.titulo is distinct from old.titulo
      or new.cuerpo is distinct from old.cuerpo
      or new.enlace is distinct from old.enlace
      or new.pide_confirmacion is distinct from old.pide_confirmacion
      or new.importante is distinct from old.importante
    ) then
      raise exception 'comunicado_publicado_no_se_edita';
    end if;

    if new.estado is distinct from old.estado then
      if old.estado = 'borrador' and new.estado = 'publicado' then
        new.publicado_en   := now();
        new.destacar_hasta := coalesce(new.destacar_hasta, private.hoy_ar() + 7);
      elsif old.estado = 'publicado' and new.estado = 'archivado' then
        null; -- único otro paso permitido
      else
        raise exception 'transicion_invalida';
      end if;
    end if;
    new.actualizado_en := now();
  end if;

  -- Saca espacios y saltos de línea de los bordes (solo mientras se puede
  -- editar: al crear, o si venía de borrador, aunque se publique en el mismo paso).
  if v_editable then
    new.titulo := regexp_replace(new.titulo, '^\s+|\s+$', '', 'g');
    new.cuerpo := regexp_replace(new.cuerpo, '^\s+|\s+$', '', 'g');
    new.enlace := nullif(regexp_replace(coalesce(new.enlace, ''), '^\s+|\s+$', '', 'g'), '');
  end if;
  return new;
end;
$$;
revoke execute on function private.controlar_comunicado() from public, anon, authenticated;
