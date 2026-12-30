# Plan: Coberturas especiales

## Objetivo

Reemplazar el Excel de coberturas especiales por un módulo del portal: un padrón único de
afiliados (con sus programas, obra social y circuito), el control del formulario de cronicidad
(vence a los 6 meses) y el vademécum con los catálogos de droguerías y obras sociales. Lo usa
solo quien tiene el permiso "Gestiona coberturas especiales" (ser admin no alcanza). Son datos
de salud: RLS en todas las tablas, escritura solo por RPC, nada en logs.

## Etapas

1. **Padrón y cronicidad** (completa en local): migración con tablas `cob_*` y RPC, lógica
   pura en `src/lib/coberturas/`, pantallas en `/coberturas` (padrón, ficha, vencimientos,
   vademécum), herramienta del inicio, franja en el inicio, exportación a Excel, importador del Excel
   (`/coberturas/importar`) y aviso push diario (Edge Function `avisos-coberturas`).
2. **Pedidos, cotizaciones, estados y SUR** (completa en local: Tareas 2.1, 2.2 y 2.3): bandeja
   única de pedidos en `/coberturas/pedidos`, alta, detalle con compulsa por pedido total,
   adjudicación, dispensa, seguimiento del recupero SUR e importador histórico.
3. **IA y adjuntos** (completa en local — Tareas 3.1, 3.2 y 3.3): bucket privado
   `coberturas`, `cob_adjuntos`, descarga segura `/coberturas/adjuntos/[id]`, puerto
   `LectorDocumentos` con Gemini REST e integración con confirmación humana en pedidos
   (`/nuevo`, `/[id]`) y `/coberturas/vademecum`. Estado en `docs/ESTADO_COBERTURAS.md`.

Todo se trabaja en local, en la rama `feat/coberturas-especiales`: sin push a `main` ni
producción hasta que se pida.

## Decisiones

- **Formulario vigente = el de fecha más alta** (desempate: mayor id). Cargar uno con fecha
  anterior queda en el historial pero no cambia el vigente; la pantalla avisa al cargarlo.
  Lo resuelve la vista `cob_formulario_vigente`.
- **La baja de medicación habitual borra la línea.** A revisar si esa información alimenta
  alguna auditoría: hoy no queda registro de lo borrado.
- **`cob_registrar_formulario` no exige que el afiliado esté activo:** se puede cargar un
  formulario a alguien dado de baja (por ejemplo, para regularizar antes de reactivarlo).
- **Confidenciales:** en listas, bandejas, avisos y Excel se muestra el código y nunca el
  nombre **ni el DNI** (en su lugar, "—"). Nombre y DNI reales se ven solo en la ficha y en la
  edición. El DNI ni siquiera viaja al navegador en las listas, y el buscador de un
  confidencial funciona solo por código.
- **Catálogos reales:** los de droguerías y obras sociales hoy están solo en el seed local
  (datos inventados). Falta decidir cómo se cargan en producción (a mano desde la pantalla de
  vademécum o con una carga única).
- **Avisos y contador:** la franja del inicio y la bandeja cuentan solo
  afiliados activos; el contador suma vencidos y por vencer (sin dato y sin formulario se ven
  en la bandeja, pero no cuentan).
- **Búsqueda y filtros del padrón** viven en el navegador (no en la URL): así el DNI o el
  nombre buscado no queda en el historial ni en los logs.
- **Permiso en la sesión:** `puedeGestionarCoberturas` consulta aparte (como recibos), no dentro
  de `getUsuarioActual`: así, si la base todavía no tiene la migración, el login no se rompe.
  Sin permiso, las pantallas responden 404 y las acciones, "no autorizado".
- **Sin modo demo:** a diferencia de recibos, este módulo no tiene datos de ejemplo en el
  navegador; sin base real no se muestra nada.
- **Importador del padrón (`/coberturas/importar`):** el navegador lee el Excel con SheetJS
  (de `public/vendor/`), arma la vista previa con la lógica pura de `src/lib/coberturas/importar/`
  y manda los afiliados por lotes de 50 (tope de la base: 100) a `cob_importar_padron`. El archivo
  no se sube a ningún storage ni se copia al repo. Cada hoja es un programa; un DNI en varias
  hojas es un solo afiliado.
- **Idempotente y sin pisar lo cargado a mano:** reimportar el mismo archivo no duplica
  afiliados, programas, formularios de la misma fecha ni medicación de la misma descripción.
  Sobre un afiliado que ya existe no se tocan el nombre, el circuito, el lugar de retiro ni
  "activo"; CUIL, condición, obra social, plan, provincia y localidad solo se completan si
  estaban vacíos; los programas y las notas se suman. Un afiliado que el Excel marca
  confidencial (HIV) pasa a confidencial y uno ya confidencial no deja de serlo.
- **Qué se ignora:** `GASTO PROM` (y `COSTO` de recupero SUR, que se retoma en la etapa 2).
- **Medicación habitual:** una línea por celda `MEDICAMENTOS`, con el texto tal cual (sin partir
  en drogas, sin programa por línea: la tabla no lo tiene). El mismo texto (sin tildes ni
  mayúsculas) en dos hojas es una sola línea. Los de la hoja RECUPERO SUR llevan
  `aplica_sur = true` (columna nueva de `cob_medicacion_habitual`; editar la línea a mano no la
  borra). Si una celda pasa de 200 caracteres se corta con "…" y el texto completo va a las
  notas del afiliado (con un aviso en la vista previa).
- **Entre hojas:** en nombre, condición, obra social, provincia y localidad gana el primer dato
  no vacío (en el orden de las hojas). Otro nombre para el mismo DNI se avisa y queda el primero.
- **Formulario:** `SI actual 08/26` es el 01/08/2026; valen todas las fechas (el vigente es la
  más alta); `SI` sin fecha da "sin dato" solo si ninguna hoja trae fecha; `NO` o vacío, "sin
  formulario". Fecha futura o ilegible: queda "sin dato" y se avisa (la base no acepta fechas
  futuras). **Fecha dudosa:** un año de dos dígitos anterior a 2015 o posterior al año que viene
  (típico error de tipeo) no se carga y se avisa como `fecha_dudosa`.
- **Obra social:** el mapa (alias, planes ACCESMED, RG, MT y SERV DOM) está en
  `importar/obras-sociales.ts`. Lo que sobra entre paréntesis o con fechas va a notas del
  afiliado; una obra social que no está en el mapa se importa sin obra social y con la nota. Si
  falta en el catálogo, la RPC la crea.
- **HIV:** en esa hoja la última palabra del nombre es el código confidencial. Un confidencial
  sin código (una sola palabra, o la última en minúsculas) no se importa en ninguna hoja:
  saldría con el nombre real. **Código estricto:** solo vale una palabra final de 5 letras
  mayúsculas (a lo sumo con un número), que no sea un nombre de pila ni un apellido común
  (lista corta en `importar/fila.ts`). Si la última palabra está en mayúsculas pero no cumple
  ("PEREZ FALSA MARTA"), el problema es `codigo_dudoso` (bloqueante: no se importa hasta
  corregir el Excel; el DNI se bloquea en todas las hojas). La vista previa igual lista los
  códigos para confirmarlos.
- **DNI:** si la columna trae un CUIL de 11 dígitos válido, de ahí salen el DNI y el CUIL.
- **70-40:** un solo valor ("70") es el porcentaje; varios distintos ("40-70") dejan el
  porcentaje vacío y quedan en notas.
- **AUDITORIA OSFOT:** no crea programa: tratamientos, prestadores e intervenciones van a notas.
- **Circuito:** el Excel no lo trae, así que todos entran como "estándar" y el circuito se ajusta
  a mano en cada afiliado (decisión del usuario).
- **Columnas:** DNI y OBRA SOCIAL se buscan primero por coincidencia exacta; "DNI TITULAR" y
  "OBRA SOCIAL TITULAR" nunca se toman como las del afiliado.
