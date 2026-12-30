-- =====================================================================
-- Tareas vencidas bloqueadas + avisos leídos + mi cumpleaños (27/11)
-- Plan: docs/PLAN_VENCIDAS_AVISOS_CUMPLE.md, sección "Diseño técnico".
-- Qué hace:
--   1. Permiso nuevo perfiles.habilita_vencidas ("Puede habilitar tareas
--      vencidas"). Alcanza solo, sin ser admin. Nadie se lo da a sí mismo y
--      cada cambio queda en permiso_eventos.
--   2. Una tarea abierta con el plazo vencido queda BLOQUEADA: el asignado no
--      la completa, ni la pone en espera, ni la saca de espera, hasta que
--      alguien con el permiso la habilite con un motivo y una nueva fecha
--      límite (tareas.habilitada_hasta). La fecha original (vence_en) no se
--      toca: el retraso se sigue midiendo contra ella. "Vencida" sigue sin
--      guardarse (se mira now() cuando alguien intenta hacer algo; sin cron).
--   3. Una tarea vencida ya no cambia de plazo con cambiar_plazo_tarea (sería
--      una forma de desbloquearla sin que quede el atraso).
--   4. Dos RPC nuevas: habilitar_tarea_vencida y tareas_para_habilitar (esta
--      última, para quien tiene el permiso sin ser admin y no puede leer las
--      tareas de otros).
--   5. Tabla avisos_leidos: qué notificaciones del día ya leyó cada uno.
--   6. Cada uno lee, carga, cambia y borra SU cumpleaños. cumpleanos_proximos
--      dice además cuál es el propio (es_mio).
--
-- Publicación: reemplaza cambiar_estado_tarea, cambiar_plazo_tarea y
-- cumpleanos_proximos. El código viejo sigue andando con la base nueva, salvo
-- que una tarea vencida ya no se puede completar ni cambiar de plazo (error
-- esperable hasta que se publique el código nuevo).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Permiso "Puede habilitar tareas vencidas"
-- ---------------------------------------------------------------------
alter table public.perfiles
  add column habilita_vencidas boolean not null default false;

comment on column public.perfiles.habilita_vencidas is
  'Puede habilitar tareas vencidas de otras personas (con motivo y nueva fecha límite), sea admin o no. Solo lo cambia un admin, nunca a sí mismo; cada cambio queda en permiso_eventos.';

-- ¿Quien consulta tiene el permiso y está activo?
create or replace function private.habilita_vencidas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and habilita_vencidas and activo
  );
$$;
revoke execute on function private.habilita_vencidas() from public, anon;
grant execute on function private.habilita_vencidas() to authenticated;

-- Nadie se cambia sus propios permisos: se suma habilita_vencidas a la lista
-- (misma función que la migración de seguridad del 19/11).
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
    or old.habilita_vencidas  is distinct from new.habilita_vencidas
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
  'Impide que alguien con sesión se cambie su propio rol, carga_recibos, ve_datos_salud, habilita_vencidas o debe_cambiar_clave.';

-- Registro de cambios del permiso (la tabla es de la migración de recibos).
alter table public.permiso_eventos drop constraint permiso_eventos_permiso_check;
alter table public.permiso_eventos
  add constraint permiso_eventos_permiso_check check (permiso in ('carga_recibos', 'habilita_vencidas'));

create or replace function private.registrar_cambio_habilita_vencidas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  insert into public.permiso_eventos (permiso, valor, perfil_id, perfil_usuario, cambiado_por, cambiado_por_usuario)
  values (
    'habilita_vencidas', new.habilita_vencidas, new.id, new.usuario, v_uid,
    (select p.usuario from public.perfiles p where p.id = v_uid)
  );
  return new;
end;
$$;
revoke execute on function private.registrar_cambio_habilita_vencidas() from public, anon, authenticated;

create trigger al_cambiar_habilita_vencidas
  before update on public.perfiles
  for each row
  when (old.habilita_vencidas is distinct from new.habilita_vencidas)
  execute function private.registrar_cambio_habilita_vencidas();

-- ---------------------------------------------------------------------
-- 2) Tareas: nueva fecha límite al habilitar y evento "habilitada"
-- ---------------------------------------------------------------------
alter table public.tareas
  add column habilitada_hasta timestamptz,
  add constraint tareas_habilitada_despues_de_vencer
    check (habilitada_hasta is null or habilitada_hasta > vence_en);

comment on column public.tareas.habilitada_hasta is
  'Nueva fecha límite que puso quien habilitó la tarea vencida (null = nunca se habilitó). vence_en sigue siendo la original: el retraso se mide contra ella. La pone solo habilitar_tarea_vencida.';

