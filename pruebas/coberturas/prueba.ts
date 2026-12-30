// Pruebas de las funciones puras de Coberturas especiales (sin base ni red).
// Todos los datos son INVENTADOS: nombres, DNI y CUIL de mentira.
import {
  claseSemaforo,
  DIAS_AVISO,
  diasEntre,
  diasRestantes,
  esFecha,
  estadoCronicidad,
  MESES_VIGENCIA,
  sumarMeses,
  vencimientoFormulario,
} from "./cronicidad";
import {
  codigoDeError,
  cuilCoincideConDni,
  dniDeCuil,
  esCuilValido,
  esDniValido,
  largo,
  LIMITES,
  limpiar,
  mensajeDeError,
  normalizarCuil,
  normalizarDni,
  validarAfiliado,
  validarFechaFormulario,
  validarMedicacion,
} from "./validar";
import {
  armarBandeja,
  armarFilaPadron,
  contarAtencion,
  contarPorEstado,
  esAnteriorAlVigente,
  FILTROS_VACIOS,
  filasParaExcel,
  filtrarPadron,
  formularioVigente,
  nombreArchivoExcel,
  ordenarFormularios,
  parsearNumero,
  textoVencimiento,
  type FilaPadron,
} from "./padron";
import { fechaCorta, formatoCuil, formatoDni, nombreVisible } from "./formato";
import {
  CIRCUITOS,
  CONDICIONES,
  ERRORES_COBERTURAS,
  ESTADOS_CRONICIDAD,
  NOMBRE_CIRCUITO,
  NOMBRE_CONDICION,
  NOMBRE_ESTADO_CRONICIDAD,
  NOMBRE_PROGRAMA,
  NOMBRE_RECUPERO_SUR,
  PROGRAMAS,
  RECUPEROS_SUR,
  TEXTOS,
} from "./textos";
import { armarImportacion } from "./importar/armar";
import { interpretarEnvio } from "./importar/formulario";
import { separarCodigo } from "./importar/fila";
import { partirEnLotes, MAX_BYTES_LOTE, TAMANO_LOTE, TOPE_LOTE_BASE } from "./importar/lotes";
import { ubicarColumnas } from "./importar/hojas";
import { validarLote } from "./importar/validar-lote";
import { normalizarObraSocial } from "./importar/obras-sociales";
import { ERRORES_IMPORTACION, NOMBRE_GRAVEDAD, NOMBRE_PROBLEMA, textoDeCodigo, TEXTOS_IMPORTAR } from "./importar/textos";
import { GRAVEDAD, TIPOS_PROBLEMA } from "./importar/tipos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- fechas ---
check(esFecha("2026-08-31"), "esFecha: una fecha real");
check(!esFecha("2026-02-30"), "esFecha: el 30 de febrero no existe");
check(!esFecha("2026-13-01"), "esFecha: el mes 13 no existe");
check(!esFecha("31/08/2026"), "esFecha: solo AAAA-MM-DD");
check(!esFecha(""), "esFecha: vacío no");
check(esFecha("2028-02-29") && !esFecha("2027-02-29"), "esFecha: 29/02 solo en años bisiestos");

// --- sumar meses: igual que Postgres (fecha + interval '6 months'), pegado a fin de mes ---
check(sumarMeses("2026-01-15", 6) === "2026-07-15", "sumarMeses: mitad de mes");
check(sumarMeses("2026-08-31", 6) === "2027-02-28", "sumarMeses: 31/08 + 6 meses = 28/02 (año común)");
check(sumarMeses("2027-08-31", 6) === "2028-02-29", "sumarMeses: 31/08 + 6 meses = 29/02 (año bisiesto)");
check(sumarMeses("2026-08-30", 6) === "2027-02-28", "sumarMeses: 30/08 + 6 meses = 28/02");
check(sumarMeses("2026-08-29", 6) === "2027-02-28", "sumarMeses: 29/08 + 6 meses = 28/02 (año común)");
check(sumarMeses("2027-08-29", 6) === "2028-02-29", "sumarMeses: 29/08 + 6 meses = 29/02 (año bisiesto)");
check(sumarMeses("2026-12-31", 6) === "2027-06-30", "sumarMeses: 31/12 + 6 meses = 30/06");
check(sumarMeses("2026-07-31", 6) === "2027-01-31", "sumarMeses: cruza de año");
check(sumarMeses("2028-02-29", 6) === "2028-08-29", "sumarMeses: desde un 29/02");
check(MESES_VIGENCIA === 6 && DIAS_AVISO === 30, "constantes: 6 meses de vigencia y aviso a 30 días");
check(vencimientoFormulario("2026-03-10") === "2026-09-10", "vencimiento: fecha + 6 meses");

// --- días ---
check(diasEntre("2026-12-01", "2026-12-31") === 30, "diasEntre: 30 días");
check(diasEntre("2026-12-31", "2026-12-01") === -30, "diasEntre: negativo hacia atrás");
check(diasEntre("2027-02-28", "2027-03-01") === 1, "diasEntre: fin de febrero común");
check(diasEntre("2028-02-28", "2028-03-01") === 2, "diasEntre: fin de febrero bisiesto");
check(diasEntre("2026-03-28", "2026-03-30") === 2, "diasEntre: sin corrimiento por horarios de verano");

// --- estado de cronicidad (vence = fecha + 6 meses) ---
// Formulario del 02/06/2026 -> vence el 02/12/2026.
const F = "2026-06-02";
check(vencimientoFormulario(F) === "2026-12-02", "el formulario de prueba vence el 02/12/2026");
check(estadoCronicidad(F, "2026-11-01") === "vigente", "31 días antes: vigente");
check(estadoCronicidad(F, "2026-11-02") === "por_vencer", "30 días antes: por vencer");
check(estadoCronicidad(F, "2026-12-01") === "por_vencer", "1 día antes: por vencer");
check(estadoCronicidad(F, "2026-12-02") === "por_vencer", "el día del vencimiento todavía no está vencido");
check(estadoCronicidad(F, "2026-12-03") === "vencido", "el día siguiente: vencido");
check(estadoCronicidad(F, "2027-06-01") === "vencido", "mucho después: vencido");
check(estadoCronicidad(F, "2026-06-02") === "vigente", "recién cargado: vigente");
check(estadoCronicidad("2026-08-31", "2027-02-28") === "por_vencer", "31/08 vence el 28/02: ese día, por vencer");
check(estadoCronicidad("2026-08-31", "2027-03-01") === "vencido", "31/08 vence el 28/02: el 01/03, vencido");
check(estadoCronicidad("2027-08-31", "2028-02-29") === "por_vencer", "bisiesto: el 29/02, por vencer");
check(estadoCronicidad("2027-08-31", "2028-03-01") === "vencido", "bisiesto: el 01/03, vencido");
check(estadoCronicidad(null, "2026-12-02") === "sin_formulario", "sin fecha y sin marca: sin formulario");
check(estadoCronicidad(null, "2026-12-02", true) === "sin_dato", "sin fecha pero con 'SI': sin dato");
check(estadoCronicidad(F, "2026-11-01", true) === "vigente", "con fecha, la marca 'sin fecha' no cuenta");

check(diasRestantes(F, "2026-11-02") === 30, "diasRestantes: 30");
check(diasRestantes(F, "2026-12-02") === 0, "diasRestantes: 0 el día del vencimiento");
check(diasRestantes(F, "2026-12-05") === -3, "diasRestantes: negativo si ya venció");
check(diasRestantes(null, "2026-12-05") === null, "diasRestantes: null sin formulario");

check(claseSemaforo("vigente") === "verde", "semáforo: vigente en verde");
check(claseSemaforo("por_vencer") === "amarillo", "semáforo: por vencer en amarillo");
check(claseSemaforo("vencido") === "rojo", "semáforo: vencido en rojo");
check(claseSemaforo("sin_dato") === "amarillo", "semáforo: sin dato en amarillo (hay que completarlo)");
check(claseSemaforo("sin_formulario") === "gris", "semáforo: sin formulario en gris");

// --- DNI ---
check(normalizarDni(" 30.111.222 ") === "30111222", "normalizarDni: saca puntos y espacios");
check(esDniValido("30111222") && esDniValido("2911122"), "DNI de 8 y de 7 dígitos");
check(!esDniValido("123456"), "DNI de 6 dígitos no");
check(!esDniValido("123456789"), "DNI de 9 dígitos no");
check(!esDniValido("01234567"), "DNI que empieza con 0 no");
check(!esDniValido("3011122a"), "DNI con letras no");
check(!esDniValido("30.111.222"), "DNI sin normalizar no");

