# Plan: Cartilla médica y Farmacias dentro de Prestadores

Actualizado: 23/12/2026.

## Objetivo

Ampliar la herramienta interna **Prestadores** (`/herramientas/prestadores`) para incorporar la **Cartilla médica** y las **Farmacias** en **3 pestañas** dentro de la misma pantalla:

1. **Relevamiento** (listado administrativo actual, simplificado a la solapa `PRESTADORES` + marca editable `publica_en_cartilla`).
2. **Cartilla médica** (vista agrupada por sede/prestador con rubros, tipos de servicio, especialidades, planes y teléfonos, vinculada al Relevamiento).
3. **Farmacias** (listado de farmacias con dirección, CP, teléfono, provincia, localidad, planes y red).

Al tocar cualquier prestador en **Relevamiento** o en **Cartilla médica**, la ficha modal cruza ambos mundos para mostrar juntos los datos administrativos (CUIT, convenio, plazo de pago, mails, Banco/CBU, `publica_en_cartilla`) y sus sedes/especialidades publicadas.

Se trabaja en rama `feat/cartilla-prestadores`, siempre contra `portal-pruebas` (`cpdzdonxgoqxcuabdezy`), sin subir a `main` ni tocar producción hasta aprobación explícita.

---

## Decisiones cerradas

- **Navegación (3 pestañas):** `Relevamiento` | `Cartilla médica` | `Farmacias` dentro de `/herramientas/prestadores`.
- **Permisos (unificados):**
  - **Ver:** herramienta `prestadores` asignada (o admin, o `edita_prestadores`), reutilizando `private.puede_ver_prestadores()`.
  - **Editar (Relevamiento, Cartilla médica y Farmacias):** permiso propio `perfiles.edita_prestadores` (`private.edita_prestadores()`, ser admin no alcanza).
- **CUITs en Cartilla y Farmacias:**
  - Al importar la cartilla `.xlsx` en el navegador, se completa el CUIT automáticamente cruzando contra los prestadores cargados en Relevamiento:
    1. **Match individual** (normalizando nombre/razón social y limpiando texto entre paréntesis o sufijos de red).
    2. **Herencia de CUIT de la Red madre** cuando el efector pertenece a una red facturada centralizadamente (ej. redes odontológicas, redes provinciales, farmacias de red).
  - Se guarda `cuit_origen` (`archivo` | `individual` | `red` | `manual` | `null`) para que quede transparente de dónde salió cada CUIT.
- **Relevamiento actualizado:**
  - El importador de Relevamiento pasa a leer **solo la solapa `PRESTADORES`** (deja de importar `FECLIBA` y `ACLINOR`, que ahora viven en la Cartilla).
  - Se agrega `publica_en_cartilla boolean not null default true` en `public.prestadores` (editable en pantalla y leído opcionalmente si el Excel trae la columna/marca).
- **Edición manual y ABM desde v1:**
  - Alta, edición y baja manual desde pantalla tanto en **Cartilla médica** (sede + especialidades) como en **Farmacias**.
  - Registro automático en `cartilla_abm` (append-only, `ALTA` / `MODIFICACION` / `BAJA` con diff campo por campo) y botón **Exportar ABM** a Excel (2 solapas: `ABM` y `Detalle por campo`) usando SheetJS local (`public/vendor/`).
  - Al reimportar un `.xlsx`, se conservan automáticamente los registros creados manualmente (`origen = 'manual'`) o editados en el portal (`editado_manualmente = true`).

---

## Modelo de datos propuesto (migración `20261223180000_cartilla_prestadores.sql`)

Todas las tablas con **RLS activo**, `revoke all ... from public, anon`, `select` solo para `private.puede_ver_prestadores()` y **escritura exclusiva por RPC** (`security definer`, `set search_path = ''`, exigiendo `private.edita_prestadores()`).

