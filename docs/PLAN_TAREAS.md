# Plan: Tareas v1

Estado: **fases 0 a 4 hechas en la rama `tareas` (25/11/2026), sin publicar.** Detalle y evidencia en `docs/ESTADO_TAREAS.md`. Publicado en producción el 25/11/2026 con el OK de Agustín (migración + `main` en `515ce45`). Rama subida a GitHub el 25/11/2026 (`ea63d63`, confirmado).

Origen: reunión del 24/11/2026 (Eduardo, Azul, Baltazar, Diego y Agustín): la bandeja de tareas es la prioridad 1 del portal. Hoy los comunicados (Novedades) les llegan a todos y no sirven para darle una tarea a una persona.

## Decisiones (no cambiar sin hablarlo con Agustín)

- Solo los **admins** crean tareas.
- Cada tarea tiene **fecha y hora límite** (hora Argentina).
- El **empleado** cierra su tarea (la marca completada).
- Entra el estado **bloqueada con motivo obligatorio**, para no culpar a quien se trabó por otro.
- El vencimiento les avisa a **todos los admins**.
- **"Vencida" no se guarda: se calcula** (abierta y con la fecha límite pasada). Sin cron ni procesos programados.
- Todo dentro del portal: nada de mails, WhatsApp, push, Edge Functions nuevas ni IA.
- Fuera de la v1 (van en la v2): delegación con historial, tareas recurrentes por puesto, tablero para Eduardo y Azul, resumen diario (~17:30), "marcar aviso como visto" por admin.

## Contexto del código

- Novedades: `supabase/migrations/20261117200000_novedades.sql`, `src/lib/novedades*`, `src/components/novedades/`. Un comunicado les llega a TODOS. No se modifica para esto.
- Tarjeta "Notificaciones del día": `src/components/novedades/recuadro-hoy.tsx`, con datos de `getDatosHoy` en `src/lib/novedades.ts` y el contador de la campana en `ContadorDia`.
- Menú: solo desde `src/lib/marco/secciones.ts`.
- Permisos de las políticas: `private.es_admin()` y `private.es_activo()`.
- "Hoy" y las horas, siempre en hora Argentina (`private.hoy_ar()` en la base, `src/lib/novedades/fechas.ts` en el código).

## Qué tiene que hacer (requisitos)

1. **Crear (solo admins).** Campos: título (obligatorio, máx. 120), descripción opcional (máx. 1000), una o varias personas asignadas y **fecha y hora límite** obligatoria (hora Argentina, en el futuro). Si se elige a varias personas, se crea **una tarea independiente por persona**.
2. **Visibilidad.** Cada empleado ve solo sus tareas (RLS). Los admins ven todas.
3. **Estados guardados:** `pendiente`, `bloqueada`, `completada` y `anulada` (solo un admin, con motivo obligatorio; no cuenta en las estadísticas). El empleado puede:
   - pasar su tarea de pendiente a bloqueada, con **motivo obligatorio** (máx. 500);
   - pasarla de bloqueada a pendiente;
   - marcarla **completada**. Se guarda la hora exacta. No se reabre en la v1.
4. **"Vencida" se calcula:** está vencida si no está completada ni anulada y ya pasó la fecha límite. Una bloqueada también puede vencer: el reloj sigue corriendo, pero el motivo del bloqueo se muestra al lado.
5. **Notificaciones** (en la tarjeta "Notificaciones del día" y en el contador de la campana; todo dentro del portal, se calcula al abrir la pantalla):
   - Empleado:
     - **Por vencer** (ámbar, `.aviso-atencion`): sus tareas abiertas que vencen en las próximas 24 h, con cuánto falta ("vence en 3 h").
     - **Vencidas** (rojo, `.aviso-error`): sus tareas abiertas con la fecha límite pasada, con cuánto llevan vencidas.
   - **Todos los admins:**
     - **Vencida** (rojo): cada tarea abierta y vencida de cualquier persona ("Tarea vencida: <título> · <persona> · hace 3 h"), mientras siga abierta.
     - **Completada tarde** (ámbar): cada tarea completada después de su fecha límite, durante las 24 h siguientes a completarse ("<persona> completó <título> con 2 h de retraso"). Así el admin se entera aunque no haya entrado mientras estaba vencida.
   - Siempre queda registrado en el historial.
