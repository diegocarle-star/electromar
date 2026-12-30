-- =====================================================================
-- Prestadores: permiso separado edita_prestadores + edición y baja (15/12/2026)
-- Qué hace:
--   1. Permiso nuevo perfiles.edita_prestadores ("Puede editar prestadores").
--      Separado de ver la lista (asignación de la herramienta 'prestadores').
--      Ser admin NO alcanza: lo da otro admin desde Usuarios, nadie se lo
--      cambia a sí mismo (bloquear_autoasignacion) y queda en permiso_eventos.
--   2. private.edita_prestadores() y actualización de private.puede_ver_prestadores()
--      (quien puede editar también puede ver el listado).
--   3. Columnas editado_manualmente, actualizado_por y actualizado_en en
--      public.prestadores para conservar ediciones/observaciones al reimportar Excel.
--   4. prestadores_reemplazar y prestador_crear pasan a exigir private.edita_prestadores();
--      prestadores_reemplazar conserva filas manuales y editadas manualmente.
--   5. Nuevas RPC: public.prestador_editar(p_id, p_datos) y
--      public.prestador_eliminar(p_id) (solo con edita_prestadores).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Permiso perfiles.edita_prestadores + auditoría + bloqueo autoasignación
-- ---------------------------------------------------------------------
alter table public.perfiles
  add column edita_prestadores boolean not null default false;

comment on column public.perfiles.edita_prestadores is
  'Puede crear, editar, agregar observaciones, eliminar y actualizar desde Excel el listado de prestadores. Separado de ver la lista; ser admin no alcanza.';

create or replace function private.edita_prestadores()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and edita_prestadores and activo
  );
$$;
revoke execute on function private.edita_prestadores() from public, anon;
grant execute on function private.edita_prestadores() to authenticated;
comment on function private.edita_prestadores() is
  'Verdadero si quien llama está activo y tiene perfiles.edita_prestadores. Ser admin no alcanza.';

-- Quien puede editar prestadores también puede ver el listado.
create or replace function private.puede_ver_prestadores()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select private.es_admin())
    or (select private.edita_prestadores())
    or (
      (select private.es_activo())
      and exists (
        select 1
        from public.herramientas h
        left join public.perfil_herramientas ph
          on ph.herramienta_id = h.id
         and ph.perfil_id = (select auth.uid())
        where h.slug = 'prestadores'
          and h.activa
          and (h.para_todos or ph.perfil_id is not null)
      )
    );
$$;
revoke execute on function private.puede_ver_prestadores() from public, anon;
grant execute on function private.puede_ver_prestadores() to authenticated;

-- Nadie se cambia sus propios permisos: se suma edita_prestadores.
create or replace function private.bloquear_autoasignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id = (select auth.uid()) and (
       old.carga_recibos       is distinct from new.carga_recibos
    or old.ve_datos_salud      is distinct from new.ve_datos_salud
    or old.habilita_vencidas   is distinct from new.habilita_vencidas
    or old.gestiona_coberturas is distinct from new.gestiona_coberturas
    or old.edita_prestadores   is distinct from new.edita_prestadores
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
  'Impide que alguien con sesión se cambie su propio rol, carga_recibos, ve_datos_salud, habilita_vencidas, gestiona_coberturas, edita_prestadores o debe_cambiar_clave.';

alter table public.permiso_eventos drop constraint permiso_eventos_permiso_check;
alter table public.permiso_eventos
  add constraint permiso_eventos_permiso_check
  check (permiso in ('carga_recibos', 'habilita_vencidas', 'gestiona_coberturas', 'edita_prestadores'));

create or replace function private.registrar_cambio_edita_prestadores()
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
    'edita_prestadores', new.edita_prestadores, new.id, new.usuario, v_uid,
    (select p.usuario from public.perfiles p where p.id = v_uid)
  );
  return new;
end;
$$;
revoke execute on function private.registrar_cambio_edita_prestadores() from public, anon, authenticated;
comment on function private.registrar_cambio_edita_prestadores() is
  'Anota en permiso_eventos cada cambio de perfiles.edita_prestadores (a quién, quién y cuándo).';

create trigger al_cambiar_edita_prestadores
  before update on public.perfiles
  for each row
  when (old.edita_prestadores is distinct from new.edita_prestadores)
  execute function private.registrar_cambio_edita_prestadores();

-- ---------------------------------------------------------------------
-- 2) Seguimiento de ediciones en public.prestadores
-- ---------------------------------------------------------------------
alter table public.prestadores
  add column editado_manualmente boolean not null default false,
  add column actualizado_por     uuid references public.perfiles (id) on delete set null,
  add column actualizado_en      timestamptz;

