# Avisos directos con secciones: plan de implementación

> **Para agentes:** `executing-plans` (lo hace una sola sesión, tarea por tarea). Los pasos usan casillas.

**Objetivo:** separar los avisos en Avances, Bloqueos y alertas, y Decisiones requeridas, con lista y lectura en la misma pantalla.

**Arquitectura:** el tipo vive en la base (`avisos_directos.tipo`). La lista pasa a un `layout.tsx` de `/avisos-directos`, que se conserva al
abrir un aviso; el aviso es la página hija. Así la sección y los filtros quedan en memoria y nunca van a la dirección.

**Stack:** Next.js 16, React 19, Supabase (Postgres, RLS), pruebas con `node` y PGlite.

**Spec:** `docs/SPEC_AVISOS_SECCIONES.md` (manda). **Diseño:** `C:\dev\portal-maquetas\fuente\avisos-secciones.html` (estilos y textos).

## Restricciones globales

- Solo `C:\dev\portal-avisos-secciones`, rama `feat/avisos-directos-secciones`. Nada contra producción ni `portal-pruebas`.
- **Ninguna prueba existente se modifica ni se borra.** Si una choca, frenar y avisar.
- Funciones SQL: `set search_path = ''`, nombres calificados, `revoke execute … from public, anon, authenticated` y después `grant` a
  `authenticated`, `comment on`. Las reemplazadas parten del cuerpo de `20261227120000_avisos_directos.sql`.
- Título, detalle, tipo, sección, filtros y búsqueda: nunca en logs, timbre, push, dirección, título de pestaña ni almacenamiento del navegador.
- Toda página, layout y acción arranca con `exigirUsuarioHabilitado()`; el layout no reemplaza el control de cada página.
- No cambian `public/sw.js`, `src/lib/push/*`, `contar_avisos_directos` ni el timbre. Sin dependencias nuevas. Sin `any`.
- Textos en `src/lib/avisos-directos/textos.ts`, con voseo. Foco visible, 44 px, `prefers-reduced-motion`.
- Punto de partida: anotar cuántas pasan hoy en `permisos`, `avisos-directos` (315), `sw` y `push` antes de tocar nada.

## Foco de revisión

1. Alguien que manda y recibe: tarjetas, grupos y textos correctos para cada aviso (Tareas 1 y 2).
2. Abrir un aviso de la página 2 con filtros y volver: sigue en la página 2 con los mismos filtros (Tarea 5).
3. El aviso que se está leyendo pasa a otro grupo al marcarse leído, o queda fuera del filtro: la lectura no se cierra (Tarea 5).
4. Un pedido viejo sin `tipo` (pestaña abierta durante la publicación): se acepta y el tipo sale de `pideDecision` (Tarea 2).
5. Cerrar el panel de aviso nuevo con texto escrito, con Escape, la cruz o Cancelar: pide confirmación (Tarea 4).

---

### Tarea 1: base de datos

**Archivos:** crear `supabase/migrations/20261231130000_secciones_de_avisos.sql`; agregar una sección al final de `pruebas/permisos/probar.mjs`
(después de la de avisos directos, con `await hasta("secciones_de_avisos")`).

**Produce:**
- `avisos_directos.tipo text not null check (tipo in ('avance','alerta','decision'))`, `check (pide_decision = (tipo = 'decision'))`.
- `crear_aviso_directo(p_destinatario uuid, p_tema text, p_titulo text, p_detalle text, p_pide_decision boolean, p_archivos jsonb default '[]', p_tipo text default null) returns bigint`. Error nuevo: `tipo_invalido`. Con `p_tipo`, `pide_decision` sale del tipo; sin él, al revés.
- `listar_avisos_directos(p_tema text, p_estado text, p_desde date, p_hasta date, p_texto text, p_pagina integer, p_tipo text default null)`: las columnas de hoy más `tipo text`, `en_espera boolean` y `respuestas integer`, antes de `total`. Orden: pendiente, en espera, fecha, id.
- `resumen_avisos_directos() returns table (tipo text, total integer, por_atender integer, por_decidir integer, en_espera integer)`, `security invoker`, siempre tres filas.
- `en_espera` = soy remitente, estado `enviado`, tipo `decision` y no pendiente.

