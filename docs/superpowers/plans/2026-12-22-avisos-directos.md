# Plan de implementación: avisos directos

> **Para agentes:** SUB-SKILL OBLIGATORIO: `subagent-driven-development` (un implementador Sonnet por tarea y un solo revisor Sonnet por tarea; sin revisión final de toda la rama). Los pasos usan `- [ ]`.

**Objetivo:** que Azul le mande avisos privados a Eduardo por el portal, él los confirme, responda y decida, y quede un histórico que ven solo los dos.

**Arquitectura:** módulo separado, con el molde de Inasistencias. La base decide quién ve y qué puede hacer cada uno (RLS y RPC). La campana se calcula por estado, sin tocar `avisos_leidos`.

**Tecnología:** Next.js 16, React 19, Tailwind 4, Supabase (Postgres, Storage, Realtime como timbre), Web Push. Sin dependencias nuevas.

**Spec:** `docs/SPEC_AVISOS_DIRECTOS.md` (aprobada el 22/12/2026).

**Dónde:** worktree `C:\dev\portal-avisos-directos`, rama `feat/avisos-directos`, desde `origin/main` (`b72b083` o posterior), con `npm ci`.

## Reglas generales

- Nada de producción, `main`, `portal-pruebas` ni la base `portal-coberturas` sin OK. Datos siempre inventados.
- Ninguna prueba existente se modifica. En `probar.mjs` solo se agrega una sección al final.
- `private.es_admin()` no aparece en ninguna política ni función de este módulo.
- Título, detalle, respuestas, motivos, nombres de archivo y nombres de personas nunca van a logs, timbre, push, campana, título de la pestaña, URL ni buscador general.
- El texto buscado viaja por RPC (POST), nunca con `.ilike()`: eso lo pondría en la dirección del pedido a Supabase.
- Funciones: `set search_path = ''`, `revoke … from public, anon, authenticated` y después el `grant`, `comment on`. Errores como códigos cortos, traducidos en `textos.ts`.
- Aviso ajeno e inexistente dan el mismo error: `aviso_no_encontrado`.
- Pantallas según `DESIGN.md` y la sección Marco de `CLAUDE.md`. Antes de usar una API de Next, leer `node_modules/next/dist/docs/`.
- Commits chicos, en español, Conventional Commits. Antes de cada uno, actualizar la sección de esta tarea en `C:\dev\HANDOFF.md`.

## Límites y valores

| Dato | Valor |
|---|---|
| Temas | `general` "Tema general", `afiliado` "Caso de afiliado", `plata` "Plata o compras", `tarea_vencida` "Tarea vencida" |
| Título / detalle / respuesta / motivo | 3 a 120 / 1 a 4000 / hasta 2000 / 1 a 500 caracteres |
| Archivos | JPG, PNG, WebP o PDF, hasta 4 MB; hasta 5 en el aviso y 1 por respuesta |
| Respuesta | con texto, con archivo o con los dos; vacía da `respuesta_vacia` |
| Estado guardado | `enviado`, `aprobado`, `rechazado`, `anulado` |
| Estado en pantalla | Sin ver, Visto, Espera decisión, Aprobado, Rechazado, Anulado |
| Bucket / ruta | `avisos-directos` / `<quien sube>/<uuid>.<ext>` |
| Página del histórico | 20 avisos |

## Casos que más pueden molestar (cada uno tiene su prueba)

1. Llega una respuesta mientras el otro tiene el aviso abierto: no se tiene que dar por leída (Tarea 1).
2. Eduardo decide mientras Azul anula, o desde dos pestañas: vale lo primero, y lo segundo da `transicion_invalida` y muestra el estado real (Tareas 1 y 3).
3. Buscar con tildes, `%`, `_` o un texto larguísimo: busca literal y no se rompe (Tarea 1).
4. Título, detalle o motivo con solo espacios: se rechaza (Tarea 1).
5. Falla la subida de un archivo o se vence la sesión: lo escrito no se pierde y el reintento no duplica (Tarea 3).

---

### Task 1: base de datos

**Archivos:** crear `supabase/migrations/20261227120000_avisos_directos.sql`; agregar una sección al final de `pruebas/permisos/probar.mjs` y una línea en su `LEEME.md`.
**Modelo:** `20261223120000_inasistencias.sql` (archivos, bucket, historial inmutable, suscripciones).

