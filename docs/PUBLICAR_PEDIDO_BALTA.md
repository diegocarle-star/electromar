# Publicar: pedido de Baltazar (vencimientos, comunicados, buscador, adjuntos)

**Escrito antes de ejecutar.** Nada de esto se hace sin el "publicá en producción" de Agustín.
Producción: Supabase `dsykufdkblyhpmjgumxc` + Vercel `portal-usuarios` (push a `main` = deploy).

## Orden

Esta rama (`pedido-balta`) sale de `vencidas-avisos-cumple`, así que **primero se publica
`vencidas-avisos-cumple`** (pasos en `docs/PUBLICAR_VENCIDAS_AVISOS_CUMPLE.md`) y recién después
esta. Si se publican juntas, aplicar las cinco migraciones en orden por fecha:

1. `20261127120000_vencidas_avisos_cumple.sql`
2. `20261127180000_tareas_empresa.sql`
3. `20261128120000_comunicados_importante.sql`
4. `20261128140000_buscar.sql`
5. `20261128160000_adjuntos_chat.sql`

## Pasos

1. **Rama al día:** el commit del último deploy de producción (Vercel > Deployments) tiene que
   estar en esta rama (`git merge-base --is-ancestor <sha> HEAD`).
2. **Pruebas sin fallas:** `pruebas/permisos` (807), `pruebas/tareas` (162), `pruebas/novedades`
   (112), `pruebas/buscar` (25), `pruebas/chat` (64), `npm run lint`, `npx tsc --noEmit`,
   `npm run build`.
3. **Antes de la F4, en producción:** confirmar que `storage.objects` tiene `owner_id`, `owner`,
   `metadata` y `created_at`, y que no existe ya un bucket `chats`:
   ```sql
   select column_name from information_schema.columns
    where table_schema = 'storage' and table_name = 'objects'
      and column_name in ('owner', 'owner_id', 'metadata', 'created_at');
   select id from storage.buckets where id = 'chats';
   ```
4. **Aplicar las migraciones de esta rama, en orden y tal cual** (después de las de vencidas).
   Las tres solo agregan o recrean funciones con parámetros opcionales: el código viejo sigue
   andando (las funciones de mensajes aceptan la llamada vieja de 2 parámetros).
5. **Publicar el código:** Agustín hace el merge / push a `main`. Esperar "Ready" en Vercel.
6. **Controles en producción:**
   ```sql
   -- funciones: anon no, authenticated sí; buscar es security invoker
   select p.proname, p.prosecdef, has_function_privilege('anon', p.oid, 'execute') anon,
          has_function_privilege('authenticated', p.oid, 'execute') auth
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('buscar', 'enviar_mensaje_tarea', 'enviar_mensaje_consulta');
   -- una sola versión de cada función de mensajes (la de 5 parámetros)
   select proname, count(*) from pg_proc where proname in ('enviar_mensaje_tarea', 'enviar_mensaje_consulta') group by 1;
   -- bucket y tabla nueva
   select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'chats';
   select relrowsecurity from pg_class where relname = 'mensaje_adjuntos';
   select grantee, privilege_type from information_schema.role_table_grants where table_name = 'mensaje_adjuntos';
   ```
   Advisors > Security: los WARN de siempre (y `buscar` no aparece como `security definer`).
7. **En el portal:** Runtime Errors vacío; sin sesión, `/buscar` y `/adjuntos/<cualquier uuid>`
   mandan al login; con sesión, buscar algo y adjuntar una foto de prueba en una consulta propia.
8. **Avisarles** que los comunicados que piden confirmación y no confirmaron vuelven al inicio
   hasta que los confirmen (es a propósito).
9. Anotar el resultado en `docs/ESTADO_PEDIDO_BALTA.md`.

## Mantenimiento

- **Archivos huérfanos** (subidos y nunca mandados): en el SQL Editor,
  `select * from private.adjuntos_huerfanos();` y borrarlos desde Storage > chats. No hay cron.

## Si hubiera que volver atrás

- Volver a publicar el deploy anterior en Vercel: el código viejo anda con la base nueva.
- No borrar la tabla `mensaje_adjuntos` ni el bucket sin pensarlo: tienen archivos de la gente.
  Preguntar antes.
