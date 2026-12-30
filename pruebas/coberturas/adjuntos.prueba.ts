// Pruebas unitarias puras para adjuntos de Coberturas especiales (Etapa 3, Tarea 3.1).
// Sin base de datos ni red. Todos los datos son inventados.
import {
  BUCKET_COBERTURAS,
  BYTES_FIRMA,
  codigoErrorAdjuntoCob,
  ERRORES_ADJUNTOS_COB,
  esAdjuntoPedidoSubido,
  esIdAdjunto,
  esImagen,
  esRutaAdjuntoPedido,
  MAX_ADJUNTOS_POR_PEDIDO,
  mensajeErrorAdjuntoCob,
  NOMBRE_TIPO_ADJUNTO_COB,
  nombreDescargaSeguro,
  nombreSeguro,
  rutaAdjuntoPedido,
  TAMANO_MAXIMO,
  tamanoLegible,
  tipoPorFirma,
  TIPOS_ADJUNTO_COB,
  validarAdjunto,
} from "./adjuntos";
import { ERRORES_PEDIDOS } from "./pedidos-textos";
import { ERROR_GENERICO, ERRORES_COBERTURAS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else {
    fallas++;
    console.log("FALLA " + mensaje);
  }
};

const UUID_1 = "123e4567-e89b-42d3-a456-426614174000";
const UUID_2 = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

// --- 1. Constantes y catálogo ---
check(BUCKET_COBERTURAS === "coberturas", "BUCKET_COBERTURAS es 'coberturas'");
check(MAX_ADJUNTOS_POR_PEDIDO === 20, "MAX_ADJUNTOS_POR_PEDIDO es 20");
check(TAMANO_MAXIMO === 4 * 1024 * 1024 && BYTES_FIRMA === 12, "límites de tamaño y lectura de firma");
check(
  TIPOS_ADJUNTO_COB.length === 3 &&
    TIPOS_ADJUNTO_COB.includes("receta") &&
    TIPOS_ADJUNTO_COB.includes("cotizacion") &&
    TIPOS_ADJUNTO_COB.includes("otro") &&
    TIPOS_ADJUNTO_COB.every((t) => NOMBRE_TIPO_ADJUNTO_COB[t].length > 0),
  "todos los tipos de adjunto tienen etiqueta",
);

// --- 2. Rutas de almacenamiento en bucket coberturas ---
const rutaPdf = rutaAdjuntoPedido(42, UUID_1, "pdf");
const rutaJpg = rutaAdjuntoPedido(42, UUID_2, "jpg");
check(rutaPdf === `pedido/42/${UUID_1}.pdf`, "rutaAdjuntoPedido arma pedido/<id>/<uuid>.pdf");
check(
  esRutaAdjuntoPedido(rutaPdf) &&
    esRutaAdjuntoPedido(rutaPdf, 42) &&
    esRutaAdjuntoPedido(`pedido/42/${UUID_1}.png`, 42) &&
    esRutaAdjuntoPedido(`pedido/42/${UUID_1}.webp`, 42),
  "esRutaAdjuntoPedido acepta extensiones permitidas y pedido esperado",
);
check(
  !esRutaAdjuntoPedido(rutaPdf, 43) &&
    !esRutaAdjuntoPedido(`pedido/0/${UUID_1}.pdf`) &&
    !esRutaAdjuntoPedido(`pedido/-1/${UUID_1}.pdf`) &&
    !esRutaAdjuntoPedido(`pedido/42/../${UUID_1}.pdf`) &&
    !esRutaAdjuntoPedido(`pedido/42/${UUID_1}.svg`) &&
    !esRutaAdjuntoPedido(`pedido/42/${UUID_1}.exe`) &&
    !esRutaAdjuntoPedido(`consulta/42/${UUID_1}.pdf`) &&
    !esRutaAdjuntoPedido("") &&
    !esRutaAdjuntoPedido(null),
  "esRutaAdjuntoPedido rechaza rutas malformadas, traversal, otro pedido y extensiones prohibidas",
);