6. **Historial** (`tarea_eventos`, solo se agregan filas, nunca se editan ni se borran): creada, bloqueada (con motivo), desbloqueada, completada, plazo cambiado (de → a) y anulada (con motivo), con quién y cuándo. El admin puede **cambiar la fecha límite**. Queda en el historial y el retraso se calcula contra la fecha vigente.
7. **Pantallas:**
   - "Mis tareas", en el grupo "Lo mío" del menú: abiertas ordenadas por fecha límite (vencidas primero, en rojo; por vencer, en ámbar) y completadas debajo.
   - "Tareas", en "Administración": crear, lista con filtros (persona, estado, vencidas) y **registro por usuario**, con asignadas, completadas a tiempo, completadas tarde **con el retraso de cada una**, vencidas abiertas con cuánto llevan, bloqueadas y anuladas. Retraso legible: "45 min", "3 h 20 min", "2 días 4 h".
   - Detalle de la tarea con su historial.
8. **Privacidad:** aviso fijo en el formulario y en el campo de motivo: "No escribas datos de afiliados ni de salud: usá solo números de trámite". Los textos visibles van en `src/lib/tareas/textos.ts`.

## Cómo construirlo (convenciones del repo)

- Migración nueva en `supabase/migrations/` (no editar las viejas): tablas `tareas` y `tarea_eventos` con RLS, políticas explícitas y `revoke all ... from anon`. Funciones auxiliares en `private`.
- Los cambios de estado van por RPC (por ejemplo `crear_tareas` y `cambiar_estado_tarea`) que validan quién puede hacer qué y escriben el evento. El empleado no hace `update` directo sobre la tabla. Las RPC nuevas se suman a la lista de "RPC públicas" de `CLAUDE.md`.
- Toda página y Server Action arranca con `exigirUsuarioHabilitado()` o `exigirAdmin()`.
- Pantallas según `DESIGN.md` y `CLAUDE.md` (`.panel`, `.tabla-contenedor`, `.aviso-error` / `.aviso-atencion`, `<h2 className="titulo">`). Formularios con `onSubmit` + `startTransition`.
- Pruebas:
  - Extender `pruebas/permisos` (PGlite): un empleado no ve ni toca tareas ajenas, no crea tareas, no completa la tarea de otro y no bloquea sin motivo.
  - Crear `pruebas/tareas` para las funciones puras: vencida o no, por vencer (24 h), completada tarde visible 24 h, cálculo y formato del retraso y borde de medianoche en hora Argentina.
  - Datos siempre inventados.

## Fases

- [x] **Fase 0, y parar:**
  - `git status` y `git pull` en `main`; avisar si no coincide con GitHub.
  - Crear la rama `tareas`.
  - Completar abajo "Diseño técnico" (modelo de datos, RPC, políticas, pantallas y casillas de prueba).
  - **Esperar el OK de Agustín.**
- [x] Fase 1: migración + pruebas de permisos. Se aplica **solo en la base de pruebas** (`portal-pruebas`). Si está pausada, parar y pedirle a Agustín que la reactive.
- [x] Fase 2: pantallas del empleado y del admin.
- [x] Fase 3: notificaciones y contador.
- [x] Fase 4: prueba con Playwright contra `npm run dev` y los usuarios de `CLAUDE.local.md`:
  - el admin crea una tarea con plazo de pocos minutos para `emp.uno` y otra para `emp.dos`;
  - `emp.uno` la ve "por vencer", la bloquea, la desbloquea y la completa tarde;
  - verificar el rojo, el aviso de vencida y el de completada tarde al admin y el retraso en el registro.
- [x] Un commit en `tareas` al cerrar cada fase.

## Prohibido (parar y preguntarle a Agustín antes)

- Tocar la base de **producción** (`dsykufdkblyhpmjgumxc`), Vercel o `main`. Nada de merge ni push a `main`.
- Agregar dependencias, borrar archivos, editar migraciones ya aplicadas o cambiar Novedades más allá de sumar las tareas a la tarjeta del día y al contador.
- Cualquier cosa de la v2.
- Si una prueba falla 3 veces seguidas por la misma causa, parar y contar qué se intentó.

