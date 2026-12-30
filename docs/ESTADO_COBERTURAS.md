# Coberturas especiales: estado en local (02/12/2026)

Plan y decisiones técnicas: `docs/PLAN_COBERTURAS.md`. Rama: `feat/coberturas-especiales`
(trabajo **solo en local**: sin PR, sin push a `main` y sin tocar `portal-pruebas` ni
producción).

En cada bloque se separa lo ya verificado en local de lo pendiente para la etapa futura de
publicación.

## 1. Qué está implementado (Etapas 1, 2 y 3 en local)

### Base de datos y Storage (`supabase/migrations/`)
- **Etapa 1 — Padrón y cronicidad:**
  - `20261202120000_coberturas_padron.sql`: tablas `cob_obras_sociales`, `cob_droguerias`,
    `cob_drogas`, `cob_afiliados`, `cob_afiliado_programas`, `cob_formularios_cronicidad`,
    `cob_medicacion_habitual` + vista `cob_formulario_vigente`, `perfiles.gestiona_coberturas`,
    esquema `private.gestiona_coberturas()` y RPCs (`cob_guardar_afiliado`,
    `cob_registrar_formulario`, `cob_guardar_medicacion`, `cob_guardar_droga`,
    `cob_guardar_obra_social`, `cob_guardar_drogueria`, `cob_estado_cronicidad`).
  - `20261202140000_coberturas_importar.sql`: importación masiva del padrón
    (`cob_importar_padron`, lotes de hasta 100 filas, idempotente por DNI) y soporte de
    `aplica_sur` en medicación habitual.
  - `20261202160000_coberturas_aviso_diario.sql`: control diario de vencimientos y 4 RPCs
    exclusivas de `service_role` para la Edge Function `avisos-coberturas` (`cob_avisos_contar`,
    `cob_avisos_suscripciones`, `cob_avisos_reservar_dia`, `cob_avisos_borrar_suscripcion`).
- **Etapa 2 — Pedidos, cotizaciones, SUR e importador histórico:**
  - `20261202180000_coberturas_pedidos.sql`: `cob_pedidos`, `cob_pedido_items`,
    `cob_cotizaciones`, `cob_pedido_eventos` (append-only) y RPCs (`cob_crear_pedido`,
    `cob_guardar_cotizacion`, `cob_adjudicar`, `cob_cambiar_estado`, `cob_registrar_dispensa`,
    `cob_actualizar_seguimiento`).
  - `20261202200000_coberturas_importar_pedidos.sql`: `cob_pedidos.importacion_clave` y RPC
    `cob_importar_pedidos` (lotes idempotentes de hasta 100 pedidos con savepoints).
- **Etapa 3 — Adjuntos privados de pedidos:**
  - `20261202220000_coberturas_adjuntos.sql`: bucket privado `coberturas` (JPG, PNG, WebP y PDF
    de hasta 4 MB en `pedido/<pedido_id>/<uuid>.<ext>`), tabla inmutable `cob_adjuntos` (tope
    20 por pedido, RLS `gestiona_coberturas`), RPC `cob_registrar_adjunto` y función manual
    `private.cob_adjuntos_huerfanos()`.

### Lógica pura (`src/lib/coberturas/`)
- Padrón, cronicidad y formato (`padron.ts`, `cronicidad.ts`, `formato.ts`, `importar/`).
- Pedidos, estados, compulsa, SUR, KPIs e importador histórico (`estados.ts`, `compulsa.ts`,
  `sur.ts`, `kpis.ts`, `pedidos-validar.ts`, `pedidos-vista.ts`, `importar-pedidos/`).
- Adjuntos privados (`adjuntos.ts`, reutilizando firma por bytes de `src/lib/chat/adjuntos.ts`).
- IA detrás de `LectorDocumentos` (`src/lib/coberturas/ia/`): puerto `tipos.ts`, `textos.ts`,
  `prompts.ts`, `normalizar.ts`, `gemini-cliente.ts` (puro sobre `fetch` REST con header
  `x-goog-api-key`, validación de firma y modelo, sin dependencias npm nuevas) y wrapper
  server-only `gemini.ts`.

