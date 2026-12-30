# Plan de implementación: Monitoreo de Presencia, Horarios y Ubicación

> **Para quien ejecute:** usar `subagent-driven-development` (recomendado) o `executing-plans` para implementar este plan tarea por tarea. Los pasos usan casilleros (`- [ ]`) para seguir el avance.

**Objetivo:** Módulo nuevo para que los admins vean en vivo quién tiene el portal abierto, desde dónde, con qué horario, y reportes de horas reales vs. esperadas; y cada empleado vea su propia jornada.

**Arquitectura:** Heartbeat cada 30 s desde el navegador → Server Actions → RPCs que solo persisten y validan (delta con `now()` del servidor). **Toda la lógica de estados, cortes, almuerzo y % vive en TypeScript** (`src/lib/presencia/`, funciones puras probables en `pruebas/presencia`), que materializa los agregados en `presencia_diaria`. Horarios con historial y constraint anti-solapamiento en la base.

**Stack:** Next.js 16 (App Router, Server Actions, `dynamic(..., { ssr: false })`), Supabase local (Postgres + RLS + RPC), Leaflet + tiles CartoDB Positron (dependencia aprobada), SheetJS vendorizado para Excel.

**Spec:** `docs/SPEC_PRESENCIA.md` (aprobado 04/12/2026). Este plan argumenta desde el spec; se leen juntos.

---

## Restricciones globales

- Rama `feat/presencia` (ya creada desde `opencode/inicio`). Sin push; `main` es producción.
- Única dependencia nueva: `leaflet` + `@types/leaflet` (aprobada en el spec). Nada más.
- **Fuente única de verdad:** estados, cortes, almuerzo y % se calculan solo en `src/lib/presencia/`. Las RPC solo persisten, validan integridad y devuelven datos crudos o guardan lo ya calculado.
- Todas las RPC nuevas: `security definer`, `search_path = ''`, chequeo de permiso/usuario como primera instrucción, `revoke` de `anon` (y de `authenticated` donde la tabla no se lee directo), `comment on`.
- Escritura en tablas nuevas **solo por RPC**; el `perfil_id` siempre sale de `auth.uid()`, nunca del cliente. Nada de `service_role` en el portal.
- Donde el spec dice `user_id`, en la base es **`perfil_id`** (convención del repo, igual que `push_suscripciones`).
- Zona horaria **`America/Argentina/Buenos_Aires`** (IANA, nunca offset fijo); fechas sin hora: `private.hoy_ar()` en la base / `src/lib/presencia/fechas.ts` en el código, nunca `new Date()` a secas.
- GPS nunca bloquea el inicio; en `presencia_latida` el servidor descarta `p_lat`/`p_lng` si el empleado está **fuera de horario**.
- `% de cumplimiento topeado en 100. A1 se dispara a `entrada + max(15 min, tolerancia_llegada)`, nunca sumando ambos.
- `horario_asignaciones.valid_to` es **exclusivo** (`'[)'`); la UI muestra/edita fechas inclusivas y la RPC guarda `fecha + 1 día`.
- Limpieza de retención gateada (1 corrida por día), **nunca dentro del heartbeat**.
- Textos visibles en voseo, en `src/lib/presencia/textos.ts`. Antes de UI: `DESIGN.md`. Antes de usar una API de Next 16: `node_modules/next/dist/docs/01-app/`.
- **Nunca modificar pruebas existentes**: en `pruebas/permisos/probar.mjs` solo se agregan casos al final; las suites puras existentes no se tocan.
- Sin PII en logs, en el HANDOFF ni en el repo (IPs, ciudades y coordenadas son datos personales).
- Commits chicos con Conventional Commits en español. Al cerrar cada tarea: actualizar los casilleros de este plan.

## Review Focus (lo más probable que se rompa)

1. **Doble conteo multi-dispositivo / pestañas:** dos sesiones abiertas del mismo perfil. *Test:* caso en `pruebas/permisos` (Task 1) de que el índice único parcial falla ante una segunda sesión abierta, y test de `fusionarSolapados` en la materialización (Task 6).
2. **Corte de medianoche con zona IANA:** usar offset fijo (+3) falla en horario de verano o con zonas ajenas. *Test:* `cortes.ts` parte una sesión 23:30–00:30 AR en dos días (Task 3), con fechas alrededor de las 00:00.
3. **Almuerzo con solapamiento parcial:** restar 30 min fijos es el error del spec. *Test:* `minutosSolapados` con sesión 8:00–12:10 → 10 min, y 8:00–13:00 → 30 min (Task 3).
4. **Off-by-one de `valid_to` exclusivo:** "Vigente hasta el 15/12" no debe cortar el 15. *Test:* `resolverHorarioFecha` el día exacto de `valid_from` y el día anterior a `valid_to` (Task 3); caso de DB con dos asignaciones contiguas sin solape (Task 2).
5. **Alerta A1 con tolerancia:** disparar a los 15 min aunque la tolerancia sea 20 min (o sumarlos y avisar a los 35). *Test:* `alertasDe` con tolerancia 0, 10 y 20 (Task 7).
6. **Ausente fuera de horario:** un horario 14–22 no puede marcar ausente a las 9 a. m. *Test:* `estadoDelDia`/`estadoVivo` con horario tarde y hora matinal, sin sesión (Task 3 y Task 7).

---

## Estructura de archivos

```
supabase/migrations/
  20261204120000_presencia_sesiones.sql      Task 1  (sesiones, IPs, aceptaciones, limpieza + RPCs presencia_*)
  20261204140000_presencia_horarios.sql      Task 2  (horarios, asignaciones, excepciones, feriados + RPCs horario_*)
  20261204160000_presencia_diaria.sql        Task 6  (presencia_diaria + presencia_guardar_diaria/lecturas)

