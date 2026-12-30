-- =====================================================================
-- Novedades (17/11, plan: docs/PLAN_NOVEDADES.md)
-- Qué hace:
--   1. Comunicados oficiales: los escribe un admin (borrador), los publica
--      y los archiva. Un comunicado publicado NO se edita (lo controla un
--      trigger, así no hay forma de cambiar el texto ni desde la API).
--   2. Lecturas de comunicados: cada persona anota que leyó (o confirmó)
--      un comunicado publicado, solo a su nombre.
--   3. Efemérides de salud (día y mes, se repiten todos los años).
--   4. Cumpleaños: SOLO día y mes, nunca el año. La tabla la lee solo un
--      admin; los empleados ven nombre y fecha por la función
--      cumpleanos_proximos (no exponen nada más).
--   5. "Hoy" es siempre el día de Argentina (private.hoy_ar): la base está
--      en UTC y a las 21 h de Argentina ya es "mañana" en UTC.
--
-- Publicación: la migración solo AGREGA cosas (no toca tablas ni funciones
-- que ya existen), así que el código viejo sigue andando con la base nueva.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Funciones auxiliares de fechas (esquema private)
-- ---------------------------------------------------------------------
-- El día de hoy en Argentina. En las pruebas (PGlite) se reemplaza por una
-- fecha fija para probar fin de año y 29 de febrero.
create or replace function private.hoy_ar()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date;
$$;

-- ¿Ese día existe en ese mes? El 29/2 cuenta como válido (los cumpleaños y
-- las efemérides no tienen año).
create or replace function private.dia_mes_valido(p_dia smallint, p_mes smallint)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_mes between 1 and 12
     and p_dia between 1 and case when p_mes = 2 then 29
                                  when p_mes in (4, 6, 9, 11) then 30
                                  else 31 end;
$$;

