-- =====================================================================
-- Consultas tipo chat (17/11, plan: docs/PLAN_CONSULTAS.md)
-- Qué hace:
--   1. Cada fila de "reportes" pasa a ser la CABECERA de una consulta
--      (no se renombra la tabla). Los mensajes van en una tabla nueva,
--      "reporte_mensajes". En pantalla se llama "Consultas".
--   2. Agrega a reportes: cuándo y de qué lado fue el último mensaje
--      (para ordenar y saber qué espera respuesta) y hasta cuándo leyó el
--      dueño (para "respuesta nueva").
--   3. Pasa los reportes viejos: cada mensaje viejo queda como primer
--      mensaje de su consulta. No se pierde ninguno.
--   4. Toda consulta nace con su primer mensaje (lo crea un trigger), sea
--      cual sea el camino por el que se insertó la fila.
--   5. Tres funciones nuevas (las únicas puertas de escritura):
--      abrir_consulta, enviar_mensaje_consulta y marcar_consulta_leida.
--      El navegador ya no puede insertar directo en reportes ni tocar los
--      mensajes: solo leerlos (y RLS decide cuáles).
--   6. Un usuario inactivo ya no puede leer sus reportes por la API
--      (antes la política de lectura no lo pedía).
--
-- Publicación: esta migración va ANTES que el código nuevo (decisión de
-- Agustín en Fase 0). Mientras el código viejo siga publicado, "Enviar
-- reporte" va a fallar con "No se pudo enviar" porque ya no hay permiso de
-- insertar directo: son los minutos entre los dos pasos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Columnas nuevas en reportes
-- ---------------------------------------------------------------------
alter table public.reportes
  add column ultimo_mensaje_en  timestamptz,
  add column ultimo_mensaje_de  text check (ultimo_mensaje_de in ('empleado', 'admin')),
  add column visto_por_autor_en timestamptz;

comment on column public.reportes.mensaje is
  'Primer mensaje de la consulta (resumen en las listas). La conversación completa está en reporte_mensajes.';
