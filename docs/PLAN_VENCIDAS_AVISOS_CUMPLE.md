# Plan: tareas vencidas bloqueadas + avisos leídos + mi cumpleaños

Estado: **Fases 0 a 5 hechas (27/11), sin publicar.** Migración aplicada y probada solo en `portal-pruebas`; producción, Vercel y `main` sin tocar. Detalle y evidencia en `docs/ESTADO_VENCIDAS_AVISOS_CUMPLE.md`; publicación en `docs/PUBLICAR_VENCIDAS_AVISOS_CUMPLE.md` (plan del 27/11/2026, armado en un chat del proyecto). Rama: `vencidas-avisos-cumple`, sale de `origin/main` (`dda0272`).

Origen:
- **Eduardo (dueño):** si a una tarea se le termina el plazo, queda **bloqueada para siempre** y el empleado tiene que ir a hablar con **Azul** para que se la desbloquee. Hoy (Tareas v1) el empleado la puede completar igual y solo queda "completada tarde".
- **Agustín:** distinguir los dos "bloqueos": "espero a un compañero" (lo marca el empleado, ya existe) y "se me venció el plazo" (lo pone el sistema, nuevo).
- **Agustín:** poder marcar las notificaciones como leídas.
- **Agustín:** en "Mi cuenta" (menú de arriba a la derecha), que cada uno cargue su cumpleaños y le aparezca la notificación ese día.

Son tres partes chicas que tocan la misma tarjeta "Notificaciones del día" y la campana: por eso van juntas en una rama y un plan, en fases separadas.

## Decisiones (confirmadas por Agustín el 27/11, con los cambios marcados "27/11")

### A. Tareas vencidas
- **A1. El bloqueo lo hace la base, no la pantalla.** `cambiar_estado_tarea` rechaza cualquier acción del empleado (marcar en espera, sacarla de espera, completar) si la tarea está vencida y no está habilitada: error `tarea_vencida`. Se compara con `now()` en la base. (Si solo se escondiera el botón, cualquiera podría llamar a la RPC igual.)
- **A2. "Vencida" sigue sin guardarse:** se sigue calculando (abierta + fecha límite pasada). Sin cron. La regla nueva solo mira la hora en el momento en que alguien intenta hacer algo.
- **A3. Quién desbloquea: un permiso nuevo `perfiles.habilita_vencidas`** (como `carga_recibos`), que se le da a Azul (y, cuando tenga usuario, a Eduardo). Ser admin no alcanza. Nadie se lo da a sí mismo: sumarlo al disparador `antes_de_cambiar_permisos` y a la casilla del panel de Usuarios. *Alternativa más simple:* cualquier admin. Se descarta porque con 4 admins (Agustín, Azul, Diego, Baltazar) el empleado podría ir con cualquiera, y Eduardo pidió que sea Azul.
  - **27/11: el permiso alcanza solo, aunque la persona no sea admin.** Como un no admin no puede leer las tareas de otros, tiene su propia pantalla "Vencidas para habilitar" (ver Diseño técnico).
  - **27/11: nadie habilita su propia tarea**, aunque tenga el permiso.
- **A4. "Habilitar" no borra el atraso.** RPC nueva `habilitar_tarea_vencida(p_tarea_id, p_motivo, p_hasta)`:
  - solo quien tiene `habilita_vencidas`; solo tareas abiertas y vencidas;
  - **motivo obligatorio** (qué se habló; máx. 500) y **nueva fecha límite obligatoria** `p_hasta` (fecha y hora de Argentina, futura). **27/11:** en pantalla se llama "Nueva fecha límite", el campo arranca vacío (quien habilita tiene que elegirla) y no tiene tope. Abajo, "gracia" = el tiempo hasta esa nueva fecha;
  - guarda `tareas.habilitada_hasta` y un evento nuevo `habilitada` en el historial (con motivo y el plazo de gracia en `vence_despues`);
  - **no cambia `vence_en`**: el retraso se sigue midiendo contra la fecha límite que venció. Si la completa dentro de la gracia, queda "completada tarde, con X de retraso".
  - si pasa el plazo de gracia sin completarla, se vuelve a bloquear (y hay que volver a habilitarla).
- **A5. Cambiar el plazo de una vencida ya no se puede** (`cambiar_plazo_tarea` da `tarea_vencida_usar_habilitar`). Antes de vencer, se cambia como hoy. Si no, cambiar el plazo sería una forma de "desbloquear" sin que quede el atraso.
- **A6. Anular** (admin, con motivo) se sigue pudiendo siempre, vencida o no.
- **A7. Las dos clases de bloqueo, en pantalla:**
  - En la base, el estado `bloqueada` **no se renombra** (no tocar datos ni historial). Cambia solo el texto visible.
  - **"En espera · <motivo>"** = lo marca el empleado porque necesita a un compañero (lo de hoy). Botón "Estoy trabado" → "Necesito a un compañero".
  - **"Bloqueada · venció el plazo"** = lo pone el sistema. Rojo + candado. Texto: "Se venció el plazo. Para poder completarla, hablá con Azul." (en `textos.ts`, fácil de cambiar). Sin botones para el empleado.
  - **"Habilitada hasta 27/11 18:00"** = vencida con gracia vigente; vuelven los botones.
  - Una tarea "en espera" que se vence también queda bloqueada por plazo; el motivo de la espera se sigue mostrando al lado, para que Azul lo tenga en cuenta.
