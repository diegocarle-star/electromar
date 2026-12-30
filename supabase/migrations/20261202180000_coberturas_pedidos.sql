-- =====================================================================
-- Coberturas especiales, etapa 2: pedidos, cotizaciones, estados y SUR (02/12)
-- Plan: etapa 2 del plan de Coberturas especiales ("Pedidos y cotizaciones").
-- Qué hace:
--   1. Tablas: cob_pedidos (numero identity), cob_pedido_items,
--      cob_cotizaciones (sin tope de 3; única por pedido, droguería y tipo
--      de oferta) y cob_pedido_eventos (append-only).
--   2. Seguridad: RLS en las 4 tablas (lectura solo con gestiona_coberturas;
--      ser admin no alcanza), revoke de anon/authenticated, triggers que
--      impiden borrar pedidos e impiden editar/borrar/vaciar el historial.
--   3. Seis RPC (las únicas puertas de escritura, todas exigen el permiso
--      antes de validar nada): cob_crear_pedido, cob_guardar_cotizacion,
--      cob_adjudicar, cob_cambiar_estado, cob_registrar_dispensa y
--      cob_actualizar_seguimiento.
--   4. Los pedidos importados cerrados (importado = true y estado dispensado
--      o anulado) quedan de solo lectura.
--
-- DATOS DE SALUD: RLS en todas las tablas, escritura solo por RPC, nada en
-- logs. Las pruebas usan siempre datos inventados.
-- Publicación: solo AGREGA tablas, índices, triggers y funciones nuevas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tablas de pedidos, ítems, cotizaciones y eventos
-- ---------------------------------------------------------------------
create table public.cob_pedidos (
  id                       bigint generated always as identity primary key,
  numero                   bigint generated always as identity not null unique,
  afiliado_id              bigint not null references public.cob_afiliados (id) on delete restrict,
  circuito                 text not null check (circuito in ('estandar', 'richardet', 'osyc_ec', 'bienestar')),
  estado                   text not null default 'recibida'
                           check (estado in ('recibida', 'en_cotizacion', 'en_autorizacion', 'adjudicado', 'disponible', 'dispensado', 'anulado')),
  operador_id              uuid references public.perfiles (id) on delete restrict,
  situacion_sss            text check (situacion_sss is null or (char_length(situacion_sss) between 1 and 80 and situacion_sss !~ '[\r\n]')),
  fecha_recepcion          date not null check (fecha_recepcion >= date '2000-01-01'),
  fecha_pedido_droguerias  date check (fecha_pedido_droguerias is null or fecha_pedido_droguerias >= date '2000-01-01'),
  fecha_presupuestos       date check (fecha_presupuestos is null or fecha_presupuestos >= date '2000-01-01'),
  fecha_autorizacion       date check (fecha_autorizacion is null or fecha_autorizacion >= date '2000-01-01'),
  fecha_dispensa           date check (fecha_dispensa is null or fecha_dispensa >= date '2000-01-01'),
  autorizado_por_texto     text check (autorizado_por_texto is null or (char_length(autorizado_por_texto) between 1 and 120 and autorizado_por_texto !~ '[\r\n]')),
  exige_marca              boolean not null default false,
  precio_guia              numeric(12, 2) check (precio_guia is null or precio_guia > 0),
  precio_mis_validaciones  numeric(12, 2) check (precio_mis_validaciones is null or precio_mis_validaciones > 0),
  drogueria_adjudicada_id  bigint references public.cob_droguerias (id) on delete restrict,
  cotizacion_adjudicada_id bigint,
  monto_adjudicado         numeric(12, 2) check (monto_adjudicado is null or monto_adjudicado > 0),
  motivo_eleccion          text check (motivo_eleccion is null or char_length(motivo_eleccion) between 1 and 500),
  lugar_entrega            text check (lugar_entrega is null or (char_length(lugar_entrega) between 1 and 120 and lugar_entrega !~ '[\r\n]')),
  informado_coberturas     boolean not null default false,
  factura_recibida         boolean not null default false,
  sur_estado               text not null default 'no_aplica'
                           check (sur_estado in ('no_aplica', 'pendiente', 'presentado', 'cobrado')),
  observaciones            text check (observaciones is null or char_length(observaciones) between 1 and 2000),
  motivo_anulacion         text check (motivo_anulacion is null or char_length(motivo_anulacion) between 1 and 500),
  importado                boolean not null default false,
  creado_por               uuid references public.perfiles (id) on delete restrict,
  creado_en                timestamptz not null default now(),
  actualizado_por          uuid references public.perfiles (id) on delete restrict,
  actualizado_en           timestamptz not null default now(),
  check ((estado = 'anulado') = (motivo_anulacion is not null)),
  check (estado <> 'dispensado' or fecha_dispensa is not null or importado)
);

create index cob_pedidos_afiliado_idx on public.cob_pedidos (afiliado_id, estado, fecha_dispensa desc);
create index cob_pedidos_estado_circuito_idx on public.cob_pedidos (estado, circuito);
create index cob_pedidos_operador_idx on public.cob_pedidos (operador_id);
create index cob_pedidos_drogueria_adj_idx on public.cob_pedidos (drogueria_adjudicada_id);
create index cob_pedidos_cotizacion_adj_idx on public.cob_pedidos (cotizacion_adjudicada_id);
create index cob_pedidos_creado_por_idx on public.cob_pedidos (creado_por);
create index cob_pedidos_actualizado_por_idx on public.cob_pedidos (actualizado_por);

comment on table public.cob_pedidos is
  'Coberturas especiales: pedidos de medicación/insumos (DATOS DE SALUD). Nunca se borran (existe el estado anulado). Lo ve solo quien tiene gestiona_coberturas; se escribe solo por las RPC cob_*.';

