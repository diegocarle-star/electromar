// Pruebas unitarias puras de la autorización médica de formularios
// (src/lib/coberturas/formularios/). Sin base ni red. Todo inventado.
import {
  BUCKET_FORMULARIOS,
  esArchivoFormularioSubido,
  esRutaArchivoFormulario,
  rutaArchivoFormulario,
} from "./formularios/archivos";
import { compararMedicacion, esMismaDroga } from "./formularios/comparar";
import {
  codigoErrorFormulario,
  ERRORES_FORMULARIOS,
  ERRORES_FORMULARIOS_EXTRA,
  ESTADOS_SOLICITUD,
  mensajeErrorFormulario,
  NOMBRE_ESTADO_SOLICITUD,
  NOMBRE_RESULTADO_COMPARACION,
  textoCambioDosis,
} from "./formularios/textos";
import type { LineaMedicacionAnterior, MedicamentoDetalle } from "./formularios/tipos";
import {
  claveMedicamento,
  indiceRepetido,
  LIMITES_FORMULARIO,
  MEDICAMENTO_VACIO,
  validarDecision,
  validarEnvio,
  validarMedicamento,
  validarSolicitud,
} from "./formularios/validar";
import { interpretarEnvio, ULTIMA_FECHA_FORMULARIO_EXCEL } from "./importar/formulario";
import { GRAVEDAD } from "./importar/tipos";
import { NOMBRE_PROBLEMA } from "./importar/textos";
import { armarAvisoFormulario } from "./formularios/avisos";
import { hrefBandeja, hrefDetalle, leerBandeja, leerDetalle, esIdSolicitud, paginaDeParametro, paginacion, TAMANO_PAGINA, vistaDeParametro } from "./formularios/bandeja";
import { CODIGOS_SIN_VUELTA, mensajeErrorDecision, resultadoDeParametro, TEXTOS_MEDICO } from "./formularios/medico-textos";
import { rechazadosSinCorregir, textoRechazadosSinCorregir } from "./formularios/rechazados";
import { coincideConHabitual } from "./ia/normalizar";
import { descripcionParaIa } from "./formularios/comparar";
import { armarFilaPadron, filasParaExcel } from "./padron";
import { ERROR_GENERICO, ERRORES_COBERTURAS } from "./textos";
import {
  accionCarga,
  armarHistorial,
  campoDeCodigo,
  erroresDeBorrador,
  erroresDeEnvio,
  erroresDeMedicamento,
  precargarDesdeMedicamentos,
  precargarDesdeVigente,
  separarMedicacion,
  solicitudPendiente,
  type FormularioConFecha,
  type SolicitudFicha,
} from "./formularios/ficha";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else {
    fallas++;
    console.log("FALLA " + mensaje);
  }
};

const UID = "00000000-0000-4000-8000-000000000002";
const OTRO = "00000000-0000-4000-8000-000000000004";
const UUID = "123e4567-e89b-42d3-a456-426614174000";

// --- 1. Textos y códigos ---
check(ESTADOS_SOLICITUD.join() === "pendiente,autorizado,rechazado,cancelado" && ESTADOS_SOLICITUD.every((e) => NOMBRE_ESTADO_SOLICITUD[e]), "hay un nombre para cada estado");
// Todos los códigos que devuelven las RPC de formularios (migración 20261215200000).
const CODIGOS = [
  "no_autorizado", "datos_invalidos", "afiliado_no_encontrado", "afiliado_dado_de_baja", "formulario_en_espera",
  "medicamentos_requeridos", "demasiados_medicamentos", "generico_invalido", "presentacion_requerida", "dosis_invalida",
  "cambio_dosis_requerido", "posologia_invalida", "archivos_requeridos", "demasiados_archivos", "adjunto_invalido",
  "adjunto_no_encontrado", "adjunto_usado", "adjunto_grande", "solicitud_no_encontrada", "solicitud_ya_resuelta",
  "solicitud_propia", "motivo_requerido", "motivo_invalido", "archivo_no_disponible", "medicacion_autorizada",
];
check(CODIGOS.every((c) => ERRORES_FORMULARIOS[c]), "hay un texto para cada código de las RPC de formularios");
check(Object.keys(ERRORES_FORMULARIOS).every((c) => CODIGOS.includes(c)), "no hay textos de códigos que la base no usa");
const todas = [...new Set([...Object.keys(ERRORES_FORMULARIOS), ...Object.keys(ERRORES_COBERTURAS)])];
check(todas.every((a) => todas.every((b) => a === b || !b.includes(a))), "ningún código está contenido en otro, tampoco en los del padrón");
check(codigoErrorFormulario("P0001: solicitud_propia") === "solicitud_propia" && codigoErrorFormulario("algo raro") === null, "codigoErrorFormulario: encuentra el código o null");
check(codigoErrorFormulario("descripcion_invalida") === "descripcion_invalida" && mensajeErrorFormulario("descripcion_invalida") === ERRORES_COBERTURAS.descripcion_invalida, "los códigos del padrón también se traducen");
check(mensajeErrorFormulario("solicitud_ya_resuelta") === ERRORES_FORMULARIOS.solicitud_ya_resuelta && mensajeErrorFormulario("permission denied for function x") === ERROR_GENERICO, "mensajeErrorFormulario: el texto, o el genérico (nunca el error crudo)");
check(textoCambioDosis(true) === "SI" && textoCambioDosis(false) === "NO", "cambio de dosis: SI o NO");

