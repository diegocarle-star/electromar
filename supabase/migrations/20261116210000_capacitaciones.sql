-- =====================================================================
-- Capacitaciones (16/11, pedido de Baltazar)
-- Qué hace:
--   1. Crea las tablas de capacitaciones: el video (de YouTube), las
--      preguntas de opción múltiple, sus opciones, cuál es la correcta y
--      los intentos de cada persona.
--   2. Reglas de seguridad:
--      - Sin sesión: no se ve nada.
--      - Usuario activo: ve las capacitaciones PUBLICADAS con sus preguntas
--        y opciones, y sus propios intentos.
--      - Las respuestas correctas viven en una tabla aparte que solo leen
--        los admins: nunca viajan al navegador de un empleado.
--      - Solo un admin crea, edita, publica o borra capacitaciones.
--      - Nadie escribe intentos a mano: los anota la base al corregir.
--   3. Dos funciones que se llaman desde el portal:
--      - guardar_capacitacion: guarda la ficha y el cuestionario completo
--        en un solo paso (o se guarda todo o no se guarda nada).
--      - responder_capacitacion: corrige las respuestas en la base, anota
--        el intento con el usuario logueado y devuelve el resultado.
--   4. Agrega "Capacitaciones" al inicio, visible para todos.
-- =====================================================================