- **Lotes y validación:** los lotes se parten por cantidad (50) y por tamaño del JSON (800 KB,
  por el límite de 1 MB de las Server Actions). La acción revisa el lote a mano
  (`importar/validar-lote.ts`: claves exactas, tipos y largos de la base, tope de 100) antes de
  llamar a la RPC. El botón Importar se deshabilita mientras corre.
- **RPC:** si dos lotes crean la misma obra social a la vez, se relee la existente; las notas se
  deduplican por línea completa, no por pedazo.
- **Problemas por fila:** "bloqueante" (la fila no se importa) o "aviso" (se importa y se
  revisa). Se muestran por hoja y número de fila del Excel, nunca con nombres ni DNI. Las notas
  tienen tope de 1000 caracteres: lo que no entra se recorta (aviso) o, en la base, se informa
  como `notas_omitidas`.
- **Volver a los datos inventados:** `npx supabase@2.120.0 db reset` reaplica las migraciones y
  el `supabase/seed.sql`.
- **Aviso push diario (`avisos-coberturas`):**
  - La tabla `cob_avisos_enviados` (RLS activo sin políticas de usuario) registra un aviso por
    día de Argentina (`fecha date primary key`) para evitar reenvíos si `pg_cron` dispara más
    de una vez; si el conteo da `0` o no hay dispositivos suscriptos, no reserva el día ni manda nada.
  - Las cuatro RPC (`cob_avisos_contar`, `cob_avisos_suscripciones`,
    `cob_avisos_reservar_dia` y `cob_avisos_borrar_suscripcion`) tienen `revoke` de `public`,
    `anon` y `authenticated` y `grant execute` solo a `service_role`; el portal sigue sin
    `service_role`.
  - La Edge Function `supabase/functions/avisos-coberturas/index.ts` (lógica pura en
    `supabase/functions/_shared/aviso-coberturas.ts`, `verify_jwt = false` en `config.toml`)
    valida el header `x-aviso-secreto` comparando hashes SHA-256 en tiempo constante contra
    `AVISOS_COBERTURAS_SECRETO`, usa `npm:web-push@4.0.0`, nunca incluye nombres ni datos de
    salud en el push ni en los logs, borra suscripciones `404`/`410`, y abre
    `/coberturas/vencimientos` vía `public/sw.js` (`portal-sin-conexion-v4`).
  - **Pendiente al publicar (por proyecto: pruebas y producción, con OK):** desplegar la
    función (`npx supabase@2.120.0 functions deploy avisos-coberturas`), cargar los secretos
    `AVISOS_COBERTURAS_SECRETO` (≥32 caracteres), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y
    `VAPID_SUBJECT`, guardar `avisos_coberturas_url` y `avisos_coberturas_secreto` en Vault, y
    ejecutar a mano `supabase/cron/avisos-coberturas.sql` desde el SQL Editor (programa el
    llamado diario a las 11:00 UTC = 8:00 Argentina).
- **Pedidos, cotizaciones y recupero SUR (Etapa 2, Tarea 2.1):**
  - Tablas nuevas: `cob_pedidos` (con `numero` autoincremental), `cob_pedido_items`,
    `cob_cotizaciones` (sin tope de 3; única por pedido, droguería y `tipo_oferta`
    `marca`/`alternativo`) y `cob_pedido_eventos` (append-only, protegida con trigger que
    impide editar, borrar o vaciar, incluso como superusuario). Los pedidos tampoco se pueden
    borrar (trigger `pedido_no_se_borra`; se anulan con motivo).
  - Estados: `recibida` → `en_cotizacion` → `en_autorizacion` → `adjudicado` → `disponible` →
    `dispensado`, más `anulado` (terminales: `dispensado` y `anulado`). Las transiciones
    válidas se validan en SQL (`cob_cambiar_estado`, `cob_adjudicar`, `cob_registrar_dispensa`).
  - Compulsa: la mejor oferta es la más barata entre las `completa` elegibles (si el pedido
    tiene `exige_marca = true`, excluye las ofertas `alternativo`); las `parcial` se muestran
    aparte y nunca ganan solas. Adjudicar una parcial o una completa más cara que el mínimo
    elegible exige `motivo_eleccion` (≥3 caracteres).
  - Recupero SUR: `aplica_sur` se precarga desde `cob_drogas.recupero_sur = 'si'` si no se
    indica; `sur_estado` nace como `'pendiente'` si algún ítem aplica y `'no_aplica'` si no.
    Al adjudicar, si no se mandan `montos_sur` explícitos y la cotización trajo `desglose`, se
    precarga `monto_sur` en ítems con `aplica_sur = true` que no tengan monto previo.
  - Al crear un pedido (`cob_crear_pedido`), se devuelve `alerta_cronicidad_vencida` y
    `alerta_dispensa_reciente` (si hubo dispensa en los últimos 30 días), sin bloquear el alta;
    también acepta afiliados dados de baja (igual que `cob_registrar_formulario`, para
    regularizar o cargar historial).
  - Los pedidos históricos importados cerrados (`importado = true` y estado `dispensado` o
    `anulado`) quedan de solo lectura en todas las RPC (`pedido_solo_lectura`).
- **Pantallas y acciones de pedidos (Etapa 2, Tarea 2.2):**
  - Lecturas server-only en `src/lib/coberturas-pedidos.ts` (`getDatosNuevoPedido`, `getDetallePedido`, `getUltimosPedidosAfiliado`) con columnas
    explícitas, paginación `traerTodo` y conversión segura de `numeric`.
  - **Privacidad en pedidos:** fuera de `/coberturas/afiliados/[id]`, los afiliados
    confidenciales siempre reciben `nombreVisible` (código) y `dni = null` desde el servidor,
    tanto en la bandeja y el Excel (`filasPedidosParaExcel`) como en `/coberturas/pedidos/nuevo`
    y `/coberturas/pedidos/[id]`, sin mostrar su nombre ni DNI reales en títulos ni URLs. La
    búsqueda y los filtros de la bandeja ya no viven en el navegador: los resuelve la base (ver
    "Bandeja de pedidos rápida" más abajo), siempre por Server Action y nunca en la URL.
  - Server Actions en `src/app/(portal)/coberturas/pedidos/acciones.ts` (sin helpers
    exportados, todas encabezadas por `exigirCoberturas()` y validando con `pedidos-validar.ts`).
  - Rutas en `src/app/(portal)/coberturas/pedidos/` (bandeja, `/nuevo` con preselección
    opcional `?afiliado=`, `/[id]` con compulsa por oferta completa, adjudicación, dispensa,
    seguimiento/SUR e historial append-only) más la sección "Últimos pedidos" en la ficha del
    afiliado. Al editar una cotización existente se bloquean droguería y tipo de oferta; al
    adjudicar sin editar montos SUR se omite `montos_sur` para precarga automática en SQL; en
    seguimiento no se combinan `sur_estado = 'no_aplica'` con montos SUR positivos.
