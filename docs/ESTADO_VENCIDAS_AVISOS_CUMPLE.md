# Vencidas bloqueadas, notificaciones leídas y mi cumpleaños: estado (27/11/2026)

Plan y diseño técnico: `docs/PLAN_VENCIDAS_AVISOS_CUMPLE.md`. Rama: `vencidas-avisos-cumple` (sale de
`origin/main` en `dda0272`, más el commit de docs `8438167` traído con cherry-pick).
**Sin publicar.** La migración está aplicada solo en la base de **pruebas** (`portal-pruebas`).
Producción, Vercel y `main` no se tocaron.

En cada punto separo ✅ **verificado** (lo corrí o lo vi) de ⚠️ **no probado**.

## 1. Qué se hizo

**Base** (`supabase/migrations/20261127120000_vencidas_avisos_cumple.sql`, una sola migración):
- Permiso `perfiles.habilita_vencidas` (sirve sin ser admin), en el disparador que impide darse
  permisos a uno mismo y con registro en `permiso_eventos`.
- `tareas.habilitada_hasta`, evento `habilitada` en el historial, `cambiar_estado_tarea` que rechaza
  al asignado si la tarea venció y no está habilitada (`tarea_vencida`), `cambiar_plazo_tarea` que no
  cambia el plazo de una vencida (`tarea_vencida_usar_habilitar`).
- RPC nuevas `habilitar_tarea_vencida` y `tareas_para_habilitar`.
- Tabla `avisos_leidos` (RLS, cada uno lee y agrega solo las suyas, sin editar ni borrar).
- Políticas "el propio" en `cumpleanos` y `es_mio` en `cumpleanos_proximos`.

**Pantallas:**
- Tareas: "Bloqueada · venció el plazo" (rojo, candado), "En espera" (antes "Bloqueada"), botones
  "Necesito a un compañero" / "Poner en espera", aviso "hablá con Azul" en lugar de los botones,
  "Habilitada · Nueva fecha", detalle con "Fecha límite original" y "Nueva fecha límite", historial
  "Puesta en espera" / "Sacada de espera" / "Habilitada con nueva fecha límite (de … a …)".
- Admin: en una vencida, "Habilitar" (motivo + nueva fecha obligatoria, el campo arranca vacío) para
  quien tiene el permiso; los demás ven quién la puede habilitar; nunca "Cambiar plazo".
- Pantalla nueva `/tareas/vencidas` "Vencidas para habilitar" (menú solo con el permiso).
- Usuarios: casilla "Puede habilitar tareas vencidas" (deshabilitada en la ficha propia) y la marca
  "Habilita tareas vencidas" en la tabla. Registro por persona: "En espera ahora" y "Habilitaciones".
- Notificaciones del día: lo leído sale de la tarjeta y de la campana; se lee abriéndolo, con
  "Marcar leída" o "Marcar todas como leídas". Comunicados ya leídos tampoco avisan.
- Mi cuenta: "Mi cumpleaños" (día y mes, Guardar y Quitar). El que cumple ve "¡Feliz cumpleaños!".

## 2. Pruebas automáticas

- ✅ `pruebas/permisos` (PGlite): **701 pruebas OK, 0 fallas** (antes 596).
- ✅ `pruebas/tareas`: **141 pruebas OK, 0 fallas** (antes 116).
- ✅ `pruebas/novedades`: **102 pruebas OK, 0 fallas** (antes 79).
- ✅ `npm run lint` sin errores, `npx tsc --noEmit` sin errores, `npm run build` OK (con la ruta
  nueva `/tareas/vencidas`). Se vuelven a correr al cerrar (ver sección 5).

## 3. Base de pruebas (`portal-pruebas`)

- ✅ Antes de aplicar: los checks que la migración borra se llaman igual que en PGlite.
- ✅ Aplicada con `apply_migration` y controlada (columnas, funciones sin `anon`, políticas, RLS de
  `avisos_leidos`, disparador nuevo; las 13 tareas que había quedaron intactas). Advisors > Security:
  solo los WARN de siempre.
- ✅ Como `emp.uno` por SQL (transacción con `rollback`): `cambiar_estado_tarea` sobre una vencida da
  `tarea_vencida` (se probó la base, no solo el botón); `tareas_para_habilitar` da `no_autorizado`; ve
  su propia fila de cumpleaños.
- Datos que quedaron en pruebas (inventados): 3 tareas nuevas de `emp.uno` (A completada tarde, B
  bloqueada otra vez, C en espera y bloqueada), la tarea 7 con el plazo movido al 28/11 10:00,
  `habilita_vencidas` para `admin.pruebas` (por SQL) y `liq.prueba` (desde Usuarios), y algunas filas
  de `avisos_leidos` de `emp.uno` y `emp.dos`. El cumpleaños de `emp.dos` volvió al 20/11.

## 4. Navegador (Playwright contra `npm run dev`, base de pruebas, 27/11 de 11:43 a 11:54)

Capturas en `docs/capturas-vencidas/`.
- ✅ `admin.pruebas` creó 3 tareas para `emp.uno` que vencían a las 11:47. `emp.uno` puso una en espera.
- ✅ Pasadas las 11:47, `emp.uno` ve "Bloqueada · venció el plazo" + "En espera" con el motivo, sin
  botones, con "Se venció el plazo… hablá con Azul" y el chat abierto (captura 01).
- ✅ El panel "Tus números" dice "Hablá con Azul para que te las habilite".
- ✅ `admin.pruebas` **sin** el permiso: solo "Anular" y "La puede habilitar quien tiene el permiso…";
  sin "Cambiar plazo" ni "Habilitar".
