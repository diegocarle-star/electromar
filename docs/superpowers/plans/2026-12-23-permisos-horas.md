# Permisos por horas: plan de implementación

> **Para agentes:** `subagent-driven-development`, un implementador y un revisor (Sonnet) por tarea, sin revisión final de rama.

**Objetivo:** que una persona pida salir unas horas, un administrador lo apruebe y Presencia no le exija ese tiempo.

**Arquitectura:** módulo propio (`permisos_horas*` en la base, `src/lib/permisos-horas*` en el código) que vive dentro de las pantallas de
Inasistencias. Presencia se ajusta al leer con funciones puras nuevas; en los archivos compartidos se agregan pocas líneas.

**Stack:** Next.js 16, React 19, Supabase (Postgres, RLS, Storage), pruebas con `node` y PGlite.

**Spec:** `docs/SPEC_PERMISOS_HORAS.md` (manda).

## Restricciones globales

- Solo `C:\dev\portal-inasistencias-permisos`, rama `feat/permisos-horas`. Nada de docker, `supabase`, bases remotas ni push.
- **Ninguna prueba existente se modifica ni se borra**; solo se agregan. Si una choca, frenar y avisar.
- Funciones SQL: `security definer`, `set search_path = ''`, nombres calificados, `revoke execute … from public, anon, authenticated` y después
  `grant` a `authenticated` solo en las públicas, `comment on`. Toda función reemplazada parte de su **última** versión.
- Motivo, comentario, nombres de personas y de archivos, y el horario del permiso: nunca en logs, timbre, push, URL ni título de pestaña.
- Textos en español rioplatense, en `src/lib/permisos-horas/textos.ts`. Sin dependencias nuevas. Sin `any`.
- Toda página y Server Action arranca con `exigirUsuarioHabilitado()` o `exigirAdmin()`.
- No cambian `estadoDelDia`, `estadoDelDiaEnCurso`, `estadoVivo`, `materializar`, `superponer`, `EstadoVista`, `presencia_diaria`, `public/sw.js`
  ni `avisos_leidos_clave_check`. No hay pestaña nueva.
- Archivos que también tocan otras ramas (`presencia/*`, `mi-jornada/page.tsx`, `novedades*`, `recuadro-hoy.tsx`): solo líneas mínimas.
- `src/lib/permisos-horas/*.ts` son puros (sin `server-only`, el reloj entra por parámetro); `src/lib/permisos-horas.ts` es `server-only`.
- Referencia en verde antes de empezar: permisos 3162, inasistencias 136, presencia 496, push 35.

## Foco de revisión

1. Permiso de 12 a 15 con almuerzo de 13 a 14 descontado: resta 2 h, no 3.
2. La computadora quedó conectada durante el permiso: 8 h reales con 2 h de permiso da exigido 8, sin horas a favor.
3. Un administrador pide para sí mismo: no puede aprobarlo ni pedirse el comprobante.
4. Un aprobado que ya empezó: el dueño no lo cancela; antes de empezar, sí.
5. Horas que llegan como `10:00:00` desde la base y `10:00` desde el formulario: se tratan igual; `25:00` y `9:5` se rechazan.

---

### Task 1: base de datos

**Archivos:** crear `supabase/migrations/20261229120000_permisos_horas.sql`; agregar una sección al final de `pruebas/permisos/probar.mjs` (antes del
resumen, después de Inasistencias, línea 8860 en adelante como modelo) y describirla en `pruebas/permisos/LEEME.md`.
**Modelo:** `20261223120000_inasistencias.sql`.