- **A8. Registro por persona:** igual que hoy, más una columna "Habilitaciones" (cuántas veces tuvieron que pedir que se la habiliten).
- **A9. Avisos:** el empleado ve "Venció: hablá con Azul" (rojo). Los admins siguen viendo las vencidas como hoy. Quien tiene `habilita_vencidas` ve además el botón "Habilitar" en el detalle de la tarea.
- **A10 (27/11). "Por vencer" sigue igual:** avisa en las últimas 24 h antes de la fecha límite, y también antes de la nueva fecha de una tarea habilitada. "Bloqueada" es solo cuando el plazo ya se terminó.

### B. Notificaciones leídas
- **B1. Tabla nueva `avisos_leidos`** (`perfil_id`, `clave`, `leido_en`; clave primaria `perfil_id + clave`). Cada uno solo lee y agrega las suyas (RLS + `revoke all ... from anon`). Mismo patrón que `comunicado_lecturas`. No se editan.
- **B2. Hoy los avisos no existen como filas** (se calculan): por eso cada aviso tiene una **clave** que dice qué es y cuándo vuelve a ser "nuevo":
  - `tarea:<id>:por_vencer:<vence_en>` · `tarea:<id>:vencida:<vence_en>` · `tarea:<id>:habilitada:<habilitada_hasta>` · `tarea:<id>:tarde` (admins);
  - `efemeride:<id>:<año>`;
  - `cumple:<AAAA-MM-DD>:<nombre>` y `cumple-propio:<AAAA>`.
  - Si el admin cambia el plazo o la habilita, la clave cambia y el aviso vuelve como nuevo (a propósito).
- **B3. Comunicados y respuestas de consultas NO se marcan desde acá:** ya tienen su forma de "leído" (confirmar lectura del comunicado, abrir la consulta). Marcar el aviso de un comunicado sin abrirlo arruinaría el registro de quién lo leyó.
- ~~**B4.** Leído = no suma en la campana y baja a un bloque "Leídas" atenuado.~~ **27/11, reemplazado:** **leída = desaparece de la campana y de la tarjeta.** Se lee **abriéndola**: al tocar una fila que lleva a algún lado (una tarea, una efeméride con enlace) queda leída. Las que no llevan a ningún lado (cumpleaños, efeméride sin enlace) tienen un botón chico "Marcar leída". Además, "Marcar todas como leídas". Sin "marcar como no leída" por ahora.
- **B4 bis (27/11). Comunicados leídos:** un comunicado que ya leíste (lo abriste o, si pide confirmación, lo confirmaste) deja de sumar en la campana y sale de la tarjeta. Sigue en `/novedades`. Cómo se confirma no cambia (B3).
- **B5. Marcar leída una tarea vencida no la saca de "Mis tareas" ni de la lista del admin**: solo silencia el aviso.
- **B6.** Sin limpieza automática de filas viejas (con ~14 personas son pocas).

### C. Mi cumpleaños
- **C1. Sección "Mi cumpleaños" en `/cuenta`:** día y mes (sin año), botón Guardar y botón "Quitar". Texto: "Tus compañeros lo van a ver en las notificaciones del día de tu cumpleaños. No guardamos el año."
- **C2. Cargarlo uno mismo es el OK** que pedía la regla de Novedades ("cumpleaños solo con OK de cada persona").
- **C3. Base:** se usa la tabla `cumpleanos` que ya existe. Políticas nuevas "el propio": cada uno lee, crea, cambia y borra **solo su fila** (`perfil_id = auth.uid()` y activo). Los empleados siguen sin poder leer los cumpleaños de otros (solo por `cumpleanos_proximos`, como hoy). El disparador `anotar_carga_cumpleanos` ya anota quién lo cargó.
- **C4. La pantalla de admin de cumpleaños sigue** (sirve para quien todavía no tiene usuario). Si la persona lo cambia después, gana lo último.
- **C5. Notificación:** todos siguen viendo "Hoy cumple <nombre>" (ya existe). El que cumple ve en su lugar **"¡Feliz cumpleaños, <nombre>!"**. Las dos se pueden marcar leídas.
- **C6.** El Server Action de guardar arranca con `exigirUsuarioHabilitado()` (aunque la página `/cuenta` use `getUsuarioActual()`).

## Contexto del código (leído el 27/11)