- **Importador histórico de pedidos (Etapa 2, Tarea 2.3):**
  - Migración `20261202200000_coberturas_importar_pedidos.sql`: agrega `cob_pedidos.importacion_clave`
    (índice único parcial) más `private.cob_importar_pedido` y `public.cob_importar_pedidos`
    (`gestiona_coberturas`, lotes de hasta 100 pedidos, idempotente, aísla fallos por fila con
    savepoints). Crea afiliados históricos faltantes sin pisar el padrón existente (y rechaza
    nuevos confidenciales sin código) y crea droguerías faltantes en el catálogo.
  - Lógica pura en `src/lib/coberturas/importar-pedidos/` (SheetJS `raw: true` en el navegador,
    6 hojas de cotizaciones históricas, consolidación de variantes y notas en 34 droguerías,
    rechazo de seriales corruptos/fechas futuras con cascada de `fecha_recepcion`, dedupe por
    droguería/marca/alternativo, validación cliente antes de enviar).
  - Ruta `/coberturas/pedidos/importar` (`exigirCoberturas()`, enlaces desde `/coberturas/pedidos`
    y `/coberturas/importar`) y Server Action `importarLotePedidos`. Pedidos cerrados quedan
    `importado = true` de solo lectura; los abiertos siguen editables en el portal.
  - **Corrección para el corte definitivo (la planilla se abandona):** nada de lo que dice la
    planilla se pierde en silencio y los pedidos abiertos quedan en el estado correcto. Reglas
    (módulos en `src/lib/coberturas/importar-pedidos/`, pruebas en `importar-pedidos-reglas.prueba.ts`):
    - **Nada se pierde (`notas.ts`):** cada campo propio "consume" las columnas que guarda
      completas; toda otra celda con texto (incluidas "Envío droguería", "Informado a dpto
      coberturas", "Medicación retirada", GA/ED, columnas sin título, fechas y montos ilegibles o
      descartados, un CUIL con verificador inválido) se copia a `observaciones` como
      `Título: texto`. Una frase repetida en dos columnas se guarda una vez. Si no entra en 2000
      caracteres se recorta y avisa `texto_largo`.
    - **Porcentaje de auditoría (`cantidades.ts`, `hoja-excel.ts`):** "Cantidad autorizada auditoría
      médica" / "Autorizado auditoría" es un porcentaje de cobertura (celda con formato %), no unidades.
      Va a `cobertura_auditoria` ("100 %", "50 %", "Parcial", "Solo presupuesto", "100 % WP" u otro texto
      de hasta 40). `cantidad_autorizada` solo sale de un número sin % o de "2 ENV".
    - **CANTIDAD es casi siempre la presentación:** `cantidad` numérica solo sale de un conteo claro
      (número suelto, "2 ENV", "3 CAJAS", "4 JERINGAS", "180 Unidades"); si no, queda 1 (la base lo exige)
      y el texto original va en `cantidad_texto`, que las pantallas muestran en lugar del número. Celda
      vacía: "Sin cantidad en el Excel".
    - **Comentarios de celda (`comentarios.ts`, `items.ts`):** con 2+ líneas en el comentario de
      medicación, o si la celda remite a él ("coment…", "detalle"), cada línea es un ítem (tope 30) y la
      celda original queda en observaciones. Una línea sin remisión va a observaciones. El de la columna
      de auditoría va a observaciones como "Detalle de auditoría"; los demás, con el título de su columna.
      Si la celda remite a un comentario que no está: aviso `detalle_ausente`, «A corregir» y "Sin detalle
      en el Excel". "3 Droga…" al empezar la línea son 3 envases; "30 mg…" o "28 comp…", no.
    - **RICHARDET pagado:** "PAGA …" en "autoriza presupuesto" es compra hecha (`adjudicado`).
    - **Varios medicamentos en la celda:** se separan solo si las partes de medicación ("/", "+", " - ") y
      de cantidad ("/", "-") son las mismas (2 o más) y cada medicamento parece un nombre. La clave de
      importación y los duplicados siguen usando el texto de la celda.
    - **Celdas combinadas verticales:** los textos y las fechas se repiten en las filas de abajo que
      tienen datos propios; los importes nunca.
    - **Columnas corridas (OK DISPENSA - CIERRE):** sin fecha de compra, una fecha suelta en "dispensa
      informada" es la de compra y no se usa como dispensa.
    - **PRESUPUESTO 1 es la ganadora:** si tiene droguería y no importe (y ninguna frase nombra a otra)
      no se adjudica a la siguiente: `adjudicacion_sin_importe`. Si dice que no cotiza, como siempre.
    - **Compra no realizada:** "CERRADO SIN COMPRA" en PRESUPUESTO 1 o "NO SE REALIZA LA COMPRA" en el
      seguimiento importa el pedido `anulado` con `motivo_anulacion`, sin adjudicada ni dispensa.
    - **Base** (migración `20261226120000_coberturas_importar_items.sql`, va antes que el código): columnas
      `cob_pedido_items.cantidad_texto` y `cob_pedidos.cobertura_auditoria`; `cob_importar_pedidos` acepta
      `items_adicionales`, `cobertura_auditoria` y `motivo_anulacion` (opcionales); un disparador borra
      `cantidad_texto` si cambia la cantidad del ítem.
    - **AUTORIZ DISPENSA:** una fecha suelta en "dispensa informada" es la fecha de compra si
      "fecha de compra" no tiene fecha válida, y no alcanza para pasar a `disponible`. Con "medicación
      retirada" en fecha sola o que dice entregado/retirado (no "no retirado"), o estado entregado, es
      `dispensado`; "se dispensa en…", "retira por…", "podrá retirar" o "para entregarse en…" en el
      seguimiento es `disponible` (y de ahí sale el lugar); un "ENTREGADO" cumplido en "información de entrega
      al afiliado" también (no cuentan "no entregado", "a ser entregado", "para entregar" ni "se entrega
      el"); si ahí consta solo el aviso es `disponible`; si no, `adjudicado`. Un texto de dispensa sigue
      dando `disponible`.
    - **Títulos cambiados (OK DISPENSA - CIERRE):** "información facturación / entrega al afiliado"
      se clasifica por contenido (`entrega.ts`, `fila-textos.ts`): un texto de factura, abonado o pago
      marca `factura_recibida` y nunca va a entrega. "Informado a dpto coberturas" con la frase de
      adjudicación (o solo cotizaciones) no cuenta como informado. `lugar_entrega` es la farmacia o el
      domicilio ("Domicilio del afiliado": nunca se copia la dirección); si no hay lugar queda vacío.
    - **Ganadora real (`adjudicacion.ts`):** la frase "se otorga / adjudica a X" decide la cotización
      adjudicada si nombra una sola droguería reconocible (cerca del verbo, sin repartir con "y",
      "+" ni ","); si no es la más barata, `motivo_eleccion` es la frase. Si la ganadora no tiene
      importe se importa sin monto adjudicado (la base no permite vincular una cotización sin
      importe) con aviso `adjudicacion_sin_importe`, la frase en el motivo y «A corregir: falta el importe de …» al principio de observaciones. Varias, negada o sin
      droguería reconocible: se mantiene la primera cotización con importe y se avisa `adjudicacion_dudosa`.
    - **Cotizaciones 4.ª, 5.ª… (`cotizaciones-texto.ts`, `reconocer-drogueria.ts`):** solo se crea una
      cotización con una droguería conocida seguida de su importe (`$`) o de "no cotiza" (también en
      listas "A / B - NO COTIZA"); en "A - B $precio" solo B toma el importe (el grupo se saltea
      únicamente si termina en "no cotiza"); ante la duda no se crea. Máximo 10 por pedido (tope de la RPC).
    - **Fecha de dispensa (`fecha-dispensa.ts`):** manda la fecha que sigue a un "ENTREGADO/A" (hasta
      15 caracteres no numéricos de distancia) en "medicación retirada" o en la entrega al afiliado, con
      la coherencia de abajo; si es ilegible o incoherente siguen las candidatas de antes. La fecha sin
      año toma el de la compra (o el siguiente si la entrega sería anterior y no queda en el futuro).
      Si no es coherente con la recepción y la compra queda vacía con aviso `fecha_dispensa_dudosa`.
    - **Fecha de compra incoherente (`fecha-incoherente.ts`):** aviso `fecha_incoherente` si la compra es
      más de 30 días anterior a la recepción que dice la planilla (incluye una compra de 2021 con
      recepción en 2026) o cae dos años o más después (el año de la recepción y el siguiente cierran).
      La fecha no se corrige: se importa igual. Las observaciones empiezan con «Así estaba en el Excel: recepción … y compra …».
    - **Posible duplicado (`duplicados.ts`):** mismo afiliado, medicación y fecha de recepción en un
      pedido abierto y uno cerrado: aviso `posible_duplicado` en los dos; se importan igual.
    - **Droguerías:** "Albion" y "Albión" son una; las variantes dudosas (BC&B Insumos / Medical)
      no se unifican. "Mediterránea" y "Mediterránea CBA" son la misma droguería (decisión del 15/12):
      si una fila trae las dos ofertas, la segunda pasa a alternativa y una tercera queda en observaciones.
    - **Afiliado ya existente** (migración `20261215190000_coberturas_importar_completar_afiliado.sql`,
      `create or replace` de `private.cob_importar_pedido`): `cuil`, `cuil_titular` y `localidad` se
      completan solo si están vacíos (null o ''); nunca se pisa nada ni se toca nombre, obra social, plan,
      provincia, circuito, confidencialidad o activo. Un dato inválido (dígito verificador, CUIL de otro
      DNI o que ya tiene otro afiliado, largo) se ignora sin rechazar el pedido. Idempotente: si no hay
      nada para completar la fila no se toca (ni `actualizado_en`). Un pedido ya importado
      (`sin_cambios`) no completa nada. Pruebas en `pruebas/permisos`.
    - La vista previa ordena primero los avisos que piden una decisión y muestra la cantidad de filas por motivo.