create table public.cob_pedido_items (
  id                  bigint generated always as identity primary key,
  pedido_id           bigint not null references public.cob_pedidos (id) on delete restrict,
  droga_id            bigint references public.cob_drogas (id) on delete restrict,
  descripcion         text not null check (char_length(descripcion) between 2 and 200 and descripcion !~ '[\r\n]'),
  cantidad            numeric(8, 2) not null check (cantidad > 0 and cantidad <= 10000),
  cantidad_autorizada numeric(8, 2) check (cantidad_autorizada is null or (cantidad_autorizada > 0 and cantidad_autorizada <= 10000)),
  laboratorio         text check (laboratorio is null or (char_length(laboratorio) between 1 and 120 and laboratorio !~ '[\r\n]')),
  aplica_sur          boolean not null default false,
  monto_sur           numeric(12, 2) check (monto_sur is null or monto_sur > 0),
  creado_en           timestamptz not null default now(),
  check (monto_sur is null or aplica_sur)
);

create index cob_pedido_items_pedido_idx on public.cob_pedido_items (pedido_id);
create index cob_pedido_items_droga_idx on public.cob_pedido_items (droga_id);

comment on table public.cob_pedido_items is
  'Coberturas especiales: ítems de cada pedido, con marca aplica_sur y monto recuperable SUR por ítem.';

create table public.cob_cotizaciones (
  id                 bigint generated always as identity primary key,
  pedido_id          bigint not null references public.cob_pedidos (id) on delete restrict,
  drogueria_id       bigint not null references public.cob_droguerias (id) on delete restrict,
  estado             text not null check (estado in ('completa', 'parcial', 'no_cotiza')),
  tipo_oferta        text not null default 'marca' check (tipo_oferta in ('marca', 'alternativo')),
  importe            numeric(12, 2) check (importe is null or importe > 0),
  desglose           jsonb,
  plazo_entrega      text check (plazo_entrega is null or (char_length(plazo_entrega) between 1 and 80 and plazo_entrega !~ '[\r\n]')),
  plazo_pago         text check (plazo_pago is null or (char_length(plazo_pago) between 1 and 80 and plazo_pago !~ '[\r\n]')),
  observaciones      text check (observaciones is null or char_length(observaciones) between 1 and 500),
  cargado_por        uuid references public.perfiles (id) on delete restrict,
  cargado_por_nombre text,
  cargado_en         timestamptz not null default now(),
  actualizado_por    uuid references public.perfiles (id) on delete restrict,
  actualizado_en     timestamptz not null default now(),
  unique (pedido_id, drogueria_id, tipo_oferta),
  check ((estado = 'no_cotiza' and importe is null and desglose is null) or (estado in ('completa', 'parcial') and importe is not null))
);

create index cob_cotizaciones_pedido_idx on public.cob_cotizaciones (pedido_id);
create index cob_cotizaciones_drogueria_idx on public.cob_cotizaciones (drogueria_id);
create index cob_cotizaciones_cargado_por_idx on public.cob_cotizaciones (cargado_por);
create index cob_cotizaciones_actualizado_por_idx on public.cob_cotizaciones (actualizado_por);

alter table public.cob_pedidos
  add constraint cob_pedidos_cotizacion_adjudicada_fk
  foreign key (cotizacion_adjudicada_id) references public.cob_cotizaciones (id) on delete restrict;

comment on table public.cob_cotizaciones is
  'Coberturas especiales: cotizaciones por pedido total de cada droguería (sin tope de cantidad; única por pedido, droguería y tipo_oferta).';

create table public.cob_pedido_eventos (
  id              bigint generated always as identity primary key,
  pedido_id       bigint not null references public.cob_pedidos (id) on delete restrict,
  tipo            text not null check (tipo in (
                    'creado', 'estado_cambiado', 'cotizacion_guardada', 'adjudicado', 'dispensado', 'anulado', 'seguimiento_actualizado')),
  estado_anterior text check (estado_anterior is null or estado_anterior in (
                    'recibida', 'en_cotizacion', 'en_autorizacion', 'adjudicado', 'disponible', 'dispensado', 'anulado')),
  estado_nuevo    text check (estado_nuevo is null or estado_nuevo in (
                    'recibida', 'en_cotizacion', 'en_autorizacion', 'adjudicado', 'disponible', 'dispensado', 'anulado')),
  detalle         text check (detalle is null or char_length(detalle) between 1 and 500),
  autor_id        uuid references public.perfiles (id) on delete restrict,
  autor_nombre    text,
  creado_en       timestamptz not null default now()
);

create index cob_pedido_eventos_pedido_idx on public.cob_pedido_eventos (pedido_id, creado_en desc, id desc);
create index cob_pedido_eventos_autor_idx on public.cob_pedido_eventos (autor_id);

comment on table public.cob_pedido_eventos is
  'Coberturas especiales: historial append-only de cambios en cada pedido. No se edita, borra ni vacía.';

-- ---------------------------------------------------------------------
-- 2) Triggers de protección (no borrado de pedidos; historial inmutable)
-- ---------------------------------------------------------------------
create or replace function private.cob_pedido_no_se_borra()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'pedido_no_se_borra';
end;
$$;
revoke execute on function private.cob_pedido_no_se_borra() from public, anon, authenticated;
comment on function private.cob_pedido_no_se_borra() is
  'Impide borrar o vaciar pedidos (existe el estado anulado).';

create trigger cob_pedidos_no_se_borran
  before delete on public.cob_pedidos
  for each row execute function private.cob_pedido_no_se_borra();
create trigger cob_pedidos_no_se_vacian
  before truncate on public.cob_pedidos
  for each statement execute function private.cob_pedido_no_se_borra();

create or replace function private.cob_pedido_evento_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.cob_pedido_evento_inmutable() from public, anon, authenticated;
comment on function private.cob_pedido_evento_inmutable() is
  'Impide editar, borrar o vaciar el historial append-only de pedidos.';

