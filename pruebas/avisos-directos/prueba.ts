// Pruebas de Avisos directos (sin base ni red): reglas puras, service worker y
// el código de servidor contra un Supabase falso. Todo inventado.
import { register } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

register(new URL("../presencia/resolver.mjs", import.meta.url));
register(new URL("./dobles.mjs", import.meta.url));

const { TEMAS_AVISO, ESTADOS_AVISO, ESTADOS_VISIBLES } = await import("../../src/lib/avisos-directos/tipos");
const {
  ERRORES_AVISOS_DIRECTOS: E,
  ERROR_GENERICO_AVISOS_DIRECTOS,
  NOMBRE_TEMA,
  NOMBRE_ESTADO_VISIBLE,
  textoDeErrorAvisoDirecto,
} = await import("../../src/lib/avisos-directos/textos");
const { estadoVisible, accionesPosibles } = await import("../../src/lib/avisos-directos/estado");
const { validarAvisoNuevo, validarRespuesta, validarDecision, validarAnulacion, validarFiltros, validarArchivos } =
  await import("../../src/lib/avisos-directos/validar");
const { BUCKET_AVISOS_DIRECTOS, rutaArchivoAviso, esRutaArchivoAviso } = await import(
  "../../src/lib/avisos-directos/archivos"
);
const { armarContenidoPushAvisoDirecto } = await import("../../src/lib/push/validar");
const { leerAvisoTimbre } = await import("../../src/lib/tareas/aviso");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};
const igual = (a: unknown, b: unknown, m: string) => check(JSON.stringify(a) === JSON.stringify(b), `${m} -> ${JSON.stringify(a)}`);
const errorDe = (r: { ok: boolean; error?: string }) => (r.ok ? null : (r.error ?? null));

const YO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const uuid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
const archivo = (n: number, quien = YO) => ({ ruta: `${quien}/${uuid(n)}.pdf`, nombre: `orden-${n}.pdf`, mime: "application/pdf" });
const archivos = (n: number) => Array.from({ length: n }, (_, i) => archivo(i));

// --- push y timbre ---
const push = armarContenidoPushAvisoDirecto({ id: 42 });
check(push.title === "Tenés una novedad en Avisos directos" && push.body === "Abrí el portal para verla.", "push genérico");
check(push.url === "/avisos-directos/42" && push.tag === "aviso-directo-42", "el push abre el aviso");
check(armarContenidoPushAvisoDirecto({ id: -1 }).url === "/avisos-directos", "id inválido lleva a la lista");
check(armarContenidoPushAvisoDirecto({ id: 1.5 }).url === "/avisos-directos", "id decimal lleva a la lista");
check(leerAvisoTimbre({ tipo: "aviso_directo", id: 7 })?.id === 7, "el timbre reconoce aviso_directo");
check(leerAvisoTimbre({ tipo: "aviso_directo", id: 0 }) === null, "el timbre rechaza id cero");

// --- los seis estados visibles ---
const base = { estado: "enviado" as const, pideDecision: false, vistoEn: null as string | null };
const VISTO = "2026-12-22T10:00:00.123456+00:00";
check(estadoVisible({ estado: "enviado", pideDecision: true, vistoEn: null }) === "sin_ver", "sin ver manda sobre espera decisión");
check(estadoVisible(base) === "sin_ver", "enviado sin visto: sin ver");
check(estadoVisible({ ...base, vistoEn: VISTO }) === "visto", "enviado y visto: visto");
check(estadoVisible({ ...base, vistoEn: VISTO, pideDecision: true }) === "espera_decision", "visto y pide decisión: espera");
check(estadoVisible({ estado: "aprobado", pideDecision: true, vistoEn: VISTO }) === "aprobado", "aprobado");
check(estadoVisible({ estado: "rechazado", pideDecision: true, vistoEn: VISTO }) === "rechazado", "rechazado");
check(estadoVisible({ estado: "anulado", pideDecision: true, vistoEn: null }) === "anulado", "anulado sin ver: anulado");
igual(ESTADOS_VISIBLES.map((e) => NOMBRE_ESTADO_VISIBLE[e]), ["Sin ver", "Visto", "Espera decisión", "Aprobado", "Rechazado", "Anulado"], "nombres de estados");
igual(TEMAS_AVISO.map((t) => NOMBRE_TEMA[t]), ["Tema general", "Caso de afiliado", "Plata o compras", "Tarea vencida"], "nombres de temas");

// --- accionesPosibles: tabla literal (botones de quien manda | de quien recibe) ---
const TABLA = [
  ["enviado", false, null, "responder anular", "confirmar responder"],
  ["enviado", false, VISTO, "responder anular", "responder"],
  ["enviado", true, null, "responder anular", "confirmar decidir responder"],
  ["enviado", true, VISTO, "responder anular", "decidir responder"],
  ["aprobado", false, null, "responder", "confirmar responder"],
  ["aprobado", false, VISTO, "responder", "responder"],
  ["aprobado", true, null, "responder", "confirmar responder"],
  ["aprobado", true, VISTO, "responder", "responder"],
  ["rechazado", false, null, "responder", "confirmar responder"],
  ["rechazado", false, VISTO, "responder", "responder"],
  ["rechazado", true, null, "responder", "confirmar responder"],
  ["rechazado", true, VISTO, "responder", "responder"],
  ["anulado", false, null, "", ""],
  ["anulado", false, VISTO, "", ""],
  ["anulado", true, null, "", ""],
  ["anulado", true, VISTO, "", ""],
] as const;
const botones = (r: Record<string, boolean>) =>
  ["confirmar", "decidir", "responder", "anular"].filter((n) => r[n]).join(" ");
