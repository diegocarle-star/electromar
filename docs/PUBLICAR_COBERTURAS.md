# Coberturas especiales: cómo se valida en pruebas y se publica (ola 2)

> **Escrito antes de ejecutar.** Nada de producción se toca sin el OK explícito del usuario
> (`"publicá en producción"`).
> Proyectos de Supabase: **pruebas** `cpdzdonxgoqxcuabdezy`, **producción** `dsykufdkblyhpmjgumxc`
> y Vercel `portal-usuarios` (push a `main` = deploy automático a producción; las demás ramas
> quedan frenadas por *Ignored Build Step*).

## Estado actual de producción vs. rama `feat/coberturas-medico`

- **Ya está publicado en `main` y producción:** las 6 migraciones iniciales de Coberturas
  (`20261202120000` a `20261202220000`), `20261209120000_coberturas_mejoras_operativas.sql`, la
  Edge Function `avisos-coberturas` (con `pg_cron` y Vault), más los módulos posteriores de
  Prestadores, Presencia GPS obligatorio y Horas extra (hasta `20261216120000_horas_extra.sql`).
- **Qué agrega esta segunda ola (`feat/coberturas-medico`):**
  - **9 migraciones nuevas** (`20261215190000` a `20261219120000`): completar datos de afiliados al
    reimportar pedidos, circuito de autorización médica de formularios (`autoriza_formularios` +
    bucket privado `coberturas-formularios`), bandeja paginada de pedidos (`cob_bandeja_pedidos`),
    cierre único de importadores (`cob_importacion_cierres`), reemplazo de obra social por **Ente y
    Entidad** (migrando datos sin borrar `obra_social_id`), control de la droga del pedido contra
    el formulario autorizado (`a_revisar` / `droga_y_texto`) y control de dosis diaria y cobertura
    en días por receta (margen 10 días / tope 35 días / envase indiviso / pedido en curso).
  - **Permiso nuevo:** `perfiles.autoriza_formularios` (auditoría en `permiso_eventos`, bloqueo de
    autoasignación y casilla en `/admin/usuarios`).
  - **Pantallas y rutas nuevas:** `/autorizaciones`, `/autorizaciones/[id]`,
    `/coberturas/afiliados/[id]/formulario` y `/coberturas/formularios/archivos/[id]`.
- **Primero migraciones, después código:** las pantallas nuevas consultan `autoriza_formularios`,
  tablas `cob_formularios_*`, `cob_importacion_cierres`, columnas `ente`/`entidad`, `control_*`,
  `cobertura_*` y RPCs nuevas. Cuando el código nuevo corre sobre una base vieja,
  `puedeAutorizarFormularios()` falla en silencio para no romper el login ni el inicio, pero el resto
  requiere las 9 migraciones aplicadas primero.
- **No rompe permisos ni datos existentes:** `private.bloquear_autoasignacion()` conserva el
  bloqueo propio de `rol`, `carga_recibos`, `ve_datos_salud`, `habilita_vencidas`,
  `gestiona_coberturas`, `edita_prestadores`, `debe_cambiar_clave` y suma `autoriza_formularios`.
  Los formularios, pedidos e ítems previos conservan sus columnas nuevas en `NULL` sin inventar datos.

---

## Antes de empezar (controles de código y rama)

1. Confirmar que `feat/coberturas-medico` incluye el último commit de `origin/main` y el del
   último deploy vigente en Vercel → Deployments:
   ```bash
   git fetch origin main
   git merge-base --is-ancestor origin/main HEAD   # salida 0
   ```
2. Verificar todas las compuertas sin red ni fallas:
   - Las **15 suites puras** de `pruebas/coberturas/` (incluyendo `prueba.ts`: `316 OK`,
     `formularios.prueba.ts`: `166 OK`, `ente-entidad.prueba.ts`: `95 OK`,
     `pedidos.prueba.ts`: `94 OK`, `control-droga.prueba.ts`: `79 OK`,
     `dosis.prueba.ts`: `32 OK`): `0` fallas.
   - `pruebas/permisos/probar.mjs` (PGlite): `2496 OK, 0 fallas`.
   - `npm run lint`, `npx tsc --noEmit` y `npm run build` con salida `0`.

