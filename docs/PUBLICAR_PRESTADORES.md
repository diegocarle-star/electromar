# Publicar: Prestadores

Pasos para llevar la rama `feat/prestadores` a `portal-pruebas` y luego a producción (solo con OK explícito).

## 1. Probar en `portal-pruebas` (`cpdzdonxgoqxcuabdezy`)

1. Confirmar que `.env.local` apunta a `portal-pruebas` (o a Supabase local si se prueba primero con Docker).
2. Aplicar en orden las migraciones de Prestadores en `portal-pruebas`:
   - `supabase/migrations/20261215120000_prestadores.sql`
   - `supabase/migrations/20261215130000_prestadores_safeupdate.sql`
   - `supabase/migrations/20261215140000_prestadores_manual.sql`
   - `supabase/migrations/20261215150000_prestadores_edicion_y_permiso.sql`
   - `supabase/migrations/20261215160000_prestadores_contactos_banco_abm.sql`
3. Dar `perfiles.edita_prestadores = true` a la cuenta de prueba con la que se va a editar (un admin no puede dárselo a sí mismo desde Usuarios).
4. Correr `npm run dev` y verificar:
   - Cuenta con permiso de ver (herramienta asignada, sin `edita_prestadores`): consulta, busca, filtra, ordena y abre la ficha en solo lectura (no ve **Nuevo prestador**, **Editar** ni **Actualizar desde Excel**).
   - Cuenta con `edita_prestadores`: puede cargar el Excel, agregar un nuevo prestador, editar datos/observaciones y eliminar; al reimportar un Excel nuevo se conservan los prestadores manuales y los editados.

## 2. Publicar en producción (`dsykufdkblyhpmjgumxc` + Vercel)

1. Revisar en Vercel > Deployments que el commit actualmente publicado esté incluido en `main` (sin pisar cambios recientes del equipo).
2. Aplicar **primero** en producción (`dsykufdkblyhpmjgumxc`) las 5 migraciones en orden (`20261215120000` → `20261215160000`).
   - Todas son aditivas y conviven con el código anterior sin romper nada.
3. Abrir el PR de `feat/prestadores` → `main` en GitHub, verificar que `npm run lint` y `npm run build` pasen y mergear a `main`.
4. Confirmar en Vercel que el deploy quede `Ready` y sin errores en Runtime Logs.
5. En producción:
   - En **Usuarios**, asignar la herramienta **Prestadores** a quienes puedan **ver** la lista.
   - Habilitar el permiso **"Puede editar prestadores"** (`edita_prestadores`) a los admins de Sistemas (vía otro admin en Usuarios o SQL Editor) y a quienes correspondan para editar/cargar el Excel.
   - Entrar a **Prestadores** → **Actualizar desde Excel** y cargar el archivo `.xlsx` vigente del relevamiento.

## 3. Si algo sale mal (vuelta atrás)

- Código: Instant Rollback en Vercel al deploy anterior.
- Base: las tablas y la herramienta nuevas no afectan ningún módulo existente; si se quisiera ocultarla al instante sin borrar datos, alcanza con poner `herramientas.activa = false` donde `slug = 'prestadores'`.
