-- =====================================================================
-- Prestadores: correos por área, datos bancarios (Banco/CBU) y registro ABM
-- (15/12/2026)
-- Qué hace:
--   1. Agrega a public.prestadores:
--      - Correos de contacto por área: mail_convenios, mail_facturacion,
--        mail_pagos, mail_autorizaciones, mail_internacion.
--      - Datos bancarios: banco, cbu.
--   2. Crea tabla append-only public.prestadores_abm para auditar y exportar
--      Altas, Bajas y Modificaciones con Nro. de prestador, Nro. de convenio
--      y el detalle completo de cada cambio (campo, antes, después).
--      RLS: leen solo quienes ven prestadores; nadie escribe directo.
--   3. Actualiza prestador_crear, prestador_editar y prestador_eliminar para
--      guardar los nuevos campos y registrar automáticamente el ABM.
--   4. Actualiza prestadores_reemplazar para conservar los nuevos campos si
--      vienen en el payload (y seguir conservando manuales y editados).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Nuevas columnas en public.prestadores
-- ---------------------------------------------------------------------
alter table public.prestadores
  add column mail_convenios      text,
  add column mail_facturacion    text,
  add column mail_pagos          text,
  add column mail_autorizaciones text,
  add column mail_internacion    text,
  add column banco               text,
  add column cbu                 text;

comment on column public.prestadores.mail_convenios is 'Correo de contacto del área Convenios.';
comment on column public.prestadores.mail_facturacion is 'Correo de contacto del área Facturación.';
comment on column public.prestadores.mail_pagos is 'Correo de contacto del área Pagos.';
comment on column public.prestadores.mail_autorizaciones is 'Correo de contacto del área Autorizaciones.';
comment on column public.prestadores.mail_internacion is 'Correo de contacto del área Internación / Admisión.';
comment on column public.prestadores.banco is 'Entidad bancaria del prestador.';
comment on column public.prestadores.cbu is 'CBU / CVU del prestador (22 dígitos habituales).';

-- ---------------------------------------------------------------------
-- 2) Tabla append-only public.prestadores_abm (Altas, Bajas, Modificaciones)
-- ---------------------------------------------------------------------
create table public.prestadores_abm (
  id                bigint generated always as identity primary key,
  prestador_id      bigint references public.prestadores (id) on delete set null,
  tipo              text not null check (tipo in ('ALTA', 'MODIFICACION', 'BAJA')),
  codigo_prestador  text,
  convenio          text,
  prestador_nombre  text not null,
  cuit              text,
  cambios           jsonb not null default '[]'::jsonb,
  resumen           text not null,
  usuario_id        uuid references public.perfiles (id) on delete set null,
  usuario_nombre    text not null,
  creado_en         timestamptz not null default now()
);

comment on table public.prestadores_abm is
  'Registro inmutable de Altas, Bajas y Modificaciones de prestadores para exportar ABM y actualizar la cartilla. Solo lo escriben las RPC prestador_*.';

create index prestadores_abm_creado_idx
  on public.prestadores_abm (creado_en desc, id desc);
create index prestadores_abm_tipo_idx
  on public.prestadores_abm (tipo);

alter table public.prestadores_abm enable row level security;

revoke all on public.prestadores_abm from public, anon, authenticated;
grant select on public.prestadores_abm to authenticated;

create policy "prestadores_abm: leer si puede ver prestadores"
  on public.prestadores_abm
  for select to authenticated
  using ((select private.puede_ver_prestadores()));

-- ---------------------------------------------------------------------
-- 3) Auxiliar privado: construir diff campo por campo para el registro ABM
-- ---------------------------------------------------------------------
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
  -- Lista ordenada de [etiqueta, valor_antes, valor_despues]
  v_campos := array[
    array['Nombre', p_antes.nombre, p_despues.nombre],
    array['Razón social', p_antes.razon_social, p_despues.razon_social],
    array['CUIT', p_antes.cuit, p_despues.cuit],
    array['Nro. Prestador (Presmed)', p_antes.codigo_prestador, p_despues.codigo_prestador],
    array['Nro. Convenio', p_antes.convenio, p_despues.convenio],
    array['Usuario Presmed', p_antes.usuario_presmed, p_despues.usuario_presmed],
    array['Red', p_antes.red, p_despues.red],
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

-- ---------------------------------------------------------------------
-- 4) RPC prestador_crear: guarda nuevos campos + registra ALTA en ABM
-- ---------------------------------------------------------------------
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
    nullif(left(btrim(coalesce(p_datos->>'observaciones', '')), 500), '')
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

-- ---------------------------------------------------------------------
-- 5) RPC prestador_editar: guarda nuevos campos + registra MODIFICACION en ABM
-- ---------------------------------------------------------------------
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
    editado_manualmente = true,
    actualizado_por     = v_uid,
    actualizado_en      = now()
  where id = p_id
  returning * into v_despues;

  select * into v_diff from private.prestador_diff_abm(v_antes, v_despues);

  -- Solo registra ABM si efectivamente cambió al menos un campo.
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
-- 6) RPC prestador_eliminar: registra BAJA completa en ABM antes de borrar
-- ---------------------------------------------------------------------
create or replace function public.prestador_eliminar(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_autor_nombre  text;
  v_antes         public.prestadores;
  v_vacio         public.prestadores;
  v_diff          record;
begin
  if not (select private.edita_prestadores()) then
    raise exception 'no_autorizado';
  end if;

  if p_id is null or p_id <= 0 then
    raise exception 'prestador_no_encontrado';
  end if;

  select * into v_antes from public.prestadores where id = p_id;
  if not found then
    raise exception 'prestador_no_encontrado';
  end if;

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Usuario')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  select * into v_diff from private.prestador_diff_abm(v_antes, v_vacio);

  -- Se registra la BAJA primero (prestador_id pasará a NULL con on delete set null).
  insert into public.prestadores_abm (
    prestador_id, tipo, codigo_prestador, convenio, prestador_nombre, cuit,
    cambios, resumen, usuario_id, usuario_nombre
  ) values (
    v_antes.id,
    'BAJA',
    v_antes.codigo_prestador,
    v_antes.convenio,
    v_antes.nombre,
    v_antes.cuit,
    v_diff.cambios,
    coalesce(nullif(v_diff.resumen, ''), 'Baja de prestador'),
    v_uid,
    coalesce(v_autor_nombre, 'Usuario')
  );

  delete from public.prestadores where id = p_id;
end;
$$;

revoke execute on function public.prestador_eliminar(bigint) from public, anon;
grant execute on function public.prestador_eliminar(bigint) to authenticated;
