-- =====================================================================
-- Consultas a externos (OSFOT, 18/12/2026). Plan: C:\dev\PLAN_OSFOT_CONSULTAS.md
-- Qué hace:
--   1. Organizaciones externas (`public.externos`), usuarios externos
--      (`perfiles.tipo = 'externo'` + `externo_id`) y permiso de internos
--      (`perfiles.consultas_externos` + `public.externo_responsables`).
--   2. Aislamiento del usuario externo (Fase 0):
--        - `private.es_activo()` pasa a exigir `tipo = 'interno'`;
--        - `private.es_externo_activo()` y `private.mi_externo()`;
--        - los 6 helpers de permisos internos exigen `tipo = 'interno'`;
--        - políticas con `using (true)` o `perfil_id = auth.uid()` sin
--          `es_activo()` (feriados, presencia, horarios, perfil_areas,
--          perfil_herramientas, capacitacion_intentos) pasan a exigir
--          `private.es_activo()`;
--        - las RPC que listan o asignan empleados filtran `p.tipo = 'interno'`.
--   3. Tablas append-only del módulo (`consultas_externas`,
--      `consultas_externas_mensajes`, `consultas_externas_eventos`,
--      `consultas_externas_vistos`, `externo_aceptaciones`), sin lectura de
--      expediente, resumen ni nombres/ids internos para el externo (grants
--      por columna + RPCs separadas para externo e interno).
--   4. Adjuntos privados en el bucket `chats` (`tipo = 'externa'`), freno
--      compartido de 30 mensajes/hora y timbre Realtime en `ext:<externo_id>`,
--      `u:<responsable>` y `admins` con solo `{tipo: 'externa', id}`.
--
-- Toda función: set search_path = '', permiso primero, revoke de
-- public/anon/authenticated y grant explícito solo donde corresponde.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Organizaciones externas y extensión de perfiles
-- ---------------------------------------------------------------------
create table public.externos (
  id             bigint generated always as identity primary key,
  nombre         text not null check (char_length(btrim(nombre)) between 2 and 80 and nombre !~ '[\r\n]'),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create unique index externos_nombre_norm_uniq
  on public.externos (private.normalizar(btrim(nombre)));

comment on table public.externos is
  'Organizaciones externas que usan Consultas a externos (ej. OSFOT). Escritura solo por RPC guardar_externo (admin).';

alter table public.externos enable row level security;
revoke all on public.externos from public, anon, authenticated;
grant select on public.externos to authenticated;

alter table public.perfiles
  add column tipo text not null default 'interno' check (tipo in ('interno', 'externo')),
  add column externo_id bigint references public.externos (id) on delete restrict,
  add column consultas_externos boolean not null default false;

comment on column public.perfiles.tipo is
  'interno (empleado/admin de Pensando Salud) o externo (usuario de una organización en externos).';
comment on column public.perfiles.externo_id is
  'Organización externa obligatoria si tipo = externo; null si tipo = interno.';
comment on column public.perfiles.consultas_externos is
  'Puede ver, abrir, responder, finalizar y reabrir consultas de los externos de su lista (externo_responsables).';

alter table public.perfiles
  add constraint perfiles_tipo_externo_check check (
    (tipo = 'interno' and externo_id is null)
    or (
      tipo = 'externo'
      and externo_id is not null
      and rol = 'usuario'
      and not carga_recibos
      and not ve_datos_salud
      and not habilita_vencidas
      and not gestiona_coberturas
      and not edita_prestadores
      and not autoriza_formularios
      and not asigna_tareas
      and not consultas_externos
    )
  );

-- Nadie se cambia permisos, rol, clave provisoria, tipo ni externo_id.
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

alter table public.permiso_eventos drop constraint permiso_eventos_permiso_check;
alter table public.permiso_eventos
  add constraint permiso_eventos_permiso_check
  check (permiso in (
    'carga_recibos',
    'habilita_vencidas',
    'gestiona_coberturas',
    'edita_prestadores',
    'autoriza_formularios',
    'asigna_tareas',
    'consultas_externos'
  ));

create or replace function private.registrar_cambio_consultas_externos()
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
    'consultas_externos', new.consultas_externos, new.id, new.usuario, v_uid,
    (select p.usuario from public.perfiles p where p.id = v_uid)
  );
  return new;
end;
$$;
revoke execute on function private.registrar_cambio_consultas_externos() from public, anon, authenticated;
comment on function private.registrar_cambio_consultas_externos() is
  'Anota en permiso_eventos cada cambio de perfiles.consultas_externos.';

create trigger al_cambiar_consultas_externos
  before update on public.perfiles
  for each row
  when (old.consultas_externos is distinct from new.consultas_externos)
  execute function private.registrar_cambio_consultas_externos();

-- ---------------------------------------------------------------------
-- 2) Redefinir helpers de acceso (interno vs externo)
-- ---------------------------------------------------------------------
create or replace function private.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and rol = 'admin' and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.es_admin() from public, anon;
grant execute on function private.es_admin() to authenticated;

create or replace function private.es_activo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.es_activo() from public, anon;
grant execute on function private.es_activo() to authenticated;

create or replace function private.carga_recibos()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and carga_recibos and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.carga_recibos() from public, anon;
grant execute on function private.carga_recibos() to authenticated;

create or replace function private.habilita_vencidas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and habilita_vencidas and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.habilita_vencidas() from public, anon;
grant execute on function private.habilita_vencidas() to authenticated;

create or replace function private.gestiona_coberturas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and gestiona_coberturas and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.gestiona_coberturas() from public, anon;
grant execute on function private.gestiona_coberturas() to authenticated;

create or replace function private.edita_prestadores()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and edita_prestadores and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.edita_prestadores() from public, anon;
grant execute on function private.edita_prestadores() to authenticated;

create or replace function private.autoriza_formularios()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and autoriza_formularios and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.autoriza_formularios() from public, anon;
grant execute on function private.autoriza_formularios() to authenticated;

create or replace function private.asigna_tareas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and asigna_tareas and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.asigna_tareas() from public, anon;
grant execute on function private.asigna_tareas() to authenticated;

create or replace function private.consultas_externos_perm()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and consultas_externos and activo and tipo = 'interno'
  );
$$;
revoke execute on function private.consultas_externos_perm() from public, anon;
grant execute on function private.consultas_externos_perm() to authenticated;
comment on function private.consultas_externos_perm() is
  'Verdadero si quien llama es un interno activo con perfiles.consultas_externos.';

create or replace function private.es_externo_activo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.perfiles p
      join public.externos e on e.id = p.externo_id
     where p.id = (select auth.uid())
       and p.activo
       and p.tipo = 'externo'
       and e.activo
  );
$$;
revoke execute on function private.es_externo_activo() from public, anon;
grant execute on function private.es_externo_activo() to authenticated;
comment on function private.es_externo_activo() is
  'Verdadero si quien llama es un usuario externo activo cuya organización externa también está activa.';

create or replace function private.mi_externo()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select p.externo_id
    from public.perfiles p
    join public.externos e on e.id = p.externo_id
   where p.id = (select auth.uid())
     and p.activo
     and p.tipo = 'externo'
     and e.activo
   limit 1;
$$;
revoke execute on function private.mi_externo() from public, anon;
grant execute on function private.mi_externo() to authenticated;
comment on function private.mi_externo() is
  'externo_id del usuario externo activo que llama, o null si no es externo activo.';

create policy "externos: admin, interno con permiso o el propio externo"
  on public.externos
  for select to authenticated
  using (
    (select private.es_admin())
    or ((select private.es_activo()) and (select private.consultas_externos_perm()))
    or ((select private.es_externo_activo()) and id = (select private.mi_externo()))
  );

-- ---------------------------------------------------------------------
-- 3) Fase 0: endurecer políticas existentes y filtrar p.tipo = 'interno'
-- ---------------------------------------------------------------------
alter policy "feriados: ver todos" on public.feriados
  using ((select private.es_activo()));

alter policy "perfil_areas: leer las propias o admin" on public.perfil_areas
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));

alter policy "perfil_herramientas: leer las propias o admin" on public.perfil_herramientas
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));

alter policy "intentos: leer los propios o admin" on public.capacitacion_intentos
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));

