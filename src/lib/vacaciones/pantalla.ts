// Cuentas y textos de las pantallas de Vacaciones: funciones puras, probadas en
// pruebas/vacaciones/pantallas.prueba.ts. Sin "server-only". La escala de días y
// el saldo los calcula la base; acá solo se anticipa y se muestra.
import { anioDeVacaciones, diasCorridos } from "./calculo";
import { ERRORES_VACACIONES, TEXTOS_VACACIONES } from "./textos";
import { ANIO_MINIMO, ESTADOS_PEDIDO, type EstadoPedido, type FiltrosVacaciones, type PersonaVacaciones, type SaldoVacaciones } from "./tipos";
import { validarPedido } from "./validar";

export const diasTexto = (n: number): string => `${n} ${Math.abs(n) === 1 ? "día" : "días"}`;

// Un saldo negativo se dice con palabras, no solo con el signo o el color.
export const saldoTexto = (n: number): string => (n < 0 ? `Pasado por ${diasTexto(-n)}` : diasTexto(n));

export const ajusteTexto = (dias: number): string => `${dias < 0 ? "−" : "+"}${diasTexto(Math.abs(dias))}`;

// Al pedir (o cargar por otro) también pesan los pendientes; al aprobar, no.
export function saldoQueQuedaria(
  saldo: { disponible: number | null; pendientes: number },
  dias: number,
  modo: "pedir" | "aprobar",
): number | null {
  if (saldo.disponible === null) return null;
  return saldo.disponible - (modo === "pedir" ? saldo.pendientes : 0) - dias;
}

// "futuro": ingresa después del 31/12 de ese período (la base da 0 días).
export function estadoIngreso(fechaIngreso: string | null, anio: number): "falta" | "futuro" | "ok" {
  if (fechaIngreso === null) return "falta";
  return fechaIngreso >= `${anio + 1}-01-01` ? "futuro" : "ok";
}

// Sin fecha se puede pedir y conceder, pero siempre se avisa que falta. Un saldo
// null es de alguien inactivo: de esa persona no se dice nada.
export const faltaIngreso = (saldo: SaldoVacaciones | null | undefined): boolean => saldo != null && saldo.fechaIngreso === null;

export const personasSinIngreso = (personas: readonly PersonaVacaciones[]): number => personas.filter((p) => faltaIngreso(p.saldo)).length;

// El mensaje de lo que se acaba de conceder, con el recordatorio si falta la fecha.
export const exitoConAviso = (texto: string, falta: boolean): string => (falta ? `${texto} ${TEXTOS_VACACIONES.recordarIngreso}` : texto);

// De dónde salen los días de más del convenio. null: no hay nada que explicar.
export function convenioTexto(saldo: SaldoVacaciones): string | null {
  const { convenio, corresponden, domingos } = saldo;
  if (!convenio || corresponden === null || estadoIngreso(saldo.fechaIngreso, saldo.anio) !== "ok") return null;
  if (domingos === 0) return TEXTOS_VACACIONES.convenioSinDomingos;
  return TEXTOS_VACACIONES.convenioSuma(diasTexto(corresponden - domingos), `${domingos} ${domingos === 1 ? "domingo" : "domingos"}`);
}

// El primer período que ya le corresponde algo. A quien todavía no ingresó no se
// le muestra un "0 días" suelto: va el mensaje con su fecha.
export function periodoAMostrar(saldos: readonly SaldoVacaciones[], hoy: string): SaldoVacaciones | undefined {
  return saldos.find((s) => {
    if (estadoIngreso(s.fechaIngreso, s.anio) !== "ok") return false;
    const enCero = (s.corresponden ?? 0) === 0 && s.ajustes === 0 && s.aprobados === 0;
    return !(s.fechaIngreso! > hoy && enCero);
  });
}

// Un solo aviso sobre el ingreso: el del período (si todavía no le toca) o la
// fecha en que ingresa.
export function avisoDeIngreso(saldo: SaldoVacaciones, hoy: string): "periodo" | "futuro" | null {
  if (saldo.fechaIngreso === null) return null;
  if (estadoIngreso(saldo.fechaIngreso, saldo.anio) === "futuro") return "periodo";
  return saldo.fechaIngreso > hoy ? "futuro" : null;
}

