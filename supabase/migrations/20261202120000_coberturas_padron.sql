-- =====================================================================
-- Coberturas especiales, etapa 1: padrón único y cronicidad (02/12)
-- Plan: etapa 1 del plan de Coberturas especiales ("Migración").
-- Qué hace:
--   1. Permiso nuevo perfiles.gestiona_coberturas ("Gestiona coberturas
--      especiales"). Ser admin NO alcanza: sin el permiso no se ve nada.
--      Nadie se lo da a sí mismo y cada cambio queda en permiso_eventos.
--   2. Catálogos: obras sociales, droguerías y drogas (vademécum).
--   3. Padrón: afiliados (DNI único), sus programas (reemplazan a las hojas
--      del Excel), el historial de formularios de cronicidad y la medicación
--      habitual.
--   4. Seis RPC de escritura (las únicas puertas): cob_guardar_obra_social,
--      cob_guardar_drogueria, cob_guardar_droga, cob_guardar_afiliado,
--      cob_registrar_formulario y cob_guardar_medicacion. Validan todo y
--      devuelven códigos cortos.
--   5. cob_estado_cronicidad: el estado del formulario (función pura, recibe
--      "hoy" como parámetro; no se guarda).
--
-- DATOS DE SALUD (excepción documentada en CLAUDE.md): RLS en todas las
-- tablas, lectura solo con el permiso y perfil activo, escritura solo por
-- RPC, nada en logs. Las pruebas usan siempre datos inventados.
--
-- Publicación: solo AGREGA (más la función bloquear_autoasignacion y el
-- check de permiso_eventos, que se reemplazan sumando el permiso nuevo).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Permiso "Gestiona coberturas especiales"
-- ---------------------------------------------------------------------
alter table public.perfiles
  add column gestiona_coberturas boolean not null default false;

comment on column public.perfiles.gestiona_coberturas is
  'Ve y gestiona el padrón de Coberturas especiales (datos de salud). Ser admin no alcanza. Solo lo cambia un admin, nunca a sí mismo; cada cambio queda en permiso_eventos.';

-- ¿Quien consulta tiene el permiso y está activo?
create or replace function private.gestiona_coberturas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and gestiona_coberturas and activo
  );
$$;
revoke execute on function private.gestiona_coberturas() from public, anon;
grant execute on function private.gestiona_coberturas() to authenticated;
comment on function private.gestiona_coberturas() is
  'Verdadero si quien llama está activo y tiene perfiles.gestiona_coberturas. Ser admin no alcanza.';

-- Nadie se cambia sus propios permisos: se suma gestiona_coberturas a la
-- lista (misma función que las migraciones del 19/11 y del 27/11).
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
       old.carga_recibos       is distinct from new.carga_recibos
    or old.ve_datos_salud      is distinct from new.ve_datos_salud
    or old.habilita_vencidas   is distinct from new.habilita_vencidas
    or old.gestiona_coberturas is distinct from new.gestiona_coberturas
    or old.rol                 is distinct from new.rol
    or old.debe_cambiar_clave  is distinct from new.debe_cambiar_clave
  ) then
    raise exception 'no_podes_cambiar_tus_permisos'
      using hint = 'Los permisos propios los cambia otro admin.';
  end if;
  return new;
end;
$$;
revoke execute on function private.bloquear_autoasignacion() from public, anon, authenticated;
comment on function private.bloquear_autoasignacion() is
  'Impide que alguien con sesión se cambie su propio rol, carga_recibos, ve_datos_salud, habilita_vencidas, gestiona_coberturas o debe_cambiar_clave.';

-- Registro de cambios del permiso (la tabla es de la migración de recibos).
alter table public.permiso_eventos drop constraint permiso_eventos_permiso_check;
alter table public.permiso_eventos
  add constraint permiso_eventos_permiso_check
  check (permiso in ('carga_recibos', 'habilita_vencidas', 'gestiona_coberturas'));

create or replace function private.registrar_cambio_gestiona_coberturas()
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
    'gestiona_coberturas', new.gestiona_coberturas, new.id, new.usuario, v_uid,
    (select p.usuario from public.perfiles p where p.id = v_uid)
  );
  return new;
end;
$$;
revoke execute on function private.registrar_cambio_gestiona_coberturas() from public, anon, authenticated;
comment on function private.registrar_cambio_gestiona_coberturas() is
  'Anota en permiso_eventos cada cambio de perfiles.gestiona_coberturas (a quién, quién y cuándo).';

create trigger al_cambiar_gestiona_coberturas
  before update on public.perfiles
  for each row
  when (old.gestiona_coberturas is distinct from new.gestiona_coberturas)
  execute function private.registrar_cambio_gestiona_coberturas();

