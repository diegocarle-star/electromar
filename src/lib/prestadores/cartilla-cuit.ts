// Motor determinístico de cruce de CUITs entre Cartilla (médica / farmacias)
// y Relevamiento (public.prestadores):
// 1) Si ya viene CUIT del archivo, lo conserva e intenta vincular prestadorId.
// 2) Match individual (exacto por claves alternativas; fallback similitud >= 0.86
//    exigiendo misma provincia cuando ambos la tienen).
// 3) Herencia de CUIT de la Red madre cuando existe una fila madre en Relevamiento
//    cuyo nombre/razón social nombra la red (ej. FARMANEXUS, FOCIBA, ACLINOR,
//    KOOLDENT, MATERNOS, CIRCULO MEDICO ZONA SUR). Nunca toma el CUIT de un
//    efector suelto cualquiera.

import {
  clavesAlternativasNombre,
  normalizarClaveNombre,
  normalizarTexto,
} from "./normalizar";
import type {
  ItemSinCuit,
  Prestador,
  ResumenCruceCuit,
  SedeCartillaBase,
} from "./tipos";

const UMBRAL_SIMILITUD = 0.86;
const LARGO_MINIMO_SIMILITUD = 7;

function distanciaLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const costo = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + costo);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function similitud(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - distanciaLevenshtein(a, b) / maxLen;
}

function esRedDirectaOVacia(red: string | null): boolean {
  if (!red) return true;
  const n = normalizarTexto(red);
  return !n || n === "directa" || n === "directo" || n === "sin red" || n === "no";
}

function contieneFraseCompleta(texto: string, frase: string): boolean {
  if (!texto || !frase) return false;
  return ` ${texto} `.includes(` ${frase} `);
}

function elegirMejorCandidato(candidatos: Prestador[]): Prestador | null {
  if (candidatos.length === 0) return null;
  const conCuit = candidatos.filter((c) => Boolean(c.cuit && c.cuitDigitos));
  return conCuit[0] ?? candidatos[0];
}

type IndicePrestadores = {
  porCuit: Map<string, Prestador>;
  porClave: Map<string, Prestador[]>;
  entradas: { prestador: Prestador; claves: string[]; provNorm: string }[];
  conCuit: { prestador: Prestador; claves: string[] }[];
};

function construirIndice(prestadores: Prestador[]): IndicePrestadores {
  const porCuit = new Map<string, Prestador>();
  const porClave = new Map<string, Prestador[]>();
  const entradas: IndicePrestadores["entradas"] = [];
  const conCuit: IndicePrestadores["conCuit"] = [];

  for (const p of prestadores) {
    if (p.cuitDigitos && !porCuit.has(p.cuitDigitos)) {
      porCuit.set(p.cuitDigitos, p);
    }
    const setClaves = new Set<string>([
      ...clavesAlternativasNombre(p.nombre),
      ...clavesAlternativasNombre(p.razonSocial),
    ]);
    const claves = [...setClaves];
    for (const k of claves) {
      const lista = porClave.get(k);
      if (lista) lista.push(p);
      else porClave.set(k, [p]);
    }
    entradas.push({ prestador: p, claves, provNorm: normalizarTexto(p.provincia ?? "") });
    if (p.cuit && p.cuitDigitos) {
      conCuit.push({ prestador: p, claves });
    }
  }

  return { porCuit, porClave, entradas, conCuit };
}

function buscarMatchIndividual(
  sede: SedeCartillaBase,
  idx: IndicePrestadores,
): Prestador | null {
  const clavesSede = clavesAlternativasNombre(sede.razonSocial);
  if (clavesSede.length === 0) return null;

  // 1. Coincidencia exacta por alguna clave alternativa (priorizando los que tienen CUIT)
  const exactos: Prestador[] = [];
  const vistos = new Set<number>();
  for (const k of clavesSede) {
    const hits = idx.porClave.get(k);
    if (!hits) continue;
    for (const h of hits) {
      if (!vistos.has(h.id)) {
        vistos.add(h.id);
        exactos.push(h);
      }
    }
  }
  const mejorExacto = elegirMejorCandidato(exactos);
  if (mejorExacto) return mejorExacto;

  // 2. Fallback por similitud (typos menores) exigiendo provincia coincidente cuando ambos la tienen
  const provSede = normalizarTexto(sede.provincia ?? "");
  let mejorScore = 0;
  let mejorPrestador: Prestador | null = null;

  for (const ks of clavesSede) {
    if (ks.length < LARGO_MINIMO_SIMILITUD) continue;
    for (const entry of idx.entradas) {
      if (provSede && entry.provNorm && provSede !== entry.provNorm) continue;
      for (const kp of entry.claves) {
        if (kp.length < LARGO_MINIMO_SIMILITUD) continue;
        // Atajo rápido: diferencias muy grandes de largo no alcanzan 0.86
        const maxLen = Math.max(ks.length, kp.length);
        if (Math.abs(ks.length - kp.length) / maxLen > 1 - UMBRAL_SIMILITUD) continue;
        const sc = similitud(ks, kp);
        if (sc >= UMBRAL_SIMILITUD) {
          // Empate: preferir el que tiene CUIT
          const mejora =
            sc > mejorScore ||
            (sc === mejorScore &&
              Boolean(entry.prestador.cuitDigitos) &&
              !Boolean(mejorPrestador?.cuitDigitos));
          if (mejora) {
            mejorScore = sc;
            mejorPrestador = entry.prestador;
          }
        }
      }
    }
  }

  return mejorPrestador;
}

