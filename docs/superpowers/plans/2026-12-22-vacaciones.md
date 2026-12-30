# Vacaciones: plan de implementación

> **Para agentes:** `subagent-driven-development`, un implementador y un revisor (Sonnet) por tarea, sin revisión final de rama.

**Objetivo:** que el portal calcule los días de vacaciones por antigüedad, muestre el saldo y permita pedir, aprobar y rechazar.

**Arquitectura:** el saldo se calcula y se controla en Postgres, en una sola función; TypeScript solo valida la forma y muestra.
Módulo calcado de Inasistencias: RLS, escritura por RPC, eventos inmutables, timbre, push genérico y superposición en Presencia al leer.

**Stack:** Next.js 16, React 19, Tailwind 4, Supabase. Sin dependencias nuevas.

**Spec:** `docs/SPEC_VACACIONES.md` (manda). **Modelo:** `20261223120000_inasistencias.sql`, `src/lib/inasistencias*`, `src/components/inasistencias/`.

## Restricciones globales

- Solo `C:\dev\portal-vacaciones`, rama `feat/vacaciones`. Nada de docker, `supabase`, bases remotas, `build`, servidores ni push.
- **Ninguna prueba existente se modifica**; solo se agregan. Si una choca, frenar y avisar.
- Toda función SQL: `set search_path = ''`, nombres calificados, `revoke execute … from public, anon, authenticated` y recién ahí el `grant`
  que corresponda, `comment on` con sus códigos de error. `security definer` solo si hace falta. "Hoy" es `private.hoy_ar()`.
- Observaciones, motivos, fechas y nombres: nunca en logs, timbre, push, URL ni título de pestaña.
- Textos en español rioplatense con voseo, en `src/lib/vacaciones/textos.ts`. Fechas en pantalla `dd/mm/aaaa`.
- Toda página y Server Action arranca con `exigirUsuarioHabilitado()` o `exigirAdmin()`.
- `estadoDelDia`, `estadoDelDiaEnCurso`, `estadoVivo` y `presencia_diaria` no cambian.
- Antes de usar APIs de Next, leer la guía en `node_modules/next/dist/docs/`.
- Referencia en verde antes de empezar: permisos 3162, inasistencias 136, presencia 496, novedades 118, push 35, `sw` 32.

## Foco de revisión

1. Un empleado sin fecha de ingreso, o con ingreso futuro: mensaje claro, nunca "0 días" ni un error genérico (Task 2 y 3).
2. Saldo que queda negativo por un ajuste o un cambio de fecha: se muestra y no rompe ni la pantalla ni las cuentas (Task 1 y 3).
3. Un pedido que cruza el 30/9 o el 31/12: se carga entero al año en que empieza (Task 1).
4. Dos administradores resolviendo a la vez, o una pestaña vieja: el segundo ve que ya está resuelto, sin perder lo escrito (Task 1 y 3).
5. 29 de febrero y fines de mes como fecha de ingreso (Task 1).

---

### Task 1: base de datos

**Archivos:** crear `supabase/migrations/20261228120000_vacaciones.sql`; agregar una sección al final de `pruebas/permisos/probar.mjs`
(antes del resumen) y describirla en su `LEEME.md`.

**Produce, tablas** (RLS activo, `revoke all`, solo `select` para el dueño activo o `private.es_admin()`):
- `vacaciones_legajos(perfil_id pk, fecha_ingreso date, actualizado_por, actualizado_en)`. `fecha_ingreso` desde 1950-01-01 y hasta un año adelante.
- `vacaciones_periodos(perfil_id, anio, dias_trabajados int 0–366, actualizado_por, actualizado_en)`, pk `(perfil_id, anio)`.
- `vacaciones_ajustes(id, perfil_id, anio, dias int ≠ 0 entre −60 y 60, motivo 3–500, autor_id, autor_nombre, creado_en)`. Inmutable.
- `vacaciones_pedidos(id, perfil_id, anio, desde, hasta, dias generado = hasta − desde + 1, observaciones ≤ 500, estado, cargado_por, cargado_por_nombre,
  resuelto_por, resuelto_por_nombre, resuelto_en, motivo_resolucion ≤ 500, creado_en, actualizado_en)`. Checks que atan estado y columnas.
- `vacaciones_eventos(id, perfil_id, pedido_id null, tipo, detalle, motivo, autor_id, autor_nombre, creado_en)`, inmutable. Tipos: `pedida`, `cargada`,
  `aprobada`, `rechazada`, `cancelada`, `ingreso`, `dias_trabajados`. En los dos últimos, `detalle` guarda "antes → después".

