# Publicar los arreglos de seguridad (acciones inmediatas de la auditoría)

Auditoría completa: `SECURITY_AUDIT.md`. Este cambio resuelve las tres acciones inmediatas:

| Hallazgo | Qué se arregló | Dónde |
|---|---|---|
| **M-05** contraseña provisoria salteable | La marca `debe_cambiar_clave` solo se apaga cuando la clave cambia de verdad (disparador `al_cambiar_clave` sobre `auth.users`); se borró la RPC `marcar_clave_cambiada`. Todas las páginas y acciones exigen haberla cambiado (`exigirUsuarioHabilitado()`). | Migración `20261119200000_seguridad_claves_y_permisos.sql`, `src/lib/auth.ts` |
| **H-01** (camino A) un admin se daba "Puede cargar recibos" | Nadie se cambia sus propios permisos (disparador `antes_de_cambiar_permisos`). La ficha propia los muestra deshabilitados. | Misma migración, `admin/acciones.ts`, `form-usuario.tsx` |
| **M-04** (parte barata) sin CSP y SheetJS de un CDN | CSP en `next.config.ts` y SheetJS servido desde `public/vendor/`. | `next.config.ts`, `public/vendor/xlsx-0.20.3.full.min.js` |

**No resuelto acá** (corto plazo, ver el plan de `SECURITY_AUDIT.md`): H-01 camino B (un admin
resetea la clave de otro y entra como él), M-01 (desactivar no corta las sesiones), M-02 (registro
de acciones de admin), M-03 (descargas directas de Storage) y la CSP con nonce.

## Orden: primero la base, después el código

> **Hecho el 20/11/2026 (pasos 1 y 2):** revisión de solo lectura en producción: 4 admins activos,
> nadie con "Puede cargar recibos", nadie se dio permisos a sí mismo y nadie con contraseña
> provisoria. Migración aplicada desde el SQL Editor y verificada: los dos disparadores existen,
> `marcar_clave_cambiada` ya no está y `authenticated` no ejecuta las funciones nuevas.

La migración es compatible con el portal que está publicado hoy: el código viejo llamaba a
`marcar_clave_cambiada()` después de cambiar la clave e ignoraba el resultado. Con la migración,
esa llamada falla en silencio y la marca igual se apaga por el disparador. Al revés no: el código
nuevo sin la migración dejaría a quien tiene contraseña provisoria sin poder salir de "Mi cuenta".

1. **Revisar quién tiene permisos hoy** (SQL Editor del proyecto de producción, solo lectura):

   ```sql
   select usuario, rol, carga_recibos, ve_datos_salud, activo, debe_cambiar_clave
   from public.perfiles
   where rol = 'admin' or carga_recibos or ve_datos_salud
   order by usuario;

   -- ¿Algún admin se dio a sí mismo "Puede cargar recibos"?
   select creado_en, perfil_usuario, cambiado_por_usuario, valor
   from public.permiso_eventos
   order by id;
   ```

   Si aparece una fila donde `perfil_usuario` es igual a `cambiado_por_usuario` con `valor = true`,
   alguien se dio el permiso a sí mismo: revisarlo con esa persona.

2. **Aplicar la migración en producción** (con OK de Agustín): SQL Editor > pegar entero el archivo
   `supabase/migrations/20261119200000_seguridad_claves_y_permisos.sql` > Run. Comprobar:

   ```sql
   select tgname from pg_trigger
   where tgname in ('al_cambiar_clave', 'antes_de_cambiar_permisos');      -- 2 filas
   select count(*) from pg_proc where proname = 'marcar_clave_cambiada';   -- 0
   ```

3. **Mergear el PR con rebase** (no squash). Vercel publica solo.

4. **Revisar en producción** (con un usuario admin real y, si se puede, uno de prueba):
   - Cualquier página responde con la cabecera `Content-Security-Policy` (DevTools > Network >
     el documento > Headers). Consola sin errores "Refused to…".
   - Facturas: "Exportar a Excel" baja el archivo. Convertidor: carga una planilla.
   - Una capacitación: el video se reproduce.
   - Un recibo: el PDF se abre (esa ruta va sin CSP a propósito).
   - Usuarios > tu propia ficha: las casillas de permisos aparecen deshabilitadas y "Guardar" funciona.
   - Con un usuario de prueba con contraseña provisoria: cualquier sección manda a "Mi cuenta";
     al cambiar la clave, entra normalmente.

> **Hecho el 20/11/2026 (pasos 3 y 4):** PR #10 mergeado con rebase y publicado por Vercel. En
> producción:
> - la respuesta trae la CSP con el origen del proyecto de Supabase y `Permissions-Policy`;
> - `/vendor/xlsx-0.20.3.full.min.js` responde 200 y es idéntico al oficial (mismo sha384);
> - el Convertidor carga SheetJS desde ahí;
> - el video de una capacitación se reproduce;
> - la ficha propia del admin muestra los permisos deshabilitados;
> - la consola no mostró bloqueos.
>
> **Falta verificar:** el PDF de un recibo (todavía no hay recibos cargados) y el flujo completo
> de contraseña provisoria con un usuario real (cambiar la clave apaga la marca).

## Si algo sale mal

- Código: Vercel > Deployments > el deploy anterior > **Instant Rollback**. El código viejo funciona
  con la migración aplicada.
- Base (solo si hiciera falta volver atrás del todo):

  ```sql
  drop trigger if exists al_cambiar_clave on auth.users;
  drop trigger if exists antes_de_cambiar_permisos on public.perfiles;
  drop function if exists private.al_cambiar_clave();
  drop function if exists private.bloquear_autoasignacion();
  create or replace function public.marcar_clave_cambiada()
  returns void language sql security definer set search_path = '' as $$
    update public.perfiles set debe_cambiar_clave = false where id = (select auth.uid());
  $$;
  revoke execute on function public.marcar_clave_cambiada() from public, anon;
  grant execute on function public.marcar_clave_cambiada() to authenticated;
  ```

## Cómo se probó (sin la base de pruebas, que todavía no está disponible)

- `pruebas/permisos` (PGlite, todas las migraciones): **364 pruebas OK, 0 fallas**. Son 16 nuevas:
  la marca no se apaga a mano (ni por RPC ni por la API), se apaga al cambiar la clave, el reset de
  un admin la vuelve a prender, nadie se cambia sus permisos, sí su nombre, y otro admin sí puede.
- Con el Supabase falso local, en el navegador:
  - login con la CSP activa;
  - SheetJS cargado desde `/vendor/` en Facturas y en el Convertidor;
  - el `iframe` de YouTube no queda bloqueado;
  - con contraseña provisoria, Capacitaciones, una capacitación y el Convertidor mandan a "Mi cuenta";
  - la ficha propia del admin tiene los permisos deshabilitados y guarda bien.
- `npm run lint`, `npx tsc --noEmit` y `npm run build` en 0.
- **No probado:**
  - el disparador sobre `auth.users` contra Supabase real (en PGlite se simula el cambio de clave);
  - el video real de YouTube con la CSP (el navegador de prueba no llega a YouTube);
  - el PDF de un recibo real.

  Por eso el paso 4 es obligatorio.
