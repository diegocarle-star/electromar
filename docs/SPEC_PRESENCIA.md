# Spec: Monitoreo de Presencia, Horarios y Ubicación (v1)

- **Estado:** aprobado por el usuario (04/12/2026).
- **Rama:** `feat/presencia`.
- **Módulo nuevo del portal interno de Pensando Salud.**
- **Siguiente paso:** `docs/PLAN_PRESENCIA.md` (plan detallado por tarea).

---

## 1. Problema

El portal debe estar abierto toda la jornada, pero hoy no hay visibilidad de quién lo
tiene abierto, desde dónde, con qué horario ni cuántas horas por día. Sin eso no se
pueden validar horarios, detectar ausencias a tiempo ni reportar horas reales vs.
esperadas. Lo que no se mide hoy: estado en vivo, ubicación, cumplimiento de jornada e
histórico por empleado.

## 2. Objetivos

1. Que el admin vea en menos de 3 segundos quién tiene el portal abierto, dónde está y
   con qué horario.
2. Que el desconectado se refleje en menos de 2 minutos.
3. Que las horas reales por día cuadren con la suma de sesiones (corte a las 00:00 de
   Argentina).
4. Que el % de cumplimiento se calcule solo sobre los días que le tocan según el horario.
5. Que el histórico muestre promedios semanal y mensual correctos (30/90 días), sin
   depender de sesiones ya purgadas.

## 3. Fuera de alcance (v1)

- Turnos que cruzan medianoche (se exige `salida > entrada` por día; queda para v2).
- Notificaciones push o email de alertas (son en vivo dentro de `/presencia`).
- Screenshots, grabación de pantalla, tracking de mouse/teclado.
- Campo "sucursal" (se usa **Área**) y permiso `ve_presencia` para no-admins (solo admins).
- Feriados externos/API (se cargan a mano).
- Reverse-geocoding de dirección exacta (el pin del mapa ya la muestra).
- Edición o reordenamiento del histórico de sesiones.

## 4. Historias de usuario

- **Como admin**, quiero ver en vivo quién está conectado o desconectado, con
  su ubicación y horario, para responder rápido a una ausencia.
- **Como admin**, quiero alertas de "no se conectó" (+15 min de la entrada) y
  "desconectado en horario" (+30 min) en la misma lista, para no revisar a mano.
- **Como admin**, quiero crear horarios con días y tolerancias, asignarlos a uno, a
  varios o a un área entera desde una fecha, para que los cálculos salgan bien.
- **Como admin**, quiero el histórico con promedios y exportación, para reportar horas
  reales vs. esperadas.
- **Como empleado**, quiero ver mi horario, mi estado de hoy y mi histórico (con mis
  indicadores de tardanza e incompleto), para saber cómo voy.
- **Como empleado**, quiero que me avisen qué se ve y se guarda (horario de conexión y
  ubicación aproximada), para que no haya sorpresas.

## 5. Decisiones cerradas