comment on column public.reportes.ultimo_mensaje_de is
  '''admin'' si el último mensaje lo escribió un admin que no es el dueño; si no, ''empleado''.';
comment on column public.reportes.visto_por_autor_en is
  'Hasta cuándo leyó el dueño la consulta. Lo pone marcar_consulta_leida.';

-- ---------------------------------------------------------------------
-- 2) Tabla de mensajes
-- ---------------------------------------------------------------------
create table public.reporte_mensajes (
  id             bigint generated always as identity primary key,
  reporte_id     bigint not null references public.reportes (id) on delete cascade,
  -- Si se borra el usuario, el mensaje queda (con la foto de abajo).
  autor_id       uuid references public.perfiles (id) on delete set null,
  -- "Foto" del autor al momento de escribir, como en reportes y capacitaciones.
  autor_usuario  text,
  autor_nombre   text,
  -- true = lo escribió un admin que NO es el dueño de la consulta.
  -- Con esto se decide de qué lado va cada burbuja.
  de_admin       boolean not null,
  -- Texto plano. Al menos un carácter que no sea espacio.
  texto          text not null check (char_length(texto) between 1 and 2000 and texto ~ '\S'),
  creado_en      timestamptz not null default now()
);
create index reporte_mensajes_reporte_idx on public.reporte_mensajes (reporte_id, creado_en);
-- Para el freno de abuso (mensajes por persona en la última hora) y la FK.
create index reporte_mensajes_autor_idx on public.reporte_mensajes (autor_id, creado_en);

alter table public.reporte_mensajes enable row level security;

-- Nadie escribe directo: todo entra por las funciones de abajo.
revoke all on public.reporte_mensajes from anon, authenticated;
grant select on public.reporte_mensajes to authenticated;

-- ---------------------------------------------------------------------
-- 3) Pasar los reportes viejos
-- Si un reporte es anterior a la "foto" del autor, se toma del perfil.
-- (Un mensaje viejo hecho solo de espacios no pasaría el check: se marca
-- como "(sin texto)" en vez de frenar la migración; el original queda en
-- reportes.mensaje.)
-- ---------------------------------------------------------------------
insert into public.reporte_mensajes
  (reporte_id, autor_id, autor_usuario, autor_nombre, de_admin, texto, creado_en)
select
  r.id,
  r.perfil_id,
  coalesce(r.autor_usuario, p.usuario),
  coalesce(r.autor_nombre, p.nombre),
  false,
  case when r.mensaje ~ '\S' then r.mensaje else '(sin texto)' end,
  r.creado_en
from public.reportes r
left join public.perfiles p on p.id = r.perfil_id
order by r.id;

update public.reportes
   set ultimo_mensaje_en = creado_en,
       ultimo_mensaje_de = 'empleado';

-- Desde ahora toda consulta tiene último mensaje (lo garantiza el trigger).
alter table public.reportes
  alter column ultimo_mensaje_en set not null,
  alter column ultimo_mensaje_de set not null;

-- ---------------------------------------------------------------------
-- 4) Toda consulta nace con su primer mensaje
-- ---------------------------------------------------------------------
-- Antes de insertar: los datos de "último mensaje" los pone la base.
create or replace function private.preparar_consulta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.ultimo_mensaje_en  := new.creado_en;
  new.ultimo_mensaje_de  := 'empleado';
  new.visto_por_autor_en := null;
  return new;
end;
$$;
revoke execute on function private.preparar_consulta() from public, anon, authenticated;

create trigger al_crear_reporte_preparar
  before insert on public.reportes
  for each row execute function private.preparar_consulta();

-- Después de insertar: el mensaje de la cabecera es el primer mensaje.
create or replace function private.crear_primer_mensaje()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.reporte_mensajes
    (reporte_id, autor_id, autor_usuario, autor_nombre, de_admin, texto, creado_en)
  values
    (new.id, new.perfil_id, new.autor_usuario, new.autor_nombre, false, new.mensaje, new.creado_en);
  return null;
end;
$$;
revoke execute on function private.crear_primer_mensaje() from public, anon, authenticated;

create trigger al_crear_reporte_primer_mensaje
  after insert on public.reportes
  for each row execute function private.crear_primer_mensaje();

-- ---------------------------------------------------------------------
-- 5) Permisos de reportes
-- Ya no se inserta directo (solo por abrir_consulta). Un admin sigue
-- pudiendo cambiar solo el estado; las columnas nuevas no las escribe
-- nadie desde el navegador.
-- ---------------------------------------------------------------------
revoke insert (mensaje, herramienta_id) on public.reportes from authenticated;
revoke insert on public.reportes from authenticated;
drop policy "reportes: enviar a nombre propio" on public.reportes;

-- Leer: las propias solo si estás activo (antes no lo pedía), o admin.
alter policy "reportes: leer los propios o admin" on public.reportes
  using (
    (perfil_id = (select auth.uid()) and (select private.es_activo()))
    or (select private.es_admin())
  );

-- ---------------------------------------------------------------------
-- 6) Funciones auxiliares (esquema private, no expuesto en la API)
-- ---------------------------------------------------------------------
-- ¿La consulta es de quien está logueado?
create or replace function private.es_mi_consulta(p_reporte_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.reportes r
    where r.id = p_reporte_id and r.perfil_id = (select auth.uid())
  );
$$;
revoke execute on function private.es_mi_consulta(bigint) from public, anon;
grant execute on function private.es_mi_consulta(bigint) to authenticated;

-- Saca espacios, tabulaciones y saltos de línea del principio y del final.
create or replace function private.limpiar_texto(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(coalesce(p_texto, ''), '^\s+|\s+$', '', 'g');
$$;
revoke execute on function private.limpiar_texto(text) from public, anon, authenticated;

-- Freno contra el abuso: como mucho 30 mensajes por hora por persona
-- (cuenta también el primero, el que abre la consulta).
create or replace function private.frenar_mensajes(p_uid uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.reporte_mensajes m
    where m.autor_id = p_uid and m.creado_en > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'demasiados_mensajes';
  end if;
end;
$$;
revoke execute on function private.frenar_mensajes(uuid) from public, anon, authenticated;

-- ¿Quien está logueado puede ver esta herramienta? Es la MISMA regla que la
-- política "herramientas: leer las asignadas, las generales o admin"; si
-- cambia una, hay que cambiar la otra. Hace falta copiarla porque las
-- funciones security definer no pasan por RLS.
create or replace function private.puedo_ver_herramienta(p_herramienta_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.herramientas h
    where h.id = p_herramienta_id
      and (
        (select private.es_admin())
        or (
          h.activa
          and (select private.es_activo())
          and (
            h.para_todos
            or exists (
              select 1 from public.perfil_herramientas ph
              where ph.herramienta_id = h.id and ph.perfil_id = (select auth.uid())
            )
          )
        )
      )
  );
$$;
revoke execute on function private.puedo_ver_herramienta(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 7) Quién lee los mensajes: el dueño activo de la consulta, o un admin.
-- ---------------------------------------------------------------------
create policy "reporte_mensajes: leer los de mis consultas o admin" on public.reporte_mensajes
  for select to authenticated
  using (
    (select private.es_admin())
    or ((select private.es_activo()) and private.es_mi_consulta(reporte_id))
  );

-- ---------------------------------------------------------------------
-- 8) abrir_consulta: crea la consulta y su primer mensaje, todo o nada.
-- Devuelve el número (id) de la consulta.
-- ---------------------------------------------------------------------
create or replace function public.abrir_consulta(p_herramienta_id bigint, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_texto text := private.limpiar_texto(p_texto);
  v_id    bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_texto) < 5 then
    raise exception 'texto_corto';
  end if;
  if char_length(v_texto) > 2000 then
    raise exception 'texto_largo';
  end if;
  if p_herramienta_id is not null and not private.puedo_ver_herramienta(p_herramienta_id) then
    raise exception 'herramienta_invalida';
  end if;
  perform private.frenar_mensajes(v_uid);

  -- La foto del autor la pone completar_reporte; el primer mensaje y los
  -- datos de "último mensaje", los triggers de arriba.
  insert into public.reportes (perfil_id, herramienta_id, mensaje)
  values (v_uid, p_herramienta_id, v_texto)
  returning id into v_id;

  return v_id;
end;
$$;
revoke execute on function public.abrir_consulta(bigint, text) from public, anon;
grant execute on function public.abrir_consulta(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 9) enviar_mensaje_consulta: suma un mensaje a una consulta.
-- Puede el dueño o un admin. A cualquier otro le da el mismo error que si
-- la consulta no existiera (no se revela qué números existen).
-- Reglas de estado:
--   - responde un admin (que no es el dueño) y está "abierto" → "en_curso";
--   - escribe el dueño y está "resuelto" → vuelve a "abierto";
--   - en cualquier otro caso el estado no cambia.
-- Cuándo y quién cambió el estado lo anota el trigger de siempre
-- (marcar_reporte_actualizado), igual que cuando lo cambia un admin.
-- ---------------------------------------------------------------------
create or replace function public.enviar_mensaje_consulta(p_reporte_id bigint, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_texto    text := private.limpiar_texto(p_texto);
  v_es_admin boolean;
  v_dueno    uuid;
  v_estado   text;
  v_es_dueno boolean;
  v_de_admin boolean;
  v_usuario  text;
  v_nombre   text;
  v_id       bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  v_es_admin := (select private.es_admin());

  -- "for update" bloquea la fila: si llegan dos mensajes juntos, el estado
  -- y el "último mensaje" se calculan uno después del otro.
  select r.perfil_id, r.estado into v_dueno, v_estado
  from public.reportes r
  where r.id = p_reporte_id
  for update;

  -- coalesce: si el dueño fue borrado (perfil_id vacío), la comparación da
  -- null y no false; así queda false.
  v_es_dueno := found and coalesce(v_dueno = v_uid, false);
  if not found or not (v_es_dueno or v_es_admin) then
    raise exception 'consulta_no_encontrada';
  end if;

  if char_length(v_texto) < 1 then
    raise exception 'texto_vacio';
  end if;
  if char_length(v_texto) > 2000 then
    raise exception 'texto_largo';
  end if;
  perform private.frenar_mensajes(v_uid);

  v_de_admin := v_es_admin and not v_es_dueno;

  select p.usuario, p.nombre into v_usuario, v_nombre
  from public.perfiles p where p.id = v_uid;

  insert into public.reporte_mensajes
    (reporte_id, autor_id, autor_usuario, autor_nombre, de_admin, texto)
  values
    (p_reporte_id, v_uid, v_usuario, v_nombre, v_de_admin, v_texto)
  returning id into v_id;

  update public.reportes r
     set ultimo_mensaje_en = now(),
         ultimo_mensaje_de = case when v_de_admin then 'admin' else 'empleado' end,
         estado = case
                    when v_de_admin and r.estado = 'abierto' then 'en_curso'
                    when v_es_dueno and r.estado = 'resuelto' then 'abierto'
                    else r.estado
                  end
   where r.id = p_reporte_id;

  return v_id;
end;
$$;
revoke execute on function public.enviar_mensaje_consulta(bigint, text) from public, anon;
grant execute on function public.enviar_mensaje_consulta(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 10) marcar_consulta_leida: el dueño avisa que ya leyó.
-- Si quien llama no es el dueño (o está inactivo), no hace nada y no da
-- error. No cambia el estado, así que no toca actualizado_en/por.
-- ---------------------------------------------------------------------
create or replace function public.marcar_consulta_leida(p_reporte_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.reportes
     set visto_por_autor_en = now()
   where id = p_reporte_id
     and perfil_id = (select auth.uid())
     and (select private.es_activo());
$$;
revoke execute on function public.marcar_consulta_leida(bigint) from public, anon;
grant execute on function public.marcar_consulta_leida(bigint) to authenticated;
