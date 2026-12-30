// Pruebas unitarias de la lógica pura de sincronización de Alfa Beta.
// Sin base de datos ni red. Verifica CP850, ZIP (stored + deflate), registros fijos
// según especificación Agosto 2026, HTML de descargas.jsp, decisión mensual/diaria,
// lotes y secreto en tiempo constante.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  codigoErrorAlfaBeta,
  ERRORES_ALFABETA,
  sugerirEnvaseDesdeAlfaBeta,
} from "../../src/lib/coberturas/alfabeta-tipos.ts";
import {
  armarLotesProductos,
  armarPaqueteAlfaBeta,
  decidirDescargas,
  decodificarCp850,
  esFirmaZip,
  extraerArchivosZip,
  LARGO_MINIMO_SECRETO,
  parsearCatalogoDescargasHtml,
  parsearCatalogoSimple,
  parsearManextra,
  parsearManualNuevaVersion,
  parsearMultidro,
  parsearRegnueva,
  secretoConfigurado,
  secretoCorrectoVademecum,
} from "../../src/lib/coberturas/alfabeta.ts";

let ok = 0;
let fallas = 0;
const check = (cond: boolean, msg: string) => {
  if (cond) ok++;
  else {
    fallas++;
    console.log("FALLA " + msg);
  }
};

