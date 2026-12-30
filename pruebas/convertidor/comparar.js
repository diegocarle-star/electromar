const XLSX = require('xlsx');
const original = require('./original.js')(XLSX);
const nuevo = require('./nuevo.js');
const { libro } = require('./generar_excel.js');
let casos = 0, iguales = 0;
for (const [n, base, extra] of [[50, true, false], [500, true, true], [2000, false, false], [1, true, false]]) {
  for (const fmt of ['DD/MM/YYYY', 'YYYY-MM-DD']) {
    const data = new Uint8Array(libro(n, base, extra));
    const a = original(data, fmt);
    const lect = nuevo.leerPlanilla(XLSX, data);
    if (!lect.ok) { console.log('lectura falló', lect.error); continue; }
    const r = nuevo.convertir(XLSX, lect, fmt);
    casos++;
    if (a === r.txt) iguales++;
    else {
      const la = a.split('\n'), lb = r.txt.split('\n');
      const i = la.findIndex((l, k) => l !== lb[k]);
      console.log('DIFERENCIA', n, fmt, 'linea', i, JSON.stringify(la[i]), JSON.stringify(lb[i]));
    }
    console.log(`${n} filas, ${fmt}: ${r.resumen.lineas} líneas, ${r.resumen.descartadas} descartadas, ${r.errores} errores, ${r.avisos} avisos, bytes ${Buffer.byteLength(a)}`);
  }
}
console.log(`\nRESULTADO: ${iguales}/${casos} archivos idénticos byte a byte`);
const data = new Uint8Array(libro(500, true, true));
const r = nuevo.convertir(XLSX, nuevo.leerPlanilla(XLSX, data), 'DD/MM/YYYY');
for (const h of r.hallazgos) console.log(h.gravedad.padEnd(5), String(h.filas.length).padStart(4), h.regla);
console.log(r.resumen);
