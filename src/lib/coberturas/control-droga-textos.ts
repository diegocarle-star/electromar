// Textos del control de la droga contra el formulario autorizado. Voseo y cortos;
// el estado se dice con palabras (nunca solo con color).
import type { ControlItem, EstadoControl, ResumenControl } from "./control-droga";
import { fechaCorta } from "./formato";

export const NOMBRE_ESTADO_CONTROL: Record<EstadoControl, string> = {
  autorizada: "Autorizada",
  otra_presentacion: "Autorizada, otra presentación",
  a_revisar: "Revisalo",
  vencido: "Formulario vencido",
  no_esta: "No está en el formulario",
  sin_formulario: "Sin formulario autorizado",
  formulario_anterior: "Formulario anterior, sin detalle",
};

export type TonoControl = "ok" | "aviso" | "atencion";

export const TONO_ESTADO_CONTROL: Record<EstadoControl, TonoControl> = {
  autorizada: "ok",
  otra_presentacion: "aviso",
  a_revisar: "atencion",
  vencido: "atencion",
  no_esta: "atencion",
  sin_formulario: "atencion",
  formulario_anterior: "atencion",
};

export const SIGNO_ESTADO_CONTROL: Record<EstadoControl, string> = {
  autorizada: "✓",
  otra_presentacion: "!",
  a_revisar: "?",
  vencido: "!",
  no_esta: "✕",
  sin_formulario: "✕",
  formulario_anterior: "?",
};

export const TEXTOS_CONTROL = {
  titulo: "Control con el formulario autorizado",
  controlando: "Controlando…",
  noSePudo: "No pudimos controlar la medicación con el formulario. Podés crear el pedido igual.",
  hoyAutorizada: "Hoy está autorizada",
  enPendiente: "Está en un formulario que espera al médico.",
  columnaControl: "Medicación sin autorizar",
  filtro: "Con medicación sin autorizar",
  sinAutorizarCorto: (n: number) => (n === 1 ? "1 sin autorizar" : `${n} sin autorizar`),
  sinAutorizarMarca: (n: number) => `Medicación sin autorizar (${n})`,
  excelSinControl: "",
  excelTodoAutorizado: "Todo autorizado",
} as const;

export const medicamentoTexto = (m: { nombreGenerico: string; presentacion: string }) => `${m.nombreGenerico} ${m.presentacion}`.trim();

// La explicación de cada estado, una línea (puede sumar que espera al médico).
export function detalleControl(c: ControlItem): string | null {
  if (c.estado === null) return null;
  const textoRevisar =
    c.motivo === "droga_y_texto"
      ? c.autorizado
        ? `La droga elegida y lo escrito no coinciden. Autorizado: ${medicamentoTexto(c.autorizado)}.`
        : "La droga elegida y lo escrito no coinciden."
      : c.autorizado
        ? `Revisalo: puede no ser lo mismo que autorizó el médico (${medicamentoTexto(c.autorizado)}).`
        : "Revisalo: puede no ser lo mismo que autorizó el médico.";
  const base: Record<EstadoControl, string> = {
    autorizada: c.autorizado ? `Figura en el formulario como ${medicamentoTexto(c.autorizado)}.` : "Figura en el formulario autorizado.",
    otra_presentacion: c.autorizado ? `Se autorizó otra presentación: ${medicamentoTexto(c.autorizado)}.` : "Se autorizó otra presentación.",
    a_revisar: textoRevisar,
    vencido: c.vence ? `Figura en el formulario, pero venció el ${fechaCorta(c.vence)}.` : "Figura en el formulario, pero venció.",
    no_esta: "Hay un formulario autorizado y esta droga no figura.",
    sin_formulario: "El afiliado no tiene un formulario autorizado por el médico.",
    formulario_anterior: "Tiene un formulario anterior vigente, pero no se sabe qué droga cubre.",
  };
  return c.enPendiente && c.estado !== "autorizada" ? `${base[c.estado]} ${TEXTOS_CONTROL.enPendiente}` : base[c.estado];
}

// Arriba del botón de crear: solo si hay ítems sin autorizar. Nunca bloquea.
export function resumenSinAutorizar(r: ResumenControl): string | null {
  if (r.sinAutorizar === 0) return null;
  const cola = "Podés crear el pedido igual.";
  if (r.controlados === 1) return `El medicamento no está autorizado. ${cola}`;
  if (r.sinAutorizar === 1) return `1 de ${r.controlados} medicamentos no está autorizado. ${cola}`;
  return `${r.sinAutorizar} de ${r.controlados} medicamentos no están autorizados. ${cola}`;
}

// Columna del Excel de la bandeja: vacía si el pedido no tiene control guardado (importado o anterior).
export function textoExcelControl(sinAutorizar: number | undefined, controlados: number | undefined): string {
  if (!controlados) return TEXTOS_CONTROL.excelSinControl;
  return sinAutorizar && sinAutorizar > 0 ? `${sinAutorizar} de ${controlados} sin autorizar` : TEXTOS_CONTROL.excelTodoAutorizado;
}