## Al terminar

1. `npm run lint`, `npx tsc --noEmit`, `npm run build` y las pruebas, sin errores (pegar el resultado).
2. Dejar escritos y al día:
   - `docs/ESTADO_TAREAS.md`: qué quedó hecho, qué se probó y qué falta probar, con evidencia;
   - `docs/PUBLICAR_TAREAS.md`: pasos para producción y consultas de control después de aplicar la migración;
   - la sección de Tareas en `README.md` y las reglas de Tareas en `CLAUDE.md`;
   - las casillas de este plan, tildadas.
3. Commit final en `tareas`. Desde esta PC no hay credenciales de GitHub: **no hacer el push**. Darle a Agustín el comando exacto (`git push -u origin tareas`) y no dar el trabajo por terminado hasta que confirme que subió.
4. Resumen final: archivos cambiados, qué se probó y con qué resultado, y qué queda sin verificar.

## Diseño técnico

Escrito por Claude Code en la Fase 0 (24/11/2026). **Aprobado por Agustín el 24/11/2026**, con
las dudas del final resueltas así: D1 se usan los colores de `DESIGN.md` (el rosa de
`.aviso-atencion`, sin ámbar nuevo); D2 a D5, como se propusieron.

### 1. Modelo de datos (migración `supabase/migrations/20261124120000_tareas.sql`)

La migración solo **agrega** cosas (dos tablas, funciones y políticas): no toca tablas ni
funciones que ya existen, así que el código publicado sigue andando con la base nueva.

**`public.tareas`** (una fila = una tarea de UNA persona)

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `bigint` identity | clave |
| `titulo` | `text not null` | 3 a 120 caracteres, una sola línea (sin `\r\n`), sin espacios en los bordes |
| `descripcion` | `text` | opcional, hasta 1000 |
| `asignado_id` | `uuid not null` → `perfiles` **on delete restrict** | a quién le toca |
| `estado` | `text not null default 'pendiente'` | `pendiente` / `bloqueada` / `completada` / `anulada` |
| `vence_en` | `timestamptz not null` | fecha y hora límite **vigente** (si el admin la cambia, se pisa acá y lo viejo queda en el historial) |
| `motivo_bloqueo` | `text` | hasta 500; **lleno si y solo si** `estado = 'bloqueada'` |
| `completada_en` | `timestamptz` | lleno si y solo si `estado = 'completada'` |
| `motivo_anulacion` | `text` | hasta 500; lleno si y solo si `estado = 'anulada'` |
| `creado_por` | `uuid` → `perfiles` on delete restrict | el admin que la creó |
| `creado_por_nombre` | `text` | "foto" del nombre del admin (el empleado no puede leer el perfil de otro) |
| `creado_en`, `actualizado_en` | `timestamptz not null default now()` | |

- Los `check` de la tabla atan estado y columnas (por ejemplo, una `completada` siempre tiene
  `completada_en`): así ni un error de código puede dejar una tarea "a medias".
- "Vencida" **no** es columna: se calcula (ver punto 5).
- Índices: `(asignado_id, estado, vence_en)` para "Mis tareas" y la tarjeta del día,
  `(estado, vence_en)` para los avisos de los admins, `(completada_en)` para "completada tarde",
  y `(creado_por)` para la clave foránea.
- **On delete restrict** (igual que recibos): no se puede borrar a un usuario que tiene tareas o
  aparece en el historial; se lo desactiva. Así el historial nunca pierde filas (ver D3).

**`public.tarea_eventos`** (historial: solo se agregan filas)

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `bigint` identity | |
| `tarea_id` | `bigint not null` → `tareas` on delete restrict | |
| `tipo` | `text not null` | `creada` / `bloqueada` / `desbloqueada` / `completada` / `plazo_cambiado` / `anulada` |
| `motivo` | `text` | obligatorio en `bloqueada` y `anulada` (hasta 500) |
| `vence_antes`, `vence_despues` | `timestamptz` | obligatorios en `plazo_cambiado` ("de → a") |
| `autor_id` | `uuid` → `perfiles` on delete restrict | quién |
| `autor_nombre` | `text` | foto del nombre |
| `creado_en` | `timestamptz not null default now()` | cuándo |

