# Plan: Horas extra

## Objetivo

Reemplazar el Google Form actual de horas extra por un módulo propio dentro del portal (`/mi-jornada/horas-extra` para empleados y `/admin/horas-extra` para administradores), con circuito completo de solicitud, aprobación/rechazo, chat de devoluciones, rendición de lo realizado, registro por usuario con exportación a Excel y notificaciones en todos los canales.

Se trabaja en la rama `feat/horas-extra`, probando contra `portal-pruebas` (`cpdzdonxgoqxcuabdezy`), sin subir a `main` ni tocar producción hasta la aprobación explícita de Agustín.

## Decisiones

- **Flujo y estados:**
  - `pendiente`: cualquier usuario activo puede cargar un pedido (anticipado o retroactivo; si la fecha es anterior a hoy en hora de Argentina, lleva etiqueta visual *"Carga retroactiva"*). Mientras sigue `pendiente`, el propio usuario puede cancelarlo (`cancelada`).
  - `aprobada` / `rechazada`: cualquier admin activo puede aprobar o rechazar (**nunca su propio pedido**, bloqueado en la base). Rechazar exige motivo obligatorio; aprobar admite comentario opcional.
  - `rendida`: sobre un pedido `aprobada`, el usuario carga **qué hizo realmente** (sin poder editar los horarios ya aprobados) y queda asentado automáticamente. Un admin distinto al dueño puede **reabrir la rendición** con motivo obligatorio (vuelve a `aprobada`) si falta detalle.
  - `anulada`: un admin activo puede anular un pedido `aprobada` o `rendida` con motivo obligatorio. No suma horas, queda en historial y su chat pasa a solo lectura.
- **Horarios, cruces de medianoche y solapamiento:**
  - Soporta cruces de medianoche (`hora_hasta <= hora_desde` suma al día siguiente en hora de Argentina, ej. `22:00` a `00:45` = `2 h 45 min`), con duración válida acotada (entre 15 minutos y 16 horas).
  - La base calcula y persiste `[inicio_en, fin_en)` en `timestamptz` (`America/Argentina/Buenos_Aires`) y **bloquea horarios superpuestos** para el mismo usuario entre pedidos activos (`pendiente`, `aprobada`, `rendida`), incluso cuando un cruce de medianoche pisa al día siguiente.
- **Campos del formulario de pedido:**
  - Obligatorios: **Día**, **Hora Desde**, **Hora Hasta** y **Tarea / motivo**.
  - Opcionales: **Quién lo solicitó** (texto libre) y **Observaciones**.
  - **Sin** selector de Empresa.
  - Se arranca **de cero** en el portal (las respuestas viejas del Google Form quedan archivadas en su Google Sheets para consulta histórica).
- **Ubicación en el portal:**
  - **Mi jornada** (`/mi-jornada`) pasa a estar disponible para todos los usuarios activos (`condicion: "activo"`):
    - Quien tiene horario asignado en Presencia (`presenciaActiva`) ve pestañas **Mi presencia** (`/mi-jornada`) y **Horas extra** (`/mi-jornada/horas-extra`).
    - Quien **no** tiene horario asignado es redirigido directo de `/mi-jornada` a `/mi-jornada/horas-extra`, sin consultar ni activar el módulo de Presencia.
  - La tarjeta vieja **`Cargar horas extra`** del Inicio (`herramientas.slug = 'horas-extra'`) se **desactiva** (`activa = false`, `destino = null`), eliminando el link al Google Form.
  - Se agrega **Horas extra** en **Administración** (`/admin/horas-extra`) con pestañas **Pedidos** y **Registro por usuario**.
- **Chat de devoluciones:**
  - Reutiliza el chat compartido del portal (`src/components/chat/`, bucket privado `chats`, entrega por `/adjuntos/<id>`, mensajes inmutables con "Visto", Realtime y 1 adjunto opcional foto/PDF de hasta 4 MB por mensaje).
  - Permanece siempre abierto salvo cuando el pedido está `cancelada` o `anulada` (solo lectura).
- **Registro por usuario y exportación:**
  - Filtro por mes o rango `Desde / Hasta` (por defecto mes calendario actual en hora de Argentina).
  - Totales por persona (cantidad y horas) discriminados por estado (`rendidas`, `aprobadas sin rendir`, `pendientes`, `rechazadas`) y desglose **día hábil vs. fin de semana / feriado** usando la tabla `feriados` existente (sin calcular importes ni porcentajes).
  - Botón **Exportar a Excel** en el navegador usando SheetJS local (`public/vendor/`), generando 2 solapas: *Resumen por usuario* y *Detalle*.
