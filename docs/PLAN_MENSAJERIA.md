# Plan: mensajería (Consultas tipo chat y chat en cada tarea)

Estado: **fases 0 a 5 hechas en la rama `mensajeria` (25/11/2026), sin publicar.** Falta probar Realtime real en `portal-pruebas` y publicar con el OK de Agustín. Detalle y evidencia en `docs/ESTADO_MENSAJERIA.md`; pasos de publicación en `docs/PUBLICAR_MENSAJERIA.md`.

**Cambios al implementar** (donde el código quedó distinto de lo que dice el diseño de abajo):

- `tarea_mensajes.autor_id` es `on delete restrict`, no `set null`: con `set null` el borrado haría un `update` y el disparador de inmutabilidad lo bloqueaba igual. A quien escribió no se lo borra, solo se lo desactiva.
- Consultas no usa un `layout.tsx` compartido sino el componente `DosPaneles` en cada ruta (el layout no recibe los parámetros de búsqueda y la lista tiene que repintarse con cada refresh). Los dos paneles se ven desde 1200 px; debajo, uno solo.
- Punto de "sin leer" del admin en la lista de Consultas: lo último lo escribió el empleado y ningún admin abrió la consulta después (`visto_por_admin_en`). No es lo mismo que "espera respuesta", que sigue valiendo hasta que un admin responda o resuelva, aunque ya la haya abierto (es lo que cuenta el menú).

Origen: pedido de Baltazar del 25/11/2026. Quiere que las Consultas funcionen como una app de mensajería y que cada tarea tenga su propio chat.

## Decisiones (no cambiar sin hablarlo)

- **Tiempo real con Supabase Realtime.** El plan gratis lo incluye: 200 conexiones a la vez y 2 millones de mensajes por mes. Lo usamos **solo como timbre**: el aviso lleva el tipo y el id, nunca el texto. El navegador, al recibirlo, pide la pantalla de nuevo al servidor (`router.refresh()`), y los datos siguen viniendo con RLS como siempre.
- **Respaldo sin Realtime**: si el canal no conecta, el chat abierto se refresca cada 5 s con la pestaña visible. El resto del portal sigue como hoy.
- **Chat de una tarea**: escriben y leen **el asignado y cualquier admin**, los mismos que ya pueden ver la tarea.
- **"Visto"** debajo del último mensaje propio cuando la otra parte lo leyó. Del lado admin cuenta cualquier admin: hay un solo "visto por admin" por conversación.
- Texto plano, de 1 a 2000 caracteres, sin adjuntos. Los mensajes no se editan ni se borran. Nada de datos de afiliados, de salud ni de sueldos (aviso en pantalla, como hoy).
- Todo dentro del portal: nada de mails, push ni WhatsApp.
- Fuera de alcance: adjuntos, editar o borrar mensajes, grupos o chats entre empleados, "escribiendo…" y notificaciones fuera del portal.

## Contexto del código

- **Consultas**:
  - Migración `supabase/migrations/20261117150000_consultas.sql`: `reportes` y `reporte_mensajes`, las RPC `abrir_consulta`, `enviar_mensaje_consulta` y `marcar_consulta_leida`, y el freno `private.frenar_mensajes` de 30 por hora.
  - Código: `src/lib/consultas.ts`, `src/lib/consultas/{formato,textos}.ts`, `src/components/consultas/*` (`chat.tsx`, `caja-mensaje.tsx`, `refresco-chat.tsx`, `marcar-leida.tsx`) y las páginas `src/app/(portal)/consultas/*` y `src/app/(portal)/admin/reportes/*`.
- **Tareas**:
  - Migración `supabase/migrations/20261124120000_tareas.sql`: `tareas` y `tarea_eventos` (inmutable por trigger), `private.es_mi_tarea` y las RPC `crear_tareas`, `cambiar_estado_tarea` y `cambiar_plazo_tarea`.
  - Código: `src/lib/tareas.ts`, `src/lib/tareas/*` y `src/components/tareas/detalle.tsx` (`DetalleTareaVista`).