// --- 2. Medicamento: mismos límites que la base ---
const med = (extra: Record<string, unknown> = {}) => ({
  nombreGenerico: "Metformina Ficticia", presentacion: "850 mg x 30 comp.", dosisDiaria: "2 comprimidos",
  cambioDosis: false, posologia: "1 cada 12 horas", ...extra,
});
const errorMed = (extra: Record<string, unknown>) => {
  const v = validarMedicamento(med(extra));
  return v.ok ? null : v.codigo;
};
const bueno = validarMedicamento(med({ nombreGenerico: "  Metformina Ficticia ", posologia: " Antes de\ncenar " }));
check(bueno.ok && JSON.stringify(bueno.datos) === JSON.stringify({
  nombre_generico: "Metformina Ficticia", presentacion: "850 mg x 30 comp.", dosis_diaria: "2 comprimidos", cambio_dosis: false, posologia: "Antes de\ncenar",
}), "un medicamento bueno sale limpio y con las claves de la RPC");
const L = LIMITES_FORMULARIO;
check(L.nombreGenericoMin === 2 && L.nombreGenericoMax === 100 && L.presentacionMax === 90 && L.dosisDiariaMax === 80 && L.posologiaMax === 500 && L.medicamentosMax === 20 && L.archivosMax === 5 && L.motivoMin === 3 && L.motivoMax === 500,
  "los límites son los de la base");
check(L.nombreGenericoMax + 1 + L.presentacionMax <= 200, "nombre y presentación juntos entran en la descripción de la medicación (200)");
for (const [extra, codigo, desc] of [
  [{ nombreGenerico: " " }, "generico_invalido", "sin nombre genérico"],
  [{ nombreGenerico: "A" }, "generico_invalido", "nombre de una letra"],
  [{ nombreGenerico: "x".repeat(101) }, "generico_invalido", "nombre de 101"],
  [{ nombreGenerico: "x".repeat(100) }, null, "nombre de 100"],
  [{ nombreGenerico: "Uno\nDos" }, "generico_invalido", "nombre con salto de línea"],
  [{ presentacion: "" }, "presentacion_requerida", "sin presentación"],
  [{ presentacion: "x".repeat(91) }, "presentacion_requerida", "presentación de 91"],
  [{ dosisDiaria: "\t" }, "dosis_invalida", "sin dosis"],
  [{ dosisDiaria: "x".repeat(81) }, "dosis_invalida", "dosis de 81"],
  [{ cambioDosis: null }, "cambio_dosis_requerido", "sin decir si cambia la dosis"],
  [{ cambioDosis: undefined }, "cambio_dosis_requerido", "cambio de dosis ausente"],
  [{ cambioDosis: "no" }, "cambio_dosis_requerido", "cambio de dosis que no es sí o no"],
  [{ posologia: "" }, "posologia_invalida", "sin posología"],
  [{ posologia: "x".repeat(501) }, "posologia_invalida", "posología de 501"],
  [{ posologia: "ñ".repeat(500) }, null, "posología de 500"],
  [{ dosisDiaria: 2 }, "dosis_invalida", "dosis que no es texto"],
] as [Record<string, unknown>, string | null, string][]) {
  check(errorMed(extra) === codigo, `validarMedicamento: ${desc}`);
}
check(!validarMedicamento(null).ok && !validarMedicamento("x").ok, "validarMedicamento: algo que no es un medicamento");
check(MEDICAMENTO_VACIO.cambioDosis === null && !validarMedicamento(MEDICAMENTO_VACIO).ok, "el formulario vacío arranca sin marcar SI ni NO");

// --- 3. Archivos ---
check(BUCKET_FORMULARIOS === "coberturas-formularios", "el bucket de formularios no es el de los pedidos");
const ruta = rutaArchivoFormulario(UID, UUID, "pdf");
check(ruta === `${UID}/${UUID}.pdf` && esRutaArchivoFormulario(ruta) && esRutaArchivoFormulario(ruta, UID) && !esRutaArchivoFormulario(ruta, OTRO), "la ruta lleva a quien sube, y se controla que sea esa persona");
for (const mala of [`${UID}/${UUID}.svg`, `${UID}/../${UUID}.pdf`, `pedido/1/${UUID}.pdf`, `${UID}/${UUID}.pdf/x`, `${UUID}.pdf`, "", null, 3]) check(!esRutaArchivoFormulario(mala), `ruta inválida: ${String(mala)}`);
const archivo = (extra: Record<string, unknown> = {}) => ({ ruta, nombre: "formulario.pdf", mime: "application/pdf", ...extra });
check(esArchivoFormularioSubido(archivo(), UID), "un archivo subido bien formado");
check(!esArchivoFormularioSubido(archivo(), OTRO) && !esArchivoFormularioSubido(archivo({ mime: "image/png" }), UID) && !esArchivoFormularioSubido(archivo({ nombre: "" }), UID)
  && !esArchivoFormularioSubido(archivo({ extra: 1 }), UID) && !esArchivoFormularioSubido(null, UID) && !esArchivoFormularioSubido([], UID), "rechaza el de otra persona, otro tipo, sin nombre, con claves de más y lo que no es un objeto");