create trigger cob_pedido_eventos_no_se_editan
  before update or delete on public.cob_pedido_eventos
  for each row execute function private.cob_pedido_evento_inmutable();
create trigger cob_pedido_eventos_no_se_vacian
  before truncate on public.cob_pedido_eventos
  for each statement execute function private.cob_pedido_evento_inmutable();

-- ---------------------------------------------------------------------
-- 3) Seguridad: lectura solo con gestiona_coberturas; nadie escribe directo
-- ---------------------------------------------------------------------
alter table public.cob_pedidos enable row level security;
alter table public.cob_pedido_items enable row level security;
alter table public.cob_cotizaciones enable row level security;
alter table public.cob_pedido_eventos enable row level security;

revoke all on public.cob_pedidos, public.cob_pedido_items, public.cob_cotizaciones, public.cob_pedido_eventos
  from public, anon, authenticated;
grant select on public.cob_pedidos, public.cob_pedido_items, public.cob_cotizaciones, public.cob_pedido_eventos
  to authenticated;

create policy "cob_pedidos: quien gestiona coberturas" on public.cob_pedidos
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_pedido_items: quien gestiona coberturas" on public.cob_pedido_items
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_cotizaciones: quien gestiona coberturas" on public.cob_cotizaciones
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_pedido_eventos: quien gestiona coberturas" on public.cob_pedido_eventos
  for select to authenticated using ((select private.gestiona_coberturas()));

-- ---------------------------------------------------------------------
-- 4) Funciones auxiliares privadas para las RPC de pedidos
-- ---------------------------------------------------------------------
create or replace function private.cob_anotar_evento_pedido(
  p_pedido_id bigint,
  p_tipo text,
  p_estado_anterior text,
  p_estado_nuevo text,
  p_detalle text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.cob_pedido_eventos (pedido_id, tipo, estado_anterior, estado_nuevo, detalle, autor_id, autor_nombre)
  select p_pedido_id, p_tipo, p_estado_anterior, p_estado_nuevo, p_detalle, p.id, coalesce(p.nombre, p.usuario)
    from (select (select auth.uid()) as uid) yo
    left join public.perfiles p on p.id = yo.uid;
$$;
revoke execute on function private.cob_anotar_evento_pedido(bigint, text, text, text, text) from public, anon, authenticated;
comment on function private.cob_anotar_evento_pedido(bigint, text, text, text, text) is
  'Anota un evento append-only en cob_pedido_eventos con la identidad de quien ejecuta la RPC.';

create or replace function private.cob_id_opcional(p_datos jsonb, p_clave text, p_error text)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_num numeric;
begin
  if coalesce(jsonb_typeof(p_datos -> p_clave), 'null') = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_datos -> p_clave) <> 'number' then
    raise exception '%', p_error;
  end if;
  v_num := (p_datos ->> p_clave)::numeric;
  if v_num <> trunc(v_num) or v_num < 1 or v_num > 9000000000000000000 then
    raise exception '%', p_error;
  end if;
  return v_num::bigint;
end;
$$;
revoke execute on function private.cob_id_opcional(jsonb, text, text) from public, anon, authenticated;
comment on function private.cob_id_opcional(jsonb, text, text) is
  'Lee un bigint positivo opcional de un objeto JSON; lanza p_error si no es un entero positivo válido.';

create or replace function private.cob_validar_fecha_directa(p_fecha date, p_hoy date)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_fecha is null or p_fecha < date '2000-01-01' then
    raise exception 'fecha_invalida';
  end if;
  if p_fecha > p_hoy then
    raise exception 'fecha_futura';
  end if;
  return p_fecha;
end;
$$;
revoke execute on function private.cob_validar_fecha_directa(date, date) from public, anon, authenticated;
comment on function private.cob_validar_fecha_directa(date, date) is
  'Valida que una fecha no sea nula, sea desde el año 2000 y no supere p_hoy.';

create or replace function private.cob_fecha_pedido(p_datos jsonb, p_clave text, p_hoy date)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_txt   text;
  v_fecha date;
begin
  if coalesce(jsonb_typeof(p_datos -> p_clave), 'null') = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_datos -> p_clave) <> 'string' then
    raise exception 'fecha_invalida';
  end if;
  v_txt := nullif(private.limpiar_texto(p_datos ->> p_clave), '');
  if v_txt is null then
    return null;
  end if;
  if v_txt !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'fecha_invalida';
  end if;
  begin
    v_fecha := to_date(v_txt, 'YYYY-MM-DD');
    if to_char(v_fecha, 'YYYY-MM-DD') <> v_txt then
      raise exception 'fecha_invalida';
    end if;
  exception when others then
    raise exception 'fecha_invalida';
  end;
  return private.cob_validar_fecha_directa(v_fecha, p_hoy);
end;
$$;
revoke execute on function private.cob_fecha_pedido(jsonb, text, date) from public, anon, authenticated;
comment on function private.cob_fecha_pedido(jsonb, text, date) is
  'Lee una fecha ISO opcional (AAAA-MM-DD) desde JSON y la valida contra 2000-01-01..p_hoy.';

