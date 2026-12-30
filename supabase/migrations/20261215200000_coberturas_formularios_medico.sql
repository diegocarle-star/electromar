-- =====================================================================
-- Coberturas especiales: el médico autoriza los formularios de cronicidad
-- (15/12/2026). Plan: docs/PLAN_COBERTURAS.md, "Autorización médica".
-- Qué hace:
--   1. Permiso nuevo perfiles.autoriza_formularios. Ser admin NO alcanza,
--      nadie se lo da a sí mismo y cada cambio queda en permiso_eventos. Con
--      este permiso solo se llega a los formularios: ni padrón, ni pedidos.
--   2. Tablas: solicitudes, sus medicamentos, sus archivos, los accesos del
--      médico y el historial de la medicación. Se escriben solo por RPC y
--      nada se edita ni se borra (tampoco como superusuario).
--   3. Bucket privado propio "coberturas-formularios" (ruta
--      <quien sube>/<uuid>.<jpg|png|webp|pdf>). Separado del de los pedidos
--      para que ningún permiso del médico toque ese bucket.
--   4. RPC del área: cob_enviar_formulario y cob_cancelar_formulario.
--   5. RPC del médico: cob_decidir_formulario, cob_formularios_bandeja,
--      cob_formulario_detalle y cob_formularios_pendientes. Lee SOLO por acá:
--      no tiene ninguna política sobre las tablas cob_*.
--   6. RPC para entregar archivos (cob_formulario_archivo) y para los avisos
--      push (cob_formulario_suscripciones).
--   7. Al autorizar: agrega el formulario de HOY en cob_formularios_cronicidad
--      (el semáforo, la bandeja, el aviso diario y la alerta de los pedidos
--      siguen igual) y la medicación del formulario pasa a ser la vigente en
--      cob_medicacion_habitual; la anterior va a cob_medicacion_historial.
--   8. Cierra el atajo: cob_registrar_formulario (solo la fecha) ya no se
--      puede llamar desde la app. La sigue usando por dentro el importador del
--      padrón.
--
-- DATOS DE SALUD: mismas condiciones que el resto del módulo (RLS, códigos
-- cortos, nada en logs). Las pruebas usan siempre datos inventados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Permiso "Autoriza formularios de cronicidad" (médico)
-- ---------------------------------------------------------------------
alter table public.perfiles
  add column autoriza_formularios boolean not null default false;

comment on column public.perfiles.autoriza_formularios is
  'Médico: ve y decide los formularios de cronicidad cargados por el área (datos de salud). No da acceso al padrón ni a los pedidos. Ser admin no alcanza. Solo lo cambia un admin, nunca a sí mismo; cada cambio queda en permiso_eventos.';

create or replace function private.autoriza_formularios()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and autoriza_formularios and activo
  );
$$;
revoke execute on function private.autoriza_formularios() from public, anon;
grant execute on function private.autoriza_formularios() to authenticated;
comment on function private.autoriza_formularios() is
  'Verdadero si quien llama está activo y tiene perfiles.autoriza_formularios. Ser admin no alcanza.';

-- Nadie se cambia sus propios permisos: se suma autoriza_formularios (parte
-- de la versión de 20261215150000_prestadores_edicion_y_permiso).
create or replace function private.bloquear_autoasignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id = (select auth.uid()) and (
       old.carga_recibos        is distinct from new.carga_recibos
    or old.ve_datos_salud       is distinct from new.ve_datos_salud
    or old.habilita_vencidas    is distinct from new.habilita_vencidas
    or old.gestiona_coberturas  is distinct from new.gestiona_coberturas
    or old.edita_prestadores    is distinct from new.edita_prestadores
    or old.autoriza_formularios is distinct from new.autoriza_formularios
    or old.rol                  is distinct from new.rol
    or old.debe_cambiar_clave   is distinct from new.debe_cambiar_clave
  ) then
    raise exception 'no_podes_cambiar_tus_permisos'
      using hint = 'Los permisos propios los cambia otro admin.';
  end if;
  return new;
end;
$$;
revoke execute on function private.bloquear_autoasignacion() from public, anon, authenticated;
comment on function private.bloquear_autoasignacion() is
  'Impide que alguien con sesión se cambie su propio rol, carga_recibos, ve_datos_salud, habilita_vencidas, gestiona_coberturas, edita_prestadores, autoriza_formularios o debe_cambiar_clave.';

alter table public.permiso_eventos drop constraint permiso_eventos_permiso_check;
alter table public.permiso_eventos
  add constraint permiso_eventos_permiso_check
  check (permiso in ('carga_recibos', 'habilita_vencidas', 'gestiona_coberturas', 'edita_prestadores', 'autoriza_formularios'));

create or replace function private.registrar_cambio_autoriza_formularios()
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
    'autoriza_formularios', new.autoriza_formularios, new.id, new.usuario, v_uid,
    (select p.usuario from public.perfiles p where p.id = v_uid)
  );
  return new;
end;
$$;
revoke execute on function private.registrar_cambio_autoriza_formularios() from public, anon, authenticated;
comment on function private.registrar_cambio_autoriza_formularios() is
  'Anota en permiso_eventos cada cambio de perfiles.autoriza_formularios (a quién, quién y cuándo).';

create trigger al_cambiar_autoriza_formularios
  before update on public.perfiles
  for each row
  when (old.autoriza_formularios is distinct from new.autoriza_formularios)
  execute function private.registrar_cambio_autoriza_formularios();

