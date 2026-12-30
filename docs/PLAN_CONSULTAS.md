# Plan: de "Reportar un problema" a consultas tipo chat (tickets)

Plan para Claude Code. Carpeta del proyecto: `C:\PROYECTOS\portal-usuarios. 3zip\portal-usuarios`.
Escrito el 17/11/2026 leyendo el código de la rama `recibos` (commit `41b72e1`) y `main` (`48f9e47`).

## 0. Cómo trabajar (leer antes de tocar nada)

- Soy Agustín, estudiante de Sistemas, nivel básico/medio. **Explicame el porqué de cada decisión** y los términos que no sean obvios, en español rioplatense y corto.
- Leé `CLAUDE.md` y respetá todas sus reglas. Si algo de este plan las contradice, gana `CLAUDE.md` y me avisás.
- Trabajá **por fases** (sección 8). Al final de cada fase frená, contame qué hiciste y qué probaste, y esperá mi OK.
- **Empezá por la Fase 0** (explorar y reportar). Si algo de este plan no coincide con el código, gana el código y me avisás.
- Separá siempre lo que **verificaste** de lo que **suponés**.

### Reglas duras: esto NO va a producción todavía

1. Antes de empezar: `git status` y `git fetch`. Avisame si hay cambios sin commit o si `main` local no coincide con `origin/main`.
2. Trabajá en una rama nueva, `consultas`, **creada desde `main`** (no desde `recibos`: recibos espera la aprobación de los superiores y tienen que poder publicarse por separado).
3. **No publiques nada** en Vercel (ni vista previa ni producción).
4. **No apliques migraciones a Supabase** (ni CLI, ni MCP, ni panel). El único Supabase es el de producción (`dsykufdkblyhpmjgumxc`). Se prueba con PGlite.
5. No hagas `git push` sin preguntarme. Commits locales sí, uno por fase.
6. No instales dependencias nuevas sin decirme cuál y para qué. Este plan no necesita ninguna.
7. Datos de prueba siempre inventados. Nunca datos de afiliados ni de sueldos.

## 1. Qué se construye

Hoy "Reportar un problema" manda un mensaje de ida: el admin solo cambia el estado y el empleado nunca ve una respuesta. Lo pasamos a **consultas tipo chat**:

- El empleado abre una consulta (como hoy, desde el inicio) y queda una **conversación**: él escribe, un admin responde, y así.
- El empleado ve **"Mis consultas"**: sus consultas, el estado y si tiene respuestas sin leer.
- Los admins ven todas las consultas, con un filtro **"Esperan respuesta"**, responden en el chat y cambian el estado.

Nombre en pantalla: **"Consultas"** (para el empleado suena más natural que "tickets"). Dejá los textos visibles en constantes para poder cambiarlos fácil.

### Fuera de alcance (no lo hagas aunque parezca fácil)

- Adjuntos o capturas de pantalla (pueden traer datos de afiliados; se piensa aparte).
- Avisos por mail, WhatsApp, Telegram o notificaciones del navegador.
- Tiempo real con Supabase Realtime (ver 5.4: alcanza con refrescar).
- Notas internas solo para admins, asignar una consulta a un admin, categorías, SLA.
- Editar o borrar mensajes (nadie puede: es el registro).
- Markdown, HTML o links automáticos en los mensajes: texto plano.

## 2. Cómo está hoy (verificado el 17/11, confirmalo en Fase 0)

- Tabla `public.reportes` (migraciones `20261111170000_portal_inicial.sql` y `20261111180000_reportes_admin.sql`):
  `id`, `perfil_id` (default `auth.uid()`, FK a perfiles con `on delete set null`), `herramienta_id`, `mensaje`, `estado` (`abierto` | `en_curso` | `resuelto`), `creado_en`, y la "foto" del autor `autor_usuario`, `autor_nombre`, `autor_areas`, más `actualizado_en`, `actualizado_por`.
