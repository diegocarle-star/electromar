-- =====================================================================
-- Permisos por horas: un rato de ausencia (trámite, turno médico) que un
-- administrador aprueba o rechaza (23/12/2026, spec:
-- docs/SPEC_PERMISOS_HORAS.md, sección 5).
-- Qué hace:
--   1. Tablas nuevas (RLS activo, sin escritura directa desde el cliente):
--      - public.permisos_horas: el pedido (día, desde, hasta, motivo, estado).
--      - public.permiso_horas_archivos: los comprobantes (inmutable).
--      - public.permiso_horas_eventos: historial (inmutable).
--      Las lee el dueño (activo) y cualquier admin activo; nadie más.
--   2. RPC (security definer): pedir_permiso_horas, resolver_permiso_horas,
--      pedir_comprobante_permiso, agregar_comprobante_permiso,
--      cancelar_permiso_horas, permisos_horas_dias (para Presencia: solo
--      aprobados, nunca motivo, comentario ni archivos) y
--      permiso_horas_suscripciones (push acotado a quien acaba de actuar).
--   3. Reemplaza private.puede_leer_ruta_certificado y
--      private.validar_archivos_inasistencia (desde 20261223120000) para que
--      conozcan los archivos de los permisos. Mismo bucket "certificados".
--
-- Van en tablas propias y no en "inasistencias" porque todo lo que lee esa
-- tabla entiende días completos (spec, sección 4).
--
-- DATOS DE SALUD: igual que las faltas. Ni motivo, comentario, nombres ni
-- horario viajan en logs, timbre ni push. Las pruebas usan datos inventados.
--
-- Publicación: solo agrega; las dos funciones reemplazadas siguen valiendo
-- con el código anterior.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Tablas
-- ---------------------------------------------------------------------
create table public.permisos_horas (
  id                    bigint generated always as identity primary key,
  perfil_id             uuid not null references public.perfiles (id) on delete restrict,
  fecha                 date not null,
  hora_desde            time not null,
  hora_hasta            time not null,
  motivo                text not null
                        check (motivo in ('enfermedad', 'turno_medico', 'familiar_enfermo', 'examen', 'tramite',
                                          'mudanza', 'fallecimiento_familiar', 'otro')),
  comentario            text check (comentario is null or char_length(comentario) between 1 and 500),
  estado                text not null default 'pendiente'
                        check (estado in ('pendiente', 'aprobado', 'rechazado', 'cancelado')),
  -- "Foto" de quién lo cargó: un empleado no lee perfiles ajenos.
  cargado_por           uuid not null references public.perfiles (id) on delete restrict,
  cargado_por_nombre    text not null check (char_length(cargado_por_nombre) between 1 and 120),
  comprobante_pedido_en timestamptz,
  resuelto_por          uuid references public.perfiles (id) on delete restrict,
  resuelto_por_nombre   text check (resuelto_por_nombre is null or char_length(resuelto_por_nombre) between 1 and 120),
  resuelto_en           timestamptz,
  motivo_resolucion     text check (motivo_resolucion is null or char_length(motivo_resolucion) between 1 and 500),
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  constraint permisos_horas_duracion_check check (hora_hasta - hora_desde >= interval '15 minutes'),
  constraint permisos_horas_minutos_enteros_check
    check (extract(second from hora_desde) = 0 and extract(second from hora_hasta) = 0),
  constraint permisos_horas_otro_con_comentario_check
    check (motivo <> 'otro' or (comentario is not null and char_length(btrim(comentario)) >= 3)),
  constraint permisos_horas_resuelto_coherente_check
    check (estado not in ('aprobado', 'rechazado')
           or (resuelto_por is not null and resuelto_por_nombre is not null and resuelto_en is not null)),
  constraint permisos_horas_rechazado_con_motivo_check
    check (estado <> 'rechazado' or motivo_resolucion is not null),
  constraint permisos_horas_pendiente_sin_resolucion_check
    check (estado <> 'pendiente' or (resuelto_por is null and resuelto_en is null and motivo_resolucion is null))
);