- **Adjuntos privados de pedidos (Etapa 3, Tarea 3.1):**
  - Migración `20261202220000_coberturas_adjuntos.sql`: crea el bucket privado `coberturas`
    (JPG, PNG, WebP y PDF hasta 4 MB, ruta `pedido/<pedido_id>/<uuid>.<ext>`), la tabla
    inmutable `cob_adjuntos` (RLS solo `gestiona_coberturas`, triggers `private.adjunto_inmutable`,
    tope 20 por pedido) y la RPC `cob_registrar_adjunto`. Subir al bucket solo se permite en
    pedidos editables (no anulados ni históricos cerrados), aunque los históricos cerrados siguen
    legibles. Limpieza manual de objetos >24 h no registrados mediante `private.cob_adjuntos_huerfanos()`.
  - Lógica pura en `src/lib/coberturas/adjuntos.ts` (reutiliza validación de firma de bytes
    de `src/lib/chat/adjuntos.ts` y textos/códigos sin colisiones con `ERRORES_COBERTURAS` ni
    `ERRORES_PEDIDOS`) y entrega segura por `/coberturas/adjuntos/[id]` (excluida de la CSP
    general en `next.config.ts` para PDF, con CSP estricta en imágenes y doble chequeo de firma).
- **Lectura asistida con IA — puerto y adaptador Gemini (Etapa 3, Tarea 3.2):**
  - Módulos puros en `src/lib/coberturas/ia/` (`tipos.ts`, `textos.ts`, `prompts.ts`,
    `normalizar.ts`, `gemini-cliente.ts`, sin dependencias nuevas, probados en
    `pruebas/coberturas/ia.prueba.ts` con `fetch` simulado) más el adaptador server-only
    `gemini.ts` (`estaIaConfigurada`, `getLectorDocumentos`, modelo por defecto
    `gemini-3.5-flash-lite` configurable con `GEMINI_MODEL`, clave vía header `x-goog-api-key`).
  - Privacidad y catálogo real: los prompts nunca reciben el padrón ni nombres de afiliados; los
    DNI extraídos en recetas se emparejan localmente en `normalizarRecetaIa` y, si coinciden
    con un afiliado confidencial (`esConfidencial`), se limpian `dniDetectado` y
    `nombreDetectado` devolviendo solo `afiliadoSugeridoId`, `afiliadoEsConfidencial` y
    `afiliadoCodigo`. El parseo de cotizaciones, drogas y sugerencias SUR exige `responseSchema`
    y conserva los avisos locales (fecha futura, medicación distinta a la habitual).
- **Integración de adjuntos e IA en pantallas (Etapa 3, Tarea 3.3):**
  - `next.config.ts` configura `experimental.serverActions.bodySizeLimit: "5mb"` para admitir
    archivos de hasta 4 MB enviados por `FormData` a las Server Actions de IA sin superar el
    tope de 1 MB de Next.js 16.
  - Subida y registro de adjuntos (`pedidos/adjuntos-acciones.ts`, `SeccionAdjuntosPedido`):
    el navegador valida firma de bytes (`elegirArchivoPedido`), sube directo al bucket privado
    `coberturas` (`upsert: false`) y llama a `cob_registrar_adjunto`. La consulta `getDetallePedido`
    lee `cob_adjuntos` sin exponer `ruta`; las descargas y vistas previas van siempre por
    `/coberturas/adjuntos/[id]`. En pedidos anulados o históricos cerrados solo se permite leer.
  - Asistencia IA (`ia/acciones.ts`, `AsistenteCotizacionIa`, `AsistenteRecetaIa`, `EditorDrogas`):
    todas exigen `exigirCoberturas()`, jamás escriben directo en la base, no loguean archivos ni
    datos de salud y degradan mostrando aviso calmo cuando falta `GEMINI_API_KEY`. El padrón con
    DNI real para detectar afiliados confidenciales en recetas vive solo en `getContextoIaReceta()`
    del lado servidor y nunca viaja a Gemini ni al navegador.

## Autorización médica de formularios (15/12/2026, en local)

El área carga el formulario con sus datos y el documento; el médico lo autoriza o lo rechaza.
Autorizado, vale 6 meses. **Hecho: base de datos, lógica pura y las pantallas del área** (ficha, carga,
descarga de archivos, medicación). Falta la bandeja del médico y el envío de los avisos push.

- **Migración** `20261215200000_coberturas_formularios_medico.sql`. Tablas:
  `cob_formularios_solicitudes`, `cob_formularios_medicamentos`, `cob_formularios_archivos`,
  `cob_formularios_accesos` y `cob_medicacion_historial`. RLS: las lee quien gestiona coberturas; el
  médico no tiene políticas y lee solo por `cob_formularios_bandeja`, `cob_formulario_detalle` y
  `cob_formularios_pendientes`.
- **Cargar:** subir cada archivo al bucket `coberturas-formularios` en `<perfil>/<uuid>.<ext>` y
  llamar una vez a `cob_enviar_formulario`. Si falla, no queda nada a medias; los archivos sueltos de
  más de 24 h los lista `private.cob_formularios_huerfanos()` (se borran a mano desde Storage).
- **Bucket propio** y no otro prefijo en `coberturas`: ninguna política del médico toca el bucket de
  los pedidos, y la limpieza de huérfanos de los pedidos no puede listar un formulario.
- **Archivos del médico:** solo después de abrir el detalle de esa solicitud. Así todo acceso a un
  documento queda anotado, aunque se pida el archivo por fuera de la pantalla.
- **Al autorizar:** se agrega un formulario con la fecha de hoy (Argentina) y el médico como
  `cargado_por`, se apaga `formulario_sin_fecha` y la medicación del formulario pasa a
  `cob_medicacion_habitual` (`origen = 'formulario'`, `solicitud_medicamento_id` para la dosis y la
  posología, `cantidad_mensual` vacía porque el formulario no la pide). La ficha y el pedido nuevo
  siguen leyendo esa tabla sin cambios; a la lectura con IA se le pasa el genérico (`descripcionParaIa`),
  porque con la presentación pegada avisaría siempre que la receta no coincide.
- **Historial:** las líneas reemplazadas pasan completas a `cob_medicacion_historial` con su origen:
  `area` (Excel o a mano; antes de esto no se guardaba cuál de las dos) o `formulario`.
- **`aplica_sur`** se conserva si la droga es claramente la misma: droga del vademécum con ese nombre,
  mismo genérico del formulario anterior, o la descripción es el nombre solo o seguido de la dosis.
  "Insulina" no es "Insulina glargina". Ante la duda queda sin marcar.
- **Medicación autorizada:** el área no la edita ni la quita (`medicacion_autorizada`); sí agrega,
  edita y quita líneas propias, que se van al historial con la próxima autorización.
- **Importar el Excel del padrón** sobre alguien con medicación autorizada no la cambia: lo que no
  estaba va al historial. El Excel solo carga fechas de formularios hasta el 15/12/2026 inclusive, ninguna desde el 01/01/2027 y ninguna si el afiliado ya
  tiene una solicitud en el circuito del médico: lo que no entra no rechaza al afiliado, queda como
  "presentó, sin fecha" si no tenía otro formulario, y la vista previa del importador lo avisa
  (`fecha_posterior_al_corte`). La respuesta de `cob_importar_padron` no cambió de forma: no hay otro aviso.