- Triggers en `private`: `completar_reporte` (llena la foto del autor al crear) y `marcar_reporte_actualizado` (anota quién y cuándo cambió el estado).
- Permisos por columna: `authenticated` solo inserta `mensaje, herramienta_id` y solo actualiza `estado`. RLS: insertar a nombre propio si está activo; leer los propios o admin; solo admin actualiza.
- Código: `src/lib/reportes.ts` (tipos, `getReportes`, `contarAbiertos`, `formatearFecha`, que también usa capacitaciones), `src/app/(portal)/acciones.ts` (`enviarReporte`, valida 5 a 2000 caracteres), `src/components/form-reporte.tsx` (en el inicio), `src/app/(portal)/admin/reportes/` (página y `cambiarEstadoReporte`), `src/components/lista-reportes.tsx`, y el número de abiertos en `barra-superior.tsx` vía `layout.tsx`.

**Decisión: no se renombra la tabla `reportes`.** Cada fila de `reportes` pasa a ser la cabecera de una consulta. Renombrar obliga a tocar migraciones, tipos y pruebas sin ganar nada. En pantalla se llama "Consultas".

## 3. Modelo de datos (una migración nueva)

Archivo: `supabase/migrations/20261117150000_consultas.sql` (posterior a la de recibos, `20261117120000`, para que el orden sirva cuando se junten las dos ramas).

### 3.1 Tabla nueva `public.reporte_mensajes`

| Columna | Tipo | Notas |
| --- | --- | --- |
| `id` | bigint identity PK | |
| `reporte_id` | bigint not null | FK a `reportes(id)` `on delete cascade` |
| `autor_id` | uuid | FK a `perfiles(id)` `on delete set null` (si se borra el usuario, el mensaje queda) |
| `autor_usuario`, `autor_nombre` | text | Foto del autor al escribir (como en reportes y capacitaciones) |
| `de_admin` | boolean not null | Si quien escribió era admin **y no es el dueño** de la consulta. Así se dibuja la burbuja de cada lado |
| `texto` | text not null | `check (char_length(btrim(texto)) between 1 and 2000)` |
| `creado_en` | timestamptz not null default now() | |

Índice `(reporte_id, creado_en)`. RLS activo, `revoke all ... from anon`, y a `authenticated` **solo `select`** (nada de insert, update ni delete directo: todo entra por las funciones de 3.3).

Política de lectura: el dueño de la consulta (`reportes.perfil_id = auth.uid()`) o un admin, y el usuario tiene que estar activo. Usá una función auxiliar en `private` si hace falta, como las existentes.

### 3.2 Columnas nuevas en `public.reportes`

- `ultimo_mensaje_en timestamptz` y `ultimo_mensaje_de text check (in ('empleado','admin'))`: para ordenar y para saber qué espera respuesta sin contar mensajes.
- `visto_por_autor_en timestamptz`: hasta cuándo leyó el dueño. Sirve para "respuesta sin leer" (`ultimo_mensaje_de = 'admin' and ultimo_mensaje_en > coalesce(visto_por_autor_en, '-infinity')`).
- `mensaje` se mantiene y sigue guardando el **primer** mensaje (resumen en las listas y compatibilidad).

Ninguna de estas columnas la escribe el navegador: las mantienen las funciones de 3.3. Revisá los permisos por columna para que siga siendo así.

**Pasar los reportes viejos**: la migración copia cada `reportes.mensaje` existente como primer mensaje en `reporte_mensajes` (mismo `creado_en`, foto del autor desde la fila, `de_admin = false`) y llena `ultimo_mensaje_en = creado_en`, `ultimo_mensaje_de = 'empleado'`. Ninguno se pierde.

### 3.3 Funciones (RPC públicas nuevas, `security definer`, `set search_path = ''`)

1. **`abrir_consulta(p_herramienta_id bigint, p_texto text) returns bigint`**
   Exige sesión y usuario activo. Valida texto (5 a 2000 caracteres después de `btrim`, como hoy) y que la herramienta, si viene, exista. Crea la fila en `reportes` (los triggers de siempre ponen la foto) y el primer mensaje, **todo o nada**. Devuelve el id.
   Después de esto, sacale a `authenticated` el permiso de insertar directo en `reportes`.