| Tema | Decisión |
|---|---|
| GPS | Se pide al entrar; **nunca bloquea**: sin permiso o si falla, se conecta igual con IP y se marca **"Ubicación por IP"** (chip visible para el admin) |
| Fuera de horario | **No se pide ni se guarda GPS** (se conserva solo lo guardado durante la jornada en horario) |
| Almuerzo | Se descuenta **solo el solapamiento real** entre las sesiones del día y la franja (no 30 min fijos) |
| % cumplimiento | `min(reales / esperados, 100)`, **topeado en 100 %**; el exceso se ve en las horas reales. Sin horario esperado → `—` |
| Alertas | **En vivo en `/presencia`** con polling de 30–60 s. Sin push, sin email, sin cron |
| Asignación masiva | Individual, múltiple (checkbox + buscar) **y por área entera**, con fecha de efectividad |
| Sesiones | Se cortan si el hueco del latido es >120 s (`ended_at = last_heartbeat_at`) o si cambió el día calendario en `America/Argentina/Buenos_Aires` |
| Retención | Sesiones 90 días, lat/lng 30 días, caché de IP 24 h, `presencia_diaria` indefinida. Limpieza **gateada 1 vez por día en `presencia_iniciar`**, nunca en el heartbeat |
| IP | Headers de Vercel (`x-vercel-ip-*`) como fuente primaria en producción; fallback a **ipapi.co** con caché en Postgres de 24 h y `x-forwarded-for` (primera IP) |
| Mapa | **Leaflet** (dependencia aprobada) + tiles **CartoDB Positron**, `dynamic(..., { ssr: false })`, con atribución |
| Multi-pestaña | **BroadcastChannel** (fallback `localStorage`): solo el líder envía latidos; `visible` = alguna pestaña visible |
| Multi-dispositivo | Índice único parcial `UNIQUE (user_id) WHERE ended_at IS NULL`: una sola sesión abierta por persona; dos dispositivos alimentan la misma sesión (sin doble conteo) y al materializar se fusionan intervalos solapados por si apareciera alguno |
| Cierre | `presencia_cerrar()` **antes** de `signOut()` en logout; en `pagehide`, `sendBeacon`/`fetch keepalive` a un route handler **solo si es la última pestaña** del navegador (contador en `localStorage` + `BroadcastChannel`) |
| Materialización | `presencia_diaria` para días cerrados; se recalcula solo el día actual o las fechas afectadas por ediciones de horarios/excepciones/feriados |
| **Fuente única de verdad** | Los cálculos de estados, cortes, almuerzo y % viven **solo en `src/lib/presencia/`** (TypeScript), consumiendo datos crudos de las RPC. SQL solo persiste, valida integridad y guarda los agregados ya calculados. Todo se prueba en `pruebas/presencia` |
| Activación por persona | Presencia se prende para cada persona recién cuando tiene un horario asignado (vigente o futuro). Sin horario no se registra nada, no ve el aviso ni "Mi jornada" (decisión del usuario, 09/12) |
| Aviso de privacidad | Aceptación única por versión (`version = 'v1'`); solo reaparece si cambia el texto. No bloquea el uso del portal. Se muestra en todas las pantallas a quien está activo y no lo aceptó (no con la clave provisoria) |
| IP y ciudad (decisión 08/12) | Se guardan **siempre**, también fuera de horario, y el aviso lo dice con claridad. Solo las coordenadas (punto en el mapa) dependen del horario: la base descarta `lat`/`lng` fuera de horario o inválidas |
| Caché de IP por perfil (08/12) | `presencia_ips` va por `(perfil_id, ip)`: cada perfil lee y guarda solo la suya, ni siendo admin |
| Solo admin escribe (08/12) | `presencia_guardar_diaria` y `presencia_limpiar` las ejecuta solo un admin activo. El gate diario corre solo si entra un admin (`iniciarPresencia` + `after()`); `/mi-jornada` calcula hoy y los días pendientes en memoria, sin persistir |
| Día `en_curso` (08/12) | Hoy, mientras la jornada no terminó, el estado es `en_curso`: `ausente` recién desde entrada + max(15 min, tolerancia de llegada) (como la alerta A1), `llegada_tarde` si llegó tarde; sin `cumplimiento_pct` y fuera del % y los promedios (horas reales y esperadas) del período |
| Días definitivos (08/12) | `presencia_diaria.calculado_en` lo pone la base. Un día cerrado es definitivo solo si se calculó en una fecha (AR) posterior; los faltantes y no definitivos se recalculan dentro de los 90 días, aunque haya posteriores guardados |

## 6. Requisitos

### P0 — Presencia en vivo

- Heartbeat cada 30 s por Server Action → RPC `presencia_latida(p_visible, p_lat, p_lng)`.
- El delta se calcula **solo con `now()` del servidor** (nunca reloj del cliente) y se
  acumula en `active_seconds` (si `visible = true`) o `inactive_seconds`.
