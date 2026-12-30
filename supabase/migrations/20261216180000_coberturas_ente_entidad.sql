-- =====================================================================
-- Coberturas especiales: Ente y Entidad en lugar de Obra social (16/12)
-- Qué hace:
--   1) cob_afiliados.ente y cob_afiliados.entidad (texto, opcionales) con un check
--      que solo admite los pares de la lista cerrada, los dos vacíos, o entidad
--      OSMITA con el ente sin completar:
--        Bienestar -> OSYC, OSMITA, Bienestar
--        Pensando  -> OSFOT, OSMITA, OSCEP, Eminente
--        Eminente  -> Pensando
--   2) Migra los datos: OSFOT y OSCEP -> Pensando; OSYC -> Bienestar; EMINENTE ->
--      Pensando / Eminente; OSMITA -> entidad OSMITA y ente sin completar; sin
--      obra social -> los dos vacíos. Cualquier otra (UP, PARTICULAR, ...) -> los
--      dos vacíos, y el nombre anterior queda anotado en notas (si no estaba ya).
--   3) Reemplaza (create or replace, partiendo de la última versión de cada una)
--      las funciones que leían o escribían la obra social:
--        cob_guardar_afiliado, private.cob_importar_afiliado,
--        private.cob_importar_pedido, cob_formularios_bandeja,
--        cob_formulario_detalle y cob_bandeja_pedidos.
--      Las respuestas SUMAN las claves 'ente' y 'entidad' y conservan 'obra_social'.
--
-- La obra social anterior (cob_afiliados.obra_social_id y el catálogo
-- cob_obras_sociales) NO se borra: deja de usarse en las pantallas y queda como
-- dato histórico. Los importadores siguen aceptando 'obra_social' (y la guardan
-- en el afiliado nuevo) además de ente y entidad.
--
-- Reglas de escritura:
--   - cob_guardar_afiliado: 'ente' y 'entidad' van los dos o ninguno. Si una clave
--     no viene, en la edición se conserva lo que había. El único caso incompleto
--     que admite es el que ya venía así (entidad OSMITA sin ente).
--     'obra_social_id' ausente en la edición ya no se borra: se conserva.
--   - Importadores: ente y entidad solo al crear un afiliado o si estaban vacíos
--     los dos; nunca pisan lo cargado.
--
-- DATOS DE SALUD: nada en logs ni en las respuestas fuera de lo que ya había.
-- =====================================================================

alter table public.cob_afiliados
  add column ente text,
  add column entidad text;

alter table public.cob_afiliados
  add constraint cob_afiliados_ente_entidad_check check (coalesce((
    (ente is null and (entidad is null or entidad = 'OSMITA'))
    or (ente = 'Bienestar' and entidad in ('OSYC', 'OSMITA', 'Bienestar'))
    or (ente = 'Pensando' and entidad in ('OSFOT', 'OSMITA', 'OSCEP', 'Eminente'))
    or (ente = 'Eminente' and entidad = 'Pensando')
  ), false));

comment on column public.cob_afiliados.ente is
  'Ente del afiliado (Bienestar, Pensando o Eminente). Reemplaza a la obra social en las pantallas. Vacío = sin completar.';
comment on column public.cob_afiliados.entidad is
  'Entidad del afiliado; depende del ente (lista cerrada, ver el check). OSMITA puede estar sin ente: hay que completarlo a mano.';
comment on column public.cob_afiliados.obra_social_id is
  'DATO HISTÓRICO: la obra social anterior al ente y la entidad (16/12/2026). Ya no se usa en las pantallas ni se edita desde la app.';

