# Publicar: Horas extra

Pasos para verificar en `portal-pruebas` y publicar en producción (solo con OK explícito de Agustín).

## 1. Verificación manual en `portal-pruebas` (`cpdzdonxgoqxcuabdezy`)

1. Confirmar que `.env.local` apunta a `portal-pruebas` (`cpdzdonxgoqxcuabdezy`).
2. Confirmar que `supabase/migrations/20261216120000_horas_extra.sql` ya está aplicada (hecho el 15/12/2026). *(Si `PuertaUbicacion` de `c0011de` pidiera la columna/aviso v2 en `portal-pruebas`, aplicar también `20261215180000_presencia_gps_obligatorio_permanente.sql` en `portal-pruebas`).*
3. Correr `npm run dev` y probar con usuarios de prueba ficticios (`CLAUDE.local.md`):
   - Empleado sin horario asignado: entra por **Mi jornada** directo a `/mi-jornada/horas-extra` sin ver Presencia.
   - Empleado con horario asignado: ve pestañas **Mi presencia** y **Horas extra**.
   - Pedido anticipado, pedido retroactivo (aviso visual) y cruce de medianoche (`22:00` a `00:45`).
   - Bloqueo de solapamiento en el mismo día y hacia el día siguiente por cruce de medianoche.
   - Admin no puede aprobar/rechazar su propio pedido; otro admin aprueba/rechaza con devolución en el chat y adjunto PDF/foto.
   - Usuario carga qué hizo realmente (`rendida`), otro admin reabre rendición y anula un pedido de prueba.
   - En `/admin/horas-extra` → **Registro por usuario**: filtro por mes, separación hábil vs. finde/feriado y **Exportar a Excel** (2 solapas).
   - Campana / "Notificaciones del día", insignias en menú lateral y aviso en vivo (Realtime).

## 2. Publicar en producción (`dsykufdkblyhpmjgumxc` + Vercel)

1. Revisar en **Vercel > Deployments** que el último deploy de producción esté incluido en `main` para no pisar trabajo del equipo.
2. Aplicar **primero** en producción (`dsykufdkblyhpmjgumxc`) la migración:
   - `supabase/migrations/20261216120000_horas_extra.sql`
   - Verificar en **Security Advisor** que no haya alertas RLS nuevas y confirmar que `herramientas.slug = 'horas-extra'` quedó desactivada (`activa = false`, `destino = null`).
3. Verificar en Vercel que estén configuradas `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` para Web Push.
4. Mergear `feat/horas-extra` a `main` en GitHub con un **SHA nuevo** (PR mergeado o rebase/commit en `main`, evitando fast-forward sobre un commit descartado por el *Ignored Build Step* de Vercel).
5. Confirmar en Vercel que el deploy quede `Ready` sin errores en logs y probar en vivo una carga de prueba (o verificar que `/mi-jornada/horas-extra` y `/admin/horas-extra` respondan correctamente y la tarjeta vieja del Google Form ya no aparezca en el Inicio).

## 3. Si algo sale mal (vuelta atrás)

- Código: **Instant Rollback** en Vercel al deploy anterior.
- Base: las tablas y RPC de Horas extra son independientes del resto de los módulos; solo si se quisiera volver a mostrar temporalmente el enlace anterior en el Inicio, se reactiva la fila en `public.herramientas` (`slug = 'horas-extra'`).
