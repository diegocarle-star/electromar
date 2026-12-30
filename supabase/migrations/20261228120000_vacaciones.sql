-- =====================================================================
-- Vacaciones: días según antigüedad, pedidos y saldo
-- (28/12/2026, spec: docs/SPEC_VACACIONES.md, sección 5).
-- Qué hace:
--   1. Tablas nuevas (RLS activo, sin escritura directa desde el cliente):
--      vacaciones_legajos (fecha de ingreso), vacaciones_periodos (días
--      trabajados cargados a mano), vacaciones_ajustes (inmutable),
--      vacaciones_pedidos y vacaciones_eventos (historial inmutable).
--      Las lee el dueño (activo) y cualquier admin activo; nadie más.
--   2. Cálculo en private: año del período, días según la ley, días
--      trabajados y saldo. El saldo nunca se guarda.
--   3. RPC (security definer): vacaciones_resumen, pedir_vacaciones,
--      resolver_vacaciones, cancelar_vacaciones, guardar_ingreso_vacaciones,
--      guardar_dias_trabajados_vacaciones, ajustar_vacaciones,
--      vacaciones_dias (para Presencia) y vacaciones_suscripciones (push
--      acotado a quien acaba de actuar).
--   4. Timbre {tipo:'vacaciones', id} al dueño y al canal admins, y el
--      prefijo 'vacaciones' en avisos_leidos_clave_check.
--
-- Publicación: solo agrega, salvo la restricción avisos_leidos_clave_check,
-- que se reemplaza para sumar un prefijo (no quita ninguno).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tablas
-- ---------------------------------------------------------------------
create table public.vacaciones_legajos (
  perfil_id       uuid primary key references public.perfiles (id) on delete restrict,
  -- El tope "hasta un año adelante" depende de hoy: lo controla la RPC.
  fecha_ingreso   date not null check (fecha_ingreso >= date '1950-01-01'),
  actualizado_por uuid not null references public.perfiles (id) on delete restrict,
  actualizado_en  timestamptz not null default now()
);
create index vacaciones_legajos_actualizado_por_idx on public.vacaciones_legajos (actualizado_por);
comment on table public.vacaciones_legajos is
  'Fecha de ingreso de cada persona. Solo lo escribe guardar_ingreso_vacaciones.';

create table public.vacaciones_periodos (
  perfil_id       uuid not null references public.perfiles (id) on delete restrict,
  anio            integer not null,
  -- Nulo = se volvió al cálculo.
  dias_trabajados integer check (dias_trabajados between 0 and 366),
  actualizado_por uuid not null references public.perfiles (id) on delete restrict,
  actualizado_en  timestamptz not null default now(),
  primary key (perfil_id, anio)
);
create index vacaciones_periodos_actualizado_por_idx on public.vacaciones_periodos (actualizado_por);
comment on table public.vacaciones_periodos is
  'Días trabajados cargados a mano por año (nulo = se usa el cálculo). Solo lo escribe guardar_dias_trabajados_vacaciones.';

create table public.vacaciones_ajustes (
  id           bigint generated always as identity primary key,
  perfil_id    uuid not null references public.perfiles (id) on delete restrict,
  anio         integer not null,
  dias         integer not null check (dias <> 0 and dias between -60 and 60),
  motivo       text not null check (char_length(motivo) between 3 and 500),
  autor_id     uuid not null references public.perfiles (id) on delete restrict,
  autor_nombre text not null check (char_length(autor_nombre) between 1 and 120),
  creado_en    timestamptz not null default now()
);
create index vacaciones_ajustes_perfil_idx on public.vacaciones_ajustes (perfil_id, anio);
create index vacaciones_ajustes_autor_idx on public.vacaciones_ajustes (autor_id);
comment on table public.vacaciones_ajustes is
  'Días que un admin suma o resta a un año, con motivo. Inmutable: se compensa con otro. Solo lo escribe ajustar_vacaciones.';