-- La lista, en un solo lugar para las funciones (la misma que el check de arriba).
create or replace function private.cob_ente_entidad_valido(p_ente text, p_entidad text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_ente is null and p_entidad is null then true
    when p_ente is null then p_entidad = 'OSMITA'
    when p_entidad is null then false
    else coalesce((p_ente, p_entidad) in (
      ('Bienestar', 'OSYC'), ('Bienestar', 'OSMITA'), ('Bienestar', 'Bienestar'),
      ('Pensando', 'OSFOT'), ('Pensando', 'OSMITA'), ('Pensando', 'OSCEP'), ('Pensando', 'Eminente'),
      ('Eminente', 'Pensando')), false)
  end;
$$;
revoke execute on function private.cob_ente_entidad_valido(text, text) from public, anon, authenticated;
comment on function private.cob_ente_entidad_valido(text, text) is
  'Si el par ente/entidad es de la lista cerrada, o los dos vacíos, o entidad OSMITA sin ente. Es la misma lista que el check de cob_afiliados.';

-- Para los importadores: completa ente y entidad solo si el afiliado tiene los dos vacíos.
create or replace function private.cob_completar_ente_entidad(p_afiliado_id bigint, p_ente text, p_entidad text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_filas integer;
begin
  if p_entidad is null or not private.cob_ente_entidad_valido(p_ente, p_entidad) then
    return false;
  end if;
  update public.cob_afiliados a
     set ente = p_ente, entidad = p_entidad, actualizado_por = (select auth.uid()), actualizado_en = now()
   where a.id = p_afiliado_id and a.ente is null and a.entidad is null;
  get diagnostics v_filas = row_count;
  return v_filas > 0;
end;
$$;
revoke execute on function private.cob_completar_ente_entidad(bigint, text, text) from public, anon, authenticated;
comment on function private.cob_completar_ente_entidad(bigint, text, text) is
  'Completa ente y entidad de un afiliado SOLO si los tiene vacíos los dos (nunca pisa lo cargado). La usan los importadores. Devuelve si escribió.';

-- ---------------------------------------------------------------------
-- Migración de datos (solo conteos en cualquier mensaje; nada de datos de salud)
-- ---------------------------------------------------------------------
update public.cob_afiliados a
   set ente = m.ente, entidad = m.entidad
  from public.cob_obras_sociales o
  join (values
    ('osfot', 'Pensando', 'OSFOT'),
    ('oscep', 'Pensando', 'OSCEP'),
    ('osyc', 'Bienestar', 'OSYC'),
    ('eminente', 'Pensando', 'Eminente'),
    ('osmita', null, 'OSMITA')
  ) as m (clave, ente, entidad) on m.clave = private.cob_clave(o.nombre)
 where o.id = a.obra_social_id and a.ente is null and a.entidad is null;

-- Las demás obras sociales (UP, PARTICULAR, ...) quedan sin ente ni entidad, con el
-- nombre anterior en las notas, salvo que ya figure (como palabra entera: "UP" no es
-- parte de "grupo") o que las notas se pasen de 1000.
update public.cob_afiliados a
   set notas = coalesce(a.notas || E'\n', '') || 'Obra social en el padrón: ' || o.nombre
  from public.cob_obras_sociales o
 where o.id = a.obra_social_id
   and private.cob_clave(o.nombre) not in ('osfot', 'oscep', 'osyc', 'eminente', 'osmita')
   and private.cob_clave(coalesce(a.notas, '')) !~ ('(^|[^[:alnum:]])' || regexp_replace(private.cob_clave(o.nombre), '([^[:alnum:] ])', '\\\1', 'g') || '([^[:alnum:]]|$)')
   and char_length(coalesce(a.notas || E'\n', '') || 'Obra social en el padrón: ' || o.nombre) <= 1000;

-- ---------------------------------------------------------------------
-- Funciones: la última versión de cada una, con el ente y la entidad
-- ---------------------------------------------------------------------

-- cob_guardar_afiliado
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
  v_ente       text;
  v_entidad    text;
  v_e_ente     text;
  v_e_entidad  text;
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
    'obra_social_id', 'ente', 'entidad', 'plan', 'provincia', 'localidad', 'circuito', 'lugar_retiro', 'activo', 'notas',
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

  -- Ente y entidad (reemplazan a la obra social en las pantallas): o van los dos,
  -- con un par de la lista, o ninguno. Si una clave no viene, en la edición se
  -- conserva lo que había. Única excepción a "los dos o ninguno": el afiliado que
  -- ya estaba con entidad OSMITA y sin ente (la lista no dice de qué ente es).
  if p_id is not null then
    select a.ente, a.entidad into v_e_ente, v_e_entidad from public.cob_afiliados a where a.id = p_id;
  end if;
  v_ente := case when p_datos ? 'ente' then private.cob_texto(p_datos, 'ente', 20, 'ente_invalido') else v_e_ente end;
  v_entidad := case when p_datos ? 'entidad' then private.cob_texto(p_datos, 'entidad', 20, 'entidad_invalida') else v_e_entidad end;
  if v_ente is not null and v_ente <> all (array['Bienestar', 'Pensando', 'Eminente']) then
    raise exception 'ente_invalido';
  end if;
  if v_entidad is not null and v_entidad <> all (array['OSYC', 'OSMITA', 'Bienestar', 'OSFOT', 'OSCEP', 'Eminente', 'Pensando']) then
    raise exception 'entidad_invalida';
  end if;
  if (v_ente is null) <> (v_entidad is null)
     and not coalesce(v_ente is null and v_entidad = 'OSMITA' and v_e_ente is null and v_e_entidad = 'OSMITA', false) then
    raise exception 'ente_entidad_incompleto';
  end if;
  if v_ente is not null and not private.cob_ente_entidad_valido(v_ente, v_entidad) then
    raise exception 'entidad_no_corresponde';
  end if;

  begin
    if p_id is null then
      insert into public.cob_afiliados (
        dni, cuil, cuil_titular, apellido_nombre, es_confidencial, codigo_confidencial, condicion, obra_social_id,
        ente, entidad, plan, provincia, localidad, circuito, lugar_retiro, activo, notas, formulario_sin_fecha,
        creado_por, actualizado_por)
      values (
        v_dni, v_cuil, v_cuil_tit, v_nombre, v_conf, v_codigo, v_condicion, v_os,
        v_ente, v_entidad,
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
             -- La obra social anterior ya no se edita desde la app: si no viene, queda como dato histórico.
             obra_social_id = case when p_datos ? 'obra_social_id' then v_os else a.obra_social_id end,
             ente = v_ente, entidad = v_entidad,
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
  'Alta (p_id null) o edición de un afiliado con sus programas (se reemplazan todos). Solo con gestiona_coberturas. Códigos: no_autorizado, datos_invalidos, dni_invalido, dni_repetido, cuil_invalido, cuil_no_coincide, cuil_titular_invalido, nombre_afiliado_invalido, codigo_invalido, condicion_invalida, obra_social_no_encontrada, ente_invalido, entidad_invalida, ente_entidad_incompleto, entidad_no_corresponde, circuito_invalido, plan_invalido, provincia_invalida, localidad_invalida, lugar_retiro_invalido, notas_largas, programa_invalido, programa_repetido, porcentaje_invalido, diagnostico_invalido, afiliado_no_encontrado.';

-- cob_importar_afiliado
create or replace function private.cob_importar_afiliado(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dni        text;
  v_cuil       text;
  v_nombre     text;
  v_conf       boolean;
  v_codigo     text;
  v_condicion  text;
  v_os_nombre  text;
  v_os_id      bigint;
  v_ente       text;
  v_entidad    text;
  v_plan       text;
  v_provincia  text;
  v_localidad  text;
  v_sin_fecha  boolean;
  v_notas_item text;
  v_e          public.cob_afiliados%rowtype;
  v_existe     boolean;
  v_id         bigint;
  v_notas      text;
  v_omitidas   int := 0;
  v_linea      text;
  v_candidata  text;
  v_programa   jsonb;
  v_prog       text;
  v_porc       numeric;
  v_progs      text[] := '{}';
  v_diags      text[] := '{}';
  v_porcs      smallint[] := '{}';
  v_merged     jsonb;
  v_fechas     date[] := '{}';
  v_fecha      date;
  v_texto      text;
  v_descs      text[] := '{}';
  v_surs       boolean[] := '{}';
  v_elem       jsonb;
  v_desc       text;
  v_med_id     bigint;
  v_med_sur    boolean;
  v_actual     jsonb;
  v_nuevo      jsonb;
  v_cambio     boolean := false;
  v_flag       boolean;
  v_i          int;
  v_autorizada boolean;
  v_descartada boolean := false;
  -- Último día en que la planilla del Excel pudo cargar un formulario sin pasar
  -- por el médico: desde el 16/12/2026 la fecha de un formulario la pone la
  -- autorización (cob_decidir_formulario), no el Excel.
  c_ultima_fecha_excel constant date := date '2026-12-15';
  -- Y desde el 01/01/2027 el Excel no carga ninguna fecha, ni siquiera anterior:
  -- si no, alcanzaría con escribir 15/12/2026 para dar por vigente a alguien sin el médico.
  c_cierre_fechas_excel constant date := date '2027-01-01';
begin
  perform private.cob_revisar_claves(p_datos, array[
    'dni', 'cuil', 'apellido_nombre', 'es_confidencial', 'codigo_confidencial', 'condicion', 'obra_social',
    'ente', 'entidad', 'plan', 'provincia', 'localidad', 'notas', 'formularios', 'formulario_sin_fecha', 'programas', 'medicaciones']);

  v_dni := private.cob_texto(p_datos, 'dni', 20, 'dni_invalido');
  if v_dni is null or v_dni !~ '^[1-9][0-9]{6,7}$' then
    raise exception 'dni_invalido';
  end if;
  v_cuil := private.cob_texto(p_datos, 'cuil', 20, 'cuil_invalido');
  v_nombre := private.cob_texto(p_datos, 'apellido_nombre', 120, 'nombre_afiliado_invalido');
  v_conf := private.cob_booleano(p_datos, 'es_confidencial', false);
  v_codigo := upper(private.cob_texto(p_datos, 'codigo_confidencial', 20, 'codigo_invalido'));
  v_condicion := private.cob_texto(p_datos, 'condicion', 20, 'condicion_invalida');
  v_plan := private.cob_texto(p_datos, 'plan', 60, 'plan_invalido');
  v_provincia := private.cob_texto(p_datos, 'provincia', 60, 'provincia_invalida');
  v_localidad := private.cob_texto(p_datos, 'localidad', 80, 'localidad_invalida');
  v_notas_item := private.cob_texto(p_datos, 'notas', 5000, 'notas_largas', false);
  v_sin_fecha := private.cob_booleano(p_datos, 'formulario_sin_fecha', false);

  -- Obra social: por nombre; si no está en el catálogo, se crea.
  v_os_nombre := private.cob_texto(p_datos, 'obra_social', 80, 'obra_social_no_encontrada');
  if v_os_nombre is not null then
    if char_length(v_os_nombre) < 2 or v_os_nombre ~ '[\r\n]' then
      raise exception 'obra_social_no_encontrada';
    end if;
    select o.id into v_os_id from public.cob_obras_sociales o
     where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
    if v_os_id is null then
      begin
        insert into public.cob_obras_sociales (nombre) values (v_os_nombre) returning id into v_os_id;
      exception when unique_violation then
        -- Otro lote la creó justo antes: se vuelve a leer en lugar de fallar.
        select o.id into v_os_id from public.cob_obras_sociales o
         where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
        if v_os_id is null then
          raise exception 'obra_social_no_encontrada';
        end if;
      end;
    end if;
  end if;

  -- Ente y entidad (los saca el importador de la obra social de la planilla): un
  -- par de la lista, o solo OSMITA, o ninguno. Se usan solo para completar vacíos.
  v_ente := private.cob_texto(p_datos, 'ente', 20, 'ente_invalido');
  v_entidad := private.cob_texto(p_datos, 'entidad', 20, 'entidad_invalida');
  if not private.cob_ente_entidad_valido(v_ente, v_entidad) then
    raise exception 'entidad_no_corresponde';
  end if;

  -- Programas: lista (puede estar vacía) de {programa, diagnostico, porcentaje}.
  if jsonb_typeof(p_datos -> 'programas') is distinct from 'array' or jsonb_array_length(p_datos -> 'programas') > 20 then
    raise exception 'datos_invalidos';
  end if;
  for v_programa in select x from jsonb_array_elements(p_datos -> 'programas') x loop
    perform private.cob_revisar_claves(v_programa, array['programa', 'diagnostico', 'porcentaje']);
    v_prog := private.cob_texto(v_programa, 'programa', 30, 'programa_invalido');
    if v_prog is null then
      raise exception 'programa_invalido';
    end if;
    if v_prog = any (v_progs) then
      raise exception 'programa_repetido';
    end if;
    v_porc := private.cob_numero(v_programa, 'porcentaje', 'porcentaje_invalido');
    if v_porc is not null and (v_porc <> trunc(v_porc) or v_porc < 1 or v_porc > 100) then
      raise exception 'porcentaje_invalido';
    end if;
    v_progs := v_progs || v_prog;
    v_diags := v_diags || private.cob_texto(v_programa, 'diagnostico', 200, 'diagnostico_invalido');
    v_porcs := v_porcs || v_porc::smallint;
  end loop;

  -- Formularios: lista de fechas AAAA-MM-DD (desde 2000, no futuras).
  if jsonb_typeof(coalesce(p_datos -> 'formularios', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_datos -> 'formularios', '[]'::jsonb)) > 20 then
    raise exception 'datos_invalidos';
  end if;
  for v_elem in select x from jsonb_array_elements(coalesce(p_datos -> 'formularios', '[]'::jsonb)) x loop
    if jsonb_typeof(v_elem) <> 'string' or (v_elem #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'fecha_invalida';
    end if;
    begin
      v_fecha := (v_elem #>> '{}')::date;
    exception when others then
      raise exception 'fecha_invalida';
    end;
    if v_fecha < date '2000-01-01' then
      raise exception 'fecha_invalida';
    end if;
    if v_fecha > private.hoy_ar() then
      raise exception 'fecha_futura';
    end if;
    if v_fecha > c_ultima_fecha_excel or private.hoy_ar() >= c_cierre_fechas_excel then
      -- No se rechaza al afiliado: la fecha simplemente no entra.
      v_descartada := true;
    elsif not (v_fecha = any (v_fechas)) then
      v_fechas := v_fechas || v_fecha;
    end if;
  end loop;

  -- Medicaciones: lista de {descripcion, aplica_sur}.
  if jsonb_typeof(coalesce(p_datos -> 'medicaciones', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_datos -> 'medicaciones', '[]'::jsonb)) > 50 then
    raise exception 'datos_invalidos';
  end if;
  for v_elem in select x from jsonb_array_elements(coalesce(p_datos -> 'medicaciones', '[]'::jsonb)) x loop
    perform private.cob_revisar_claves(v_elem, array['descripcion', 'aplica_sur']);
    v_texto := private.cob_texto(v_elem, 'descripcion', 200, 'descripcion_invalida');
    if v_texto is null or char_length(v_texto) < 2 then
      raise exception 'descripcion_invalida';
    end if;
    v_descs := v_descs || v_texto;
    v_surs := v_surs || private.cob_booleano(v_elem, 'aplica_sur', false);
  end loop;

  select * into v_e from public.cob_afiliados a where a.dni = v_dni for update;
  v_existe := found;
  v_id := case when v_existe then v_e.id else null end;

  -- Con alguna solicitud en el circuito del médico (de cualquier estado), el
  -- Excel ya no agrega fechas: el formulario vigente lo define el médico.
  if v_existe and cardinality(v_fechas) > 0
     and exists (select 1 from public.cob_formularios_solicitudes s where s.afiliado_id = v_id) then
    v_fechas := '{}';
    v_descartada := true;
  end if;

  -- Notas: se suman línea por línea, sin repetir las que ya están.
  v_notas := case when v_existe then v_e.notas else null end;
  for v_linea in select nullif(btrim(l), '') from unnest(string_to_array(coalesce(v_notas_item, ''), E'\n')) l loop
    -- Se compara la línea completa (no un pedazo de otra).
    continue when v_linea is null
      or exists (select 1 from unnest(string_to_array(coalesce(v_notas, ''), E'\n')) e where btrim(e) = v_linea);
    v_candidata := case when v_notas is null then v_linea else v_notas || E'\n' || v_linea end;
    if char_length(v_candidata) <= 1000 then
      v_notas := v_candidata;
    else
      v_omitidas := v_omitidas + 1;
    end if;
  end loop;

  -- Programas: los del Excel se suman a los que ya tiene.
  select coalesce(jsonb_agg(jsonb_build_object('programa', m.programa, 'diagnostico', m.diagnostico, 'porcentaje', m.porcentaje) order by m.programa), '[]'::jsonb)
    into v_merged
    from (select coalesce(e.programa, n.programa) as programa,
                 coalesce(e.diagnostico, n.diagnostico) as diagnostico,
                 coalesce(e.porcentaje, n.porcentaje) as porcentaje
            from (select p.programa, p.diagnostico, p.porcentaje
                    from public.cob_afiliado_programas p where p.afiliado_id = v_id) e
            full join unnest(v_progs, v_diags, v_porcs) as n (programa, diagnostico, porcentaje)
              on n.programa = e.programa) m;

  -- "SI" sin fecha: solo si el afiliado no tiene ningún formulario (ni viene uno con fecha).
  -- Una fecha que no pudo entrar cuenta como "presentó, sin fecha".
  v_flag := case when v_existe then v_e.formulario_sin_fecha else false end;
  if (v_sin_fecha or v_descartada) and cardinality(v_fechas) = 0 and not v_flag
     and not exists (select 1 from public.cob_formularios_cronicidad f where f.afiliado_id = v_id) then
    v_flag := true;
  end if;

  v_nuevo := jsonb_build_object(
    'dni', v_dni,
    'cuil', case when v_existe then coalesce(v_e.cuil, v_cuil) else v_cuil end,
    'cuil_titular', case when v_existe then v_e.cuil_titular else null end,
    'apellido_nombre', case when v_existe then v_e.apellido_nombre else v_nombre end,
    'es_confidencial', case when v_existe then (v_e.es_confidencial or v_conf) else v_conf end,
    'codigo_confidencial', case when v_existe then coalesce(v_e.codigo_confidencial, v_codigo) else v_codigo end,
    'condicion', case when v_existe then coalesce(v_e.condicion, v_condicion) else v_condicion end,
    'obra_social_id', case when v_existe then coalesce(v_e.obra_social_id, v_os_id) else v_os_id end,
    'plan', case when not v_existe then v_plan
                 when v_e.plan is not null then v_e.plan
                 when v_e.obra_social_id is null or v_e.obra_social_id = v_os_id then v_plan
                 else null end,
    'provincia', case when v_existe then coalesce(v_e.provincia, v_provincia) else v_provincia end,
    'localidad', case when v_existe then coalesce(v_e.localidad, v_localidad) else v_localidad end,
    'circuito', case when v_existe then v_e.circuito else 'estandar' end,
    'lugar_retiro', case when v_existe then v_e.lugar_retiro else null end,
    'activo', case when v_existe then v_e.activo else true end,
    'notas', v_notas,
    'formulario_sin_fecha', v_flag,
    'programas', v_merged);

  if not v_existe then
    v_id := public.cob_guardar_afiliado(null, v_nuevo);
    v_cambio := true;
  else
    -- Lo que hay hoy, con las mismas claves: si es igual, no se escribe nada.
    select jsonb_build_object(
      'dni', v_e.dni, 'cuil', v_e.cuil, 'cuil_titular', v_e.cuil_titular, 'apellido_nombre', v_e.apellido_nombre,
      'es_confidencial', v_e.es_confidencial, 'codigo_confidencial', v_e.codigo_confidencial, 'condicion', v_e.condicion,
      'obra_social_id', v_e.obra_social_id, 'plan', v_e.plan, 'provincia', v_e.provincia, 'localidad', v_e.localidad,
      'circuito', v_e.circuito, 'lugar_retiro', v_e.lugar_retiro, 'activo', v_e.activo, 'notas', v_e.notas,
      'formulario_sin_fecha', v_e.formulario_sin_fecha,
      'programas', coalesce((select jsonb_agg(jsonb_build_object('programa', p.programa, 'diagnostico', p.diagnostico, 'porcentaje', p.porcentaje) order by p.programa)
                               from public.cob_afiliado_programas p where p.afiliado_id = v_e.id), '[]'::jsonb))
      into v_actual;
    if v_actual is distinct from v_nuevo then
      perform public.cob_guardar_afiliado(v_id, v_nuevo);
      v_cambio := true;
    end if;
  end if;

  -- Ente y entidad: solo si el afiliado no los tenía (nunca pisa lo cargado).
  if private.cob_completar_ente_entidad(v_id, v_ente, v_entidad) then
    v_cambio := true;
  end if;

  -- Formularios: uno por fecha; si esa fecha ya está cargada, no se repite.
  foreach v_fecha in array v_fechas loop
    if not exists (select 1 from public.cob_formularios_cronicidad f where f.afiliado_id = v_id and f.fecha = v_fecha) then
      perform public.cob_registrar_formulario(v_id, v_fecha);
      v_cambio := true;
    end if;
  end loop;

  -- Medicación habitual: una línea por descripción (sin tildes ni mayúsculas).
  -- Si el médico ya autorizó la medicación, el Excel no la cambia: lo que no
  -- estaba se guarda en el historial (una sola vez), no como vigente.
  v_autorizada := exists (select 1 from public.cob_medicacion_habitual m where m.afiliado_id = v_id and m.origen = 'formulario');
  for v_i in 1 .. coalesce(cardinality(v_descs), 0) loop
    v_desc := private.limpiar_texto(v_descs[v_i]);
    v_med_sur := v_surs[v_i];
    select m.id into v_med_id from public.cob_medicacion_habitual m
     where m.afiliado_id = v_id and private.cob_clave(m.descripcion) = private.cob_clave(v_desc)
     order by m.id limit 1;
    if v_med_id is null and v_autorizada then
      if not exists (select 1 from public.cob_medicacion_historial h
                      where h.afiliado_id = v_id and private.cob_clave(h.descripcion) = private.cob_clave(v_desc)) then
        insert into public.cob_medicacion_historial (afiliado_id, descripcion, aplica_sur, origen, creado_por, actualizado_por)
        values (v_id, v_desc, v_med_sur, 'area', (select auth.uid()), (select auth.uid()));
        v_cambio := true;
      end if;
    elsif v_med_id is null then
      v_med_id := public.cob_guardar_medicacion(null, v_id, null, v_desc, null, false);
      if v_med_sur then
        update public.cob_medicacion_habitual m set aplica_sur = true where m.id = v_med_id;
      end if;
      v_cambio := true;
    elsif v_med_sur then
      update public.cob_medicacion_habitual m set aplica_sur = true where m.id = v_med_id and not m.aplica_sur;
      if found then
        v_cambio := true;
      end if;
    end if;
    v_med_id := null;
  end loop;

  return jsonb_build_object(
    'resultado', case when not v_existe then 'creado' when v_cambio then 'actualizado' else 'sin_cambios' end,
    'notas_omitidas', v_omitidas);
end;
$$;
revoke execute on function private.cob_importar_afiliado(jsonb) from public, anon, authenticated;
comment on function private.cob_importar_afiliado(jsonb) is
  'Importa UN afiliado del Excel del padrón (alta, o suma sobre el existente sin pisar lo cargado a mano ni la medicación autorizada por el médico). Toma fechas de formularios solo hasta el 15/12/2026 y ninguna si el afiliado ya tiene una solicitud en el circuito del médico: las que no entran quedan como "presentó, sin fecha" si no tenía otro formulario. Lo llama solo cob_importar_padron, que ya revisó el permiso. Idempotente por DNI.';

-- cob_importar_pedido
create or replace function private.cob_importar_pedido(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid              uuid := (select auth.uid());
  v_hoy              date := private.hoy_ar();
  v_clave            text;
  v_dni              text;
  v_af_id            bigint;
  v_af_obj           jsonb;
  v_af_creado        boolean := false;
  v_os_nombre        text;
  v_os_id            bigint;
  v_ente             text;
  v_entidad          text;
  v_conf             boolean;
  v_codigo           text;
  v_circuito         text;
  v_estado           text;
  v_situacion        text;
  v_fecha_rec        date;
  v_fecha_mail       date;
  v_fecha_presup     date;
  v_fecha_aut        date;
  v_fecha_disp       date;
  v_aut_por          text;
  v_exige_marca      boolean;
  v_guia             numeric;
  v_mis              numeric;
  v_monto_adj        numeric;
  v_adj_num          numeric;
  v_adj_idx          int;
  v_motivo_el        text;
  v_lugar            text;
  v_inf_cob          boolean;
  v_fact_rec         boolean;
  v_obs              text;
  v_item_obj         jsonb;
  v_desc             text;
  v_cant             numeric;
  v_cant_aut         numeric;
  v_lab              text;
  v_aplica_sur       boolean;
  v_ped_id           bigint;
  v_cots_raw         jsonb;
  v_cot              jsonb;
  v_idx              int := 0;
  v_drog_nombre      text;
  v_drog_id          bigint;
  v_drogs_creadas    int := 0;
  v_cot_estado       text;
  v_cot_tipo         text;
  v_cot_importe      numeric;
  v_cot_obs          text;
  v_cot_id           bigint;
  v_cots_creadas     int := 0;
  v_adj_drog_id      bigint;
  v_adj_cot_id       bigint;
  v_adj_importe      numeric;
  v_nombre_autor     text;
  v_cuil_nuevo       text;
  v_cuil_tit_nuevo   text;
  v_loc_nueva        text;
begin
  perform private.cob_revisar_claves(p_datos, array[
    'importacion_clave', 'dni', 'afiliado', 'circuito', 'estado', 'situacion_sss',
    'fecha_recepcion', 'fecha_pedido_droguerias', 'fecha_presupuestos',
    'fecha_autorizacion', 'fecha_dispensa', 'autorizado_por_texto', 'exige_marca',
    'precio_guia', 'precio_mis_validaciones', 'monto_adjudicado',
    'cotizacion_adjudicada_indice', 'motivo_eleccion', 'lugar_entrega',
    'informado_coberturas', 'factura_recibida', 'observaciones', 'item', 'cotizaciones']);

  v_clave := private.cob_texto(p_datos, 'importacion_clave', 80, 'clave_importacion_invalida');
  if v_clave is null or char_length(v_clave) < 3 then
    raise exception 'clave_importacion_invalida';
  end if;

  if exists (select 1 from public.cob_pedidos p where p.importacion_clave = v_clave) then
    return jsonb_build_object(
      'resultado', 'sin_cambios',
      'afiliado_creado', false,
      'droguerias_creadas', 0,
      'cotizaciones_creadas', 0
    );
  end if;

  v_dni := private.cob_texto(p_datos, 'dni', 20, 'dni_invalido');
  if v_dni is null or v_dni !~ '^[1-9][0-9]{6,7}$' then
    raise exception 'dni_invalido';
  end if;

  select a.id into v_af_id from public.cob_afiliados a where a.dni = v_dni;
  if v_af_id is null then
    v_af_obj := p_datos -> 'afiliado';
    if v_af_obj is null or jsonb_typeof(v_af_obj) <> 'object' then
      raise exception 'afiliado_no_encontrado';
    end if;
    perform private.cob_revisar_claves(v_af_obj, array[
      'cuil', 'cuil_titular', 'apellido_nombre', 'es_confidencial', 'codigo_confidencial',
      'obra_social', 'ente', 'entidad', 'plan', 'provincia', 'localidad', 'circuito', 'activo']);

    v_conf := private.cob_booleano(v_af_obj, 'es_confidencial', false);
    v_codigo := upper(private.cob_texto(v_af_obj, 'codigo_confidencial', 20, 'codigo_invalido'));
    if v_conf and v_codigo is null then
      raise exception 'codigo_requerido';
    end if;

    v_ente := private.cob_texto(v_af_obj, 'ente', 20, 'ente_invalido');
    v_entidad := private.cob_texto(v_af_obj, 'entidad', 20, 'entidad_invalida');
    if not private.cob_ente_entidad_valido(v_ente, v_entidad) then
      raise exception 'entidad_no_corresponde';
    end if;

    v_os_nombre := private.cob_texto(v_af_obj, 'obra_social', 80, 'obra_social_no_encontrada');
    if v_os_nombre is not null then
      if char_length(v_os_nombre) < 2 then
        raise exception 'obra_social_no_encontrada';
      end if;
      select o.id into v_os_id from public.cob_obras_sociales o
       where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
      if v_os_id is null then
        begin
          insert into public.cob_obras_sociales (nombre) values (v_os_nombre) returning id into v_os_id;
        exception when unique_violation then
          select o.id into v_os_id from public.cob_obras_sociales o
           where private.cob_clave(o.nombre) = private.cob_clave(v_os_nombre);
          if v_os_id is null then
            raise exception 'obra_social_no_encontrada';
          end if;
        end;
      end if;
    end if;

    v_af_id := public.cob_guardar_afiliado(null, jsonb_build_object(
      'dni', v_dni,
      'cuil', v_af_obj -> 'cuil',
      'cuil_titular', v_af_obj -> 'cuil_titular',
      'apellido_nombre', v_af_obj -> 'apellido_nombre',
      'es_confidencial', v_conf,
      'codigo_confidencial', v_codigo,
      'condicion', null,
      'obra_social_id', v_os_id,
      'plan', v_af_obj -> 'plan',
      'provincia', v_af_obj -> 'provincia',
      'localidad', v_af_obj -> 'localidad',
      'circuito', coalesce(v_af_obj -> 'circuito', to_jsonb('estandar'::text)),
      'lugar_retiro', null,
      'activo', private.cob_booleano(v_af_obj, 'activo', true),
      'notas', 'Creado desde importación de pedidos históricos',
      'formulario_sin_fecha', false,
      'programas', '[]'::jsonb
    ));
    perform private.cob_completar_ente_entidad(v_af_id, v_ente, v_entidad);
    v_af_creado := true;
  else
    -- Afiliado existente: solo se completan datos vacíos; un dato inválido se ignora.
    v_af_obj := p_datos -> 'afiliado';
    if v_af_obj is not null and jsonb_typeof(v_af_obj) = 'object' then
      if jsonb_typeof(v_af_obj -> 'cuil') = 'string' then
        v_cuil_nuevo := private.limpiar_texto(v_af_obj ->> 'cuil');
        if not private.cob_cuil_valido(v_cuil_nuevo) or substr(v_cuil_nuevo, 3, 8) <> lpad(v_dni, 8, '0')
           or exists (select 1 from public.cob_afiliados o where o.cuil = v_cuil_nuevo and o.id <> v_af_id) then
          v_cuil_nuevo := null;
        end if;
      end if;
      if jsonb_typeof(v_af_obj -> 'cuil_titular') = 'string' then
        v_cuil_tit_nuevo := private.limpiar_texto(v_af_obj ->> 'cuil_titular');
        if not private.cob_cuil_valido(v_cuil_tit_nuevo) then
          v_cuil_tit_nuevo := null;
        end if;
      end if;
      if jsonb_typeof(v_af_obj -> 'localidad') = 'string' then
        v_loc_nueva := nullif(private.limpiar_texto(v_af_obj ->> 'localidad'), '');
        if char_length(v_loc_nueva) > 80 or v_loc_nueva ~ '[\r\n]' then
          v_loc_nueva := null;
        end if;
      end if;
      begin
        update public.cob_afiliados a
           set cuil = case when coalesce(a.cuil, '') = '' then coalesce(v_cuil_nuevo, a.cuil) else a.cuil end,
               cuil_titular = case when coalesce(a.cuil_titular, '') = '' then coalesce(v_cuil_tit_nuevo, a.cuil_titular) else a.cuil_titular end,
               localidad = case when coalesce(a.localidad, '') = '' then coalesce(v_loc_nueva, a.localidad) else a.localidad end,
               actualizado_por = v_uid, actualizado_en = now()
         where a.id = v_af_id
           and ((coalesce(a.cuil, '') = '' and v_cuil_nuevo is not null)
             or (coalesce(a.cuil_titular, '') = '' and v_cuil_tit_nuevo is not null)
             or (coalesce(a.localidad, '') = '' and v_loc_nueva is not null));
      exception when unique_violation then
        null; -- si algún día el CUIL pasa a ser único, un CUIL repetido no rechaza el pedido
      end;
      -- Ente y entidad: solo si el afiliado no los tenía; un par que no valida se ignora.
      v_ente := case when jsonb_typeof(v_af_obj -> 'ente') = 'string' then nullif(private.limpiar_texto(v_af_obj ->> 'ente'), '') end;
      v_entidad := case when jsonb_typeof(v_af_obj -> 'entidad') = 'string' then nullif(private.limpiar_texto(v_af_obj ->> 'entidad'), '') end;
      if private.cob_ente_entidad_valido(v_ente, v_entidad) then
        perform private.cob_completar_ente_entidad(v_af_id, v_ente, v_entidad);
      end if;
    end if;
  end if;

  v_circuito := private.cob_texto(p_datos, 'circuito', 20, 'circuito_invalido');
  if v_circuito is null or v_circuito not in ('estandar', 'richardet', 'osyc_ec', 'bienestar') then
    raise exception 'circuito_invalido';
  end if;

  v_estado := private.cob_texto(p_datos, 'estado', 30, 'estado_pedido_invalido');
  if v_estado is null or v_estado not in ('recibida', 'en_cotizacion', 'en_autorizacion', 'adjudicado', 'disponible', 'dispensado', 'anulado') then
    raise exception 'estado_pedido_invalido';
  end if;
  if v_estado = 'anulado' then
    raise exception 'estado_pedido_invalido';
  end if;

  v_fecha_rec := private.cob_fecha_pedido(p_datos, 'fecha_recepcion', v_hoy);
  if v_fecha_rec is null then
    raise exception 'fecha_invalida';
  end if;
  v_fecha_mail := private.cob_fecha_pedido(p_datos, 'fecha_pedido_droguerias', v_hoy);
  v_fecha_presup := private.cob_fecha_pedido(p_datos, 'fecha_presupuestos', v_hoy);
  v_fecha_aut := private.cob_fecha_pedido(p_datos, 'fecha_autorizacion', v_hoy);
  v_fecha_disp := private.cob_fecha_pedido(p_datos, 'fecha_dispensa', v_hoy);

  v_situacion := private.cob_texto(p_datos, 'situacion_sss', 80, 'situacion_sss_invalida');
  v_aut_por := private.cob_texto(p_datos, 'autorizado_por_texto', 120, 'autorizado_por_invalido');
  v_exige_marca := private.cob_booleano(p_datos, 'exige_marca', false);
  v_guia := private.cob_precio(p_datos, 'precio_guia');
  v_mis := private.cob_precio(p_datos, 'precio_mis_validaciones');
  v_monto_adj := private.cob_precio(p_datos, 'monto_adjudicado');
  v_cots_raw := coalesce(p_datos -> 'cotizaciones', '[]'::jsonb);
  if jsonb_typeof(v_cots_raw) <> 'array' or jsonb_array_length(v_cots_raw) > 10 then
    raise exception 'datos_invalidos';
  end if;

  v_adj_num := private.cob_numero(p_datos, 'cotizacion_adjudicada_indice', 'datos_invalidos');
  if v_adj_num is not null then
    if v_adj_num <> trunc(v_adj_num) or v_adj_num < 0 or v_adj_num >= jsonb_array_length(v_cots_raw) then
      raise exception 'datos_invalidos';
    end if;
    if v_estado not in ('adjudicado', 'disponible', 'dispensado') then
      raise exception 'datos_invalidos';
    end if;
    v_adj_idx := v_adj_num::int;
  end if;
  v_motivo_el := private.cob_texto(p_datos, 'motivo_eleccion', 500, 'motivo_invalido', false);
  v_lugar := private.cob_texto(p_datos, 'lugar_entrega', 120, 'lugar_entrega_invalido');
  v_inf_cob := private.cob_booleano(p_datos, 'informado_coberturas', false);
  v_fact_rec := private.cob_booleano(p_datos, 'factura_recibida', false);
  v_obs := private.cob_texto(p_datos, 'observaciones', 2000, 'observaciones_largas', false);

  -- Ítem único de la fila del Excel
  v_item_obj := p_datos -> 'item';
  if v_item_obj is null or jsonb_typeof(v_item_obj) <> 'object' then
    raise exception 'items_requeridos';
  end if;
  perform private.cob_revisar_claves(v_item_obj, array[
    'descripcion', 'cantidad', 'cantidad_autorizada', 'laboratorio', 'aplica_sur']);

  v_desc := private.cob_texto(v_item_obj, 'descripcion', 200, 'descripcion_invalida');
  if v_desc is null or char_length(v_desc) < 2 then
    raise exception 'descripcion_invalida';
  end if;
  v_cant := round(private.cob_numero(v_item_obj, 'cantidad', 'cantidad_item_invalida'), 2);
  if v_cant is null or v_cant <= 0 or v_cant > 10000 then
    raise exception 'cantidad_item_invalida';
  end if;
  v_cant_aut := round(private.cob_numero(v_item_obj, 'cantidad_autorizada', 'cantidad_item_invalida'), 2);
  if v_cant_aut is not null and (v_cant_aut <= 0 or v_cant_aut > 10000) then
    raise exception 'cantidad_item_invalida';
  end if;
  v_lab := private.cob_texto(v_item_obj, 'laboratorio', 120, 'laboratorio_invalido');
  v_aplica_sur := private.cob_booleano(v_item_obj, 'aplica_sur', false);

  insert into public.cob_pedidos (
    afiliado_id, circuito, estado, operador_id, situacion_sss,
    fecha_recepcion, fecha_pedido_droguerias, fecha_presupuestos, fecha_autorizacion, fecha_dispensa,
    autorizado_por_texto, exige_marca, precio_guia, precio_mis_validaciones, monto_adjudicado,
    motivo_eleccion, lugar_entrega, informado_coberturas, factura_recibida, sur_estado,
    observaciones, importado, importacion_clave, creado_por, actualizado_por
  ) values (
    v_af_id, v_circuito, v_estado, v_uid, v_situacion,
    v_fecha_rec, v_fecha_mail, v_fecha_presup, v_fecha_aut, v_fecha_disp,
    v_aut_por, v_exige_marca, v_guia, v_mis,
    case when v_estado in ('adjudicado', 'disponible', 'dispensado') then v_monto_adj else null end,
    v_motivo_el, v_lugar, v_inf_cob, v_fact_rec,
    case when v_aplica_sur then 'pendiente' else 'no_aplica' end,
    v_obs, true, v_clave, v_uid, v_uid
  )
  returning id into v_ped_id;

  insert into public.cob_pedido_items (
    pedido_id, droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur
  ) values (
    v_ped_id, null, v_desc, v_cant, v_cant_aut, v_lab, v_aplica_sur
  );

  -- Cotizaciones del histórico
  select coalesce(p.nombre, p.usuario) into v_nombre_autor from public.perfiles p where p.id = v_uid;

  for v_cot in select x from jsonb_array_elements(v_cots_raw) x loop
    perform private.cob_revisar_claves(v_cot, array['drogueria', 'estado', 'tipo_oferta', 'importe', 'observaciones']);
    v_drog_nombre := private.cob_texto(v_cot, 'drogueria', 80, 'datos_invalidos');
    if v_drog_nombre is null or char_length(v_drog_nombre) < 2 then
      raise exception 'datos_invalidos';
    end if;

    v_drog_id := null;
    select d.id into v_drog_id from public.cob_droguerias d
     where private.cob_clave(d.nombre) = private.cob_clave(v_drog_nombre);
    if v_drog_id is null then
      begin
        insert into public.cob_droguerias (nombre) values (v_drog_nombre) returning id into v_drog_id;
        v_drogs_creadas := v_drogs_creadas + 1;
      exception when unique_violation then
        select d.id into v_drog_id from public.cob_droguerias d
         where private.cob_clave(d.nombre) = private.cob_clave(v_drog_nombre);
      end;
    end if;

    v_cot_estado := private.cob_texto(v_cot, 'estado', 30, 'cotizacion_estado_invalido');
    if v_cot_estado is null or v_cot_estado not in ('completa', 'parcial', 'no_cotiza') then
      raise exception 'cotizacion_estado_invalido';
    end if;
    v_cot_tipo := coalesce(private.cob_texto(v_cot, 'tipo_oferta', 20, 'tipo_oferta_invalido'), 'marca');
    if v_cot_tipo not in ('marca', 'alternativo') then
      raise exception 'tipo_oferta_invalido';
    end if;
    v_cot_importe := round(private.cob_numero(v_cot, 'importe', 'precio_invalido'), 2);
    if v_cot_estado = 'no_cotiza' then
      if v_cot_importe is not null then
        raise exception 'precio_invalido';
      end if;
    elsif v_cot_importe is null or v_cot_importe <= 0 or v_cot_importe >= 10000000000 then
      raise exception 'precio_invalido';
    end if;
    v_cot_obs := private.cob_texto(v_cot, 'observaciones', 500, 'observaciones_largas', false);

    if v_adj_idx is not null and v_idx = v_adj_idx then
      if v_cot_estado = 'no_cotiza' then
        raise exception 'cotizacion_no_adjudicable';
      end if;
      if v_exige_marca and v_cot_tipo = 'alternativo' then
        raise exception 'alternativo_no_permitido';
      end if;
    end if;

    v_cot_id := null;
    insert into public.cob_cotizaciones (
      pedido_id, drogueria_id, estado, tipo_oferta, importe, observaciones, cargado_por, cargado_por_nombre, actualizado_por
    ) values (
      v_ped_id, v_drog_id, v_cot_estado, v_cot_tipo, v_cot_importe, v_cot_obs, v_uid, v_nombre_autor, v_uid
    )
    on conflict (pedido_id, drogueria_id, tipo_oferta) do nothing
    returning id into v_cot_id;

    if v_cot_id is not null then
      v_cots_creadas := v_cots_creadas + 1;
      if v_adj_idx is not null and v_idx = v_adj_idx then
        v_adj_drog_id := v_drog_id;
        v_adj_cot_id := v_cot_id;
        v_adj_importe := v_cot_importe;
      end if;
    end if;
    v_idx := v_idx + 1;
  end loop;

  if v_adj_idx is not null and v_adj_cot_id is null then
    raise exception 'datos_invalidos';
  end if;

  if v_adj_cot_id is not null and v_estado in ('adjudicado', 'disponible', 'dispensado') then
    update public.cob_pedidos
       set drogueria_adjudicada_id = v_adj_drog_id,
           cotizacion_adjudicada_id = v_adj_cot_id,
           monto_adjudicado = coalesce(v_monto_adj, v_adj_importe)
     where id = v_ped_id;
  end if;

  perform private.cob_anotar_evento_pedido(v_ped_id, 'creado', null, v_estado, 'Importado desde Excel histórico');

  return jsonb_build_object(
    'resultado', 'creado',
    'afiliado_creado', v_af_creado,
    'droguerias_creadas', v_drogs_creadas,
    'cotizaciones_creadas', v_cots_creadas
  );
end;
$$;
revoke execute on function private.cob_importar_pedido(jsonb) from public, anon, authenticated;
comment on function private.cob_importar_pedido(jsonb) is
  'Importa UN pedido histórico del Excel de cotizaciones de forma idempotente (por importacion_clave), vinculando o creando afiliados y droguerías; de un afiliado existente solo completa cuil, cuil_titular y localidad si están vacíos. Solo lo llama cob_importar_pedidos.';

-- cob_formularios_bandeja
create or replace function public.cob_formularios_bandeja(p_vista text, p_limite integer default 50, p_desde integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_estados text[];
begin
  if not (select private.autoriza_formularios()) then
    raise exception 'no_autorizado';
  end if;
  if p_vista is null or p_vista not in ('pendientes', 'revisados')
     or p_limite is null or p_limite < 1 or p_limite > 100 or p_desde is null or p_desde < 0 then
    raise exception 'datos_invalidos';
  end if;
  v_estados := case when p_vista = 'pendientes' then array['pendiente'] else array['autorizado', 'rechazado'] end;

  return jsonb_build_object(
    'total', (select count(*) from public.cob_formularios_solicitudes s where s.estado = any (v_estados)),
    'filas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', f.id,
               'estado', f.estado,
               'afiliado', case when f.es_confidencial then f.codigo_confidencial else f.apellido_nombre end,
               'confidencial', f.es_confidencial,
               'dni', case when f.es_confidencial then null else f.dni end,
               'obra_social', f.obra_social,
               'ente', f.ente,
               'entidad', f.entidad,
               'cantidad_medicamentos', f.cantidad,
               'hay_cambio_dosis', f.hay_cambio,
               'cargado_por', f.cargado_por_nombre,
               'cargado_en', f.cargado_en,
               'decidido_por', f.decidido_por_nombre,
               'decidido_en', f.decidido_en,
               'propia', f.cargado_por = v_uid
             ) order by f.decidido_en desc nulls last, f.id * f.sentido)
        from (
          select s.*, a.apellido_nombre, a.dni, a.es_confidencial, a.codigo_confidencial, o.nombre as obra_social, a.ente, a.entidad,
                 m.cantidad, m.hay_cambio, x.sentido
            from public.cob_formularios_solicitudes s
            join public.cob_afiliados a on a.id = s.afiliado_id
            left join public.cob_obras_sociales o on o.id = a.obra_social_id
            cross join lateral (
              select count(*) as cantidad, coalesce(bool_or(fm.cambio_dosis), false) as hay_cambio
                from public.cob_formularios_medicamentos fm where fm.solicitud_id = s.id
            ) m
            -- Pendientes: id ascendente. Revisados: descendente.
            cross join (select case when p_vista = 'pendientes' then 1 else -1 end as sentido) x
           where s.estado = any (v_estados)
           order by s.decidido_en desc nulls last, s.id * x.sentido
           limit p_limite offset p_desde
        ) f
    ), '[]'::jsonb));
end;
$$;
revoke execute on function public.cob_formularios_bandeja(text, integer, integer) from public, anon, authenticated;
grant execute on function public.cob_formularios_bandeja(text, integer, integer) to authenticated;
comment on function public.cob_formularios_bandeja(text, integer, integer) is
  'Bandeja del médico: {total, filas}. p_vista pendientes o revisados; p_limite 1 a 100. Un confidencial va con su código, sin nombre ni DNI. Solo con autoriza_formularios. Códigos: no_autorizado, datos_invalidos.';

-- cob_formulario_detalle
create or replace function public.cob_formulario_detalle(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_sol   public.cob_formularios_solicitudes%rowtype;
  v_corte timestamptz;
begin
  if not (select private.autoriza_formularios()) then
    raise exception 'no_autorizado';
  end if;
  select * into v_sol from public.cob_formularios_solicitudes s where s.id = p_id and s.estado <> 'cancelado';
  if not found then
    raise exception 'solicitud_no_encontrada';
  end if;
  v_corte := coalesce(v_sol.decidido_en, now());

  insert into public.cob_formularios_accesos (solicitud_id, perfil_id, perfil_nombre)
  values (v_sol.id, v_uid, private.cob_nombre_perfil(v_uid));

  return jsonb_build_object(
    'solicitud', jsonb_build_object(
      'id', v_sol.id, 'estado', v_sol.estado, 'cargado_por', v_sol.cargado_por_nombre, 'cargado_en', v_sol.cargado_en,
      'decidido_por', v_sol.decidido_por_nombre, 'decidido_en', v_sol.decidido_en, 'motivo_rechazo', v_sol.motivo_rechazo,
      'propia', v_sol.cargado_por = v_uid),
    'afiliado', (
      select jsonb_build_object(
               'nombre', a.apellido_nombre, 'dni', a.dni, 'confidencial', a.es_confidencial, 'codigo', a.codigo_confidencial,
               'obra_social', (select o.nombre from public.cob_obras_sociales o where o.id = a.obra_social_id),
               'ente', a.ente,
               'entidad', a.entidad,
               'programas', coalesce((
                 select jsonb_agg(jsonb_build_object('programa', p.programa, 'diagnostico', p.diagnostico) order by p.id)
                   from public.cob_afiliado_programas p where p.afiliado_id = a.id), '[]'::jsonb))
        from public.cob_afiliados a where a.id = v_sol.afiliado_id),
    'medicamentos', (
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'nombre_generico', m.nombre_generico, 'presentacion', m.presentacion, 'dosis_diaria', m.dosis_diaria,
               'cambio_dosis', m.cambio_dosis, 'posologia', m.posologia) order by m.orden)
        from public.cob_formularios_medicamentos m where m.solicitud_id = v_sol.id),
    'archivos', (
      select jsonb_agg(jsonb_build_object('id', f.id, 'nombre', f.nombre, 'mime', f.mime, 'bytes', f.bytes) order by f.orden)
        from public.cob_formularios_archivos f where f.solicitud_id = v_sol.id),
    'formulario_anterior', (
      select jsonb_build_object(
               'fecha', c.fecha, 'vence', (c.fecha + interval '6 months')::date,
               'estado', public.cob_estado_cronicidad(c.fecha, private.hoy_ar()))
        from public.cob_formularios_cronicidad c
       where c.afiliado_id = v_sol.afiliado_id and c.id is distinct from v_sol.formulario_id and c.cargado_en <= v_corte
       order by c.fecha desc, c.id desc
       limit 1),
    'medicacion_anterior', private.cob_medicacion_anterior(v_sol.id, v_sol.afiliado_id, v_corte));
end;
$$;
revoke execute on function public.cob_formulario_detalle(bigint) from public, anon, authenticated;
grant execute on function public.cob_formulario_detalle(bigint) to authenticated;
comment on function public.cob_formulario_detalle(bigint) is
  'Detalle de una solicitud (no cancelada) para el médico: {solicitud, afiliado, medicamentos, archivos, formulario_anterior, medicacion_anterior}, con el nombre completo. CADA llamada queda anotada en cob_formularios_accesos. Solo con autoriza_formularios. Códigos: no_autorizado, solicitud_no_encontrada.';

-- cob_bandeja_pedidos
create or replace function public.cob_bandeja_pedidos(
  p_texto text default '',
  p_estado text default '',
  p_circuito text default '',
  p_sur text default '',
  p_limite integer default 50,
  p_desde integer default 0,
  p_con_resumen boolean default true
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  c_estados constant text[] := array['recibida','en_cotizacion','en_autorizacion','adjudicado','disponible','dispensado','anulado'];
  c_circuitos constant text[] := array['estandar','richardet','osyc_ec','bienestar'];
  c_sur constant text[] := array['no_aplica','pendiente','presentado','cobrado'];
  c_largo_texto constant integer := 100;
  c_tope_limite constant integer := 500;
  c_tope_desde constant integer := 1000000;
  v_texto text := btrim(coalesce(p_texto, ''));
  v_n text;
  v_numero text;
  v_dni text;
  v_patron text;
  v_busca_numero boolean;
  v_busca_dni boolean;
  v_signo integer;
  v_resultado jsonb;
begin
  if p_estado is null or p_circuito is null or p_sur is null
     or p_limite is null or p_desde is null or p_con_resumen is null
     or char_length(v_texto) > c_largo_texto
     or (p_estado <> '' and p_estado <> 'en_curso' and not p_estado = any (c_estados))
     or (p_circuito <> '' and not p_circuito = any (c_circuitos))
     or (p_sur <> '' and not p_sur = any (c_sur))
     or p_limite not between 1 and c_tope_limite
     or p_desde not between 0 and c_tope_desde then
    raise exception 'datos_invalidos';
  end if;

  v_n := private.normalizar(v_texto);
  v_numero := regexp_replace(v_n, '^#', '');
  v_dni := regexp_replace(v_n, '[.\s]', '', 'g');
  v_busca_numero := v_numero ~ '^[0-9]+$';
  v_busca_dni := v_dni ~ '^[0-9]+$';
  v_patron := '%' || replace(replace(replace(v_n, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  -- "En curso" va del que más espera al más nuevo; el resto, del más nuevo al más viejo.
  v_signo := case when p_estado = 'en_curso' then 1 else -1 end;

  with base as (
    select
      p.id, p.numero, p.afiliado_id, p.circuito, p.estado,
      p.fecha_recepcion, p.fecha_autorizacion, p.fecha_dispensa,
      p.precio_guia, p.drogueria_adjudicada_id, p.monto_adjudicado, p.sur_estado,
      p.lugar_entrega, p.observaciones, p.importado,
      a.es_confidencial,
      -- Un solo lugar define qué se ve de un afiliado: lo que sale y lo que se compara.
      case when a.es_confidencial then a.codigo_confidencial else a.apellido_nombre end as nombre_visible,
      case when a.es_confidencial then null else a.dni end as dni_visible,
      o.nombre as obra_social,
      a.ente,
      a.entidad,
      d.nombre as drogueria,
      coalesce(s.total_sur, 0) as total_sur
    from public.cob_pedidos p
    join public.cob_afiliados a on a.id = p.afiliado_id
    left join public.cob_obras_sociales o on o.id = a.obra_social_id
    left join public.cob_droguerias d on d.id = p.drogueria_adjudicada_id
    left join (
      select i.pedido_id, sum(i.monto_sur) filter (where i.aplica_sur and i.monto_sur > 0) as total_sur
      from public.cob_pedido_items i
      group by i.pedido_id
    ) s on s.pedido_id = p.id
    where (p_circuito = '' or p.circuito = p_circuito)
      and (p_sur = '' or p.sur_estado = p_sur)
      and (
        v_n = ''
        or (v_busca_numero and p.numero::text like '%' || v_numero || '%')
        or (v_busca_dni and not a.es_confidencial and a.dni like '%' || v_dni || '%')
        or private.normalizar(case when a.es_confidencial then a.codigo_confidencial else a.apellido_nombre end)
             like v_patron escape '\'
        or private.normalizar(d.nombre) like v_patron escape '\'
        or exists (
          select 1 from public.cob_pedido_items i
          where i.pedido_id = p.id and private.normalizar(i.descripcion) like v_patron escape '\'
        )
      )
  ),
  sel as (
    select b.* from base b
    where p_estado = ''
       or (p_estado = 'en_curso' and b.estado not in ('dispensado', 'anulado'))
       or b.estado = p_estado
  ),
  pagina as (
    select b.* from sel b
    order by (b.fecha_recepcion - date '2000-01-01') * v_signo, b.numero * v_signo
    limit p_limite offset p_desde
  )
  select jsonb_build_object(
    'total', (select count(*) from sel),
    'conteo', case when p_con_resumen then (
      select jsonb_build_object(
        'todos', count(*),
        'en_curso', count(*) filter (where b.estado not in ('dispensado', 'anulado')),
        'recibida', count(*) filter (where b.estado = 'recibida'),
        'en_cotizacion', count(*) filter (where b.estado = 'en_cotizacion'),
        'en_autorizacion', count(*) filter (where b.estado = 'en_autorizacion'),
        'adjudicado', count(*) filter (where b.estado = 'adjudicado'),
        'disponible', count(*) filter (where b.estado = 'disponible'),
        'dispensado', count(*) filter (where b.estado = 'dispensado'),
        'anulado', count(*) filter (where b.estado = 'anulado')
      ) from base b
    ) end,
    'kpis', case when p_con_resumen then (
      select jsonb_build_object(
        'activos', count(*) filter (where b.estado <> 'anulado'),
        'dispensados', count(*) filter (where b.estado = 'dispensado'),
        'promedioDiasCompra', round(avg(b.fecha_autorizacion - b.fecha_recepcion)
          filter (where b.estado <> 'anulado' and b.fecha_autorizacion >= b.fecha_recepcion), 1),
        'promedioDiasDispensa', round(avg(b.fecha_dispensa - b.fecha_recepcion)
          filter (where b.estado <> 'anulado' and b.fecha_dispensa >= b.fecha_recepcion), 1),
        'ahorroTotalVsGuia', coalesce(round(sum(b.precio_guia - b.monto_adjudicado)
          filter (where b.estado <> 'anulado' and b.precio_guia > 0 and b.monto_adjudicado > 0), 2), 0)
      ) from sel b
    ) end,
    'sur', case when p_con_resumen then (
      select jsonb_build_object(
        'pendiente', jsonb_build_object(
          'cantidad', count(*) filter (where b.sur_estado = 'pendiente'),
          'monto', coalesce(sum(b.total_sur) filter (where b.sur_estado = 'pendiente'), 0)),
        'presentado', jsonb_build_object(
          'cantidad', count(*) filter (where b.sur_estado = 'presentado'),
          'monto', coalesce(sum(b.total_sur) filter (where b.sur_estado = 'presentado'), 0)),
        'cobrado', jsonb_build_object(
          'cantidad', count(*) filter (where b.sur_estado = 'cobrado'),
          'monto', coalesce(sum(b.total_sur) filter (where b.sur_estado = 'cobrado'), 0)),
        'totalRecuperable', coalesce(sum(b.total_sur), 0)
      ) from sel b where b.estado <> 'anulado' and b.sur_estado <> 'no_aplica'
    ) end,
    'filas', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'numero', g.numero,
          'afiliado_id', g.afiliado_id,
          'afiliado_nombre', g.nombre_visible,
          'afiliado_dni', g.dni_visible,
          'es_confidencial', g.es_confidencial,
          'obra_social', g.obra_social,
          'ente', g.ente,
          'entidad', g.entidad,
          'circuito', g.circuito,
          'estado', g.estado,
          'fecha_recepcion', g.fecha_recepcion,
          'fecha_autorizacion', g.fecha_autorizacion,
          'fecha_dispensa', g.fecha_dispensa,
          'precio_guia', g.precio_guia,
          'drogueria_adjudicada', g.drogueria,
          'monto_adjudicado', g.monto_adjudicado,
          'cantidad_cotizaciones', (select count(*) from public.cob_cotizaciones c where c.pedido_id = g.id),
          'sur_estado', g.sur_estado,
          'total_sur', g.total_sur,
          'cantidad_items', (select count(*) from public.cob_pedido_items i where i.pedido_id = g.id),
          'primer_item', (
            select jsonb_build_object('descripcion', i.descripcion, 'cantidad', i.cantidad)
            from public.cob_pedido_items i where i.pedido_id = g.id order by i.id limit 1
          ),
          'lugar_entrega', g.lugar_entrega,
          'observaciones', g.observaciones,
          'importado', g.importado
        )
        order by (g.fecha_recepcion - date '2000-01-01') * v_signo, g.numero * v_signo
      ) from pagina g
    ), '[]'::jsonb)
  ) into v_resultado;

  return v_resultado;
end;
$$;

revoke execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) to authenticated;

comment on function public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean) is
  'Bandeja de pedidos de Coberturas (solo lectura, security invoker: decide RLS): una página de filas más total, contadores por estado, indicadores y resumen SUR de lo que cumple los filtros (texto sin tildes ni mayúsculas, circuito, SUR, estado o en_curso). Un confidencial sale con su código y sin DNI y no se encuentra por su nombre ni su DNI. Límite 1 a 500; códigos: datos_invalidos.';