**Produce:**
- `permisos_horas`, `permiso_horas_archivos` (`permiso_id`), `permiso_horas_eventos` (`permiso_id`), con las columnas de la spec, sección 5.
- Estados `pendiente`, `aprobado`, `rechazado`, `cancelado`. Eventos: `pedido`, `comprobante_agregado`, `comprobante_pedido`, `aprobado`, `rechazado`, `cancelado`.
- `pedir_permiso_horas(p_perfil uuid, p_fecha date, p_desde time, p_hasta time, p_motivo text, p_comentario text, p_archivos jsonb default '[]') → bigint`
- `resolver_permiso_horas(p_id bigint, p_estado text, p_motivo text default null) → void` (`aprobado` | `rechazado`)
- `pedir_comprobante_permiso(p_id bigint) → void`; `agregar_comprobante_permiso(p_id bigint, p_archivos jsonb) → void`
- `cancelar_permiso_horas(p_id bigint, p_motivo text default null) → void`
- `permisos_horas_dias(p_desde date, p_hasta date) → table (perfil_id uuid, fecha date, hora_desde time, hora_hasta time)`, solo aprobados
- `permiso_horas_suscripciones(p_id bigint) → table (endpoint text, p256dh text, auth text)`
- Errores: los de inasistencias que apliquen (`no_autorizado`, `persona_invalida`, `motivo_invalido`, `comentario_largo`, `comentario_obligatorio`,
  `archivos_invalidos`, `archivo_no_encontrado`, `archivo_usado`, `archivo_grande`, `demasiados_archivos`, `transicion_invalida`, `estado_invalido`,
  `motivo_largo`, `motivo_obligatorio`) y los nuevos `permiso_no_encontrado`, `fecha_invalida`, `horas_invalidas`, `permiso_superpuesto`,
  `dia_con_inasistencia`, `no_resolves_el_tuyo`.

**Decisiones:**
- Límites: fecha entre hoy − 30 y hoy + 365 (hoy de Argentina); `p_hasta - p_desde >= 15 min`; horas en minutos enteros.
- `pedir_permiso_horas` toma `pg_advisory_xact_lock(hashtext('inasistencias:' || v_dueno::text))`. Superposición con otro permiso `pendiente` o `aprobado`:
  `desde < hasta_otro and hasta > desde_otro` (tocarse en el borde vale). Falta: cualquiera de estado `avisada`, `justificada` o `no_justificada` que cubra la fecha.
- `avisar_inasistencia` no cambia (spec P8).
- Dueño cancela: `pendiente` siempre; `aprobado` si `(fecha + hora_desde) at time zone 'America/Argentina/Buenos_Aires' > now()`. Si no, `transicion_invalida`.
- Agregar comprobante: cualquier estado menos `cancelado`; apaga `comprobante_pedido_en` si inasistencias hace lo mismo con `certificado_pedido_en`.
- `private.puede_leer_ruta_certificado` y `private.validar_archivos_inasistencia` se reemplazan para mirar también `permiso_horas_archivos`, sin perder ningún control.
- Timbre: `private.timbre_inasistencia` no recibe otra tabla; usar `private.tocar_timbre` con tipo `inasistencia` a `u:<dueño>` y `admins`.

- [ ] Pruebas en rojo, agregadas: RLS en las 3 tablas, solo lectura y sin acceso de otro empleado, inactivo, externo ni sin sesión; mismo
  `permiso_no_encontrado` para uno ajeno y uno inexistente; bordes de fecha (30/31 atrás, 365/366 adelante) y de duración (14/15 minutos); `hasta <= desde`;
  choque con permiso y con falta, borde que se toca, y que rechazado y cancelado no bloqueen; nadie resuelve ni se pide comprobante a sí mismo; rechazar y cambiar
  decisión exigen motivo; dueño cancela pendiente, aprobado futuro sí y aprobado ya empezado no; admin cancela con motivo; archivo usado en un permiso no
  entra en una falta y al revés; un admin lee el archivo de un permiso y otro empleado no; historial inmutable; `permisos_horas_dias` solo aprobados,
  columnas exactas, empleado solo lo suyo; un permiso rechazado no aparece en `inasistencias_dias`.
- [ ] Correr `node pruebas/permisos/probar.mjs`: fallan solo las nuevas. Commit `test(permisos-horas): ciclo y permisos en la base`.
- [ ] Migración. Correr de nuevo: 0 fallas y las 3162 anteriores siguen. Commit `feat(permisos-horas): tablas y funciones de la base`.

### Task 2: reglas puras, lecturas y acciones

