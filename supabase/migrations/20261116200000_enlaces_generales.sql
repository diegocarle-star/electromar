-- =====================================================================
-- Enlaces generales (16/11)
-- Qué hace:
--   1. Agrega a las herramientas la marca "para_todos": una herramienta
--      marcada la ve cualquier usuario ACTIVO, sin asignársela uno por uno.
--   2. Actualiza la política de lectura para tener en cuenta esa marca.
--      Lo demás no cambia: sin sesión no se ve nada, un usuario inactivo no
--      ve nada, una herramienta desactivada solo la ven los admins y solo
--      un admin puede marcar o desmarcar "para_todos".
--   3. Carga dos enlaces generales (sin área, van a la sección "General"):
--      - "Dudas sobre Infomedical": el cuaderno de NotebookLM.
--      - "Cargar horas extra": queda DESACTIVADA y sin enlace hasta tener
--        el link del formulario. Mientras tanto solo la ven los admins.
-- =====================================================================

alter table public.herramientas
  add column para_todos boolean not null default false;

comment on column public.herramientas.para_todos is
  'true = la ve cualquier usuario activo sin necesidad de asignársela. Solo lo cambia un admin.';

-- "alter policy" cambia la regla en un solo paso: en ningún momento la tabla
-- queda sin política de lectura.
alter policy "herramientas: leer las asignadas o admin" on public.herramientas
  using (
    (select private.es_admin())
    or (
      activa
      and (select private.es_activo())
      and (
        para_todos
        or exists (
          select 1 from public.perfil_herramientas ph
          where ph.herramienta_id = herramientas.id and ph.perfil_id = (select auth.uid())
        )
      )
    )
  );
alter policy "herramientas: leer las asignadas o admin" on public.herramientas
  rename to "herramientas: leer las asignadas, las generales o admin";

-- orden alto = la sección "General" queda debajo de las áreas.
insert into public.herramientas
  (slug, nombre, descripcion, tipo, destino, orden, area_id, activa, para_todos) values
  ('dudas-infomedical', 'Dudas sobre Infomedical',
   'Un asistente (NotebookLM) al que le preguntás cómo se hace algo en Infomedical y te responde con las guías y capacitaciones. No escribas datos de afiliados en las preguntas.',
   'enlace', 'https://notebook.google.com/notebook/8f422cfd-76ad-4440-984c-d2b537589c74', 900,
   null, true, true),
  ('horas-extra', 'Cargar horas extra',
   'Formulario para informar las horas extra que hiciste.',
   'enlace', null, 910,
   null, false, true);
