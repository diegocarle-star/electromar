// Pruebas de las secciones de Avisos directos (tipo de aviso): reglas puras y
// código de servidor contra un Supabase falso. Sin base ni red, todo inventado.
import { register } from "node:module";

register(new URL("../presencia/resolver.mjs", import.meta.url));
register(new URL("./dobles.mjs", import.meta.url));

const { TIPOS_AVISO } = await import("../../src/lib/avisos-directos/tipos");
const X = await import("../../src/lib/avisos-directos/textos");
const P = await import("../../src/lib/avisos-directos/pantalla");
const { validarAvisoNuevo, validarFiltros } = await import("../../src/lib/avisos-directos/validar");
const { ERRORES_AVISOS_DIRECTOS: E } = X;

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

// --- Textos ---
igual(TIPOS_AVISO, ["avance", "alerta", "decision"], "las tres secciones, en orden");
igual(TIPOS_AVISO.map((t) => X.NOMBRE_SECCION[t]), ["Avances", "Bloqueos y alertas", "Decisiones requeridas"], "nombres de las secciones");
igual(TIPOS_AVISO.map((t) => X.NOMBRE_TIPO[t]), ["Avance", "Bloqueo o alerta", "Decisión requerida"], "nombre de cada tipo");
igual(TIPOS_AVISO.map((t) => X.BOTON_ENVIAR[t]), ["Enviar avance", "Enviar alerta", "Pedir decisión"], "botón según el tipo");
for (const mapa of [X.AYUDA_SECCION, X.AYUDA_TIPO, X.EJEMPLO_DETALLE]) check(TIPOS_AVISO.every((t) => mapa[t].length > 10), "cada tipo tiene su texto");
check(X.textoDeErrorAvisoDirecto("tipo_invalido") === "Elegí el tipo de aviso.", "error de tipo");
check(P.campoConError(E.tipo_invalido) === "tipo", "el error de tipo marca su campo");
check(P.errorTrasEditar(E.tipo_invalido, "tipo") === null && P.errorTrasEditar(E.tipo_invalido, "tema") === E.tipo_invalido, "elegir el tipo saca solo su error");

// --- Tarjetas ---
const tarjeta = (o: object) => P.textoDeTarjeta({ tipo: "decision", total: 9, porAtender: 0, porDecidir: 0, enEspera: 0, ...o });
check(tarjeta({}) === "Al día", "tarjeta: nada pendiente, aunque haya avisos");
check(tarjeta({ enEspera: 2 }) === "2 en espera", "tarjeta: quien mandó y espera");
check(tarjeta({ enEspera: 2, porAtender: 1 }) === "1 por atender", "tarjeta: una respuesta sin leer pesa más que la espera");
check(tarjeta({ enEspera: 2, porAtender: 3, porDecidir: 1 }) === "1 por decidir", "tarjeta: decidir va primero");

// --- Grupos de la lista ---
const fila = (id: number, pendiente: boolean, enEspera: boolean) => ({ id, pendiente, enEspera });
const g = P.agruparAvisos([fila(1, true, false), fila(2, true, true), fila(3, false, true), fila(4, false, false)]);
igual([g.porAtender, g.enEspera, g.anteriores].map((x) => x.map((a) => a.id)), [[1, 2], [3], [4]], "grupos: por atender gana, y cada aviso va a uno solo");
igual(P.agruparAvisos([]), { porAtender: [], enEspera: [], anteriores: [] }, "grupos vacíos");

// --- Validar ---
const nuevo = (o: Record<string, unknown> = {}) => ({ destinatario: OTRO, tema: "general", titulo: "Inventado", detalle: "Detalle", ...o });
const vn = (o: Record<string, unknown> = {}) => validarAvisoNuevo(nuevo(o), YO);
for (const tipo of TIPOS_AVISO) {
  const r = vn({ tipo, pideDecision: tipo !== "decision" });
  check(r.ok && r.datos.tipo === tipo && r.datos.pideDecision === (tipo === "decision"), `aviso nuevo ${tipo}: manda el tipo, no la casilla`);
}
for (const malo of ["", "urgente", null, 1, ["avance"]]) check(errorDe(vn({ tipo: malo })) === E.tipo_invalido, `tipo inválido: ${JSON.stringify(malo)}`);
const vieja = vn({ pideDecision: true });
check(vieja.ok && vieja.datos.tipo === undefined && vieja.datos.pideDecision === true, "pestaña vieja, sin tipo: se acepta con la casilla");
const filtro = validarFiltros({ tipo: "alerta" });
check(filtro.ok && filtro.datos.tipo === "alerta", "filtro por sección");
for (const nada of ["", null, undefined]) {
  const r = validarFiltros({ tipo: nada });
  check(r.ok && r.datos.tipo === undefined, "sin sección: todas");
}
check(errorDe(validarFiltros({ tipo: "urgente" })) === E.filtro_invalido, "sección inventada");

// =====================================================================
// Código de servidor contra un Supabase falso
// =====================================================================
type Respuesta = { data?: unknown; error?: { message: string; code?: string } };
const llamadas: { rpc: string; args?: Record<string, unknown> }[] = [];
const respuestas = new Map<string, Respuesta>();
const registros: string[] = [];
const enviados: string[] = [];
const consolaError = console.error;
console.error = (...partes: unknown[]) => void registros.push(partes.map(String).join(" "));