// --- 4. Solicitud completa ---
const sol = (extra: Record<string, unknown> = {}) => ({ afiliadoId: 7, medicamentos: [med()], archivos: [archivo()], ...extra });
const s1 = validarSolicitud(sol(), UID);
check(s1.ok && s1.datos.p_afiliado_id === 7 && s1.datos.p_medicamentos.length === 1 && s1.datos.p_archivos[0].ruta === ruta, "una solicitud buena sale con los parámetros de cob_enviar_formulario");
const errorSol = (extra: Record<string, unknown>) => {
  const v = validarSolicitud(sol(extra), UID);
  return v.ok ? null : v;
};
check(errorSol({ afiliadoId: 0 })?.codigo === "datos_invalidos" && errorSol({ afiliadoId: "7" })?.codigo === "datos_invalidos", "afiliado inválido");
check(errorSol({ medicamentos: [] })?.codigo === "medicamentos_requeridos" && errorSol({ medicamentos: Array(21).fill(med()) })?.codigo === "demasiados_medicamentos" && errorSol({ medicamentos: Array(20).fill(med()) }) === null, "de 1 a 20 medicamentos");
check(errorSol({ archivos: [] })?.codigo === "archivos_requeridos" && errorSol({ archivos: Array(6).fill(archivo()) })?.codigo === "demasiados_archivos", "de 1 a 5 archivos");
check(errorSol({ archivos: [archivo(), archivo()] })?.codigo === "adjunto_usado" && errorSol({ archivos: [archivo({ ruta: "x" })] })?.codigo === "adjunto_invalido", "archivo repetido o mal formado");
check(errorSol({ medicamentos: "x" })?.codigo === "datos_invalidos" && errorSol({ archivos: null })?.codigo === "datos_invalidos" && !validarSolicitud(null, UID).ok, "listas que no son listas");
const segundo = errorSol({ medicamentos: [med(), med({ posologia: "" })] });
check(segundo?.codigo === "posologia_invalida" && segundo.indice === 1 && segundo.error === ERRORES_FORMULARIOS.posologia_invalida, "dice cuál medicamento está mal");

// --- 5. Decisión ---
const dec = (autoriza: unknown, motivo: unknown) => {
  const v = validarDecision(autoriza, motivo);
  return v.ok ? JSON.stringify(v.datos) : v.codigo;
};
check(dec(true, "  ") === '{"p_autoriza":true,"p_motivo":null}' && dec(true, null) === '{"p_autoriza":true,"p_motivo":null}', "autorizar va sin motivo");
check(dec(false, " Falta la firma ") === '{"p_autoriza":false,"p_motivo":"Falta la firma"}', "rechazar con motivo, limpio");
check(dec(false, "") === "motivo_requerido" && dec(false, null) === "motivo_requerido" && dec(false, "no") === "motivo_requerido" && dec(false, "x".repeat(501)) === "motivo_invalido", "el motivo del rechazo es obligatorio, de 3 a 500");
check(dec(null, "x") === "datos_invalidos" && dec("si", null) === "datos_invalidos" && dec(true, "un motivo") === "datos_invalidos", "decisión inválida");

// --- 6. Comparación con la medicación anterior ---
let idMed = 0;
const nuevo = (nombre: string, presentacion: string, dosis: string, cambio = false, posologia = "1 por día"): MedicamentoDetalle => ({
  id: ++idMed, nombre_generico: nombre, presentacion, dosis_diaria: dosis, cambio_dosis: cambio, posologia,
});
const deForm = (nombre: string, presentacion: string, dosis: string, posologia = "1 por día"): LineaMedicacionAnterior => ({
  descripcion: `${nombre} ${presentacion}`, nombre_generico: nombre, presentacion, dosis_diaria: dosis, posologia, cantidad_mensual: null,
});
const deArea = (descripcion: string): LineaMedicacionAnterior => ({ descripcion, nombre_generico: null, presentacion: null, dosis_diaria: null, posologia: null, cantidad_mensual: 1 });

const sinAnterior = compararMedicacion([nuevo("Metformina", "850 mg", "2")], null);
check(!sinAnterior.hayAnterior && sinAnterior.filas[0].resultado === "nuevo" && sinAnterior.filas[0].anterior === null && !sinAnterior.filas[0].noCoincideCambioDosis && sinAnterior.suspendidos.length === 0, "sin medicación anterior: todo es nuevo y no avisa nada");

const c = compararMedicacion(
  [nuevo("METFORMINA", "850 mg", "3", true), nuevo("Enalapril", "10 MG", "1"), nuevo("Losartán", "100 mg", "1"), nuevo("Aspirina", "100 mg", "1")],
  { origen: "formulario", autorizada_en: "2026-06-01T12:00:00Z", lineas: [deForm("Metformina", "850 mg", "2"), deForm("Enalapril", "10 mg", "1 "), deForm("Losartan", "50 mg", "1"), deForm("Atenolol", "50 mg", "1")] },
);
check(c.hayAnterior && c.filas.length === 4, "una fila por medicamento, en su orden");
check(c.filas[0].resultado === "cambia" && c.filas[0].cambios.join() === "dosis_diaria" && c.filas[0].anterior?.dosis_diaria === "2" && !c.filas[0].noCoincideCambioDosis, "cambia la dosis y lo declara: cambia, sin aviso");
check(c.filas[1].resultado === "igual" && c.filas[1].cambios.length === 0, "mayúsculas y espacios no son un cambio");
check(c.filas[2].resultado === "cambia" && c.filas[2].cambios.join() === "presentacion", "misma droga con otra presentación (sin tildes)");
check(c.filas[3].resultado === "nuevo" && c.filas[3].anterior === null, "una droga que no estaba es nueva");
check(c.suspendidos.length === 1 && c.suspendidos[0].nombre_generico === "Atenolol", "lo que estaba y no viene queda como suspendido");

