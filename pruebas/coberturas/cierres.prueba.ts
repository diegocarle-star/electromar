// Pruebas de cerrar los importadores (src/lib/coberturas/cierres.ts y cierres-textos.ts):
// lectura de los cierres, cuándo se ofrece "Cerrar la importación", y los textos de los
// códigos de la base. Sin base ni red. Todos los datos son inventados.
import {
  esImportacion,
  IMPORTACIONES,
  importacionAbierta,
  leerCierres,
  puedeCerrarImportacion,
  SIN_CIERRES,
} from "./cierres";
import { ERRORES_CIERRE, NOMBRE_IMPORTACION, TEXTOS_CIERRE, textoDeErrorCierre } from "./cierres-textos";
import { ERRORES_IMPORTAR_PEDIDOS, textoDeCodigoImportarPedido } from "./importar-pedidos/textos";
import { ERRORES_IMPORTACION, textoDeCodigo } from "./importar/textos";
import { ERRORES_PEDIDOS } from "./pedidos-textos";
import { ERRORES_COBERTURAS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- qué importaciones hay ---
check(IMPORTACIONES.join() === "pedidos,padron", "hay dos importaciones: pedidos y padron");
check(esImportacion("pedidos") && esImportacion("padron"), "esImportacion acepta las dos");
for (const malo of [null, undefined, "", "PEDIDOS", " pedidos", "padrón", "otra", 1, {}, ["pedidos"]]) {
  check(!esImportacion(malo), `esImportacion rechaza ${JSON.stringify(malo)}`);
}

// --- leer los cierres de la base ---
const cierrePedidos = { cual: "pedidos", cerrado_por_nombre: "Olga Operadora", cerrado_en: "2026-12-15T21:30:00+00:00" };
const cierrePadron = { cual: "padron", cerrado_por_nombre: "Karina Admin", cerrado_en: "2026-12-16T12:00:00+00:00" };
check(JSON.stringify(leerCierres([])) === JSON.stringify(SIN_CIERRES), "sin filas, las dos están abiertas");
const soloPedidos = leerCierres([cierrePedidos]);
check(soloPedidos.pedidos?.cerradoPorNombre === "Olga Operadora" && soloPedidos.pedidos.cerradoEn === "2026-12-15T21:30:00+00:00" && soloPedidos.padron === null,
  "una fila cierra solo su importación, con quién y cuándo");
const ambas = leerCierres([cierrePadron, cierrePedidos]);
check(ambas.pedidos?.cerradoPorNombre === "Olga Operadora" && ambas.padron?.cerradoPorNombre === "Karina Admin", "dos filas cierran las dos, en cualquier orden");
for (const raro of [null, undefined, "x", 3, {}, [null], [1], [{}], [{ cual: "otra" }], [{ cual: "PEDIDOS" }], [{ cerrado_por_nombre: "A" }]]) {
  check(JSON.stringify(leerCierres(raro)) === JSON.stringify(SIN_CIERRES), `una respuesta rara (${JSON.stringify(raro)}) no cierra nada`);
}
const incompleta = leerCierres([{ cual: "padron" }]);
check(incompleta.padron?.cerradoPorNombre === "Sin nombre" && incompleta.padron.cerradoEn === "" && incompleta.pedidos === null,
  "una fila de una importación conocida sin el resto igual la deja cerrada (ante la duda, cerrada)");
check(leerCierres([{ cual: "padron", cerrado_por_nombre: 5, cerrado_en: 7 }]).padron?.cerradoPorNombre === "Sin nombre", "un nombre que no es texto queda como 'Sin nombre'");

// --- cuándo se ofrece cada cosa ---
check(puedeCerrarImportacion(true, null), "con datos importados y abierta, se ofrece cerrar");
check(!puedeCerrarImportacion(false, null), "sin datos importados no se ofrece cerrar");
check(!puedeCerrarImportacion(true, soloPedidos.pedidos), "ya cerrada no se ofrece cerrar otra vez");
check(!puedeCerrarImportacion(false, soloPedidos.pedidos), "ni cerrada ni sin datos");
check(importacionAbierta(null) && !importacionAbierta(soloPedidos.pedidos), "el enlace Importar y el selector solo con la importación abierta");

// --- textos ---
const codigos = Object.keys(ERRORES_CIERRE);
check(codigos.join() === "importacion_cerrada,importacion_ya_cerrada,importacion_desconocida", "los códigos del cierre son los de la base");
check(codigos.every((c) => ERRORES_CIERRE[c].length > 10), "hay un texto para cada código del cierre");
const todas = [ERRORES_COBERTURAS, ERRORES_IMPORTACION, ERRORES_IMPORTAR_PEDIDOS, ERRORES_PEDIDOS, ERRORES_CIERRE].flatMap((m) => Object.keys(m));
check(codigos.every((a) => todas.every((b) => a === b || (!b.includes(a) && !a.includes(b)))),
  "ningún código del cierre está contenido en otro código del módulo (la búsqueda es por texto)");
check(textoDeErrorCierre("P0001: importacion_ya_cerrada") === ERRORES_CIERRE.importacion_ya_cerrada, "textoDeErrorCierre traduce el código dentro del mensaje");
check(textoDeErrorCierre("importacion_cerrada") === ERRORES_CIERRE.importacion_cerrada, "textoDeErrorCierre traduce importacion_cerrada");
check(textoDeErrorCierre("algo raro") === null && textoDeErrorCierre("") === null, "textoDeErrorCierre da null si no es un código del cierre");
check(textoDeCodigo("importacion_cerrada") === ERRORES_CIERRE.importacion_cerrada, "el importador del padrón traduce importacion_cerrada");
check(textoDeCodigoImportarPedido("importacion_cerrada") === ERRORES_CIERRE.importacion_cerrada, "el importador de pedidos traduce importacion_cerrada");
check(Object.keys(ERRORES_IMPORTAR_PEDIDOS).find((c) => "importacion_cerrada".includes(c)) === "importacion_cerrada", "el importador de pedidos no confunde importacion_cerrada con otro código");
check(Object.keys(ERRORES_IMPORTAR_PEDIDOS).find((c) => "clave_importacion_invalida".includes(c)) === "clave_importacion_invalida", "ni el de la clave con el del cierre");

const blob = JSON.stringify(TEXTOS_CIERRE.advertencia) + TEXTOS_CIERRE.cerradaTitulo.pedidos;
check(/Desde ahora los pedidos se cargan solo en el sistema/.test(blob) && /No se puede deshacer|no se puede deshacer/.test(blob), "la confirmación explica qué pasa y que no se deshace desde la app");
check(TEXTOS_CIERRE.advertencia.pedidos !== TEXTOS_CIERRE.advertencia.padron, "cada importación tiene su propia explicación");
check(TEXTOS_CIERRE.cerradaPor("Olga Operadora", "15/12/2026 18:30") === "La cerró Olga Operadora el 15/12/2026 18:30.", "el aviso dice quién y cuándo");
check(TEXTOS_CIERRE.cerradaPor("Olga Operadora", "") === "La cerró Olga Operadora.", "y sin fecha, solo quién");
check(Object.keys(NOMBRE_IMPORTACION).join() === "pedidos,padron", "hay nombre para cada importación");
check(IMPORTACIONES.every((c) => TEXTOS_CIERRE.cerradaTitulo[c] && TEXTOS_CIERRE.cerradaDetalle[c] && TEXTOS_CIERRE.enlace[c] && TEXTOS_CIERRE.advertencia[c]), "todos los textos existen para las dos importaciones");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