// --- CUIL ---
check(normalizarCuil("20-30111222-0") === "20301112220", "normalizarCuil: saca guiones");
check(esCuilValido("20301112220"), "CUIL válido (20)");
check(esCuilValido("27301112225"), "CUIL válido (27)");
check(esCuilValido("23301112289"), "CUIL válido (23, cuando con 20 daría 10)");
check(esCuilValido("23301112254"), "CUIL válido (23 con dígito 4)");
check(esCuilValido("20029111228"), "CUIL válido de un DNI de 7 dígitos");
check(!esCuilValido("20301112221"), "CUIL con dígito verificador equivocado");
check(!esCuilValido("2030111222"), "CUIL de 10 dígitos no");
check(!esCuilValido("20-30111222-0"), "CUIL sin normalizar no");
check(!esCuilValido("2030111228X"), "CUIL con letras no");
check(dniDeCuil("20301112220") === "30111222", "dniDeCuil: dígitos 3 a 10");
check(dniDeCuil("20029111228") === "2911122", "dniDeCuil: sin el 0 de adelante");
check(cuilCoincideConDni("20301112220", "30111222"), "el CUIL coincide con el DNI");
check(!cuilCoincideConDni("20301112239", "30111222"), "el CUIL de otro DNI no coincide");

// --- textos y largos ---
check(limpiar("  hola \n") === "hola", "limpiar: saca espacios de las puntas");
check(largo("ñandú") === 5, "largo: cuenta caracteres como la base");

// --- validar afiliado ---
const base = {
  dni: "30.111.222",
  cuil: "20-30111222-0",
  cuilTitular: "",
  apellidoNombre: "  Pérez Inventado, Juana ",
  esConfidencial: false,
  codigoConfidencial: "",
  condicion: "titular",
  obraSocialId: "3",
  plan: "",
  provincia: "Santa Fe",
  localidad: "",
  circuito: "estandar",
  lugarRetiro: "",
  notas: "",
  programas: [{ programa: "diabetes", diagnostico: "DBT tipo 2", porcentaje: "" }],
};
let v = validarAfiliado(base);
check(v.ok, "validarAfiliado: datos buenos pasan" + (v.ok ? "" : ": " + v.error));
if (v.ok) {
  check(v.datos.dni === "30111222" && v.datos.cuil === "20301112220", "validarAfiliado: DNI y CUIL normalizados");
  check(v.datos.apellido_nombre === "Pérez Inventado, Juana", "validarAfiliado: nombre limpio");
  check(v.datos.cuil_titular === null && v.datos.plan === null && v.datos.codigo_confidencial === null, "validarAfiliado: vacíos como null");
  check(v.datos.obra_social_id === 3, "validarAfiliado: obra social como número");
  check(v.datos.programas.length === 1 && v.datos.programas[0].porcentaje === null, "validarAfiliado: programas");
}
const mal = (cambios: Record<string, unknown>) => validarAfiliado({ ...base, ...cambios });
check(v.ok && !("activo" in v.datos), "validarAfiliado: sin 'activo' en el formulario no manda 'activo' (la base conserva el valor)");
const conActivo = (activo: unknown) => mal({ activo });
const baja = conActivo(false);
check(baja.ok && baja.datos.activo === false, "validarAfiliado: activo falso se manda");
const alta = conActivo(true);
check(alta.ok && alta.datos.activo === true, "validarAfiliado: activo verdadero se manda");
const raro = conActivo("false");
check(raro.ok && !("activo" in raro.datos), "validarAfiliado: un 'activo' que no es booleano no se manda");
check(!mal({ dni: "123" }).ok, "validarAfiliado: DNI corto");
check(!mal({ cuil: "20301112221" }).ok, "validarAfiliado: CUIL con dígito malo");
check(!mal({ cuil: "20301112239" }).ok, "validarAfiliado: CUIL de otro DNI");
check(mal({ cuil: "" }).ok, "validarAfiliado: el CUIL es opcional");
check(!mal({ cuilTitular: "123" }).ok, "validarAfiliado: CUIL del titular inválido");
check(!mal({ apellidoNombre: "A" }).ok, "validarAfiliado: nombre muy corto");
check(!mal({ apellidoNombre: "x".repeat(LIMITES.nombreAfiliadoMax + 1) }).ok, "validarAfiliado: nombre muy largo");
check(!mal({ apellidoNombre: "Pérez\nOtra" }).ok, "validarAfiliado: nombre en una línea");
check(!mal({ esConfidencial: true, codigoConfidencial: "" }).ok, "validarAfiliado: confidencial sin código");
check(!mal({ esConfidencial: false, codigoConfidencial: "FMXYZ" }).ok, "validarAfiliado: código sin ser confidencial");
const conf = mal({ esConfidencial: true, codigoConfidencial: " fmxyz " });
check(conf.ok && conf.datos.codigo_confidencial === "FMXYZ", "validarAfiliado: el código va en mayúsculas");
check(!mal({ esConfidencial: true, codigoConfidencial: "F M" }).ok, "validarAfiliado: código con espacios no");
check(!mal({ condicion: "otra" }).ok, "validarAfiliado: condición fuera de la lista");
check(mal({ condicion: "" }).ok, "validarAfiliado: la condición es opcional");
check(!mal({ circuito: "otro" }).ok, "validarAfiliado: circuito fuera de la lista");
check(!mal({ obraSocialId: "abc" }).ok, "validarAfiliado: obra social inválida");
check(mal({ obraSocialId: "" }).ok, "validarAfiliado: la obra social es opcional");
check(!mal({ notas: "x".repeat(LIMITES.notasMax + 1) }).ok, "validarAfiliado: notas muy largas");
check(!mal({ programas: [{ programa: "otro", diagnostico: "", porcentaje: "" }] }).ok, "validarAfiliado: programa fuera de la lista");
check(
  !mal({ programas: [{ programa: "hiv", diagnostico: "", porcentaje: "" }, { programa: "hiv", diagnostico: "", porcentaje: "" }] }).ok,
  "validarAfiliado: programa repetido",
);
check(!mal({ programas: [{ programa: "diabetes", diagnostico: "", porcentaje: "70" }] }).ok, "validarAfiliado: porcentaje solo en 70/40");
const p70 = mal({ programas: [{ programa: "cobertura_70_40", diagnostico: "", porcentaje: "70" }] });
check(p70.ok && p70.datos.programas[0].porcentaje === 70, "validarAfiliado: 70/40 con porcentaje");
check(!mal({ programas: [{ programa: "cobertura_70_40", diagnostico: "", porcentaje: "150" }] }).ok, "validarAfiliado: porcentaje de 1 a 100");
check(!mal({ programas: "diabetes" }).ok, "validarAfiliado: programas tiene que ser una lista");
check(!validarAfiliado(null).ok, "validarAfiliado: sin datos");

// --- formulario y medicación ---
check(validarFechaFormulario("2026-12-02", "2026-12-02") === null, "formulario: hoy se puede");
check(validarFechaFormulario("2026-12-03", "2026-12-02") !== null, "formulario: mañana no (fecha futura)");
check(validarFechaFormulario("2026-02-30", "2026-12-02") !== null, "formulario: fecha que no existe");
check(validarFechaFormulario("1999-12-31", "2026-12-02") !== null, "formulario: antes de 2000 no");
check(validarMedicacion({ descripcion: "Metformina 850 (inventada)", cantidadMensual: "2" }) === null, "medicación: buena");
check(validarMedicacion({ descripcion: "M", cantidadMensual: "2" }) !== null, "medicación: descripción corta");
check(validarMedicacion({ descripcion: "Metformina", cantidadMensual: "0" }) !== null, "medicación: cantidad 0 no");
check(validarMedicacion({ descripcion: "Metformina", cantidadMensual: "1001" }) !== null, "medicación: cantidad máxima 1000");
check(validarMedicacion({ descripcion: "Metformina", cantidadMensual: "" }) === null, "medicación: la cantidad es opcional");
check(validarMedicacion({ descripcion: "Metformina", cantidadMensual: "0.004" }) !== null, "medicación: redondeada a 0 no (como la base)");
check(validarMedicacion({ descripcion: "Metformina", cantidadMensual: "1000.006" }) !== null, "medicación: redondeada a más de 1000 no");
check(validarMedicacion({ descripcion: "Metformina", cantidadMensual: "0.5" }) === null, "medicación: media caja sí");

// --- formato ---
const juana = { apellidoNombre: "Pérez Inventado, Juana", esConfidencial: false, codigoConfidencial: null };
check(nombreVisible(juana) === "Pérez Inventado, Juana", "nombreVisible: el nombre si no es confidencial");
check(
  nombreVisible({ apellidoNombre: "Gómez Ficticio, Ana", esConfidencial: true, codigoConfidencial: "FMXYZ" }) === "FMXYZ",
  "nombreVisible: el código si es confidencial",
);
check(
  nombreVisible({ apellidoNombre: "Gómez Ficticio, Ana", esConfidencial: true, codigoConfidencial: null }) !== "Gómez Ficticio, Ana",
  "nombreVisible: confidencial sin código nunca muestra el nombre",
);
check(formatoDni("30111222") === "30.111.222" && formatoDni("2911122") === "2.911.122", "formatoDni: con puntos");
check(formatoCuil("20301112220") === "20-30111222-0", "formatoCuil: con guiones");
check(fechaCorta("2026-08-31") === "31/08/2026", "fechaCorta: DD/MM/AAAA");