**Tablas** (RLS activo; `authenticated` solo `select`, y ni eso en pares):
- `avisos_directos_pares (remitente_id, destinatario_id, creado_en)`, clave primaria doble, distintos entre sí. Sin grants ni políticas: se lee solo por RPC.
- `avisos_directos`: `id`, `remitente_id`, `remitente_nombre`, `destinatario_id`, `destinatario_nombre`, `tema`, `titulo`, `detalle`, `pide_decision`, `estado`, `visto_en`, `decidido_en`, `motivo` (de rechazo o anulación), `novedad_remitente_en`, `novedad_destinatario_en`, `creado_en`, `actualizado_en`. Checks: `aprobado` y `rechazado` exigen `pide_decision`, `decidido_en` y `visto_en`; `rechazado` y `anulado` exigen `motivo`. Un disparador impide borrar, vaciar y cambiar lo escrito (personas, tema, título, detalle, `pide_decision`, `creado_en`).
- `avisos_directos_mensajes`: `id`, `aviso_id`, `autor_id`, `autor_nombre`, `texto` (puede ser nulo), `creado_en`. Inmutable.
- `avisos_directos_archivos`: `id uuid`, `aviso_id`, `mensaje_id` (nulo = del aviso), `ruta` única, `mime`, `bytes`, `nombre`, `subido_por`, `creado_en`. Inmutable.
- `avisos_directos_eventos`: `id`, `aviso_id`, `tipo` (`creado`, `visto`, `aprobado`, `rechazado`, `anulado`), `autor_id`, `autor_nombre`, `creado_en`. Inmutable.

**Lectura:** `private.puede_ver_aviso_directo(p_id bigint) returns boolean`: activo, interno, y remitente o destinatario de ese aviso. En el bucket: sube a su carpeta quien está en un par o en un aviso; lee quien ve el aviso, o quien subió mientras no esté registrado. Sin `update` ni `delete`.

**RPC que produce:**

| Función | Qué hace |
|---|---|
| `avisos_directos_destinatarios() → table(id uuid, nombre text)` | A quiénes les puede mandar quien llama (activos e internos) |
| `avisos_directos_acceso() → boolean` | Está en algún par o en algún aviso: decide el menú |
| `crear_aviso_directo(p_destinatario uuid, p_tema text, p_titulo text, p_detalle text, p_pide_decision boolean, p_archivos jsonb default '[]') → bigint` | Exige el par |
| `confirmar_visto_aviso_directo(p_id bigint)` | Solo el destinatario; repetirlo no hace nada |
| `decidir_aviso_directo(p_id bigint, p_decision text, p_motivo text default null)` | Solo el destinatario, una vez; también marca visto |
| `responder_aviso_directo(p_id bigint, p_texto text, p_archivos jsonb default '[]')` | Los dos, salvo anulado; si responde el destinatario, marca visto |
| `anular_aviso_directo(p_id bigint, p_motivo text)` | Solo el remitente, mientras esté `enviado` |
| `marcar_leido_aviso_directo(p_id bigint, p_hasta timestamptz)` | Apaga la novedad de quien llama solo si es de `p_hasta` o anterior |
| `contar_avisos_directos() → integer` | Avisos pendientes de quien llama |
| `listar_avisos_directos(p_tema text, p_estado text, p_desde date, p_hasta date, p_texto text, p_pagina integer)` | `security invoker`; sin `detalle`; devuelve `pendiente` y el total; pendientes primero y después los más nuevos |
| `aviso_directo_suscripciones(p_id bigint) → table(endpoint, p256dh, auth)` | Las de la otra parte, si quien llama dejó un evento **o una respuesta** en ese aviso en los últimos 10 minutos |

**Pendiente:** para el destinatario, sin ver, o con decisión sin tomar, o con novedad (nunca si se anuló sin que lo viera). Para el remitente, con novedad. Crean novedad en el otro: responder, decidir y anular uno ya visto. "Visto" no crea novedad.

**Timbre:** `{tipo: 'aviso_directo', id}` a `u:<remitente>` y `u:<destinatario>`. Nunca a `admins`.

