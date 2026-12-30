# Plan: Novedades (comunicados oficiales, efemérides de salud y cumpleaños) + recuadro "Hoy" en el inicio

Plan para Claude Code. Carpeta del proyecto: `C:\PROYECTOS\portal-usuarios. 3zip\portal-usuarios`.
Escrito el 17/11/2026 leyendo `main` (commit `f01af62`, con consultas publicado) y la rama `recibos` (`41b72e1`). Va **después** de `docs/PLAN_UNIR_RECIBOS.md`.

## 0. Cómo trabajar (leer antes de tocar nada)

- Soy Agustín, estudiante de Sistemas, nivel básico/medio. **Explicame el porqué de cada decisión** y los términos que no sean obvios, en español rioplatense y corto.
- Leé `CLAUDE.md` y respetá todas sus reglas. Si algo de este plan las contradice, gana `CLAUDE.md` y me avisás.
- Trabajá **por fases** (sección 9). Al final de cada fase frená, contame qué hiciste y qué probaste, y esperá mi OK.
- **Empezá por la Fase 0** (explorar y reportar). Si algo de este plan no coincide con el código, gana el código y me avisás.
- Separá siempre lo que **verificaste** de lo que **suponés**.

### Reglas duras

1. Antes de empezar: `git status` y `git fetch`. Avisame si hay cambios sin commit o si `main` local no coincide con `origin/main`.
2. Trabajá en una rama nueva, `novedades`, **creada desde `main`** (que para entonces ya tiene recibos).
3. **Base de datos: solo la de PRUEBAS.** El proyecto de Supabase de producción es `dsykufdkblyhpmjgumxc`: **no le apliques nada, no lo uses para `npm run dev`, no lo consultes**. Antes de cada `npm run dev`, revisá que `NEXT_PUBLIC_SUPABASE_URL` de `.env.local` **no** contenga `dsykufdkblyhpmjgumxc`. Si lo contiene, frená y avisame.
4. Para aplicar la migración en la base de pruebas: si tenés el MCP de Supabase, usalo **solo** con el `project_id` de pruebas (decímelo antes de cada llamada). Si no lo tenés, pasame el SQL y lo pego yo en el SQL Editor del proyecto de pruebas.
5. **No publiques nada** en Vercel. **Nunca** `git push` de `main` (push a `main` = producción). Commits locales sí, uno por fase. Push de la rama `novedades` solo si te lo pido.
6. No instales dependencias nuevas sin decirme cuál y para qué. Este plan no necesita ninguna.
7. Datos de prueba siempre inventados (nombres, fechas, textos). Nunca datos de afiliados, sueldos ni salud de nadie.

### Antes de la Fase 0 (ya hecho o a hacer antes)

- **Hecho (17/11):** base de pruebas `portal-pruebas` (`cpdzdonxgoqxcuabdezy`) con todas las migraciones de `main` y la de recibos, la Edge Function `admin-usuarios` y un admin de pruebas (`admin.pruebas`). `.env.local` ya apunta ahí.
- **Antes de empezar esta rama:** `recibos` tiene que estar unida a `main` (ver `docs/PLAN_UNIR_RECIBOS.md`). Si cuando arranques `main` todavía no tiene recibos, frená y avisame.
- Usuarios inventados para probar: los que se crean en la Fase 2 de `PLAN_UNIR_RECIBOS` (liquidación y dos empleados). Si no existen, pedime que los cree desde **Usuarios**.

## 1. Qué se construye

Pedido de la empresa (17/11): notificaciones de cumpleaños de todos, efemérides relacionadas con la salud (lo que Baltazar publica en Instagram) y un apartado de comunicaciones oficiales. Agustín: **en la pantalla principal, un recuadro con las notificaciones y novedades del día**.

