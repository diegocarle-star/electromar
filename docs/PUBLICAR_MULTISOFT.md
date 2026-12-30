# Capacitaciones de Multisoft y Asistente de Multisoft: cómo se publica

> **Publicado el 01/12/2026** (con el "sube todo y publica" de Agustín). `main` había avanzado a
> `08c2d1c` (Acerca del portal, sin migraciones), que era también el de producción: se unió en
> `multisoft` (sin conflictos; lint, tsc y build OK). También se unió `tareas` (`8438167`, solo
> docs). Pasos 6 a 9 hechos en `dsykufdkblyhpmjgumxc`. **Ojo con el historial:** las 5 migraciones
> se mandaron primero a la vez y 2 fallaron (choque de versión y `en_inicio` inexistente) y 2
> corrieron sin efecto o a medias; se volvieron a aplicar de a una, en orden, y el estado final
> coincide con los archivos (consultas a–d del paso 8 como lo esperado; Advisors: solo los WARN
> de siempre). En `supabase_migrations.schema_migrations` quedaron 7 filas para 5 archivos
> (`asistente_multisoft_enlace` y `asistentes_juntos` dos veces). **Lección: aplicar migraciones de
> a una, nunca en paralelo.** Paso 10: `git push origin multisoft:main` (`08c2d1c..df3297d`).
> Paso 11: deploy `dpl_H8QERbH1fDSvo9sZKDFxuE8Cwyia` "Ready", Runtime Errors vacío, `/login` 200,
> las rutas nuevas sin sesión mandan al login (307), CSP sigue. Paso 13: las 3 grabaciones
> cargadas y publicadas por SQL (ids 13 a 15, orden 10/20/30, títulos "Capacitación N -
> Multisoft (fecha)").
> **Falta:** pasos 12 y 14 (entrar con un usuario real y abrir el asistente con una cuenta que no
> sea la dueña del cuaderno).

**Escrito antes de ejecutar.** Nada de esto se hace sin el "publicá en producción" de Agustín.

Rama `multisoft`, que sale de `main` en `266036e` (01/12/2026). Trae 5 migraciones (ver
`docs/ESTADO_MULTISOFT.md` §1) que agregan una columna a `capacitaciones`, reemplazan
`guardar_capacitacion` y cambian filas de `herramientas`. Ninguna toca políticas.

## Antes de publicar

1. Agustín revisó lo pendiente de `docs/ESTADO_MULTISOFT.md` §3: el cuaderno abre con otra cuenta
   y las grabaciones no muestran datos reales.
2. Subir la rama (`git push -u origin multisoft`; no publica: solo `main` publica).
3. `git fetch` y `git merge-base --is-ancestor origin/main multisoft` (tiene que salir sin error).
   Si `main` avanzó, unirlo en `multisoft` y correr todo de nuevo.
4. `npm run lint`, `npx tsc --noEmit`, `npm run build`, `pruebas/permisos` (897 o más, 0 fallas) y
   `pruebas/capacitaciones` (55).
5. Vercel > Deployments: el commit de producción tiene que estar incluido en la rama. Y en la base
   de producción tienen que estar aplicadas todas las migraciones anteriores de `main` (la última
   es `20261130120000_buscar_herramientas`).

## Orden: migraciones primero, código después

Por qué: el código nuevo lee `capacitaciones.serie`; sin la columna, las capacitaciones no cargan.
Al revés anda: el portal de hoy con la base nueva sigue guardando (sin serie la función usa 'ia' al
crear y conserva la que había al editar). Lo único raro en el rato entre los dos pasos: en el
inicio de hoy la sección "General" puede subir arriba de las áreas (por el orden 1 y 2 de los
asistentes) y la lista vieja de capacitaciones no filtra por serie. Por eso el código va enseguida.

**Base de producción (`dsykufdkblyhpmjgumxc`):**

6. Antes: comprobar que no exista la columna y ver las herramientas que se van a tocar.

   ```sql
   select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'capacitaciones' and column_name = 'serie';  -- 0
   select slug, nombre, orden, destino is not null as con_destino from public.herramientas
    where slug in ('capacitaciones', 'dudas-infomedical', 'asistente-multisoft', 'multisoft');
   -- esperado: capacitaciones y dudas-infomedical; ni asistente-multisoft ni multisoft
   ```

7. Aplicar en orden, con el MCP `apply_migration` (nombre = el del archivo sin la fecha) o el SQL
   Editor con cada archivo entero:
   `20261201120000_capacitaciones_multisoft.sql`, `20261201130000_herramienta_multisoft.sql`,
   `20261201140000_asistente_multisoft_enlace.sql`, `20261201150000_capacitaciones_apartado.sql`,
   `20261201160000_asistentes_juntos.sql`.

8. Consultas de control:

   ```sql
   -- a) Todas las capacitaciones que había quedaron en 'ia'
   select serie, count(*) from public.capacitaciones group by serie;   -- solo 'ia'

   -- b) Herramientas
   select slug, nombre, orden, tipo, para_todos, activa, destino from public.herramientas
    where slug in ('capacitaciones', 'dudas-infomedical', 'asistente-multisoft', 'multisoft')
    order by orden;
   -- esperado: dudas-infomedical (1), asistente-multisoft (2, enlace, para_todos, activa,
   -- https://notebook.google.com/notebook/347e66ac-…), capacitaciones ("Capacitaciones"); sin 'multisoft'

   -- c) La columna en_inicio no quedó
   select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'herramientas' and column_name = 'en_inicio';  -- 0

   -- d) guardar_capacitacion sigue sin acceso anónimo y como security invoker
   select has_function_privilege('anon', 'public.guardar_capacitacion(bigint, jsonb)', 'execute') as anon,
          prosecdef from pg_proc where proname = 'guardar_capacitacion';   -- false, false
   ```

9. Advisors > Security: sin errores nuevos.

**Código:**

10. `git checkout main`, `git merge --ff-only multisoft` (tiene que ser fast-forward) y
    `git push origin main`. Vercel publica solo (`portal-usuarios`).
11. Revisar: deploy "Ready", Runtime Errors vacío, `/login` carga y `/capacitaciones`,
    `/capacitaciones/multisoft` y `/admin/capacitaciones` sin sesión mandan al login.

**Puesta en marcha:**

12. Con un admin: inicio con los dos asistentes juntos y "Capacitaciones"; las de IA siguen en
    Capacitaciones > Capacitaciones de IA con sus preguntas y resultados.
13. Cargar las 3 grabaciones (los links que pasó Agustín el 01/12) desde Capacitaciones >
    Capacitaciones de Multisoft > Nueva capacitación: primero como borrador, comprobar que se
    reproduzcan, después publicarlas.
14. Abrir el Asistente de Multisoft con un usuario que no sea el dueño del cuaderno.

## Si algo sale mal

- El código se vuelve atrás desde Vercel (Promote de un deploy anterior). La base nueva no rompe el
  código viejo (ver "Orden").
- Volver la base atrás (solo si hace falta): `update public.herramientas set orden = 900 where slug
  = 'dudas-infomedical'`, `update ... set nombre = 'Capacitaciones de IA' where slug =
  'capacitaciones'`, borrar la fila `asistente-multisoft`. La columna `serie` puede quedar: el
  código viejo no la usa. Si ya hay capacitaciones de Multisoft cargadas, borrarlas antes o van a
  aparecer mezcladas con las de IA.