- Un disparador `private.tarea_evento_inmutable()` frena **todo** `update` y `delete` sobre
  `tarea_eventos` (también desde el panel). Además, nadie con sesión tiene permiso de escribir.
- Índice `(tarea_id, creado_en)` y `(autor_id)`.

### 2. Funciones auxiliares (esquema `private`)

- `private.es_mi_tarea(p_tarea_id bigint) returns boolean` — security definer; la usa la política
  de `tarea_eventos`. `grant execute` a `authenticated` (como `es_mi_consulta`).
- `private.limpiar_texto(text)` — **ya existe** (consultas): se reutiliza, no se crea otra.
- `private.anotar_evento_tarea(...)` — inserta la fila del historial con la foto del autor. Solo la
  llaman las RPC (sin `grant` a nadie).
- `private.tarea_evento_inmutable()` — la del disparador (sin `grant` a nadie).
- Las horas: la RPC recibe la hora **tal como la elige el admin en el formulario** (`timestamp`
  sin zona, "2026-11-25 17:30") y la base la pasa a instante real con
  `p_vence at time zone 'America/Argentina/Buenos_Aires'`. Así la conversión vive en un solo lugar
  y no depende del huso de Vercel.

### 3. Permisos (RLS)

```
tareas:          revoke all from anon, authenticated; grant select to authenticated
tarea_eventos:   revoke all from anon, authenticated; grant select to authenticated
```

- `tareas: la propia (activo) o admin` — `for select using ((asignado_id = auth.uid() and es_activo()) or es_admin())`.
- `tarea_eventos: los de mis tareas (activo) o admin` — `for select using (es_admin() or (es_activo() and private.es_mi_tarea(tarea_id)))`.
- **Sin** políticas ni permisos de `insert`/`update`/`delete`: todo cambio entra por las RPC
  (security definer), que validan y escriben el evento en la misma transacción.

### 4. RPC (se suman a la lista de "RPC públicas" de `CLAUDE.md`)

Todas: `security definer`, `set search_path = ''`, `revoke ... from public, anon`,
`grant ... to authenticated`. Errores con código fijo (`raise exception 'codigo'`) que el código
traduce con `ERRORES_TAREAS` de `textos.ts` (mismo patrón que consultas).

1. **`crear_tareas(p_titulo text, p_descripcion text, p_asignados uuid[], p_vence timestamp) returns setof bigint`**
   - Solo admin activo (`no_autorizado`).
   - Limpia y valida título (`titulo_invalido`), descripción (`descripcion_larga`).
   - `p_asignados`: de 1 a 50, sin repetidos, todos perfiles **activos** (`asignados_invalidos`).
   - `p_vence` pasado a hora Argentina tiene que ser **posterior a `now()`** (`plazo_pasado`).
   - Crea **una tarea por persona** y un evento `creada` por cada una. Todo o nada.
2. **`cambiar_estado_tarea(p_tarea_id bigint, p_estado text, p_motivo text default null) returns void`**
   - Bloquea la fila (`for update`) para que dos clics juntos no se pisen.
   - Si no existe o quien llama no es el asignado ni admin: `tarea_no_encontrada` (no revela qué
     números existen).
   - Pasos permitidos:

     | De → a | Quién | Motivo |
     |---|---|---|
     | `pendiente` → `bloqueada` | el asignado | obligatorio (1 a 500) |
     | `bloqueada` → `pendiente` | el asignado | — (se borra `motivo_bloqueo`; queda en el historial) |
     | `pendiente` o `bloqueada` → `completada` | el asignado | — (guarda `completada_en = now()`) |
     | `pendiente` o `bloqueada` → `anulada` | un admin | obligatorio (1 a 500) |

   - Cualquier otro paso: `transicion_invalida` (no se reabre una completada ni una anulada).
     Motivo vacío: `motivo_obligatorio`; largo: `motivo_largo`.
   - Escribe el evento que corresponde (`bloqueada`, `desbloqueada`, `completada`, `anulada`).