1. **`public.prestadores` (extensión mínima):**
   - Agregar columna `publica_en_cartilla boolean not null default true`.
   - Actualizar RPCs `prestador_crear`, `prestador_editar` y `prestadores_reemplazar` para soportar `publica_en_cartilla` (con default `true` para no romper llamadas previas).
2. **`public.cartilla_sedes`** (1 fila por sede de Cartilla médica o Farmacia; ~533 médicas + ~341 farmacias = ~874 filas):
   - `id`, `tipo` (`'medica'` | `'farmacia'`), `origen` (`'cartilla'` | `'manual'`), `editado_manualmente boolean`, `orden`.
   - `prestador_id bigint references public.prestadores(id) on delete set null` (vínculo opcional al Relevamiento para la ficha cruzada).
   - `razon_social`, `cuit`, `cuit_digitos`, `cuit_origen` (`'archivo'` | `'individual'` | `'red'` | `'manual'`).
   - `direccion`, `zona`, `localidad`, `provincia`, `telefono1`, `telefono2`.
   - `planes_bienestar`, `planes_pensando`, `tiene_bienestar`, `tiene_pensando`, `red`.
   - `servicios jsonb not null default '[]'::jsonb` — array estructurado `[{ rubro, tipoServicio, especialidad }]` para las sedes médicas (`[]` en farmacias). Elegimos `jsonb` en la sede porque reduce de ~4.608 filas a ~533 filas, simplifica el reemplazo masivo, la edición de una sede y el diff de ABM, y carga instantáneo en el navegador.
   - `observaciones`, `actualizado_en`, `actualizado_por`.
3. **`public.cartilla_importaciones`** (auditoría de cada carga `.xlsx`: archivo, cantidad médicas, cantidad farmacias, CUITs individuales, CUITs heredados de red, sin CUIT, quién y cuándo).
4. **`public.cartilla_abm`** (append-only, igual que `prestadores_abm`: `tipo` `ALTA`/`MODIFICACION`/`BAJA`, `ambito` `'medica'`/`'farmacia'`, `sede_id`, `razon_social`, `cuit`, `cambios jsonb`, `resumen`, `usuario_id`, `usuario_nombre`, `creado_en`).
5. **RPCs nuevas (todas exigen `private.edita_prestadores()`):**
   - `cartilla_reemplazar(p_archivo_nombre, p_sedes jsonb, p_stats jsonb)`
   - `cartilla_sede_crear(p_datos jsonb)`
   - `cartilla_sede_editar(p_id bigint, p_datos jsonb)`
   - `cartilla_sede_eliminar(p_id bigint)`

*(Alternativa descartada: guardar las 4.608 filas normalizadas en una tabla hija `cartilla_servicios`. Sería más lento para cargar/importar en Supabase Free y más complejo para el diff ABM sin aportar valor real en v1.)*

---

## Fases de implementación

### Fase 0 — Verificación (HECHO el 23/12/2026)
- Repo limpio en `main...origin/main` (`8084be0`), `.env.local` apuntando a `portal-pruebas` (`cpdzdonxgoqxcuabdezy`).
- Cruce real verificado en solo lectura: `4.608` filas médicas (`509` prestadores / `533` sedes) + `341` farmacias; cruce individual + herencia de Red cubre casi el 100 % de los CUITs.
- **Para acá hasta tu OK para empezar Fase 1.**

### Fase 1 — Base de datos y pruebas de permisos (PGlite)
- Crear rama `feat/cartilla-prestadores`.
- Escribir migración `supabase/migrations/20261223180000_cartilla_prestadores.sql` (columna `publica_en_cartilla`, tablas `cartilla_sedes`, `cartilla_importaciones`, `cartilla_abm`, RLS, índices y RPCs).
- Ampliar `pruebas/permisos/probar.mjs` verificando que anon/sin herramienta no leen, lector sin `edita_prestadores` solo lee, editor crea/edita/elimina/importa y registra ABM.
- Aplicar migración en `portal-pruebas` (`cpdzdonxgoqxcuabdezy`).