- Estados (calculados al leer, en TS): **Conectado** (≤120 s y en horario, aunque tenga el
  portal minimizado o en otra pestaña; decisión del 09/12: sin seguir mouse ni teclado
  no se distingue quien trabaja en otro programa de quien se fue, así que no hay estado
  "Inactivo" en vivo), **Desconectado** (>120 s o sesión cerrada), **Fuera de horario** (conectado pero
  fuera de la ventana con tolerancias), **Ausente hoy** (en horario, sin sesión que
  solape la ventana, no feriado/libre), **Sin horario** (nunca ausente). Quien se conecta sin horario de trabajo ese día (horario sin días, día libre o feriado) figura **Conectado** y sus horas se cuentan igual (decisión del 11/12; sirve para personas sin horario fijo: se les asigna un horario sin días).
- El admin refresca la lista cada 30–60 s; con 5 empleados el listado se precalcula en
  el servidor.

**Criterios de aceptación:**

- [ ] Cerrar la pestaña (o cortar internet) aparece como "Desconectado" en ≤2 min.
- [ ] Con el portal minimizado o en otra pestaña sigue "Conectado". El tiempo sin la
      pestaña a la vista se guarda aparte (`inactive_seconds`) y se ve como columna
      "Inactivo" en Reportes, sin restar horas.
- [ ] Con horario 14–22, a las 9 a. m. **no** figura ausente.
- [ ] Varios dispositivos/pestañas del mismo empleado suman al mismo día, sin doble
      conteo.

### P0 — Sesiones y cortes

- Cada sesión: `user_id`, `started_at`, `ended_at`, `last_heartbeat_at`,
  `last_visible_at`, `active_seconds`, `inactive_seconds`, `ip`, `ciudad`, `provincia`,
  `pais`, `lat`, `lng`, `fuente` (`gps` / `ip` / `ninguna`).
- Corte por hueco >120 s y por cambio de día calendario IANA (no offset fijo).
- El día se corta a las 00:00 de `America/Argentina/Buenos_Aires`; las sesiones que
  cruzan medianoche se parten en dos días en la materialización.

**Criterios de aceptación:**

- [ ] Notebook suspendida 3 h y retomada: la sesión anterior cierra en el último latido
      y empieza otra; no se cuenta el hueco.
- [ ] Sesión que cruza medianoche: cada día queda con sus minutos.
- [ ] Cerrar sesión desde el portal cierra la sesión de presencia al momento (antes de
      invalidar auth).

### P0 — Horarios

- Tablas: `horarios` (nombre, tolerancia llegada/salida, almuerzo inicio/fin,
  `descontar_almuerzo`), `horario_dias` (día ISO 1–7, entrada, salida;
  `salida > entrada`), `horario_asignaciones` (`valid_from` / `valid_to`, una sola
  vigente por persona), `horario_excepciones` (fecha, tipo `trabaja` / `libre` /
  `feriado`, entrada/salida), `feriados` (fecha global).
- **`valid_to` es exclusivo** (`'[)'`) en la base; la UI edita fechas inclusivas
  ("Vigente hasta el 15/12") y la RPC guarda `fecha + 1 día`. Consultas y UI siempre
  consistentes (sin off-by-one).
- Asignación masiva: individuales, selección múltiple con checkbox + buscar por
  nombre/área, **o un área entera**, todas con fecha de efectividad.
- Constraint anti-solapamiento en la base: `EXCLUDE USING gist (user_id WITH =,
  daterange(valid_from, valid_to, '[)') WITH &&)`.
- Si el admin edita un horario/excepción/feriado, se recalculan desde la fecha afectada
  hasta hoy.

**Criterios de aceptación:**

- [ ] Asignar el mismo horario a 5 personas de una, con la fecha que elija el admin,
      les aplica desde esa fecha.
- [ ] Cambiar el horario de Juan el 15/12: antes del 15 se calcula con el viejo,
      después con el nuevo.
