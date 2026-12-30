# Asignar tareas con permiso: plan de implementación

> **Para agentes:** usar `subagent-driven-development`, un implementador y un revisor (Sonnet) por tarea, sin
> revisión final de rama. Pasos con casillas.

**Objetivo:** que un usuario con permiso asigne tareas solo a las personas que le marcó un administrador.
**Arquitectura:** Postgres decide todo (RLS + RPC); Next arma pantallas nuevas en `/tareas/asignadas` que
reusan los componentes de Tareas; el permiso se carga en la ficha de Usuarios.
**Stack:** Next.js 16.4.6, React 19, Supabase, PGlite para las pruebas. Sin dependencias nuevas.
**Spec:** `docs/SPEC_ASIGNAR_TAREAS.md`

## Restricciones globales

- Carpeta `C:\dev\portal-asignar-tareas`, rama `feat/asignar-tareas`. No tocar otros worktrees ni
  `portal-coberturas` local. Nada de producción ni de `portal-pruebas` sin OK.
- Español rioplatense, textos en `src/lib/tareas/textos.ts`. Commits chicos, en español.
- **Ninguna prueba existente se modifica.** Solo se agregan. Si una choca, frenar y avisar.
- Toda función: `set search_path = ''`, `revoke execute ... from public, anon` y `comment on`.
- Reemplazar funciones partiendo de su **última** versión: `crear_tareas` 20261127180000; `puede_ver_chat`
  20261216120000 (con `hora_extra`); `enviar_mensaje_tarea` 20261128160000; `marcar_tarea_leida` y
  `al_crear_mensaje_tarea` 20261125210000; `bloquear_autoasignacion` y el check de `permiso_eventos`
  20261215200000.
- Nunca loguear títulos, nombres ni textos: solo ids y códigos.
- Referencia antes de empezar: permisos 2628, tareas 183, buscar 31, todas OK.

## Foco de revisión

1. Lista mezclada (uno permitido, uno no): no se crea ninguna (tarea 1).
2. Permiso retirado con la pantalla abierta: la base rechaza crear, leer y escribir (tarea 1).
3. Un administrador abre el chat: el aviso de quien asignó sigue prendido (tareas 1 y 2).
4. Ex administrador sin el permiso: no ve las tareas que había creado (tarea 1).
5. Persona inactiva en la lista: no se le asigna, no aparece en "Nueva tarea" y no se pierde al guardar (tareas 1 y 4).

---

### Task 1: la base

**Archivos:** crear `supabase/migrations/20261220120000_tareas_asignadores.sql`; agregar una sección al final de
`pruebas/permisos/probar.mjs` (antes del resumen) y describirla en su `LEEME.md`.

**Produce:**
- `perfiles.asigna_tareas boolean not null default false`
- `tarea_asignables (asignador_id uuid, persona_id uuid, agregado_por uuid, agregado_en timestamptz)`, PK de
  las dos primeras, `check (asignador_id <> persona_id)`, FK en cascada (`agregado_por`: `set null`)
- `tareas.visto_por_asignador_en timestamptz`
- `private.asigna_tareas() → boolean`; `private.es_tarea_que_asigne(p_tarea_id bigint) → boolean`
  (creada por quien llama, que no es el asignado, y `asigna_tareas()`)
- `public.guardar_asignables(p_perfil uuid, p_puede boolean, p_personas uuid[]) → void`. Errores:
  `no_autorizado`, `no_podes_cambiar_tus_permisos`, `asignables_vacios`, `asignables_invalidos`. Con
  `p_puede = false` apaga el permiso y vacía la lista.
- `public.personas_asignables() → table (id uuid, nombre text, usuario text, activo boolean, asignable boolean)`
- `public.suscripciones_de_tarea(p_tarea_id bigint) → table (endpoint text, p256dh text, auth text)`
- `crear_tareas` con el error nuevo `asignado_no_permitido`