- Tareas: `supabase/migrations/20261124120000_tareas.sql` (RPC `crear_tareas`, `cambiar_estado_tarea`, `cambiar_plazo_tarea`; checks que atan estado y columnas; historial inmutable), `src/lib/tareas.ts` (`avisosDeTareas`, `cantidadAvisos`), `src/lib/tareas/tiempo.ts` (`estaVencida`, `retraso`), `src/lib/tareas/registro.ts` (`situacion`, `registroPorPersona`), `src/lib/tareas/textos.ts`, `src/app/(portal)/tareas/`, `src/app/(portal)/admin/tareas/`.
- Ojo: el check de `tarea_eventos.tipo` y los otros checks son de una migración ya aplicada: **no se edita**, se cambia con `alter table ... drop constraint / add constraint` en la migración nueva.
- Tarjeta del día y campana: `getDatosHoy` y `cantidadHoy` en `src/lib/novedades.ts`; `src/components/novedades/recuadro-hoy.tsx`; `src/components/marco/panel-dia.tsx`.
- Cumpleaños: tabla y `cumpleanos_proximos` en `supabase/migrations/20261117200000_novedades.sql`.
- Mi cuenta: `src/app/(portal)/cuenta/page.tsx` y `form-clave.tsx`.
- Permisos: `private.es_admin()`, `private.es_activo()`, disparador `antes_de_cambiar_permisos` (migración de seguridad del 19/11), formulario `src/components/form-usuario.tsx`.

## Fases

- [x] **Fase 0, y parar:** (hecha el 27/11; ver "Diseño técnico" y "Respuestas de Agustín")
  - `git status` y `git pull` en `main`; avisar si no coincide con GitHub (al 27/11 la rama `tareas` local figuraba 1 commit adelante de `origin/tareas`: el de docs `8438167`).
  - Crear la rama `vencidas-avisos-cumple` desde `main`.
  - Completar abajo "Diseño técnico" (columnas, checks, RPC, políticas, claves de avisos, pantallas y casillas de prueba) y listar las dudas.
  - **Esperar el OK de Agustín.**
- [x] **Fase 1 (A, base, hecha el 27/11; ver "Fase 1: resultado"):** migración nueva + pruebas de permisos. Solo en `portal-pruebas` (si está pausada, parar y pedir que la reactiven).
- [x] **Fase 2 (A, pantallas):** etiquetas, botones, "Habilitar" con motivo y gracia, registro y avisos.
- [x] **Fase 3 (B):** `avisos_leidos`, claves, botones y campana.
- [x] **Fase 4 (C):** "Mi cumpleaños" en Mi cuenta y aviso del cumpleañero.
- [x] **Fase 5: Playwright** (27/11, ver el estado) contra `npm run dev` con los usuarios de `CLAUDE.local.md` (darle `habilita_vencidas` a `admin.pruebas` desde **otro** admin o por SQL en pruebas):
  - el admin crea una tarea para `emp.uno` con plazo a 2 min; pasado el plazo, `emp.uno` ve "Bloqueada · venció el plazo" sin botones;
  - `emp.uno` intenta completarla llamando a la acción igual → error (probar la RPC, no solo el botón);
  - un admin **sin** el permiso no ve "Habilitar"; `admin.pruebas` la habilita con motivo y gracia; `emp.uno` la completa → "Con X de retraso" y el historial muestra "Habilitada";
  - otra tarea: dejar pasar la gracia → se vuelve a bloquear;
  - marcar leído un aviso → baja la campana y el aviso pasa a "Leídas"; recargar y sigue leído; cambiar el plazo de otra tarea (antes de vencer) → su aviso vuelve como nuevo;
  - `emp.dos` carga su cumpleaños con la fecha de hoy → `emp.uno` ve "Hoy cumple…", `emp.dos` ve "¡Feliz cumpleaños…!"; "Quitar" lo saca.
  - capturas en `docs/capturas-vencidas/`, también una angosta (celular).
- [x] Un commit en la rama al cerrar cada fase (las Fases 2 a 4 van juntas en uno: tocan los mismos archivos).

## Pruebas automáticas

- `pruebas/permisos` (PGlite): un empleado no completa, ni pone en espera, ni saca de espera una tarea vencida; sí dentro de la gracia; vencida la gracia, no; nadie sin `habilita_vencidas` habilita (ni siendo admin); habilitar sin motivo o con gracia pasada falla; `cambiar_plazo_tarea` de una vencida falla; nadie se da `habilita_vencidas` a sí mismo; `avisos_leidos`: cada uno ve y agrega solo las suyas; `cumpleanos`: cada uno lee, crea, cambia y borra solo su fila y no lee la de otro; un inactivo no hace nada.
- `pruebas/tareas`: `situacion` con los casos nuevos (bloqueada por plazo, habilitada, gracia vencida, en espera que vence), retraso contra `vence_en` aunque esté habilitada, claves de avisos (cambian con el plazo y la gracia).
- `pruebas/novedades`: cumpleañero vs. los demás; borde de medianoche en hora Argentina.
- Datos siempre inventados.

## Prohibido (parar y preguntarle a Agustín antes)

- Tocar la base de **producción** (`dsykufdkblyhpmjgumxc`), Vercel o `main`. Nada de merge ni push a `main`.
- Editar migraciones ya aplicadas, borrar archivos o agregar dependencias.
- Renombrar el estado `bloqueada` en la base o tocar filas del historial.
- Cambiar cómo se confirman los comunicados o las consultas.
- Mails, push, cron, Edge Functions nuevas o IA.
- Si una prueba falla 3 veces seguidas por la misma causa, parar y contar qué se intentó.

