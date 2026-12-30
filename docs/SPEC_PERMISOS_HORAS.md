# Spec: permisos por horas

Fecha: 23/12/2026. Rama `feat/permisos-horas`, desde `8084be0`. **Pendiente de aprobación del usuario.**
Amplía `docs/SPEC_INASISTENCIAS.md` (su D8, "irse antes o llegar tarde", había quedado fuera).

## 1. Problema

A veces una persona no falta: sale un rato a un trámite o turno médico y vuelve. Hoy el portal solo permite avisar días completos,
así que ese rato no queda registrado y Presencia muestra a la persona "Desconectada", "Llegada tarde" o "Incompleta", con el % más bajo.

## 2. Qué se arma

**El empleado**, en Mi jornada → Inasistencias: botón **"Pedir permiso por horas"**, al lado de "Avisar una inasistencia".
- Pone día, desde qué hora, hasta qué hora, motivo y comentario opcional. Puede adjuntar el comprobante ahora o después.
- Ve el pedido como Pendiente, Aprobado, Rechazado o Cancelado. Le llega un aviso cuando se resuelve.

**Los administradores**, en Administración → Inasistencias:
- Ven los pedidos por horas en la misma pantalla que las faltas, en su propio bloque, con los pendientes primero.
- **Aprueban o rechazan** (rechazar exige motivo), piden el comprobante y cargan un permiso por otra persona.
- El registro por mes suma cuántos permisos aprobados tuvo cada uno y cuántas horas.

**Presencia:** el tiempo aprobado no se exige. Ejemplos con jornada de 8 horas y permiso aprobado de 2:

| Qué pasó | Se le exige | Resultado |
|---|---|---|
| Salió 2 h y trabajó 6 | 6 h | 100 %, a tiempo |
| Entró 2 h más tarde, con permiso al empezar el día | 6 h | 100 %, no figura "Llegada tarde" |
| Salió 3 h y trabajó 5 | 6 h | 83 %, incompleto: la hora de más cuenta como faltante |
| Volvió antes y trabajó 7 | 7 h | 100 % |
| No usó el permiso y trabajó 8 | 8 h | 100 %, sin horas a favor para otros días |
| Nunca se conectó | 6 h | Ausente: el permiso no cubre el día |

Mientras dura el permiso, la lista en vivo dice **"De permiso hasta las 12:00"** y no salta la alerta de desconexión.

## 3. Decisiones

| # | Tema | Decisión |
|---|---|---|
| P1 | Aprobación | **Decidido (23/12):** se pide y un administrador aprueba o rechaza. |
| P2 | Horas | **Decidido (23/12):** las aprobadas no se exigen. No hay horas a recuperar. |
| P3 | Comprobante | **Decidido (23/12):** opcional; el administrador puede pedirlo. |
| P4 | Pendiente o rechazado | No cambia nada en Presencia. Si se aprueba después, el día se corrige solo. |
| P5 | Día y horario | Un solo día, al menos 15 minutos, dentro de la jornada de la persona. Hasta 30 días atrás y 1 año adelante. |
| P6 | Toda la jornada | No se acepta: el formulario manda a "Avisar una inasistencia". |
| P7 | Choques | No se puede pedir un día que ya tiene una falta, ni a la misma hora que otro permiso. Los rechazados y cancelados no bloquean. |
| P8 | Falta un día con permiso | Se puede avisar igual (alguien se enferma ese día). En Presencia manda la falta. |
| P9 | Quién aprueba | Cualquier administrador, nunca el propio. Se puede cambiar la decisión, con motivo. |
| P10 | Quién cancela | El dueño, mientras esté pendiente o, si está aprobado, hasta la hora en que empieza. Un administrador, siempre, con motivo. |
| P11 | Volvió más tarde | El tiempo de más cuenta como faltante. Si corresponde, un administrador cancela el permiso y carga otro con el horario real. |
| P12 | Quién ve qué | Igual que las faltas: motivo y comprobante, el dueño y todos los administradores. |
| P13 | Motivos | La misma lista que las faltas. |
| P14 | Sin horario asignado | Puede pedirlo; queda registrado y no hay Presencia que ajustar. |

**Fuera de esta versión:** horas a recuperar, tope de permisos por mes, permisos que se repiten y editar un pedido enviado.

## 4. Puntos delicados (leer antes de diseñar otra cosa)

1. **Tablas propias, no filas en `inasistencias`.** Todo lo que lee esa tabla entiende días completos: `inasistencias_dias` taparía el
   día entero y el registro contaría un día. Además, `vacaciones_dias_trabajados` (rama sin publicar) resta cada día
   `no_justificada`: un permiso rechazado de 2 horas le sacaría un día a Vacaciones.
2. **Se ajusta al leer; `presencia_diaria` no cambia.** No sirve `superponer`, que reemplaza el estado del día. Tampoco se tocan
   `estadoDelDia` ni `materializar`: se los llama con datos ajustados.
3. **Archivos compartidos con Vacaciones y avisos directos** (sin publicar): la lógica va en archivos nuevos y en los compartidos se
   agrega lo mínimo. No hay pestaña nueva ni valores nuevos en `EstadoVista`.
4. **No se tocan `public/sw.js` ni `avisos_leidos_clave_check`.** Las rutas cuelgan de `/mi-jornada/inasistencias/` y
   `/admin/inasistencias/`, ya aceptadas, y la campana usa claves `inasistencia:permiso-<id>:…`, que pasan el control actual.

## 5. Base de datos

