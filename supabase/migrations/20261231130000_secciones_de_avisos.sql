-- =====================================================================
-- Avisos directos por secciones: cada aviso es un avance, un bloqueo o
-- alerta, o una decisión requerida (28/12/2026, spec: SPEC_AVISOS_SECCIONES).
-- Qué hace:
--   1. Columna avisos_directos.tipo. Los avisos ya enviados que pedían una
--      decisión pasan a 'decision'; los demás, a 'avance'. No cambia nada más.
--   2. crear_aviso_directo y listar_avisos_directos aceptan p_tipo (opcional).
--   3. resumen_avisos_directos: los números de las tres tarjetas.
--
-- Publicación: va ANTES que el código. El código anterior llama a las RPC por
-- nombre de parámetro y sin p_tipo: sigue andando igual.
-- No toca políticas, bucket, campana, timbre ni push.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) El tipo
-- ---------------------------------------------------------------------
alter table public.avisos_directos add column tipo text;

-- Antes de sumar el tipo a lo que no cambia (más abajo): después ya no se podría.
update public.avisos_directos set tipo = case when pide_decision then 'decision' else 'avance' end;

alter table public.avisos_directos
  alter column tipo set not null,
  add constraint avisos_directos_tipo_check check (tipo in ('avance', 'alerta', 'decision')),
  add constraint avisos_directos_tipo_decision_check check (pide_decision = (tipo = 'decision'));

comment on column public.avisos_directos.tipo is
  'Sección del aviso: avance, alerta (bloqueos y alertas) o decision (decisiones requeridas). No cambia. pide_decision es verdadero solo en decision.';

create or replace function private.aviso_directo_solo_avanza()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.remitente_id, new.remitente_nombre, new.destinatario_id, new.destinatario_nombre,
      new.tema, new.titulo, new.detalle, new.pide_decision, new.tipo, new.creado_en)
     is distinct from
     (old.id, old.remitente_id, old.remitente_nombre, old.destinatario_id, old.destinatario_nombre,
      old.tema, old.titulo, old.detalle, old.pide_decision, old.tipo, old.creado_en)
     or (old.estado <> 'enviado' and new.estado is distinct from old.estado)
     or (old.visto_en is not null and new.visto_en is distinct from old.visto_en)
     or (old.decidido_en is not null and new.decidido_en is distinct from old.decidido_en)
     or (old.motivo is not null and new.motivo is distinct from old.motivo) then
    raise exception 'historial_no_se_modifica';
  end if;
  return new;