create index permisos_horas_perfil_idx on public.permisos_horas (perfil_id, fecha);
create index permisos_horas_fecha_idx on public.permisos_horas (fecha) where estado = 'aprobado';
create index permisos_horas_cargado_por_idx on public.permisos_horas (cargado_por);
create index permisos_horas_resuelto_por_idx on public.permisos_horas (resuelto_por);

comment on table public.permisos_horas is
  'Pedidos de permiso por horas (DATOS DE SALUD: los ve el dueño y cualquier admin). Se escribe solo con las RPC de permisos; nadie escribe directo.';

create table public.permiso_horas_archivos (
  id          uuid primary key default gen_random_uuid(),
  permiso_id  bigint not null references public.permisos_horas (id) on delete restrict,
  ruta        text not null unique,
  mime        text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes       integer not null check (bytes between 1 and 4194304),
  nombre      text not null check (char_length(nombre) between 1 and 120 and nombre !~ '[[:cntrl:]/\\]'),
  subido_por  uuid not null references public.perfiles (id) on delete restrict,
  creado_en   timestamptz not null default now()
);

create index permiso_horas_archivos_permiso_idx on public.permiso_horas_archivos (permiso_id);
create index permiso_horas_archivos_subido_por_idx on public.permiso_horas_archivos (subido_por);

comment on table public.permiso_horas_archivos is
  'Comprobantes de cada permiso (hasta 5), en el bucket privado "certificados". Inmutable: un archivo no se borra ni se reemplaza. Solo lo escriben las RPC.';

create table public.permiso_horas_eventos (
  id            bigint generated always as identity primary key,
  permiso_id    bigint not null references public.permisos_horas (id) on delete restrict,
  tipo          text not null
                check (tipo in ('pedido', 'comprobante_agregado', 'comprobante_pedido', 'aprobado', 'rechazado',
                                'cancelado')),
  motivo        text check (motivo is null or char_length(motivo) between 1 and 500),
  autor_id      uuid references public.perfiles (id) on delete restrict,
  autor_nombre  text,
  creado_en     timestamptz not null default now()
);

create index permiso_horas_eventos_permiso_idx on public.permiso_horas_eventos (permiso_id, creado_en);
create index permiso_horas_eventos_autor_idx on public.permiso_horas_eventos (autor_id);

comment on table public.permiso_horas_eventos is
  'Historial inmutable de cada permiso por horas (quién, qué y cuándo). Solo lo escriben las RPC.';

-- Misma traba que el historial de inasistencias: frena también al panel.
create trigger permiso_horas_archivos_no_se_editan
  before update or delete on public.permiso_horas_archivos
  for each row execute function private.inasistencia_historial_inmutable();
create trigger permiso_horas_archivos_no_se_vacian
  before truncate on public.permiso_horas_archivos
  for each statement execute function private.inasistencia_historial_inmutable();
create trigger permiso_horas_eventos_no_se_editan
  before update or delete on public.permiso_horas_eventos
  for each row execute function private.inasistencia_historial_inmutable();
create trigger permiso_horas_eventos_no_se_vacian
  before truncate on public.permiso_horas_eventos
  for each statement execute function private.inasistencia_historial_inmutable();

-- ---------------------------------------------------------------------
-- 2) Quién puede ver un permiso y RLS
-- ---------------------------------------------------------------------
create or replace function private.puede_ver_permiso_horas(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.es_admin()), false)
      or (
        coalesce((select private.es_activo()), false)
        and exists (
          select 1 from public.permisos_horas p
           where p.id = p_id and p.perfil_id = (select auth.uid())
        )
      );
