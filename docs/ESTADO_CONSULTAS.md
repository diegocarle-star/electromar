# Consultas tipo chat: estado y devolución

Rama `consultas`, creada desde `main` (`48f9e47`). Plan: `docs/PLAN_CONSULTAS.md`.

**Publicado en producción el 17/11/2026** (a pedido de Agustín, sin pasar por un Supabase de
pruebas). Ver sección 7.

## 1. Qué se hizo

| Fase | Commit | Qué |
|---|---|---|
| 1 | `eeb3677` | Migración `20261117150000_consultas.sql` + 78 pruebas de permisos nuevas |
| 2 | `2e5894e` | Vista del empleado: inicio, Mis consultas, Nueva consulta, chat, barra |
| 3 | `976c416` | Vista de admin: lista con filtros, chat con ficha y estado, contador |
| 4 | `ffd989a` | Documentación, revisión visual y dos arreglos que salieron de ella |

### Base de datos (migración `20261117150000_consultas.sql`)

- Tabla nueva `reporte_mensajes` (RLS, `revoke all` a `anon` y `authenticated`, solo `select`
  a `authenticated`). Texto con al menos un carácter que no sea espacio, como mucho 2000.
- `reportes` suma `ultimo_mensaje_en`, `ultimo_mensaje_de` (`empleado`/`admin`) y
  `visto_por_autor_en`. El navegador no las puede escribir.
- Los reportes existentes pasan a ser el primer mensaje de su consulta (misma fecha, foto del
  autor; si un reporte no tenía foto, se toma del perfil).
- Un trigger crea el primer mensaje de **toda** consulta nueva, se inserte por donde se inserte
  (también desde el panel de Supabase).
- RPC nuevas: `abrir_consulta`, `enviar_mensaje_consulta`, `marcar_consulta_leida`
  (`security definer`, `search_path = ''`, sin `execute` para `anon`).
- Ya no se puede insertar directo en `reportes`.
- Un usuario inactivo ya no puede leer sus propios reportes por la API (antes podía).

### Pantallas

- **Inicio:** "¿Necesitás ayuda? Escribinos" (plegado). Abre la consulta y lleva al chat.
- **`/consultas`:** Mis consultas (también para admins: solo las propias), la de último
  movimiento arriba, con la marca "Respuesta nueva". Botón "Nueva consulta" → `/consultas/nueva`.
- **`/consultas/[id]`:** chat del empleado. Ajena o inexistente: 404.
- **`/admin/reportes`:** filtros "Esperan respuesta" (por defecto), "En curso", "Resueltas",
  "Todas". Fila: autor, número, primera línea, cantidad de mensajes, estado, último mensaje.
- **`/admin/reportes/[id]`:** el mismo chat (lo de admins a la derecha) + ficha del autor +
  botones de estado.
- **Barra:** "Mis consultas" (para todos) con el número de respuestas sin leer; "Consultas"
  (admins, en lugar de "Reportes") con el número de las que esperan respuesta.
- Un solo componente de chat para las dos vistas (`src/components/consultas/chat.tsx`).
- Textos visibles en `src/lib/consultas/textos.ts`.

## 2. Qué se probó

| Prueba | Resultado |
|---|---|
| `pruebas/permisos` (PGlite, todas las migraciones) | **138 OK, 0 fallas** (60 de antes + 78 nuevas) |
| `pruebas/consultas` (funciones puras) | **50 OK, 0 fallas** |
| `npm run lint` | sin errores |
| `npm run build` | sin errores |
| Revisión visual con página temporal (datos inventados), 360 px y escritorio | ver abajo |

Lo que cubren las pruebas de permisos nuevas: pase de reportes viejos (abierto, resuelto, de un
usuario borrado, sin foto, de un inactivo); abrir con y sin herramienta, con una que no ve o que
no existe; límites 4/5 para abrir y 0/1/2000/2001 para mensajes, solo espacios y saltos; quién
lee qué (dueño, otro empleado, inactivo, anónimo, dos admins); que el error de "ajena" sea igual
al de "no existe"; estados automáticos (admin responde → en curso; dueño escribe en resuelta →
abierta; admin en resuelta no la reabre; admin en su propia consulta cuenta como empleado);
"sin leer" y `marcar_consulta_leida` solo para el dueño; que nadie inserte, edite ni borre
mensajes ni falsifique foto, `de_admin`, último mensaje o "visto"; freno de 30 por hora
(contando el que abre); borrar un usuario conserva consultas y mensajes; borrar una consulta
borra sus mensajes. Además, revisé que las 13 pruebas de "da error" fallan por
`permission denied` y no por otra cosa.

