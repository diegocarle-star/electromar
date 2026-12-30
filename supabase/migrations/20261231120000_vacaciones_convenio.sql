-- =====================================================================
-- Vacaciones: años justos y convenio 108/75
-- (28/12/2026, spec: docs/SPEC_VACACIONES.md, D16 y D17).
-- Qué hace:
--   1. Con 5, 10 o 20 años justos al 31/12 ya vale el tramo siguiente.
--   2. vacaciones_legajos.convenio: a quien está en el 108/75 se le suma un
--      domingo por cada 7 días completos (14 pasan a 16). Nadie arranca marcado.
--   3. RPC guardar_convenio_vacaciones, y su evento en el historial.
--   4. vacaciones_saldo y vacaciones_resumen devuelven además convenio y domingos.
--
-- Publicación: va después de 20261228120000 y antes del código. Rehace dos
-- funciones porque cambian sus columnas; las que ya estaban siguen igual.
-- =====================================================================
alter table public.vacaciones_legajos add column convenio boolean not null default false;
comment on column public.vacaciones_legajos.convenio is
  'Está en el convenio 108/75 (Sanidad): se le suman los domingos. Solo lo escribe guardar_convenio_vacaciones.';
comment on table public.vacaciones_legajos is
  'Fecha de ingreso y convenio de cada persona. Solo lo escriben guardar_ingreso_vacaciones y guardar_convenio_vacaciones.';

alter table public.vacaciones_eventos drop constraint vacaciones_eventos_tipo_check;
alter table public.vacaciones_eventos add constraint vacaciones_eventos_tipo_check
  check (tipo in ('pedida', 'cargada', 'aprobada', 'rechazada', 'cancelada', 'ingreso', 'dias_trabajados', 'convenio'));
alter table public.vacaciones_eventos drop constraint vacaciones_eventos_pedido_check;
alter table public.vacaciones_eventos add constraint vacaciones_eventos_pedido_check
  check ((tipo in ('ingreso', 'dias_trabajados', 'convenio')) = (pedido_id is null));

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
    when p_ingreso + interval '20 years' <= make_date(p_anio + 1, 1, 1) then 35
    when p_ingreso + interval '10 years' <= make_date(p_anio + 1, 1, 1) then 28
    when p_ingreso + interval '5 years' <= make_date(p_anio + 1, 1, 1) then 21
    else 14
  end;
$$;
revoke execute on function private.vacaciones_dias_ley(date, integer, integer) from public, anon, authenticated;
comment on function private.vacaciones_dias_ley(date, integer, integer) is
  'Días corridos según la antigüedad al 31/12; con 5, 10 o 20 años justos ya vale el tramo siguiente. Con menos de 6 meses, 1 cada 20 trabajados.';

drop function public.vacaciones_resumen(integer, uuid);
drop function private.vacaciones_saldo(uuid, integer);

create or replace function private.vacaciones_saldo(p_perfil uuid, p_anio integer)
returns table (
  fecha_ingreso date, corresponden integer, trabajados integer, trabajados_a_mano boolean,
  ajustes integer, aprobados integer, pendientes integer, disponible integer,
  convenio boolean, domingos integer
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
  select c.fecha, l.dias + d.domingos, c.trabajados, c.manual, m.ajustes, m.aprobados, m.pendientes,
         l.dias + d.domingos + m.ajustes - m.aprobados, v.convenio, d.domingos
    from cuenta c
   cross join movimientos m
   cross join (select coalesce((select g.convenio from public.vacaciones_legajos g where g.perfil_id = p_perfil), false) as convenio) v
   cross join lateral (select private.vacaciones_dias_ley(c.fecha, p_anio, c.trabajados) as dias) l
   -- 7 días corridos tienen siempre un domingo.
   cross join lateral (select case when v.convenio then coalesce(l.dias, 0) / 7 else 0 end as domingos) d;
$$;
revoke execute on function private.vacaciones_saldo(uuid, integer) from public, anon, authenticated;
comment on function private.vacaciones_saldo(uuid, integer) is
  'Saldo de una persona en un año. corresponden ya incluye los domingos del convenio 108/75. disponible = corresponden + ajustes - aprobados; nulo sin fecha de ingreso.';

create or replace function public.vacaciones_resumen(p_anio integer, p_perfil uuid default null)
returns table (
  perfil_id uuid, fecha_ingreso date, corresponden integer, trabajados integer, trabajados_a_mano boolean,
  ajustes integer, aprobados integer, pendientes integer, disponible integer,
  convenio boolean, domingos integer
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
         s.ajustes, s.aprobados, s.pendientes, s.disponible, s.convenio, s.domingos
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

create or replace function public.guardar_convenio_vacaciones(p_perfil uuid, p_convenio boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes boolean;
begin
  perform private.vacaciones_controlar_admin_sobre(p_perfil);
  if p_convenio is null then
    raise exception 'convenio_invalido';
  end if;

  perform private.vacaciones_candado(p_perfil);
  select l.convenio into v_antes from public.vacaciones_legajos l where l.perfil_id = p_perfil;
  if v_antes is null then
    raise exception 'sin_fecha_ingreso';
  end if;
  if v_antes = p_convenio then
    return;
  end if;
  update public.vacaciones_legajos
     set convenio = p_convenio, actualizado_por = (select auth.uid()), actualizado_en = now()
   where perfil_id = p_perfil;
  perform private.vacaciones_anotar(p_perfil, null, 'convenio',
    case when v_antes then 'sí' else 'no' end || ' → ' || case when p_convenio then 'sí' else 'no' end);
end;
$$;
revoke execute on function public.guardar_convenio_vacaciones(uuid, boolean) from public, anon, authenticated;
grant execute on function public.guardar_convenio_vacaciones(uuid, boolean) to authenticated;
comment on function public.guardar_convenio_vacaciones(uuid, boolean) is
  'Un admin marca o desmarca a otra persona en el convenio 108/75. No toca lo ya aprobado. Códigos: no_autorizado, no_resolves_lo_tuyo, persona_invalida, convenio_invalido, sin_fecha_ingreso.';