1. **Recuadro "Hoy" en el inicio** (todos los usuarios activos), entre el saludo y las herramientas. Muestra:
   - Cumpleaños de hoy ("Hoy cumple Ana Ejemplo").
   - Efeméride de salud de hoy (título y, si tiene, link "Ver más").
   - Comunicados destacados (título + "Leer"; marca "Nuevo" si no lo abrió; "Confirmá que lo leíste" si pide confirmación y no la dio).
   - Consultas con respuesta sin leer ("Tenés 1 respuesta nueva en tus consultas"), usando lo que ya existe en `src/lib/consultas.ts`.
   - Si no hay nada: "Hoy no hay novedades." El recuadro se muestra igual (siempre está).
   - Abajo: "Ver todas las novedades" → `/novedades`. Solo admins: "Administrar novedades" → `/admin/novedades`.
2. **`/novedades`** (usuarios activos): comunicados publicados (el más nuevo arriba, con "Sin leer"/"Leído"), próximas efemérides (30 días) y próximos cumpleaños (30 días).
3. **`/novedades/[id]`**: el comunicado completo. Si no pide confirmación, se marca leído al abrirlo. Si pide confirmación, botón "Leí este comunicado".
4. **`/admin/novedades`** (solo admins), con tres pestañas por query param (`?ver=comunicados|efemerides|cumpleanos`):
   - **Comunicados**: lista con estado y lecturas (ej. "3 de 5"), nuevo, editar borrador, publicar (con confirmación), archivar, borrar borrador, y `/admin/novedades/comunicados/[id]` con quién leyó y quién no.
   - **Efemérides**: lista ordenada por mes y día; alta, edición, activar/desactivar, borrar.
   - **Cumpleaños**: tabla de usuarios activos con día y mes editables; guardar y quitar.

**"Notificaciones" = dentro del portal.** Nada de mail, WhatsApp ni notificaciones del navegador.

### Fuera de alcance (no lo hagas aunque parezca fácil)

- Avisos por mail, WhatsApp, Telegram o push del navegador.
- Imágenes, PDF o adjuntos en comunicados (texto plano + un link opcional).
- Comunicados por área o por persona (v1: para todos).
- Editar un comunicado ya publicado (ver 4.2).
- Que alguien que no sea admin publique (más adelante puede ser un permiso como "Puede cargar recibos").
- Cargar la lista real de efemérides: la carga Baltazar desde el portal. No inventes fechas "reales" de días mundiales.
- Tocar `barra-superior.tsx`, `layout.tsx`, `form-usuario.tsx`, la página de Usuarios o la tabla `perfiles` (ver 2).

## 2. Cómo está hoy (verificado el 17/11, confirmalo en Fase 0)

- Inicio: `src/app/(portal)/page.tsx`. Saludo (`src/lib/saludo.ts`, con hora de Argentina), aviso opcional, `ListaHerramientas` y `FormConsulta` plegado.
- `perfiles` (migración `20261111170000_portal_inicial.sql`): RLS **"leer el propio o admin"**. Un empleado **no puede leer el nombre de otro**. Por eso los cumpleaños salen por una función `security definer` (4.4).
- Helpers de políticas en `private`: `private.es_admin()`, `private.es_activo()`.
- Patrón de RPC: `security definer`, `set search_path = ''`, `revoke execute ... from public, anon`. Ver `20261117150000_consultas.sql` y `20261116210000_capacitaciones.sql`.
- Pruebas de permisos: `pruebas/permisos/probar.mjs` (PGlite, aplica migraciones con `hasta("<nombre>")`, hoy 138 OK). Funciones puras: `pruebas/consultas/` como modelo.
- Formularios con campos controlados: `onSubmit` + `startTransition`, no `<form action>` (regla de `CLAUDE.md`).
- **Recibos ya en `main`:** suma `perfiles.carga_recibos`, sus tablas, links en la barra y sus pruebas. Este plan igual evita tocar `layout.tsx`, `barra-superior.tsx`, `form-usuario.tsx`, la página de Usuarios y la tabla `perfiles` (la barra ya no entra cómoda en celular; el menú se rediseña aparte). En `CLAUDE.md`, `README.md` y `pruebas/permisos/probar.mjs`, agregá tus secciones al final, sin reordenar lo que existe.

## 3. Decisiones (tomadas en el chat del proyecto; si ves un problema, avisame antes de cambiarlas)

