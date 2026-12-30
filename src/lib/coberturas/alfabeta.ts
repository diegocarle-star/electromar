// Lógica pura para leer y sincronizar el Manual Farmacéutico Digital de Alfa Beta.
// Sin dependencias de Node ni Deno: funciona igual en Next.js y en Edge Functions.
// Especificación verificada: "Estructura de registros MF Digital (Agosto 2026)".

export const URL_BASE_ALFABETA = "https://www.alfabeta.net";
export const URL_LOGIN_ALFABETA = `${URL_BASE_ALFABETA}/descargas/login.jsp`;
export const URL_DESCARGAS_ALFABETA = `${URL_BASE_ALFABETA}/descargas/descargas.jsp`;
export const URL_PROCESAR_ALFABETA = `${URL_BASE_ALFABETA}/descargas/procesar.jsp`;

export const HEADER_SECRETO_VADEMECUM = "x-vademecum-secreto";
export const LARGO_MINIMO_SECRETO = 32;
export const TAMANO_LOTE_PRODUCTOS = 2000;
export const TAMANO_MAX_ZIP_BYTES = 25 * 1024 * 1024;

// Archivos que nos interesan dentro de los .zip de Alfa Beta (en minúsculas).
export const ARCHIVOS_INTERES_ALFABETA = new Set([
  "manual_nuevaversion.dat",
  "manual.dat",
  "manextra.txt",
  "monodro.txt",
  "nuevadro.txt",
  "multidro.txt",
  "regnueva.txt",
  "formas.txt",
  "upotenci.txt",
  "tipounid.txt",
  "vias.txt",
  "acciofar.txt",
  "laboratorios.txt",
]);

// Tabla OEM CP850 (0x80..0xFF). Nota: Alfa Beta usa 0xE1 para beta ("piroxicam β-ciclodextrina").
const TABLA_CP850: readonly string[] = [
  "Ç", "ü", "é", "â", "ä", "à", "å", "ç", "ê", "ë", "è", "ï", "î", "ì", "Ä", "Å", // 80..8F
  "É", "æ", "Æ", "ô", "ö", "ò", "û", "ù", "ÿ", "Ö", "Ü", "ø", "£", "Ø", "×", "ƒ", // 90..9F
  "á", "í", "ó", "ú", "ñ", "Ñ", "ª", "º", "¿", "®", "¬", "½", "¼", "¡", "«", "»", // A0..AF
  "░", "▒", "▓", "│", "┤", "Á", "Â", "À", "©", "╣", "║", "╗", "╝", "¢", "¥", "┐", // B0..BF
  "└", "┴", "┬", "├", "─", "┼", "ã", "Ã", "╚", "╔", "╩", "╦", "╠", "═", "╬", "¤", // C0..CF
  "ð", "Ð", "Ê", "Ë", "È", "ı", "Í", "Î", "Ï", "┘", "┌", "█", "▄", "¦", "Ì", "▀", // D0..DF
  "Ó", "β", "Ô", "Ò", "õ", "Õ", "µ", "þ", "Þ", "Ú", "Û", "Ù", "ý", "Ý", "¯", "´", // E0..EF
  "\u00AD", "±", "‗", "¾", "¶", "§", "÷", "¸", "°", "¨", "·", "¹", "³", "²", "■", "\u00A0", // F0..FF
];

const CODIGOS_CP850 = Uint16Array.from(TABLA_CP850, (ch) => ch.charCodeAt(0));

export function decodificarCp850(bytes: Uint8Array): string {
  const CHUNK = 16384;
  const buf = new Uint16Array(Math.min(CHUNK, bytes.length));
  const partes: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const largo = Math.min(CHUNK, bytes.length - i);
    for (let j = 0; j < largo; j++) {
      const b = bytes[i + j];
      buf[j] = b < 128 ? b : CODIGOS_CP850[b - 128];
    }
    const vista = largo === buf.length ? buf : buf.subarray(0, largo);
    partes.push(String.fromCharCode(...vista));
  }
  return partes.join("");
}

// --- Lector ZIP minimalista nativo (stored + deflate via DecompressionStream) ---

function leerU16(view: DataView, off: number): number {
  return view.getUint16(off, true);
}