alter policy "presencia_sesiones: ver las propias o admin" on public.presencia_sesiones
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));

alter policy "presencia_aceptaciones: ver las propias" on public.presencia_aceptaciones
  using (perfil_id = (select auth.uid()) and (select private.es_activo()));

alter policy "presencia_diaria: ver las propias o admin" on public.presencia_diaria
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));

alter policy "horarios: ver los asignados o admin" on public.horarios
  using (
    (select private.es_admin())
    or (
      (select private.es_activo())
      and exists (
        select 1 from public.horario_asignaciones ha
         where ha.horario_id = horarios.id
           and ha.perfil_id = (select auth.uid())
      )
    )
  );

alter policy "horario_dias: ver los asignados o admin" on public.horario_dias
  using (
    (select private.es_admin())
    or (
      (select private.es_activo())
      and exists (
        select 1 from public.horario_asignaciones ha
         where ha.horario_id = horario_dias.horario_id
           and ha.perfil_id = (select auth.uid())
      )
    )
  );

alter policy "horario_asignaciones: ver las propias o admin" on public.horario_asignaciones
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));

alter policy "horario_excepciones: ver las propias o admin" on public.horario_excepciones
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));

-- RPCs internas que listan o validan perfiles: exigir p.tipo = 'interno'
create or replace function public.presencia_lista()
returns table (
  perfil_id uuid,
  usuario text,
  nombre text,
  rol text,
  sesion_id bigint,
  started_at timestamptz,
  ended_at timestamptz,
  last_heartbeat_at timestamptz,
  last_visible_at timestamptz,
  active_seconds double precision,
  inactive_seconds double precision,
  ip text,
  ciudad text,
  provincia text,
  pais text,
  lat double precision,
  lng double precision,
  fuente text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  return query
  select p.id, p.usuario, p.nombre, p.rol,
         s.id, s.started_at, s.ended_at, s.last_heartbeat_at, s.last_visible_at,
         s.active_seconds, s.inactive_seconds,
         s.ip, s.ciudad, s.provincia, s.pais, s.lat, s.lng, s.fuente
    from public.perfiles p
    left join lateral (
      select s2.* from public.presencia_sesiones s2
       where s2.perfil_id = p.id
       order by s2.started_at desc, s2.id desc
       limit 1
    ) s on true
   where p.activo = true
     and p.tipo = 'interno'
   order by p.nombre nulls last, p.usuario;
end;
$$;
revoke execute on function public.presencia_lista() from public, anon, authenticated;
grant execute on function public.presencia_lista() to authenticated;

create or replace function public.presencia_reporte(p_desde date, p_hasta date)
returns table (
  perfil_id         uuid,
  fecha             date,
  minutos_total     double precision,
  minutos_activo    double precision,
  minutos_inactivo  double precision,
  minutos_esperados double precision,
  primera_vista     timestamptz,
  ultima_vista      timestamptz,
  estado            text,
  cumplimiento_pct  integer,
  usuario           text,
  nombre            text,
  rol               text,
  activo            boolean
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'fecha_invalida';
  end if;

  return query
    select d.perfil_id,
           d.fecha,
           d.minutos_total,
           d.minutos_activo,
           d.minutos_inactivo,
           d.minutos_esperados,
           d.primera_vista,
           d.ultima_vista,
           d.estado,
           d.cumplimiento_pct,
           p.usuario,
           p.nombre,
           p.rol,
           p.activo
      from public.presencia_diaria d
      join public.perfiles p on p.id = d.perfil_id
     where d.fecha >= p_desde
       and d.fecha <= p_hasta
       and p.tipo = 'interno'
     order by p.nombre nulls last, p.usuario, d.fecha, d.perfil_id;
end;
$$;
revoke execute on function public.presencia_reporte(date, date) from public, anon, authenticated;
grant execute on function public.presencia_reporte(date, date) to authenticated;

create or replace function public.horario_asignar(
  p_perfiles uuid[],
  p_area_id bigint,
  p_horario_id bigint,
  p_desde date
) returns setof public.horario_asignaciones
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perfiles   uuid[] := array[]::uuid[];
  v_perfil_id  uuid;
  v_pasado     uuid[];
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  if p_desde is null then
    raise exception 'fecha_invalida';
  end if;

  if p_horario_id is null
     or not exists (
       select 1 from public.horarios h
        where h.id = p_horario_id and h.archivado_en is null
     ) then
    raise exception 'horario_invalido';
  end if;

  select coalesce(array_agg(distinct x), array[]::uuid[])
    into v_perfiles
    from unnest(coalesce(p_perfiles, array[]::uuid[])) x
   where x is not null;

  if p_area_id is not null then
    for v_perfil_id in
      select pa.perfil_id
        from public.perfil_areas pa
        join public.perfiles p on p.id = pa.perfil_id
       where pa.area_id = p_area_id
         and p.tipo = 'interno'
    loop
      if not (v_perfil_id = any (v_perfiles)) then
        v_perfiles := array_append(v_perfiles, v_perfil_id);
      end if;
    end loop;
  end if;

  if coalesce(array_length(v_perfiles, 1), 0) = 0 then
    raise exception 'sin_perfiles';
  end if;

  select coalesce(array_agg(x), array[]::uuid[])
    into v_pasado
    from unnest(v_perfiles) x
   where not exists (select 1 from public.perfiles p where p.id = x and p.tipo = 'interno');
  if coalesce(array_length(v_pasado, 1), 0) > 0 then
    raise exception 'perfil_invalido';
  end if;

  foreach v_perfil_id in array v_perfiles loop
    delete from public.horario_asignaciones ha
     where ha.perfil_id = v_perfil_id
       and ha.valid_from = p_desde;

    update public.horario_asignaciones ha
       set valid_to = p_desde
     where ha.perfil_id = v_perfil_id
       and ha.valid_from < p_desde
       and (ha.valid_to is null or ha.valid_to > p_desde);

    insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to)
    values (v_perfil_id, p_horario_id, p_desde, null);
  end loop;

  return query
    select ha.* from public.horario_asignaciones ha
     where ha.perfil_id = any (v_perfiles)
       and ha.valid_from = p_desde;
end;
$$;
revoke execute on function public.horario_asignar(uuid[], bigint, bigint, date) from public, anon, authenticated;
grant execute on function public.horario_asignar(uuid[], bigint, bigint, date) to authenticated;

create or replace function public.empleados_para_recibos()
returns table (id uuid, usuario text, nombre text, activo boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.carga_recibos()) then
    raise exception 'sin_permiso';
  end if;
  return query
    select p.id, p.usuario, coalesce(p.nombre, p.usuario), p.activo
    from public.perfiles p
    where p.tipo = 'interno'
    order by 3;
end;
$$;
revoke execute on function public.empleados_para_recibos() from public, anon;
grant execute on function public.empleados_para_recibos() to authenticated;

create or replace function public.agregar_recibo_publicado(
  p_lote bigint, p_perfil uuid, p_path text, p_nombre text, p_tamano integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_estado text;
  v_id     uuid;
begin
  if v_uid is null or not (select private.carga_recibos()) then
    raise exception 'sin_permiso';
  end if;

  select l.estado into v_estado from public.recibo_lotes l where l.id = p_lote for update;
  if v_estado is null then
    raise exception 'no_existe';
  end if;
  if v_estado <> 'publicado' then
    raise exception 'no_publicado';
  end if;
  if p_perfil is null or not exists (
       select 1 from public.perfiles p where p.id = p_perfil and p.activo and p.tipo = 'interno'
     ) then
    raise exception 'empleado_invalido';
  end if;
  if exists (select 1 from public.recibos r where r.lote_id = p_lote and r.perfil_id = p_perfil) then
    raise exception 'ya_tiene_recibo';
  end if;

  insert into public.recibos (lote_id, perfil_id, archivo_path, nombre_original, tamano_bytes, subido_por)
  values (p_lote, p_perfil, p_path, p_nombre, p_tamano, v_uid)
  returning id into v_id;

  insert into public.recibo_eventos (tipo, lote_id, recibo_id, dueno_id, hecho_por)
  values ('agregado', p_lote, v_id, p_perfil, v_uid);

  return v_id;
end;
$$;
revoke execute on function public.agregar_recibo_publicado(bigint, uuid, text, text, integer) from public, anon;
grant execute on function public.agregar_recibo_publicado(bigint, uuid, text, text, integer) to authenticated;

create or replace function public.cumpleanos_proximos(p_dias integer default 0)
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
         where p.activo and p.tipo = 'interno'
      ) x
     where x.fecha - v_hoy <= p_dias
     order by x.fecha, x.nombre;
end;
$$;
revoke execute on function public.cumpleanos_proximos(integer) from public, anon;
grant execute on function public.cumpleanos_proximos(integer) to authenticated;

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
       and p.tipo = 'interno'
     order by t.vence_en, t.id;
end;
$$;
revoke execute on function public.tareas_para_habilitar() from public, anon;
grant execute on function public.tareas_para_habilitar() to authenticated;

create or replace function public.guardar_asignables(p_perfil uuid, p_puede boolean, p_personas uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_cant integer := coalesce(cardinality(p_personas), 0);
  v_tipo text;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_perfil is not distinct from v_uid then
    raise exception 'no_podes_cambiar_tus_permisos';
  end if;
  if p_perfil is null or p_puede is null then
    raise exception 'asignables_invalidos';
  end if;

  select p.tipo into v_tipo from public.perfiles p where p.id = p_perfil for update;
  if not found or v_tipo <> 'interno' then
    raise exception 'asignables_invalidos';
  end if;

  if not p_puede then
    update public.perfiles p set asigna_tareas = false where p.id = p_perfil and p.asigna_tareas;
    delete from public.tarea_asignables a where a.asignador_id = p_perfil;
    return;
  end if;

  if v_cant < 1 then
    raise exception 'asignables_vacios';
  end if;
  if v_cant > 200
     or array_position(p_personas, null) is not null
     or (select count(distinct x) from unnest(p_personas) x) <> v_cant
     or p_perfil = any (p_personas)
     or (select count(*) from public.perfiles p where p.id = any (p_personas) and p.tipo = 'interno') <> v_cant then
    raise exception 'asignables_invalidos';
  end if;

  update public.perfiles p set asigna_tareas = true where p.id = p_perfil and not p.asigna_tareas;
  delete from public.tarea_asignables a
   where a.asignador_id = p_perfil and a.persona_id <> all (p_personas);
  insert into public.tarea_asignables (asignador_id, persona_id, agregado_por)
  select p_perfil, x, v_uid from unnest(p_personas) x
  on conflict (asignador_id, persona_id) do nothing;
end;
$$;
revoke execute on function public.guardar_asignables(uuid, boolean, uuid[]) from public, anon;
grant execute on function public.guardar_asignables(uuid, boolean, uuid[]) to authenticated;

create or replace function public.personas_asignables()
returns table (id uuid, nombre text, usuario text, activo boolean, asignable boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nombre, p.usuario, p.activo, (a.persona_id is not null)
    from public.perfiles p
    left join public.tarea_asignables a
      on a.asignador_id = (select auth.uid()) and a.persona_id = p.id
   where (select private.asigna_tareas())
     and p.tipo = 'interno'
     and p.id <> (select auth.uid())
     and (
          a.persona_id is not null
       or exists (
            select 1 from public.tareas t
             where t.creado_por = (select auth.uid()) and t.asignado_id = p.id
          )
     )
   order by coalesce(p.nombre, p.usuario), p.id;
$$;
revoke execute on function public.personas_asignables() from public, anon;
grant execute on function public.personas_asignables() to authenticated;

create or replace function public.crear_tareas(
  p_titulo text,
  p_descripcion text,
  p_asignados uuid[],
  p_vence timestamp,
  p_empresa text default null
)
returns setof bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_titulo   text := private.limpiar_texto(p_titulo);
  v_desc     text := nullif(private.limpiar_texto(p_descripcion), '');
  v_vence    timestamptz;
  v_nombre   text;
  v_cant     integer := coalesce(cardinality(p_asignados), 0);
  v_persona  uuid;
  v_id       bigint;
  v_empresa  text;
  v_es_admin boolean;
begin
  if v_uid is null then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());
  if not v_es_admin and not (select private.asigna_tareas()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_titulo) < 3 or char_length(v_titulo) > 120 or v_titulo ~ '[\r\n]' then
    raise exception 'titulo_invalido';
  end if;
  if v_desc is not null and char_length(v_desc) > 1000 then
    raise exception 'descripcion_larga';
  end if;
  if v_cant < 1 or v_cant > 50
     or array_position(p_asignados, null) is not null
     or (select count(distinct x) from unnest(p_asignados) x) <> v_cant
     or (select count(*) from public.perfiles p where p.id = any (p_asignados) and p.activo and p.tipo = 'interno') <> v_cant then
    raise exception 'asignados_invalidos';
  end if;
  if p_vence is null then
    raise exception 'plazo_pasado';
  end if;
  v_vence := private.hora_ar(p_vence);
  if v_vence <= now() then
    raise exception 'plazo_pasado';
  end if;
  v_empresa := private.empresa_valida(p_empresa);
  if not v_es_admin and exists (
       select 1 from unnest(p_asignados) x
        where not exists (
          select 1 from public.tarea_asignables a
           where a.asignador_id = v_uid and a.persona_id = x
        )
     ) then
    raise exception 'asignado_no_permitido';
  end if;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  foreach v_persona in array p_asignados loop
    insert into public.tareas (titulo, descripcion, asignado_id, vence_en, creado_por, creado_por_nombre, empresa)
    values (v_titulo, v_desc, v_persona, v_vence, v_uid, v_nombre, v_empresa)
    returning id into v_id;
    perform private.anotar_evento_tarea(v_id, 'creada', null, null, v_vence);
    return next v_id;
  end loop;
end;
$$;
revoke execute on function public.crear_tareas(text, text, uuid[], timestamp, text) from public, anon;
grant execute on function public.crear_tareas(text, text, uuid[], timestamp, text) to authenticated;

create or replace function public.suscripciones_de(p_perfil uuid)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_perfil is null then
    return;
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
    from public.perfiles p
   where s.perfil_id = p_perfil
     and p.id = s.perfil_id
     and p.activo = true
     and p.tipo = 'interno'
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.suscripciones_de(uuid) from public, anon;
grant execute on function public.suscripciones_de(uuid) to authenticated;

create or replace function public.suscripciones_de_tarea(p_tarea_id bigint)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asignado uuid;
begin
  if (select auth.uid()) is null or not (select private.asigna_tareas()) then
    raise exception 'no_autorizado';
  end if;

  select t.asignado_id into v_asignado
    from public.tareas t
   where t.id = p_tarea_id
     and t.creado_por = (select auth.uid())
     and t.creado_en > now() - interval '10 minutes';
  if not found then
    raise exception 'no_autorizado';
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
    from public.perfiles p
   where s.perfil_id = v_asignado
     and p.id = s.perfil_id
     and p.activo = true
     and p.tipo = 'interno'
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.suscripciones_de_tarea(bigint) from public, anon;
grant execute on function public.suscripciones_de_tarea(bigint) to authenticated;

create or replace function public.suscripciones_admins()
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
    from public.perfiles p
   where s.perfil_id = p.id
     and p.rol = 'admin'
     and p.activo = true
     and p.tipo = 'interno'
     and p.id <> v_uid
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.suscripciones_admins() from public, anon;
grant execute on function public.suscripciones_admins() to authenticated;

create or replace function private.cob_formulario_destinatarios(p_solicitud_id bigint)
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_sol record;
begin
  select s.estado, s.cargado_por, s.cargado_en, s.decidido_por, s.decidido_en into v_sol
    from public.cob_formularios_solicitudes s where s.id = p_solicitud_id;
  if found and v_sol.estado = 'pendiente' and v_sol.cargado_por = v_uid and v_sol.cargado_en > now() - interval '15 minutes'
     and (select private.gestiona_coberturas()) then
    return query select p.id from public.perfiles p where p.activo and p.tipo = 'interno' and p.autoriza_formularios and p.id <> v_uid;
    return;
  end if;
  if found and v_sol.decidido_por = v_uid and v_sol.decidido_en > now() - interval '15 minutes'
     and (select private.autoriza_formularios()) then
    return query select p.id from public.perfiles p where p.id = v_sol.cargado_por and p.activo and p.tipo = 'interno' and p.gestiona_coberturas;
    return;
  end if;
  raise exception 'no_autorizado';
end;
$$;
revoke execute on function private.cob_formulario_destinatarios(bigint) from public, anon, authenticated;

create or replace function public.cob_avisos_suscripciones()
returns table (endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth
    from public.push_suscripciones s
    join public.perfiles p on p.id = s.perfil_id
   where p.activo and p.tipo = 'interno' and p.gestiona_coberturas;
$$;
revoke execute on function public.cob_avisos_suscripciones() from public, anon, authenticated;
grant execute on function public.cob_avisos_suscripciones() to service_role;

-- ---------------------------------------------------------------------
-- 4) Tablas nuevas de Consultas a externos
-- ---------------------------------------------------------------------
create table public.externo_responsables (
  perfil_id    uuid not null references public.perfiles (id) on delete cascade,
  externo_id   bigint not null references public.externos (id) on delete restrict,
  agregado_por uuid references public.perfiles (id) on delete set null,
  agregado_en  timestamptz not null default now(),
  primary key (perfil_id, externo_id)
);
create index externo_responsables_externo_idx on public.externo_responsables (externo_id);

comment on table public.externo_responsables is
  'A qué externos atiende cada persona con perfiles.consultas_externos. Escritura solo por RPC guardar_responsables_externos.';

alter table public.externo_responsables enable row level security;
revoke all on public.externo_responsables from public, anon, authenticated;
grant select on public.externo_responsables to authenticated;

create policy "externo_responsables: los propios (interno) o admin"
  on public.externo_responsables
  for select to authenticated
  using (
    (select private.es_admin())
    or (perfil_id = (select auth.uid()) and (select private.consultas_externos_perm()))
  );

create or replace function private.responde_externo(p_externo_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.perfiles p
      join public.externo_responsables er on er.perfil_id = p.id
     where p.id = (select auth.uid())
       and p.activo
       and p.tipo = 'interno'
       and p.consultas_externos
       and er.externo_id = p_externo_id
  );
$$;
revoke execute on function private.responde_externo(bigint) from public, anon;
grant execute on function private.responde_externo(bigint) to authenticated;
comment on function private.responde_externo(bigint) is
  'Verdadero si quien llama es interno activo con consultas_externos y ese externo en externo_responsables.';

create table public.consultas_externas (
  id                    bigint generated always as identity primary key,
  externo_id            bigint not null references public.externos (id) on delete restrict,
  asunto                text not null check (char_length(asunto) between 3 and 120 and asunto !~ '[\r\n]'),
  abierta_por           uuid not null references public.perfiles (id) on delete restrict,
  abierta_por_nombre    text not null,
  abierta_desde         text not null check (abierta_desde in ('externo', 'interno')),
  estado                text not null default 'abierta' check (estado in ('abierta', 'finalizada')),
  nombre_expediente     text check (nombre_expediente is null or (char_length(nombre_expediente) between 3 and 120 and nombre_expediente !~ '[\r\n]')),
  resumen               text check (resumen is null or char_length(resumen) between 20 and 4000),
  finalizada_por        uuid references public.perfiles (id) on delete restrict,
  finalizada_por_nombre text,
  finalizada_en         timestamptz,
  ultimo_mensaje_en     timestamptz not null default now(),
  ultimo_mensaje_de     text not null check (ultimo_mensaje_de in ('externo', 'interno')),
  creado_en             timestamptz not null default now(),
  check (
    (estado = 'abierta'
     and nombre_expediente is null
     and resumen is null
     and finalizada_por is null
     and finalizada_por_nombre is null
     and finalizada_en is null)
    or (estado = 'finalizada'
     and nombre_expediente is not null
     and resumen is not null
     and finalizada_por is not null
     and finalizada_por_nombre is not null
     and finalizada_en is not null)
  )
);
create index consultas_externas_ext_estado_idx on public.consultas_externas (externo_id, estado, ultimo_mensaje_en desc);

comment on table public.consultas_externas is
  'Cabecera de Consultas a externos. nombre_expediente, resumen y autores reales NO tienen grant select directo (se leen por RPC de internos).';

alter table public.consultas_externas enable row level security;
revoke all on public.consultas_externas from public, anon, authenticated;
grant select (id, externo_id, asunto, abierta_desde, estado, finalizada_en, ultimo_mensaje_en, ultimo_mensaje_de, creado_en)
  on public.consultas_externas to authenticated;

create or replace function private.ve_consulta_externa(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.consultas_externas c
     where c.id = p_id
       and (
            (select private.es_admin())
         or private.responde_externo(c.externo_id)
         or ((select private.es_externo_activo()) and c.externo_id = (select private.mi_externo()))
       )
  );
$$;
revoke execute on function private.ve_consulta_externa(bigint) from public, anon;
grant execute on function private.ve_consulta_externa(bigint) to authenticated;
comment on function private.ve_consulta_externa(bigint) is
  'Verdadero si quien llama puede ver la consulta externa (admin, responsable interno o externo activo de esa organización).';

create policy "consultas_externas: ver propias o autorizadas"
  on public.consultas_externas
  for select to authenticated
  using (private.ve_consulta_externa(id));

-- Mensajes (append-only, inmutable incluso como superusuario)
create table public.consultas_externas_mensajes (
  id           bigint generated always as identity primary key,
  consulta_id  bigint not null references public.consultas_externas (id) on delete restrict,
  autor_id     uuid not null references public.perfiles (id) on delete restrict,
  autor_nombre text not null,
  lado         text not null check (lado in ('externo', 'interno')),
  texto        text not null check (char_length(btrim(texto)) between 1 and 2000),
  creado_en    timestamptz not null default now()
);
create index consultas_externas_mensajes_idx on public.consultas_externas_mensajes (consulta_id, creado_en, id);
create index consultas_externas_mensajes_autor_idx on public.consultas_externas_mensajes (autor_id, creado_en desc);

alter table public.consultas_externas_mensajes enable row level security;
revoke all on public.consultas_externas_mensajes from public, anon, authenticated;
grant select (id, consulta_id, lado, texto, creado_en)
  on public.consultas_externas_mensajes to authenticated;

create policy "consultas_externas_mensajes: leer las que veo"
  on public.consultas_externas_mensajes
  for select to authenticated
  using (private.ve_consulta_externa(consulta_id));

create or replace function private.consulta_externa_mensaje_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'mensaje_no_se_modifica';
end;
$$;
revoke execute on function private.consulta_externa_mensaje_inmutable() from public, anon, authenticated;

create trigger consultas_externas_mensajes_no_se_editan
  before update or delete on public.consultas_externas_mensajes
  for each row execute function private.consulta_externa_mensaje_inmutable();
create trigger consultas_externas_mensajes_no_se_vacian
  before truncate on public.consultas_externas_mensajes
  for each statement execute function private.consulta_externa_mensaje_inmutable();

-- Eventos (append-only, inmutable incluso como superusuario)
create table public.consultas_externas_eventos (
  id           bigint generated always as identity primary key,
  consulta_id  bigint not null references public.consultas_externas (id) on delete restrict,
  tipo         text not null check (tipo in ('abierta', 'finalizada', 'reabierta')),
  lado         text not null check (lado in ('externo', 'interno')),
  actor_id     uuid not null references public.perfiles (id) on delete restrict,
  actor_nombre text not null,
  detalle      text,
  creado_en    timestamptz not null default now()
);
create index consultas_externas_eventos_idx on public.consultas_externas_eventos (consulta_id, creado_en, id);

alter table public.consultas_externas_eventos enable row level security;
revoke all on public.consultas_externas_eventos from public, anon, authenticated;
grant select (id, consulta_id, tipo, lado, creado_en)
  on public.consultas_externas_eventos to authenticated;

create policy "consultas_externas_eventos: leer los que veo"
  on public.consultas_externas_eventos
  for select to authenticated
  using (private.ve_consulta_externa(consulta_id));

create or replace function private.consulta_externa_evento_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.consulta_externa_evento_inmutable() from public, anon, authenticated;

create trigger consultas_externas_eventos_no_se_editan
  before update or delete on public.consultas_externas_eventos
  for each row execute function private.consulta_externa_evento_inmutable();
create trigger consultas_externas_eventos_no_se_vacian
  before truncate on public.consultas_externas_eventos
  for each statement execute function private.consulta_externa_evento_inmutable();

-- Vistos por persona
create table public.consultas_externas_vistos (
  consulta_id bigint not null references public.consultas_externas (id) on delete cascade,
  perfil_id   uuid not null references public.perfiles (id) on delete cascade,
  visto_en    timestamptz not null default now(),
  primary key (consulta_id, perfil_id)
);

alter table public.consultas_externas_vistos enable row level security;
revoke all on public.consultas_externas_vistos from public, anon, authenticated;
grant select on public.consultas_externas_vistos to authenticated;

create policy "consultas_externas_vistos: ver los propios"
  on public.consultas_externas_vistos
  for select to authenticated
  using (
    perfil_id = (select auth.uid())
    and ((select private.es_activo()) or (select private.es_externo_activo()))
  );

-- Aceptaciones del aviso de privacidad propio del usuario externo
create table public.externo_aceptaciones (
  perfil_id   uuid not null references public.perfiles (id) on delete cascade,
  version     text not null check (char_length(btrim(version)) between 1 and 20),
  aceptado_en timestamptz not null default now(),
  primary key (perfil_id, version)
);

alter table public.externo_aceptaciones enable row level security;
revoke all on public.externo_aceptaciones from public, anon, authenticated;
grant select on public.externo_aceptaciones to authenticated;

create policy "externo_aceptaciones: ver las propias"
  on public.externo_aceptaciones
  for select to authenticated
  using (perfil_id = (select auth.uid()) and (select private.es_externo_activo()));

-- ---------------------------------------------------------------------
-- 5) Adjuntos (bucket privado chats), freno y Realtime
-- ---------------------------------------------------------------------
alter table public.mensaje_adjuntos
  drop constraint if exists mensaje_adjuntos_tipo_check;
alter table public.mensaje_adjuntos
  add constraint mensaje_adjuntos_tipo_check
  check (tipo in ('consulta', 'tarea', 'hora_extra', 'externa'));

-- Ocultar autor_id en mensaje_adjuntos para que un externo nunca reciba UUID de internos
revoke select on public.mensaje_adjuntos from authenticated;
grant select (id, tipo, chat_id, mensaje_id, ruta, mime, bytes, nombre, creado_en)
  on public.mensaje_adjuntos to authenticated;

create or replace function private.puede_ver_chat(p_tipo text, p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    coalesce((select private.es_activo()), false)
    and (
         coalesce((select private.es_admin()), false)
      or (p_tipo = 'tarea' and (private.es_mi_tarea(p_id) or private.es_tarea_que_asigne(p_id)))
      or (p_tipo = 'consulta' and private.es_mi_consulta(p_id))
      or (p_tipo = 'hora_extra' and private.es_mi_hora_extra(p_id))
    )
  ) or (
    p_tipo = 'externa' and private.ve_consulta_externa(p_id)
  );
$$;
revoke execute on function private.puede_ver_chat(text, bigint) from public, anon;
grant execute on function private.puede_ver_chat(text, bigint) to authenticated;

create or replace function private.puede_ver_ruta_chat(p_ruta text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m text[] := regexp_match(
    coalesce(p_ruta, ''),
    '^(consulta|tarea|hora_extra|externa)/([0-9]{1,18})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
begin
  if v_m is null then
    return false;
  end if;
  return private.puede_ver_chat(v_m[1], v_m[2]::bigint);
end;
$$;
revoke execute on function private.puede_ver_ruta_chat(text) from public, anon;
grant execute on function private.puede_ver_ruta_chat(text) to authenticated;

create or replace function private.validar_adjunto(
  p_tipo text,
  p_chat_id bigint,
  p_ruta text,
  p_nombre text,
  p_mime text,
  out nombre text,
  out bytes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m        text[];
  v_ext      text;
  v_tam      bigint;
  v_obj_mime text;
begin
  v_m := regexp_match(
    coalesce(p_ruta, ''),
    '^(consulta|tarea|hora_extra|externa)/([0-9]{1,18})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
  if v_m is null or v_m[1] <> p_tipo or v_m[2]::bigint <> p_chat_id then
    raise exception 'adjunto_invalido';
  end if;
  v_ext := v_m[3];
  if p_mime is null or not ((p_mime, v_ext) in (
       ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
    raise exception 'adjunto_invalido';
  end if;
  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
    into v_tam, v_obj_mime
    from storage.objects o
   where o.bucket_id = 'chats'
     and o.name = p_ruta
     and coalesce(o.owner_id, o.owner::text) = (select auth.uid())::text;
  if not found then
    raise exception 'adjunto_no_encontrado';
  end if;
  if exists (select 1 from public.mensaje_adjuntos a where a.ruta = p_ruta) then
    raise exception 'adjunto_usado';
  end if;
  if v_tam is null or v_tam < 1 or v_tam > 4194304 then
    raise exception 'adjunto_grande';
  end if;
  if v_obj_mime is not null and v_obj_mime <> p_mime then
    raise exception 'adjunto_invalido';
  end if;

  nombre := left(btrim(regexp_replace(coalesce(p_nombre, ''), '[[:cntrl:]/\\]', '', 'g')), 120);
  if nombre = '' then
    nombre := 'archivo.' || v_ext;
  end if;
  bytes := v_tam;
end;
$$;
revoke execute on function private.validar_adjunto(text, bigint, text, text, text) from public, anon, authenticated;

create or replace function private.frenar_mensajes(p_uid uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (
    (select count(*) from public.reporte_mensajes m
      where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour')
    + (select count(*) from public.tarea_mensajes m
      where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour')
    + (select count(*) from public.hora_extra_mensajes m
      where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour')
    + (select count(*) from public.consultas_externas_mensajes m
      where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour')
  ) >= 30 then
    raise exception 'demasiados_mensajes';
  end if;
end;
$$;
revoke execute on function private.frenar_mensajes(uuid) from public, anon, authenticated;

create or replace function private.notificar_consulta_externa(p_consulta_id bigint, p_externo_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_resp uuid;
begin
  perform private.tocar_timbre('ext:' || p_externo_id::text, 'externa', p_consulta_id);
  for v_resp in
    select p.id
      from public.externo_responsables er
      join public.perfiles p on p.id = er.perfil_id
     where er.externo_id = p_externo_id
       and p.activo
       and p.tipo = 'interno'
       and p.consultas_externos
       and p.rol <> 'admin'
  loop
    perform private.tocar_timbre('u:' || v_resp::text, 'externa', p_consulta_id);
  end loop;
  perform private.tocar_timbre('admins', 'externa', p_consulta_id);
end;
$$;
revoke execute on function private.notificar_consulta_externa(bigint, bigint) from public, anon, authenticated;
comment on function private.notificar_consulta_externa(bigint, bigint) is
  'Envía timbre Realtime {tipo:externa, id} a ext:<externo_id>, u:<responsable> (no admins) y admins.';

create or replace function private.al_crear_mensaje_consulta_externa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_externo_id bigint;
begin
  select c.externo_id into v_externo_id
    from public.consultas_externas c
   where c.id = new.consulta_id;
  if v_externo_id is not null then
    perform private.notificar_consulta_externa(new.consulta_id, v_externo_id);
  end if;
  return null;
end;
$$;
revoke execute on function private.al_crear_mensaje_consulta_externa() from public, anon, authenticated;
comment on function private.al_crear_mensaje_consulta_externa() is
  'Dispara el timbre Realtime al crearse un mensaje en consultas_externas_mensajes.';

create trigger al_crear_mensaje_consulta_externa
  after insert on public.consultas_externas_mensajes
  for each row execute function private.al_crear_mensaje_consulta_externa();

create policy "realtime: externo escucha el canal de su organizacion"
  on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select private.es_externo_activo())
    and realtime.topic() = 'ext:' || (select private.mi_externo())::text
  );

-- ---------------------------------------------------------------------
-- 6) RPCs públicas (security definer, search_path vacío)
-- ---------------------------------------------------------------------

-- Alta/edición de organización externa (solo admin activo)
create or replace function public.guardar_externo(
  p_id     bigint,
  p_nombre text,
  p_activo boolean default true
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_norm   text := private.normalizar(v_nombre);
  v_id     bigint;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_nombre) < 2 or char_length(v_nombre) > 80 or v_nombre ~ '[\r\n]' then
    raise exception 'externo_invalido';
  end if;
  if p_activo is null then
    raise exception 'externo_invalido';
  end if;

  if exists (
    select 1 from public.externos e
     where private.normalizar(btrim(e.nombre)) = v_norm
       and (p_id is null or e.id <> p_id)
  ) then
    raise exception 'externo_duplicado';
  end if;

  if p_id is null then
    insert into public.externos (nombre, activo)
    values (v_nombre, p_activo)
    returning id into v_id;
  else
    update public.externos
       set nombre = v_nombre,
           activo = p_activo,
           actualizado_en = now()
     where id = p_id
    returning id into v_id;
    if not found then
      raise exception 'externo_no_encontrado';
    end if;
  end if;

  return v_id;
end;
$$;
revoke execute on function public.guardar_externo(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.guardar_externo(bigint, text, boolean) to authenticated;
comment on function public.guardar_externo(bigint, text, boolean) is
  'Solo admin activo: crea, renombra o activa/desactiva una organización externa sin duplicados normalizados.';

-- Permiso consultas_externos y lista de externos atendidos (solo admin, todo o nada)
create or replace function public.guardar_responsables_externos(
  p_perfil   uuid,
  p_puede    boolean,
  p_externos bigint[]
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_cant integer := coalesce(cardinality(p_externos), 0);
  v_tipo text;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_perfil is not distinct from v_uid then
    raise exception 'no_podes_cambiar_tus_permisos';
  end if;
  if p_perfil is null or p_puede is null then
    raise exception 'responsables_invalidos';
  end if;

  select p.tipo into v_tipo from public.perfiles p where p.id = p_perfil for update;
  if not found or v_tipo <> 'interno' then
    raise exception 'responsables_invalidos';
  end if;

  if not p_puede then
    update public.perfiles p set consultas_externos = false where p.id = p_perfil and p.consultas_externos;
    delete from public.externo_responsables er where er.perfil_id = p_perfil;
    return;
  end if;

  if v_cant < 1 then
    raise exception 'responsables_vacios';
  end if;
  if v_cant > 200
     or array_position(p_externos, null) is not null
     or (select count(distinct x) from unnest(p_externos) x) <> v_cant
     or (select count(*) from public.externos e where e.id = any (p_externos)) <> v_cant then
    raise exception 'responsables_invalidos';
  end if;

  update public.perfiles p set consultas_externos = true where p.id = p_perfil and not p.consultas_externos;
  delete from public.externo_responsables er
   where er.perfil_id = p_perfil and er.externo_id <> all (p_externos);
  insert into public.externo_responsables (perfil_id, externo_id, agregado_por)
  select p_perfil, x, v_uid from unnest(p_externos) x
  on conflict (perfil_id, externo_id) do nothing;
end;
$$;
revoke execute on function public.guardar_responsables_externos(uuid, boolean, bigint[]) from public, anon, authenticated;
grant execute on function public.guardar_responsables_externos(uuid, boolean, bigint[]) to authenticated;
comment on function public.guardar_responsables_externos(uuid, boolean, bigint[]) is
  'Solo admin, nunca sobre sí mismo: habilita/deshabilita consultas_externos en perfiles internos y reemplaza su lista de organizaciones externas.';

-- Abrir consulta externa (bidireccional: externo activo de su org, o interno responsable de esa org)
create or replace function public.abrir_consulta_externa(
  p_externo_id bigint,
  p_asunto     text,
  p_texto      text
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_es_externo boolean;
  v_es_interno boolean;
  v_lado       text;
  v_asunto     text := private.limpiar_texto(p_asunto);
  v_texto      text := private.limpiar_texto(p_texto);
  v_nombre     text;
  v_ext_activo boolean;
  v_id         bigint;
  v_ahora      timestamptz := now();
begin
  if v_uid is null then
    raise exception 'no_autorizado';
  end if;

  v_es_externo := (select private.es_externo_activo());
  v_es_interno := (select private.es_activo());
  if not v_es_externo and not v_es_interno then
    raise exception 'no_autorizado';
  end if;

  if v_es_externo then
    if p_externo_id is null or p_externo_id is distinct from (select private.mi_externo()) then
      raise exception 'no_autorizado';
    end if;
    v_lado := 'externo';
  else
    if p_externo_id is null or not private.responde_externo(p_externo_id) then
      raise exception 'no_autorizado';
    end if;
    select e.activo into v_ext_activo from public.externos e where e.id = p_externo_id;
    if not coalesce(v_ext_activo, false) then
      raise exception 'externo_inactivo';
    end if;
    v_lado := 'interno';
  end if;

  if char_length(v_asunto) < 3 or char_length(v_asunto) > 120 or v_asunto ~ '[\r\n]' then
    raise exception 'asunto_invalido';
  end if;
  if char_length(v_texto) < 1 then
    raise exception 'texto_vacio';
  end if;
  if char_length(v_texto) > 2000 then
    raise exception 'texto_largo';
  end if;

  perform private.frenar_mensajes(v_uid);

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario)
    into v_nombre
    from public.perfiles p
   where p.id = v_uid;

  insert into public.consultas_externas (
    externo_id, asunto, abierta_por, abierta_por_nombre, abierta_desde,
    estado, ultimo_mensaje_en, ultimo_mensaje_de, creado_en
  ) values (
    p_externo_id, v_asunto, v_uid, v_nombre, v_lado,
    'abierta', v_ahora, v_lado, v_ahora
  )
  returning id into v_id;

  insert into public.consultas_externas_eventos (
    consulta_id, tipo, lado, actor_id, actor_nombre, detalle, creado_en
  ) values (
    v_id, 'abierta', v_lado, v_uid, v_nombre, null, v_ahora
  );

  insert into public.consultas_externas_mensajes (
    consulta_id, autor_id, autor_nombre, lado, texto, creado_en
  ) values (
    v_id, v_uid, v_nombre, v_lado, v_texto, v_ahora
  );

  insert into public.consultas_externas_vistos (consulta_id, perfil_id, visto_en)
  values (v_id, v_uid, v_ahora)
  on conflict (consulta_id, perfil_id) do update set visto_en = excluded.visto_en;

  return v_id;
end;
$$;
revoke execute on function public.abrir_consulta_externa(bigint, text, text) from public, anon, authenticated;
grant execute on function public.abrir_consulta_externa(bigint, text, text) to authenticated;
comment on function public.abrir_consulta_externa(bigint, text, text) is
  'Abre una consulta a externo desde el propio externo activo o desde un interno responsable de ese externo.';

-- Enviar mensaje (con adjunto opcional en bucket chats bajo externa/<id>/...)
create or replace function public.enviar_mensaje_consulta_externa(
  p_id             bigint,
  p_texto          text,
  p_adjunto_ruta   text default null,
  p_adjunto_nombre text default null,
  p_adjunto_mime   text default null
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_es_externo boolean;
  v_es_interno boolean;
  v_ext_id     bigint;
  v_estado     text;
  v_lado       text;
  v_texto      text := private.limpiar_texto(p_texto);
  v_con_adj    boolean := p_adjunto_ruta is not null;
  v_adj_nom    text;
  v_adj_bytes  integer;
  v_nombre     text;
  v_msg_id     bigint;
  v_ahora      timestamptz := now();
begin
  if v_uid is null then
    raise exception 'no_autorizado';
  end if;

  v_es_externo := (select private.es_externo_activo());
  v_es_interno := (select private.es_activo());
  if not v_es_externo and not v_es_interno then
    raise exception 'no_autorizado';
  end if;

  select c.externo_id, c.estado
    into v_ext_id, v_estado
    from public.consultas_externas c
   where c.id = p_id
     for update;

  if not found then
    raise exception 'consulta_no_encontrada';
  end if;

  if v_es_externo then
    if v_ext_id is distinct from (select private.mi_externo()) then
      raise exception 'consulta_no_encontrada';
    end if;
    v_lado := 'externo';
  else
    if not private.responde_externo(v_ext_id) then
      raise exception 'no_autorizado';
    end if;
    v_lado := 'interno';
  end if;

  if v_estado <> 'abierta' then
    raise exception 'consulta_finalizada';
  end if;

  if v_con_adj then
    select a.nombre, a.bytes into v_adj_nom, v_adj_bytes
      from private.validar_adjunto('externa', p_id, p_adjunto_ruta, p_adjunto_nombre, p_adjunto_mime) a;
    if v_texto = '' then
      v_texto := '📎 ' || v_adj_nom;
    end if;
  end if;

  if char_length(v_texto) < 1 then
    raise exception 'texto_vacio';
  end if;
  if char_length(v_texto) > 2000 then
    raise exception 'texto_largo';
  end if;

  perform private.frenar_mensajes(v_uid);

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario)
    into v_nombre
    from public.perfiles p
   where p.id = v_uid;

  insert into public.consultas_externas_mensajes (
    consulta_id, autor_id, autor_nombre, lado, texto, creado_en
  ) values (
    p_id, v_uid, v_nombre, v_lado, v_texto, v_ahora
  )
  returning id into v_msg_id;

  if v_con_adj then
    insert into public.mensaje_adjuntos (tipo, chat_id, mensaje_id, ruta, mime, bytes, nombre, autor_id)
    values ('externa', p_id, v_msg_id, p_adjunto_ruta, p_adjunto_mime, v_adj_bytes, v_adj_nom, v_uid);
  end if;

  update public.consultas_externas
     set ultimo_mensaje_en = v_ahora,
         ultimo_mensaje_de = v_lado
   where id = p_id;

  insert into public.consultas_externas_vistos (consulta_id, perfil_id, visto_en)
  values (p_id, v_uid, v_ahora)
  on conflict (consulta_id, perfil_id) do update set visto_en = excluded.visto_en;

  return v_msg_id;
end;
$$;
revoke execute on function public.enviar_mensaje_consulta_externa(bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.enviar_mensaje_consulta_externa(bigint, text, text, text, text) to authenticated;
comment on function public.enviar_mensaje_consulta_externa(bigint, text, text, text, text) is
  'Envía un mensaje (con adjunto opcional) en una consulta abierta. Solo externo de esa org o interno responsable de esa org.';

create or replace function public.marcar_consulta_externa_leida(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not ((select private.es_activo()) or (select private.es_externo_activo())) then
    raise exception 'no_autorizado';
  end if;
  if not private.ve_consulta_externa(p_id) then
    raise exception 'consulta_no_encontrada';
  end if;

  insert into public.consultas_externas_vistos (consulta_id, perfil_id, visto_en)
  values (p_id, v_uid, now())
  on conflict (consulta_id, perfil_id) do update set visto_en = excluded.visto_en;
end;
$$;
revoke execute on function public.marcar_consulta_externa_leida(bigint) from public, anon, authenticated;
grant execute on function public.marcar_consulta_externa_leida(bigint) to authenticated;
comment on function public.marcar_consulta_externa_leida(bigint) is
  'Registra visto_en para el perfil que llama en una consulta que puede ver.';

create or replace function public.finalizar_consulta_externa(
  p_id      bigint,
  p_nombre  text,
  p_resumen text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid := (select auth.uid());
  v_ext_id      bigint;
  v_estado      text;
  v_nombre      text := private.limpiar_texto(p_nombre);
  v_resumen     text := private.limpiar_texto(p_resumen);
  v_actor       text;
  v_ahora       timestamptz := now();
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select c.externo_id, c.estado
    into v_ext_id, v_estado
    from public.consultas_externas c
   where c.id = p_id
     for update;

  if not found then
    raise exception 'consulta_no_encontrada';
  end if;
  if not private.responde_externo(v_ext_id) then
    raise exception 'no_autorizado';
  end if;
  if v_estado <> 'abierta' then
    raise exception 'consulta_ya_finalizada';
  end if;

  if char_length(v_nombre) < 3 or char_length(v_nombre) > 120 or v_nombre ~ '[\r\n]' then
    raise exception 'nombre_expediente_invalido';
  end if;
  if char_length(v_resumen) < 20 or char_length(v_resumen) > 4000 then
    raise exception 'resumen_invalido';
  end if;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario)
    into v_actor
    from public.perfiles p
   where p.id = v_uid;

  update public.consultas_externas
     set estado                = 'finalizada',
         nombre_expediente     = v_nombre,
         resumen               = v_resumen,
         finalizada_por        = v_uid,
         finalizada_por_nombre = v_actor,
         finalizada_en         = v_ahora
   where id = p_id;

  insert into public.consultas_externas_eventos (
    consulta_id, tipo, lado, actor_id, actor_nombre, detalle, creado_en
  ) values (
    p_id, 'finalizada', 'interno', v_uid, v_actor, v_nombre || E'\n' || v_resumen, v_ahora
  );

  perform private.notificar_consulta_externa(p_id, v_ext_id);
end;
$$;
revoke execute on function public.finalizar_consulta_externa(bigint, text, text) from public, anon, authenticated;
grant execute on function public.finalizar_consulta_externa(bigint, text, text) to authenticated;
comment on function public.finalizar_consulta_externa(bigint, text, text) is
  'Solo interno responsable: finaliza la consulta cargando nombre_expediente (3-120) y resumen (20-4000).';

create or replace function public.reabrir_consulta_externa(
  p_id     bigint,
  p_motivo text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_ext_id bigint;
  v_estado text;
  v_motivo text := private.limpiar_texto(p_motivo);
  v_actor  text;
  v_ahora  timestamptz := now();
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select c.externo_id, c.estado
    into v_ext_id, v_estado
    from public.consultas_externas c
   where c.id = p_id
     for update;

  if not found then
    raise exception 'consulta_no_encontrada';
  end if;
  if not private.responde_externo(v_ext_id) then
    raise exception 'no_autorizado';
  end if;
  if v_estado <> 'finalizada' then
    raise exception 'consulta_no_finalizada';
  end if;
  if char_length(v_motivo) < 3 or char_length(v_motivo) > 500 then
    raise exception 'motivo_invalido';
  end if;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario)
    into v_actor
    from public.perfiles p
   where p.id = v_uid;

  update public.consultas_externas
     set estado                = 'abierta',
         nombre_expediente     = null,
         resumen               = null,
         finalizada_por        = null,
         finalizada_por_nombre = null,
         finalizada_en         = null
   where id = p_id;

  insert into public.consultas_externas_eventos (
    consulta_id, tipo, lado, actor_id, actor_nombre, detalle, creado_en
  ) values (
    p_id, 'reabierta', 'interno', v_uid, v_actor, v_motivo, v_ahora
  );

  perform private.notificar_consulta_externa(p_id, v_ext_id);
end;
$$;
revoke execute on function public.reabrir_consulta_externa(bigint, text) from public, anon, authenticated;
grant execute on function public.reabrir_consulta_externa(bigint, text) to authenticated;
comment on function public.reabrir_consulta_externa(bigint, text) is
  'Solo interno responsable: reabre una consulta finalizada dejando motivo interno en el historial.';

create or replace function public.externo_acepta_privacidad(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_version text := btrim(coalesce(p_version, ''));
begin
  if v_uid is null or not (select private.es_externo_activo()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_version) < 1 or char_length(v_version) > 20 then
    raise exception 'version_invalida';
  end if;

  insert into public.externo_aceptaciones (perfil_id, version)
  values (v_uid, v_version)
  on conflict (perfil_id, version) do nothing;
end;
$$;
revoke execute on function public.externo_acepta_privacidad(text) from public, anon, authenticated;
grant execute on function public.externo_acepta_privacidad(text) to authenticated;
comment on function public.externo_acepta_privacidad(text) is
  'Registra aceptación del aviso de privacidad propio del usuario externo.';

-- Lecturas para el usuario externo (enmascaran todo lo interno como 'Pensando Salud', sin expediente/resumen/motivo)
create or replace function public.listar_consultas_externas_externo()
returns table (
  id                 bigint,
  externo_id         bigint,
  asunto             text,
  abierta_por_nombre text,
  abierta_desde      text,
  estado             text,
  finalizada_en      timestamptz,
  ultimo_mensaje_en  timestamptz,
  ultimo_mensaje_de  text,
  creado_en          timestamptz,
  visto_en           timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_ext_id bigint;
begin
  if v_uid is null or not (select private.es_externo_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_ext_id := (select private.mi_externo());

  return query
  select c.id,
         c.externo_id,
         c.asunto,
         case when c.abierta_desde = 'interno' then 'Pensando Salud' else c.abierta_por_nombre end,
         c.abierta_desde,
         c.estado,
         c.finalizada_en,
         c.ultimo_mensaje_en,
         c.ultimo_mensaje_de,
         c.creado_en,
         v.visto_en
    from public.consultas_externas c
    left join public.consultas_externas_vistos v
      on v.consulta_id = c.id and v.perfil_id = v_uid
   where c.externo_id = v_ext_id
   order by c.ultimo_mensaje_en desc, c.id desc;
end;
$$;
revoke execute on function public.listar_consultas_externas_externo() from public, anon, authenticated;
grant execute on function public.listar_consultas_externas_externo() to authenticated;
comment on function public.listar_consultas_externas_externo() is
  'Lista las consultas de la organización del externo activo, enmascarando el lado interno como Pensando Salud.';

create or replace function public.detalle_consulta_externa_externo(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_ext_id bigint;
  v_cab    jsonb;
  v_msgs   jsonb;
  v_evts   jsonb;
begin
  if v_uid is null or not (select private.es_externo_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_ext_id := (select private.mi_externo());

  select jsonb_build_object(
    'id', c.id,
    'externo_id', c.externo_id,
    'externo_nombre', e.nombre,
    'asunto', c.asunto,
    'abierta_por_nombre', case when c.abierta_desde = 'interno' then 'Pensando Salud' else c.abierta_por_nombre end,
    'abierta_desde', c.abierta_desde,
    'estado', c.estado,
    'finalizada_en', c.finalizada_en,
    'ultimo_mensaje_en', c.ultimo_mensaje_en,
    'ultimo_mensaje_de', c.ultimo_mensaje_de,
    'creado_en', c.creado_en,
    'visto_en', v.visto_en
  )
    into v_cab
    from public.consultas_externas c
    join public.externos e on e.id = c.externo_id
    left join public.consultas_externas_vistos v on v.consulta_id = c.id and v.perfil_id = v_uid
   where c.id = p_id and c.externo_id = v_ext_id;

  if v_cab is null then
    raise exception 'consulta_no_encontrada';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'lado', m.lado,
    'autor_id', case when m.lado = 'interno' then null else m.autor_id end,
    'autor_nombre', case when m.lado = 'interno' then 'Pensando Salud' else m.autor_nombre end,
    'texto', m.texto,
    'creado_en', m.creado_en
  ) order by m.creado_en, m.id), '[]'::jsonb)
    into v_msgs
    from public.consultas_externas_mensajes m
   where m.consulta_id = p_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ev.id,
    'tipo', ev.tipo,
    'lado', ev.lado,
    'actor_nombre', case when ev.lado = 'interno' then 'Pensando Salud' else ev.actor_nombre end,
    'creado_en', ev.creado_en
  ) order by ev.creado_en, ev.id), '[]'::jsonb)
    into v_evts
    from public.consultas_externas_eventos ev
   where ev.consulta_id = p_id;

  return jsonb_build_object('consulta', v_cab, 'mensajes', v_msgs, 'eventos', v_evts);
end;
$$;
revoke execute on function public.detalle_consulta_externa_externo(bigint) from public, anon, authenticated;
grant execute on function public.detalle_consulta_externa_externo(bigint) to authenticated;
comment on function public.detalle_consulta_externa_externo(bigint) is
  'Detalle completo para usuario externo: oculta expediente, resumen y motivo de reapertura y enmascara todo lo interno como Pensando Salud.';

-- Lecturas para internos (responsables y admins supervisando)
create or replace function public.listar_consultas_externas_interno()
returns table (
  id                    bigint,
  externo_id            bigint,
  externo_nombre        text,
  asunto                text,
  abierta_por_nombre    text,
  abierta_desde         text,
  estado                text,
  nombre_expediente     text,
  finalizada_por_nombre text,
  finalizada_en         timestamptz,
  ultimo_mensaje_en     timestamptz,
  ultimo_mensaje_de     text,
  creado_en             timestamptz,
  visto_en              timestamptz,
  puede_responder       boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_es_admin boolean;
  v_perm     boolean;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());
  v_perm := (select private.consultas_externos_perm());
  if not v_es_admin and not v_perm then
    raise exception 'no_autorizado';
  end if;

  return query
  select c.id,
         c.externo_id,
         e.nombre,
         c.asunto,
         c.abierta_por_nombre,
         c.abierta_desde,
         c.estado,
         c.nombre_expediente,
         c.finalizada_por_nombre,
         c.finalizada_en,
         c.ultimo_mensaje_en,
         c.ultimo_mensaje_de,
         c.creado_en,
         v.visto_en,
         private.responde_externo(c.externo_id)
    from public.consultas_externas c
    join public.externos e on e.id = c.externo_id
    left join public.consultas_externas_vistos v
      on v.consulta_id = c.id and v.perfil_id = v_uid
   where v_es_admin or private.responde_externo(c.externo_id)
   order by c.ultimo_mensaje_en desc, c.id desc;
end;
$$;
revoke execute on function public.listar_consultas_externas_interno() from public, anon, authenticated;
grant execute on function public.listar_consultas_externas_interno() to authenticated;
comment on function public.listar_consultas_externas_interno() is
  'Lista consultas externas para internos con permiso (solo sus externos) o admins (todas para supervisar).';

create or replace function public.detalle_consulta_externa_interno(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_es_admin boolean;
  v_cab      jsonb;
  v_msgs     jsonb;
  v_evts     jsonb;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  select jsonb_build_object(
    'id', c.id,
    'externo_id', c.externo_id,
    'externo_nombre', e.nombre,
    'asunto', c.asunto,
    'abierta_por', c.abierta_por,
    'abierta_por_nombre', c.abierta_por_nombre,
    'abierta_desde', c.abierta_desde,
    'estado', c.estado,
    'nombre_expediente', c.nombre_expediente,
    'resumen', c.resumen,
    'finalizada_por', c.finalizada_por,
    'finalizada_por_nombre', c.finalizada_por_nombre,
    'finalizada_en', c.finalizada_en,
    'ultimo_mensaje_en', c.ultimo_mensaje_en,
    'ultimo_mensaje_de', c.ultimo_mensaje_de,
    'creado_en', c.creado_en,
    'visto_en', v.visto_en,
    'puede_responder', private.responde_externo(c.externo_id)
  )
    into v_cab
    from public.consultas_externas c
    join public.externos e on e.id = c.externo_id
    left join public.consultas_externas_vistos v on v.consulta_id = c.id and v.perfil_id = v_uid
   where c.id = p_id
     and (v_es_admin or private.responde_externo(c.externo_id));

  if v_cab is null then
    raise exception 'consulta_no_encontrada';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'lado', m.lado,
    'autor_id', m.autor_id,
    'autor_nombre', m.autor_nombre,
    'texto', m.texto,
    'creado_en', m.creado_en
  ) order by m.creado_en, m.id), '[]'::jsonb)
    into v_msgs
    from public.consultas_externas_mensajes m
   where m.consulta_id = p_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ev.id,
    'tipo', ev.tipo,
    'lado', ev.lado,
    'actor_id', ev.actor_id,
    'actor_nombre', ev.actor_nombre,
    'detalle', ev.detalle,
    'creado_en', ev.creado_en
  ) order by ev.creado_en, ev.id), '[]'::jsonb)
    into v_evts
    from public.consultas_externas_eventos ev
   where ev.consulta_id = p_id;

  return jsonb_build_object('consulta', v_cab, 'mensajes', v_msgs, 'eventos', v_evts);
end;
$$;
revoke execute on function public.detalle_consulta_externa_interno(bigint) from public, anon, authenticated;
grant execute on function public.detalle_consulta_externa_interno(bigint) to authenticated;
comment on function public.detalle_consulta_externa_interno(bigint) is
  'Detalle completo para internos (responsables o admin supervisando), incluyendo nombres reales, expediente, resumen e historial.';