1. Solo admins crean, publican y archivan.
2. Comunicados para todos los usuarios activos.
3. **Un comunicado publicado no se edita.** Es comunicación oficial y la gente pudo haber confirmado que leyó *ese* texto. Para corregir: archivar y publicar uno nuevo. Los borradores se editan libremente.
4. Estados del comunicado: `borrador` → `publicado` → `archivado`. Sin vuelta atrás. Solo se borran borradores.
5. "Destacado" = aparece en el recuadro "Hoy" hasta la fecha `destacar_hasta`. Si el admin no la pone, 7 días desde la publicación (hora Argentina).
6. Cumpleaños: **solo día y mes, nunca el año**. Se muestra el nombre del perfil. Se carga solo con el OK de cada persona (proceso de la empresa; en pantalla, un aviso corto al admin).
7. 29 de febrero: en años no bisiestos se muestra el 28 de febrero.
8. Efemérides: día y mes, se repiten todos los años.
9. **"Hoy" es siempre el día de Argentina** (`America/Argentina/Buenos_Aires`). El servidor de Vercel y la base están en UTC: a las 21 h de Argentina ya es "mañana" en UTC. Ojo con esto en SQL y en TypeScript.
10. Textos visibles en `src/lib/novedades/textos.ts` (como `consultas/textos.ts`).

## 4. Modelo de datos (una migración nueva)

Archivo: `supabase/migrations/20261117200000_novedades.sql` (posterior a recibos `20261117120000` y consultas `20261117150000`).

### 4.1 Helpers en `private`

- `private.hoy_ar()` → `date`: `(now() at time zone 'America/Argentina/Buenos_Aires')::date`. `stable`.
- `private.dia_mes_valido(p_dia smallint, p_mes smallint)` → `boolean`: mes 1-12, día válido para ese mes contando el 29/2 como válido. `immutable`, para usarla en `check`.

### 4.2 `public.comunicados`

| Columna | Tipo | Notas |
| --- | --- | --- |
| `id` | `bigint identity` | pk |
| `titulo` | `text not null` | 3 a 120 caracteres sin contar espacios de los bordes |
| `cuerpo` | `text not null` | 1 a 5000. Texto plano; los párrafos se separan con línea en blanco |
| `enlace` | `text` | opcional, `^https://`, máx. 500 |
| `pide_confirmacion` | `boolean not null default false` | |
| `estado` | `text not null default 'borrador'` | `borrador` \| `publicado` \| `archivado` |
| `destacar_hasta` | `date` | si queda null al publicar: `hoy_ar() + 7` |
| `publicado_en` | `timestamptz` | lo pone el trigger al publicar |
| `creado_por` | `uuid default auth.uid()` | FK `perfiles` `on delete set null` |
| `autor_nombre` | `text` | "foto" del nombre al crear (como en `reportes`) |
| `creado_en` / `actualizado_en` | `timestamptz` | |

Trigger `private.controlar_comunicado()` (before insert/update):
- Al crear: `estado` tiene que ser `borrador`; llena `creado_por`, `autor_nombre`, fechas.
- Transiciones válidas: `borrador→publicado` (pone `publicado_en = now()` y `destacar_hasta` si es null), `publicado→archivado`. Cualquier otra: error.
- Si el estado viejo no es `borrador`: `titulo`, `cuerpo`, `enlace` y `pide_confirmacion` no pueden cambiar (error). `destacar_hasta` sí (para sacarlo antes del recuadro).

RLS y permisos:
- `revoke all ... from anon`.
- Select: activos ven `estado = 'publicado'`; admin ve todo.
- Insert / update / delete: solo admin. Delete solo si `estado = 'borrador'`.
- Grants por columna a `authenticated`: insert (`titulo, cuerpo, enlace, pide_confirmacion, destacar_hasta`), update (esas + `estado`).

### 4.3 `public.comunicado_lecturas`

`comunicado_id` (FK cascade), `perfil_id` (`default auth.uid()`, FK `perfiles` cascade), `leido_en` (`default now()`), pk (`comunicado_id`, `perfil_id`).

