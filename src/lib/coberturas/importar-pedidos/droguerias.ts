// Normalización de nombres de droguerías y detección de ofertas parciales /
// alternativas / no cotiza en el Excel histórico de cotizaciones.
import { acotar, celdaATexto, clave, compactar } from "../importar/texto";
import type { EstadoCotizacion, TipoOferta } from "../estados";

const MAX_NOMBRE_DROGUERIA = 80;

export const ALIAS_DROGUERIAS: readonly { nombre: string; claves: readonly string[] }[] = [
  { nombre: "C&C Medical", claves: ["C&C MEDICAL", "C & C MEDICAL", "C Y C MEDICAL", "CC MEDICAL", "C&C", "C&C MED", "C&C MED."] },
  { nombre: "GLM Group - Pampa", claves: ["GLM GROUP-PAMPA", "GLM GROUP - PAMPA", "GLM GROUP PAMPA", "GLM-PAMPA", "GLM", "PAMPA", "DROG PAMPA"] },
  { nombre: "Rosfar", claves: ["ROSFAR", "ROSAFAR"] },
  { nombre: "Droguería Líder", claves: ["LIDER", "DROG LIDER", "DROGUERIA LIDER", "FARM LIDER", "FARMACIA LIDER"] },
  {
    nombre: "Mis Validaciones",
    claves: ["MIS VALIDACIONES", "MIS VALIDCIONES", "MIS VALIDAC", "MIIS VALIDACIONES", "MIS VALIACIONES", "MIS VALIDADACIONES", "MIS VIALIDACIONES", "MIS VLIDACIONES", "MIS VALIDACION", "MV"],
  },
  // "Mediterránea" y "Mediterránea CBA" son la misma droguería (decisión de la usuaria, 15/12).
  { nombre: "Mediterránea", claves: ["MEDITERRANEA", "MEDITERR", "MEDITERRANEAA", "MEDITERRANEA CBA", "MEDITERRANEA CORDOBA"] },
  { nombre: "Cofarsur", claves: ["COFARSUR", "CORFARSUR"] },
  { nombre: "Divaro", claves: ["DIVARO", "DROG DIVARO"] },
  { nombre: "Nutrihome", claves: ["NUTRIHOME", "NUTRIHOME N.D."] },
  { nombre: "20 de Junio", claves: ["20 DE JUNIO", "DROG 20 DE JUNIO"] },
  { nombre: "Suizo Argentina", claves: ["SUIZO ARGENTINA", "SUIZO ARGENT", "SUIZO"] },
  { nombre: "Kellerhoff", claves: ["KELLERHOFF", "KELLERHORFF"] },
  { nombre: "Droguería Giménez", claves: ["DROG GIMENEZ", "DROGUERIA GIMENEZ", "GIMENEZ", "DROG GIM"] },
  { nombre: "Salud Renal", claves: ["SALUD RENAL", "DROG SALUD RENAL", "DROG. SALUD RENAL"] },
  { nombre: "BC&B Insumos", claves: ["BC&B INSUMOS", "INSUMOS BC&B"] },
  { nombre: "GSBio", claves: ["GS BIO", "GSBIO"] },
  { nombre: "L&S Pañalera", claves: ["L&S PANALERA", "PANALERA L&S"] },
  { nombre: "Bebés y Punto", claves: ["BEBES Y PUNTO", "BEBES Y PUNTO PANALERA", "BEBES Y PTO PAN", "PANALERA BEBES Y PTO"] },
  { nombre: "Farmacia del Bosque", claves: ["FCIA EL BOSQUE", "LAB FARM DEL BOSQUE", "LAB FARMACIA EL BOSQUE", "LAB. FCIA. BOSQUE"] },
  { nombre: "Farmacia Punto Estético", claves: ["FARM PUNTO EST", "FARM PUNTO ESTET", "FARM PUNTO", "FARMACIA PUNTO ESTETICO", "FARMACIA PUNTO ESTETICA", "FCIA PUNTO ESTETICO"] },
  { nombre: "Albión", claves: ["ALBION"] },
  { nombre: "M.M.", claves: ["M.M.", "MM"] },
];

