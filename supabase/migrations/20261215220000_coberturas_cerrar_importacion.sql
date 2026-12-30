-- =====================================================================
-- Coberturas especiales: cerrar los importadores (15/12)
-- Por qué:
--   El área deja de usar las planillas. Después de la carga final, volver a subir
--   otra versión duplicaría pedidos (los que cambian de hoja cambian de clave), así
--   que hay que poder cerrar cada importación, a propósito y una sola vez.
-- Qué hace:
--   1. cob_importacion_cierres: una fila por importación cerrada ('pedidos' o
--      'padron'), con quién y cuándo. Solo se agregan filas (nada se edita, borra ni
--      vacía) y se escriben solo con cob_cerrar_importacion.
--   2. cob_cerrar_importacion(p_cual): solo gestiona_coberturas. No se puede reabrir
--      desde la app: lo hace Sistemas (ver docs/PLAN_COBERTURAS.md).
--   3. cob_importar_pedidos y cob_importar_padron: si su importación está cerrada
--      rechazan el lote COMPLETO con importacion_cerrada, sin escribir nada.
--      Es el único cambio: el resto del cuerpo es igual al de 20261202200000 y
--      20261202140000.
-- Un lote en curso mientras otra persona cierra: las importaciones toman un candado
--   de aviso compartido y el cierre uno exclusivo, ambos hasta el fin de la
--   transacción. El cierre espera a los lotes en curso (que entran enteros) y un lote
--   que llega después ve el cierre y se rechaza entero.
-- DATOS DE SALUD: ninguno (la tabla solo guarda quién cerró y cuándo).
-- =====================================================================

create table public.cob_importacion_cierres (
  cual              text primary key check (cual in ('pedidos', 'padron')),
  cerrado_por       uuid not null references public.perfiles (id) on delete restrict,
  -- Nombre escrito al cerrar: el registro sigue diciendo quién fue aunque cambie el perfil.
  cerrado_por_nombre text not null check (char_length(cerrado_por_nombre) between 1 and 120),
  cerrado_en        timestamptz not null default now()
);
create index cob_importacion_cierres_cerrado_por_idx on public.cob_importacion_cierres (cerrado_por);
comment on table public.cob_importacion_cierres is
  'Coberturas especiales: importaciones cerradas (pedidos y padron), con quién y cuándo. Solo se agregan filas; las escribe cob_cerrar_importacion. No se reabren desde la app.';

create trigger cob_importacion_cierres_no_se_editan
  before update or delete on public.cob_importacion_cierres
  for each row execute function private.cob_formulario_inmutable();
create trigger cob_importacion_cierres_no_se_vacian
  before truncate on public.cob_importacion_cierres
  for each statement execute function private.cob_formulario_inmutable();

alter table public.cob_importacion_cierres enable row level security;
revoke all on public.cob_importacion_cierres from anon, authenticated;
grant select on public.cob_importacion_cierres to authenticated;
create policy "cob_importacion_cierres: quien gestiona coberturas" on public.cob_importacion_cierres
  for select to authenticated using ((select private.gestiona_coberturas()));
-- Sin políticas de insert, update ni delete: se escribe solo con la RPC.

-- ---------------------------------------------------------------------
-- Candado de aviso por importación (compartido para importar, exclusivo para cerrar)
-- ---------------------------------------------------------------------
create or replace function private.cob_importacion_clave_candado(p_cual text)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.hashtextextended('cob_importacion:' || p_cual, 0);
$$;
revoke execute on function private.cob_importacion_clave_candado(text) from public, anon, authenticated;
comment on function private.cob_importacion_clave_candado(text) is
  'Clave del candado de aviso que ordena un lote de importación contra el cierre de esa importación.';

