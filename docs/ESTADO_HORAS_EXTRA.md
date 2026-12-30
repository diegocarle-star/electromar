# Estado: Horas extra

Actualizado: 15/12/2026 · Publicado en producción (`main`, migración aplicada en `dsykufdkblyhpmjgumxc`).

## Qué está hecho

- **Migración SQL (`supabase/migrations/20261216120000_horas_extra.sql`):**
  - Tablas `public.horas_extra`, `public.hora_extra_eventos` (append-only inmutable) y `public.hora_extra_mensajes` (inmutable) con RLS activo (`select` propio para usuario activo o todo para admin) y sin escritura directa desde el cliente.
  - RPC públicas `security definer` (`set search_path = ''`): `crear_hora_extra`, `resolver_hora_extra` (bloquea auto-resolución), `rendir_hora_extra`, `reabrir_rendicion_hora_extra` (bloquea auto-reapertura), `cancelar_hora_extra`, `anular_hora_extra`, `enviar_mensaje_hora_extra`, `marcar_hora_extra_leida` y `suscripciones_admins`.
  - Cruce de medianoche (`hora_hasta <= hora_desde`), rango de 15 min a 16 h, marca automática `retroactiva`, bloqueo de solapamientos por rango real `[inicio_en, fin_en)` en hora de Argentina (`America/Argentina/Buenos_Aires`), extensión de `mensaje_adjuntos` / `private.puede_ver_chat` / `private.validar_adjunto` para adjuntos de tipo `hora_extra`, ampliación de `private.frenar_mensajes` y `avisos_leidos` (`hora-extra:`), y desactivación de `herramientas.slug = 'horas-extra'`.
- **Lógica pura (`src/lib/horas-extra/`):**
  - Cálculo de franjas y cruces de medianoche, detección retroactiva, clasificación `habil` vs. `finde_feriado` contra `feriados`, resumen personal del mes, registro por usuario, armado de Excel (2 solapas: *Resumen por usuario* y *Detalle*), textos centralizados y adaptador para el chat compartido.
- **Interfaz y servidor (`src/lib/horas-extra.ts`, `src/app/(portal)/mi-jornada/`, `src/app/(portal)/admin/horas-extra/`, `src/components/horas-extra/`):**
  - **Mi jornada** abierta a todos los usuarios activos (`secciones.ts`): quien tiene horario asignado ve pestañas *Mi presencia* y *Horas extra*; quien no tiene horario entra directo a `/mi-jornada/horas-extra`.
  - Pantallas de empleado (`/mi-jornada/horas-extra` y `/mi-jornada/horas-extra/[id]`): resumen del mes, formulario de pedido con aviso retroactivo/cruce de medianoche, listado ordenado, cancelación de pendientes, rendición de lo realizado sin editar horarios, historial y chat en vivo con adjuntos.
  - Pantallas de administración (`/admin/horas-extra` y `/admin/horas-extra/[id]`): bandeja con filtros, registro por usuario (hábil vs. finde/feriado) + **Exportar a Excel** con SheetJS local (`public/vendor/`), acciones de aprobar/rechazar/reabrir/anular (bloqueando auto-resolución propia), historial y chat en vivo con adjuntos.
- **Notificaciones completas:**
  - Insignias de menú lateral (`Mi jornada` y `Horas extra`), filas en "Notificaciones del día" / campana (`src/lib/novedades.ts`, `src/components/novedades/recuadro-hoy.tsx`), avisos en vivo por Realtime con sonido y cartel (`EscuchaChat`), y Web Push con portal cerrado (`src/lib/push/`, `public/sw.js` `portal-sin-conexion-v5`).

## Qué está probado

- `pruebas/permisos/probar.mjs` (PGlite): **1705 pruebas OK, 0 fallas** (cubre las 75 comprobaciones nuevas de Horas extra: RLS, bloqueo de auto-resolución, cruces de medianoche, solapamientos entre días, cancelación, rendición, reapertura, anulación, inmutabilidad, chat, adjuntos en Storage simulado, timbre Realtime simulado, `avisos_leidos` y `suscripciones_admins`).
- `pruebas/horas-extra/prueba.ts`: **32 pruebas OK, 0 fallas**.
- `pruebas/chat/prueba.ts`: **64 pruebas OK, 0 fallas**; `pruebas/novedades/prueba.ts`: **113 pruebas OK, 0 fallas**; `pruebas/push/prueba.ts`: **35 pruebas OK, 0 fallas**; `pruebas/tareas/prueba.ts`: **183 pruebas OK, 0 fallas**.
- `npm run lint` y `npm run build` sin errores (`50` rutas compiladas).
- Migración aplicada en `portal-pruebas` (`cpdzdonxgoqxcuabdezy`): Security Advisor sin alertas RLS en las tablas nuevas y `herramientas.slug = 'horas-extra'` desactivada (`activa = false`, `destino = null`).

## Publicado en producción (15/12/2026)

- Migración `supabase/migrations/20261216120000_horas_extra.sql` aplicada en producción (`dsykufdkblyhpmjgumxc`) con `0` alertas RLS nuevas en Security Advisor y `herramientas.slug = 'horas-extra'` desactivada (`activa = false`, `destino = null`).
- Código mergeado a `main` y subido a GitHub para deploy automático en Vercel (`portal-usuarios-sage.vercel.app`).
- **Pendiente de verificación manual en vivo en producción / `dev`:** probar en navegador real el flujo completo (pedido anticipado/retroactivo, cruce de medianoche, bloqueo de auto-resolución, rendición, reapertura, chat con adjunto, Realtime, Web Push, descarga real del `.xlsx`) y avisar a Baltazar que haga `git pull`.