## Publicación (cuando Agustín diga "publicá en producción")

- La migración **reemplaza** `cambiar_estado_tarea` y `cambiar_plazo_tarea` (`create or replace`). Entre aplicar la migración y que Vercel publique el código nuevo, la pantalla vieja va a mostrar "Marcar completada" en una vencida y la base la va a rechazar: es un error esperable de ~1 minuto. Aplicar la migración y mergear el PR enseguida.
- Antes de publicar, darle `habilita_vencidas` a Azul **desde otro admin**; si no, nadie puede habilitar y las vencidas quedan trabadas.
- Pasos y consultas de control en `docs/PUBLICAR_VENCIDAS_AVISOS_CUMPLE.md` (lo escribe Claude Code).

## Al terminar

1. `npm run lint`, `npx tsc --noEmit`, `npm run build` y todas las pruebas, sin errores (pegar el resultado).
2. Dejar escritos y al día: `docs/ESTADO_VENCIDAS_AVISOS_CUMPLE.md` (hecho / probado / sin probar, con evidencia), `docs/PUBLICAR_VENCIDAS_AVISOS_CUMPLE.md`, README (Tareas y Novedades), `CLAUDE.md` (reglas de Tareas y Novedades, tabla nueva, RPC `habilitar_tarea_vencida` en "RPC públicas", permiso nuevo), y las casillas de este plan.
3. Commit final. Desde esta PC no hay credenciales de GitHub: **no hacer el push**. Darle a Agustín `git push -u origin vencidas-avisos-cumple` y no dar el trabajo por terminado hasta que confirme que subió.
4. Resumen final: archivos cambiados, qué se probó y con qué resultado, qué queda sin verificar.

## Diseño técnico

(Fase 0, 27/11/2026. Leído contra `origin/main` = `dda0272`, que ya trae mensajería, chat en cada
tarea, panel personal y la app instalable: más nuevo que el "Contexto del código" de arriba.)

### Estado de git al empezar
- `main` local estaba **separado** de GitHub: 1 commit solo local (`8438167` docs de Tareas
  "publicado en producción y controlado", 4 archivos de docs) y **21 commits de GitHub** que no estaban
  en esta PC (mensajería, panel personal, 404, PWA). No se hizo `git pull` en `main` (habría
  armado un merge); `main` local quedó como estaba.
- La rama `vencidas-avisos-cumple` sale de **`origin/main` (`dda0272`)**, sin seguir a ninguna
  rama remota (así un `git push` sin nombre nunca va a `main`).
- D1 resuelta (27/11): `8438167` se trajo a esta rama con cherry-pick (`00efb71`). En GitHub los
  docs de Tareas todavía decían "falta el push"; este commit guarda que se publicó y cómo se
  controló. Sin conflictos.

### A. Base (Fase 1): migración `20261127120000_vencidas_avisos_cumple.sql`

**Permiso nuevo**
- `perfiles.habilita_vencidas boolean not null default false` + comentario.
- `private.habilita_vencidas()`: `true` si quien llama está activo y tiene el permiso, **sea admin o
  no** (D3), como `private.carga_recibos()`.
- `private.bloquear_autoasignacion()` (`create or replace`): suma `habilita_vencidas` a la lista.
- `permiso_eventos`: el check pasa a `permiso in ('carga_recibos', 'habilita_vencidas')`
  (`drop constraint permiso_eventos_permiso_check` / `add constraint`) y un disparador nuevo
  `al_cambiar_habilita_vencidas` anota quién se lo dio o se lo sacó, igual que con recibos.

**Tareas**
- Columna nueva `tareas.habilitada_hasta timestamptz` (null = nunca se habilitó). Check:
  `habilitada_hasta is null or habilitada_hasta > vence_en`.
- Reglas, siempre con `now()` de la base:
  - **vencida** = estado `pendiente`/`bloqueada` y `now() > vence_en` (igual que hoy);
  - **habilitada** = vencida y `now() <= habilitada_hasta`;
  - **bloqueada por plazo** = vencida y no habilitada.
- `tarea_eventos`: el tipo suma `habilitada`; `motivo` obligatorio para `bloqueada`, `anulada` y
  `habilitada`; `vence_despues` obligatorio para `creada`, `plazo_cambiado` y `habilitada` (ahí va el
  fin de la gracia). Se hace con `drop constraint` / `add constraint` sobre los checks de la migración
  del 24/11. Los nombres que puso Postgres (`tarea_eventos_tipo_check`, `tarea_eventos_check`, `tarea_eventos_check1`,
  `tarea_eventos_check2`) se confirman en Fase 1 con `pg_constraint` en PGlite y en pruebas antes
  de aplicar. Las filas viejas cumplen las reglas nuevas (no hay ninguna `habilitada`).
- `cambiar_estado_tarea` (`create or replace`, misma firma): después de los controles de hoy, si
  `p_estado <> 'anulada'` y la tarea está bloqueada por plazo → `tarea_vencida`. Anular sigue igual.