check(TABLA.length === ESTADOS_AVISO.length * 4, "la tabla cubre todos los casos");
for (const [estado, pideDecision, vistoEn, remitente, destinatario] of TABLA) {
  const a = { estado, pideDecision, vistoEn };
  const caso = `${estado}/${pideDecision ? "pide" : "no pide"}/${vistoEn ? "visto" : "sin ver"}`;
  igual(botones(accionesPosibles(a, "remitente")), remitente, `remitente ${caso}`);
  igual(botones(accionesPosibles(a, "destinatario")), destinatario, `destinatario ${caso}`);
}

// --- validarAvisoNuevo ---
const nuevo = (o: Record<string, unknown> = {}) => ({
  destinatario: OTRO,
  tema: "general",
  titulo: "Consulta inventada",
  detalle: "Detalle inventado",
  pideDecision: false,
  archivos: [],
  ...o,
});
const vn = (o: Record<string, unknown> = {}) => validarAvisoNuevo(nuevo(o), YO);
check(vn().ok, "aviso mínimo válido");
check(vn({ archivos: undefined }).ok, "sin archivos también vale");
for (const entrada of [null, "x", []]) {
  check(errorDe(validarAvisoNuevo(entrada, YO)) === ERROR_GENERICO_AVISOS_DIRECTOS, "sin datos: error genérico");
}
check(errorDe(vn({ destinatario: "azul" })) === E.destinatario_invalido, "destinatario que no es un id");
check(errorDe(vn({ tema: "otro" })) === E.tema_invalido, "tema fuera de la lista");
check(errorDe(vn({ titulo: "ab" })) === E.titulo_invalido, "título de 2");
check(vn({ titulo: "abc" }).ok, "título de 3");
check(vn({ titulo: "a".repeat(120) }).ok, "título de 120");
check(errorDe(vn({ titulo: "a".repeat(121) })) === E.titulo_invalido, "título de 121");
check(vn({ titulo: "😀".repeat(120) }).ok, "título de 120 emojis: cuenta caracteres reales");
check(errorDe(vn({ titulo: "     " })) === E.titulo_invalido, "título de solo espacios");
check(errorDe(vn({ detalle: " \n\t " })) === E.detalle_invalido, "detalle de solo espacios");
check(vn({ detalle: "a" }).ok, "detalle de 1");
check(vn({ detalle: "a".repeat(4000) }).ok, "detalle de 4000");
check(errorDe(vn({ detalle: "a".repeat(4001) })) === E.detalle_invalido, "detalle de 4001");
const conSaltos = vn({ detalle: "  Primera línea\n\nSegunda   línea  " });
check(conSaltos.ok && conSaltos.datos.detalle === "Primera línea\n\nSegunda   línea", "el detalle conserva renglones");
const noBooleano = vn({ pideDecision: "si" });
check(noBooleano.ok && noBooleano.datos.pideDecision === false, "pideDecision solo si es true");
check(vn({ archivos: archivos(5) }).ok, "5 archivos");
check(errorDe(vn({ archivos: archivos(6) })) === E.demasiados_archivos, "6 archivos");
check(errorDe(vn({ archivos: [archivo(1, OTRO)] })) === E.archivos_invalidos, "una ruta de otra carpeta");

// --- validarArchivos ---
check(validarArchivos([archivo(1)], YO, 1).ok, "un archivo propio");
check(errorDe(validarArchivos([archivo(1), archivo(2)], YO, 1)) === E.demasiados_archivos, "dos con máximo 1");
check(errorDe(validarArchivos([archivo(1), archivo(1)], YO, 5)) === E.archivos_invalidos, "repetido");
check(errorDe(validarArchivos("x", YO, 5)) === E.archivos_invalidos, "no es una lista");
check(errorDe(validarArchivos([{ ...archivo(1), extra: 1 }], YO, 5)) === E.archivos_invalidos, "clave de más");
check(errorDe(validarArchivos([{ ...archivo(1), mime: "image/png" }], YO, 5)) === E.archivos_invalidos, "mime y extensión distintos");
check(errorDe(validarArchivos([{ ...archivo(1), mime: "image/svg+xml" }], YO, 5)) === E.archivos_invalidos, "mime no permitido");
check(errorDe(validarArchivos([{ ...archivo(1), nombre: "" }], YO, 5)) === E.archivos_invalidos, "nombre vacío");
check(errorDe(validarArchivos([{ ...archivo(1), ruta: `${YO}/../${uuid(1)}.pdf` }], YO, 5)) === E.archivos_invalidos, "ruta con ..");
check(BUCKET_AVISOS_DIRECTOS === "avisos-directos", "bucket");
check(rutaArchivoAviso(YO, uuid(1), "pdf") === `${YO}/${uuid(1)}.pdf`, "ruta <quien sube>/<uuid>.<ext>");
check(esRutaArchivoAviso(`${YO}/${uuid(1)}.webp`) && !esRutaArchivoAviso(`chats/${uuid(1)}.webp`), "forma de la ruta");

// --- validarRespuesta / decisión / anulación ---
const vr = (texto: unknown, lista: unknown = []) => validarRespuesta({ texto, archivos: lista }, YO);
check(errorDe(vr("")) === E.respuesta_vacia && errorDe(vr("   ")) === E.respuesta_vacia, "respuesta vacía");
check(errorDe(vr(undefined, undefined)) === E.respuesta_vacia, "respuesta sin nada");
const soloArchivo = vr("", [archivo(1)]);
check(soloArchivo.ok && soloArchivo.datos.texto === null, "solo archivo: texto null");
check(vr("hola").ok, "solo texto");
check(vr("hola", [archivo(1)]).ok, "texto y archivo");
check(vr("a".repeat(2000)).ok, "respuesta de 2000");
check(errorDe(vr("a".repeat(2001))) === E.respuesta_larga, "respuesta de 2001");
check(errorDe(vr("hola", archivos(2))) === E.demasiados_archivos, "dos archivos en una respuesta");

