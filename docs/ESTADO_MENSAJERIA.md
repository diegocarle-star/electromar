# Mensajería: estado (25/11/2026)

Plan y diseño técnico: `docs/PLAN_MENSAJERIA.md`. Rama: `mensajeria` (sale de `main`). Publicación:
`docs/PUBLICAR_MENSAJERIA.md`. **Publicado el 25/11/2026** con el OK de Agustín: las dos migraciones
aplicadas y controladas en `portal-pruebas` y en producción, y el código en `main` (PR #17, commit
`a4bbf3d`, deploy de Vercel "success"). Detalle en §2 y §4.

En cada punto separo ✅ **verificado** (lo corrí o lo vi) de ⚠️ **no probado**.

## 1. Qué se hizo

| Commit | Fase | Qué |
|---|---|---|
| `be066ce` | 0 | El plan: decisiones, diseño técnico y fases. |
| `de848aa`, `ba10fae` | 1 | Migración `20261125200000_mensajeria_consultas.sql` (visto del lado admin, extracto, timbre y políticas de Realtime) y su sección en `pruebas/permisos`. El segundo hace que el timbre nunca frene un mensaje. |
| `4519fc8`, `feec326` | 2 | Migración `20261125210000_tarea_mensajes.sql` (chat por tarea, visto por lado, timbre) y sus pruebas. El segundo hace que a quien escribió no se lo pueda borrar. |
| `bb13a06`, `23fc639`, `0725635`, `30fe835` | 3 | Funciones puras del chat (`src/lib/chat/`) y sus pruebas; chat compartido (`src/components/chat/`); Consultas con dos paneles; el timbre en el navegador y la CSP. Los dos últimos corrigen: una exportación que usan las pruebas de consultas, un solo canal por persona, el token al día y el scroll pegado abajo. |
| `fc1e39e` | 4 | Chat dentro de cada tarea y avisos de "mensaje nuevo" (inicio, campana, menú y listas). |
| (este) | 5 | Dos retoques de código, esta documentación, `PUBLICAR_MENSAJERIA.md`, README, `CLAUDE.md`, `DESIGN.md` y las capturas. |

### Retoques de la Fase 5

- En «Mis tareas», la línea "Mensaje nuevo · Abrir chat" quedaba en una franja blanca aparte debajo
  de la fila rosa (vencidas o por vencer): el color de la fila estaba solo en el enlace y la línea
  del chat quedaba afuera. Ahora el color lo lleva toda la fila. En la lista del admin no pasaba:
  ahí el color está en la fila de la tabla y el enlace va adentro.
- `contarTareasConMensajesNuevos` traía hasta el tope de filas sin ordenar; si había más, podía
  contar de menos sin avisar. Ahora ordena por `ultimo_mensaje_en` descendente: si el tope se
  pasara, quedan las de mensajes más nuevos, que son las que importan.

### Base de datos

- **Consultas** (`reportes`): dos columnas, `visto_por_admin_en` y `ultimo_extracto` (primeros 120
  caracteres del último mensaje, para la lista). Un disparador en `reporte_mensajes` mantiene el
  extracto y toca el timbre. `marcar_consulta_leida` ahora marca el lado de quien llama (el
  dueño, o un admin que no es el dueño).
- **Tareas**: tabla nueva `tarea_mensajes` (la leen el asignado activo y los admins; nadie escribe
  directo; un disparador frena editar, borrar y vaciar, también desde el panel de Supabase). Cuatro
  columnas nuevas en `tareas` (`ultimo_mensaje_en`, `ultimo_mensaje_de`, `visto_por_asignado_en`,
  `visto_por_admin_en`). RPC nuevas: `enviar_mensaje_tarea` y `marcar_tarea_leida`.
- **Realtime como timbre**: la función `private.tocar_timbre` manda por `realtime.send` un aviso
  con solo `{tipo, id}` (nunca el texto) al canal `u:<id>` de la persona y a `admins`. Si el aviso
  falla, deja un warning y el mensaje se guarda igual. Las políticas de `realtime.messages` dejan
  escuchar solo el canal propio (y `admins` a los admins), solo `broadcast`; no hay política de
  insert, así que el navegador no puede mandar avisos.
- El freno de 30 mensajes por hora ahora suma las dos tablas de mensajes.
- A quien escribió en una tarea no se lo puede borrar (`on delete restrict`), solo desactivar.

### Pantallas

- **Consultas** (`/consultas`, `/admin/reportes`): chat de dos paneles (lista a la izquierda,
  conversación a la derecha desde 1200 px; en celular, una sola con "Volver"), con "Visto",
  separador por día, caja fija abajo y mensaje "Enviando…". En compu, Enter envía; en pantalla
  táctil, Enter hace salto de línea.
- **Tareas**: panel "Conversación" en el detalle (del asignado y los admins; en una anulada, solo
  lectura), "Abrir chat" con "Mensaje nuevo" en las listas, aviso "Tenés N mensajes nuevos en tus
  tareas" en el inicio y la campana, e insignia en el menú.
- **En vivo**: el layout y el chat abierto escuchan el timbre y piden la pantalla de nuevo; si el
  canal no conecta, el chat abierto se refresca cada 5 s con la pestaña visible.
- **CSP**: `connect-src` suma el `wss://` del proyecto de Supabase (sale de la misma variable de
  entorno que el origen `https://`).

Capturas (datos inventados) en `docs/capturas-mensajeria/`:
`consultas-empleado-escritorio.png`, `consultas-admin-escritorio.png`, `consultas-celular.png`,
`tarea-chat-admin.png`, `tarea-chat-celular.png` y `mis-tareas-mensaje-nuevo.png`.

