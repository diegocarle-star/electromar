# Pruebas de Coberturas especiales

Prueban, sin base de datos ni internet, las funciones puras de `src/lib/coberturas/`.
**Todos los datos son inventados** (nombres, DNI y CUIL de mentira): acá nunca van datos
reales de afiliados.

- el estado del formulario de cronicidad (espejo de `cob_estado_cronicidad` de la base):
  vence a los 6 meses; con 31 días o más, "vigente"; con 30 o menos, "por vencer"; el día
  del vencimiento todavía es "por vencer" y el siguiente, "vencido"; sin fecha, "sin dato"
  (el Excel decía "SI") o "sin formulario";
- sumar meses como Postgres: 31/08 + 6 meses = 28/02 (o 29/02 en año bisiesto), 31/12 =
  30/06; los días restantes y el color del semáforo;
- DNI (7 u 8 dígitos, sin 0 adelante) y CUIL (dígito verificador, el caso del prefijo 23,
  y que corresponda al DNI);
- la validación del formulario del afiliado (los mismos límites y códigos que la base) y
  de la fecha del formulario y la medicación;
- el nombre visible (un confidencial muestra el código, nunca el nombre) y los formatos de
  DNI, CUIL y fecha;
- el formulario vigente (fecha más alta; a igual fecha, el mayor id) y el aviso de fecha
  anterior a la vigente; las filas del padrón (un confidencial nunca lleva su nombre real),
  los filtros y el buscador (DNI con puntos, nombre sin tildes, código), los contadores por
  estado, la bandeja de vencimientos (solo afiliados activos, el más vencido primero), el
  texto de "cuánto falta", las filas del Excel y los números de los formularios;
- el importador del padrón (`src/lib/coberturas/importar/`, con filas inventadas que imitan cada rareza del Excel real): DNI (con puntos, número, CUIL de 11 dígitos), obra social y plan, formulario ("SI actual 08/26", futura, ilegible), código confidencial de HIV (estricto: 5 letras, no un nombre), fecha dudosa, columnas exactas, validación y partición de lotes por bytes, unión entre hojas por DNI, 70/40, auditoría, recupero SUR, medicación larga, notas, resumen y lotes;
- que haya un texto para cada código de error de la base y que ningún código esté
  contenido en otro;
- el aviso push diario de Coberturas especiales (`supabase/functions/_shared/aviso-coberturas.ts`):
  día de Argentina (UTC-3, bisiestos), armado del mensaje sin datos de salud (0 no manda,
  singular/plural, destino `/coberturas/vencimientos`), vencimiento de suscripción (404/410)
  y comparación en tiempo constante del secreto del cron (`aviso-diario.prueba.ts`);
- los pedidos, cotizaciones, compulsa, recupero SUR y KPIs de la etapa 2 (`estados.ts`,
  `compulsa.ts`, `sur.ts`, `kpis.ts`, `pedidos-textos.ts`, `pedidos-validar.ts` y
  `pedidos-vista.ts`, en `pedidos.prueba.ts`): máquina de estados, solo lectura en
  importados cerrados, mejor oferta completa respetando `exige_marca`, motivo obligatorio,
  montos SUR desde el desglose, alerta de dispensa dentro de 30 días, validaciones, códigos
  de error sin solapamientos, formato de moneda y fechas-hora AR, filtros de bandeja (sin
  exponer DNI de confidenciales), contadores por estado y filas de exportación a Excel;
- el acuerdo con el médico (`validarAcuerdoMedico` y `ahorroDelAcuerdo`, en `pedidos.prueba.ts`): importe y
  detalle obligatorios, solo las claves que acepta la RPC y la diferencia contra la mejor cotización;
- repartir entre droguerías (`validarReparto` en `pedidos.prueba.ts`; `reparto.ts` en `reparto.prueba.ts`):
  ofertas con precio por medicamento y la más barata, cuándo se puede repartir, total en centavos, falta
  elegir, una sola droguería, cuándo pide motivo y el aviso de que los precios no suman el total;
- el importador histórico de pedidos (`src/lib/coberturas/importar-pedidos/`, en
  `importar-pedidos.prueba.ts`): seriales de Excel y rechazo de fechas corruptas o futuras,
  normalización de CUIT/DNI y montos decimales, consolidación de droguerías y notas, armado
  de las 6 hojas de cotizaciones, confidenciales HIV, dedupe de ofertas, hash `importacion_clave`,
  validación de lote y resolución de códigos de error;