- Insert: `authenticated`, solo a nombre propio, si está activo y el comunicado está `publicado`. Insertar dos veces no tiene que dar error visible: en el código usá `upsert` con `ignoreDuplicates` o tratá el error de duplicado (decidilo y contame).
- Select: las propias o admin. Nadie actualiza ni borra.

### 4.4 `public.efemerides`

`id`, `dia smallint`, `mes smallint` (check `private.dia_mes_valido`), `titulo` (3-120), `descripcion` (opcional, ≤500), `enlace` (opcional, `^https://`), `activa boolean default true`, `creado_en`.
- Select: activos ven las `activa`; admin todo. Modifica: solo admin.

### 4.5 `public.cumpleanos`

`perfil_id` (pk, FK `perfiles` `on delete cascade`), `dia`, `mes` (check `private.dia_mes_valido`), `cargado_por` (`default auth.uid()`), `cargado_en`.
- Select / insert / update / delete: **solo admin**. Los empleados no leen la tabla.

RPC `public.cumpleanos_proximos(p_dias int default 0)`:
- `security definer`, `set search_path = ''`, `stable`. `revoke execute from public, anon`; `grant execute to authenticated`.
- Si no `private.es_activo()`: error (o vacío; decidí y explicá).
- `p_dias` entre 0 y 31 (si no, error).
- Devuelve `table (nombre text, dia smallint, mes smallint, faltan int)` **solo de perfiles activos**, contando desde `private.hoy_ar()`, ordenado por `faltan`. `faltan = 0` = hoy. Regla del 29/2 (decisión 7). Pasa por fin de año (ej. hoy 28/12, `p_dias` 7 → incluye el 2/1).
- **No devuelve** `perfil_id`, `usuario` ni nada más que eso.

Agregá la RPC a la lista de "RPC públicas" de `CLAUDE.md`.

## 5. Código

```
src/lib/novedades/textos.ts        textos visibles
src/lib/novedades/fechas.ts        funciones puras: hoy en Argentina, "faltan N días", 29/2, comunicado destacado hoy, formato "martes 17 de noviembre"
src/lib/novedades.ts               lecturas (server-only): recuadro de hoy, lista de /novedades, datos de admin
src/components/novedades/recuadro-hoy.tsx
src/components/novedades/...       lista de comunicados, comunicado, botón "Leí este comunicado", formularios de admin
src/app/(portal)/novedades/page.tsx
src/app/(portal)/novedades/[id]/page.tsx
src/app/(portal)/novedades/acciones.ts          marcar leído
src/app/(portal)/admin/novedades/page.tsx       pestañas
src/app/(portal)/admin/novedades/comunicados/[id]/page.tsx
src/app/(portal)/admin/novedades/acciones.ts    (cada acción vuelve a llamar a exigirAdmin())
src/app/(portal)/page.tsx          solo agregar <RecuadroHoy /> entre el saludo y las herramientas
```

- Las lecturas del recuadro van en paralelo (`Promise.all`). Si una falla (ej. la RPC), el recuadro muestra lo demás y no rompe el inicio.
- Comunicado de otro o inexistente en `/novedades/[id]`: 404 (como consultas).
- Contraseña provisoria: las páginas nuevas mandan a `/cuenta` igual que el inicio.
- Diseño: mismo estilo del portal (`marino`, `naranja`, `naranja-texto` para texto naranja sobre blanco). Minimalista. Que se vea bien en 360 px y en escritorio. Links y botones de al menos 44 px de alto.
- Accesibilidad: el recuadro es una `section` con título ("Hoy"), y las marcas ("Nuevo") tienen texto para lectores de pantalla.

## 6. Pruebas