**Archivos:** crear `src/lib/permisos-horas/{tipos,textos,validar,registro,avisos,presencia}.ts`, `src/lib/permisos-horas/servidor.ts` (server-only),
`src/lib/permisos-horas.ts`, `src/app/(portal)/mi-jornada/inasistencias/permiso/acciones.ts`, `src/app/(portal)/admin/inasistencias/permiso/acciones.ts`,
`src/app/(portal)/inasistencias/archivos/permiso/[id]/route.ts`, `pruebas/permisos-horas/{prueba.ts,LEEME.md}`; modificar `src/lib/push/{validar,enviar}.ts` (solo agregar).
**Modelo:** los archivos equivalentes de `inasistencias`. Reutilizar `Motivo`, `MOTIVOS`, `NOMBRE_MOTIVO`, `validarArchivos`, `BUCKET_CERTIFICADOS`, `limpiarTexto`,
`validarMotivo`; lo común de la ruta de archivos se extrae a una función compartida, sin cambiar la ruta que ya existe por fuera.

**Produce (nombres exactos):**
```ts
// tipos.ts
type EstadoPermiso = "pendiente" | "aprobado" | "rechazado" | "cancelado"; // y ESTADOS_PERMISO
type TramoPermiso = { desde: string; hasta: string };                     // "HH:MM"
type PermisoDia = TramoPermiso & { perfil_id: string; fecha: string };
type PermisoHoras = { id; perfilId; perfilNombre; fecha; desde; hasta; motivo: Motivo; comentario; estado: EstadoPermiso; cargadoPor; cargadoPorNombre;
  comprobantePedidoEn; resueltoPor; resueltoPorNombre; resueltoEn; motivoResolucion; creadoEn; actualizadoEn; archivos: ArchivoInasistencia[]; eventos };
// validar.ts
normalizarHora(valor: unknown): string | null                             // "10:00:00" y "10:00" → "10:00"; inválidas → null
validarPermiso(entrada, hoy: string, horario?: HorarioDelDia | null): { ok: true; datos } | { ok: false; error }
validarResolucionPermiso(entrada): igual forma
// presencia.ts
type ContextoPermisos = { permisos: readonly PermisoDia[]; horarios: Record<string, HorarioDelDia | null> }; // clave `${perfil}|${fecha}`
minutosDePermiso(horario: HorarioDelDia | null, tramos: readonly TramoPermiso[]): number
horarioConPermisos(horario: HorarioDelDia | null, tramos: readonly TramoPermiso[]): HorarioDelDia | null
ajustarFilas<T extends FilaDiariaBase>(filas: readonly T[], ctx: ContextoPermisos, ahora: Date): (T & { permisos?: TramoPermiso[]; minutos_permiso?: number })[]
type PermisoHoy = { hasta: string; en_curso: boolean; fin_ms: number };
permisoDeHoy(perfilId: string, permisos: readonly PermisoDia[], ahora: Date): PermisoHoy | null // el que está en curso; si no, el último terminado hoy
// registro.ts
registroPermisosDelMes(permisos, mes): { perfilId; nombre; aprobados: number; minutos: number; pendientes: number; rechazados: number }[]
// permisos-horas.ts (server-only)
getMisPermisos(perfilId); getPermiso(id, { soloDe? }); getPermisosAdmin(filtros); contarPermisosPendientes(); // como inasistencias
cargarContextoPermisos(desde, hasta): Promise<ContextoPermisos>           // si falla: vacío, y Presencia queda como hoy
avisosDePermisos(usuarioId, esAdmin, ahora): Promise<AvisosPermisos>      // { pendientesAdmin; propios: { id; tipo: "aprobado"|"rechazado"|"comprobante"; instante; fecha }[] }
// acciones
pedirPermiso(datos), agregarComprobante(id, archivos), cancelarMiPermiso(id)
cargarPermiso(datos con perfilId), resolverPermiso(id, estado, motivo, esCambio?), pedirComprobante(id), cancelarPermiso(id, motivo), agregarComprobanteAdmin(id, archivos)
```