- `cambiar_plazo_tarea` (`create or replace`): si la tarea ya venció (aunque esté habilitada) →
  `tarea_vencida_usar_habilitar`. Antes de vencer, igual que hoy.
- **RPC nueva `habilitar_tarea_vencida(p_tarea_id bigint, p_motivo text, p_hasta timestamp)`**,
  `security definer`, `search_path = ''`, `for update` sobre la fila:
  1. sin sesión o inactivo → `no_autorizado`;
  2. sin `private.habilita_vencidas()` → `solo_habilitador` si es su propia tarea, si no
     `tarea_no_encontrada` (no revela qué números existen, como `cambiar_plazo_tarea`);
  3. no existe → `tarea_no_encontrada`; no está abierta → `transicion_invalida`;
     no está vencida → `tarea_no_vencida`;
  4. es su propia tarea → `no_habilitas_la_tuya` (D4);
  5. motivo con `private.motivo_valido` (obligatorio, máx. 500);
  6. `p_hasta` = **nueva fecha límite** en hora de Argentina (`private.hora_ar`): null o
     `<= now()` → `plazo_pasado` (el mismo error que al crear). Sin tope (D5);
  7. guarda `habilitada_hasta` y `actualizado_en`; **no toca `vence_en` ni `estado`** (si estaba en
     espera, sigue en espera con su motivo); anota el evento `habilitada` con motivo y
     `vence_antes = vence_en` (la que venció), `vence_despues = habilitada_hasta` (la nueva).
     Así el historial muestra "De 25/11 18:00 a 28/11 18:00", igual que un cambio de plazo.
  - Se puede volver a habilitar mientras siga vencida (para dar más tiempo o cuando la nueva fecha
    también pasó): cada vez es un evento nuevo. `revoke ... from public, anon` + `grant ... to
    authenticated`.
  - Ajuste de checks por esto: `vence_antes` obligatorio para `plazo_cambiado` y `habilitada`
    (`tarea_eventos_check1`).
- **RPC nueva `tareas_para_habilitar()`** (D3: quien tiene el permiso sin ser admin no puede leer
  las tareas de otros, y no conviene abrirle la tabla entera). `security definer`, `stable`. Sin el
  permiso → `no_autorizado`. Devuelve **solo** las abiertas y vencidas de **otras** personas
  **activas** (las de un inactivo no se pueden completar igual): `id`, `titulo`, `asignado_nombre`, `estado`, `motivo_bloqueo`, `vence_en`,
  `habilitada_hasta` y `habilitaciones` (cuántas veces ya se habilitó esa tarea). Nada de
  descripción, chat ni historial. Queda anotada en "RPC públicas" de `CLAUDE.md`.

**Avisos leídos**
- `public.avisos_leidos (perfil_id uuid not null default auth.uid() references perfiles on delete
  cascade, clave text not null, leido_en timestamptz not null default now(), primary key (perfil_id,
  clave))`. Check de la clave: 1 a 200 caracteres, sin saltos de línea y empieza con
  `tarea:`, `efemeride:`, `cumple:` o `cumple-propio:`.
- RLS activo; `revoke all ... from anon, authenticated`; `grant select, insert (clave)` a
  `authenticated`. Políticas: lee y agrega solo las suyas (`perfil_id = auth.uid()` y activo). Sin
  update ni delete. Se agrega con `insert` y el "ya estaba" (`23505`) se ignora, como
  `comunicado_lecturas` (sin RPC nueva).

**Cumpleaños**
- Cuatro políticas nuevas en `cumpleanos` ("el propio"): select, insert, update y delete con
  `perfil_id = auth.uid() and private.es_activo()`. Se suman (OR) a las de admin, que siguen.
- `cumpleanos_proximos` suma la columna `es_mio boolean` (cambia lo que devuelve, así que es
  `drop function` + `create` + los mismos `grant`). Sigue sin devolver id, usuario ni año (D6).

**Pruebas** (`pruebas/permisos`, PGlite): las de "Pruebas automáticas" de arriba, más: el evento
`habilitada` queda con autor, motivo y las dos fechas; habilitar no cambia `vence_en`; un admin sin
el permiso no habilita; un **no admin con el permiso sí** habilita y ve `tareas_para_habilitar`,
pero sigue sin leer `tareas` ajenas directo; nadie se habilita la suya ni la ve en
`tareas_para_habilitar`; sin el permiso, `tareas_para_habilitar` falla; el registro de
`permiso_eventos`.

### B. Código (Fases 2 a 4)

**Tiempo y situación** (`src/lib/tareas/tiempo.ts`, `registro.ts`; funciones puras con `ahora`)
- `TiemposTarea` suma `habilitadaHasta`. Nuevas: `estaHabilitada(t, ahora)`,
  `estaBloqueadaPorPlazo(t, ahora)` y `fechaLimiteActual(t)` (= `habilitadaHasta ?? venceEn`), con la
  misma frontera que la base (a la hora exacta todavía vale). `retraso` no cambia: se mide contra
  `venceEn`, la fecha original, que ya no se mueve después de vencer. Así una habilitada que se
  completa a tiempo para la nueva fecha queda igual "completada tarde, con X de retraso" (D5).