- [ ] **Paso 1: pruebas que fallan.** Usuarios inventados: `tadm` (admin), `tjefe` (asignador), `tana` y `tbeto`
  (Ana en la lista, Beto no), `tina` (inactiva, en la lista), `totro` (asignador de Beto). Casos, uno por `ok()`:
  - columna con default `false`; tabla con RLS; anon no ejecuta ninguna función nueva; nadie escribe directo en
    `tarea_asignables` ni en `visto_por_asignador_en`, ni un admin;
  - `guardar_asignables`: solo admin; a sí mismo no; vacía, repetida, nula, inexistente o con el propio asignador,
    no; reemplaza la lista entera; si falla, queda la anterior; `permiso_eventos` anota alta y baja;
  - cada uno lee solo su lista; un admin, todas;
  - `crear_tareas`: sin permiso `no_autorizado`; a Ana sí; a Beto, a Ana+Beto y a sí mismo
    `asignado_no_permitido` y cero filas nuevas; a Tina `asignados_invalidos`; un admin sigue asignando a cualquiera;
    sigue habiendo una sola `crear_tareas`;
  - lectura: `tjefe` ve su tarea, eventos y mensajes, y no los de una tarea de Ana creada por `tadm` ni por `totro`;
  - `tjefe` recibe error al anular, completar, cambiar plazo, cambiar empresa o habilitar, y la tarea no cambia;
  - chat: `tjefe` escribe con `de_admin = true` y `ultimo_mensaje_de = 'admin'`; no escribe en una anulada ni en
    una ajena; el timbre va a `u:<tana>`, `u:<tjefe>` y `admins`, solo con `{tipo, id}`; adjuntos por
    `puede_ver_chat`, y los de `hora_extra` siguen igual;
  - visto: `tjefe` marca solo `visto_por_asignador_en`; un admin, solo `visto_por_admin_en`;
  - `personas_asignables`: la lista más las personas de tareas que creó (`asignable = false` si ya no están);
    sin permiso, cero filas;
  - `suscripciones_de_tarea`: solo quien la creó y dentro de 10 minutos; `suscripciones_de` sigue solo de admins;
  - sin permiso o inactivo, `tjefe` no crea, no lee y no escribe; un ex admin sin permiso no ve lo que creó.
- [ ] **Paso 2:** `node probar.mjs <proyecto>/supabase/migrations` → las nuevas en FALLA, las 2628 en OK.
- [ ] **Paso 3:** escribir la migración. Políticas nuevas de `select` en `tareas`, `tarea_eventos` y
  `tarea_mensajes`, aparte de las que hay. En `enviar_mensaje_tarea`, `v_de_admin := not v_es_mia`. El timbre al
  creador solo si no es admin ni el asignado.
- [ ] **Paso 4:** todo OK, 0 fallas. Actualizar los números del `LEEME.md`.
- [ ] **Paso 5:** dos commits: pruebas en rojo y migración.

### Task 2: reglas puras, lecturas y acciones

**Archivos:** modificar `src/lib/tareas/{mensajes,textos}.ts`, `src/lib/tareas.ts`, `src/lib/push/enviar.ts`,
`src/lib/buscar/formato.ts`, `src/app/(portal)/tareas/acciones.ts`, `src/app/(portal)/admin/tareas/acciones.ts`;
pruebas en `pruebas/tareas/prueba.ts` y `pruebas/buscar/prueba.ts` (más sus `LEEME.md`).

**Produce:**
- `tieneMensajeNuevo(tarea, lado: LadoChat | "asignador")`:
  "asignador" mira `vistoPorAsignadorEn`
- `vistoDelOtroLado(tarea: ChatDeTarea): string | null`: el más nuevo entre admin y asignador
- `contarTareasConMensajesNuevos(usuarioId, esAdmin, asignaTareas = false) → { mias, admin, asignadas }`
- `puedeAsignarTareas(usuario: Usuario) → Promise<boolean>` (con `cache`; `false` para un admin, que usa su panel)
- `getPersonasAsignables() → Promise<(Persona & { asignable: boolean })[]>`
- `getTareasAsignadas(usuarioId) → Promise<TareaConPersona[]>` (por `creado_por`, abiertas primero)
- `getTarea(id, { soloDe?, creadaPor? })`, con el nombre desde `getPersonasAsignables` si es `creadaPor`
- `crearTareasAsignadas(datos) → Promise<Resultado>`, que redirige a `/tareas/asignadas?ok=creadas&n=N`
- `hrefDeResultado`: tarea ajena para quien no es admin → `/tareas/asignadas/<id>`