**Revisión visual** (página temporal con datos inventados, borrada antes del commit):
barras de empleado y admin, formulario del inicio, Mis consultas (con y sin consultas), chat del
empleado, chat resuelto, lista de admin y chat de admin, en 360 px y en 1280 px. Se ven bien:
burbujas de cada lado, nombres, un link largo sin espacios se corta sin romper el ancho, el
cuadro crece hasta ~6 líneas y después muestra barra, el contador cuenta un emoji como 1.
Sin errores en la consola ni en el servidor. Salieron dos arreglos (ver 3).

### Lo que NO se probó

- **Nada contra un Supabase real.** PGlite no es Supabase: en particular, supongo (no verifiqué)
  que las funciones `security definer` escriben aunque las tablas tengan RLS, igual que ya hacen
  `responder_capacitacion` y las de recibos.
- **Ningún envío real desde el navegador** (abrir, responder, marcar leída, refresco que trae
  mensajes nuevos, cambio de estado): sin base no hay sesión. Se probaron las piezas por separado
  (base con PGlite, pantallas con datos inventados), no el circuito completo.
- El atajo Ctrl+Enter y el refresco cada 30 s no se vieron funcionar (enviar sin base lleva al login).
- Lectores de pantalla: solo revisé que haya etiquetas y textos ocultos ("Vos:", "respuestas
  nuevas"); no lo probé con uno.

## 3. Decisiones tomadas fuera del plan (o que lo cambian)

1. **Orden de publicación: migración primero, código después** (el plan decía al revés). Con
   código primero, el chat llama a funciones que todavía no existen. Decidido en Fase 0.
2. **El insert directo en `reportes` se saca en la misma migración.** Mientras el código viejo
   siga publicado, "Enviar reporte" falla con "No se pudo enviar" (los minutos entre migración y
   deploy). Decidido en Fase 0.
3. **Trigger de primer mensaje:** toda consulta nace con su primer mensaje aunque se inserte por
   otro camino. `abrir_consulta` lo usa.
4. **Inactivo no lee sus reportes por la API** (se ajustó la política de `reportes`).
5. **Contraseña provisoria:** las páginas de consultas mandan a `/cuenta`, como el inicio. La base
   no lo bloquea (mismo criterio que el resto del portal).
6. **Estados según `de_admin`**, no según "es admin": un admin en su propia consulta es el dueño.
7. **El freno de 30 por hora** cuenta también el mensaje que abre la consulta.
8. **`abrir_consulta` solo acepta herramientas que la persona ve.** La regla está copiada de la
   política de `herramientas` en `private.puedo_ver_herramienta`: **si cambia una, hay que
   cambiar la otra** (está comentado en la migración).
9. **"Leída" se marca desde el navegador** (al abrir el chat, solo si hay algo sin leer) y después
   se refresca, para que el número de la barra no quede un refresco atrasado.
10. **Las páginas del empleado filtran por su propio id**, porque RLS a un admin le devuelve todas.
    Un admin ve las ajenas solo desde `/admin/reportes/[id]`.
11. **Estados en femenino en pantalla** ("Abierta", "Resuelta"): "consulta" es femenino.
    En la base siguen `abierto`, `en_curso`, `resuelto`.
12. **Conteo de caracteres como la base** (un emoji = 1). El cuadro no corta el texto al pegar:
    el contador se pone rojo y avisa, así no se pierde nada en silencio.
13. **Se borraron** `form-reporte.tsx`, `lista-reportes.tsx`, `enviarReporte`, `getReportes` y
    `contarAbiertos` (reemplazados).
14. **La prueba de permisos ahora aplica `inicio_minimalista`**: en `main` se frenaba antes.
15. **Arreglos de la revisión visual:** el aviso de error ("Escribí un mensaje…") se quedaba en
    pantalla después de escribir; ahora se va apenas se corrige (chat y formulario).

## 4. Límites conocidos y riesgos

- **Barra superior en celular:** a 360 px la de admin ya ocupa dos renglones (Usuarios,
  Consultas, Mis consultas, Capacitaciones, Mi cuenta, Salir). Cuando entre recibos ("Mis
  recibos", "Cargar recibos") van a ser tres. Funciona, pero conviene pensar un menú.
  Además, los links de la barra miden menos de 44 px de alto (ya era así antes).
- **Unir con `recibos`:** las dos ramas tocan `layout.tsx`, `barra-superior.tsx`, `CLAUDE.md`,
  `README.md`, `pruebas/permisos/probar.mjs` y su LEEME. Va a haber conflictos para resolver a
  mano (en la barra y el layout quedan las dos cosas; en la prueba, las dos secciones, con la de
  consultas **después** de `hasta("recibos")`).
- **Orden de migraciones:** la de recibos (`20261117120000`) es anterior a esta. Si consultas se
  publica primero, recibos queda "en el medio" de la historia: no se pisan (no tocan las mismas
  tablas), pero `supabase db push` lo va a avisar (`--include-all`).
- **"Sin leer"** compara fechas con precisión de milisegundos en el navegador (la base guarda
  microsegundos). Para que falle haría falta responder y abrir en el mismo milisegundo.
- **Sin avisos:** el empleado se entera de la respuesta solo si entra al portal (fuera de alcance).
- **Admin en su propia consulta desde el panel:** sus mensajes se ven a la izquierda con su nombre
  (es la vista de admin). Desde "Mis consultas" se ven normales.

## 5. Pasos para publicar (NO hacer sin OK de Agustín)

**A. Recomendado antes:** probar en un Supabase de pruebas, igual que recibos
(`docs/PUBLICAR_RECIBOS.md`, paso A). Con un empleado y un admin de prueba:
- [ ] El empleado abre una consulta desde el inicio y cae en el chat.
- [ ] El admin la ve en "Esperan respuesta" (con el número en la barra), responde, y pasa a "En curso".
- [ ] El empleado ve el número en "Mis consultas" y la marca "Respuesta nueva"; al abrirla se apaga.
- [ ] Otro empleado pegando `/consultas/<ese número>` recibe 404.
- [ ] El admin la marca resuelta; el empleado escribe y se reabre.
- [ ] Advisors > Security sin errores nuevos.

**B. Producción:**
1. Comparar la carpeta con el último deploy de Vercel (SHA-1), como dice `CLAUDE.md`.
2. Unir la rama `consultas` a `main` (si recibos ya entró, resolver los conflictos de la sección 4)
   y correr de nuevo las pruebas, lint y build.
3. Aplicar en producción **la migración** `20261117150000_consultas.sql`.
4. **Enseguida**, publicar el portal (`portal-usuarios`, nunca el convertidor). Entre 3 y 4,
   "Enviar reporte" del código viejo da error.
5. Repetir con cuidado los controles de A en producción, con una consulta de prueba sin datos
   reales.

**Si hubiera que volver atrás después del paso 3** (código viejo publicado y sin poder subir el
nuevo), esto devuelve el formulario viejo sin perder nada (el trigger sigue creando el primer
mensaje). Probado en PGlite: antes da `permission denied`, después inserta y crea el mensaje.

```sql
grant insert (mensaje, herramienta_id) on public.reportes to authenticated;
create policy "reportes: enviar a nombre propio" on public.reportes
  for insert to authenticated
  with check (perfil_id = (select auth.uid()) and estado = 'abierto' and (select private.es_activo()));
```

## 6. Archivos

```
supabase/migrations/20261117150000_consultas.sql
src/lib/consultas.ts                      lecturas (empleado y admin), contadores
src/lib/consultas/textos.ts               textos visibles
src/lib/consultas/formato.ts              funciones puras (probadas)
src/app/(portal)/consultas/               Mis consultas, nueva, [id], acciones
src/app/(portal)/admin/reportes/          lista y [id] de admin, cambio de estado
src/components/consultas/                 chat, caja, refresco, listas, ficha, estado, formulario
pruebas/permisos/probar.mjs               sección 5) Consultas
pruebas/consultas/                        funciones puras
```

## 7. Publicación (17/11/2026)

Lo hizo Claude con el OK explícito de Agustín ("aplicá la migración y subí a GitHub").

1. **Comparación con lo publicado** (deploy `dpl_Dtun8MnzYETzxAj7YJ1BrYn1C8Ht`, subido con la
   CLI): 55 archivos iguales a `main` antes de consultas; 5 distintos (`src/lib/planilla/*` y
   `tsconfig.json`), todos **más viejos** en Vercel que en git. O sea: no había nada publicado
   más nuevo que `main`. Con este deploy sale también el cambio de la planilla por Apps Script
   (`cc32f45`, del 15/11), que nunca se había publicado. No cambia nada visible: Vercel no tiene
   ni las variables viejas (`GOOGLE_SA_*`) ni las nuevas (`PLANILLA_SCRIPT_*`), así que antes y
   después la planilla muestra **datos de ejemplo**.
2. **Base de producción antes de migrar:** 0 reportes, columnas y políticas como se esperaba,
   todas las migraciones anteriores aplicadas.
3. **Migración aplicada** con el MCP de Supabase (`apply_migration`, nombre `consultas`; en la
   historia de Supabase figura con la fecha de aplicación, no con `20261117150000`, igual que
   las anteriores). Mismo SQL que el archivo, sin los comentarios largos.
4. **Controles en la base:** RLS activo en `reporte_mensajes`; `authenticated` no puede insertar
   en `reportes` ni en `reporte_mensajes`; `anon` no puede ejecutar `abrir_consulta`; triggers
   creados; la política de insertar reportes ya no existe. Advisors > Security: sin errores; solo
   los avisos (WARN) esperados de "función security definer ejecutable por usuarios logueados"
   para las 3 RPC nuevas, igual que `responder_capacitacion` y `marcar_clave_cambiada` (es a
   propósito), y el de "Leaked password protection" que ya estaba.
5. **Push de `main`** (`48f9e47..ffd989a`) → Vercel publicó solo (`dpl_59pkftJUiqHMgGyfj9gXU8vf8Jtg`,
   "Ready" en ~30 s). Es el primer deploy que sale de GitHub.
6. **Controles en producción:** `/login` carga; `/consultas` y `/admin/reportes` sin sesión
   redirigen al login; con la clave pública y sin sesión, la API rechaza `abrir_consulta`, y leer
   `reportes` o `reporte_mensajes` (permission denied); Runtime Errors vacío.

**Falta (lo tiene que hacer una persona con usuario):** la lista de la sección 5.A en producción
(abrir una consulta de prueba sin datos reales, responderla como admin, ver los números de la
barra, 404 con una ajena, resolver y reabrir). Claude no entra con contraseñas.

**Si hubiera que volver atrás:** Vercel > Deployments > `dpl_Dtun8…` > Instant Rollback, **y**
correr el SQL de la sección 5 (si no, el formulario viejo no puede enviar).

## 8. Unión con recibos y base de pruebas (17/11/2026)

Según `docs/PLAN_UNIR_RECIBOS.md`.

- **`main` se unió a la rama `recibos`** (commit `3861303`, local). En `probar.mjs`, consultas
  pasó a ser la **sección 7**, después de recibos (el mismo orden que las migraciones). Hubo que
  cambiar tres cosas para que convivan: IDs propios y `admin3` en lugar de `admin2`; sacar el
  segundo `hasta("inicio_minimalista")`, que hacía aplicar `consultas` antes de cargar los
  reportes viejos; y la prueba "borrar un usuario conserva sus consultas" ahora borra a `pedro`
  (a `nuevo` no se lo puede borrar porque tiene un recibo). Permisos: **252 OK** (60 comunes +
  114 de recibos + 78 de consultas). Funciones puras de consultas: 50 OK.
- **Base de pruebas** (`portal-pruebas`, `cpdzdonxgoqxcuabdezy`): tiene la migración de
  consultas aplicada. Advisors > Security sin errores (los mismos WARN esperados de la sección 7).
- ⚠️ **Los controles de la sección 5.A siguen sin hacerse**, ni en pruebas ni en producción.
  Agustín decidió (17/11) dejarlos para el final del proyecto, junto con lo que falta de recibos
  (`docs/ESTADO_RECIBOS.md` §9). En la base de pruebas ya hay usuarios inventados para hacerlos
  (`admin.pruebas`, `emp.uno`, `emp.dos`).
