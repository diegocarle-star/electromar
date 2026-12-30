# Publicar: vencidas bloqueadas, notificaciones leídas y mi cumpleaños

**Escrito antes de ejecutar.** Nada de esto se hace sin el "publicá en producción" de Agustín.
Producción: Supabase `dsykufdkblyhpmjgumxc` + Vercel `portal-usuarios` (push a `main` = deploy).

## Lo que hay que saber antes

- La migración **reemplaza** `cambiar_estado_tarea`, `cambiar_plazo_tarea` y `cumpleanos_proximos`.
  Apenas se aplica, **todas las tareas que ya estén vencidas quedan bloqueadas** para quien las
  tiene, y nadie puede habilitarlas hasta que alguien tenga el permiso.
- Entre aplicar la migración y que Vercel publique el código nuevo (~1 o 2 minutos), la pantalla
  vieja va a mostrar "Marcar completada" y "Cambiar plazo" en una vencida y la base lo va a rechazar
  ("No se pudo guardar"). Es esperable: aplicar y publicar enseguida.
- El código nuevo lee `habilita_vencidas` y `avisos_leidos`: si se publicara **sin** la migración,
  no se rompe el login (se leen aparte y, si fallan, cuenta como "sin permiso" y "nada leído"), pero
  tareas y cumpleaños pedirían columnas que no existen. **Primero la migración, después el push.**
- El permiso se da **por SQL** la primera vez: la pantalla vieja de Usuarios todavía no tiene la
  casilla, y nadie se lo puede dar a sí mismo desde el portal.

## Pasos

1. **Que la rama esté al día.** En Vercel > Deployments, anotar el commit del último deploy de
   producción y comprobar que está en esta rama (`git merge-base --is-ancestor <sha> HEAD`). Si `main`
   avanzó, actualizar la rama y volver a correr las pruebas.
2. **Pruebas** (todas sin fallas): `pruebas/permisos` (726), `pruebas/tareas` (149),
   `pruebas/novedades` (102), `npm run lint`, `npx tsc --noEmit`, `npm run build`.
3. **Antes de aplicar, ver qué tareas vencidas hay en producción** (para avisarle a Azul cuáles va
   a tener que habilitar):
   ```sql
   select t.id, t.titulo, p.nombre, t.vence_en at time zone 'America/Argentina/Buenos_Aires' as vencio
     from public.tareas t join public.perfiles p on p.id = t.asignado_id
    where t.estado in ('pendiente', 'bloqueada') and t.vence_en < now()
    order by t.vence_en;
   ```
4. **Confirmar los nombres de los checks** que la migración borra (tienen que salir estos 5:
   `permiso_eventos_permiso_check`, `tarea_eventos_check`, `tarea_eventos_check1`,
   `tarea_eventos_check2`, `tarea_eventos_tipo_check`):
   ```sql
   select conname from pg_constraint
    where conrelid in ('public.tarea_eventos'::regclass, 'public.permiso_eventos'::regclass) and contype = 'c'
    order by 1;
   ```
   Si alguno se llama distinto, **parar**: la migración fallaría a mitad de camino.
5. **Aplicar las dos migraciones, en orden y tal cual** (SQL Editor o MCP sobre `dsykufdkblyhpmjgumxc`):
   `20261127120000_vencidas_avisos_cumple.sql` y después `20261127180000_tareas_empresa.sql`. La
   segunda reemplaza `crear_tareas` (suma `p_empresa` opcional: el código viejo sigue creando tareas,
   "Sin asignar") y agrega `cambiar_empresa_tarea`. Las tareas que ya existen quedan "Sin asignar".
6. **Darle el permiso a Azul** (y a Eduardo cuando tenga usuario). Por SQL, porque la pantalla vieja
   no tiene la casilla; queda en `permiso_eventos` como hecho "por fuera del portal":
   ```sql
   update public.perfiles set habilita_vencidas = true where usuario = '<usuario de Azul>' returning usuario;
   ```
7. **Publicar el código:** Agustín hace el merge / push a `main`. Esperar "Ready" en Vercel.
8. **Controles en producción:**
   ```sql
   -- columnas y permiso
   select usuario, habilita_vencidas from public.perfiles where habilita_vencidas;
   -- funciones: anon no, authenticated sí
   select p.proname, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('habilitar_tarea_vencida', 'tareas_para_habilitar', 'cambiar_estado_tarea', 'cambiar_plazo_tarea', 'cumpleanos_proximos', 'crear_tareas', 'cambiar_empresa_tarea');
   -- una sola crear_tareas (la de 5 parámetros)
   select count(*) from pg_proc where proname = 'crear_tareas';
   -- avisos_leidos con RLS y sin nada para anon
   select relrowsecurity from pg_class where relname = 'avisos_leidos';
   select grantee, privilege_type from information_schema.role_table_grants where table_name = 'avisos_leidos';
   ```
   Advisors > Security: solo los WARN de siempre (ahora 2 RPC más en la lista de `security definer`).
9. **En el portal:** Runtime Errors de Vercel vacío; entrar con Azul: ve "Vencidas para habilitar" en
   el menú y puede habilitar una; un empleado ve sus vencidas como "Bloqueada · venció el plazo".
10. Anotar el resultado en `docs/ESTADO_VENCIDAS_AVISOS_CUMPLE.md` y en el plan.

## Si hubiera que volver atrás

- Lo más rápido, si molesta el bloqueo: habilitar las tareas trabadas (Azul) o volver a publicar el
  deploy anterior en Vercel (el código viejo sigue andando con la base nueva, salvo el bloqueo).
- Deshacer la migración entera **no** se recomienda sin pensarlo: borra `avisos_leidos` y los eventos
  `habilitada` del historial (que no se borra a propósito). Si hiciera falta, preguntar antes.