-- ---------------------------------------------------------------------
-- 2) Funciones auxiliares (solo las usan las RPC de abajo)
-- ---------------------------------------------------------------------
-- Clave para comparar nombres: minúsculas, sin tildes (también en
-- mayúsculas) y con un solo espacio entre palabras. "DROGUERÍA  Uno" y
-- "drogueria uno" son el mismo nombre.
create or replace function private.cob_clave(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select private.normalizar(
    regexp_replace(translate(coalesce(p_texto, ''), 'ÁÉÍÓÚÜÑÀÈÌÒÙ', 'áéíóúüñàèìòù'), '\s+', ' ', 'g')
  );
$$;
revoke execute on function private.cob_clave(text) from public, anon, authenticated;
comment on function private.cob_clave(text) is
  'Nombre normalizado (minúsculas, sin tildes, espacios simples) para detectar repetidos en los catálogos de coberturas.';

-- CUIL/CUIT: 11 dígitos con dígito verificador (pesos 5432765432, módulo 11).
-- Si la cuenta da 10, el número no es válido (AFIP cambia el prefijo a 23).
create or replace function private.cob_cuil_valido(p_cuil text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_pesos int[] := array[5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  v_suma  int := 0;
  v_dv    int;
begin
  if p_cuil is null or p_cuil !~ '^[0-9]{11}$' then
    return false;
  end if;
  for i in 1..10 loop
    v_suma := v_suma + substr(p_cuil, i, 1)::int * v_pesos[i];
  end loop;
  v_dv := 11 - (v_suma % 11);
  if v_dv = 11 then
    v_dv := 0;
  end if;
  return v_dv <> 10 and v_dv = substr(p_cuil, 11, 1)::int;
end;
$$;
revoke execute on function private.cob_cuil_valido(text) from public, anon, authenticated;
comment on function private.cob_cuil_valido(text) is
  'Verdadero si el CUIL tiene 11 dígitos y el dígito verificador correcto. Espejo de esCuilValido (src/lib/coberturas/validar.ts).';

-- El objeto de datos de una RPC: tiene que ser un objeto JSON y no traer
-- claves que no conocemos.
create or replace function private.cob_revisar_claves(p_datos jsonb, p_permitidas text[])
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_datos) k where k <> all (p_permitidas)) then
    raise exception 'datos_invalidos';
  end if;
end;
$$;
revoke execute on function private.cob_revisar_claves(jsonb, text[]) from public, anon, authenticated;
comment on function private.cob_revisar_claves(jsonb, text[]) is
  'Lanza datos_invalidos si los datos no son un objeto JSON o traen claves desconocidas.';

-- Un texto opcional del objeto de datos, limpio (sin espacios en las
-- puntas). Ausente, null o vacío = null. Si no es texto: datos_invalidos.
-- Si pasa el largo o (en una línea) tiene saltos: el código p_error.
create or replace function private.cob_texto(p_datos jsonb, p_clave text, p_max int, p_error text, p_una_linea boolean default true)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text;
begin
  if coalesce(jsonb_typeof(p_datos -> p_clave), 'null') = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_datos -> p_clave) <> 'string' then
    raise exception 'datos_invalidos';
  end if;
  v := nullif(private.limpiar_texto(p_datos ->> p_clave), '');
  if v is not null and (char_length(v) > p_max or (p_una_linea and v ~ '[\r\n]')) then
    raise exception '%', p_error;
  end if;
  return v;
end;
$$;
revoke execute on function private.cob_texto(jsonb, text, int, text, boolean) from public, anon, authenticated;
comment on function private.cob_texto(jsonb, text, int, text, boolean) is
  'Lee un texto opcional de los datos de una RPC de coberturas, limpio y con su largo máximo.';

-- Un verdadero/falso del objeto de datos. Ausente o null = p_defecto.
create or replace function private.cob_booleano(p_datos jsonb, p_clave text, p_defecto boolean)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if coalesce(jsonb_typeof(p_datos -> p_clave), 'null') = 'null' then
    return p_defecto;
  end if;
  if jsonb_typeof(p_datos -> p_clave) <> 'boolean' then
    raise exception 'datos_invalidos';
  end if;
  return (p_datos ->> p_clave)::boolean;
end;
$$;
revoke execute on function private.cob_booleano(jsonb, text, boolean) from public, anon, authenticated;
comment on function private.cob_booleano(jsonb, text, boolean) is
  'Lee un verdadero/falso de los datos de una RPC de coberturas (ausente o null = el valor por defecto).';

-- Un número opcional del objeto de datos. Ausente o null = null. Si no es
-- un número JSON: el código p_error.
create or replace function private.cob_numero(p_datos jsonb, p_clave text, p_error text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if coalesce(jsonb_typeof(p_datos -> p_clave), 'null') = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_datos -> p_clave) <> 'number' then
    raise exception '%', p_error;
  end if;
  return (p_datos ->> p_clave)::numeric;
end;
$$;
revoke execute on function private.cob_numero(jsonb, text, text) from public, anon, authenticated;
comment on function private.cob_numero(jsonb, text, text) is
  'Lee un número opcional de los datos de una RPC de coberturas.';