- [ ] **Paso 1: pruebas que fallan:** mensaje de Ana sin abrir → nuevo para "asignador" aunque
  `vistoPorAdminEn` sea posterior; abierto por el asignador → no; `vistoDelOtroLado` con uno, otro, los dos y
  ninguno; `hrefDeResultado(r("tarea", false), false) === "/tareas/asignadas/7"`; texto para cada error nuevo.
- [ ] **Paso 2:** correrlas y verlas fallar; las 183 y 31 siguen OK.
- [ ] **Paso 3:** implementar. La parte común de crear (validar, RPC, push) va en un solo lugar sin exportarla
  desde un archivo `"use server"`. Quien no es admin pide las suscripciones con `suscripciones_de_tarea` y no
  borra las vencidas. `visto_por_asignador_en` se suma a `COLUMNAS`: la migración va siempre antes que el código.
- [ ] **Paso 4:** pruebas OK, `npx tsc --noEmit` y `npm run lint` limpios. Commit.

### Task 3: pantallas de "Tareas que asigné"

**Archivos:** crear `src/app/(portal)/tareas/asignadas/{page,nueva/page,[id]/page}.tsx`; modificar
`src/components/tareas/{form-nueva,admin,chat}.tsx`, `src/lib/marco/secciones.ts`,
`src/components/marco/navegacion.tsx`, `src/app/(portal)/layout.tsx`, `src/lib/novedades.ts`,
`src/components/novedades/recuadro-hoy.tsx`.

**Consume:** todo lo de la tarea 2. **Produce:** `Permisos.asignaTareas` y `Contador` `"mensajesTareasAsignadas"`.

- [ ] **Paso 1:** las tres páginas arrancan con `exigirUsuarioHabilitado()` y `puedeAsignarTareas`; sin permiso,
  a `/tareas` (un admin, a `/admin/tareas`). El detalle usa `creadaPor` y da 404 si no es suya.
- [ ] **Paso 2:** `FormNuevaTarea` recibe `accion` y `volverA`; `TablaTareas`, la ruta base. El panel del admin no cambia.
- [ ] **Paso 3:** menú en "Lo mío" después de "Mis tareas", contador, fila de la campana (`cantidadHoy` la cuenta).
- [ ] **Paso 4:** "Visto" de la persona asignada con `vistoDelOtroLado`. Textos: "Cuando te asignen una…" y
  "Hablá de la tarea con quien la tiene, quien la asignó o los administradores."
- [ ] **Paso 5:** `tsc`, `lint` y `npm run build` limpios. Commit.

### Task 4: el permiso en Usuarios

**Archivos:** crear `src/components/permiso-asignar-tareas.tsx`; modificar `src/components/form-usuario.tsx`,
`src/components/tabla-usuarios.tsx`, `src/lib/admin.ts`, `src/app/(portal)/admin/acciones.ts`,
`src/app/(portal)/admin/usuarios/{page,[id]/page}.tsx`.

**Consume:** `guardar_asignables`. **Produce:** `FilaUsuario.asignaTareas`, `FilaUsuario.asignables: string[]` y
`asignaTareasDisponible`.

- [ ] **Paso 1:** leer permiso y listas aparte en `getDatosAdmin` (patrón "Disponible").
- [ ] **Paso 2:** casilla y lista según la spec; si el usuario es admin, nota "Como administrador ya puede asignar a todos".
- [ ] **Paso 3:** `crearUsuario` y `guardarUsuario` validan "Elegí al menos una persona" **antes** de escribir nada
  y llaman a `guardar_asignables` solo si cambió y no es la ficha propia.
- [ ] **Paso 4:** `tsc`, `lint`, `build`. Commit.

### Task 5: prueba completa y documentación (la hace el coordinador)

- [ ] Supabase local descartable (puertos 563xx, datos inventados) y Playwright con ubicación inventada, en
  escritorio y celular: el admin da el permiso; el asignador crea, chatea y ve el aviso; la persona recibe; una
  llamada directa a la RPC con alguien fuera de la lista falla; se saca el permiso y deja de entrar.
- [ ] Código de `main` contra la base migrada: Tareas y Usuarios funcionan igual.
- [ ] `CLAUDE.md` (RPC nuevas, permiso, módulo), `docs/ESTADO_TAREAS.md` y `C:\dev\HANDOFF.md`.
- [ ] Traer `main`, repetir todo, PR. Publicar solo con OK: pruebas → producción → merge.
