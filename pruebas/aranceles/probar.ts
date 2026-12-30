import assert from "node:assert/strict";
import {
  formatearFechaAr,
  formatearMonedaAr,
  formatearPeriodo,
  normalizarFiltro,
  partirEnLotes,
  validarPayloadImportacion,
} from "../../src/lib/aranceles/formato.ts";

let ok = 0;
function check(cond: boolean, msg: string) {
  assert.ok(cond, msg);
  ok++;
}

check(formatearPeriodo("2026-09") === "Septiembre 2026", "formatearPeriodo YYYY-MM");
check(formatearPeriodo("2026-12-01") === "Diciembre 2026", "formatearPeriodo YYYY-MM-DD");
check(formatearPeriodo(null) === "—", "formatearPeriodo null");
check(formatearFechaAr("2026-12-28") === "28/12/2026", "formatearFechaAr");
check(formatearMonedaAr(22385.5).includes("22.385,50"), "formatearMonedaAr 22385.5");
check(formatearMonedaAr(null) === "—", "formatearMonedaAr null");
check(normalizarFiltro("Clínica Médica Á") === "clinica medica a", "normalizarFiltro sin tildes");

const lotes = partirEnLotes([1, 2, 3, 4, 5], 2);
check(lotes.length === 3 && lotes[2].length === 1, "partirEnLotes");

const invalido = validarPayloadImportacion({});
check(!invalido.ok, "validarPayloadImportacion rechaza vacío");

const valido = validarPayloadImportacion({
  metadata: { fecha_corte: "2026-12-28" },
  convenios: [
    {
      nombre: "Clínica Demo",
      region: "AMBA",
      vigencias: [
        {
          periodo: "2026-10",
          archivo_origen: "demo.xlsx",
          tipo_origen: "excel",
          items: [{ descripcion: "Consulta", importe: 20000 }],
        },
      ],
    },
  ],
});
check(valido.ok, "validarPayloadImportacion acepta JSON válido");

console.log(`${ok} pruebas de aranceles OK, 0 fallas`);