- [ ] "Juan el 24/12 trabaja 8–12" no cambia su horario fijo.
- [ ] Feriado o día libre no cuenta como ausencia.
- [ ] Dos asignaciones solapadas del mismo empleado **no se pueden guardar** (falla en
      la base).

### P0 — Cálculo diario y cumplimiento

- `presencia_diaria`: `user_id`, `fecha`, `minutos_total`, `minutos_activo`,
  `minutos_inactivo`, `minutos_esperados`, `primera_vista`, `ultima_vista`, `estado`,
  `cumplimiento_pct`. **Guarda valores ya calculados en TS** (upsert vía
  `presencia_guardar_diaria`); no se recalcula en SQL.
- Materializada para días cerrados; recalculada al pedir para hoy.
- Esperados = suma de las ventanas del día del horario vigente; si `descontar_almuerzo`,
  resta la franja. Reales = minutos conectados **menos el solapamiento real** con la
  franja de almuerzo (solo si está configurado).
- `cumplimiento_pct = round(100 * reales / esperados)` **topeado en 100**; sin
  esperados → `—`.
- Estados del día (prioridad): `feriado` > `libre` > `sin_horario` > `ausente` >
  `llegada_tarde` > `salida_anticipada` > `incompleto` > `a_tiempo`.
  - **`incompleto` explícito:** entró y salió dentro de tolerancia pero
    `minutos_total < minutos_esperados` (por desconexiones durante la jornada).
  - Los flags de tardanza/salida anticipada se derivan al leer (para filtros) desde
    `primera_vista` / `ultima_vista` vs. horario + tolerancias.
- Una asignación con fecha retroactiva no genera ausencias de días anteriores a su carga
  (`horario_asignaciones.creado_en`), salvo que la persona ya tuviera sesiones.
- Tolerancias no reducen los minutos esperados: solo clasifican la llegada/salida.

**Criterios de aceptación:**

- [ ] Reconexiones varias veces en el día suman todas las sesiones.
- [ ] Con almuerzo 12:00–12:30 descontable y una sesión de 8:00–13:00, se descuentan
      30 min; con sesión 8:00–12:10, se descuentan 10 min.
- [ ] Con 10 h reales sobre 8 h esperadas, el % queda en 100 (y las horas reales
      muestran 10 h).
- [ ] Un día feriado o libre muestra su estado y no suma ausencia.

### P0 — Reportes e histórico

- `/presencia/reportes` (admin): promedios por empleado (semana y mes), total de horas,
  esperadas, %, días trabajados, tardanzas y ausentes; filtros por fecha, empleado,
  área y horario; filtros rápidos "tarde hoy", "ausentes hoy", "fuera de horario";
  calendario semanal (quién trabaja cuándo); export **CSV** (punto y coma, BOM UTF-8) y
  **Excel** (SheetJS ya vendorizado, sin dependencias nuevas).
- `/mi-jornada` (empleado): estado actual, horario vigente con historial y excepciones,
  y su histórico 30/90 días **con sus propios indicadores de tardanza e incompleto**.

**Criterios de aceptación:**

- [ ] El promedio semanal y mensual coincide con la suma de `presencia_diaria`.
- [ ] Con sesiones de hace 80 días ya purgadas, el histórico de 90 días sigue completo.
- [ ] El export abre en Excel con las columnas esperadas.

### P0 — Alertas (en vivo, sin cron)

- **A1 "No se conectó":** se dispara a `entrada + max(15 min, tolerancia_llegada)`
  (**nunca sumando ambos**) sin sesión que solape la ventana del día → fila en rojo.
- **A2 "Desconectado en horario":** conectado hoy, dentro de la ventana, y >30 min sin
  latido → rojo.
- Sin alerta de ausencia para quien está "Fuera de horario" o sin horario.
- Se calculan al leer la lista; el frontend refresca cada 30–60 s. **Sin push, sin
  email.**

**Criterios de aceptación:**

- [ ] Los dos casos aparecen solos en `/presencia` sin recargar a mano.
- [ ] Quien está fuera de horario nunca genera A1.

