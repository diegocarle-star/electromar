# Inasistencias y certificados: plan de implementación

> **Para agentes:** `subagent-driven-development`, un implementador y un revisor (Sonnet) por tarea, sin revisión final de rama.

**Spec:** `docs/SPEC_INASISTENCIAS.md` (manda). **Patrones:** Horas extra (`src/lib/horas-extra*`, `src/components/horas-extra/`,
`20261216120000_horas_extra.sql`) y archivos privados del formulario médico (`20261215200000_coberturas_formularios_medico.sql`,
`src/lib/coberturas/formularios/archivos.ts`, `src/components/coberturas/formularios/`).

## Restricciones globales

- Solo `C:\dev\portal-inasistencias`, rama `feat/inasistencias`. Nada de docker, `supabase`, bases remotas ni push.
- **Ninguna prueba existente se modifica**; solo se agregan. Si una choca, frenar y avisar.
- Funciones SQL: `security definer` si hace falta, `set search_path = ''`, nombres calificados, `revoke execute … from public, anon`,
  `comment on`. Toda función reemplazada parte de su **última** versión.
- Motivo, comentario, nombres de personas y de archivos: nunca en logs, timbre, push, URL ni título de pestaña.
- Textos en español rioplatense, en `src/lib/inasistencias/textos.ts`. Sin dependencias nuevas.
- Toda página y Server Action arranca con `exigirUsuarioHabilitado()` o `exigirAdmin()`.
- `estadoDelDia`, `estadoDelDiaEnCurso`, `estadoVivo` y `presencia_diaria` no cambian.
- Referencia en verde antes de empezar: permisos 2907.

---

### Task 1: base de datos

**Archivos:** crear `supabase/migrations/20261223120000_inasistencias.sql`; agregar una sección al final de `pruebas/permisos/probar.mjs`
(antes del resumen) y describirla en su `LEEME.md`.

**Produce:** tablas, bucket y RPC de la sección 5 de la spec, con estas firmas:
- `avisar_inasistencia(p_perfil uuid, p_desde date, p_hasta date, p_motivo text, p_comentario text, p_archivos jsonb default '[]') → bigint`
- `agregar_certificado_inasistencia(p_id bigint, p_archivos jsonb) → void`
- `resolver_inasistencia(p_id bigint, p_estado text, p_motivo text default null) → void`
- `pedir_certificado_inasistencia(p_id bigint) → void`; `cancelar_inasistencia(p_id bigint, p_motivo text default null) → void`
- `inasistencias_dias(p_desde date, p_hasta date) → table (perfil_id uuid, desde date, hasta date, estado text)`
- `inasistencia_suscripciones(p_id bigint) → table (endpoint text, p256dh text, auth text)`
- `p_archivos`: `[{ "ruta", "nombre", "mime" }]`, hasta 5 por inasistencia en total.
- Motivos: `enfermedad`, `turno_medico`, `familiar_enfermo`, `examen`, `tramite`, `mudanza`, `fallecimiento_familiar`, `otro`.
- Errores: `no_autorizado`, `inasistencia_no_encontrada`, `fechas_invalidas`, `fechas_superpuestas`, `motivo_invalido`,
  `comentario_obligatorio`, `comentario_largo`, `persona_invalida`, `no_resolves_la_tuya`, `estado_invalido`, `transicion_invalida`,
  `motivo_obligatorio`, `motivo_largo`, `archivos_invalidos`, `archivo_no_encontrado`, `archivo_usado`, `archivo_grande`,
  `demasiados_archivos`.

- [ ] Pruebas en rojo con los casos de la spec y estos: a otro empleado y a uno inexistente les da el mismo `inasistencia_no_encontrada`;
  una cancelada no bloquea las fechas; `inasistencias_dias` no devuelve canceladas; resolver dos veces igual da `transicion_invalida`;
  `justificada` → `no_justificada` exige motivo y deja los dos eventos; el dueño no cancela una resuelta; un certificado agregado apaga
  `certificado_pedido_en`; las claves viejas de `avisos_leidos` siguen valiendo; `prefijo inasistencia:` también.
- [ ] Migración. "Hoy" es la fecha de Argentina. Commit de pruebas y commit de migración.

### Task 2: reglas puras, lecturas y acciones

**Archivos:** crear `src/lib/inasistencias/{tipos,textos,validar,dias,archivos}.ts`, `src/lib/inasistencias.ts` (server-only),
`src/app/(portal)/mi-jornada/inasistencias/acciones.ts`, `src/app/(portal)/admin/inasistencias/acciones.ts`,
`src/app/(portal)/inasistencias/archivos/[id]/route.ts`, `pruebas/inasistencias/{prueba.ts,LEEME.md}`; modificar `src/lib/push/enviar.ts`
y `next.config.ts` (solo si la ruta de archivos lo necesita por CSP).