const PALABRAS_GENERICAS_RED = new Set(["DE", "DEL", "LA", "LAS", "LOS", "Y", "RED", "SALUD", "GRUPO"]);

function buscarRedMadre(
  red: string | null,
  idx: IndicePrestadores,
  cache: Map<string, Prestador | null>,
): Prestador | null {
  if (esRedDirectaOVacia(red)) return null;
  const redClave = normalizarClaveNombre(red);
  if (redClave.length < 4) return null;
  if (cache.has(redClave)) return cache.get(redClave) ?? null;

  const palabrasRed = redClave
    .split(" ")
    .filter((w) => w.length >= 3 && !PALABRAS_GENERICAS_RED.has(w));

  let mejor: Prestador | null = null;
  let mejorPuntaje = 0;

  for (const entry of idx.conCuit) {
    for (const kp of entry.claves) {
      let puntaje = 0;
      if (kp === redClave) {
        puntaje = 100;
      } else if (contieneFraseCompleta(kp, redClave)) {
        puntaje = 80;
      } else if (palabrasRed.length >= 2 && palabrasRed.every((w) => contieneFraseCompleta(kp, w))) {
        puntaje = 60;
      }
      if (puntaje > mejorPuntaje) {
        mejorPuntaje = puntaje;
        mejor = entry.prestador;
      }
    }
  }

  cache.set(redClave, mejor);
  return mejor;
}

export function completarCuitsCartilla(
  sedes: SedeCartillaBase[],
  prestadores: Prestador[],
): { sedes: SedeCartillaBase[]; resumen: ResumenCruceCuit } {
  const idx = construirIndice(prestadores);
  const cacheRed = new Map<string, Prestador | null>();

  let archivo = 0;
  let individual = 0;
  let red = 0;
  const sinCuitLista: ItemSinCuit[] = [];

  const resultado = sedes.map((s): SedeCartillaBase => {
    // 1) Si ya trae CUIT del archivo, lo conservamos y buscamos prestadorId
    if (s.cuit && s.cuitDigitos) {
      archivo++;
      const porCuit = idx.porCuit.get(s.cuitDigitos) ?? buscarMatchIndividual(s, idx);
      return {
        ...s,
        cuitOrigen: s.cuitOrigen ?? "archivo",
        prestadorId: s.prestadorId ?? porCuit?.id ?? null,
      };
    }

    // 2) Match individual contra Relevamiento
    const matchInd = buscarMatchIndividual(s, idx);
    if (matchInd?.cuit && matchInd.cuitDigitos) {
      individual++;
      return {
        ...s,
        cuit: matchInd.cuit,
        cuitDigitos: matchInd.cuitDigitos,
        cuitOrigen: "individual",
        prestadorId: matchInd.id,
      };
    }

    // 3) Herencia de CUIT de la Red madre (solo si existe una fila madre con ese nombre)
    const madre = buscarRedMadre(s.red, idx, cacheRed);
    if (madre?.cuit && madre.cuitDigitos) {
      red++;
      return {
        ...s,
        cuit: madre.cuit,
        cuitDigitos: madre.cuitDigitos,
        cuitOrigen: "red",
        prestadorId: matchInd?.id ?? madre.id,
      };
    }

    // 4) Sin CUIT encontrado
    sinCuitLista.push({
      tipo: s.tipo,
      razonSocial: s.razonSocial,
      localidad: s.localidad,
      provincia: s.provincia,
      red: s.red,
    });
    return {
      ...s,
      cuit: null,
      cuitDigitos: null,
      cuitOrigen: null,
      prestadorId: matchInd?.id ?? null,
    };
  });

  return {
    sedes: resultado,
    resumen: {
      total: resultado.length,
      archivo,
      individual,
      red,
      sinCuit: sinCuitLista.length,
      sinCuitLista,
    },
  };
}