### Lecturas, rutas y Server Actions (`src/app/(portal)/coberturas/`)
- Todas exigen `exigirCoberturas()`, nunca loguean datos de salud y enmascaran afiliados
  confidenciales (HIV) fuera de la ficha `/coberturas/afiliados/[id]`:
  - `/coberturas` (padrón y franja de vencimientos), `/coberturas/vencimientos`, `/coberturas/vademecum`,
    `/coberturas/importar`, `/coberturas/afiliados/nuevo`, `/coberturas/afiliados/[id]`,
    `/coberturas/afiliados/[id]/editar`.
  - `/coberturas/pedidos` (bandeja paginada: abre en "En curso", búsqueda y filtros en la base, exportación Excel de todo lo filtrado), `/coberturas/pedidos/nuevo`
    (con lectura opcional de receta por IA + alerta de medicación habitual),
    `/coberturas/pedidos/[id]` (compulsa, adjudicación, dispensa, SUR, historial, lectura IA
    de cotizaciones y adjuntos privados) y `/coberturas/pedidos/importar`.
  - `/coberturas/adjuntos/[id]` (route handler privado sin caché, excluido de CSP general
    para visores PDF y con CSP estricta en imágenes).
  - Server Actions en `acciones.ts`, `importar/acciones.ts`, `pedidos/acciones.ts`,
    `pedidos/importar/acciones.ts`, `pedidos/adjuntos-acciones.ts` e `ia/acciones.ts`.
  - `next.config.ts` configura `experimental.serverActions.bodySizeLimit: "5mb"` para permitir
    enviar recetas/presupuestos de hasta 4 MB a las acciones de IA.

## 2. Privacidad HIV y reglas de IA
- Los prompts y esquemas JSON enviados a Gemini **no incluyen el padrón ni nombres de afiliados**.
- `getContextoIaReceta()` resuelve las coincidencias de DNI **en el servidor** con
  `normalizarRecetaIa`: si el DNI coincide con un afiliado confidencial, se limpian
  `dniDetectado` y `nombreDetectado` devolviendo solo `afiliadoSugeridoId`,
  `afiliadoEsConfidencial: true` y `afiliadoCodigo`.
- La IA nunca guarda directo en la base: solo precarga formularios editables o muestra
  alertas (fecha futura, medicación distinta a la habitual) para confirmación humana.
- Sin `GEMINI_API_KEY` en `.env.local`, todas las pantallas funcionan completas manualmente y
  muestran el aviso calmo de IA desactivada.

## 3. Verificación acumulada
- **Pruebas puras (`pruebas/coberturas/`, en sandbox con `npx tsx`):**
  - `prueba.ts`: `316 OK, 0 fallas`
  - `pedidos.prueba.ts`: `92 OK, 0 fallas`
  - `importar-pedidos.prueba.ts`: `65 OK, 0 fallas`
  - `aviso-diario.prueba.ts`: `37 OK, 0 fallas`
  - `adjuntos.prueba.ts`: `14 OK, 0 fallas`
  - `ia.prueba.ts`: `27 OK, 0 fallas`
- **Permisos Postgres (`pruebas/permisos/probar.mjs` en PGlite):** `1299 OK, 0 fallas`
  (cubre todas las migraciones hasta `20261202220000_coberturas_adjuntos.sql`).
- **Base local (`Supabase CLI 2.120.0`) y calidad:** `eslint`, `tsc --noEmit` y `next build` en 0.
- **Llamadas en vivo contra Gemini (`gemini-3.5-flash-lite`, datos 100 % sintéticos):**
  - ✅ **Verificado en servidor (`crearLectorGemini` + `.env.local`):** `sugerirSurYNormalizar`,
    `leerCotizacion` (mail sintético) y `leerReceta` (PDF sintético) devolvieron `ok: true`
    con normalización y emparejamiento contra catálogo real de prueba.
- **Navegador en local (`localhost:3002`, base sintética `seed.sql`, desktop `1280x800` y mobile `390x844`):**
  - ✅ **Verificado sin `GEMINI_API_KEY`:** alta de pedido, subida de PDF privado al bucket
    `coberturas` (`receta-prueba.pdf`, vista `(1 / 20)`), descarga protegida
    `/coberturas/adjuntos/<id>` en `200` (`application/pdf`) para `coberturas@prueba.local`,
    aviso calmo de IA desactivada en `/coberturas/pedidos/nuevo`, `/coberturas/pedidos/[id]` y
    `/coberturas/vademecum`, bloqueo (`307` -> `/`) + `404` en `/coberturas/adjuntos/<id>`
    para `admin@prueba.local` y `empleado@prueba.local`, 0 errores de consola y 0 overflow horizontal.
  - ⚠️ **Por probar con botones en UI:** flujo interactivo desde los botones del navegador con
    `GEMINI_API_KEY` temporal cargada en `.env.local` (la llamada al adaptador en vivo ya pasó).