const vd = (decision: unknown, motivo?: unknown) => validarDecision({ decision, motivo });
const aprobado = vd("aprobado", "sobra");
check(aprobado.ok && aprobado.datos.motivo === null, "aprobado va sin motivo");
check(errorDe(vd("rechazado")) === E.motivo_obligatorio && errorDe(vd("rechazado", "  ")) === E.motivo_obligatorio, "rechazar pide motivo");
check(vd("rechazado", "a").ok && vd("rechazado", "a".repeat(500)).ok, "motivo de 1 y de 500");
check(errorDe(vd("rechazado", "a".repeat(501))) === E.motivo_largo, "motivo de 501");
check(errorDe(vd("anulado", "x")) === E.decision_invalida, "decisión desconocida");

check(errorDe(validarAnulacion("")) === E.motivo_obligatorio, "anular pide motivo");
check(errorDe(validarAnulacion(undefined)) === E.motivo_obligatorio, "anular sin motivo");
const anulacion = validarAnulacion("  Me equivoqué  ");
check(anulacion.ok && anulacion.datos === "Me equivoqué", "motivo recortado");
check(validarAnulacion("a".repeat(500)).ok && errorDe(validarAnulacion("a".repeat(501))) === E.motivo_largo, "anulación 500/501");

// --- validarFiltros ---
const vacios = validarFiltros({});
igual(vacios.ok && vacios.datos, { tema: null, estado: null, desde: null, hasta: null, texto: null }, "sin filtros: todo null");
const enBlanco = validarFiltros({ tema: "", estado: "", desde: "", hasta: "", texto: "   " });
igual(enBlanco.ok && enBlanco.datos, { tema: null, estado: null, desde: null, hasta: null, texto: null }, "en blanco: todo null");
const llenos = validarFiltros({ tema: "plata", estado: "espera_decision", desde: "2026-12-01", hasta: "2026-12-01", texto: " 100% _x " });
igual(llenos.ok && llenos.datos, { tema: "plata", estado: "espera_decision", desde: "2026-12-01", hasta: "2026-12-01", texto: "100% _x" }, "filtros completos, texto literal");
for (const [caso, entrada] of [
  ["tema", { tema: "x" }],
  ["estado", { estado: "enviado" }],
  ["fecha inexistente", { desde: "2026-02-30" }],
  ["hasta antes de desde", { desde: "2026-12-02", hasta: "2026-12-01" }],
  ["texto de 201", { texto: "a".repeat(201) }],
] as const) {
  check(errorDe(validarFiltros(entrada)) === E.filtro_invalido, `filtro inválido: ${caso}`);
}
check(validarFiltros({ texto: "a".repeat(200) }).ok, "texto de 200");
check(errorDe(validarFiltros(null)) === E.filtro_invalido, "filtros que no son un objeto");

// --- un texto propio para cada código de la migración ---
const sql = readFileSync(new URL("../../supabase/migrations/20261227120000_avisos_directos.sql", import.meta.url), "utf8");
const codigos = [...new Set([...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]))];
check(codigos.length >= 18, `códigos en la migración: ${codigos.length}`);
for (const codigo of codigos) {
  check(typeof E[codigo] === "string" && textoDeErrorAvisoDirecto(`P0001: ${codigo}`) === E[codigo], `texto para ${codigo}`);
}
check(new Set(Object.values(E)).size === Object.keys(E).length, "textos todos distintos");
check(textoDeErrorAvisoDirecto("relation does not exist") === ERROR_GENERICO_AVISOS_DIRECTOS, "error desconocido: genérico");

// --- public/sw.js: destinos conocidos ---
const escuchas: Record<string, (evento: unknown) => void> = {};
let mostrado: { data?: { url?: string } } = {};
const self = {
  addEventListener: (tipo: string, fn: (evento: unknown) => void) => {
    escuchas[tipo] = fn;
  },
  registration: {
    showNotification: (_titulo: string, opciones: typeof mostrado) => {
      mostrado = opciones;
      return Promise.resolve();
    },
  },
};
const codigoSw = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
vm.runInNewContext(codigoSw, { self, URL });
const destinoDe = (url: string) => {
  escuchas.push({ data: { json: () => ({ url }) }, waitUntil: () => {} });
  return mostrado.data?.url;
};
check(destinoDe("/avisos-directos") === "/avisos-directos", "sw: la lista");
check(destinoDe("/avisos-directos/42") === "/avisos-directos/42", "sw: un aviso");
check(destinoDe("/avisos-directosx") === "/tareas", "sw: no acepta /avisos-directosx");
check(destinoDe("/tareas/3") === "/tareas/3", "sw: tareas sigue igual");
check(codigoSw.includes('"portal-sin-conexion-v9"'), "sw: versión de caché v9");

// =====================================================================
// Código de servidor contra un Supabase falso
// =====================================================================
type Respuesta = { data?: unknown; error?: { message: string; code?: string } | null };
type Llamada = { tabla?: string; rpc?: string; args?: unknown; pasos: string[] };

const llamadas: Llamada[] = [];
const respuestas = new Map<string, Respuesta>();
const registros: string[] = [];
const consolaError = console.error;
console.error = (...partes: unknown[]) => void registros.push(partes.map(String).join(" "));

const RPC_DEL_MODULO = new Set([
  "avisos_directos_acceso",
  "avisos_directos_destinatarios",
  "crear_aviso_directo",
  "confirmar_visto_aviso_directo",
  "decidir_aviso_directo",
  "responder_aviso_directo",
  "anular_aviso_directo",
  "marcar_leido_aviso_directo",
  "contar_avisos_directos",
  "listar_avisos_directos",
  "aviso_directo_suscripciones",
]);
const rpcAjenas: string[] = [];