**Códigos:** `no_autorizado`, `destinatario_invalido`, `tema_invalido`, `titulo_invalido`, `detalle_invalido`, `aviso_no_encontrado`, `transicion_invalida`, `decision_invalida`, `motivo_obligatorio`, `motivo_largo`, `respuesta_vacia`, `respuesta_larga`, `filtro_invalido`, `archivos_invalidos`, `demasiados_archivos`, `archivo_no_encontrado`, `archivo_usado`, `archivo_grande`.

- [ ] **Paso 1: pruebas en rojo.** Personas inventadas: Azul de prueba (admin), Eduardo de prueba, otro par, un admin ajeno, un empleado, un inactivo y un externo. Comprobar:
  - admin ajeno, empleado, el otro par, inactivo, externo y `anon`: cero filas en las cinco tablas y en Storage, y `aviso_no_encontrado` o `no_autorizado` en cada RPC;
  - nadie escribe directo, ni un admin; nadie lee `avisos_directos_pares`; nada se edita, borra ni vacía, ni como superusuario;
  - crear sin par, a un inactivo o en sentido contrario falla; sacar el par después no quita el histórico, y desactivar a uno le quita el acceso solo a él;
  - el remitente no confirma ni decide; decidir dos veces, decidir uno que no lo pide y decidir uno anulado dan `transicion_invalida`; rechazar sin motivo da `motivo_obligatorio`;
  - anular uno decidido falla; responder a uno anulado falla;
  - responder desde el destinatario marca visto y deja un solo evento `visto`;
  - casos 1, 3 y 4 de la lista de arriba: `marcar_leido` con una hora anterior a la respuesta deja la novedad prendida; `%` y `_` se buscan literales, "perez" encuentra "Pérez", 5000 caracteres dan `filtro_invalido`; solo espacios se rechaza;
  - el listado encuentra por título, detalle y respuestas, filtra por día de Argentina y nunca trae avisos ajenos;
  - archivos: de otra persona, ya usado, de otro tipo, de más de 4 MB, 6 en el aviso o 2 en una respuesta, cada uno con su código;
  - el timbre lleva solo `{tipo, id}` y no toca `admins`; las suscripciones salen solo dentro de los 10 minutos y son de la otra parte, también justo después de una segunda respuesta (que no deja evento);
  - `buscar()` no devuelve avisos directos.
- [ ] **Paso 2:** correr `pruebas/permisos/probar.mjs` según su `LEEME.md`. Esperado: 3162 OK y fallas solo en la sección nueva. Commit de las pruebas.
- [ ] **Paso 3:** escribir la migración. Las RPC que cambian un aviso lo toman con `for update`. Texto limpio con `private.limpiar_texto`; búsqueda con `private.normalizar` y comodines escapados como en `buscar()`.
- [ ] **Paso 4:** repetir. Esperado: 0 fallas. Commit de la migración.

### Task 2: reglas, lecturas y acciones

**Archivos:** crear `src/lib/avisos-directos/{tipos,textos,estado,validar,archivos,subir,servidor}.ts`, `src/lib/avisos-directos.ts` (server-only), `src/app/(portal)/avisos-directos/acciones.ts`, `src/app/(portal)/avisos-directos/archivos/[id]/route.ts`, `pruebas/avisos-directos/{prueba.ts,LEEME.md}`; modificar `src/lib/push/{validar,enviar}.ts`, `src/lib/tareas/aviso.ts`, `src/lib/chat/timbre.ts`, `public/sw.js`, `next.config.ts`.