- **Cancelar:** lo puede hacer cualquiera con `gestiona_coberturas`, no solo quien cargó (decisión
  tomada el 15/12; el plan original decía "quien cargó").
- **Decidir:** a un afiliado dado de baja se lo puede rechazar, no autorizar (`afiliado_dado_de_baja`);
  `cob_decidir_formulario` bloquea primero al afiliado y después la solicitud (mismo orden que enviar y los
  importadores). Un formulario no puede tener dos medicamentos iguales (`medicamento_repetido`).
- **Avisos push:** `cob_formulario_borrar_suscripcion` se sacó (dejaba al médico sin avisos). Un envío
  que da 404/410 se ignora; `after()` en `enviarFormulario` y `decidirFormulario`
  (`enviarPushFormulario`, sin nombre ni medicación; destino `/autorizaciones` o `/coberturas/vencimientos`).
- **Bandeja del médico** (`/autorizaciones`, fuera de `/coberturas`): pendientes (el más viejo primero) y
  revisados, 20 por página (`?vista=` y `?pagina=`), y detalle `/autorizaciones/<id>`. Abrir el detalle
  anota un acceso: título fijo (sin `generateMetadata`), enlaces con `prefetch={false}` y lectura con
  `cache()`. Las imágenes se ven en la página y el PDF se abre en otra pestaña (la CSP y
  `X-Frame-Options` no dejan embeberlo). Tarjeta "Autorizar formularios" en el inicio, con los pendientes.
- **Área:** los rechazados que esperan corrección salen arriba en `/coberturas/vencimientos`; el pedido
  nuevo separa la medicación autorizada de la agregada por el área y avisa si hay un formulario pendiente.
- **Sin atajo:** `cob_registrar_formulario` ya no se puede llamar desde la app (se sacó también la acción y
  el formulario de "solo fecha").
- **Detalle de uno ya decidido:** la medicación y el formulario "anteriores" son los de antes de esa
  decisión, no los actuales.
- **Datos locales:** el seed crea un médico y tres formularios inventados (pendiente confidencial,
  autorizado y rechazado) con las RPC de verdad; los PDF están en `supabase/archivos-prueba` y los
  sube `supabase db reset` (`config.toml`).

### Pantallas del área (15/12/2026)
- **Permiso:** casilla "Autoriza formularios de coberturas" en `/admin/usuarios` (igual que
  `gestiona_coberturas`); `puedeAutorizarFormularios` y `exigirMedicoCoberturas` en `src/lib/auth.ts`.
- **Ficha** (`/coberturas/afiliados/[id]`): estado actual, formulario pendiente con "Cancelar el envío"
  (con confirmación), botón "Cargar/Renovar formulario" (deshabilitado con motivo si hay uno pendiente o
  el afiliado está de baja) e historial. Los formularios que solo tienen fecha (los del Excel) salen como
  "anteriores al circuito del médico": son los de `cob_formularios_cronicidad` sin solicitud asociada.
  "Corregir y volver a enviar" aparece solo en el último rechazado.
- **Carga** (`/coberturas/afiliados/[id]/formulario`, `?corregir=<id de un rechazado>` precarga): los
  archivos se suben desde el navegador a `<perfil>/<uuid>.<ext>` antes de llamar a `enviarFormulario`; las
  rutas ya subidas se guardan para el reintento. Una foto de más de 4 MB se achica a JPEG. Dos botones:
  "Sacar foto" (cámara) y "Elegir archivo" (JPG, PNG, WebP o PDF). Al enviar vuelve a la ficha con `?enviado=1`.
- **Archivos:** `/coberturas/formularios/archivos/<uuid>` (sesión, sin caché, 404 ante cualquier rechazo,
  usa `cob_formulario_archivo`). Es la ruta que usará también el médico; va sin la CSP general como las
  de adjuntos (`next.config.ts`).
- **Medicación:** lo autorizado se muestra aparte y sin botones; lo del área sigue editable; lo anterior
  (`cob_medicacion_historial`) va en un desplegable. `medicacion_autorizada` tiene su texto.
- **Padrón y vencimientos:** marca "Pendiente de autorización" (columna también en el Excel). Los
  confidenciales siguen con su código.
- Lógica pura nueva: `src/lib/coberturas/formularios/ficha.ts` (+ `ficha-textos.ts`); lecturas en
  `src/lib/coberturas/formularios-lectura.ts`; acciones en `coberturas/formularios-acciones.ts`.


## Bandeja de pedidos rápida (migración `20261215210000_coberturas_bandeja_pedidos`)

**Problema medido:** con 1.285 pedidos (50 abiertos) `/coberturas/pedidos` tardaba 7,3 s en responder, mandaba 6 MB
de HTML y llegaba a 20 s en desarrollo: traía todos los pedidos, ítems, cotizaciones y afiliados con `traerTodo`
y el navegador filtraba y dibujaba todo, con los abiertos mezclados con los cerrados.

**Ahora:**
- RPC `public.cob_bandeja_pedidos(p_texto, p_estado, p_circuito, p_sur, p_limite, p_desde, p_con_resumen)`:
  solo lectura, `security invoker` (decide RLS: el médico, un admin sin el permiso, un empleado o un inactivo
  reciben todo en cero; sin sesión no se puede llamar), `search_path` vacío, parámetros validados
  (`datos_invalidos`; límite de 1 a 500; texto de hasta 100 caracteres). Devuelve en un solo JSON el `total`, los
  contadores por estado (con texto, circuito y SUR, sin el estado), los indicadores y el resumen SUR de lo que
  cumple todos los filtros (los mismos bordes que `kpis.ts` y `sur.ts`) y la página de filas.
- Búsqueda sin tildes ni mayúsculas con `private.normalizar` (la del buscador del portal), escapando `%`, `_` y
  `\`: número de pedido (con o sin `#`), DNI (con o sin puntos), nombre o código, medicación (cualquier ítem) y
  droguería adjudicada. Sin extensiones.
- **Confidenciales:** el nombre y el DNI reales no entran en ninguna comparación: se compara y se devuelve solo
  el código. Buscarlos da total 0 y contadores en 0 (lo prueban `pruebas/permisos` y `bandeja-pedidos.prueba.ts`).
- Abre en **"En curso"** (no terminados), del que más espera al más nuevo; los demás filtros van del más nuevo al
  más viejo. Dispensados y anulados se ven con su filtro, con "Todos" o buscando. Páginas de 50.
- Texto y filtros viajan por Server Action (`buscarPedidos`, `exportarPedidos` en `pedidos/bandeja-acciones.ts`),
  nunca en la URL ni en logs. `next.config.ts` apaga `logging.serverFunctions` porque el modo desarrollo imprime los
  argumentos de cada Server Function. Escribir espera 350 ms; las respuestas viejas se descartan.
- **Excel:** `exportarPedidos` pide en el momento todo lo que cumple los filtros (lotes de 500, tope 20.000), con las
  mismas columnas y reglas de confidenciales.
- Al volver de un pedido la bandeja conserva filtros y página en la memoria de la pestaña (variable del módulo,
  de quien miró; no URL ni almacenamiento del navegador).
- Medido en local (1.285 pedidos): la RPC tarda 15 a 55 ms (sin filtros, `en_curso`, texto, página 1.000 y 500 filas);
  la respuesta de la base pesa unos 45 KB. Ningún índice cambia el plan con este volumen, así que no se agregó
  ninguno (volver a mirar con `explain` si los pedidos pasan de varias decenas de miles).

## Cerrar los importadores (migración `20261215220000_coberturas_cerrar_importacion`, 15/12/2026, en local)

El área deja de usar las planillas. Después de la carga final, volver a subir otra versión **duplicaría pedidos** (los que cambian de hoja cambian de clave `importacion_clave`). Por eso cada importación (`pedidos`, `padron`) se puede cerrar, a propósito y una sola vez.