1. **Permisos** (`pruebas/permisos/probar.mjs`): nueva sección **"6) Novedades"** al final, con `await hasta("novedades")`. Como mínimo:
   - Empleado no ve borradores ni archivados; admin sí. Anónimo no ve nada. Inactivo no ve nada.
   - Empleado no puede crear, editar, publicar, archivar ni borrar comunicados, efemérides ni cumpleaños.
   - Transiciones válidas e inválidas; publicado no cambia título/cuerpo; solo se borran borradores; `destacar_hasta` por defecto.
   - Lecturas: solo a nombre propio, solo de publicados, no se editan ni borran; cada uno ve las suyas; admin todas.
   - `cumpleanos`: el empleado no lee la tabla. La RPC: un inactivo no la usa; no devuelve inactivos; `p_dias` fuera de rango da error; 29/2; cruce de fin de año. Para fechas, forzá "hoy" de forma controlable (ej. la RPC lee `private.hoy_ar()` y en la prueba la reemplazás) y explicá cómo.
   - Fechas inválidas (31/4, 30/2, 0/1, 1/13) rechazadas; 29/2 aceptado.
   - Borrar un perfil borra su cumpleaños y sus lecturas.
2. **Funciones puras** (`pruebas/novedades/`, como `pruebas/consultas/`): fechas en Argentina cerca de la medianoche UTC, 29/2, fin de año, formato de fecha.
3. **Datos de prueba** (`pruebas/novedades/datos-prueba.sql`): comunicados, efemérides y cumpleaños **inventados** (incluí uno de hoy, uno en 3 días y uno el 29/2), solo para la base de pruebas. Arriba del archivo: comentario "NO correr en producción".
4. `npm run lint` y `npm run build` sin errores.
5. **De punta a punta en la base de pruebas** (`npm run dev` contra pruebas): admin crea un borrador, lo publica; el empleado lo ve en el recuadro con "Nuevo", lo abre, confirma; el admin ve "1 de N"; archivar lo saca; cumpleaños y efeméride de hoy aparecen; otro empleado pegando `/novedades/<id de un borrador>` recibe 404. Capturas en 360 px y escritorio, con datos inventados.

## 7. Documentación (Fase 5)

- `docs/ESTADO_NOVEDADES.md`: qué se hizo, qué se probó y qué **no**, decisiones fuera del plan, riesgos (mismo formato que `docs/ESTADO_CONSULTAS.md`).
- `docs/PUBLICAR_NOVEDADES.md`: pasos para producción (migración primero o código primero, y por qué), controles después de publicar y cómo volver atrás. **No lo ejecutes.**
- `README.md`: sección "Novedades" y filas nuevas en la tabla de "Base de datos".
- `CLAUDE.md`: reglas de novedades (publicado no se edita, cumpleaños sin año y solo por la RPC, "hoy" en hora Argentina) y la RPC nueva.

## 8. Riesgos a vigilar

- Hora: el bug típico es mostrar el cumpleaños "de mañana" a la noche. Probalo.
- Cumpleaños es un dato personal: no lo expongas por ninguna otra vía (ni en el HTML de la página de admin para no-admins, ni en logs).
- Comunicados oficiales: que no quede forma de cambiar el texto después de publicar, tampoco desde el navegador con la API (lo cubre el trigger; probalo).
- El inicio no puede quedar más lento de forma visible: si las consultas se suman, contame cuánto tarda.

## 9. Fases (frená al final de cada una)

| Fase | Qué | Commit |
| --- | --- | --- |
| 0 | `git status`/`fetch`, crear rama `novedades` desde `main`, confirmar que `.env.local` apunta a pruebas, leer el código de la sección 2 y reportar diferencias con el plan. Sin cambios. | — |
| 1 | Migración + sección 6 de permisos (PGlite). Cuando pase todo, aplicarla en la base de pruebas (regla dura 4) y cargar `datos-prueba.sql` ahí. | "Novedades (fase 1): base de datos y pruebas de permisos" |
| 2 | `fechas.ts` + pruebas puras, `textos.ts`, `lib/novedades.ts`. | "Novedades (fase 2): fechas y lecturas" |
| 3 | Recuadro "Hoy" en el inicio, `/novedades`, `/novedades/[id]`, marcar leído. | "Novedades (fase 3): vista del empleado" |
| 4 | `/admin/novedades` (las tres pestañas) y la página de lecturas. | "Novedades (fase 4): administración" |
| 5 | Prueba de punta a punta en la base de pruebas, revisión visual, documentación (sección 7), lint y build. | "Novedades (fase 5): documentación y revisión" |
