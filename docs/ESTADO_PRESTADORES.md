# Estado: Prestadores

Actualizado: 23/12/2026 · **Ampliación Cartilla médica y Farmacias publicada en `main` y producción** (integrada sobre `e205586`).

## Qué está hecho

### Base publicada (15/12/2026, en producción `main`)
- **Migraciones SQL (`20261215120000_prestadores.sql` → `20261215160000_prestadores_contactos_banco_abm.sql`):**
  - Herramienta interna `prestadores` en General (`area_id = NULL`, `para_todos = false`, ruta `/herramientas/prestadores`) para controlar **quién ve** (`private.puede_ver_prestadores()`).
  - Permiso separado `perfiles.edita_prestadores` (*"Puede editar prestadores"* en Usuarios; `private.edita_prestadores()`, ser admin no alcanza, protegido por `bloquear_autoasignacion` y auditado en `permiso_eventos`).
  - Correos de contacto por área (`mail_convenios`, `mail_facturacion`, `mail_pagos`, `mail_autorizaciones`, `mail_internacion`), `banco` y `cbu`.
  - Tablas `public.prestadores`, `public.prestadores_importaciones` y `public.prestadores_abm` (append-only) con RLS activo y escritura exclusiva por RPC (`prestadores_reemplazar`, `prestador_crear`, `prestador_editar`, `prestador_eliminar`).

### Ampliación Cartilla médica y Farmacias (23/12/2026, publicada en `main` y producción)
- **Migración `20261223180000_cartilla_prestadores.sql` (aplicada en `portal-pruebas` y producción `dsykufdkblyhpmjgumxc`):**
  - Agrega `public.prestadores.publica_en_cartilla boolean not null default true` y actualiza `private.prestador_diff_abm`, `prestadores_reemplazar`, `prestador_crear` y `prestador_editar` para guardarla y registrarla en ABM.
  - Nuevas tablas con RLS activo (`select` vía `private.puede_ver_prestadores()`, sin escritura directa):
    - `public.cartilla_importaciones` (conteo de sedes médicas, farmacias, CUITs del archivo, individuales, heredados de red y sin CUIT).
    - `public.cartilla_sedes` (`tipo` `'medica'` | `'farmacia'`, `servicios jsonb` deduplicado, `prestador_id`, `cuit_origen`, conservación de `origen = 'manual'` y `editado_manualmente = true`).
    - `public.cartilla_abm` (append-only, `ambito` `'medica'` | `'farmacia'`, `tipo` ALTA/MODIFICACION/BAJA y diff campo por campo).
  - 4 RPC nuevas (`security definer`, `set search_path = ''`, exigen `private.edita_prestadores()`): `cartilla_reemplazar`, `cartilla_sede_crear`, `cartilla_sede_editar`, `cartilla_sede_eliminar`.
- **Lógica pura (`src/lib/prestadores/`):**
  - `parsear.ts` (Relevamiento): pasa a leer **solo la solapa `PRESTADORES`** (ignora `FECLIBA` y `ACLINOR`) y lee columna opcional `publica_en_cartilla`.
  - `normalizar.ts`: suma `parsearPublicaEnCartilla`, `normalizarRubroCartilla` (corrige typos como `DIAGNOSTCO`) y `normalizarClaveNombre` / `clavesAlternativasNombre`.
  - `cartilla-parsear.ts`: agrupa filas médicas por sede y deduplica especialidades; limpia sufijos vacíos `-Tel:` en `FARMACIAS`.
  - `cartilla-cuit.ts`: motor determinístico de cruce de CUITs contra Relevamiento (conserva CUIT del archivo, match individual exacto o por similitud ≥ 0.86 en la misma provincia, y herencia de CUIT de la Red madre sin tomar CUITs de miembros sueltos).
  - `cartilla-filtrar.ts`: filtros en cascada (Rubro → Tipo de servicio → Especialidad, Provincia → Zona → Localidad), Entidad, Red, búsqueda multitérmino (incluye CUIT con/sin guiones y especialidades) y ordenamiento.
  - `cartilla-abm.ts`: filtros por ámbito/tipo/fecha AR y exportación Excel ABM en 2 solapas (`ABM` y `Detalle por campo`).
- **Interfaz de 3 pestañas (`src/components/prestadores/`, `src/lib/prestadores.ts`, `src/app/(portal)/herramientas/prestadores/`):**
  - `Relevamiento` | `Cartilla médica` | `Farmacias` dentro de `/herramientas/prestadores`.
  - Lectura de `cartilla_sedes` paginada en bloques de `1000` (supera el tope default de PostgREST).
  - Ficha modal cruzada (`ficha-prestador.tsx` ↔ `ficha-cartilla.tsx`): desde Relevamiento se ven las sedes en Cartilla y viceversa.
  - Alta, edición, baja, importador `.xlsx` con vista previa de CUITs (individuales vs. heredados de red vs. faltantes) y exportador ABM de 2 solapas (SheetJS local).

## Qué está probado

- `pruebas/permisos/probar.mjs` (PGlite): **3198 pruebas OK, 0 fallas** (cubre `publica_en_cartilla`, `cartilla_sedes`, `cartilla_importaciones`, `cartilla_abm`, aislamiento RLS de internos/externos/inactivos, permisos unificados `edita_prestadores`, deduplicación de servicios, preservación de manuales/editadas al reimportar solo médica, y registro automático de ABM).
- `pruebas/prestadores/prueba.ts` (`npx tsx`): **64 pruebas OK, 0 fallas** (datos 100 % inventados; Relevamiento solo `PRESTADORES`, `publica_en_cartilla`, parseo agrupado de Cartilla y Farmacias, motor de CUITs con match individual, similitud por typo y herencia de Red madre sin falsos positivos, filtros en cascada y exportación ABM).
- `portal-pruebas` (`cpdzdonxgoqxcuabdezy`): migración aplicada (`success: true`) con **0 alertas RLS** en Security Advisor (solo el aviso general `authenticated_security_definer_function_executable`, esperado para RPCs que validan `private.edita_prestadores()` adentro). Carga real probada en `portal-pruebas`: Relevamiento `181` filas solo `PRESTADORES` (`184` con 3 manuales/editadas), Cartilla médica `4.608` filas → `535` sedes, Farmacias `341`, cruce de CUITs `827/876` (`94,4 %`: `115` individuales + `712` heredados de red, `49` sin CUIT).
- `npm run lint` y `npm run build`: **0 errores, 0 warnings**.
- **Pendiente de verificación manual:** prueba interactiva en navegador contra `portal-pruebas` (el subagente de navegador fue cancelado antes de completar el recorrido).

## Publicación

- Versión base (15/12): publicada en producción (`dsykufdkblyhpmjgumxc` + Vercel).
- Ampliación Cartilla médica y Farmacias (23/12): publicada en producción (`dsykufdkblyhpmjgumxc` + `main` / Vercel). Pasos y vuelta atrás en `docs/PUBLICAR_CARTILLA_PRESTADORES.md`.
