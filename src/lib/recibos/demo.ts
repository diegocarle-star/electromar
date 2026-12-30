import type { MiRecibo } from "./formato";

// Datos de ejemplo para revisar las pantallas sin tocar la base (igual que
// "Facturas recibidas"). Todo es inventado: no hay recibos reales acá.
// Se activan con RECIBOS_DEMO=1 en .env.local.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const RECIBOS_DEMO: MiRecibo[] = [
  { id: id(1), periodo: "2026-10-01", tipo: "mensual", disponibleDesde: "2026-11-04T13:10:00Z", vistoEn: null },
  { id: id(2), periodo: "2026-09-01", tipo: "mensual", disponibleDesde: "2026-10-05T12:40:00Z", vistoEn: "2026-10-05T18:02:00Z" },
  { id: id(3), periodo: "2026-08-01", tipo: "mensual", disponibleDesde: "2026-09-03T12:15:00Z", vistoEn: "2026-09-04T11:30:00Z" },
  { id: id(4), periodo: "2026-07-01", tipo: "mensual", disponibleDesde: "2026-08-04T14:00:00Z", vistoEn: "2026-08-04T14:25:00Z" },
  { id: id(5), periodo: "2026-06-01", tipo: "aguinaldo", disponibleDesde: "2026-06-29T15:00:00Z", vistoEn: "2026-06-30T12:10:00Z" },
  { id: id(6), periodo: "2026-06-01", tipo: "mensual", disponibleDesde: "2026-07-03T12:00:00Z", vistoEn: "2026-07-03T16:45:00Z" },
  { id: id(7), periodo: "2025-12-01", tipo: "aguinaldo", disponibleDesde: "2025-12-18T15:00:00Z", vistoEn: "2025-12-19T10:00:00Z" },
  { id: id(8), periodo: "2025-12-01", tipo: "mensual", disponibleDesde: "2026-01-05T13:00:00Z", vistoEn: "2026-01-06T09:20:00Z" },
  { id: id(9), periodo: "2025-11-01", tipo: "mensual", disponibleDesde: "2025-12-03T13:00:00Z", vistoEn: "2025-12-03T13:40:00Z" },
];

// Arma un PDF mínimo de una página, a mano y sin librerías, con las líneas
// que recibe. Solo texto sin acentos (así cada letra ocupa un byte y las
// posiciones internas del archivo se pueden calcular contando caracteres).
export function pdfDeEjemplo(lineas: string[]): string {
  const limpia = (t: string) => t.replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, "\\$&");
  const contenido = `BT /F1 16 Tf 72 760 Td 26 TL\n${lineas.map((l) => `(${limpia(l)}) Tj T*`).join("\n")}\nET`;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const posiciones: number[] = [];
  objetos.forEach((objeto, i) => {
    posiciones.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`;
  });
  const inicioTabla = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  pdf += posiciones.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioTabla}\n%%EOF\n`;
  return pdf;
}