$$;
revoke execute on function private.puede_ver_permiso_horas(bigint) from public, anon, authenticated;
-- Las políticas se evalúan con el rol de quien consulta: necesita ejecutarla.
grant execute on function private.puede_ver_permiso_horas(bigint) to authenticated;
comment on function private.puede_ver_permiso_horas(bigint) is
  'Verdadero si quien llama es admin activo, o el dueño activo del permiso. Lo usan las políticas de lectura.';

alter table public.permisos_horas enable row level security;
alter table public.permiso_horas_archivos enable row level security;
alter table public.permiso_horas_eventos enable row level security;
revoke all on public.permisos_horas, public.permiso_horas_archivos, public.permiso_horas_eventos from public, anon, authenticated;
grant select on public.permisos_horas, public.permiso_horas_archivos, public.permiso_horas_eventos to authenticated;

create policy "permisos_horas: el dueño (activo) o admin" on public.permisos_horas
  for select to authenticated
  using (
    (perfil_id = (select auth.uid()) and (select private.es_activo()))
    or (select private.es_admin())
  );
create policy "permiso_horas_archivos: el dueño (activo) o admin" on public.permiso_horas_archivos
  for select to authenticated
  using (private.puede_ver_permiso_horas(permiso_id));
create policy "permiso_horas_eventos: el dueño (activo) o admin" on public.permiso_horas_eventos
  for select to authenticated
  using (private.puede_ver_permiso_horas(permiso_id));
-- Sin políticas de insert, update ni delete: se escribe solo con las RPC.