-- ---------------------------------------------------------------------
-- 3) Catálogos
-- ---------------------------------------------------------------------
create table public.cob_obras_sociales (
  id             bigint generated always as identity primary key,
  nombre         text not null check (char_length(nombre) between 2 and 80 and nombre !~ '[\r\n]'),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create unique index cob_obras_sociales_nombre_idx on public.cob_obras_sociales (private.cob_clave(nombre));
comment on table public.cob_obras_sociales is
  'Coberturas especiales: catálogo de obras sociales (OSFOT, OSYC, ...). Nombre único sin importar mayúsculas ni tildes. Se escribe solo con cob_guardar_obra_social.';

create table public.cob_droguerias (
  id             bigint generated always as identity primary key,
  nombre         text not null check (char_length(nombre) between 2 and 80 and nombre !~ '[\r\n]'),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create unique index cob_droguerias_nombre_idx on public.cob_droguerias (private.cob_clave(nombre));
comment on table public.cob_droguerias is
  'Coberturas especiales: catálogo de droguerías a las que se pide cotización. Se escribe solo con cob_guardar_drogueria.';

create table public.cob_drogas (
  id                      bigint generated always as identity primary key,
  nombre                  text not null check (char_length(nombre) between 2 and 120 and nombre !~ '[\r\n]'),
  presentacion            text check (presentacion is null or (char_length(presentacion) between 1 and 120 and presentacion !~ '[\r\n]')),
  -- ¿Se recupera por el SUR? 'condicional' = depende del caso.
  recupero_sur            text not null default 'no' check (recupero_sur in ('si', 'no', 'condicional')),
  permite_alternativo     boolean not null default true,
  precio_guia             numeric(12, 2) check (precio_guia is null or precio_guia > 0),
  precio_mis_validaciones numeric(12, 2) check (precio_mis_validaciones is null or precio_mis_validaciones > 0),
  activo                  boolean not null default true,
  creado_en               timestamptz not null default now(),
  actualizado_en          timestamptz not null default now()
);
create unique index cob_drogas_nombre_idx
  on public.cob_drogas (private.cob_clave(nombre), private.cob_clave(presentacion));
comment on table public.cob_drogas is
  'Coberturas especiales: vademécum (droga + presentación, única), con recupero SUR y precios de referencia. Se escribe solo con cob_guardar_droga.';

-- ---------------------------------------------------------------------
-- 4) Padrón
-- ---------------------------------------------------------------------
create table public.cob_afiliados (
  id                  bigint generated always as identity primary key,
  -- La clave del padrón: 7 u 8 dígitos, sin puntos ni 0 adelante.
  dni                 text not null unique check (dni ~ '^[1-9][0-9]{6,7}$'),
  cuil                text check (cuil is null or cuil ~ '^[0-9]{11}$'),
  cuil_titular        text check (cuil_titular is null or cuil_titular ~ '^[0-9]{11}$'),
  apellido_nombre     text not null check (char_length(apellido_nombre) between 2 and 120 and apellido_nombre !~ '[\r\n]'),
  -- Pacientes con código (HIV): en las listas se muestra el código, nunca el nombre.
  es_confidencial     boolean not null default false,
  codigo_confidencial text check (codigo_confidencial is null or codigo_confidencial ~ '^[A-Z0-9-]{2,20}$'),
  condicion           text check (condicion is null or condicion in ('titular', 'adherente')),
  obra_social_id      bigint references public.cob_obras_sociales (id) on delete restrict,
  plan                text check (plan is null or char_length(plan) between 1 and 60),
  provincia           text check (provincia is null or char_length(provincia) between 1 and 60),
  localidad           text check (localidad is null or char_length(localidad) between 1 and 80),
  circuito            text not null default 'estandar' check (circuito in ('estandar', 'richardet', 'osyc_ec', 'bienestar')),
  lugar_retiro        text check (lugar_retiro is null or char_length(lugar_retiro) between 1 and 120),
  activo              boolean not null default true,
  notas               text check (notas is null or char_length(notas) between 1 and 1000),
  -- "SI" en el Excel pero sin fecha: estado "sin_dato" (hay que completarlo).
  -- Se apaga sola al registrar un formulario con fecha.
  formulario_sin_fecha boolean not null default false,
  -- "on delete restrict" (como en tareas): a quien cargó datos no se lo
  -- borra, se lo desactiva.
  creado_por          uuid references public.perfiles (id) on delete restrict,
  creado_en           timestamptz not null default now(),
  actualizado_por     uuid references public.perfiles (id) on delete restrict,
  actualizado_en      timestamptz not null default now(),
  check (es_confidencial = (codigo_confidencial is not null))
);
create index cob_afiliados_obra_social_idx on public.cob_afiliados (obra_social_id);
create index cob_afiliados_creado_por_idx on public.cob_afiliados (creado_por);
create index cob_afiliados_actualizado_por_idx on public.cob_afiliados (actualizado_por);
comment on table public.cob_afiliados is
  'Coberturas especiales: padrón único de afiliados (DATOS DE SALUD). DNI único; CUIL opcional con dígito verificador y del mismo DNI. formulario_sin_fecha = el Excel decía "SI" sin fecha (estado sin_dato). Lo ve solo quien tiene gestiona_coberturas; se escribe solo con cob_guardar_afiliado.';

create table public.cob_afiliado_programas (
  id          bigint generated always as identity primary key,
  afiliado_id bigint not null references public.cob_afiliados (id) on delete restrict,
  programa    text not null check (programa in (
                'diabetes', 'anticonceptivos', 'discapacidad', 'hiv', 'oncologia', 'otras', 'cobertura_70_40')),
  diagnostico text check (diagnostico is null or (char_length(diagnostico) between 1 and 200 and diagnostico !~ '[\r\n]')),
  -- Solo para la cobertura 70/40 (el porcentaje que cubre).
  porcentaje  smallint check (porcentaje is null or porcentaje between 1 and 100),
  creado_en   timestamptz not null default now(),
  unique (afiliado_id, programa),
  check (porcentaje is null or programa = 'cobertura_70_40')
);
comment on table public.cob_afiliado_programas is
  'Coberturas especiales: programas de cada afiliado (reemplazan a las hojas del Excel). Uno por programa; cob_guardar_afiliado los reemplaza todos juntos.';

create table public.cob_formularios_cronicidad (
  id                 bigint generated always as identity primary key,
  afiliado_id        bigint not null references public.cob_afiliados (id) on delete restrict,
  fecha              date not null check (fecha >= date '2000-01-01'),
  cargado_por        uuid references public.perfiles (id) on delete restrict,
  cargado_por_nombre text,
  cargado_en         timestamptz not null default now()
);
create index cob_formularios_afiliado_idx on public.cob_formularios_cronicidad (afiliado_id, fecha desc, id desc);
create index cob_formularios_cargado_por_idx on public.cob_formularios_cronicidad (cargado_por);
comment on table public.cob_formularios_cronicidad is
  'Coberturas especiales: historial de formularios de cronicidad (solo se agregan filas). El VIGENTE es el de fecha más alta (si hay dos con la misma fecha, el de mayor id): cargar uno con fecha anterior no cambia el vigente (vista cob_formulario_vigente). Vence a los 6 meses (cob_estado_cronicidad). Se escribe solo con cob_registrar_formulario.';

-- Un formulario cargado no se edita ni se borra. Frena también al panel.
create or replace function private.cob_formulario_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.cob_formulario_inmutable() from public, anon, authenticated;
comment on function private.cob_formulario_inmutable() is
  'Impide editar, borrar o vaciar el historial de formularios de cronicidad.';

create trigger cob_formularios_no_se_editan
  before update or delete on public.cob_formularios_cronicidad
  for each row execute function private.cob_formulario_inmutable();
create trigger cob_formularios_no_se_vacian
  before truncate on public.cob_formularios_cronicidad
  for each statement execute function private.cob_formulario_inmutable();

create table public.cob_medicacion_habitual (
  id               bigint generated always as identity primary key,
  afiliado_id      bigint not null references public.cob_afiliados (id) on delete restrict,
  -- Opcional: si la droga está en el vademécum, queda vinculada.
  droga_id         bigint references public.cob_drogas (id) on delete restrict,
  descripcion      text not null check (char_length(descripcion) between 2 and 200 and descripcion !~ '[\r\n]'),
  cantidad_mensual numeric(6, 2) check (cantidad_mensual is null or (cantidad_mensual > 0 and cantidad_mensual <= 1000)),
  creado_por       uuid references public.perfiles (id) on delete restrict,
  creado_en        timestamptz not null default now(),
  actualizado_por  uuid references public.perfiles (id) on delete restrict,
  actualizado_en   timestamptz not null default now()
);
create index cob_medicacion_afiliado_idx on public.cob_medicacion_habitual (afiliado_id);
create index cob_medicacion_droga_idx on public.cob_medicacion_habitual (droga_id);
create index cob_medicacion_creado_por_idx on public.cob_medicacion_habitual (creado_por);
create index cob_medicacion_actualizado_por_idx on public.cob_medicacion_habitual (actualizado_por);
comment on table public.cob_medicacion_habitual is
  'Coberturas especiales: medicación habitual de cada afiliado (una línea por droga). La baja borra la línea. Se escribe solo con cob_guardar_medicacion.';

-- El formulario vigente de cada afiliado: el de fecha más alta, y a igual
-- fecha el de mayor id. Cargar uno con fecha anterior no cambia el vigente.
-- security_invoker: la vista respeta la RLS de quien consulta.
create view public.cob_formulario_vigente
  with (security_invoker = true)
as
  select distinct on (f.afiliado_id)
         f.afiliado_id, f.id, f.fecha, f.cargado_por_nombre, f.cargado_en
    from public.cob_formularios_cronicidad f
   order by f.afiliado_id, f.fecha desc, f.id desc;
comment on view public.cob_formulario_vigente is
  'Coberturas especiales: el formulario de cronicidad vigente de cada afiliado = el de fecha más alta (desempate: mayor id). Solo lo ve quien gestiona coberturas (RLS de la tabla de formularios).';

-- ---------------------------------------------------------------------
-- 5) Seguridad: lectura solo con el permiso; nadie escribe directo
-- ---------------------------------------------------------------------
alter table public.cob_obras_sociales enable row level security;
alter table public.cob_droguerias enable row level security;
alter table public.cob_drogas enable row level security;
alter table public.cob_afiliados enable row level security;
alter table public.cob_afiliado_programas enable row level security;
alter table public.cob_formularios_cronicidad enable row level security;
alter table public.cob_medicacion_habitual enable row level security;

