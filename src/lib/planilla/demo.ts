// Datos INVENTADOS con la misma forma que la planilla real, para ver la
// pantalla mientras no esté conectado el script de la planilla. Ningún nombre,
// CUIT ni afiliado es real.
import type { Celda } from "./parsear";

const ENCABEZADOS = [
  "Fecha Email", "Prestador", "Ente", "Cuit Prestador", "Afiliado", "Plan", "Fecha de realizacion",
  "Numero Autorización", "Transaccion", "Ambulatorio/ Internación", "Tipo Factura", "Nro de Factura",
  "Total Facturado", "Periodo facturado", "Plazo de pago acordado", "Observaciones", "Controlado",
  "Link al mail", "Link al PDF", "Total (solo 1ª fila)", "Período",
];

const PRESTADORES = [
  "Clínica del Parque Ejemplo S.A.", "Sanatorio Modelo Sur S.R.L.", "Centro de Imágenes Demo S.A.",
  "Instituto Cardiológico Prueba", "Laboratorio Análisis Ficticio S.R.L.", "Kinesiología Integral Demo",
  "Hospital Privado Ejemplo S.A.", "Consultorios Norte Prueba S.A.S.",
];
const DROGUERIAS = ["Droguería Ficticia del Centro S.A.", "Distribuidora Medicamentos Demo S.R.L."];
const ENTES = ["Pensando Salud", "Pensando Salud", "Pensando Salud", "Bienestar Salud"];
const AFILIADOS = ["PÉREZ, ANA", "GÓMEZ, LUIS", "LÓPEZ, MARTA", "DÍAZ, JORGE", "RUIZ, CARLA", "SOSA, PEDRO"];

const fmt = (n: number) =>
  "$ " + n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function celdas(valores: string[], links: Record<number, string> = {}): Celda[] {
  return valores.map((v, i) => ({ texto: v, link: links[i] ?? null }));
}

/** Semillas fijas: siempre los mismos datos de ejemplo. */
function azar(semilla: number) {
  let s = semilla;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

export function solapasDemo(): Record<string, Celda[][]> {
  const r = azar(7);
  const elegir = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  const armar = (emisores: string[], cantidad: number, conDetalle: boolean, cuitBase: number) => {
    const filas: Celda[][] = [celdas(ENCABEZADOS)];
    for (let i = 0; i < cantidad; i++) {
      const dia = 3 + Math.floor((i / cantidad) * 9); // del 3 al 11 de noviembre
      const fecha = `${String(dia).padStart(2, "0")}/11/2026 ${String(8 + (i % 9)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`;
      const semana = dia <= 7 ? "03/11 a 07/11/2026" : "10/11 a 14/11/2026";
      const emisor = elegir(emisores);
      const cuit = String(cuitBase + emisores.indexOf(emisor) * 7919);
      const total = Math.round((40000 + r() * (conDetalle ? 2400000 : 6000000)) * 100) / 100;
      const nro = `${String(2 + (i % 4)).padStart(5, "0")}-${String(10000 + i * 37).padStart(8, "0")}`;
      const controlado = r() < 0.55 ? "Sí" : "No";
      const lineas = conDetalle ? 1 + Math.floor(r() * 3) : 0;
      const links = { 17: `https://mail.google.com/mail/u/0/#inbox/demo${i}`, 18: `https://drive.google.com/file/d/demo${i}/view` };
      const comun = (primera: boolean, a: string[]) =>
        celdas(
          [
            fecha, emisor, elegir(ENTES), cuit, a[0], a[1], a[2], a[3], a[4], a[5], "A", nro, fmt(total),
            conDetalle ? "10/2026" : "", primera && !conDetalle ? "30 días" : "", i % 6 === 0 ? "Falta autorización de una práctica" : "",
            controlado, "Abrir mail", "Ver PDF", primera ? fmt(total) : "", semana,
          ],
          links,
        );
      if (lineas === 0) filas.push(comun(true, ["", "", "", "", "", ""]));
      for (let l = 0; l < lineas; l++) {
        filas.push(
          comun(l === 0, [
            elegir(AFILIADOS), `P${100 + Math.floor(r() * 400)}`, `${String(1 + Math.floor(r() * 28)).padStart(2, "0")}/10/2026`,
            String(1000 + Math.floor(r() * 9000)), String(1000 + Math.floor(r() * 9000)), r() < 0.85 ? "" : "Internación",
          ]),
        );
      }
    }
    return filas;
  };

  return {
    Prestadores: armar(PRESTADORES, 46, true, 30700000001),
    Droguerias: armar(DROGUERIAS, 7, false, 30690000002),
  };
}