create table public.vacaciones_pedidos (
  id                 bigint generated always as identity primary key,
  perfil_id          uuid not null references public.perfiles (id) on delete restrict,
  -- Año del período: el de la fecha en que empieza (desde el 1/10).
  anio               integer not null,
  desde              date not null,
  hasta              date not null,
  dias               integer not null generated always as (hasta - desde + 1) stored,
  observaciones      text check (observaciones is null or char_length(observaciones) between 1 and 500),
  estado             text not null check (estado in ('pendiente', 'aprobada', 'rechazada', 'cancelada')),
  -- "Foto" de los nombres: un empleado no lee perfiles ajenos.
  cargado_por        uuid not null references public.perfiles (id) on delete restrict,
  cargado_por_nombre text not null check (char_length(cargado_por_nombre) between 1 and 120),
  resuelto_por       uuid references public.perfiles (id) on delete restrict,
  resuelto_por_nombre text check (resuelto_por_nombre is null or char_length(resuelto_por_nombre) between 1 and 120),
  resuelto_en        timestamptz,
  motivo_resolucion  text check (motivo_resolucion is null or char_length(motivo_resolucion) between 1 and 500),
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now(),
  constraint vacaciones_pedidos_fechas_check check (hasta >= desde),
  -- Quién, nombre y cuándo van juntos, y nunca es el dueño.
  constraint vacaciones_pedidos_resolucion_completa_check
    check (num_nulls(resuelto_por, resuelto_por_nombre, resuelto_en) in (0, 3)
           and (resuelto_por is null or resuelto_por <> perfil_id)),
  constraint vacaciones_pedidos_resuelta_coherente_check
    check (estado not in ('aprobada', 'rechazada') or resuelto_por is not null),
  constraint vacaciones_pedidos_pendiente_sin_resolucion_check
    check (estado <> 'pendiente' or (resuelto_por is null and motivo_resolucion is null)),
  -- La cancela su dueño (sin datos de resolución) o un admin, con motivo.
  constraint vacaciones_pedidos_cancelada_coherente_check
    check (estado <> 'cancelada' or (resuelto_por is null) = (motivo_resolucion is null))
);
create index vacaciones_pedidos_perfil_idx on public.vacaciones_pedidos (perfil_id, anio);
create index vacaciones_pedidos_rango_idx on public.vacaciones_pedidos (desde, hasta) where estado = 'aprobada';
create index vacaciones_pedidos_pendientes_idx on public.vacaciones_pedidos (creado_en) where estado = 'pendiente';
create index vacaciones_pedidos_cargado_por_idx on public.vacaciones_pedidos (cargado_por);
create index vacaciones_pedidos_resuelto_por_idx on public.vacaciones_pedidos (resuelto_por);
comment on table public.vacaciones_pedidos is
  'Pedidos de vacaciones. Se escribe solo con pedir_vacaciones, resolver_vacaciones y cancelar_vacaciones.';

create table public.vacaciones_eventos (
  id           bigint generated always as identity primary key,
  perfil_id    uuid not null references public.perfiles (id) on delete restrict,
  pedido_id    bigint references public.vacaciones_pedidos (id) on delete restrict,
  tipo         text not null
               check (tipo in ('pedida', 'cargada', 'aprobada', 'rechazada', 'cancelada', 'ingreso', 'dias_trabajados')),
  detalle      text check (detalle is null or char_length(detalle) between 1 and 200),
  motivo       text check (motivo is null or char_length(motivo) between 1 and 500),
  autor_id     uuid not null references public.perfiles (id) on delete restrict,
  autor_nombre text not null check (char_length(autor_nombre) between 1 and 120),
  creado_en    timestamptz not null default now(),
  -- Los cambios de ingreso y de días trabajados no son de un pedido.
  constraint vacaciones_eventos_pedido_check
    check ((tipo in ('ingreso', 'dias_trabajados')) = (pedido_id is null))
);
create index vacaciones_eventos_perfil_idx on public.vacaciones_eventos (perfil_id, creado_en);
create index vacaciones_eventos_pedido_idx on public.vacaciones_eventos (pedido_id);
create index vacaciones_eventos_autor_idx on public.vacaciones_eventos (autor_id);
comment on table public.vacaciones_eventos is
  'Historial inmutable de pedidos y de cambios de ingreso y de días trabajados. Solo lo escriben las RPC.';

create or replace function private.vacaciones_historial_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.vacaciones_historial_inmutable() from public, anon, authenticated;
comment on function private.vacaciones_historial_inmutable() is
  'Frena toda edición, borrado o vaciado de los ajustes y eventos de vacaciones. Código: historial_no_se_modifica.';

create trigger vacaciones_ajustes_no_se_editan
  before update or delete on public.vacaciones_ajustes
  for each row execute function private.vacaciones_historial_inmutable();
create trigger vacaciones_ajustes_no_se_vacian
  before truncate on public.vacaciones_ajustes
  for each statement execute function private.vacaciones_historial_inmutable();
create trigger vacaciones_eventos_no_se_editan
  before update or delete on public.vacaciones_eventos
  for each row execute function private.vacaciones_historial_inmutable();
create trigger vacaciones_eventos_no_se_vacian
  before truncate on public.vacaciones_eventos
  for each statement execute function private.vacaciones_historial_inmutable();

-- ---------------------------------------------------------------------
-- 2) RLS: lee el dueño activo o un admin activo; nadie escribe directo
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['vacaciones_legajos', 'vacaciones_periodos', 'vacaciones_ajustes',
                           'vacaciones_pedidos', 'vacaciones_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()))',
      t || ': el dueño (activo) o admin', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 3) Cálculo
