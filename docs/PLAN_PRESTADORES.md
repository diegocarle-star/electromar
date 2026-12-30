# Plan: Prestadores

## Objetivo

Agregar la herramienta interna **Prestadores** (`/herramientas/prestadores`) en el grupo **General** del inicio del portal. Muestra el relevamiento unificado de prestadores importado desde el archivo `.xlsx` oficial (*Relevamiento General de Prestadores*), con búsqueda instantánea, filtros por entidad, red, provincia, zona y plazo de pago, ordenamiento y ficha de detalle con todos los datos de cada prestador.

Se trabaja en la rama `feat/prestadores`, sin subir a `main` ni tocar producción hasta la aprobación explícita.

## Decisiones

- **Permisos separados — ver vs. editar:**
  - **Ver el listado:** asignación de la herramienta `prestadores` (`herramientas.slug = 'prestadores'`, `para_todos = false`, `area_id = NULL` → aparece en **General**, entra en `/buscar` y registra uso en `/ir/prestadores`). La ven los admins, quienes tengan la herramienta asignada desde **Usuarios** y quienes tengan permiso de edición (`private.puede_ver_prestadores()`).
  - **Editar el listado:** permiso propio `perfiles.edita_prestadores` (*"Puede editar prestadores"* en **Usuarios**; ser admin no alcanza, nadie se lo cambia a sí mismo y queda registrado en `permiso_eventos`). Habilita **Nuevo prestador**, **Editar** (datos y observaciones), **Eliminar** y **Actualizar desde Excel** (`private.edita_prestadores()`).
- **Alta manual, edición y actualización desde Excel (Opción A — `.xlsx` leído en el navegador):**
  - Quienes tienen `edita_prestadores` pueden agregar un prestador nuevo (`prestador_crear`), editar cualquier dato/observación (`prestador_editar`), eliminar (`prestador_eliminar`) o reemplazar el relevamiento desde un `.xlsx` (`prestadores_reemplazar`).
  - Al subir un Excel nuevo, se reemplazan solo las filas importadas sin editar y **se conservan** automáticamente los prestadores cargados manualmente (`origen = 'manual'`) y los editados en el portal (`editado_manualmente = true`).
  - El archivo `.xlsx` se lee localmente en el navegador usando SheetJS 0.20.3 servido desde `public/vendor/` (no se sube a Storage ni sale del equipo; nunca se copia al repo). Antes de confirmar, se muestra vista previa con conteos y avisos, y se guarda auditoría en `prestadores_importaciones`.
- **Unificación de las 3 solapas en una sola lista:**
  1. **`PRESTADORES`** (base principal): nombre, CUIT, `BIENESTAR SALUD`, `PENSANDO SALUD`, `RED`, `ZONA`, `PROVINICA` (tolerante al typo de encabezado), segunda columna `PRESTADOR` (código de prestador en Presmed), `CONVENIO`, `USUARIO PRESMED`, `PLAZO DE PAGO` y `OBSERVACIONES`.
  2. **`FECLIBA`** (enriquecimiento + altas/bajas propias): detecta las filas separadoras de distrito (`DISTRITO IV`, `DISTRITO V`, `DISTRITO VIII` + `DISTRITO III` del encabezado) para asignar `distrito` sin crear filas basura. Cuando un prestador coincide con uno de `PRESTADORES` con `RED = FECLIBA` (por CUIT + código, o por CUIT único dentro de FECLIBA, o por nombre normalizado), **enriquece** ese registro con razón social, localidad, distrito, mails, último aumento, contrato, firmas, carta adhesión, normas y observaciones (sin duplicarlo). Las filas de `FECLIBA` que no están en `PRESTADORES` (por ejemplo, bajas) se agregan con `red = "FECLIBA"`.
  3. **`ACLINOR`**: se suman al listado unificado con `red = "ACLINOR"` y **`cuit = null`** (vacío por ahora). Traen razón social, dirección, zona, localidad, provincia, teléfonos, planes y código de prestador.
- **Normalización sin inventar datos:**
  - **CUIT:** se formatea como `XX-XXXXXXXX-X` cuando tiene 11 dígitos y se guarda también solo-dígitos (`cuit_digitos`) para que la búsqueda funcione con o sin guiones.
  - **Provincia:** corrige el typo `"CIUDAD AUTOMONA DE BUENOS AIRES"` y unifica `"CABA"` → `"Ciudad Autónoma de Buenos Aires"`, y normaliza mayúsculas/tildes (`"CORDOBA"` → `"Córdoba"`, `"BUENOS AIRES"` → `"Buenos Aires"`, etc.).
  - **Entidad:** se deriva automáticamente en las 3 solapas: en `PRESTADORES` desde las columnas `BIENESTAR SALUD` y `PENSANDO SALUD` (distinto de `NO`); en `FECLIBA` y `ACLINOR` a partir de los códigos de plan (`EC`/`MT`/`RG` → Bienestar Salud; `PS`/`P100`/`P200`/`P300` → Pensando Salud). Permite filtrar por `Todas`, `Bienestar Salud`, `Pensando Salud`, `Ambas` o `Ninguna`.
- **Seguridad y privacidad:**
  - Tablas `prestadores` y `prestadores_importaciones` con RLS activo, `revoke all ... from public, anon`, solo `select` para `authenticated` y escritura exclusiva por la RPC `prestadores_reemplazar` (`security definer`, `set search_path = ''`, solo admins activos).
  - La búsqueda y los filtros viven en el navegador (no en la URL).
  - No se copian datos reales al repo ni a las pruebas; todas las pruebas usan prestadores inventados.

## Fases

1. **Migración y permisos (`supabase/migrations/20261215120000_prestadores.sql` + `pruebas/permisos`):** tablas, índices, RLS, `private.puede_ver_prestadores()`, herramienta `prestadores`, RPC `prestadores_reemplazar` y pruebas en PGlite.
2. **Lógica pura y pruebas (`src/lib/prestadores/` + `pruebas/prestadores/`):** normalización, parser unificado de 3 hojas, filtros, ordenamiento y suite de pruebas unitarias.
3. **Pantalla, ficha de detalle e importador (`src/app/(portal)/herramientas/prestadores/`, `src/components/prestadores/`):** listado responsivo (tabla en escritorio, tarjetas en celular), buscador, filtros, ordenamiento, `<dialog>` de detalle con botón copiar CUIT, y `<dialog>` de importación Excel para admins.
4. **Verificación y publicación:** `npm run lint`, `npm run build`, pruebas de permisos y unitarias, `docs/ESTADO_PRESTADORES.md` y `docs/PUBLICAR_PRESTADORES.md`.