const dobles = {
  usuario: { id: YO, activo: true, esExterno: false, debeCambiarClave: false },
  exigidos: 0,
  refrescos: 0,
  rutas: [] as string[],
  despues: [] as (() => Promise<void>)[],
  enviar: async (_sub: unknown, payload: string) => void enviados.push(payload),
  supabase: {
    rpc: async (rpc: string, args?: Record<string, unknown>) => {
      llamadas.push({ rpc, args });
      return { data: null, error: null, ...respuestas.get(rpc) };
    },
  },
};
(globalThis as unknown as { __dobles: typeof dobles }).__dobles = dobles;
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "publica-de-prueba";
process.env.VAPID_PRIVATE_KEY = "privada-de-prueba";
process.env.VAPID_SUBJECT = "mailto:prueba@example.com";

const acciones = await import("../../src/app/(portal)/avisos-directos/acciones");
const lecturas = await import("../../src/lib/avisos-directos");
const limpiar = () => {
  llamadas.length = 0;
  registros.length = 0;
  respuestas.clear();
};

// crear
const datos = { destinatario: OTRO, tema: "general", titulo: "Título reservado", detalle: "Detalle inventado", archivos: [] };
respuestas.set("crear_aviso_directo", { data: 7 });
respuestas.set("aviso_directo_suscripciones", { data: [{ endpoint: "https://push.example.com/x", p256dh: "p", auth: "a" }] });
check((await acciones.crearAviso({ ...datos, tipo: "alerta" })).ok === true, "crear una alerta");
check(llamadas[0].args?.p_tipo === "alerta" && llamadas[0].args?.p_pide_decision === false, "crear manda el tipo");
for (const fn of dobles.despues.splice(0)) await fn();
check(enviados.length === 1 && !/alerta|bloqueo|avance|reservado/i.test(enviados[0]), "la notificación no dice la sección ni el título");
check(registros.length === 0, "crear no deja registros");
limpiar();
respuestas.set("crear_aviso_directo", { data: 8 });
await acciones.crearAviso({ ...datos, pideDecision: true });
check(!("p_tipo" in JSON.parse(JSON.stringify(llamadas[0].args))) && llamadas[0].args?.p_pide_decision === true, "sin tipo no viaja p_tipo: lo decide la base");
limpiar();
igual(await acciones.crearAviso({ ...datos, tipo: "urgente" }), { error: E.tipo_invalido }, "un tipo inventado no llega a la base");
check(llamadas.length === 0, "sin llamadas");

// buscar
limpiar();
respuestas.set("listar_avisos_directos", {
  data: [{ id: "7", soy_remitente: true, remitente_nombre: "A", destinatario_nombre: "B", tema: "plata", titulo: "Inventado", pide_decision: true, estado: "enviado", visto_en: null, creado_en: "c", pendiente: false, tipo: "decision", en_espera: true, respuestas: 2, total: "1" }],
});
const busqueda = await acciones.buscarAvisos({ tipo: "decision" }, 1);
check(llamadas[0].args?.p_tipo === "decision", "buscar manda la sección por el cuerpo del pedido");
const primero = busqueda.avisos?.[0];
igual([primero?.tipo, primero?.enEspera, primero?.respuestas], ["decision", true, 2], "la fila trae tipo, espera y respuestas");
limpiar();
await acciones.buscarAvisos({ tipo: "" }, 1);
check(!("p_tipo" in JSON.parse(JSON.stringify(llamadas[0].args))), "todas las secciones: sin p_tipo");

// resumen
limpiar();
respuestas.set("resumen_avisos_directos", { data: [{ tipo: "decision", total: 4, por_atender: 2, por_decidir: 1, en_espera: 0 }, { tipo: "avance", total: 3, por_atender: 0, por_decidir: 0, en_espera: 0 }] });
igual(
  await lecturas.getResumenAvisos(),
  [
    { tipo: "avance", total: 3, porAtender: 0, porDecidir: 0, enEspera: 0 },
    { tipo: "alerta", total: 0, porAtender: 0, porDecidir: 0, enEspera: 0 },
    { tipo: "decision", total: 4, porAtender: 2, porDecidir: 1, enEspera: 0 },
  ],
  "resumen: siempre las tres, en orden",
);
limpiar();
respuestas.set("resumen_avisos_directos", { error: { message: "secreto", code: "XX000" } });
igual((await lecturas.getResumenAvisos()).map((r) => r.total), [0, 0, 0], "resumen que falla: en cero");
igual(registros, ["getResumenAvisos: XX000"], "y el registro lleva solo función y código");

// --- Panel de aviso nuevo ---
// Los campos de archivo ocultos son absolutos: si la zona que se desplaza no los contiene, se corre el
// panel entero y el título y la cruz se van de la pantalla.
const css = (await import("node:fs")).readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
const campos = /\n\.avd-form-campos \{([^}]*)\}/.exec(css)?.[1] ?? "";
check(/overflow-y: auto;/.test(campos) && /position: relative;/.test(campos), "panel: la zona que se desplaza contiene los campos ocultos");

console.error = consolaError;
console.log(`${ok} pruebas OK, ${fallas} fallas`);
process.exit(fallas ? 1 : 0);
