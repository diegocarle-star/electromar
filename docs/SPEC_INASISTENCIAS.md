# Spec: avisar inasistencias y subir certificados

Fecha: 21/12/2026. Rama `feat/inasistencias`. Aprobada por el usuario el 21/12.

## 2. Qué se arma

**El empleado**, en "Mi jornada" → pestaña nueva **"Inasistencias"**:
- Avisa: desde, hasta, motivo de una lista y comentario opcional.
- Sube el certificado en el momento o después (foto o PDF, hasta 5 archivos de 4 MB).
- Ve el estado de cada aviso y puede cancelarlo mientras nadie lo haya resuelto.

**Los administradores** (todos), en **"Inasistencias"** del menú de Administración:
- Reciben el aviso, ven motivo y certificado, y marcan **Justificada** o **No justificada** (con motivo).
- Pueden **pedir el certificado** si falta y **cargar una inasistencia por otro** (el que avisa por teléfono).
- Tienen el registro por persona y por mes.

**Presencia** muestra "Avisó", "Ausencia justificada" o "Ausencia no justificada" en lugar de "Ausente" a secas.

## 3. Tres puntos delicados (leer antes de diseñar otra cosa)

1. **Los certificados son datos de salud.** Los ven todos los admins (decidido por el usuario el 21/12) y su dueño; nadie más. Van en un
   bucket privado propio y no en `chats`: se suben antes de que exista el aviso, y así su acceso se puede cambiar sin tocar los chats.
   Modelo: `coberturas-formularios`.
2. **Los días cerrados de `presencia_diaria` son definitivos** y el certificado suele llegar días después. Por eso **no** se agrega
   un estado a esa tabla ni se recalcula nada: la inasistencia se **superpone al leer**, con una función pura en TS.
   Si se cancela o cambia la decisión, Presencia se corrige sola.
3. **Entrar al portal para avisar cuenta como conexión.** Quien está enfermo abre el portal en el celular, suma minutos y
   Presencia lo mostraría como "Llegada tarde" o "Incompleto", no "Ausente". Por eso la superposición se aplica a **cualquier** estado
   de un día laborable cubierto por el aviso, no solo a `ausente`. Los minutos conectados se siguen viendo.

## 4. Decisiones

| # | Tema | Decisión |
|---|---|---|
| D1 | Quién ve motivos y certificados | **Decidido (21/12): todos los administradores activos** (`private.es_admin()`) y el propio empleado. |
| D2 | Quién gestiona | Los mismos administradores. **No hay permiso nuevo**: no se tocan `perfiles`, `permiso_eventos` ni `bloquear_autoasignacion`. |
| D3 | Motivos | Lista fija: enfermedad, turno o estudio médico, familiar enfermo, examen, trámite, mudanza, fallecimiento de un familiar, otro. "Otro" exige comentario. |
| D4 | Estados | `avisada` → `justificada` / `no_justificada`, o `cancelada`. Un administrador puede cambiar una decisión, con motivo; queda en el historial. |
| D5 | Nadie resuelve la propia | La de un administrador la resuelve otro. Lo controla la base. |
| D6 | Fechas | Días completos. Desde 30 días atrás hasta 1 año adelante, hasta 60 días por aviso. Dos avisos activos de la misma persona no se pueden superponer. |
| D7 | Certificado después | Se puede agregar mientras no esté cancelada, también ya resuelta. Agregarlo a una `no_justificada` avisa a los admins. Un archivo subido no se borra ni se reemplaza. |
| D8 | Llegar tarde o irse antes | Fuera de esta versión. |
| D9 | Vacaciones | Fuera de esta versión: tienen saldo y aprobación previa. |
| D10 | Aviso al celular (push) | Sin nombre ni motivo: "Hay un aviso de inasistencia" / "Se actualizó tu inasistencia". |
| D11 | Externos | No la ven: `private.es_activo()` ya exige `tipo = 'interno'`. |

## 5. Base de datos

Una migración, `20261223120000_inasistencias.sql` (posterior a `20261222120000`; revisar que siga libre).

**Tablas** (RLS activo, `revoke all`, solo `select`; se escriben solo por RPC):
- `inasistencias`: `id`, `perfil_id`, `desde`, `hasta`, `motivo`, `comentario` (hasta 500), `estado`, `cargada_por`,
  `cargada_por_nombre`, `certificado_pedido_en`, `resuelta_por`, `resuelta_por_nombre`, `resuelta_en`, `motivo_resolucion`, `creado_en`,
  `actualizado_en`. Checks que atan estado y columnas. Índice por `(perfil_id, desde)`.
- `inasistencia_archivos`: `inasistencia_id`, `ruta` única, `mime`, `bytes`, `nombre`, `subido_por`, `creado_en`. Inmutable.
- `inasistencia_eventos`: `avisada`, `certificado_agregado`, `certificado_pedido`, `justificada`, `no_justificada`, `cancelada`, con
  motivo, autor y hora. Inmutable, también desde el panel de Supabase (como `hora_extra_eventos`).

**Lectura de las tres:** el dueño (con `private.es_activo()`) o `private.es_admin()`. Revisar que `es_admin()` siga excluyendo inactivos y externos.

**Bucket privado `certificados`:** ruta `<quien sube>/<uuid>.<jpg|png|webp|pdf>`, 4 MB. Subir: solo a la carpeta propia. Leer: solo si el
archivo está en una inasistencia que puede ver. Sin `update` ni `delete`. Seguir `20261215200000_coberturas_formularios_medico.sql`.

**RPC** (`security definer`, `set search_path = ''`, `revoke … from public, anon`, `comment on`):
- `avisar_inasistencia(p_perfil, p_desde, p_hasta, p_motivo, p_comentario, p_archivos jsonb)` → id. `p_perfil` null = la propia; otra persona, solo un admin.
- `agregar_certificado_inasistencia(p_id, p_archivos jsonb)`: el dueño o un admin. Comprueba que el archivo exista, lo haya subido quien llama, no se haya usado y pese 4 MB o menos.
- `resolver_inasistencia(p_id, p_estado, p_motivo)`: solo admin, nunca la propia, con `for update`. Motivo obligatorio para "no justificada" y para cambiar una decisión.
- `pedir_certificado_inasistencia(p_id)`: solo admin.
- `cancelar_inasistencia(p_id, p_motivo)`: el dueño solo si está `avisada`; un admin, siempre, con motivo.
- `inasistencias_dias(p_desde, p_hasta)` → `(perfil_id, desde, hasta, estado)`: para Presencia. Un admin ve a todos; un empleado, solo lo suyo. **Nunca** devuelve motivo, comentario ni archivos.
- `inasistencia_suscripciones(p_id)`: push acotado a quien acaba de avisar o resolver (modelo: `cob_formulario_suscripciones`).

La superposición de D6 se controla dentro de la RPC, tomando antes un candado por persona (`pg_advisory_xact_lock`), para que dos avisos simultáneos no pasen los dos.

**Avisos:** timbre `{tipo:'inasistencia', id}` con `private.tocar_timbre` a `u:<id>` del dueño y al canal `admins`. Sumar el prefijo
`inasistencia` a `avisos_leidos_clave_check` (última versión en `20261216120000_horas_extra.sql`), sin perder los que ya están.
