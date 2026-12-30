# Novedades: cómo se publica

> **Actualización 19/11/2026: ya está publicado.** El 18/11 se subió a `main` el código de
> recibos, novedades y el rediseño juntos (`f01af62` → `37ccfcf`), y Vercel lo publicó.
> Comprobado en el portal publicado, con un usuario admin: "Novedades" y el panel "Notificaciones
> del día" cargan sin el aviso de error que aparece cuando no pueden leer las tablas, así que la
> migración de novedades está aplicada en producción.
> **No comprobado desde el código:** el paso 8 (RLS y Advisors), las pruebas con clics de
> "Antes de publicar" y la puesta en marcha (pasos 12 a 14: al 19/11 no hay comunicados,
> efemérides ni cumpleaños cargados). Lo que sigue queda como registro de cómo se planeó.

**Escrito, no ejecutado.** Nada de esto se hace sin el "publicá en producción" de Agustín.

Novedades está en la rama `recibos-y-notificaciones`, que sale de `recibos` (decisión de Agustín
del 17/11/2026: `main` todavía no tiene recibos). Por eso **publicar novedades es publicar también
recibos**: van juntos, en este orden.

## Antes de publicar

1. Las pruebas con clics que quedaron para el final del proyecto, en la base de pruebas:
   - las de recibos (`docs/ESTADO_RECIBOS.md` §9),
   - las de consultas (`docs/ESTADO_CONSULTAS.md` §5.A),
   - las de novedades (`docs/ESTADO_NOVEDADES.md` §2, "Falta probar con clics").
2. `git fetch` y comprobar que `origin/main` sigue en el commit del que salió `recibos`
   (`f01af62`). Si avanzó, unir `main` en `recibos-y-notificaciones` y correr todo de nuevo.
3. Pruebas: `pruebas/permisos` (348 o más, 0 fallas), `pruebas/recibos`, `pruebas/consultas`,
   `pruebas/novedades`, `npm run lint` y `npm run build`.
4. Vercel > Deployments: el commit de producción tiene que estar incluido en la rama
   (`git merge-base --is-ancestor <commit> recibos-y-notificaciones`).

## Orden: migraciones primero, código después

Por qué: las dos migraciones (recibos y novedades) **solo agregan** cosas (tablas, funciones y
políticas nuevas; recibos además una columna con valor por defecto). No cambian nada de lo que
ya existe, así que el código que hoy está en producción sigue andando con la base nueva. Al
revés no: el código nuevo sin la base nueva muestra "Mis recibos" y el recuadro "Hoy" a todos, y
esas partes fallan (el recuadro muestra "No se pudo cargar todo", el resto del inicio anda).

**Base de producción (`dsykufdkblyhpmjgumxc`):**

5. Revisar antes: no existen `recibos`, `recibo_lotes`, `recibo_eventos`, `permiso_eventos`,
   `comunicados`, `comunicado_lecturas`, `efemerides` ni `cumpleanos`.
6. Aplicar `20261117120000_recibos.sql` (detalle en `docs/PUBLICAR_RECIBOS.md`, paso B).
7. Aplicar `20261117200000_novedades.sql` (MCP `apply_migration` con nombre `novedades`, o SQL
   Editor).
8. Revisar después: ninguna tabla sin RLS; Advisors > Security sin errores (los WARN esperados son
   los de las funciones `security definer` de las RPC públicas, ahora también
   `cumpleanos_proximos`, y "Leaked password protection").
9. **No** correr `pruebas/novedades/datos-prueba.sql` (es solo para pruebas; además se frena solo
   si no encuentra `admin.pruebas`).

**Código:**

10. `git checkout main`, `git merge --ff-only recibos-y-notificaciones` (tiene que ser
    fast-forward) y `git push origin main`. Vercel publica solo (`portal-usuarios`).
11. Revisar: deploy "Ready", Runtime Errors vacío, `/login` carga, `/novedades` y
    `/admin/novedades` sin sesión mandan al login.

**Puesta en marcha (sin datos de prueba en producción):**

12. Cumpleaños: cargarlos solo con el OK de cada persona.
13. Efemérides: las carga Baltazar desde el portal (no inventar fechas de días mundiales).
14. Primer comunicado: se puede escribir y **dejar en borrador** para ver cómo queda; un
    publicado ya no se borra (solo se archiva). Publicar solo uno de verdad.

## Si algo sale mal

- **Falla el código** después del paso 10: Vercel > Deployments > el deploy anterior > **Instant
  Rollback**. La base puede quedar como está: el código viejo no usa nada de lo nuevo.
- **Falla una migración a mitad de camino:** no reintentar a ciegas. Ver qué quedó con las
  consultas del paso 5, corregir en pruebas y, si quedó algo a medias, sacarlo con la parte que
  corresponda del SQL de abajo (o del de `docs/PUBLICAR_RECIBOS.md`).
- **Hay que sacar novedades de la base del todo** (solo si se abandona el módulo; se pierden los
  comunicados, lecturas, efemérides y cumpleaños cargados). Probado en PGlite el 17/11 con los
  datos de prueba cargados: no queda nada de novedades, `perfiles` se sigue editando, un usuario
  se puede borrar, y recibos y consultas quedan intactos. Va como **migración nueva** y primero
  se prueba en la base de pruebas:

  ```sql
  drop function if exists public.cumpleanos_proximos(integer);
  drop table if exists public.comunicado_lecturas, public.comunicados, public.efemerides, public.cumpleanos;
  drop function if exists private.controlar_comunicado();
  drop function if exists private.anotar_carga_cumpleanos();
  drop function if exists private.comunicado_publicado(bigint);
  drop function if exists private.proxima_fecha(smallint, smallint, date);
  drop function if exists private.fecha_en_anio(smallint, smallint, integer);
  drop function if exists private.dia_mes_valido(smallint, smallint);
  drop function if exists private.hoy_ar();
  ```
