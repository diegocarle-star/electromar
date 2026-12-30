-- =====================================================================
-- Cartilla médica y Farmacias dentro de Prestadores (23/12/2026)
-- Plan: docs/PLAN_CARTILLA_PRESTADORES.md.
-- Qué hace:
--   1. Agrega public.prestadores.publica_en_cartilla (boolean default true)
--      y actualiza private.prestador_diff_abm + prestador_crear,
--      prestador_editar y prestadores_reemplazar para soportarla.
--   2. Crea las tablas public.cartilla_importaciones, public.cartilla_sedes
--      y public.cartilla_abm (append-only), todas con RLS activo:
--      lectura solo para quienes pueden ver Prestadores
--      (private.puede_ver_prestadores()); escritura EXCLUSIVA por RPC
--      para usuarios internos activos con perfiles.edita_prestadores
--      (private.edita_prestadores(), ser admin no alcanza).
--   3. Crea las RPC públicas:
--      - public.cartilla_reemplazar(p_archivo, p_sedes)
--      - public.cartilla_sede_crear(p_datos)
--      - public.cartilla_sede_editar(p_id, p_datos)
--      - public.cartilla_sede_eliminar(p_id)
--
-- Publicación: solo AGREGA una columna con default, 3 tablas nuevas,
-- índices y funciones. Compatible con versiones anteriores.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Extensión mínima en public.prestadores: publica_en_cartilla
-- ---------------------------------------------------------------------
alter table public.prestadores
  add column publica_en_cartilla boolean not null default true;

comment on column public.prestadores.publica_en_cartilla is
  'Indica si el prestador se publica en la cartilla (false para asociaciones de anestesia u otros que no publican).';