**Produce:**
- `type EstadoInasistencia = "avisada" | "justificada" | "no_justificada" | "cancelada"`; `type Motivo`; `NOMBRE_MOTIVO`, `NOMBRE_ESTADO`
- `type AvisoDias = { perfil_id: string; desde: string; hasta: string; estado: EstadoInasistencia }`
- `type EstadoVista = EstadoDia | "aviso" | "justificada" | "no_justificada"`
- `superponer(estado: EstadoDia, perfilId: string, fecha: string, avisos: readonly AvisoDias[]): EstadoVista`
- `validarAviso(datos, hoy)` y `validarResolucion(datos)` → `{ ok: true; datos } | { ok: false; error }`
- `getMisInasistencias(perfilId)`, `getInasistencia(id, { soloDe? })`, `getInasistenciasAdmin(filtros)`,
  `getDiasInasistencia(desde, hasta): Promise<AvisoDias[]>` (si falla, `[]`), `contarInasistenciasPendientes()` (con `cache`)
- acciones `avisarInasistencia`, `agregarCertificado`, `cancelarMiInasistencia`; de admin `cargarInasistencia`, `resolverInasistencia`,
  `pedirCertificado`, `cancelarInasistencia`. Todas devuelven `{ ok?: boolean; error?: string; id?: number }`
- `enviarPushInasistencia(supabase, id, paraAdmin: boolean)`: texto genérico, sin nombre ni motivo

- [ ] Pruebas en rojo: bordes de fechas (hoy, 30 y 31 días atrás, 60 y 61 días), "otro" sin comentario, `superponer` (feriado, libre y
  sin horario mandan; `en_curso`, `llegada_tarde`, `incompleto` y `ausente` cubiertos cambian; canceladas no; otra persona no; bordes
  `desde` y `hasta` inclusive), un texto para cada código de error y contenido del push sin datos personales.
- [ ] Implementar. La ruta de archivos: sesión, 404 si RLS no lo devuelve, `Cache-Control: private, no-store`, `nosniff`.

### Task 3: pantallas

**Archivos:** crear `src/app/(portal)/mi-jornada/inasistencias/{page,nueva/page,[id]/page}.tsx`,
`src/app/(portal)/admin/inasistencias/{page,nueva/page,registro/page,[id]/page}.tsx`, `src/components/inasistencias/*`; modificar
`src/components/mi-jornada/tabs-jornada.tsx` y las páginas que lo usan, `src/lib/marco/secciones.ts`, `src/components/marco/navegacion.tsx`,
`src/app/(portal)/layout.tsx`.

- [ ] Empleado: lista, formulario (fechas, motivo, comentario, archivos con "Sacar foto" y "Elegir archivo") y detalle con historial,
  agregar certificado y cancelar. Accesible desde Mi jornada **con y sin** horario asignado.
- [ ] Administradores: sección "Inasistencias" con contador de pendientes; lista con pendientes primero y filtros por URL (persona, estado,
  mes); detalle con certificados, Justificar, No justificar, Pedir certificado y Cancelar; "Cargar por otra persona"; registro por persona
  y mes. En la propia, en vez de los botones, "La tiene que resolver otro administrador".

### Task 4: Presencia, campana y buscador de estados

**Archivos:** modificar `src/app/(portal)/presencia/{page,acciones}`, `src/app/(portal)/presencia/reportes/page.tsx`,
`src/app/(portal)/mi-jornada/page.tsx`, `src/components/presencia/*`, `src/lib/presencia/{materializar,vista,resumen-periodo,textos,alertas}.ts`,
`src/lib/novedades.ts`, `src/lib/novedades/avisos.ts`, `src/components/novedades/recuadro-hoy.tsx`; pruebas en `pruebas/presencia` y
`pruebas/novedades` (o la carpeta que corresponda), solo agregadas.

- [ ] `superponer` se aplica **después** de leer y **antes** de filtrar, promediar y exportar; nunca antes de guardar en `presencia_diaria`.
- [ ] Justificada y avisada salen del promedio de cumplimiento; justificada no cuenta como ausencia; no justificada sí; avisada va aparte.
- [ ] En vivo: "Avisó" en lugar de "Ausente" y sin alerta de "no se conectó"; si está conectado, se ve conectado.
- [ ] Campana: a los admins, pendientes de resolver; al empleado, resuelta o certificado pedido. Sin motivo.

### Task 5: prueba completa y documentación (la hace el coordinador)