- **Avisos**:
  - `datosHoyDe` en `src/lib/novedades.ts`, que usa `avisosDeTareas` y `contarRespuestasNuevas`.
  - La tarjeta `src/components/novedades/recuadro-hoy.tsx` y las insignias del menú (`contadores` en `src/app/(portal)/layout.tsx`).
- **Cliente del navegador**: `createClientNavegador()` en `src/lib/supabase/navegador.ts`, que hoy solo se usa para subir recibos. CSP en `next.config.ts`, hoy con `connect-src 'self' <origen de Supabase>`.

## Diseño técnico

### Base: dos migraciones nuevas (no se editan las viejas)

**1. `<fecha>_mensajeria_consultas.sql`**
- `reportes`:
  - `visto_por_admin_en timestamptz`: null hasta que un admin la abre después del último mensaje del empleado;
  - `ultimo_extracto text`: los primeros 120 caracteres del último mensaje, en una sola línea, para la lista.
  - Se completan las filas existentes con el último mensaje de cada una.
- `enviar_mensaje_consulta` y `abrir_consulta` (o un trigger after insert en `reporte_mensajes`, la opción más simple) actualizan `ultimo_extracto`.
- `marcar_consulta_leida(p_reporte_id)`:
  - si lo llama el dueño, sigue como hoy (`visto_por_autor_en`);
  - si lo llama un admin que no es el dueño, pone `visto_por_admin_en = now()`;
  - cualquier otro recibe `consulta_no_encontrada` (o el código que ya use).
- **Timbre**: trigger after insert en `reporte_mensajes` que llama a `realtime.send(jsonb_build_object('tipo','consulta','id',reporte_id), 'nuevo', <topic>, true)`:
  - al dueño, topic `u:<perfil_id>`;
  - a los admins, topic `admins`.
- **Políticas en `realtime.messages`**, para `select` a `authenticated` y solo `extension = 'broadcast'`:
  - `realtime.topic() = 'u:' || auth.uid()::text`;
  - o `realtime.topic() = 'admins' and private.es_admin()`.
  - Sin `insert`: el navegador no puede mandar avisos.

**2. `<fecha>_tarea_mensajes.sql`**
- **Tabla `tarea_mensajes`**:
  - Columnas: `id` identity, `tarea_id` (references `tareas`, on delete restrict), `autor_id` (references `perfiles`, on delete restrict), `autor_nombre`, `de_admin bool`, `texto` (1 a 2000 caracteres y no vacío) y `creado_en`.
  - Índice `(tarea_id, creado_en)`.
  - Permisos: RLS, revoke all a anon y authenticated, y solo `grant select` a authenticated. Política: admin, o `private.es_activo()` y `private.es_mi_tarea(tarea_id)`.
  - Inmutable: triggers before update o delete y before truncate, como `tarea_eventos`.
- **Columnas nuevas en `tareas`**: `ultimo_mensaje_en`, `ultimo_mensaje_de` ('asignado' o 'admin', puede ser null), `visto_por_asignado_en` y `visto_por_admin_en`.
- **RPC `enviar_mensaje_tarea(p_tarea_id bigint, p_texto text)`**:
  - Solo el asignado activo o un admin; cualquier otro recibe `tarea_no_encontrada`. No se puede en una tarea `anulada` (`tarea_anulada`).
  - Limpia el texto con `private.limpiar_texto` y lo valida (`texto_invalido` o el código que use consultas).
  - Aplica el freno: 30 mensajes por hora por persona, sumando las dos tablas, `demasiados_mensajes`.
  - Bloquea la fila `for update` y actualiza `ultimo_mensaje_*`.
  - `de_admin` es true si quien escribe es admin y no es el asignado.
- **RPC `marcar_tarea_leida(p_tarea_id bigint)`**: el asignado actualiza `visto_por_asignado_en`; un admin que no es el asignado actualiza `visto_por_admin_en`.
- **Timbre**: trigger after insert que avisa a `u:<asignado_id>` y a `admins` con `{tipo:'tarea', id}`.
- Todo `security definer` con `set search_path = ''`, nombres calificados, `revoke execute ... from public, anon` y `grant` a authenticated, con `comment on`. Las RPC nuevas se suman a la lista de RPC públicas de `CLAUDE.md`.

