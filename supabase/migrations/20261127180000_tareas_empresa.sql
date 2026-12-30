-- =====================================================================
-- Tareas: empresa de cada tarea (27/11, pedido de Agustín)
-- Qué hace:
--   1. tareas.empresa: Pensando Salud, Bienestar Salud, Eminente Medicinal o
--      null ("Sin asignar"). Se guarda un código corto; el nombre que se ve
--      está en src/lib/tareas/textos.ts.
--   2. crear_tareas suma p_empresa (opcional, al final y con default: el
--      código viejo, que no lo manda, sigue andando y crea "Sin asignar").
--   3. RPC nueva cambiar_empresa_tarea: solo admin, solo tareas abiertas. Queda
--      en el historial como "empresa_cambiada" (de cuál a cuál).
-- Publicación: se puede aplicar antes del código nuevo sin romper nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Columna nueva (sin grant de escritura: solo la mueven las funciones)
-- ---------------------------------------------------------------------
alter table public.tareas
  add column empresa text
    constraint tareas_empresa_check check (empresa in ('pensando', 'bienestar', 'eminente'));

comment on column public.tareas.empresa is
  'Empresa de la tarea: pensando (Pensando Salud), bienestar (Bienestar Salud), eminente (Eminente Medicinal) o null (Sin asignar). La ponen crear_tareas y cambiar_empresa_tarea.';

create index tareas_empresa_idx on public.tareas (empresa);

-- ---------------------------------------------------------------------
-- 2) Historial: evento "empresa_cambiada" con la empresa de antes y la nueva
-- ---------------------------------------------------------------------
alter table public.tarea_eventos
  add column empresa_antes   text check (empresa_antes in ('pensando', 'bienestar', 'eminente')),
  add column empresa_despues text check (empresa_despues in ('pensando', 'bienestar', 'eminente'));

alter table public.tarea_eventos drop constraint tarea_eventos_tipo_check;
alter table public.tarea_eventos
  add constraint tarea_eventos_tipo_check
    check (tipo in ('creada', 'bloqueada', 'desbloqueada', 'completada', 'plazo_cambiado', 'anulada', 'habilitada', 'empresa_cambiada')),
  -- Las columnas de empresa solo en ese evento, y siempre con un cambio de verdad
  -- (null = "Sin asignar", por eso "is distinct from").
  add constraint tarea_eventos_empresa_segun_tipo
    check (
      case when tipo = 'empresa_cambiada'
        then empresa_antes is distinct from empresa_despues
        else empresa_antes is null and empresa_despues is null
      end
    );

-- Revisa el código de empresa (null = Sin asignar) y lo devuelve.
create or replace function private.empresa_valida(p_empresa text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p_empresa, '')), '');
begin
  if v is not null and v not in ('pensando', 'bienestar', 'eminente') then
    raise exception 'empresa_invalida';
  end if;
  return v;
end;
$$;
revoke execute on function private.empresa_valida(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3) crear_tareas con empresa. Cambia la lista de parámetros: se borra la
-- vieja y se crea de nuevo, con p_empresa al final y opcional.
-- ---------------------------------------------------------------------
drop function public.crear_tareas(text, text, uuid[], timestamp);

create function public.crear_tareas(
  p_titulo text,
  p_descripcion text,
  p_asignados uuid[],
  p_vence timestamp,
  p_empresa text default null
)
returns setof bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_titulo  text := private.limpiar_texto(p_titulo);
  v_desc    text := nullif(private.limpiar_texto(p_descripcion), '');
  v_vence   timestamptz;
  v_nombre  text;
  v_cant    integer := coalesce(cardinality(p_asignados), 0);
  v_persona uuid;
  v_id      bigint;
  v_empresa text;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(v_titulo) < 3 or char_length(v_titulo) > 120 or v_titulo ~ '[\r\n]' then
    raise exception 'titulo_invalido';
  end if;
  if v_desc is not null and char_length(v_desc) > 1000 then
    raise exception 'descripcion_larga';
  end if;
  -- De 1 a 50 personas, sin vacíos ni repetidos, todas activas.
  if v_cant < 1 or v_cant > 50
     or array_position(p_asignados, null) is not null
     or (select count(distinct x) from unnest(p_asignados) x) <> v_cant
     or (select count(*) from public.perfiles p where p.id = any (p_asignados) and p.activo) <> v_cant then
    raise exception 'asignados_invalidos';
  end if;
  if p_vence is null then
    raise exception 'plazo_pasado';
  end if;
  v_vence := private.hora_ar(p_vence);
  if v_vence <= now() then
    raise exception 'plazo_pasado';
  end if;
  v_empresa := private.empresa_valida(p_empresa);

  select coalesce(p.nombre, p.usuario) into v_nombre from public.perfiles p where p.id = v_uid;

  foreach v_persona in array p_asignados loop
    insert into public.tareas (titulo, descripcion, asignado_id, vence_en, creado_por, creado_por_nombre, empresa)
    values (v_titulo, v_desc, v_persona, v_vence, v_uid, v_nombre, v_empresa)
    returning id into v_id;
    perform private.anotar_evento_tarea(v_id, 'creada', null, null, v_vence);
    return next v_id;
  end loop;
end;
$$;
revoke execute on function public.crear_tareas(text, text, uuid[], timestamp, text) from public, anon;
grant execute on function public.crear_tareas(text, text, uuid[], timestamp, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4) cambiar_empresa_tarea: solo admin, solo abiertas (vencidas incluidas),
-- a una empresa distinta (null = Sin asignar). Queda en el historial.
-- ---------------------------------------------------------------------
create or replace function public.cambiar_empresa_tarea(p_tarea_id bigint, p_empresa text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_estado text;
  v_antes  text;
  v_nueva  text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if not (select private.es_admin()) then
    -- Un empleado no puede ni saber si la tarea existe.
    if private.es_mi_tarea(p_tarea_id) then
      raise exception 'solo_admin';
    end if;
    raise exception 'tarea_no_encontrada';
  end if;

  select t.estado, t.empresa into v_estado, v_antes
    from public.tareas t
   where t.id = p_tarea_id
     for update;
  if not found then
    raise exception 'tarea_no_encontrada';
  end if;
  if v_estado not in ('pendiente', 'bloqueada') then
    raise exception 'transicion_invalida';
  end if;
  v_nueva := private.empresa_valida(p_empresa);
  if v_nueva is not distinct from v_antes then
    raise exception 'empresa_igual';
  end if;

  update public.tareas t
     set empresa = v_nueva, actualizado_en = now()
   where t.id = p_tarea_id;

  -- Con la "foto" de quien la cambia, igual que private.anotar_evento_tarea.
  insert into public.tarea_eventos (tarea_id, tipo, empresa_antes, empresa_despues, autor_id, autor_nombre)
  select p_tarea_id, 'empresa_cambiada', v_antes, v_nueva, p.id, coalesce(p.nombre, p.usuario)
    from (select v_uid as uid) yo
    left join public.perfiles p on p.id = yo.uid;
end;
$$;
revoke execute on function public.cambiar_empresa_tarea(bigint, text) from public, anon;
grant execute on function public.cambiar_empresa_tarea(bigint, text) to authenticated;