create or replace function private.prestador_diff_abm(
  p_antes   public.prestadores,
  p_despues public.prestadores
)
returns table (cambios jsonb, resumen text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_lista   jsonb := '[]'::jsonb;
  v_partes  text[] := '{}';
  v_etq     text;
  v_a       text;
  v_d       text;
  v_campos  text[][];
  v_par     text[];
begin
  v_campos := array[
    array['Nombre', p_antes.nombre, p_despues.nombre],
    array['Razón social', p_antes.razon_social, p_despues.razon_social],
    array['CUIT', p_antes.cuit, p_despues.cuit],
    array['Nro. Prestador (Presmed)', p_antes.codigo_prestador, p_despues.codigo_prestador],
    array['Nro. Convenio', p_antes.convenio, p_despues.convenio],
    array['Usuario Presmed', p_antes.usuario_presmed, p_despues.usuario_presmed],
    array['Red', p_antes.red, p_despues.red],
    array[
      'Publica en cartilla',
      case when p_antes.publica_en_cartilla is null then null when p_antes.publica_en_cartilla then 'Sí' else 'No' end,
      case when p_despues.publica_en_cartilla is null then null when p_despues.publica_en_cartilla then 'Sí' else 'No' end
    ],
    array['Bienestar Salud', p_antes.bienestar_salud, p_despues.bienestar_salud],
    array['Pensando Salud', p_antes.pensando_salud, p_despues.pensando_salud],
    array['Planes en red', p_antes.planes_texto, p_despues.planes_texto],
    array['Plazo de pago', p_antes.plazo_pago, p_despues.plazo_pago],
    array['Provincia', p_antes.provincia, p_despues.provincia],
    array['Zona', p_antes.zona, p_despues.zona],
    array['Localidad', p_antes.localidad, p_despues.localidad],
    array['Distrito', p_antes.distrito, p_despues.distrito],
    array['Dirección', p_antes.direccion, p_despues.direccion],
    array['Teléfonos', p_antes.telefonos, p_despues.telefonos],
    array['Correo · Convenios', p_antes.mail_convenios, p_despues.mail_convenios],
    array['Correo · Facturación', p_antes.mail_facturacion, p_despues.mail_facturacion],
    array['Correo · Pagos', p_antes.mail_pagos, p_despues.mail_pagos],
    array['Correo · Autorizaciones', p_antes.mail_autorizaciones, p_despues.mail_autorizaciones],
    array['Correo · Internación / Admisión', p_antes.mail_internacion, p_despues.mail_internacion],
    array['Correos generales', p_antes.mails, p_despues.mails],
    array['Banco', p_antes.banco, p_despues.banco],
    array['CBU', p_antes.cbu, p_despues.cbu],
    array['Último aumento', p_antes.ultimo_aumento, p_despues.ultimo_aumento],
    array['Contrato Pensando', p_antes.contrato_pensando, p_despues.contrato_pensando],
    array['Ambas firmas', p_antes.ambas_firmas, p_despues.ambas_firmas],
    array['Carta de adhesión', p_antes.carta_adhesion, p_despues.carta_adhesion],
    array['Normas nuevas BS', p_antes.normas_bs, p_despues.normas_bs],
    array['Normas nuevas PS', p_antes.normas_ps, p_despues.normas_ps],
    array['Observaciones', p_antes.observaciones, p_despues.observaciones]
  ];

  foreach v_par slice 1 in array v_campos loop
    v_etq := v_par[1];
    v_a := nullif(btrim(coalesce(v_par[2], '')), '');
    v_d := nullif(btrim(coalesce(v_par[3], '')), '');
    if v_a is distinct from v_d then
      v_lista := v_lista || jsonb_build_array(
        jsonb_build_object('campo', v_etq, 'antes', v_a, 'despues', v_d)
      );
      if v_a is null then
        v_partes := array_append(v_partes, v_etq || ': ' || v_d);
      elsif v_d is null then
        v_partes := array_append(v_partes, v_etq || ': ' || v_a || ' → (vacío)');
      else
        v_partes := array_append(v_partes, v_etq || ': ' || v_a || ' → ' || v_d);
      end if;
    end if;
  end loop;

  cambios := v_lista;
  resumen := array_to_string(v_partes, ' | ');
  return next;
end;
$$;
revoke execute on function private.prestador_diff_abm(public.prestadores, public.prestadores) from public, anon, authenticated;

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
      telefonos, mails,
      mail_convenios, mail_facturacion, mail_pagos, mail_autorizaciones, mail_internacion,
      banco, cbu,
      ultimo_aumento, contrato_pensando, ambas_firmas,
      carta_adhesion, normas_bs, normas_ps, observaciones,
      publica_en_cartilla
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
      nullif(left(btrim(coalesce(v_fila->>'mail_convenios', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'mail_facturacion', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'mail_pagos', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'mail_autorizaciones', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'mail_internacion', '')), 200), ''),
      nullif(left(btrim(coalesce(v_fila->>'banco', '')), 120), ''),
      nullif(left(btrim(coalesce(v_fila->>'cbu', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'ultimo_aumento', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'contrato_pensando', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'ambas_firmas', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'carta_adhesion', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'normas_bs', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'normas_ps', '')), 40), ''),
      nullif(left(btrim(coalesce(v_fila->>'observaciones', '')), 500), ''),
      coalesce((v_fila->>'publica_en_cartilla')::boolean, true)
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
  v_autor_nombre  text;
  v_nombre        text;
  v_cuit_digitos  text;
  v_orden         integer;
  v_nuevo         public.prestadores;
  v_vacio         public.prestadores;
  v_diff          record;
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

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  select coalesce(max(orden) + 1, 0) into v_orden from public.prestadores;

  insert into public.prestadores (
    importacion_id, orden, origen, creado_por,
    nombre, razon_social, cuit, cuit_digitos,
    bienestar_salud, pensando_salud, tiene_bienestar, tiene_pensando, planes_texto,
    red, zona, localidad, provincia, direccion, distrito,
    codigo_prestador, convenio, usuario_presmed, plazo_pago,
    telefonos, mails,
    mail_convenios, mail_facturacion, mail_pagos, mail_autorizaciones, mail_internacion,
    banco, cbu,
    ultimo_aumento, contrato_pensando, ambas_firmas,
    carta_adhesion, normas_bs, normas_ps, observaciones,
    publica_en_cartilla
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
    nullif(left(btrim(coalesce(p_datos->>'mail_convenios', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'mail_facturacion', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'mail_pagos', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'mail_autorizaciones', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'mail_internacion', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'banco', '')), 120), ''),
    nullif(left(btrim(coalesce(p_datos->>'cbu', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'ultimo_aumento', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'contrato_pensando', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'ambas_firmas', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'carta_adhesion', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'normas_bs', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'normas_ps', '')), 40), ''),
    nullif(left(btrim(coalesce(p_datos->>'observaciones', '')), 500), ''),
    coalesce((p_datos->>'publica_en_cartilla')::boolean, true)
  )
  returning * into v_nuevo;

  select * into v_diff from private.prestador_diff_abm(v_vacio, v_nuevo);

  insert into public.prestadores_abm (
    prestador_id, tipo, codigo_prestador, convenio, prestador_nombre, cuit,
    cambios, resumen, usuario_id, usuario_nombre
  ) values (
    v_nuevo.id, 'ALTA', v_nuevo.codigo_prestador, v_nuevo.convenio, v_nuevo.nombre, v_nuevo.cuit,
    v_diff.cambios, coalesce(nullif(v_diff.resumen, ''), 'Alta de prestador'),
    v_uid, coalesce(v_autor_nombre, 'Usuario')
  );

  return v_nuevo.id;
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
  v_autor_nombre  text;
  v_nombre        text;
  v_cuit_digitos  text;
  v_antes         public.prestadores;
  v_despues       public.prestadores;
  v_diff          record;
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

  select * into v_antes from public.prestadores where id = p_id;
  if not found then
    raise exception 'prestador_no_encontrado';
  end if;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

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
    mail_convenios      = nullif(left(btrim(coalesce(p_datos->>'mail_convenios', '')), 200), ''),
    mail_facturacion    = nullif(left(btrim(coalesce(p_datos->>'mail_facturacion', '')), 200), ''),
    mail_pagos          = nullif(left(btrim(coalesce(p_datos->>'mail_pagos', '')), 200), ''),
    mail_autorizaciones = nullif(left(btrim(coalesce(p_datos->>'mail_autorizaciones', '')), 200), ''),
    mail_internacion    = nullif(left(btrim(coalesce(p_datos->>'mail_internacion', '')), 200), ''),
    banco               = nullif(left(btrim(coalesce(p_datos->>'banco', '')), 120), ''),
    cbu                 = nullif(left(btrim(coalesce(p_datos->>'cbu', '')), 40), ''),
    ultimo_aumento      = nullif(left(btrim(coalesce(p_datos->>'ultimo_aumento', '')), 40), ''),
    contrato_pensando   = nullif(left(btrim(coalesce(p_datos->>'contrato_pensando', '')), 40), ''),
    ambas_firmas        = nullif(left(btrim(coalesce(p_datos->>'ambas_firmas', '')), 40), ''),
    carta_adhesion      = nullif(left(btrim(coalesce(p_datos->>'carta_adhesion', '')), 40), ''),
    normas_bs           = nullif(left(btrim(coalesce(p_datos->>'normas_bs', '')), 40), ''),
    normas_ps           = nullif(left(btrim(coalesce(p_datos->>'normas_ps', '')), 40), ''),
    observaciones       = nullif(left(btrim(coalesce(p_datos->>'observaciones', '')), 500), ''),
    publica_en_cartilla = coalesce((p_datos->>'publica_en_cartilla')::boolean, v_antes.publica_en_cartilla, true),
    editado_manualmente = true,
    actualizado_por     = v_uid,
    actualizado_en      = now()
  where id = p_id
  returning * into v_despues;

  select * into v_diff from private.prestador_diff_abm(v_antes, v_despues);

  if jsonb_array_length(v_diff.cambios) > 0 then
    insert into public.prestadores_abm (
      prestador_id, tipo, codigo_prestador, convenio, prestador_nombre, cuit,
      cambios, resumen, usuario_id, usuario_nombre
    ) values (
      v_despues.id,
      'MODIFICACION',
      coalesce(v_despues.codigo_prestador, v_antes.codigo_prestador),
      coalesce(v_despues.convenio, v_antes.convenio),
      v_despues.nombre,
      coalesce(v_despues.cuit, v_antes.cuit),
      v_diff.cambios,
      v_diff.resumen,
      v_uid,
      coalesce(v_autor_nombre, 'Usuario')
    );
  end if;

  return v_despues.id;
end;
$$;

revoke execute on function public.prestador_editar(bigint, jsonb) from public, anon;
grant execute on function public.prestador_editar(bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 2) Tabla de auditoría de importaciones de Cartilla
-- ---------------------------------------------------------------------
create table public.cartilla_importaciones (
  id                   bigint generated always as identity primary key,
  archivo_nombre       text not null check (length(btrim(archivo_nombre)) between 1 and 200),
  cantidad_medica      integer not null default 0 check (cantidad_medica >= 0 and cantidad_medica <= 5000),
  cantidad_farmacias   integer not null default 0 check (cantidad_farmacias >= 0 and cantidad_farmacias <= 5000),
  cuits_archivo        integer not null default 0 check (cuits_archivo >= 0),
  cuits_individual     integer not null default 0 check (cuits_individual >= 0),
  cuits_red            integer not null default 0 check (cuits_red >= 0),
  sin_cuit             integer not null default 0 check (sin_cuit >= 0),
  importado_por        uuid references public.perfiles (id) on delete set null,
  importado_por_nombre text not null,
  importado_en         timestamptz not null default now()
);

comment on table public.cartilla_importaciones is
  'Registro de cada actualización de la Cartilla médica y Farmacias desde Excel. Solo se escribe por cartilla_reemplazar.';

create index cartilla_importaciones_en_idx
  on public.cartilla_importaciones (importado_en desc, id desc);

alter table public.cartilla_importaciones enable row level security;
revoke all on public.cartilla_importaciones from public, anon, authenticated;
grant select on public.cartilla_importaciones to authenticated;

create policy "cartilla_importaciones: leer si puede ver prestadores"
  on public.cartilla_importaciones
  for select to authenticated
  using ((select private.puede_ver_prestadores()));

-- ---------------------------------------------------------------------
-- 3) Tabla de sedes de Cartilla médica y Farmacias
-- ---------------------------------------------------------------------
create table public.cartilla_sedes (
  id                  bigint generated always as identity primary key,
  importacion_id      bigint references public.cartilla_importaciones (id) on delete set null,
  orden               integer not null default 0 check (orden >= 0),
  tipo                text not null check (tipo in ('medica', 'farmacia')),
  origen              text not null check (origen in ('cartilla', 'manual')),
  prestador_id        bigint references public.prestadores (id) on delete set null,
  razon_social        text not null check (length(btrim(razon_social)) between 1 and 200),
  cuit                text,
  cuit_digitos        text,
  cuit_origen         text check (cuit_origen is null or cuit_origen in ('archivo', 'individual', 'red', 'manual')),
  direccion           text,
  zona                text,
  localidad           text,
  provincia           text,
  telefono1           text,
  telefono2           text,
  planes_bienestar    text,
  planes_pensando     text,
  tiene_bienestar     boolean not null default false,
  tiene_pensando      boolean not null default false,
  red                 text,
  servicios           jsonb not null default '[]'::jsonb check (jsonb_typeof(servicios) = 'array'),
  observaciones       text,
  editado_manualmente boolean not null default false,
  creado_por          uuid references public.perfiles (id) on delete set null,
  actualizado_por     uuid references public.perfiles (id) on delete set null,
  actualizado_en      timestamptz
);