const aviso = (cambio: boolean, dosis: string) => compararMedicacion([nuevo("Metformina", "850 mg", dosis, cambio)], { origen: "formulario", autorizada_en: null, lineas: [deForm("Metformina", "850 mg", "2")] }).filas[0].noCoincideCambioDosis;
check(aviso(false, "3") && aviso(true, "2") && !aviso(true, "3") && !aviso(false, "2"), "avisa si dice NO y la dosis cambió, o si dice SI y es la misma");

const dosPres = compararMedicacion(
  [nuevo("Insulina", "300 UI", "1"), nuevo("Insulina", "100 UI", "1")],
  { origen: "formulario", autorizada_en: null, lineas: [deForm("Insulina", "100 UI", "1"), deForm("Insulina", "300 UI", "1")] },
);
check(dosPres.filas.every((f) => f.resultado === "igual") && dosPres.suspendidos.length === 0, "con dos presentaciones de la misma droga, empareja primero las exactas");
const unaSola = compararMedicacion([nuevo("Insulina", "100 UI", "1"), nuevo("Insulina", "300 UI", "1")], { origen: "formulario", autorizada_en: null, lineas: [deForm("Insulina", "100 UI", "1")] });
check(unaSola.filas[0].resultado === "igual" && unaSola.filas[1].resultado === "nuevo", "una línea anterior se usa una sola vez");

const area = compararMedicacion([nuevo("Metformina", "850 mg x 30", "2", true), nuevo("Insulina", "100 UI", "1")], { origen: "area", autorizada_en: null, lineas: [deArea("METFORMINA 850 MG"), deArea("Insulina glargina 100 UI")] });
check(area.filas[0].resultado === "sin_dosis_previa" && !area.filas[0].noCoincideCambioDosis && area.filas[0].anterior?.descripcion === "METFORMINA 850 MG", "contra lo cargado por el área (sin dosis): no se puede comparar la dosis y no avisa");
check(area.filas[1].resultado === "nuevo" && area.suspendidos.length === 1, "un nombre que coincide solo en parte no es la misma droga");
check((["nuevo", "igual", "cambia", "sin_dosis_previa"] as const).every((x) => NOMBRE_RESULTADO_COMPARACION[x]), "hay un nombre para cada resultado");

// Mismos casos que private.cob_medicacion_misma_droga (pruebas/permisos).
for (const [descripcion, nombre, presentacion, esperado] of [
  ["METFORMINA FICTICIA 850 MG", "Metformina Ficticia", "850 mg x 30", true],
  ["Metformina Ficticia", "metformina  ficticia", "x", true],
  ["Metformina Ficticia 850", "Metformina Ficticia", "x", true],
  ["Metformina Ficticia 1,5mg/ml", "Metformina Ficticia", "x", true],
  ["Metformina Ficticia comprimidos", "Metformina Ficticia", "comprimidos", true],
  ["Metformina Ficticia comprimidos", "Metformina Ficticia", "850 mg", false],
  ["Insulina Ficticia Combinada", "Insulina Ficticia", "100 UI", false],
  ["Insulina", "Insulina Ficticia", "100 UI", false],
  ["Insulina Ficticia 100 rara", "Insulina Ficticia", "x", false],
] as [string, string, string, boolean][]) check(esMismaDroga(deArea(descripcion), nombre, presentacion) === esperado, `esMismaDroga: "${descripcion}" vs "${nombre}" = ${esperado}`);

// --- 7. La lectura de recetas con IA reconoce la medicación autorizada ---
const habitual = (descripcion: string, generico: string | null) => [{ afiliadoId: 1, drogaId: null, descripcion: descripcionParaIa(descripcion, generico), cantidadMensual: null }];
check(coincideConHabitual({ descripcion: "Enalapril 10 mg", drogaId: null }, habitual("Enalapril 10 mg x 30 comp.", "Enalapril")), "IA: la autorizada se compara por su genérico (la presentación no hace diferencia)");
check(!coincideConHabitual({ descripcion: "Losartán 50 mg", drogaId: null }, habitual("Enalapril 10 mg x 30 comp.", "Enalapril")), "IA: otra droga sigue avisando");
check(descripcionParaIa("METFORMINA 850", null) === "METFORMINA 850", "IA: la que cargó el área va como siempre");

// --- 8. La ficha del afiliado: historial, botón de carga, medicación autorizada y errores por campo ---
const medF = (id: number, nombre: string, extra: Partial<MedicamentoDetalle> = {}): MedicamentoDetalle => ({
  id, nombre_generico: nombre, presentacion: "10 mg x 30", dosis_diaria: "1 comprimido", cambio_dosis: false, posologia: "Cada 24 horas", ...extra,
});
const solF = (id: number, estado: SolicitudFicha["estado"], extra: Partial<SolicitudFicha> = {}): SolicitudFicha => ({
  id, estado, cargadoPor: "Operadora Ficticia", cargadoEn: `2026-0${id}-01T12:00:00+00:00`, decididoPor: null, decididoEn: null,
  motivoRechazo: null, canceladoPor: null, canceladoEn: null, formularioId: null, medicamentos: [medF(id * 10, "Enalapril Ficticio")], archivos: [], ...extra,
});
const viejo = (id: number, fecha: string, cargadoEn: string): FormularioConFecha => ({ id, fecha, cargadoPorNombre: "Alguien", cargadoEn });

