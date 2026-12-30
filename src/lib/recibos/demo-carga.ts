import "server-only";
import type { TipoRecibo } from "./formato";

// "Datos de ejemplo" para la pantalla de carga (RECIBOS_DEMO=1). Imita lo que
// hace la base, pero guardado en la memoria del servidor: se pierde al
// reiniciar `npm run dev`. Todo es inventado: personas, archivos y fechas.
// En este modo los PDF NO se suben a ningún lado: solo se anotan nombre y tamaño.

export type DemoEmpleado = { id: string; usuario: string; nombre: string; activo: boolean };
export type DemoLote = {
  id: number;
  periodo: string;
  tipo: TipoRecibo;
  estado: "borrador" | "publicado";
  creadoEn: string;
  publicadoEn: string | null;
};
export type DemoRecibo = {
  id: string;
  loteId: number;
  perfilId: string | null;
  nombreOriginal: string;
  tamano: number;
  subidoEn: string;
  vistoEn: string | null;
};

const persona = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const recibo = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;

export const EMPLEADOS_DEMO: DemoEmpleado[] = [
  { id: persona(1), usuario: "ana", nombre: "Ana Ejemplo", activo: true },
  { id: persona(2), usuario: "beto", nombre: "Beto Prueba", activo: true },
  { id: persona(3), usuario: "carla", nombre: "Carla Demo", activo: true },
  { id: persona(4), usuario: "diego", nombre: "Diego Ficticio", activo: true },
  { id: persona(5), usuario: "elena", nombre: "Elena Inventada", activo: true },
  { id: persona(6), usuario: "fede", nombre: "Fede Dado de Baja", activo: false },
];

type Almacen = { lotes: DemoLote[]; recibos: DemoRecibo[]; proximoLote: number; proximoRecibo: number };

function inicial(): Almacen {
  return {
    lotes: [
      { id: 1, periodo: "2026-09-01", tipo: "mensual", estado: "publicado", creadoEn: "2026-10-03T12:00:00Z", publicadoEn: "2026-10-05T12:40:00Z" },
      { id: 2, periodo: "2026-10-01", tipo: "mensual", estado: "borrador", creadoEn: "2026-11-04T12:00:00Z", publicadoEn: null },
    ],
    recibos: [
      { id: recibo(1), loteId: 1, perfilId: persona(1), nombreOriginal: "ana_septiembre.pdf", tamano: 51200, subidoEn: "2026-10-03T12:05:00Z", vistoEn: "2026-10-05T18:02:00Z" },
      { id: recibo(2), loteId: 1, perfilId: persona(2), nombreOriginal: "beto_septiembre.pdf", tamano: 49800, subidoEn: "2026-10-03T12:05:00Z", vistoEn: "2026-10-06T09:15:00Z" },
      { id: recibo(3), loteId: 1, perfilId: persona(3), nombreOriginal: "carla_septiembre.pdf", tamano: 50300, subidoEn: "2026-10-03T12:05:00Z", vistoEn: null },
      { id: recibo(4), loteId: 1, perfilId: persona(4), nombreOriginal: "diego_septiembre.pdf", tamano: 50900, subidoEn: "2026-10-03T12:05:00Z", vistoEn: null },
      { id: recibo(5), loteId: 2, perfilId: persona(1), nombreOriginal: "ana_octubre.pdf", tamano: 52000, subidoEn: "2026-11-04T12:10:00Z", vistoEn: null },
      { id: recibo(6), loteId: 2, perfilId: null, nombreOriginal: "recibo escaneado 0034.pdf", tamano: 61000, subidoEn: "2026-11-04T12:10:00Z", vistoEn: null },
    ],
    proximoLote: 3,
    proximoRecibo: 100,
  };
}

// Se guarda en globalThis para que sobreviva a las recargas de código de
// `npm run dev` (si no, cada cambio de archivo lo reiniciaría).
const g = globalThis as typeof globalThis & { __recibosDemo?: Almacen };
export function almacenDemo(): Almacen {
  if (!g.__recibosDemo) g.__recibosDemo = inicial();
  return g.__recibosDemo;
}

export function nuevoIdReciboDemo(): string {
  const a = almacenDemo();
  a.proximoRecibo += 1;
  return recibo(a.proximoRecibo);
}
