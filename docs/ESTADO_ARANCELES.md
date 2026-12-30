# Estado: Aranceles y convenios (`/herramientas/aranceles`)

Actualizado: 28/12/2026. Rama: `feat/aranceles`.

## Qué incluye esta versión
- **Herramienta interna** `herramientas.slug = 'aranceles'` (`area_id = NULL`, `para_todos = false`): visible solo para admins y para las personas a quienes un admin se la asigne desde **Usuarios** (Carolina y Azul).
- **4 tablas definitivas con RLS activo y sin escritura directa** (migración `supabase/migrations/20261230120000_aranceles.sql`):
  - `public.arancel_lotes` (fecha de corte, resumen y listas de pendientes/sin aranceles/excluidos).
  - `public.arancel_convenios` (prestadores/redes por región: `AMBA`, `CORDOBA`, `MENDOZA`).
  - `public.arancel_vigencias` (vigencia mensual por convenio y tipo de archivo: `excel`, `pdf`, `docx`, `manual`).
  - `public.arancel_items` (prácticas con código opcional `sin_codigo`, `valor_texto` para `SIN COBERTURA`/notas, `busqueda_norm` sin tildes).
- **4 RPC públicas:**
  - `aranceles_iniciar_lote` (solo admin, `security definer`).
  - `aranceles_importar_convenio` (solo admin, `security definer`).
  - `aranceles_anexar_items` (solo admin, `security definer`, carga por chunks de 500 ítems para evitar el límite de 1 MB por Server Action).
  - `aranceles_buscar` (`security invoker`, respeta RLS, búsqueda por palabras sin tildes escapando `%`/`_`, resolución automática de vigencia por arrastre `<= período`).
- **Pantalla `/herramientas/aranceles`:**
  - Fecha de corte del último lote e importador JSON por lotes (solo admins).
  - Filtros por región, buscador/combobox de prestador por nombre (o transversal), período (`Sep 2026` / `Oct 2026` / `Nov 2026` / `Dic 2026` / `Último disponible`), texto/código y checkbox `Solo sin código PMO`.
  - Aviso visible cuando entra por arrastre, marca de `Revisar original` para notas PDF/Word y desplegable **No cargados en este piloto**.

## Pruebas
- `pruebas/permisos/probar.mjs` (PGlite): sección de `aranceles` (acceso, RLS, escritura directa bloqueada, solo admin importa/anexa, arrastre, sin tildes, escape `%`, `solo_sin_codigo`).
- `pruebas/aranceles/probar.ts`: pruebas puras de `src/lib/aranceles/formato.ts`.

## Publicación en producción (28/12/2026)
- Migración `supabase/migrations/20261230120000_aranceles.sql` aplicada en producción.
- Datos del piloto importados vía las RPC oficiales (`aranceles_iniciar_lote`, `aranceles_importar_convenio`, `aranceles_anexar_items`).
- Herramienta asignada a los administradores (automático) y al área de auditoría de facturación desde **Usuarios**.