const autorizada = solF(2, "autorizado", { decididoPor: "Dra. Ficticia", decididoEn: "2026-02-03T15:00:00+00:00", formularioId: 51 });
const rechazada = solF(3, "rechazado", { decididoPor: "Dra. Ficticia", decididoEn: "2026-03-02T15:00:00+00:00", motivoRechazo: "Falta la firma" });
const pendiente = solF(4, "pendiente");
const cancelada = solF(1, "cancelado", { canceladoPor: "Operadora Ficticia", canceladoEn: "2026-01-02T12:00:00+00:00" });
const historial = armarHistorial(
  [cancelada, autorizada, rechazada, pendiente],
  [viejo(51, "2026-02-03", "2026-02-03T15:00:00+00:00"), viejo(7, "2025-09-10", "2025-09-11T09:00:00+00:00")],
);
check(historial.length === 5, "historial: 4 solicitudes + 1 formulario viejo (el que creó la autorización no se repite)");
check(historial.map((e) => (e.tipo === "solicitud" ? `s${e.solicitud.id}` : `v${e.formulario.id}`)).join(",") === "s4,s3,s2,s1,v7", "historial: del más nuevo al más viejo, el viejo al final");
const entradaAutorizada = historial.find((e) => e.tipo === "solicitud" && e.solicitud.id === 2);
check(entradaAutorizada?.tipo === "solicitud" && entradaAutorizada.fecha === "2026-02-03", "historial: la autorizada lleva la fecha del formulario que creó");
const entradaPendiente = historial.find((e) => e.tipo === "solicitud" && e.solicitud.id === 4);
check(entradaPendiente?.tipo === "solicitud" && entradaPendiente.fecha === null, "historial: la pendiente no tiene fecha de vigencia");
check(armarHistorial([], []).length === 0, "historial: vacío");
check(solicitudPendiente([cancelada, autorizada])?.id === undefined && solicitudPendiente([autorizada, pendiente])?.id === 4, "solicitudPendiente: la única pendiente, o ninguna");

check(accionCarga({ activo: true, hayPendiente: false, estado: "sin_formulario" }).etiqueta === "Cargar formulario", "accionCarga: sin formulario se carga");
check(accionCarga({ activo: true, hayPendiente: false, estado: "sin_dato" }).etiqueta === "Cargar formulario", "accionCarga: sin fecha se carga");
for (const e of ["vigente", "por_vencer", "vencido"] as const) check(accionCarga({ activo: true, hayPendiente: false, estado: e }).etiqueta === "Renovar formulario", `accionCarga: ${e} se renueva`);
check(accionCarga({ activo: true, hayPendiente: false, estado: "vigente" }).puede && accionCarga({ activo: true, hayPendiente: false, estado: "vigente" }).motivoBloqueo === null, "accionCarga: se puede y no hay motivo");
const conPendiente = accionCarga({ activo: true, hayPendiente: true, estado: "vencido" });
check(!conPendiente.puede && /esperando al médico/.test(conPendiente.motivoBloqueo ?? ""), "accionCarga: con uno pendiente no se puede y explica por qué");
const deBaja = accionCarga({ activo: false, hayPendiente: true, estado: "vigente" });
check(!deBaja.puede && /de baja/.test(deBaja.motivoBloqueo ?? ""), "accionCarga: dado de baja no se puede (y gana sobre el pendiente)");

const lineas = [
  { id: 1, descripcion: "Metformina 850", origen: "area" as const, solicitudMedicamentoId: null },
  { id: 2, descripcion: "Enalapril Ficticio 10 mg x 30", origen: "formulario" as const, solicitudMedicamentoId: 20 },
  { id: 3, descripcion: "Linea huérfana", origen: "formulario" as const, solicitudMedicamentoId: 999 },
];
const sep = separarMedicacion(lineas, [cancelada, autorizada, rechazada]);
check(sep.delArea.length === 1 && sep.delArea[0].id === 1, "separarMedicacion: lo del área queda editable");
check(sep.autorizadas.length === 2 && sep.autorizadas[0].linea.id === 2, "separarMedicacion: lo autorizado va aparte");
check(sep.autorizadas[0].autorizadoEn === "2026-02-03T15:00:00+00:00" && sep.autorizadas[0].autorizadoPor === "Dra. Ficticia" && sep.autorizadas[0].medicamento?.nombre_generico === "Enalapril Ficticio", "separarMedicacion: con fecha, médico y datos del formulario");
check(sep.autorizadas[1].medicamento === null && sep.autorizadas[1].autorizadoEn === null, "separarMedicacion: si no se encuentra el medicamento, igual va como autorizada sin datos");

const precargaRechazada = precargarDesdeMedicamentos([medF(1, "Losartán Ficticio", { cambio_dosis: true })]);
check(precargaRechazada.length === 1 && precargaRechazada[0].nombreGenerico === "Losartán Ficticio" && precargaRechazada[0].cambioDosis === true && precargaRechazada[0].dosisDiaria === "1 comprimido", "precarga desde un rechazado: conserva todo, también el cambio de dosis");
const precargaVigente = precargarDesdeVigente(sep.autorizadas, sep.delArea);
check(precargaVigente.length === 3 && precargaVigente.every((m) => m.cambioDosis === null), "precarga desde la vigente: el cambio de dosis queda sin elegir");
check(precargaVigente[0].nombreGenerico === "Enalapril Ficticio" && precargaVigente[0].presentacion === "10 mg x 30" && precargaVigente[0].posologia === "Cada 24 horas", "precarga desde la vigente: la autorizada trae sus datos");
check(precargaVigente[2].nombreGenerico === "Metformina 850" && precargaVigente[2].dosisDiaria === "" && precargaVigente[2].posologia === "", "precarga desde la vigente: la del área trae solo la descripción");
const larga = precargarDesdeVigente([], [{ id: 9, descripcion: "x".repeat(150), origen: "area", solicitudMedicamentoId: null }]);
check([...larga[0].nombreGenerico].length === LIMITES_FORMULARIO.nombreGenericoMax, "precarga desde la vigente: la descripción larga se corta al máximo del genérico");
check(precargarDesdeVigente([], Array.from({ length: 25 }, (_, i) => ({ id: i, descripcion: `Med ${i}`, origen: "area" as const, solicitudMedicamentoId: null }))).length === LIMITES_FORMULARIO.medicamentosMax, "precarga desde la vigente: no pasa de 20");