3. **`cambiar_plazo_tarea(p_tarea_id bigint, p_vence timestamp) returns void`**
   - Solo admin. Solo tareas abiertas (`pendiente`/`bloqueada`; si no, `transicion_invalida`).
   - Nueva fecha en el futuro (`plazo_pasado`) y distinta de la actual (`plazo_igual`).
   - Evento `plazo_cambiado` con `vence_antes` → `vence_despues`.

El navegador nunca hace `update` sobre `tareas`: no tiene permiso.

### 5. Cálculos (funciones puras, `src/lib/tareas/tiempo.ts`, probadas en `pruebas/tareas`)

Todas reciben `ahora: Date` como parámetro (así se prueban con horas fijas):

- `estaAbierta(t)` = `pendiente` o `bloqueada`.
- `estaVencida(t, ahora)` = abierta **y** `ahora > vence_en` (a la hora exacta todavía no venció).
- `estaPorVencer(t, ahora)` = abierta, no vencida, y `vence_en − ahora ≤ 24 h`.
- `retraso(t)` = `completada_en − vence_en` (contra la fecha **vigente**); `completadaTarde` si es > 0.
- `completadaTardeVisible(t, ahora)` = completada tarde y `ahora − completada_en < 24 h`.
- `formatoDuracion(ms)`: menos de 1 h → "45 min" (mínimo "1 min"); menos de 24 h → "3 h 20 min"
  ("3 h" si los minutos dan 0); desde 24 h → "2 días 4 h" ("1 día", sin "0 h"). Siempre redondea
  hacia abajo al minuto.
- `fechaHoraAR(iso)` → "25/11 17:30" y `ahoraParaInput(ahora)` → "2026-11-24T23:40" (para el
  `min` del campo `datetime-local`), ambas con `timeZone: ZONA` de `novedades/fechas.ts`.
- `registroPorPersona(tareas, ahora)` (`src/lib/tareas/registro.ts`): por persona, asignadas (sin
  anuladas), completadas a tiempo, completadas tarde con el retraso de cada una, vencidas abiertas
  con cuánto llevan, bloqueadas y anuladas. Las anuladas no entran en los demás números.
- `ordenarMisTareas(tareas, ahora)`: abiertas por `vence_en` ascendente (las vencidas quedan
  primero solas, porque su fecha es la más vieja), completadas y anuladas debajo, las más nuevas
  arriba.

### 6. Archivos del código

| Archivo | Qué tiene |
|---|---|
| `src/lib/tareas/textos.ts` | todos los textos visibles, el aviso de privacidad y `ERRORES_TAREAS` |
| `src/lib/tareas/tiempo.ts`, `registro.ts`, `validar.ts` | funciones puras (sin `server-only`) |
| `src/lib/tareas.ts` | lecturas con la sesión (`server-only`): mis tareas, todas (admin, con filtros), detalle con historial y los datos para la tarjeta del día |
| `src/app/(portal)/tareas/page.tsx` | "Mis tareas" |
| `src/app/(portal)/tareas/[id]/page.tsx` | detalle propio: historial + bloquear / desbloquear / completar |
| `src/app/(portal)/tareas/acciones.ts` | Server Actions del empleado (`exigirUsuarioHabilitado()`) |
| `src/app/(portal)/admin/tareas/page.tsx` | lista con filtros por URL (`?persona=…&estado=…`; `estado=vencida` es un filtro calculado) |
| `src/app/(portal)/admin/tareas/nueva/page.tsx` | formulario de creación |
| `src/app/(portal)/admin/tareas/registro/page.tsx` | registro por usuario |
| `src/app/(portal)/admin/tareas/[id]/page.tsx` | detalle de cualquier tarea: historial + anular + cambiar plazo |
| `src/app/(portal)/admin/tareas/acciones.ts` | Server Actions del admin (`exigirAdmin()`) |
| `src/components/tareas/*.tsx` | formulario de creación, botones de estado con motivo, historial, filas, chip de estado |
| `src/lib/marco/secciones.ts` | `/tareas` "Mis tareas" en **Lo mío** (`condicion: "activo"`) y `/admin/tareas` "Tareas" en **Administración** (`condicion: "esAdmin"`) |
| `src/components/marco/icono.tsx` | un ícono nuevo `tarea` (portapapeles con tilde), del mismo trazo que los demás |
| `src/app/globals.css` | `.noti-tarea-error` / `.noti-tarea-atencion` para las filas de la tarjeta, con los mismos tokens que `.aviso-error` / `.aviso-atencion` |