---

## Fase 1 — Validación en `portal-pruebas` (`cpdzdonxgoqxcuabdezy`)

### 1. Pre-check en el SQL Editor de `portal-pruebas` (y antes de producción)

Correr antes de aplicar las 9 migraciones:

```sql
-- 1) Últimas migraciones aplicadas (debe incluir 20261209120000 y 20261216120000; ninguna 2026121519..2026121716)
select version from supabase_migrations.schema_migrations
 order by version desc limit 10;

-- 2) Confirmar que aún no existen las columnas ni el permiso nuevo
select
  count(*) filter (where column_name = 'autoriza_formularios') as col_autoriza,
  count(*) filter (where column_name = 'gestiona_coberturas') as col_gestiona
  from information_schema.columns
 where table_schema = 'public' and table_name = 'perfiles';
-- esperado: col_autoriza = 0, col_gestiona = 1

select count(*) as cols_ente_entidad
  from information_schema.columns
 where table_schema = 'public' and table_name = 'cob_afiliados'
   and column_name in ('ente', 'entidad');
-- esperado: 0

-- 3) Confirmar que no quedaron tablas, bucket ni políticas de la ola 2 de un intento parcial
select count(*) as tablas_ola2
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r'
   and c.relname in (
     'cob_formularios_solicitudes', 'cob_formularios_medicamentos',
     'cob_formularios_archivos', 'cob_formularios_accesos',
     'cob_medicacion_historial', 'cob_importacion_cierres'
   );
-- esperado: 0

select count(*) as bucket_formularios
  from storage.buckets where id = 'coberturas-formularios';
-- esperado: 0

select count(*) as politicas_formularios
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname like 'coberturas-formularios:%';
-- esperado: 0

-- 4) Nombre y definición actual de permiso_eventos_permiso_check (debe incluir edita_prestadores)
select conname, pg_get_constraintdef(oid)
  from pg_constraint
 where conrelid = 'public.permiso_eventos'::regclass and contype = 'c';
-- esperado: permiso_eventos_permiso_check incluyendo 'gestiona_coberturas' y 'edita_prestadores'
```

Si `portal-pruebas` no tuviera todavía Prestadores/GPS/Horas extra (`20261215120000`–`20261216120000`),
**frenar** y aplicar primero lo que falte de `origin/main` en orden cronológico antes de estas 9 migraciones.

### 2. Aplicar las 9 migraciones **de a una y en orden** (nunca en paralelo)

Pegar entera cada archivo de `supabase/migrations/` en el SQL Editor (o vía CLI `supabase` / MCP
aplicando de a una) y esperar que termine OK antes de mandar la siguiente:

1. `20261215190000_coberturas_importar_completar_afiliado.sql`
2. `20261215200000_coberturas_formularios_medico.sql`
3. `20261215210000_coberturas_bandeja_pedidos.sql`
4. `20261215220000_coberturas_cerrar_importacion.sql`
5. `20261216180000_coberturas_ente_entidad.sql`
6. `20261217120000_coberturas_control_droga.sql`
7. `20261217140000_coberturas_control_droga_revisar.sql`
8. `20261217160000_coberturas_control_dosis.sql`
9. `20261219120000_coberturas_control_droga_ajustes.sql` (ajustes del control de droga y de dosis; también corrige que un ítem sin medicamento antes de uno con medicamento daba el error `record "v_med_extra" is not assigned yet` en `cob_control_items`)

> **Nota para producción (`20261216180000`):** migra automáticamente las obras sociales ya cargadas en
> `cob_afiliados` a `ente`/`entidad` (`OSFOT`/`OSCEP`/`EMINENTE` → `Pensando`, `OSYC` → `Bienestar`,
> `OSMITA` → entidad `OSMITA` sin ente, resto → vacíos + nota) sin borrar `obra_social_id`.

### 3. Consultas de control post-migración (mismas para pruebas y producción)