// --- textos ---
check(PROGRAMAS.every((p) => NOMBRE_PROGRAMA[p]), "hay un nombre para cada programa");
check(CIRCUITOS.every((c) => NOMBRE_CIRCUITO[c]), "hay un nombre para cada circuito");
check(CONDICIONES.every((c) => NOMBRE_CONDICION[c]), "hay un nombre para cada condición");
check(RECUPEROS_SUR.every((c) => NOMBRE_RECUPERO_SUR[c]), "hay un nombre para cada recupero SUR");
check(ESTADOS_CRONICIDAD.every((e) => NOMBRE_ESTADO_CRONICIDAD[e]), "hay un nombre para cada estado de cronicidad");
check(PROGRAMAS.length === 7 && CIRCUITOS.length === 4, "7 programas y 4 circuitos");

// --- errores de la base ---
const CODIGOS = [
  "no_autorizado", "datos_invalidos", "dni_invalido", "dni_repetido", "cuil_invalido", "cuil_no_coincide",
  "cuil_titular_invalido", "nombre_afiliado_invalido", "codigo_invalido", "condicion_invalida", "circuito_invalido",
  "obra_social_no_encontrada", "plan_invalido", "provincia_invalida", "localidad_invalida", "lugar_retiro_invalido",
  "notas_largas", "programa_invalido", "programa_repetido", "diagnostico_invalido", "porcentaje_invalido",
  "afiliado_no_encontrado", "fecha_invalida", "fecha_futura", "droga_no_encontrada", "descripcion_invalida",
  "cantidad_invalida", "medicacion_no_encontrada", "presentacion_invalida", "recupero_sur_invalido",
  "precio_invalido", "nombre_invalido", "nombre_repetido", "droga_repetida", "drogueria_no_encontrada",
];
check(CODIGOS.every((c) => ERRORES_COBERTURAS[c]), "hay un texto para cada código de error de la base");
check(Object.keys(ERRORES_COBERTURAS).every((c) => CODIGOS.includes(c)), "no hay textos de códigos que la base no usa");
const claves = Object.keys(ERRORES_COBERTURAS);
check(
  claves.every((a) => claves.every((b) => a === b || !b.includes(a))),
  "ningún código está contenido en otro (la búsqueda es por texto)",
);
check(codigoDeError('error: dni_repetido') === "dni_repetido", "codigoDeError: encuentra el código en el mensaje");
check(codigoDeError("algo raro") === null, "codigoDeError: null si no es conocido");
check(mensajeDeError("P0001: dni_repetido") === ERRORES_COBERTURAS.dni_repetido, "mensajeDeError: traduce el código");
check(mensajeDeError("algo raro").length > 0, "mensajeDeError: un texto genérico si no lo conoce");


// --- formulario vigente: el de fecha más alta, a igual fecha el de mayor id ---
const hist = [
  { id: 1, fecha: "2026-03-01" },
  { id: 2, fecha: "2026-06-02" },
  { id: 3, fecha: "2026-01-10" }, // cargado último, pero con fecha anterior
  { id: 4, fecha: "2026-06-02" },
];
check(formularioVigente(hist)?.id === 4, "formularioVigente: la fecha más alta y, a igual fecha, el mayor id");
check(formularioVigente([{ id: 9, fecha: "2026-01-10" }, { id: 10, fecha: "2025-12-01" }])?.id === 9, "formularioVigente: uno cargado después con fecha anterior no gana");
check(formularioVigente([]) === null, "formularioVigente: sin formularios, nada");
check(ordenarFormularios(hist).map((f) => f.id).join() === "4,2,1,3", "ordenarFormularios: de más reciente a más vieja");
check(hist[0].id === 1, "ordenarFormularios: no modifica la lista original");
check(esAnteriorAlVigente("2026-05-01", hist), "esAnteriorAlVigente: fecha anterior a la vigente avisa");
check(!esAnteriorAlVigente("2026-06-02", hist), "esAnteriorAlVigente: la misma fecha no avisa");
check(!esAnteriorAlVigente("2026-07-01", hist), "esAnteriorAlVigente: fecha posterior no avisa");
check(!esAnteriorAlVigente("2020-01-01", []), "esAnteriorAlVigente: sin historial no avisa");

// --- filas del padrón ---
const HOY = "2026-12-02";
const afi = (c: Record<string, unknown> = {}) => ({
  id: 1,
  dni: "30111222",
  apellidoNombre: "Inventado, Juan Prueba",
  esConfidencial: false,
  codigoConfidencial: null,
  obraSocialId: 3,
  circuito: "estandar" as const,
  activo: true,
  formularioSinFecha: false,
  ...c,
});
const fila = (c: Record<string, unknown> = {}, fecha: string | null = "2026-10-01", extra: Record<string, unknown> = {}): FilaPadron =>
  armarFilaPadron(afi(c), { obraSocial: "OSFOT", programas: ["diabetes"], fechaFormulario: fecha, ...extra }, HOY);
const f1 = fila();
check(f1.estado === "vigente" && f1.vence === "2027-04-01" && f1.diasRestantes === 120, "armarFilaPadron: estado, vencimiento y días");
check(f1.nombre === "Inventado, Juan Prueba" && f1.obraSocial === "OSFOT", "armarFilaPadron: nombre visible y obra social");
const fConf = fila({ esConfidencial: true, codigoConfidencial: "FMXYZ", apellidoNombre: "Simulada, Marta Prueba" });
check(fConf.nombre === "FMXYZ", "armarFilaPadron: un confidencial se muestra con su código");
check(!JSON.stringify(fConf).includes("Simulada") && !JSON.stringify(fConf).includes("Marta"), "armarFilaPadron: el nombre real de un confidencial no sale en la fila");
check(fila({}, null).estado === "sin_formulario", "armarFilaPadron: sin fecha ni marca = sin formulario");
check(fila({ formularioSinFecha: true }, null).estado === "sin_dato", "armarFilaPadron: 'SI' sin fecha = sin dato");
check(fila({}, "2026-03-01").estado === "vencido", "armarFilaPadron: vencido");
check(fila({}, "2026-06-10").estado === "por_vencer", "armarFilaPadron: por vencer");

// --- filtros ---
const filas: FilaPadron[] = [
  fila({ id: 1, dni: "30111222", apellidoNombre: "Pérez Inventado, Juan" }, "2026-10-01"),
  fila({ id: 2, dni: "30111223", apellidoNombre: "Gómez Ficticia, Ana", obraSocialId: 4, circuito: "richardet" }, "2026-03-01", { obraSocial: "OSYC", programas: ["oncologia", "discapacidad"] }),
  fila({ id: 3, dni: "30111225", esConfidencial: true, codigoConfidencial: "FMXYZ", apellidoNombre: "Real Secreta, Marta" }, "2026-06-10", { programas: ["hiv"] }),
  fila({ id: 4, dni: "2911122", apellidoNombre: "Muestra, Pedro", activo: false }, null, { obraSocial: null, programas: [] }),
];
const ids = (l: FilaPadron[]) => l.map((f) => f.id).join();
check(ids(filtrarPadron(filas, FILTROS_VACIOS)) === "1,2,3", "filtrarPadron: sin filtros, solo activos");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, verInactivos: true })) === "1,2,3,4", "filtrarPadron: con 'ver inactivos' entran los de baja");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, texto: "30.111.223" })) === "2", "filtrarPadron: DNI con puntos");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, texto: "3011122" })) === "1,2", "filtrarPadron: parte del DNI");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, texto: "gomez" })) === "2", "filtrarPadron: nombre sin tildes ni mayúsculas");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, texto: "fmxyz" })) === "3", "filtrarPadron: por código de un confidencial");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, texto: "secreta" })) === "", "filtrarPadron: el nombre real de un confidencial no se encuentra");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, programa: "hiv" })) === "3", "filtrarPadron: por programa");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, programa: "discapacidad" })) === "2", "filtrarPadron: un afiliado con dos programas sale en cada uno");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, obraSocialId: 4 })) === "2", "filtrarPadron: por obra social");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, circuito: "richardet" })) === "2", "filtrarPadron: por circuito");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, estado: "vencido" })) === "2", "filtrarPadron: por estado");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, programa: "diabetes", circuito: "estandar" })) === "1", "filtrarPadron: los filtros se combinan");
check(ids(filtrarPadron(filas, { ...FILTROS_VACIOS, texto: "   " })) === "1,2,3", "filtrarPadron: texto en blanco no filtra");