- [ ] Pruebas, con avisos creados **antes** de aplicar la migración:
  - el que pedía decisión queda `decision`, los demás `avance`, y `md5` del resto de las columnas es el mismo antes y después;
  - sin `p_tipo` (como llama el código publicado, por nombre): `true` da `decision`, `false` da `avance`, y listar sin `p_tipo` trae todo;
  - `alerta` con `p_pide_decision = true` queda `alerta` y `pide_decision = false`; decidirla da `transicion_invalida`; `urgente` da `tipo_invalido`;
  - cambiar `tipo` a mano da `historial_no_se_modifica`; insertar a mano un tipo y un `pide_decision` que no coinciden falla;
  - listar por tipo con 21 avisos: 20 y 1, total 21; un tipo inventado da `filtro_invalido`;
  - una persona que manda en un par y recibe en otro: grupos y resumen correctos en los dos papeles; un anulado no cuenta en `en_espera`;
  - la suma de `por_atender` es igual a `contar_avisos_directos()`;
  - resumen de un administrador ajeno: todo en cero; inactivo o externo: `no_autorizado`;
  - existe una sola versión de cada función reemplazada, sin `anon`, con `search_path` vacío y comentario.
- [ ] Correrlas y ver que fallan.
- [ ] Migración, en este orden: agregar la columna sin obligar; completar; `not null` y controles; reemplazar `private.aviso_directo_solo_avanza` sumando `tipo`; `drop function` y `create function` de las dos RPC; el resumen; permisos y comentarios.
- [ ] `node pruebas/permisos/probar.mjs supabase/migrations`: 0 fallas, incluida toda la sección vieja sin tocar.
- [ ] Commit: `feat(avisos-directos): tipo de aviso en la base`.

### Tarea 2: reglas y acciones

**Archivos:** `src/lib/avisos-directos/{tipos,validar,estado,pantalla,textos}.ts`, `src/lib/avisos-directos.ts`,
`src/app/(portal)/avisos-directos/acciones.ts`; crear `pruebas/avisos-directos/secciones.prueba.ts` (con `dobles.mjs`) y sumarla a `LEEME.md`.

**Produce:**
- `TIPOS_AVISO = ["avance","alerta","decision"]`, `TipoAviso`; `AvisoResumen` suma `tipo`, `enEspera`, `respuestas`; `AvisoDetalle` y `FiltrosAvisos` suman `tipo`.
- `ResumenTipo = { tipo: TipoAviso; total: number; porAtender: number; porDecidir: number; enEspera: number }`; `getResumenAvisos(): Promise<ResumenTipo[]>` (si falla, tres filas en cero y un log sin contenido).
- `textoDeTarjeta(r: ResumenTipo): string`: "n por decidir", "n por atender", "n en espera" o "Al día".
- `agruparAvisos(avisos): { porAtender; enEspera; anteriores }`.
- `NOMBRE_SECCION`, `NOMBRE_TIPO`, `AYUDA_SECCION`, `AYUDA_TIPO`, `EJEMPLO_DETALLE`, `BOTON_ENVIAR`: `Record<TipoAviso, string>`, con los textos de la maqueta. Errores nuevos: `tipo_invalido: "Elegí el tipo de aviso."`; campo con error `"tipo"`.

- [ ] Pruebas: los cuatro textos de tarjeta y su prioridad; los tres grupos, con uno pendiente y en espera a la vez (va a Por atender); `validarAvisoNuevo` con cada tipo, con uno inventado (error) y sin tipo (sale de `pideDecision`); `crearAviso` manda `p_tipo` solo si vino; `buscarAvisos({ tipo: "alerta" }, 1)` manda `p_tipo`; el resumen que falla no loguea contenido.
- [ ] Verlas fallar; programar; `node pruebas/avisos-directos/secciones.prueba.ts` y `node pruebas/avisos-directos/prueba.ts` (315, sin tocar): 0 fallas.
- [ ] Commit: `feat(avisos-directos): reglas y acciones por tipo`.