```sql
-- a) Columna autoriza_formularios, ente/entidad y check de permiso_eventos
select count(*) as col_autoriza
  from information_schema.columns
 where table_schema = 'public' and table_name = 'perfiles' and column_name = 'autoriza_formularios';
-- esperado: 1

select count(*) as cols_ente_entidad
  from information_schema.columns
 where table_schema = 'public' and table_name = 'cob_afiliados' and column_name in ('ente', 'entidad');
-- esperado: 2

select pg_get_constraintdef(oid)
  from pg_constraint
 where conrelid = 'public.permiso_eventos'::regclass and conname = 'permiso_eventos_permiso_check';
-- esperado: incluye 'gestiona_coberturas', 'edita_prestadores' y 'autoriza_formularios'

-- b) Las 19 tablas cob_* con RLS activo y 0 privilegios para anon
select count(*) as tablas_cob, bool_and(c.relrowsecurity) as todas_con_rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'cob_%';
-- esperado: tablas_cob = 19, todas_con_rls = true

select grantee, count(*) as filas, string_agg(distinct privilege_type, ',') as privilegios
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name like 'cob_%' and grantee in ('anon', 'authenticated')
 group by grantee
 order by grantee;
-- esperado: anon = 0 filas; authenticated = 19 filas SELECT (18 tablas + cob_formulario_vigente; cob_avisos_enviados cerrada)

-- c) Las 33 funciones públicas cob_%: anon siempre 0; avisos y cob_registrar_formulario cerradas a authenticated
select count(*) as funcs_cob,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as anon_ejecuta,
       count(*) filter (
         where p.proname not like 'cob_avisos_%'
           and p.proname <> 'cob_registrar_formulario'
           and has_function_privilege('authenticated', p.oid, 'execute')
       ) as auth_operativas,
       count(*) filter (where p.proname like 'cob_avisos_%' and has_function_privilege('authenticated', p.oid, 'execute')) as auth_avisos,
       count(*) filter (where p.proname = 'cob_registrar_formulario' and has_function_privilege('authenticated', p.oid, 'execute')) as auth_reg_form
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname like 'cob_%';
-- esperado: funcs_cob = 33, anon_ejecuta = 0, auth_operativas = 28, auth_avisos = 0, auth_reg_form = 0

-- d) Los 2 buckets privados (coberturas y coberturas-formularios) y sus 4 políticas en storage.objects
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets where id in ('coberturas', 'coberturas-formularios')
 order by id;
-- esperado: ambos public = false, file_size_limit = 4194304, 4 MIMEs (jpeg, png, webp, pdf)

select policyname, cmd
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects' and policyname like 'coberturas%'
 order by policyname;
-- esperado: 4 filas: 'coberturas-formularios: leer' (SELECT), 'coberturas-formularios: subir a la propia carpeta' (INSERT),
--           'coberturas: leer adjunto de pedido' (SELECT), 'coberturas: subir adjunto de pedido' (INSERT)

-- e) Verificar que ningún afiliado quedó sin entidad cuando corresponde (resumen sin datos de salud)
select count(*) filter (where entidad = 'OSMITA' and ente is null) as osmita_sin_ente,
       count(*) filter (where ente is not null and entidad is not null) as con_ente_entidad,
       count(*) filter (where ente is null and entidad is null) as sin_completar
  from public.cob_afiliados;
```

Revisar también **Supabase → Advisors → Security**: sin errores nuevos respecto al estado previo.

### 4. Validar el portal contra `portal-pruebas` (solo datos inventados)

1. Apuntar `.env.local` temporalmente a `portal-pruebas` (`NEXT_PUBLIC_SUPABASE_URL` y su
   publishable key; **nunca** `service_role`), levantar `npm run dev -- --port 3002`.
2. Con `admin.pruebas`, entrar a `/admin/usuarios`:
   - Verificar las casillas **"Gestiona coberturas especiales"** y **"Autoriza formularios de coberturas"**,
     confirmando que en su propia ficha aparecen deshabilitadas.
   - Asignar `gestiona_coberturas` a `emp.uno` y `autoriza_formularios` a una cuenta de médico de pruebas.