- "Por vencer" (D8/A10) mira `fechaLimiteActual`: avisa en las últimas 24 h antes de la fecha
  original y, si está habilitada, antes de la nueva.
- `Situacion` queda: `bloqueada_plazo` · `habilitada` · `por_vencer` · `en_espera` · `pendiente` ·
  `completada_tarde` · `completada` · `anulada` (en el código `bloqueada` pasa a llamarse
  `en_espera`; en la base sigue `bloqueada`).
- `RegistroPersona` suma `habilitaciones` (cuenta los eventos `habilitada` de sus tareas; el admin
  los lee de `tarea_eventos`).
- `resumenPersonal`: "Bloqueadas · Trabadas ahora" pasa a "En espera"; "Vencidas sin hacer" queda,
  con el detalle "Hablá con Azul para que te la habilite" si hay alguna bloqueada por plazo.

**Textos** (`src/lib/tareas/textos.ts`; D8 aceptada)
- `NOMBRE_ESTADO.bloqueada` = "En espera"; filtro "Bloqueadas" → "En espera"; columna del registro
  "Bloqueadas ahora" → "En espera ahora"; botón "Estoy trabado" → "Necesito a un compañero";
  "Marcar bloqueada" → "Poner en espera"; "Ya puedo seguir" queda.
- Nuevos: `bloqueadaPlazo` "Bloqueada · venció el plazo", `explicacionPlazo` "Se venció el plazo.
  Para poder completarla, hablá con Azul.", `nuevaFechaLimite(f)` "Nueva fecha límite: 28/11 18:00",
  aviso del empleado "Venció: hablá con Azul", historial `habilitada` "Habilitada · de … a …",
  "Completada tarde (venció el …)", columna "Habilitaciones", pantalla "Vencidas para habilitar" y
  los errores nuevos (`tarea_vencida`, `tarea_vencida_usar_habilitar`, `tarea_no_vencida`,
  `solo_habilitador`, `no_habilitas_la_tuya`).
- El nombre "Azul" va **una sola vez**, en una constante `QUIEN_HABILITA = "Azul"` de `textos.ts`
  que usan los tres lugares donde aparece (D2). Si mañana habilita otra persona, se cambia ahí.

**Pantallas de Tareas**
- Etiquetas (`components/tareas/etiquetas.tsx`): rojo + candado para bloqueada por plazo; si además
  estaba en espera, el motivo de la espera al lado. Habilitada: tono de atención con la nueva fecha.
- Empleado (`acciones-empleado.tsx`, `/tareas/[id]`): bloqueada por plazo = sin botones; en su
  lugar, un aviso rojo con el texto de "hablá con Azul". El chat de la tarea sigue abierto (sirve
  justamente para hablarlo).
- Admin (`acciones-admin.tsx`, `/admin/tareas/[id]`): en una vencida, "Cambiar plazo" se reemplaza
  por "Habilitar" **solo para quien tiene el permiso**: motivo + "Nueva fecha límite (hora de
  Argentina)", el campo **vacío y obligatorio** (D5). El resto de los admins ve "La puede habilitar
  quien tiene el permiso". En su propia tarea, nadie ve "Habilitar" (D4). "Anular" sigue siempre.
- **Pantalla nueva `/tareas/vencidas` "Vencidas para habilitar"** (D3): para quien tiene el permiso,
  sea admin o no. Lee `tareas_para_habilitar()` y muestra una tarjeta por tarea (título, persona,
  cuándo venció, motivo de la espera si estaba en espera, veces habilitada) con el formulario
  "Habilitar" en cada una. La página arranca con `exigirUsuarioHabilitado()` y, sin el permiso, da
  404. Entrada en el menú (`src/lib/marco/secciones.ts`) solo para quien tiene el permiso. Server
  Action `habilitarTarea` (la usan las dos pantallas) con `exigirUsuarioHabilitado()`; el permiso
  lo controla la base.
- Lista del admin y "Mis tareas": misma etiqueta. El registro suma la columna "Habilitaciones".
- Usuarios (`form-usuario.tsx`, `admin/acciones.ts`, `lib/admin.ts`, `tabla-usuarios.tsx`): casilla
  "Puede habilitar tareas vencidas" (deshabilitada en la ficha propia), guardada aparte como
  `carga_recibos`. `Usuario` (`lib/auth.ts`) suma `habilitaVencidas` (solo `true` si está activo).

**Notificaciones del día** (`lib/tareas.ts`, `lib/novedades.ts`, `recuadro-hoy.tsx`)
- **Regla nueva (D7, B4):** una notificación leída **desaparece de la tarjeta y de la campana**. Se
  lee abriéndola. Sigue estando en su pantalla (Mis tareas, Tareas, Novedades); solo deja de avisar.