src/lib/presencia/
  tipos.ts          Task 3  (tipos compartidos: SesionCruda, HorarioDelDia, estados)
  fechas.ts         Task 3  (zona IANA, hoyEnZona, minutosDesdeMedianoche)
  cortes.ts         Task 3  (cortarPorDia, fusionarSolapados)
  almuerzo.ts       Task 3  (minutosSolapados, esperadoMinutos, realesMinutos)
  horario-fecha.ts  Task 3  (resolverHorarioFecha: excepciones > feriados > asignación)
  cumplimiento.ts   Task 3  (cumplimientoPct, estadoDelFlags…, estadoDelDia)
  estados.ts        Task 3  (estadoVivo para la lista en vivo)
  textos.ts         Task 3  (todos los textos visibles, voseo)
  alertas.ts        Task 7  (alertasDe: A1 y A2)
  materializar.ts   Task 6  (sesiones crudas → filas de presencia_diaria)
  pestanas.ts       Task 4  (líder de pestañas y "última pestaña": lógica pura con storage inyectado)
  ip.ts             Task 8  (server-only: headers del proxy, x-forwarded-for, fallback ipapi.co + caché)

src/lib/presencia.ts        Task 4+ (server-only: iniciar, latida, cerrar, lista, mi estado)
src/lib/horarios.ts         Task 5  (server-only: CRUD y asignaciones de horarios)

src/app/(portal)/presencia/
  page.tsx                 Task 7  (lista en vivo, admin)
  reportes/page.tsx        Task 6  (reportes + export + filtros)
  cerrar/route.ts          Task 4  (POST para sendBeacon/keepalive en pagehide)
  latida-acciones.ts       Task 4  (Server Actions: iniciar, latido, cerrar)
  reportes-acciones.ts     Task 6  (export CSV/Excel)
src/app/(portal)/admin/horarios/
  page.tsx                 Task 5
  acciones.ts              Task 5
src/app/(portal)/mi-jornada/
  page.tsx                 Task 7

src/components/presencia/
  latido.tsx               Task 4  (componente cliente que manda latidos; se monta en el marco)
  aviso-privacidad.tsx     Task 4  (banner + aceptación registrada)
  lista-viva.tsx           Task 7  (tabla en vivo + polling 30–60 s + alertas)
  resumen-jornada.tsx      Task 7  (vista del empleado)
  mapa.tsx                 Task 8  (Leaflet, dynamic ssr:false)
  tabla-reportes.tsx       Task 6
src/components/horarios/    Task 5  (formularios y tablas de /admin/horarios)

pruebas/presencia/
  LEEME.md                 Task 3  (cómo correr la suite, como las demás)
  prueba.ts                Task 3  (crece en Tasks 3, 4, 6, 7, 8)