-- ---------------------------------------------------------------------
-- 2) Tablas
-- ---------------------------------------------------------------------
create table public.cob_formularios_solicitudes (
  id                   bigint generated always as identity primary key,
  afiliado_id          bigint not null references public.cob_afiliados (id) on delete restrict,
  estado               text not null default 'pendiente' check (estado in ('pendiente', 'autorizado', 'rechazado', 'cancelado')),
  cargado_por          uuid not null references public.perfiles (id) on delete restrict,
  cargado_por_nombre   text not null check (char_length(cargado_por_nombre) between 1 and 120),
  cargado_en           timestamptz not null default now(),
  -- La decisión del médico.
  decidido_por         uuid references public.perfiles (id) on delete restrict,
  decidido_por_nombre  text check (char_length(decidido_por_nombre) between 1 and 120),
  decidido_en          timestamptz,
  motivo_rechazo       text check (char_length(motivo_rechazo) between 3 and 500),
  -- El formulario vigente que creó la autorización.
  formulario_id        bigint unique references public.cob_formularios_cronicidad (id) on delete restrict,
  -- La cancelación del área (antes de la decisión).
  cancelado_por        uuid references public.perfiles (id) on delete restrict,
  cancelado_por_nombre text check (char_length(cancelado_por_nombre) between 1 and 120),
  cancelado_en         timestamptz,
  constraint cob_formularios_nadie_decide_el_suyo check (decidido_por is distinct from cargado_por),
  constraint cob_formularios_estado_coherente check (
    case estado
      when 'pendiente' then
        num_nonnulls(decidido_por, decidido_por_nombre, decidido_en, motivo_rechazo, formulario_id,
                     cancelado_por, cancelado_por_nombre, cancelado_en) = 0
      when 'autorizado' then
        num_nulls(decidido_por, decidido_por_nombre, decidido_en, formulario_id) = 0
        and num_nonnulls(motivo_rechazo, cancelado_por, cancelado_por_nombre, cancelado_en) = 0
      when 'rechazado' then
        num_nulls(decidido_por, decidido_por_nombre, decidido_en, motivo_rechazo) = 0
        and num_nonnulls(formulario_id, cancelado_por, cancelado_por_nombre, cancelado_en) = 0
      else
        num_nulls(cancelado_por, cancelado_por_nombre, cancelado_en) = 0
        and num_nonnulls(decidido_por, decidido_por_nombre, decidido_en, motivo_rechazo, formulario_id) = 0
    end
  )
);
create unique index cob_formularios_un_pendiente on public.cob_formularios_solicitudes (afiliado_id) where estado = 'pendiente';
create index cob_formularios_solicitudes_afiliado_idx on public.cob_formularios_solicitudes (afiliado_id, id desc);
create index cob_formularios_solicitudes_estado_idx on public.cob_formularios_solicitudes (estado, decidido_en desc, id desc);
create index cob_formularios_solicitudes_cargado_por_idx on public.cob_formularios_solicitudes (cargado_por);
create index cob_formularios_solicitudes_decidido_por_idx on public.cob_formularios_solicitudes (decidido_por);
create index cob_formularios_solicitudes_cancelado_por_idx on public.cob_formularios_solicitudes (cancelado_por);
comment on table public.cob_formularios_solicitudes is
  'Coberturas especiales: formularios de cronicidad que el área carga para que el médico los autorice (DATOS DE SALUD). Un solo pendiente por afiliado; quien lo cargó no lo decide; una decisión no se edita ni se borra. Se escribe solo con cob_enviar_formulario, cob_cancelar_formulario y cob_decidir_formulario.';

create table public.cob_formularios_medicamentos (
  id              bigint generated always as identity primary key,
  solicitud_id    bigint not null references public.cob_formularios_solicitudes (id) on delete restrict,
  orden           smallint not null check (orden between 1 and 20),
  -- Nombre + espacio + presentación entra en los 200 de cob_medicacion_habitual.descripcion.
  nombre_generico text not null check (char_length(nombre_generico) between 2 and 100 and nombre_generico !~ '[\r\n]'),
  presentacion    text not null check (char_length(presentacion) between 1 and 90 and presentacion !~ '[\r\n]'),
  dosis_diaria    text not null check (char_length(dosis_diaria) between 1 and 80 and dosis_diaria !~ '[\r\n]'),
  -- Sin valor por defecto: hay que decir SI o NO.
  cambio_dosis    boolean not null,
  posologia       text not null check (char_length(posologia) between 1 and 500),
  unique (solicitud_id, orden)
);
comment on table public.cob_formularios_medicamentos is
  'Coberturas especiales: los medicamentos de cada formulario (1 a 20), tal como los autorizó o rechazó el médico. Inmutables. Los escribe solo cob_enviar_formulario.';

create table public.cob_formularios_archivos (
  id           uuid primary key default gen_random_uuid(),
  solicitud_id bigint not null references public.cob_formularios_solicitudes (id) on delete restrict,
  orden        smallint not null check (orden between 1 and 5),
  ruta         text not null unique,
  mime         text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes        integer not null check (bytes between 1 and 4194304),
  nombre       text not null check (char_length(nombre) between 1 and 120 and nombre !~ '[[:cntrl:]/\\]'),
  creado_en    timestamptz not null default now(),
  unique (solicitud_id, orden)
);
comment on table public.cob_formularios_archivos is
  'Coberturas especiales: las fotos o PDF de cada formulario (1 a 5), en el bucket privado "coberturas-formularios". Inmutables. Los escribe solo cob_enviar_formulario.';

create table public.cob_formularios_accesos (
  id            bigint generated always as identity primary key,
  solicitud_id  bigint not null references public.cob_formularios_solicitudes (id) on delete restrict,
  perfil_id     uuid not null references public.perfiles (id) on delete restrict,
  perfil_nombre text not null check (char_length(perfil_nombre) between 1 and 120),
  abierto_en    timestamptz not null default now()
);
create index cob_formularios_accesos_solicitud_idx on public.cob_formularios_accesos (solicitud_id, perfil_id);
create index cob_formularios_accesos_perfil_idx on public.cob_formularios_accesos (perfil_id);
comment on table public.cob_formularios_accesos is
  'Coberturas especiales: quién abrió el detalle de cada formulario y cuándo (una fila por vez que se abre, sin datos de salud). Solo se agregan filas; las escribe cob_formulario_detalle.';

-- La medicación vigente sigue en cob_medicacion_habitual (así la ficha, el
-- pedido nuevo y la lectura con IA no cambian). Lo que deja de estar vigente
-- pasa a este historial.
alter table public.cob_medicacion_habitual
  add column origen text not null default 'area' check (origen in ('area', 'formulario')),
  add column solicitud_medicamento_id bigint references public.cob_formularios_medicamentos (id) on delete restrict,
  add constraint cob_medicacion_origen_coherente check ((origen = 'formulario') = (solicitud_medicamento_id is not null));
create index cob_medicacion_solicitud_med_idx on public.cob_medicacion_habitual (solicitud_medicamento_id);
comment on column public.cob_medicacion_habitual.origen is
  'area = la cargó el área (Excel o a mano); formulario = la autorizó el médico (el área no la edita ni la quita).';
comment on column public.cob_medicacion_habitual.solicitud_medicamento_id is
  'Solo en las de origen formulario: el medicamento autorizado (dosis diaria, posología y cambio de dosis).';
comment on table public.cob_medicacion_habitual is
  'Coberturas especiales: medicación VIGENTE de cada afiliado. Al autorizar un formulario pasa a ser la del formulario y la anterior va a cob_medicacion_historial. La baja manual borra la línea. Se escribe solo con cob_guardar_medicacion, cob_decidir_formulario y el importador del padrón.';