### P0 — Ubicación y mapa

- Al entrar se pide geolocalización (una vez). Concedida → lat/lng con los latidos,
  refrescada cada 5 min solo si está visible y en horario. Negada/falla →
  `fuente = 'ip'` y chip "Ubicación por IP" para el admin.
- **En `presencia_latida` el servidor descarta `p_lat` / `p_lng` si el empleado está
  fuera de horario**, además de que el cliente no los envía.
- IP resuelta en el servidor: headers de Vercel si existen, si no ipapi.co con caché en
  Postgres de 24 h; `x-forwarded-for` toma la primera IP; en local (`127.0.0.1`),
  "Desarrollo local".
- `/presencia` muestra el mapa (Leaflet, `dynamic(..., { ssr: false })`, tiles CartoDB
  Positron, atribución completa) con un pin por conectado: GPS = coordenada exacta,
  IP = centro de la ciudad.

**Criterios de aceptación:**

- [ ] Niega GPS → se conecta igual y el admin ve "Ubicación por IP".
- [ ] En "Fuera de horario" no se piden ni se guardan coordenadas nuevas.
- [ ] El mapa carga sin romper SSR ni la CSP (tras el ajuste de `next.config.ts`).

### P0 — Privacidad y retención

- Aviso al empleado ("El portal registra tus horarios de conexión, tu dirección IP y tu
  ciudad aproximada cada vez que lo usás, también fuera de tu jornada. Si permitís la
  ubicación, durante tu jornada se guarda además el punto en el mapa. Lo ven los
  administradores y vos podés ver lo tuyo") con **aceptación única por versión**
  (`version = 'v1'`), registrado con fecha (`presencia_aceptaciones`). Solo reaparece si
  cambia el texto. No bloquea el uso del portal.
- Sin screenshots, sin grabación, sin tracking de mouse/teclado.
- **Flujo de `presencia_iniciar` (gateado a 1 corrida por día):**
  1. materializar primero cualquier día cerrado pendiente en `presencia_diaria`;
  2. recién después purgar sesiones >90 días, coordenadas >30 días (`lat`/`lng` a
     `null`) y caché de IP >24 h.

**Criterios de aceptación:**

- [ ] Después de 30 días, las sesiones viejas no tienen coordenadas (el admin ve la
      ciudad pero no el punto exacto de días viejos).
- [ ] Después de 90 días, las sesiones se borran pero el histórico diario sigue
      completo.

## 7. Modelo de datos (resumen)

| Tabla | Para qué |
|---|---|
| `presencia_sesiones` | Sesiones de conexión (con corte por hueco >120 s y por día calendario) |
| `presencia_diaria` | Agregado por persona y día, ya calculado en TS (retención indefinida) |
| `presencia_ips` | Caché de IP → ciudad/país (TTL 24 h) |
| `presencia_aceptaciones` | Aceptación del aviso de privacidad por versión |
| `presencia_limpieza` | Control de la purga diaria (1 corrida por día) |
| `horarios` | Configuración del horario (tolerancias, almuerzo) |
| `horario_dias` | Días y ventanas del horario |
| `horario_asignaciones` | Asignación con historial (`valid_from` / `valid_to` exclusivo) |
| `horario_excepciones` | Excepciones por fecha (trabaja / libre / feriado) |
| `feriados` | Feriados globales |

## 8. RPCs

Todas `security definer`, `search_path = ''`, permiso/administrador primero, `revoke`
de `anon`. Los cálculos NO viven acá (son en TS); las RPC devuelven datos crudos o
guardan lo calculado.

- Presencia: `presencia_iniciar`, `presencia_latida`, `presencia_cerrar`,
  `presencia_lista` (admin, datos crudos), `presencia_mi_estado`,
  `presencia_guardar_diaria(filas)`, `presencia_reporte(...)`, `presencia_limpiar`.
- Horarios: `horario_guardar`, `horario_dias_guardar`, `horario_archivar`,
  `horario_asignar(perfiles[] | area_id, horario_id, desde)`,
  `horario_asignacion_anular`, `horario_excepcion_guardar` / `horario_excepcion_borrar`,
  `feriado_guardar` / `feriado_borrar`.

## 9. Seguridad

- RLS en todas las tablas: admin lee todo; el empleado solo lo suyo. Escritura **solo
  por RPC**; `user_id` siempre sale de `auth.uid()`, nunca del cliente.
- Nada de `service_role` en el portal.
- Las coordenadas y la IP son "autorreportadas" (un usuario podría falsear las suyas):
  limitación conocida, documentada.
- Coordenadas exactas solo para admins y solo mientras dure la retención (30 días).

## 10. Infraestructura

- Dependencia nueva (aprobada): `leaflet` + `@types/leaflet` (dev).
- CSP en `next.config.ts`: agregar `img-src` para `basemaps.cartocdn.com`; verificar
  `style-src` con los estilos inline de Leaflet durante la implementación (riesgo
  registrado).
- La ubicación en el servidor lee headers de confianza del proxy; en local,
  "Desarrollo local".

## 11. Criterios de aceptación globales

- [ ] Admin ve en <3 s quién está conectado, dónde y con qué horario.
- [ ] Cerrar pestaña → "Desconectado" en ≤2 min.
- [ ] Al final del día, el total coincide con la suma de sesiones.
- [ ] Asignar horario a 5 empleados a la vez aplica desde la fecha elegida.
- [ ] Horario 14–22 no marca ausente a las 9 a. m.
- [ ] % de cumplimiento solo sobre días con horario; tope 100.
- [ ] Histórico con promedios semanales y mensuales correctos.
- [ ] GPS negado no bloquea; "Fuera de horario" no guarda GPS; alertas en vivo sin cron.

## 12. Métricas de éxito

- **Adopción:** 100 % de los empleados activos con horario asignado antes del arranque;
  el admin abre `/presencia` a diario.
- **Precisión:** las horas del histórico coinciden con una verificación manual en
  ≥95 % de los días muestreados.
- **Operatividad:** una ausencia se detecta en <15 min sin revisión manual; cero
  reclamos de privacidad después del aviso.

## 13. Preguntas abiertas — cerradas

1. **`btree_gist` en PGlite:** verificar en Fase 2; si no está disponible, alternativa
   con trigger `BEFORE INSERT/UPDATE` + `pg_advisory_xact_lock` por `user_id`.
2. **Retención de `presencia_diaria`:** indefinida (agregados sin PII ni coordenadas,
   pesan mínimo).
3. **Aviso de privacidad:** aceptación única por versión (`version = 'v1'`); solo
   reaparece si cambia el texto.
4. **Ubicación por IP:** headers de Vercel (`x-vercel-ip-*`) como fuente primaria en
   producción; `ipapi.co` (caché 24 h en Postgres) solo como fallback.
5. **`/mi-jornada`:** el empleado ve también sus propios indicadores de tardanza e
   incompleto.

## 14. Fases (una tarea por vez, rama `feat/presencia`)

1. **Migración 1:** `presencia_sesiones` + RPC de latida/cierre/inicio + RLS + casos en
   `pruebas/permisos`.
2. **Migración 2:** horarios, asignaciones con historial, excepciones y feriados +
   `EXCLUDE` + RPC.
3. **Lógica pura** (`src/lib/presencia/`): estados, cortes, almuerzo, % → suite
   `pruebas/presencia`.
4. **Frontend de heartbeat** (BroadcastChannel, `pagehide`, logout, GPS opcional) +
   aviso de privacidad.
5. **`/admin/horarios`** (CRUD, asignación múltiple y por área, excepciones, feriados).
6. **`presencia_diaria` + reportes + export.**
7. **`/presencia`** (lista en vivo + alertas) **+ `/mi-jornada`.**
8. **Ubicación IP/GPS + mapa Leaflet + ajuste de CSP.**