-- Lo llaman solo los importadores, al empezar: toma el candado compartido y corta
-- con importacion_cerrada si ya hay cierre (la lectura va después del candado, así
-- ve cualquier cierre que se haya confirmado mientras esperaba).
create or replace function private.cob_importacion_exigir_abierta(p_cual text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(private.cob_importacion_clave_candado(p_cual));
  if exists (select 1 from public.cob_importacion_cierres c where c.cual = p_cual) then
    raise exception 'importacion_cerrada';
  end if;
end;
$$;
revoke execute on function private.cob_importacion_exigir_abierta(text) from public, anon, authenticated;
comment on function private.cob_importacion_exigir_abierta(text) is
  'Corta con importacion_cerrada si la importación ya se cerró; si no, deja tomado el candado compartido hasta el fin de la transacción. Solo lo llaman cob_importar_pedidos y cob_importar_padron.';

-- ---------------------------------------------------------------------
-- cob_cerrar_importacion
-- ---------------------------------------------------------------------
-- p_cual: 'pedidos' o 'padron'. Devuelve {cual, cerrado_en, cerrado_por_nombre}.
-- Códigos: no_autorizado, importacion_desconocida, importacion_ya_cerrada.
create or replace function public.cob_cerrar_importacion(p_cual text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_nombre text;
  v_en     timestamptz;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  if p_cual is null or p_cual not in ('pedidos', 'padron') then
    raise exception 'importacion_desconocida';
  end if;

  -- Exclusivo: espera a los lotes en curso y deja esperando a los que lleguen.
  perform pg_catalog.pg_advisory_xact_lock(private.cob_importacion_clave_candado(p_cual));
  if exists (select 1 from public.cob_importacion_cierres c where c.cual = p_cual) then
    raise exception 'importacion_ya_cerrada';
  end if;

  v_nombre := private.cob_nombre_perfil(v_uid);
  insert into public.cob_importacion_cierres (cual, cerrado_por, cerrado_por_nombre)
  values (p_cual, v_uid, v_nombre)
  returning cerrado_en into v_en;

  return jsonb_build_object('cual', p_cual, 'cerrado_en', v_en, 'cerrado_por_nombre', v_nombre);
end;
$$;
revoke execute on function public.cob_cerrar_importacion(text) from public, anon, authenticated;
grant execute on function public.cob_cerrar_importacion(text) to authenticated;
comment on function public.cob_cerrar_importacion(text) is
  'Cierra para siempre la importación de pedidos o del padrón (una sola vez, con quién y cuándo). Desde ese momento cob_importar_pedidos / cob_importar_padron rechazan todo con importacion_cerrada. No se puede reabrir desde la app. Solo con gestiona_coberturas. Códigos: no_autorizado, importacion_desconocida, importacion_ya_cerrada.';

-- ---------------------------------------------------------------------
-- Los dos importadores: igual que antes, más el chequeo de cierre
-- ---------------------------------------------------------------------
create or replace function public.cob_importar_padron(p_lote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item       jsonb;
  v_indice     int := 0;
  v_creados    int := 0;
  v_actualiz   int := 0;
  v_sin_camb   int := 0;
  v_omitidas   int := 0;
  v_problemas  jsonb := '[]'::jsonb;
  v_res        jsonb;
  v_codigo     text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  -- Cierre: antes de mirar el lote, para rechazarlo entero sin escribir nada.
  perform private.cob_importacion_exigir_abierta('padron');
  if p_lote is null or jsonb_typeof(p_lote) <> 'array' or jsonb_array_length(p_lote) = 0 then
    raise exception 'lote_invalido';
  end if;
  if jsonb_array_length(p_lote) > 100 then
    raise exception 'lote_muy_grande';
  end if;

  for v_item in select x from jsonb_array_elements(p_lote) x loop
    v_indice := v_indice + 1;
    begin
      v_res := private.cob_importar_afiliado(v_item);
      case v_res ->> 'resultado'
        when 'creado' then v_creados := v_creados + 1;
        when 'actualizado' then v_actualiz := v_actualiz + 1;
        else v_sin_camb := v_sin_camb + 1;
      end case;
      v_omitidas := v_omitidas + (v_res ->> 'notas_omitidas')::int;
    exception when others then
      -- Solo el código corto: lo que no es de los nuestros no se muestra.
      v_codigo := case when sqlerrm ~ '^[a-z][a-z_]{2,40}$' then sqlerrm else 'error_interno' end;
      v_problemas := v_problemas || jsonb_build_object('indice', v_indice, 'codigo', v_codigo);
    end;
  end loop;

  return jsonb_build_object(
    'creados', v_creados,
    'actualizados', v_actualiz,
    'sin_cambios', v_sin_camb,
    'con_problemas', jsonb_array_length(v_problemas),
    'notas_omitidas', v_omitidas,
    'problemas', v_problemas);
end;
$$;
revoke execute on function public.cob_importar_padron(jsonb) from public, anon, authenticated;
grant execute on function public.cob_importar_padron(jsonb) to authenticated;
comment on function public.cob_importar_padron(jsonb) is
  'Importa un lote (1 a 100) de afiliados del Excel del padrón. Idempotente por DNI: no duplica afiliados, programas, formularios de la misma fecha ni medicación de la misma descripción, y no pisa lo cargado a mano. Cada afiliado va aparte: los que fallan se informan por posición y código. Si la importación está cerrada rechaza el lote entero con importacion_cerrada, sin escribir. Solo con gestiona_coberturas. Códigos del lote: no_autorizado, lote_invalido, lote_muy_grande. Por afiliado: los de cob_guardar_afiliado, cob_registrar_formulario y cob_guardar_medicacion, más error_interno.';

create or replace function public.cob_importar_pedidos(p_lote jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item         jsonb;
  v_indice       int := 0;
  v_creados      int := 0;
  v_sin_cambios  int := 0;
  v_af_creados   int := 0;
  v_drog_creadas int := 0;
  v_cot_creadas  int := 0;
  v_problemas    jsonb := '[]'::jsonb;
  v_res          jsonb;
  v_codigo       text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  -- Cierre: antes de mirar el lote, para rechazarlo entero sin escribir nada.
  perform private.cob_importacion_exigir_abierta('pedidos');
  if p_lote is null or jsonb_typeof(p_lote) <> 'array' or jsonb_array_length(p_lote) = 0 or jsonb_array_length(p_lote) > 100 then
    raise exception 'lote_invalido';
  end if;

  for v_item in select x from jsonb_array_elements(p_lote) x loop
    v_indice := v_indice + 1;
    begin
      v_res := private.cob_importar_pedido(v_item);
      if (v_res ->> 'resultado') = 'creado' then
        v_creados := v_creados + 1;
      else
        v_sin_cambios := v_sin_cambios + 1;
      end if;
      if coalesce((v_res ->> 'afiliado_creado')::boolean, false) then
        v_af_creados := v_af_creados + 1;
      end if;
      v_drog_creadas := v_drog_creadas + coalesce((v_res ->> 'droguerias_creadas')::int, 0);
      v_cot_creadas := v_cot_creadas + coalesce((v_res ->> 'cotizaciones_creadas')::int, 0);
    exception when others then
      v_codigo := case when sqlerrm ~ '^[a-z][a-z_]{2,40}$' then sqlerrm else 'error_interno' end;
      v_problemas := v_problemas || jsonb_build_object('indice', v_indice, 'codigo', v_codigo);
    end;
  end loop;

  return jsonb_build_object(
    'creados', v_creados,
    'sin_cambios', v_sin_cambios,
    'con_problemas', jsonb_array_length(v_problemas),
    'afiliados_creados', v_af_creados,
    'droguerias_creadas', v_drog_creadas,
    'cotizaciones_creadas', v_cot_creadas,
    'problemas', v_problemas
  );
end;
$$;
revoke execute on function public.cob_importar_pedidos(jsonb) from public, anon, authenticated;
grant execute on function public.cob_importar_pedidos(jsonb) to authenticated;
comment on function public.cob_importar_pedidos(jsonb) is
  'Importa un lote (1..100) de pedidos históricos de forma idempotente (por importacion_clave). Si la importación está cerrada rechaza el lote entero con importacion_cerrada, sin escribir. Solo con gestiona_coberturas; cada pedido corre en su propia subtransacción y los errores se informan solo por posición y código.';