**Consume:** las RPC de la Tarea 1.
**Produce:**
- `type TemaAviso`, `type EstadoAviso`, `type EstadoVisible = "sin_ver" | "visto" | "espera_decision" | "aprobado" | "rechazado" | "anulado"`
- `type AvisoResumen`, `type AvisoDetalle` (con mensajes, archivos, eventos y `miRol: "remitente" | "destinatario"`), `type FiltrosAvisos`, `type ArchivoRpc = { ruta: string; nombre: string; mime: MimeAdjunto }`
- `estadoVisible(a: { estado; pideDecision; vistoEn }): EstadoVisible`: "Espera decisión" solo si ya lo vio
- `accionesPosibles(a, miRol): { confirmar: boolean; decidir: boolean; responder: boolean; anular: boolean }`
- `validarAvisoNuevo`, `validarRespuesta`, `validarDecision`, `validarAnulacion`, `validarFiltros`, `validarArchivos(entrada, quienSube, maximo)` → `{ ok: true; … } | { ok: false; error: string }`
- Lecturas: `tieneAvisosDirectos(usuario)`, `getDestinatarios()`, `getAviso(id)`, `contarAvisosDirectos()` (con `cache`; si falla, 0)
- Acciones: `crearAviso`, `confirmarVisto`, `decidirAviso`, `responderAviso`, `anularAviso`, `marcarLeido`, `buscarAvisos(filtros, pagina)`. Todas arrancan con `exigirUsuarioHabilitado()` y devuelven `{ ok?, error?, id? }`; `buscarAvisos`, además, `avisos` y `total`
- `armarContenidoPushAvisoDirecto({ id })` y `enviarPushAvisoDirecto(supabase, id)`

- [ ] **Paso 1: pruebas en rojo** en `pruebas/avisos-directos/prueba.ts`:

```ts
const push = armarContenidoPushAvisoDirecto({ id: 42 });
check(push.title === "Tenés una novedad en Avisos directos" && push.body === "Abrí el portal para verla.", "push genérico");
check(push.url === "/avisos-directos/42" && push.tag === "aviso-directo-42", "el push abre el aviso");
check(armarContenidoPushAvisoDirecto({ id: -1 }).url === "/avisos-directos", "id inválido lleva a la lista");
check(estadoVisible({ estado: "enviado", pideDecision: true, vistoEn: null }) === "sin_ver", "sin ver manda sobre espera decisión");
check(leerAvisoTimbre({ tipo: "aviso_directo", id: 7 })?.id === 7, "el timbre reconoce aviso_directo");
```

  Más: los seis estados visibles; `accionesPosibles` para cada estado y rol; los bordes de cada límite (120/121, 4000/4001, 2000/2001, 500/501, 5/6 archivos); una ruta de otra carpeta; un texto propio para cada código; y que `public/sw.js` acepte `/avisos-directos` y `/avisos-directos/42`, pero no `/avisos-directosx`. Para eso la prueba carga `public/sw.js` con `node:vm` y un `self` falso, dispara el evento `push` y mira el `data.url` que recibe `showNotification`.
- [ ] **Paso 2:** `node pruebas/avisos-directos/prueba.ts`. Esperado: falla porque faltan los módulos. Commit.
- [ ] **Paso 3:** implementar.
  - La ruta de archivos copia la de `inasistencias/archivos/[id]`: sesión, 404 ante cualquier rechazo, firma de bytes, `private, no-store`, `nosniff`. Se suma a la excepción de CSP de `next.config.ts`.
  - El push sale en `after()` al crear, responder, decidir y anular uno ya visto. "Visto" no manda push.
  - En `sw.js`, sumar los destinos y subir la versión de `CACHE`.
- [ ] **Paso 4:** la suite nueva en 0 fallas; `pruebas/push` 33 e `inasistencias` 136, sin cambios; `npx tsc --noEmit` y `npm run lint`. Commit.

### Task 3: pantallas, menú y campana

**Archivos:** crear `src/app/(portal)/avisos-directos/{page,nuevo/page,[id]/page}.tsx` y `src/components/avisos-directos/{form-aviso,historico,detalle,acciones-aviso,conversacion,estado-chip,use-archivos}`; modificar `src/lib/marco/secciones.ts`, `src/components/marco/navegacion.tsx`, `src/app/(portal)/layout.tsx`, `src/lib/novedades.ts`, `src/components/novedades/recuadro-hoy.tsx`.

**Consume:** todo lo que produce la Tarea 2. Reutiliza `SelectorArchivos` (`src/components/coberturas/formularios/`). **No** usa `CajaMensaje` ni el bucket `chats`.