const buenoF = { nombreGenerico: "Enalapril", presentacion: "10 mg", dosisDiaria: "1 comp.", cambioDosis: false, posologia: "Cada 24 h" };
check(Object.keys(erroresDeMedicamento(buenoF)).length === 0, "erroresDeMedicamento: uno completo no tiene errores");
const malo = erroresDeMedicamento({ ...MEDICAMENTO_VACIO });
check(Object.keys(malo).sort().join(",") === "cambioDosis,dosisDiaria,nombreGenerico,posologia,presentacion", "erroresDeMedicamento: uno vacío marca los cinco campos");
check(malo.cambioDosis === ERRORES_FORMULARIOS.cambio_dosis_requerido && malo.nombreGenerico === ERRORES_FORMULARIOS.generico_invalido, "erroresDeMedicamento: con el texto de la base");
check(Object.keys(erroresDeMedicamento({ ...buenoF, posologia: "  " })).join(",") === "posologia", "erroresDeMedicamento: un campo en blanco marca solo ese");
check(Object.keys(erroresDeMedicamento({ ...buenoF, nombreGenerico: "a\nb" })).join(",") === "nombreGenerico", "erroresDeMedicamento: un salto de línea en el genérico no pasa");

const borradorOk = erroresDeBorrador([buenoF, buenoF], 1);
check(!borradorOk.hayErrores && borradorOk.medicamentos === null && borradorOk.archivos === null, "erroresDeBorrador: completo no tiene errores");
const sinNada = erroresDeBorrador([], 0);
check(sinNada.hayErrores && sinNada.medicamentos === ERRORES_FORMULARIOS.medicamentos_requeridos && sinNada.archivos === ERRORES_FORMULARIOS.archivos_requeridos, "erroresDeBorrador: sin medicamentos ni archivos");
const dosMal = erroresDeBorrador([buenoF, { ...buenoF, dosisDiaria: "" }], 2);
check(dosMal.hayErrores && Object.keys(dosMal.porMedicamento[0]).length === 0 && dosMal.porMedicamento[1].dosisDiaria !== undefined, "erroresDeBorrador: marca qué medicamento está mal");
check(erroresDeBorrador(Array.from({ length: 21 }, () => buenoF), 1).medicamentos === ERRORES_FORMULARIOS.demasiados_medicamentos, "erroresDeBorrador: más de 20 medicamentos");
check(erroresDeBorrador([buenoF], 6).archivos === ERRORES_FORMULARIOS.demasiados_archivos, "erroresDeBorrador: más de 5 archivos");

for (const [codigo, campo] of [
  ["generico_invalido", "nombreGenerico"], ["presentacion_requerida", "presentacion"], ["dosis_invalida", "dosisDiaria"],
  ["cambio_dosis_requerido", "cambioDosis"], ["posologia_invalida", "posologia"], ["medicamentos_requeridos", "medicamentos"],
  ["demasiados_medicamentos", "medicamentos"], ["archivos_requeridos", "archivos"], ["adjunto_invalido", "archivos"],
  ["adjunto_grande", "archivos"], ["formulario_en_espera", "general"], ["algo_desconocido", "general"],
] as const) check(campoDeCodigo(codigo) === campo, `campoDeCodigo: ${codigo} -> ${campo}`);

// --- 9. Padrón y bandeja: marca de "pendiente de autorización" (un confidencial sigue con su código) ---
const afiliadoF = { id: 1, dni: "30111222", apellidoNombre: "Perez, Ana Ficticia", esConfidencial: false, codigoConfidencial: null, obraSocialId: null, circuito: "estandar" as const, activo: true, formularioSinFecha: false };
const conMarca = armarFilaPadron(afiliadoF, { obraSocial: null, programas: [], fechaFormulario: null, pendiente: true }, "2026-12-15");
const sinMarca = armarFilaPadron(afiliadoF, { obraSocial: null, programas: [], fechaFormulario: null }, "2026-12-15");
check(conMarca.pendiente && !sinMarca.pendiente, "padrón: pendiente se marca solo si viene dicho");
const confidencialF = armarFilaPadron({ ...afiliadoF, esConfidencial: true, codigoConfidencial: "FMXYZ" }, { obraSocial: null, programas: [], fechaFormulario: null, pendiente: true }, "2026-12-15");
check(confidencialF.pendiente && confidencialF.nombre === "FMXYZ" && confidencialF.dni === null && !JSON.stringify(confidencialF).includes("Ficticia"), "padrón: un confidencial pendiente sigue con su código, sin nombre ni DNI");
const excelF = filasParaExcel([conMarca, sinMarca]);
check(excelF[0]["Pendiente de autorización"] === "Sí" && excelF[1]["Pendiente de autorización"] === "No", "Excel: columna de pendiente de autorización");