// --- 3. Payload enviado al registrar adjunto ---
check(
  esAdjuntoPedidoSubido({
    tipo: "receta",
    ruta: rutaPdf,
    nombre: "receta-medica.pdf",
    mime: "application/pdf",
    cotizacionId: null,
  }) &&
    esAdjuntoPedidoSubido({
      tipo: "cotizacion",
      ruta: rutaJpg,
      nombre: "ppto-rosfar.jpg",
      mime: "image/jpeg",
      cotizacionId: 7,
    }) &&
    esAdjuntoPedidoSubido({
      tipo: "otro",
      ruta: `pedido/42/${UUID_1}.png`,
      nombre: "nota.png",
      mime: "image/png",
      cotizacionId: null,
    }),
  "esAdjuntoPedidoSubido acepta receta, cotización (con cotizacionId) y otro",
);
check(
  !esAdjuntoPedidoSubido({
    tipo: "receta",
    ruta: rutaPdf,
    nombre: "receta.pdf",
    mime: "image/jpeg",
    cotizacionId: null,
  }) &&
    !esAdjuntoPedidoSubido({
      tipo: "receta",
      ruta: rutaPdf,
      nombre: "receta.pdf",
      mime: "application/pdf",
      cotizacionId: 7,
    }) &&
    !esAdjuntoPedidoSubido({
      tipo: "cotizacion",
      ruta: rutaJpg,
      nombre: "ppto.jpg",
      mime: "image/jpeg",
      cotizacionId: 0,
    }) &&
    !esAdjuntoPedidoSubido({
      tipo: "cotizacion",
      ruta: rutaJpg,
      nombre: "ppto.jpg",
      mime: "image/jpeg",
      cotizacionId: 1.5,
    }) &&
    !esAdjuntoPedidoSubido({
      tipo: "factura",
      ruta: rutaPdf,
      nombre: "x.pdf",
      mime: "application/pdf",
      cotizacionId: null,
    }) &&
    !esAdjuntoPedidoSubido({
      tipo: "receta",
      ruta: rutaPdf,
      nombre: "x".repeat(201),
      mime: "application/pdf",
      cotizacionId: null,
    }) &&
    !esAdjuntoPedidoSubido({
      tipo: "receta",
      ruta: rutaPdf,
      nombre: "receta.pdf",
      mime: "application/pdf",
      cotizacionId: null,
      extra: true,
    }),
  "esAdjuntoPedidoSubido rechaza MIME cruzado, cotizacionId indebido, nombre > 200 y claves extra",
);

// --- 4. Re-export de firmas de bytes y saneamiento de nombres ---
const bytesJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const bytesPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const bytesWebp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const bytesPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]);
const bytesExe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]);
const bytesSvg = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x20, 0x78, 0x6d, 0x6c, 0x6e, 0x73, 0x3d, 0x22]);

check(
  tipoPorFirma(bytesJpg) === "image/jpeg" &&
    tipoPorFirma(bytesPng) === "image/png" &&
    tipoPorFirma(bytesWebp) === "image/webp" &&
    tipoPorFirma(bytesPdf) === "application/pdf" &&
    tipoPorFirma(bytesExe) === null &&
    tipoPorFirma(bytesSvg) === null,
  "tipoPorFirma reconoce JPEG/PNG/WebP/PDF y rechaza EXE/SVG",
);
check(
  validarAdjunto(1024, bytesPdf, "application/pdf").ok &&
    !validarAdjunto(0, bytesPdf, "application/pdf").ok &&
    !validarAdjunto(TAMANO_MAXIMO + 1, bytesPdf, "application/pdf").ok &&
    !validarAdjunto(1024, bytesPng, "image/jpeg").ok &&
    !validarAdjunto(1024, bytesSvg, "image/png").ok,
  "validarAdjunto controla vacío, tope 4 MB y coincidencia MIME-firma",
);
check(
  nombreSeguro("../secretos/receta\u0000final.pdf", "pdf") === "recetafinal.pdf" &&
    nombreDescargaSeguro('Cotización "Rosfar".pdf') === "Cotizacion Rosfar.pdf" &&
    esIdAdjunto(UUID_1) &&
    !esIdAdjunto("no-uuid") &&
    esImagen("image/webp") &&
    !esImagen("application/pdf") &&
    tamanoLegible(512) === "1 KB",
  "helpers de nombre, UUID, imagen y tamaño legible",
);

// --- 5. Códigos de error propios sin colisiones ---
const clavesAdj = Object.keys(ERRORES_ADJUNTOS_COB);
const clavesOtros = [...Object.keys(ERRORES_PEDIDOS), ...Object.keys(ERRORES_COBERTURAS)];
check(
  clavesAdj.length === 6 &&
    clavesAdj.every((k) => ERRORES_ADJUNTOS_COB[k].length > 0) &&
    clavesAdj.every(
      (a) =>
        clavesAdj.every((b) => a === b || !b.includes(a)) &&
        clavesOtros.every((b) => a === b || (!b.includes(a) && !a.includes(b))),
    ),
  "ERRORES_ADJUNTOS_COB tiene 6 códigos sin colisiones por subcadena",
);
check(
  codigoErrorAdjuntoCob("new error: limite_adjuntos") === "limite_adjuntos" &&
    codigoErrorAdjuntoCob("new error: pedido_solo_lectura") === "pedido_solo_lectura" &&
    mensajeErrorAdjuntoCob("adjunto_grande") === ERRORES_ADJUNTOS_COB.adjunto_grande &&
    mensajeErrorAdjuntoCob("pedido_solo_lectura") === ERRORES_PEDIDOS.pedido_solo_lectura &&
    mensajeErrorAdjuntoCob("no_autorizado") === ERRORES_COBERTURAS.no_autorizado &&
    mensajeErrorAdjuntoCob("cualquier_cosa") === ERROR_GENERICO,
  "mensajeErrorAdjuntoCob resuelve códigos propios, pedidos, coberturas y fallback",
);

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
