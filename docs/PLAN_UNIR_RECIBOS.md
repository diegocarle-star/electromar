# Plan: unir `recibos` con `main` y probarlo en la base de pruebas

Plan para Claude Code. Carpeta: `C:\PROYECTOS\portal-usuarios. 3zip\portal-usuarios`.
Escrito el 17/11/2026 leyendo `main` (`f01af62`) y `recibos` (`41b72e1`).

**Contexto:** los superiores aprobaron el prototipo (dicho por Agustín el 17/11). Queremos recibos en `main` **antes** de empezar `novedades`, así la rama nueva sale de un `main` que ya tiene recibos y no hay que resolver los mismos conflictos dos veces.

## 0. Reglas duras

- Soy Agustín (nivel básico/medio): explicame el porqué de cada decisión, en español rioplatense y corto. Leé `CLAUDE.md` y respetalo; si algo de este plan lo contradice, avisame.
- Antes de empezar: `git status` y `git fetch`. Avisame si hay cambios sin commit o diferencias con `origin`.
- **Base de datos: solo la de PRUEBAS** (`cpdzdonxgoqxcuabdezy`, proyecto `portal-pruebas`). Producción es `dsykufdkblyhpmjgumxc`: no la toques. Antes de `npm run dev`, revisá que `.env.local` apunte a pruebas.
- **No hagas push de `main` ni unas `recibos` a `main`.** Push a `main` = producción. Eso lo hacemos después, con mi OK explícito ("publicá en producción").
- Commits locales sí. Push de la rama `recibos` solo si te lo pido.
- Datos de prueba inventados. PDF de recibos **inventados** (nombres e importes falsos).
- Frená al final de cada fase y esperá mi OK.

## Fase 1: traer `main` a `recibos`

1. `git checkout recibos` y `git merge main` (no al revés).
2. Hay **11 conflictos en 6 archivos** (verificado con `git merge-tree`): `CLAUDE.md`, `README.md`, `pruebas/permisos/LEEME.md`, `pruebas/permisos/probar.mjs`, `src/app/(portal)/layout.tsx`, `src/components/barra-superior.tsx`. Criterio: **quedan las dos cosas**, nada se pierde.
   - `layout.tsx` y `barra-superior.tsx`: la barra tiene los contadores de consultas **y** los links de recibos ("Mis recibos", "Cargar recibos" si tiene el permiso). Revisá cómo queda en 360 px (ya se sabía que no entra cómodo; contame cómo queda, no rediseñes el menú en esta rama).
   - `probar.mjs`: la migración de recibos (`20261117120000`) es **anterior** a la de consultas (`20261117150000`). La sección de recibos va antes y la de consultas después de `hasta("recibos")` (lo dice `docs/ESTADO_CONSULTAS.md` §4). Ajustá los números de sección y el total esperado del LEEME.
   - `CLAUDE.md` y `README.md`: unir las dos versiones (reglas, RPC públicas, tablas y secciones de las dos).
3. Correr todo: `pruebas/permisos` (tiene que dar la suma de las dos ramas o más, con 0 fallas), `pruebas/consultas`, las pruebas de recibos, `npm run lint`, `npm run build`.
4. Commit: "Recibos: unir main (consultas)".

## Fase 2: probar de punta a punta en la base de pruebas

Ya está hecho (por el chat del proyecto, 17/11): la base de pruebas tiene todas las migraciones de `main` **y la de recibos**, y la Edge Function `admin-usuarios`. La migración de recibos corrió entera en Supabase real: bucket `recibos` privado, 4 MB, solo PDF, y las 3 políticas de `storage.objects`. Hay un admin de pruebas (`admin.pruebas`, la contraseña la tiene Agustín).

1. En `.env.local`, `RECIBOS_DEMO` tiene que estar **apagada** (comentada). Confirmalo.
2. `npm run dev`. Agustín entra como `admin.pruebas` (cambia la contraseña provisoria) y crea desde **Usuarios**, con datos inventados: una persona de liquidación (no admin) con "Puede cargar recibos", y dos empleados.
3. Recorré con Agustín la lista del paso A.6 de `docs/PUBLICAR_RECIBOS.md` (subir 3 PDF inventados, asignar, publicar, el empleado lo ve y descarga, el otro empleado recibe 404, el admin sin permiso no ve nada, agregar a un lote publicado, desactivar, eventos). Lo que puedas comprobar vos (consultas a la base de pruebas, archivos en Storage), comprobalo; lo que necesita clics, guiame.
4. Pasá también los controles de consultas (sección 5.A de `docs/ESTADO_CONSULTAS.md`): nunca se probaron con un Supabase real.

## Fase 3: dejarla lista para publicar

1. Actualizá `docs/ESTADO_RECIBOS.md` §9 ("Qué NO está probado") con lo que se probó en la Fase 2, y `docs/ESTADO_CONSULTAS.md` con los controles de consultas.
2. Actualizá `CLAUDE.md` y el `README.md` (secciones 1 y 5): **ahora hay base de pruebas** (`portal-pruebas`, `cpdzdonxgoqxcuabdezy`); se desarrolla contra ella; producción solo para publicar. Las migraciones nuevas se aplican primero en pruebas.
3. Revisá `docs/PUBLICAR_RECIBOS.md` paso B y escribí ahí el orden final para producción (migración primero, después merge a `main` y push), con cómo volver atrás si algo sale mal.
4. Commit: "Recibos: probado en la base de pruebas y listo para publicar".
5. Frená. **No publiques.** La publicación la hacemos con mi "publicá en producción".

## Antes de cargar recibos reales (no es código)

Siguen abiertas las preguntas de `docs/ESTADO_RECIBOS.md` §8 (quién liquida, formato de los PDF, desde qué mes, cuánto se guardan, firma, qué hacer si uno sale mal, ex empleados). Publicar el módulo no obliga a cargar recibos reales: se puede publicar y esperar esas respuestas.
