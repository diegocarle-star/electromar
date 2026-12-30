-- =====================================================================
-- Prestadores: compatibilidad con pg_safeupdate en Supabase hospedado.
-- Supabase exige cláusula WHERE en todo DELETE; filtramos explícitamente
-- por importacion_id <> v_imp_id al reemplazar el listado vigente.
-- =====================================================================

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
  if not (select private.es_admin()) then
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

  select coalesce(nullif(btrim(p.nombre), ''), p.usuario, 'Admin')
    into v_autor_nombre
  from public.perfiles p
  where p.id = v_uid;

  insert into public.prestadores_importaciones (archivo_nombre, cantidad, importado_por, importado_por_nombre)
  values (v_archivo, v_total, v_uid, coalesce(v_autor_nombre, 'Admin'))
  returning id, importado_en into v_imp_id, v_imp_en;

  delete from public.prestadores where importacion_id <> v_imp_id;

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
      importacion_id, orden, origen,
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
