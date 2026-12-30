# Recibos de sueldo: qué falta para usarlo de verdad

> **Actualización 19/11/2026: el paso B ya se hizo.** El 18/11 se subió a `main` el código de
> recibos, novedades y el rediseño juntos (`f01af62` → `37ccfcf`), y Vercel lo publicó.
> Comprobado en el portal publicado, con un usuario admin: "Mis recibos" carga sin el aviso de
> error que aparece cuando no puede leer las tablas, así que la migración de recibos está
> aplicada en producción. Tampoco aparece el cartel de "Datos de ejemplo" (`RECIBOS_DEMO` no está
> cargada, paso 8).
> **No comprobado desde el código:** los controles del paso 7 (bucket privado, políticas,
> Advisors), la puesta en marcha (pasos 11 a 13) y las pruebas con clics del paso A que habían
> quedado para el final. Lo que sigue queda como registro de cómo se planeó.

Estado al 17/11/2026: el paso A está **hecho en parte** (ver abajo). El paso B **no se ejecutó**:
producción no tiene la migración de recibos y `main` no tiene el código. Cada paso de B se hace
solo con el OK explícito de Agustín ("publicá en producción").

El orden importa: **primero probar en la base de pruebas** (paso A), después producción
(paso B). Y antes de cargar recibos **reales**, lo de la sección C.

---

## A. Probar de punta a punta en un Supabase de pruebas (recomendado antes que nada)

**Estado (17/11/2026):** los pasos 1 a 5 están hechos (proyecto `portal-pruebas`,
`cpdzdonxgoqxcuabdezy`; migraciones, Edge Function, `.env.local` y usuarios inventados). Del
paso 6 están verificados la subida, el rechazo de más de 4 MB, los nombres neutros en Storage,
quitar, asignar, publicar, el empleado abriendo y descargando, los eventos y quién ve qué (en la
base). **Falta con clics:** el 404 con un recibo ajeno (empleado y admin), bajar directo de
Storage, agregar a una publicada, desactivar, el seguimiento y el celular. Queda para el final del
proyecto (decisión de Agustín). Detalle en `docs/ESTADO_RECIBOS.md` §9. El paso 7 no aplica: la
base de pruebas se queda.

Por qué: lo único que no se pudo probar es el Storage real (subir, bajar y borrar un PDF de
verdad) y la migración contra un Supabase real. PGlite no tiene Storage.

1. Crear un **proyecto nuevo** de Supabase solo para pruebas (es crear algo en la cuenta de la
   empresa: lo decide Agustín). Plan gratuito alcanza.
2. Aplicarle **todas** las migraciones de `supabase/migrations/`, en orden (con
   `supabase db push` apuntando a ese proyecto, o pegándolas en el SQL Editor una por una).
   - Confirmar que la de recibos (`20261117120000_recibos.sql`) corre entera. Ojo con dos
     cosas que PGlite no pudo comprobar: el `insert into storage.buckets` y los
     `create policy ... on storage.objects`.
   - Después: Advisors > Security sin errores.
3. Desplegar la Edge Function `admin-usuarios` en ese proyecto (para poder crear usuarios).
4. Crear un `.env.local` **aparte** (por ejemplo, copiar el actual a `.env.local.produccion` y
   dejar el nuevo apuntando al proyecto de pruebas), **sin** `RECIBOS_DEMO`.
5. Crear usuarios inventados: un admin, una persona de liquidación (no admin) y dos empleados.
   Al admin le da "Puede cargar recibos" a liquidación desde Usuarios.