Formularios: campos controlados, `onSubmit` + `startTransition` (no `<form action>`). Validación
en el navegador con `validar.ts` para avisar rápido; la que manda es la de la base.

### 7. Pantallas (según `DESIGN.md`)

- **Mis tareas** (`/tareas`): `<h2 className="titulo">`; lista en `.panel`. Cada fila: título, "vence
  25/11 17:30" y un chip: **Vencida hace 3 h** (rojo, tono `aviso-error`), **Vence en 5 h** (tono
  `aviso-atencion`), **Bloqueada** con el motivo al lado, **Completada** (verde) o **Anulada**
  (neutro). Abajo, "Completadas". Sin tareas: mensaje vacío amable.
- **Detalle** (`/tareas/[id]`): datos, botones según el estado ("Estoy trabado" pide el motivo con el
  aviso de privacidad; "Ya puedo seguir"; "Marcar completada" con confirmación porque no se
  reabre) e historial en línea de tiempo.
- **Tareas (admin)** (`/admin/tareas`): botón "Nueva tarea", filtros (persona, estado incluido
  "vencidas") y tabla en `.tabla-contenedor` dentro de `.pantalla-ancha`. Enlace a "Registro por
  persona".
- **Nueva tarea**: título, descripción, personas (casillas con los activos), fecha y hora
  (`datetime-local` con `min` = ahora en Argentina) y el aviso fijo "No escribas datos de afiliados
  ni de salud: usá solo números de trámite". Al guardar, vuelve a la lista con "Se crearon N tareas".
- **Registro por persona**: una tabla por persona (o filas expandibles) con los números del punto 5 y
  el detalle de cada completada tarde ("2 h 10 min") y cada vencida abierta ("hace 1 día 3 h").
- **Detalle (admin)**: lo mismo que el del empleado, sin sus botones, más "Cambiar plazo" y "Anular"
  (motivo obligatorio + aviso de privacidad).

### 8. Notificaciones (tarjeta del día y campana)

- `getDatosHoy` (en `src/lib/novedades.ts`) suma **un** pedido más en su `Promise.all`:
  `seguro(avisosDeTareas(usuario, new Date()), vacío, "tareas")`. `avisosDeTareas` vive en
  `src/lib/tareas.ts` y devuelve `{ porVencer, vencidas, vencidasAdmin, tardeAdmin }`.
  `getDatosHoy` hoy recibe el `usuario.id`; pasa a necesitar también `esAdmin` (cambio chico en la
  firma interna de `datosHoyDe`, el `cache` sigue igual).
- `cantidadHoy` suma **una notificación por tarea** de esas cuatro listas.
- `RecuadroHoyVista`: un tipo nuevo `tarea` con sus filas, antes que los comunicados (lo más urgente
  arriba): vencidas en rojo, por vencer y completadas tarde en el tono de atención. Cada fila lleva a
  su detalle (`/tareas/<id>` o `/admin/tareas/<id>`).
- Empleado: sus tareas abiertas con `vence_en ≤ ahora + 24 h` (un solo pedido) → por vencer / vencidas.
- Admin, además: abiertas de **todos** con `vence_en < ahora`, y completadas con `completada_en ≥
  ahora − 24 h` (el "más tarde que su plazo" se filtra en el código: la API no compara dos columnas).
- **Sin duplicados:** a un admin, una tarea propia vencida le aparece una sola vez (en la lista de
  admin, con su nombre).
- Si el pedido falla, la tarjeta muestra el aviso de "no se pudo" de siempre y el resto sigue.
- Fuera de eso, Novedades no se toca.

### 9. Casillas de prueba

**`pruebas/permisos` (PGlite), sección nueva "Tareas"** — se agregan dos usuarios inventados
(`ana`, `beto`) al juego existente:

- [x] las dos tablas tienen RLS y `anon` no lee nada
- [x] el admin crea 2 tareas de una vez (ana y beto) y quedan 2 filas + 2 eventos `creada`
- [x] un empleado NO puede llamar a `crear_tareas` (`no_autorizado`)
- [x] no se crea con plazo pasado, título vacío o de 121 caracteres, descripción de 1001, sin personas, con una persona repetida o inactiva
- [x] ana ve solo su tarea; beto solo la suya; el admin, las dos
- [x] ana NO ve los eventos de la tarea de beto
- [x] ana NO puede hacer `insert` / `update` / `delete` directo sobre `tareas` ni `tarea_eventos`
- [x] ana NO bloquea sin motivo ni con motivo de 501
- [x] ana bloquea con motivo → evento `bloqueada` con el motivo; desbloquea → `motivo_bloqueo` vacío y evento `desbloqueada`
- [x] ana NO bloquea, completa ni anula la tarea de beto (`tarea_no_encontrada`)
- [x] ana NO anula su propia tarea; el admin NO la completa por ella
- [x] ana completa → `completada_en` lleno; después no la puede bloquear ni reabrir (`transicion_invalida`)
- [x] el admin anula sin motivo → error; con motivo → `anulada` + evento
- [x] el admin cambia el plazo → evento `plazo_cambiado` con de → a; un empleado no puede
- [x] no se cambia el plazo de una completada o anulada, ni a una fecha pasada o igual
- [x] nadie (ni el superusuario) puede editar ni borrar un evento
- [x] un usuario inactivo no ve sus tareas ni puede cambiarlas
- [x] no se puede borrar un perfil que tiene tareas
- [x] la hora "2026-11-25 00:30" de Argentina queda guardada como 03:30 UTC
- [x] nadie con sesión puede ejecutar las funciones de `private` que no le corresponden

**`pruebas/tareas` (funciones puras, nuevo, con su `LEEME.md`)**:

- [x] vencida: 1 min antes no, a la hora exacta no, 1 min después sí; completada y anulada nunca
- [x] bloqueada vencida sigue contando como vencida
- [x] por vencer: a 24 h exactas sí, a 24 h 1 min no; ya vencida no es "por vencer"
- [x] completada tarde: visible a las 23 h 59 min de completarse, no a las 24 h; completada a tiempo nunca
- [x] retraso contra la fecha vigente (si el admin la movió, cuenta la nueva)
- [x] formato: 30 s → "1 min", 45 min, 60 min → "1 h", 3 h 20 min, 24 h → "1 día", 2 días 4 h, 2 días 0 h → "2 días"
- [x] medianoche: 2026-11-25T02:30Z se muestra "24/11 23:30" y 03:00Z "25/11 00:00"; `ahoraParaInput` cerca de las 00:00
- [x] registro: anuladas fuera de las estadísticas; a tiempo vs tarde; vencidas abiertas con cuánto llevan
- [x] orden de "Mis tareas"
- [x] validaciones del formulario con los mismos límites que la base
- [x] todos los textos de `ERRORES_TAREAS` existen para cada código de la base

**Fase 4 (Playwright contra `npm run dev`)**: los pasos del plan, más: un empleado que entra a
`/admin/tareas` vuelve al inicio, y `emp.uno` abriendo `/tareas/<id de emp.dos>` da 404.

### 10. Dudas para Agustín (antes de escribir código)

- **D1. "Ámbar" (resuelta: colores de `DESIGN.md`).** En este portal `.aviso-atencion` es **rosa** (no hay ámbar en `DESIGN.md`).
  Propuesta: usar el rosa de atención tal cual (sin color nuevo). Si querés ámbar de verdad, hay que
  sumar un token a `DESIGN.md` y `.impeccable/design.json`.
- **D2. Completar una bloqueada.** Propuesta: el empleado puede marcar completada una tarea
  bloqueada sin desbloquearla antes (si se destrabó y la terminó, que no tenga que dar dos pasos).
- **D3. Borrar usuarios.** Con "on delete restrict", a quien tenga tareas no se lo puede borrar,
  solo desactivar (igual que con recibos). Es lo que garantiza que el historial nunca pierda filas.
- **D4. Cambiar el plazo.** Propuesta: solo de tareas abiertas y siempre a una fecha futura (cambiar
  el plazo de una ya completada cambiaría su retraso "después del partido").
- **D5. Título mínimo de 3 caracteres** (como los comunicados). El plan dice "obligatorio".