create or replace function private.cob_aplicar_montos_sur(p_pedido_id bigint, p_montos jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_elem     jsonb;
  v_item_id  bigint;
  v_monto    numeric;
  v_aplica   boolean;
  v_vistos   bigint[] := '{}';
begin
  if jsonb_typeof(p_montos) <> 'array' or jsonb_array_length(p_montos) > 50 then
    raise exception 'monto_sur_invalido';
  end if;

  for v_elem in select x from jsonb_array_elements(p_montos) x loop
    if v_elem is null or jsonb_typeof(v_elem) <> 'object'
       or exists (select 1 from jsonb_object_keys(v_elem) k where k <> all (array['item_id', 'monto_sur'])) then
      raise exception 'monto_sur_invalido';
    end if;
    v_item_id := private.cob_id_opcional(v_elem, 'item_id', 'monto_sur_invalido');
    if v_item_id is null or v_item_id = any (v_vistos) then
      raise exception 'monto_sur_invalido';
    end if;
    v_vistos := v_vistos || v_item_id;

    select i.aplica_sur into v_aplica
      from public.cob_pedido_items i
     where i.id = v_item_id and i.pedido_id = p_pedido_id
       for update;
    if not found then
      raise exception 'monto_sur_invalido';
    end if;

    v_monto := round(private.cob_numero(v_elem, 'monto_sur', 'monto_sur_invalido'), 2);
    if v_monto is not null then
      if not v_aplica or v_monto <= 0 or v_monto >= 10000000000 then
        raise exception 'monto_sur_invalido';
      end if;
    end if;

    update public.cob_pedido_items i
       set monto_sur = v_monto
     where i.id = v_item_id and i.pedido_id = p_pedido_id;
  end loop;
end;
$$;
revoke execute on function private.cob_aplicar_montos_sur(bigint, jsonb) from public, anon, authenticated;
comment on function private.cob_aplicar_montos_sur(bigint, jsonb) is
  'Valida y actualiza monto_sur en cob_pedido_items de un pedido (solo en ítems con aplica_sur = true).';

-- ---------------------------------------------------------------------
-- 5) RPC públicas de pedidos, cotizaciones, adjudicación, dispensa y SUR
-- ---------------------------------------------------------------------
create or replace function public.cob_crear_pedido(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_hoy           date := private.hoy_ar();
  v_af_id         bigint;
  v_af            record;
  v_circuito      text;
  v_situacion     text;
  v_fecha_rec     date;
  v_exige_marca   boolean;
  v_guia          numeric;
  v_mis           numeric;
  v_lugar         text;
  v_obs           text;
  v_item          jsonb;
  v_droga_id      bigint;
  v_droga_sur     text;
  v_desc          text;
  v_cant          numeric;
  v_cant_aut      numeric;
  v_lab           text;
  v_sur_item      boolean;
  v_droga_ids     bigint[] := '{}';
  v_descs         text[] := '{}';
  v_cants         numeric[] := '{}';
  v_cants_aut     numeric[] := '{}';
  v_labs          text[] := '{}';
  v_surs          boolean[] := '{}';
  v_tiene_sur     boolean := false;
  v_id            bigint;
  v_numero        bigint;
  v_vigente_fecha date;
  v_cron          text;
  v_ultima_disp   date;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'afiliado_id', 'circuito', 'situacion_sss', 'fecha_recepcion', 'exige_marca',
    'precio_guia', 'precio_mis_validaciones', 'lugar_entrega', 'observaciones', 'items']);

  v_af_id := private.cob_id_opcional(p_datos, 'afiliado_id', 'afiliado_no_encontrado');
  if v_af_id is null then
    raise exception 'afiliado_no_encontrado';
  end if;
  select a.id, a.circuito, a.lugar_retiro, a.formulario_sin_fecha
    into v_af
    from public.cob_afiliados a
   where a.id = v_af_id;
  if not found then
    raise exception 'afiliado_no_encontrado';
  end if;

  v_circuito := coalesce(private.cob_texto(p_datos, 'circuito', 20, 'circuito_invalido'), v_af.circuito);
  if v_circuito not in ('estandar', 'richardet', 'osyc_ec', 'bienestar') then
    raise exception 'circuito_invalido';
  end if;
  v_situacion := private.cob_texto(p_datos, 'situacion_sss', 80, 'situacion_sss_invalida');
  v_fecha_rec := coalesce(private.cob_fecha_pedido(p_datos, 'fecha_recepcion', v_hoy), v_hoy);
  v_exige_marca := private.cob_booleano(p_datos, 'exige_marca', false);
  v_guia := private.cob_precio(p_datos, 'precio_guia');
  v_mis := private.cob_precio(p_datos, 'precio_mis_validaciones');
  v_lugar := coalesce(private.cob_texto(p_datos, 'lugar_entrega', 120, 'lugar_entrega_invalido'), v_af.lugar_retiro);
  v_obs := private.cob_texto(p_datos, 'observaciones', 2000, 'observaciones_largas', false);

  if coalesce(jsonb_typeof(p_datos -> 'items'), 'null') = 'null' then
    raise exception 'items_requeridos';
  end if;
  if jsonb_typeof(p_datos -> 'items') <> 'array' or jsonb_array_length(p_datos -> 'items') > 50 then
    raise exception 'datos_invalidos';
  end if;
  if jsonb_array_length(p_datos -> 'items') = 0 then
    raise exception 'items_requeridos';
  end if;

  for v_item in select x from jsonb_array_elements(p_datos -> 'items') x loop
    perform private.cob_revisar_claves(v_item, array[
      'droga_id', 'descripcion', 'cantidad', 'cantidad_autorizada', 'laboratorio', 'aplica_sur']);

    v_droga_id := private.cob_id_opcional(v_item, 'droga_id', 'droga_no_encontrada');
    v_droga_sur := null;
    if v_droga_id is not null then
      select d.recupero_sur into v_droga_sur from public.cob_drogas d where d.id = v_droga_id;
      if not found then
        raise exception 'droga_no_encontrada';
      end if;
    end if;

    v_desc := private.cob_texto(v_item, 'descripcion', 200, 'descripcion_invalida');
    if v_desc is null or char_length(v_desc) < 2 then
      raise exception 'descripcion_invalida';
    end if;

    v_cant := round(private.cob_numero(v_item, 'cantidad', 'cantidad_item_invalida'), 2);
    if v_cant is null or v_cant <= 0 or v_cant > 10000 then
      raise exception 'cantidad_item_invalida';
    end if;

    v_cant_aut := round(private.cob_numero(v_item, 'cantidad_autorizada', 'cantidad_item_invalida'), 2);
    if v_cant_aut is not null and (v_cant_aut <= 0 or v_cant_aut > 10000) then
      raise exception 'cantidad_item_invalida';
    end if;

    v_lab := private.cob_texto(v_item, 'laboratorio', 120, 'laboratorio_invalido');
    v_sur_item := private.cob_booleano(v_item, 'aplica_sur', coalesce(v_droga_sur = 'si', false));
    if v_sur_item then
      v_tiene_sur := true;
    end if;

    v_droga_ids := v_droga_ids || v_droga_id;
    v_descs := v_descs || v_desc;
    v_cants := v_cants || v_cant;
    v_cants_aut := v_cants_aut || v_cant_aut;
    v_labs := v_labs || v_lab;
    v_surs := v_surs || v_sur_item;
  end loop;

  insert into public.cob_pedidos (
    afiliado_id, circuito, estado, operador_id, situacion_sss, fecha_recepcion,
    exige_marca, precio_guia, precio_mis_validaciones, lugar_entrega,
    sur_estado, observaciones, creado_por, actualizado_por
  ) values (
    v_af_id, v_circuito, 'recibida', v_uid, v_situacion, v_fecha_rec,
    v_exige_marca, v_guia, v_mis, v_lugar,
    case when v_tiene_sur then 'pendiente' else 'no_aplica' end,
    v_obs, v_uid, v_uid
  )
  returning id, numero into v_id, v_numero;

  insert into public.cob_pedido_items (
    pedido_id, droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur
  )
  select v_id, t.droga_id, t.descripcion, t.cantidad, t.cantidad_autorizada, t.laboratorio, t.aplica_sur
    from unnest(v_droga_ids, v_descs, v_cants, v_cants_aut, v_labs, v_surs)
      as t (droga_id, descripcion, cantidad, cantidad_autorizada, laboratorio, aplica_sur);

  perform private.cob_anotar_evento_pedido(v_id, 'creado', null, 'recibida', null);

  select v.fecha into v_vigente_fecha from public.cob_formulario_vigente v where v.afiliado_id = v_af_id;
  v_cron := public.cob_estado_cronicidad(v_vigente_fecha, v_hoy, v_af.formulario_sin_fecha);

  select max(p.fecha_dispensa)
    into v_ultima_disp
    from public.cob_pedidos p
   where p.afiliado_id = v_af_id
     and p.id <> v_id
     and p.estado = 'dispensado'
     and p.fecha_dispensa >= (v_hoy - 30)
     and p.fecha_dispensa <= v_hoy;

  return jsonb_build_object(
    'id', v_id,
    'numero', v_numero,
    'cronicidad_estado', v_cron,
    'alerta_cronicidad_vencida', v_cron = 'vencido',
    'alerta_dispensa_reciente', v_ultima_disp is not null,
    'ultima_dispensa_fecha', v_ultima_disp
  );