6. Generar PDF **inventados** (nombres e importes falsos) y recorrer esta lista:

   - [ ] Liquidación crea una carga, sube 3 PDF (uno con nombre `usuario_mes.pdf`, uno sin
         nombre reconocible, uno de más de 4 MB → tiene que rechazarlo).
   - [ ] En Storage > `recibos` aparecen los archivos bajo `lotes/<id>/<uuid>.pdf` (sin nombres
         de personas).
   - [ ] Asigna, quita uno (el archivo desaparece de Storage) y publica.
   - [ ] El empleado entra, ve "Recibo nuevo", lo abre y lo descarga (compu y celular). Pasa a
         "Visto". En el seguimiento de liquidación figura que lo abrió.
   - [ ] El otro empleado **no** puede abrir el recibo del primero pegando la dirección
         `/recibos/<id>/pdf` → 404.
   - [ ] El admin **sin** el permiso tampoco (404), y no ve "Cargar recibos".
   - [ ] Liquidación agrega el recibo de alguien que faltaba; ese empleado lo ve al momento.
   - [ ] Con la sesión de un empleado, desde la consola del navegador o Postman, intentar
         bajar directo de Storage un archivo ajeno → tiene que fallar.
   - [ ] Desactivar a un empleado → deja de ver sus recibos.
   - [ ] Tabla `recibo_eventos`: quedaron subidas, asignaciones, publicación, agregado, vistas y
         descargas. Tabla `permiso_eventos`: quedó el cambio del permiso.
7. Si todo da bien, borrar el proyecto de pruebas o dejarlo pausado.

## B. Pasar a producción (cuando A esté bien)

Orden final: **migración primero, código después.** Por qué en ese orden: la migración es
**puramente aditiva** (una columna nueva con valor por defecto, tablas, funciones y políticas
nuevas, y un trigger que solo se activa si cambia esa columna). No toca nada de lo que ya existe,
así que el código que hoy está en producción sigue andando con la base nueva. Al revés no: el
código nuevo sin la migración muestra "Mis recibos" a todos y esa pantalla falla.

Nada de esto se hace sin el "publicá en producción" de Agustín.

**Antes de empezar**

1. Lo que falta del paso A, hecho y sin problemas (y los controles 5.A de consultas,
   `docs/ESTADO_CONSULTAS.md`).
2. En la rama `recibos`: `git fetch` y comprobar que `origin/main` sigue en el commit que se unió
   (`f01af62`). Si `main` avanzó, volver a unir `main` en `recibos` y correr todo de nuevo.
3. `pruebas/permisos` (252 o más, 0 fallas), `pruebas/recibos`, `pruebas/consultas`,
   `npm run lint` y `npm run build`.
4. Vercel > Deployments: el commit del deploy de producción tiene que estar incluido en
   `recibos` (`git merge-base --is-ancestor <commit> recibos`). Así no se pisa una versión más
   nueva. Desde el 17/11 los deploys salen de GitHub, así que alcanza con comparar el commit.

**Base de producción (`dsykufdkblyhpmjgumxc`)**

5. Revisar antes: no existen las tablas `recibos`, `recibo_lotes`, `recibo_eventos` ni
   `permiso_eventos`, y `perfiles` no tiene `carga_recibos`.
6. Aplicar `20261117120000_recibos.sql` (MCP `apply_migration` con nombre `recibos`, o SQL Editor).
7. Revisar después: bucket `recibos` **Private**, 4 MB, `application/pdf`; las 3 políticas de
   `storage.objects`; ninguna tabla sin RLS; Advisors > Security sin errores (los WARN esperados
   son los de las funciones `security definer` de las RPC públicas y "Leaked password protection").

**Código**

8. Variables de Vercel: **no hace falta ninguna nueva**. Confirmar que `RECIBOS_DEMO` **no**
   está cargada.
9. `git checkout main`, `git merge --ff-only recibos` (tiene que ser fast-forward, porque
   `recibos` ya contiene `main`) y `git push origin main`. Vercel publica solo
   (`portal-usuarios`, nunca el convertidor).
10. Revisar: el deploy en "Ready"; Runtime Errors vacío; `/login` carga; `/recibos` sin sesión
    manda al login.

**Puesta en marcha**

