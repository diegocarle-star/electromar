-- =====================================================================
-- Mensajería en Consultas (25/11, plan: docs/PLAN_MENSAJERIA.md, Fase 1)
-- Qué hace:
--   1. Agrega a "reportes" el "visto" del lado admin (visto_por_admin_en)
--      y el extracto del último mensaje (ultimo_extracto) para la lista.
--      Las consultas existentes se completan con su último mensaje.
--   2. Un trigger en "reporte_mensajes" mantiene ultimo_extracto en cada
--      mensaje nuevo (también el primero que crea abrir_consulta).
--   3. marcar_consulta_leida pasa a marcar el lado de quien la llama: el
--      dueño (visto_por_autor_en) o un admin que no es el dueño
--      (visto_por_admin_en).
--   4. "Timbre" con Supabase Realtime: cada mensaje nuevo manda un aviso
--      con realtime.send, SIN el texto (solo {tipo, id}), al canal privado
--      del dueño (u:<perfil_id>) y al de los admins (admins). El navegador,
--      al oírlo, vuelve a pedir la pantalla al servidor: los datos siguen
--      viniendo con RLS como siempre.
--   5. Políticas en realtime.messages: cada uno solo puede escuchar su
--      canal, y "admins" solo los admins activos. Sin política de insert:
--      el navegador no puede mandar avisos, solo la base.
--
-- Publicación: va ANTES que el código nuevo. El código viejo sigue
-- funcionando (las columnas nuevas no las toca).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Columnas nuevas en reportes
-- ---------------------------------------------------------------------
alter table public.reportes
  add column visto_por_admin_en timestamptz,
  add column ultimo_extracto    text not null default '';

comment on column public.reportes.visto_por_admin_en is
  'Hasta cuándo leyó un admin (que no es el dueño) la consulta. Lo pone marcar_consulta_leida; nadie lo escribe directo.';
comment on column public.reportes.ultimo_extracto is
  'Primeros 120 caracteres del último mensaje, en una sola línea, para la lista. Lo mantiene el trigger de reporte_mensajes.';

-- ---------------------------------------------------------------------
-- 2) Extracto de un mensaje: una sola línea y 120 caracteres como máximo
-- ---------------------------------------------------------------------
create or replace function private.extracto_mensaje(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g'), 120);
$$;
revoke execute on function private.extracto_mensaje(text) from public, anon, authenticated;
comment on function private.extracto_mensaje(text) is
  'Deja un texto en una sola línea (los saltos y espacios seguidos pasan a un espacio) y lo corta en 120 caracteres.';

-- Consultas existentes: el extracto de su último mensaje.
update public.reportes r
   set ultimo_extracto = private.extracto_mensaje(u.texto)
  from (
    select distinct on (m.reporte_id) m.reporte_id, m.texto
      from public.reporte_mensajes m
     order by m.reporte_id, m.creado_en desc, m.id desc
  ) u
 where u.reporte_id = r.id;

-- ---------------------------------------------------------------------
-- 3) Mensaje nuevo: actualizar el extracto y tocar el timbre
-- ---------------------------------------------------------------------
-- Timbre reutilizable (también para el chat de tareas). Manda UN aviso con
-- solo {tipo, id}: el texto nunca viaja por Realtime. Nunca frena a quien lo
-- llama: si Realtime falla (no instalado, permisos, partición), el aviso se
-- pierde con un warning y el mensaje se guarda igual.
create or replace function private.tocar_timbre(p_topic text, p_tipo text, p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform realtime.send(jsonb_build_object('tipo', p_tipo, 'id', p_id), 'nuevo', p_topic, true);
  exception when others then
    raise warning 'timbre: no se pudo avisar (%)', sqlerrm;
  end;
end;
$$;
revoke execute on function private.tocar_timbre(text, text, bigint) from public, anon, authenticated;
comment on function private.tocar_timbre(text, text, bigint) is
  'Avisa por Realtime (canal privado, evento nuevo, payload {tipo, id}). Si falla, solo deja un warning: nunca aborta la transacción de quien lo llama.';

create or replace function private.al_crear_mensaje_consulta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dueno uuid;
begin
  update public.reportes
     set ultimo_extracto = private.extracto_mensaje(new.texto)
   where id = new.reporte_id
  returning perfil_id into v_dueno;

  if v_dueno is not null then
    perform private.tocar_timbre('u:' || v_dueno::text, 'consulta', new.reporte_id);
  end if;
  perform private.tocar_timbre('admins', 'consulta', new.reporte_id);
  return null;
end;
$$;
revoke execute on function private.al_crear_mensaje_consulta() from public, anon, authenticated;
comment on function private.al_crear_mensaje_consulta() is
  'Después de cada mensaje de una consulta: actualiza ultimo_extracto y manda el aviso de Realtime (solo tipo e id) al dueño y a los admins.';

create trigger al_crear_mensaje_consulta
  after insert on public.reporte_mensajes
  for each row execute function private.al_crear_mensaje_consulta();

-- ---------------------------------------------------------------------
-- 4) marcar_consulta_leida: cada lado marca lo suyo.
--   - el dueño → visto_por_autor_en (como hasta ahora);
--   - un admin que no es el dueño → visto_por_admin_en;
--   - cualquier otro (o un inactivo): no hace nada y no da error.
-- No cambia el estado, así que no toca actualizado_en/por.
-- ---------------------------------------------------------------------
create or replace function public.marcar_consulta_leida(p_reporte_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.reportes r
     set visto_por_autor_en = case
           when r.perfil_id = (select auth.uid()) then now()
           else r.visto_por_autor_en
         end,
         visto_por_admin_en = case
           when r.perfil_id is distinct from (select auth.uid()) then now()
           else r.visto_por_admin_en
         end
   where r.id = p_reporte_id
     and (select private.es_activo())
     and (r.perfil_id = (select auth.uid()) or (select private.es_admin()));
$$;
revoke execute on function public.marcar_consulta_leida(bigint) from public, anon;
grant execute on function public.marcar_consulta_leida(bigint) to authenticated;
comment on function public.marcar_consulta_leida(bigint) is
  'El dueño marca visto_por_autor_en; un admin que no es el dueño marca visto_por_admin_en. Cualquier otro: no hace nada.';

-- ---------------------------------------------------------------------
-- 5) Quién puede escuchar cada canal de Realtime (solo lectura)
-- Sin política de insert: desde el navegador no se puede mandar avisos.
-- ---------------------------------------------------------------------
create policy "realtime: escuchar mi canal de consultas o admins" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select private.es_activo())
    and (
      realtime.topic() = 'u:' || (select auth.uid())::text
      or (realtime.topic() = 'admins' and (select private.es_admin()))
    )
  );
comment on policy "realtime: escuchar mi canal de consultas o admins" on realtime.messages is
  'Un usuario activo escucha solo el canal u:<su id>; el canal admins, solo un admin activo. Solo broadcast.';