revoke all on public.cob_obras_sociales, public.cob_droguerias, public.cob_drogas, public.cob_afiliados,
              public.cob_afiliado_programas, public.cob_formularios_cronicidad, public.cob_medicacion_habitual
  from anon, authenticated;
grant select on public.cob_obras_sociales, public.cob_droguerias, public.cob_drogas, public.cob_afiliados,
                public.cob_afiliado_programas, public.cob_formularios_cronicidad, public.cob_medicacion_habitual
  to authenticated;
revoke all on public.cob_formulario_vigente from anon, authenticated;
grant select on public.cob_formulario_vigente to authenticated;

-- Ser admin NO alcanza: solo el permiso (y estar activo).
create policy "cob_obras_sociales: quien gestiona coberturas" on public.cob_obras_sociales
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_droguerias: quien gestiona coberturas" on public.cob_droguerias
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_drogas: quien gestiona coberturas" on public.cob_drogas
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_afiliados: quien gestiona coberturas" on public.cob_afiliados
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_afiliado_programas: quien gestiona coberturas" on public.cob_afiliado_programas
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_formularios_cronicidad: quien gestiona coberturas" on public.cob_formularios_cronicidad
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_medicacion_habitual: quien gestiona coberturas" on public.cob_medicacion_habitual
  for select to authenticated using ((select private.gestiona_coberturas()));
-- Sin políticas de insert, update ni delete: se escribe solo con las RPC.

-- ---------------------------------------------------------------------
-- 6) Estado de cronicidad (función pura: "hoy" es un parámetro)
-- ---------------------------------------------------------------------
create or replace function public.cob_estado_cronicidad(p_fecha date, p_hoy date, p_sin_fecha boolean default false)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_hoy is null then null
    when p_fecha is null then case when coalesce(p_sin_fecha, false) then 'sin_dato' else 'sin_formulario' end
    when (p_fecha + interval '6 months')::date < p_hoy then 'vencido'
    when (p_fecha + interval '6 months')::date - p_hoy <= 30 then 'por_vencer'
    else 'vigente'
  end;