// --- contadores y bandeja ---
const conteo = contarPorEstado(filtrarPadron(filas, FILTROS_VACIOS));
check(conteo.vigente === 1 && conteo.vencido === 1 && conteo.por_vencer === 1 && conteo.sin_dato === 0 && conteo.sin_formulario === 0, "contarPorEstado: cuenta cada estado");
check(contarPorEstado(filas).sin_formulario === 1, "contarPorEstado: cuenta lo que se le pasa");
const mas: FilaPadron[] = [
  ...filas,
  fila({ id: 5, dni: "30111226", apellidoNombre: "Demo, Laura", formularioSinFecha: true }, null),
  fila({ id: 6, dni: "30111229", apellidoNombre: "Antes, Zoe" }, null),
  fila({ id: 7, dni: "30111230", apellidoNombre: "Mucho, Venció" }, "2026-01-05"),
  fila({ id: 8, dni: "30111231", apellidoNombre: "Baja, Vencida", activo: false }, "2026-01-05"),
];
const b = armarBandeja(mas);
check(ids(b.vencidos) === "7,2", "armarBandeja: vencidos, el más vencido primero");
check(ids(b.porVencer) === "3", "armarBandeja: por vencer");
check(ids(b.sinDato) === "5" && ids(b.sinFormulario) === "6", "armarBandeja: sin dato y sin formulario");
check(!JSON.stringify(b).includes("Baja, Vencida"), "armarBandeja: los afiliados de baja no entran");
check(contarAtencion(mas) === 3, "contarAtencion: vencidos + por vencer, solo activos");
check(contarAtencion([]) === 0, "contarAtencion: vacío");

// --- Excel ---
const ex = filasParaExcel(filas);
check(ex.length === 4 && ex[0]["DNI"] === "30111222" && ex[0]["Estado"] === "Vigente", "filasParaExcel: una fila por afiliado con su estado");
check(ex[1]["Programas"] === "Oncología, Discapacidad" && ex[1]["Fecha del formulario"] === "01/03/2026" && ex[1]["Vence"] === "01/09/2026", "filasParaExcel: programas y fechas legibles");
check(ex[2]["Afiliado"] === "FMXYZ" && !JSON.stringify(ex).includes("Real Secreta"), "filasParaExcel: un confidencial va con su código, nunca con el nombre");
check(ex[3]["Fecha del formulario"] === "" && ex[3]["Días restantes"] === "" && ex[3]["Activo"] === "No", "filasParaExcel: sin formulario queda vacío");
check(ex[1]["Días restantes"] === -92, "filasParaExcel: días restantes como número (negativo si venció)");
check(nombreArchivoExcel("padron", "2026-12-02") === "padron_coberturas_2026-12-02.xlsx", "nombreArchivoExcel: base, fecha y extensión");

// --- DNI de un confidencial: nunca fuera de la ficha ---
check(fConf.dni === null && !JSON.stringify(fConf).includes("30111222"), "armarFilaPadron: un confidencial no lleva su DNI");
check(f1.dni === "30111222", "armarFilaPadron: un afiliado común lleva su DNI");
const filasConf: FilaPadron[] = [
  fila({ id: 21, dni: "40999888", esConfidencial: true, codigoConfidencial: "ABCDE", apellidoNombre: "Oculta, Rosa" }, "2026-10-01"),
  fila({ id: 22, dni: "40999777", apellidoNombre: "Visible, Pablo" }, "2026-10-01"),
];
check(ids(filtrarPadron(filasConf, { ...FILTROS_VACIOS, texto: "40999888" })) === "", "filtrarPadron: el DNI de un confidencial no lo encuentra");
check(ids(filtrarPadron(filasConf, { ...FILTROS_VACIOS, texto: "4099" })) === "22", "filtrarPadron: una parte del DNI solo encuentra a los comunes");
check(ids(filtrarPadron(filasConf, { ...FILTROS_VACIOS, texto: "abcde" })) === "21", "filtrarPadron: el código sigue encontrando al confidencial");
const exConf = filasParaExcel(filasConf);
check(exConf[0]["DNI"] === TEXTOS.dniOculto && !JSON.stringify(exConf).includes("40999888"), "filasParaExcel: el DNI de un confidencial no se exporta");
check(exConf[1]["DNI"] === "40999777", "filasParaExcel: el DNI de un común sí");
check(!JSON.stringify(armarBandeja(filasConf)).includes("40999888"), "armarBandeja: el DNI de un confidencial no sale");

// --- cuánto falta ---
check(textoVencimiento(f1) === "Vence el 01/04/2027", "textoVencimiento: vigente muestra la fecha");
check(textoVencimiento(fila({}, "2026-06-10")) === "Vence en 8 días", "textoVencimiento: por vencer, en cuántos días");
check(textoVencimiento(fila({}, "2026-06-02")) === "Vence hoy", "textoVencimiento: el día del vencimiento");
check(textoVencimiento(fila({}, "2026-03-01")) === "Venció hace 92 días", "textoVencimiento: vencido, hace cuántos días");
check(textoVencimiento(fila({}, "2026-06-01")) === "Venció ayer", "textoVencimiento: vencido ayer");
check(textoVencimiento(fila({}, null)) === "", "textoVencimiento: sin formulario, nada");

// --- números de los formularios (precios, cantidades) ---
check(parsearNumero("") === null && parsearNumero("  ") === null, "parsearNumero: vacío = sin valor");
check(parsearNumero("12") === 12 && parsearNumero("12,5") === 12.5 && parsearNumero("12.50") === 12.5, "parsearNumero: coma o punto decimal");
check(parsearNumero(" 1234,56 ") === 1234.56, "parsearNumero: con espacios");
check(parsearNumero("1,234") === "invalido" && parsearNumero("1.2.3") === "invalido", "parsearNumero: más de dos decimales o varios separadores no");
check(parsearNumero("abc") === "invalido" && parsearNumero("-3") === "invalido" && parsearNumero("1e3") === "invalido", "parsearNumero: letras, negativos y notación científica no");

// =====================================================================
// Importador del padrón (src/lib/coberturas/importar): filas INVENTADAS que
// imitan cada rareza del Excel real. "hoy" es el 02/12/2026.
// =====================================================================
const HOY_IMP = "2026-12-02";
const ENC = ["APELLIDO Y NOMBRE", "DNI", "TIT/ADHE", "OBRA SOCIAL ", "PROVINCIA", "LOCALIDAD", "PATOLOGIA", "ENVIO FORMULARIO", "MEDICAMENTOS ", "GASTO PROM A 07/26"];
type Celda = string | number;
const filaX = (nombre: Celda, dni: Celda, extra: Partial<Record<"cond" | "os" | "prov" | "loc" | "pat" | "envio" | "med", Celda>> = {}): Celda[] => [
  nombre, dni, extra.cond ?? "TITULAR", extra.os ?? "OSFOT", extra.prov ?? "CORDOBA ", extra.loc ?? "RIO CUARTO", extra.pat ?? "DBT 2",
  extra.envio ?? "NO", extra.med ?? "", "$ 99,999.99",
];
const hojaX = (nombre: string, ...filas: Celda[][]) => ({ nombre, filas: [ENC, ...filas] });
const imp = (...hojas: ReturnType<typeof hojaX>[]) => armarImportacion(hojas, HOY_IMP);
const tipos = (r: ReturnType<typeof imp>) => r.problemas.map((p) => `${p.hoja}:${p.fila}:${p.tipo}`);

// --- una fila sencilla ---
const baseImp = imp(hojaX("DIABETES", filaX("PEREZ INVENTADO JUAN", "30111222", { envio: "SI actual 08/26", med: "METFORMINA 850" })));
const a0 = baseImp.afiliados[0];
check(baseImp.afiliados.length === 1 && baseImp.problemas.length === 0, "importar: una fila sencilla da un afiliado y ningún problema");
check(a0.dni === "30111222" && a0.apellido_nombre === "PEREZ INVENTADO JUAN" && a0.condicion === "titular", "importar: DNI, nombre y condición");
check(a0.obra_social === "OSFOT" && a0.plan === null && a0.provincia === "CORDOBA" && a0.localidad === "RIO CUARTO", "importar: obra social y lugar, sin espacios de más");
check(JSON.stringify(a0.programas) === JSON.stringify([{ programa: "diabetes", diagnostico: "DBT 2", porcentaje: null }]), "importar: la hoja pasa a ser un programa con su diagnóstico");
check(JSON.stringify(a0.formularios) === '["2026-08-01"]' && !a0.formulario_sin_fecha, "importar: 'SI actual 08/26' es el formulario del 01/08/2026");
check(JSON.stringify(a0.medicaciones) === '[{"descripcion":"METFORMINA 850","aplica_sur":false}]', "importar: la celda MEDICAMENTOS es una línea de medicación");
check(!JSON.stringify(baseImp).includes("99,999"), "importar: el gasto promedio se ignora");
check(baseImp.resumen.filasLeidas === 1 && baseImp.resumen.hojas[0].filas === 1 && baseImp.resumen.porPrograma.diabetes === 1, "importar: el resumen cuenta filas y programas");