2. **`enviar_mensaje_consulta(p_reporte_id bigint, p_texto text) returns bigint`**
   Exige usuario activo y que sea el dueño o admin; si no, el mismo error que "no existe" (no revelar ids ajenos). Valida 1 a 2000 caracteres. Inserta el mensaje con la foto del autor y actualiza `ultimo_mensaje_*`. Reglas de estado:
   - Responde un admin y la consulta está `abierto` → pasa a `en_curso`.
   - Escribe el dueño y la consulta está `resuelto` → se reabre a `abierto`.
   - Cualquier otro caso no cambia el estado.
   Cuando el estado cambia así, que `actualizado_en` y `actualizado_por` se anoten igual que cuando lo cambia un admin a mano.
   Freno contra abuso: como mucho 30 mensajes por hora por persona (mismo criterio que capacitaciones).
3. **`marcar_consulta_leida(p_reporte_id bigint) returns void`**
   Solo si quien llama es el dueño: pone `visto_por_autor_en = now()`. Si no es el dueño, no hace nada y no da error.

Revocá `execute` a `public` y `anon`, dale a `authenticated`, y **agregá las tres a la lista de RPC públicas de `CLAUDE.md`**.

El cambio de estado manual de los admins (`cambiarEstadoReporte`) sigue como está.

## 4. Seguridad y privacidad (no negociable)

- Un empleado nunca ve consultas ni mensajes de otro. Un id ajeno en la URL da **404**, igual que con recibos.
- Todos los admins leen todas las consultas. Por eso, arriba del cuadro de texto, un aviso fijo: **"Esta consulta la leen los administradores del portal. No escribas datos de afiliados ni de sueldos."** (los admins no deben ver temas de sueldo: ver `PLAN_RECIBOS.md`).
- Texto plano siempre: nada de `dangerouslySetInnerHTML`; respetar saltos de línea con CSS (`whitespace-pre-wrap`, `break-words`).
- No loguear el texto de los mensajes (solo ids y códigos de error en `console.error`).
- La autorización se decide en la base (RLS y funciones) y además se verifica sesión en el servidor (`getUsuarioActual()` / `exigirAdmin()`), nunca con `getSession()`.
- Un usuario inactivo o con contraseña provisoria no ve consultas (mismo criterio que el resto del portal; confirmalo en Fase 0).

## 5. Pantallas

Pensadas primero para celular (360 px de ancho), después escritorio. Botones de al menos 44 px de alto. Colores y tokens de `globals.css`.

### 5.1 Inicio

El formulario "Reportar un problema" queda, con el texto "¿Necesitás ayuda? Escribinos". Al enviar llama a `abrir_consulta` y **lleva al chat de la consulta recién creada**.

### 5.2 Empleado

