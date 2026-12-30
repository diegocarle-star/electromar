# Mensajería: cómo se publica

> **Actualización 25/11/2026:** hecho en `portal-pruebas`. Las dos migraciones están aplicadas con el
> SQL Editor (anotadas en `supabase_migrations.schema_migrations`), las consultas de control a–f
> dieron lo esperado y Realtime se probó con el inspector de Supabase: el admin recibe en
> `admins`, un empleado no puede entrar a `admins` y recibe en su `u:<id>`. Detalle en
> `docs/ESTADO_MENSAJERIA.md` §2.
>
> **Producción, también 25/11/2026 (con el OK de Agustín):** hechos los pasos 3 y 4. Migraciones
> aplicadas y controladas, Advisors sin errores, PR #17 unido a `main` (`a4bbf3d`) y deploy
> "success". La CSP de producción ya trae el `wss://`. Detalle en `docs/ESTADO_MENSAJERIA.md` §4.
> Queda la prueba con dos personas reales.

**Escrito antes de ejecutar.** Nada de esto se hace sin el OK de Agustín.

La mensajería (Consultas como chat en vivo y un chat en cada tarea) está en la rama `mensajeria`
(25/11/2026). Trae **dos migraciones**, que solo agregan cosas:

1. `supabase/migrations/20261125200000_mensajeria_consultas.sql`
2. `supabase/migrations/20261125210000_tarea_mensajes.sql`

Estado y pruebas: `docs/ESTADO_MENSAJERIA.md`.

## Orden: migraciones primero, código después

Por qué: las migraciones agregan columnas, una tabla, funciones y políticas nuevas, y cambian dos
funciones que ya existían (`marcar_consulta_leida` y `private.frenar_mensajes`) de una forma que
no rompe al código viejo. Así, el código que hoy está en producción sigue andando con la base
nueva. Al revés no: el código nuevo pide las columnas nuevas, la tabla `tarea_mensajes` y las RPC
`enviar_mensaje_tarea` y `marcar_tarea_leida`, y sin la base nueva Consultas y Tareas fallan.

## Antes de empezar

1. Que Agustín haya subido la rama (`git push -u origin mensajeria`) y revisado lo que falta
   probar en `docs/ESTADO_MENSAJERIA.md` §2 ("No probado").
2. `git fetch` y `git merge-base --is-ancestor origin/main mensajeria` (tiene que salir sin
   error). Si `main` avanzó, unirlo en la rama y correr todo de nuevo.
3. `npm run lint`, `npm run build` y las pruebas: `pruebas/permisos` (596 o más, 0 fallas),
   `pruebas/chat` (37), `pruebas/consultas` (61) y `pruebas/tareas` (108).

## Paso 1: base de pruebas (`portal-pruebas`, `cpdzdonxgoqxcuabdezy`)

Aplicar las dos migraciones **en orden** (MCP `apply_migration` con los nombres
`mensajeria_consultas` y `tarea_mensajes`, o el SQL Editor con cada archivo entero).

**Revisar antes** (que no estén ya aplicadas):

```sql
select
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'reportes' and column_name = 'ultimo_extracto') as consultas_ya,
  to_regclass('public.tarea_mensajes') as tarea_mensajes;
-- esperado: false y null
```

**Consultas de control** después de aplicar:

```sql
-- a) Columnas nuevas
select table_name, column_name from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'reportes' and column_name in ('visto_por_admin_en', 'ultimo_extracto'))
     or (table_name = 'tareas' and column_name in ('ultimo_mensaje_en', 'ultimo_mensaje_de',
                                                    'visto_por_asignado_en', 'visto_por_admin_en')))
 order by 1, 2;
-- esperado: 2 filas de reportes (tras la migración 1) y 4 de tareas (tras la 2)

-- b) La tabla nueva: RLS, política y permisos (tras la migración 2)
select c.relname, c.relrowsecurity as rls,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas,
       has_table_privilege('anon', c.oid, 'select') as anon_lee,
       has_table_privilege('authenticated', c.oid, 'insert') as inserta,
       has_table_privilege('authenticated', c.oid, 'update') as edita,
       has_table_privilege('authenticated', c.oid, 'delete') as borra
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relname = 'tarea_mensajes';
-- esperado: rls = true, politicas = 1, anon_lee / inserta / edita / borra = false

-- c) Políticas de Realtime (tras la migración 1)
select policyname, cmd, roles from pg_policies
 where schemaname = 'realtime' and tablename = 'messages';
-- esperado: tiene que estar la política de select para authenticated ("realtime: escuchar mi
-- canal de consultas o admins"); no tiene que haber ninguna de insert (puede haber otras
-- políticas propias de Supabase: no son de estas migraciones)

-- d) Quién ejecuta las funciones
select n.nspname, p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as con_sesion
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'public' and p.proname in ('enviar_mensaje_tarea', 'marcar_tarea_leida', 'marcar_consulta_leida'))
    or (n.nspname = 'private' and p.proname in ('tocar_timbre', 'extracto_mensaje', 'al_crear_mensaje_consulta',
                                                'al_crear_mensaje_tarea', 'tarea_mensaje_inmutable', 'frenar_mensajes'));
-- esperado: anon = false en todas; con_sesion = true solo en las tres de public

-- e) Los disparadores
select tgname from pg_trigger
 where not tgisinternal
   and tgname in ('al_crear_mensaje_consulta', 'al_crear_mensaje_tarea',
                  'tarea_mensajes_no_se_editan', 'tarea_mensajes_no_se_vacian');
-- esperado: las 4 filas (las dos primeras avisan, las otras dos frenan editar, borrar y vaciar)

-- f) Que no haya funciones de más: RPC públicas que ejecuta alguien con sesión (o anon)
-- y que NO están en la lista de CLAUDE.md
select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as con_sesion
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and (has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('authenticated', p.oid, 'execute'))
   and p.proname not in ('guardar_capacitacion', 'responder_capacitacion',
       'empleados_para_recibos', 'publicar_lote', 'agregar_recibo_publicado', 'marcar_recibo_visto',
       'registrar_descarga', 'abrir_consulta', 'enviar_mensaje_consulta', 'marcar_consulta_leida',
       'cumpleanos_proximos', 'crear_tareas', 'cambiar_estado_tarea', 'cambiar_plazo_tarea',
       'enviar_mensaje_tarea', 'marcar_tarea_leida');
-- esperado: ninguna fila (si aparece alguna, no seguir: avisar a Agustín cuál es)
```