Una migración, `20261229120000_permisos_horas.sql` (la última usada en otras ramas es `20261228120000`; revisar que siga libre).

**Tablas** (RLS activo, `revoke all`, solo `select`, escritura solo por RPC; lectura del dueño activo o `private.es_admin()`):
- `permisos_horas`: `id`, `perfil_id`, `fecha`, `hora_desde`, `hora_hasta`, `motivo`, `comentario`, `estado` (`pendiente`, `aprobado`,
  `rechazado`, `cancelado`), `cargado_por`, `cargado_por_nombre`, `comprobante_pedido_en`, `resuelto_por`, `resuelto_por_nombre`,
  `resuelto_en`, `motivo_resolucion`, `creado_en`, `actualizado_en`. Los mismos checks que `inasistencias`, más `hora_hasta - hora_desde >= 15 min`.
- `permiso_horas_archivos` y `permiso_horas_eventos`: iguales a las de inasistencias, inmutables.

**RPC** (`security definer`, `set search_path = ''`, `revoke … from public, anon, authenticated` y después `grant`, `comment on`):
- `pedir_permiso_horas(p_perfil, p_fecha, p_desde, p_hasta, p_motivo, p_comentario, p_archivos)` → id. Toma el mismo candado por persona que
  `avisar_inasistencia` y controla P7.
- `resolver_permiso_horas(p_id, p_estado, p_motivo)`, `pedir_comprobante_permiso(p_id)`, `agregar_comprobante_permiso(p_id, p_archivos)`,
  `cancelar_permiso_horas(p_id, p_motivo)`.
- `permisos_horas_dias(p_desde, p_hasta)` → `(perfil_id, fecha, hora_desde, hora_hasta)`, solo aprobados. Un administrador ve todos; un
  empleado, los suyos. **Nunca** devuelve motivo, comentario ni archivos.
- `permiso_horas_suscripciones(p_id)`: push acotado a quien acaba de actuar.

La base controla lo que no depende del horario. "Dentro de la jornada" y P6 los controla la Server Action, que ya sabe resolver el horario
del día; si el horario cambia después, el ajuste usa solo la parte que cae dentro de la jornada.

**Comprobantes:** el mismo bucket privado `certificados`. Se reemplazan, desde su última versión, `private.puede_leer_ruta_certificado` y
`private.validar_archivos_inasistencia` para que conozcan `permiso_horas_archivos`: si no, un archivo de un permiso se podría reutilizar en
una falta, y los administradores no podrían abrirlo. Es lo único existente que cambia, y sigue valiendo con el código anterior.

**Timbre:** `{tipo:'inasistencia', id}` como hoy, solo para refrescar pantallas. **Push** sin nombre, motivo ni horario: "Hay un pedido de permiso" /
"Se actualizó tu permiso".

## 6. Cálculo en Presencia

Funciones puras nuevas en `src/lib/permisos-horas/presencia.ts`. Reciben la fila del día, el horario efectivo y los permisos aprobados.

1. Minutos de permiso = parte dentro de la jornada, sin el almuerzo si el horario lo descuenta, y sin contar dos veces.
2. Exigido = `max(esperados − permiso, min(reales, esperados))`. Así nunca quedan horas a favor para otros días.
3. Un permiso que toca la entrada corre la entrada; uno que toca la salida la adelanta. Con eso se vuelve a llamar a `estadoDelDia`. Si así la entrada o la salida cae en el almuerzo descontado, salta al otro lado del almuerzo.
4. Hoy, sin terminar: solo se corrigen "Llegada tarde" y "Ausente" con la entrada corrida; el % sigue vacío hasta cerrar el día.
5. En vivo: durante el permiso no hay A1 ni A2 ni cuenta como ausente. Después, A2 espera 30 minutos desde el fin del permiso.
6. Orden de aplicación: primero los permisos, después `superponerFilas`: una falta (o vacaciones) manda.
7. Si exigido queda en 0 porque cambió el horario, el día sale del promedio como "Ausencia justificada".
8. Si falla la lectura de permisos, Presencia se ve como hoy.

El día muestra una marca "Permiso 10:00–12:00" en Mi jornada y en reportes, y la exportación suma una columna "Permiso (minutos)".
Mi jornada hoy solo carga el horario del día actual: hay que pedirlo también para las fechas con permiso.

## 7. Cómo se comprueba

- **Permisos de base** (`pruebas/permisos`): otro empleado, un inactivo, un externo y sin sesión no ven ni tocan nada; nadie resuelve el
  propio; choques; cancelación antes y después de la hora de inicio; archivo usado en los dos módulos; `permisos_horas_dias` sin pendientes ni motivo.
- **Funciones puras** (`pruebas/permisos-horas`): cada fila de la tabla de la sección 2, permiso sobre el almuerzo, al principio, al medio y al
  final, dos en el mismo día, hoy sin terminar, alertas durante y después, y falta más permiso.
- **Lo existente sigue igual:** sin permisos, Presencia da exactamente lo mismo. Ninguna prueba actual se modifica.
- `tsc`, lint, build y recorrido en el navegador (celular y escritorio) con datos inventados.

## 8. Publicación

Migración primero en pruebas y después en producción, antes del código; merge por rebase, fuera de horario y con OK del usuario.
Para volver atrás alcanza con revertir el código.
Si Vacaciones o avisos directos se publican antes, esta rama se pasa sobre `main` y se repiten las pruebas (y al revés).
El video y la guía PDF de Inasistencias quedan viejos: no muestran los permisos.