**Produce, cálculo** (`private`, sin acceso para `authenticated`):
- `vacaciones_anio(p_desde date) → int`: el año de la fecha si el mes es ≥ 10; si no, el anterior.
- `vacaciones_dias_ley(p_ingreso date, p_anio int, p_trabajados int) → int`. Con `f = 1/1/(p_anio+1)`: ingreso ≥ `f` → 0; ingreso + 6 meses > `f` →
  `floor(p_trabajados / 20)`; ingreso + 20 años < `f` → 35; + 10 años < `f` → 28; + 5 años < `f` → 21; si no, 14.
- `vacaciones_dias_trabajados(p_perfil uuid, p_anio int) → int`: del ingreso (o el 1/1 si es anterior) al 31/12. Por día, en este orden: feriado, no;
  excepción `libre` o `feriado`, no; excepción `trabaja`, sí; asignación vigente (`valid_to` exclusivo), según `horario_dias`; sin asignación, lunes a
  viernes. No cuenta un día cubierto por una inasistencia `no_justificada`.
- `vacaciones_saldo(p_perfil uuid, p_anio int)` → `fecha_ingreso, corresponden, trabajados, trabajados_a_mano bool, ajustes, aprobados, pendientes,
  disponible`. `disponible = corresponden + ajustes − aprobados`. Sin fecha de ingreso, `corresponden` y `disponible` son null. `trabajados` va solo
  si se usa el "1 cada 20".

**Produce, RPC:**
- `vacaciones_resumen(p_anio int, p_perfil uuid default null) → table (perfil_id uuid, …las columnas de vacaciones_saldo)`: un admin, todos los internos
  activos o el que pida; un empleado, solo lo suyo pida lo que pida.
- `pedir_vacaciones(p_perfil uuid, p_desde date, p_hasta date, p_observaciones text) → bigint`. `p_perfil` null o propio: queda `pendiente`, desde hoy y
  hasta hoy + 365. Otra persona: solo admin, queda `aprobada`, desde el 1/10 del período en curso.
- `resolver_vacaciones(p_id bigint, p_estado text, p_motivo text default null) → void`: `aprobada` o `rechazada`, solo desde `pendiente`.
- `cancelar_vacaciones(p_id bigint, p_motivo text default null) → void`: el dueño, solo pendiente; un admin sobre otro, pendiente o aprobada, con motivo.
- `guardar_ingreso_vacaciones(p_perfil uuid, p_fecha date) → void`; `guardar_dias_trabajados_vacaciones(p_perfil uuid, p_anio int, p_dias int) → void`
  (null vuelve al cálculo); `ajustar_vacaciones(p_perfil uuid, p_anio int, p_dias int, p_motivo text) → bigint`. Solo admin y nunca sobre sí mismo.
- `vacaciones_dias(p_desde date, p_hasta date) → table (perfil_id uuid, desde date, hasta date)`: aprobadas que tocan el rango; admin, todas; empleado, las suyas.
- `vacaciones_suscripciones(p_id bigint) → table (endpoint text, p256dh text, auth text)`: igual que `inasistencia_suscripciones`.
- Errores: `no_autorizado`, `persona_invalida`, `sin_fecha_ingreso`, `fecha_invalida`, `fechas_invalidas`, `fechas_superpuestas`, `saldo_insuficiente`,
  `observaciones_largas`, `pedido_no_encontrado`, `no_resolves_lo_tuyo`, `estado_invalido`, `transicion_invalida`, `motivo_obligatorio`, `motivo_largo`,
  `dias_invalidos`, `anio_invalido` (de 2026 al año que viene).

Pedir, resolver, cancelar, ajustar y guardar toman primero `pg_advisory_xact_lock` por persona y recién después leen. **Pedir:** `dias ≤ disponible − pendientes`.
**Aprobar o cargar por otro:** `dias ≤ disponible` (cargar por otro también resta los pendientes). Un ajuste puede dejar el saldo negativo. A un ajeno y a un
inexistente les da el mismo `pedido_no_encontrado`. Timbre `{tipo:'vacaciones', id}` a `u:<dueño>` y `admins`. Sumar `vacaciones` a `avisos_leidos_clave_check`
sin perder los prefijos que ya están.