comment on table public.cartilla_sedes is
  'Sedes de Cartilla médica (tipo = medica, servicios agrupados en jsonb) y Farmacias (tipo = farmacia). Escritura exclusiva por RPC cartilla_*.';

create index cartilla_sedes_tipo_orden_idx on public.cartilla_sedes (tipo, orden);
create index cartilla_sedes_prestador_idx on public.cartilla_sedes (prestador_id) where prestador_id is not null;
create index cartilla_sedes_cuit_digitos_idx on public.cartilla_sedes (cuit_digitos) where cuit_digitos is not null;
create index cartilla_sedes_provincia_idx on public.cartilla_sedes (provincia);
create index cartilla_sedes_red_idx on public.cartilla_sedes (red);

alter table public.cartilla_sedes enable row level security;
revoke all on public.cartilla_sedes from public, anon, authenticated;
grant select on public.cartilla_sedes to authenticated;

create policy "cartilla_sedes: leer si puede ver prestadores"
  on public.cartilla_sedes
  for select to authenticated
  using ((select private.puede_ver_prestadores()));

-- ---------------------------------------------------------------------
-- 4) Tabla append-only public.cartilla_abm
-- ---------------------------------------------------------------------
create table public.cartilla_abm (
  id              bigint generated always as identity primary key,
  sede_id         bigint references public.cartilla_sedes (id) on delete set null,
  ambito          text not null check (ambito in ('medica', 'farmacia')),
  tipo            text not null check (tipo in ('ALTA', 'MODIFICACION', 'BAJA')),
  razon_social    text not null,
  cuit            text,
  localidad       text,
  red             text,
  cambios         jsonb not null default '[]'::jsonb,
  resumen         text not null,
  usuario_id      uuid references public.perfiles (id) on delete set null,
  usuario_nombre  text not null,
  creado_en       timestamptz not null default now()
);