11. En Usuarios, darle "Puede cargar recibos" a quien liquide (queda en `permiso_eventos`).
12. Prueba en producción **sin publicar**: crear una carga, subir un PDF inventado, ver que
    aparece en Storage y **borrar la carga** (un borrador se puede borrar con su archivo). Ojo:
    **no publicar un recibo de prueba en producción.** Una carga publicada no se puede borrar
    desde el portal, y un usuario con recibos ya no se puede borrar. El circuito publicado ya se
    prueba en la base de pruebas.
13. Revisar Vercel > Logs después de esa carga: no tiene que aparecer el nombre del archivo (en
    desarrollo sí aparece; según la documentación de Next, en producción no).

**Si algo sale mal**

- **Falla el código** (pantallas con error después del paso 9): Vercel > Deployments > el deploy
  anterior > **Instant Rollback**. La base puede quedar como está: el código viejo no usa nada de
  recibos y anda igual con la base nueva. Después se corrige en `recibos` y se vuelve a publicar.
- **Falla la migración a mitad del paso 6:** no reintentar a ciegas. Primero ver qué quedó
  aplicado con las mismas consultas del paso 5 (no está verificado si `apply_migration` deshace
  todo solo cuando da error). Corregir en pruebas, y si quedó algo a medias, sacarlo con la parte
  que corresponda del SQL de abajo antes de reintentar.
- **Hay que sacar recibos de la base del todo** (solo si se decide abandonar el módulo y **no
  hay recibos reales**): primero vaciar y borrar el bucket `recibos` desde el panel (Storage),
  porque Supabase no deja borrar archivos con SQL. Después, este SQL (probado en PGlite el
  17/11: no queda nada de recibos, `perfiles` se sigue editando, un usuario se puede borrar y
  consultas queda intacta; la parte de Storage no se pudo probar con el Storage real):

  ```sql
  drop policy if exists "recibos: leer archivo propio publicado o si cargás" on storage.objects;
  drop policy if exists "recibos: subir archivo solo quien carga" on storage.objects;
  drop policy if exists "recibos: borrar archivo solo quien carga" on storage.objects;
  drop function if exists public.registrar_descarga(uuid);
  drop function if exists public.marcar_recibo_visto(uuid);
  drop function if exists public.agregar_recibo_publicado(bigint, uuid, text, text, integer);
  drop function if exists public.publicar_lote(bigint);
  drop function if exists public.empleados_para_recibos();
  drop table if exists public.recibo_eventos, public.recibos, public.recibo_lotes;
  drop function if exists private.frenar_eventos_recibo(uuid);
  drop function if exists private.anotar_evento_recibo();
  drop function if exists private.estado_lote(bigint);
  drop function if exists private.tiene_recibo_en_lote(bigint);
  drop function if exists private.es_mi_archivo_publicado(text);
  drop function if exists private.archivo_en_uso_publicado(text);
  drop trigger if exists al_cambiar_carga_recibos on public.perfiles;
  drop function if exists private.registrar_cambio_carga_recibos();
  drop table if exists public.permiso_eventos;
  drop function if exists private.carga_recibos();
  alter table public.perfiles drop column if exists carga_recibos;
  ```

  Ese SQL va como **migración nueva** en `supabase/migrations/` (no se editan las aplicadas), y
  primero se prueba en la base de pruebas.

## C. Antes de cargar recibos reales (decisiones, no código)

Del plan (sección 11) y de la propuesta, siguen abiertas:

- Quién liquida y quién va a cargar los recibos.
- En qué formato llegan: un PDF por persona o uno solo con todos, y de qué sistema salen.
- Si se cargan recibos anteriores y desde qué mes.
- Cuánto tiempo se guardan.
- Si la etapa 2 (firma) va, y con qué tipo de firma (consulta legal o contable).
- Planes pagos de Vercel y Supabase, y auditoría de seguridad del portal.
- Quién tiene acceso al panel de Supabase (ve todos los PDF).
- Qué hacer si un recibo publicado salió mal (hoy no se puede reemplazar ni borrar).