- **Tabla `cob_importacion_cierres`** (una fila por importación cerrada: `cual`, `cerrado_por`, `cerrado_por_nombre`, `cerrado_en`). Append-only (disparadores `historial_no_se_modifica`, también contra el panel de Supabase), RLS de lectura solo con `gestiona_coberturas`, sin permisos de escritura.
- **`cob_cerrar_importacion(p_cual text)`** devuelve `{cual, cerrado_en, cerrado_por_nombre}`. Solo `gestiona_coberturas`. Códigos: `no_autorizado`, `importacion_desconocida` (`p_cual` distinto de `pedidos` y `padron`), `importacion_ya_cerrada`.
- **`cob_importar_pedidos` y `cob_importar_padron`**: lo único que cambió es que, después de verificar el permiso y antes de mirar el lote, llaman a `private.cob_importacion_exigir_abierta(...)`. Cerrada, el lote **entero** se rechaza con `importacion_cerrada` y no se escribe nada (incluso uno vacío, ya importado, o mezclado). El error sale del RPC mismo, no por fila.
- **Un lote en curso mientras otra persona cierra:** los importadores toman un candado de aviso compartido (`pg_advisory_xact_lock_shared`) y después leen el cierre; el cierre toma el exclusivo (`pg_advisory_xact_lock`) y después inserta. Ambos duran hasta el fin de la transacción: el cierre espera a los lotes en curso (que entran enteros) y un lote que llega después ve el cierre y se rechaza entero. Un candado por importación: cerrar una no frena la otra.
- **Pantallas:** `/coberturas/pedidos/importar` y `/coberturas/importar`, al final y en un lugar discreto, "Cerrar la importación" (`CerrarImportacion`), con confirmación que explica qué pasa ("Desde ahora los pedidos se cargan solo en el sistema. No se puede deshacer desde acá"; el botón seguro, "No, volver", recibe el foco). Se ofrece solo si ya hay datos importados (pedidos: algún pedido con `importado = true`; padrón: algún afiliado, porque no marca de dónde vino cada uno) y todavía no se cerró. Cerrada, en lugar del selector de archivo va un aviso con quién y cuándo y el enlace a la bandeja de pedidos o al padrón. El botón "Importar histórico" de la bandeja, el aviso de la pantalla del padrón que lleva a importar pedidos y la solapa "Importar" de la subnavegación se ocultan según la importación que corresponda (la solapa sigue visible en su propia pantalla, que explica por qué). Lectura en `src/lib/coberturas-cierres.ts`, lógica pura en `src/lib/coberturas/cierres.ts`, textos en `cierres-textos.ts` y acción en `cierres-acciones.ts` (`exigirCoberturas()`; no hay acción para reabrir).
- **No se puede reabrir desde la app.** Lo hace Sistemas con una migración nueva o en la base, como dueño de la tabla (el disparador frena todo lo demás, también al panel):

  ```sql
  alter table public.cob_importacion_cierres disable trigger user;
  delete from public.cob_importacion_cierres where cual = 'pedidos'; -- o 'padron'
  alter table public.cob_importacion_cierres enable trigger user;
  ```

  Conviene dejar escrito el motivo (en `docs/DECISIONES` o en el commit), porque el borrado no deja rastro en la tabla. Reabrir pedidos y volver a subir una planilla con claves distintas duplica pedidos: hacerlo solo con la misma planilla (idempotente por `importacion_clave`).
- **Pruebas:** 84 nuevas en `pruebas/permisos/probar.mjs` (total 2000) y 49 en `pruebas/coberturas/cierres.prueba.ts`. La carrera real entre dos conexiones no se prueba (PGlite tiene una): se prueba qué candado toma cada lado.
- **Sin probar en el navegador con la base local**: el usuario todavía tiene que importar ahí y esa base tiene datos reales, así que no se cerró nada en local.

## Ente y Entidad en lugar de Obra social (migración `20261216180000_coberturas_ente_entidad`, 16/12/2026, en local)

Decisión del usuario: dos campos, **Ente** y **Entidad**, reemplazan a "Obra social" en el padrón. El campo Plan queda igual. La entidad depende del ente y la lista es cerrada:

| Ente | Entidades |
|---|---|
| Bienestar | OSYC, OSMITA, Bienestar |
| Pensando | OSFOT, OSMITA, OSCEP, Eminente |
| Eminente | Pensando |

- **Base:** `cob_afiliados.ente` y `cob_afiliados.entidad` (texto, opcionales) con el check `cob_afiliados_ente_entidad_check`: solo los 8 pares, los dos vacíos, o entidad OSMITA sin ente ("Ente sin completar": la lista no dice de qué ente es OSMITA). La misma lista está en `private.cob_ente_entidad_valido` (para las RPC) y en `src/lib/coberturas/ente-entidad.ts` (pantallas e importadores, **única fuente en el código**); las pruebas comparan las tres.
- **Datos:** OSFOT y OSCEP pasan a Pensando; OSYC, a Bienestar; EMINENTE, a Pensando / Eminente; OSMITA queda con la entidad y el ente sin completar; sin obra social, los dos vacíos. Cualquier otra (UP, PARTICULAR, ...): los dos vacíos y el nombre anterior anotado en notas ("Obra social en el padrón: UP"), salvo que ya figure o que las notas pasen de 1000 caracteres.
- **La obra social anterior no se borra:** `cob_afiliados.obra_social_id` y el catálogo `cob_obras_sociales` quedan como **dato histórico**. Las pantallas no los leen ni los editan (el catálogo ya no se muestra en el Vademécum y se sacó la acción `guardarObraSocial`; la RPC `cob_guardar_obra_social` sigue en la base).
- **`cob_guardar_afiliado`:** acepta `ente` y `entidad`: los dos o ninguno (códigos `ente_invalido`, `entidad_invalida`, `ente_entidad_incompleto`, `entidad_no_corresponde`). Si una clave no viene, en la edición se conserva lo que había. El único incompleto que acepta es el que ya venía así (entidad OSMITA sin ente). Si `obra_social_id` no viene, en la edición **ya no se borra** (antes quedaba en null); si viene, se guarda como siempre (compatibilidad).
- **Importadores** (`cob_importar_padron` y `cob_importar_pedidos`): la Server Action suma `ente` y `entidad` a cada afiliado del lote (`src/lib/coberturas/importar/con-ente-entidad.ts`) a partir de la obra social que ya sacó la planilla, con las mismas reglas. La base los escribe **solo al crear el afiliado o si tenía los dos vacíos** (`private.cob_completar_ente_entidad`); nunca pisa lo cargado y OSMITA sin ente no se completa sola. El lote del navegador no cambia de forma (siguen las 15 claves y `obra_social`).
- **Lecturas:** `cob_bandeja_pedidos` (filas), `cob_formularios_bandeja` y `cob_formulario_detalle` **suman** las claves `ente` y `entidad` y conservan `obra_social`.
- **Pantallas:** alta y edición con dos listas (la de Entidad se habilita al elegir Ente y solo muestra las suyas; al cambiar el ente se limpia la que no corresponde; con Eminente queda Pensando); padrón con la columna "Ente / Entidad" ("Pensando · OSFOT", "Sin ente · OSMITA"), filtros por ente y por entidad y el botón "Ente sin completar (N)"; ficha, vencimientos, pedido nuevo, detalle y bandeja de pedidos, bandeja y detalle del médico y los dos Excel dicen ente y entidad. No quedan textos "Obra social" en el módulo salvo al leer la planilla.
- **Compatibilidad con pruebas viejas:** `FilaPadron` y `FiltrosPadron` conservan `obraSocialId`/`obraSocial` (vacíos, ya sin uso en pantalla) porque `pruebas/coberturas/prueba.ts` los usa.
- **Pruebas:** 91 nuevas en `pruebas/permisos/probar.mjs` (total 2091: migración de datos de cada caso sobre una base con datos viejos, el check contra los 45 cruces, RPC, importadores, lecturas y accesos) y 95 en `pruebas/coberturas/ente-entidad.prueba.ts`.
- **Local:** la migración se aplicó a la base local (con datos reales) con `supabase migration up`, después de ensayarla en PGlite. Sin publicar.

## Control de la droga del pedido contra el formulario autorizado (migraciones `20261217120000_coberturas_control_droga` y `20261217140000_coberturas_control_droga_revisar`, 17/12/2026, en local)