-- La fecha de ese día y mes en un año dado. El 29/2 de un año que no es
-- bisiesto pasa al 28/2 (decisión 7 del plan).
create or replace function private.fecha_en_anio(p_dia smallint, p_mes smallint, p_anio integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select make_date(
    p_anio, p_mes,
    case when p_mes = 2 and p_dia = 29
          and not (p_anio % 4 = 0 and (p_anio % 100 <> 0 or p_anio % 400 = 0))
         then 28 else p_dia end
  );
$$;

-- La próxima vez que cae ese día y mes, contando desde p_desde (incluido).
-- Pasa bien por fin de año: el 2/1 visto desde el 28/12 es el del año que viene.
create or replace function private.proxima_fecha(p_dia smallint, p_mes smallint, p_desde date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when private.fecha_en_anio(p_dia, p_mes, extract(year from p_desde)::integer) >= p_desde
      then private.fecha_en_anio(p_dia, p_mes, extract(year from p_desde)::integer)
    else private.fecha_en_anio(p_dia, p_mes, extract(year from p_desde)::integer + 1)
  end;
$$;

-- hoy_ar y dia_mes_valido se usan en controles de las tablas (check), que
-- corren con el usuario que escribe: por eso authenticated las puede ejecutar.
-- El esquema private no está expuesto en la API.
revoke execute on function private.hoy_ar(), private.dia_mes_valido(smallint, smallint),
  private.fecha_en_anio(smallint, smallint, integer), private.proxima_fecha(smallint, smallint, date)
  from public, anon;
grant execute on function private.hoy_ar(), private.dia_mes_valido(smallint, smallint) to authenticated;
revoke execute on function private.fecha_en_anio(smallint, smallint, integer),
  private.proxima_fecha(smallint, smallint, date) from authenticated;

-- ---------------------------------------------------------------------
-- 2) Comunicados
-- ---------------------------------------------------------------------
create table public.comunicados (
  id                bigint generated always as identity primary key,
  -- Una sola línea, 3 a 120 caracteres (el trigger saca los espacios de los bordes).
  titulo            text not null check (char_length(titulo) between 3 and 120 and titulo !~ '[\r\n]'),
  -- Texto plano; los párrafos se separan con una línea en blanco.
  cuerpo            text not null check (char_length(cuerpo) between 1 and 5000 and cuerpo ~ '\S'),
  enlace            text check (enlace is null or (char_length(enlace) <= 500 and enlace ~ '^https://[^\s]+$')),
  pide_confirmacion boolean not null default false,
  estado            text not null default 'borrador' check (estado in ('borrador', 'publicado', 'archivado')),
  -- Hasta qué día (de Argentina) aparece en el recuadro "Hoy". Si queda
  -- vacío al publicar, el trigger pone hoy + 7.
  destacar_hasta    date,
  publicado_en      timestamptz,
  creado_por        uuid default auth.uid() references public.perfiles (id) on delete set null,
  -- "Foto" del nombre del autor, como en reportes: queda aunque se borre el usuario.
  autor_nombre      text,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  -- Un publicado o archivado siempre tiene fecha de publicación.
  check (estado = 'borrador' or publicado_en is not null)
);
create index comunicados_estado_idx on public.comunicados (estado, publicado_en desc);
create index comunicados_creado_por_idx on public.comunicados (creado_por);

-- Controla todo lo que no puede hacer nadie, ni un admin desde la API:
-- crear algo que no sea borrador, saltear estados, volver atrás o cambiar
-- el texto de un comunicado ya publicado.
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

create trigger al_guardar_comunicado
  before insert or update on public.comunicados
  for each row execute function private.controlar_comunicado();

alter table public.comunicados enable row level security;
revoke all on public.comunicados from anon, authenticated;
grant select, delete on public.comunicados to authenticated;
grant insert (titulo, cuerpo, enlace, pide_confirmacion, destacar_hasta) on public.comunicados to authenticated;
grant update (titulo, cuerpo, enlace, pide_confirmacion, destacar_hasta, estado) on public.comunicados to authenticated;

create policy "comunicados: activos leen los publicados; admin todos" on public.comunicados
  for select to authenticated
  using ((estado = 'publicado' and (select private.es_activo())) or (select private.es_admin()));
create policy "comunicados: solo admin crea" on public.comunicados
  for insert to authenticated
  with check ((select private.es_admin()));
create policy "comunicados: solo admin modifica" on public.comunicados
  for update to authenticated
  using ((select private.es_admin()))
  with check ((select private.es_admin()));
create policy "comunicados: solo admin borra borradores" on public.comunicados
  for delete to authenticated
  using ((select private.es_admin()) and estado = 'borrador');

-- ---------------------------------------------------------------------
-- 3) Lecturas de comunicados
-- ---------------------------------------------------------------------
create table public.comunicado_lecturas (
  comunicado_id bigint not null references public.comunicados (id) on delete cascade,
  perfil_id     uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  leido_en      timestamptz not null default now(),
  primary key (comunicado_id, perfil_id)
);
create index comunicado_lecturas_perfil_idx on public.comunicado_lecturas (perfil_id);

-- ¿El comunicado existe y está publicado? (sin depender de lo que deja leer RLS)
create or replace function private.comunicado_publicado(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.comunicados c where c.id = p_id and c.estado = 'publicado');
$$;
revoke execute on function private.comunicado_publicado(bigint) from public, anon;
grant execute on function private.comunicado_publicado(bigint) to authenticated;

alter table public.comunicado_lecturas enable row level security;
revoke all on public.comunicado_lecturas from anon, authenticated;
grant select on public.comunicado_lecturas to authenticated;
-- Solo se elige QUÉ comunicado: quién y cuándo los pone la base (default).
grant insert (comunicado_id) on public.comunicado_lecturas to authenticated;

create policy "comunicado_lecturas: las propias o admin" on public.comunicado_lecturas
  for select to authenticated
  using ((perfil_id = (select auth.uid()) and (select private.es_activo())) or (select private.es_admin()));
create policy "comunicado_lecturas: anotar la propia de un publicado" on public.comunicado_lecturas
  for insert to authenticated
  with check (
    perfil_id = (select auth.uid())
    and (select private.es_activo())
    and private.comunicado_publicado(comunicado_id)
  );
-- Sin políticas de update ni delete: una lectura no se edita ni se borra.