-- Los checks de la migración del 24/11 se reemplazan (no se edita esa
-- migración). Las filas que ya existen cumplen los nuevos: no hay ninguna
-- "habilitada" todavía.
alter table public.tarea_eventos
  drop constraint tarea_eventos_tipo_check,
  drop constraint tarea_eventos_check,
  drop constraint tarea_eventos_check1,
  drop constraint tarea_eventos_check2;
alter table public.tarea_eventos
  add constraint tarea_eventos_tipo_check
    check (tipo in ('creada', 'bloqueada', 'desbloqueada', 'completada', 'plazo_cambiado', 'anulada', 'habilitada')),
  -- Con motivo: en espera, anulada y habilitada (qué se habló).
  add constraint tarea_eventos_motivo_segun_tipo
    check ((tipo in ('bloqueada', 'anulada', 'habilitada')) = (motivo is not null)),
  -- "De → a": cambio de plazo y habilitación (de la que venció a la nueva).
  add constraint tarea_eventos_vence_antes_segun_tipo
    check ((tipo in ('plazo_cambiado', 'habilitada')) = (vence_antes is not null)),
  add constraint tarea_eventos_vence_despues_segun_tipo
    check ((tipo in ('creada', 'plazo_cambiado', 'habilitada')) = (vence_despues is not null));