end;
$$;
revoke execute on function public.cob_crear_pedido(jsonb) from public, anon, authenticated;
grant execute on function public.cob_crear_pedido(jsonb) to authenticated;
comment on function public.cob_crear_pedido(jsonb) is
  'Crea un pedido con sus ítems en estado recibida, registra el evento inicial y devuelve alertas de cronicidad vencida y dispensa en últimos 30 días (sin bloquear). Solo con gestiona_coberturas.';

create or replace function public.cob_guardar_cotizacion(p_pedido_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_hoy           date := private.hoy_ar();
  v_nombre_autor  text;
  v_ped           record;
  v_drog_id       bigint;
  v_estado        text;
  v_tipo_oferta   text;
  v_importe       numeric;
  v_desglose_raw  jsonb;
  v_elem          jsonb;
  v_item_id       bigint;
  v_item_imp      numeric;
  v_vistos        bigint[] := '{}';
  v_desglose_norm jsonb := '[]'::jsonb;
  v_plazo_ent     text;
  v_plazo_pag     text;
  v_obs           text;
  v_id            bigint;
  v_estado_ped    text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'drogueria_id', 'estado', 'tipo_oferta', 'importe', 'desglose', 'plazo_entrega', 'plazo_pago', 'observaciones']);

  select p.id, p.estado, p.importado, p.fecha_pedido_droguerias
    into v_ped
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_ped.importado and v_ped.estado in ('dispensado', 'anulado') then
    raise exception 'pedido_solo_lectura';
  end if;
  if v_ped.estado not in ('recibida', 'en_cotizacion', 'en_autorizacion') then
    raise exception 'pedido_no_editable';
  end if;

  v_drog_id := private.cob_id_opcional(p_datos, 'drogueria_id', 'drogueria_no_encontrada');
  if v_drog_id is null or not exists (select 1 from public.cob_droguerias d where d.id = v_drog_id) then
    raise exception 'drogueria_no_encontrada';
  end if;

  v_estado := private.cob_texto(p_datos, 'estado', 30, 'cotizacion_estado_invalido');
  if v_estado is null or v_estado not in ('completa', 'parcial', 'no_cotiza') then
    raise exception 'cotizacion_estado_invalido';
  end if;

  v_tipo_oferta := coalesce(private.cob_texto(p_datos, 'tipo_oferta', 20, 'tipo_oferta_invalido'), 'marca');
  if v_tipo_oferta not in ('marca', 'alternativo') then
    raise exception 'tipo_oferta_invalido';
  end if;

  v_importe := round(private.cob_numero(p_datos, 'importe', 'importe_invalido'), 2);
  v_desglose_raw := p_datos -> 'desglose';

  if v_estado = 'no_cotiza' then
    if v_importe is not null then
      raise exception 'importe_invalido';
    end if;
    if coalesce(jsonb_typeof(v_desglose_raw), 'null') <> 'null' then
      raise exception 'desglose_invalido';
    end if;
    v_desglose_norm := null;
  else
    if v_importe is null or v_importe <= 0 or v_importe >= 10000000000 then
      raise exception 'importe_invalido';
    end if;
    if coalesce(jsonb_typeof(v_desglose_raw), 'null') = 'null' then
      v_desglose_norm := null;
    else
      if jsonb_typeof(v_desglose_raw) <> 'array'
         or jsonb_array_length(v_desglose_raw) = 0
         or jsonb_array_length(v_desglose_raw) > 50 then
        raise exception 'desglose_invalido';
      end if;
      for v_elem in select x from jsonb_array_elements(v_desglose_raw) x loop
        if v_elem is null or jsonb_typeof(v_elem) <> 'object'
           or exists (select 1 from jsonb_object_keys(v_elem) k where k <> all (array['item_id', 'importe'])) then
          raise exception 'desglose_invalido';
        end if;
        v_item_id := private.cob_id_opcional(v_elem, 'item_id', 'desglose_invalido');
        if v_item_id is null or v_item_id = any (v_vistos)
           or not exists (select 1 from public.cob_pedido_items i where i.id = v_item_id and i.pedido_id = p_pedido_id) then
          raise exception 'desglose_invalido';
        end if;
        v_vistos := v_vistos || v_item_id;
        v_item_imp := round(private.cob_numero(v_elem, 'importe', 'desglose_invalido'), 2);
        if v_item_imp is null or v_item_imp <= 0 or v_item_imp >= 10000000000 then
          raise exception 'desglose_invalido';
        end if;
        v_desglose_norm := v_desglose_norm || jsonb_build_array(jsonb_build_object('item_id', v_item_id, 'importe', v_item_imp));
      end loop;
    end if;
  end if;

  v_plazo_ent := private.cob_texto(p_datos, 'plazo_entrega', 80, 'plazo_invalido');
  v_plazo_pag := private.cob_texto(p_datos, 'plazo_pago', 80, 'plazo_invalido');
  v_obs := private.cob_texto(p_datos, 'observaciones', 500, 'observaciones_largas', false);
  select coalesce(p.nombre, p.usuario) into v_nombre_autor from public.perfiles p where p.id = v_uid;

  insert into public.cob_cotizaciones (
    pedido_id, drogueria_id, estado, tipo_oferta, importe, desglose,
    plazo_entrega, plazo_pago, observaciones, cargado_por, cargado_por_nombre, actualizado_por
  ) values (
    p_pedido_id, v_drog_id, v_estado, v_tipo_oferta, v_importe, v_desglose_norm,
    v_plazo_ent, v_plazo_pag, v_obs, v_uid, v_nombre_autor, v_uid
  )
  on conflict (pedido_id, drogueria_id, tipo_oferta) do update set
    estado = excluded.estado,
    importe = excluded.importe,
    desglose = excluded.desglose,
    plazo_entrega = excluded.plazo_entrega,
    plazo_pago = excluded.plazo_pago,
    observaciones = excluded.observaciones,
    actualizado_por = v_uid,
    actualizado_en = now()
  returning id into v_id;

  v_estado_ped := v_ped.estado;
  if v_ped.estado = 'recibida' then
    v_estado_ped := 'en_cotizacion';
    update public.cob_pedidos
       set estado = 'en_cotizacion',
           fecha_pedido_droguerias = coalesce(fecha_pedido_droguerias, v_hoy),
           actualizado_por = v_uid,
           actualizado_en = now()
     where id = p_pedido_id;
    perform private.cob_anotar_evento_pedido(p_pedido_id, 'estado_cambiado', 'recibida', 'en_cotizacion', null);
  end if;

  perform private.cob_anotar_evento_pedido(p_pedido_id, 'cotizacion_guardada', v_estado_ped, v_estado_ped, null);
  return v_id;