### Fase 2 — Lógica pura y pruebas unitarias (`src/lib/prestadores/`)
- Ajustar `parsear.ts` de Relevamiento para leer solo la solapa `PRESTADORES` (y opcionalmente columna `publica_en_cartilla`).
- Crear `cartilla-parsear.ts`: parseo de `PENSANDO - BIENESTAR 2026` (agrupación por sede + deduplicación de especialidades, tolerando typos de encabezado/provincia como `CENTROS DE DIAGNOSTCO`, `CIUDAD AUTOMONA`) y `FARMACIAS` (limpieza de dirección/CP).
- Crear `cartilla-cuit.ts`: motor determinístico de cruce contra Relevamiento (match individual limpiando paréntesis/sufijos + mapa de Red madre + vínculo `prestador_id`).
- Crear `cartilla-filtrar.ts` y `cartilla-abm.ts`: búsqueda instantánea, filtros (Rubro, Tipo de Servicio, Especialidad, Plan Pensando, Plan Bienestar, Provincia, Zona, Localidad, Red), ordenamiento y exportación Excel ABM (2 solapas).
- Sumar pruebas unitarias en `pruebas/prestadores/` con datos 100 % inventados.

### Fase 3 — UI de 3 pestañas, ficha cruzada, importador y ABM
- Actualizar `/herramientas/prestadores` con las 3 pestañas: **Relevamiento** | **Cartilla médica** | **Farmacias** (respetando `DESIGN.md`: paleta bordó/verde, tarjetas responsivas en celular, `.pantalla-ancha`, `<dialog>`).
- **Relevamiento:** agregar badge/filtro `Publica en cartilla` / `No publica` y mostrar bloque de sedes/especialidades cruzadas en la ficha modal.
- **Cartilla médica:** listado agrupado por sede con chips de especialidades, filtros completos, ficha modal unificada (sedes + rubros/especialidades + bloque administrativo del prestador vinculado), botones Nuevo / Editar / Eliminar / Actualizar Cartilla desde Excel / Exportar ABM.
- **Farmacias:** listado limpio con filtros propios, ficha, alta/edición/baja y ABM compartido.
- Importador de Cartilla en `<dialog>`: lee el `.xlsx` en el navegador, muestra vista previa con conteo de sedes médicas, farmacias, CUITs completados (individuales vs. heredados de red) y faltantes antes de confirmar.

### Fase 4 — Verificación en `portal-pruebas` y documentación
- Correr `pruebas/permisos`, `pruebas/prestadores`, `npm run lint` y `npm run build`.
- Probar en vivo en `npm run dev` contra `portal-pruebas` con datos inventados (y luego validar carga real en `portal-pruebas` sin commitear ningún Excel).
- Actualizar `docs/ESTADO_PRESTADORES.md`, `CLAUDE.md` y entregar `docs/PUBLICAR_CARTILLA_PRESTADORES.md`.
- **Producción solo con tu OK explícito.**

---

## Riesgos a cuidar
1. **Typos en nombres de la Cartilla** (ej. `SANATORIO SAN JUAN BAUSTISTA`, `DEL PUEN PASTOR`, `VELEZ SARFIELD`): el motor de cruce debe normalizar variantes conocidas/paréntesis y mostrar en la vista previa del importador cuáles quedaron **sin CUIT** para que se puedan corregir o completar a mano.
2. **Tamaño del payload en `cartilla_reemplazar`:** ~874 sedes agrupadas ocupan ~300–450 KB en JSON, muy por debajo del límite de Supabase/Next.js Server Actions (pero conviene configurar/verificar `bodySizeLimit` si hiciera falta o enviar en 2 lotes: médicas + farmacias).
3. **Preservación de ediciones manuales:** al reimportar la Cartilla desde Excel, no pisar sedes `origen = 'manual'` ni `editado_manualmente = true` (mismo criterio que `prestadores_reemplazar`).
