# Auditoría de seguridad estática: portal-usuarios

Fecha: 19/11/2026 · Rama auditada: `main` · Tipo: revisión estática del repositorio, sin pruebas activas.
Contra producción solo se hizo **un GET normal a `/login`** para leer las cabeceras de respuesta. No se tocó ninguna base de Supabase.

> **Estado al 20/11/2026:** las acciones inmediatas están hechas en la rama `seguridad-acciones-inmediatas`:
> M-05 (contraseña provisoria), H-01 camino A (darse permisos a uno mismo) y M-04 en su parte barata
> (CSP estática y SheetJS servido desde el portal). Se publican en orden: primero la migración en la
> base, después el código (`docs/PUBLICAR_SEGURIDAD.md`). La migración ya está aplicada en producción
> y el código publicado (PR #10, 20/11). El resto de los hallazgos sigue abierto.

---

## 1. Resumen ejecutivo

**Nivel de riesgo global: MEDIO.**

La base está bien construida. Todas las tablas tienen RLS y toda función `SECURITY DEFINER` fija `search_path`. Ninguna función queda ejecutable por `anon`. La autorización la decide la base de datos, no el frontend: un empleado no puede ver recibos, consultas ni intentos de otro aunque cambie un ID. No hay secretos en el repo ni en el historial. No hay XSS ni open redirect a la vista. Los riesgos que encontramos tienen que ver con el **abuso de privilegios internos**, la **revocación de sesiones** y la **defensa en profundidad del navegador**. No son fallas que un tercero pueda explotar desde afuera.

| Crítico | Alto | Medio | Bajo | Informativo |
| :-----: | :--: | :---: | :--: | :---------: |
|    0    |  1   |   5   |  12  |      8      |

Principales riesgos, en lenguaje claro:

1. **Un administrador puede leer los recibos de sueldo de cualquier empleado**, aunque el diseño dice que no. Tiene dos caminos: darse a sí mismo el permiso "Puede cargar recibos" o resetear la clave de un compañero y entrar como él. El segundo camino no deja ningún registro. (H-01)
2. **Dar de baja a un empleado o resetearle la clave no cierra sus sesiones abiertas.** Hoy la base corta sus datos porque revisa `activo` en cada consulta, pero la sesión sigue viva y cualquier tabla nueva que se olvide de ese chequeo queda abierta. (M-01)
3. **Las acciones administrativas sensibles no dejan rastro**: altas, bajas, cambios de rol, permiso de datos de salud y resets de clave. Solo se registra el permiso de recibos. (M-02)
4. **El navegador no tiene CSP** y carga un script de un CDN de terceros (SheetJS) sin verificación de integridad. Además, las cookies de sesión son legibles por JavaScript. Si ese CDN se compromete, el script puede robar la sesión. (M-04)
5. **La "contraseña provisoria obligatoria" se puede saltear**: alcanza con una llamada directa a la API para apagar la marca sin cambiar la clave, que el admin conoce. (M-05)

---

## 2. Alcance y cobertura

### 2.1 Stack detectado (verificado en `package.json`, `npm ls` y el código)

| Componente       | Versión / detalle                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Framework        | Next.js **16.4.6** (App Router, `src/`), `src/proxy.ts` (ex middleware)                                                  |
| UI               | React **19.3.0** / react-dom 19.3.0, Tailwind 4                                                                         |
| Auth             | Supabase Auth vía `@supabase/ssr` **0.12.7** + `@supabase/supabase-js` **2.119.0**. Usuarios `nombre@portal.interno`    |
| Base de datos    | Supabase Postgres con RLS, sin ORM: PostgREST + funciones RPC. 11 migraciones, 21 tablas en `public`                    |
| Storage          | Bucket privado `recibos` (PDF, 4 MB)                                                                                    |
| Funciones        | Edge Function `admin-usuarios`, la única que usa `service_role`                                                          |
| Integración      | Google Apps Script (planilla de facturas) con clave compartida, solo desde el servidor                                  |
| Package manager  | npm (`package-lock.json`). Sin `vercel.json`, sin `.github/`, sin `supabase/config.toml`, sin tests                      |

### 2.2 Endpoints y archivos auditados (recorrido completo, sin muestreo)

**Server Actions (32), todas leídas y con su guard verificado:**

| Archivo (`src/app/…`)                    | Acciones                                                                                                                                                                                  | Guard verificado                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `login/acciones.ts`                      | iniciarSesion                                                                                                                                                                             | pública (login)                                                      |
| `(portal)/acciones.ts`                   | cerrarSesion, cambiarClave                                                                                                                                                                | sesión (`getUsuarioActual`)                                          |
| `(portal)/consultas/acciones.ts`         | abrirConsulta, enviarMensajeConsulta, marcarConsultaLeida                                                                                                                                 | `getUsuarioActual` + `activo` + RPC con chequeo de dueño             |
| `(portal)/capacitaciones/acciones.ts`    | responderCapacitacion                                                                                                                                                                     | `getUsuarioActual` + `activo` + RPC                                  |
| `(portal)/novedades/acciones.ts`         | marcarComunicadoLeido                                                                                                                                                                     | `getUsuarioActual` + `activo` + RLS                                  |
| `(portal)/recibos/cargar/acciones.ts`    | crearLote, borrarLote, registrarRecibo, asignarRecibo, quitarRecibo, publicarLote, agregarReciboPublicado                                                                                 | `exigirCargaRecibos()` + RLS/RPC                                     |
| `(portal)/admin/acciones.ts`             | crearUsuario, guardarUsuario, resetearClave                                                                                                                                               | `exigirAdmin()` + RLS / Edge Function                                |
| `(portal)/admin/novedades/acciones.ts`   | crearComunicado, guardarComunicado, publicarComunicado, archivarComunicado, borrarComunicado, cambiarDestacado, guardarEfemeride, cambiarEfemerideActiva, borrarEfemeride, guardarCumple, quitarCumple | `exigirAdmin()` (publicar/archivar vía `cambiarEstado`, l.77) + RLS |
| `(portal)/admin/capacitaciones/acciones.ts` | guardarCapacitacion, borrarCapacitacion                                                                                                                                                | `exigirAdmin()` + RLS/RPC                                            |
| `(portal)/admin/reportes/acciones.ts`    | cambiarEstadoReporte                                                                                                                                                                      | `exigirAdmin()` + grant de columna                                   |

**Route handlers (2):** `src/app/ir/[slug]/route.ts` y `src/app/(portal)/recibos/[id]/pdf/route.ts`.
**Proxy:** `src/proxy.ts` y `src/lib/supabase/proxy.ts`.
**Edge Function:** `supabase/functions/admin-usuarios/index.ts`.
**Páginas (27):** `/login`, `/`, `/cuenta`, `/capacitaciones`, `/capacitaciones/[id]`, `/consultas`, `/consultas/nueva`, `/consultas/[id]`, `/novedades`, `/novedades/[id]`, `/recibos`, `/recibos/cargar`, `/recibos/cargar/[id]`, `/herramientas/convertidor-farmanexus`, `/herramientas/facturas`, `/admin/usuarios`, `/admin/usuarios/[id]`, `/admin/capacitaciones`, `/admin/capacitaciones/nueva`, `/admin/capacitaciones/[id]`, `/admin/novedades`, `/admin/novedades/comunicados/nuevo`, `/admin/novedades/comunicados/[id]`, `/admin/reportes`, `/admin/reportes/[id]`, más los layouts `src/app/layout.tsx`, `src/app/(portal)/layout.tsx` y `template.tsx`.
**Acceso a datos:** `src/lib/auth.ts`, `admin.ts`, `capacitaciones.ts`, `consultas.ts`, `novedades.ts`, `recibos.ts`, `recibos-carga.ts`, `herramientas.ts`, `src/lib/planilla/*`, `src/lib/supabase/{server,navegador,proxy}.ts`.
**Componentes cliente (26 con `"use client"`)**: revisados por patrones sensibles (props recibidas, `href`/`src` con datos, uploads, scripts externos).
**Migraciones (11):** `supabase/migrations/20261111170000_portal_inicial.sql` a `20261117200000_novedades.sql`. Contienen 21 tablas, todas sus políticas y unas 40 funciones.
**Configuración:** `package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `.gitignore`, `.env.example`. También el historial de git: 78 commits, `git log --all`.
**Dependencias:** `npm audit` y `npm audit --omit=dev`.

### 2.3 Cabeceras observadas en producción (un GET a `/login`)

`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (lo agrega Vercel), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`. **No hay `Content-Security-Policy`** ni `X-Powered-By`. Aparece `Access-Control-Allow-Origin: *`, porque `/login` es una página estática prerenderizada servida desde la caché de Vercel. Esa respuesta no trae `Set-Cookie`.

### 2.4 A verificar fuera del repo

> **Revisado el 20/11/2026 en los paneles (solo lectura, salvo los 3 ajustes de Auth marcados):**
>
> - **Base (por SQL):** las 21 tablas con RLS y 47 políticas. `anon` no tiene ningún privilegio en
>   tablas ni funciones. `authenticated` ejecuta solo las 11 RPC documentadas. Todas las
>   `SECURITY DEFINER` tienen `search_path`. La migración de seguridad está aplicada.
> - **Storage:** bucket `recibos` privado, 4 MB, solo `application/pdf`; no hay otros buckets y
>   `storage.objects` tiene solo las 3 políticas de recibos.
> - **Data API:** expone `public` y `extensions` (no `private`). "Automatically expose new tables"
>   está **prendido**: a revisar más adelante (apagarlo obliga a dar grants en cada migración).
> - **Auth, ajustado el 20/11:** "Allow new users to sign up" pasó a **desactivado**, el largo
>   mínimo de contraseña de 6 a **10** y el link mágico / OTP por mail a **apagado**. Sin cambios:
>   rate limit de sign-in y sign-up en 30 cada 5 minutos por IP (por defecto), sin CAPTCHA.
>   Contraseñas filtradas (HIBP) y límites de sesión solo existen en Pro. "Require current password
>   when updating" queda apagado: prenderlo pide pasar `current_password` en `cambiarClave`.
> - **JWT:** access token de 3600 s, detección de refresh tokens reusados activa y firma actual
>   ECC (P-256). La clave HS256 anterior sigue verificando: revocarla solo después de confirmar
>   que nada usa las claves legacy.
> - **Edge Function `admin-usuarios`:** "Verify JWT with legacy secret" está apagado. Es lo que
>   Supabase recomienda cuando la función valida el token en su código, y esta lo hace.
> - **Backups:** el plan Free **no tiene backups**. Hay que decidir entre pasar a Pro y hacer un
>   `supabase db dump` periódico.
> - **Vercel:** solo `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. No hay
>   `service_role` ni `RECIBOS_DEMO`; la clave de la planilla todavía no está cargada. Deployment
>   Protection: Vercel Authentication (Standard Protection).
> - **GitHub:** repo privado. La protección de ramas en repos privados no está en el plan gratuito.
>   Dependabot no se pudo ver: hace falta ser admin.

Esto no se puede confirmar desde el código. Hay que revisarlo en los paneles.

**Supabase: Auth**
- [ ] "Allow new users to sign up" **desactivado**. El README lo pide. Si está activo, cualquiera crea cuentas, que nacen inactivas, y puede reservar nombres de usuario.
- [ ] Rate limits de sign-in y de token refresh. Hoy son la **única** barrera contra fuerza bruta (B-02).
- [ ] Política de contraseñas (largo mínimo ≥ 10, igual que el portal) y "Leaked password protection" (HIBP).
- [ ] Duración del access token (JWT expiry), rotación de refresh tokens, *time-box* o inactividad de sesiones y tipo de firma del JWT (asimétrica o HS256).
- [ ] MFA para las cuentas admin, si el plan lo permite.

**Supabase: base y Storage**
- [ ] Que las 11 migraciones estén aplicadas en producción y que no haya *drift*: políticas o grants creados a mano. Revisar `pg_policies`, `has_table_privilege` y `has_function_privilege` para `anon` y `authenticated`.
- [ ] Bucket `recibos`: `public = false`, límite de 4 MB, MIME `application/pdf`, y ninguna política extra en `storage.objects`.
- [ ] Settings → API → Exposed schemas: solo `public`. `private` no tiene que estar expuesto.
- [ ] Logs de Storage, PostgREST y Auth activos, con retención suficiente. Son el único rastro de lecturas directas por API (M-03) y de logins tras un reset (H-01).
- [ ] Backups/PITR y retención de `recibo_eventos` y `permiso_eventos`.

**Supabase: Edge Function `admin-usuarios`**
- [ ] Desplegada con **Verify JWT activo**. No hay `config.toml` que lo fije; la función igual valida el token a mano.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` solo en los secretos de la función.

**Vercel**
- [ ] Variables: ningún `service_role`. `NEXT_PUBLIC_*` solo con la URL y la publishable key. `PLANILLA_SCRIPT_CLAVE` marcada como *Sensitive*. **`RECIBOS_DEMO` sin definir** en Production y en Preview (B-08).
- [ ] Deployment Protection en los *Preview deployments*, para que no queden copias públicas del portal con datos reales.
- [ ] Cabeceras de las respuestas autenticadas, como `/` o `/recibos/<id>/pdf`, y flags reales de las cookies `sb-*` en DevTools: `Secure`, `SameSite`, expiración.
- [ ] Dominio propio, si se agrega: HSTS y DNS (CAA, sin registros colgados).

**Google**
- [ ] Apps Script publicado con clave ≥ 32 caracteres, que solo devuelva las solapas que usa el portal. Quién tiene edición sobre la planilla y la casilla de mail que la alimenta: origen del contenido externo de B-01.

**GitHub**
- [ ] Repo privado con branch protection en `main` y alertas de Dependabot.

---

## 3. Tabla de hallazgos

| ID   | Severidad | Categoría                 | Título                                                                                        | Archivo:línea / Endpoint                                                                                                  | Estado     |
| ---- | --------- | ------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| H-01 | **Alta**  | Autorización / privilegios | El admin puede acceder a recibos ajenos: auto-otorgándose `carga_recibos` o reseteando la clave de otro | `src/app/(portal)/admin/acciones.ts:73,79-89` · `supabase/functions/admin-usuarios/index.ts:107-116` · `recibos.sql:285-294,369-377` | Confirmado |
| M-01 | Media     | Sesiones / offboarding    | Desactivar o resetear la clave no revoca sesiones ni refresh tokens                           | `admin/acciones.ts:86` · `admin-usuarios/index.ts:113` · `(portal)/acciones.ts:56`                                         | Confirmado |
| M-02 | Media     | Auditoría                 | Sin registro de altas, bajas, cambios de rol o `ve_datos_salud` ni resets de clave             | `recibos.sql:63,102-106` · `admin-usuarios/index.ts:70-116`                                                               | Confirmado |
| M-03 | Media     | Storage / trazabilidad    | Quien tiene `carga_recibos` baja cualquier PDF directo de Storage, sin evento ni límite         | `recibos.sql:369-377` · `recibos/[id]/pdf/route.ts:75-84`                                                                 | Confirmado |
| M-04 | Media     | Headers / supply chain    | Sin CSP; SheetJS desde CDN sin SRI; cookies de sesión legibles por JS                          | `next.config.ts:17-28` · `vista-facturas.tsx:37,52-53` · `convertidor-farmanexus.tsx:16,129`                               | Confirmado |
| M-05 | Media     | Autenticación             | `debe_cambiar_clave` solo en algunas páginas y anulable con `rpc('marcar_clave_cambiada')`    | `portal_inicial.sql:267-276` · `src/lib/auth.ts:50-54` · `(portal)/page.tsx:30`                                           | Confirmado |
| B-01 | Baja      | Inyección (CSV)           | Export CSV de facturas sin neutralizar fórmulas                                               | `src/components/facturas/vista-facturas.tsx:203-207`                                                                      | Confirmado |
| B-02 | Baja      | Fuerza bruta              | Sin rate limit propio en login ni en el re-auth de `cambiarClave`                             | `src/app/login/acciones.ts:21` · `(portal)/acciones.ts:48`                                                                | Confirmado |
| B-03 | Baja      | Integridad                | `guardarUsuario` hace 4-6 escrituras sin transacción y sin cortar ante el primer error         | `src/app/(portal)/admin/acciones.ts:85-101`                                                                               | Confirmado |
| B-04 | Baja      | Race condition            | Asignar/subir/borrar un recibo puede confirmarse después de `publicar_lote`                   | `recibos.sql:295-308` vs `recibos.sql:443`                                                                                | Potencial  |
| B-05 | Baja      | Lógica de negocio         | Capacitaciones: devuelve las correctas en cada intento, sin umbral; borrar arrastra los resultados | `capacitaciones.sql:67,314` · `admin/capacitaciones/acciones.ts:64`                                                     | Confirmado |
| B-06 | Baja      | Autorización              | `uso_herramientas` acepta inserts de cualquier herramienta y fecha                            | `portal_inicial.sql:128,219-221`                                                                                          | Confirmado |
| B-07 | Baja      | Uploads                   | Tipo PDF (magic bytes) validado solo en el navegador; el insert en Storage no exige lote en borrador | `src/components/recibos/archivo.ts:8-11` · `recibos.sql:379-385`                                                    | Confirmado |
| B-08 | Baja      | Configuración             | `RECIBOS_DEMO=1` no tiene guarda de producción                                                | `src/lib/recibos.ts:9-11`                                                                                                 | Confirmado |
| B-09 | Baja      | Exposición de info        | Los avisos de la planilla muestran mensajes internos (nombres de variables) a usuarios        | `src/lib/planilla/fuente.ts:33,35` · `apps-script.ts:31-35` · `vista-facturas.tsx:241`                                    | Confirmado |
| B-10 | Baja      | Validación de entrada     | IDs sin validar como UUID, claves sin largo máximo, sin schema (Zod) en las acciones admin     | `admin/acciones.ts:67,110` · `admin-usuarios/index.ts:108-109`                                                            | Confirmado |
| B-11 | Baja      | Defensa en profundidad    | `grant update` sobre toda la tabla `perfiles`: rol y permisos dependen de una sola política   | `portal_inicial.sql:128,178-180`                                                                                          | Confirmado |
| B-12 | Baja      | Gestión de credenciales   | La clave provisoria la inventa y tipea el admin, en un campo `type="text"`                    | `src/components/form-usuario.tsx:103,197`                                                                                 | Confirmado |
| I-01 | Info      | Headers                   | HSTS lo pone Vercel, no el repo; `ACAO: *` en `/login` (estático, sin credenciales)            | `next.config.ts:17-28` · GET `/login`                                                                                     | Confirmado |
| I-02 | Info      | Dependencias              | `npm audit`: 7 moderadas, todas de desarrollo (minimatch vía typescript-eslint); runtime: 0     | `package-lock.json`                                                                                                       | Confirmado |
| I-03 | Info      | Proceso                   | Sin tests, sin CI y sin `supabase/config.toml`                                                | raíz del repo                                                                                                             | Confirmado |
| I-04 | Info      | Contenido externo         | Los links de la planilla aceptan `http://` además de `https://`                               | `src/lib/planilla/apps-script.ts:53`                                                                                      | Confirmado |
| I-05 | Info      | Redirects                 | `/ir/[slug]` tipo "enlace" exige `https:` pero no tiene allowlist de hosts (dato cargado por un admin) | `src/app/ir/[slug]/route.ts:40-42`                                                                                 | Confirmado |
| I-06 | Info      | Errores                   | Sin `error.tsx` / `global-error.tsx`: pantalla genérica de Next (sin stack, sin marca)         | `src/app/`                                                                                                                | Confirmado |
| I-07 | Info      | Logging                   | Algunos `console.error` loguean `error.message` crudo de Postgres (sin PII)                   | `admin/acciones.ts:99` · `(portal)/acciones.ts:58` · `ir/[slug]/route.ts:50` · `admin/capacitaciones/acciones.ts:66`      | Confirmado |
| I-08 | Info      | Reconocimiento            | El ref del proyecto de Supabase de producción está en la documentación versionada            | `CLAUDE.md`, `README.md`, `docs/*.md`                                                                                     | Confirmado |

---

## 4. Detalle por hallazgo

### H-01 · Alta · El admin puede acceder a recibos de sueldo ajenos

**Precondición:** ser admin activo. No lo explota un empleado común ni alguien de afuera. Igual es Alta, porque rompe un invariante de diseño explícito sobre el dato más sensible del portal (`recibos.sql:21-22`: *"Ser admin NO da acceso a ningún recibo ajeno"*), y el segundo camino no deja rastro.

**Ubicación y flujo**

_Camino A: auto-asignarse `carga_recibos`._

```ts
// src/app/(portal)/admin/acciones.ts:79-81: solo impide quitarse admin o desactivarse
if (id === yo.id && (!esAdmin || !activo)) { return { error: "No podés quitarte el rol..." }; }
// :89: el mismo admin puede ponerse carga_recibos = true
...(cargaRecibos === null ? [] : [await supabase.from("perfiles").update({ carga_recibos: cargaRecibos }).eq("id", id)]),
```

1. El admin edita su propia ficha y tilda "Puede cargar recibos". También puede hacer un `PATCH /rest/v1/perfiles` directo: la política `perfiles: solo admin modifica` (`portal_inicial.sql:178-180`) no restringe columnas ni filas.
2. `private.carga_recibos()` (`recibos.sql:41-52`) pasa a `true`. La política `recibos: leer … o todos si cargás` (`recibos.sql:285-294`) y la de Storage (`recibos.sql:369-377`) le dan **todos** los recibos y PDFs.
3. El único rastro es una fila en `permiso_eventos` (`recibos.sql:102-106`), que solo lee… un admin (`recibos.sql:80-81`).

_Camino B: resetear la clave de un empleado._

```ts
// supabase/functions/admin-usuarios/index.ts:107-116
const id = String(body.id ?? "");
...
const { error } = await admin.auth.admin.updateUserById(id, { password: clave });
await admin.from("perfiles").update({ debe_cambiar_clave: true }).eq("id", id);
```

1. El admin resetea la clave de cualquier `id`, incluidos otros admins, y la conoce porque la tipea él (B-12).
2. Entra como el empleado. Con `rpc('marcar_clave_cambiada')` apaga la marca de clave provisoria (M-05) y lee sus recibos por la API de Storage (M-03).
3. No queda ningún evento: el reset no se registra (M-02), y la lectura directa de Storage tampoco.

**Impacto:** exposición de sueldos (y en la práctica, de cualquier dato del empleado) por abuso de un rol interno, sin trazabilidad en el camino B.

**Remediación**

1. Prohibir que alguien se cambie sus propios permisos, desde la base para que valga también por API:

```sql
-- supabase/migrations/2026112000000_bloquear_autoasignacion.sql
create or replace function private.bloquear_autoasignacion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- auth.uid() es null desde el panel o service_role: esos cambios siguen permitidos.
  if new.id = (select auth.uid()) and (
       old.carga_recibos  is distinct from new.carga_recibos
    or old.ve_datos_salud is distinct from new.ve_datos_salud
    or old.rol            is distinct from new.rol) then
    raise exception 'no_podes_cambiar_tus_permisos';
  end if;
  return new;
end; $$;
revoke execute on function private.bloquear_autoasignacion() from public, anon, authenticated;
create trigger antes_de_cambiar_permisos before update on public.perfiles
  for each row execute function private.bloquear_autoasignacion();
comment on function private.bloquear_autoasignacion() is
  'Nadie se otorga a sí mismo carga_recibos, ve_datos_salud ni rol desde la API.';
```

2. Registrar cada reset y alta en la tabla de auditoría de M-02, dentro de la Edge Function: `await admin.from("admin_eventos").insert({ accion: "reset_clave", perfil_id: id, hecho_por: quien.user.id });`.
3. Aplicar M-05 (que la marca solo se apague al cambiar la clave de verdad) y M-03 (trazabilidad de Storage).
4. Riesgo residual que hay que **documentar**: dos admins de acuerdo siguen pudiendo hacerlo. Conviene que `carga_recibos` lo tengan 1 o 2 personas (no admins), y revisar `permiso_eventos` y los logs de Auth periódicamente fuera del portal.

---

### M-01 · Media · Desactivar o resetear la clave no revoca las sesiones

**Ubicación:** `src/app/(portal)/admin/acciones.ts:86`: desactivar es solo `update({ …, activo })` en `perfiles`. `supabase/functions/admin-usuarios/index.ts:113`: el reset hace `updateUserById(id, { password })`, sin cerrar sesiones. `src/app/(portal)/acciones.ts:56`: `cambiarClave` hace `updateUser({ password })` y no cierra las demás sesiones.

**Flujo:** al bajar a alguien, su refresh token sigue siendo válido. El proxy (`src/lib/supabase/proxy.ts:34`) lo renueva con `getClaims()` indefinidamente. Lo que hoy corta el acceso es que `private.es_activo()` (`portal_inicial.sql:148-159`) se evalúa en cada política, y que el layout (`src/app/(portal)/layout.tsx:27-40`) oculta el contenido. Eso funciona: un desactivado no lee recibos, consultas ni capacitaciones. Pero depende de que **toda** tabla o RPC futura incluya `es_activo()`. Hoy ya hay lecturas propias sin ese chequeo (`perfil_areas`, `perfil_herramientas`, `portal_inicial.sql:185-187,211-213`), de bajo valor. En el caso del reset, si la cuenta estaba comprometida, el atacante **sigue adentro** con su sesión aunque el admin cambie la clave.

**Remediación:** `auth.admin.signOut()` de supabase-js recibe un **JWT**, no un user id (`GoTrueAdminApi.d.ts:61`), así que no sirve acá. Hay que bloquear al usuario y borrar sus sesiones desde la Edge Function.

```ts
// supabase/functions/admin-usuarios/index.ts: nueva acción "estado" (mover acá el cambio de `activo`)
if (body.accion === "estado") {
  const id = String(body.id ?? "");
  if (!RE_UUID.test(id) || id === quien.user.id) return json({ ok: false, error: "Pedido inválido." }, 400);
  const activo = body.activo === true;
  // ban_duration bloquea logins y refresh; "none" lo levanta.
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: activo ? "none" : "876000h" });
  if (error) return json({ ok: false, error: "No se pudo cambiar el estado." });
  await admin.from("perfiles").update({ activo }).eq("id", id);
  if (!activo) await admin.rpc("cerrar_sesiones", { p_perfil: id });
  await admin.from("admin_eventos").insert({ accion: activo ? "activar" : "desactivar", perfil_id: id, hecho_por: quien.user.id });
  return json({ ok: true });
}
// y en "clave", después de updateUserById:  await admin.rpc("cerrar_sesiones", { p_perfil: id });
```

```sql
-- Solo service_role: borra las sesiones (y en cascada sus refresh tokens) de un usuario.
create or replace function public.cerrar_sesiones(p_perfil uuid)
returns void language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = p_perfil;
$$;
revoke execute on function public.cerrar_sesiones(uuid) from public, anon, authenticated;
grant execute on function public.cerrar_sesiones(uuid) to service_role;
```

En `cambiarClave`, después de `updateUser`: `await supabase.auth.signOut({ scope: "others" });`. El access token ya emitido sigue vivo hasta que vence (ver JWT expiry en §2.4), y por eso `es_activo()` en RLS sigue siendo necesario.

---

### M-02 · Media · Las acciones administrativas sensibles no dejan rastro

**Ubicación:** `recibos.sql:63`: `check (permiso in ('carga_recibos'))`. El trigger de `recibos.sql:102-106` solo dispara con `old.carga_recibos is distinct from new.carga_recibos`. La Edge Function (`index.ts:70-116`) no registra altas ni resets.

**Impacto:** con datos de salud y sueldos en juego, un admin puede darse `ve_datos_salud` o el rol admin, darle esos permisos a otro, desactivar cuentas o resetear claves sin que quede registro. Tampoco queda rastro de quién borró una capacitación con sus resultados (B-05).

**Remediación:** tabla append-only y trigger genérico.

```sql
create table public.admin_eventos (
  id         bigint generated always as identity primary key,
  accion     text not null check (accion in ('alta','reset_clave','activar','desactivar','rol','ve_datos_salud','borrar_capacitacion')),
  perfil_id  uuid references public.perfiles (id) on delete set null,
  detalle    jsonb not null default '{}',   -- valores viejo/nuevo, sin claves ni PII extra
  hecho_por  uuid references public.perfiles (id) on delete set null,
  en         timestamptz not null default now()
);
alter table public.admin_eventos enable row level security;
revoke all on public.admin_eventos from anon, authenticated;
grant select on public.admin_eventos to authenticated;
create policy "admin_eventos: solo admin lee" on public.admin_eventos
  for select to authenticated using ((select private.es_admin()));
-- Trigger AFTER UPDATE en perfiles que inserte cuando cambie rol, activo o ve_datos_salud
-- (mismo patrón que private.registrar_cambio_carga_recibos, recibos.sql:83-106).
```

Lo ideal es enviar esos eventos también fuera del portal (mail o log externo), para que el propio admin no sea el único lector.

---

### M-03 · Media · Lecturas directas de Storage sin registro ni límite

**Ubicación:** la política `recibos.sql:369-377` da `select` sobre `storage.objects` a todo el que tenga `private.carga_recibos()`. La ruta `src/app/(portal)/recibos/[id]/pdf/route.ts:75-84` baja el archivo y llama a `marcar_recibo_visto` y `registrar_descarga`, con el tope de 300 por hora. Pero ese registro lo hace **la app**, no la base.

**Flujo:** la publishable key y la URL de Supabase son públicas, y la sesión está en cookies legibles por JS (M-04). Quien tiene `carga_recibos` puede listar `recibos.archivo_path` por PostgREST y bajar cada PDF con `GET /storage/v1/object/authenticated/recibos/<path>`. Así no genera eventos `descargado` y no le aplica el tope. Pasa lo mismo cuando se usa el camino A de H-01.

**Remediación**, de menor a mayor esfuerzo:

1. Asignar `carga_recibos` a la menor cantidad de personas posible y activar y revisar los logs de Storage (ver §2.4).
2. Restringir la lectura directa de quien carga a los lotes en **borrador**, que necesita revisar. Los publicados se ven solo a través del portal:

```sql
drop policy "recibos: leer archivo propio publicado o si cargás" on storage.objects;
create policy "recibos: leer propio publicado o borrador si cargás" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'recibos'
    and (
      ((select private.carga_recibos()) and not private.archivo_en_uso_publicado(name))
      or ((select private.es_activo()) and private.es_mi_archivo_publicado(name))
    )
  );
```

   Así un recibo publicado solo lo baja su dueño. Hay que revisar que la pantalla de carga no necesite abrir PDFs ya publicados de otros.
3. Si eso fuera necesario: servir el PDF publicado desde una función `security definer` que primero llame a `registrar_descarga` y después devuelva una **URL firmada de vida corta** (≤ 60 s), sin política de `select` directa.

---

### M-04 · Media · Sin CSP, script de terceros sin SRI y cookies de sesión legibles por JS

**Ubicación**

- `next.config.ts:17-28`: solo `X-Frame-Options`, `nosniff` y `Referrer-Policy`. La respuesta real de `/login` lo confirma: no hay `Content-Security-Policy`.
- `src/components/facturas/vista-facturas.tsx:37,52-53` y `src/components/convertidor/convertidor-farmanexus.tsx:16,129` cargan `https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js` sin `integrity`:
  ```ts
  const s = document.createElement("script");
  s.src = SHEETJS_URL;
  ```
- `src/lib/supabase/navegador.ts:8-12` usa `createBrowserClient`, así que la sesión tiene que ser legible desde JS. Los defaults de `@supabase/ssr` (`DEFAULT_COOKIE_OPTIONS`) son `httpOnly: false`, `sameSite: "lax"` y `maxAge` de 400 días.

**Flujo:** si `cdn.sheetjs.com` (o su DNS) se compromete, el script corre con el origen del portal. Puede leer `document.cookie` (access y refresh token), llamar a la API de Supabase como el usuario y ver los datos de salud de la pantalla de facturas. Sin CSP no hay nada que lo limite. Hoy no hay XSS propio: no hay `dangerouslySetInnerHTML`, y React escapa todo.

**Remediación**

1. **Servir SheetJS desde el propio origen** (copiar el `.min.js` a `public/vendor/` o instalar el tarball oficial). Así desaparece el tercero.
2. CSP. Primer paso, estático, en `next.config.ts`, siguiendo `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md` ("Without Nonces"):

```ts
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",           // paso 2: reemplazar por nonce + 'strict-dynamic' en src/proxy.ts
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self' https://<PROYECTO>.supabase.co", // subida de PDFs desde el navegador
  "frame-src https://www.youtube-nocookie.com",   // videos de capacitaciones
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");
// headers: [..., { key: "Content-Security-Policy", value: csp },
//               { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }]
```

   Segundo paso: CSP con nonce generado en `src/proxy.ts`, como en la sección "Adding a nonce with Proxy" de esa misma guía. Elimina `'unsafe-inline'` en scripts. Obliga a renderizar dinámicamente, cosa que el portal ya hace.
3. Si se deja SheetJS en el CDN mientras tanto, agregar `s.integrity = "sha384-…"; s.crossOrigin = "anonymous";` y `cdn.sheetjs.com` en `script-src`.
4. Opcional: acortar la vida de las cookies con `cookieOptions: { maxAge: 60 * 60 * 12 }` en los tres clientes de `src/lib/supabase/`, y fijar la duración de la sesión en Auth.

---

### M-05 · Media · La contraseña provisoria obligatoria se puede saltear

**Ubicación**

```sql
-- supabase/migrations/20261111170000_portal_inicial.sql:267-276
create or replace function public.marcar_clave_cambiada() ... security definer ...
  update public.perfiles set debe_cambiar_clave = false where id = (select auth.uid());
grant execute on function public.marcar_clave_cambiada() to authenticated;
```

La marca se controla en `src/app/(portal)/page.tsx:30`, `recibos/page.tsx:15`, `src/lib/consultas.ts:79`, `src/lib/novedades.ts:86`, `src/lib/recibos-carga.ts:45` y `recibos/[id]/pdf/route.ts:41`. **No** se controla en `exigirAdmin()` (`src/lib/auth.ts:50-54`), en las páginas de capacitaciones ni de herramientas, en las Server Actions ni en RLS.

**Flujo:** quien recibe una clave provisoria, o el admin que la puso (H-01, camino B), llama `rpc('marcar_clave_cambiada')` con su propio JWT y la publishable key. La marca se apaga sin cambiar la clave, y el admin sigue conociendo una clave válida. Además, con la marca activa se puede usar todo lo que no la controla, incluidas las acciones admin.

**Remediación**

1. Quitar el RPC del alcance de `authenticated` y apagar la marca desde el servidor solo cuando el cambio de clave tuvo éxito. Hacerlo con una función que solo pueda ejecutar `service_role`, llamada desde la Edge Function con una acción nueva `"clave_propia"`. Otra opción es mover el cambio de clave a la Edge Function, que valide la actual y luego haga `updateUserById` y el `update` de la marca.

```sql
revoke execute on function public.marcar_clave_cambiada() from authenticated;
```

2. Centralizar el chequeo en un guard común (`exigirUsuarioHabilitado()`), que usen todas las páginas y acciones salvo `/cuenta` y `cambiarClave`:

```ts
// src/lib/auth.ts
export async function exigirUsuarioHabilitado(): Promise<Usuario> {
  const usuario = await getUsuarioActual();
  // notFound() y no redirect("/"): el layout de "/" ya muestra "cuenta no habilitada" y evita un bucle.
  if (!usuario.activo) notFound();
  if (usuario.debeCambiarClave) redirect("/cuenta?primera=1");
  return usuario;
}
export async function exigirAdmin(): Promise<Usuario> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.esAdmin) redirect("/");
  return usuario;
}
```

3. Opcional, más fuerte: agregar `and not debe_cambiar_clave` dentro de `private.es_activo()`. `/cuenta` y `cambiarClave` siguen funcionando, porque usan Auth y la lectura del perfil propio (`perfiles: leer el propio`, `portal_inicial.sql:175-177`), que no depende de `es_activo()`. Hay que probar que el layout muestre el aviso correcto y no "cuenta no habilitada".

---

### B-01 · Baja · Fórmulas en el CSV de facturas (CSV injection)

`src/components/facturas/vista-facturas.tsx:203-207`: `esc()` solo entrecomilla `"`, `;` y saltos de línea. Los textos vienen de la planilla de Google, que se alimenta de mails de prestadores: contenido externo. Una celda como `=HYPERLINK(...)` se ejecuta al abrir el CSV en Excel. El `.xlsx` de SheetJS no tiene el problema.

```ts
const esc = (v: unknown) => {
  let s = v === null || v === undefined ? "" : typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutraliza fórmulas
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
```

### B-02 · Baja · Sin rate limit propio en login ni en el cambio de clave

`src/app/login/acciones.ts:21` y `src/app/(portal)/acciones.ts:48`. Este último es un oráculo para adivinar la clave actual desde una sesión robada. Con usuarios predecibles (`nombre@portal.interno`), la única barrera es el límite de Supabase Auth (ver §2.4). Los mensajes de error son genéricos (`login/acciones.ts:26-31`), así que no hay enumeración por mensaje. Remediación: verificar los límites de Auth. Si hace falta, un contador por usuario+IP en una tabla `private` con función `security definer`, mismo patrón que `private.frenar_mensajes` (`consultas.sql:193`), o Turnstile en el login.

### B-03 · Baja · `guardarUsuario` sin transacción

`src/app/(portal)/admin/acciones.ts:85-101`: el array `pasos` ejecuta todos los `await` en secuencia, aunque falle el primero, y recién después busca un error. Puede quedar el perfil actualizado con áreas o herramientas borradas y no reinsertadas, o `carga_recibos` sin aplicar. El resultado es *fail-closed*: se pierden accesos, no se ganan. Remediación: una función `public.guardar_usuario(p_id uuid, p_datos jsonb)` `security invoker` con chequeo `private.es_admin()`, como `guardar_capacitacion` (`capacitaciones.sql:160-246`), que haga todo en una transacción.

### B-04 · Baja (Potencial) · Carrera entre publicar un lote y editar sus recibos

Las políticas `recibos.sql:295-308` evalúan `private.estado_lote(lote_id) = 'borrador'`, que es una función `stable` y no toma lock. `publicar_lote` traba el lote con `for update` (`recibos.sql:443`). En READ COMMITTED, un `update`/`insert`/`delete` de recibos concurrente puede ver "borrador" y confirmarse después de la publicación. Requiere dos personas con `carga_recibos` actuando al mismo tiempo. Remediación: trigger `BEFORE INSERT OR UPDATE OR DELETE` en `recibos` que haga `select estado from public.recibo_lotes where id = coalesce(new.lote_id, old.lote_id) for share` y aborte si no está en borrador.

### B-05 · Baja · Integridad de capacitaciones

La corrección la hace la base: el cliente no manda puntaje (`responder_capacitacion`, `capacitaciones.sql:262-333`). Pero la función devuelve `'correcta', k.opcion_id` para **todas** las preguntas en cada intento (`:314`), con hasta 30 intentos por hora (`:289-295`) y sin umbral de aprobación. En el segundo intento cualquiera saca el 100 %. Además, `borrarCapacitacion` (`admin/capacitaciones/acciones.ts:64`) borra en cascada todos los intentos (`capacitaciones.sql:67`, `on delete cascade`). Si las capacitaciones son evidencia de cumplimiento, devolver solo `acerto` hasta aprobar, guardar `aprobado`, y archivar en vez de borrar (o `on delete restrict` en `capacitacion_intentos`).

### B-06 · Baja · `uso_herramientas` acepta datos arbitrarios

`portal_inicial.sql:128` da `insert` de todas las columnas, y la política `:219-221` solo exige `perfil_id` propio y `activo`. Un empleado puede insertar usos de herramientas que no ve, con `creado_en` inventado. Solo ensucia estadísticas. Remediación: `revoke insert on public.uso_herramientas from authenticated; grant insert (herramienta_id) on public.uso_herramientas to authenticated;` y sumar `private.puedo_ver_herramienta(herramienta_id)` al `with check`.

### B-07 · Baja · Validación del PDF solo en el navegador

`src/components/recibos/archivo.ts:8-11` chequea los magic bytes `%PDF` en el cliente. El bucket valida tamaño y `Content-Type` declarado (`recibos.sql:361-362`), y la política de insert (`:379-385`) valida el formato del path, pero no que el lote exista y esté en borrador. Alguien con `carga_recibos` puede subir un archivo que no es PDF o huérfano. El impacto es bajo: la descarga fuerza `application/pdf` y `nosniff`, y un archivo sin fila en `recibos` no lo ve nadie. Remediación opcional: en `registrarRecibo`, bajar los primeros bytes con el cliente del servidor y validar `%PDF`. Sumar `and private.estado_lote(split_part(name, '/', 2)::bigint) = 'borrador'` a la política de insert.

### B-08 · Baja · Modo demo sin guarda de producción

`src/lib/recibos.ts:9-11`: `return process.env.RECIBOS_DEMO === "1";`. Si alguien la carga en Vercel, todos ven recibos inventados y la carga pasa a memoria. Es un problema de integridad, no de fuga. Remediación: `return process.env.NODE_ENV !== "production" && process.env.RECIBOS_DEMO === "1";`.

### B-09 · Baja · Mensajes internos en la pantalla de facturas

`src/lib/planilla/fuente.ts:33,35` pasa `(e as Error).message` a `avisos`, que se renderizan en `vista-facturas.tsx:241`. Los mensajes de `apps-script.ts:31-35` nombran `PLANILLA_SCRIPT_CLAVE` e `ID_PLANILLA`. No se expone la clave ni la URL. Remediación: mostrar un aviso genérico ("No se pudo leer la planilla") y loguear el detalle, o mostrarlo solo a admins.

### B-10 · Baja · Validación de entrada incompleta en las acciones admin

`admin/acciones.ts:67` y `:110`, y `admin-usuarios/index.ts:108`: `id` no se valida como UUID. Las claves no tienen largo máximo (bcrypt trunca en 72 bytes). `nombre` solo tiene mínimo en `guardarUsuario` (`:77`); el máximo de 80 lo impone la base. No hay schema declarativo (Zod). Todo es admin-only y parametrizado, sin inyección. Remediación: `esUuid(id)` (ya existe en `src/lib/recibos/formato.ts`), `clave.length <= 72` y `nombre.length <= 80`.

### B-11 · Baja · `perfiles` con `grant update` sobre toda la tabla

`portal_inicial.sql:128` da `update` en todas las columnas. Que un empleado no se ponga `rol = 'admin'` depende solo de la política `:178-180`. Hoy está bien, pero una política permisiva agregada por error no tendría segunda barrera. Remediación: `revoke update on public.perfiles from authenticated; grant update (nombre, rol, activo, ve_datos_salud, carga_recibos) on public.perfiles to authenticated;` y el trigger de H-01.

### B-12 · Baja · La clave provisoria la elige el admin

`src/components/form-usuario.tsx:103,197`: `type="text"`, sin generador. La clave queda a la vista y es elegida por una persona. Combinado con M-05 y H-01, el admin conoce una clave válida. Remediación: botón "Generar" con `crypto.getRandomValues` (≥ 14 caracteres), mostrarla una sola vez, y aplicar M-05.

### Informativos

- **I-01**: HSTS (`max-age=63072000; includeSubDomains; preload`) lo agrega Vercel en `*.vercel.app`; no está en `next.config.ts`. Si se pasa a dominio propio, agregarlo explícitamente. `Access-Control-Allow-Origin: *` en `/login` viene de la caché estática de Vercel, sin cookies ni datos: no es explotable.
- **I-02**: `npm audit`: 7 moderadas por `minimatch` (GHSA-g3hv-75wg-m249) vía `@typescript-eslint/*`, todas de desarrollo. `npm audit --omit=dev`: **0**. next 16.4.6, react 19.3.0, @supabase/ssr 0.12.7 y supabase-js 2.119.0 sin avisos. No se corrió `audit fix`.
- **I-03**: no hay tests, CI ni `supabase/config.toml`, así que ningún invariante de seguridad (RLS en toda tabla, `revoke execute`) está protegido contra regresiones. Recomendable: un test pgTAP que recorra el catálogo.
- **I-04**: `src/lib/planilla/apps-script.ts:53` acepta `https?://` en links de celdas. React y el regex bloquean `javascript:`. Exigir solo `https://`.
- **I-05**: `src/app/ir/[slug]/route.ts:40-42`: los destinos los carga solo un admin, con CHECK `^https://` en la base. Es un redirect abierto solo para un admin comprometido. Opcional: allowlist de dominios.
- **I-06**: sin `error.tsx` / `global-error.tsx`. Next en producción muestra una pantalla genérica con `digest`, sin stack. Es un tema de UX, no una fuga.
- **I-07**: algunos logs usan `error.message` crudo (`admin/acciones.ts:99`, `(portal)/acciones.ts:58`, `ir/[slug]/route.ts:50`, `admin/capacitaciones/acciones.ts:66`). No se vio PII. Unificar con `error.code ?? "sin_codigo"`, como ya hace `recibos-carga.ts`.
- **I-08**: el ref del proyecto de Supabase de producción aparece en `CLAUDE.md`, `README.md` y `docs/*.md`. No es un secreto (va en la URL pública), pero facilita apuntar al proyecto.

---

## 5. Qué está bien (verificado en código)

**Autenticación y sesión**
- `src/lib/supabase/proxy.ts:34` y `src/lib/auth.ts:22`: `getClaims()`, nunca `getSession()`.
- `src/lib/supabase/proxy.ts:41-47,54-60`: sin sesión, redirige a `/login` con `search` vacío (no hay open redirect) y copia las cookies renovadas. El matcher de `src/proxy.ts:13` cubre las dos rutas con `route.ts`, que además autentican por su cuenta.
- `src/app/(portal)/layout.tsx:11,27-40`: segunda verificación de sesión y bloqueo de contenido si `!activo`.
- `src/lib/auth.ts:41,45`: `esAdmin` y `veDatosSalud` exigen `activo` y se leen de `perfiles`, no de `user_metadata` ni del JWT.
- `src/app/login/acciones.ts:26-31,34`: mensaje genérico (sin enumeración de usuarios) y `redirect("/")` fijo.
- `src/app/(portal)/acciones.ts:7-11`: logout como Server Action (POST), con `signOut()` global por defecto.
- `src/app/(portal)/acciones.ts:33-54`: `cambiarClave` exige la clave actual, mínimo de 10 caracteres del lado del servidor, confirmación y que la nueva sea distinta de la actual.
- `supabase/functions/admin-usuarios/index.ts:24,33-45`: solo POST. Valida el token con `auth.getUser` y exige `rol = 'admin'` y `activo` leídos de la base. Sin CORS abierto.
- `admin-usuarios/index.ts:60-69,96-102`: whitelist de usuario, `rol` solo `admin|usuario` (`esAdmin === true`) y rollback (`deleteUser`) si el alta queda a medias.

**Autorización y base de datos**
- 21 tablas en `public`, 21 `enable row level security` (`portal_inicial.sql:116-122`, `capacitaciones.sql:82-86`, `recibos.sql:75,179-181`, `consultas.sql:64`, `novedades.sql:182,226,260,311`). No hay ninguna `using (true)`.
- Todas las funciones `security definer` tienen `set search_path = ''`, y todas hacen `revoke execute … from public, anon` (`grep` sobre las 11 migraciones). Ninguna es ejecutable por `anon`. Las de trigger también revocan a `authenticated`.
- `portal_inicial.sql:126-127`: `revoke all … from anon` en las tablas.
- `portal_inicial.sql:135-162`: `es_admin()` y `es_activo()` leen `perfiles` con `(select auth.uid())`.
- `portal_inicial.sql:241-261`: el trigger `crear_perfil` crea siempre `rol` usuario e inactivo, sin leer el rol de los metadatos.
- `recibos.sql:285-294`: un empleado solo lee **sus** recibos, de lotes publicados y estando activo. Un admin sin `carga_recibos` no ve nada.
- `recibos.sql:192-197`: grants por columna en `recibos` y `recibo_lotes`. `recibos.sql:295-308`: escritura solo en borrador.
- `recibos.sql:361-366`: bucket privado, 4 MB, solo PDF. `:379-385`: insert con regex anclado (sin path traversal). `:387-393`: no se borra un archivo publicado. `:394`: sin política de update (no se pisan archivos). `src/components/recibos/archivo.ts:20`: `upsert: false`.
- `recibos.sql:426-460`: `publicar_lote` valida el permiso y traba el lote con `for update`.
- `src/app/(portal)/recibos/[id]/pdf/route.ts:41`: valida sesión, `activo`, marca de clave y UUID. `:63-67,75`: RLS y Storage con la sesión del usuario (sin service key). Devuelve 404 uniforme (no revela existencia), `Cache-Control: private, no-store`, `nosniff` y `Content-Disposition` con nombre neutro.
- `capacitaciones.sql:140` (política "correctas: solo admin"), `:276-333`: la corrección la hace la base. El intento se registra con `auth.uid()` y el cliente no manda puntaje.
- `consultas.sql:246-251`: los mensajes los leen el dueño activo o un admin. Las escrituras van solo por RPC con error idéntico para consultas ajenas o inexistentes.
- `novedades.sql`: los comunicados publicados son inmutables (trigger `controlar_comunicado`). `cumpleanos_proximos` devuelve solo nombre, día y mes, sin año.
- Las 32 Server Actions tienen su guard (ver §2.2) y la base vuelve a autorizar.

**Inyección, XSS, CSRF, SSRF**
- No hay `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `localStorage` ni `sessionStorage` en `src/`.
- Sin `.or(`, `.filter(` de PostgREST, `.ilike(` ni `.textSearch(` con datos del usuario; sin `execute format` en SQL.
- `src/app/ir/[slug]/route.ts:33-46`: el destino sale de la base. "interna" exige el mismo origen; "enlace" exige `https:`.
- `src/lib/planilla/apps-script.ts:17,20-29`: la URL sale de una variable de entorno y se valida contra `script.google.com/macros/s/…/exec` antes de enviar la clave, lo que descarta SSRF. El módulo es `server-only`.
- CSRF: las Server Actions son POST con chequeo de Origin/Host (sin `allowedOrigins` en `next.config.ts`, así que vale el default estricto). Las cookies son `SameSite=Lax`.
- Videos: el `video_id` se valida con `^[A-Za-z0-9_-]{11}$` y el iframe queda fijo en `youtube-nocookie.com`.

**Secretos y configuración**
- `.gitignore:34,42`: `.env*` ignorado, con excepción de `.env.example`. `git check-ignore` confirma `.env.local`.
- `git log --all` (78 commits): el único archivo `.env*` que se commiteó alguna vez es `.env.example`. No se encontraron claves reales en el código ni en el historial.
- `NEXT_PUBLIC_*`: solo `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`src/lib/supabase/server.ts:12-13`). `service_role` solo dentro de la Edge Function.
- `src/lib/supabase/server.ts:1` y `src/lib/auth.ts:1`: `import "server-only"`.
- `next.config.ts:16`: `poweredByHeader: false`; `next.config.ts:23-25`: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`. No hay `productionBrowserSourceMaps`.
- `src/app/layout.tsx:13`: `robots: { index: false, follow: false }`.
- `src/lib/auth.ts:26-30`: `select` con columnas explícitas. No hay `select('*')` en `src/`, y el `Usuario` (con email) no viaja a componentes cliente.

---

## 6. Plan de remediación priorizado

### Inmediato (antes del próximo deploy / esta semana)

1. **Revisar §2.4 en los paneles**: signups desactivados, rate limits de Auth, Verify JWT de la Edge Function, `RECIBOS_DEMO` ausente en Vercel, bucket privado y logs activos. No requiere código.
2. **M-05**: `revoke execute on function public.marcar_clave_cambiada() from authenticated` y apagar la marca desde la Edge Function. Agregar `exigirUsuarioHabilitado()`.
3. **H-01**: migración con el trigger `bloquear_autoasignacion` y revisar hoy `permiso_eventos` y quién tiene `carga_recibos`.
4. **M-04 (parte barata)**: servir SheetJS desde el propio origen y agregar la CSP estática en `next.config.ts`.

### Corto plazo (2 a 4 semanas)

5. **M-01**: acción `estado` en la Edge Function con `ban_duration` y `cerrar_sesiones`, y cierre de sesiones en reset y en `cambiarClave`.
6. **M-02**: tabla `admin_eventos` y trigger en `perfiles`. Registrar `alta` y `reset_clave` en la Edge Function.
7. **M-03**: restringir la lectura directa de Storage de quien carga a lotes en borrador (o URL firmada corta).
8. **B-01, B-08, B-10, B-06, B-11**: cambios de pocas líneas.

### Hardening / mediano plazo

9. CSP con nonce en `src/proxy.ts` (M-04, paso 2) y cookies de vida más corta.
10. **B-03**: `guardar_usuario` como RPC transaccional. **B-04**: trigger con `for share`.
11. **B-02**: rate limit propio o Turnstile en login. **B-12**: generador de clave provisoria.
12. **B-05**: umbral de aprobación y archivar en vez de borrar capacitaciones.
13. **I-03**: tests mínimos (pgTAP con invariantes de RLS y `revoke execute`, y unit tests de los validadores) y CI que corra `lint`, `typecheck` y `npm audit --omit=dev`.
14. **I-06, I-07, I-04, B-09**: `error.tsx`, logs con `error.code`, links solo `https`, avisos genéricos.