$$;
revoke execute on function public.cob_estado_cronicidad(date, date, boolean) from public, anon, authenticated;
grant execute on function public.cob_estado_cronicidad(date, date, boolean) to authenticated;
comment on function public.cob_estado_cronicidad(date, date, boolean) is
  'Estado del formulario de cronicidad vigente. Vence = fecha + 6 meses (31/08 -> 28/02 o 29/02). vencido: hoy es posterior al vencimiento; por_vencer: faltan 30 días o menos (el día del vencimiento todavía es por_vencer); vigente: más de 30. Sin fecha: sin_dato si p_sin_fecha (el Excel decía "SI" sin fecha, cob_afiliados.formulario_sin_fecha), si no sin_formulario. Pura: no lee el reloj. Espejo de estadoCronicidad (src/lib/coberturas/cronicidad.ts).';

-- ---------------------------------------------------------------------
-- 7) RPC de los catálogos
-- ---------------------------------------------------------------------
create or replace function public.cob_guardar_obra_social(p_id bigint, p_nombre text, p_activo boolean)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := private.limpiar_texto(p_nombre);
  v_id     bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_nombre) < 2 or char_length(v_nombre) > 80 or v_nombre ~ '[\r\n]' then
    raise exception 'nombre_invalido';
  end if;
  if p_activo is null then
    raise exception 'datos_invalidos';
  end if;
  if p_id is not null and not exists (select 1 from public.cob_obras_sociales o where o.id = p_id) then
    raise exception 'obra_social_no_encontrada';
  end if;
  if exists (select 1 from public.cob_obras_sociales o
              where private.cob_clave(o.nombre) = private.cob_clave(v_nombre) and o.id is distinct from p_id) then
    raise exception 'nombre_repetido';
  end if;

  begin
    if p_id is null then
      insert into public.cob_obras_sociales (nombre, activo) values (v_nombre, p_activo) returning id into v_id;
    else
      update public.cob_obras_sociales o
         set nombre = v_nombre, activo = p_activo, actualizado_en = now()
       where o.id = p_id
      returning o.id into v_id;
    end if;
  exception when unique_violation then
    raise exception 'nombre_repetido';
  end;
  return v_id;
end;
$$;
revoke execute on function public.cob_guardar_obra_social(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.cob_guardar_obra_social(bigint, text, boolean) to authenticated;
comment on function public.cob_guardar_obra_social(bigint, text, boolean) is
  'Alta (p_id null) o edición de una obra social. Solo con gestiona_coberturas. Códigos: no_autorizado, nombre_invalido, datos_invalidos, obra_social_no_encontrada, nombre_repetido.';

create or replace function public.cob_guardar_drogueria(p_id bigint, p_nombre text, p_activo boolean)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := private.limpiar_texto(p_nombre);
  v_id     bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_nombre) < 2 or char_length(v_nombre) > 80 or v_nombre ~ '[\r\n]' then
    raise exception 'nombre_invalido';
  end if;
  if p_activo is null then
    raise exception 'datos_invalidos';
  end if;
  if p_id is not null and not exists (select 1 from public.cob_droguerias d where d.id = p_id) then
    raise exception 'drogueria_no_encontrada';
  end if;
  if exists (select 1 from public.cob_droguerias d
              where private.cob_clave(d.nombre) = private.cob_clave(v_nombre) and d.id is distinct from p_id) then
    raise exception 'nombre_repetido';
  end if;

  begin
    if p_id is null then
      insert into public.cob_droguerias (nombre, activo) values (v_nombre, p_activo) returning id into v_id;
    else
      update public.cob_droguerias d
         set nombre = v_nombre, activo = p_activo, actualizado_en = now()
       where d.id = p_id
      returning d.id into v_id;
    end if;
  exception when unique_violation then
    raise exception 'nombre_repetido';
  end;
  return v_id;