## 2. Qué se probó

### ✅ Automático (25/11/2026)

Corridas por Claude (el coordinador de la sesión) el 25/11/2026, después del commit `529dec9`:

```
pruebas/permisos   → 596 pruebas OK, 0 fallas
pruebas/chat       → 37 pruebas OK
pruebas/consultas  → 61 pruebas OK
pruebas/tareas     → 108 pruebas OK
npm run lint       → sin errores
npm run build      → sin errores
```

### ✅ En el navegador (25/11/2026, Playwright)

Corrido por Claude con Playwright. Contra una **base local falsa con datos inventados**, no contra `portal-pruebas`. Sin Realtime
real, así que todo funcionó con el respaldo de 5 s:

- Empleado a admin y admin a empleado: el mensaje llega sin recargar en 1 a 4 s.
- "Visto" aparece sin recargar y queda visible abajo.
- Celular a 390 px: sin scroll horizontal, Enter táctil hace salto de línea y está "Volver".
- `/tareas` a 1440 px, vuelto a mirar el 25/11/2026 después del retoque: "Abrir chat" queda dentro
  de la fila rosa, sin franja blanca aparte.
- Tareas: aviso en el inicio, "Mensaje nuevo" en las listas del empleado y del admin, chat de la
  tarea en las dos puntas, una tarea ajena da 404 y una anulada es de solo lectura.

### ✅ En `portal-pruebas` (25/11/2026, por Claude desde el panel de Supabase en Chrome)

- **Migraciones aplicadas** con el SQL Editor, cada una dentro de `begin; … commit;`, y anotadas
  en `supabase_migrations.schema_migrations` (`20261125200000 mensajeria_consultas` y
  `20261125210000 tarea_mensajes`). Antes se controló que no existieran (`ultimo_extracto` y
  `tarea_mensajes` no estaban) y que existiera `realtime.send`.
- **Consultas de control** (`PUBLICAR_MENSAJERIA.md`, a a f): todas dieron lo esperado.
  - 6 columnas nuevas.
  - `tarea_mensajes` con RLS y 1 política; ni `anon` lee ni nadie con sesión inserta, edita ni
    borra.
  - La política de escucha en `realtime.messages`.
  - Solo las 3 RPC de `public` se ejecutan con sesión, y `anon` ninguna.
  - Los 4 disparadores.
  - **Ninguna** RPC de más.
  - Además, ninguna consulta quedó con el extracto vacío.
- **Realtime real**, con el *Realtime Inspector* de Supabase, haciéndose pasar por usuarios de
  prueba, y el timbre tocado desde SQL con `private.tocar_timbre` e ids inventados (999999,
  888888 y 777777, sin crear mensajes):
  - `admin.pruebas` entra al canal privado `admins` y recibe el aviso al instante, con payload
    `{"id":999999,"tipo":"consulta"}`, sin texto.
  - `emp.uno` **no puede** entrar al canal privado `admins`: Supabase lo saca al unirse.
  - `emp.uno` entra a su canal `u:<su id>` y recibe `{"id":777777,"tipo":"tarea"}`.

### ⚠️ No probado

- El portal entero contra `portal-pruebas` con dos navegadores (empleado y admin con sesión): la
  pieza de Realtime ya se probó con el inspector, pero no el circuito completo en el navegador.
- El teclado en Android (la altura `100dvh` de la pantalla del chat).
- Lector de pantalla.
- Un celular real.

## 3. Lo que sigue

1. Con dos personas reales: un mensaje de prueba en una consulta y en el chat de una tarea (sin
   datos de afiliados ni de sueldos), y ver que llegue sin recargar.
2. Mirar en un celular real que el teclado no tape la caja del chat.

## 4. Publicación en producción (25/11/2026, por Claude desde el panel de Supabase en Chrome)

- **Antes:** `origin/main` (66902ce, lo publicado en Vercel) incluido en la rama. En la base de
  producción (`dsykufdkblyhpmjgumxc`) no estaban ni `ultimo_extracto` ni `tarea_mensajes`, y sí
  `tareas`, `realtime.send` y las funciones auxiliares (`limpiar_texto`, `frenar_mensajes`,
  `es_mi_tarea`).
- **Migraciones:** las dos, con el mismo texto que en pruebas, cada una en `begin; … commit;` y
  anotadas en `supabase_migrations.schema_migrations`.
- **Control (a–f):**
  - 6 columnas;
  - `tarea_mensajes` con RLS y 1 política, sin lectura de `anon` ni escritura con sesión;
  - la política de escucha en `realtime.messages`;
  - solo las 3 RPC de `public` con sesión;
  - 4 disparadores;
  - ninguna RPC de más;
  - 0 consultas con el extracto vacío.
- **Advisors > Security:** 0 errores. 16 avisos, todos "Signed-In Users Can Execute SECURITY
  DEFINER Function" sobre las RPC públicas de la lista de `CLAUDE.md` (son públicas a propósito),
  incluidas las 2 nuevas.
- **Código:** PR #17 unido a `main` por rebase (`a4bbf3d`). El deploy de Vercel dio "success".
- **Después del deploy:**
  - `/login` responde 200;
  - `/consultas`, `/tareas` y `/admin/reportes` sin sesión mandan al login (307);
  - la CSP tiene `connect-src 'self' https://dsykufdkblyhpmjgumxc.supabase.co wss://dsykufdkblyhpmjgumxc.supabase.co`.