3. Probar circuito completo con **datos 100 % inventados** (compu y celular):
   - **Ente y Entidad:** alta y edición de afiliado (verificar listas dependientes), filtro "Ente sin completar",
     confidencial (HIV) mostrando solo código en `/coberturas`, `/coberturas/pedidos` y Excel.
   - **Formulario médico y dosis:** desde la ficha cargar un formulario nuevo, comprobar que exige dosis
     numérica + unidad + envase (o *A demanda*) y muestra rendimiento en días, subir foto/PDF, enviar.
   - **Médico (`/autorizaciones`):** verificar tarjeta del inicio, abrir detalle (confidencial sigue en código),
     ver rendimiento, rechazar con motivo → `emp.uno` ve en `/coberturas/vencimientos` → corrige y reenvía →
     médico autoriza (`autorizado`, vence a los 6 meses). Confirmar descarga `/coberturas/formularios/archivos/<id>` `200`
     (y `404` sin permiso).
   - **Nuevo pedido + control de droga y dosis:**
     - Tocar botón de medicación autorizada (precarga envase) o usar *"Traer del formulario"*.
     - Probar estado `a_revisar` (contradicción vademécum vs texto: no debe mostrar cobertura verde).
     - Probar 1 envase indiviso de jarabe de 60 días (`ok`), 2 envases (`exceso_receta`), pedido siguiente antes de
       10 días restantes desde `fecha_dispensa` (`pedido_anticipado`) y aviso de pedido en curso.
   - **Bandeja paginada:** verificar que abre en "En curso", filtro "Con medicación sin autorizar", buscador y Excel.
   - **Avisos push:** probar envío al crear/decidir formulario (`after()`).
4. Restaurar `.env.local` a la base local al terminar.

---

## Fase 2 — Publicación en producción (`dsykufdkblyhpmjgumxc` + Vercel)

**Solo ejecutar con OK explícito del usuario (`"publicá en producción"`).**

1. **Verificar `origin/main` y Vercel → Deployments:**
   - Confirmar `git fetch origin main` + `git merge-base --is-ancestor origin/main HEAD` (salida `0`)
     y que el SHA del último deploy vigente en Vercel esté incluido en `feat/coberturas-medico`.
   - Clave de IA: rotar/reemplazar la `GEMINI_API_KEY` temporal cuando el usuario lo indique (Sensitive en Vercel).
2. **Aplicar las 9 migraciones en producción (`dsykufdkblyhpmjgumxc`):**
   - Correr primero el **Pre-check** (§1) sobre producción.
   - Aplicar las 9 migraciones **de a una, en orden** (1 a 9).
   - Correr las **Consultas de control post-migración** (a–e) y **Advisors → Security**.
3. **Publicar el código en `main`:**
   - Pasar a `main`, integrar fast-forward (`git merge --ff-only feat/coberturas-medico`) y
     subir (`git push origin main`).
   - Esperar el deploy de Vercel en estado **Ready** y revisar **Runtime Errors** vacío.
4. **Puesta en marcha real en producción:**
   - Con un admin distinto al médico, asignar **"Autoriza formularios de coberturas"** en `/admin/usuarios`.
   - Coordinar con el usuario la **reimportación limpia de pedidos** (respaldo previo de los pedidos cargados a mano
     desde el 11/12, completar las filas `311`, `491` y `1007` en la planilla, importar histórico) y, una vez
     verificados los totales, usar **"Cerrar la importación"** en `/coberturas/importar` y `/coberturas/pedidos/importar`.
   - Verificar en vivo: bandeja rápida en "En curso", confidenciales con código, médico autorizando y pedido nuevo
     con control de droga y cobertura en días.

---

## Si algo sale mal (vuelta atrás)

- **Código (Vercel):** hacer **Instant Rollback** al deploy anterior desde Vercel → Deployments.
- **Aviso push diario:** frenar de inmediato sin tocar migraciones ejecutando en el SQL Editor:
  ```sql
  select cron.unschedule('avisos-coberturas');
  ```
- **IA:** si `GEMINI_API_KEY` alcanza cuota o se quiere apagar al instante en producción, borrar o
  vaciar la variable en Vercel y redeployar; todas las pantallas siguen operativas a mano.
- **Base de datos:** si ya se cargaron formularios, pedidos o archivos reales, **no** dropear tablas
  ni buckets; ajustar permisos desde `/admin/usuarios` o corregir con una migración nueva.