**Pruebas de permisos** (`pruebas/permisos/probar.mjs`, PGlite): PGlite no trae el esquema `realtime`. La prueba arma un `realtime` de mentira, como ya hace con `storage`:
- la tabla `realtime.messages` (`topic`, `extension`, `payload`, `event`, `private`);
- las funciones `realtime.topic()` y `realtime.send(...)`, que inserta en esa tabla.

Con eso se comprueba:
- que el aviso llegue a los canales correctos y sin texto;
- que cada uno lea solo sus avisos, y `admins` solo los admins;
- quién escribe y lee cada chat;
- el no leído y el "visto" de cada lado;
- que los mensajes no se editan ni se borran;
- el freno;
- que en una tarea anulada no se puede escribir.

Lo que no prueba: el servicio Realtime de verdad. Eso se prueba en la base de pruebas.

### Pantallas

- **Chat compartido en `src/components/chat/`**: se mueve y generaliza lo de `src/components/consultas/` sin cambiar el aspecto de las burbujas.
  - Separador por día ("Hoy", "Ayer" o la fecha), con mensajes seguidos del mismo autor agrupados.
  - Salta solo al último mensaje al abrir y al llegar uno nuevo.
  - Caja fija abajo: en la compu, Enter envía y Shift+Enter hace salto de línea; en pantallas táctiles, Enter hace salto de línea y se envía con el botón.
  - Mensaje optimista con "Enviando…" (`useOptimistic`).
  - "Visto" debajo del último mensaje propio si la otra parte lo leyó.
  - `escucha-chat.tsx` reemplaza a `refresco-chat.tsx`: se suscribe al canal propio (y a `admins` si corresponde), llama a `router.refresh()` cuando el aviso es de esta conversación y, si el canal no está `SUBSCRIBED`, refresca cada 5 s con la pestaña visible.
  - Funciones puras en `src/lib/chat/*`: agrupar por día, decidir el "Visto", decidir si Enter envía. Tienen sus pruebas en `pruebas/chat/`.
- **Consultas con dos paneles**:
  - `/consultas` y `/consultas/[id]` comparten el esquema de dos paneles (`DosPaneles`, en cada ruta): a la izquierda, la lista (último extracto, hora y punto de no leído); a la derecha, el chat o "Elegí una consulta".
  - En el celular, la lista y el chat a pantalla completa, con "Volver".
  - Lo mismo en `/admin/reportes`, con los filtros de hoy y la ficha del autor plegable.
- **Tareas**:
  - En el detalle, panel "Conversación" con el chat. El Historial queda como está.
  - En las listas del empleado y del admin, "Abrir chat" con un punto si hay mensajes nuevos.
- **Avisos**:
  - "Tenés N mensajes nuevos en tus tareas" en Notificaciones del día y la campana, para el empleado y para los admins.
  - Insignia en el menú de Tareas.
- **Insignias en vivo**: el layout del portal escucha el mismo canal y hace `router.refresh()` con cualquier aviso, para que la campana se actualice sola.
- **CSP**: sumar `wss://<host de Supabase>` (y el `ws://` local si hiciera falta en desarrollo) a `connect-src`.

## Fases (un commit por fase)

0. Este plan.
1. Migración de Consultas, el `realtime` de mentira en `probar.mjs` y las pruebas.
2. Migración de Tareas y sus pruebas.
3. Chat compartido, Consultas con dos paneles, el timbre y la CSP.
4. Chat en Tareas y avisos.
5. Pruebas puras, prueba en el navegador y docs: `ESTADO_MENSAJERIA.md`, `PUBLICAR_MENSAJERIA.md`, README y `CLAUDE.md`.

## Cómo se prueba

- En cada fase, `npm run lint` y `npm run build` sin errores.
- Las pruebas de `pruebas/permisos` (456 más las nuevas), `pruebas/consultas`, `pruebas/tareas` y `pruebas/chat`.
- Navegador con datos inventados: empleado y admin, mandar y recibir, el "Visto", el chat de una tarea, y el celular a 390 px.
- El Realtime de verdad, en la base de pruebas, con dos navegadores.
- Publicar solo con OK: migraciones primero en pruebas y después en producción, antes del push a `main`.