- **Restauración local posterior:** `supabase db reset` + reimportación idempotente real
  (`245` afiliados del padrón + `1259` pedidos históricos, segunda pasada `0` creados / sin cambios).

## 4. Pendiente (cuando el usuario pida publicar)
- Seguir `docs/PUBLICAR_COBERTURAS.md` (ya escrito en `a87a16c`): validar primero en
  `portal-pruebas` y, recién con OK explícito, aplicar las migraciones en producción antes de
  mergear a `main`, desplegar la Edge Function `avisos-coberturas` (secrets + cron),
  configurar `GEMINI_API_KEY` (opcional `GEMINI_MODEL`) en Vercel si se habilita IA en
  producción, otorgar permiso `gestiona_coberturas` e importar el padrón e histórico reales.
- Decisión 03/12/2026: la IA sale a producción con la clave Gemini temporal actual (cargada como
  Sensitive en Vercel); rotarla por la definitiva más adelante.
- Lanzamiento acotado: en producción solo `baltavila` recibe `gestiona_coberturas`; nadie más ve
  el menú, la franja, las rutas ni los datos (RLS) hasta que se otorgue el permiso a otros.

## 5. Validación en `portal-pruebas` (Bloque 2, completada 03/12/2026)

Validación funcional en `cpdzdonxgoqxcuabdezy` con `.env.local` apuntando temporalmente a pruebas y `GEMINI_API_KEY` vacía (degradación limpia, sin IA).

- **Login:** `admin.pruebas` con clave temporal reseteada por SQL (bcrypt costo 10; la clave vive solo en `CLAUDE.local.md`, nunca en Git). OK.
- **Permisos:** `emp.uno` → `gestiona_coberturas = true`; `admin.pruebas` → `false` y su casilla propia aparece deshabilitada.
- **Padrón:** alta de afiliado común `Prueba Comun Uno` (DNI `99000001`, Diabetes) y confidencial HIV `Prueba Confidencial Hiv` (DNI `99000002`, código `CF99000002`). Enmascaramiento correcto: el confidencial se muestra por código con DNI `—`; el común con DNI visible.
- **Pedido completo (`emp.uno`):** pedido #1 creado, 1 ítem (`Medicamento Prueba 10 mg`, qty 2, SUR aplica), 2 cotizaciones (`Drogueria Prueba A` $10.000 y `Drogueria Prueba B` $9.500 mejor oferta), adjudicación a B, dispensa, seguimiento SUR (`informado a Coberturas`, `factura recibida`, estado `presentado`, $9.500).
- **Adjunto:** PDF `receta-prueba.pdf` subido (1 KB), listado `(1 / 20)`, descarga OK.
- **Control de adjuntos:** `GET /coberturas/adjuntos/<id>` → `200` existente, `404` inexistente e inválido.
- **Bloqueo sin permiso:** `emp.dos` y `admin.pruebas` (sin `gestiona_coberturas`) → `/coberturas`, ficha y pedidos redirigen al inicio (`307`); adjunto → `404`.
- **Conteos en base de pruebas:** afiliados 2, pedidos 1, cotizaciones 2, adjuntos 1, droguerías 2. Pedido #1: `estado=dispensado`, `sur_estado=presentado`, `monto_adjudicado=9500.00`, `informado_coberturas=true`, `factura_recibida=true`.

Cierre: se detuvo el dev server (puerto 3002) y se borró el PDF de prueba. `.env.local` quedó apuntando a pruebas por error y se restauró aparte a la base local `127.0.0.1:55321` (verificado 03/12/2026). Los datos de prueba quedan solo en `portal-pruebas` (no en el repo ni commits).

## 6. Producción: base y aviso diario aplicados (03/12/2026, código todavía NO en `main`)

- **Migraciones:** las 6 (`20261202120000` a `20261202220000`) aplicadas de a una en
  `dsykufdkblyhpmjgumxc`, cada una en transacción y registrada en `schema_migrations`.
- **Post-check:** columna `gestiona_coberturas` 1; check de `permiso_eventos` incluye el permiso;
  13 tablas `cob_*` con RLS; grants `anon` 0, `authenticated` 13 (solo SELECT); 20 funciones
  (`anon` 0, operativas 16, avisos 0 para `authenticated`); bucket privado 4 MB con 4 MIME;
  2 políticas `coberturas:%`.
- **Advisors Security:** 0 errores. Avisos esperados por diseño: `cob_avisos_enviados` sin
  políticas (cerrada, solo `service_role`) y RPC `security definer` ejecutables por
  `authenticated` (validan el permiso adentro, igual que el resto del portal).