- **Notificaciones completas (4 canales):**
  - **Insignias en menú lateral:** *Mi jornada* (aprobadas pendientes de rendir / resoluciones recientes / mensajes sin leer) y *Horas extra* en Administración (pedidos pendientes de aprobar + mensajes sin leer).
  - **Campana / "Notificaciones del día":** `avisos_leidos` suma el prefijo `hora-extra:` para notificar resoluciones e hitos relevantes sin duplicar avisos ya leídos.
  - **En vivo (Realtime):** timbre con `hora_extra`, `hora_extra_nueva` y `hora_extra_resuelta` (refresco automático + cartel accesible y sonido).
  - **Portal cerrado (Web Push):** RPC `public.suscripciones_admins()` (`security definer`, usada solo en el servidor dentro de `after()`, sin exponer endpoints al navegador ni loguear PII) y actualización de `public/sw.js` (`portal-sin-conexion-v5`) habilitando rutas `/mi-jornada/horas-extra*` y `/admin/horas-extra*`.
- **Seguridad y privacidad (Ley 25.326):**
  - RLS activo en `horas_extra`, `hora_extra_mensajes` y `hora_extra_eventos`, `revoke all` a `anon`, sin escritura directa desde el cliente: toda mutación pasa por RPC `security definer` (`set search_path = ''`).
  - Mensajes y eventos con triggers append-only de inmutabilidad.
  - Avisos visibles en formularios y chat recordando no incluir datos personales de afiliados ni de salud; sin PII en logs de servidor.

## Fases

### Fase 0 — Verificación del estado real *(frena hasta OK de Agustín)*
- Confirmar rama `feat/horas-extra` sobre `main` limpio, `.env.local` apuntando a `portal-pruebas`, estado de migraciones y de `herramientas.slug = 'horas-extra'` en `portal-pruebas`, y corrida base de `pruebas/permisos` y `npm run build`.

### Fase 1 — Base de datos, RLS, RPCs y pruebas de permisos (PGlite)
- Nueva migración `supabase/migrations/20261216120000_horas_extra.sql` con tablas `horas_extra`, `hora_extra_mensajes`, `hora_extra_eventos`, políticas RLS, extensión de `private.puede_ver_chat` / `mensaje_adjuntos` / `avisos_leidos`, desactivación de `herramientas.slug = 'horas-extra'`, RPCs (`crear_hora_extra`, `resolver_hora_extra`, `rendir_hora_extra`, `reabrir_rendicion_hora_extra`, `cancelar_hora_extra`, `anular_hora_extra`, `enviar_mensaje_hora_extra`, `marcar_hora_extra_leida`, `suscripciones_admins`) y pruebas en `pruebas/permisos/probar.mjs`.

### Fase 2 — Lógica pura y pruebas unitarias (`src/lib/horas-extra/` + `pruebas/horas-extra/`)
- Cálculo de duración con cruces de medianoche, detección retroactiva en hora AR, cruce con `feriados` (`habil` vs `finde_feriado`), agregación del registro por usuario, armado de datos para Excel, textos centralizados y suite `pruebas/horas-extra`.

### Fase 3 — Navegación, `Mi jornada` y pantallas del usuario
- Actualización de `secciones.ts`, `layout.tsx`, `/mi-jornada/page.tsx` y nuevas rutas `/mi-jornada/horas-extra` y `/mi-jornada/horas-extra/[id]` con formulario, listado, rendición de lo realizado, historial y chat en vivo con adjuntos.

### Fase 4 — Administración, Registro por usuario y Exportar a Excel
- Nuevas rutas `/admin/horas-extra` (bandeja de pedidos con filtros + pestaña Registro por usuario con exportación Excel de 2 solapas vía SheetJS local) y `/admin/horas-extra/[id]` (aprobar, rechazar, reabrir rendición, anular, historial y chat en vivo).

### Fase 5 — Notificaciones en vivo, Campana, Web Push y Buscador
- Integración con `avisos_leidos`, `RecuadroHoy`, `EscuchaChat`, `enviar.ts`, `public/sw.js` (`portal-sin-conexion-v5`) y suma opcional en `public.buscar` (`security invoker`).

### Fase 6 — Verificación integral en `portal-pruebas` y documentación
- Aplicar migración en `portal-pruebas`, correr `pruebas/permisos`, `pruebas/horas-extra`, `pruebas/novedades`, `pruebas/chat`, `pruebas/push`, `npm run lint`, `npm run build` y pruebas E2E en navegador con usuarios de prueba ficticios. Documentar `ESTADO_HORAS_EXTRA.md`, `PUBLICAR_HORAS_EXTRA.md` y `CLAUDE.md`. Producción queda pendiente de OK explícito de Agustín.
