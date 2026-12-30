# Pedido de Baltazar (vencimientos, comunicados, buscador, adjuntos): estado (28/11/2026)

Plan: `docs/PLAN-PEDIDO-BALTA.md`. Rama: **`pedido-balta`**, que sale de `vencidas-avisos-cumple`
(`cd12fdd`), como pidió Agustín: todo junto en una rama, un commit por fase.
**Sin publicar.** Las tres migraciones nuevas están aplicadas solo en **portal-pruebas**.
Producción, Vercel y `main` no se tocaron.

En cada punto separo ✅ **verificado** (lo corrí o lo vi) de ⚠️ **no probado**.

## Cambios respecto del plan (y por qué)

- **Una rama, no cuatro PR desde `main`:** lo pidió Agustín ("dentro de la de vencidas"). Va un
  commit por fase.
- **F1 "vencidas" = bloqueadas por plazo** (lo de `vencidas-avisos-cumple`). Una habilitada cuya
  nueva fecha vence hoy cuenta en "vence hoy" y no como vencida, para no contarla dos veces. La
  línea se muestra aunque los avisos estén leídos: es un resumen, no una notificación.
- **F2 `estaEnInicio`** suma la regla del 27/11 (lo leído no avisa): un comunicado está en el
  inicio si está publicado, no lo leíste/confirmaste y está destacado **o** pide confirmación.
- **F3 devuelve una columna más, `mio`**, para llevar cada resultado a la pantalla correcta (una
  consulta propia va a "Mis consultas"; la de otro, para un admin, a su panel).
- **F4 rutas sin el prefijo `chats/`** (el bucket ya se llama así): `<tipo>/<id>/<uuid>.<ext>`,
  igual que recibos (`lotes/<id>/...`).
- **F4 huérfanos:** `private.adjuntos_huerfanos()` los **lista** (no los borra): Supabase no deja
  borrar archivos de Storage con SQL directo; se borran desde el panel de Storage.
- **F4 CSP:** `/adjuntos/<id>` queda fuera de la CSP general, como el PDF de recibos (el visor de
  PDF del navegador puede quedar en blanco). Las fotos llevan su propia CSP, más estricta.
- No se usaron subagentes ni el "Supabase falso": se probó contra portal-pruebas con los usuarios
  de prueba.

## Pruebas automáticas (28/11)

- ✅ `pruebas/permisos` (PGlite): **807 OK, 0 fallas** (antes 726; F2 +13, F3 +22, F4 +46).
- ✅ `pruebas/tareas`: **162 OK** (F1 +13). ✅ `pruebas/novedades`: **112 OK** (F2 +10).
- ✅ `pruebas/buscar` (nueva): **25 OK**. ✅ `pruebas/chat`: **64 OK** (F4 +27).
- ✅ `npm run lint`, `npx tsc --noEmit` y `npm run build` sin errores (rutas nuevas `/buscar`,
  `/adjuntos/[id]`, `/admin/novedades/comunicados/pendientes`).

## Base de pruebas (portal-pruebas)

- ✅ Aplicadas: `comunicados_importante`, `buscar`, `adjuntos_chat` (mismas sentencias que los
  archivos `20261128120000`, `20261128140000` y `20261128160000`).
- ✅ Antes de la F4 se confirmó que `storage.objects` tiene `owner_id`, `owner`, `metadata` y
  `created_at` (los usa la base para saber quién subió el archivo y cuánto pesa).

## Navegador (Playwright contra `npm run dev`, 28/11)

Capturas en `docs/capturas-balta/`.
- ✅ **F1:** `emp.uno` ve "Tenés 4 tareas vencidas"; `admin.pruebas`, con una tarea propia para
  hoy a las 23:30, "Tenés 1 tarea que vence hoy · 1 vencida" (captura 03). Lleva a Mis tareas.
- ✅ **F2:** borrador con "Pide confirmación" e "Importante" → publicado. En el inicio va primero
  entre los comunicados con la etiqueta roja; el detalle la muestra (captura 05). "Faltan
  confirmar" lista a cada persona (captura 04). Al confirmar, a esa persona le deja de faltar.
- ✅ **F3:** `emp.uno` busca "tramite" (sin tilde) y encuentra solo sus tareas, una por un mensaje
  del chat, con "trámite" resaltado (captura 02); `%%` no devuelve nada; "a" pide 2 letras.
  `emp.dos` no encuentra las tareas de `emp.uno`. Celular: lupa en el encabezado y sin scroll
  horizontal (captura 06); compu: la caja se ve con la columna del día (captura 07).
- ✅ **F4:** en el chat de una tarea, `emp.uno` adjuntó PNG (sin texto), JPG, WebP y PDF (con
  texto): fotos en miniatura y PDF como chip con el tamaño (captura 01). `/adjuntos/<id>` responde
  200 con el tipo correcto, `nosniff`, `private, no-store` y la firma verificada. Rechazados en
  el navegador: el de 5 MB ("Pesa más de 4 MB."), el `.svg` y un `.exe` renombrado `.png`
  ("Solo se pueden adjuntar fotos (JPG, PNG o WebP) o PDF."). `emp.dos` recibe **404** en la foto
  y en el PDF de `emp.uno`. Consola sin violaciones de CSP ni errores (salvo esos 404 pedidos a
  propósito). Servidor sin errores.

## Datos que quedaron en portal-pruebas (inventados)

- Una tarea de `admin.pruebas` "Vence hoy a la noche (prueba)".
- El comunicado importante "Cambio de horario del viernes (prueba)" (publicado; `admin.pruebas`
  lo confirmó).
- 4 mensajes con adjuntos en la tarea 15 y sus archivos en el bucket `chats`.

## Para tener en cuenta

- ⚠️ Con la regla nueva de la F2, el comunicado viejo de prueba "Nuevo horario de atención"
  (pide confirmación) **volvió a aparecer en el inicio** de quienes no lo confirmaron. En
  producción va a pasar lo mismo con los comunicados que pidan confirmación y nadie confirmó:
  es lo que pide el plan, pero conviene avisarles.

## Sin probar

- ⚠️ Adjuntos en el chat de **Consultas** en pantalla (el mismo componente; la base está probada
  en PGlite: dueño y admin sí, otro no).
- ⚠️ El aviso de Realtime de un mensaje con adjunto entre dos navegadores (el timbre no cambió:
  manda solo `{tipo, id}`).
- ⚠️ Abrir un PDF adjunto en el visor del navegador (se comprobó la respuesta, no el visor).
- ✅ Producción: las migraciones de F1 a F4 ya están aplicadas (verificado el 30/11 con una consulta
  de solo lectura). Pasos usados en `docs/PUBLICAR_PEDIDO_BALTA.md`.
- ⚠️ Pendiente: `20261130120000_buscar_herramientas.sql` (el buscador también encuentra herramientas).
  Falta aplicarla en portal-pruebas y probarla ahí, y recién después en producción (solo reemplaza
  la función `public.buscar`; no toca datos). Probada solo en PGlite y con las pruebas puras.
