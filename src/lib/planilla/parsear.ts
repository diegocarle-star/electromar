// Convierte las filas crudas de las solapas "Prestadores" y "Droguerias" en
// facturas. Es código puro (sin red) para poder probarlo con datos inventados.
//
// Cómo está armada la planilla (visto el 11/11/2026):
// - Una factura puede ocupar varias filas: una por afiliado / práctica.
// - Las columnas se buscan por su TÍTULO, no por su posición: si Diego agrega
//   o mueve columnas, esto sigue funcionando. Si falta una obligatoria, avisa.
import type { Factura, LineaFactura, TipoEmisor } from "./tipos";

/** Una celda de la planilla: texto visible + enlace (si tiene). */
export type Celda = { texto: string; link: string | null };

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

// Nombre interno -> títulos posibles en la planilla (ya normalizados al comparar).
const COLUMNAS = {
  fechaMail: ["Fecha Email"],
  prestador: ["Prestador"],
  ente: ["Ente", "Entidad"],
  cuit: ["Cuit Prestador"],
  afiliado: ["Afiliado"],
  plan: ["Plan"],
  fechaRealizacion: ["Fecha de realizacion"],
  autorizacion: ["Numero Autorización"],
  transaccion: ["Transaccion"],
  modalidad: ["Ambulatorio/ Internación"],
  tipoFactura: ["Tipo Factura"],
  nroFactura: ["Nro de Factura"],
  totalFacturado: ["Total Facturado"],
  totalPrimeraFila: ["Total (solo 1ª fila)"],
  periodoFacturado: ["Periodo facturado"],
  plazoPago: ["Plazo de pago acordado"],
  observaciones: ["Observaciones"],
  controlado: ["Controlado"],
  linkMail: ["Link al mail"],
  linkPdf: ["Link al PDF"],
  semana: ["Período"],
} as const;

type Clave = keyof typeof COLUMNAS;
const OBLIGATORIAS: Clave[] = ["fechaMail", "prestador", "cuit", "nroFactura", "totalFacturado"];