- las reglas de corrección del importador de pedidos para el corte definitivo de la planilla
  (`importar-pedidos-reglas.prueba.ts`): fecha de compra corrida en AUTORIZ DISPENSA y su estado,
  facturación vs. entrega por contenido, lugar de entrega, "informado" sin la frase de adjudicación,
  ganadora real según la frase (más barata, sin importe, varias o negada), cotizaciones 4.ª, 5.ª… en
  texto, fecha de dispensa coherente (año de la compra), posible duplicado, Albion/Albión, que ninguna
  celda con texto se pierda (también la medicación demasiado corta), importes del texto con algo pegado, el "1" suelto de RICHARDET y los textos de los avisos nuevos; y, desde el 15/12, la fecha de dispensa tomada del "ENTREGADO" al afiliado, el estado dispensado por un ENTREGADO cumplido, Mediterránea = Mediterránea CBA, el importe tras un guion, el aviso `fecha_incoherente` y que un texto de 5000 caracteres no trabe el reconocimiento;
- la reinterpretación del Excel de pedidos (`importar-pedidos-items.prueba.ts`): porcentaje de
  auditoría, `cantidad_texto`, comentarios de celda, varios medicamentos, columnas corridas, estado,
  PRESUPUESTO 1 sin importe, compra no realizada, validación del lote y lectura de la hoja
  (porcentajes, combinadas y comentarios);
- los adjuntos privados de pedidos (`adjuntos.ts`, en `adjuntos.prueba.ts`): rutas del
  bucket `coberturas`, coincidencia de firma de bytes vs MIME, cruce `cotizacionId`, límites y
  códigos sin solapamiento.
- la autorización médica de formularios (`src/lib/coberturas/formularios/`, en `formularios.prueba.ts`):
  un texto para cada código, límites iguales a los de la base, cambio de dosis sin valor por defecto,
  ruta y archivos propios, decisión con motivo obligatorio para rechazar, y la comparación con la
  medicación anterior (misma droga con los mismos casos que la base, suspendidos y aviso si el SI/NO
  de cambio de dosis no coincide), y que la lectura de recetas con IA reconozca la medicación autorizada;
  y, desde el 15/12, la bandeja del médico (vista, página y direcciones sin datos, lectura de las RPC,
  textos de la decisión), el aviso push sin datos de salud, los rechazados que esperan corrección, el
  medicamento repetido (`validarEnvio`, `erroresDeEnvio`) y el corte del 15/12/2026 del Excel;
- el módulo puro de lectura asistida con IA (`src/lib/coberturas/ia/`, en `ia.prueba.ts`):
  construcción de prompts y esquemas Gemini sin PII ni listas de afiliados, extracción de JSON,
  emparejamiento contra catálogo real (droguerías, drogas, medicación habitual), sanitización de
  afiliados confidenciales (HIV) y errores/validaciones del cliente REST con `fetch` simulado.

- la carga del formulario de cronicidad (`src/lib/coberturas/formularios/carga-segura.ts` y `formato-archivo.ts`, en `carga-formulario.prueba.ts`): cuándo una sesión se da por vencida (un error de red no lo es), cuándo hay cambios sin enviar (lo precargado sin tocar no cuenta) y el mensaje por formato de archivo (HEIC con cómo resolverlo, antes que el de tamaño).

- la bandeja de pedidos paginada (`src/lib/coberturas/bandeja-pedidos.ts`, en `bandeja-pedidos.prueba.ts`): validación estricta de lo que manda el navegador (filtros, página, largo del texto, claves de más), argumentos de la RPC `cob_bandeja_pedidos`, lectura de su respuesta (un confidencial nunca lleva DNI, formas rotas se rechazan), resumen de ítems y que las filas alcancen para el Excel. La lógica de buscar, filtrar, ordenar, paginar, contar y los indicadores está en la base y se prueba en `pruebas/permisos/`. `filtrarPedidos` y `contarPedidosPorEstado` (`pedidos-vista.ts`) quedaron sin uso en la pantalla (la base lo hace); se conservan con sus pruebas de `pedidos.prueba.ts`.
- ente y entidad (`src/lib/coberturas/ente-entidad.ts`, `ente-entidad-textos.ts` e `importar/con-ente-entidad.ts`, en `ente-entidad.prueba.ts`): la lista cerrada (los 45 cruces), qué entidad queda al cambiar el ente, el texto "Pensando · OSFOT" / "Sin ente · OSMITA", el filtro y el conteo de "Ente sin completar", el mapeo desde la obra social de la planilla (OSFOT, OSCEP, OSYC, EMINENTE, OSMITA y el resto vacío), cómo los importadores suman ente y entidad al lote, la validación del formulario de alta y edición, la fila y los filtros del padrón, la bandeja de pedidos, las columnas de los dos Excel y los textos de error. La lista de la base se prueba en `pruebas/permisos/`.
- el control de la droga del pedido contra el formulario autorizado (`src/lib/coberturas/control-droga.ts` y `control-droga-textos.ts`, en `control-droga.prueba.ts`): la tabla compartida de 313 pares de textos `control-droga-casos.json` (la misma que recorre la prueba de la base), qué consulta se acepta, la lectura de la respuesta de la RPC (con `a_revisar` y `motivo = 'droga_y_texto'`), los cinco estados sin autorizar (la otra presentación es solo un aviso), el resumen "2 de 3 … Podés crear el pedido igual", "Hoy está autorizada", el filtro de la bandeja y la columna del Excel.
- el control de dosis y cobertura en días (`src/lib/coberturas/dosis.ts`, en `dosis.prueba.ts`): parseo decimal, conversión de unidades (`comprimidos`, `ml`, `UI`, `ml × UI/ml → UI`, `mg ↔ mcg`), rendimiento por envase para formularios, validación de formularios con dosis obligatoria o *A demanda*, consulta/respuesta de control con `cobertura`, textos de pedido anticipado / exceso / en curso y validación de envase en pedidos nuevos.
- plegar grupos en el celular (`src/lib/coberturas/plegado.ts`, en `plegado.prueba.ts`): los grupos de Vencimientos con más de 10 filas arrancan plegados solo en el celular.
- cerrar los importadores (`src/lib/coberturas/cierres.ts` y `cierres-textos.ts`, en `cierres.prueba.ts`): lectura de los cierres (una respuesta rara no cierra nada; ante la duda, cerrada), cuándo se ofrece "Cerrar la importación" (solo con datos importados y abierta) y que haya texto para cada código nuevo sin que ninguno esté contenido en otro. El rechazo del lote, el candado y el "una sola vez" están en la base y se prueban en `pruebas/permisos/`.