create table public.capacitaciones (
  id             bigint generated always as identity primary key,
  titulo         text not null check (char_length(titulo) between 3 and 120),
  descripcion    text not null default '' check (char_length(descripcion) <= 2000),
  -- Solo el identificador del video de YouTube (11 caracteres), no el link
  -- entero: así no se puede incrustar en la página nada que no sea YouTube.
  video_id       text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  -- false = borrador: solo la ven los admins.
  publicada      boolean not null default false,
  orden          integer not null default 100,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.capacitacion_preguntas (
  id               bigint generated always as identity primary key,
  capacitacion_id  bigint not null references public.capacitaciones (id) on delete cascade,
  enunciado        text not null check (char_length(enunciado) between 3 and 500),
  orden            integer not null
);
create index capacitacion_preguntas_capacitacion_idx on public.capacitacion_preguntas (capacitacion_id);

create table public.capacitacion_opciones (
  id           bigint generated always as identity primary key,
  pregunta_id  bigint not null references public.capacitacion_preguntas (id) on delete cascade,
  texto        text not null check (char_length(texto) between 1 and 300),
  orden        integer not null,
  unique (pregunta_id, id)
);

-- Cuál es la opción correcta de cada pregunta. Va en una tabla aparte para
-- poder cerrarla: un empleado puede leer las opciones pero no esta tabla.
-- La clave foránea doble garantiza que la opción sea de esa misma pregunta.
create table public.capacitacion_correctas (
  pregunta_id  bigint primary key references public.capacitacion_preguntas (id) on delete cascade,
  opcion_id    bigint not null,
  foreign key (pregunta_id, opcion_id)
    references public.capacitacion_opciones (pregunta_id, id) on delete cascade
);

-- Cada vez que alguien responde el cuestionario. Guarda una "foto" de quién
-- fue (igual que los reportes), así el registro queda aunque se borre el usuario.
create table public.capacitacion_intentos (
  id               bigint generated always as identity primary key,
  capacitacion_id  bigint not null references public.capacitaciones (id) on delete cascade,
  perfil_id        uuid references public.perfiles (id) on delete set null,
  autor_usuario    text,
  autor_nombre     text,
  correctas        integer not null,
  total            integer not null check (total > 0),
  creado_en        timestamptz not null default now(),
  check (correctas between 0 and total)
);
create index capacitacion_intentos_capacitacion_idx on public.capacitacion_intentos (capacitacion_id, creado_en desc);
create index capacitacion_intentos_perfil_idx on public.capacitacion_intentos (perfil_id);

-- ---------------------------------------------------------------------
-- RLS y permisos de base
-- ---------------------------------------------------------------------
alter table public.capacitaciones         enable row level security;
alter table public.capacitacion_preguntas enable row level security;
alter table public.capacitacion_opciones  enable row level security;
alter table public.capacitacion_correctas enable row level security;
alter table public.capacitacion_intentos  enable row level security;

revoke all on public.capacitaciones, public.capacitacion_preguntas, public.capacitacion_opciones,
              public.capacitacion_correctas, public.capacitacion_intentos from anon, authenticated;
grant select, insert, update, delete on public.capacitaciones, public.capacitacion_preguntas,
              public.capacitacion_opciones, public.capacitacion_correctas to authenticated;
-- Intentos: solo lectura. Los escribe responder_capacitacion.
grant select on public.capacitacion_intentos to authenticated;

-- capacitaciones
create policy "capacitaciones: leer las publicadas o admin" on public.capacitaciones
  for select to authenticated
  using ((select private.es_admin()) or (publicada and (select private.es_activo())));
create policy "capacitaciones: solo admin modifica" on public.capacitaciones
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- preguntas: se ven si se ve la capacitación
create policy "preguntas: leer las de capacitaciones publicadas o admin" on public.capacitacion_preguntas
  for select to authenticated
  using (
    (select private.es_admin())
    or (
      (select private.es_activo())
      and exists (
        select 1 from public.capacitaciones c
        where c.id = capacitacion_preguntas.capacitacion_id and c.publicada
      )
    )
  );
create policy "preguntas: solo admin modifica" on public.capacitacion_preguntas
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- opciones: se ven si se ve la pregunta
create policy "opciones: leer las de capacitaciones publicadas o admin" on public.capacitacion_opciones
  for select to authenticated
  using (
    (select private.es_admin())
    or (
      (select private.es_activo())
      and exists (
        select 1
        from public.capacitacion_preguntas p
        join public.capacitaciones c on c.id = p.capacitacion_id
        where p.id = capacitacion_opciones.pregunta_id and c.publicada
      )
    )
  );
create policy "opciones: solo admin modifica" on public.capacitacion_opciones
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- respuestas correctas: SOLO admin, también para leer
create policy "correctas: solo admin" on public.capacitacion_correctas
  for all to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

-- intentos: cada uno ve los suyos; el admin, todos
create policy "intentos: leer los propios o admin" on public.capacitacion_intentos
  for select to authenticated
  using (perfil_id = (select auth.uid()) or (select private.es_admin()));

-- ---------------------------------------------------------------------
-- guardar_capacitacion: alta o edición de la ficha + cuestionario completo.
-- "security invoker" = corre con los permisos de quien la llama, así que
-- RLS sigue mandando: si no es admin, no puede escribir nada.
-- Al estar todo dentro de una función, es una sola transacción: si algo
-- falla a mitad de camino, no queda un cuestionario a medio guardar.
--
-- p_datos: { "titulo", "descripcion", "video_id", "publicada", "orden",
--            "preguntas": [ { "enunciado", "opciones": ["..",".."], "correcta": 0 } ] }
-- "correcta" es la posición de la opción correcta (0 = la primera).
-- ---------------------------------------------------------------------
create or replace function public.guardar_capacitacion(p_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id        bigint;
  v_preguntas jsonb := coalesce(p_datos -> 'preguntas', '[]'::jsonb);
  v_pregunta  jsonb;
  v_opcion    text;
  v_pos_p     bigint;
  v_pos_o     bigint;
  v_pid       bigint;
  v_oid       bigint;
  v_cant      integer;
  v_correcta  integer;
begin
  if not (select private.es_admin()) then
    raise exception 'solo_admin';
  end if;
  if jsonb_typeof(v_preguntas) <> 'array' or jsonb_array_length(v_preguntas) > 20 then
    raise exception 'preguntas_invalidas';
  end if;

  if p_id is null then
    insert into public.capacitaciones (titulo, descripcion, video_id, publicada, orden)
    values (
      btrim(p_datos ->> 'titulo'),
      coalesce(btrim(p_datos ->> 'descripcion'), ''),
      p_datos ->> 'video_id',
      coalesce((p_datos ->> 'publicada')::boolean, false),
      coalesce((p_datos ->> 'orden')::integer, 100)
    )
    returning id into v_id;
  else
    update public.capacitaciones
       set titulo         = btrim(p_datos ->> 'titulo'),
           descripcion    = coalesce(btrim(p_datos ->> 'descripcion'), ''),
           video_id       = p_datos ->> 'video_id',
           publicada      = coalesce((p_datos ->> 'publicada')::boolean, false),
           orden          = coalesce((p_datos ->> 'orden')::integer, 100),
           actualizado_en = now()
     where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'no_existe';
    end if;
  end if;

  -- El cuestionario se reemplaza entero (borra en cascada opciones y correctas).
  -- Los intentos ya hechos no se tocan: guardan su propio puntaje.
  delete from public.capacitacion_preguntas where capacitacion_id = v_id;

  for v_pregunta, v_pos_p in
    select t.valor, t.pos from jsonb_array_elements(v_preguntas) with ordinality as t(valor, pos)
  loop
    if jsonb_typeof(v_pregunta -> 'opciones') is distinct from 'array' then
      raise exception 'opciones_invalidas';
    end if;
    v_cant     := jsonb_array_length(v_pregunta -> 'opciones');
    v_correcta := (v_pregunta ->> 'correcta')::integer;
    if v_cant < 2 or v_cant > 6 or v_correcta is null or v_correcta < 0 or v_correcta >= v_cant then
      raise exception 'opciones_invalidas';
    end if;

    insert into public.capacitacion_preguntas (capacitacion_id, enunciado, orden)
    values (v_id, btrim(v_pregunta ->> 'enunciado'), v_pos_p)
    returning id into v_pid;

    for v_opcion, v_pos_o in
      select t.valor, t.pos
      from jsonb_array_elements_text(v_pregunta -> 'opciones') with ordinality as t(valor, pos)
    loop
      insert into public.capacitacion_opciones (pregunta_id, texto, orden)
      values (v_pid, btrim(v_opcion), v_pos_o)
      returning id into v_oid;
      if v_pos_o - 1 = v_correcta then
        insert into public.capacitacion_correctas (pregunta_id, opcion_id) values (v_pid, v_oid);
      end if;
    end loop;
  end loop;

  return v_id;
end;
$$;
revoke execute on function public.guardar_capacitacion(bigint, jsonb) from public, anon;
grant execute on function public.guardar_capacitacion(bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- responder_capacitacion: corrige y anota el intento.
-- "security definer" = corre con permisos del dueño, porque necesita leer
-- las respuestas correctas y escribir el intento (dos cosas que el empleado
-- no puede hacer por su cuenta). Por eso valida todo ella misma:
--   - que haya sesión y la cuenta esté activa;
--   - que la capacitación esté publicada (o que sea un admin probándola);
--   - que estén respondidas todas las preguntas.
-- El intento se anota a nombre de auth.uid(): no se puede responder por otro.
--
-- p_respuestas: { "<id de pregunta>": <id de opción elegida>, ... }
-- Devuelve: { "correctas", "total", "detalle": [ { "pregunta", "correcta", "acerto" } ] }
-- ---------------------------------------------------------------------
create or replace function public.responder_capacitacion(p_capacitacion bigint, p_respuestas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_total     integer;
  v_correctas integer;
  v_detalle   jsonb;
  v_usuario   text;
  v_nombre    text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if not exists (
    select 1 from public.capacitaciones c
    where c.id = p_capacitacion and (c.publicada or (select private.es_admin()))
  ) then
    raise exception 'no_disponible';
  end if;
  if p_respuestas is null or jsonb_typeof(p_respuestas) <> 'object' then
    raise exception 'respuestas_invalidas';
  end if;

  -- Freno simple contra el abuso: como mucho 30 intentos por hora por persona.
  if (
    select count(*) from public.capacitacion_intentos i
    where i.perfil_id = v_uid and i.creado_en > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'demasiados_intentos';
  end if;

  select count(*) into v_total
  from public.capacitacion_preguntas p where p.capacitacion_id = p_capacitacion;
  if v_total = 0 then
    raise exception 'sin_preguntas';
  end if;
  if exists (
    select 1 from public.capacitacion_preguntas p
    where p.capacitacion_id = p_capacitacion and not (p_respuestas ? p.id::text)
  ) then
    raise exception 'faltan_respuestas';
  end if;

  select
    count(*) filter (where k.opcion_id::text = p_respuestas ->> p.id::text),
    jsonb_agg(
      jsonb_build_object(
        'pregunta', p.id,
        'correcta', k.opcion_id,
        'acerto', coalesce(k.opcion_id::text = p_respuestas ->> p.id::text, false)
      )
      order by p.orden
    )
  into v_correctas, v_detalle
  from public.capacitacion_preguntas p
  left join public.capacitacion_correctas k on k.pregunta_id = p.id
  where p.capacitacion_id = p_capacitacion;

  select pf.usuario, pf.nombre into v_usuario, v_nombre
  from public.perfiles pf where pf.id = v_uid;

  insert into public.capacitacion_intentos
    (capacitacion_id, perfil_id, autor_usuario, autor_nombre, correctas, total)
  values (p_capacitacion, v_uid, v_usuario, v_nombre, v_correctas, v_total);

  return jsonb_build_object('correctas', v_correctas, 'total', v_total, 'detalle', v_detalle);
end;
$$;
revoke execute on function public.responder_capacitacion(bigint, jsonb) from public, anon;
grant execute on function public.responder_capacitacion(bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Acceso desde el inicio: herramienta interna, visible para todos.
-- ---------------------------------------------------------------------
insert into public.herramientas
  (slug, nombre, descripcion, tipo, destino, orden, area_id, activa, para_todos) values
  ('capacitaciones', 'Capacitaciones de IA', null,
   'interna', '/capacitaciones', 890, null, true, true);