create table public.cob_medicacion_historial (
  id                       bigint generated always as identity primary key,
  -- El id que tenía en cob_medicacion_habitual (null: entró directo del Excel).
  linea_id                 bigint,
  afiliado_id              bigint not null references public.cob_afiliados (id) on delete restrict,
  droga_id                 bigint references public.cob_drogas (id) on delete restrict,
  descripcion              text not null check (char_length(descripcion) between 2 and 200),
  cantidad_mensual         numeric(6, 2),
  aplica_sur               boolean not null default false,
  origen                   text not null check (origen in ('area', 'formulario')),
  solicitud_medicamento_id bigint references public.cob_formularios_medicamentos (id) on delete restrict,
  creado_por               uuid references public.perfiles (id) on delete restrict,
  creado_en                timestamptz not null default now(),
  actualizado_por          uuid references public.perfiles (id) on delete restrict,
  actualizado_en           timestamptz not null default now(),
  -- El formulario que la reemplazó (null: el Excel se importó después de una autorización).
  reemplazada_por          bigint references public.cob_formularios_solicitudes (id) on delete restrict,
  archivada_en             timestamptz not null default now()
);
create index cob_medicacion_historial_afiliado_idx on public.cob_medicacion_historial (afiliado_id, archivada_en desc, id);
create index cob_medicacion_historial_droga_idx on public.cob_medicacion_historial (droga_id);
create index cob_medicacion_historial_med_idx on public.cob_medicacion_historial (solicitud_medicamento_id);
create index cob_medicacion_historial_reemplazo_idx on public.cob_medicacion_historial (reemplazada_por);
create index cob_medicacion_historial_creado_por_idx on public.cob_medicacion_historial (creado_por);
create index cob_medicacion_historial_actualizado_por_idx on public.cob_medicacion_historial (actualizado_por);
comment on table public.cob_medicacion_historial is
  'Coberturas especiales: medicación que dejó de estar vigente porque el médico autorizó un formulario (la del Excel o cargada a mano, origen area; o la de un formulario previo). Solo se agregan filas.';

-- Nada se edita, borra ni vacía. Frena también al panel de Supabase.
create or replace function private.cob_formulario_solicitud_fija()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Lo único que se permite: resolver una pendiente, sin tocar lo cargado.
  if tg_op = 'UPDATE' and old.estado = 'pendiente' and new.estado <> 'pendiente'
     and (new.id, new.afiliado_id, new.cargado_por, new.cargado_por_nombre, new.cargado_en)
         is not distinct from
         (old.id, old.afiliado_id, old.cargado_por, old.cargado_por_nombre, old.cargado_en) then
    return new;
  end if;
  raise exception 'historial_no_se_modifica';
end;
$$;
revoke execute on function private.cob_formulario_solicitud_fija() from public, anon, authenticated;
comment on function private.cob_formulario_solicitud_fija() is
  'Una solicitud de formulario solo cambia una vez: de pendiente a autorizada, rechazada o cancelada. Después no se edita, y nunca se borra.';

create or replace function private.cob_formulario_solo_pendiente()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.cob_formularios_solicitudes s where s.id = new.solicitud_id and s.estado = 'pendiente') then
    raise exception 'historial_no_se_modifica';
  end if;
  return new;
end;
$$;
revoke execute on function private.cob_formulario_solo_pendiente() from public, anon, authenticated;
comment on function private.cob_formulario_solo_pendiente() is
  'Impide sumar medicamentos o archivos a una solicitud ya resuelta.';

create trigger cob_formularios_solicitudes_fijas
  before update or delete on public.cob_formularios_solicitudes
  for each row execute function private.cob_formulario_solicitud_fija();
create trigger cob_formularios_solicitudes_no_se_vacian
  before truncate on public.cob_formularios_solicitudes
  for each statement execute function private.cob_formulario_inmutable();

create trigger cob_formularios_medicamentos_solo_pendiente
  before insert on public.cob_formularios_medicamentos
  for each row execute function private.cob_formulario_solo_pendiente();
create trigger cob_formularios_medicamentos_no_se_editan
  before update or delete on public.cob_formularios_medicamentos
  for each row execute function private.cob_formulario_inmutable();
create trigger cob_formularios_medicamentos_no_se_vacian
  before truncate on public.cob_formularios_medicamentos
  for each statement execute function private.cob_formulario_inmutable();

create trigger cob_formularios_archivos_solo_pendiente
  before insert on public.cob_formularios_archivos
  for each row execute function private.cob_formulario_solo_pendiente();
create trigger cob_formularios_archivos_no_se_editan
  before update or delete on public.cob_formularios_archivos
  for each row execute function private.cob_formulario_inmutable();
create trigger cob_formularios_archivos_no_se_vacian
  before truncate on public.cob_formularios_archivos
  for each statement execute function private.cob_formulario_inmutable();

create trigger cob_formularios_accesos_no_se_editan
  before update or delete on public.cob_formularios_accesos
  for each row execute function private.cob_formulario_inmutable();
create trigger cob_formularios_accesos_no_se_vacian
  before truncate on public.cob_formularios_accesos
  for each statement execute function private.cob_formulario_inmutable();

create trigger cob_medicacion_historial_no_se_edita
  before update or delete on public.cob_medicacion_historial
  for each row execute function private.cob_formulario_inmutable();
create trigger cob_medicacion_historial_no_se_vacia
  before truncate on public.cob_medicacion_historial
  for each statement execute function private.cob_formulario_inmutable();

-- RLS: el área lee; el médico NO tiene políticas (lee solo por RPC).
alter table public.cob_formularios_solicitudes enable row level security;
alter table public.cob_formularios_medicamentos enable row level security;
alter table public.cob_formularios_archivos enable row level security;
alter table public.cob_formularios_accesos enable row level security;
alter table public.cob_medicacion_historial enable row level security;

revoke all on public.cob_formularios_solicitudes, public.cob_formularios_medicamentos, public.cob_formularios_archivos,
              public.cob_formularios_accesos, public.cob_medicacion_historial
  from anon, authenticated;
grant select on public.cob_formularios_solicitudes, public.cob_formularios_medicamentos, public.cob_formularios_archivos,
                public.cob_formularios_accesos, public.cob_medicacion_historial
  to authenticated;