end;
$$;
revoke execute on function public.cob_guardar_cotizacion(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_guardar_cotizacion(bigint, jsonb) to authenticated;
comment on function public.cob_guardar_cotizacion(bigint, jsonb) is
  'Alta o actualización (upsert por pedido, droguería y tipo_oferta) de una cotización. Avanza recibida -> en_cotizacion al cargar la primera. Solo con gestiona_coberturas.';

create or replace function public.cob_adjudicar(p_pedido_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid             uuid := (select auth.uid());
  v_hoy             date := private.hoy_ar();
  v_ped             record;
  v_cot_id          bigint;
  v_cot             record;
  v_min_importe     numeric;
  v_requiere_motivo boolean;
  v_motivo          text;
  v_aut_por         text;
  v_fecha_aut       date;
  v_aplicados_sur   boolean := false;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'cotizacion_id', 'motivo_eleccion', 'autorizado_por_texto', 'fecha_autorizacion', 'montos_sur']);

  select p.id, p.estado, p.importado, p.exige_marca
    into v_ped
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_ped.importado and v_ped.estado in ('dispensado', 'anulado') then
    raise exception 'pedido_solo_lectura';
  end if;
  if v_ped.estado not in ('en_cotizacion', 'en_autorizacion') then
    raise exception 'transicion_invalida';
  end if;

  v_cot_id := private.cob_id_opcional(p_datos, 'cotizacion_id', 'cotizacion_no_encontrada');
  if v_cot_id is null then
    raise exception 'cotizacion_no_encontrada';
  end if;
  select c.id, c.drogueria_id, c.estado, c.tipo_oferta, c.importe, c.desglose
    into v_cot
    from public.cob_cotizaciones c
   where c.id = v_cot_id and c.pedido_id = p_pedido_id;
  if not found then
    raise exception 'cotizacion_no_encontrada';
  end if;

  if v_cot.estado = 'no_cotiza' then
    raise exception 'cotizacion_no_adjudicable';
  end if;
  if v_ped.exige_marca and v_cot.tipo_oferta = 'alternativo' then
    raise exception 'alternativo_no_permitido';
  end if;

  select min(c.importe)
    into v_min_importe
    from public.cob_cotizaciones c
   where c.pedido_id = p_pedido_id
     and c.estado = 'completa'
     and (not v_ped.exige_marca or c.tipo_oferta = 'marca');

  v_requiere_motivo := (v_cot.estado <> 'completa') or (v_min_importe is not null and v_cot.importe > v_min_importe);
  v_motivo := private.cob_texto(p_datos, 'motivo_eleccion', 500, 'motivo_invalido', false);
  if v_requiere_motivo and (v_motivo is null or char_length(v_motivo) < 3) then
    raise exception 'motivo_requerido';
  end if;

  v_aut_por := private.cob_texto(p_datos, 'autorizado_por_texto', 120, 'autorizado_por_invalido');
  v_fecha_aut := coalesce(private.cob_fecha_pedido(p_datos, 'fecha_autorizacion', v_hoy), v_hoy);

  if coalesce(jsonb_typeof(p_datos -> 'montos_sur'), 'null') <> 'null' then
    if jsonb_typeof(p_datos -> 'montos_sur') <> 'array' then
      raise exception 'monto_sur_invalido';
    end if;
    if jsonb_array_length(p_datos -> 'montos_sur') > 0 then
      perform private.cob_aplicar_montos_sur(p_pedido_id, p_datos -> 'montos_sur');
      v_aplicados_sur := true;
    end if;
  end if;
  if not v_aplicados_sur and v_cot.desglose is not null then
    update public.cob_pedido_items i
       set monto_sur = round((e.elem ->> 'importe')::numeric, 2)
      from jsonb_array_elements(v_cot.desglose) e (elem)
     where i.pedido_id = p_pedido_id
       and i.id = (e.elem ->> 'item_id')::bigint
       and i.aplica_sur
       and i.monto_sur is null;
  end if;

  update public.cob_pedidos
     set estado = 'adjudicado',
         drogueria_adjudicada_id = v_cot.drogueria_id,
         cotizacion_adjudicada_id = v_cot.id,
         monto_adjudicado = v_cot.importe,
         motivo_eleccion = v_motivo,
         autorizado_por_texto = coalesce(v_aut_por, autorizado_por_texto),
         fecha_autorizacion = v_fecha_aut,
         actualizado_por = v_uid,
         actualizado_en = now()
   where id = p_pedido_id;

  perform private.cob_anotar_evento_pedido(p_pedido_id, 'adjudicado', v_ped.estado, 'adjudicado', v_motivo);
  return p_pedido_id;