const SIGLAS = new Set(["SRL", "SA", "S.A.", "EC", "CBA", "N.D.", "M.M."]);

function tituloAmigable(texto: string): string {
  return texto
    .split(" ")
    .filter(Boolean)
    .map((p) => {
      const may = p.toUpperCase();
      if (SIGLAS.has(may) || p.includes("&")) return may;
      if (p.length <= 2 && /^[A-Za-z]+$/.test(p)) return p.toLowerCase();
      return may.charAt(0) + may.slice(1).toLowerCase();
    })
    .join(" ");
}

export type DrogueriaNormalizada =
  | { tipo: "vacia" }
  | { tipo: "no_cotiza"; nota: string | null }
  | { tipo: "nota"; texto: string }
  | {
      tipo: "ok";
      nombre: string;
      estado: Extract<EstadoCotizacion, "completa" | "parcial">;
      tipoOferta: TipoOferta;
      nota: string | null;
      recortada: boolean;
    };

export function normalizarDrogueria(celda: unknown): DrogueriaNormalizada {
  const crudo = compactar(celdaATexto(celda));
  if (crudo === "" || /^[-–—]+$/.test(crudo)) return { tipo: "vacia" };

  const c = clave(crudo);
  if (/^(NO\s*COTIZ\w*|S\/?C|SIN\s*STOCK|NO\s*TRABAJA|NO\s*DISPONE)$/.test(c)) {
    return { tipo: "no_cotiza", nota: crudo };
  }
  if (/^(CERRADO\s+SIN\s+COMPRA|NO\s+SE\s+REALIZA\s+LA\s+COMPRA|REINTEGRO\s+AFILIADO|VALOR\s*\+\s*IVA)$/.test(c)) {
    return { tipo: "nota", texto: crudo };
  }

  let estado: Extract<EstadoCotizacion, "completa" | "parcial"> = "completa";
  let tipoOferta: TipoOferta = "marca";
  let limpio = crudo;

  if (/\(\s*(PARCIAL|SOLO\s*INS|SIN\s*MED)\s*\)|\bPARCIAL\b/i.test(limpio)) {
    estado = "parcial";
    limpio = compactar(limpio.replace(/\(\s*(PARCIAL|SOLO\s*INS|SIN\s*MED)\s*\)|[-–]?\s*\bPARCIAL\b/gi, ""));
  }
  if (/\(\s*(ALT|ALTERN|ALTERNATIVO|MED\s*ALTER)\s*\)|\bOP\s*2\b/i.test(limpio)) {
    tipoOferta = "alternativo";
    limpio = compactar(limpio.replace(/\(\s*(ALT|ALTERN|ALTERNATIVO|MED\s*ALTER)\s*\)|\bOP\s*2\b/gi, ""));
  }
  // Marcadores numéricos de repetición o asterisco al final: "C&C Medical (2)", "C&C Medical (x6)", "Rosfar (*)"
  limpio = compactar(limpio.replace(/\(\s*(?:\*|\d+|CT\s*\d+|X\s*\d+)\s*\)/gi, ""));

  const claveLimpia = clave(limpio);
  const alias = ALIAS_DROGUERIAS.find((a) => a.claves.includes(claveLimpia));
  const nombreBase = alias ? alias.nombre : tituloAmigable(limpio);

  const recorte = acotar(nombreBase, MAX_NOMBRE_DROGUERIA);
  if (recorte.texto.replace(/[^A-Za-zÁÉÍÓÚÑ0-9]/g, "").length < 2) {
    return { tipo: "no_cotiza", nota: crudo };
  }

  const nota = recorte.recortado || limpio !== crudo ? `Presupuesto original: ${crudo}` : null;
  return { tipo: "ok", nombre: recorte.texto, estado, tipoOferta, nota, recortada: recorte.recortado };
}