// --- DNI ---
const dnis = imp(hojaX("DIABETES",
  filaX("UNO INVENTADO", "30.111.222"), filaX("DOS INVENTADO", 30111223), filaX("TRES INVENTADO", "30111224.0"),
  filaX("CUATRO INVENTADO", "7111225"), filaX("CINCO INVENTADO", "20301112999"), filaX("SEIS INVENTADO", "20301112221"),
  filaX("SIETE INVENTADO", "0111222"), filaX("OCHO INVENTADO", "abc"), filaX("NUEVE INVENTADO", ""), filaX("DIEZ INVENTADO", "123"),
));
check(dnis.afiliados.map((a) => a.dni).join() === "30111222,30111223,30111224,7111225,30111299",
  "DNI: con puntos, como número, con '.0', de 7 dígitos y sacado de un CUIL");
check(dnis.afiliados.filter((a) => a.cuil === "20301112999").length === 1 && dnis.afiliados.find((a) => a.cuil)?.dni === "30111299",
  "DNI: un CUIL válido en la columna del DNI da el DNI y el CUIL");
check(tipos(dnis).filter((t) => t.endsWith("dni_invalido")).join() === "DIABETES:7:dni_invalido,DIABETES:8:dni_invalido,DIABETES:9:dni_invalido,DIABETES:10:dni_invalido,DIABETES:11:dni_invalido",
  "DNI: CUIL con dígito malo, 0 adelante, letras, vacío y corto son problemas, con hoja y fila");
check(dnis.problemas.every((p) => p.gravedad === "bloqueante"), "DNI inválido: la fila no se importa (bloqueante)");

// --- obra social ---
const os = (c: string) => normalizarObraSocial(c);
const conocida = (c: string, nombre: string, plan: string | null, nota: boolean) => {
  const r = os(c);
  return r.tipo === "conocida" && r.nombre === nombre && r.plan === plan && (r.nota !== null) === nota;
};
check(conocida("OSFOT", "OSFOT", null, false) && conocida("OSfOT ", "OSFOT", null, false) && conocida("OFSFOT", "OSFOT", null, false), "obra social: OSFOT y sus errores de tipeo");
check(conocida("OSFOT ACCESMED", "OSFOT", "ACCESMED", false) && conocida("OSFOT ACCEDMED", "OSFOT", "ACCESMED", false) && conocida("OSFOT ACCED MED", "OSFOT", "ACCESMED", false),
  "obra social: ACCESMED en sus tres grafías es un plan");
check(conocida("OSFOT RG", "OSFOT", "RG", false) && conocida("OSFOT MT", "OSFOT", "MT", false) && conocida("OSFOT SERV DOM", "OSFOT", "SERV DOM", false) && conocida("OSMITA RG", "OSMITA", "RG", false),
  "obra social: RG, MT y SERV DOM son planes");
check(conocida("OSFOT (RG)", "OSFOT", "RG", false) && conocida("OSFOT (MT)", "OSFOT", "MT", false), "obra social: un plan conocido entre paréntesis vale");
check(conocida("OSFOT (PER ALIMEN 08/25)", "OSFOT", null, true) && conocida("OSFOT (UP desde 09/26)", "OSFOT", null, true) && conocida("OSFOT-JABON 06/25", "OSFOT", null, true),
  "obra social: aclaraciones y fechas van a notas");
check(conocida("OSFOT ACCESMED (TURF 11/25) PAMI", "OSFOT", "ACCESMED", true) && conocida("OSFOT  SERV DOM (andar 07/26)", "OSFOT", "SERV DOM", true),
  "obra social: plan más aclaración");
check(conocida("OSMITA anulada (industria)", "OSMITA", null, true) && conocida("OSFOT (sin cerrar", "OSFOT", null, true), "obra social: 'anulada' y paréntesis sin cerrar");
check(conocida("OSYC", "OSYC", null, false) && conocida("EMINENTE", "EMINENTE", null, false) && conocida("OSCEP", "OSCEP", null, false), "obra social: las otras del mapa");
const notaOs = os("OSFOT (PER ALIMEN 08/25)");
check(notaOs.tipo === "conocida" && notaOs.nota === "Obra social en el padrón: OSFOT (PER ALIMEN 08/25)", "obra social: la nota guarda el texto original");
check(os("COSA RARA").tipo === "desconocida" && os("").tipo === "vacia" && os("   ").tipo === "vacia", "obra social: desconocida y vacía");
const osFila = imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222", { os: "COSA RARA" }), filaX("DOS INVENTADO", "30111223", { os: "" })));
check(tipos(osFila).join() === "DIABETES:2:obra_social_desconocida,DIABETES:3:obra_social_vacia" && osFila.afiliados.every((a) => a.obra_social === null),
  "obra social: desconocida o vacía se importa sin obra social y se avisa");
check((osFila.afiliados[0].notas ?? "").includes("COSA RARA"), "obra social: la desconocida queda en notas para no perderla");

// --- formulario ---
const envio = (c: string) => interpretarEnvio(c, HOY_IMP);
check(envio("SI").estado === "sin_fecha" && envio("SI").problema === null, "envío: 'SI' solo = presentado sin fecha");
check(envio("NO").estado === "sin_formulario" && envio("").estado === "sin_formulario" && envio("").problema === null, "envío: 'NO' y vacío = sin formulario");
check(envio("SI actual 08/26").fecha === "2026-08-01" && envio("SI act 09/26").fecha === "2026-09-01" && envio("SI actial 02/26").fecha === "2026-02-01",
  "envío: las variantes con mes/año valen el día 1");
check(envio("SI actual 006/26").fecha === "2026-06-01" && envio("SI ACTUAL 08/26").fecha === "2026-08-01" && envio("si Actual 09/2026").fecha === "2026-09-01",
  "envío: mes con 3 dígitos, mayúsculas y año de 4 dígitos");
check(envio("SI 15/08/2026").fecha === "2026-08-15", "envío: una fecha completa conserva el día");
check(envio("SI actual 12/26").fecha === "2026-12-01", "envío: el mes en curso vale (la baseImp acepta hasta hoy)");
check(envio("SI actual 01/27").estado === "sin_fecha" && envio("SI actual 01/27").problema === "fecha_futura", "envío: una fecha futura queda sin fecha y se avisa");
check(envio("SI actual 13/26").problema === "fecha_ilegible" && envio("SI actual 31/02/26").problema === "fecha_ilegible" && envio("SI 99").problema === "fecha_ilegible",
  "envío: mes 13, 31/02 y números sueltos son ilegibles");
check(envio("PENDIENTE").estado === "sin_formulario" && envio("PENDIENTE").problema === "fecha_ilegible", "envío: un texto que no es SI ni NO se avisa");

// --- condición ---
const cond = imp(hojaX("DIABETES",
  filaX("UNO INVENTADO", "30111222", { cond: "ADHETENTE" }), filaX("DOS INVENTADO", "30111223", { cond: "ADHETRENTE" }),
  filaX("TRES INVENTADO", "30111224", { cond: "VER" }), filaX("CUATRO INVENTADO", "30111225", { cond: "" }), filaX("CINCO INVENTADO", "30111226", { cond: "Titular" })));
check(cond.afiliados.map((a) => a.condicion).join() === "adherente,adherente,,,titular", "condición: errores de tipeo, vacío y desconocida");
check(tipos(cond).join() === "DIABETES:4:condicion_desconocida", "condición: solo la desconocida se avisa");

// --- HIV: código confidencial ---
const hiv = imp(
  hojaX("DIABETES", filaX("GOMEZ SIMULADA ANA", "30111222", { pat: "DBT" })),
  hojaX("HIV", filaX("GOMEZ SIMULADA ANA  ZZQXK", "30111222", { pat: "HIV" }), filaX("RUIZ FALSA LUCIA ABCDE", "30111223", { pat: "HIV" })),
);
check(hiv.afiliados.length === 2 && hiv.problemas.length === 0, "HIV: el mismo DNI en dos hojas es un afiliado y no es 'nombre distinto'");
const gomez = hiv.afiliados[0];
check(gomez.es_confidencial && gomez.codigo_confidencial === "ZZQXK" && gomez.apellido_nombre === "GOMEZ SIMULADA ANA", "HIV: el último token es el código y el nombre queda sin él");
check(gomez.programas.map((p) => p.programa).join() === "diabetes,hiv", "HIV: un confidencial conserva sus otros programas");
check(hiv.resumen.codigosConfidenciales.join() === "ABCDE,ZZQXK" && !JSON.stringify(hiv.resumen).includes("GOMEZ") && !JSON.stringify(hiv.problemas).includes("RUIZ"),
  "HIV: el resumen y los problemas muestran solo códigos, nunca nombres");