-- ---------------------------------------------------------------------
-- 3) cambiar_estado_tarea: igual que antes, más el bloqueo por plazo.
--   - el asignado: pendiente → bloqueada (en espera, con motivo), bloqueada →
--     pendiente, pendiente o bloqueada → completada (no se reabre). Si la
--     tarea venció y no está habilitada: tarea_vencida.
--   - un admin: pendiente o bloqueada → anulada (con motivo), vencida o no.
-- ---------------------------------------------------------------------
create or replace function public.cambiar_estado_tarea(p_tarea_id bigint, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_es_admin  boolean;
  v_asignado  uuid;
  v_estado    text;
  v_vence     timestamptz;
  v_hasta     timestamptz;
  v_es_mia    boolean;
  v_motivo    text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  -- "for update" bloquea la fila: dos clics juntos se procesan uno después del otro.
  select t.asignado_id, t.estado, t.vence_en, t.habilitada_hasta
    into v_asignado, v_estado, v_vence, v_hasta
    from public.tareas t
   where t.id = p_tarea_id
     for update;

  v_es_mia := found and v_asignado = v_uid;
  if not found or not (v_es_mia or v_es_admin) then
    raise exception 'tarea_no_encontrada';
  end if;

  if p_estado is null or p_estado not in ('pendiente', 'bloqueada', 'completada', 'anulada') then
    raise exception 'estado_invalido';
  end if;

  -- Quién puede pedir cada estado.
  if p_estado = 'anulada' and not v_es_admin then
    raise exception 'solo_admin';
  end if;
  if p_estado <> 'anulada' and not v_es_mia then
    raise exception 'solo_asignado';
  end if;

  -- Desde dónde se puede llegar.
  if not (
       (p_estado = 'bloqueada' and v_estado = 'pendiente')
    or (p_estado = 'pendiente' and v_estado = 'bloqueada')
    or (p_estado in ('completada', 'anulada') and v_estado in ('pendiente', 'bloqueada'))
  ) then
    raise exception 'transicion_invalida';
  end if;

  -- Bloqueo por plazo: vencida (a la hora exacta todavía no) y sin una nueva
  -- fecha límite vigente. Anular se puede siempre.
  if p_estado <> 'anulada' and now() > v_vence and (v_hasta is null or now() > v_hasta) then
    raise exception 'tarea_vencida';
  end if;

  if p_estado in ('bloqueada', 'anulada') then
    v_motivo := private.motivo_valido(p_motivo);
  end if;

  update public.tareas t
     set estado           = p_estado,
         motivo_bloqueo   = case when p_estado = 'bloqueada' then v_motivo end,
         completada_en    = case when p_estado = 'completada' then now() end,
         motivo_anulacion = case when p_estado = 'anulada' then v_motivo end,
         actualizado_en   = now()
   where t.id = p_tarea_id;

  perform private.anotar_evento_tarea(
    p_tarea_id,
    case p_estado when 'pendiente' then 'desbloqueada' else p_estado end,
    v_motivo
  );
end;
$$;
revoke execute on function public.cambiar_estado_tarea(bigint, text, text) from public, anon;
grant execute on function public.cambiar_estado_tarea(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4) cambiar_plazo_tarea: igual que antes, pero una tarea que ya venció
-- (habilitada o no) no cambia de plazo: se habilita.
-- ---------------------------------------------------------------------
create or replace function public.cambiar_plazo_tarea(p_tarea_id bigint, p_vence timestamp)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_estado text;
  v_antes  timestamptz;
  v_nuevo  timestamptz;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if not (select private.es_admin()) then
    -- Un empleado no puede ni saber si la tarea existe.
    if private.es_mi_tarea(p_tarea_id) then
      raise exception 'solo_admin';
    end if;
    raise exception 'tarea_no_encontrada';
  end if;

  select t.estado, t.vence_en into v_estado, v_antes
    from public.tareas t
   where t.id = p_tarea_id
     for update;
  if not found then
    raise exception 'tarea_no_encontrada';
  end if;
  if v_estado not in ('pendiente', 'bloqueada') then
    raise exception 'transicion_invalida';
  end if;
  if now() > v_antes then
    raise exception 'tarea_vencida_usar_habilitar';
  end if;
  if p_vence is null then
    raise exception 'plazo_pasado';
  end if;
  v_nuevo := private.hora_ar(p_vence);
  if v_nuevo <= now() then
    raise exception 'plazo_pasado';
  end if;
  if v_nuevo = v_antes then
    raise exception 'plazo_igual';
  end if;

  update public.tareas t
     set vence_en = v_nuevo, actualizado_en = now()
   where t.id = p_tarea_id;

  perform private.anotar_evento_tarea(p_tarea_id, 'plazo_cambiado', null, v_antes, v_nuevo);
end;
$$;
revoke execute on function public.cambiar_plazo_tarea(bigint, timestamp) from public, anon;
grant execute on function public.cambiar_plazo_tarea(bigint, timestamp) to authenticated;

-- ---------------------------------------------------------------------
-- 5) habilitar_tarea_vencida: solo quien tiene el permiso (admin o no),
-- nunca en su propia tarea, solo abiertas y vencidas. Motivo y nueva fecha
-- límite (hora de Argentina, futura) obligatorios. No toca vence_en ni el
-- estado (si estaba en espera, sigue en espera). Se puede volver a habilitar
-- mientras siga vencida: cada vez queda un evento.
-- ---------------------------------------------------------------------
create or replace function public.habilitar_tarea_vencida(p_tarea_id bigint, p_motivo text, p_hasta timestamp)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_asignado uuid;
  v_estado   text;
  v_vence    timestamptz;
  v_motivo   text;
  v_nueva    timestamptz;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if not (select private.habilita_vencidas()) then
    -- Sin el permiso no se revela qué números existen (salvo la propia).
    if private.es_mi_tarea(p_tarea_id) then
      raise exception 'solo_habilitador';
    end if;
    raise exception 'tarea_no_encontrada';
  end if;

  select t.asignado_id, t.estado, t.vence_en into v_asignado, v_estado, v_vence
    from public.tareas t
   where t.id = p_tarea_id
     for update;
  if not found then
    raise exception 'tarea_no_encontrada';
  end if;
  if v_asignado = v_uid then
    raise exception 'no_habilitas_la_tuya';
  end if;
  if v_estado not in ('pendiente', 'bloqueada') then
    raise exception 'transicion_invalida';
  end if;
  if now() <= v_vence then
    raise exception 'tarea_no_vencida';
  end if;

  v_motivo := private.motivo_valido(p_motivo);

  if p_hasta is null then
    raise exception 'plazo_pasado';
  end if;
  v_nueva := private.hora_ar(p_hasta);
  if v_nueva <= now() then
    raise exception 'plazo_pasado';
  end if;

  update public.tareas t
     set habilitada_hasta = v_nueva, actualizado_en = now()
   where t.id = p_tarea_id;

  -- "De la que venció a la nueva", como un cambio de plazo.
  perform private.anotar_evento_tarea(p_tarea_id, 'habilitada', v_motivo, v_vence, v_nueva);
end;
$$;
revoke execute on function public.habilitar_tarea_vencida(bigint, text, timestamp) from public, anon;
grant execute on function public.habilitar_tarea_vencida(bigint, text, timestamp) to authenticated;

