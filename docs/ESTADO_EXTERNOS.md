# Estado del módulo: Consultas a externos

> Rama de trabajo: `feat/consultas-externas` (worktree `C:\dev\portal-consultas-externas`, a la espera de OK explícito antes de aplicar en `portal-pruebas`, producción y `main`).

## Resumen funcional

Permite intercambiar consultas en chat bidireccional con organizaciones externas (primera: **OSFOT**), con archivos adjuntos (JPG, PNG, WebP o PDF hasta 4 MB), cierre interno con **nombre de expediente** y **resumen** ocultos para el usuario externo, y reapertura con **motivo interno** también oculto para el externo.

## Arquitectura y aislamiento

1. **Base de datos (`supabase/migrations/20261221120000_consultas_externos.sql`):**
   - Catálogo `externos` + asignaciones internas `externo_responsables`.
   - Columnas en `perfiles`: `tipo` (`'interno'` | `'externo'`), `externo_id` y `consultas_externos` con constraint `perfiles_tipo_externo_check` (todo usuario externo tiene `rol = 'usuario'`, `externo_id NOT NULL` y los 8 flags internos en `false`), protegidas contra auto-asignación en `private.bloquear_autoasignacion()` y auditadas en `permiso_eventos`.
   - Actualización de `es_admin()`, `es_activo()`, helpers de permisos, 10 políticas RLS históricas y RPCs de otros módulos para garantizar que ningún usuario externo ni inactivo opere módulos internos.
   - Tablas `consultas_externas`, `consultas_externas_mensajes` (append-only), `consultas_externas_eventos` (append-only), `consultas_externas_vistos` y `externo_aceptaciones`, con RLS activo y escritura exclusiva por RPC (`SECURITY DEFINER`, `search_path = ''`, control de permisos primero).
   - **Enmascaramiento:** `GRANT SELECT` a nivel columna (omitiendo `nombre_expediente`, `resumen`, `detalle` y autores internos) + RPCs `listar_consultas_externas_externo`, `detalle_consulta_externa_externo`, `listar_consultas_externas_interno` y `detalle_consulta_externa_interno` que devuelven `"Pensando Salud"` al lector externo y nunca exponen nombres internos, expediente, resumen ni motivo de reapertura.
   - Adjuntos reutilizando el bucket privado `chats` (`tipo = 'externa'`, entrega por `/adjuntos/<id>`) y timbre Realtime sin payload (`ext:<externo_id>` para usuarios externos y canales existentes para internos).

2. **Portal externo aislado (`/externo`):**
   - Cabecera propia en `src/app/(externo)/externo/layout.tsx` con `exigirExterno({ permitirProvisoria: true })`, enlaces `Consultas` y `Mi cuenta`, botón `Salir`, aviso de confidencialidad único (`externo_acepta_privacidad`) y cero acceso a menú interno, buscador, campana ni seguimiento GPS (`requierePuertaGps` devuelve `false`).
   - Rutas: `/externo`, `/externo/nueva`, `/externo/[id]`, `/externo/cuenta`.
   - Aislamiento en `src/lib/supabase/proxy.ts` y `src/app/login/acciones.ts` (`_rsc` preservado en redirecciones y redirección directa tras login).

3. **Portal interno (`/consultas-externas`):**
   - Sección `"Consultas a externos"` en el grupo `"Lo mío"` de `src/lib/marco/secciones.ts` con contador de mensajes nuevos.
   - Visibilidad para responsables con `perfiles.consultas_externos` (abren, responden, finalizan y reabren en sus organizaciones asignadas) y administradores (ven todas en modo supervisión solo lectura si no son responsables de esa organización).
   - Filtros por organización y estado (`Abiertas` / `Finalizadas` / `Todas`).

4. **Administración (`/admin/usuarios`):**
   - Panel desplegable `Externos` para crear, renombrar y activar/desactivar organizaciones externas (`guardar_externo`).
   - Selector `Tipo de cuenta` (`interno` / `externo`) + selector de organización externa en alta y edición (limpiando áreas, herramientas, horario, asignables y flags si pasa a externo).
   - Casilla `Consultas a externos` + organizaciones atendidas (`guardar_responsables_externos`).

## Verificación realizada

- **PGlite (`pruebas/permisos/probar.mjs`):** 2867 pruebas OK, 0 fallas (2762 preexistentes + 105 nuevas del módulo).
- **Suites puras Node:** `pruebas/externos` (41 OK), `pruebas/usuarios/prueba-externos.ts` (11 OK), `pruebas/usuarios/prueba.ts` (25 OK), `pruebas/buscar` (32 OK), `pruebas/chat` (64 OK), `pruebas/tareas` (208 OK), `pruebas/presencia` (456 OK).
- **E2E local con Playwright + Supabase descartable en puertos `563xx`:** 6 escenarios completos verificados en escritorio (`1366×900`) y celular (`390×844`), incluyendo alta de OSFOT y usuario externo desde UI, cambio de clave provisoria, aviso de privacidad, adjuntos PNG/PDF reales vía Storage y `/adjuntos/[id]`, enmascaramiento de `"Pensando Salud"`, aislamiento de rutas, cierre con expediente/resumen privado y reapertura con motivo privado.

## Pendiente para publicación (requiere OK explícito)

1. Aplicar `supabase/migrations/20261221120000_consultas_externos.sql` en `portal-pruebas` (`cpdzdonxgoqxcuabdezy`) y probar manualmente.
2. Con confirmación explícita, aplicar la migración en producción (`dsykufdkblyhpmjgumxc`), mergear/subir `main` a GitHub y verificar deploy en Vercel.