// Helper para armar un ZIP simple en memoria (method 8 deflate o method 0 stored)
function crearZip(entradas: { nombre: string; datos: Uint8Array; metodo?: 0 | 8 }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;
  const enc = new TextEncoder();

  for (const e of entradas) {
    const metodo = e.metodo ?? 8;
    const nombre = enc.encode(e.nombre);
    const comprimido = metodo === 8 ? new Uint8Array(zlib.deflateRawSync(e.datos)) : e.datos;

    const lh = new Uint8Array(30 + nombre.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, metodo, true);
    lv.setUint32(18, comprimido.length, true);
    lv.setUint32(22, e.datos.length, true);
    lv.setUint16(26, nombre.length, true);
    lh.set(nombre, 30);

    const cd = new Uint8Array(46 + nombre.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, metodo, true);
    cv.setUint32(20, comprimido.length, true);
    cv.setUint32(24, e.datos.length, true);
    cv.setUint16(28, nombre.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nombre, 46);

    localParts.push(lh, comprimido);
    cdParts.push(cd);
    offset += lh.length + comprimido.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entradas.length, true);
  ev.setUint16(10, entradas.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

// Helper para armar una línea manual_nuevaversion.dat de 159 bytes exactos
function lineaManual(p: {
  troquel?: string;
  nombre: string;
  presentacion?: string;
  labCorto?: string;
  precioCentavos?: string;
  fecha?: string;
  controlado?: string;
  importado?: string;
  tipoVenta?: string;
  codLab?: string;
  registro: string;
  baja?: string;
  barra?: string;
  unidades?: string;
  heladera?: string;
  dig8?: string;
}): string {
  const s =
    (p.troquel ?? "5025342").padStart(7, "0").slice(0, 7) +
    p.nombre.padEnd(44, " ").slice(0, 44) +
    (p.presentacion ?? "40 mg comp.x 28").padEnd(24, " ").slice(0, 24) +
    "00000000" +
    "N" +
    "N" +
    (p.labCorto ?? "Bago").padEnd(15, " ").slice(0, 15) +
    (p.precioCentavos ?? "0000004227457").padStart(13, "0").slice(0, 13) +
    (p.fecha ?? "20261121").padEnd(8, " ").slice(0, 8) +
    (p.controlado ?? "0") +
    (p.importado ?? "0") +
    (p.tipoVenta ?? "2") +
    "0" +
    "0" +
    (p.codLab ?? "021").padStart(3, "0").slice(0, 3) +
    p.registro.padStart(5, "0").slice(0, 5) +
    (p.baja ?? "0") +
    (p.barra ?? "7790375270445").padEnd(13, " ").slice(0, 13) +
    (p.unidades ?? "0028").padStart(4, "0").slice(0, 4) +
    "1" +
    (p.heladera ?? "0") +
    "N" +
    "N" +
    "N" +
    (p.dig8 ?? " ") +
    " ";
  if (s.length !== 159) throw new Error(`Línea manual de largo ${s.length}`);
  return s;
}

// 1) Espejo exacto entre src/lib y supabase/functions/_shared
const raiz = path.resolve(import.meta.dirname, "../..");
const copiaPortal = fs.readFileSync(path.join(raiz, "src/lib/coberturas/alfabeta.ts"), "utf8");
const copiaFn = fs.readFileSync(path.join(raiz, "supabase/functions/_shared/alfabeta.ts"), "utf8");
check(copiaPortal === copiaFn, "src/lib/coberturas/alfabeta.ts y supabase/functions/_shared/alfabeta.ts son idénticos");

// 2) Decodificador CP850
const bytesCp850 = new Uint8Array([
  0x43, 0xa0, 0x70, 0x73, 0x75, 0x6c, 0x61, 0x73, 0x20, // Cápsulas 
  0x6d, 0xa4, 0x20, 0x4e, 0xa5, 0x20,                   // mñ NÑ 
  0x54, 0xe0, 0x50, 0x20,                               // TÓP 
  0x75, 0x6e, 0x67, 0x81, 0x65, 0x20,                   // ungüe 
  0x65, 0x73, 0x74, 0x82, 0x72, 0x69, 0x6c, 0x20,       // estéril 
  0x70, 0x6f, 0x6c, 0xa1, 0x6d, 0x20,                   // polím 
  0x6f, 0x74, 0xa2, 0x20, 0x61, 0xa3, 0x20,             // otó aú 
  0x90, 0xe1,                                           // Éβ
]);
check(decodificarCp850(bytesCp850) === "Cápsulas mñ NÑ TÓP ungüe estéril polím otó aú Éβ", "decodifica CP850 y beta 0xE1 correctamente");

// 3) Parser de manual_nuevaversion.dat (línea real del formato Agosto 2026)
const lineaReal = "5025342ULCOZOL 40                                  40 mg comp.x 28         02359319NNBago           000000422745720261121001000214330507790375270445002810NNN  ";
const regReal = parsearManualNuevaVersion(lineaReal + "\r\n");
check(regReal.length === 1, "parsea 1 línea real");
check(regReal[0].nroRegistro === 43305, "nro_registro = 43305");
check(regReal[0].troquel === "5025342", "troquel = 5025342");
check(regReal[0].nombreComercial === "ULCOZOL 40", "nombre_comercial = ULCOZOL 40");
check(regReal[0].presentacion === "40 mg comp.x 28", "presentacion = 40 mg comp.x 28");
check(regReal[0].precioSugerido === 42274.57, "precioSugerido = 42274.57");
check(regReal[0].fechaVigencia === "2026-11-21", "fechaVigencia = 2026-11-21");
check(regReal[0].codLaboratorio === 21, "codLaboratorio = 21");
check(regReal[0].activo === true && regReal[0].heladera === false, "activo true, heladera false");
check(regReal[0].unidades === 28 && regReal[0].codBarra === "7790375270445", "unidades = 28 y codBarra correcto");

// Línea con baja, heladera, dígito 8, fecha inválida y precio 0
const lineaBaja = lineaManual({
  troquel: "0123456",
  dig8: "7",
  nombre: "INSULINA DEMO",
  presentacion: "100 UI/ml lap.x 5",
  precioCentavos: "0000000000000",
  fecha: "20260230",
  registro: "55555",
  baja: "1",
  heladera: "1",
  importado: "1",
  barra: "0000000000000",
  unidades: "0000",
  controlado: "4",
});
const parsedBaja = parsearManualNuevaVersion(lineaBaja);
check(parsedBaja[0].troquel === "1234567", "une dígito 8 del troquel y limpia ceros a la izquierda");
check(parsedBaja[0].activo === false && parsedBaja[0].heladera === true && parsedBaja[0].importado === true, "lee flags de baja, heladera e importado");
check(parsedBaja[0].precioSugerido === null && parsedBaja[0].fechaVigencia === null, "precio 0 y fecha inexistente -> null");
check(parsedBaja[0].codBarra === null && parsedBaja[0].unidades === null && parsedBaja[0].controlado === "4", "barra/unidades vacíos -> null y controlado = 4");

// 4) Catálogos simples, manextra, regnueva y multidro
const catMono = parsearCatalogoSimple("00003acarbose                        \r\n00005atorvastatina                   \r\n", 5, 32);
check(catMono.length === 2 && catMono[1].codigo === 5 && catMono[1].descripcion === "atorvastatina", "parsea monodro.txt");

const manex = parsearManextra("433050100100000050000240              000030000500002\r\n");
check(manex.length === 1 && manex[0].nroRegistro === 43305 && manex[0].codDroga === 5 && manex[0].potencia === "40" && manex[0].codForma === 2 && manex[0].codUpotenci === 3 && manex[0].codVia === 2, "parsea manextra.txt");

const regn = parsearRegnueva("433050000540              00003\r\n");
check(regn.length === 1 && regn[0].nroRegistro === 43305 && regn[0].codDroga === 5 && regn[0].potencia === "40", "parsea regnueva.txt");

const multid = parsearMultidro("4330500005\r\n4330500010\r\n");
check(multid.length === 2 && multid[1].codDroga === 10, "parsea multidro.txt");

// 5) Ensamblado completo de paquete + lotes
const enc = new TextEncoder();
const zipPrueba = crearZip([
  { nombre: "manual_nuevaversion.dat", datos: enc.encode(lineaReal + "\r\n" + lineaBaja + "\r\n"), metodo: 8 },
  { nombre: "monodro.txt", datos: enc.encode("00005omeprazol                       \r\n"), metodo: 0 },
  { nombre: "nuevadro.txt", datos: enc.encode("00005omeprazol                           \r\n00009insulina glargina                   \r\n"), metodo: 8 },
  { nombre: "formas.txt", datos: enc.encode("00002Comprimidos                                       \r\n00001No Clasificada                                    \r\n"), metodo: 8 },
  { nombre: "upotenci.txt", datos: enc.encode("00003mg                                                \r\n"), metodo: 8 },
  { nombre: "vias.txt", datos: enc.encode("00002Oral                                              \r\n"), metodo: 8 },
  { nombre: "acciofar.txt", datos: enc.encode("00100Antiulceroso                    \r\n"), metodo: 8 },
  { nombre: "laboratorios.txt", datos: enc.encode("00021Laboratorios Bago S.A.                            \r\n"), metodo: 8 },
  { nombre: "manextra.txt", datos: enc.encode("433050100100000050000240              000030000500002\r\n"), metodo: 8 },
  { nombre: "regnueva.txt", datos: enc.encode("433050000540              00003\r\n5555500009100             00000\r\n"), metodo: 8 },
  { nombre: "ignorado.pdf", datos: enc.encode("no extraer"), metodo: 0 },
]);

check(esFirmaZip(zipPrueba), "detecta firma ZIP válida");
check(!esFirmaZip(new Uint8Array([1, 2, 3, 4])), "rechaza firma ZIP inválida");

const extraidos = await extraerArchivosZip(zipPrueba);
check(!extraidos.has("ignorado.pdf"), "ignora archivos fuera de la lista");
const paquete = armarPaqueteAlfaBeta(extraidos);
check(paquete.productos.length === 2, "ensambla 2 productos");
const ulco = paquete.productos.find((p) => p.nro_registro === 43305)!;
check(ulco.laboratorio === "Laboratorios Bago S.A.", "prefiere laboratorio completo de laboratorios.txt");
check(ulco.monodroga_texto === "omeprazol" && ulco.drogas_texto === "omeprazol", "cruza monodroga correctamente");
check(ulco.forma === "Comprimidos" && ulco.via === "Oral" && ulco.unidad_potencia === "mg" && ulco.potencia === "40", "cruza forma, vía y potencia");
check(ulco.drogas.length === 1 && ulco.drogas[0].droga_texto === "omeprazol", "incluye composición detallada");
const lotes = armarLotesProductos(paquete.productos, 1);
check(lotes.length === 2 && lotes[0].length === 1, "divide productos en lotes");

// 6) HTML descargas.jsp y decisión mensual/diaria
const htmlMock = `
  <a href="/descargas/procesar.jsp?nombre=20261215_MFDAT&amp;id=3907&amp;tipo=zip&amp;manual=2">MF Dat</a>
  <a href="/descargas/procesar.jsp?nombre=20261030_19800_TEXTO&amp;id=3800&amp;tipo=zip&amp;manual=798">Octubre</a>
  <a href="/descargas/procesar.jsp?nombre=20261130_19881_TEXTO&amp;id=3895&amp;tipo=zip&amp;manual=799">Mensual</a>
  <a href="/descargas/procesar.jsp?nombre=20261130_19881_PDF&amp;id=3895&amp;tipo=pdf&amp;manual=799">PDF</a>
  <a href="/descargas/procesar.jsp?nombre=20261218_19896_TEXTO&amp;id=3911&amp;tipo=zip&amp;manual=799">Diario</a>
`;
const disp = parsearCatalogoDescargasHtml(htmlMock);
check(disp !== null && disp.edicion === 799, "elige la edición vigente 799 e ignora manual=2 y PDF");
check(disp?.mensual?.id === 3895 && disp.mensual.tipo === "mensual", "identifica catálogo mensual por menor id");
check(disp?.ultimoDiario?.id === 3911 && disp.ultimoDiario.tipo === "diario", "identifica última actualización diaria por mayor id");

const planInicial = decidirDescargas({ totalProductos: 0, ultimaEdicionMensual: null, ultimoAlfabetaId: null }, disp!);
check(planInicial.length === 2 && planInicial[0].id === 3895 && planInicial[1].id === 3911, "base vacía -> descarga mensual + diario");

const planSinCambios = decidirDescargas({ totalProductos: 40000, ultimaEdicionMensual: 799, ultimoAlfabetaId: 3911 }, disp!);
check(planSinCambios.length === 0, "mismo id y edición -> sin cambios");

const planDiario = decidirDescargas({ totalProductos: 40000, ultimaEdicionMensual: 799, ultimoAlfabetaId: 3905 }, disp!);
check(planDiario.length === 1 && planDiario[0].id === 3911, "misma edición y id nuevo -> descarga solo diario");

const planNuevaEdicion = decidirDescargas({ totalProductos: 40000, ultimaEdicionMensual: 798, ultimoAlfabetaId: 3890 }, disp!);
check(planNuevaEdicion.length === 2 && planNuevaEdicion[0].id === 3895, "nueva edición mensual -> descarga mensual + diario");

const planSoloDiarioVacio = decidirDescargas(
  { totalProductos: 0, ultimaEdicionMensual: null, ultimoAlfabetaId: null },
  disp!,
  { soloDiario: true },
);
check(
  planSoloDiarioVacio.length === 1 && planSoloDiarioVacio[0].id === 3911 && planSoloDiarioVacio[0].tipo === "diario",
  "soloDiario con base vacía nunca selecciona el mensual",
);

const planSoloDiarioNuevo = decidirDescargas(
  { totalProductos: 54000, ultimaEdicionMensual: 798, ultimoAlfabetaId: 3905 },
  disp!,
  { soloDiario: true },
);
check(
  planSoloDiarioNuevo.length === 1 && planSoloDiarioNuevo[0].id === 3911,
  "soloDiario con id nuevo selecciona solo el diario",
);

const planSoloDiarioAlDia = decidirDescargas(
  { totalProductos: 54000, ultimaEdicionMensual: 798, ultimoAlfabetaId: 3911 },
  disp!,
  { soloDiario: true },
);
check(planSoloDiarioAlDia.length === 0, "soloDiario con último id ya aplicado devuelve vacío");

// 7) Secreto en tiempo constante
const sec = "x".repeat(LARGO_MINIMO_SECRETO);
check(!secretoConfigurado("corto") && secretoConfigurado(sec), "valida largo mínimo del secreto");
check(await secretoCorrectoVademecum(sec, sec), "acepta secreto exacto");
check(!(await secretoCorrectoVademecum(sec + "a", sec)), "rechaza secreto distinto");
check(!(await secretoCorrectoVademecum(null, sec)), "rechaza header faltante");

// 8) Prueba opcional contra el ZIP real descargado (si existe en esta máquina)
const rutaFixtureReal = "C:/Users/vilab/.gemini/antigravity/brain/cafe7579-85b2-4564-b6c1-d1b298f0b6ed/browser_sandbox/downloads/20261218_19896_TEXTO.zip";
if (fs.existsSync(rutaFixtureReal)) {
  const realBytes = new Uint8Array(fs.readFileSync(rutaFixtureReal));
  const realArchivos = await extraerArchivosZip(realBytes);
  const realPaq = armarPaqueteAlfaBeta(realArchivos);
  check(realPaq.productos.length > 2000, `ZIP real diario tiene >2000 productos (${realPaq.productos.length})`);
  check(realPaq.maestros.monodro.length > 3500, `ZIP real tiene >3500 monodrogas (${realPaq.maestros.monodro.length})`);
  check(realPaq.maestros.nuevadro.length > 3000, `ZIP real tiene >3000 nuevadro (${realPaq.maestros.nuevadro.length})`);
  const ulcoReal = realPaq.productos.find((p) => p.nro_registro === 43305);
  check(!!ulcoReal && ulcoReal.laboratorio !== null && ulcoReal.laboratorio.toLowerCase().includes("bag"), `ZIP real decodifica Bagó correctamente (${ulcoReal?.laboratorio})`);
  const cap = realPaq.maestros.forma.find((f) => f.codigo === 2);
  check(!!cap && cap.descripcion.startsWith("Cápsulas"), `ZIP real decodifica Cápsulas correctamente (${cap?.descripcion})`);
  const pirox = realPaq.maestros.monodro.find((m) => m.codigo === 1049);
  check(!!pirox && pirox.descripcion.includes("β"), `ZIP real decodifica beta 0xE1 correctamente (${pirox?.descripcion})`);
}

// 9) Helpers de sugerencia de envase y códigos de error Alfa Beta
const sugComp = sugerirEnvaseDesdeAlfaBeta({
  nroRegistro: 1,
  troquel: "1234567",
  codBarra: null,
  nombreComercial: "DEMO 500",
  presentacion: "500 mg comp. x 30",
  laboratorio: "Lab",
  monodrogaTexto: "amoxicilina",
  drogasTexto: "amoxicilina",
  potencia: "500",
  unidadPotencia: "mg",
  forma: "Comprimidos",
  via: "Oral",
  unidades: 30,
  precioSugerido: 1000,
  fechaVigencia: "2026-12-01",
  heladera: false,
  activo: true,
});
check(
  sugComp.envaseCantidad === "30" && sugComp.envaseUnidad === "comprimidos" && sugComp.concentracionValor === "500" && sugComp.concentracionUnidad === "mg",
  "sugerirEnvaseDesdeAlfaBeta mapea comprimidos y mg",
);
const sugJar = sugerirEnvaseDesdeAlfaBeta({
  nroRegistro: 2,
  troquel: null,
  codBarra: null,
  nombreComercial: "JARABE DEMO",
  presentacion: "120 ml",
  laboratorio: "Lab",
  monodrogaTexto: "ibuprofeno",
  drogasTexto: "ibuprofeno",
  potencia: "2",
  unidadPotencia: "g",
  forma: "Jarabe/Suspensión oral",
  via: "Oral",
  unidades: 120,
  precioSugerido: null,
  fechaVigencia: null,
  heladera: false,
  activo: true,
});
check(sugJar.envaseCantidad === "120" && sugJar.envaseUnidad === "ml" && sugJar.concentracionUnidad === "g", "sugerirEnvaseDesdeAlfaBeta mapea jarabe ml y g");
check(codigoErrorAlfaBeta("error: alfabeta_no_encontrado") === "alfabeta_no_encontrado" && Boolean(ERRORES_ALFABETA.alfabeta_no_encontrado), "codigoErrorAlfaBeta detecta códigos Alfa Beta");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