-- ---------------------------------------------------------------------
-- 3) RPCs actualizadas y nuevas (todas exigen private.edita_prestadores())
-- ---------------------------------------------------------------------
create or replace function public.prestadores_reemplazar(
  p_archivo text,
  p_filas   jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_archivo       text;
  v_total         integer;
  v_autor_nombre  text;
  v_imp_id        bigint;
  v_imp_en        timestamptz;
  v_fila          jsonb;
  v_idx           integer := 0;
  v_nombre        text;
  v_origen        text;
  v_cuit_digitos  text;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  v_archivo := left(btrim(coalesce(p_archivo, '')), 200);
  if v_archivo = '' then
    raise exception 'archivo_invalido';
  end if;

  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'filas_invalidas';
  end if;

  v_total := jsonb_array_length(p_filas);
  if v_total < 1 then
    raise exception 'sin_filas';
  end if;
  if v_total > 2000 then
    raise exception 'demasiadas_filas';
  end if;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  insert into public.prestadores_importaciones (archivo_nombre, cantidad, importado_por, importado_por_nombre)
  values (v_archivo, v_total, v_uid, coalesce(v_autor_nombre, 'Usuario'))
  returning id, importado_en into v_imp_id, v_imp_en;

  -- Reemplaza solo filas de Excel que no hayan sido editadas en el portal;
  -- conserva los cargados a mano y los editados manualmente.
  delete from public.prestadores
  where origen <> 'manual'
    and not editado_manualmente
    and importacion_id is distinct from v_imp_id;

  for v_fila in select value from jsonb_array_elements(p_filas) loop
    if jsonb_typeof(v_fila) <> 'object' then
      raise exception 'fila_invalida';
    end if;

    v_nombre := btrim(coalesce(v_fila->>'nombre', ''));
    if v_nombre = '' or length(v_nombre) > 200 then
      raise exception 'nombre_invalido';
    end if;

    v_origen := btrim(coalesce(v_fila->>'origen', ''));
    if v_origen not in ('prestadores', 'fecliba', 'aclinor', 'prestadores+fecliba') then
      raise exception 'origen_invalido';
    end if;

    v_cuit_digitos := nullif(regexp_replace(coalesce(v_fila->>'cuit_digitos', ''), '\D', '', 'g'), '');
    if v_cuit_digitos is not null and length(v_cuit_digitos) > 20 then
      raise exception 'cuit_invalido';
    end if;

    insert into public.prestadores (
      importacion_id, orden, origen, creado_por,
      nombre, razon_social, cuit, cuit_digitos,
      bienestar_salud, pensando_salud, tiene_bienestar, tiene_pensando, planes_texto,
      red, zona, localidad, provincia, direccion, distrito,
      codigo_prestador, convenio, usuario_presmed, plazo_pago,
      telefonos, mails, ultimo_aumento, contrato_pensando, ambas_firmas,
      carta_adhesion, normas_bs, normas_ps, observaciones
    ) values (
      v_imp_id,
      v_idx,
      v_origen,
      v_uid,
      v_nombre,
      nullif(left(btrim(coalesce(v_fila->>'razon_social', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'cuit', '')), 30), ''),
      v_cuit_digitos,
      nullif(left(btrim(coalesce(v_fila->>'bienestar_salud', '')), 100), ''),
      nullif(left(btrim(coalesce(v_fila->>'pensando_salud', '')), 100), ''),
      coalesce((v_fila->>'tiene_bienestar')::boolean, false),
      coalesce((v_fila->>'tiene_pensando')::boolean, false),
      nullif(left(btrim(coalesce(v_fila->>'planes_texto', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'red', '')), 120), ''),
      nullif(left(btrim(coalesce(v_fila->>'zona', '')), 100), ''),
      nullif(left(btrim(coalesce(v_fila->>'localidad', '')), 120), ''),
      nullif(left(btrim(coalesce(v_fila->>'provincia', '')), 100), ''),
      nullif(left(btrim(coalesce(v_fila->>'direccion', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'distrito', '')), 60), ''),
      nullif(left(btrim(coalesce(v_fila->>'codigo_prestador', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'convenio', '')), 80), ''),
      nullif(left(btrim(coalesce(v_fila->>'usuario_presmed', '')), 80), ''),
      nullif(left(btrim(coalesce(v_fila->>'plazo_pago', '')), 60), ''),
      nullif(left(btrim(coalesce(v_fila->>'telefonos', '')), 150), ''),
      nullif(left(btrim(coalesce(v_fila->>'mails', '')), 500), ''),
      nullif(left(btrim(coalesce(v_fila->>'ultimo_aumento', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'contrato_pensando', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'ambas_firmas', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'carta_adhesion', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'normas_bs', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'normas_ps', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'observaciones', '')), 500), '')
    );

    v_idx := v_idx + 1;
  end loop;

  return jsonb_build_object(
    'importacion_id', v_imp_id,
    'cantidad', v_total,
    'importado_en', v_imp_en
  );
end;
$$;

revoke execute on function public.prestadores_reemplazar(text, jsonb) from public, anon;
grant execute on function public.prestadores_reemplazar(text, jsonb) to authenticated;

create or replace function public.prestador_crear(p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_nombre        text;
  v_cuit_digitos  text;
  v_orden         integer;
  v_id            bigint;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'fila_invalida';
  end if;

  v_nombre := btrim(coalesce(p_datos->>'nombre', ''));
  if v_nombre = '' or length(v_nombre) > 200 then
    raise exception 'nombre_invalido';
  end if;

  v_cuit_digitos := nullif(regexp_replace(coalesce(p_datos->>'cuit_digitos', ''), '\D', '', 'g'), '');
  if v_cuit_digitos is not null and length(v_cuit_digitos) > 20 then
    raise exception 'cuit_invalido';
  end if;

  select coalesce(max(orden) + 1, 0) into v_orden from public.prestadores;

  insert into public.prestadores (
    importacion_id, orden, origen, creado_por,
    nombre, razon_social, cuit, cuit_digitos,
    bienestar_salud, pensando_salud, tiene_bienestar, tiene_pensando, planes_texto,
    red, zona, localidad, provincia, direccion, distrito,
    codigo_prestador, convenio, usuario_presmed, plazo_pago,
    telefonos, mails, ultimo_aumento, contrato_pensando, ambas_firmas,
    carta_adhesion, normas_bs, normas_ps, observaciones
  ) values (
    null,
    v_orden,
    'manual',
    v_uid,
    v_nombre,
    nullif(left(btrim(coalesce(p_datos->>'razon_social', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'cuit', '')), 30), ''),
    v_cuit_digitos,
    nullif(left(btrim(coalesce(p_datos->>'bienestar_salud', '')), 100), ''),
    nullif(left(btrim(coalesce(p_datos->>'pensando_salud', '')), 100), ''),
    coalesce((p_datos->>'tiene_bienestar')::boolean, false),
    coalesce((p_datos->>'tiene_pensando')::boolean, false),
    nullif(left(btrim(coalesce(p_datos->>'planes_texto', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'red', '')), 120), ''),
    nullif(left(btrim(coalesce(p_datos->>'zona', '')), 100), ''),
    nullif(left(btrim(coalesce(p_datos->>'localidad', '')), 120), ''),
    nullif(left(btrim(coalesce(p_datos->>'provincia', '')), 100), ''),
    nullif(left(btrim(coalesce(p_datos->>'direccion', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'distrito', '')), 60), ''),
    nullif(left(btrim(coalesce(p_datos->>'codigo_prestador', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'convenio', '')), 80), ''),
    nullif(left(btrim(coalesce(p_datos->>'usuario_presmed', '')), 80), ''),
    nullif(left(btrim(coalesce(p_datos->>'plazo_pago', '')), 60), ''),
    nullif(left(btrim(coalesce(p_datos->>'telefonos', '')), 150), ''),
    nullif(left(btrim(coalesce(p_datos->>'mails', '')), 500), ''),
    nullif(left(btrim(coalesce(p_datos->>'ultimo_aumento', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'contrato_pensando', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'ambas_firmas', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'carta_adhesion', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'normas_bs', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'normas_ps', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'observaciones', '')), 500), '')
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.prestador_crear(jsonb) from public, anon;
grant execute on function public.prestador_crear(jsonb) to authenticated;

create or replace function public.prestador_editar(
  p_id    bigint,
  p_datos jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_nombre        text;
  v_cuit_digitos  text;
  v_id            bigint;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  if p_id is null or p_id <= 0 then
    raise exception 'prestador_no_encontrado';
  end if;

  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'fila_invalida';
  end if;

  v_nombre := btrim(coalesce(p_datos->>'nombre', ''));
  if v_nombre = '' or length(v_nombre) > 200 then
    raise exception 'nombre_invalido';
  end if;

  v_cuit_digitos := nullif(regexp_replace(coalesce(p_datos->>'cuit_digitos', ''), '\D', '', 'g'), '');
  if v_cuit_digitos is not null and length(v_cuit_digitos) > 20 then
    raise exception 'cuit_invalido';
  end if;

  update public.prestadores
  set
    nombre              = v_nombre,
    razon_social        = nullif(left(btrim(coalesce(p_datos->>'razon_social', '')), 200), ''),
    cuit                = nullif(left(btrim(coalesce(p_datos->>'cuit', '')), 30), ''),
    cuit_digitos        = v_cuit_digitos,
    bienestar_salud     = nullif(left(btrim(coalesce(p_datos->>'bienestar_salud', '')), 100), ''),
    pensando_salud      = nullif(left(btrim(coalesce(p_datos->>'pensando_salud', '')), 100), ''),
    tiene_bienestar     = coalesce((p_datos->>'tiene_bienestar')::boolean, false),
    tiene_pensando      = coalesce((p_datos->>'tiene_pensando')::boolean, false),
    planes_texto        = nullif(left(btrim(coalesce(p_datos->>'planes_texto', '')), 200), ''),
    red                 = nullif(left(btrim(coalesce(p_datos->>'red', '')), 120), ''),
    zona                = nullif(left(btrim(coalesce(p_datos->>'zona', '')), 100), ''),
    localidad           = nullif(left(btrim(coalesce(p_datos->>'localidad', '')), 120), ''),
    provincia           = nullif(left(btrim(coalesce(p_datos->>'provincia', '')), 100), ''),
    direccion           = nullif(left(btrim(coalesce(p_datos->>'direccion', '')), 200), ''),
    distrito            = nullif(left(btrim(coalesce(p_datos->>'distrito', '')), 60), ''),
    codigo_prestador    = nullif(left(btrim(coalesce(p_datos->>'codigo_prestador', '')), 40), ''),
    convenio            = nullif(left(btrim(coalesce(p_datos->>'convenio', '')), 80), ''),
    usuario_presmed     = nullif(left(btrim(coalesce(p_datos->>'usuario_presmed', '')), 80), ''),
    plazo_pago          = nullif(left(btrim(coalesce(p_datos->>'plazo_pago', '')), 60), ''),
    telefonos           = nullif(left(btrim(coalesce(p_datos->>'telefonos', '')), 150), ''),
    mails               = nullif(left(btrim(coalesce(p_datos->>'mails', '')), 500), ''),
    ultimo_aumento      = nullif(left(btrim(coalesce(p_datos->>'ultimo_aumento', '')), 40), ''),
    contrato_pensando   = nullif(left(btrim(coalesce(p_datos->>'contrato_pensando', '')), 40), ''),
    ambas_firmas        = nullif(left(btrim(coalesce(p_datos->>'ambas_firmas', '')), 40), ''),
    carta_adhesion      = nullif(left(btrim(coalesce(p_datos->>'carta_adhesion', '')), 40), ''),
    normas_bs           = nullif(left(btrim(coalesce(p_datos->>'normas_bs', '')), 40), ''),
    normas_ps           = nullif(left(btrim(coalesce(p_datos->>'normas_ps', '')), 40), ''),
    observaciones       = nullif(left(btrim(coalesce(p_datos->>'observaciones', '')), 500), ''),
    editado_manualmente = true,
    actualizado_por     = v_uid,
    actualizado_en      = now()
  where id = p_id
  returning id into v_id;

  if v_id is null then
    raise exception 'prestador_no_encontrado';
  end if;

  return v_id;
end;
$$;

revoke execute on function public.prestador_editar(bigint, jsonb) from public, anon;
grant execute on function public.prestador_editar(bigint, jsonb) to authenticated;
comment on function public.prestador_editar(bigint, jsonb) is
  'Edita cualquier prestador y sus observaciones (marca editado_manualmente = true). Solo con perfiles.edita_prestadores.';

create or replace function public.prestador_eliminar(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_borrados integer;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  if p_id is null or p_id <= 0 then
    raise exception 'prestador_no_encontrado';
  end if;

  delete from public.prestadores where id = p_id;
  get diagnostics v_borrados = row_count;
  if v_borrados = 0 then
    raise exception 'prestador_no_encontrado';
  end if;
end;
$$;

revoke execute on function public.prestador_eliminar(bigint) from public, anon;
grant execute on function public.prestador_eliminar(bigint) to authenticated;
comment on function public.prestador_eliminar(bigint) is
  'Elimina un prestador del listado. Solo con perfiles.edita_prestadores.';