**Advisors > Security:** sin errores nuevos. Los avisos esperados son los de las funciones
`security definer` de las RPC públicas (ahora también `enviar_mensaje_tarea` y
`marcar_tarea_leida`) y "Leaked password protection".

Si `create policy ... on realtime.messages` falla, puede ser que el esquema `realtime` no esté
disponible en ese proyecto: avisar a Agustín antes de seguir.

## Paso 2: comprobar Realtime en `portal-pruebas` (antes de producción)

Es lo que **no** se pudo probar en la PC (ver `ESTADO_MENSAJERIA.md`).

1. En el panel de Supabase, **Realtime > Settings**: revisar si hay algo que habilitar para los
   canales **privados** y anotar lo que se vea. *No sé con certeza qué opciones muestra esa
   pantalla para este proyecto: es un paso a revisar, no una instrucción.*
2. `.env.local` apuntando a `portal-pruebas` y `npm run dev`.
3. Dos navegadores (o uno normal y uno privado): uno con el empleado y otro con el admin
   (usuarios de `CLAUDE.local.md`).
4. Un mensaje de uno tiene que llegar al otro **en menos de 1 s y sin recargar**, en Consultas y
   en el chat de una tarea. Si tarda unos 5 s, está andando el respaldo y Realtime **no**
   conectó.
5. En la consola del navegador no tiene que haber errores de WebSocket ni de CSP.

Si no pasa, no seguir a producción: avisar a Agustín.

## Paso 3: base de producción (`dsykufdkblyhpmjgumxc`)

Solo con el OK de Agustín y después de que el paso 2 anduvo. Repetir el paso 1 sobre
`dsykufdkblyhpmjgumxc`: revisar antes, aplicar las dos migraciones en orden, correr las consultas
de control y mirar Advisors.

La CSP no se toca a mano: `next.config.ts` arma el `wss://` desde la variable de entorno de
Supabase del entorno. Comprobar en Vercel que la variable de producción apunta al proyecto de
producción y, ya publicado, que el encabezado `Content-Security-Policy` de una página incluye
`wss://dsykufdkblyhpmjgumxc.supabase.co`.

## Paso 4: código

Lo hace **Agustín** (el push de la rama y el merge no los hace Claude):

1. Vercel > Deployments: el commit de producción tiene que estar incluido en la rama
   `mensajeria` (para no pisar una versión más nueva).
2. Subir la rama, unirla a `main` (fast-forward si se puede) y `git push origin main`: Vercel
   publica solo (`portal-usuarios`).
3. Revisar: deploy "Ready", Runtime Errors vacío, `/login` carga, y `/consultas` y `/tareas` sin
   sesión mandan al login.
4. Con un usuario real, un mensaje de prueba entre dos personas (sin datos de afiliados ni de
   sueldos) y revisar que llegue sin recargar.

## Si algo sale mal

**El código vuelve atrás sin problema:** Vercel > Deployments > un deploy anterior > Instant
Rollback. El código viejo funciona con la base nueva. Esto sale de leer las dos migraciones:

- Las columnas nuevas de `reportes` y `tareas` y la tabla `tarea_mensajes` solo se agregan. El
  código viejo (de Consultas y de Tareas) pide sus columnas por nombre, no con `select *`, así que no se entera
  de las nuevas; y escribe por las RPC, que no cambiaron de firma.
- El disparador nuevo en `reporte_mensajes` mantiene el extracto y avisa por Realtime; si el
  aviso falla, el mensaje se guarda igual (`private.tocar_timbre` atrapa el error).
- Dos funciones existentes cambiaron, y para el código viejo da casi igual: `marcar_consulta_leida`
  para el dueño hace lo mismo que antes (y si un admin abre una consulta ajena ahora marca
  `visto_por_admin_en`, que el código viejo no lee), y `private.frenar_mensajes` ahora suma también
  `tarea_mensajes` al límite de 30 por hora.

**La base no tiene "marcha atrás" escrita:** las migraciones no traen un archivo para deshacerlas.
Si hiciera falta sacarlas, habría que escribirlo (borrar los disparadores, las funciones, las
políticas de `realtime.messages`, las columnas nuevas y la tabla `tarea_mensajes`) y probarlo
antes en `portal-pruebas`. Con mensajes ya cargados en `tarea_mensajes`, no se pueden borrar fila
por fila: el disparador de inmutabilidad lo frena a propósito. Lo más simple es dejar la base como
está: no molesta al código viejo.
