# Publicar: Cartilla médica y Farmacias dentro de Prestadores

Pasos para llevar la rama `feat/cartilla-prestadores` a producción (solo con OK explícito de Agustín).

## Qué cambia

- **Base de datos (`supabase/migrations/20261223180000_cartilla_prestadores.sql`):**
  - Agrega `public.prestadores.publica_en_cartilla boolean not null default true` y actualiza `private.prestador_diff_abm`, `public.prestadores_reemplazar`, `public.prestador_crear` y `public.prestador_editar` para guardarla y auditarla en ABM.
  - Crea las tablas `public.cartilla_importaciones`, `public.cartilla_sedes` y `public.cartilla_abm` (append-only) con RLS activo (`select` vía `private.puede_ver_prestadores()`).
  - Crea las RPC `public.cartilla_reemplazar`, `public.cartilla_sede_crear`, `public.cartilla_sede_editar` y `public.cartilla_sede_eliminar` (escritura exclusiva con `private.edita_prestadores()`, unificado con Relevamiento; ser admin no alcanza).
  - Todo es **aditivo**: no borra ni modifica datos existentes de `public.prestadores`.
- **Interfaz (`/herramientas/prestadores`):**
  - 3 pestañas: **Relevamiento** | **Cartilla médica** | **Farmacias**.
  - Ficha modal cruzada (desde Relevamiento se ven sus sedes en Cartilla y viceversa).
  - El importador de **Relevamiento** pasa a leer **solo la solapa `PRESTADORES`** (ignora `FECLIBA` y `ACLINOR`).
  - El importador de **Cartilla** lee `PENSANDO - BIENESTAR 2026` y `FARMACIAS` en el navegador, agrupa por sede y completa CUITs automáticamente (individual + herencia de Red madre).
  - Alta, edición, baja manual y exportación **ABM** en 2 solapas desde v1.

## 1. Antes de publicar en producción (`dsykufdkblyhpmjgumxc` + Vercel)

1. Verificar en Vercel > Deployments que el commit actualmente publicado esté incluido en `main` (para no pisar cambios del equipo).
2. Confirmar que el resto de las migraciones previas ya estén aplicadas en producción (incluyendo `20261220120000_tareas_asignadores`, `20261221120000_consultas_externos`, `20261222120000_coberturas_vademecum_alfabeta` y `20261223120000_inasistencias`).
3. Aplicar **primero** en producción (`dsykufdkblyhpmjgumxc`) la migración:
   - `supabase/migrations/20261223180000_cartilla_prestadores.sql`
4. Correr **Security Advisor** en Supabase y confirmar **0 alertas RLS** en `cartilla_sedes`, `cartilla_importaciones` y `cartilla_abm`.
5. Merge / PR de `feat/cartilla-prestadores` → `main` en GitHub (**importante:** por el *Ignored Build Step* de Vercel, mergear con un SHA nuevo — PR mergeado o rebase — para que compile producción).
6. Esperar que Vercel quede `Ready` y sin errores en Runtime Logs.

## 2. Puesta en marcha en pantalla (producción)

1. Entrar a `/herramientas/prestadores` con un usuario con `edita_prestadores = true`.
2. En **Relevamiento**:
   - Confirmar si hace falta reimportar la planilla de octubre (ahora solo lee `PRESTADORES`, sin volver a meter `FECLIBA`/`ACLINOR` duplicados) y marcar `Publica en cartilla = no` en las asociaciones de anestesia que corresponda.
3. En **Cartilla médica** o **Farmacias**:
   - Tocar **Actualizar Cartilla desde Excel** y subir `CARTILLA TOTAL POR ESPECIALIDADES PENSANDO y BIENESTAR SALUD DICIEMBRE 2026.xlsx`.
   - Revisar en la vista previa los conteos de sedes médicas, farmacias, CUITs individuales, heredados de red y los que quedaron sin CUIT antes de confirmar.
4. En **Usuarios**, verificar que Lorena y el equipo autorizado tengan asignada la herramienta **Prestadores** (solo lectura; `edita_prestadores` solo a quienes editen).

## 3. Vuelta atrás (si hiciera falta)

- **Código:** Instant Rollback en Vercel al deploy anterior.
- **Base:** no hace falta revertir nada; la columna `publica_en_cartilla` tiene default `true` y las 3 tablas nuevas no afectan el funcionamiento previo.