// --- 10. Tarea 3: dos medicamentos iguales ---
const unico = { nombreGenerico: "Metformina Ficticia", presentacion: "850 mg x 30 comp.", dosisDiaria: "2 comprimidos", posologia: "1 cada 12 horas" };
const iguales = { ...unico, nombreGenerico: "  METFORMINA   ficticia ", presentacion: "850 MG x 30 comp.", posologia: "1 cada 12 horás" };
check(claveMedicamento(unico) === claveMedicamento({ ...iguales, posologia: "1 cada 12 horas" }), "claveMedicamento: sin distinguir mayúsculas, tildes ni espacios");
check(indiceRepetido([unico, { ...unico, nombreGenerico: "Otra" }, { ...unico, posologia: "cada 8 horas" }]) === null, "indiceRepetido: cambiar un solo dato ya no es repetido");
check(indiceRepetido([unico, iguales]) === 1 && indiceRepetido([unico, { ...unico, dosisDiaria: "3" }, { ...unico, dosisDiaria: "3" }]) === 2, "indiceRepetido: marca el segundo igual (desde 0)");
check(indiceRepetido([]) === null && indiceRepetido([unico]) === null, "indiceRepetido: vacío o uno solo, no hay repetido");
const dosIguales = validarEnvio({ afiliadoId: 1, medicamentos: [med(), med({ nombreGenerico: "METFORMINA FICTICIA" })], archivos: [archivo()] }, UID);
check(!dosIguales.ok && dosIguales.codigo === "medicamento_repetido" && dosIguales.indice === 1 && dosIguales.error === ERRORES_FORMULARIOS_EXTRA.medicamento_repetido,
  "validarEnvio: dos medicamentos iguales dan medicamento_repetido, con el índice y su texto");
check(validarEnvio({ afiliadoId: 1, medicamentos: [med(), med({ posologia: "otra posología" })], archivos: [archivo()] }, UID).ok, "validarEnvio: la misma droga con otra posología pasa");
check(!validarEnvio({ afiliadoId: 0, medicamentos: [], archivos: [] }, UID).ok && validarEnvio({ afiliadoId: 1, medicamentos: [med()], archivos: [archivo()] }, UID).ok, "validarEnvio: mantiene los controles de validarSolicitud");
const repetidoF = erroresDeEnvio([buenoF, { ...buenoF, nombreGenerico: "ENALAPRIL " }], 1);
check(repetidoF.hayErrores && repetidoF.medicamentos === ERRORES_FORMULARIOS_EXTRA.medicamento_repetido && !erroresDeEnvio([buenoF, { ...buenoF, dosisDiaria: "2 comp." }], 1).hayErrores, "erroresDeEnvio: avisa del medicamento repetido antes de enviar");
check(erroresDeEnvio([], 0).medicamentos === ERRORES_FORMULARIOS.medicamentos_requeridos && erroresDeEnvio([buenoF], 1).hayErrores === false, "erroresDeEnvio: conserva los avisos de erroresDeBorrador");
check(campoDeCodigo("medicamento_repetido") === "medicamentos", "campoDeCodigo: medicamento_repetido va con la lista de medicamentos");
check(codigoErrorFormulario("P0001: medicamento_repetido") === "medicamento_repetido" && mensajeErrorFormulario("medicamento_repetido") === ERRORES_FORMULARIOS_EXTRA.medicamento_repetido, "el código nuevo se reconoce y se traduce");
const todasConExtra = [...new Set([...Object.keys(ERRORES_FORMULARIOS), ...Object.keys(ERRORES_FORMULARIOS_EXTRA), ...Object.keys(ERRORES_COBERTURAS)])];
check(todasConExtra.every((a) => todasConExtra.every((b) => a === b || !b.includes(a))), "con los códigos sumados, ninguno está contenido en otro");

// --- 11. Tarea 3: el Excel solo carga fechas hasta el 15/12/2026 ---
check(ULTIMA_FECHA_FORMULARIO_EXCEL === "2026-12-15", "el corte del Excel es el 15/12/2026");
const envioHasta = interpretarEnvio("SI 15/12/2026", "2027-02-01");
check(envioHasta.estado === "con_fecha" && envioHasta.fecha === "2026-12-15", "el 15/12/2026 todavía entra como formulario con fecha");
const envioDespues = interpretarEnvio("SI 16/12/2026", "2027-02-01");
check(envioDespues.estado === "sin_fecha" && envioDespues.fecha === null && envioDespues.problema === "fecha_posterior_al_corte", "el 16/12/2026 queda sin fecha y se avisa");
check(interpretarEnvio("SI actual 12/26", "2027-02-01").estado === "con_fecha" && interpretarEnvio("SI actual 01/27", "2027-02-01").problema === "fecha_posterior_al_corte", "mes/año: diciembre 2026 vale el día 1; enero 2027 ya es posterior");
check(interpretarEnvio("SI actual 01/27", "2026-12-15").problema === "fecha_futura", "una fecha futura sigue siendo futura antes que posterior al corte");
check(GRAVEDAD.fecha_posterior_al_corte === "aviso" && !!NOMBRE_PROBLEMA.fecha_posterior_al_corte, "el aviso de fecha posterior al corte no bloquea y tiene texto");