/** "$ 1.234.567,89" -> 1234567.89 ; vacío o ilegible -> null */
export function parsearImporte(texto: string): number | null {
  const limpio = texto.replace(/[^\d,.-]/g, "");
  if (!limpio || !/\d/.test(limpio)) return null;
  const n = Number(limpio.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** "11/11/2026 14:05" -> "2026-11-11T14:05" ; si no se reconoce -> null */
export function parsearFechaHora(texto: string): string | null {
  const m = texto.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  const [, d, mes, a, h = "0", min = "00"] = m;
  return `${a}-${mes.padStart(2, "0")}-${d.padStart(2, "0")}T${h.padStart(2, "0")}:${min}`;
}

/** "Sí" / "SI" / "OK" -> true ; "No" -> false ; otra cosa -> null */
export function parsearControlado(texto: string): boolean | null {
  const t = normalizar(texto);
  if (!t) return null;
  if (/^(si|ok|controlad[oa]|true|verdadero|x)/.test(t)) return true;
  if (/^(no|pendiente|false|falso)/.test(t)) return false;
  return null;
}

export type ResultadoHoja = { facturas: Factura[]; avisos: string[] };

export function parsearHoja(nombreHoja: string, emisor: TipoEmisor, filas: Celda[][]): ResultadoHoja {
  const avisos: string[] = [];
  if (filas.length === 0) return { facturas: [], avisos: [`La solapa "${nombreHoja}" está vacía.`] };

  // Ubicar cada columna por su título.
  const encabezados = filas[0].map((c) => normalizar(c.texto));
  const indice = {} as Record<Clave, number>;
  for (const clave of Object.keys(COLUMNAS) as Clave[]) {
    indice[clave] = COLUMNAS[clave].map(normalizar).map((t) => encabezados.indexOf(t)).find((i) => i >= 0) ?? -1;
  }
  const faltan = OBLIGATORIAS.filter((c) => indice[c] < 0);
  if (faltan.length > 0) {
    return {
      facturas: [],
      avisos: [
        `En la solapa "${nombreHoja}" no se encontraron las columnas: ${faltan
          .map((c) => COLUMNAS[c][0])
          .join(", ")}. ¿Cambiaron los títulos?`,
      ],
    };
  }

  const celda = (fila: Celda[], clave: Clave): Celda => {
    const i = indice[clave];
    return i >= 0 && fila[i] ? fila[i] : { texto: "", link: null };
  };
  const texto = (fila: Celda[], clave: Clave) => celda(fila, clave).texto.trim();

  const facturas: Factura[] = [];
  const porClave = new Map<string, Factura>();
  let anterior: Factura | null = null;

  filas.slice(1).forEach((fila, i) => {
    if (fila.every((c) => !c.texto.trim())) return; // fila vacía
    const nroFila = i + 2;

    const linea: LineaFactura = {
      afiliado: texto(fila, "afiliado"),
      plan: texto(fila, "plan"),
      fechaRealizacion: texto(fila, "fechaRealizacion"),
      autorizacion: texto(fila, "autorizacion"),
      transaccion: texto(fila, "transaccion"),
      modalidad: texto(fila, "modalidad"),
    };
    const tieneLinea = Object.values(linea).some(Boolean);

    const nro = texto(fila, "nroFactura");
    const cuit = texto(fila, "cuit").replace(/\D/g, "");
    const linkMail = celda(fila, "linkMail").link;
    const fechaMailTexto = texto(fila, "fechaMail");

    // ¿Esta fila sigue una factura que ya empezó?
    // 1) mismo CUIT + mismo número de factura, o
    // 2) fila sin número de factura que viene del mismo mail que la anterior.
    const clave = nro ? `${cuit}|${nro}` : null;
    let factura: Factura | undefined = clave ? porClave.get(clave) : undefined;
    if (!factura && !nro && anterior && (linkMail ? anterior.linkMail === linkMail : anterior.fechaMailTexto === fechaMailTexto)) {
      factura = anterior;
    }

    if (!factura) {
      const totalTexto = texto(fila, "totalPrimeraFila") || texto(fila, "totalFacturado");
      const controladoTexto = texto(fila, "controlado");
      factura = {
        id: `${nombreHoja}-${nroFila}`,
        emisor,
        fechaMail: parsearFechaHora(fechaMailTexto),
        fechaMailTexto,
        prestador: texto(fila, "prestador"),
        cuit,
        ente: texto(fila, "ente"),
        tipoFactura: texto(fila, "tipoFactura"),
        nroFactura: nro,
        total: parsearImporte(totalTexto),
        totalTexto,
        periodoFacturado: texto(fila, "periodoFacturado"),
        plazoPago: texto(fila, "plazoPago"),
        observaciones: texto(fila, "observaciones"),
        controlado: parsearControlado(controladoTexto),
        controladoTexto,
        linkMail: linkMail ?? null,
        linkPdf: celda(fila, "linkPdf").link ?? null,
        semana: texto(fila, "semana"),
        lineas: 0,
        detalle: [],
      };
      facturas.push(factura);
      if (clave) porClave.set(clave, factura);
    } else {
      // Completar datos que la primera fila no tenía.
      if (!factura.prestador) factura.prestador = texto(fila, "prestador");
      if (factura.total === null) {
        const t = texto(fila, "totalPrimeraFila") || texto(fila, "totalFacturado");
        factura.total = parsearImporte(t);
        factura.totalTexto = t;
      }
      if (!factura.linkPdf) factura.linkPdf = celda(fila, "linkPdf").link ?? null;
      // Si alguna fila de la factura dice "No", la factura no está controlada.
      const c = parsearControlado(texto(fila, "controlado"));
      if (c === false) factura.controlado = false;
    }

    if (tieneLinea) {
      factura.detalle!.push(linea);
      factura.lineas++;
    }
    anterior = factura;
  });

  return { facturas, avisos };
}

/** Saca los datos de afiliados antes de mandarlos al navegador. */
export function sinDatosDeSalud(f: Factura): Factura {
  const { detalle: _omitido, ...resto } = f;
  void _omitido;
  return resto;
}