end;
$$;
revoke execute on function private.aviso_directo_solo_avanza() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) Crear y listar por tipo
-- ---------------------------------------------------------------------
create or replace function private.aviso_directo_en_espera(p_aviso public.avisos_directos, p_uid uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_uid = (p_aviso).remitente_id
     and (p_aviso).tipo = 'decision'
     and (p_aviso).estado = 'enviado'
     and not private.aviso_directo_pendiente(p_aviso, p_uid);
$$;
revoke execute on function private.aviso_directo_en_espera(public.avisos_directos, uuid) from public, anon, authenticated;
grant execute on function private.aviso_directo_en_espera(public.avisos_directos, uuid) to authenticated;
comment on function private.aviso_directo_en_espera(public.avisos_directos, uuid) is
  'Verdadero si es una decisión que mandó p_uid, sin contestar y sin novedades para leer. La usan el listado y el resumen.';

-- Se borran las versiones sin p_tipo: con las dos, una llamada sin tipo sería ambigua.
drop function public.crear_aviso_directo(uuid, text, text, text, boolean, jsonb);
create function public.crear_aviso_directo(
  p_destinatario uuid,
  p_tema text,
  p_titulo text,
  p_detalle text,
  p_pide_decision boolean,
  p_archivos jsonb default '[]',
  p_tipo text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_titulo   text := private.limpiar_texto(p_titulo);
  v_detalle  text := private.limpiar_texto(p_detalle);
  -- Sin tipo (código anterior o una pestaña vieja), sale de la casilla.
  v_tipo     text := coalesce(p_tipo, case when p_pide_decision then 'decision' else 'avance' end);
  v_archivos jsonb;
  v_id       bigint;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if not exists (
    select 1 from public.avisos_directos_pares par
      join public.perfiles p on p.id = par.destinatario_id
     where par.remitente_id = v_uid and par.destinatario_id = p_destinatario
       and p.activo and p.tipo = 'interno'
  ) then
    raise exception 'destinatario_invalido';
  end if;
  if p_tema is null or p_tema not in ('general', 'afiliado', 'plata', 'tarea_vencida') then
    raise exception 'tema_invalido';
  end if;
  if v_tipo not in ('avance', 'alerta', 'decision') then
    raise exception 'tipo_invalido';
  end if;
  if char_length(v_titulo) not between 3 and 120 then
    raise exception 'titulo_invalido';
  end if;
  if char_length(v_detalle) not between 1 and 4000 then
    raise exception 'detalle_invalido';
  end if;
  v_archivos := private.validar_archivos_aviso_directo(p_archivos, 5);

  insert into public.avisos_directos (remitente_id, remitente_nombre, destinatario_id, destinatario_nombre,
                                      tema, tipo, titulo, detalle, pide_decision)
  values (v_uid, private.aviso_directo_nombre(v_uid), p_destinatario, private.aviso_directo_nombre(p_destinatario),
          p_tema, v_tipo, v_titulo, v_detalle, v_tipo = 'decision')
  returning avisos_directos.id into v_id;

  perform private.anotar_evento_aviso_directo(v_id, 'creado', now());
  perform private.guardar_archivos_aviso_directo(v_id, null, v_archivos);
  perform private.timbre_aviso_directo(v_id);
  return v_id;
end;
$$;
revoke execute on function public.crear_aviso_directo(uuid, text, text, text, boolean, jsonb, text) from public, anon, authenticated;
grant execute on function public.crear_aviso_directo(uuid, text, text, text, boolean, jsonb, text) to authenticated;
comment on function public.crear_aviso_directo(uuid, text, text, text, boolean, jsonb, text) is
  'Crea un aviso directo (exige el par) y devuelve su id. p_tipo: avance, alerta o decision; con tipo, p_pide_decision no cuenta, y sin tipo sale de p_pide_decision. p_archivos: [{ruta, nombre, mime}], hasta 5. Códigos: no_autorizado, destinatario_invalido, tema_invalido, tipo_invalido, titulo_invalido, detalle_invalido, archivos_invalidos, demasiados_archivos, archivo_no_encontrado, archivo_usado, archivo_grande.';

-- security invoker: RLS decide qué filas entran (solo las propias). El texto
-- viaja por el cuerpo del pedido, nunca en la dirección.
drop function public.listar_avisos_directos(text, text, date, date, text, integer);
create function public.listar_avisos_directos(
  p_tema text,
  p_estado text,
  p_desde date,
  p_hasta date,
  p_texto text,
  p_pagina integer,
  p_tipo text default null
)
returns table (
  id bigint,
  soy_remitente boolean,
  remitente_nombre text,
  destinatario_nombre text,
  tema text,
  titulo text,
  pide_decision boolean,
  estado text,
  visto_en timestamptz,
  creado_en timestamptz,
  pendiente boolean,
  tipo text,
  en_espera boolean,
  respuestas integer,
  total bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid    uuid := (select auth.uid());
  v_texto  text := btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g'));
  v_pagina integer := coalesce(p_pagina, 1);
  v_patron text;
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;
  if char_length(p_texto) > 200
     or v_pagina < 1
     or p_tema not in ('general', 'afiliado', 'plata', 'tarea_vencida')
     or p_tipo not in ('avance', 'alerta', 'decision')
     or p_estado not in ('sin_ver', 'visto', 'espera_decision', 'aprobado', 'rechazado', 'anulado')
     or p_hasta < p_desde then
    raise exception 'filtro_invalido';
  end if;
  if v_texto <> '' then
    -- \ % _ se escapan: se busca tal cual lo escrito.
    v_patron := '%' || replace(replace(replace(private.normalizar(v_texto), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select a.id,
         a.remitente_id = v_uid,
         a.remitente_nombre,
         a.destinatario_nombre,
         a.tema,
         a.titulo,
         a.pide_decision,
         a.estado,
         a.visto_en,
         a.creado_en,
         private.aviso_directo_pendiente(a, v_uid),
         a.tipo,
         private.aviso_directo_en_espera(a, v_uid),
         (select count(*)::integer from public.avisos_directos_mensajes m where m.aviso_id = a.id),
         count(*) over ()
    from public.avisos_directos a
   where (p_tema is null or a.tema = p_tema)
     and (p_tipo is null or a.tipo = p_tipo)
     -- El estado que se ve en pantalla.
     and (p_estado is null or p_estado = case
            when a.estado <> 'enviado' then a.estado
            when a.visto_en is null then 'sin_ver'
            when a.pide_decision then 'espera_decision'
            else 'visto'
          end)
     and (p_desde is null or (a.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= p_desde)
     and (p_hasta is null or (a.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <= p_hasta)
     and (v_patron is null
          or private.normalizar(a.titulo) like v_patron escape '\'
          or private.normalizar(a.detalle) like v_patron escape '\'
          or exists (select 1 from public.avisos_directos_mensajes m
                      where m.aviso_id = a.id and private.normalizar(m.texto) like v_patron escape '\'))
   order by private.aviso_directo_pendiente(a, v_uid) desc, private.aviso_directo_en_espera(a, v_uid) desc, a.creado_en desc, a.id desc
   limit 20 offset (v_pagina - 1)::bigint * 20;
end;
$$;
revoke execute on function public.listar_avisos_directos(text, text, date, date, text, integer, text) from public, anon, authenticated;
grant execute on function public.listar_avisos_directos(text, text, date, date, text, integer, text) to authenticated;
comment on function public.listar_avisos_directos(text, text, date, date, text, integer, text) is
  'Histórico propio, de a 20 (p_pagina desde 1): pendientes primero, después las decisiones en espera; sin el detalle. Filtro nulo = sin filtro; p_estado es el de pantalla (sin_ver, visto, espera_decision, aprobado, rechazado, anulado). Códigos: no_autorizado, filtro_invalido.';

-- ---------------------------------------------------------------------
-- 3) Los números de las tarjetas
-- ---------------------------------------------------------------------
-- security invoker: cuenta solo lo que RLS deja ver. Siempre tres filas.
create or replace function public.resumen_avisos_directos()
returns table (tipo text, total integer, por_atender integer, por_decidir integer, en_espera integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (select private.es_activo()) then
    raise exception 'no_autorizado';
  end if;

  return query
  select t.tipo,
         count(a.id)::integer,
         (count(a.id) filter (where private.aviso_directo_pendiente(a, v_uid)))::integer,
         (count(a.id) filter (where a.tipo = 'decision' and a.estado = 'enviado' and a.destinatario_id = v_uid))::integer,
         (count(a.id) filter (where private.aviso_directo_en_espera(a, v_uid)))::integer
    from (values (1, 'avance'), (2, 'alerta'), (3, 'decision')) as t (orden, tipo)
    left join public.avisos_directos a on a.tipo = t.tipo
   group by t.orden, t.tipo
   order by t.orden;
end;
$$;
revoke execute on function public.resumen_avisos_directos() from public, anon, authenticated;
grant execute on function public.resumen_avisos_directos() to authenticated;
comment on function public.resumen_avisos_directos() is
  'Por tipo, los avisos propios: total, por atender (lo que cuenta la campana), por decidir (recibidos sin decisión) y en espera (decisiones mandadas sin contestar). Código: no_autorizado.';
