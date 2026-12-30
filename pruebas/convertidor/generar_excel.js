// Arma Excels INVENTADOS (ningún dato real) con casos normales y casos borde.
const XLSX = require('xlsx');
let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)];
const nombres = ['PEREZ JUAN', 'Gómez María José', 'NUÑEZ CARLOS', 'Ibáñez Lucía', 'Müller Ana', 'ÑANDÚ PRUEBA', 'Dr. O’Brien', '', 'Apellido Muy Largo De Prueba Con Más De Cincuenta Letras Para Recortar'];
const fechas = () => pick([46000 + Math.floor(rnd() * 400), 46000.75, '15/10/2026', '2026-10-05', '20261103', '5/9/2026', '', 'sin fecha', '2026-10-05T10:00:00', new Date(Date.UTC(2026, 9, 7))]);
const nums = () => pick([1234.56, '61732,58', '1.234,56', '1,234.56', 0, '', 'abc', 999999.99, 1000000, -50, 12345678.9]);
function fila(i) {
  return {
    AfiliadoDocumento: pick([String(20000000 + i), 30111222 + i, '30.111.222', '', '123456789012']),
    AfiliadoNumero: pick(['', String(500000 + i), '00123-45']),
    Integrante: pick(['', '1', '02', 3, '123']),
    FechaVentaDespacho: fechas(),
    FechaPrescripcion: fechas(),
    DespachoId: pick([100000 + i, String(7000 + (i % 20)), '', '12345678901']),
    MedicoMatricula: pick(['21394/3', 12345, 'MN 4567', '', '12345678']),
    MedicoApellidoNombre: pick(nombres),
    PVP_Total: nums(),
    Registro: pick([12345, '0054321', '', 'ALF-778', '123456789012']),
    ImportePVP_Unitario: nums(),
    PorcentajeObraSocial: pick([40, '50', '', 100, 150, '70,5']),
    Envases: pick([1, 2, '3', '', 0, 120]),
    FarmaciaId: pick([1234, '00987', '', 123456, 'F-55']),
  };
}
function libro(nFilas, conBase, extraHeaders) {
  const filas = Array.from({ length: nFilas }, (_, i) => fila(i));
  const wb = XLSX.utils.book_new();
  if (conBase) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ x: 1 }]), 'Portada');
  let ws = XLSX.utils.json_to_sheet(filas, { cellDates: false });
  if (extraHeaders) {
    // encabezados con espacios alrededor, como a veces viene el original
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    aoa[0] = aoa[0].map(h => ` ${h} `);
    ws = XLSX.utils.aoa_to_sheet(aoa);
  }
  XLSX.utils.book_append_sheet(wb, ws, conBase ? 'Base' : 'Hoja1');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}
module.exports = { libro };
