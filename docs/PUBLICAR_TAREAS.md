# Tareas: cómo se publica

> **Actualización 25/11/2026 (con el "publicá en producción" de Agustín):** hechos los pasos 2, 4
> y 5 a 8. Vercel producción estaba en `836e7aa` (incluido en `tareas`); en la base de
> producción no existían las tablas, sí la migración de seguridad (2 disparadores, sin
> `marcar_clave_cambiada`) y la herramienta de cuadros. Migración aplicada con el MCP
> (`apply_migration`, nombre `tareas`) y controlada: las 5 consultas del paso 7 dieron lo
> esperado (RLS y 1 política por tabla; `anon` no lee; nadie inserta ni edita; solo las 3 RPC y
> `es_mi_tarea` con sesión; los 2 disparadores; `hora_ar` = 03:30 UTC; 0 tareas). Advisors >
> Security: solo los WARN esperados. `tareas` unida a `main` (fast-forward) en esta PC.
> **Publicado el 25/11/2026:** Agustín subió `main` (`515ce45`) y Vercel lo publicó en producción
> ("Ready", `dpl_3cDGQKZyNhd8XvronyqELUz27DKV`). Paso 10 comprobado: Runtime Errors vacío,
> `/login` carga (200) y `/tareas`, `/tareas/1`, `/admin/tareas` y `/admin/tareas/registro` sin
> sesión mandan al login (307); la cabecera `Content-Security-Policy` sigue.
> **Falta:** los pasos 11 y 12 (entrar con un admin real y la primera tarea real).

**Escrito antes de ejecutar.** Nada de esto se hace sin el "publicá en producción" de Agustín.

Tareas está en la rama `tareas`, que sale de `main` en `836e7aa` (25/11/2026). Trae una migración
nueva (`20261124120000_tareas.sql`) que **solo agrega** cosas: dos tablas, sus políticas, tres
RPC y funciones auxiliares en `private`. No cambia nada de lo que ya existe.

## Antes de publicar

1. Que Agustín haya subido la rama (`git push -u origin tareas`) y revisado lo que falta probar
   en `docs/ESTADO_TAREAS.md` §2 ("No probado").
2. `git fetch` y ver si `origin/main` sigue en `836e7aa`
   (`git merge-base --is-ancestor origin/main tareas` tiene que salir sin error). Si avanzó, unir
   `main` en `tareas` y correr todo de nuevo.
3. `npm run lint`, `npx tsc --noEmit`, `npm run build`, `pruebas/permisos` (456 o más, 0 fallas),
   `pruebas/tareas` (82) y `pruebas/novedades` (79).
4. Vercel > Deployments: el commit de producción tiene que estar incluido en la rama.

## Orden: migración primero, código después

Por qué: la migración solo agrega, así que el código que hoy está en producción sigue andando con
la base nueva. Al revés no: el código nuevo sin la base nueva muestra "Mis tareas" y "Tareas" en
el menú, esas pantallas muestran "No se pudieron cargar…" y la tarjeta del día muestra el aviso
de "no se pudo cargar todo" a todos.

**Base de producción (`dsykufdkblyhpmjgumxc`):**

5. Revisar antes que no existan `public.tareas` ni `public.tarea_eventos`:

   ```sql
   select to_regclass('public.tareas') as tareas, to_regclass('public.tarea_eventos') as eventos;
   -- las dos tienen que dar null
   ```

6. Aplicar `supabase/migrations/20261124120000_tareas.sql` (MCP `apply_migration` con nombre
   `tareas` sobre `dsykufdkblyhpmjgumxc`, o el SQL Editor con el archivo entero).

7. Consultas de control después de aplicar:

   ```sql
   -- a) RLS, políticas y permisos de las tablas
   select c.relname, c.relrowsecurity as rls,
          (select count(*) from pg_policies p where p.tablename = c.relname) as politicas,
          has_table_privilege('anon', c.oid, 'select') as anon_lee,
          has_table_privilege('authenticated', c.oid, 'insert') as inserta,
          has_table_privilege('authenticated', c.oid, 'update') as edita
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('tareas', 'tarea_eventos');
   -- esperado: rls = true, politicas = 1, anon_lee / inserta / edita = false en las dos

   -- b) Quién ejecuta las funciones
   select p.proname,
          has_function_privilege('anon', p.oid, 'execute') as anon,
          has_function_privilege('authenticated', p.oid, 'execute') as con_sesion
     from pg_proc p
    where p.proname in ('crear_tareas', 'cambiar_estado_tarea', 'cambiar_plazo_tarea',
                        'anotar_evento_tarea', 'hora_ar', 'motivo_valido', 'es_mi_tarea',
                        'tarea_evento_inmutable');
   -- esperado: anon = false en todas; con_sesion = true solo en las tres RPC y es_mi_tarea

   -- c) Los disparadores del historial
   select tgname from pg_trigger where tgrelid = 'public.tarea_eventos'::regclass and not tgisinternal;
   -- esperado: tarea_eventos_no_se_editan y tarea_eventos_no_se_vacian

   -- d) La hora de Argentina
   select private.hora_ar(timestamp '2026-11-25 00:30');
   -- esperado: 2026-11-25 03:30:00+00

   -- e) Arranca vacía
   select count(*) from public.tareas;   -- 0
   ```

8. Advisors > Security: sin errores. Los WARN esperados son los de las funciones
   `security definer` de las RPC públicas (ahora también `crear_tareas`,
   `cambiar_estado_tarea` y `cambiar_plazo_tarea`) y "Leaked password protection".

**Código:**

9. `git checkout main`, `git merge --ff-only tareas` (tiene que ser fast-forward) y
   `git push origin main`. Vercel publica solo (`portal-usuarios`).
10. Revisar: deploy "Ready", Runtime Errors vacío, `/login` carga, y `/tareas` y `/admin/tareas`
    sin sesión mandan al login.

**Puesta en marcha (sin datos de prueba en producción):**

11. Con un admin real: "Tareas" en el menú, "Registro por persona" vacío, la tarjeta del día sin
    el aviso de error.
12. La primera tarea real la crea Eduardo o Azul (o quien decidan), con datos de verdad y sin
    datos de afiliados ni de salud.

## Si algo sale mal

- El código se vuelve atrás desde Vercel (Promote de un deploy anterior). La base puede quedar
  con las tablas nuevas: el código viejo no las usa.
- Para sacar la migración (solo si no se cargó ninguna tarea real): borrar en este orden las
  funciones públicas, las tablas `tarea_eventos` y `tareas` y las funciones de `private` que
  crea el archivo. Con tareas reales cargadas, **no**: el historial no se puede borrar a
  propósito.