src/lib/marco/secciones.ts Task 5 y 7 (entradas /mi-jornada, /admin/horarios, /presencia)
next.config.ts             Task 8  (CSP: img-src *.basemaps.cartocdn.com; style-src si Leaflet lo necesita)
CLAUDE.md                  Tasks 1, 2, 6 (lista de RPC nuevas + reglas del módulo)
```

---

### Task 1: Migración 1 — sesiones de presencia y RPCs básicas

**Archivos:**
- Crear: `supabase/migrations/20261204120000_presencia_sesiones.sql`
- Modificar: `pruebas/permisos/probar.mjs` (solo **agregar** casos al final)
- Modificar: `CLAUDE.md` (lista de RPC públicas + regla del módulo)

**Interfaces:**
- Produce (para las demás tasks): tablas `presencia_sesiones`, `presencia_ips`, `presencia_aceptaciones`, `presencia_limpieza`; RPCs `presencia_iniciar`, `presencia_latida`, `presencia_cerrar`, `presencia_limpiar`, `presencia_acepta`, `presencia_lista`, `presencia_mi_estado`.

- [x] **Step 1: Escribir los casos de permisos que van a fallar** (agregar al final de `pruebas/permisos/probar.mjs`, estilo de los existentes):
  - `presencia_sesiones` tiene RLS activo; `authenticated` solo `select` (filas propias o todas si es admin); `anon` nada; sin `insert`/`update`/`delete` directo (ni un admin).
  - Una segunda sesión abierta del mismo perfil **falla** por el índice único parcial `WHERE ended_at IS NULL` (caso del Review Focus 1).
  - RPCs `presencia_*`: `anon` no puede ejecutar ninguna; un inactivo tampoco; un empleado activo sí `iniciar`/`latida`/`cerrar`/`acepta`; `presencia_lista` solo admin; un admin sin sesión no.
  - `presencia_latida` acumula el delta con `now()` (simular dos latidas y que `active_seconds`/`inactive_seconds` crezcan; con `visible = false` suma a `inactive_seconds`).
  - Hueco >120 s: con `last_heartbeat_at` viejo (update directo como superusuario para el setup), la latida cierra la sesión con `ended_at = last_heartbeat_at` y abre otra nueva (sin contar el hueco).
  - `presencia_cerrar` pone `ended_at` en la sesión abierta; dos veces seguidas no rompe.
  - Tablas `presencia_ips` y `presencia_limpieza`: sin grants para `authenticated` (solo las RPC).
  - `presencia_aceptaciones`: cada uno inserta lo suyo solo por RPC y lee solo lo suyo.
- [x] **Step 2: Correr y verificar que fallan**
  Run: `node probar.mjs C:\dev\portal-opencode\supabase\migrations` (desde la carpeta temporal con PGlite, como el LEEME de `pruebas/permisos`)
  Expected: FALLA (las tablas/funciones no existen aún).
- [x] **Step 3: Escribir la migración**
  - `perfil_id uuid not null references perfiles(id)`, `started_at`, `ended_at`, `last_heartbeat_at`, `last_visible_at`, `active_seconds`, `inactive_seconds`, `ip`, `ciudad`, `provincia`, `pais`, `lat`, `lng`, `fuente check in ('gps','ip','ninguna')`.
  - Índice único parcial: `create unique index … on presencia_sesiones (perfil_id) where ended_at is null`.
  - `presencia_ips (ip text primary key, ciudad, provincia, pais, lat, lng, consultado_en timestamptz)`; `presencia_aceptaciones (perfil_id, version text, aceptado_en …, primary key (perfil_id, version))`; `presencia_limpieza (ultima_corrida date primary key)`.
  - RPCs (todas con el patrón del repo: permiso/usuario primero, `search_path = ''`, `security definer`, códigos cortos, `revoke`, `comment on`):
    - `presencia_iniciar(p_ip, p_ciudad, p_provincia, p_pais, p_lat, p_lng, p_fuente)`: cierra la sesión abierta si hay, inserta la nueva.
    - `presencia_latida(p_visible boolean, p_lat, p_lng)`: con `now()` del servidor; si `now() - last_heartbeat_at > 120 s` **o** cambió el día calendario en `America/Argentina/Buenos_Aires`, cierra (`ended_at = last_heartbeat_at`) y abre otra; si no, suma el delta a `active_seconds` (visible) o `inactive_seconds`. Devuelve la sesión (datos crudos). *(El descarte de coordenadas fuera de horario se agrega en la Task 2, cuando existan los horarios.)*
    - `presencia_cerrar()`, `presencia_limpiar()` (borra sesiones >90 días, pone `lat`/`lng` a `null` en sesiones >30 días, borra `presencia_ips` >24 h, registra la fecha en `presencia_limpieza`; **no** materializa — eso es TS), `presencia_acepta(p_version)`.
    - `presencia_lista()` (admin: perfiles activos + su última sesión + latidos, datos crudos) y `presencia_mi_estado()` (lo suyo).
  - Grants mínimos por columna (patrón `push_suscripciones`): `select` con RLS, sin grants de escritura.
- [x] **Step 4: Correr los casos y verificar que pasan**
  Run: `node probar.mjs …` → Expected: **0 fallas** (piso nuevo: 1299 + casos agregados; anotar el número).
- [x] **Step 5: Actualizar `CLAUDE.md`** (RPC públicas nuevas y la regla: escritura de presencia solo por RPC).
- [x] **Step 6: Commit**
  `git add supabase/migrations pruebas/permisos/probar.mjs CLAUDE.md && git commit -m "feat(presencia): migración de sesiones de presencia y RPCs básicas"`

---

### Task 2: Migración 2 — horarios con historial, excepciones y feriados

**Archivos:**
- Crear: `supabase/migrations/20261204140000_presencia_horarios.sql`
- Modificar: `pruebas/permisos/probar.mjs` (solo agregar), `CLAUDE.md`

**Interfaces:**
- Produce: tablas `horarios`, `horario_dias`, `horario_asignaciones`, `horario_excepciones`, `feriados`; RPCs `horario_guardar`, `horario_dias_guardar`, `horario_archivar`, `horario_asignar`, `horario_asignacion_anular`, `horario_excepcion_guardar`, `horario_excepcion_borrar`, `feriado_guardar`, `feriado_borrar`; **`presencia_latida` actualizada** para descartar `p_lat`/`p_lng` fuera de horario.

- [x] **Step 1: Verificar `btree_gist` en PGlite** (decisión §13.1 del spec)
  Run: script mínimo con `create extension if not exists btree_gist;` en el runner de permisos.
  Expected: OK → usar `EXCLUDE USING gist`; si falla → alternativa con trigger `BEFORE INSERT/UPDATE` + `pg_advisory_xact_lock(perfil_id)` (anotar cuál se usó en este plan).
  **Mecanismo usado (07/12/2026):** `btree_gist` NO está disponible en PGlite; se usa el **fallback** `BEFORE INSERT OR UPDATE` + `pg_advisory_xact_lock(hashtextextended(perfil_id::text, 0))` + verificación `daterange(valid_from, valid_to, '[)') && daterange(...)`. Trigger `horario_asignaciones_sin_solapar`. Verificado en `pruebas/permisos` (PGlite): solapadas rechazadas; contiguas `'[)'` permitidas; contigua infinita; rechazos de rangos contenidos; `valid_to` exclusivo.
- [x] **Step 2: Escribir los casos de permisos que van a fallar** (agregar al final):
  - Tablas con RLS: admin lee todo; el empleado solo su asignación vigente; escritura directa imposible (ni admin).
  - RPCs `horario_*`: `anon` e inactivos no; empleado común no (solo lectura por RLS); admin sí.
  - `horario_asignar` con `perfiles[]` (5 de una) y con `area_id`; `desde` en el futuro respeta la fecha.
  - Dos asignaciones solapadas del mismo perfil **fallan** (constraint/trigger); dos contiguas (`valid_to` = siguiente `valid_from`, rango `'[)'`) **sí entran** (Review Focus 4).
  - Una sola asignación vigente por persona: la RPC cierra la anterior (`valid_to = desde`).
  - `horario_dias` exige `salida > entrada`.
  - `presencia_latida` con coordenadas estando fuera de horario → las guarda en `null` y `fuente` no pasa a `gps`; en horario → las guarda.
- [x] **Step 3: Correr y verificar que fallan** — Expected: FALLA.
- [x] **Step 4: Escribir la migración**
  - `horarios (id, nombre, tolerancia_llegada_min, tolerancia_salida_min, almuerzo_desde, almuerzo_hasta, descontar_almuerzo boolean, archivado_en)`.
  - `horario_dias (horario_id, dia smallint 1–7 check, entrada time, salida time, check (salida > entrada), unique(horario_id, dia))`.
  - `horario_asignaciones (perfil_id, horario_id, valid_from date, valid_to date null, unique(perfil_id, valid_from))` + `EXCLUDE USING gist (perfil_id WITH =, daterange(valid_from, valid_to, '[)') WITH &&)` (o el fallback del Step 1).
  - `horario_excepciones (perfil_id, fecha date, tipo check in ('trabaja','libre','feriado'), entrada time null, salida time null, unique(perfil_id, fecha))`; `feriados (fecha date primary key, motivo)`.
  - `horario_asignar(p_perfiles uuid[], p_area_id uuid null, p_horario_id, p_desde date)`: cierra vigentes de esos perfiles desde `p_desde` y crea las nuevas con `valid_to` exclusivo.
  - Actualizar `presencia_latida` para descartar coordenadas si el instante `now()` cae **fuera** de la ventana del día vigente (con tolerancias), además de lo ya hecho.
- [x] **Step 5: Correr y verificar** — Expected: **0 fallas** (piso nuevo; anotar).
- [x] **Step 6: `CLAUDE.md`** + Commit: `feat(presencia): migración de horarios con historial, excepciones y feriados`

---

### Task 3: Lógica pura — fechas, cortes, horario del día, estados y cumplimiento

**Archivos:**
- Crear: `src/lib/presencia/{tipos,fechas,cortes,almuerzo,horario-fecha,cumplimiento,estados,textos}.ts`
- Crear: `pruebas/presencia/LEEME.md`, `pruebas/presencia/prueba.ts`

**Interfaces:**
- Consume: nada (tipos propios; los datos crudos llegan como objetos planos desde las RPC).
- Produce (para Tasks 6–8): las funciones con estas firmas exactas:
  - `fechas.ts`: `hoyEnZona(ahora: Date, zona?: string): string` (YYYY-MM-DD), `minutosDesdeMedianoche(ahora: Date, zona?: string): number`, `ZONA = "America/Argentina/Buenos_Aires"`.
  - `cortes.ts`: `cortarPorDia(sesiones: SesionCruda[], ahora: Date): SesionDia[]` (parte en cada medianoche AR; sesiones abiertas se cortan hasta `ahora`), `fusionarSolapados(sesiones: SesionDia[]): SesionDia[]`.
  - `almuerzo.ts`: `minutosSolapados(a: Intervalo, b: Intervalo): number`, `esperadoMinutos(dia: HorarioDia | null, almuerzo: Almuerzo | null): number`, `realesMinutos(sesiones: Intervalo[], almuerzo: Almuerzo | null): number` (descuenta **solo el solapamiento real**).
  - `horario-fecha.ts`: `resolverHorarioFecha(datos: HorarioAsignacion[], dias: HorarioDia[], excepciones: Excepcion[], feriados: string[], fecha: string): HorarioDelDia | null` (precedencia: feriado global > excepción `libre`/`feriado` > excepción `trabaja` > asignación vigente ese día; `valid_to` exclusivo).
  - `cumplimiento.ts`: `cumplimientoPct(reales: number, esperados: number): number | null` (tope 100; `esperados = 0` → `null`), `estadoDelDia(datos: DatosDia): EstadoDia` con prioridad `feriado > libre > sin_horario > ausente > llegada_tarde > salida_anticipada > incompleto > a_tiempo` (`incompleto` = dentro de tolerancias en entrada y salida pero `minutos_total < minutos_esperados`), `esTarde(primeraVista, entrada, tolerancia): boolean`, `salidaAnticipada(ultimaVista, salida, tolerancia): boolean`.
  - `estados.ts`: `estadoVivo(args: { sesion: SesionCruda | null; ahora: Date; horarioHoy: HorarioDelDia | null }): EstadoVivo` (conectado ≤120 s y visible <10 min; inactivo ≤120 s pero visible hace ≥10 min; desconectado >120 s; fuera_horario; sin_horario; ausente solo si en horario y sin sesión que solape).

- [x] **Step 1: Crear `pruebas/presencia/LEEME.md`** al estilo de los demás (copiar la suite a carpeta temporal, `npx tsx prueba.ts`, datos inventados).
- [x] **Step 2: Escribir la suite roja** (`prueba.ts`, con el mini-harness de las otras suites) con casos de cada función, usando los valores exactos del spec:
  - Medianoche: sesión 2026-12-04T23:30-03:00 → 2026-12-05T00:30-03:00 se parte en 30 + 30 min (Review Focus 2).
  - `fusionarSolapados` con dos sesiones solapadas del mismo día no duplica minutos.
  - Almuerzo 12:00–12:30: sesión 8:00–13:00 descuenta 30; 8:00–12:10 descuenta 10; sin `descontar_almuerzo` descuenta 0 (Review Focus 3).
  - `cumplimientoPct(600, 480) = 100`; `(480, 480) = 100`; `(300, 480) = 63` redondeado; `(x, 0) = null`.
  - `resolverHorarioFecha`: asignación `valid_from` 15/12 → el 15 aplica; `valid_to` 15/12 → el 15 **ya no** aplica, el 14 sí (Review Focus 4); excepción `trabaja` pisa al feriado global no… (feriado global pisa todo); excepción `libre` ese día → `libre`.
  - `estadoDelDia`: prioridad y `incompleto` (8:00–16:00 esperado, vistas 8:05 y 15:55, total 7h30 → `incompleto`).
  - `estadoVivo`: horario 14–22 a las 9:00 sin sesión → **no** `ausente` (Review Focus 6); sesión con latido hace 121 s → `desconectado`; visible hace 11 min → `inactivo`.
- [x] **Step 3: Correr y verificar que fallan** — Expected: FAIL (archivos inexistentes).
- [x] **Step 4: Implementar las funciones puras** en los archivos de la estructura, con los textos en `textos.ts` (voseo).
- [x] **Step 5: Correr la suite** — Expected: **0 fallas** (piso nuevo; anotar).
- [x] **Step 6: Commit** — `feat(presencia): lógica pura de fechas, cortes, horarios y cumplimiento`

---

### Task 4: Frontend de heartbeat, multi-pestaña, cierre y aviso de privacidad

**Archivos:**
- Crear: `src/lib/presencia/pestanas.ts`, `src/lib/presencia.ts` (server-only), `src/app/(portal)/presencia/latida-acciones.ts`, `src/app/(portal)/presencia/cerrar/route.ts`, `src/components/presencia/latido.tsx`, `src/components/presencia/aviso-privacidad.tsx`
- Modificar: la Server Action de salir (buscar con `grep -r "signOut" src/`) y el layout/marco del portal para montar `<Latido />` (o la página raíz `(portal)`), `pruebas/presencia/prueba.ts`

**Interfaces:**
- Consume: RPCs de la Task 1.
- Produce:
  - `pestanas.ts` (puro, storage inyectado): `decidirLider(almacen: Almacen, id: string, ahora: number): boolean` y `esUltimaPestana(almacen: Almacen, id: string): boolean` (contador en `localStorage` con marca de tiempo + `BroadcastChannel "presencia"` para ceder el liderazgo).
  - `latida-acciones.ts` (`'use server'`, todas arrancan con `exigirUsuarioHabilitado()`): `iniciarPresencia(ub: DatosUbicacion): Promise<void>`, `enviarLatido(entrada: { visible: boolean; lat: number | null; lng: number | null }): Promise<{ ok: boolean }>`, `cerrarPresencia(): Promise<void>`.
  - `cerrar/route.ts`: `POST` que con la sesión de cookies llama `presencia_cerrar` y responde 204 (para `fetch(..., { keepalive: true })`; no sigue redirects).
  - `latido.tsx`: monta el latido cada 30 s (solo el líder), envía `visible` con Page Visibility API, coordina por `pestanas.ts`, y en `pagehide` cierra **solo si es la última pestaña**.
  - `aviso-privacidad.tsx`: banner con el texto del spec; `presencia_acepta('v1')` al aceptar; no bloquea.
- En el logout: `await cerrarPresencia()` **antes** de `signOut()`.
- GPS: `navigator.geolocation.getCurrentPosition` una vez al entrar; si niega/falla → `fuente: 'ip'`; **nunca** envía coordenadas en "fuera de horario" (el servidor también lo descarta desde la Task 2).

- [x] **Step 1: Tests rojos de `pestanas.ts`** en `pruebas/presencia/prueba.ts`: dos ids con storage falso → solo uno es líder; al irse el líder, el otro asume; `esUltimaPestana` verdadero solo con el contador en 1. Correr → FAIL.
- [x] **Step 2: Implementar `pestanas.ts`** y pasar la suite.
- [x] **Step 3: Server Actions + route handler + componente `<Latido />`**, montado en el marco del portal; logout con `cerrarPresencia()` antes de `signOut()` (localizar el archivo con grep).
- [x] **Step 4: Aviso de privacidad** en `/mi-jornada` (banner fino, patrón `.aviso`) con aceptación registrada.
- [ ] **Step 5: Verificación manual** con `npm run dev`: abrir dos pestañas → una sola manda latidos; cerrar una pestaña secundaria → la sesión sigue abierta; cerrar la última → `presencia_cerrar` responde 204; logout → sesión cerrada en la base. Verificar con una query a la DB local (sin imprimir PII).
  - 2026-12-07: verificación app contra Supabase local bloqueada: la base local no tiene `presencia_*` (no se aplicó `db reset` ni se tocó Supabase). `POST /presencia/cerrar` responde 204; `POST /presencia/cerrar` se dispara en `pagehide`. Multi-pestaña verificada a nivel `pestanas`; suite completa + PGlite verdes.
  - 2026-12-07 (Task 9): automáticas en verde; **verificación manual sigue pendiente** (migraciones no aplicadas; sin `db reset`; sin OK para Supabase). La base local sigue arriba (`npx supabase@2.120.0 status`, sin `db reset`); `CLAUDE.local.md` ausente.
- [x] **Step 6: `npm run lint`** → sin errores. **Commit** — `feat(presencia): heartbeat con multi-pestaña, cierre rápido y aviso de privacidad`

---

### Task 5: Pantalla `/admin/horarios` (CRUD, asignación masiva, excepciones, feriados)

**Archivos:**
- Crear: `src/app/(portal)/admin/horarios/page.tsx`, `src/app/(portal)/admin/horarios/acciones.ts`, `src/components/horarios/*`, `src/lib/horarios.ts` (server-only)
- Modificar: `src/lib/marco/secciones.ts` (entrada `Administración` → `/admin/horarios`, `condicion: "esAdmin"`, icono existente del set), `pruebas/presencia/prueba.ts` (validación pura de fechas del formulario)

**Interfaces:**
- Consume: RPCs de la Task 2.
- Produce: Server Actions `guardarHorario`, `guardarDias`, `archivarHorario`, `asignarHorario` (acepta `perfiles: string[]` **o** `areaId: string`, más `desde: string`), `anularAsignacion`, `guardarExcepcion`, `borrarExcepcion`, `guardarFiado`→`guardarFeriado`, `borrarFeriado` — todas con `exigirAdmin()`, validadas con funciones puras nuevas en `src/lib/presencia/horario-fecha.ts` (`validarHorarioForm(datos): string | null` devolviendo códigos cortos, textos en `textos.ts`).

- [x] **Step 1: Tests rojos** de `validarHorarioForm` (nombre vacío, `salida <= entrada`, tolerancia negativa, fecha de asignación inválida) → FAIL → implementar → PASS.
- [x] **Step 2: `src/lib/horarios.ts`** (lecturas server-only con columnas explícitas, patrón `src/lib/coberturas-pedidos.ts`).
- [x] **Step 3: Server Actions** con `exigirAdmin()`, validación con códigos cortos, sin logs con PII.
- [x] **Step 4: Pantalla** (siguiendo `DESIGN.md`: `.panel`, `.tabla-contenedor`, `<h2 class="titulo">`, botón primario bordó único): lista de horarios, editor con días y tolerancias, almuerzo opcional, alta con buscador + checkbox (múltiple) y selector de **área entera**, con fecha de efectividad; pestaña de excepciones y feriados.
- [ ] **Step 5: `secciones.ts`** + `npm run lint` + `npm run build` → Expected: sin errores. Verificación manual en `dev` (crear horario, asignar a 2 personas + 1 área con `desde` futuro).
  - 2026-12-07 (Task 9): `secciones.ts` actualizado; `npx tsc --noEmit`, `npm run lint`, `npm run build` y `pruebas/permisos` (incluye `horario_asignar` con 5 personas + área + `desde` futuro; PGlite) en verde. **Verificación manual en `dev` pendiente** (migraciones no aplicadas; sin datos reales; no se tocó Supabase).
- [x] **Step 6: Commit** — `feat(presencia): pantalla de horarios con asignación múltiple y por área`

---

### Task 6: Materialización diaria, `presencia_diaria` y reportes con export

**Archivos:**
- Crear: `supabase/migrations/20261204160000_presencia_diaria.sql`, `src/lib/presencia/materializar.ts`, `src/app/(portal)/presencia/reportes/page.tsx`, `src/app/(portal)/presencia/reportes-acciones.ts`, `src/components/presencia/tabla-reportes.tsx`
- Modificar: `src/lib/presencia.ts` (lecturas), `pruebas/presencia/prueba.ts`, `CLAUDE.md`

**Interfaces:**
- Consume: `cortarPorDia`, `fusionarSolapados`, `realesMinutos`, `esperadoMinutos`, `resolverHorarioFecha`, `estadoDelDia`, `cumplimientoPct` (Task 3); RPCs Tasks 1–2.
- Produce:
  - Tabla `presencia_diaria (perfil_id, fecha, minutos_total, minutos_activo, minutos_inactivo, minutos_esperados, primera_vista, ultima_vista, estado, cumplimiento_pct, primary key (perfil_id, fecha))` + RPC `presencia_guardar_diaria(p_filas jsonb)` (admin: cualquier fila; no admin: **solo filas suyas** — los días cerrados propios se auto-sanan si el admin no abrió el portal).
  - `materializar.ts` (puro): `materializar(sesiones: SesionCruda[], horarios: HorarioDelDiaPorFecha, fechas: string[]): FilaDiaria[]` — corta en medianoche, fusiona solapados, descuenta almuerzo por solapamiento, aplica excepciones/feriados, calcula estado y %.
  - `presencia_reporte(p_desde, p_hasta)` (RPC admin) devolviendo filas de `presencia_diaria` + datos de perfil.
  - **Gate diario** en el flujo de inicio (Task 4) y al abrir `/presencia` y `/presencia/reportes` (admin): si `presencia_limpieza` no tiene hoy → materializar días cerrados pendientes (`presencia_guardar_diaria`) y recién ahí `presencia_limpiar()`.
  - Export: CSV (`;` + BOM UTF-8, texto plano) y Excel (SheetJS de `public/vendor/`, mismo patrón de coberturas).

- [x] **Step 1: Tests rojos de `materializar`** (en `pruebas/presencia`): sesión que cruza medianoche reparte minutos por día; dos dispositivos solapados no duplican; almuerzo por solapamiento; estado y % de un día completo; día con excepción `libre` → `libre`; sesión abierta materializada hasta `ahora` solo si la fecha es hoy. → FAIL.
- [x] **Step 2: Implementar `materializar.ts`** → PASS (piso nuevo; anotar).
- [x] **Step 3: Migración 3** (tabla + `presencia_guardar_diaria` + `presencia_reporte`; mismas reglas RPC del repo) **+ casos en `pruebas/permisos`** (solo agregar): no admin no puede guardar filas ajenas; `anon` no. Correr permisos → 0 fallas (piso nuevo).
- [x] **Step 4: Gate diario + página de reportes**: filtros por fecha/empleado/área/horario, promedios semana y mes, días trabajados/tardanzas/ausentes, calendario semanal, filtros rápidos ("tarde hoy", "ausentes hoy", "fuera de horario"), export CSV/Excel.
- [x] **Step 5: Verificación**: con datos inventados en la DB local, materializar 30 días y comprobar que el promedio del reporte coincide con la suma de `presencia_diaria` (AC del spec). `lint` + `build`.
- [x] **Step 6: `CLAUDE.md`** + Commit — `feat(presencia): materialización diaria y reportes con exportación`

**Piso Task 6:** `pruebas/presencia` **246 OK, 0 fallas** (piso Task 5: 219; +27 checks,
append-only); `pruebas/permisos` PGlite **1499 OK, 0 fallas** (piso Task 5: 1466; +33,
append-only); `npx tsc --noEmit`, `npm run lint`, `npm run build` exit 0; verificación
PGlite 30 días inventados + promedios contra `presencia_diaria`. Fix 1 (retención): +4
checks; PGlite permisos sigue 1499.

---

### Task 7: `/presencia` (lista en vivo + alertas) y `/mi-jornada`

**Archivos:**
- Crear: `src/app/(portal)/presencia/page.tsx`, `src/app/(portal)/mi-jornada/page.tsx`, `src/lib/presencia/alertas.ts`, `src/components/presencia/{lista-viva,resumen-jornada}.tsx`
- Modificar: `src/lib/marco/secciones.ts` (dos entradas: `/presencia` en `Administración` con `esAdmin`; `/mi-jornada` en `Lo mío` con `activo`), `pruebas/presencia/prueba.ts`, `src/lib/presencia/textos.ts`

**Interfaces:**
- Consume: `estadoVivo`, `estadoDelDia` (Task 3), `presencia_lista`/`presencia_mi_estado` (Task 1), `resolverHorarioFecha` + RPCs de horarios (Task 2).
- Produce:
  - `alertas.ts` (puro): `alertasDe(lista: FilaViva[], ahora: Date): Alerta[]` — **A1** si pasó `entrada + max(15 min, tolerancia_llegada)` sin sesión que solape la ventana; **A2** si hay sesión hoy, dentro de ventana, y >30 min sin latido; nunca A1 para `fuera_horario`/`sin_horario`.
  - `lista-viva.tsx`: tabla con nombre, área, estado, hora de conexión, tiempo conectado, ubicación (ciudad + chip "Ubicación por IP"), horario del día; **polling 30–60 s** vía Server Action `refrescarLista()`; conteos en voz accesible (`role="status"`).
  - `resumen-jornada.tsx` (`/mi-jornada`): estado actual, horario vigente (con historial y excepciones), su día de hoy y su histórico 30/90 días con sus indicadores de tardanza/incompleto.
- [x] **Step 1: Tests rojos de `alertasDe`** (casos del Review Focus 5: tolerancia 0/10/20 → A1 en `entrada+max(15,tol)`; A2 a los 31 min sin latido pero no a los 29; fuera de horario → sin alertas) → FAIL → implementar → PASS (piso nuevo).
- [x] **Step 2: `/presencia`** (admin): lista en vivo con polling, alertas en rojo dentro de la misma tabla, filtros rápidos, sin recargar a mano.
- [x] **Step 3: `/mi-jornada`** (empleado): su estado, su horario, su histórico; el aviso de privacidad de la Task 4 vive acá.
- [x] **Step 4: `secciones.ts`** (dos entradas, iconos existentes del set).
- [ ] **Step 5: Verificación manual en `dev`**: con dos usuarios locales, uno conectado y otro sin sesión en horario → A1 visible sin recargar; el de horario 14–22 no aparece ausente a la mañana. `lint` + `build`.
  - 2026-12-07 (Task 9): `npx tsc --noEmit`, `npm run lint`, `npm run build`, `pruebas/presencia`, `pruebas/permisos` (PGlite) en verde; casos automáticos de A1/A2, horario 14–22, fuera de horario, sin horario incluidos. **Verificación manual con dos usuarios locales pendiente** (migraciones no aplicadas; `CLAUDE.local.md` ausente; no se tocó Supabase; no se aplicó `db reset`).
- [x] **Step 6: Commit** — `feat(presencia): lista en vivo con alertas y pantalla de mi jornada`

---

### Task 8: Ubicación (IP + GPS) y mapa Leaflet con ajuste de CSP

**Archivos:**
- Crear: `src/lib/presencia/ip.ts`, `src/components/presencia/mapa.tsx`
- Modificar: `package.json` (sumar `leaflet` + `@types/leaflet` — **dependencia aprobada en el spec**), `next.config.ts` (CSP), `src/app/(portal)/presencia/page.tsx` (integrar mapa), `pruebas/presencia/prueba.ts`

**Interfaces:**
- Consume: `presencia_ips` + RPC de caché (agregada en Task 1: leer/escribir dentro de `presencia_iniciar` o RPCs `presencia_ip_leer`/`presencia_ip_guardar` si no existen), sesión con `lat`/`lng`/`fuente`.
- Produce:
  - `ip.ts` (server-only): `ipDePeticion(headers): string` (headers de Vercel `x-vercel-ip-*` primero; si no, primera IP de `x-forwarded-for`; en local → `null` = "Desarrollo local"), `resolverUbicacion(ip): Promise<Ubicacion | null>` (caché en Postgres 24 h → fallback ipapi.co con timeout corto; si falla, `fuente: 'ninguna'` sin frenar nada).
  - `mapa.tsx`: `dynamic(() => import('./mapa'), { ssr: false })`, Leaflet con tiles **CartoDB Positron** (`https://{s}.basemaps.cartocdn.com/light_all/…`), atribución visible, un pin por conectado (GPS = punto exacto; IP = centro de la ciudad), popup con nombre + estado.

- [x] **Step 1: Tests rojos de `ipDePeticion`** (casos: header de Vercel, `x-forwarded-for` con varias IPs toma la primera, sin headers → `null`) → FAIL → implementar → PASS.
- [x] **Step 2: Sumar `leaflet`** (`npm i leaflet` + `@types/leaflet` como dev): **dependencia aprobada en el spec §10**.
- [x] **Step 3: `ip.ts` + integración** en el flujo de inicio (Task 4): resolver IP, cachear 24 h, ubicación al iniciar sesión.
- [ ] **Step 4: `mapa.tsx` + CSP**: agregar a `next.config.ts` `img-src` `https://*.basemaps.cartocdn.com`; probar en `dev` si Leaflet necesita `style-src 'unsafe-inline'` (riesgo registrado en el spec §10) y aplicar solo si hace falta, comentándolo en el plan.
  - 2026-12-07 (Task 9): `img-src` suma `https://*.basemaps.cartocdn.com`; `style-src` **ya tenía** `'unsafe-inline'`, no hizo falta cambiarlo; comentario en `next.config.ts`. CSP real `GET /login` local verificó `img-src`. **Verificación en `dev` del mapa + atribución sin errores de consola/CSP pendiente.**
- [ ] **Step 5: Verificación manual**: GPS negado → chip "Ubicación por IP" en `/presencia`; mapa carga sin errores de consola ni de CSP; en "fuera de horario" no llegan coordenadas nuevas. `lint` + `build`.
  - 2026-12-07 (Task 9): `npx tsc --noEmit`, `npm run lint`, `npm run build`, `pruebas/presencia`, `pruebas/permisos` (PGlite), CSP `GET /login`, `lint` + `build` en verde; pruebas automáticas de GPS/IP/ninguna + fuera de horario + `presencia_latida` descarta coordenadas + `ipDePeticion`. **Verificación manual pendiente** (GPS negado/concedida; punto exacto vs centro de ciudad; atribución; consola/CSP; app contra `portal-pruebas`/base con migraciones + usuarios inventados; no se tocó Supabase; `CLAUDE.local.md` ausente).
- [x] **Step 6: Commit** — `feat(presencia): ubicación por IP/GPS y mapa con Leaflet`

---

**Piso final (07/12/2026):** `pruebas/presencia` **309 OK, 0 fallas**; `pruebas/permisos`
PGlite **1499 OK, 0 fallas**; `npx tsc --noEmit`, `npm run lint`, `npm run build`, convertidor
inventado **8/8 idénticos byte a byte**; pruebas puras adicionales en carpeta temporal en verde;
`npx supabase@2.120.0 status` base local arriba (**sin `db reset`**); `git diff` no modifica
pruebas existentes ni `pruebas/permisos/probar.mjs`; nada en logs/HANDOFF con PII; sin push.

### Task 9: Cierre — verificación completa y docs

- [x] **Step 1:** Todas las pruebas desde cero (como en la preparación del entorno): puras en carpeta temporal (incluida `pruebas/presencia` con su piso nuevo), `pruebas/permisos` con PGlite fuera del repo (piso nuevo), convertidor sin tocar. Expected: 0 fallas.
- [x] **Step 2:** `npm run lint` y `npm run build` → sin errores. `npx supabase@2.120.0 status` para confirmar que la base local sigue arriba (**sin `db reset`**).
- [x] **Step 3:** Revisar `CLAUDE.md` (RPC públicas del módulo, reglas: GPS nunca bloquea, escritura solo por RPC, alertas sin push) y dejar este plan con todos los casilleros que correspondan.
- [x] **Step 4:** Actualizar `C:\dev\HANDOFF.md` (sección del portal): hecho, falta, pisos de pruebas, último commit, sin secretos ni PII.
- [x] **Step 5:** Commit final si hubo cambios de docs — `docs(presencia): estado del módulo y handoff`.

---

## Verificación global (Definición de Hecho)

- [ ] Los AC globales del spec §11 se cumplen (verificación manual en `dev` con usuarios locales + las suites).
  - Automáticas en verde (suites + PGlite). **Pendiente verificación manual en `dev` con usuarios locales**; migraciones no aplicadas; sin `db reset`; no se tocó Supabase; `CLAUDE.local.md` ausente. Pendientes honestas de Tasks 4, 5, 7, 8 (sobre todo GPS/IP/mapa, A1/A2 en vivo, horarios masivos, dispositivos/pestañas, logout, horas reales vs. esperadas contra una base con migraciones y datos inventados).
- [x] `pruebas/permisos` en verde con sus casos nuevos; ninguna prueba existente modificada (`git diff` que no toca asserts viejos), salvo las 3 expectativas que el usuario aprobó el 08/12/2026 (limpiar solo admin, caché de IP sin lectura cruzada, guardar_diaria solo admin).
- [x] `pruebas/presencia` en verde con el piso anotado.
- [x] `lint` y `build` sin errores; `git status` limpio; sin push.

---

## Estado — arreglos finales (08/12/2026)

Migración `supabase/migrations/20261208120000_presencia_seguridad.sql` (aditiva, sin editar las 3 anteriores):
`presencia_limpiar` y `presencia_guardar_diaria` solo admin; caché de IP por `(perfil_id, ip)`;
helper `private.presencia_en_horario` (feriado > excepción > asignación, con tolerancias) usado por
`presencia_iniciar` y `presencia_latida`; cierre de sesiones sin latidos en su último latido;
estado `en_curso` y `calculado_en` en `presencia_diaria`. En TypeScript: `estadoDelDiaEnCurso`, fin
efectivo de sesión en estados/alertas/tiempo conectado, selección pura de días a calcular
(`pendientes.ts`), lecturas paginadas (`paginar.ts`), gate diario solo admin con `after()`,
`/mi-jornada` en memoria, GPS cada 5 min (`gps.ts`) y aviso de privacidad en todo el portal.

Pendiente: aplicar la migración en pruebas y después en producción (con OK de Agustín) y la
verificación manual en `dev`. La caché de IP conserva filas anteriores sin dueño hasta 24 h
(check `NOT VALID`); una migración posterior puede dejar `perfil_id` en NOT NULL.