-- ---------------------------------------------------------------------
-- 3) Comprobantes: las dos funciones de inasistencias conocen los permisos
-- ---------------------------------------------------------------------
create or replace function private.puede_leer_ruta_certificado(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.inasistencia_partes_ruta(p_ruta) is not null
     and (
       (
         coalesce((select private.es_activo()), false)
         and (private.inasistencia_partes_ruta(p_ruta))[1] = (select auth.uid())::text
         and not exists (select 1 from public.inasistencia_archivos r where r.ruta = p_ruta)
         and not exists (select 1 from public.permiso_horas_archivos s where s.ruta = p_ruta)
       )
       or exists (
         select 1 from public.inasistencia_archivos a
          where a.ruta = p_ruta and private.puede_ver_inasistencia(a.inasistencia_id)
       )
       or exists (
         select 1 from public.permiso_horas_archivos h
          where h.ruta = p_ruta and private.puede_ver_permiso_horas(h.permiso_id)
       )
     );
$$;
revoke execute on function private.puede_leer_ruta_certificado(text) from public, anon, authenticated;
grant execute on function private.puede_leer_ruta_certificado(text) to authenticated;
comment on function private.puede_leer_ruta_certificado(text) is
  'Lee un certificado o comprobante quien puede ver el aviso o permiso donde está registrado, o quien lo subió (carpeta propia, si sigue activo) mientras no esté registrado.';

-- p_ya: cuántos archivos tiene ya el aviso o permiso (el tope de 5 es en total).
create or replace function private.validar_archivos_inasistencia(p_archivos jsonb, p_ya integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_item     jsonb;
  v_ruta     text;
  v_mime     text;
  v_ext      text;
  v_nombre   text;
  v_tam      bigint;
  v_obj_mime text;
  v_rutas    text[] := '{}';
  v_salida   jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_archivos) is distinct from 'array' then
    raise exception 'archivos_invalidos';
  end if;
  if jsonb_array_length(p_archivos) + coalesce(p_ya, 0) > 5 then
    raise exception 'demasiados_archivos';
  end if;

  for v_item in select x from jsonb_array_elements(p_archivos) as t (x) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or (select array_agg(k order by k) from jsonb_object_keys(v_item) as k) is distinct from array['mime', 'nombre', 'ruta']
       or jsonb_typeof(v_item -> 'ruta') is distinct from 'string'
       or jsonb_typeof(v_item -> 'nombre') is distinct from 'string'
       or jsonb_typeof(v_item -> 'mime') is distinct from 'string' then
      raise exception 'archivos_invalidos';
    end if;
    v_ruta := v_item ->> 'ruta';
    v_mime := v_item ->> 'mime';
    v_ext := (private.inasistencia_partes_ruta(v_ruta))[2];
    if v_ext is null or not ((v_mime, v_ext) in (
         ('image/jpeg', 'jpg'), ('image/png', 'png'), ('image/webp', 'webp'), ('application/pdf', 'pdf'))) then
      raise exception 'archivos_invalidos';
    end if;

    -- Que exista y lo haya subido quien llama.
    select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
      into v_tam, v_obj_mime
      from storage.objects o
     where o.bucket_id = 'certificados'
       and o.name = v_ruta
       and coalesce(o.owner_id, o.owner::text) = v_uid::text;
    if not found then
      raise exception 'archivo_no_encontrado';
    end if;
    if v_ruta = any (v_rutas)
       or exists (select 1 from public.inasistencia_archivos a where a.ruta = v_ruta)
       or exists (select 1 from public.permiso_horas_archivos h where h.ruta = v_ruta) then
      raise exception 'archivo_usado';
    end if;
    if v_tam is null or v_tam < 1 or v_obj_mime is distinct from v_mime then
      raise exception 'archivos_invalidos';
    end if;
    if v_tam > 4194304 then
      raise exception 'archivo_grande';
    end if;

    v_nombre := left(btrim(regexp_replace(v_item ->> 'nombre', '[[:cntrl:]/\\]', '', 'g')), 120);
    if v_nombre in ('', '.', '..') then
      v_nombre := 'archivo.' || v_ext;
    end if;
    v_rutas := v_rutas || v_ruta;
    v_salida := v_salida || jsonb_build_object('ruta', v_ruta, 'nombre', v_nombre, 'mime', v_mime, 'bytes', v_tam);
  end loop;
  return v_salida;
end;
$$;
revoke execute on function private.validar_archivos_inasistencia(jsonb, integer) from public, anon, authenticated;
comment on function private.validar_archivos_inasistencia(jsonb, integer) is
  'Controla los archivos de un aviso o permiso: forma, que existan y los haya subido quien llama, que no estén usados en ninguno de los dos, 4 MB y tope de 5 en total. Códigos: archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

-- ---------------------------------------------------------------------
-- 4) Ayudas internas de las RPC
-- ---------------------------------------------------------------------
create or replace function private.anotar_evento_permiso_horas(p_id bigint, p_tipo text, p_motivo text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.permiso_horas_eventos (permiso_id, tipo, motivo, autor_id, autor_nombre)
  values (p_id, p_tipo, p_motivo, (select auth.uid()), private.inasistencia_nombre_perfil((select auth.uid())));
$$;
revoke execute on function private.anotar_evento_permiso_horas(bigint, text, text) from public, anon, authenticated;
comment on function private.anotar_evento_permiso_horas(bigint, text, text) is
  'Suma un evento al historial de un permiso con quien llama como autor.';

-- Timbre con solo {tipo, id}: al dueño y al canal de admins. Usa el tipo
-- 'inasistencia' porque solo sirve para refrescar esas pantallas.
create or replace function private.timbre_permiso_horas(p_id bigint, p_perfil uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.tocar_timbre('u:' || p_perfil::text, 'inasistencia', p_id);
  perform private.tocar_timbre('admins', 'inasistencia', p_id);
end;
$$;
revoke execute on function private.timbre_permiso_horas(bigint, uuid) from public, anon, authenticated;
comment on function private.timbre_permiso_horas(bigint, uuid) is
  'Avisa por Realtime {tipo: inasistencia, id del permiso} a u:<dueño> y a admins. Nunca lleva texto.';

create or replace function private.guardar_archivos_permiso_horas(p_id bigint, p_archivos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.permiso_horas_archivos (permiso_id, ruta, mime, bytes, nombre, subido_por)
  select p_id, f.ruta, f.mime, f.bytes, f.nombre, (select auth.uid())
    from jsonb_to_recordset(p_archivos) as f (ruta text, mime text, bytes integer, nombre text);
exception when unique_violation then
  raise exception 'archivo_usado';
end;
$$;
revoke execute on function private.guardar_archivos_permiso_horas(bigint, jsonb) from public, anon, authenticated;
comment on function private.guardar_archivos_permiso_horas(bigint, jsonb) is
  'Registra archivos ya validados en un permiso. Si otro permiso los usó en el medio, archivo_usado.';

-- ---------------------------------------------------------------------
-- 5) RPC
-- ---------------------------------------------------------------------
-- p_perfil nulo = el propio; otra persona, solo un admin y siempre un interno activo.
-- "Dentro de la jornada" no se controla acá: lo hace la aplicación, que sabe
-- resolver el horario del día.
create or replace function public.pedir_permiso_horas(
  p_perfil uuid,
  p_fecha date,
  p_desde time,
  p_hasta time,
  p_motivo text,
  p_comentario text,
  p_archivos jsonb default '[]'
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_dueno      uuid := coalesce(p_perfil, (select auth.uid()));
  v_hoy        date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_comentario text;
  v_archivos   jsonb := '[]'::jsonb;
  v_id         bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if v_dueno <> v_uid then
    if not (select private.es_admin()) then
      raise exception 'no_autorizado';
    end if;
    if not exists (
      select 1 from public.perfiles p where p.id = v_dueno and p.activo and p.tipo = 'interno'
    ) then
      raise exception 'persona_invalida';
    end if;
  end if;

  if p_fecha is null or p_fecha < v_hoy - 30 or p_fecha > v_hoy + 365 then
    raise exception 'fecha_invalida';
  end if;
  if p_desde is null or p_hasta is null
     or extract(second from p_desde) <> 0 or extract(second from p_hasta) <> 0
     or p_hasta - p_desde < interval '15 minutes' then
    raise exception 'horas_invalidas';
  end if;

  if p_motivo is null or p_motivo <> all (array['enfermedad', 'turno_medico', 'familiar_enfermo', 'examen',
                                                'tramite', 'mudanza', 'fallecimiento_familiar', 'otro']) then
    raise exception 'motivo_invalido';
  end if;

  v_comentario := nullif(private.limpiar_texto(p_comentario), '');
  if char_length(coalesce(v_comentario, '')) > 500 then
    raise exception 'comentario_largo';
  end if;
  if p_motivo = 'otro' and char_length(coalesce(v_comentario, '')) < 3 then
    raise exception 'comentario_obligatorio';
  end if;

  if p_archivos is null then
    raise exception 'archivos_invalidos';
  end if;
  if jsonb_typeof(p_archivos) is distinct from 'array' or jsonb_array_length(p_archivos) > 0 then
    v_archivos := private.validar_archivos_inasistencia(p_archivos, 0);
  end if;

  -- El mismo candado por persona que avisar_inasistencia.
  perform pg_advisory_xact_lock(hashtext('inasistencias:' || v_dueno::text));
  if exists (
    select 1 from public.permisos_horas p
     where p.perfil_id = v_dueno
       and p.fecha = p_fecha
       and p.estado in ('pendiente', 'aprobado')
       and p_desde < p.hora_hasta
       and p_hasta > p.hora_desde
  ) then
    raise exception 'permiso_superpuesto';
  end if;
  if exists (
    select 1 from public.inasistencias i
     where i.perfil_id = v_dueno
       and i.estado in ('avisada', 'justificada', 'no_justificada')
       and p_fecha between i.desde and i.hasta
  ) then
    raise exception 'dia_con_inasistencia';
  end if;

  insert into public.permisos_horas (perfil_id, fecha, hora_desde, hora_hasta, motivo, comentario, cargado_por, cargado_por_nombre)
  values (v_dueno, p_fecha, p_desde, p_hasta, p_motivo, v_comentario, v_uid, private.inasistencia_nombre_perfil(v_uid))
  returning id into v_id;

  perform private.anotar_evento_permiso_horas(v_id, 'pedido', null);
  if jsonb_array_length(v_archivos) > 0 then
    perform private.guardar_archivos_permiso_horas(v_id, v_archivos);
  end if;
  perform private.timbre_permiso_horas(v_id, v_dueno);
  return v_id;
end;
$$;
revoke execute on function public.pedir_permiso_horas(uuid, date, time, time, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.pedir_permiso_horas(uuid, date, time, time, text, text, jsonb) to authenticated;
comment on function public.pedir_permiso_horas(uuid, date, time, time, text, text, jsonb) is
  'Crea un pedido de permiso por horas y devuelve su id. p_perfil nulo = el propio; por otra persona, solo un admin. p_archivos: [{ruta, nombre, mime}], hasta 5. Códigos: no_autorizado, persona_invalida, fecha_invalida, horas_invalidas, motivo_invalido, comentario_largo, comentario_obligatorio, permiso_superpuesto, dia_con_inasistencia, archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

create or replace function public.resolver_permiso_horas(p_id bigint, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.permisos_horas%rowtype;
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;
  if p_estado is null or p_estado not in ('aprobado', 'rechazado') then
    raise exception 'estado_invalido';
  end if;
  if char_length(coalesce(v_motivo, '')) > 500 then
    raise exception 'motivo_largo';
  end if;

  select * into v_row from public.permisos_horas p where p.id = p_id for update;
  if not found then
    raise exception 'permiso_no_encontrado';
  end if;
  if v_row.perfil_id = v_uid then
    raise exception 'no_resolves_el_tuyo';
  end if;
  if v_row.estado = 'cancelado' or v_row.estado = p_estado then
    raise exception 'transicion_invalida';
  end if;
  -- Rechazar exige motivo, y también cambiar una decisión ya tomada.
  if v_motivo is null and (p_estado = 'rechazado' or v_row.estado in ('aprobado', 'rechazado')) then
    raise exception 'motivo_obligatorio';
  end if;
  -- Un rechazado no bloqueó mientras tanto: al reaprobarlo no puede pisar otro.
  -- Las faltas no se controlan acá (en Presencia manda la falta).
  if p_estado = 'aprobado' and v_row.estado = 'rechazado' then
    perform pg_advisory_xact_lock(hashtext('inasistencias:' || v_row.perfil_id::text));
    if exists (
      select 1 from public.permisos_horas p
       where p.perfil_id = v_row.perfil_id
         and p.fecha = v_row.fecha
         and p.id <> p_id
         and p.estado in ('pendiente', 'aprobado')
         and v_row.hora_desde < p.hora_hasta
         and v_row.hora_hasta > p.hora_desde
    ) then
      raise exception 'permiso_superpuesto';
    end if;
  end if;

  update public.permisos_horas p
     set estado = p_estado,
         resuelto_por = v_uid,
         resuelto_por_nombre = private.inasistencia_nombre_perfil(v_uid),
         resuelto_en = now(),
         motivo_resolucion = v_motivo,
         actualizado_en = now()
   where p.id = p_id;
  perform private.anotar_evento_permiso_horas(p_id, p_estado, v_motivo);
  perform private.timbre_permiso_horas(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.resolver_permiso_horas(bigint, text, text) from public, anon, authenticated;
grant execute on function public.resolver_permiso_horas(bigint, text, text) to authenticated;
comment on function public.resolver_permiso_horas(bigint, text, text) is
  'Un admin marca un permiso como aprobado o rechazado (nunca el propio). Motivo obligatorio para rechazar y para cambiar una decisión. Un rechazado no se aprueba si pisa otro pendiente o aprobado. Códigos: no_autorizado, estado_invalido, motivo_largo, permiso_no_encontrado, no_resolves_el_tuyo, transicion_invalida, motivo_obligatorio, permiso_superpuesto.';

create or replace function public.pedir_comprobante_permiso(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.permisos_horas%rowtype;
begin
  if v_uid is null or not (select private.es_admin()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.permisos_horas p where p.id = p_id for update;
  if not found then
    raise exception 'permiso_no_encontrado';
  end if;
  if v_row.perfil_id = v_uid then
    raise exception 'no_resolves_el_tuyo';
  end if;
  if v_row.estado = 'cancelado' then
    raise exception 'transicion_invalida';
  end if;

  update public.permisos_horas p
     set comprobante_pedido_en = now(), actualizado_en = now()
   where p.id = p_id;
  perform private.anotar_evento_permiso_horas(p_id, 'comprobante_pedido', null);
  perform private.timbre_permiso_horas(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.pedir_comprobante_permiso(bigint) from public, anon, authenticated;
grant execute on function public.pedir_comprobante_permiso(bigint) to authenticated;
comment on function public.pedir_comprobante_permiso(bigint) is
  'Un admin le pide el comprobante a quien pidió el permiso (nunca sobre el propio, ni sobre uno cancelado). Códigos: no_autorizado, permiso_no_encontrado, no_resolves_el_tuyo, transicion_invalida.';

create or replace function public.agregar_comprobante_permiso(p_id bigint, p_archivos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_row      public.permisos_horas%rowtype;
  v_archivos jsonb;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select * into v_row from public.permisos_horas p where p.id = p_id for update;
  -- Ajeno e inexistente dan lo mismo: no se revela cuál es cuál.
  if not found or (v_row.perfil_id <> v_uid and not (select private.es_admin())) then
    raise exception 'permiso_no_encontrado';
  end if;
  if v_row.estado = 'cancelado' then
    raise exception 'transicion_invalida';
  end if;
  if jsonb_typeof(p_archivos) is distinct from 'array' or jsonb_array_length(p_archivos) = 0 then
    raise exception 'archivos_invalidos';
  end if;

  v_archivos := private.validar_archivos_inasistencia(
    p_archivos, (select count(*)::int from public.permiso_horas_archivos a where a.permiso_id = p_id));
  perform private.guardar_archivos_permiso_horas(p_id, v_archivos);

  update public.permisos_horas p
     set comprobante_pedido_en = null, actualizado_en = now()
   where p.id = p_id;
  perform private.anotar_evento_permiso_horas(p_id, 'comprobante_agregado', null);
  perform private.timbre_permiso_horas(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.agregar_comprobante_permiso(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.agregar_comprobante_permiso(bigint, jsonb) to authenticated;
comment on function public.agregar_comprobante_permiso(bigint, jsonb) is
  'Suma comprobantes a un permiso no cancelado (el dueño o un admin) y apaga el pedido de comprobante. Hasta 5 en total. Códigos: no_autorizado, permiso_no_encontrado, transicion_invalida, archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

create or replace function public.cancelar_permiso_horas(p_id bigint, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_row    public.permisos_horas%rowtype;
  v_motivo text := nullif(private.limpiar_texto(p_motivo), '');
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(coalesce(v_motivo, '')) > 500 then
    raise exception 'motivo_largo';
  end if;

  select * into v_row from public.permisos_horas p where p.id = p_id for update;
  if not found then
    raise exception 'permiso_no_encontrado';
  end if;

  if v_row.perfil_id = v_uid then
    -- Como dueño (también un admin sobre el propio): pendiente, o aprobado que
    -- todavía no empezó según la hora de Argentina.
    if not (
      v_row.estado = 'pendiente'
      or (v_row.estado = 'aprobado'
          and (v_row.fecha + v_row.hora_desde) at time zone 'America/Argentina/Buenos_Aires' > now())
    ) then
      raise exception 'transicion_invalida';
    end if;
  else
    if not (select private.es_admin()) then
      raise exception 'permiso_no_encontrado';
    end if;
    if v_row.estado = 'cancelado' then
      raise exception 'transicion_invalida';
    end if;
    if v_motivo is null then
      raise exception 'motivo_obligatorio';
    end if;
  end if;

  update public.permisos_horas p
     set estado = 'cancelado', actualizado_en = now()
   where p.id = p_id;
  perform private.anotar_evento_permiso_horas(p_id, 'cancelado', v_motivo);
  perform private.timbre_permiso_horas(p_id, v_row.perfil_id);
end;
$$;
revoke execute on function public.cancelar_permiso_horas(bigint, text) from public, anon, authenticated;
grant execute on function public.cancelar_permiso_horas(bigint, text) to authenticated;
comment on function public.cancelar_permiso_horas(bigint, text) is
  'Cancela un permiso. El dueño (también un admin sobre el propio) si está pendiente, o aprobado y sin empezar; un admin sobre uno ajeno, siempre que no esté cancelado y con motivo. Códigos: no_autorizado, motivo_largo, permiso_no_encontrado, transicion_invalida, motivo_obligatorio.';

-- Para Presencia: las horas aprobadas. Un admin ve a todos; un empleado, solo
-- lo suyo. Nunca devuelve motivo, comentario ni archivos.
create or replace function public.permisos_horas_dias(p_desde date, p_hasta date)
returns table (perfil_id uuid, fecha date, hora_desde time, hora_hasta time)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_admin boolean;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'fecha_invalida';
  end if;
  v_admin := (select private.es_admin());

  return query
  select p.perfil_id, p.fecha, p.hora_desde, p.hora_hasta
    from public.permisos_horas p
   where p.estado = 'aprobado'
     and p.fecha between p_desde and p_hasta
     and (v_admin or p.perfil_id = v_uid)
   order by p.fecha, p.perfil_id, p.hora_desde;
end;
$$;
revoke execute on function public.permisos_horas_dias(date, date) from public, anon, authenticated;
grant execute on function public.permisos_horas_dias(date, date) to authenticated;
comment on function public.permisos_horas_dias(date, date) is
  'Permisos aprobados del rango: persona, fecha y horas. Un admin ve a todos; un empleado, solo lo suyo. Nunca devuelve motivo, comentario ni archivos. Códigos: no_autorizado, fecha_invalida.';

-- Push acotado, con las mismas reglas que inasistencia_suscripciones.
create or replace function public.permiso_horas_suscripciones(p_id bigint)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_dueno         uuid;
  v_destinatarios uuid[];
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  select p.perfil_id into v_dueno
    from public.permisos_horas p
   where p.id = p_id
     and exists (
       select 1 from public.permiso_horas_eventos e
        where e.permiso_id = p.id
          and e.autor_id = v_uid
          and e.creado_en > now() - interval '10 minutes'
     );
  -- Ajeno, viejo o inexistente dan lo mismo.
  if not found then
    raise exception 'no_autorizado';
  end if;

  if v_dueno = v_uid then
    v_destinatarios := array(
      select f.id from public.perfiles f
       where f.rol = 'admin' and f.activo and f.tipo = 'interno' and f.id <> v_uid);
  elsif (select private.es_admin()) then
    v_destinatarios := array(
      select f.id from public.perfiles f
       where f.id = v_dueno and f.activo and f.tipo = 'interno');
  else
    raise exception 'no_autorizado';
  end if;

  return query
  update public.push_suscripciones s
     set ultimo_uso_en = now()
   where s.perfil_id = any (v_destinatarios)
  returning s.endpoint, s.p256dh, s.auth;
end;
$$;
revoke execute on function public.permiso_horas_suscripciones(bigint) from public, anon, authenticated;
grant execute on function public.permiso_horas_suscripciones(bigint) to authenticated;
comment on function public.permiso_horas_suscripciones(bigint) is
  'Suscripciones push para avisar de un permiso, solo a quien acaba de actuar (10 minutos): si actuó el dueño, las de los admins activos menos él; si actuó un admin ajeno, las del dueño. Código: no_autorizado.';