**Decisiones:**
- `validarPermiso` con horario: `libre` o `feriado` → "Ese día no trabajás: no hace falta pedir permiso."; fuera de la jornada → "Ese horario está fuera de tu jornada (de 9:00 a 17:00).";
  toda la jornada → "Ese permiso cubre toda tu jornada. Si no vas a venir, usá “Avisar una inasistencia”."; sin horario (`null` o ausente) no se controla. La acción resuelve el horario con `mapaHorarioEfectivo`.
- `ajustarFilas` sigue la sección 6 de la spec. No toca `feriado`, `libre` ni `sin_horario`. Exigido = `Math.max(esperados - permiso, Math.min(reales, esperados))`;
  % con `cumplimientoPct`; estado con `estadoDelDia` y el horario corrido. Si `esperados - permiso <= 0`, estado de salida `justificada` y % `null`
  (el tipo de salida admite `EstadoDia | "justificada"`). Hoy sin terminar (`esDiaEnCurso`): solo pasan a `en_curso` una `llegada_tarde` que ya no lo es y un
  `ausente` antes de entrada corrida + `max(15, tolerancia)`; el % sigue `null`.
- `horarioConPermisos`: un tramo que empieza en la entrada + tolerancia o antes corre la entrada a su fin; uno que termina en la salida − tolerancia o después trae la salida a su inicio. Tramos pegados se unen antes.
- Sin permisos, `ajustarFilas` devuelve las mismas filas, campo por campo.
- Push: `armarContenidoPushPermiso({ id, paraAdmin })`, títulos "Hay un pedido de permiso" / "Se actualizó tu permiso", cuerpo "Abrí el portal para verlo.",
  destinos `/admin/inasistencias/permiso/<id>` y `/mi-jornada/inasistencias/permiso/<id>`, tag `per-adm-<id>` / `per-usr-<id>`.

- [ ] Pruebas en rojo en `pruebas/permisos-horas/prueba.ts`: las 6 filas de la tabla de la spec (jornada 9–17 sin almuerzo, 480 min), las 5 del foco de revisión que sean puras,
  permiso al inicio, al medio y al final, dos en un día, hoy sin terminar, `permisoDeHoy` antes, durante, en el minuto de fin y después, horario cambiado, un texto por cada código
  de error, registro (solo aprobados suman horas), campana y push sin datos personales y con destino aceptado por `public/sw.js`.
- [ ] Implementar hasta verde. `node pruebas/permisos-horas/prueba.ts`, `node pruebas/inasistencias/prueba.ts` (136), `npx tsc --noEmit`, `npm run lint`. Un commit de pruebas y uno de código.

### Task 3: pantallas

**Archivos:** crear `src/components/permisos-horas/{form-permiso,lista-mios,detalle,acciones-admin,acciones-empleado,subir-comprobante,estado-chip,vista-admin,formato}.tsx` (los que hagan falta),
páginas `permiso/nuevo/page.tsx` y `permiso/[id]/page.tsx` en `src/app/(portal)/mi-jornada/inasistencias/` y `src/app/(portal)/admin/inasistencias/`; modificar las `page.tsx` de esas dos carpetas,
`admin/inasistencias/registro/page.tsx`, `lista-mias.tsx`, y el contador del menú (`src/app/(portal)/layout.tsx` o donde se use `contarInasistenciasPendientes`).

**Textos fijos:** botón "Pedir permiso por horas"; campos "Día", "Desde qué hora", "Hasta qué hora", "Motivo", "Comentario (opcional)", "Comprobante (foto o PDF)"; botón "Enviar pedido";
estados "Pendiente", "Aprobado", "Rechazado", "Cancelado"; títulos de bloque "Permisos por horas" e "Inasistencias"; ayuda "Para salir un rato a un trámite o turno y volver. Si no vas a venir en todo el día, avisá una inasistencia."