const hivConCodigoEnOtraHoja = imp(hojaX("DIABETES", filaX("GOMEZ SIMULADA ANA ZZQXK", "30111222")), hojaX("HIV", filaX("GOMEZ SIMULADA ANA ZZQXK", "30111222")));
check(hivConCodigoEnOtraHoja.afiliados[0].apellido_nombre === "GOMEZ SIMULADA ANA" && hivConCodigoEnOtraHoja.problemas.length === 0,
  "HIV: si otra hoja también trae el código en el nombre, tampoco cuenta como parte del nombre");
const hivSinCodigo = imp(hojaX("DIABETES", filaX("LOPEZ FALSA MARTA", "30111222")), hojaX("HIV", filaX("LOPEZ", "30111222"), filaX("LOPEZ FALSA Marta", "30111223")));
check(hivSinCodigo.afiliados.length === 0, "HIV: sin código, el DNI no se importa en ninguna hoja (saldría con el nombre real)");
check(tipos(hivSinCodigo).join() === "DIABETES:2:codigo_confidencial_ausente,HIV:2:codigo_confidencial_ausente,HIV:3:codigo_confidencial_ausente",
  "HIV: sin código se avisa en cada fila (un último token en minúsculas no es un código)");
check(separarCodigo("PEREZ ANA  QWERT")?.codigo === "QWERT" && separarCodigo("PEREZ") === null && separarCodigo("A QWERT") === null, "separarCodigo: último token en mayúsculas, con un nombre antes");

// --- unir hojas ---
const unido = imp(
  hojaX("DIABETES", filaX("PEREZ INVENTADO JUAN", "30111222", { cond: "", os: "OSFOT", envio: "NO", med: "METFORMINA 850" })),
  hojaX("ONCOLOGIA", filaX("PEREZ INVENTADO JUAN", "30111222", { cond: "TITULAR", os: "OSYC", envio: "SI actual 03/26", pat: "CANCER", prov: "SANTA FE" })),
  hojaX("OTRAS PATOLOGIAS", filaX("PEREZ INVENTADO JUAN", "30111222", { envio: "SI actual 09/26", med: "metformina 850" })),
);
const u = unido.afiliados[0];
check(unido.afiliados.length === 1 && unido.resumen.unidosEntreHojas === 1 && unido.resumen.afiliadosUnicos === 1, "unir: el mismo DNI en tres hojas es un afiliado");
check(u.programas.map((p) => p.programa).join() === "diabetes,oncologia,otras", "unir: una entrada por hoja-programa");
check(u.condicion === "titular" && u.obra_social === "OSFOT" && u.provincia === "CORDOBA", "unir: gana el primer dato no vacío, en el orden de las hojas");
check(JSON.stringify(u.formularios) === '["2026-03-01","2026-09-01"]' && !u.formulario_sin_fecha, "unir: valen todas las fechas de formulario, de menor a mayor");
check(u.medicaciones.length === 1 && u.medicaciones[0].descripcion === "METFORMINA 850", "unir: la misma medicación en dos hojas es una sola línea");
const sinFecha = imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222", { envio: "SI" })), hojaX("OTRAS PATOLOGIAS", filaX("UNO INVENTADO", "30111222", { envio: "NO" })));
check(sinFecha.afiliados[0].formulario_sin_fecha && sinFecha.afiliados[0].formularios.length === 0, "unir: 'SI' sin fecha y 'NO' dan 'sin dato'");
const conFechaGana = imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222", { envio: "SI" })), hojaX("OTRAS PATOLOGIAS", filaX("UNO INVENTADO", "30111222", { envio: "SI actual 05/26" })));
check(!conFechaGana.afiliados[0].formulario_sin_fecha && conFechaGana.afiliados[0].formularios.length === 1, "unir: una fecha le gana a 'SI' sin fecha");
const sinForm = imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222", { envio: "NO" })));
check(sinForm.resumen.formularios.sinFormulario === 1 && sinForm.resumen.formularios.conFecha === 0 && sinForm.resumen.formularios.sinFecha === 0, "resumen: formularios sin formulario");
const distinto = imp(hojaX("DIABETES", filaX("PEREZ INVENTADO JUAN", "30111222")), hojaX("OTRAS PATOLOGIAS", filaX("GARCIA OTRO NOMBRE", "30111222")));
check(distinto.afiliados[0].apellido_nombre === "PEREZ INVENTADO JUAN" && tipos(distinto).join() === "OTRAS PATOLOGIAS:2:nombre_distinto", "unir: nombre distinto para el mismo DNI se avisa y gana el primero");
const mismoNombre = imp(hojaX("DIABETES", filaX("Pérez  Inventado Juan", "30111222")), hojaX("OTRAS PATOLOGIAS", filaX("PEREZ INVENTADO JUAN", "30111222")));
check(mismoNombre.problemas.length === 0, "unir: tildes, mayúsculas y espacios no hacen un nombre distinto");
const repetido = imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222"), filaX("UNO INVENTADO", "30111222")));
check(repetido.afiliados.length === 1 && tipos(repetido).join() === "DIABETES:3:dni_repetido_en_hoja", "unir: el mismo DNI dos veces en una hoja se avisa");

// --- 70-40 ---
const ENC_7040 = [...ENC.slice(0, 9), "COB 40-70%", "GASTO PROM A 07/26"];
const fila7040 = (dni: Celda, cob: Celda): Celda[] => [`NOMBRE INVENTADO ${dni}`, dni, "TITULAR", "OSFOT", "CORDOBA", "RIO CUARTO", "HTA", "NO", "LOSARTAN", cob, ""];
const r7040 = imp({ nombre: "70-40%", filas: [ENC_7040, fila7040("30111222", "70"), fila7040("30111223", "40-70"), fila7040("30111224", ""), fila7040("30111225", "70-70"), fila7040("30111226", 40)] });
check(r7040.afiliados.map((a) => a.programas[0].porcentaje).join() === "70,,,70,40", "70-40: un valor es el porcentaje; varios distintos o vacío, ninguno");
check(tipos(r7040).join() === "70-40%:3:porcentaje_ambiguo" && (r7040.afiliados[1].notas ?? "").includes("40-70"), "70-40: varios valores se avisan y quedan en notas");
check(r7040.afiliados[0].programas[0].programa === "cobertura_70_40" && r7040.resumen.porPrograma.cobertura_70_40 === 5, "70-40: el programa es cobertura_70_40");

// --- encabezados y hojas raras ---
const ENC_DISC = ["", ...ENC.slice(1)];
const disc = imp({ nombre: "DISCAPACIDAD", filas: [ENC_DISC, filaX("DISCA INVENTADO", "30111222", { pat: "CUADRIPLEJIA CUD" })] });
check(disc.afiliados[0]?.apellido_nombre === "DISCA INVENTADO" && disc.afiliados[0].programas[0].programa === "discapacidad", "hojas: con el encabezado del nombre vacío, el nombre es la columna al lado del DNI");
const sinEnc = imp({ nombre: "DIABETES", filas: [["A", "B"], ["x", "y"]] });
check(sinEnc.afiliados.length === 0 && tipos(sinEnc).join() === "DIABETES:1:encabezado_no_encontrado" && sinEnc.problemas[0].gravedad === "bloqueante", "hojas: sin columna DNI, la hoja se saltea y se avisa");
const desconocida = imp({ nombre: "HOJA NUEVA", filas: [ENC] });
check(tipos(desconocida).join() === "HOJA NUEVA:0:hoja_desconocida" && desconocida.problemas[0].gravedad === "aviso", "hojas: una hoja que no se conoce se avisa");
const vacias = imp(hojaX("DIABETES", ["", "", "", "", "", "", "", "", "", ""], filaX("UNO INVENTADO", "30111222"), [], [" ", null as unknown as Celda]));
check(vacias.afiliados.length === 1 && vacias.resumen.hojas[0].filas === 1 && vacias.problemas.length === 0, "hojas: las filas vacías no cuentan ni dan problemas");
const filaTres = imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222"), filaX("DOS INVENTADO", "abc")));
check(tipos(filaTres).join() === "DIABETES:3:dni_invalido", "problemas: el número de fila es el del Excel (el encabezado es la fila 1)");
const sinNombre = imp(hojaX("DIABETES", filaX("", "30111222"), filaX("X", "30111223")));
check(tipos(sinNombre).join() === "DIABETES:2:nombre_vacio,DIABETES:3:nombre_vacio" && sinNombre.afiliados.length === 0, "problemas: sin nombre (o de un solo caracter) no se importa");