-- ---------------------------------------------------------------------
create or replace function private.vacaciones_anio(p_desde date)
returns integer
language sql
immutable
set search_path = ''
as $$
  select extract(year from p_desde)::int - case when extract(month from p_desde) >= 10 then 0 else 1 end;
$$;
revoke execute on function private.vacaciones_anio(date) from public, anon, authenticated;
comment on function private.vacaciones_anio(date) is
  'Año del período de vacaciones de una fecha: corre del 1/10 al 30/9.';

-- La antigüedad se mide al 31/12 contando ese día: por eso se compara contra
-- el 1/1 siguiente.
create or replace function private.vacaciones_dias_ley(p_ingreso date, p_anio integer, p_trabajados integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_ingreso is null or p_anio is null then null
    when p_ingreso >= make_date(p_anio + 1, 1, 1) then 0
    when p_ingreso + interval '6 months' > make_date(p_anio + 1, 1, 1) then p_trabajados / 20
    when p_ingreso + interval '20 years' < make_date(p_anio + 1, 1, 1) then 35
    when p_ingreso + interval '10 years' < make_date(p_anio + 1, 1, 1) then 28
    when p_ingreso + interval '5 years' < make_date(p_anio + 1, 1, 1) then 21
    else 14
  end;
$$;
revoke execute on function private.vacaciones_dias_ley(date, integer, integer) from public, anon, authenticated;
comment on function private.vacaciones_dias_ley(date, integer, integer) is
  'Días corridos según la antigüedad al 31/12 (art. 150 LCT); con menos de 6 meses, 1 cada 20 trabajados.';

-- Días laborables del ingreso (o el 1/1) al 31/12, contando los que todavía no
-- llegaron. Sin fecha de ingreso devuelve nulo.
create or replace function private.vacaciones_dias_trabajados(p_perfil uuid, p_anio integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with rango as (
    select greatest(l.fecha_ingreso, make_date(p_anio, 1, 1)) as desde, make_date(p_anio, 12, 31) as hasta
      from public.vacaciones_legajos l
     where l.perfil_id = p_perfil
  ),
  dias as (
    select r.desde + n as fecha
      from rango r, generate_series(0, r.hasta - r.desde) as n
  )
  select case when exists (select 1 from rango) then (
    select count(*)::int
      from dias d
      left join public.horario_excepciones e on e.perfil_id = p_perfil and e.fecha = d.fecha
      left join public.horario_asignaciones a
        on a.perfil_id = p_perfil and a.valid_from <= d.fecha and (a.valid_to is null or d.fecha < a.valid_to)
     where not exists (select 1 from public.feriados f where f.fecha = d.fecha)
       and case
             when e.tipo in ('libre', 'feriado') then false
             when e.tipo = 'trabaja' then true
             when a.horario_id is not null then exists (
               select 1 from public.horario_dias h
                where h.horario_id = a.horario_id and h.dia = extract(isodow from d.fecha))
             else extract(isodow from d.fecha) <= 5
           end
       and not exists (
         select 1 from public.inasistencias i
          where i.perfil_id = p_perfil and i.estado = 'no_justificada'
            and d.fecha between i.desde and i.hasta)
  ) end;
$$;
revoke execute on function private.vacaciones_dias_trabajados(uuid, integer) from public, anon, authenticated;
comment on function private.vacaciones_dias_trabajados(uuid, integer) is
  'Días trabajados de un año según feriados, excepciones, horario (o lunes a viernes) e inasistencias no justificadas.';

create or replace function private.vacaciones_saldo(p_perfil uuid, p_anio integer)
returns table (
  fecha_ingreso date, corresponden integer, trabajados integer, trabajados_a_mano boolean,
  ajustes integer, aprobados integer, pendientes integer, disponible integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with ingreso as (
    select (select l.fecha_ingreso from public.vacaciones_legajos l where l.perfil_id = p_perfil) as fecha
  ),
  uso as (
    -- ¿Le toca el "1 cada 20"? (ingresó ese año o antes y no llega a 6 meses)
    select i.fecha,
           coalesce(i.fecha < make_date(p_anio + 1, 1, 1)
                    and i.fecha + interval '6 months' > make_date(p_anio + 1, 1, 1), false) as prorrata,
           (select p.dias_trabajados from public.vacaciones_periodos p
             where p.perfil_id = p_perfil and p.anio = p_anio) as a_mano
      from ingreso i
  ),
  cuenta as (
    select u.fecha,
           case when u.prorrata then coalesce(u.a_mano, private.vacaciones_dias_trabajados(p_perfil, p_anio)) end as trabajados,
           u.prorrata and u.a_mano is not null as manual
      from uso u
  ),
  movimientos as (
    select (select coalesce(sum(a.dias), 0)::int from public.vacaciones_ajustes a
             where a.perfil_id = p_perfil and a.anio = p_anio) as ajustes,
           coalesce(sum(v.dias) filter (where v.estado = 'aprobada'), 0)::int as aprobados,
           coalesce(sum(v.dias) filter (where v.estado = 'pendiente'), 0)::int as pendientes
      from public.vacaciones_pedidos v
     where v.perfil_id = p_perfil and v.anio = p_anio
  )
  select c.fecha, l.dias, c.trabajados, c.manual, m.ajustes, m.aprobados, m.pendientes,
         l.dias + m.ajustes - m.aprobados
    from cuenta c
   cross join movimientos m
   cross join lateral (select private.vacaciones_dias_ley(c.fecha, p_anio, c.trabajados) as dias) l;
$$;
revoke execute on function private.vacaciones_saldo(uuid, integer) from public, anon, authenticated;
comment on function private.vacaciones_saldo(uuid, integer) is
  'Saldo de una persona en un año. disponible = corresponden + ajustes - aprobados; nulo sin fecha de ingreso.';

-- ---------------------------------------------------------------------
-- 4) Ayudas internas de las RPC
-- ---------------------------------------------------------------------
create or replace function private.vacaciones_candado(p_perfil uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtext('vacaciones:' || p_perfil::text));
$$;
revoke execute on function private.vacaciones_candado(uuid) from public, anon, authenticated;
comment on function private.vacaciones_candado(uuid) is
  'Ordena dos cambios simultáneos sobre las vacaciones de la misma persona (hasta el fin de la transacción).';

create or replace function private.vacaciones_controlar_activo()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
end;
$$;
revoke execute on function private.vacaciones_controlar_activo() from public, anon, authenticated;
comment on function private.vacaciones_controlar_activo() is
  'Solo un interno activo con sesión. Código: no_autorizado.';

-- Motivo opcional: recortado, nulo si queda vacío.
create or replace function private.vacaciones_motivo(p_motivo text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
begin
  if char_length(v_motivo) > 500 then
    raise exception 'motivo_largo';
  end if;
  return v_motivo;
end;
$$;
revoke execute on function private.vacaciones_motivo(text) from public, anon, authenticated;
comment on function private.vacaciones_motivo(text) is
  'Motivo recortado (nulo si no hay texto), de hasta 500 caracteres. Código: motivo_largo.';

create or replace function private.vacaciones_persona_valida(p_perfil uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles p where p.id = p_perfil and p.activo and p.tipo = 'interno');
$$;
revoke execute on function private.vacaciones_persona_valida(uuid) from public, anon, authenticated;
comment on function private.vacaciones_persona_valida(uuid) is
  'Verdadero si la persona es interna y está activa.';

create or replace function private.vacaciones_controlar_anio(p_anio integer)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_anio is null or p_anio < 2026 or p_anio > extract(year from private.hoy_ar()) + 1 then
    raise exception 'anio_invalido';
  end if;
end;
$$;
revoke execute on function private.vacaciones_controlar_anio(integer) from public, anon, authenticated;
comment on function private.vacaciones_controlar_anio(integer) is
  'Acepta años desde 2026 hasta el que viene. Código: anio_invalido.';

-- Control común de lo que un admin carga sobre otra persona.
create or replace function private.vacaciones_controlar_admin_sobre(p_perfil uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_perfil = (select auth.uid()) then
    raise exception 'no_resolves_lo_tuyo';
  end if;
  if not private.vacaciones_persona_valida(p_perfil) then
    raise exception 'persona_invalida';
  end if;
end;
$$;
revoke execute on function private.vacaciones_controlar_admin_sobre(uuid) from public, anon, authenticated;
comment on function private.vacaciones_controlar_admin_sobre(uuid) is
  'Solo un admin, nunca sobre sí mismo y sobre un interno activo. Códigos: no_autorizado, no_resolves_lo_tuyo, persona_invalida.';

-- Se llama con el candado de la persona ya tomado.
create or replace function private.vacaciones_controlar_saldo(
  p_perfil uuid, p_anio integer, p_dias integer, p_restar_pendientes boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_libre integer;
begin
  select s.disponible - case when p_restar_pendientes then s.pendientes else 0 end
    into v_libre
    from private.vacaciones_saldo(p_perfil, p_anio) s;
  if v_libre is null then
    raise exception 'sin_fecha_ingreso';
  end if;
  if p_dias > v_libre then
    raise exception 'saldo_insuficiente';
  end if;
end;
$$;
revoke execute on function private.vacaciones_controlar_saldo(uuid, integer, integer, boolean) from public, anon, authenticated;
comment on function private.vacaciones_controlar_saldo(uuid, integer, integer, boolean) is
  'Frena lo que no entra en el saldo del año. Códigos: sin_fecha_ingreso, saldo_insuficiente.';

create or replace function private.vacaciones_anotar(
  p_perfil uuid, p_pedido bigint, p_tipo text, p_detalle text default null, p_motivo text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.vacaciones_eventos (perfil_id, pedido_id, tipo, detalle, motivo, autor_id, autor_nombre)
  values (p_perfil, p_pedido, p_tipo, p_detalle, p_motivo, (select auth.uid()),
          private.inasistencia_nombre_perfil((select auth.uid())));
$$;
revoke execute on function private.vacaciones_anotar(uuid, bigint, text, text, text) from public, anon, authenticated;
comment on function private.vacaciones_anotar(uuid, bigint, text, text, text) is
  'Suma un evento al historial con quien llama como autor.';

-- Timbre con solo {tipo, id}: al dueño y al canal de admins.
create or replace function private.vacaciones_timbre(p_pedido bigint, p_perfil uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.tocar_timbre('u:' || p_perfil::text, 'vacaciones', p_pedido);
  perform private.tocar_timbre('admins', 'vacaciones', p_pedido);
end;
$$;
revoke execute on function private.vacaciones_timbre(bigint, uuid) from public, anon, authenticated;
comment on function private.vacaciones_timbre(bigint, uuid) is
  'Avisa por Realtime {tipo: vacaciones, id} a u:<dueño> y a admins. Nunca lleva texto ni fechas.';

-- ---------------------------------------------------------------------
-- 5) RPC
-- ---------------------------------------------------------------------
create or replace function public.vacaciones_resumen(p_anio integer, p_perfil uuid default null)
returns table (
  perfil_id uuid, fecha_ingreso date, corresponden integer, trabajados integer, trabajados_a_mano boolean,
  ajustes integer, aprobados integer, pendientes integer, disponible integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_perfil uuid := p_perfil;
begin
  perform private.vacaciones_controlar_activo();
  perform private.vacaciones_controlar_anio(p_anio);
  if not (select private.es_admin()) then
    v_perfil := v_uid;
  end if;

  return query
  select p.id, s.fecha_ingreso, s.corresponden, s.trabajados, s.trabajados_a_mano,
         s.ajustes, s.aprobados, s.pendientes, s.disponible
    from public.perfiles p
   cross join lateral private.vacaciones_saldo(p.id, p_anio) s
   where (v_perfil is null or p.id = v_perfil)
     and private.vacaciones_persona_valida(p.id);
end;
$$;
revoke execute on function public.vacaciones_resumen(integer, uuid) from public, anon, authenticated;
grant execute on function public.vacaciones_resumen(integer, uuid) to authenticated;
comment on function public.vacaciones_resumen(integer, uuid) is
  'Saldo por persona en un año. Un admin ve a todos los internos activos (o al que pida); un empleado, solo lo suyo. Códigos: no_autorizado, anio_invalido.';

-- p_perfil nulo o propio = pedido común (queda pendiente). Otra persona = un
-- admin carga lo ya acordado, desde el 1/10 del período en curso, aprobado.
create or replace function public.pedir_vacaciones(p_perfil uuid, p_desde date, p_hasta date, p_observaciones text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_dueno   uuid := coalesce(p_perfil, (select auth.uid()));
  v_hoy     date := private.hoy_ar();
  v_propio  boolean;
  v_piso    date;
  v_obs     text := nullif(private.limpiar_texto(p_observaciones), '');
  v_nombre  text;
  v_id      bigint;
begin
  perform private.vacaciones_controlar_activo();
  v_propio := v_dueno = v_uid;
  if not v_propio then
    if not (select private.es_admin()) then
      raise exception 'no_autorizado';
    end if;
    if not private.vacaciones_persona_valida(v_dueno) then
      raise exception 'persona_invalida';
    end if;
  end if;

  v_piso := case when v_propio then v_hoy else make_date(private.vacaciones_anio(v_hoy), 10, 1) end;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_desde < v_piso or p_hasta > v_hoy + 365 then
    raise exception 'fechas_invalidas';
  end if;
  if char_length(coalesce(v_obs, '')) > 500 then
    raise exception 'observaciones_largas';
  end if;

  perform private.vacaciones_candado(v_dueno);
  if exists (
    select 1 from public.vacaciones_pedidos v
     where v.perfil_id = v_dueno and v.estado in ('pendiente', 'aprobada')
       and v.desde <= p_hasta and v.hasta >= p_desde
  ) then
    raise exception 'fechas_superpuestas';
  end if;
  perform private.vacaciones_controlar_saldo(v_dueno, private.vacaciones_anio(p_desde), p_hasta - p_desde + 1, true);

  v_nombre := private.inasistencia_nombre_perfil(v_uid);
  insert into public.vacaciones_pedidos
    (perfil_id, anio, desde, hasta, observaciones, estado, cargado_por, cargado_por_nombre,
     resuelto_por, resuelto_por_nombre, resuelto_en)
  values
    (v_dueno, private.vacaciones_anio(p_desde), p_desde, p_hasta, v_obs,
     case when v_propio then 'pendiente' else 'aprobada' end, v_uid, v_nombre,
     case when not v_propio then v_uid end, case when not v_propio then v_nombre end,
     case when not v_propio then now() end)
  returning id into v_id;

  perform private.vacaciones_anotar(v_dueno, v_id, case when v_propio then 'pedida' else 'cargada' end);
  perform private.vacaciones_timbre(v_id, v_dueno);
  return v_id;
end;
$$;
revoke execute on function public.pedir_vacaciones(uuid, date, date, text) from public, anon, authenticated;
grant execute on function public.pedir_vacaciones(uuid, date, date, text) to authenticated;
comment on function public.pedir_vacaciones(uuid, date, date, text) is
  'Crea un pedido y devuelve su id. p_perfil nulo o propio: pendiente, desde hoy. Otra persona (solo admin): aprobado, desde el 1/10 del período en curso. Siempre hasta hoy + 365. Códigos: no_autorizado, persona_invalida, fechas_invalidas, observaciones_largas, fechas_superpuestas, sin_fecha_ingreso, saldo_insuficiente.';

create or replace function public.resolver_vacaciones(p_id bigint, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_dueno  uuid;
  v_row    public.vacaciones_pedidos%rowtype;
  v_motivo text;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_estado is null or p_estado not in ('aprobada', 'rechazada') then
    raise exception 'estado_invalido';
  end if;
  v_motivo := private.vacaciones_motivo(p_motivo);

  -- El dueño de un pedido no cambia: se busca para saber qué candado tomar.
  select v.perfil_id into v_dueno from public.vacaciones_pedidos v where v.id = p_id;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_dueno = v_uid then
    raise exception 'no_resolves_lo_tuyo';
  end if;
  perform private.vacaciones_candado(v_dueno);
  select * into v_row from public.vacaciones_pedidos v where v.id = p_id for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_row.estado <> 'pendiente' then
    raise exception 'transicion_invalida';
  end if;
  if p_estado = 'aprobada' then
    perform private.vacaciones_controlar_saldo(v_dueno, v_row.anio, v_row.dias, false);
  end if;

  update public.vacaciones_pedidos v
     set estado = p_estado,
         resuelto_por = v_uid,
         resuelto_por_nombre = private.inasistencia_nombre_perfil(v_uid),
         resuelto_en = now(),
         motivo_resolucion = v_motivo,
         actualizado_en = now()
   where v.id = p_id;
  perform private.vacaciones_anotar(v_dueno, p_id, p_estado, null, v_motivo);
  perform private.vacaciones_timbre(p_id, v_dueno);
end;
$$;
revoke execute on function public.resolver_vacaciones(bigint, text, text) from public, anon, authenticated;
grant execute on function public.resolver_vacaciones(bigint, text, text) to authenticated;
comment on function public.resolver_vacaciones(bigint, text, text) is
  'Un admin aprueba o rechaza un pedido pendiente (nunca el propio), con motivo opcional. Al aprobar vuelve a controlar el saldo. Códigos: no_autorizado, estado_invalido, motivo_largo, pedido_no_encontrado, no_resolves_lo_tuyo, transicion_invalida, sin_fecha_ingreso, saldo_insuficiente.';

create or replace function public.cancelar_vacaciones(p_id bigint, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_dueno  uuid;
  v_estado text;
  v_propio boolean;
  v_motivo text;
begin
  perform private.vacaciones_controlar_activo();
  v_motivo := private.vacaciones_motivo(p_motivo);

  select v.perfil_id into v_dueno from public.vacaciones_pedidos v where v.id = p_id;
  -- Ajeno e inexistente dan lo mismo: no se revela cuál es cuál.
  if not found or (v_dueno <> v_uid and not (select private.es_admin())) then
    raise exception 'pedido_no_encontrado';
  end if;
  v_propio := v_dueno = v_uid;
  perform private.vacaciones_candado(v_dueno);
  select v.estado into v_estado from public.vacaciones_pedidos v where v.id = p_id for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;

  -- Como dueño (también un admin sobre lo propio): solo mientras está pendiente.
  if (v_propio and v_estado <> 'pendiente') or v_estado not in ('pendiente', 'aprobada') then
    raise exception 'transicion_invalida';
  end if;
  if not v_propio and v_motivo is null then
    raise exception 'motivo_obligatorio';
  end if;

  -- El dueño no deja datos de resolución: su motivo queda en el historial.
  update public.vacaciones_pedidos v
     set estado = 'cancelada',
         resuelto_por = case when not v_propio then v_uid end,
         resuelto_por_nombre = case when not v_propio then private.inasistencia_nombre_perfil(v_uid) end,
         resuelto_en = case when not v_propio then now() end,
         motivo_resolucion = case when not v_propio then v_motivo end,
         actualizado_en = now()
   where v.id = p_id;
  perform private.vacaciones_anotar(v_dueno, p_id, 'cancelada', null, v_motivo);
  perform private.vacaciones_timbre(p_id, v_dueno);
end;
$$;
revoke execute on function public.cancelar_vacaciones(bigint, text) from public, anon, authenticated;
grant execute on function public.cancelar_vacaciones(bigint, text) to authenticated;
comment on function public.cancelar_vacaciones(bigint, text) is
  'Cancela un pedido. El dueño (también un admin sobre lo propio) solo si está pendiente; un admin sobre uno ajeno, pendiente o aprobado y con motivo. Códigos: no_autorizado, motivo_largo, pedido_no_encontrado, transicion_invalida, motivo_obligatorio.';

create or replace function public.guardar_ingreso_vacaciones(p_perfil uuid, p_fecha date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes date;
begin
  perform private.vacaciones_controlar_admin_sobre(p_perfil);
  if p_fecha is null or p_fecha < date '1950-01-01' or p_fecha > private.hoy_ar() + interval '1 year' then
    raise exception 'fecha_invalida';
  end if;

  perform private.vacaciones_candado(p_perfil);
  select l.fecha_ingreso into v_antes from public.vacaciones_legajos l where l.perfil_id = p_perfil;
  if v_antes = p_fecha then
    return;
  end if;
  insert into public.vacaciones_legajos (perfil_id, fecha_ingreso, actualizado_por)
  values (p_perfil, p_fecha, (select auth.uid()))
  on conflict (perfil_id) do update
    set fecha_ingreso = excluded.fecha_ingreso, actualizado_por = excluded.actualizado_por, actualizado_en = now();
  perform private.vacaciones_anotar(p_perfil, null, 'ingreso',
    coalesce(to_char(v_antes, 'DD/MM/YYYY'), 'sin cargar') || ' → ' || to_char(p_fecha, 'DD/MM/YYYY'));
end;
$$;
revoke execute on function public.guardar_ingreso_vacaciones(uuid, date) from public, anon, authenticated;
grant execute on function public.guardar_ingreso_vacaciones(uuid, date) to authenticated;
comment on function public.guardar_ingreso_vacaciones(uuid, date) is
  'Un admin carga o cambia la fecha de ingreso de otra persona. No toca lo ya aprobado. Códigos: no_autorizado, no_resolves_lo_tuyo, persona_invalida, fecha_invalida.';

create or replace function public.guardar_dias_trabajados_vacaciones(p_perfil uuid, p_anio integer, p_dias integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes integer;
begin
  perform private.vacaciones_controlar_admin_sobre(p_perfil);
  perform private.vacaciones_controlar_anio(p_anio);
  if p_dias < 0 or p_dias > 366 then
    raise exception 'dias_invalidos';
  end if;

  perform private.vacaciones_candado(p_perfil);
  select p.dias_trabajados into v_antes from public.vacaciones_periodos p
   where p.perfil_id = p_perfil and p.anio = p_anio;
  if v_antes is not distinct from p_dias then
    return;
  end if;
  insert into public.vacaciones_periodos (perfil_id, anio, dias_trabajados, actualizado_por)
  values (p_perfil, p_anio, p_dias, (select auth.uid()))
  on conflict (perfil_id, anio) do update
    set dias_trabajados = excluded.dias_trabajados, actualizado_por = excluded.actualizado_por, actualizado_en = now();
  perform private.vacaciones_anotar(p_perfil, null, 'dias_trabajados',
    coalesce(v_antes::text, 'cálculo') || ' → ' || coalesce(p_dias::text, 'cálculo') || ' (año ' || p_anio || ')');
end;
$$;
revoke execute on function public.guardar_dias_trabajados_vacaciones(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.guardar_dias_trabajados_vacaciones(uuid, integer, integer) to authenticated;
comment on function public.guardar_dias_trabajados_vacaciones(uuid, integer, integer) is
  'Un admin escribe los días trabajados de otra persona (nulo = volver al cálculo). Códigos: no_autorizado, no_resolves_lo_tuyo, persona_invalida, anio_invalido, dias_invalidos.';

create or replace function public.ajustar_vacaciones(p_perfil uuid, p_anio integer, p_dias integer, p_motivo text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_motivo text;
  v_id     bigint;
begin
  perform private.vacaciones_controlar_admin_sobre(p_perfil);
  perform private.vacaciones_controlar_anio(p_anio);
  if p_dias is null or p_dias = 0 or p_dias < -60 or p_dias > 60 then
    raise exception 'dias_invalidos';
  end if;
  v_motivo := private.vacaciones_motivo(p_motivo);
  if char_length(coalesce(v_motivo, '')) < 3 then
    raise exception 'motivo_obligatorio';
  end if;

  perform private.vacaciones_candado(p_perfil);
  insert into public.vacaciones_ajustes (perfil_id, anio, dias, motivo, autor_id, autor_nombre)
  values (p_perfil, p_anio, p_dias, v_motivo, v_uid, private.inasistencia_nombre_perfil(v_uid))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.ajustar_vacaciones(uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.ajustar_vacaciones(uuid, integer, integer, text) to authenticated;
comment on function public.ajustar_vacaciones(uuid, integer, integer, text) is
  'Un admin suma o resta días a un año de otra persona, con motivo; puede dejar el saldo negativo. Devuelve el id del ajuste. Códigos: no_autorizado, no_resolves_lo_tuyo, persona_invalida, anio_invalido, dias_invalidos, motivo_obligatorio, motivo_largo.';

create or replace function public.vacaciones_dias(p_desde date, p_hasta date)
returns table (perfil_id uuid, desde date, hasta date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_admin boolean;
begin
  perform private.vacaciones_controlar_activo();
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'fechas_invalidas';
  end if;
  v_admin := (select private.es_admin());

  return query
  select v.perfil_id, v.desde, v.hasta
    from public.vacaciones_pedidos v
   where v.estado = 'aprobada' and v.desde <= p_hasta and v.hasta >= p_desde
     and (v_admin or v.perfil_id = v_uid)
   order by v.desde, v.perfil_id;
end;
$$;
revoke execute on function public.vacaciones_dias(date, date) from public, anon, authenticated;
grant execute on function public.vacaciones_dias(date, date) to authenticated;
comment on function public.vacaciones_dias(date, date) is
  'Vacaciones aprobadas que tocan el rango: persona y fechas. Un admin ve todas; un empleado, las suyas. Códigos: no_autorizado, fechas_invalidas.';

-- Igual que inasistencia_suscripciones: solo para quien acaba de actuar.
create or replace function public.vacaciones_suscripciones(p_id bigint)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_dueno         uuid;
  v_destinatarios uuid[];
begin
  perform private.vacaciones_controlar_activo();

  select v.perfil_id into v_dueno
    from public.vacaciones_pedidos v
   where v.id = p_id
     and exists (
       select 1 from public.vacaciones_eventos e
        where e.pedido_id = v.id and e.autor_id = v_uid and e.creado_en > now() - interval '10 minutes');
  -- Ajeno, viejo o inexistente dan lo mismo.
  if not found then
    raise exception 'no_autorizado';
  end if;

  if v_dueno = v_uid then
    v_destinatarios := array(
      select p.id from public.perfiles p
       where p.rol = 'admin' and p.activo and p.tipo = 'interno' and p.id <> v_uid);
  elsif (select private.es_admin()) then
    v_destinatarios := array(select v_dueno where private.vacaciones_persona_valida(v_dueno));
  else
    raise exception 'no_autorizado';
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
   where s.perfil_id = any (v_destinatarios)
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.vacaciones_suscripciones(bigint) from public, anon, authenticated;
grant execute on function public.vacaciones_suscripciones(bigint) to authenticated;
comment on function public.vacaciones_suscripciones(bigint) is
  'Suscripciones push para avisar de un pedido, solo a quien acaba de actuar (10 minutos): si actuó el dueño, las de los admins activos menos él; si actuó un admin ajeno, las del dueño. Código: no_autorizado.';

-- ---------------------------------------------------------------------
-- 6) avisos_leidos: suma el prefijo vacaciones (sin perder los que ya están)
-- ---------------------------------------------------------------------
alter table public.avisos_leidos
  drop constraint if exists avisos_leidos_clave_check;
alter table public.avisos_leidos
  add constraint avisos_leidos_clave_check
  check (
    char_length(clave) between 1 and 200
    and clave !~ '[\r\n]'
    and clave ~ '^(tarea|efemeride|cumple|cumple-propio|hora-extra|inasistencia|vacaciones):'
  );