- **Aviso diario:** Edge Function `avisos-coberturas` desplegada; secretos de la función
  cargados (`AVISOS_COBERTURAS_SECRETO` al azar, VAPID copiados de `.env.local`); Vault
  `avisos_coberturas_url` y `avisos_coberturas_secreto`; cron `avisos-coberturas` `0 11 * * *`
  activo. Sin secreto responde `401`, `GET` responde `405`.
- **Permiso:** solo `baltavila` tiene `gestiona_coberturas` (auditado en `permiso_eventos`).
- **Pendiente:** merge `--ff-only` a `main` y push (Vercel publica), con OK explícito. Si el
  aviso push no llega, revisar que las claves VAPID de la función sean las mismas de Vercel.

## 7. Ola 2 — Autorización médica, Ente/Entidad, control de droga y dosis (16/12/2026)

- **Rama actual:** `feat/coberturas-medico` (incluye `origin/main` hasta `20261216120000_horas_extra.sql` y las mejoras operativas `20261209120000`).
- **8 migraciones nuevas (`20261215190000` a `20261217160000`):**
  1. `20261215190000_coberturas_importar_completar_afiliado.sql`
  2. `20261215200000_coberturas_formularios_medico.sql` (`autoriza_formularios` + bucket privado `coberturas-formularios`)
  3. `20261215210000_coberturas_bandeja_pedidos.sql` (`cob_bandeja_pedidos`)
  4. `20261215220000_coberturas_cerrar_importacion.sql` (`cob_importacion_cierres`)
  5. `20261216180000_coberturas_ente_entidad.sql` (migra obra social a Ente/Entidad sin borrar `obra_social_id`)
  6. `20261217120000_coberturas_control_droga.sql`
  7. `20261217140000_coberturas_control_droga_revisar.sql` (`a_revisar` / `droga_y_texto`)
  8. `20261217160000_coberturas_control_dosis.sql` (dosis estructurada, *A demanda* y cálculo de cobertura en días)
- **Compuertas técnicas verificadas en local:**
  - `pruebas/permisos/probar.mjs` (PGlite): **`2496 pruebas OK, 0 fallas`** (incluye los 228 pares de control de droga y 37 casos de dosis/cobertura).
  - Las **15 suites puras** de `pruebas/coberturas/`: **`0` fallas** (`dosis.prueba.ts`: `32 OK`, `control-droga.prueba.ts`: `79 OK`, `formularios.prueba.ts`: `166 OK`, `pedidos.prueba.ts`: `94 OK`, `ente-entidad.prueba.ts`: `95 OK`).
  - `npm run lint`, `npx tsc --noEmit` y `npm run build`: todos con salida **`0`**.
  - Enlace `"Volver al padrón"` en `src/app/(portal)/coberturas/afiliados/[id]/page.tsx`: verificado como `<Link href="/coberturas">` estándar (sin bug).
- **Validación completa en `portal-pruebas` (`cpdzdonxgoqxcuabdezy`, 16/12/2026):**
  - Las 8 migraciones nuevas + `cob_guardar_observaciones_pedido` aplicadas en orden; Post-check exacto OK (`19` tablas `cob_*` con RLS, `0` grants `anon`, `33` funciones `cob_%`, `2` buckets privados, `4` políticas Storage) y **0 errores** en Security Advisors (solo warnings esperados).
  - Recorrido E2E completo en navegador (`http://localhost:3002`, luego restaurado `.env.local` al Docker local): bloqueo propio en `/admin/usuarios`, alta común + confidencial HIV (`PPRUE` / `—`), formulario con dosis `2 ml` / envase `120 ml` (`rinde 60 días`) + *A demanda*, bloqueo de autodecisión del médico, PDF `200`, rechazo y corrección con precarga, autorización con vigencia a 6 meses, pedido nuevo con precarga `120 ml`, alerta `Supera la dosis mensual` (`120 días`), detalle guardado sin textos imperativos, observaciones, aviso de pedido en curso y bandeja paginada en `En curso` + filtro `Con medicación sin autorizar`.
- **Pendiente antes/al publicar (ver `docs/PUBLICAR_COBERTURAS.md` Fase 2):** revisión Claude (SQL + Server Actions), OK explícito del usuario (`"publicá en producción"`), aplicar las 8 migraciones en producción (`dsykufdkblyhpmjgumxc`), merge `--ff-only` a `main`, push/Vercel, asignar `autoriza_formularios` al médico y coordinar la reimportación/cierre de importadores.