// --- auditoría OSFOT y recupero SUR ---
const ENC_AUD = [...ENC.slice(0, 7), "TRATAMIENTO MEDICAMENTOSO ", "TRATAMIENTO PRESTACIONAL", "PRESTADORES", "OTRAS PATOLOGIAS", "INTERVENCIONES QX /PROTESIS "];
const aud = imp({ nombre: "AUDITORIA OSFOT", filas: [ENC_AUD, ["AUDI INVENTADA", "30111222", "ADHERENTE", "OSFOT", "CORDOBA", "RIO CUARTO", "CA DE MAMA", "TRASTUZUMAB", "KINESIOLOGIA", "INSTITUTO INVENTADO", "", "PROTESIS INVENTADA"]] });
const na = aud.afiliados[0];
check(na.programas.length === 0 && na.medicaciones.length === 0 && na.formularios.length === 0, "auditoría: no crea programa, medicación ni formulario");
check(na.notas === "Auditoría OSFOT: patología: CA DE MAMA; tratamiento medicamentoso: TRASTUZUMAB; tratamiento prestacional: KINESIOLOGIA; prestadores: INSTITUTO INVENTADO; intervenciones y prótesis: PROTESIS INVENTADA",
  "auditoría: los tratamientos, prestadores e intervenciones van a notas, sin las columnas vacías");