-- ---------------------------------------------------------------------
-- 4) Efemérides
-- ---------------------------------------------------------------------
create table public.efemerides (
  id          bigint generated always as identity primary key,
  dia         smallint not null,
  mes         smallint not null,
  titulo      text not null check (char_length(btrim(titulo)) between 3 and 120 and titulo !~ '[\r\n]'),
  descripcion text check (descripcion is null or char_length(descripcion) <= 500),
  enlace      text check (enlace is null or (char_length(enlace) <= 500 and enlace ~ '^https://[^\s]+$')),
  activa      boolean not null default true,
  creado_en   timestamptz not null default now(),
  check (private.dia_mes_valido(dia, mes))
);
create index efemerides_fecha_idx on public.efemerides (mes, dia);

alter table public.efemerides enable row level security;
revoke all on public.efemerides from anon, authenticated;
grant select, delete on public.efemerides to authenticated;
grant insert (dia, mes, titulo, descripcion, enlace, activa) on public.efemerides to authenticated;
grant update (dia, mes, titulo, descripcion, enlace, activa) on public.efemerides to authenticated;

create policy "efemerides: activos leen las activas; admin todas" on public.efemerides
  for select to authenticated
  using ((activa and (select private.es_activo())) or (select private.es_admin()));
create policy "efemerides: solo admin crea" on public.efemerides
  for insert to authenticated with check ((select private.es_admin()));
create policy "efemerides: solo admin modifica" on public.efemerides
  for update to authenticated using ((select private.es_admin())) with check ((select private.es_admin()));
create policy "efemerides: solo admin borra" on public.efemerides
  for delete to authenticated using ((select private.es_admin()));

-- ---------------------------------------------------------------------
-- 5) Cumpleaños (solo día y mes; solo admin lee la tabla)
-- ---------------------------------------------------------------------
create table public.cumpleanos (
  perfil_id   uuid primary key references public.perfiles (id) on delete cascade,
  dia         smallint not null,
  mes         smallint not null,
  cargado_por uuid default auth.uid() references public.perfiles (id) on delete set null,
  cargado_en  timestamptz not null default now(),
  check (private.dia_mes_valido(dia, mes))
);
create index cumpleanos_cargado_por_idx on public.cumpleanos (cargado_por);

-- Quién y cuándo lo cargó o cambió la fecha: lo pone la base. (Si solo
-- cambia cargado_por porque se borró a quien lo cargó, no se toca nada.)
create or replace function private.anotar_carga_cumpleanos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.dia is distinct from old.dia or new.mes is distinct from old.mes then
    new.cargado_por := (select auth.uid());
    new.cargado_en  := now();
  end if;
  return new;
end;
$$;
revoke execute on function private.anotar_carga_cumpleanos() from public, anon, authenticated;

create trigger al_guardar_cumpleanos
  before insert or update on public.cumpleanos
  for each row execute function private.anotar_carga_cumpleanos();

alter table public.cumpleanos enable row level security;
revoke all on public.cumpleanos from anon, authenticated;
grant select, delete on public.cumpleanos to authenticated;
grant insert (perfil_id, dia, mes) on public.cumpleanos to authenticated;
grant update (dia, mes) on public.cumpleanos to authenticated;

create policy "cumpleanos: solo admin lee" on public.cumpleanos
  for select to authenticated using ((select private.es_admin()));
create policy "cumpleanos: solo admin crea" on public.cumpleanos
  for insert to authenticated with check ((select private.es_admin()));
create policy "cumpleanos: solo admin modifica" on public.cumpleanos
  for update to authenticated using ((select private.es_admin())) with check ((select private.es_admin()));
create policy "cumpleanos: solo admin borra" on public.cumpleanos
  for delete to authenticated using ((select private.es_admin()));

-- Cumpleaños de hoy y de los próximos p_dias días (0 = solo hoy), solo de
-- perfiles activos. Devuelve nombre, día, mes y cuántos días faltan; nada
-- más (ni id, ni usuario, ni año). El día y el mes son los de la fecha en
-- que cae este año (un 29/2 en año no bisiesto sale como 28/2).
create or replace function public.cumpleanos_proximos(p_dias integer default 0)
returns table (nombre text, dia smallint, mes smallint, faltan integer)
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
           (x.fecha - v_hoy)::integer
      from (
        select p.nombre, private.proxima_fecha(c.dia, c.mes, v_hoy) as fecha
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