Al cargar un pedido, cada droga se compara con los medicamentos del **último formulario autorizado** del afiliado. Avisa y deja seguir; queda guardado en el ítem. El pedido no le llega al médico: es un control para el área.

- **Estados por ítem** (`cob_pedido_items.control_estado`): `autorizada` (solo si *todo* lo escrito se explica y coincide), `otra_presentacion` (mismo genérico, otra concentración: se muestra cuál se autorizó; es solo un aviso), `a_revisar` (*"Revisalo: puede no ser lo mismo que autorizó el médico"*, mostrando lo autorizado; o *"La droga elegida y lo escrito no coinciden"* cuando `control_motivo = 'droga_y_texto'`), `vencido` (figura, pero el formulario venció: se dice cuándo), `no_esta`, `sin_formulario` y `formulario_anterior` (sin autorizado en el circuito, pero con uno anterior —solo fecha— y vigente: no se sabe qué droga cubre). Sin estado (null): importados y pedidos de antes; no se muestra nada. Además `control_en_pendiente`: la droga está en un formulario que espera al médico. Guarda también `control_solicitud_id`, `control_medicamento_id` y `control_motivo` (`'droga_y_texto'` o null).
- **"Sin autorizar"** = `a_revisar`, `vencido`, `no_esta`, `sin_formulario`, `formulario_anterior` (ante la duda no se dice "autorizada"). La otra presentación no cuenta.
- **Último formulario autorizado:** la última solicitud en estado `autorizado` (decidida última); vigente según `cob_estado_cronicidad` (vigente o por vencer, mismos bordes). Un afiliado "sin dato" (el Excel decía SI, sin fecha) cuenta como sin formulario.
- **Coincidencia** (`private.cob_control_comparar`, solo en la base — principio: *nunca decir "autorizada" si sobra algo que no se entiende*):
  - Genérico completo sin tildes ni mayúsculas, separando dosis pegadas (`Metformina850` / `Metformina-850`) e ignorando solo una **lista cerrada de sales y conectores** (`clorhidrato`, `hcl`, `potásico/a`, `sódico/a`, `cálcico/a`, `maleato`, `besilato`, `sulfato`, `de`, etc.). `"Insulina"` nunca es `"Insulina glargina"` (en ningún sentido) y una droga sola nunca es una combinación (`no_esta`).
  - **Unidades equivalentes y números sueltos:** `1 g = 1000 mg`, `0,1 mg = 100 mcg`, `µg`/`mcgs`/`mgr`/`u/ml`/`U100`/`U300`, `.5 = 0,5`, `12.50 = 12,5`. Un número suelto tras el nombre (`Atorvastatina 40` contra `20 mg`) se toma como concentración (`otra_presentacion` si difiere). La cantidad por caja (`x 30 comp`, `x 3 ml`) y la posología conocida (`cada 12 hs`, `por 3 meses`) no confunden.
  - **Paréntesis:** solo se aceptan sin dudar si contienen presentación/concentración conocida o figuran en el formulario; si no (`Metformina (Glucophage)`, `Insulina (glargina)` contra `Insulina`, `Glucophage (metformina) 850`), dan `a_revisar`.
  - **Dos drogas en un renglón, texto sobrante o contradicción de forma/vía/talle:** `Enalapril 10 mg, Amlodipina 10 mg`, `Metformina 850 NO AUTORIZAR`, `Insulina glargina Lantus`, jarabe vs comprimidos, vial vs lapicera, SC vs IV o talle distinto en pañales → `a_revisar` (o `no_esta` si ninguna coincide).
  - **Vademécum + descripción escrita:** se controlan ambos; `autorizada` solo si coinciden con el mismo medicamento y sin contradicción; si no, `a_revisar` con `motivo = 'droga_y_texto'`.
- **Una sola fuente de verdad:** `private.cob_control_items(afiliado, ítems, hoy)` la usan `cob_crear_pedido` (guarda estado y motivo; devuelve además `items_sin_autorizar`) y la lectura `cob_controlar_medicacion(p_afiliado_id, p_items)` (solo `gestiona_coberturas`) que usa la pantalla. No hay otra implementación en TypeScript que pueda divergir. La tabla compartida `pruebas/coberturas/control-droga-casos.json` (**228 pares**) la recorren la prueba de la base (con chequeo de propiedad: 0 falsas autorizadas) y la de TypeScript.
- **Pedido nuevo:** estado y explicación al lado de cada ítem, actualizados al escribir (espera de 0,5 s, manteniendo el último estado atenuado para evitar parpadeo), con los botones de medicación sugerida y con la receta leída con IA; lectores de pantalla anuncian solo el resumen arriba del botón de crear ("2 de 3 medicamentos no están autorizados. Podés crear el pedido igual."); si no queda nada para controlar, el aviso de error se limpia. Nunca bloquea.
- **Detalle del pedido:** el estado guardado de cada ítem, como quedó al crearlo; si no era "autorizada" y hoy figura en un formulario vigente, aparece aparte "Hoy está autorizada" (se consulta al abrir; lo guardado no cambia).
- **Bandeja:** marca "Medicación sin autorizar (N)" en la columna Medicación, filtro "Con medicación sin autorizar" (con los filtros ocultos del celular) y, en el Excel, la columna "Medicación sin autorizar" ("2 de 3 sin autorizar", "Todo autorizado" o vacía si no hay control guardado). `cob_bandeja_pedidos` ganó un parámetro (`p_sin_autorizar`); la firma de 7 quedó como envoltorio sin filtro para no romper lo que ya la llama.
- **Pruebas:** 2459 OK en `pruebas/permisos/probar.mjs` (incluyendo los 228 pares y propiedad 0 falsas autorizadas) y 79 en `pruebas/coberturas/control-droga.prueba.ts`.
- **Local:** ambas migraciones se aplicaron a la base local con `supabase migration up`, después de ensayarlas en PGlite. Sin publicar (arreglos de `20261217140000` pendientes de revisión Claude).

## Control de dosis y cobertura en días por receta (migración `20261217160000_coberturas_control_dosis`, 17/12/2026, en local)

Pedido de Azul (16/12): que el formulario del médico cargue en números la dosis diaria y el contenido por envase (comprimidos, `ml` para jarabes, `UI` o `ml × UI/ml` para insulinas, `mg`/`mcg` o `unidades`, o la marca *A demanda*), y que al cargar una receta en *Nuevo pedido* el portal calcule cuántos días cubre y avise si todavía tiene stock de una entrega anterior o si supera 1 mes.

- **Reglas confirmadas por el usuario (16/12):**
  1. **Siempre avisa, nunca bloquea** (deja crear el pedido igual y guarda el resultado en el ítem).
  2. **Formularios nuevos:** dosis diaria numérica + contenido por envase obligatorios, salvo tildar *A demanda / sin dosis fija*. Los formularios anteriores quedan con esos campos en `NULL` (sin inventar).
  3. **Margen de renovación anticipada: 10 días.** Si de la última dispensa de la misma droga quedan **más de 10 días** de cobertura (`fecha_dispensa + cobertura_dias - hoy > 10`), avisa **`pedido_anticipado`**. Con 10 días o menos habilita renovación (`ok`).
  4. **Tope mensual de la receta: 35 días.** Si pide **1 solo envase** indiviso de tamaño menor o igual al autorizado en el formulario (ej. un frasco de jarabe de 120 ml que a 2 ml/día rinde 60 días) y no hay stock previo, figura **`ok`** y registra los 60 días para controlar la próxima entrega. Si pide más envases o un envase mayor superando 35 días, avisa **`exceso_receta`**.
  5. **Fecha base:** última **dispensa** (`fecha_dispensa`) de la misma droga (por `control_medicamento_id` o clave de droga, para no perder la cuenta al renovar el formulario). Si además hay un pedido **en curso** (sin dispensar ni anular), avisa aparte (*"Ya tiene un pedido en curso (#N del DD/MM)"*).