- ✅ En su ficha, `admin.pruebas` ve la casilla del permiso deshabilitada. Le dio el permiso a
  `liq.prueba` desde Usuarios y quedó en `permiso_eventos` con su nombre.
- ✅ Con el permiso: "Habilitar" sin fecha da "Elegí la fecha y la hora límite." (captura 02). Con
  motivo y 28/11 18:00 queda "Habilitada · Nueva fecha: 28/11 18:00", la fecha original igual y el
  historial "De 27/11 11:47 a 28/11 18:00" con motivo y autor.
- ✅ `emp.uno` ve "Te la habilitaron: tenés hasta el 28/11 18:00…", vuelven los botones, la completa y
  queda **"Con 3 min de retraso"** (captura 04).
- ✅ `liq.prueba` (no admin): ve "Vencidas para habilitar" en el menú y los avisos "Para habilitar"
  (captura 03), no ve su propia tarea vencida en la lista, `/admin/tareas` lo manda al inicio. Habilitó
  B hasta las 11:52 ("Ya se habilitó 1 vez").
- ✅ Pasadas las 11:52, B **se volvió a bloquear** y su aviso volvió aunque `emp.uno` había tocado
  "Marcar todas como leídas".
- ✅ Leídas: tocar un aviso lleva a la tarea y al volver no está (campana 6 → 5); "Marcar todas" dejó
  la campana sin número; lo leído sigue oculto después de salir y volver a entrar; después de que el
  admin cambió el plazo de la tarea 7, su aviso volvió como nuevo.
- ✅ `emp.dos` cargó su cumpleaños hoy en Mi cuenta: ve "¡Feliz cumpleaños, Empleado Dos!" (captura 05)
  y `emp.uno` "Hoy cumple Empleado Dos". "Marcar leída" lo saca. "Quitar mi cumpleaños" lo borra
  (`cumpleanos_proximos(0)` de `emp.uno` da 0).
- ✅ Registro: Empleado Uno con "Habilitaciones 2" y "En espera ahora 1" (captura 09).
- ✅ 375 px (celular): Mis tareas, Mi cuenta, Inicio y Vencidas para habilitar sin scroll horizontal
  (capturas 06 a 08 y 10).
- ✅ `emp.dos` (sin el permiso) entrando a `/tareas/vencidas` recibe 404 y no la ve en el menú. (El
  título de la pestaña igual dice "Vencidas para habilitar": detalle menor, sin datos.)
- ✅ Consola del navegador: 0 errores (solo la advertencia de siempre del logo). Servidor: sin errores.
- Arreglado durante la prueba: el historial decía "Bloqueada" al poner en espera; ahora dice
  "Puesta en espera" / "Sacada de espera".

## 5. Pedido extra: empresa de cada tarea (27/11, tarde)

Pedido de Agustín: un desplegable con las tres empresas (Pensando Salud, Bienestar Salud,
Eminente Medicinal) y "Sin asignar". Decidido con él: va al crear la tarea **y** como filtro de la
lista, y un admin la puede cambiar después (queda en el historial).

- Migración aparte `supabase/migrations/20261127180000_tareas_empresa.sql` (la de vencidas ya
  estaba aplicada en pruebas y no se edita): `tareas.empresa` (código corto o null), evento
  `empresa_cambiada` con `empresa_antes`/`empresa_despues`, `crear_tareas` con `p_empresa`
  opcional al final (la llamada vieja sigue andando) y la RPC nueva `cambiar_empresa_tarea`.
- Pantallas: desplegable "Empresa" en Nueva tarea (arranca en "Sin asignar"), filtro y columna
  "Empresa" en la lista, dato "Empresa" en el detalle, "Cambiar empresa" para admins, historial
  "Empresa cambiada · De X a Y".
- ✅ `pruebas/permisos`: **726 OK, 0 fallas** (25 nuevas). `pruebas/tareas`: **149 OK, 0 fallas**.
  Lint, `tsc` y build sin errores.
- ✅ Aplicada en `portal-pruebas`: una sola `crear_tareas` (con 5 parámetros), sin `anon`; las 16
  tareas que había quedaron en "Sin asignar".
- ✅ Navegador (`admin.pruebas`): el desplegable tiene las 4 opciones (captura 11); creó una tarea
  para `emp.tres` con Bienestar Salud; el filtro "Bienestar Salud" muestra solo esa y "Sin asignar"
  muestra las 16 viejas (captura 12); "Cambiar empresa" a Eminente Medicinal quedó en el detalle y en
  el historial.
- ⚠️ No miré en pantalla la tarea con empresa desde el empleado (es el mismo detalle; la base le deja
  leerla, probado en PGlite).

## 6. Sin probar o pendiente

- ⚠️ **Producción**: nada aplicado. Pasos en `docs/PUBLICAR_VENCIDAS_AVISOS_CUMPLE.md`.
- ⚠️ Comunicados en la tarjeta (que uno leído ya no aparezca): no había comunicados destacados en
  pruebas. Es un filtro de una línea (`!c.leidoEn` en `getDatosHoy`).
- ⚠️ Una efeméride en la tarjeta (marcar leída al abrir su enlace externo): no había ninguna hoy en
  pruebas. La lógica de la clave está probada en `pruebas/novedades`.
- ⚠️ El aviso "completada tarde" a los admins con "Marcar leída": misma lógica, no se miró en pantalla.
- ⚠️ Un usuario con la contraseña provisoria no ve "Mi cumpleaños" (a propósito): no se probó en
  pantalla.
- ⚠️ `DESIGN.md` no se tocó: se usaron los colores, avisos y tintes que ya existían; lo único nuevo es
  el ícono de candado y dos botones de texto en la tarjeta del día.