end;
$$;
revoke execute on function public.cob_adjudicar(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_adjudicar(bigint, jsonb) to authenticated;
comment on function public.cob_adjudicar(bigint, jsonb) is
  'Adjudica un pedido a una cotización elegible. Exige motivo si no es la oferta completa más barata o si es parcial; respeta exige_marca; precarga o guarda montos SUR. Solo con gestiona_coberturas.';

create or replace function public.cob_cambiar_estado(
  p_pedido_id bigint,
  p_estado text,
  p_motivo text default null,
  p_fecha date default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_hoy    date := private.hoy_ar();
  v_ped    record;
  v_estado text := private.limpiar_texto(p_estado);
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
  v_fecha  date;
  v_valida boolean;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;

  select p.id, p.estado, p.importado
    into v_ped
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_ped.importado and v_ped.estado in ('dispensado', 'anulado') then
    raise exception 'pedido_solo_lectura';
  end if;

  if v_estado is null or v_estado not in ('recibida', 'en_cotizacion', 'en_autorizacion', 'adjudicado', 'disponible', 'dispensado', 'anulado') then
    raise exception 'estado_pedido_invalido';
  end if;

  v_valida := case v_ped.estado
    when 'recibida'        then v_estado in ('en_cotizacion', 'anulado')
    when 'en_cotizacion'   then v_estado in ('en_autorizacion', 'recibida', 'anulado')
    when 'en_autorizacion' then v_estado in ('en_cotizacion', 'anulado')
    when 'adjudicado'      then v_estado in ('disponible', 'anulado')
    when 'disponible'      then v_estado in ('adjudicado', 'anulado')
    else false
  end;
  if not v_valida then
    raise exception 'transicion_invalida';
  end if;

  if v_motivo is not null and char_length(v_motivo) > 500 then
    raise exception 'motivo_invalido';
  end if;
  if v_estado = 'anulado' and (v_motivo is null or char_length(v_motivo) < 3) then
    raise exception 'motivo_requerido';
  end if;

  if p_fecha is not null then
    v_fecha := private.cob_validar_fecha_directa(p_fecha, v_hoy);
  end if;

  update public.cob_pedidos
     set estado = v_estado,
         motivo_anulacion = case when v_estado = 'anulado' then v_motivo else motivo_anulacion end,
         fecha_pedido_droguerias = case
           when v_estado = 'en_cotizacion' then coalesce(v_fecha, fecha_pedido_droguerias, v_hoy)
           else fecha_pedido_droguerias
         end,
         fecha_presupuestos = case
           when v_estado = 'en_autorizacion' then coalesce(v_fecha, fecha_presupuestos, v_hoy)
           else fecha_presupuestos
         end,
         actualizado_por = v_uid,
         actualizado_en = now()
   where id = p_pedido_id;

  perform private.cob_anotar_evento_pedido(
    p_pedido_id,
    case when v_estado = 'anulado' then 'anulado' else 'estado_cambiado' end,
    v_ped.estado,
    v_estado,
    v_motivo
  );
  return p_pedido_id;
end;
$$;
revoke execute on function public.cob_cambiar_estado(bigint, text, text, date) from public, anon, authenticated;
grant execute on function public.cob_cambiar_estado(bigint, text, text, date) to authenticated;
comment on function public.cob_cambiar_estado(bigint, text, text, date) is
  'Cambia el estado de un pedido validando las transiciones permitidas en SQL. Para anular exige motivo. Solo con gestiona_coberturas.';

create or replace function public.cob_registrar_dispensa(
  p_pedido_id bigint,
  p_fecha date,
  p_lugar_entrega text default null,
  p_observaciones text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_hoy   date := private.hoy_ar();
  v_ped   record;
  v_fecha date;
  v_lugar text := nullif(private.limpiar_texto(p_lugar_entrega), '');
  v_obs   text := nullif(private.limpiar_texto(p_observaciones), '');
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;

  select p.id, p.estado, p.importado
    into v_ped
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_ped.importado and v_ped.estado in ('dispensado', 'anulado') then
    raise exception 'pedido_solo_lectura';
  end if;
  if v_ped.estado not in ('disponible', 'adjudicado') then
    raise exception 'transicion_invalida';
  end if;

  v_fecha := private.cob_validar_fecha_directa(p_fecha, v_hoy);
  if v_lugar is not null and (char_length(v_lugar) > 120 or v_lugar ~ '[\r\n]') then
    raise exception 'lugar_entrega_invalido';
  end if;
  if v_obs is not null and char_length(v_obs) > 2000 then
    raise exception 'observaciones_largas';
  end if;

  update public.cob_pedidos
     set estado = 'dispensado',
         fecha_dispensa = v_fecha,
         lugar_entrega = coalesce(v_lugar, lugar_entrega),
         observaciones = coalesce(v_obs, observaciones),
         actualizado_por = v_uid,
         actualizado_en = now()
   where id = p_pedido_id;

  perform private.cob_anotar_evento_pedido(p_pedido_id, 'dispensado', v_ped.estado, 'dispensado', v_lugar);
  return p_pedido_id;
end;
$$;
revoke execute on function public.cob_registrar_dispensa(bigint, date, text, text) from public, anon, authenticated;
grant execute on function public.cob_registrar_dispensa(bigint, date, text, text) to authenticated;
comment on function public.cob_registrar_dispensa(bigint, date, text, text) is
  'Registra la dispensa de un pedido en estado adjudicado o disponible y lo pasa a dispensado. Solo con gestiona_coberturas.';

create or replace function public.cob_actualizar_seguimiento(p_pedido_id bigint, p_datos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_ped        record;
  v_inf        boolean;
  v_fact       boolean;
  v_sur_estado text;
  v_lugar      text;
  v_obs        text;
  v_aut_por    text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  perform private.cob_revisar_claves(p_datos, array[
    'informado_coberturas', 'factura_recibida', 'sur_estado', 'lugar_entrega',
    'observaciones', 'autorizado_por_texto', 'montos_sur']);

  select p.id, p.estado, p.importado
    into v_ped
    from public.cob_pedidos p
   where p.id = p_pedido_id
     for update;
  if not found then
    raise exception 'pedido_no_encontrado';
  end if;
  if v_ped.importado and v_ped.estado in ('dispensado', 'anulado') then
    raise exception 'pedido_solo_lectura';
  end if;
  if v_ped.estado = 'anulado' then
    raise exception 'pedido_no_editable';
  end if;

  v_inf := private.cob_booleano(p_datos, 'informado_coberturas', null);
  v_fact := private.cob_booleano(p_datos, 'factura_recibida', null);
  v_sur_estado := private.cob_texto(p_datos, 'sur_estado', 20, 'sur_estado_invalido');
  if v_sur_estado is not null then
    if v_sur_estado not in ('no_aplica', 'pendiente', 'presentado', 'cobrado') then
      raise exception 'sur_estado_invalido';
    end if;
    if v_sur_estado <> 'no_aplica'
       and not exists (select 1 from public.cob_pedido_items i where i.pedido_id = p_pedido_id and i.aplica_sur) then
      raise exception 'sin_items_sur';
    end if;
  end if;

  v_lugar := private.cob_texto(p_datos, 'lugar_entrega', 120, 'lugar_entrega_invalido');
  v_obs := private.cob_texto(p_datos, 'observaciones', 2000, 'observaciones_largas', false);
  v_aut_por := private.cob_texto(p_datos, 'autorizado_por_texto', 120, 'autorizado_por_invalido');

  if coalesce(jsonb_typeof(p_datos -> 'montos_sur'), 'null') <> 'null' then
    perform private.cob_aplicar_montos_sur(p_pedido_id, p_datos -> 'montos_sur');
  end if;

  update public.cob_pedidos
     set informado_coberturas = coalesce(v_inf, informado_coberturas),
         factura_recibida = coalesce(v_fact, factura_recibida),
         sur_estado = coalesce(v_sur_estado, sur_estado),
         lugar_entrega = case when p_datos ? 'lugar_entrega' then v_lugar else lugar_entrega end,
         observaciones = case when p_datos ? 'observaciones' then v_obs else observaciones end,
         autorizado_por_texto = case when p_datos ? 'autorizado_por_texto' then v_aut_por else autorizado_por_texto end,
         actualizado_por = v_uid,
         actualizado_en = now()
   where id = p_pedido_id;

  perform private.cob_anotar_evento_pedido(p_pedido_id, 'seguimiento_actualizado', v_ped.estado, v_ped.estado, null);
  return p_pedido_id;
end;
$$;
revoke execute on function public.cob_actualizar_seguimiento(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.cob_actualizar_seguimiento(bigint, jsonb) to authenticated;
comment on function public.cob_actualizar_seguimiento(bigint, jsonb) is
  'Actualiza seguimiento (informado a Coberturas, factura recibida, estado y montos SUR, lugar de entrega y observaciones). Solo con gestiona_coberturas.';