- [ ] Pruebas en rojo, con personas inventadas y cada RPC contra dueño, otro empleado, admin, admin sobre sí mismo, inactivo, externo y `anon`:
  - `vacaciones_dias_ley` para 2026 con 39 trabajados: 02/07/2026 → 1; 01/07/2026 → 14; 01/01/2022 → 14; 31/12/2021 → 21; 01/01/2017 → 21; 31/12/2016 → 28;
    01/01/2007 → 28; 31/12/2006 → 35; 01/01/2027 → 0; 29/02/2016 → 28; con 40 → 2 y con 19 → 0.
  - Días trabajados: horario de 3 días, feriado, excepción libre, excepción `trabaja` en sábado, sin horario, inasistencia justificada (cuenta) y no
    justificada (no cuenta); a mano pisa y null vuelve.
  - `vacaciones_anio`: 30/09/2027 → 2026; 01/10/2027 → 2027; 31/12/2026 y 01/01/2027 → 2026.
  - Con 14 y 10 aprobados: pedir 5 falla, 4 anda y después 1 falla. Al rechazar o cancelar vuelven. Dos pendientes que ya no entran tras un ajuste negativo: aprobar
    el segundo da `saldo_insuficiente` y no cambia nada.
  - Superposición con pendiente y aprobada, bloquea; con rechazada y cancelada, no. Resolver dos veces da `transicion_invalida`.
  - Ajustes y eventos no se editan, borran ni vacían, tampoco como superusuario. Las claves viejas de `avisos_leidos` siguen valiendo.
- [ ] Migración. Permisos completos en verde. Commit de pruebas y commit de migración.

### Task 2: reglas, lecturas, acciones, push y Presencia

**Archivos:** crear `src/lib/vacaciones/{tipos,textos,validar,calculo,avisos,servidor}.ts`, `src/lib/vacaciones.ts` (server-only),
`src/app/(portal)/mi-jornada/vacaciones/acciones.ts`, `src/app/(portal)/admin/vacaciones/acciones.ts`, `pruebas/vacaciones/{prueba.ts,LEEME.md}`;
modificar `src/lib/push/{validar,enviar}.ts`, `public/sw.js` (destinos y `CACHE` a `portal-sin-conexion-v8`), `src/lib/chat/timbre.ts`, `src/lib/tareas/aviso.ts`,
`src/lib/novedades/avisos.ts`, `src/lib/inasistencias/{tipos,dias}.ts`, `src/lib/presencia/{materializar,resumen-periodo,vista,textos,alertas}.ts`, los tres
lugares que llaman a `getDiasInasistencia` y los componentes que TypeScript marque.

**Consume:** las RPC de la Task 1. **Produce:**
- `type EstadoPedido = "pendiente" | "aprobada" | "rechazada" | "cancelada"`
- `type SaldoVacaciones = { perfilId: string; anio: number; fechaIngreso: string | null; corresponden: number | null; trabajados: number | null;
  trabajadosAMano: boolean; ajustes: number; aprobados: number; pendientes: number; disponible: number | null }`
- `type PedidoVacaciones = { id; perfilId; perfilNombre: string | null; anio; desde; hasta; dias; observaciones; estado; cargadoPorNombre; resueltoPorNombre;
  resueltoEn; motivoResolucion; creadoEn }`; `type AjusteVacaciones = { id; anio; dias; motivo; autorNombre; creadoEn }`
- `anioDeVacaciones(desde: string): number`, `diasCorridos(desde: string, hasta: string): number`, `esTramoCorto(dias: number): boolean` (< 7),
  `antiguedadTexto(ingreso: string, anio: number): string` ("5 años y 1 día", "4 meses", contando el 31/12)
- `validarPedido(datos, hoy, opciones: { porOtro: boolean })`, `validarAjuste(datos)`, `validarIngreso(fecha, hoy)`, `validarResolucion(datos)` →
  `{ ok: true; datos } | { ok: false; error }`
- Lecturas: `getMisVacaciones(perfilId)` → `{ saldos: SaldoVacaciones[]; pedidos: PedidoVacaciones[]; ajustes: AjusteVacaciones[] }` (período en curso y siguiente);
  `getPendientesVacaciones()` → pedidos con su saldo, `mismasAreas: { nombre: string; desde: string; hasta: string }[]` y `cruzaInasistencia: boolean`;
  `getPersonasVacaciones(anio)`; `getPersonaVacaciones(perfilId, anio)`; `getHistorialVacaciones({ persona?, anio?, estado? })`;
  `contarVacacionesPendientes()` (de otros). Si una lectura falla, **lanza**: nunca un saldo o una lista vacía falsos. Los contadores devuelven 0.
- Acciones: `pedirVacaciones`, `cancelarMisVacaciones`; de admin: `resolverVacaciones`, `cancelarVacaciones`, `cargarVacacionesPorOtro`, `guardarIngreso`,
  `guardarDiasTrabajados`, `ajustarVacaciones` → `{ ok: true; id?: number } | { error: string }`.
