-- =====================================================================
-- Timbre al asignar tarea nueva (27/11, plan: C:\dev\PLAN_NOTIFICACIONES_PORTAL.md)
-- Qué hace:
--   1. Dispara private.tocar_timbre('u:' || new.asignado_id::text, 'tarea_nueva', new.id)
--      cuando se crea una tarea o cuando cambia su asignado_id.
--   2. Solo manda {tipo: 'tarea_nueva', id}: nunca títulos, descripciones ni
--      datos personales.
--   3. Usa private.tocar_timbre: si Realtime falla, deja un warning y la
--      tarea se guarda igual.
--
-- Publicación: aditiva. El código viejo que recibe solo 'consulta' y 'tarea'
-- ignora 'tarea_nueva' sin romperse.
-- =====================================================================

create or replace function private.al_asignar_tarea()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.asignado_id is distinct from old.asignado_id)
     and new.asignado_id is not null then
    perform private.tocar_timbre('u:' || new.asignado_id::text, 'tarea_nueva', new.id);
  end if;
  return null;
end;
$$;

revoke execute on function private.al_asignar_tarea() from public, anon, authenticated;

comment on function private.al_asignar_tarea() is
  'Después de crear una tarea (o si cambiara asignado_id): manda el aviso de Realtime (solo {tipo: ''tarea_nueva'', id}) al canal u:<asignado_id>. Si el aviso falla, la tarea se guarda igual.';

create trigger al_asignar_tarea
  after insert or update of asignado_id on public.tareas
  for each row execute function private.al_asignar_tarea();