- [ ] **Menú:** "Avisos directos" en "Lo mío", con contador; permiso `veAvisosDirectos` y contador `avisosDirectos`. Sin acceso no aparece, y las páginas dan 404.
- [ ] **Histórico (`/avisos-directos`):** pendientes arriba, después el resto; filtros por tema, estado y fechas, búsqueda por texto y páginas. Filtros y texto viven en la pantalla y viajan por Server Action, nunca en la URL. Estado vacío distinto para "todavía no hay avisos" y "no hay resultados".
- [ ] **Nuevo (`/avisos-directos/nuevo`):** solo para quien puede mandar. Con un solo destinatario se muestra su nombre, sin selector. Casilla "Necesita tu decisión". Ayuda fija: "Si el afiliado es confidencial, usá su código y no su nombre."
- [ ] **Detalle (`/avisos-directos/[id]`):** estado con día y hora, detalle, archivos, conversación e historial. Botones según `accionesPosibles`: "Visto", "Aprobar", "Rechazar" (abre el motivo), "Responder" y "Anular" (abre el motivo). Aprobar, rechazar y anular piden confirmación, porque no se deshacen. Al abrir llama a `marcarLeido` con la hora de la última novedad que se ve, tal como vino de la base (sin pasarla por `Date`, que pierde precisión).
- [ ] **Si una acción falla:** se ve el error y la pantalla trae el estado real (caso 2). Lo escrito y lo ya subido se conserva; no se vuelve a subir (caso 5). El botón queda deshabilitado mientras envía.
- [ ] **Campana:** una sola fila, "Tenés N avisos directos por atender", con enlace a la lista. Sin títulos ni nombres, y sin "Marcar leída": sigue hasta que se atienden.
- [ ] **Título de la pestaña:** siempre "Avisos directos".
- [ ] **Verificar:** `npx tsc --noEmit`, `npm run lint` y `npm run build`. Commit.

### Task 4: prueba completa y documentación (la hace el coordinador)

**Archivos:** crear `docs/SPEC_AVISOS_DIRECTOS.md` y `docs/superpowers/plans/2026-12-22-avisos-directos.md` (copias) y `docs/ESTADO_AVISOS_DIRECTOS.md`; modificar `CLAUDE.md` (módulo, RPC públicas, pruebas y la **segunda excepción** a "no guardar datos de afiliados").

- [ ] Levantar un Supabase descartable propio: `project_id` y puertos distintos en `supabase/config.toml` (`573xx`, sin commitear el cambio), con datos inventados. Necesita Docker Desktop abierto. No tocar los contenedores `portal-coberturas`.
- [ ] Recorrer contra `next build` + `next start`, en celular y escritorio:
  1. Azul crea uno con PDF y uno que pide decisión; Eduardo ve la campana, abre y sigue "Sin ver" hasta tocar "Visto".
  2. Eduardo responde con una foto y rechaza con motivo; Azul lo ve sin recargar.
  3. Respuesta con el aviso abierto del otro lado, dos pestañas decidiendo y anular uno pendiente.
  4. Otro administrador abre la dirección de un aviso y la de un archivo: 404 en las dos, sin sección en el menú.
  5. Falla de red al subir: lo escrito sigue y al reintentar no queda duplicado.
  6. Buscar por el texto de una respuesta: aparece, y ni la URL ni la consola muestran el texto.
- [ ] Correr todas las suites tocadas, `tsc`, lint y build, con los resultados a la vista. Apagar el Supabase descartable y restaurar `config.toml`.
- [ ] Commit y subir la rama. Capturas para el usuario.

## Publicación (cada paso con su OK, fuera de este plan de código)

1. Aplicar la migración en `portal-pruebas` y probar.
2. Aplicarla en producción, antes que el código. Solo agrega.
3. PR y merge a `main` por rebase; controlar el deploy.
4. Confirmar qué usuarios son Azul y Eduardo, y cargar el par en `avisos_directos_pares`.
5. Eduardo activa las notificaciones en su celular.

**Volver atrás:** alcanza con sacar el par (nadie crea avisos nuevos) o revertir el código. Las tablas quedan con el histórico.

**Convivencia con OSFOT:** esa rama también cambia `probar.mjs`, `next.config.ts`, `layout.tsx`, `secciones.ts`, `novedades.ts`, `recuadro-hoy.tsx`, `push/*`, `tareas/aviso.ts` y `CLAUDE.md`. No chocan en la base. La que se publique segunda pasa por rebase sobre `main` y repite todas las pruebas.
