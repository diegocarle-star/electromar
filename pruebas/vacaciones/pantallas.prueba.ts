// Cuentas y textos de las pantallas de Vacaciones (sin base ni red). Todo inventado.
import { register } from "node:module";

register(new URL("./resolver.mjs", import.meta.url));

const P = await import("../../src/lib/vacaciones/pantalla");
const { ERRORES_VACACIONES: ERRORES, TEXTOS_VACACIONES: TEXTOS } = await import("../../src/lib/vacaciones/textos");
const { refrescarVacaciones } = await import("../../src/lib/vacaciones/servidor");

let ok = 0;
let fallas = 0;
const igual = (a: unknown, b: unknown, m: string) => {
  if (JSON.stringify(a) === JSON.stringify(b)) ok++;
  else {
    fallas++;
    console.log(`FALLA ${m} (dio ${JSON.stringify(a)})`);
  }
};

// --- singular, plural y saldo negativo ---
igual([P.diasTexto(1), P.diasTexto(2), P.diasTexto(0)], ["1 día", "2 días", "0 días"], "singular y plural");
igual(P.saldoTexto(14), "14 días", "saldo positivo");
igual(P.saldoTexto(-3), "Pasado por 3 días", "saldo negativo con texto");
igual(P.saldoTexto(-1), "Pasado por 1 día", "pasado por un solo día");
igual([P.ajusteTexto(3), P.ajusteTexto(-1)], ["+3 días", "−1 día"], "ajuste con signo");

// --- saldo que quedaría ---
const saldo = { disponible: 14, pendientes: 4 };
igual(P.saldoQueQuedaria(saldo, 5, "pedir"), 5, "pedir: disponible − pendientes − días");
igual(P.saldoQueQuedaria(saldo, 5, "aprobar"), 9, "aprobar: disponible − días");
igual(P.saldoQueQuedaria({ disponible: 2, pendientes: 0 }, 5, "pedir"), -3, "puede quedar negativo");
igual(P.saldoQueQuedaria({ disponible: null, pendientes: 0 }, 5, "pedir"), null, "sin saldo no hay número");

// --- ingreso (por período) ---
igual(P.estadoIngreso(null, 2026), "falta", "sin fecha de ingreso");
igual(P.estadoIngreso("2027-01-01", 2026), "futuro", "ingresa después del 31/12 del período");
igual(P.estadoIngreso("2026-12-31", 2026), "ok", "el 31/12 todavía cuenta");
igual(P.estadoIngreso("2027-01-01", 2027), "ok", "el período siguiente sí");

// --- año de la URL ---
const HOY = "2026-12-22";
igual(P.aniosElegibles(HOY), [2026, 2027], "de 2026 al año que viene");
igual(P.aniosElegibles("2029-03-01"), [2026, 2027, 2028, 2029, 2030], "crece con el calendario");
igual(P.anioDeLaUrl(undefined, HOY), 2026, "sin año: el período en curso");
igual(P.anioDeLaUrl(undefined, "2026-05-01"), 2026, "antes de 2026 no hay período");
igual(P.anioDeLaUrl(undefined, "2028-05-01"), 2027, "antes de octubre es el anterior");
igual(P.anioDeLaUrl("2027", HOY), 2027, "año válido");
igual(P.anioDeLaUrl("1999", HOY), 2026, "se recorta por abajo");
igual(P.anioDeLaUrl("9999", HOY), 2027, "se recorta por arriba");
for (const raro of ["abc", "2027.5", "", " 2027", "2e3"]) igual(P.anioDeLaUrl(raro, HOY), 2026, `año raro ${JSON.stringify(raro)}`);
igual(P.anioDeLaUrl(["2027", "2026"], HOY), 2026, "repetido en la URL: se ignora");

// --- filtros del historial ---
const ID = "11111111-2222-3333-4444-555555555555";
igual(P.filtrosDeLaUrl({ persona: ID, anio: "2027", estado: "aprobada" }, HOY), { persona: ID, anio: 2027, estado: "aprobada" }, "válidos");
igual(P.filtrosDeLaUrl({ persona: "Ana", anio: "x", estado: "borrada" }, HOY), {}, "lo inválido se ignora");
igual(P.filtrosDeLaUrl({ anio: "1999" }, HOY), { anio: 2026 }, "el año se recorta");
igual(P.filtrosDeLaUrl({}, HOY), {}, "sin filtros");