create policy "cob_formularios_solicitudes: quien gestiona coberturas" on public.cob_formularios_solicitudes
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_formularios_medicamentos: quien gestiona coberturas" on public.cob_formularios_medicamentos
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_formularios_archivos: quien gestiona coberturas" on public.cob_formularios_archivos
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_formularios_accesos: quien gestiona coberturas" on public.cob_formularios_accesos
  for select to authenticated using ((select private.gestiona_coberturas()));
create policy "cob_medicacion_historial: quien gestiona coberturas" on public.cob_medicacion_historial
  for select to authenticated using ((select private.gestiona_coberturas()));
-- Sin políticas de insert, update ni delete: se escribe solo con las RPC.

-- ---------------------------------------------------------------------
-- 3) Bucket privado "coberturas-formularios"
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coberturas-formularios', 'coberturas-formularios', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- La forma de la ruta: <uuid de quien sube>/<uuid>.<ext>. Devuelve
-- {quien sube, extensión} o null.
create or replace function private.cob_partes_ruta_formulario(p_ruta text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select regexp_match(
    coalesce(p_ruta, ''),
    '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  );
$$;
revoke execute on function private.cob_partes_ruta_formulario(text) from public, anon, authenticated;
comment on function private.cob_partes_ruta_formulario(text) is
  'Quién subió y la extensión de una ruta del bucket coberturas-formularios (null si no tiene la forma exacta).';

create or replace function private.cob_puede_subir_ruta_formulario(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.gestiona_coberturas())
     and coalesce((private.cob_partes_ruta_formulario(p_ruta))[1] = (select auth.uid())::text, false);
$$;
revoke execute on function private.cob_puede_subir_ruta_formulario(text) from public, anon;
grant execute on function private.cob_puede_subir_ruta_formulario(text) to authenticated;
comment on function private.cob_puede_subir_ruta_formulario(text) is
  'Sube archivos de formularios solo quien gestiona coberturas, y solo a su propia carpeta.';

-- El médico baja un archivo solo si es de una solicitud no cancelada cuyo
-- detalle YA abrió: así todo acceso a un documento queda en
-- cob_formularios_accesos.
create or replace function private.cob_puede_leer_ruta_formulario(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.cob_partes_ruta_formulario(p_ruta) is not null
     and (
       (select private.gestiona_coberturas())
       or (
         (select private.autoriza_formularios())
         and exists (
           select 1
             from public.cob_formularios_archivos f
             join public.cob_formularios_solicitudes s on s.id = f.solicitud_id
             join public.cob_formularios_accesos a on a.solicitud_id = s.id and a.perfil_id = (select auth.uid())
            where f.ruta = p_ruta and s.estado <> 'cancelado'
         )
       )
     );
$$;
revoke execute on function private.cob_puede_leer_ruta_formulario(text) from public, anon;
grant execute on function private.cob_puede_leer_ruta_formulario(text) to authenticated;
comment on function private.cob_puede_leer_ruta_formulario(text) is
  'Lee archivos de formularios quien gestiona coberturas, o el médico que ya abrió el detalle de esa solicitud (no cancelada).';

create policy "coberturas-formularios: subir a la propia carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'coberturas-formularios' and private.cob_puede_subir_ruta_formulario(name));
create policy "coberturas-formularios: leer" on storage.objects
  for select to authenticated
  using (bucket_id = 'coberturas-formularios' and private.cob_puede_leer_ruta_formulario(name));
-- Sin políticas de update ni delete: un archivo subido no se pisa ni se borra.

create or replace function private.cob_formularios_huerfanos()
returns table (ruta text, subido_en timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, o.created_at
    from storage.objects o
   where o.bucket_id = 'coberturas-formularios'
     and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from public.cob_formularios_archivos f where f.ruta = o.name)
   order by o.created_at;
$$;
revoke execute on function private.cob_formularios_huerfanos() from public, anon, authenticated;
comment on function private.cob_formularios_huerfanos() is
  'Lista archivos del bucket "coberturas-formularios" subidos hace más de 24 h y nunca enviados. Uso manual en SQL Editor; se borran desde Storage.';

-- ---------------------------------------------------------------------
-- 4) RPC del área: enviar y cancelar
-- ---------------------------------------------------------------------
create or replace function private.cob_nombre_perfil(p_perfil uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select left(coalesce(nullif(btrim(p.nombre), ''), nullif(btrim(p.usuario), '')), 120) from public.perfiles p where p.id = p_perfil),
    'Sin nombre');
$$;
revoke execute on function private.cob_nombre_perfil(uuid) from public, anon, authenticated;
comment on function private.cob_nombre_perfil(uuid) is
  'Nombre (o usuario) de una persona, para dejarlo escrito en los registros de formularios.';

-- p_medicamentos: [{nombre_generico, presentacion, dosis_diaria, cambio_dosis, posologia}] (1 a 20).
-- p_archivos: [{ruta, nombre, mime}] (1 a 5), ya subidos por quien llama al
-- bucket "coberturas-formularios" y sin usar.
create or replace function public.cob_enviar_formulario(p_afiliado_id bigint, p_medicamentos jsonb, p_archivos jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid := (select auth.uid());
  v_activo      boolean;
  v_item        jsonb;
  v_orden       int;
  v_nombre      text;
  v_present     text;
  v_dosis       text;
  v_cambio      boolean;
  v_posologia   text;
  v_meds        jsonb := '[]'::jsonb;
  v_ruta        text;
  v_mime        text;
  v_ext         text;
  v_tam         bigint;
  v_obj_mime    text;
  v_archivos    jsonb := '[]'::jsonb;
  v_rutas       text[] := '{}';
  v_claves      text[] := '{}';
  v_clave       text;
  v_id          bigint;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;

  -- Bloquear al afiliado ordena dos envíos a la vez.
  select a.activo into v_activo from public.cob_afiliados a where a.id = p_afiliado_id for update;
  if not found then
    raise exception 'afiliado_no_encontrado';
  end if;
  if not v_activo then
    raise exception 'afiliado_dado_de_baja';
  end if;
  if exists (select 1 from public.cob_formularios_solicitudes s where s.afiliado_id = p_afiliado_id and s.estado = 'pendiente') then
    raise exception 'formulario_en_espera';
  end if;

  if jsonb_typeof(p_medicamentos) is distinct from 'array' or jsonb_typeof(p_archivos) is distinct from 'array' then
    raise exception 'datos_invalidos';
  end if;
  if jsonb_array_length(p_medicamentos) = 0 then
    raise exception 'medicamentos_requeridos';
  end if;
  if jsonb_array_length(p_medicamentos) > 20 then
    raise exception 'demasiados_medicamentos';
  end if;
  if jsonb_array_length(p_archivos) = 0 then
    raise exception 'archivos_requeridos';
  end if;
  if jsonb_array_length(p_archivos) > 5 then
    raise exception 'demasiados_archivos';
  end if;

  for v_item, v_orden in select x, o from jsonb_array_elements(p_medicamentos) with ordinality t (x, o) loop
    perform private.cob_revisar_claves(v_item, array['nombre_generico', 'presentacion', 'dosis_diaria', 'cambio_dosis', 'posologia']);
    v_nombre := private.cob_texto(v_item, 'nombre_generico', 100, 'generico_invalido');
    if v_nombre is null or char_length(v_nombre) < 2 then
      raise exception 'generico_invalido';
    end if;
    v_present := private.cob_texto(v_item, 'presentacion', 90, 'presentacion_requerida');
    if v_present is null then
      raise exception 'presentacion_requerida';
    end if;
    v_dosis := private.cob_texto(v_item, 'dosis_diaria', 80, 'dosis_invalida');
    if v_dosis is null then
      raise exception 'dosis_invalida';
    end if;
    v_cambio := private.cob_booleano(v_item, 'cambio_dosis', null);
    if v_cambio is null then
      raise exception 'cambio_dosis_requerido';
    end if;
    v_posologia := private.cob_texto(v_item, 'posologia', 500, 'posologia_invalida', false);
    if v_posologia is null then
      raise exception 'posologia_invalida';
    end if;
    -- Dos medicamentos iguales (genérico, presentación, dosis y posología, sin
    -- distinguir mayúsculas, tildes ni espacios) son un error de carga.
    v_clave := private.cob_clave(btrim(v_nombre)) || '|' || private.cob_clave(btrim(v_present)) || '|'
            || private.cob_clave(btrim(v_dosis)) || '|' || private.cob_clave(btrim(v_posologia));
    if v_clave = any (v_claves) then
      raise exception 'medicamento_repetido';
    end if;
    v_claves := v_claves || v_clave;
    v_meds := v_meds || jsonb_build_object('orden', v_orden, 'nombre', v_nombre, 'presentacion', v_present,
                                           'dosis', v_dosis, 'cambio', v_cambio, 'posologia', v_posologia);
  end loop;

  for v_item, v_orden in select x, o from jsonb_array_elements(p_archivos) with ordinality t (x, o) loop
    perform private.cob_revisar_claves(v_item, array['ruta', 'nombre', 'mime']);
    v_ruta := private.cob_texto(v_item, 'ruta', 200, 'adjunto_invalido');
    v_mime := private.cob_texto(v_item, 'mime', 40, 'adjunto_invalido');
    v_ext := (private.cob_partes_ruta_formulario(v_ruta))[2];
    if v_ext is null or v_mime is null or not ((v_mime, v_ext) in (
         ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
      raise exception 'adjunto_invalido';
    end if;
    -- Que exista, y que lo haya subido quien envía.
    select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
      into v_tam, v_obj_mime
      from storage.objects o
     where o.bucket_id = 'coberturas-formularios'
       and o.name = v_ruta
       and coalesce(o.owner_id, o.owner::text) = v_uid::text;
    if not found then
      raise exception 'adjunto_no_encontrado';
    end if;
    if v_ruta = any (v_rutas) or exists (select 1 from public.cob_formularios_archivos f where f.ruta = v_ruta) then
      raise exception 'adjunto_usado';
    end if;
    if v_tam is null or v_tam < 1 or v_obj_mime is distinct from v_mime then
      raise exception 'adjunto_invalido';
    end if;
    if v_tam > 4194304 then
      raise exception 'adjunto_grande';
    end if;
    if jsonb_typeof(v_item -> 'nombre') is distinct from 'string' then
      raise exception 'datos_invalidos';
    end if;
    v_nombre := left(btrim(regexp_replace(v_item ->> 'nombre', '[[:cntrl:]/\\]', '', 'g')), 120);
    if v_nombre in ('', '.', '..') then
      v_nombre := 'archivo.' || v_ext;
    end if;
    v_rutas := v_rutas || v_ruta;
    v_archivos := v_archivos || jsonb_build_object('orden', v_orden, 'ruta', v_ruta, 'mime', v_mime, 'bytes', v_tam, 'nombre', v_nombre);
  end loop;

  begin
    insert into public.cob_formularios_solicitudes (afiliado_id, cargado_por, cargado_por_nombre)
    values (p_afiliado_id, v_uid, private.cob_nombre_perfil(v_uid))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'formulario_en_espera';
  end;

  insert into public.cob_formularios_medicamentos (solicitud_id, orden, nombre_generico, presentacion, dosis_diaria, cambio_dosis, posologia)
  select v_id, m.orden, m.nombre, m.presentacion, m.dosis, m.cambio, m.posologia
    from jsonb_to_recordset(v_meds) as m (orden smallint, nombre text, presentacion text, dosis text, cambio boolean, posologia text)
   order by m.orden;

  begin
    insert into public.cob_formularios_archivos (solicitud_id, orden, ruta, mime, bytes, nombre)
    select v_id, f.orden, f.ruta, f.mime, f.bytes, f.nombre
      from jsonb_to_recordset(v_archivos) as f (orden smallint, ruta text, mime text, bytes integer, nombre text)
     order by f.orden;
  exception when unique_violation then
    raise exception 'adjunto_usado';
  end;
  return v_id;
end;
$$;
revoke execute on function public.cob_enviar_formulario(bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.cob_enviar_formulario(bigint, jsonb, jsonb) to authenticated;
comment on function public.cob_enviar_formulario(bigint, jsonb, jsonb) is
  'Crea una solicitud de formulario completa (1 a 20 medicamentos y 1 a 5 archivos ya subidos por quien llama) y devuelve su id. Solo con gestiona_coberturas. Códigos: no_autorizado, afiliado_no_encontrado, afiliado_dado_de_baja, formulario_en_espera, datos_invalidos, medicamentos_requeridos, demasiados_medicamentos, generico_invalido, presentacion_requerida, dosis_invalida, cambio_dosis_requerido, posologia_invalida, medicamento_repetido, archivos_requeridos, demasiados_archivos, adjunto_invalido, adjunto_no_encontrado, adjunto_usado, adjunto_grande.';

create or replace function public.cob_cancelar_formulario(p_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_estado text;
begin
  if not (select private.gestiona_coberturas()) then
    raise exception 'no_autorizado';
  end if;
  select s.estado into v_estado from public.cob_formularios_solicitudes s where s.id = p_id for update;
  if not found then
    raise exception 'solicitud_no_encontrada';
  end if;
  if v_estado <> 'pendiente' then
    raise exception 'solicitud_ya_resuelta';
  end if;
  update public.cob_formularios_solicitudes s
     set estado = 'cancelado', cancelado_por = v_uid, cancelado_por_nombre = private.cob_nombre_perfil(v_uid), cancelado_en = now()
   where s.id = p_id;
  return p_id;
end;
$$;
revoke execute on function public.cob_cancelar_formulario(bigint) from public, anon, authenticated;
grant execute on function public.cob_cancelar_formulario(bigint) to authenticated;
comment on function public.cob_cancelar_formulario(bigint) is
  'Cancela una solicitud pendiente y devuelve su id. Solo con gestiona_coberturas. Códigos: no_autorizado, solicitud_no_encontrada, solicitud_ya_resuelta.';

-- ---------------------------------------------------------------------
-- 5) RPC del médico: decidir
-- ---------------------------------------------------------------------
-- ¿Una línea vieja es claramente la misma droga? Solo si coincide el nombre
-- completo: por la droga del vademécum, por el genérico del formulario
-- anterior o porque la descripción es el nombre solo o seguido de la dosis
-- ("Metformina 850 mg"). "Insulina" no es "Insulina glargina".
create or replace function private.cob_medicacion_misma_droga(p_linea public.cob_medicacion_historial, p_nombre text, p_presentacion text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select k.nombre = k.descripcion
      or k.descripcion = private.cob_clave(p_nombre || ' ' || p_presentacion)
      or exists (select 1 from public.cob_drogas d where d.id = p_linea.droga_id and private.cob_clave(d.nombre) = k.nombre)
      or exists (select 1 from public.cob_formularios_medicamentos m where m.id = p_linea.solicitud_medicamento_id and private.cob_clave(m.nombre_generico) = k.nombre)
      or (
        starts_with(k.descripcion, k.nombre || ' ')
        and substr(k.descripcion, char_length(k.nombre) + 2) ~ '^[0-9]+([.,/][0-9]+)*( ?(mg|mcg|ug|g|gr|ml|ui|iu|u)\M.*)?$'
      )
    from (select private.cob_clave(p_nombre) as nombre, private.cob_clave(p_linea.descripcion) as descripcion) k;
$$;
revoke execute on function private.cob_medicacion_misma_droga(public.cob_medicacion_historial, text, text) from public, anon, authenticated;
comment on function private.cob_medicacion_misma_droga(public.cob_medicacion_historial, text, text) is
  'Verdadero si una línea del historial es claramente la misma droga que un medicamento del formulario (para conservar aplica_sur). Ante la duda, falso.';

-- La medicación del formulario pasa a ser la vigente; la anterior, al historial.
create or replace function private.cob_medicacion_autorizar(p_solicitud_id bigint, p_afiliado_id bigint, p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with quitadas as (
    delete from public.cob_medicacion_habitual m where m.afiliado_id = p_afiliado_id returning m.*
  )
  insert into public.cob_medicacion_historial (
    linea_id, afiliado_id, droga_id, descripcion, cantidad_mensual, aplica_sur, origen, solicitud_medicamento_id,
    creado_por, creado_en, actualizado_por, actualizado_en, reemplazada_por)
  select q.id, q.afiliado_id, q.droga_id, q.descripcion, q.cantidad_mensual, q.aplica_sur, q.origen, q.solicitud_medicamento_id,
         q.creado_por, q.creado_en, q.actualizado_por, q.actualizado_en, p_solicitud_id
    from quitadas q
   order by q.id;

  insert into public.cob_medicacion_habitual (
    afiliado_id, droga_id, descripcion, aplica_sur, origen, solicitud_medicamento_id, creado_por, actualizado_por)
  select p_afiliado_id,
         (select d.id from public.cob_drogas d
           where d.activo and private.cob_clave(d.nombre) = private.cob_clave(m.nombre_generico)
             and private.cob_clave(d.presentacion) = private.cob_clave(m.presentacion)),
         m.nombre_generico || ' ' || m.presentacion,
         exists (select 1 from public.cob_medicacion_historial h
                  where h.reemplazada_por = p_solicitud_id and h.aplica_sur
                    and private.cob_medicacion_misma_droga(h, m.nombre_generico, m.presentacion)),
         'formulario', m.id, p_uid, p_uid
    from public.cob_formularios_medicamentos m
   where m.solicitud_id = p_solicitud_id
   order by m.orden;
end;
$$;
revoke execute on function private.cob_medicacion_autorizar(bigint, bigint, uuid) from public, anon, authenticated;
comment on function private.cob_medicacion_autorizar(bigint, bigint, uuid) is
  'Pasa la medicación de un formulario autorizado a vigente y la anterior al historial. La llama solo cob_decidir_formulario.';

create or replace function public.cob_decidir_formulario(p_id bigint, p_autoriza boolean, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_sol        record;
  v_motivo     text := nullif(private.limpiar_texto(p_motivo), '');
  v_afiliado   bigint;
  v_activo     boolean;
  v_nombre     text;
  v_fecha      date;
  v_formulario bigint;
begin
  if not (select private.autoriza_formularios()) then
    raise exception 'no_autorizado';
  end if;

  -- Primero el afiliado y después la solicitud: el mismo orden que cob_enviar_formulario
  -- y los importadores (que bloquean al afiliado), así no se pisan ni se traban entre sí.
  -- Dos médicos a la vez: el segundo espera acá y después ve que ya no está pendiente.
  select s.afiliado_id into v_afiliado from public.cob_formularios_solicitudes s where s.id = p_id;
  if not found then
    raise exception 'solicitud_no_encontrada';
  end if;
  select a.activo into v_activo from public.cob_afiliados a where a.id = v_afiliado for update;
  select s.afiliado_id, s.estado, s.cargado_por into v_sol
    from public.cob_formularios_solicitudes s where s.id = p_id for update;
  if v_sol.estado <> 'pendiente' then
    raise exception 'solicitud_ya_resuelta';
  end if;
  if v_sol.cargado_por = v_uid then
    raise exception 'solicitud_propia';
  end if;
  if p_autoriza is null or (p_autoriza and v_motivo is not null) then
    raise exception 'datos_invalidos';
  end if;
  if not p_autoriza then
    if v_motivo is null or char_length(v_motivo) < 3 then
      raise exception 'motivo_requerido';
    end if;
    if char_length(v_motivo) > 500 then
      raise exception 'motivo_invalido';
    end if;
  end if;

  -- A un afiliado dado de baja se le puede rechazar, no autorizar.
  if p_autoriza and not v_activo then
    raise exception 'afiliado_dado_de_baja';
  end if;

  v_nombre := private.cob_nombre_perfil(v_uid);
  if p_autoriza then
    v_fecha := private.hoy_ar();
    -- Con una fecha cargada, ya no es "SI sin fecha".
    update public.cob_afiliados a set formulario_sin_fecha = false
     where a.id = v_sol.afiliado_id and a.formulario_sin_fecha;
    insert into public.cob_formularios_cronicidad (afiliado_id, fecha, cargado_por, cargado_por_nombre)
    values (v_sol.afiliado_id, v_fecha, v_uid, v_nombre)
    returning id into v_formulario;
    perform private.cob_medicacion_autorizar(p_id, v_sol.afiliado_id, v_uid);
  end if;

  update public.cob_formularios_solicitudes s
     set estado = case when p_autoriza then 'autorizado' else 'rechazado' end,
         decidido_por = v_uid, decidido_por_nombre = v_nombre, decidido_en = now(),
         motivo_rechazo = v_motivo, formulario_id = v_formulario
   where s.id = p_id;

  return jsonb_build_object(
    'id', p_id,
    'estado', case when p_autoriza then 'autorizado' else 'rechazado' end,
    'fecha', v_fecha,
    'vence', (v_fecha + interval '6 months')::date);
end;
$$;
revoke execute on function public.cob_decidir_formulario(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.cob_decidir_formulario(bigint, boolean, text) to authenticated;
comment on function public.cob_decidir_formulario(bigint, boolean, text) is
  'El médico autoriza (p_autoriza true, sin motivo) o rechaza (false, con motivo de 3 a 500) una solicitud pendiente que no cargó él. Autorizar crea el formulario de cronicidad de hoy (Argentina), apaga formulario_sin_fecha y pasa la medicación del formulario a vigente. Devuelve {id, estado, fecha, vence}. Solo con autoriza_formularios. Bloquea al afiliado antes que a la solicitud. Códigos: no_autorizado, solicitud_no_encontrada, solicitud_ya_resuelta, solicitud_propia, datos_invalidos, motivo_requerido, motivo_invalido, afiliado_dado_de_baja (solo al autorizar).';

-- ---------------------------------------------------------------------
-- 6) RPC del médico: bandeja, contador y detalle
-- ---------------------------------------------------------------------
-- p_vista: 'pendientes' (del más viejo al más nuevo) o 'revisados' (lo último
-- decidido primero). En la lista, un confidencial va con su código, sin
-- nombre ni DNI, y nunca se manda programa, diagnóstico ni medicación.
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
               'cantidad_medicamentos', f.cantidad,
               'hay_cambio_dosis', f.hay_cambio,
               'cargado_por', f.cargado_por_nombre,
               'cargado_en', f.cargado_en,
               'decidido_por', f.decidido_por_nombre,
               'decidido_en', f.decidido_en,
               'propia', f.cargado_por = v_uid
             ) order by f.decidido_en desc nulls last, f.id * f.sentido)
        from (
          select s.*, a.apellido_nombre, a.dni, a.es_confidencial, a.codigo_confidencial, o.nombre as obra_social,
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

create or replace function public.cob_formularios_pendientes()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.autoriza_formularios()) then
    raise exception 'no_autorizado';
  end if;
  return (select count(*)::integer from public.cob_formularios_solicitudes s where s.estado = 'pendiente');
end;
$$;
revoke execute on function public.cob_formularios_pendientes() from public, anon, authenticated;
grant execute on function public.cob_formularios_pendientes() to authenticated;
comment on function public.cob_formularios_pendientes() is
  'Cuántos formularios están pendientes (el contador del médico). Solo el número. Solo con autoriza_formularios.';

-- Lo que había ANTES de la decisión (o ahora, si está pendiente): así, al
-- reabrir una revisada, se ve lo mismo que vio el médico al decidir.
create or replace function private.cob_medicacion_anterior(p_solicitud_id bigint, p_afiliado_id bigint, p_corte timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_previa record;
  v_lineas jsonb;
begin
  select s.id, s.decidido_en into v_previa
    from public.cob_formularios_solicitudes s
   where s.afiliado_id = p_afiliado_id and s.estado = 'autorizado' and s.id <> p_solicitud_id and s.decidido_en < p_corte
   order by s.decidido_en desc, s.id desc
   limit 1;
  if found then
    select jsonb_agg(jsonb_build_object(
             'descripcion', m.nombre_generico || ' ' || m.presentacion,
             'nombre_generico', m.nombre_generico, 'presentacion', m.presentacion,
             'dosis_diaria', m.dosis_diaria, 'posologia', m.posologia, 'cantidad_mensual', null) order by m.orden)
      into v_lineas
      from public.cob_formularios_medicamentos m where m.solicitud_id = v_previa.id;
    return jsonb_build_object('origen', 'formulario', 'autorizada_en', v_previa.decidido_en, 'lineas', v_lineas);
  end if;

  -- Nunca hubo una autorización: lo que había cargado el área.
  select jsonb_agg(jsonb_build_object(
           'descripcion', l.descripcion, 'nombre_generico', null, 'presentacion', null,
           'dosis_diaria', null, 'posologia', null, 'cantidad_mensual', l.cantidad_mensual) order by l.linea)
    into v_lineas
    from (
      select m.id as linea, m.descripcion, m.cantidad_mensual
        from public.cob_medicacion_habitual m
       where m.afiliado_id = p_afiliado_id and m.origen = 'area' and m.creado_en <= p_corte
      union all
      select h.linea_id, h.descripcion, h.cantidad_mensual
        from public.cob_medicacion_historial h
       where h.afiliado_id = p_afiliado_id and h.origen = 'area' and h.creado_en <= p_corte
         and h.archivada_en >= p_corte and h.linea_id is not null
    ) l;
  if v_lineas is null then
    return null;
  end if;
  return jsonb_build_object('origen', 'area', 'autorizada_en', null, 'lineas', v_lineas);
end;
$$;
revoke execute on function private.cob_medicacion_anterior(bigint, bigint, timestamptz) from public, anon, authenticated;
comment on function private.cob_medicacion_anterior(bigint, bigint, timestamptz) is
  'La medicación con la que comparar un formulario: la del último autorizado antes de p_corte o, si no hubo, la que había cargado el área. La llama solo cob_formulario_detalle.';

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

-- ---------------------------------------------------------------------
-- 7) Entregar un archivo (área o médico)
-- ---------------------------------------------------------------------
create or replace function public.cob_formulario_archivo(p_archivo_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_archivo jsonb;
begin
  if not ((select private.gestiona_coberturas()) or (select private.autoriza_formularios())) then
    raise exception 'no_autorizado';
  end if;
  select jsonb_build_object('id', f.id, 'ruta', f.ruta, 'nombre', f.nombre, 'mime', f.mime, 'bytes', f.bytes)
    into v_archivo
    from public.cob_formularios_archivos f
   where f.id = p_archivo_id and private.cob_puede_leer_ruta_formulario(f.ruta);
  if v_archivo is null then
    raise exception 'archivo_no_disponible';
  end if;
  return v_archivo;
end;
$$;
revoke execute on function public.cob_formulario_archivo(uuid) from public, anon, authenticated;
grant execute on function public.cob_formulario_archivo(uuid) to authenticated;
comment on function public.cob_formulario_archivo(uuid) is
  'Ruta, nombre, tipo y tamaño de un archivo de formulario, para bajarlo de Storage con la sesión de quien pide. Lo usa quien gestiona coberturas, o el médico que ya abrió el detalle de esa solicitud. Códigos: no_autorizado, archivo_no_disponible.';

-- ---------------------------------------------------------------------
-- 8) Avisos push: a quién mandar (el envío lo hace el servidor de la app)
-- ---------------------------------------------------------------------
-- Nunca recibe un perfil: sale de la solicitud y de quién llama.
--   - pendiente: quien la cargó avisa a los médicos activos (menos a sí mismo);
--   - decidida: quien la decidió avisa a quien la cargó (si sigue activo y con permiso).
-- Y solo en los 15 minutos siguientes: alcanza para el aviso y no deja una
-- puerta abierta para leer suscripciones ajenas.
create or replace function private.cob_formulario_destinatarios(p_solicitud_id bigint)
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_sol record;
begin
  select s.estado, s.cargado_por, s.cargado_en, s.decidido_por, s.decidido_en into v_sol
    from public.cob_formularios_solicitudes s where s.id = p_solicitud_id;
  if found and v_sol.estado = 'pendiente' and v_sol.cargado_por = v_uid and v_sol.cargado_en > now() - interval '15 minutes'
     and (select private.gestiona_coberturas()) then
    return query select p.id from public.perfiles p where p.activo and p.autoriza_formularios and p.id <> v_uid;
    return;
  end if;
  if found and v_sol.decidido_por = v_uid and v_sol.decidido_en > now() - interval '15 minutes'
     and (select private.autoriza_formularios()) then
    return query select p.id from public.perfiles p where p.id = v_sol.cargado_por and p.activo and p.gestiona_coberturas;
    return;
  end if;
  raise exception 'no_autorizado';
end;
$$;
revoke execute on function private.cob_formulario_destinatarios(bigint) from public, anon, authenticated;
comment on function private.cob_formulario_destinatarios(bigint) is
  'A quién avisar de una solicitud según quién llama y su estado. Lanza no_autorizado si no le corresponde o pasaron 15 minutos.';

create or replace function public.cob_formulario_suscripciones(p_solicitud_id bigint)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_destinatarios uuid[] := array(select private.cob_formulario_destinatarios(p_solicitud_id));
begin
  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
   where s.perfil_id = any (v_destinatarios)
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.cob_formulario_suscripciones(bigint) from public, anon, authenticated;
grant execute on function public.cob_formulario_suscripciones(bigint) to authenticated;
comment on function public.cob_formulario_suscripciones(bigint) is
  'Suscripciones push para avisar de una solicitud: al enviarla, las de los médicos; al decidirla, las de quien la cargó. Solo para quien acaba de enviarla o decidirla (15 minutos). Código: no_autorizado.';

-- ---------------------------------------------------------------------
-- 9) La medicación autorizada no la cambia el área
-- ---------------------------------------------------------------------
-- Igual que en 20261202120000_coberturas_padron, más el control del origen.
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
  v_origen      text;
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
    select m.origen into v_origen
      from public.cob_medicacion_habitual m where m.id = p_id and m.afiliado_id = p_afiliado_id for update;
    if not found then
      raise exception 'medicacion_no_encontrada';
    end if;
    -- Lo que autorizó el médico solo cambia con otro formulario autorizado.
    if v_origen = 'formulario' then
      raise exception 'medicacion_autorizada';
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
  'Alta (p_id null), edición o baja (p_baja: borra la línea) de la medicación que carga el área. Una línea autorizada por el médico (origen formulario) no se edita ni se quita. Solo con gestiona_coberturas. Códigos: no_autorizado, datos_invalidos, afiliado_no_encontrado, medicacion_no_encontrada, medicacion_autorizada, descripcion_invalida, cantidad_invalida, droga_no_encontrada.';

-- ---------------------------------------------------------------------
-- 10) El importador del padrón respeta la medicación autorizada
-- ---------------------------------------------------------------------
-- Igual que en 20261202140000_coberturas_importar, salvo el bloque de la
-- medicación.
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
    'plan', 'provincia', 'localidad', 'notas', 'formularios', 'formulario_sin_fecha', 'programas', 'medicaciones']);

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

-- ---------------------------------------------------------------------
-- 11) Sin atajo: registrar un formulario solo con la fecha
-- ---------------------------------------------------------------------
-- Saltearía al médico. La función queda porque la usa por dentro
-- private.cob_importar_afiliado (security definer, con los permisos del dueño).
revoke execute on function public.cob_registrar_formulario(bigint, date) from public, anon, authenticated;
comment on function public.cob_registrar_formulario(bigint, date) is
  'USO INTERNO (desde el 15/12/2026): la llama solo el importador del padrón para los formularios con fecha del Excel. Desde la app, un formulario se carga con cob_enviar_formulario y lo autoriza el médico. Códigos: no_autorizado, afiliado_no_encontrado, fecha_invalida, fecha_futura.';

comment on table public.cob_formularios_cronicidad is
  'Coberturas especiales: historial de formularios de cronicidad (solo se agregan filas). El VIGENTE es el de fecha más alta (si hay dos con la misma fecha, el de mayor id; vista cob_formulario_vigente). Vence a los 6 meses (cob_estado_cronicidad). Lo escribe cob_decidir_formulario cuando el médico autoriza (cargado_por = el médico) y el importador del padrón para los del Excel.';