const ENC_SUR = [...ENC.slice(0, 7), "MEDICAMENTOS ", "COSTO", ""];
const filaSur = (dni: Celda, med: string, aclaracion = ""): Celda[] => [`SUR INVENTADO ${dni}`, dni, "TITULAR", "OSFOT", "CORDOBA", "RIO CUARTO", "DBT", med, "5,000.55", aclaracion];
const sur = imp(
  hojaX("DIABETES", filaX("SUR INVENTADO 30111222", "30111222", { med: "Insulina Inventada 100" })),
  { nombre: "RECUPERO SUR", filas: [["EN CONDICION DE RECUPERO SUR"], ENC_SUR, filaSur("30111222", "insulina inventada 100", "aclaración inventada"), filaSur("30111223", "Otra droga inventada")] },
);
check(sur.afiliados.length === 2 && sur.problemas.length === 0, "SUR: el título de arriba no es un encabezado; filas y afiliados bien leídos");
check(JSON.stringify(sur.afiliados[0].medicaciones) === '[{"descripcion":"Insulina Inventada 100","aplica_sur":true}]', "SUR: la misma droga que ya estaba en un programa queda una sola vez, marcada SUR");
check(sur.afiliados[1].medicaciones[0].aplica_sur && sur.afiliados[1].programas.length === 0, "SUR: un afiliado que solo está en recupero SUR entra sin programa, con la medicación marcada");
check(sur.afiliados[0].notas === "Recupero SUR: aclaración inventada" && !JSON.stringify(sur).includes("5,000"), "SUR: la aclaración va a notas y el costo se ignora");
check(imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222", { med: "X Droga" }))).afiliados[0].medicaciones[0].aplica_sur === false, "SUR: lo de un programa no se marca SUR");

// --- medicación ---
const medLarga = "DROGA INVENTADA ".repeat(16).trim();
const meds = imp(hojaX("DIABETES",
  filaX("UNO INVENTADO", "30111222", { med: "INSULINA A\nINSULINA   B" }), filaX("DOS INVENTADO", "30111223", { med: medLarga }), filaX("TRES INVENTADO", "30111224", { med: "X" })));
check(meds.afiliados[0].medicaciones[0].descripcion === "INSULINA A INSULINA B", "medicación: saltos de línea y espacios repetidos pasan a un espacio");
const larga = meds.afiliados[1];
check(larga.medicaciones[0].descripcion.length <= 200 && larga.medicaciones[0].descripcion.endsWith("…") && (larga.notas ?? "").includes(medLarga),
  "medicación: más de 200 caracteres se corta con '…' y el texto completo queda en notas");
check(tipos(meds).join() === "DIABETES:3:medicacion_larga", "medicación: la celda larga se avisa");
check(meds.afiliados[2].medicaciones.length === 0, "medicación: una celda de un caracter no es una medicación");

// --- notas y textos largos ---
const ENC_AUD2 = ENC_AUD;
const notasLargas = imp({ nombre: "AUDITORIA OSFOT", filas: [ENC_AUD2, ["AUDI INVENTADA", "30111222", "ADHERENTE", "OSFOT", "CORDOBA", "RIO CUARTO", "CA", "x".repeat(700), "y".repeat(700), "", "", ""]] });
check((notasLargas.afiliados[0].notas ?? "").length <= LIMITES.notasMax && tipos(notasLargas).join() === "AUDITORIA OSFOT:2:notas_recortadas", "notas: lo que pasa de 1000 caracteres se recorta y se avisa");
const largos = imp(hojaX("DIABETES", filaX("N".repeat(130), "30111222", { loc: "L".repeat(90), pat: "P".repeat(250) })));
check(largos.afiliados[0].apellido_nombre.length === 120 && (largos.afiliados[0].localidad ?? "").length <= 80 && (largos.afiliados[0].programas[0].diagnostico ?? "").length <= 200,
  "textos largos: nombre, localidad y diagnóstico se acotan a los límites de la baseImp");
check(tipos(largos).join() === "DIABETES:2:texto_largo,DIABETES:2:texto_largo,DIABETES:2:texto_largo", "textos largos: cada uno se avisa");

// --- resumen, orden y pureza ---
const completo = imp(
  hojaX("DIABETES", filaX("UNO INVENTADO", "30111222", { envio: "SI" }), filaX("DOS INVENTADO", "30111223", { envio: "SI actual 08/26" })),
  hojaX("HIV", filaX("TRES INVENTADO QWERT", "30111224"), filaX("UNO INVENTADO QWERT2", "30111222")),
);
check(completo.resumen.afiliadosUnicos === 3 && completo.resumen.unidosEntreHojas === 1 && completo.resumen.filasLeidas === 4, "resumen: únicos, unidos entre hojas y filas leídas");
check(completo.resumen.porPrograma.diabetes === 2 && completo.resumen.porPrograma.hiv === 2 && completo.resumen.porPrograma.oncologia === 0, "resumen: afiliados por programa");
check(completo.resumen.formularios.conFecha === 1 && completo.resumen.formularios.sinFecha === 1 && completo.resumen.formularios.sinFormulario === 1, "resumen: formularios con fecha, sin fecha y sin formulario");
check(JSON.stringify(completo.resumen.problemasPorTipo) === "{}" && JSON.stringify(hivSinCodigo.resumen.problemasPorTipo) === '{"codigo_confidencial_ausente":3}', "resumen: problemas por tipo");
check(JSON.stringify(imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222")))) === JSON.stringify(imp(hojaX("DIABETES", filaX("UNO INVENTADO", "30111222")))), "importar: dos corridas con lo mismo dan lo mismo");
check(!JSON.stringify(dnis.problemas.concat(osFila.problemas, distinto.problemas)).includes("INVENTADO"), "problemas: nunca llevan nombres ni datos, solo hoja, fila y tipo");
const clavesImp = new Set(Object.keys(baseImp.afiliados[0]));
check(["dni", "cuil", "apellido_nombre", "es_confidencial", "codigo_confidencial", "condicion", "obra_social", "plan", "provincia", "localidad", "notas", "formularios", "formulario_sin_fecha", "programas", "medicaciones"].every((k) => clavesImp.has(k)) && clavesImp.size === 15,
  "importar: cada afiliado lleva exactamente las clavesImp que acepta la RPC");

// --- lotes ---
const lotes = partirEnLotes(Array.from({ length: 120 }, (_, i) => i));
check(lotes.map((l) => l.length).join() === "50,50,20" && partirEnLotes([]).length === 0 && TAMANO_LOTE <= TOPE_LOTE_BASE, "lotes: de a 50 y nunca más que el tope de la baseImp");


// --- textos de la pantalla del importador ---
check(TIPOS_PROBLEMA.every((p) => NOMBRE_PROBLEMA[p] && GRAVEDAD[p]), "importar: hay un texto y una gravedad para cada tipo de problema");
check(Object.keys(NOMBRE_PROBLEMA).length === TIPOS_PROBLEMA.length, "importar: no hay textos de problemas que no existan");
check(Object.values(GRAVEDAD).every((g) => NOMBRE_GRAVEDAD[g]), "importar: hay un texto para cada gravedad");
check(textoDeCodigo("dni_invalido") === ERRORES_COBERTURAS.dni_invalido && textoDeCodigo("lote_invalido") === ERRORES_IMPORTACION.lote_invalido, "importar: los códigos de la base de afiliados y los del lote tienen su texto");
check(textoDeCodigo("algo_raro") === ERRORES_IMPORTACION.error_interno, "importar: un código desconocido da el texto genérico, nunca el error crudo");
const codigosLote = [...Object.keys(ERRORES_IMPORTACION), "no_autorizado"];
check(codigosLote.every((a) => codigosLote.every((b) => a === b || !b.includes(a))), "importar: ningún código del lote está contenido en otro (la acción los busca por texto)");
check(TEXTOS_IMPORTAR.importar(1) === "Importar 1 afiliado" && TEXTOS_IMPORTAR.importar(245) === "Importar 245 afiliados", "importar: el botón concuerda en singular y plural");

// --- revisión: código HIV estricto ---
check(separarCodigo("GOMEZ SIMULADA ANA  ZZQXK")?.codigo === "ZZQXK" && separarCodigo("PEREZ ANA FMABA")?.codigo === "FMABA", "código HIV: 5 letras en mayúsculas pegadas al final");
check(separarCodigo("PEREZ FALSA MARTA") === null && separarCodigo("RUIZ FALSO PEDRO") === null && separarCodigo("PEREZ FALSA ANA GOMEZ") === null,
  "código HIV: un nombre de pila o un apellido común al final no es un código");
check(separarCodigo("PEREZ ANA FMAB") === null && separarCodigo("PEREZ ANA FMABAXY") === null && separarCodigo("PEREZ ANA FM-AB") === null && separarCodigo("PEREZ ANA ab cde") === null,
  "código HIV: ni más corto, ni más largo, ni con guiones");
const hivDudoso = imp(hojaX("DIABETES", filaX("PEREZ FALSA MARTA", "30111222")), hojaX("HIV", filaX("PEREZ FALSA MARTA", "30111222"), filaX("LOPEZ FALSA ANA FMABA", "30111223")));
check(tipos(hivDudoso).join() === "DIABETES:2:codigo_confidencial_ausente,HIV:2:codigo_dudoso" && hivDudoso.afiliados.length === 1 && hivDudoso.afiliados[0].codigo_confidencial === "FMABA",
  "código HIV: una fila sin código real se bloquea como dudosa (y su DNI en todas las hojas) sin frenar a las demás");
check(GRAVEDAD.codigo_dudoso === "bloqueante" && !JSON.stringify(hivDudoso.problemas).includes("MARTA"), "código HIV: el problema dudoso bloquea y no lleva nombres");

// --- revisión: fecha dudosa ---
check(envio("SI actual 08/14").problema === "fecha_dudosa" && envio("SI 15/08/10").problema === "fecha_dudosa" && envio("SI actual 08/40").problema === "fecha_dudosa",
  "envío: un año de dos dígitos antes de 2015 o pasado el año que viene es dudoso");
check(envio("SI actual 08/14").estado === "sin_fecha" && envio("SI actual 08/14").fecha === null, "envío: la fecha dudosa no se carga (queda 'sin dato')");
check(envio("SI actual 08/15").fecha === "2015-08-01" && envio("SI actual 12/27").problema === "fecha_futura", "envío: 2015 todavía vale y el año que viene sigue siendo 'futura'");
check(GRAVEDAD.fecha_dudosa === "aviso", "envío: la fecha dudosa es un aviso");

// --- revisión: columnas DNI y OBRA SOCIAL exactas ---
const colTit = ubicarColumnas([["APELLIDO Y NOMBRE", "DNI TITULAR", "DNI", "OBRA SOCIAL TITULAR", "OBRA SOCIAL", "ENVIO FORMULARIO"]]);
check(colTit?.columnas.dni === 2 && colTit?.columnas.obraSocial === 4, "columnas: DNI y OBRA SOCIAL exactos ganan a 'DNI TITULAR' y 'OBRA SOCIAL TITULAR'");
const colPref = ubicarColumnas([["APELLIDO Y NOMBRE", "DNI", "OBRA SOCIAL TITULAR", "OBRA SOCIAL 2026"]]);
check(colPref?.columnas.obraSocial === 3, "columnas: sin coincidencia exacta vale el prefijo, pero nunca 'TITULAR'");
const colSinOs = ubicarColumnas([["APELLIDO Y NOMBRE", "DNI", "OBRA SOCIAL TITULAR"]]);
check(colSinOs?.columnas.obraSocial === undefined, "columnas: 'OBRA SOCIAL TITULAR' sola no es la obra social del afiliado");

// --- revisión: lotes por cantidad y por bytes ---
const bytesDe = (l: unknown) => new TextEncoder().encode(JSON.stringify(l)).length;
const grandes = Array.from({ length: 10 }, (_, i) => ({ i, texto: "x".repeat(300) }));
const porBytes = partirEnLotes(grandes, 100, 1000);
check(porBytes.every((l) => bytesDe(l) <= 1000) && porBytes.flat().length === 10 && porBytes.length > 1, "lotes: se parten también por el tamaño del JSON");
check(partirEnLotes([{ t: "x".repeat(2000) }, { t: "y" }], 100, 1000).map((l) => l.length).join() === "1,1", "lotes: un afiliado enorme va solo y no se pierde");
check(partirEnLotes(Array.from({ length: 120 }, (_, i) => i), 50, MAX_BYTES_LOTE).map((l) => l.length).join() === "50,50,20" && MAX_BYTES_LOTE <= 800 * 1024, "lotes: con afiliados chicos sigue partiendo de a 50");

// --- revisión: validación del lote antes de la RPC ---
const unoOk = () => structuredClone(baseImp.afiliados[0]) as Record<string, unknown>;
const lote = (...items: unknown[]) => validarLote(items);
check(validarLote(baseImp.afiliados) && lote(unoOk()), "validarLote: un lote armado por el importador pasa");
check(!validarLote([]) && !validarLote("x") && !validarLote(null) && !validarLote(Array.from({ length: 101 }, unoOk)) && validarLote(Array.from({ length: 100 }, unoOk)), "validarLote: de 1 a 100 afiliados");
check(!lote(null) && !lote([]) && !lote("x"), "validarLote: cada afiliado es un objeto");
check(!lote({ ...unoOk(), extra: 1 }) && !lote((({ cuil: _c, ...resto }) => resto)(unoOk())), "validarLote: ni claves de más ni de menos");
check(!lote({ ...unoOk(), dni: "0123456" }) && !lote({ ...unoOk(), dni: 30111222 }) && !lote({ ...unoOk(), dni: "3011122a" }), "validarLote: DNI de 7 u 8 dígitos como texto");
check(!lote({ ...unoOk(), apellido_nombre: "x".repeat(121) }) && lote({ ...unoOk(), apellido_nombre: "x".repeat(120) }) && !lote({ ...unoOk(), provincia: "x".repeat(61) }) && !lote({ ...unoOk(), localidad: "x".repeat(81) })
  && !lote({ ...unoOk(), obra_social: "x".repeat(81) }) && !lote({ ...unoOk(), plan: "x".repeat(61) }) && !lote({ ...unoOk(), notas: "x".repeat(5001) }) && !lote({ ...unoOk(), codigo_confidencial: "x".repeat(21) }),
  "validarLote: los largos máximos son los de la base");
check(!lote({ ...unoOk(), es_confidencial: "si" }) && !lote({ ...unoOk(), formulario_sin_fecha: 1 }) && !lote({ ...unoOk(), cuil: 123 }), "validarLote: tipos de los campos simples");
check(!lote({ ...unoOk(), formularios: "2026-08-01" }) && !lote({ ...unoOk(), formularios: ["08/2026"] }) && !lote({ ...unoOk(), formularios: Array.from({ length: 21 }, () => "2026-08-01") }), "validarLote: formularios con fechas ISO y hasta 20");
check(!lote({ ...unoOk(), programas: [{ programa: "hiv" }] }) && !lote({ ...unoOk(), programas: [{ programa: "hiv", diagnostico: null, porcentaje: "70", x: 1 }] })
  && lote({ ...unoOk(), programas: [{ programa: "hiv", diagnostico: null, porcentaje: 70 }] }) && !lote({ ...unoOk(), programas: Array.from({ length: 21 }, () => ({ programa: "a", diagnostico: null, porcentaje: null })) }), "validarLote: programas con sus tres claves y hasta 20");
check(!lote({ ...unoOk(), medicaciones: [{ descripcion: "x".repeat(201), aplica_sur: false }] }) && !lote({ ...unoOk(), medicaciones: [{ descripcion: "a", aplica_sur: false, y: 1 }] })
  && !lote({ ...unoOk(), medicaciones: Array.from({ length: 51 }, () => ({ descripcion: "ab", aplica_sur: false })) }), "validarLote: medicación con sus claves, 200 caracteres y hasta 50");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