// Lista de Personas: sin fecha, o antes de ingresar y sin nada, no se muestra saldo.
export function sinNumeros(saldo: SaldoVacaciones): boolean {
  const ingreso = estadoIngreso(saldo.fechaIngreso, saldo.anio);
  return ingreso === "falta" || (ingreso === "futuro" && saldo.disponible === 0);
}

// Lo que se anticipa al elegir fechas, con el saldo del período en que caen.
export function anticiparPedido(saldos: readonly SaldoVacaciones[], desde: string, hasta: string) {
  const dias = diasCorridos(desde, hasta);
  if (dias === 0) return null;
  const anio = anioDeVacaciones(desde);
  const saldo = saldos.find((s) => s.anio === anio);
  const sinIngreso = saldo !== undefined && estadoIngreso(saldo.fechaIngreso, anio) === "futuro";
  const queda = saldo && !sinIngreso ? saldoQueQuedaria(saldo, dias, "pedir") : null;
  return { anio, dias, saldo, sinIngreso, disponible: saldo?.disponible ?? null, queda };
}

// Lo que ve quien decide un pendiente. null: no hay saldo para mostrar.
export function anticiparAprobacion(saldo: SaldoVacaciones | null, dias: number): { disponible: number; queda: number } | null {
  if (saldo === null || saldo.disponible === null) return null;
  return { disponible: saldo.disponible, queda: saldo.disponible - dias };
}

// A qué campo va el foco cuando el pedido no pasa la validación.
export function campoConError(
  datos: { desde: string; hasta: string },
  error: string,
  hoy: string,
  opciones: { porOtro: boolean },
): "desde" | "hasta" | "observaciones" {
  if (error === ERRORES_VACACIONES.observaciones_largas) return "observaciones";
  // Si un solo día en "Desde" ya no vale, el problema es "Desde".
  return validarPedido({ desde: datos.desde, hasta: datos.desde }, hoy, opciones).ok ? "hasta" : "desde";
}

// Si el formulario de un pedido desaparece (lo resolvió otro y la pantalla se
// refrescó sola), qué motivo escrito hay que dejar a la vista. null: no avisar.
export function motivoPerdido({ abierto, motivo, envioPropio }: { abierto: boolean; motivo: string; envioPropio: boolean }): string | null {
  const escrito = motivo.trim();
  return abierto && !envioPropio && escrito !== "" ? escrito : null;
}

// Los que acepta la base: desde 2026 hasta el año calendario que viene.
export function aniosElegibles(hoy: string): number[] {
  const hasta = Number(hoy.slice(0, 4)) + 1;
  return Array.from({ length: hasta - ANIO_MINIMO + 1 }, (_, i) => ANIO_MINIMO + i);
}

type Parametro = string | string[] | undefined;

const anioRecortado = (valor: Parametro, hoy: string): number | null => {
  if (typeof valor !== "string" || !/^\d{1,4}$/.test(valor)) return null;
  const elegibles = aniosElegibles(hoy);
  return Math.min(Math.max(Number(valor), elegibles[0]), elegibles[elegibles.length - 1]);
};

// Sin año en la URL (o con uno raro), el período en curso.
export const anioDeLaUrl = (valor: Parametro, hoy: string): number =>
  anioRecortado(valor, hoy) ?? Math.max(ANIO_MINIMO, anioDeVacaciones(hoy));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Solo pasan los filtros con forma válida; lo demás se ignora.
export function filtrosDeLaUrl(params: { persona?: Parametro; anio?: Parametro; estado?: Parametro }, hoy: string): FiltrosVacaciones {
  const filtros: FiltrosVacaciones = {};
  if (typeof params.persona === "string" && UUID.test(params.persona)) filtros.persona = params.persona;
  const anio = anioRecortado(params.anio, hoy);
  if (anio !== null) filtros.anio = anio;
  if (ESTADOS_PEDIDO.includes(params.estado as EstadoPedido)) filtros.estado = params.estado as EstadoPedido;
  return filtros;
}

// Para los campos de números: Number("") daría 0, y 0 es un valor válido.
export function enteroDe(texto: string): number | null {
  const limpio = texto.trim();
  return /^[+-]?\d+$/.test(limpio) ? Number(limpio) : null;
}

const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

// El buscador de Personas filtra en el navegador: el nombre nunca va a la URL.
export function filtrarPorNombre<T extends { nombre: string }>(lista: readonly T[], texto: string): T[] {
  const buscado = normalizar(texto);
  return lista.filter((p) => normalizar(p.nombre).includes(buscado));
}