function leerU32(view: DataView, off: number): number {
  return view.getUint32(off, true);
}

export function esFirmaZip(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

async function inflarDeflateRaw(comprimido: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("sin_soporte_deflate");
  }
  const copia = new Uint8Array(comprimido.byteLength);
  copia.set(comprimido);
  const stream = new Blob([copia]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

function buscarEocd(view: DataView): number {
  const maxBack = Math.min(view.byteLength, 65557);
  for (let i = view.byteLength - 22; i >= view.byteLength - maxBack; i--) {
    if (i < 0) break;
    if (leerU32(view, i) === 0x06054b50) return i;
  }
  return -1;
}

export async function extraerArchivosZip(
  zipBytes: Uint8Array,
  soloNombres: ReadonlySet<string> = ARCHIVOS_INTERES_ALFABETA,
  limiteDescomprimidoPorArchivo = 120 * 1024 * 1024,
): Promise<Map<string, Uint8Array>> {
  if (!esFirmaZip(zipBytes)) {
    throw new Error("zip_invalido");
  }
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const eocd = buscarEocd(view);
  if (eocd < 0) throw new Error("zip_corrupto");

  const totalEntradas = leerU16(view, eocd + 10);
  const cdOffset = leerU32(view, eocd + 16);
  const resultado = new Map<string, Uint8Array>();
  const utf8 = new TextDecoder("utf-8", { fatal: false });

  let pos = cdOffset;
  for (let i = 0; i < totalEntradas; i++) {
    if (pos + 46 > zipBytes.byteLength || leerU32(view, pos) !== 0x02014b50) {
      throw new Error("zip_corrupto");
    }
    const metodo = leerU16(view, pos + 10);
    const tamComprimido = leerU32(view, pos + 20);
    const tamOriginal = leerU32(view, pos + 24);
    const largoNombre = leerU16(view, pos + 28);
    const largoExtra = leerU16(view, pos + 30);
    const largoComentario = leerU16(view, pos + 32);
    const localHeaderOff = leerU32(view, pos + 42);

    const nombreBytes = zipBytes.subarray(pos + 46, pos + 46 + largoNombre);
    const nombreCrudo = utf8.decode(nombreBytes);
    const nombreBase = nombreCrudo.split(/[/\\]/).pop()?.toLowerCase() ?? "";
    pos += 46 + largoNombre + largoExtra + largoComentario;

    if (!nombreBase || !soloNombres.has(nombreBase)) continue;
    if (tamOriginal > limiteDescomprimidoPorArchivo) throw new Error("zip_archivo_demasiado_grande");
    if (localHeaderOff + 30 > zipBytes.byteLength || leerU32(view, localHeaderOff) !== 0x04034b50) {
      throw new Error("zip_corrupto");
    }

    const lhNombreLen = leerU16(view, localHeaderOff + 26);
    const lhExtraLen = leerU16(view, localHeaderOff + 28);
    const inicioDatos = localHeaderOff + 30 + lhNombreLen + lhExtraLen;
    const finDatos = inicioDatos + tamComprimido;
    if (finDatos > zipBytes.byteLength) throw new Error("zip_corrupto");

    const datos = zipBytes.subarray(inicioDatos, finDatos);
    if (metodo === 0) {
      resultado.set(nombreBase, datos.slice());
    } else if (metodo === 8) {
      const descomprimido = await inflarDeflateRaw(datos);
      if (descomprimido.byteLength > limiteDescomprimidoPorArchivo) {
        throw new Error("zip_archivo_demasiado_grande");
      }
      resultado.set(nombreBase, descomprimido);
    } else {
      throw new Error("zip_metodo_no_soportado");
    }
  }
  return resultado;
}

// --- Tipos del formato Alfa Beta ---

export type ItemCatalogoAlfaBeta = {
  codigo: number;
  descripcion: string;
};

export type RegistroManualAlfaBeta = {
  nroRegistro: number;
  troquel: string | null;
  nombreComercial: string;
  presentacion: string | null;
  laboratorioCorto: string | null;
  codLaboratorio: number | null;
  precioSugerido: number | null;
  fechaVigencia: string | null;
  controlado: string | null;
  importado: boolean;
  tipoVenta: number | null;
  activo: boolean;
  codBarra: string | null;
  unidades: number | null;
  heladera: boolean;
};

export type RegistroManextraAlfaBeta = {
  nroRegistro: number;
  codTamano: number | null;
  codAccion: number | null;
  codDroga: number | null;
  codForma: number | null;
  potencia: string | null;
  codUpotenci: number | null;
  codTipounid: number | null;
  codVia: number | null;
};

export type RegistroDrogaAlfaBeta = {
  nroRegistro: number;
  codDroga: number;
  potencia: string | null;
  codUpotenci: number | null;
};

export type DrogaProductoPayload = {
  droga_codigo: number;
  droga_texto: string;
  potencia: string | null;
  unidad_potencia: string | null;
};

export type ProductoPayloadAlfaBeta = {
  nro_registro: number;
  troquel: string | null;
  cod_barra: string | null;
  nombre_comercial: string;
  presentacion: string | null;
  laboratorio: string | null;
  cod_laboratorio: number | null;
  monodroga_codigo: number | null;
  monodroga_texto: string | null;
  drogas_texto: string | null;
  potencia: string | null;
  unidad_potencia: string | null;
  forma: string | null;
  via: string | null;
  accion_farmacologica: string | null;
  unidades: number | null;
  precio_sugerido: number | null;
  fecha_vigencia: string | null;
  tipo_venta: number | null;
  controlado: string | null;
  heladera: boolean;
  importado: boolean;
  activo: boolean;
  drogas: DrogaProductoPayload[];
};

export type MaestrosPayloadAlfaBeta = {
  monodro: ItemCatalogoAlfaBeta[];
  nuevadro: ItemCatalogoAlfaBeta[];
  forma: ItemCatalogoAlfaBeta[];
  upotenci: ItemCatalogoAlfaBeta[];
  tipounid: ItemCatalogoAlfaBeta[];
  via: ItemCatalogoAlfaBeta[];
  acciofar: ItemCatalogoAlfaBeta[];
  laboratorio: ItemCatalogoAlfaBeta[];
};

export type PaqueteAlfaBeta = {
  maestros: MaestrosPayloadAlfaBeta;
  productos: ProductoPayloadAlfaBeta[];
};

// --- Helpers de parseo ---

function separarLineas(texto: string): string[] {
  return texto.split(/\r?\n/);
}

function enteroONulo(s: string): number | null {
  const limpio = s.trim();
  if (!/^\d+$/.test(limpio)) return null;
  const n = Number.parseInt(limpio, 10);
  return Number.isSafeInteger(n) ? n : null;
}

function enteroPositivoONulo(s: string): number | null {
  const n = enteroONulo(s);
  return n !== null && n > 0 ? n : null;
}

function textoLimpioONulo(s: string): string | null {
  const limpio = s.replace(/\s+/g, " ").trim();
  return limpio.length > 0 ? limpio : null;
}

function fechaIsoDesdeAaaammdd(s: string): string | null {
  const t = s.trim();
  if (!/^\d{8}$/.test(t)) return null;
  const anio = Number.parseInt(t.slice(0, 4), 10);
  const mes = Number.parseInt(t.slice(4, 6), 10);
  const dia = Number.parseInt(t.slice(6, 8), 10);
  if (anio < 1990 || anio > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  if (f.getUTCFullYear() !== anio || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== dia) return null;
  return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
}

function precioDesdeCentavos(s: string): number | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const raw = Number.parseInt(t, 10);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const valor = Math.round(raw) / 100;
  return valor > 0 && valor < 10_000_000_000 ? valor : null;
}

function troquelLimpio(t7: string, t8: string): string | null {
  const base = t7.trim();
  const dig8 = t8.trim();
  if (!base || /^0+$/.test(base)) return null;
  const unido = /^\d$/.test(dig8) ? base + dig8 : base;
  const sinCeros = unido.replace(/^0+/, "");
  return sinCeros.length > 0 ? sinCeros : null;
}

function barraLimpia(s: string): string | null {
  const t = s.trim();
  if (!t || /^0+$/.test(t)) return null;
  return t;
}

// --- Parsers de posiciones fijas ---

export function parsearManualNuevaVersion(texto: string): RegistroManualAlfaBeta[] {
  const salida: RegistroManualAlfaBeta[] = [];
  for (const linea of separarLineas(texto)) {
    if (linea.length < 154) continue;
    const nroRegistro = enteroPositivoONulo(linea.slice(129, 134));
    const nombreComercial = textoLimpioONulo(linea.slice(7, 51));
    if (!nroRegistro || !nombreComercial) continue;

    const dig8 = linea.length >= 158 ? linea.slice(157, 158) : "";
    const controladoRaw = linea.slice(121, 122).trim();
    const tipoVentaRaw = enteroONulo(linea.slice(123, 124));

    salida.push({
      nroRegistro,
      troquel: troquelLimpio(linea.slice(0, 7), dig8),
      nombreComercial: nombreComercial.slice(0, 120),
      presentacion: textoLimpioONulo(linea.slice(51, 75))?.slice(0, 120) ?? null,
      laboratorioCorto: textoLimpioONulo(linea.slice(85, 100))?.slice(0, 80) ?? null,
      codLaboratorio: enteroPositivoONulo(linea.slice(126, 129)),
      precioSugerido: precioDesdeCentavos(linea.slice(100, 113)),
      fechaVigencia: fechaIsoDesdeAaaammdd(linea.slice(113, 121)),
      controlado: controladoRaw && controladoRaw !== "0" ? controladoRaw : null,
      importado: linea.slice(122, 123) === "1",
      tipoVenta: tipoVentaRaw !== null && tipoVentaRaw >= 1 && tipoVentaRaw <= 9 ? tipoVentaRaw : null,
      activo: linea.slice(134, 135) !== "1",
      codBarra: barraLimpia(linea.slice(135, 148)),
      unidades: enteroPositivoONulo(linea.slice(148, 152)),
      heladera: linea.slice(153, 154) === "1",
    });
  }
  return salida;
}

export function parsearCatalogoSimple(texto: string, largoCodigo = 5, largoDesc = 50): ItemCatalogoAlfaBeta[] {
  const salida: ItemCatalogoAlfaBeta[] = [];
  for (const linea of separarLineas(texto)) {
    if (linea.length <= largoCodigo) continue;
    const codigo = enteroPositivoONulo(linea.slice(0, largoCodigo));
    const descripcion = textoLimpioONulo(linea.slice(largoCodigo, largoCodigo + largoDesc));
    if (!codigo || !descripcion) continue;
    salida.push({ codigo, descripcion: descripcion.slice(0, 80) });
  }
  return salida;
}

export function parsearManextra(texto: string): RegistroManextraAlfaBeta[] {
  const salida: RegistroManextraAlfaBeta[] = [];
  for (const linea of separarLineas(texto)) {
    if (linea.length < 53) continue;
    const nroRegistro = enteroPositivoONulo(linea.slice(0, 5));
    if (!nroRegistro) continue;
    salida.push({
      nroRegistro,
      codTamano: enteroPositivoONulo(linea.slice(5, 7)),
      codAccion: enteroPositivoONulo(linea.slice(7, 12)),
      codDroga: enteroPositivoONulo(linea.slice(12, 17)),
      codForma: enteroPositivoONulo(linea.slice(17, 22)),
      potencia: textoLimpioONulo(linea.slice(22, 38))?.slice(0, 32) ?? null,
      codUpotenci: enteroPositivoONulo(linea.slice(38, 43)),
      codTipounid: enteroPositivoONulo(linea.slice(43, 48)),
      codVia: enteroPositivoONulo(linea.slice(48, 53)),
    });
  }
  return salida;
}

export function parsearRegnueva(texto: string): RegistroDrogaAlfaBeta[] {
  const salida: RegistroDrogaAlfaBeta[] = [];
  for (const linea of separarLineas(texto)) {
    if (linea.length < 31) continue;
    const nroRegistro = enteroPositivoONulo(linea.slice(0, 5));
    const codDroga = enteroPositivoONulo(linea.slice(5, 10));
    if (!nroRegistro || !codDroga) continue;
    salida.push({
      nroRegistro,
      codDroga,
      potencia: textoLimpioONulo(linea.slice(10, 26))?.slice(0, 32) ?? null,
      codUpotenci: enteroPositivoONulo(linea.slice(26, 31)),
    });
  }
  return salida;
}

export function parsearMultidro(texto: string): RegistroDrogaAlfaBeta[] {
  const salida: RegistroDrogaAlfaBeta[] = [];
  for (const linea of separarLineas(texto)) {
    if (linea.length < 10) continue;
    const nroRegistro = enteroPositivoONulo(linea.slice(0, 5));
    const codDroga = enteroPositivoONulo(linea.slice(5, 10));
    if (!nroRegistro || !codDroga) continue;
    salida.push({ nroRegistro, codDroga, potencia: null, codUpotenci: null });
  }
  return salida;
}

function esUnidadVacia(u: string | null | undefined): boolean {
  if (!u) return true;
  const k = u.trim().toLowerCase();
  return k === "" || k === "no clasificada" || k === "sin clasificar" || k === "s/d";
}

function aMapa(items: ItemCatalogoAlfaBeta[]): Map<number, string> {
  const m = new Map<number, string>();
  for (const it of items) m.set(it.codigo, it.descripcion);
  return m;
}

function leerTexto(archivos: Map<string, Uint8Array>, nombre: string): string {
  const bytes = archivos.get(nombre);
  if (!bytes) return "";
  // Liberar el buffer crudo apenas se decodifica para bajar el pico de RAM en Edge Functions.
  archivos.delete(nombre);
  return decodificarCp850(bytes);
}

export function armarPaqueteAlfaBeta(archivos: Map<string, Uint8Array>): PaqueteAlfaBeta {
  const manualTexto = leerTexto(archivos, "manual_nuevaversion.dat") || leerTexto(archivos, "manual.dat");
  if (!manualTexto) {
    throw new Error("falta_manual_dat");
  }

  const monodro = parsearCatalogoSimple(leerTexto(archivos, "monodro.txt"), 5, 32);
  const nuevadro = parsearCatalogoSimple(leerTexto(archivos, "nuevadro.txt"), 5, 36);
  const forma = parsearCatalogoSimple(leerTexto(archivos, "formas.txt"), 5, 50);
  const upotenci = parsearCatalogoSimple(leerTexto(archivos, "upotenci.txt"), 5, 50);
  const tipounid = parsearCatalogoSimple(leerTexto(archivos, "tipounid.txt"), 5, 50);
  const via = parsearCatalogoSimple(leerTexto(archivos, "vias.txt"), 5, 50);
  const acciofar = parsearCatalogoSimple(leerTexto(archivos, "acciofar.txt"), 5, 32);
  const laboratorio = parsearCatalogoSimple(leerTexto(archivos, "laboratorios.txt"), 5, 50);

  const mapMonodro = aMapa(monodro);
  const mapNuevadro = aMapa(nuevadro);
  const mapForma = aMapa(forma);
  const mapUpotenci = aMapa(upotenci);
  const mapVia = aMapa(via);
  const mapAcciofar = aMapa(acciofar);
  const mapLab = aMapa(laboratorio);

  const extrasPorRegistro = new Map<number, RegistroManextraAlfaBeta>();
  for (const ex of parsearManextra(leerTexto(archivos, "manextra.txt"))) {
    extrasPorRegistro.set(ex.nroRegistro, ex);
  }

  const regnuevaTexto = leerTexto(archivos, "regnueva.txt");
  const drogasRaw = regnuevaTexto ? parsearRegnueva(regnuevaTexto) : parsearMultidro(leerTexto(archivos, "multidro.txt"));
  const drogasPorRegistro = new Map<number, DrogaProductoPayload[]>();
  for (const dr of drogasRaw) {
    const nombreDroga = mapNuevadro.get(dr.codDroga);
    if (!nombreDroga) continue;
    const unidadRaw = dr.codUpotenci ? (mapUpotenci.get(dr.codUpotenci) ?? null) : null;
    const lista = drogasPorRegistro.get(dr.nroRegistro) ?? [];
    if (!lista.some((x) => x.droga_codigo === dr.codDroga)) {
      lista.push({
        droga_codigo: dr.codDroga,
        droga_texto: nombreDroga,
        potencia: dr.potencia,
        unidad_potencia: esUnidadVacia(unidadRaw) ? null : unidadRaw,
      });
      drogasPorRegistro.set(dr.nroRegistro, lista);
    }
  }

  // Deduplicar por nro_registro conservando la última aparición del archivo.
  const porRegistro = new Map<number, ProductoPayloadAlfaBeta>();
  for (const p of parsearManualNuevaVersion(manualTexto)) {
    const ex = extrasPorRegistro.get(p.nroRegistro);
    const labCompleto = p.codLaboratorio ? (mapLab.get(p.codLaboratorio) ?? null) : null;
    const monoTexto = ex?.codDroga ? (mapMonodro.get(ex.codDroga) ?? null) : null;
    const drogas = drogasPorRegistro.get(p.nroRegistro) ?? [];
    const drogasTexto = drogas.length > 0
      ? drogas.map((d) => d.droga_texto).join(" + ")
      : monoTexto;
    const formaRaw = ex?.codForma ? (mapForma.get(ex.codForma) ?? null) : null;
    const viaRaw = ex?.codVia ? (mapVia.get(ex.codVia) ?? null) : null;
    const uPotRaw = ex?.codUpotenci ? (mapUpotenci.get(ex.codUpotenci) ?? null) : null;
    const accionRaw = ex?.codAccion ? (mapAcciofar.get(ex.codAccion) ?? null) : null;

    porRegistro.set(p.nroRegistro, {
      nro_registro: p.nroRegistro,
      troquel: p.troquel,
      cod_barra: p.codBarra,
      nombre_comercial: p.nombreComercial,
      presentacion: p.presentacion,
      laboratorio: labCompleto ?? p.laboratorioCorto,
      cod_laboratorio: p.codLaboratorio,
      monodroga_codigo: ex?.codDroga ?? null,
      monodroga_texto: monoTexto,
      drogas_texto: drogasTexto,
      potencia: ex?.potencia ?? null,
      unidad_potencia: esUnidadVacia(uPotRaw) ? null : uPotRaw,
      forma: esUnidadVacia(formaRaw) ? null : formaRaw,
      via: esUnidadVacia(viaRaw) ? null : viaRaw,
      accion_farmacologica: esUnidadVacia(accionRaw) ? null : accionRaw,
      unidades: p.unidades,
      precio_sugerido: p.precioSugerido,
      fecha_vigencia: p.fechaVigencia,
      tipo_venta: p.tipoVenta,
      controlado: p.controlado,
      heladera: p.heladera,
      importado: p.importado,
      activo: p.activo,
      drogas,
    });
  }

  return {
    maestros: { monodro, nuevadro, forma, upotenci, tipounid, via, acciofar, laboratorio },
    productos: Array.from(porRegistro.values()),
  };
}

export function armarLotesProductos(
  productos: ProductoPayloadAlfaBeta[],
  tamanoLote = TAMANO_LOTE_PRODUCTOS,
): ProductoPayloadAlfaBeta[][] {
  const lotes: ProductoPayloadAlfaBeta[][] = [];
  const paso = Math.max(1, Math.floor(tamanoLote));
  for (let i = 0; i < productos.length; i += paso) {
    lotes.push(productos.slice(i, i + paso));
  }
  return lotes;
}

// --- Parser del HTML de descargas.jsp ---

export type ArchivoDisponibleAlfaBeta = {
  nombre: string;
  id: number;
  manual: number;
  url: string;
  tipo: "mensual" | "diario";
};

export type CatalogoDescargasAlfaBeta = {
  edicion: number;
  mensual: ArchivoDisponibleAlfaBeta | null;
  ultimoDiario: ArchivoDisponibleAlfaBeta | null;
};

export function parsearCatalogoDescargasHtml(html: string): CatalogoDescargasAlfaBeta | null {
  const regex = /procesar\.jsp\?([^"'<>\s]+)/gi;
  const porManual = new Map<number, ArchivoDisponibleAlfaBeta[]>();
  const vistos = new Set<string>();

  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    const queryCruda = m[1].replace(/&amp;/gi, "&");
    const params = new URLSearchParams(queryCruda);
    const tipo = (params.get("tipo") ?? "").toLowerCase();
    const nombre = params.get("nombre") ?? "";
    const idStr = params.get("id") ?? "";
    const manualStr = params.get("manual") ?? "";
    if (tipo !== "zip") continue;
    if (!nombre || !/^\d+$/.test(idStr) || !/^\d+$/.test(manualStr)) continue;

    const id = Number.parseInt(idStr, 10);
    const manual = Number.parseInt(manualStr, 10);
    // Excluir MF Dat (manual=2) y otros catálogos que no sean ediciones del MF Digital.
    if (manual < 700 || id <= 0) continue;
    if (!/texto/i.test(nombre)) continue;

    const clave = `${manual}:${id}:${nombre}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);

    const url = `${URL_PROCESAR_ALFABETA}?nombre=${encodeURIComponent(nombre)}&id=${id}&tipo=zip&manual=${manual}`;
    const lista = porManual.get(manual) ?? [];
    lista.push({ nombre, id, manual, url, tipo: "diario" });
    porManual.set(manual, lista);
  }

  if (porManual.size === 0) return null;

  const edicion = Math.max(...porManual.keys());
  const archivos = (porManual.get(edicion) ?? []).sort((a, b) => a.id - b.id);
  if (archivos.length === 0) return null;

  // En cada edición mensual, el archivo con menor id es el Catálogo Mensual completo
  // y el de mayor id es la última actualización diaria (si hay más de uno).
  const mensual: ArchivoDisponibleAlfaBeta = { ...archivos[0], tipo: "mensual" };
  const ultimoDiario: ArchivoDisponibleAlfaBeta | null =
    archivos.length > 1 ? { ...archivos[archivos.length - 1], tipo: "diario" } : null;

  return { edicion, mensual, ultimoDiario };
}

export type EstadoActualSyncAlfaBeta = {
  totalProductos: number;
  ultimaEdicionMensual: number | null;
  ultimoAlfabetaId: number | null;
};

export function decidirDescargas(
  estado: EstadoActualSyncAlfaBeta,
  disponibles: CatalogoDescargasAlfaBeta,
  opciones: { forzarMensual?: boolean; forzar?: boolean; soloDiario?: boolean } = {},
): ArchivoDisponibleAlfaBeta[] {
  if (opciones.soloDiario) {
    const ultimo = disponibles.ultimoDiario;
    if (!ultimo) return [];
    if (opciones.forzar || estado.ultimoAlfabetaId === null || ultimo.id > estado.ultimoAlfabetaId) {
      return [ultimo];
    }
    return [];
  }

  const necesitaMensual =
    Boolean(opciones.forzarMensual) ||
    estado.totalProductos <= 0 ||
    estado.ultimaEdicionMensual !== disponibles.edicion;

  if (necesitaMensual) {
    const plan: ArchivoDisponibleAlfaBeta[] = [];
    if (disponibles.mensual) plan.push(disponibles.mensual);
    if (disponibles.ultimoDiario && disponibles.ultimoDiario.id !== disponibles.mensual?.id) {
      plan.push(disponibles.ultimoDiario);
    }
    return plan;
  }

  const ultimo = disponibles.ultimoDiario;
  if (!ultimo) return [];
  if (opciones.forzar || estado.ultimoAlfabetaId === null || ultimo.id > estado.ultimoAlfabetaId) {
    return [ultimo];
  }
  return [];
}

// --- Seguridad del secreto (mismo criterio que _shared/aviso-coberturas.ts) ---

export function mismosBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= a[i] ^ b[i];
  return diferencia === 0;
}

export function secretoConfigurado(esperado: string | undefined | null): esperado is string {
  return typeof esperado === "string" && esperado.length >= LARGO_MINIMO_SECRETO;
}

async function sha256(texto: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
}

export async function secretoCorrectoVademecum(
  recibido: string | null,
  esperado: string | undefined | null,
): Promise<boolean> {
  if (!secretoConfigurado(esperado) || !recibido) return false;
  return mismosBytes(await sha256(recibido), await sha256(esperado));
}