- Cada fila de tarea, efeméride o cumpleaños lleva su `clave`. Una función pura `claveAviso(...)`
  (con pruebas):
  - por vencer: `tarea:<id>:por_vencer:<fecha límite actual>` (la original o la nueva);
  - vencida (empleado, admins y quien habilita): `tarea:<id>:vencida:<desde>`, donde `desde` es
    `vence_en` o, si ya hubo una nueva fecha y también pasó, `habilitada_hasta`. **Cambio sobre el
    plan (B2):** así, cuando vence la nueva fecha y se vuelve a bloquear, el aviso vuelve aunque se
    hubiera leído el anterior;
  - habilitada (solo el asignado): `tarea:<id>:habilitada:<habilitada_hasta>` ("Te la habilitaron
    hasta …");
  - completada tarde (admins): `tarea:<id>:tarde`;
  - efeméride: `efemeride:<id>:<año>`; cumpleaños de otro: `cumple:<AAAA-MM-DD>:<nombre>`;
    el propio: `cumple-propio:<AAAA>`.
  - Las claves no guardan títulos ni motivos (solo números, fechas y el nombre del cumpleañero).
- **Cómo se marca leída:**
  - fila que lleva a algún lado (tarea, efeméride con enlace): al tocarla se guarda la clave en
    `avisos_leidos` y recién después se navega (componente cliente con `startTransition` y
    `router.push`; si guardar falla, navega igual). Los enlaces externos de efemérides se abren en
    otra pestaña después de guardar;
  - fila sin destino (cumpleaños, efeméride sin enlace): botón chico "Marcar leída" (44 px en
    táctil, `.enlace-accion`);
  - arriba de la lista, "Marcar todas como leídas" (solo las que tienen clave).
  - Server Actions `marcarAvisoLeido(clave)` y `marcarAvisosLeidos(claves)` con
    `exigirUsuarioHabilitado()`: validan el formato, como máximo 100 claves, `insert` ignorando las
    repetidas, y `refresh()` para que la campana baje enseguida.
- **Comunicados (B4 bis):** los ya leídos (`leidoEn`) salen de la tarjeta y dejan de sumar. No usan
  `avisos_leidos`: se leen como hoy (abrirlo, o "Leí este comunicado" si pide confirmación). Uno que
  pide confirmación sigue en la tarjeta aunque lo hayas abierto, hasta que lo confirmes.
- **Respuestas de consultas y mensajes nuevos de tareas:** sin cambios; ya desaparecen solos cuando
  abrís la consulta o el chat. "Marcar todas" no los toca (B3).
- `getDatosHoy` arma las claves del día, pide `avisos_leidos` con `.in("clave", claves)` (un pedido
  más, después de los otros) y saca de las listas las leídas. Si esa lectura falla, se muestran
  todas (no se esconde nada).
- `cantidadHoy` (la campana) cuenta solo lo que queda en la tarjeta.
- Marcar leída una vencida no la saca de "Mis tareas" ni de la lista del admin (B5).

**Mi cumpleaños** (`/cuenta`)
- Componente cliente `form-cumple.tsx`: dos `<select>` (día y mes), "Guardar" y "Quitar" (solo si
  hay uno cargado), con el texto de C1. La página lee la fila propia (política nueva).
- Server Actions `guardarMiCumple` / `quitarMiCumple` con `exigirUsuarioHabilitado()`: validan con
  `lib/novedades/validar.ts` (misma regla que el admin, 29/2 incluido); guardan con `update` y, si no
  había fila, `insert` (un `upsert` intentaría escribir `perfil_id`, que no tiene permiso de update).
- Aviso: el que cumple (`es_mio`, D6) ve "¡Feliz cumpleaños, <nombre>!" en vez de "Hoy cumple
  <nombre>"; los demás, lo de siempre. En `/novedades`, la lista de próximos no cambia.

### Pedido extra: empresa de cada tarea (27/11, tarde)
Desplegable con Pensando Salud, Bienestar Salud, Eminente Medicinal y "Sin asignar" al crear la
tarea, filtro y columna "Empresa" en la lista, y "Cambiar empresa" para admins (queda en el
historial). Migración aparte `20261127180000_tareas_empresa.sql`. Hecho y probado: ver la sección 5
de `docs/ESTADO_VENCIDAS_AVISOS_CUMPLE.md`.

### Fase 1: resultado (27/11/2026)
- Migración `supabase/migrations/20261127120000_vencidas_avisos_cumple.sql` (incluye también lo de
  base de las partes B y C: `avisos_leidos`, políticas de "mi cumpleaños" y `es_mio`, para tener una
  sola migración que publicar).
- ✅ `pruebas/permisos` (PGlite): **701 pruebas OK, 0 fallas** (antes 596; 105 nuevas). Una falla en
  la primera corrida era de la prueba (esperaba en la lista una tarea que la misma prueba ya había
  completado); se corrigió la prueba, no la migración.
- ✅ Antes de aplicar, en `portal-pruebas` se confirmó que los checks se llaman igual que en PGlite
  (`tarea_eventos_check`, `_check1`, `_check2`, `_tipo_check`, `permiso_eventos_permiso_check`).
- ✅ Aplicada en **`portal-pruebas`** (`cpdzdonxgoqxcuabdezy`, ACTIVE_HEALTHY) con `apply_migration`
  (`vencidas_avisos_cumple`; mismas sentencias que el archivo, con los comentarios más cortos).
  Controles: columnas `perfiles.habilita_vencidas` (false, no nula) y `tareas.habilitada_hasta`; los
  4 checks viejos de `tarea_eventos` reemplazados por los nuevos; `habilitar_tarea_vencida` y
  `tareas_para_habilitar` sin `anon` y con `authenticated`; `private.registrar_cambio_habilita_vencidas`
  y `bloquear_autoasignacion` sin nadie con sesión; `avisos_leidos` con RLS, 2 políticas, `select` y
  `insert (clave)` solo para `authenticated`, nada para `anon`; 4 políticas nuevas en `cumpleanos`;
  disparador `al_cambiar_habilita_vencidas`. Las 13 tareas que había quedaron intactas.
- ✅ En vivo como `emp.uno` (transacción con `rollback`, sin dejar datos): ve su propia fila de
  cumpleaños (antes 0), sigue viendo solo sus 5 tareas, `cumpleanos_proximos` responde con `es_mio` y
  `tareas_para_habilitar` le da `no_autorizado`.
- ✅ Advisors > Security: solo los WARN de siempre (las RPC públicas son `security definer` a
  propósito; ahora 17 con las 2 nuevas) y la protección de contraseñas filtradas. Ningún ERROR.
- ⚠️ **Producción no se tocó.** El código viejo de la base de pruebas ya no deja completar ni
  cambiar el plazo de una tarea vencida (lo esperado hasta la Fase 2).
- ⚠️ Nadie tiene todavía `habilita_vencidas` en pruebas (se da en la Fase 5).

### Casillas de prueba (Fase 5, además de las del plan)
- [x] Un empleado en espera que se vence ve "Bloqueada · venció el plazo" y el motivo de la espera.
- [x] El admin sin permiso ve "La puede habilitar…"; con permiso, el formulario; ninguno ve
      "Cambiar plazo" en una vencida.
- [x] Un **no admin** con el permiso (`liq.prueba`) ve "Vencidas para habilitar" en el menú,
      habilita una de `emp.uno` y no puede abrir `/admin/tareas`. Sin el permiso, `/tareas/vencidas`
      da 404.
- [x] Quien tiene el permiso no ve su propia tarea vencida para habilitar.
- [x] `admin.pruebas` no puede tildarse "Puede habilitar tareas vencidas" en su ficha.
- [x] Habilitar sin elegir la nueva fecha no deja enviar; con una fecha pasada da error. (La fecha pasada, probada en PGlite y en la validación; no en pantalla.)
- [x] El historial muestra "Habilitada · de … a …" con motivo y autor; completada después dice
      "tarde"; el registro, "Habilitaciones 1".
- [x] En las últimas 24 h antes de la nueva fecha aparece "por vencer"; pasada, vuelve el aviso de
      bloqueada aunque se hubiera leído el anterior.
- [x] Tocar un aviso de tarea lleva a la tarea y, al volver, ya no está ni suma en la campana.
- [ ] ⚠️ (no probado en pantalla: no había comunicados destacados en pruebas) Un comunicado sin confirmación: abrirlo lo saca de la tarjeta; uno con confirmación sigue
      hasta "Leí este comunicado".
- [x] "Marcar todas como leídas" deja la tarjeta sin tareas, cumpleaños ni efemérides, y no toca
      consultas ni mensajes de tareas.
- [x] Mi cumpleaños: guardar, cambiarlo y quitarlo en pantalla; 29/2 y 31/4 probados en PGlite y en `validarCumple` (el selector ya no ofrece días que no existen).
- [x] Captura angosta (375 px) de la tarjeta, de "Vencidas para habilitar" y de Mi cuenta.

### Respuestas de Agustín (27/11)
- **D1.** "Si es necesario, subilo": se trajo con cherry-pick (ver arriba).
- **D2.** Pidió que se explique mejor. Explicación en el chat del 27/11: el empleado ve "hablá con
  Azul" en tres lugares (detalle de la tarea, tarjeta del día y panel "Tus números"). Queda escrito
  una sola vez en `textos.ts`. OK de Agustín el 27/11 ("Sí, arrancá").
- **D3.** El permiso alcanza solo, sin ser admin → pantalla "Vencidas para habilitar" y RPC
  `tareas_para_habilitar`.
- **D4.** Nadie habilita su propia tarea.
- **D5.** Al habilitar se elige **sí o sí una nueva fecha límite**, y en el registro queda como
  completada tarde. Sin tope de días.
- **D6.** `es_mio` en `cumpleanos_proximos`: aceptado.
- **D7.** Leída = deja de sonar la campana y sale del panel; se lee abriéndola. Incluye los
  comunicados ya leídos.
- **D8.** Aceptado: "Poner en espera" lo marca el empleado; "Bloqueada" es solo cuando se termina
  el plazo, y "por vencer" sigue avisando antes.