- **Barra superior**: "Mis consultas" para todos, con un punto o número si hay respuestas sin leer.
- **`/consultas`**: lista de sus consultas, la más reciente arriba (por `ultimo_mensaje_en`). Cada una: número (#123), primer mensaje recortado a 1 línea, herramienta, estado, fecha del último mensaje y marca "Respuesta nueva". Botón "Nueva consulta". Vacío: texto que explica para qué sirve.
- **`/consultas/[id]`**: el chat.
  - Encabezado: número, estado, herramienta.
  - Mensajes en burbujas: los del empleado a la derecha, los de admin a la izquierda con el nombre de quien respondió. Fecha y hora con `formatearFecha`.
  - Abajo, cuadro de texto que crece hasta unas 6 líneas, contador `x/2000` y botón "Enviar". En celular, Enter hace salto de línea; se envía con el botón. En escritorio, Ctrl+Enter también envía.
  - Si está `resuelto`: cartel "Esta consulta está resuelta. Si escribís, se vuelve a abrir."
  - Al abrir la página se llama a `marcar_consulta_leida`.
  - Formulario controlado: `onSubmit` + `startTransition` (regla de `CLAUDE.md`). Si falla, el texto no se borra.

### 5.3 Admin

- **Barra superior**: "Consultas" (en lugar de "Reportes") con el número de las que **esperan respuesta**: `ultimo_mensaje_de = 'empleado'` y estado distinto de `resuelto`. Reemplaza a `contarAbiertos`.
- **`/admin/reportes`** (se mantiene la ruta): filtros "Esperan respuesta" (por defecto), "En curso", "Resueltas", "Todas". Cada fila: autor (foto: nombre, usuario, áreas), número, primer mensaje recortado, cantidad de mensajes, estado, fecha del último mensaje. Click → el chat.
- **`/admin/reportes/[id]`**: el mismo chat, con la ficha del autor arriba (como la lista actual) y los botones de estado que ya existen (`ACCIONES` de `lista-reportes.tsx`). Los mensajes de admin se ven a la derecha (los "míos"), los del empleado a la izquierda.

Reutilizá un solo componente de chat para las dos vistas; lo que cambia es de qué lado va cada burbuja y si se muestran los botones de estado.

### 5.4 Refresco

Sin tiempo real: después de enviar, `router.refresh()`. Mientras el chat está abierto y la pestaña visible, refrescar cada 30 segundos (`document.visibilityState`), y un botón "Actualizar". Si en Fase 0 ves una forma más simple que respete esto, proponela.

## 6. Pruebas

- **`pruebas/permisos`** (PGlite): agregá casos para todo esto y que sigan pasando los 60 de `main`:
  - Empleado activo abre consulta y escribe en la suya; no puede leer ni escribir en una ajena (y el error no distingue "ajena" de "no existe").
  - Inactivo y anónimo: no abren, no leen, no escriben.
  - Admin lee todas y responde; su mensaje queda `de_admin = true`; la consulta pasa de `abierto` a `en_curso`.
  - El dueño escribe en una `resuelto` y se reabre a `abierto`.
  - Nadie hace insert, update ni delete directo en `reporte_mensajes`, ni insert directo en `reportes`.
  - Nadie puede falsificar la foto del autor, `de_admin`, `ultimo_mensaje_*` ni `visto_por_autor_en`.
  - Límites: 0, 1, 2000 y 2001 caracteres; solo espacios; freno de 30 por hora.
  - `marcar_consulta_leida` solo afecta al dueño.
  - Borrar un usuario conserva sus consultas y mensajes con la foto.
  - Migración de datos viejos: un reporte creado antes de la migración nueva queda con su primer mensaje (si el harness aplica todo junto, armá la prueba para que inserte un reporte entre migraciones o explicame cómo lo cubriste).
- Funciones puras (por ejemplo, qué lado tiene cada burbuja o el texto de "hace cuánto"): pruebas como las de `pruebas/capacitaciones`.
- `npm run lint` y `npm run build` sin errores.
- **Revisión visual**: como la migración no está aplicada, mirá las pantallas con una página temporal de muestra con datos inventados (como se hizo con las capturas de recibos), en 360 px y en escritorio. Borrala antes del commit.

## 7. Documentación al terminar

- `README.md`: sección "Consultas".
- `CLAUDE.md`: las tres RPC nuevas y una regla corta ("Consultas: texto plano, sin adjuntos, sin datos de afiliados ni de sueldos; los mensajes no se editan ni se borran").
- `docs/ESTADO_CONSULTAS.md`: qué se hizo, qué se probó, qué no, decisiones tomadas fuera de este plan y pasos para publicar (orden: código en producción primero, migración después, como dice el procedimiento del portal).

## 8. Fases

- **Fase 0 — Explorar y reportar (sin tocar código)**: verificá la sección 2, contame qué no coincide, cómo vas a cubrir las pruebas de la migración de datos viejos, y si ves un riesgo en el plan. Frená.
- **Fase 1 — Base**: migración + pruebas de permisos. Commit. Frená.
- **Fase 2 — Empleado**: inicio, "Mis consultas", chat, barra superior. Commit. Frená.
- **Fase 3 — Admin**: lista con filtros, chat con estado, contador "esperan respuesta". Commit. Frená.
- **Fase 4 — Cierre**: documentación, lint, build, todas las pruebas, revisión visual. Commit. Contame cómo quedó y qué falta para publicar.