### Tarea 3: estilos e íconos

**Archivos:** `src/app/globals.css` (bloque nuevo `.avd-*` y los tres tonos ámbar), crear `src/components/avisos-directos/tipo-aviso.tsx`
(`IconoTipo({ tipo, chico })`, `ChipTipo({ tipo })`).

- [ ] Llevar de la maqueta tarjetas, barra, lista, lectura, globos y panel, usando los tokens que ya existen. Contraste del ámbar sobre su fondo: 4,5 o más, medido.
- [ ] Commit junto con la Tarea 4.

### Tarea 4: lista, tarjetas y aviso nuevo

**Archivos:** crear `src/app/(portal)/avisos-directos/layout.tsx`, `src/components/avisos-directos/{bandeja,tarjetas,filtros,lista,panel-nuevo}.tsx`;
modificar `form-aviso.tsx`, `page.tsx` ("Elegí un aviso"), `nuevo/page.tsx` (`redirect("/avisos-directos")`); borrar `historico.tsx`, cuya lógica pasa a `bandeja.tsx`.

**Usa:** `getResumenAvisos`, `getDestinatarios`, `buscarAvisos({}, 1)` en el layout. `Bandeja({ inicial, resumen, destinatarios, quienSubeId, children })`.

- [ ] `Bandeja` conserva los turnos, el refresco en vivo, la vuelta a la página 1 y el foco de hoy. Sabe si hay un aviso abierto con `useSelectedLayoutSegment()`. Sin `localStorage` ni parámetros en la dirección.
- [ ] Tarjetas: botones con `aria-pressed`, cuyo nombre incluye el número. Elemento abierto: `aria-current="page"`.
- [ ] `PanelNuevo`: `<dialog>` con `showModal`, como `boton-instalar.tsx`. Confirma antes de descartar. Al enviar: cierra, abre el aviso nuevo y, si hay otra sección elegida, la quita.
- [ ] Tipo y tema como grupos de opciones con `fieldset`. Conservan "Para", archivos, errores por campo, doble envío y sesión vencida.
- [ ] `tsc`, lint y build. Commit: `feat(avisos-directos): secciones, lista y aviso nuevo en un panel`.

### Tarea 5: lectura y recorrido en el navegador

**Archivos:** `src/app/(portal)/avisos-directos/[id]/page.tsx`, `src/components/avisos-directos/{detalle,acciones-aviso,conversacion}.tsx`.

- [ ] Recuadro de acción por tipo, conversación en globos, historial plegable. "Volver a los avisos" en el celular devuelve el foco al aviso de la lista.
- [ ] Recorrido con `next build` + `next start` y una base local **descartable** (la de los puertos 593xx, nunca `portal-coberturas`), con personas inventadas: quien manda, quien recibe, otro administrador y un empleado, a 1366, 900 y 375 px. Incluye los cinco puntos del foco de revisión, los 404 ajenos, teclado, zoom y abrir desde la dirección de una notificación.
- [ ] El código de `main` sobre la base ya migrada: crear, listar, decidir y responder.
- [ ] Apagar y borrar lo levantado. Commit: `feat(avisos-directos): lectura al lado de la lista`.

### Tarea 6: cierre

- [ ] Todas las suites, `tsc`, lint y build, con el resultado a la vista. Capturas a la vista del usuario.
- [ ] Documentos: `CLAUDE.md` del portal, `docs/ESTADO_AVISOS_DIRECTOS.md`, nota en `docs/SPEC_AVISOS_DIRECTOS.md`, `C:\dev\HANDOFF.md`.
- [ ] Push y PR en borrador. `portal-pruebas` y producción: solo con OK aparte.
