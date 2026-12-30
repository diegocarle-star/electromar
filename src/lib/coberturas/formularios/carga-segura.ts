// Reglas puras de la carga del formulario: cuándo una sesión venció y cuándo
// hay algo escrito que se perdería al cerrar la pestaña. Sin "server-only":
// las usa el navegador.
import type { FormularioMedicamento } from "./validar";

// Lo mínimo que se mira del resultado de auth.getUser() de Supabase.
export type ResultadoSesion = {
  hayUsuario: boolean;
  error: { name?: string; status?: number } | null;
};

// Estados con los que Supabase dice "no hay sesión válida". Cualquier otro
// error (sin red, caída del servidor) no prueba que la sesión haya vencido.
const ESTADOS_SIN_SESION = new Set([400, 401, 403]);

export function esSesionVencida({ hayUsuario, error }: ResultadoSesion): boolean {
  if (hayUsuario) return false;
  if (!error) return true;
  return error.name === "AuthSessionMissingError" || ESTADOS_SIN_SESION.has(error.status ?? -1);
}

const mismoMedicamento = (a: FormularioMedicamento, b: FormularioMedicamento) =>
  a.nombreGenerico === b.nombreGenerico &&
  a.presentacion === b.presentacion &&
  a.dosisDiaria === b.dosisDiaria &&
  a.cambioDosis === b.cambioDosis &&
  a.posologia === b.posologia &&
  (a.aDemanda ?? false) === (b.aDemanda ?? false) &&
  (a.dosisCantidad ?? "") === (b.dosisCantidad ?? "") &&
  (a.dosisUnidad ?? "") === (b.dosisUnidad ?? "") &&
  (a.envaseCantidad ?? "") === (b.envaseCantidad ?? "") &&
  (a.envaseUnidad ?? "") === (b.envaseUnidad ?? "") &&
  (a.concentracionValor ?? "") === (b.concentracionValor ?? "") &&
  (a.concentracionUnidad ?? "") === (b.concentracionUnidad ?? "");

// ¿Hay algo escrito o elegido que todavía no se envió? Lo precargado (un
// rechazado que se corrige) sin tocar no cuenta.
export function hayCambiosSinEnviar(
  actuales: readonly FormularioMedicamento[],
  iniciales: readonly FormularioMedicamento[],
  cantidadArchivos: number,
): boolean {
  if (cantidadArchivos > 0) return true;
  if (actuales.length !== iniciales.length) return true;
  return actuales.some((m, i) => !mismoMedicamento(m, iniciales[i]));
}