function consulta(clave: string, llamada: Llamada) {
  llamadas.push(llamada);
  let desde = 0;
  const responder = () => {
    const r = respuestas.get(clave) ?? {};
    const data = Array.isArray(r.data) && desde > 0 ? r.data.slice(desde) : (r.data ?? null);
    return { data, error: r.error ?? null };
  };
  const cadena: Record<string, unknown> = {
    then: (bien: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(responder()).then(bien, mal),
    maybeSingle: async () => responder(),
    range: (a: number) => {
      desde = a;
      return cadena;
    },
  };
  for (const paso of ["select", "eq", "order", "in", "limit", "ilike", "like", "or"]) {
    cadena[paso] = (...args: unknown[]) => {
      llamada.pasos.push(`${paso}:${args.map(String).join(",")}`);
      return cadena;
    };
  }
  return cadena;
}

let descarga: { data: Blob | null; error: unknown } = { data: null, error: null };
const enviados: string[] = [];
let fallo: number | null = null;
const dobles = {
  usuario: { id: YO, activo: true, esExterno: false, debeCambiarClave: false },
  exigidos: 0,
  sinSesion: false,
  refrescos: 0,
  rutas: [] as string[],
  despues: [] as (() => Promise<void>)[],
  enviar: async (_sub: unknown, payload: string) => {
    if (fallo !== null) throw Object.assign(new Error("push"), { statusCode: fallo });
    enviados.push(payload);
  },
  supabase: {
    rpc: (nombre: string, args?: unknown) => {
      const llamada = consulta(`rpc:${nombre}`, { rpc: nombre, args, pasos: [] });
      if (RPC_DEL_MODULO.has(nombre)) return llamada;
      rpcAjenas.push(nombre);
      throw new Error(`rpc ajena al módulo: ${nombre}`);
    },
    from: (tabla: string) => consulta(tabla, { tabla, pasos: [] }),
    storage: { from: () => ({ download: async () => descarga }) },
  },
};
(globalThis as unknown as { __dobles: typeof dobles }).__dobles = dobles;
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "publica-de-prueba";
process.env.VAPID_PRIVATE_KEY = "privada-de-prueba";
process.env.VAPID_SUBJECT = "mailto:prueba@example.com";

const acciones = await import("../../src/app/(portal)/avisos-directos/acciones");
const lecturas = await import("../../src/lib/avisos-directos");
const ruta = await import("../../src/app/(portal)/avisos-directos/archivos/[id]/route");

const limpiar = () => {
  llamadas.length = 0;
  registros.length = 0;
  enviados.length = 0;
  respuestas.clear();
  dobles.rutas.length = 0;
  dobles.despues.length = 0;
  dobles.exigidos = 0;
  dobles.refrescos = 0;
  fallo = null;
};
const correrDespues = async () => {
  for (const fn of dobles.despues.splice(0)) await fn();
};
const rpcs = () => llamadas.filter((l) => l.rpc).map((l) => l.rpc);
const argsDe = (nombre: string) => llamadas.find((l) => l.rpc === nombre)?.args;
const filtrosDe = (tabla: string) =>
  llamadas.filter((l) => l.tabla === tabla).flatMap((l) => l.pasos.filter((p) => p.startsWith("eq:")));
const SUSCRIPCION = { data: [{ endpoint: "https://push.example.com/x", p256dh: "p", auth: "a" }] };

// crear
limpiar();
respuestas.set("rpc:crear_aviso_directo", { data: 7 });
respuestas.set("rpc:aviso_directo_suscripciones", SUSCRIPCION);
igual(await acciones.crearAviso(nuevo({ titulo: "  Título reservado  " })), { ok: true, id: 7 }, "crear devuelve el id");
check(dobles.exigidos === 1, "crear exige usuario habilitado");
igual(
  argsDe("crear_aviso_directo"),
  { p_destinatario: OTRO, p_tema: "general", p_titulo: "Título reservado", p_detalle: "Detalle inventado", p_pide_decision: false, p_archivos: [] },
  "parámetros de crear",
);
check(!rpcs().includes("aviso_directo_suscripciones"), "el push no sale antes de responder");
await correrDespues();
check(enviados.length === 1 && !enviados[0].includes("reservado"), "crear manda un push sin contenido");

// errores: solo función y código en los logs
limpiar();
respuestas.set("rpc:crear_aviso_directo", { error: { message: "secreto del detalle", code: "XX000" } });
igual(await acciones.crearAviso(nuevo()), { error: ERROR_GENERICO_AVISOS_DIRECTOS }, "error desconocido: genérico");
igual(registros, ["crear_aviso_directo falló: XX000"], "el log lleva solo función y código");
check(dobles.despues.length === 0, "si falla no hay push");

// la base no devuelve un id que sirva
for (const data of [null, 0, "x"]) {
  limpiar();
  respuestas.set("rpc:crear_aviso_directo", { data });
  igual(await acciones.crearAviso(nuevo()), { error: ERROR_GENERICO_AVISOS_DIRECTOS }, `id devuelto ${data}: error`);
  igual(registros, ["crear_aviso_directo falló: id_invalido"], "queda registro sin contenido");
  check(dobles.despues.length === 0, "sin id no hay push");
}

// las siete acciones: exigen usuario habilitado, y un inactivo no llega a la base
const ACCIONES: [string, () => Promise<{ error?: string }>][] = [
  ["crearAviso", () => acciones.crearAviso(nuevo())],
  ["confirmarVisto", () => acciones.confirmarVisto(7)],
  ["decidirAviso", () => acciones.decidirAviso(7, "aprobado")],
  ["responderAviso", () => acciones.responderAviso(7, { texto: "x" })],
  ["anularAviso", () => acciones.anularAviso(7, "motivo")],
  ["marcarLeido", () => acciones.marcarLeido(7, "2026-12-22T13:45:10.123456+00:00")],
  ["buscarAvisos", () => acciones.buscarAvisos({})],
];
for (const [nombre, accion] of ACCIONES) {
  limpiar();
  respuestas.set("rpc:crear_aviso_directo", { data: 7 });
  await accion();
  check(dobles.exigidos === 1 && llamadas.length > 0, `${nombre}: exige usuario habilitado`);
  limpiar();
  dobles.usuario.activo = false;
  igual(await accion(), { error: E.no_autorizado }, `${nombre}: inactivo`);
  check(dobles.exigidos === 1 && llamadas.length === 0, `${nombre}: inactivo no llega a la base`);
  dobles.usuario.activo = true;
}

// inactivo
limpiar();
dobles.usuario.activo = false;
igual(await acciones.confirmarVisto(7), { error: E.no_autorizado }, "inactivo no hace nada");
check(llamadas.length === 0, "inactivo no llama a la base");
dobles.usuario.activo = true;

// ids inválidos
limpiar();
check((await acciones.confirmarVisto(-1)).error !== undefined, "id inválido");
check((await acciones.anularAviso(1.5, "x")).error !== undefined, "id decimal");
check(llamadas.length === 0, "id inválido no llama a la base");

// visto: sin push
limpiar();
igual(await acciones.confirmarVisto(7), { ok: true, id: 7 }, "confirmar visto");
igual(rpcs(), ["confirmar_visto_aviso_directo"], "RPC de visto");
igual(argsDe("confirmar_visto_aviso_directo"), { p_id: 7 }, "parámetros de visto");
check(dobles.despues.length === 0, "visto no manda push");
check(dobles.rutas.includes("/avisos-directos/7") && dobles.refrescos === 1, "visto refresca");

// decidir: push; transición inválida: refresca para mostrar el estado real
limpiar();
igual(await acciones.decidirAviso(7, "aprobado"), { ok: true, id: 7 }, "decidir");
igual(argsDe("decidir_aviso_directo"), { p_id: 7, p_decision: "aprobado", p_motivo: null }, "parámetros de decidir");
check(dobles.despues.length === 1, "decidir manda push");
limpiar();
respuestas.set("rpc:decidir_aviso_directo", { error: { message: "transicion_invalida", code: "P0001" } });
igual(await acciones.decidirAviso(7, "aprobado"), { error: E.transicion_invalida }, "segunda decisión");
check(dobles.refrescos === 1 && dobles.despues.length === 0, "transición inválida refresca y no manda push");
check(registros.length === 0, "un código conocido no se loguea");

// responder
limpiar();
igual(await acciones.responderAviso(7, { texto: "respuesta", archivos: [archivo(1)] }), { ok: true, id: 7 }, "responder");
igual(argsDe("responder_aviso_directo"), { p_id: 7, p_texto: "respuesta", p_archivos: [archivo(1)] }, "parámetros de responder");
check(dobles.despues.length === 1, "responder manda push");

// anular: push solo si ya lo habían visto
limpiar();
respuestas.set("avisos_directos", { data: { visto_en: null } });
igual(await acciones.anularAviso(7, "  motivo  "), { ok: true, id: 7 }, "anular");
igual(rpcs(), ["anular_aviso_directo"], "RPC de anular");
igual(argsDe("anular_aviso_directo"), { p_id: 7, p_motivo: "motivo" }, "parámetros de anular");
igual(filtrosDe("avisos_directos"), ["eq:id,7"], "anular lee ese aviso");
check(dobles.despues.length === 0, "anular sin ver no manda push");
limpiar();
respuestas.set("avisos_directos", { data: { visto_en: VISTO } });
await acciones.anularAviso(7, "motivo");
check(dobles.despues.length === 1, "anular uno visto manda push");

// marcar leído: la hora viaja exacta
limpiar();
const HORA = "2026-12-22T13:45:10.123456+00:00";
igual(await acciones.marcarLeido(7, HORA), { ok: true, id: 7 }, "marcar leído");
igual(argsDe("marcar_leido_aviso_directo"), { p_id: 7, p_hasta: HORA }, "con microsegundos, sin pasar por Date");
limpiar();
igual(await acciones.marcarLeido(7, null), { ok: true, id: 7 }, "sin novedad no hace nada");
check((await acciones.marcarLeido(7, "ayer")).error !== undefined, "hora mal formada");
check(llamadas.length === 0, "nulo o mal formado no llama a la base");

// push vencido: silencio y sin borrar
for (const status of [404, 410, 500]) {
  limpiar();
  respuestas.set("rpc:aviso_directo_suscripciones", SUSCRIPCION);
  fallo = status;
  igual(await acciones.responderAviso(7, { texto: "x" }), { ok: true, id: 7 }, `push ${status} no frena`);
  await correrDespues();
  igual(registros, status === 500 ? ["push: fallo de envío: 500"] : [], `log del push ${status}`);
  check(!rpcs().includes("borrar_suscripcion_vencida"), `push ${status} no borra suscripciones`);
}

// buscar: todo por RPC
limpiar();
respuestas.set("rpc:listar_avisos_directos", {
  data: [
    { id: "7", soy_remitente: true, remitente_nombre: "Persona A", destinatario_nombre: "Persona B", tema: "plata", titulo: "Inventado", pide_decision: true, estado: "enviado", visto_en: VISTO, creado_en: VISTO, pendiente: false, total: "21" },
  ],
});
const busqueda = await acciones.buscarAvisos({ texto: "  100%  " }, 2);
igual(argsDe("listar_avisos_directos"), { p_tema: null, p_estado: null, p_desde: null, p_hasta: null, p_texto: "100%", p_pagina: 2 }, "los seis parámetros");
check(llamadas.length === 1 && llamadas[0].pasos.length === 0, "sin filtros encadenados ni texto en la URL");
check(busqueda.ok === true && busqueda.total === 21, "total");
igual(busqueda.avisos?.[0], { id: 7, soyRemitente: true, remitenteNombre: "Persona A", destinatarioNombre: "Persona B", tema: "plata", titulo: "Inventado", pideDecision: true, estado: "enviado", vistoEn: VISTO, creadoEn: VISTO, pendiente: false }, "resumen");
limpiar();
igual(await acciones.buscarAvisos({}, 0), { error: E.filtro_invalido }, "página 0");
check(llamadas.length === 0, "filtro inválido no llama a la base");

// getAviso
const FILA = {
  id: "7", remitente_id: OTRO, remitente_nombre: "Persona B", destinatario_id: YO, destinatario_nombre: "Persona A",
  tema: "general", titulo: "Inventado", detalle: "Detalle inventado", pide_decision: false, estado: "enviado",
  visto_en: null, decidido_en: null, motivo: null, novedad_remitente_en: null, novedad_destinatario_en: HORA,
  creado_en: VISTO, actualizado_en: HORA,
};
const FILA_ARCHIVO = { id: uuid(1), mensaje_id: null, nombre: "orden.pdf", mime: "application/pdf", bytes: 10, subido_por: OTRO, creado_en: VISTO };
limpiar();
respuestas.set("avisos_directos", { data: FILA });
respuestas.set("avisos_directos_mensajes", { data: [{ id: "3", autor_id: YO, autor_nombre: "Persona A", texto: null, creado_en: HORA }] });
respuestas.set("avisos_directos_archivos", { data: [FILA_ARCHIVO, { ...FILA_ARCHIVO, id: uuid(2), mensaje_id: "3" }] });
respuestas.set("avisos_directos_eventos", { data: [{ id: "1", tipo: "creado", autor_nombre: "Persona B", creado_en: VISTO }] });
const detalle = await lecturas.getAviso(7);
check(detalle?.miRol === "destinatario" && detalle.novedadEn === HORA, "rol y mi novedad, tal cual");
check(detalle?.archivos.length === 1 && detalle.mensajes[0].archivos.length === 1, "archivos del aviso y de la respuesta");
check(detalle?.eventos[0].tipo === "creado" && detalle.id === 7, "historial");
check(llamadas[0].tabla === "avisos_directos", "el aviso se lee antes que la conversación");
igual(filtrosDe("avisos_directos"), ["eq:id,7"], "el aviso se filtra por id");
for (const tabla of ["avisos_directos_mensajes", "avisos_directos_archivos", "avisos_directos_eventos"]) {
  const filtros = filtrosDe(tabla);
  check(filtros.length > 0 && filtros.every((p) => p === "eq:aviso_id,7"), `${tabla}: solo las de este aviso`);
}
limpiar();
igual(await lecturas.getAviso(7), null, "si no lo ve: null");
check(llamadas.length === 1, "sin aviso no lee nada más");
limpiar();
igual(await lecturas.getAviso(-3), null, "id inválido: null");
limpiar();
respuestas.set("avisos_directos", { data: FILA });
respuestas.set("avisos_directos_mensajes", { error: { message: "secreto", code: "XX001" } });
check(await lecturas.getAviso(7).then(() => false, () => true), "si falla la conversación no muestra un detalle a medias");
check(registros.length === 1 && !registros[0].includes("secreto") && registros[0].includes("getAviso"), "log sin contenido");

// contador, acceso y destinatarios
limpiar();
respuestas.set("rpc:contar_avisos_directos", { data: 3 });
check((await lecturas.contarAvisosDirectos()) === 3, "contador");
respuestas.set("rpc:contar_avisos_directos", { error: { message: "no_autorizado", code: "P0001" } });
check((await lecturas.contarAvisosDirectos()) === 0, "contador: si falla, 0");
respuestas.set("rpc:avisos_directos_acceso", { data: true });
check(await lecturas.tieneAvisosDirectos(dobles.usuario as never), "con acceso");
check(!(await lecturas.tieneAvisosDirectos({ ...dobles.usuario, esExterno: true } as never)), "externo: sin acceso");
respuestas.set("rpc:avisos_directos_acceso", { error: { message: "x", code: "XX002" } });
check(!(await lecturas.tieneAvisosDirectos({ ...dobles.usuario } as never)), "acceso: si falla, false");
respuestas.set("rpc:avisos_directos_destinatarios", { data: [{ id: OTRO, nombre: "Persona B" }] });
igual(await lecturas.getDestinatarios(), [{ id: OTRO, nombre: "Persona B" }], "destinatarios");

// ruta de archivos
const pedir = async (id: string, query = "") =>
  ruta.GET({ nextUrl: new URL(`http://x/a${query}`) } as never, { params: Promise.resolve({ id }) });
const PDF = new TextEncoder().encode("%PDF-1.4 inventado");
limpiar();
respuestas.set("avisos_directos_archivos", { data: { ruta: archivo(1).ruta, nombre: "orden médica.pdf", mime: "application/pdf" } });
descarga = { data: new Blob([PDF]), error: null };
const bien = await pedir(uuid(1));
check(bien.status === 200 && bien.headers.get("Cache-Control") === "private, no-store", "entrega sin caché");
check(bien.headers.get("X-Content-Type-Options") === "nosniff", "nosniff");
check((bien.headers.get("Content-Disposition") ?? "").startsWith("inline;"), "inline");
igual(filtrosDe("avisos_directos_archivos"), [`eq:id,${uuid(1)}`], "la ruta filtra por id");
check(((await pedir(uuid(1), "?descargar=1")).headers.get("Content-Disposition") ?? "").startsWith("attachment;"), "descarga");

// Con la fila y un PDF válido cargados, se cambia de a una cosa.
let bajadas = 0;
dobles.supabase.storage = {
  from: () => ({
    download: async () => {
      bajadas++;
      return descarga;
    },
  }),
};
const sano = { ...dobles.usuario };
for (const [caso, cambio, id] of [
  ["externo", { esExterno: true }, uuid(1)],
  ["inactivo", { activo: false }, uuid(1)],
  ["clave provisoria", { debeCambiarClave: true }, uuid(1)],
  ["id mal formado", {}, "7"],
] as const) {
  llamadas.length = 0;
  bajadas = 0;
  Object.assign(dobles.usuario, sano, cambio);
  check((await pedir(id)).status === 404, `${caso}: 404`);
  check(llamadas.length === 0 && bajadas === 0, `${caso}: no lee la base ni el bucket`);
}
Object.assign(dobles.usuario, sano);
// Sin sesión, getUsuarioActual redirige al login: no se llega a leer nada.
llamadas.length = 0;
bajadas = 0;
dobles.sinSesion = true;
check(await pedir(uuid(1)).then(() => false, (e: Error) => e.message === "redirect:/login"), "sin sesión: al login");
check(llamadas.length === 0 && bajadas === 0, "sin sesión: no lee la base ni el bucket");
dobles.sinSesion = false;
bajadas = 0;
check((await pedir(uuid(1))).status === 200 && bajadas === 1, "de vuelta sano: entrega");

descarga = { data: new Blob(["<svg/>"]), error: null };
check((await pedir(uuid(1))).status === 404, "firma que no coincide: 404");
descarga = { data: null, error: { message: "no" } };
check((await pedir(uuid(1))).status === 404, "Storage rechaza: 404");
descarga = { data: new Blob([PDF]), error: null };
respuestas.clear();
check((await pedir(uuid(1))).status === 404, "sin fila: 404");
check(registros.length === 0, "la ruta no loguea");
igual(rpcAjenas, [], "ninguna RPC fuera del módulo");

// --- pantallas: lógica separada (Task 3) ---
const P = await import("../../src/lib/avisos-directos/pantalla");
const { gruposDelMenu, seccionDe, rutaActivaDelMenu } = await import("../../src/lib/marco/secciones");

check(P.textoCampana(1) === "Tenés 1 aviso directo por atender", "campana en singular");
check(P.textoCampana(3) === "Tenés 3 avisos directos por atender", "campana en plural");

const permisosBase = { esAdmin: true, cargaRecibos: false, habilitaVencidas: false, gestionaCoberturas: false, asignaTareas: false, activo: true, presenciaActiva: false };
const delMenu = (p: object) => gruposDelMenu({ ...permisosBase, ...p }).flatMap((g) => g.secciones);
check(!delMenu({}).some((s) => s.ruta === "/avisos-directos"), "sin permiso no está en el menú (ni siendo admin)");
const enMenu = delMenu({ veAvisosDirectos: true }).find((s) => s.ruta === "/avisos-directos");
igual([enMenu?.titulo, enMenu?.grupo, enMenu?.contador], ["Avisos directos", "Lo mío", "avisosDirectos"], "sección con contador en Lo mío");
check(seccionDe("/avisos-directos/5").titulo === "Avisos directos", "título del encabezado en el detalle");
check(rutaActivaDelMenu("/avisos-directos/nuevo") === "/avisos-directos", "el menú queda marcado");

check(P.idDeRuta("7") === 7, "id de la ruta");
for (const malo of ["0", "-1", "1.5", "1e3", "abc", "", " 7", "99999999999999999999"]) check(P.idDeRuta(malo) === null, `id mal formado: ${malo}`);

// qué se sube y qué se manda al reintentar
const elegido = (clave: string, rpc: ReturnType<typeof archivo> | null = null) => ({ clave, elegido: clave, rpc });
const lista = [elegido("a", archivo(1)), elegido("b")];
igual(P.porSubir(lista).map((a) => a.clave), ["b"], "solo se sube lo que falta");
check(P.paraMandar(lista) === null, "con algo sin subir no se manda");
const completa = P.marcarSubido(lista, "b", archivo(2));
igual(P.paraMandar(completa), [archivo(1), archivo(2)], "se manda todo, en orden");
igual(P.porSubir(completa), [], "al reintentar no se vuelve a subir");
igual(P.paraMandar(completa.filter((a) => a.clave !== "a")), [archivo(2)], "lo quitado no se manda");
igual(P.olvidarSubidos(completa).map((a) => a.rpc), [null, null], "olvidar: se vuelven a subir");
check(P.debeVolverASubir(E.archivo_no_encontrado) && P.debeVolverASubir(E.archivos_invalidos) && P.debeVolverASubir(E.archivo_grande), "archivo perdido o rechazado: se vuelve a subir");
check(!P.debeVolverASubir(E.archivo_usado), "archivo ya cargado: no se vuelve a subir (podría duplicar)");
check(!P.debeVolverASubir(E.demasiados_archivos) && !P.debeVolverASubir(E.respuesta_vacia) && !P.debeVolverASubir(ERROR_GENERICO_AVISOS_DIRECTOS), "otros errores no resuben");
const sumada = P.sumarArchivos([elegido("a")], [elegido("a"), elegido("b"), elegido("c")], 2);
igual([sumada.lista.map((a) => a.clave), sumada.sobran], [["a", "b"], 1], "sin repetidos y hasta el tope");

// histórico
check(!P.hayFiltros({}) && !P.hayFiltros({ tema: "", estado: "", texto: "  " }), "sin filtros");
check(P.hayFiltros({ tema: "plata" }) && P.hayFiltros({ hasta: "2026-12-01" }) && P.hayFiltros({ texto: "x" }), "con filtros");
check(P.tipoVacio({}, 0) === "sin_avisos", "vacío: todavía no hay");
check(P.tipoVacio({ estado: "visto" }, 0) === "sin_resultados", "vacío: sin resultados");
check(P.tipoVacio({}, 3) === null, "con avisos");
check(P.cantidadPaginas(0) === 1 && P.cantidadPaginas(20) === 1 && P.cantidadPaginas(21) === 2, "páginas de a 20");
check(P.paginaFueraDeRango(0, 3) && !P.paginaFueraDeRango(0, 1) && !P.paginaFueraDeRango(45, 3), "página más allá del final");
igual(P.separarPendientes([{ id: 1, pendiente: false }, { id: 2, pendiente: true }]), { pendientes: [{ id: 2, pendiente: true }], resto: [{ id: 1, pendiente: false }] }, "pendientes aparte");
const turnos = P.crearTurnos();
const primero = turnos.nuevo();
const segundo = turnos.nuevo();
check(!turnos.esVigente(primero) && turnos.esVigente(segundo), "vale la última búsqueda pedida");

// después de un error: refrescar solo si trae estado nuevo sin arriesgar lo escrito
check(P.convieneRefrescar(E.transicion_invalida) && P.convieneRefrescar(E.archivo_no_encontrado), "error de la base: se refresca");
check(!P.convieneRefrescar(ERROR_GENERICO_AVISOS_DIRECTOS), "error genérico (algo anda mal): no se refresca");

// pulido: campo que falla, archivo ilegible y paginador
const { TEXTOS_AVISOS_DIRECTOS: TXT } = await import("../../src/lib/avisos-directos/textos");
igual(
  [E.destinatario_invalido, TXT.elegiPersona, E.tema_invalido, E.titulo_invalido, E.detalle_invalido, E.motivo_obligatorio, E.motivo_largo].map(P.campoConError),
  ["destinatario", "destinatario", "tema", "titulo", "detalle", "motivo", "motivo"],
  "cada error señala su campo",
);
check(P.campoConError(ERROR_GENERICO_AVISOS_DIRECTOS) === null && P.campoConError(E.archivo_usado) === null && P.campoConError(null) === null, "sin campo que señalar");
const preparado = await P.prepararSinLanzar(async () => ({ ok: true as const, elegido: "a" }));
igual(preparado, { ok: true, elegido: "a" }, "archivo legible: pasa tal cual");
igual(
  await P.prepararSinLanzar(async () => {
    throw new Error("NotReadableError");
  }),
  { ok: false, error: "No pudimos leer el archivo. Probá elegirlo de nuevo." },
  "archivo ilegible: problema visible",
);
check(P.puedePaginar(2, 3, false) && P.puedePaginar(1, 3, false) && P.puedePaginar(3, 3, false), "página dentro del rango");
check(!P.puedePaginar(0, 3, false) && !P.puedePaginar(4, 3, false) && !P.puedePaginar(2, 3, true), "fuera del rango o buscando: no");

// ajustes del recorrido: errores de campo al escribir y filtros plegados en el celular
check(P.campoConError(E.respuesta_vacia) === "respuesta", "la respuesta vacía es un error de la respuesta");
check(P.errorTrasEditar(E.motivo_obligatorio, "motivo") === null, "al escribir el motivo se va su error");
check(P.errorTrasEditar(E.titulo_invalido, "titulo") === null && P.errorTrasEditar(TXT.elegiPersona, "destinatario") === null, "al corregir un campo se va su error");
check(P.errorTrasEditar(E.respuesta_vacia, "respuesta") === null, "al escribir la respuesta se va su error");
check(P.errorTrasEditar(E.titulo_invalido, "detalle") === E.titulo_invalido, "el error de otro campo sigue");
check(P.errorTrasEditar(ERROR_GENERICO_AVISOS_DIRECTOS, "titulo") === ERROR_GENERICO_AVISOS_DIRECTOS && P.errorTrasEditar(E.transicion_invalida, "motivo") === E.transicion_invalida, "lo que no es de un campo sigue");
check(P.errorTrasEditar(null, "titulo") === null, "sin error, nada");
check(TXT.botonFiltros(false) === "Buscar y filtrar" && TXT.botonFiltros(true) === "Buscar y filtrar (con filtros)", "el botón dice si hay filtros");

// detalle
const NOVEDAD = "2026-12-22T10:00:00.123456+00:00";
check(P.hayQueMarcarLeido({ novedadEn: NOVEDAD, visible: true, enviada: null }), "leído: pestaña visible");
check(!P.hayQueMarcarLeido({ novedadEn: NOVEDAD, visible: false, enviada: null }), "leído: oculta, espera");
check(!P.hayQueMarcarLeido({ novedadEn: null, visible: true, enviada: null }), "leído: sin novedad no");
check(!P.hayQueMarcarLeido({ novedadEn: NOVEDAD, visible: true, enviada: NOVEDAD }), "leído: no repite la misma");
const posibles = { confirmar: false, decidir: true, responder: true, anular: false };
check(P.accionDisponible("aprobar", posibles) && P.accionDisponible("rechazar", posibles) && !P.accionDisponible("anular", posibles), "la confirmación abierta sigue valiendo o no");
const momento = { creadoEn: "c", vistoEn: "v", decididoEn: "d", actualizadoEn: "u", eventos: [{ tipo: "anulado" as const, creadoEn: "an" }], pideDecision: true };
igual(
  [
    P.momentoDelEstado({ ...momento, estado: "enviado", vistoEn: null }),
    P.momentoDelEstado({ ...momento, estado: "enviado" }),
    P.momentoDelEstado({ ...momento, estado: "aprobado" }),
    P.momentoDelEstado({ ...momento, estado: "rechazado" }),
    P.momentoDelEstado({ ...momento, estado: "anulado" }),
  ],
  ["c", "v", "d", "d", "an"],
  "día y hora de cada estado",
);

console.error = consolaError;
console.log(`${ok} pruebas OK, ${fallas} fallas`);
process.exit(fallas ? 1 : 0);