- [ ] Empleado: los dos botones juntos arriba; la lista de permisos en un bloque y la de faltas en otro; formulario; detalle con historial, subir comprobante y cancelar (solo cuando P10 lo permite).
- [ ] Administrador: bloque "Permisos por horas" con los mismos filtros de persona y mes de la URL (el filtro de estado sigue siendo solo de faltas; con un estado elegido no se muestran permisos), pendientes primero;
  botón "Cargar permiso por otra persona"; detalle con Aprobar, Rechazar, Pedir comprobante, Cambiar la decisión y Cancelar; en el propio, "Lo tiene que resolver otro administrador.";
  registro con tabla de permisos (aprobados y horas, por ejemplo "3 h 30 min"); el contador del menú suma los permisos pendientes de otros.
- [ ] Mismos patrones de accesibilidad y clases que Inasistencias (foco al abrir y volver, `role="alert"`, alto mínimo 44 px), y sirve en 375 px de ancho.
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm run build` y las suites de Task 2 en verde. Commit.

### Task 4: Presencia y campana

**Archivos:** modificar `src/app/(portal)/presencia/{acciones.ts,reportes/page.tsx}`, `src/app/(portal)/mi-jornada/page.tsx`, `src/lib/presencia/{alertas,vista}.ts`,
`src/components/presencia/{persona-viva,lista-viva,jornada-dia-a-dia,jornada-hoy,tabla-reportes,reportes-tipos,reportes-export}*`, `src/lib/novedades.ts`, `src/lib/novedades/avisos.ts`,
`src/components/novedades/recuadro-hoy.tsx`; crear `src/components/permisos-horas/marca-permiso.tsx`; agregar pruebas en `pruebas/permisos-horas/prueba.ts` (alertas, vista y resumen incluidos).

**Consume:** `ajustarFilas`, `cargarContextoPermisos`, `permisoDeHoy`, `avisosDePermisos`, `contarPermisosPendientes`.

**Decisiones:**
- En cada lectura: `superponerFilas(ajustarFilas(filas, ctx, ahora), avisos)`. El contexto se pide una vez por página, para todo el rango.
- `FilaViva` suma `permiso_hoy?: PermisoHoy | null` (solo si hoy trabaja). `alertasDe`: con `en_curso`, ninguna alerta; si ya terminó, A1 y A2 cuentan desde
  `Math.max(lo de siempre, fin_ms)`. `cuentaComoAusente`: con `en_curso`, no. Un `aviso_hoy` manda sobre el permiso.
- Lista en vivo: sin conexión y en curso, "De permiso hasta las 12:00" en lugar del estado; conectada, como marca chica.
- Marca del día: "Permiso 10:00–12:00". Exportación: columna nueva al final, "Permiso (minutos)".
- Campana: fila de administrador "1 pedido de permiso por resolver" / "N pedidos de permiso por resolver"; al dueño, "Tu permiso fue aprobado", "Tu permiso fue rechazado", "Te pidieron el comprobante de tu permiso".
  Clave `clavePermisoHoras(id, tipo, instanteIso)` → `inasistencia:permiso-<id>:<tipo>:<instante>`; tiene que pasar `esClaveAviso`.

- [ ] Pruebas en rojo: A1/A2 durante, justo al terminar y 31 minutos después; ausente en vivo; falta más permiso (manda la falta); `resumirPeriodo` y `agregarReportePorPerfil` con filas ajustadas
  (sin horas a favor); clave de campana aceptada; sin permisos, mismos resultados.
- [ ] Implementar. Suites: permisos-horas, presencia (496), inasistencias (136), novedades (118), push (35), `tsc`, lint, build. Commit.

### Task 5: prueba completa, guía, video y documentación (la hace el coordinador)

- [ ] Todas las suites de `pruebas/`, `tsc`, lint y build.
- [ ] Recorrido en el navegador contra una base descartable propia (otro `project_id` y otros puertos), datos inventados, 375 px y escritorio.
- [ ] `docs/ESTADO_PERMISOS_HORAS.md`, `CLAUDE.md` del portal, `docs/ESTADO_INASISTENCIAS.md`, `pruebas/*/LEEME.md`, `C:\dev\HANDOFF.md`.
- [ ] Guía PDF y video para empleados en `C:\dev\portal-video-presencia`.