Cómo correrlas (en una carpeta aparte, sin instalar nada en el repo):

```
mkdir -p lib/chat lib/coberturas
cp <proyecto>/src/lib/chat/adjuntos.ts lib/chat/
cp <proyecto>/src/lib/coberturas/*.ts <proyecto>/pruebas/coberturas/*.ts <proyecto>/pruebas/coberturas/*.json lib/coberturas/
cp <proyecto>/supabase/functions/_shared/aviso-coberturas.ts lib/coberturas/
cp -r <proyecto>/src/lib/coberturas/importar <proyecto>/src/lib/coberturas/importar-pedidos <proyecto>/src/lib/coberturas/ia <proyecto>/src/lib/coberturas/formularios lib/coberturas/
cd lib/coberturas
npx tsx prueba.ts
npx tsx pedidos.prueba.ts
npx tsx reparto.prueba.ts
npx tsx importar-pedidos.prueba.ts
npx tsx importar-pedidos-reglas.prueba.ts
npx tsx importar-pedidos-items.prueba.ts
npx tsx aviso-diario.prueba.ts
npx tsx adjuntos.prueba.ts
npx tsx ia.prueba.ts
npx tsx formularios.prueba.ts
npx tsx carga-formulario.prueba.ts
npx tsx bandeja-pedidos.prueba.ts
npx tsx cierres.prueba.ts
npx tsx plegado.prueba.ts
npx tsx ente-entidad.prueba.ts
npx tsx control-droga.prueba.ts
npx tsx dosis.prueba.ts
```

Resultado esperado: `53 pruebas OK, 0 fallas` en `dosis.prueba.ts`, `79 pruebas OK, 0 fallas` en `control-droga.prueba.ts`, `316 pruebas OK, 0 fallas` en `prueba.ts`, `117 pruebas OK, 0 fallas` en `pedidos.prueba.ts`, `27 pruebas OK, 0 fallas` en `reparto.prueba.ts`, `65 pruebas OK, 0 fallas` en `importar-pedidos.prueba.ts`, `72 pruebas OK, 0 fallas` en `importar-pedidos-reglas.prueba.ts`, `60 pruebas OK, 0 fallas` en `importar-pedidos-items.prueba.ts`, `37 pruebas OK, 0 fallas` en `aviso-diario.prueba.ts`, `14 pruebas OK, 0 fallas` en `adjuntos.prueba.ts`, `28 pruebas OK, 0 fallas` en `ia.prueba.ts` `166 pruebas OK, 0 fallas` en `formularios.prueba.ts` `20 pruebas OK, 0 fallas` en `carga-formulario.prueba.ts` `63 pruebas OK, 0 fallas` en `bandeja-pedidos.prueba.ts` `49 pruebas OK, 0 fallas` en `cierres.prueba.ts` `7 pruebas OK, 0 fallas` en `plegado.prueba.ts` y `95 pruebas OK, 0 fallas` en `ente-entidad.prueba.ts`.

Los permisos (quién ve y quién escribe el padrón) se prueban aparte, en
`pruebas/permisos/` (sección "Coberturas especiales").