// --- campo numérico: vacío nunca es 0 ---
igual([P.enteroDe("0"), P.enteroDe("-7"), P.enteroDe(" 12 ")], [0, -7, 12], "enteros");
for (const raro of ["", " ", "1.5", "1,5", "abc", "1e2", "--1"]) igual(P.enteroDe(raro), null, `no es entero: ${JSON.stringify(raro)}`);

// --- buscador ---
const gente = [{ nombre: "Ángela Pérez" }, { nombre: "Beto Gómez" }];
igual(P.filtrarPorNombre(gente, "angela").length, 1, "sin tildes ni mayúsculas");
igual(P.filtrarPorNombre(gente, "GOMEZ")[0]?.nombre, "Beto Gómez", "por apellido");
igual(P.filtrarPorNombre(gente, "  ").length, 2, "vacío muestra todo");

// --- la ficha también se refresca ---
const doble = { rutas: [] as string[], despues: [], enviados: [] };
(globalThis as unknown as { __doble: typeof doble }).__doble = doble;
refrescarVacaciones();
igual(doble.rutas.includes("/(portal)/admin/vacaciones/personas/[id]"), true, "refresca la ficha");

// --- menú y campana ---
const { gruposDelMenu, seccionDe } = await import("../../src/lib/marco/secciones");
const N = await import("../../src/lib/novedades");
const permisos = {
  esAdmin: false,
  cargaRecibos: false,
  habilitaVencidas: false,
  gestionaCoberturas: false,
  asignaTareas: false,
  activo: true,
  presenciaActiva: false,
};
const delMenu = (esAdmin: boolean) =>
  gruposDelMenu({ ...permisos, esAdmin })
    .flatMap((g) => g.secciones)
    .find((s) => s.ruta === "/admin/vacaciones");
igual(delMenu(false), undefined, "un empleado no ve Vacaciones en Administración");
igual([delMenu(true)?.titulo, delMenu(true)?.contador], ["Vacaciones", "vacacionesPendientes"], "el admin sí, con contador");
igual(seccionDe("/admin/vacaciones/personas").titulo, "Vacaciones", "las subpantallas son de la sección");

const aviso = { id: 7, estado: "aprobada" as const, cargada: false, instante: "2026-12-20T12:00:00Z", desde: "2027-01-04", hasta: "2027-01-17" };
const clave = "vacaciones:7:aprobada:2026-12-20T12:00:00.000Z";
igual(N.claveDeVacaciones(aviso), clave, "clave del aviso propio");
const sinNada = {
  hoy: HOY,
  ahora: "2026-12-22T12:00:00Z",
  cumpleanos: [],
  efemerides: [],
  comunicados: [],
  respuestasNuevas: 0,
  tareas: { porVencer: [], vencidas: [], habilitadas: [], vencidasAdmin: [], tardeAdmin: [], paraHabilitar: [], vencimientos: { hoy: 0, vencidas: 0 } },
  mensajesTareas: { mias: 0, admin: 0, asignadas: 0 },
  horasExtra: {
    resolucionesUsuario: [],
    pendientesRendir: [],
    mensajesNuevosMios: 0,
    pendientesAdmin: [],
    rendicionesRecientes: [],
    mensajesNuevosAdmin: 0,
  },
  inasistencias: { pendientesAdmin: 0, propios: [] },
  permisos: { pendientesAdmin: 0, propios: [] },
  vacaciones: { pendientesAdmin: 0, propios: [] },
  avisosDirectos: 0,
  fallo: false,
};
igual(N.cantidadHoy(sinNada), 0, "sin vacaciones no suma");
const conAvisos = { ...sinNada, vacaciones: { pendientesAdmin: 3, propios: [aviso] } };
igual(N.cantidadHoy(conAvisos), 2, "una fila de pendientes y una por aviso propio");
igual(N.clavesDeHoy(conAvisos), [clave], "solo lo propio se marca leído");

// --- ronda 1: qué período se muestra y qué se anticipa ---
const base = { perfilId: ID, corresponden: 14, trabajados: null, trabajadosAMano: false, ajustes: 0, aprobados: 0, pendientes: 4, disponible: 14 };
const s26 = { ...base, anio: 2026, fechaIngreso: "2020-03-01" };
const s27 = { ...base, anio: 2027, fechaIngreso: "2020-03-01", disponible: 21, pendientes: 0 };
igual(P.periodoAMostrar([s26, s27], HOY)?.anio, 2026, "el período en curso");
igual(P.periodoAMostrar([{ ...s26, fechaIngreso: "2027-03-01" }, { ...s27, fechaIngreso: "2027-03-01" }], HOY)?.anio, 2027, "si en este todavía no ingresó, el siguiente");
igual(P.periodoAMostrar([{ ...s26, fechaIngreso: "2026-12-28", corresponden: 0, disponible: 0 }], HOY), undefined, "ingreso futuro sin nada: sin ceros sueltos");
igual(P.periodoAMostrar([{ ...s26, fechaIngreso: null }], HOY), undefined, "sin fecha no hay período");