end;
$$;
revoke execute on function public.cob_guardar_drogueria(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.cob_guardar_drogueria(bigint, text, boolean) to authenticated;
comment on function public.cob_guardar_drogueria(bigint, text, boolean) is
  'Alta (p_id null) o edición de una droguería. Solo con gestiona_coberturas. Códigos: no_autorizado, nombre_invalido, datos_invalidos, drogueria_no_encontrada, nombre_repetido.';

-- Precio de referencia: opcional, mayor a 0 y que entre en numeric(12, 2).
create or replace function private.cob_precio(p_datos jsonb, p_clave text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- Primero se redondea y después se controla: 0,004 no pasa como 0,00.
  v numeric := round(private.cob_numero(p_datos, p_clave, 'precio_invalido'), 2);
begin
  if v is not null and (v <= 0 or v >= 10000000000) then
    raise exception 'precio_invalido';
  end if;
  return v;
end;
$$;
revoke execute on function private.cob_precio(jsonb, text) from public, anon, authenticated;
comment on function private.cob_precio(jsonb, text) is
  'Lee un precio opcional (mayor a 0, hasta 9.999.999.999,99) de los datos de cob_guardar_droga.';

-- p_datos: {nombre, presentacion, recupero_sur, permite_alternativo,
-- precio_guia, precio_mis_validaciones, activo}.
create or replace function public.cob_guardar_droga(p_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre       text;
  v_presentacion text;
  v_sur          text;
  v_alternativo  boolean;
  v_guia         numeric;
  v_mis          numeric;
  v_activo       boolean;
  v_id           bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'nombre', 'presentacion', 'recupero_sur', 'permite_alternativo', 'precio_guia', 'precio_mis_validaciones', 'activo']);

  v_nombre := private.cob_texto(p_datos, 'nombre', 120, 'nombre_invalido');
  if v_nombre is null or char_length(v_nombre) < 2 then
    raise exception 'nombre_invalido';
  end if;
  v_presentacion := private.cob_texto(p_datos, 'presentacion', 120, 'presentacion_invalida');
  v_sur := private.cob_texto(p_datos, 'recupero_sur', 20, 'recupero_sur_invalido');
  if v_sur is null or v_sur not in ('si', 'no', 'condicional') then
    raise exception 'recupero_sur_invalido';
  end if;
  v_alternativo := private.cob_booleano(p_datos, 'permite_alternativo', true);
  v_guia := private.cob_precio(p_datos, 'precio_guia');
  v_mis := private.cob_precio(p_datos, 'precio_mis_validaciones');
  v_activo := private.cob_booleano(p_datos, 'activo', true);

  if p_id is not null and not exists (select 1 from public.cob_drogas d where d.id = p_id) then
    raise exception 'droga_no_encontrada';
  end if;
  if exists (select 1 from public.cob_drogas d
              where private.cob_clave(d.nombre) = private.cob_clave(v_nombre)
                and private.cob_clave(d.presentacion) = private.cob_clave(v_presentacion)
                and d.id is distinct from p_id) then
    raise exception 'droga_repetida';
  end if;

  begin
    if p_id is null then
      insert into public.cob_drogas (nombre, presentacion, recupero_sur, permite_alternativo, precio_guia, precio_mis_validaciones, activo)
      values (v_nombre, v_presentacion, v_sur, v_alternativo, v_guia, v_mis, v_activo)
      returning id into v_id;
    else
      update public.cob_drogas d
         set nombre = v_nombre, presentacion = v_presentacion, recupero_sur = v_sur,
             permite_alternativo = v_alternativo, precio_guia = v_guia,
             precio_mis_validaciones = v_mis, activo = v_activo, actualizado_en = now()
       where d.id = p_id
      returning d.id into v_id;
    end if;
  exception when unique_violation then
    raise exception 'droga_repetida';
  end;
  return v_id;
end;
$$;
revoke execute on function public.cob_guardar_droga(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_guardar_droga(bigint, jsonb) to authenticated;
comment on function public.cob_guardar_droga(bigint, jsonb) is
  'Alta (p_id null) o edición de una droga del vademécum. Solo con gestiona_coberturas. Códigos: no_autorizado, datos_invalidos, nombre_invalido, presentacion_invalida, recupero_sur_invalido, precio_invalido, droga_no_encontrada, droga_repetida.';

-- ---------------------------------------------------------------------
-- 8) RPC del padrón
-- ---------------------------------------------------------------------
-- p_datos: {dni, cuil, cuil_titular, apellido_nombre, es_confidencial,
-- codigo_confidencial, condicion, obra_social_id, plan, provincia,
-- localidad, circuito, lugar_retiro, activo, notas, formulario_sin_fecha,
-- programas: [{programa, diagnostico, porcentaje}]}.
-- Los programas se reemplazan todos juntos. activo y formulario_sin_fecha:
-- si no vienen, en el alta van por defecto (sí y no) y en la edición se
-- conservan.
create or replace function public.cob_guardar_afiliado(p_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_dni        text;
  v_cuil       text;
  v_cuil_tit   text;
  v_nombre     text;
  v_conf       boolean;
  v_codigo     text;
  v_condicion  text;
  v_os_num     numeric;
  v_os         bigint;
  v_circuito   text;
  v_sin_fecha  boolean;
  v_activo     boolean;
  v_programa   jsonb;
  v_prog       text;
  v_porc       numeric;
  v_programas  text[] := '{}';
  v_diags      text[] := '{}';
  v_porcs      smallint[] := '{}';
  v_id         bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'dni', 'cuil', 'cuil_titular', 'apellido_nombre', 'es_confidencial', 'codigo_confidencial', 'condicion',
    'obra_social_id', 'plan', 'provincia', 'localidad', 'circuito', 'lugar_retiro', 'activo', 'notas',
    'formulario_sin_fecha', 'programas']);

  v_dni := private.cob_texto(p_datos, 'dni', 20, 'dni_invalido');
  if v_dni is null or v_dni !~ '^[1-9][0-9]{6,7}$' then
    raise exception 'dni_invalido';
  end if;
  v_cuil := private.cob_texto(p_datos, 'cuil', 20, 'cuil_invalido');
  if v_cuil is not null and not private.cob_cuil_valido(v_cuil) then
    raise exception 'cuil_invalido';
  end if;
  -- El CUIL tiene que ser del mismo DNI (dígitos 3 a 10).
  if v_cuil is not null and substr(v_cuil, 3, 8) <> lpad(v_dni, 8, '0') then
    raise exception 'cuil_no_coincide';
  end if;
  v_cuil_tit := private.cob_texto(p_datos, 'cuil_titular', 20, 'cuil_titular_invalido');
  if v_cuil_tit is not null and not private.cob_cuil_valido(v_cuil_tit) then
    raise exception 'cuil_titular_invalido';
  end if;
  v_nombre := private.cob_texto(p_datos, 'apellido_nombre', 120, 'nombre_afiliado_invalido');
  if v_nombre is null or char_length(v_nombre) < 2 then
    raise exception 'nombre_afiliado_invalido';
  end if;
  v_conf := private.cob_booleano(p_datos, 'es_confidencial', false);
  v_codigo := upper(private.cob_texto(p_datos, 'codigo_confidencial', 20, 'codigo_invalido'));
  if (v_conf and (v_codigo is null or v_codigo !~ '^[A-Z0-9-]{2,20}$')) or (not v_conf and v_codigo is not null) then
    raise exception 'codigo_invalido';
  end if;
  v_condicion := private.cob_texto(p_datos, 'condicion', 20, 'condicion_invalida');
  if v_condicion is not null and v_condicion not in ('titular', 'adherente') then
    raise exception 'condicion_invalida';
  end if;
  v_os_num := private.cob_numero(p_datos, 'obra_social_id', 'datos_invalidos');
  if v_os_num is not null then
    if v_os_num <> trunc(v_os_num) or v_os_num < 1 or v_os_num > 9000000000000000000 then
      raise exception 'obra_social_no_encontrada';
    end if;
    v_os := v_os_num::bigint;
    if not exists (select 1 from public.cob_obras_sociales o where o.id = v_os) then
      raise exception 'obra_social_no_encontrada';
    end if;
  end if;
  v_circuito := private.cob_texto(p_datos, 'circuito', 20, 'circuito_invalido');
  if v_circuito is null or v_circuito not in ('estandar', 'richardet', 'osyc_ec', 'bienestar') then
    raise exception 'circuito_invalido';
  end if;
  -- Si no vienen, en el alta van por defecto y en la edición se conservan.
  v_sin_fecha := private.cob_booleano(p_datos, 'formulario_sin_fecha', null);
  v_activo := private.cob_booleano(p_datos, 'activo', null);

  -- Programas: una lista (puede estar vacía), sin repetidos.
  if jsonb_typeof(p_datos -> 'programas') is distinct from 'array' or jsonb_array_length(p_datos -> 'programas') > 20 then
    raise exception 'datos_invalidos';
  end if;
  for v_programa in select x from jsonb_array_elements(p_datos -> 'programas') x loop
    perform private.cob_revisar_claves(v_programa, array['programa', 'diagnostico', 'porcentaje']);
    v_prog := private.cob_texto(v_programa, 'programa', 30, 'programa_invalido');
    if v_prog is null or v_prog not in ('diabetes', 'anticonceptivos', 'discapacidad', 'hiv', 'oncologia', 'otras', 'cobertura_70_40') then
      raise exception 'programa_invalido';
    end if;
    if v_prog = any (v_programas) then
      raise exception 'programa_repetido';
    end if;
    v_porc := private.cob_numero(v_programa, 'porcentaje', 'porcentaje_invalido');
    if v_porc is not null and (v_prog <> 'cobertura_70_40' or v_porc <> trunc(v_porc) or v_porc < 1 or v_porc > 100) then
      raise exception 'porcentaje_invalido';
    end if;
    v_programas := v_programas || v_prog;
    v_diags := v_diags || private.cob_texto(v_programa, 'diagnostico', 200, 'diagnostico_invalido');
    v_porcs := v_porcs || v_porc::smallint;
  end loop;

  if p_id is not null then
    perform 1 from public.cob_afiliados a where a.id = p_id for update;
    if not found then
      raise exception 'afiliado_no_encontrado';
    end if;
  end if;
  if exists (select 1 from public.cob_afiliados a where a.dni = v_dni and a.id is distinct from p_id) then
    raise exception 'dni_repetido';
  end if;

  begin
    if p_id is null then
      insert into public.cob_afiliados (
        dni, cuil, cuil_titular, apellido_nombre, es_confidencial, codigo_confidencial, condicion, obra_social_id,
        plan, provincia, localidad, circuito, lugar_retiro, activo, notas, formulario_sin_fecha,
        creado_por, actualizado_por)
      values (
        v_dni, v_cuil, v_cuil_tit, v_nombre, v_conf, v_codigo, v_condicion, v_os,
        private.cob_texto(p_datos, 'plan', 60, 'plan_invalido'),
        private.cob_texto(p_datos, 'provincia', 60, 'provincia_invalida'),
        private.cob_texto(p_datos, 'localidad', 80, 'localidad_invalida'),
        v_circuito,
        private.cob_texto(p_datos, 'lugar_retiro', 120, 'lugar_retiro_invalido'),
        coalesce(v_activo, true),
        private.cob_texto(p_datos, 'notas', 1000, 'notas_largas', false),
        coalesce(v_sin_fecha, false),
        v_uid, v_uid)
      returning id into v_id;
    else
      update public.cob_afiliados a
         set dni = v_dni, cuil = v_cuil, cuil_titular = v_cuil_tit, apellido_nombre = v_nombre,
             es_confidencial = v_conf, codigo_confidencial = v_codigo, condicion = v_condicion,
             obra_social_id = v_os,
             plan = private.cob_texto(p_datos, 'plan', 60, 'plan_invalido'),
             provincia = private.cob_texto(p_datos, 'provincia', 60, 'provincia_invalida'),
             localidad = private.cob_texto(p_datos, 'localidad', 80, 'localidad_invalida'),
             circuito = v_circuito,
             lugar_retiro = private.cob_texto(p_datos, 'lugar_retiro', 120, 'lugar_retiro_invalido'),
             activo = coalesce(v_activo, a.activo),
             notas = private.cob_texto(p_datos, 'notas', 1000, 'notas_largas', false),
             formulario_sin_fecha = coalesce(v_sin_fecha, a.formulario_sin_fecha),
             actualizado_por = v_uid, actualizado_en = now()
       where a.id = p_id
      returning a.id into v_id;
    end if;
  exception when unique_violation then
    raise exception 'dni_repetido';
  end;

  delete from public.cob_afiliado_programas p where p.afiliado_id = v_id;
  insert into public.cob_afiliado_programas (afiliado_id, programa, diagnostico, porcentaje)
  select v_id, t.programa, t.diagnostico, t.porcentaje
    from unnest(v_programas, v_diags, v_porcs) as t (programa, diagnostico, porcentaje);
  return v_id;
