// Normalizadores y emparejadores puros para salidas de IA (sin red ni base).
// Imports estrictamente relativos; respeta confidenciales (HIV) ocultando nombre/DNI.
import { ESTADOS_COTIZACION, TIPOS_OFERTA, type EstadoCotizacion, type TipoOferta } from "../estados";
import { normalizarDrogueria } from "../importar-pedidos/droguerias";
import {
  parsearCantidad,
  parsearCuilDni,
  parsearFechaExcel,
  parsearMontoExcel,
  recortarTextoLinea,
} from "../importar-pedidos/parsear";
import { acotar, clave, compactar } from "../importar/texto";
import { RECUPEROS_SUR, type RecuperoSur } from "../textos";
import { LIMITES } from "../validar";
import { TEXTOS_IA } from "./textos";
import type {
  AfiliadoParaIa,
  CatalogoDrogaIa,
  CatalogoDrogueriaIa,
  CotizacionExtraidaIa,
  DesgloseExtraidoIa,
  EntradaCotizacionIa,
  EntradaRecetaIa,
  EntradaSugerenciaSurIa,
  ItemRecetaExtraidoIa,
  MedicacionHabitualParaIa,
  ResultadoCotizacionIa,
  ResultadoRecetaIa,
  ResultadoSugerenciaSurIa,
} from "./tipos";

const MAX_OBS = 500;
const MAX_PLAZO = 80;
const MAX_LAB = 120;
const MAX_NOMBRE_DROGA = 120;
const MAX_FUNDAMENTO = 300;
const PREFIJOS_DROG = /^(?:DROGUERIA|DROG|FARMACIA|FARM)\s+/;

const STOPWORDS_CONECTORES = new Set(["DE", "LA", "EL", "EN", "CON", "PARA", "POR", "SIN", "Y", "O"]);
const STOPWORDS_DOSIS = new Set([
  "MG",
  "MCG",
  "UG",
  "ML",
  "GR",
  "G",
  "KG",
  "UI",
  "X",
  "COMP",
  "COMPRIMIDO",
  "COMPRIMIDOS",
  "CAPS",
  "CAPSULA",
  "CAPSULAS",
  "AMP",
  "AMPOLLA",
  "AMPOLLAS",
  "JGA",
  "JERINGA",
  "CAJA",
  "CAJAS",
  "ENV",
  "ENVASE",
  "FCO",
  "FRASCO",
  "SOL",
  "ORAL",
  "INYECTABLE",
]);
const STOPWORDS_GENERICOS = new Set([...STOPWORDS_CONECTORES, ...STOPWORDS_DOSIS]);

const esObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const claveFuzzy = (s: string): string => clave(s).replace(/[+.,/()_-]+/g, " ").replace(/\s+/g, " ").trim();
const claveFuzzyDosis = (s: string): string =>
  clave(s)
    .replace(/[+.,/()_-]+/g, " ")
    .replace(/(\d)([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

const tokensSignificativos = (s: string): string[] =>
  claveFuzzy(s)
    .split(" ")
    .filter((t) => t.length >= 3);

const tokensNombre = (s: string): string[] =>
  claveFuzzyDosis(s)
    .split(" ")
    .filter((t) => t.length >= 1 && !STOPWORDS_CONECTORES.has(t));

const tokensPrincipioActivo = (s: string): string[] =>
  claveFuzzyDosis(s)
    .split(" ")
    .filter((t) => t.length >= 1 && !STOPWORDS_GENERICOS.has(t));

const tieneContenidoSignificativo = (tokens: readonly string[]): boolean =>
  tokens.some((t) => t.length >= 2 && /[A-Z]/.test(t) && !STOPWORDS_GENERICOS.has(t));

const tieneFraseConBordes = (pajar: string, aguja: string): boolean =>
  pajar === aguja || ` ${pajar} `.includes(` ${aguja} `);

function intentarParseJson(texto: string): unknown | null {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export function extraerJsonDeTexto(texto: string): unknown {
  const limpio = texto.trim();
  if (limpio === "") return null;

  const directo = intentarParseJson(limpio);
  if (directo !== null) return directo;

  for (const bloque of limpio.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const parsed = intentarParseJson(bloque[1].trim());
    if (parsed !== null) return parsed;
  }

  for (let i = 0; i < limpio.length; i++) {
    if (limpio[i] !== "{") continue;
    let prof = 0;
    let enCadena = false;
    let escape = false;
    for (let j = i; j < limpio.length; j++) {
      const ch = limpio[j];
      if (enCadena) {
        if (escape) escape = false;
        else if (ch === "\\") escape = true;
        else if (ch === '"') enCadena = false;
        continue;
      }
      if (ch === '"') enCadena = true;
      else if (ch === "{") prof++;
      else if (ch === "}") {
        prof--;
        if (prof === 0) {
          const parsed = intentarParseJson(limpio.slice(i, j + 1));
          if (parsed !== null) return parsed;
          break;
        }
      }
    }
  }
  return null;
}

function sinPrefijoDrogueria(s: string): string {
  let out = claveFuzzy(s);
  while (PREFIJOS_DROG.test(out)) {
    out = out.replace(PREFIJOS_DROG, "").trim();
  }
  return out;
}

export function emparejarDrogueria(
  nombreCrudo: string,
  catalogo: readonly CatalogoDrogueriaIa[],
): CatalogoDrogueriaIa | null {
  if (catalogo.length === 0) return null;
  const norm = normalizarDrogueria(nombreCrudo);
  const candidatos = [norm.tipo === "ok" ? norm.nombre : "", nombreCrudo]
    .map((x) => compactar(x))
    .filter(Boolean);

  for (const cand of candidatos) {
    const c = clave(cand);
    const exacto = catalogo.find((d) => clave(d.nombre) === c);
    if (exacto) return exacto;
  }
  for (const cand of candidatos) {
    const fz = sinPrefijoDrogueria(cand);
    if (fz.length < 2) continue;
    const matches = catalogo.filter((d) => sinPrefijoDrogueria(d.nombre) === fz);
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return null;
  }
  // Último recurso: todos los tokens sin prefijo (al menos 2) coinciden de forma única en el catálogo.
  const baseNombre = sinPrefijoDrogueria(norm.tipo === "ok" ? norm.nombre : nombreCrudo);
  const toks = tokensSignificativos(baseNombre);
  if (toks.length >= 2) {
    const matches = catalogo.filter((d) => {
      const catToks = new Set(tokensSignificativos(sinPrefijoDrogueria(d.nombre)));
      return toks.every((t) => catToks.has(t));
    });
    if (matches.length === 1) return matches[0];
  }
  return null;
}

type PuntajeDroga = {
  droga: CatalogoDrogaIa;
  exactaCompleta: number;
  frase: number;
  largoNombre: number;
  presentacion: number;
};

function compararPuntajeDroga(a: PuntajeDroga, b: PuntajeDroga): number {
  return (
    a.exactaCompleta - b.exactaCompleta ||
    a.frase - b.frase ||
    a.largoNombre - b.largoNombre ||
    a.presentacion - b.presentacion
  );
}

function puntajePresentacion(
  presCatalogo: string | null,
  toksDesc: Set<string>,
  dosisDesc: Set<string>,
): number {
  if (!presCatalogo) return 0;
  const toksPres = tokensPrincipioActivo(presCatalogo).filter((t) => /^\d+$/.test(t) || t.length >= 3);
  let score = 0;
  for (const t of toksPres) {
    if (toksDesc.has(t)) score += 2;
    else if (/^\d+$/.test(t) && dosisDesc.size > 0) score -= 1;
  }
  return score;
}

export function emparejarDroga(
  descripcion: string,
  catalogo: readonly CatalogoDrogaIa[],
  presentacionEntrada?: string | null,
): CatalogoDrogaIa | null {
  if (catalogo.length === 0) return null;
  const fzSoloDesc = claveFuzzyDosis(descripcion);
  const fzDesc = claveFuzzyDosis(presentacionEntrada ? `${descripcion} ${presentacionEntrada}` : descripcion);
  if (fzSoloDesc.length < 2) return null;

  const toksDescList = tokensPrincipioActivo(fzDesc);
  if (!tieneContenidoSignificativo(toksDescList)) return null;
  const toksDesc = new Set(tokensNombre(fzDesc));
  const toksPresDesc = new Set(toksDescList);
  const dosisDesc = new Set(toksDescList.filter((t) => /^\d+$/.test(t)));

  const candidatos: PuntajeDroga[] = [];
  for (const droga of catalogo) {
    const fzDroga = claveFuzzyDosis(droga.nombre);
    if (fzDroga.length < 2) continue;
    const toksDroga = tokensNombre(fzDroga);
    if (!tieneContenidoSignificativo(toksDroga)) continue;

    const esNombreExacto = fzSoloDesc === fzDroga;
    const esFraseContenida = tieneFraseConBordes(fzDesc, fzDroga);
    const coincideTokens = toksDroga.every((t) => toksDesc.has(t));
    if (!esNombreExacto && !esFraseContenida && !coincideTokens) continue;

    const fzCompleta = droga.presentacion ? claveFuzzyDosis(`${droga.nombre} ${droga.presentacion}`) : "";
    candidatos.push({
      droga,
      exactaCompleta: fzCompleta && fzCompleta === fzDesc ? 1 : 0,
      frase: esNombreExacto ? 3 : esFraseContenida ? 2 : 1,
      largoNombre: fzDroga.length,
      presentacion: puntajePresentacion(droga.presentacion, toksPresDesc, dosisDesc),
    });
  }

  if (candidatos.length === 0) return null;
  candidatos.sort((a, b) => compararPuntajeDroga(b, a));
  if (candidatos.length > 1 && compararPuntajeDroga(candidatos[0], candidatos[1]) === 0) {
    return null;
  }
  return candidatos[0].droga;
}

export function coincideConHabitual(
  item: { descripcion: string; drogaId: number | null },
  habituales: readonly MedicacionHabitualParaIa[],
): boolean {
  if (habituales.length === 0) return false;
  if (item.drogaId !== null && habituales.some((h) => h.drogaId === item.drogaId)) return true;

  const toksItemList = tokensPrincipioActivo(item.descripcion);
  if (!tieneContenidoSignificativo(toksItemList)) return false;
  const toksItemSet = new Set(toksItemList);

  return habituales.some((h) => {
    if (item.drogaId !== null && h.drogaId !== null && item.drogaId !== h.drogaId) return false;
    const toksHab = tokensPrincipioActivo(h.descripcion);
    if (!tieneContenidoSignificativo(toksHab)) return false;
    return toksHab.every((t) => toksItemSet.has(t));
  });
}

function normalizarDesglose(raw: unknown, idsValidos: Set<number>): DesgloseExtraidoIa[] {
  if (!Array.isArray(raw) || idsValidos.size === 0) return [];
  const salida: DesgloseExtraidoIa[] = [];
  const vistos = new Set<number>();

  for (const elem of raw) {
    if (!esObj(elem)) continue;
    const itemId =
      typeof elem.itemId === "number"
        ? elem.itemId
        : typeof elem.itemId === "string" && /^\d+$/.test(elem.itemId.trim())
          ? Number(elem.itemId.trim())
          : NaN;
    if (!Number.isSafeInteger(itemId) || itemId <= 0 || !idsValidos.has(itemId) || vistos.has(itemId)) continue;
    const m = parsearMontoExcel(elem.importe);
    if (m.estado !== "ok") continue;
    vistos.add(itemId);
    salida.push({ itemId, importe: m.valor });
  }
  return salida;
}

export function normalizarCotizacionIa(
  raw: unknown,
  entrada: Pick<EntradaCotizacionIa, "itemsPedido" | "drogueriasCatalogo">,
): ResultadoCotizacionIa | null {
  if (!esObj(raw) || !Array.isArray(raw.cotizaciones)) return null;

  const idsValidos = new Set((entrada.itemsPedido ?? []).map((i) => i.id));
  const catalogo = entrada.drogueriasCatalogo ?? [];
  const cotizaciones: CotizacionExtraidaIa[] = [];
  const avisos: string[] = [];

  for (const elem of raw.cotizaciones.slice(0, 10)) {
    if (!esObj(elem)) continue;
    const estRaw = typeof elem.estado === "string" ? elem.estado.trim().toLowerCase() : "completa";
    let estado: EstadoCotizacion = (ESTADOS_COTIZACION as readonly string[]).includes(estRaw)
      ? (estRaw as EstadoCotizacion)
      : "completa";

    const tipRaw = typeof elem.tipoOferta === "string" ? elem.tipoOferta.trim().toLowerCase() : "marca";
    const tipoOferta: TipoOferta = (TIPOS_OFERTA as readonly string[]).includes(tipRaw)
      ? (tipRaw as TipoOferta)
      : "marca";

    const drogTxt = recortarTextoLinea(elem.drogueria, 80).texto;
    const drogCat = drogTxt ? emparejarDrogueria(drogTxt, catalogo) : null;

    let importe: number | null = null;
    if (estado !== "no_cotiza") {
      const m = parsearMontoExcel(elem.importe);
      if (m.estado === "no_cotiza") {
        estado = "no_cotiza";
      } else if (m.estado === "ok") {
        importe = m.valor;
      } else {
        continue;
      }
    }

    const desglose = estado === "no_cotiza" ? [] : normalizarDesglose(elem.desglose, idsValidos);
    const plazoEntrega = recortarTextoLinea(elem.plazoEntrega, MAX_PLAZO).texto;
    const plazoPago = recortarTextoLinea(elem.plazoPago, MAX_PLAZO).texto;
    const obsRaw = typeof elem.observaciones === "string" ? compactar(elem.observaciones) : "";
    const observaciones = obsRaw ? acotar(obsRaw, MAX_OBS).texto : null;

    cotizaciones.push({
      drogueriaTexto: drogTxt,
      drogueriaId: drogCat?.id ?? null,
      drogueriaNombre: drogCat?.nombre ?? null,
      estado,
      tipoOferta,
      importe,
      desglose,
      plazoEntrega,
      plazoPago,
      observaciones,
    });
  }

  if (cotizaciones.length === 0) avisos.push(TEXTOS_IA.avisoSinOfertasValidas);
  return { cotizaciones, avisos };
}

function buscarAfiliadoPorDni(dni: string | null, lista: readonly AfiliadoParaIa[]): AfiliadoParaIa | null {
  if (!dni) return null;
  return (
    lista.find((a) => {
      if (typeof a.dni !== "string") return false;
      const d = parsearCuilDni(a.dni)?.dni ?? a.dni.replace(/\D/g, "");
      return d !== "" && d === dni;
    }) ?? null
  );
}

export function normalizarRecetaIa(
  raw: unknown,
  entrada: Pick<EntradaRecetaIa, "hoy" | "afiliados" | "drogasCatalogo" | "medicacionHabitual">,
): ResultadoRecetaIa | null {
  if (!esObj(raw) || !Array.isArray(raw.items)) return null;

  const avisos: string[] = [];
  const doc = parsearCuilDni(raw.dniODocumento);
  const dniExtraido = doc?.dni ?? null;
  const afiliado = buscarAfiliadoPorDni(dniExtraido, entrada.afiliados ?? []);
  const esConfidencial = afiliado?.esConfidencial === true;

  let fechaPrescripcion: string | null = null;
  if (raw.fechaPrescripcion !== null && raw.fechaPrescripcion !== undefined && raw.fechaPrescripcion !== "") {
    const f = parsearFechaExcel(raw.fechaPrescripcion, entrada.hoy);
    if (f.fecha) fechaPrescripcion = f.fecha;
    else if (f.problema === "fecha_futura") avisos.push(TEXTOS_IA.avisoFechaFutura);
  }

  const diagnostico = recortarTextoLinea(raw.diagnostico, LIMITES.diagnosticoMax).texto;
  const drogasCat = entrada.drogasCatalogo ?? [];
  const items: ItemRecetaExtraidoIa[] = [];

  for (const elem of raw.items.slice(0, 15)) {
    if (!esObj(elem)) continue;
    const desc = recortarTextoLinea(elem.descripcion, LIMITES.descripcionMax).texto;
    if (!desc || [...desc].length < LIMITES.descripcionMin) continue;

    const droga = emparejarDroga(desc, drogasCat);
    const cantParsed = parsearCantidad(elem.cantidad);
    const cantidad = cantParsed.valor ?? 1;
    const dosisTexto = recortarTextoLinea(elem.dosisTexto, MAX_LAB).texto ?? cantParsed.aclaracion;
    const laboratorio = recortarTextoLinea(elem.laboratorio, MAX_LAB).texto;

    items.push({
      descripcion: desc,
      drogaId: droga?.id ?? null,
      drogaNombre: droga?.nombre ?? null,
      cantidad,
      dosisTexto,
      laboratorio,
      aplicaSur: droga ? droga.recuperoSur === "si" : false,
    });
  }

  const alertasHabitual: string[] = [];
  let difiereHabitual = false;
  if (afiliado && items.length > 0) {
    const habAfiliado = (entrada.medicacionHabitual ?? []).filter((m) => m.afiliadoId === afiliado.id);
    if (habAfiliado.length > 0) {
      for (const it of items) {
        if (!coincideConHabitual(it, habAfiliado)) {
          difiereHabitual = true;
          alertasHabitual.push(
            `Indicada "${it.descripcion}" no coincide con la medicación habitual registrada.`,
          );
        }
      }
    }
  }

  const nombreRaw = esConfidencial
    ? null
    : recortarTextoLinea(raw.nombrePaciente, LIMITES.nombreAfiliadoMax).texto;

  return {
    dniDetectado: esConfidencial ? null : dniExtraido,
    nombreDetectado: nombreRaw,
    afiliadoSugeridoId: afiliado?.id ?? null,
    afiliadoEsConfidencial: esConfidencial,
    afiliadoCodigo: esConfidencial ? afiliado?.codigoConfidencial ?? null : null,
    fechaPrescripcion,
    diagnostico,
    items,
    difiereHabitual,
    alertasHabitual,
    avisos,
  };
}

export function normalizarSugerenciaSurIa(
  raw: unknown,
  entrada: Pick<EntradaSugerenciaSurIa, "droga" | "presentacion" | "diagnostico" | "drogasCatalogo">,
): ResultadoSugerenciaSurIa | null {
  if (!esObj(raw)) return null;

  const drogaTexto =
    recortarTextoLinea(raw.drogaNormalizada, MAX_NOMBRE_DROGA).texto ??
    recortarTextoLinea(entrada.droga, MAX_NOMBRE_DROGA).texto;
  if (!drogaTexto) return null;

  const presentacionNormalizada =
    recortarTextoLinea(raw.presentacionNormalizada, LIMITES.descripcionMax).texto ??
    recortarTextoLinea(entrada.presentacion, LIMITES.descripcionMax).texto;
  const diagnosticoNormalizado =
    recortarTextoLinea(raw.diagnosticoNormalizado, LIMITES.diagnosticoMax).texto ??
    recortarTextoLinea(entrada.diagnostico, LIMITES.diagnosticoMax).texto;

  const drogasCat = entrada.drogasCatalogo ?? [];
  const drogaCat =
    emparejarDroga(drogaTexto, drogasCat, presentacionNormalizada) ??
    emparejarDroga(entrada.droga, drogasCat, presentacionNormalizada);

  const surRaw =
    typeof raw.recuperoSur === "string"
      ? raw.recuperoSur
          .trim()
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
      : "";
  const recuperoSurModelo: RecuperoSur = (RECUPEROS_SUR as readonly string[]).includes(surRaw)
    ? (surRaw as RecuperoSur)
    : "condicional";
  const fundamento = recortarTextoLinea(raw.fundamento, MAX_FUNDAMENTO).texto;

  return {
    drogaId: drogaCat?.id ?? null,
    drogaNormalizada: drogaCat?.nombre ?? drogaTexto,
    presentacionNormalizada: presentacionNormalizada ?? drogaCat?.presentacion ?? null,
    diagnosticoNormalizado,
    recuperoSur: drogaCat ? drogaCat.recuperoSur : recuperoSurModelo,
    fundamento,
    avisos: [],
  };
}