const enero = P.anticiparPedido([s26, s27], "2027-01-04", "2027-01-08");
igual([enero?.anio, enero?.dias, enero?.queda], [2026, 5, 5], "pedir: resta los pendientes del período de la fecha");
const octubre = P.anticiparPedido([s26, s27], "2027-10-04", "2027-10-08");
igual([octubre?.anio, octubre?.disponible, octubre?.queda], [2027, 21, 16], "fechas de otro período: su saldo");
igual(P.anticiparPedido([s26], "2027-01-04", ""), null, "sin las dos fechas no hay nada que mostrar");
const antes = P.anticiparPedido([{ ...s26, fechaIngreso: "2027-03-01" }], "2027-01-04", "2027-01-08");
igual([antes?.sinIngreso, antes?.queda], [true, null], "período sin ingreso: sin números");
igual(P.anticiparAprobacion(s26, 5), { disponible: 14, queda: 9 }, "aprobar no resta los pendientes");
igual(P.anticiparAprobacion(null, 5), null, "sin saldo (persona inactiva)");
igual(P.anticiparAprobacion({ ...s26, disponible: null }, 5), null, "sin fecha de ingreso");

igual(P.sinNumeros(s26), false, "con saldo se muestra");
igual(P.sinNumeros({ ...s26, fechaIngreso: null, disponible: null }), true, "sin fecha, sin números");
igual(P.sinNumeros({ ...s26, fechaIngreso: "2027-03-01", disponible: 0 }), true, "antes de ingresar y en cero");
igual(P.sinNumeros({ ...s26, fechaIngreso: "2027-03-01", disponible: -2 }), false, "antes de ingresar pero con algo cargado");

igual(P.avisoDeIngreso(s26, HOY), null, "ingreso pasado: sin aviso");
igual(P.avisoDeIngreso({ ...s26, fechaIngreso: "2026-12-28" }, HOY), "futuro", "ingresa dentro del período");
igual(P.avisoDeIngreso({ ...s26, fechaIngreso: "2027-03-01" }, HOY), "periodo", "uno solo: el del período");

// --- ronda 1: el foco va al campo que está mal ---
const conError = (desde: string, hasta: string, error: string = ERRORES.fechas_invalidas) =>
  P.campoConError({ desde, hasta }, error, HOY, { porOtro: false });
igual(conError("", ""), "desde", "falta Desde");
igual(conError("2027-01-10", ""), "hasta", "falta Hasta");
igual(conError("2027-01-10", "2027-01-05"), "hasta", "Hasta anterior");
igual(conError("2026-12-01", "2027-01-05"), "desde", "Desde en el pasado");
igual(conError("2027-12-01", "2027-12-30"), "hasta", "Hasta más de un año adelante");
igual(conError("2027-01-10", "2027-01-15", ERRORES.observaciones_largas), "observaciones", "observaciones largas");

// --- ronda 1: el motivo escrito no desaparece en silencio ---
const escrito = { abierto: true, motivo: "  ya hay gente  ", envioPropio: false };
igual(P.motivoPerdido(escrito), "ya hay gente", "la tarjeta desaparece mientras escribía");
igual(P.motivoPerdido({ ...escrito, envioPropio: true }), null, "salió bien lo propio");
igual(P.motivoPerdido({ ...escrito, abierto: false }), null, "formulario cerrado");
igual(P.motivoPerdido({ ...escrito, motivo: "   " }), null, "nada escrito");

// --- ronda 1: textos ---
igual(P.enteroDe("+3"), 3, "un ajuste se puede escribir con +");
igual([P.enteroDe("+"), P.enteroDe("+-3")], [null, null], "signos sueltos no");
igual(TEXTOS.noAlcanza(P.diasTexto(3)), "No alcanza el saldo. Quedaría pasado por 3 días.", "sin mayúscula a mitad de frase");

