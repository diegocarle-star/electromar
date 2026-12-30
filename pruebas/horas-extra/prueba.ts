// Pruebas unitarias puras del módulo Horas extra (solo datos inventados).
import {
  armarFilasExcelHorasExtra,
  calcularFranja,
  esRetroactiva,
  formatoDuracionMin,
  formatoHoraCorta,
  ordenarMisHorasExtra,
  rangoMesActualAR,
  registroPorUsuarioHorasExtra,
  resumenPersonalHorasExtra,
  tieneMensajeNuevoHoraExtra,
  tipoDiaFecha,
  validarMotivoCliente,
  validarPedidoCliente,
  validarRendicionCliente,
} from "../../src/lib/horas-extra/calculos";
import { mensajesHoraExtraParaChat } from "../../src/lib/horas-extra/mensajes";
import type { HoraExtra } from "../../src/lib/horas-extra/tipos";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else {
    fallas++;
    console.log("FALLA " + mensaje);
  }
};

function heBase(extra: Partial<HoraExtra> = {}): HoraExtra {
  return {
    id: 1,
    perfilId: "u1",
    autorNombre: "Lucia Prueba",
    fecha: "2026-12-16",
    horaDesde: "18:00:00",
    horaHasta: "20:00:00",
    cruzaMedianoche: false,
    inicioEn: "2026-12-16T21:00:00Z",
    finEn: "2026-12-16T23:00:00Z",
    duracionMin: 120,
    tarea: "Cierre de lotes",
    solicitadoPor: null,
    observaciones: null,
    estado: "pendiente",
    retroactiva: false,
    resueltoPor: null,
    resueltoPorNombre: null,
    resueltoEn: null,
    motivoResolucion: null,
    rendicionTexto: null,
    rendidaEn: null,
    anuladaPor: null,
    anuladaPorNombre: null,
    anuladaEn: null,
    motivoAnulacion: null,
    ultimoMensajeEn: null,
    ultimoMensajeDe: null,
    vistoPorUsuarioEn: null,
    vistoPorAdminEn: null,
    creadoEn: "2026-12-16T15:00:00Z",
    actualizadoEn: "2026-12-16T15:00:00Z",
    ...extra,
  };
}

// 1. Cálculo de franjas y cruces de medianoche
{
  const normal = calcularFranja("18:00", "20:15");
  check(normal.valida && !normal.cruzaMedianoche && normal.duracionMin === 135, "franja normal 18:00-20:15 = 135 min");

  const cruce = calcularFranja("22:00", "00:45");
  check(cruce.valida && cruce.cruzaMedianoche && cruce.duracionMin === 165, "cruce de medianoche 22:00-00:45 = 165 min");

  const min15 = calcularFranja("18:00", "18:15");
  check(min15.valida && min15.duracionMin === 15, "borde mínimo 15 min válido");

  const min14 = calcularFranja("18:00", "18:14");
  check(!min14.valida, "14 min inválido");

  const max16h = calcularFranja("08:00", "00:00");
  check(max16h.valida && max16h.cruzaMedianoche && max16h.duracionMin === 960, "borde máximo 16 h (960 min) válido");

  const mas16h = calcularFranja("08:00", "00:01");
  check(!mas16h.valida, "más de 16 h inválido");

  const igual = calcularFranja("18:00", "18:00");
  check(!igual.valida, "misma hora da 24 h y se rechaza");
}

// 2. Formatos y fechas AR
check(formatoDuracionMin(165) === "2 h 45 min", "formato 165 min");
check(formatoDuracionMin(120) === "2 h", "formato 120 min");
check(formatoDuracionMin(45) === "45 min", "formato 45 min");
check(formatoDuracionMin(0) === "0 h", "formato 0 min");
check(formatoHoraCorta("22:00:00") === "22:00", "formato hora corta");
check(esRetroactiva("2026-12-15", "2026-12-16") === true, "fecha anterior es retroactiva");
check(esRetroactiva("2026-12-16", "2026-12-16") === false, "hoy no es retroactiva");
check(
  rangoMesActualAR("2028-02-15").desde === "2028-02-01" && rangoMesActualAR("2028-02-15").hasta === "2028-02-29",
  "rango mes actual respeta febrero bisiesto",
);

// 3. Clasificación hábil vs fin de semana / feriado
{
  const feriados = new Set(["2026-12-25"]);
  check(tipoDiaFecha("2026-12-16", feriados) === "habil", "miércoles no feriado es hábil");
  check(tipoDiaFecha("2026-12-19", feriados) === "finde_feriado", "sábado es finde/feriado");
  check(tipoDiaFecha("2026-12-20", feriados) === "finde_feriado", "domingo es finde/feriado");
  check(tipoDiaFecha("2026-12-25", feriados) === "finde_feriado", "feriado cargado es finde/feriado");
}

// 4. Ordenamiento y resumen personal
{
  const lista = [
    heBase({ id: 1, estado: "pendiente", fecha: "2026-12-16" }),
    heBase({ id: 2, estado: "rendida", fecha: "2026-12-18", duracionMin: 90 }),
    heBase({ id: 3, estado: "aprobada", fecha: "2026-12-15", duracionMin: 60 }),
    heBase({ id: 4, estado: "rechazada", fecha: "2026-12-19", duracionMin: 120 }),
    heBase({ id: 5, estado: "rendida", fecha: "2026-11-30", duracionMin: 120 }), // fuera del mes
  ];
  const orden = ordenarMisHorasExtra(lista).map((x) => x.id);
  check(orden.join(",") === "3,1,4,2,5", "ordena aprobadas primero, luego pendientes, luego resto por fecha desc");

  const res = resumenPersonalHorasExtra(lista, "2026-12-01", "2026-12-31");
  check(
    res.rendidasMin === 90 &&
      res.aprobadasSinRendirMin === 60 &&
      res.pendientesMin === 120 &&
      res.cantidadPendientesRendir === 1 &&
      res.cantidadPendientes === 1,
    "resumen personal suma solo el período y separa por estado",
  );
}