- Presencia: `getDiasCubiertos(desde, hasta): Promise<AvisoDias[]>` en `src/lib/vacaciones.ts`, que junta `getDiasInasistencia` y `vacaciones_dias`. `AvisoDias.estado`
  y `EstadoAviso` suman `"vacaciones"`; en un mismo día gana sobre la inasistencia. Se comporta como `justificada`: fuera del promedio, sin porcentaje, sin contar
  como ausente y sin alerta. Feriado, libre y sin horario siguen mandando. Si falla la lectura de vacaciones, quedan las inasistencias.
- Push: "Hay un pedido de vacaciones" → `/admin/vacaciones`; "Se actualizó tu pedido de vacaciones" → `/mi-jornada/vacaciones`. Cancelar el dueño no manda push.
- Campana: clave `vacaciones:<id>:<estado>:<instante>`; a los admins, cuántos hay por resolver; al dueño, lo resuelto o cargado en los últimos 7 días.

- [ ] Pruebas en rojo: bordes de `anioDeVacaciones`, `diasCorridos` (cruce de año, 29/02/2028) y `esTramoCorto` (6 y 7); validaciones con cada borde de fecha; un texto
  propio por cada código de la Task 1; acciones con dobles (sin sesión, inactivo, no admin, error de la base, camino feliz) como en `pruebas/inasistencias`; push genérico;
  superposición con vacaciones, inasistencia y las dos; destinos nuevos **agregados** en `pruebas/push/sw.prueba.ts` y su total en el LEEME.
- [ ] Implementar. En paralelo: vacaciones, inasistencias, presencia (las tres), push (las dos), novedades, tareas, `tsc` y lint, todo en verde. Commit.

### Task 3: pantallas

**Archivos:** crear `src/app/(portal)/mi-jornada/vacaciones/page.tsx`, `src/app/(portal)/admin/vacaciones/{page.tsx,personas/page.tsx,personas/[id]/page.tsx,nueva/page.tsx,historial/page.tsx}`
y `src/components/vacaciones/`; modificar `tabs-jornada.tsx`, `src/lib/marco/secciones.ts`, `navegacion.tsx`, `src/app/(portal)/layout.tsx`, `src/lib/novedades.ts`,
`recuadro-hoy.tsx`; documentar en `CLAUDE.md` y `docs/ESTADO_VACACIONES.md`.

**Consume:** lo que produce la Task 2, con esos nombres.

- **Empleado:** tres números grandes (Te corresponden, Tomados o aprobados, Saldo disponible) y "En trámite" si hay; debajo, "Ingresaste el …, al 31/12 tenés … de
  antigüedad" y los ajustes con motivo. Formulario con los días contados en vivo, el saldo que quedaría y el aviso de tramo corto. Al elegir fechas de otro período,
  muestra el saldo de ese período. Historial con estado, motivo y Cancelar (con confirmación) en los pendientes.
- **Admin:** pestañas Pendientes, Personas, Historial y Cargar por otro. En Pendientes, cada pedido trae saldo antes y después, quién más de sus áreas está de vacaciones,
  el cruce con una inasistencia y el tramo corto. Aprobar en un paso; rechazar abre un motivo opcional. Lo propio se ve sin botones y dice "Lo resuelve otro administrador".
  En Personas, buscador y primero los que no tienen fecha de ingreso; la ficha edita ingreso, días trabajados (con "Volver al cálculo") y ajustes. Saldo negativo en rojo **y con texto**.
- **Accesibilidad y celular:** controles de 44 px, etiquetas reales, errores con `role="alert"` y foco en el campo, el foco no se pierde al enviar, sin desborde a 375 px,
  estados con texto y no solo color. Lo escrito no se pierde si falla el envío.
- [ ] La lógica separable, con prueba primero. `tsc`, lint y las suites de la Task 2 en verde. Commits por parte.

### Task 4: recorrido, unión y traspaso (coordinador)

- [ ] Build y recorrido en el navegador contra una base descartable con personas inventadas, a 1366 y 375 px: cada criterio de la sección 6 de la spec, dos administradores a
  la vez, lo ajeno por la base y Presencia.
- [ ] Sumar los commits a `feat/pendientes-juntos` (`CACHE` a `v9`) y repetir todas las suites, build y los recorridos.
- [ ] `docs/PENDIENTES_JUNTOS.md`, `docs/ESTADO_VACACIONES.md` y `C:\dev\HANDOFF.md`. Sin push: el usuario lo quiere en local.