-- ---------------------------------------------------------------------
-- 6) tareas_para_habilitar: las abiertas y vencidas de OTRAS personas
-- activas (habilitadas o no), para quien tiene el permiso. Solo lo justo:
-- sin descripción, chat ni historial.
-- ---------------------------------------------------------------------
create or replace function public.tareas_para_habilitar()
returns table (
  id               bigint,
  titulo           text,
  asignado_nombre  text,
  estado           text,
  motivo_bloqueo   text,
  vence_en         timestamptz,
  habilitada_hasta timestamptz,
  habilitaciones   integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (select private.habilita_vencidas()) then
    raise exception 'no_autorizado';
  end if;

  return query
    select t.id,
           t.titulo,
           coalesce(p.nombre, p.usuario),
           t.estado,
           t.motivo_bloqueo,
           t.vence_en,
           t.habilitada_hasta,
           (select count(*)::integer from public.tarea_eventos e where e.tarea_id = t.id and e.tipo = 'habilitada')
      from public.tareas t
      join public.perfiles p on p.id = t.asignado_id
     where t.estado in ('pendiente', 'bloqueada')
       and now() > t.vence_en
       and t.asignado_id <> (select auth.uid())
       and p.activo
     order by t.vence_en, t.id;
end;
$$;
revoke execute on function public.tareas_para_habilitar() from public, anon;
grant execute on function public.tareas_para_habilitar() to authenticated;

-- ---------------------------------------------------------------------
-- 7) Avisos leídos: qué notificaciones del día ya leyó cada uno.
-- La clave dice qué aviso es y cuándo vuelve a ser nuevo (ver el plan, B2).
-- No guarda títulos ni motivos. Solo se agregan filas (sin editar ni borrar).
-- ---------------------------------------------------------------------
create table public.avisos_leidos (
  perfil_id uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  clave     text not null
            check (char_length(clave) between 1 and 200
                   and clave !~ '[\r\n]'
                   and clave ~ '^(tarea|efemeride|cumple|cumple-propio):'),
  leido_en  timestamptz not null default now(),
  primary key (perfil_id, clave)
);

alter table public.avisos_leidos enable row level security;
revoke all on public.avisos_leidos from anon, authenticated;
grant select on public.avisos_leidos to authenticated;
-- Solo la clave: perfil_id sale de la sesión (default auth.uid()).
grant insert (clave) on public.avisos_leidos to authenticated;

create policy "avisos_leidos: leo las mías (activo)" on public.avisos_leidos
  for select to authenticated
  using (perfil_id = (select auth.uid()) and (select private.es_activo()));
create policy "avisos_leidos: agrego las mías (activo)" on public.avisos_leidos
  for insert to authenticated
  with check (perfil_id = (select auth.uid()) and (select private.es_activo()));
-- Sin políticas de update ni delete.

-- ---------------------------------------------------------------------
-- 8) Mi cumpleaños: cada uno con SU fila (se suman a las de admin).
-- Los empleados siguen sin leer los de otros (solo por cumpleanos_proximos).
-- ---------------------------------------------------------------------
create policy "cumpleanos: el propio lee (activo)" on public.cumpleanos
  for select to authenticated
  using (perfil_id = (select auth.uid()) and (select private.es_activo()));
create policy "cumpleanos: el propio crea (activo)" on public.cumpleanos
  for insert to authenticated
  with check (perfil_id = (select auth.uid()) and (select private.es_activo()));
create policy "cumpleanos: el propio modifica (activo)" on public.cumpleanos
  for update to authenticated
  using (perfil_id = (select auth.uid()) and (select private.es_activo()))
  with check (perfil_id = (select auth.uid()) and (select private.es_activo()));
create policy "cumpleanos: el propio borra (activo)" on public.cumpleanos
  for delete to authenticated
  using (perfil_id = (select auth.uid()) and (select private.es_activo()));

-- cumpleanos_proximos suma es_mio (cambia lo que devuelve: hay que borrarla
-- y crearla de nuevo). Sigue sin devolver id, usuario ni año.
drop function public.cumpleanos_proximos(integer);
create function public.cumpleanos_proximos(p_dias integer default 0)
returns table (nombre text, dia smallint, mes smallint, faltan integer, es_mio boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_hoy date := private.hoy_ar();
begin
  if not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if p_dias is null or p_dias < 0 or p_dias > 31 then
    raise exception 'dias_invalidos';
  end if;

  return query
    select x.nombre,
           extract(day from x.fecha)::smallint,
           extract(month from x.fecha)::smallint,
           (x.fecha - v_hoy)::integer,
           x.es_mio
      from (
        select p.nombre,
               private.proxima_fecha(c.dia, c.mes, v_hoy) as fecha,
               c.perfil_id = (select auth.uid()) as es_mio
          from public.cumpleanos c
          join public.perfiles p on p.id = c.perfil_id
         where p.activo
      ) x
     where x.fecha - v_hoy <= p_dias
     order by x.fecha, x.nombre;
end;
$$;
revoke execute on function public.cumpleanos_proximos(integer) from public, anon;
grant execute on function public.cumpleanos_proximos(integer) to authenticated;