// 5. Registro por usuario + desglose hábil/feriado + Excel
{
  const feriados = new Set(["2026-12-08"]);
  const lista = [
    heBase({ id: 1, perfilId: "u2", autorNombre: "Zoe Prueba", fecha: "2026-12-08", duracionMin: 120, estado: "rendida", rendidaEn: "2026-12-09T14:00:00Z", rendicionTexto: "Carga en feriado", resueltoPorNombre: "Admin Uno" }),
    heBase({ id: 2, perfilId: "u1", autorNombre: "Ana Prueba", fecha: "2026-12-10", duracionMin: 90, estado: "rendida", rendidaEn: "2026-12-11T14:00:00Z", rendicionTexto: "Control en día hábil", resueltoPorNombre: "Admin Uno" }),
    heBase({ id: 3, perfilId: "u1", autorNombre: "Ana Prueba", fecha: "2026-12-12", duracionMin: 60, estado: "rendida", rendidaEn: "2026-12-12T18:00:00Z", rendicionTexto: "Sábado", resueltoPorNombre: "Admin Uno" }),
    heBase({ id: 4, perfilId: "u1", autorNombre: "Ana Prueba", fecha: "2026-12-14", duracionMin: 45, estado: "aprobada" }),
    heBase({ id: 5, perfilId: "u1", autorNombre: "Ana Prueba", fecha: "2026-12-15", duracionMin: 30, estado: "pendiente" }),
    heBase({ id: 6, perfilId: "u1", autorNombre: "Ana Prueba", fecha: "2026-12-16", duracionMin: 60, estado: "rechazada", motivoResolucion: "No autorizado" }),
    heBase({ id: 7, perfilId: "u1", autorNombre: "Ana Prueba", fecha: "2026-12-17", duracionMin: 120, estado: "anulada" }),
  ];

  const reg = registroPorUsuarioHorasExtra(lista, feriados, { desde: "2026-12-01", hasta: "2026-12-31" });
  check(reg.length === 2 && reg[0].nombre === "Ana Prueba" && reg[1].nombre === "Zoe Prueba", "ordena alfabéticamente por usuario");
  const ana = reg[0];
  check(
    ana.rendidasMin === 150 &&
      ana.rendidasHabilMin === 90 &&
      ana.rendidasFindeFeriadoMin === 60 &&
      ana.cantRendidas === 2 &&
      ana.aprobadasSinRendirMin === 45 &&
      ana.pendientesMin === 30 &&
      ana.rechazadasMin === 60 &&
      ana.anuladasCant === 1,
    "registro por usuario calcula hábil vs finde/feriado y todos los estados",
  );
  const zoe = reg[1];
  check(zoe.rendidasFindeFeriadoMin === 120 && zoe.rendidasHabilMin === 0, "feriado suma en finde/feriado");

  const excel = armarFilasExcelHorasExtra(lista, feriados, "2026-12-01", "2026-12-31");
  check(
    excel.resumen.length === 2 &&
      excel.resumen[0]["Rendidas (hs)"] === 2.5 &&
      excel.resumen[0]["Rendidas hábil (hs)"] === 1.5 &&
      excel.resumen[0]["Rendidas finde/feriado (hs)"] === 1 &&
      excel.detalle.length === 7 &&
      excel.detalle[0]["Tipo de día"] === "Fin de semana / Feriado" &&
      excel.detalle[1]["Tipo de día"] === "Hábil",
    "armarFilasExcelHorasExtra genera resumen y detalle exactos",
  );
}

// 6. Mensajes nuevos y chat
{
  const he = heBase({
    ultimoMensajeEn: "2026-12-16T16:00:00Z",
    ultimoMensajeDe: "admin",
    vistoPorUsuarioEn: "2026-12-16T15:00:00Z",
    vistoPorAdminEn: "2026-12-16T16:00:00Z",
  });
  check(tieneMensajeNuevoHoraExtra(he, "usuario") === true, "usuario detecta mensaje nuevo del admin");
  check(tieneMensajeNuevoHoraExtra(he, "admin") === false, "admin no ve mensaje nuevo cuando escribió último");

  const chat = mensajesHoraExtraParaChat(
    [
      { id: 1, autorId: "u1", autorNombre: "Ana", deAdmin: false, texto: "Hola", creadoEn: "2026-12-16T15:00:00Z" },
      { id: 2, autorId: "a1", autorNombre: "Admin", deAdmin: true, texto: "OK", creadoEn: "2026-12-16T16:00:00Z" },
    ],
    "empleado",
    "u1",
  );
  check(chat[0].propio === true && chat[0].autor === null && chat[1].propio === false && chat[1].autor === "Admin",
    "mensajesHoraExtraParaChat arma lados y nombres correctamente");
}

// 7. Validaciones cliente
check(
  validarPedidoCliente({ fecha: "2026-12-16", horaDesde: "22:00", horaHasta: "00:45", tarea: "Cierre urgente" }) === null,
  "pedido válido con cruce de medianoche pasa",
);
check(
  validarPedidoCliente({ fecha: "2026-12-16", horaDesde: "18:00", horaHasta: "18:10", tarea: "Corto" }) !== null,
  "pedido <15 min rechazado",
);
check(validarRendicionCliente("ok") !== null && validarRendicionCliente("Proceso completo de facturas") === null, "valida rendición >= 5 chars");
check(validarMotivoCliente("  ") !== null && validarMotivoCliente("Falta detalle") === null, "valida motivo obligatorio");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