// --- 12. Bandeja del médico ---
check(vistaDeParametro("revisados") === "revisados" && vistaDeParametro("x") === "pendientes" && vistaDeParametro(undefined) === "pendientes", "vista: solo pendientes o revisados");
check(paginaDeParametro("3") === 3 && paginaDeParametro("0") === 1 && paginaDeParametro("-2") === 1 && paginaDeParametro("1e3") === 1 && paginaDeParametro(undefined) === 1 && paginaDeParametro("99999") === 1, "página: entera y positiva, si no la primera");
const pg = paginacion(45, 2);
check(pg.paginas === 3 && pg.desde === TAMANO_PAGINA && pg.hayAnterior && pg.haySiguiente, "paginación: 45 filas son 3 páginas de 20");
check(paginacion(0, 1).paginas === 1 && paginacion(0, 1).desde === 0 && paginacion(10, 9).pagina === 1 && paginacion(45, 9).pagina === 3, "paginación: sin filas es 1 página y una página de más baja a la última");
check(hrefBandeja("pendientes") === "/autorizaciones" && hrefBandeja("revisados", 2) === "/autorizaciones?vista=revisados&pagina=2" && hrefBandeja("pendientes", 1, "autorizado") === "/autorizaciones?resultado=autorizado", "direcciones de la bandeja: sin datos y sin parámetros de más");
check(hrefDetalle(7) === "/autorizaciones/7" && esIdSolicitud("12") && !esIdSolicitud("0") && !esIdSolicitud("1a") && !esIdSolicitud(5), "el detalle se identifica solo por el número de la solicitud");
check(resultadoDeParametro("autorizado") === "autorizado" && resultadoDeParametro("rechazado") === "rechazado" && resultadoDeParametro("<b>") === null, "resultado de la decisión: solo los dos conocidos");
check(leerBandeja({ total: 1, filas: [] })?.total === 1 && leerBandeja(null) === null && leerBandeja({ total: "x", filas: [] }) === null && leerBandeja({ total: 1 }) === null, "leerBandeja: la forma esperada o null");
check(leerDetalle({ solicitud: {}, afiliado: {}, medicamentos: [{}] })?.archivos.length === 0 && leerDetalle({ solicitud: {}, afiliado: {}, medicamentos: [] }) === null && leerDetalle("x") === null, "leerDetalle: la forma esperada o null");
check(TEXTOS_MEDICO.tarjetaPendientes(1) === "1 pendiente" && TEXTOS_MEDICO.tarjetaPendientes(3) === "3 pendientes", "tarjeta: singular y plural");
check(TEXTOS_MEDICO.confirmarAutorizar("2027-06-15").includes("15/06/2027"), "autorizar dice hasta cuándo va a valer");
check(mensajeErrorDecision("afiliado_dado_de_baja") !== ERRORES_FORMULARIOS.afiliado_dado_de_baja && mensajeErrorDecision("afiliado_dado_de_baja").includes("autorizar"), "un afiliado de baja se explica para quien autoriza, no para quien carga");
check(mensajeErrorDecision("motivo_requerido") === ERRORES_FORMULARIOS.motivo_requerido && mensajeErrorDecision("raro") === ERROR_GENERICO, "los demás códigos y el error desconocido siguen igual");
check(["solicitud_ya_resuelta", "solicitud_no_encontrada", "solicitud_propia"].every((c) => CODIGOS_SIN_VUELTA.has(c)) && !CODIGOS_SIN_VUELTA.has("motivo_requerido"), "qué errores dejan solo la vuelta a la lista");

// --- 13. Avisos push ---
for (const tipo of ["nuevo", "autorizado", "rechazado"] as const) {
  const a = armarAvisoFormulario(tipo);
  check(a.tag === `formulario-${tipo}` && !/\d/.test(a.url) && !/\d/.test(a.body), `aviso ${tipo}: sin ids ni datos de salud`);
}
check(armarAvisoFormulario("nuevo").title === "Hay un formulario para autorizar" && armarAvisoFormulario("nuevo").url === "/autorizaciones", "aviso al médico: título y bandeja");
check(armarAvisoFormulario("autorizado").title === "Un formulario fue autorizado" && armarAvisoFormulario("rechazado").title === "Un formulario fue rechazado" && armarAvisoFormulario("rechazado").url === "/coberturas/vencimientos", "aviso al área: título y pantalla sin el afiliado");

// --- 14. Rechazados que esperan corrección ---
const solR = (id: number, afiliado_id: number, estado: SolicitudFicha["estado"], decidido_en: string | null = null) => ({ id, afiliado_id, estado, decidido_en });
const lista = [
  solR(1, 10, "rechazado", "2026-12-01T10:00:00Z"), solR(2, 10, "pendiente"), // 10 ya reenvió
  solR(3, 11, "rechazado", "2026-11-20T10:00:00Z"), // 11 sigue sin corregir (el más viejo)
  solR(4, 12, "autorizado", "2026-12-02T10:00:00Z"), solR(5, 12, "rechazado", "2026-12-05T10:00:00Z"), // 12: rechazado después de autorizar
  solR(6, 13, "rechazado", "2026-12-03T10:00:00Z"), solR(7, 13, "pendiente"), solR(8, 13, "cancelado"), // 13: el pendiente ya está en el circuito
  solR(9, 14, "rechazado", "2026-12-04T10:00:00Z"), solR(10, 14, "cancelado"), // 14: cancelado no cuenta, sigue el rechazo
];
const rech = rechazadosSinCorregir(lista);
check(rech.map((r) => r.afiliadoId).join() === "11,14,12" && rech[0].solicitudId === 3, "rechazados: los de su última solicitud sin cancelar, el más viejo primero");
check(rechazadosSinCorregir([]).length === 0 && !JSON.stringify(rech).includes("Ficticia"), "rechazados: sin solicitudes no hay aviso y no lleva nombres");
check(textoRechazadosSinCorregir(1).startsWith("1 formulario") && textoRechazadosSinCorregir(2).startsWith("2 formularios"), "rechazados: singular y plural");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