// --- ronda 1: "Cargada por" se decide por id ---
const cadena = (filas: unknown[]) => {
  const q: unknown = new Proxy({}, { get: (_, clave) => (clave === "range" ? (desde: number) => Promise.resolve({ data: filas.slice(desde), error: null }) : () => q) });
  return q;
};
const fila = (id: number, cargado_por: string) => ({ id, perfil_id: ID, anio: 2026, desde: "2027-01-10", hasta: "2027-01-16", dias: 7, estado: "aprobada", cargado_por, cargado_por_nombre: "Nombre viejo" });
(doble as unknown as { cliente: unknown }).cliente = {
  from: (tabla: string) => cadena(tabla === "perfiles" ? [{ id: ID, usuario: "ana", nombre: "Nombre nuevo" }] : [fila(1, ID), fila(2, "otro-id")]),
};
const { getHistorialVacaciones } = await import("../../src/lib/vacaciones");
igual((await getHistorialVacaciones()).map((p) => p.cargadoPorOtro), [false, true], "cargada por otro según el id, no el nombre");

// --- convenio 108/75: de dónde salen los días de más ---
const enConvenio = { ...s26, convenio: true, corresponden: 16, domingos: 2 };
igual(P.convenioTexto({ ...s26, convenio: false, domingos: 0 }), null, "fuera del convenio no se dice nada");
igual(P.convenioTexto(enConvenio), "Convenio 108/75: 14 días de la tabla más 2 domingos.", "se explica la suma");
igual(P.convenioTexto({ ...enConvenio, corresponden: 8, domingos: 1 }), "Convenio 108/75: 7 días de la tabla más 1 domingo.", "un solo domingo");
igual(P.convenioTexto({ ...enConvenio, corresponden: 6, domingos: 0 }), "Convenio 108/75: con menos de 7 días no se suman domingos.", "sin domingos se explica por qué");
igual(P.convenioTexto({ ...enConvenio, corresponden: null, domingos: 0 }), null, "sin fecha de ingreso no hay cuenta");
igual(P.convenioTexto({ ...enConvenio, fechaIngreso: "2027-03-01", corresponden: 0, domingos: 0 }), null, "si todavía no ingresó no hay cuenta");

// --- sin fecha de ingreso se puede pedir y conceder, siempre con aviso (29/12) ---
const { readFileSync } = await import("node:fs");
const sinFecha = { ...s26, fechaIngreso: null, corresponden: null, disponible: null };
igual(P.faltaIngreso(sinFecha), true, "falta la fecha de ingreso");
igual(P.faltaIngreso(s26), false, "con fecha no falta");
igual(P.faltaIngreso({ ...s26, fechaIngreso: "2027-03-01" }), false, "una fecha futura está cargada");
igual(P.faltaIngreso(null), false, "de una persona inactiva no se dice que falte");
igual(P.exitoConAviso("Listo.", true), `Listo. ${TEXTOS.recordarIngreso}`, "al conceder sin fecha, se recuerda cargarla");
igual(P.exitoConAviso("Listo.", false), "Listo.", "con fecha, el mensaje de siempre");
const conSaldo = (nombre: string, saldo: unknown) => ({ perfilId: nombre, nombre, saldo });
igual(P.personasSinIngreso([conSaldo("a", sinFecha), conSaldo("b", s26), conSaldo("c", sinFecha)] as never), 2, "cuántas personas faltan");
igual(TEXTOS.faltanIngresos(1), "A 1 persona le falta la fecha de ingreso: el portal no puede calcular sus días ni controlar su saldo.", "falta una");
igual(TEXTOS.faltanIngresos(3), "A 3 personas les falta la fecha de ingreso: el portal no puede calcular sus días ni controlar su saldo.", "faltan varias");
igual(/ped/i.test(TEXTOS.faltaIngreso) && /administrador/.test(TEXTOS.faltaIngreso), true, "al empleado se le dice que puede pedir igual y quién decide");
igual(/no se pueden pedir|antes de sumarle/.test(JSON.stringify(ERRORES) + TEXTOS.faltaIngreso + TEXTOS.faltaSuIngreso), false, "ya no se dice que haya que esperar la fecha");

const pantalla = (archivo: string) => readFileSync(new URL(`../../src/components/vacaciones/${archivo}.tsx`, import.meta.url), "utf8");
igual(/disabled=\{[^}]*sinIngreso/.test(pantalla("form-pedido")), false, "la falta de fecha no traba el botón");
for (const archivo of ["form-pedido", "pendiente"]) {
  igual([/<AvisoFaltaIngreso/.test(pantalla(archivo)), /faltaIngreso\(/.test(pantalla(archivo))], [true, true], `${archivo}: avisa que falta la fecha`);
}

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