end;
$$;
revoke execute on function public.cob_guardar_afiliado(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_guardar_afiliado(bigint, jsonb) to authenticated;
comment on function public.cob_guardar_afiliado(bigint, jsonb) is
  'Alta (p_id null) o edición de un afiliado con sus programas (se reemplazan todos). Solo con gestiona_coberturas. Códigos: no_autorizado, datos_invalidos, dni_invalido, dni_repetido, cuil_invalido, cuil_no_coincide, cuil_titular_invalido, nombre_afiliado_invalido, codigo_invalido, condicion_invalida, obra_social_no_encontrada, circuito_invalido, plan_invalido, provincia_invalida, localidad_invalida, lugar_retiro_invalido, notas_largas, programa_invalido, programa_repetido, porcentaje_invalido, diagnostico_invalido, afiliado_no_encontrado.';

create or replace function public.cob_registrar_formulario(p_afiliado_id bigint, p_fecha date)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_nombre text;
  v_id     bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform 1 from public.cob_afiliados a where a.id = p_afiliado_id for update;
  if not found then
    raise exception 'afiliado_no_encontrado';
  end if;
  if p_fecha is null or p_fecha < date '2000-01-01' then
    raise exception 'fecha_invalida';
  end if;
  -- "Hoy" es el día de Argentina, no el del servidor (UTC).
  if p_fecha > private.hoy_ar() then
    raise exception 'fecha_futura';
  end if;

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;
  insert into public.cob_formularios_cronicidad (afiliado_id, fecha, cargado_por, cargado_por_nombre)
  values (p_afiliado_id, p_fecha, v_uid, v_nombre)
  returning id into v_id;
  -- Con una fecha cargada, ya no es "SI sin fecha".
  update public.cob_afiliados a set formulario_sin_fecha = false
   where a.id = p_afiliado_id and a.formulario_sin_fecha;
  return v_id;
end;
$$;
revoke execute on function public.cob_registrar_formulario(bigint, date) from public, anon, authenticated;
grant execute on function public.cob_registrar_formulario(bigint, date) to authenticated;
comment on function public.cob_registrar_formulario(bigint, date) is
  'Agrega un formulario de cronicidad al historial (es el vigente solo si su fecha es la más alta) y apaga formulario_sin_fecha. Fecha desde 2000 y no posterior a hoy (Argentina). Solo con gestiona_coberturas. Códigos: no_autorizado, afiliado_no_encontrado, fecha_invalida, fecha_futura.';

-- Alta (p_id null), edición o baja (p_baja = true: borra la línea) de una
-- línea de medicación habitual. La línea no cambia de afiliado.
create or replace function public.cob_guardar_medicacion(
  p_id bigint,
  p_afiliado_id bigint,
  p_droga_id bigint,
  p_descripcion text,
  p_cantidad_mensual numeric,
  p_baja boolean
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid := (select auth.uid());
  v_descripcion text := private.limpiar_texto(p_descripcion);
  -- Primero se redondea y después se controla: 0,004 no pasa como 0,00.
  v_cantidad    numeric := round(p_cantidad_mensual, 2);
  v_id          bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if p_baja is null then
    raise exception 'datos_invalidos';
  end if;
  if not exists (select 1 from public.cob_afiliados a where a.id = p_afiliado_id) then
    raise exception 'afiliado_no_encontrado';
  end if;
  if p_id is not null then
    perform 1 from public.cob_medicacion_habitual m where m.id = p_id and m.afiliado_id = p_afiliado_id for update;
    if not found then
      raise exception 'medicacion_no_encontrada';
    end if;
  end if;

  if p_baja then
    if p_id is null then
      raise exception 'medicacion_no_encontrada';
    end if;
    delete from public.cob_medicacion_habitual m where m.id = p_id;
    return p_id;
  end if;

  if char_length(v_descripcion) < 2 or char_length(v_descripcion) > 200 or v_descripcion ~ '[\r\n]' then
    raise exception 'descripcion_invalida';
  end if;
  if v_cantidad is not null and (v_cantidad <= 0 or v_cantidad > 1000) then
    raise exception 'cantidad_invalida';
  end if;
  if p_droga_id is not null and not exists (select 1 from public.cob_drogas d where d.id = p_droga_id) then
    raise exception 'droga_no_encontrada';
  end if;

  if p_id is null then
    insert into public.cob_medicacion_habitual (afiliado_id, droga_id, descripcion, cantidad_mensual, creado_por, actualizado_por)
    values (p_afiliado_id, p_droga_id, v_descripcion, v_cantidad, v_uid, v_uid)
    returning id into v_id;
  else
    update public.cob_medicacion_habitual m
       set droga_id = p_droga_id, descripcion = v_descripcion, cantidad_mensual = v_cantidad,
           actualizado_por = v_uid, actualizado_en = now()
     where m.id = p_id
    returning m.id into v_id;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.cob_guardar_medicacion(bigint, bigint, bigint, text, numeric, boolean) from public, anon, authenticated;
grant execute on function public.cob_guardar_medicacion(bigint, bigint, bigint, text, numeric, boolean) to authenticated;
comment on function public.cob_guardar_medicacion(bigint, bigint, bigint, text, numeric, boolean) is
  'Alta (p_id null), edición o baja (p_baja: borra la línea) de la medicación habitual de un afiliado. Solo con gestiona_coberturas. Códigos: no_autorizado, datos_invalidos, afiliado_no_encontrado, medicacion_no_encontrada, descripcion_invalida, cantidad_invalida, droga_no_encontrada.';