comment on table public.cartilla_abm is
  'Registro inmutable de Altas, Bajas y Modificaciones de Cartilla médica y Farmacias. Solo lo escriben las RPC cartilla_sede_*.';

create index cartilla_abm_creado_idx on public.cartilla_abm (creado_en desc, id desc);
create index cartilla_abm_ambito_tipo_idx on public.cartilla_abm (ambito, tipo);

alter table public.cartilla_abm enable row level security;
revoke all on public.cartilla_abm from public, anon, authenticated;
grant select on public.cartilla_abm to authenticated;

create policy "cartilla_abm: leer si puede ver prestadores"
  on public.cartilla_abm
  for select to authenticated
  using ((select private.puede_ver_prestadores()));

-- ---------------------------------------------------------------------
-- 5) Auxiliares privados: normalización de servicios y diff ABM
-- ---------------------------------------------------------------------
create or replace function private.cartilla_normalizar_servicios(p_servicios jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item      jsonb;
  v_rubro     text;
  v_tipo      text;
  v_esp       text;
  v_clave     text;
  v_vistos    text[] := '{}';
  v_out       jsonb := '[]'::jsonb;
begin
  if p_servicios is null or jsonb_typeof(p_servicios) <> 'array' then
    return '[]'::jsonb;
  end if;

  if jsonb_array_length(p_servicios) > 300 then
    raise exception 'demasiados_servicios';
  end if;

  for v_item in select value from jsonb_array_elements(p_servicios) loop
    if jsonb_typeof(v_item) <> 'object' then
      continue;
    end if;
    v_rubro := nullif(left(btrim(coalesce(v_item->>'rubro', '')), 120), '');
    v_tipo := nullif(left(btrim(coalesce(v_item->>'tipoServicio', v_item->>'tipo_servicio', '')), 120), '');
    v_esp := nullif(left(btrim(coalesce(v_item->>'especialidad', '')), 160), '');

    if v_rubro is null and v_tipo is null and v_esp is null then
      continue;
    end if;

    v_clave := lower(coalesce(v_rubro, '')) || '|' || lower(coalesce(v_tipo, '')) || '|' || lower(coalesce(v_esp, ''));
    if v_clave = any(v_vistos) then
      continue;
    end if;
    v_vistos := array_append(v_vistos, v_clave);

    v_out := v_out || jsonb_build_array(
      jsonb_build_object(
        'rubro', v_rubro,
        'tipoServicio', v_tipo,
        'especialidad', v_esp
      )
    );
  end loop;

  return v_out;
end;
$$;
revoke execute on function private.cartilla_normalizar_servicios(jsonb) from public, anon, authenticated;

create or replace function private.cartilla_servicios_texto(p_servicios jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_partes text[];
begin
  if p_servicios is null or jsonb_typeof(p_servicios) <> 'array' or jsonb_array_length(p_servicios) = 0 then
    return null;
  end if;

  select array_agg(
    array_to_string(
      array_remove(
        array[
          nullif(btrim(coalesce(elem->>'rubro', '')), ''),
          nullif(btrim(coalesce(elem->>'tipoServicio', '')), ''),
          nullif(btrim(coalesce(elem->>'especialidad', '')), '')
        ],
        null
      ),
      ' / '
    )
    order by
      coalesce(elem->>'rubro', ''),
      coalesce(elem->>'tipoServicio', ''),
      coalesce(elem->>'especialidad', '')
  )
    into v_partes
  from jsonb_array_elements(p_servicios) as elem;

  return nullif(array_to_string(v_partes, '; '), '');
end;
$$;
revoke execute on function private.cartilla_servicios_texto(jsonb) from public, anon, authenticated;

create or replace function private.cartilla_diff_abm(
  p_antes   public.cartilla_sedes,
  p_despues public.cartilla_sedes
)
returns table (cambios jsonb, resumen text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_lista   jsonb := '[]'::jsonb;
  v_partes  text[] := '{}';
  v_etq     text;
  v_a       text;
  v_d       text;
  v_campos  text[][];
  v_par     text[];
begin
  v_campos := array[
    array['Razón social', p_antes.razon_social, p_despues.razon_social],
    array['CUIT', p_antes.cuit, p_despues.cuit],
    array['Red', p_antes.red, p_despues.red],
    array['Dirección', p_antes.direccion, p_despues.direccion],
    array['Zona', p_antes.zona, p_despues.zona],
    array['Localidad', p_antes.localidad, p_despues.localidad],
    array['Provincia', p_antes.provincia, p_despues.provincia],
    array['Teléfono 1', p_antes.telefono1, p_despues.telefono1],
    array['Teléfono 2', p_antes.telefono2, p_despues.telefono2],
    array['Planes Bienestar', p_antes.planes_bienestar, p_despues.planes_bienestar],
    array['Planes Pensando', p_antes.planes_pensando, p_despues.planes_pensando],
    array['Especialidades y servicios', private.cartilla_servicios_texto(p_antes.servicios), private.cartilla_servicios_texto(p_despues.servicios)],
    array['Observaciones', p_antes.observaciones, p_despues.observaciones]
  ];

  foreach v_par slice 1 in array v_campos loop
    v_etq := v_par[1];
    v_a := nullif(btrim(coalesce(v_par[2], '')), '');
    v_d := nullif(btrim(coalesce(v_par[3], '')), '');
    if v_a is distinct from v_d then
      v_lista := v_lista || jsonb_build_array(
        jsonb_build_object('campo', v_etq, 'antes', v_a, 'despues', v_d)
      );
      if v_a is null then
        v_partes := array_append(v_partes, v_etq || ': ' || v_d);
      elsif v_d is null then
        v_partes := array_append(v_partes, v_etq || ': ' || v_a || ' → (vacío)');
      else
        v_partes := array_append(v_partes, v_etq || ': ' || v_a || ' → ' || v_d);
      end if;
    end if;
  end loop;

  cambios := v_lista;
  resumen := array_to_string(v_partes, ' | ');
  return next;
end;
$$;
revoke execute on function private.cartilla_diff_abm(public.cartilla_sedes, public.cartilla_sedes) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6) RPC cartilla_reemplazar: reemplazo atómico desde Excel
--    Conserva sedes manuales y editadas manualmente.
-- ---------------------------------------------------------------------
create or replace function public.cartilla_reemplazar(
  p_archivo text,
  p_sedes   jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid              uuid := (select auth.uid());
  v_archivo          text;
  v_total            integer;
  v_autor_nombre     text;
  v_imp_id           bigint;
  v_imp_en           timestamptz;
  v_sede             jsonb;
  v_idx_medica       integer := 0;
  v_idx_farmacia     integer := 0;
  v_orden            integer;
  v_tipo             text;
  v_razon            text;
  v_cuit             text;
  v_cuit_digitos     text;
  v_cuit_origen      text;
  v_prestador_id     bigint;
  v_servicios        jsonb;
  v_cant_medica      integer := 0;
  v_cant_farmacias   integer := 0;
  v_cuits_archivo    integer := 0;
  v_cuits_individual integer := 0;
  v_cuits_red        integer := 0;
  v_sin_cuit         integer := 0;
  v_hay_medica       boolean := false;
  v_hay_farmacia     boolean := false;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  v_archivo := left(btrim(coalesce(p_archivo, '')), 200);
  if v_archivo = '' then
    raise exception 'archivo_invalido';
  end if;

  if p_sedes is null or jsonb_typeof(p_sedes) <> 'array' then
    raise exception 'filas_invalidas';
  end if;

  v_total := jsonb_array_length(p_sedes);
  if v_total < 1 then
    raise exception 'sin_filas';
  end if;
  if v_total > 5000 then
    raise exception 'demasiadas_filas';
  end if;

  -- Detectamos qué ámbitos vienen en el archivo para no borrar un ámbito si el Excel solo trajo el otro.
  for v_sede in select value from jsonb_array_elements(p_sedes) loop
    if jsonb_typeof(v_sede) <> 'object' then
      raise exception 'fila_invalida';
    end if;
    v_tipo := btrim(coalesce(v_sede->>'tipo', ''));
    if v_tipo = 'medica' then
      v_hay_medica := true;
    elsif v_tipo = 'farmacia' then
      v_hay_farmacia := true;
    else
      raise exception 'tipo_cartilla_invalido';
    end if;
  end loop;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  insert into public.cartilla_importaciones (
    archivo_nombre, importado_por, importado_por_nombre
  ) values (
    v_archivo, v_uid, coalesce(v_autor_nombre, 'Usuario')
  )
  returning id, importado_en into v_imp_id, v_imp_en;

  if v_hay_medica then
    delete from public.cartilla_sedes
    where tipo = 'medica'
      and origen <> 'manual'
      and not editado_manualmente
      and importacion_id is distinct from v_imp_id;
  end if;

  if v_hay_farmacia then
    delete from public.cartilla_sedes
    where tipo = 'farmacia'
      and origen <> 'manual'
      and not editado_manualmente
      and importacion_id is distinct from v_imp_id;
  end if;

  for v_sede in select value from jsonb_array_elements(p_sedes) loop
    v_tipo := btrim(coalesce(v_sede->>'tipo', ''));
    v_razon := btrim(coalesce(v_sede->>'razon_social', ''));
    if v_razon = '' or length(v_razon) > 200 then
      raise exception 'nombre_invalido';
    end if;

    v_cuit := nullif(left(btrim(coalesce(v_sede->>'cuit', '')), 30), '');
    v_cuit_digitos := nullif(regexp_replace(coalesce(v_sede->>'cuit_digitos', ''), '\D', '', 'g'), '');
    if v_cuit_digitos is not null and length(v_cuit_digitos) > 20 then
      raise exception 'cuit_invalido';
    end if;

    v_cuit_origen := nullif(btrim(coalesce(v_sede->>'cuit_origen', '')), '');
    if v_cuit is null then
      v_cuit_origen := null;
    elsif v_cuit_origen not in ('archivo', 'individual', 'red', 'manual') then
      v_cuit_origen := 'archivo';
    end if;

    -- Verifica que el prestador vinculado siga existiendo en public.prestadores.
    v_prestador_id := null;
    if coalesce(v_sede->>'prestador_id', '') ~ '^\d+$' then
      select p.id into v_prestador_id
      from public.prestadores p
      where p.id = (v_sede->>'prestador_id')::bigint;
    end if;

    if v_tipo = 'medica' then
      v_servicios := private.cartilla_normalizar_servicios(v_sede->'servicios');
      v_orden := v_idx_medica;
      v_idx_medica := v_idx_medica + 1;
      v_cant_medica := v_cant_medica + 1;
    else
      v_servicios := '[]'::jsonb;
      v_orden := v_idx_farmacia;
      v_idx_farmacia := v_idx_farmacia + 1;
      v_cant_farmacias := v_cant_farmacias + 1;
    end if;

    if v_cuit is null then
      v_sin_cuit := v_sin_cuit + 1;
    elsif v_cuit_origen = 'individual' then
      v_cuits_individual := v_cuits_individual + 1;
    elsif v_cuit_origen = 'red' then
      v_cuits_red := v_cuits_red + 1;
    else
      v_cuits_archivo := v_cuits_archivo + 1;
    end if;

    insert into public.cartilla_sedes (
      importacion_id, orden, tipo, origen, prestador_id, creado_por,
      razon_social, cuit, cuit_digitos, cuit_origen,
      direccion, zona, localidad, provincia, telefono1, telefono2,
      planes_bienestar, planes_pensando, tiene_bienestar, tiene_pensando,
      red, servicios, observaciones
    ) values (
      v_imp_id,
      v_orden,
      v_tipo,
      'cartilla',
      v_prestador_id,
      v_uid,
      v_razon,
      v_cuit,
      v_cuit_digitos,
      v_cuit_origen,
      nullif(left(btrim(coalesce(v_sede->>'direccion', '')), 250), ''),
      nullif(left(btrim(coalesce(v_sede->>'zona', '')), 120), ''),
      nullif(left(btrim(coalesce(v_sede->>'localidad', '')), 120), ''),
      nullif(left(btrim(coalesce(v_sede->>'provincia', '')), 100), ''),
      nullif(left(btrim(coalesce(v_sede->>'telefono1', '')), 200), ''),
      nullif(left(btrim(coalesce(v_sede->>'telefono2', '')), 250), ''),
      nullif(left(btrim(coalesce(v_sede->>'planes_bienestar', '')), 120), ''),
      nullif(left(btrim(coalesce(v_sede->>'planes_pensando', '')), 120), ''),
      coalesce((v_sede->>'tiene_bienestar')::boolean, false),
      coalesce((v_sede->>'tiene_pensando')::boolean, false),
      nullif(left(btrim(coalesce(v_sede->>'red', '')), 120), ''),
      v_servicios,
      nullif(left(btrim(coalesce(v_sede->>'observaciones', '')), 500), '')
    );
  end loop;

  update public.cartilla_importaciones
  set
    cantidad_medica    = v_cant_medica,
    cantidad_farmacias = v_cant_farmacias,
    cuits_archivo      = v_cuits_archivo,
    cuits_individual   = v_cuits_individual,
    cuits_red          = v_cuits_red,
    sin_cuit           = v_sin_cuit
  where id = v_imp_id;

  return jsonb_build_object(
    'importacion_id', v_imp_id,
    'cantidad_medica', v_cant_medica,
    'cantidad_farmacias', v_cant_farmacias,
    'cuits_archivo', v_cuits_archivo,
    'cuits_individual', v_cuits_individual,
    'cuits_red', v_cuits_red,
    'sin_cuit', v_sin_cuit,
    'importado_en', v_imp_en
  );
end;
$$;

revoke execute on function public.cartilla_reemplazar(text, jsonb) from public, anon;
grant execute on function public.cartilla_reemplazar(text, jsonb) to authenticated;
comment on function public.cartilla_reemplazar(text, jsonb) is
  'Reemplaza las sedes importadas de Cartilla médica y/o Farmacias desde Excel, conservando manuales y editadas. Solo con perfiles.edita_prestadores.';

-- ---------------------------------------------------------------------
-- 7) RPCs ABM manual de Cartilla médica y Farmacias
-- ---------------------------------------------------------------------
create or replace function public.cartilla_sede_crear(p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_autor_nombre  text;
  v_tipo          text;
  v_razon         text;
  v_cuit          text;
  v_cuit_digitos  text;
  v_cuit_origen   text;
  v_prestador_id  bigint;
  v_servicios     jsonb;
  v_orden         integer;
  v_nuevo         public.cartilla_sedes;
  v_vacio         public.cartilla_sedes;
  v_diff          record;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'fila_invalida';
  end if;

  v_tipo := btrim(coalesce(p_datos->>'tipo', ''));
  if v_tipo not in ('medica', 'farmacia') then
    raise exception 'tipo_cartilla_invalido';
  end if;

  v_razon := btrim(coalesce(p_datos->>'razon_social', ''));
  if v_razon = '' or length(v_razon) > 200 then
    raise exception 'nombre_invalido';
  end if;

  v_cuit := nullif(left(btrim(coalesce(p_datos->>'cuit', '')), 30), '');
  v_cuit_digitos := nullif(regexp_replace(coalesce(p_datos->>'cuit_digitos', ''), '\D', '', 'g'), '');
  if v_cuit_digitos is not null and length(v_cuit_digitos) > 20 then
    raise exception 'cuit_invalido';
  end if;

  v_cuit_origen := nullif(btrim(coalesce(p_datos->>'cuit_origen', '')), '');
  if v_cuit is null then
    v_cuit_origen := null;
  elsif v_cuit_origen not in ('archivo', 'individual', 'red', 'manual') then
    v_cuit_origen := 'manual';
  end if;

  v_prestador_id := null;
  if coalesce(p_datos->>'prestador_id', '') ~ '^\d+$' then
    select p.id into v_prestador_id
    from public.prestadores p
    where p.id = (p_datos->>'prestador_id')::bigint;
  end if;

  v_servicios := case
    when v_tipo = 'medica' then private.cartilla_normalizar_servicios(p_datos->'servicios')
    else '[]'::jsonb
  end;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  select coalesce(max(orden) + 1, 0) into v_orden
  from public.cartilla_sedes
  where tipo = v_tipo;

  insert into public.cartilla_sedes (
    importacion_id, orden, tipo, origen, prestador_id, creado_por,
    razon_social, cuit, cuit_digitos, cuit_origen,
    direccion, zona, localidad, provincia, telefono1, telefono2,
    planes_bienestar, planes_pensando, tiene_bienestar, tiene_pensando,
    red, servicios, observaciones
  ) values (
    null,
    v_orden,
    v_tipo,
    'manual',
    v_prestador_id,
    v_uid,
    v_razon,
    v_cuit,
    v_cuit_digitos,
    v_cuit_origen,
    nullif(left(btrim(coalesce(p_datos->>'direccion', '')), 250), ''),
    nullif(left(btrim(coalesce(p_datos->>'zona', '')), 120), ''),
    nullif(left(btrim(coalesce(p_datos->>'localidad', '')), 120), ''),
    nullif(left(btrim(coalesce(p_datos->>'provincia', '')), 100), ''),
    nullif(left(btrim(coalesce(p_datos->>'telefono1', '')), 200), ''),
    nullif(left(btrim(coalesce(p_datos->>'telefono2', '')), 250), ''),
    nullif(left(btrim(coalesce(p_datos->>'planes_bienestar', '')), 120), ''),
    nullif(left(btrim(coalesce(p_datos->>'planes_pensando', '')), 120), ''),
    coalesce((p_datos->>'tiene_bienestar')::boolean, false),
    coalesce((p_datos->>'tiene_pensando')::boolean, false),
    nullif(left(btrim(coalesce(p_datos->>'red', '')), 120), ''),
    v_servicios,
    nullif(left(btrim(coalesce(p_datos->>'observaciones', '')), 500), '')
  )
  returning * into v_nuevo;

  select * into v_diff from private.cartilla_diff_abm(v_vacio, v_nuevo);

  insert into public.cartilla_abm (
    sede_id, ambito, tipo, razon_social, cuit, localidad, red,
    cambios, resumen, usuario_id, usuario_nombre
  ) values (
    v_nuevo.id, v_nuevo.tipo, 'ALTA', v_nuevo.razon_social, v_nuevo.cuit, v_nuevo.localidad, v_nuevo.red,
    v_diff.cambios, coalesce(nullif(v_diff.resumen, ''), 'Alta en cartilla'),
    v_uid, coalesce(v_autor_nombre, 'Usuario')
  );

  return v_nuevo.id;
end;
$$;

revoke execute on function public.cartilla_sede_crear(jsonb) from public, anon;
grant execute on function public.cartilla_sede_crear(jsonb) to authenticated;

create or replace function public.cartilla_sede_editar(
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
  v_autor_nombre  text;
  v_razon         text;
  v_cuit          text;
  v_cuit_digitos  text;
  v_cuit_origen   text;
  v_prestador_id  bigint;
  v_servicios     jsonb;
  v_antes         public.cartilla_sedes;
  v_despues       public.cartilla_sedes;
  v_diff          record;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  if p_id is null or p_id <= 0 then
    raise exception 'sede_no_encontrada';
  end if;

  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'fila_invalida';
  end if;

  v_razon := btrim(coalesce(p_datos->>'razon_social', ''));
  if v_razon = '' or length(v_razon) > 200 then
    raise exception 'nombre_invalido';
  end if;

  select * into v_antes from public.cartilla_sedes where id = p_id;
  if not found then
    raise exception 'sede_no_encontrada';
  end if;

  v_cuit := nullif(left(btrim(coalesce(p_datos->>'cuit', '')), 30), '');
  v_cuit_digitos := nullif(regexp_replace(coalesce(p_datos->>'cuit_digitos', ''), '\D', '', 'g'), '');
  if v_cuit_digitos is not null and length(v_cuit_digitos) > 20 then
    raise exception 'cuit_invalido';
  end if;

  if v_cuit is null then
    v_cuit_origen := null;
  elsif v_cuit is distinct from v_antes.cuit then
    v_cuit_origen := coalesce(
      nullif(btrim(coalesce(p_datos->>'cuit_origen', '')), ''),
      'manual'
    );
    if v_cuit_origen not in ('archivo', 'individual', 'red', 'manual') then
      v_cuit_origen := 'manual';
    end if;
  else
    v_cuit_origen := v_antes.cuit_origen;
  end if;

  if p_datos ? 'prestador_id' then
    v_prestador_id := null;
    if coalesce(p_datos->>'prestador_id', '') ~ '^\d+$' then
      select p.id into v_prestador_id
      from public.prestadores p
      where p.id = (p_datos->>'prestador_id')::bigint;
    end if;
  else
    v_prestador_id := v_antes.prestador_id;
  end if;

  v_servicios := case
    when v_antes.tipo = 'medica' then private.cartilla_normalizar_servicios(coalesce(p_datos->'servicios', v_antes.servicios))
    else '[]'::jsonb
  end;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  update public.cartilla_sedes
  set
    razon_social        = v_razon,
    cuit                = v_cuit,
    cuit_digitos        = v_cuit_digitos,
    cuit_origen         = v_cuit_origen,
    prestador_id        = v_prestador_id,
    direccion           = nullif(left(btrim(coalesce(p_datos->>'direccion', '')), 250), ''),
    zona                = nullif(left(btrim(coalesce(p_datos->>'zona', '')), 120), ''),
    localidad           = nullif(left(btrim(coalesce(p_datos->>'localidad', '')), 120), ''),
    provincia           = nullif(left(btrim(coalesce(p_datos->>'provincia', '')), 100), ''),
    telefono1           = nullif(left(btrim(coalesce(p_datos->>'telefono1', '')), 200), ''),
    telefono2           = nullif(left(btrim(coalesce(p_datos->>'telefono2', '')), 250), ''),
    planes_bienestar    = nullif(left(btrim(coalesce(p_datos->>'planes_bienestar', '')), 120), ''),
    planes_pensando     = nullif(left(btrim(coalesce(p_datos->>'planes_pensando', '')), 120), ''),
    tiene_bienestar     = coalesce((p_datos->>'tiene_bienestar')::boolean, false),
    tiene_pensando      = coalesce((p_datos->>'tiene_pensando')::boolean, false),
    red                 = nullif(left(btrim(coalesce(p_datos->>'red', '')), 120), ''),
    servicios           = v_servicios,
    observaciones       = nullif(left(btrim(coalesce(p_datos->>'observaciones', '')), 500), ''),
    editado_manualmente = true,
    actualizado_por     = v_uid,
    actualizado_en      = now()
  where id = p_id
  returning * into v_despues;

  select * into v_diff from private.cartilla_diff_abm(v_antes, v_despues);

  if jsonb_array_length(v_diff.cambios) > 0 then
    insert into public.cartilla_abm (
      sede_id, ambito, tipo, razon_social, cuit, localidad, red,
      cambios, resumen, usuario_id, usuario_nombre
    ) values (
      v_despues.id,
      v_despues.tipo,
      'MODIFICACION',
      v_despues.razon_social,
      coalesce(v_despues.cuit, v_antes.cuit),
      coalesce(v_despues.localidad, v_antes.localidad),
      coalesce(v_despues.red, v_antes.red),
      v_diff.cambios,
      v_diff.resumen,
      v_uid,
      coalesce(v_autor_nombre, 'Usuario')
    );
  end if;

  return v_despues.id;
end;
$$;

revoke execute on function public.cartilla_sede_editar(bigint, jsonb) from public, anon;
grant execute on function public.cartilla_sede_editar(bigint, jsonb) to authenticated;

create or replace function public.cartilla_sede_eliminar(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_autor_nombre  text;
  v_antes         public.cartilla_sedes;
  v_vacio         public.cartilla_sedes;
  v_diff          record;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  if p_id is null or p_id <= 0 then
    raise exception 'sede_no_encontrada';
  end if;

  select * into v_antes from public.cartilla_sedes where id = p_id;
  if not found then
    raise exception 'sede_no_encontrada';
  end if;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  select * into v_diff from private.cartilla_diff_abm(v_antes, v_vacio);

  insert into public.cartilla_abm (
    sede_id, ambito, tipo, razon_social, cuit, localidad, red,
    cambios, resumen, usuario_id, usuario_nombre
  ) values (
    v_antes.id,
    v_antes.tipo,
    'BAJA',
    v_antes.razon_social,
    v_antes.cuit,
    v_antes.localidad,
    v_antes.red,
    v_diff.cambios,
    coalesce(nullif(v_diff.resumen, ''), 'Baja de cartilla'),
    v_uid,
    coalesce(v_autor_nombre, 'Usuario')
  );

  delete from public.cartilla_sedes where id = p_id;
end;
$$;

revoke execute on function public.cartilla_sede_eliminar(bigint) from public, anon;
grant execute on function public.cartilla_sede_eliminar(bigint) to authenticated;
