// Cuándo conviene volver a pedir la pantalla SOLA (sin que la persona toque nada).
// Sin sesión, router.refresh() termina en el login; sin red, Next recarga la página
// entera. En los dos casos se pierde lo que la persona estaba escribiendo.
import { esSesionVencida, type ResultadoSesion } from "@/lib/coberturas/formularios/carga-segura";

export type DecisionRefresco = "refrescar" | "sesion_vencida" | "esperar";

// "esperar": sin red. El próximo aviso (o volver a la pestaña) lo intenta de nuevo.
// Un error del servicio de sesiones no prueba nada: se refresca, como siempre.
export function decidirRefresco(resultado: ResultadoSesion): DecisionRefresco {
  if (esSesionVencida(resultado)) return "sesion_vencida";
  const sinRed = resultado.error?.name === "AuthRetryableFetchError" && !resultado.error.status;
  return !resultado.hayUsuario && sinRed ? "esperar" : "refrescar";
}

export async function refrescarConCuidado(opciones: {
  consultar: () => Promise<ResultadoSesion>;
  sigueMontado: () => boolean;
  refrescar: () => void;
  alSaberSesion: (vencida: boolean) => void;
}): Promise<void> {
  let decision: DecisionRefresco;
  try {
    decision = decidirRefresco(await opciones.consultar());
  } catch {
    return; // no se pudo saber: mejor una pantalla vieja que perder lo escrito
  }
  if (decision === "esperar") return;
  opciones.alSaberSesion(decision === "sesion_vencida");
  if (decision === "refrescar" && opciones.sigueMontado()) opciones.refrescar();
}

export const TEXTOS_SESION = {
  vencida: "Se cerró tu sesión",
  loEscrito: "Lo que escribiste sigue acá. Entrá de nuevo en otra pestaña y seguí en esta.",
  entrar: "Entrar en otra pestaña",
} as const;