- **Base (`20261217160000_coberturas_control_dosis.sql`):**
  - Columnas opcionales en `cob_formularios_medicamentos` (`a_demanda`, `dosis_cantidad`, `dosis_unidad`, `envase_cantidad`, `envase_unidad`, `concentracion_valor`, `concentracion_unidad`) y en `cob_pedido_items` (`envase_*`, `concentracion_*`, `cobertura_dias`, `cobertura_estado`, `cobertura_pedido_anterior_id`, `cobertura_hasta_anterior`) con checks de coherencia.
  - Una sola fuente de verdad en SQL: `private.cob_conc_a_mg`, `private.cob_dosis_total_en_unidad` y `private.cob_calcular_cobertura`, llamadas desde `private.cob_control_items` (`cob_controlar_medicacion` y `cob_crear_pedido`).
  - `cob_enviar_formulario` valida los campos nuevos (códigos `dosis_valor_invalido`, `dosis_unidad_invalida`, `envase_valor_invalido`, `envase_unidad_invalida`, `concentracion_invalida`, sin solaparse con los existentes) y `cob_formulario_detalle` los devuelve al médico.
- **Pantallas:**
  - Carga del formulario (`CamposMedicamento`): campos numéricos + casilla *A demanda* + vista previa en vivo (*"1 envase de 120 ml a 2 ml/día rinde 60 días (≈ 2 meses)"*). El rendimiento también se muestra en la ficha (`ListaMedicamentos`, `MedicacionAutorizada`) y al médico (`MedicamentosComparados`).
  - Pedido nuevo (`FormNuevoPedido` / `EditorItemsPedido`): los botones de medicación autorizada precargan el envase del formulario; si Gabi escribe a mano, el botón *"Traer del formulario (…)"* lo copia en un clic. La etiqueta de cada ítem muestra la cobertura calculada, stock restante y pedido en curso sin parpadeo, y el detalle del pedido (`ResumenPedido`) muestra lo guardado.
- **Pruebas:** `2491 pruebas OK, 0 fallas` en `pruebas/permisos/probar.mjs` (32 nuevas) y `28 pruebas OK, 0 fallas` en `pruebas/coberturas/dosis.prueba.ts` (15 suites puras en verde). Aplicada en local con `migration up` (pendiente de revisión Claude).

## Ajustes del control de droga y de dosis (migración `20261219120000_coberturas_control_droga_ajustes`, 19/12/2026, en local)

El control sigue avisando y nunca bloquea, pero ya no dice "Autorizada" si hay algo escrito que el formulario no respalda (callar no es contradecir: si el ítem no dice la concentración o la forma, todo sigue igual). Reglas nuevas, todas hacia `a_revisar`: (1) **modificadores** (prolongada, entérica, sublingual, efervescente, masticable, dispersable; todas las siglas de liberación prolongada son la misma familia y XL solo cuenta con concentración y sin "talle"); (2) **forma y vía**: inyectable (compatible con vial, ampolla, jeringa, lapicera, cartucho), frasco solo (compatible con jarabe, gotas, vial; se ignora si el texto ya dice otra forma), nasal, tópico, solución y emulsión; una forma o vía no sólida oral escrita en el ítem con el formulario callado va a revisar, y una vía inyectable contradice una forma oral; (3) **sales** (HCl = clorhidrato, masculino = femenino, sin hidratos): si ninguno de los dos conjuntos contiene al otro; (4) **concentración** escrita en el ítem sin ninguna en el formulario (`cob_control_buscar` suma la de los campos estructurados, `UI/ml` incluida, solo para comparar: la pantalla recibe la presentación original). Las abreviaturas con punto ("lib. prol.", "iny.", "f.a.", "fco.", "subling.", "comp. rec.") se normalizan en `cob_control_preparar`.

Además: el **pedido en curso** se avisa por ítem también en a_revisar, no_esta, vencido, sin_formulario y formulario_anterior (clave nueva `en_curso`; `cobertura.en_curso` se mantiene; el front anterior ignora la clave) y la pantalla lo muestra una sola vez; una **otra presentación** sin los mg (o UI/ml) de las dos partes y con la dosis en comprimidos/ml/unidades da `sin_datos_dosis` (sin días ni exceso) con la explicación "La presentación no es la misma que la autorizada…" (`cob_calcular_cobertura` suma `p_otra_presentacion`; se borró la firma anterior); el estado ok dice **"Cubre N días"** y, sin entrega anterior, "Sin entregas previas registradas."; los días se **topan en numeric antes de pasar a entero** (cantidad 10000, envase 100000, dosis 0,001 ya no da error); el campo del pedido nuevo se llama **"Cantidad de envases"**. Se arregló de paso un error de `cob_control_items` (20261217160000): un ítem sin medicamento antes de uno con medicamento daba `record "v_med_extra" is not assigned yet`.

- **Pruebas:** la tabla compartida pasó de 228 a 313 pares (5 que daban "autorizada" pasan a `a_revisar`: escritura-7, parecidos-44, sales_posologia-170, insulinas_bio-205, formas-191; 85 nuevos, incluidos los falsos avisos); `2628 pruebas OK, 0 fallas` en `pruebas/permisos/probar.mjs` y `53 pruebas OK, 0 fallas` en `pruebas/coberturas/dosis.prueba.ts`.
- **Revisión (19/12, misma migración, todavía sin publicar):** un volumen solo (ml, cc, litros) no cuenta como concentración (la regla 4 solo avisa con mg, mcg, g, UI, % o un número suelto; los volúmenes se siguen comparando igual si los dos lados dicen algo); "frasco" solo ya no es compatible con comprimido ni cápsula; un ítem a_revisar busca su pedido en curso por lo escrito (descripción y, si no, la droga del vademécum), no por el medicamento del formulario; "extendida" y "sostenida" también son liberación prolongada; el archivo se puede volver a ejecutar (`drop function if exists` de la firma vieja). Se suman pruebas de `cob_crear_pedido` con varios ítems sin formulario y con formulario anterior.

## Acuerdo con el médico (migración `20270101120000_coberturas_acuerdo_medico`)

El área cotiza siempre, pero a veces acuerda con el médico un medicamento más barato. En "Adjudicación" se elige *Con una cotización* o *Acuerdo con el médico*; el segundo registra el importe y el detalle del acuerdo **sin droguería ni cotización** (`cob_pedidos.acuerdo_medico`, RPC `cob_acordar_con_medico`).

- Exige al menos una cotización cargada (también sirve un "no cotiza") y el pedido en `en_cotizacion` o `en_autorizacion`. No se puede deshacer; después sigue el circuito normal.
- La bandeja, el buscador y el Excel muestran "Acuerdo con el médico" como droguería. El detalle no sale a la bandeja: es texto libre y puede tener datos de un confidencial.
- El ahorro contra el precio guía se calcula con el importe acordado.
- Aplicada y recorrida en `portal-pruebas` el 29/12 (pedido inventado #4, de un "no cotiza" al acuerdo y la dispensa). Aplicada en producción el mismo día, antes que el código.

## Repartir entre droguerías (migración `20270101140000_coberturas_repartir_droguerias`)

Cada droguería pasa el precio de cada medicamento y el área puede comprarle uno a una y otro a otra, **en el mismo pedido**: un número, un estado y una dispensa. En "Adjudicación" hay un tercer camino, *Repartir entre droguerías* (`cob_pedidos.adjudicacion_repartida`; cotización e importe en cada ítem; RPC `cob_repartir_adjudicacion`).

- Necesita dos o más medicamentos, el precio de cada uno en las cotizaciones ("Precio de cada medicamento", por la cantidad total pedida) y al menos dos droguerías. El importe lo lee la base del desglose guardado, nunca del navegador.
- Motivo obligatorio solo si algún medicamento no va a su precio más bajo. No se combina con el acuerdo con el médico ni se puede deshacer.
- La bandeja, el buscador y el Excel muestran las droguerías unidas con " + ". El ahorro contra el precio guía usa el total adjudicado.
- Aplicada y recorrida en `portal-pruebas` el 29/12 (pedido inventado #3, repartido y dispensado). Aplicada en producción el mismo día, antes que el código: sin ella el detalle del pedido no carga.
