// Control de dosis diaria y cobertura en días (Coberturas especiales).
// La regla definitiva vive en la base (private.cob_calcular_cobertura); acá
// viven las listas cerradas de unidades, la vista previa de rendimiento de un
// envase (para la carga del formulario y la vista del médico) y los textos.
// Funciones puras, sin "server-only".
import { fechaCorta } from "./formato";

export const UNIDADES_DOSIS = ["comprimidos", "ml", "ui", "mg", "mcg", "unidades"] as const;
export type UnidadDosis = (typeof UNIDADES_DOSIS)[number];

export const UNIDADES_CONCENTRACION = ["mg", "mcg", "g", "ui_ml"] as const;
export type UnidadConcentracion = (typeof UNIDADES_CONCENTRACION)[number];

export const ESTADOS_COBERTURA = [
  "ok",
  "exceso_receta",
  "pedido_anticipado",
  "a_demanda",
  "unidades_incompatibles",
  "sin_datos_dosis",
] as const;
export type EstadoCobertura = (typeof ESTADOS_COBERTURA)[number];

export const MARGEN_RENOVACION_DIAS = 10;
export const TOPE_MENSUAL_DIAS = 35;
export const MAXIMO_CANTIDAD_DOSIS = 100_000;

export const NOMBRE_UNIDAD_DOSIS: Record<UnidadDosis, string> = {
  comprimidos: "Comprimidos / cápsulas",
  ml: "ml (jarabe / solución)",
  ui: "UI (insulinas)",
  mg: "mg",
  mcg: "mcg",
  unidades: "Unidades (ampollas / sobres / otros)",
};

export const UNIDAD_DOSIS_CORTA: Record<UnidadDosis, string> = {
  comprimidos: "comp.",
  ml: "ml",
  ui: "UI",
  mg: "mg",
  mcg: "mcg",
  unidades: "un.",
};

export const NOMBRE_UNIDAD_CONCENTRACION: Record<UnidadConcentracion, string> = {
  mg: "mg",
  mcg: "mcg",
  g: "g",
  ui_ml: "UI/ml",
};

export const esUnidadDosis = (v: unknown): v is UnidadDosis =>
  typeof v === "string" && (UNIDADES_DOSIS as readonly string[]).includes(v);

export const esUnidadConcentracion = (v: unknown): v is UnidadConcentracion =>
  typeof v === "string" && (UNIDADES_CONCENTRACION as readonly string[]).includes(v);

export const esEstadoCobertura = (v: unknown): v is EstadoCobertura =>
  typeof v === "string" && (ESTADOS_COBERTURA as readonly string[]).includes(v);

export type DatosDosisMedicamento = {
  aDemanda: boolean;
  dosisCantidad: number | null;
  dosisUnidad: UnidadDosis | null;
  envaseCantidad: number | null;
  envaseUnidad: UnidadDosis | null;
  concentracionValor: number | null;
  concentracionUnidad: UnidadConcentracion | null;
};

export type CoberturaAnterior = {
  pedidoId: number;
  numero: number | null;
  fechaDispensa: string | null;
  dias: number | null;
  hasta: string;
  diasRestantes: number | null;
};

export type PedidoEnCursoRef = {
  pedidoId: number;
  numero: number;
  fechaRecepcion: string;
};

export type CoberturaItem = {
  estado: EstadoCobertura;
  dias: number | null;
  hasta: string | null;
  excesoReceta: boolean;
  anterior: CoberturaAnterior | null;
  enCurso: PedidoEnCursoRef | null;
};

// Número con coma o punto decimal (> 0 y <= 100000, hasta 3 decimales).
export function parsearDecimalDosis(valor: unknown): number | null | "invalido" {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor <= 0 || valor > MAXIMO_CANTIDAD_DOSIS) return "invalido";
    return Math.round(valor * 1000) / 1000;
  }
  if (typeof valor !== "string") return "invalido";
  const limpio = valor.trim().replace(",", ".");
  if (limpio === "") return null;
  if (!/^\d+(?:\.\d{1,3})?$/.test(limpio)) return "invalido";
  const n = Number(limpio);
  if (!Number.isFinite(n) || n <= 0 || n > MAXIMO_CANTIDAD_DOSIS) return "invalido";
  return Math.round(n * 1000) / 1000;
}

export function formatoNumeroDosis(n: number): string {
  const limpio = Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
  return limpio.replace(".", ",");
}

function concAMg(val: number | null, unid: UnidadConcentracion | null): number | null {
  if (val === null || unid === null) return null;
  if (unid === "mg") return val;
  if (unid === "g") return val * 1000;
  if (unid === "mcg") return val / 1000;
  return null;
}

// Espejo exacto de private.cob_dosis_total_en_unidad (para la vista previa al cargar el formulario).
export function totalEnUnidadDosis(
  envases: number,
  envaseCant: number | null,
  envaseUnid: UnidadDosis | null,
  concVal: number | null,
  concUnid: UnidadConcentracion | null,
  objetivo: UnidadDosis | null,
): number | null {
  if (envases <= 0 || !envaseCant || envaseCant <= 0 || !envaseUnid || !objetivo) return null;
  const total = envases * envaseCant;
  if (envaseUnid === objetivo) return total;
  if (envaseUnid === "mg" && objetivo === "mcg") return total * 1000;
  if (envaseUnid === "mcg" && objetivo === "mg") return total / 1000;
  if (objetivo === "ui" && envaseUnid === "ml" && concUnid === "ui_ml" && concVal) return total * concVal;
  if ((objetivo === "mg" || objetivo === "mcg") && (envaseUnid === "comprimidos" || envaseUnid === "unidades" || envaseUnid === "ml")) {
    const mg = concAMg(concVal, concUnid);
    if (mg !== null) return objetivo === "mg" ? total * mg : total * mg * 1000;
  }
  return null;
}

export function textoEnvase(
  envaseCant: number | null,
  envaseUnid: UnidadDosis | null,
  concVal?: number | null,
  concUnid?: UnidadConcentracion | null,
): string | null {
  if (!envaseCant || !envaseUnid) return null;
  const base = `${formatoNumeroDosis(envaseCant)} ${UNIDAD_DOSIS_CORTA[envaseUnid]}`;
  if (concVal && concUnid) return `${base} (${formatoNumeroDosis(concVal)} ${NOMBRE_UNIDAD_CONCENTRACION[concUnid]})`;
  return base;
}

export function textoDosisDiaria(aDemanda: boolean, dosisCant: number | null, dosisUnid: UnidadDosis | null): string | null {
  if (aDemanda) return "A demanda (sin dosis diaria fija)";
  if (!dosisCant || !dosisUnid) return null;
  return `${formatoNumeroDosis(dosisCant)} ${UNIDAD_DOSIS_CORTA[dosisUnid]}/día`;
}

// Vista previa de cuántos días rinde 1 envase según los datos cargados en el formulario.
export function rendimientoEnvase(d: {
  aDemanda?: boolean;
  dosisCantidad?: number | null;
  dosisUnidad?: UnidadDosis | null;
  envaseCantidad?: number | null;
  envaseUnidad?: UnidadDosis | null;
  concentracionValor?: number | null;
  concentracionUnidad?: UnidadConcentracion | null;
}): { dias: number | null; texto: string } | null {
  if (d.aDemanda) return { dias: null, texto: "Medicación a demanda (sin dosis diaria fija)." };
  if (!d.dosisCantidad || !d.dosisUnidad) return null;
  const dosisTxt = `${formatoNumeroDosis(d.dosisCantidad)} ${UNIDAD_DOSIS_CORTA[d.dosisUnidad]}/día`;
  if (!d.envaseCantidad || !d.envaseUnidad) return { dias: null, texto: `Dosis diaria: ${dosisTxt}.` };
  const total = totalEnUnidadDosis(
    1,
    d.envaseCantidad,
    d.envaseUnidad,
    d.concentracionValor ?? null,
    d.concentracionUnidad ?? null,
    d.dosisUnidad,
  );
  const envTxt = textoEnvase(d.envaseCantidad, d.envaseUnidad, d.concentracionValor ?? null, d.concentracionUnidad ?? null);
  if (total === null) {
    return {
      dias: null,
      texto: `Envase de ${envTxt} y dosis de ${dosisTxt}: las unidades no se pueden cruzar sin indicar concentración.`,
    };
  }
  const dias = Math.min(3650, Math.max(1, Math.round(total / d.dosisCantidad)));
  const meses = dias >= 45 ? ` (≈ ${formatoNumeroDosis(Math.round((dias / 30) * 10) / 10)} meses)` : "";
  return {
    dias,
    texto: `1 envase de ${envTxt} a ${dosisTxt} rinde ${dias} ${dias === 1 ? "día" : "días"}${meses}.`,
  };
}

export const NOMBRE_ESTADO_COBERTURA: Record<EstadoCobertura, string> = {
  ok: "Cubre los días del pedido",
  exceso_receta: "Supera la dosis mensual",
  pedido_anticipado: "Pedido anticipado (tiene stock)",
  a_demanda: "A demanda",
  unidades_incompatibles: "Unidades incompatibles",
  sin_datos_dosis: "Sin cálculo de dosis",
};

// El nombre visible: el estado ok dice cuántos días cubre ("Cubre 30 días").
export function nombreCobertura(c: CoberturaItem): string {
  if (c.estado === "ok" && c.dias !== null) return `Cubre ${c.dias} ${c.dias === 1 ? "día" : "días"}`;
  return NOMBRE_ESTADO_COBERTURA[c.estado];
}

export const textoPedidoEnCurso = (e: PedidoEnCursoRef): string =>
  `Ya tiene un pedido en curso (#${e.numero} del ${fechaCorta(e.fechaRecepcion)}).`;

export type TonoCobertura = "ok" | "aviso" | "atencion";

export const TONO_ESTADO_COBERTURA: Record<EstadoCobertura, TonoCobertura> = {
  ok: "ok",
  exceso_receta: "atencion",
  pedido_anticipado: "atencion",
  a_demanda: "aviso",
  unidades_incompatibles: "aviso",
  sin_datos_dosis: "aviso",
};

export const SIGNO_ESTADO_COBERTURA: Record<EstadoCobertura, string> = {
  ok: "✓",
  exceso_receta: "!",
  pedido_anticipado: "!",
  a_demanda: "·",
  unidades_incompatibles: "?",
  sin_datos_dosis: "·",
};

// otraPresentacion: el ítem es una otra presentación de lo autorizado (explica por qué no hay días).
export function detalleCobertura(c: CoberturaItem, opciones?: { guardado?: boolean; otraPresentacion?: boolean }): string {
  const guardado = opciones?.guardado === true;
  const partes: string[] = [];
  if (c.estado === "a_demanda") {
    partes.push("El formulario indica medicación a demanda (sin dosis diaria fija).");
  } else if (c.estado === "sin_datos_dosis" && opciones?.otraPresentacion === true) {
    partes.push("La presentación no es la misma que la autorizada: sin los mg de las dos no se pueden calcular los días.");
  } else if (c.estado === "sin_datos_dosis") {
    partes.push(
      guardado
        ? "Este ítem se creó sin datos suficientes de envase o dosis para calcular los días de cobertura."
        : "Completá el contenido por envase (o el formulario es anterior sin dosis numérica) para calcular los días.",
    );
  } else if (c.estado === "unidades_incompatibles") {
    partes.push("La unidad del envase de la receta no coincide con la unidad de la dosis del formulario. Revisalo a mano.");
  } else if (c.estado === "pedido_anticipado") {
    if (c.anterior) {
      const entrega = c.anterior.fechaDispensa ? `el ${fechaCorta(c.anterior.fechaDispensa)}` : "antes";
      const diasAnt = c.anterior.dias ? ` (${c.anterior.dias} días)` : "";
      const rest = c.anterior.diasRestantes !== null ? ` — le quedan ${c.anterior.diasRestantes} días` : "";
      partes.push(
        `Entregado ${entrega}${diasAnt}: todavía tiene cobertura hasta el ${fechaCorta(c.anterior.hasta)}${rest}.`,
      );
    }
    if (c.dias !== null) {
      const hastaTxt = c.hasta ? ` (hasta el ${fechaCorta(c.hasta)})` : "";
      partes.push(`Esta receta cubre ${c.dias} ${c.dias === 1 ? "día" : "días"}${hastaTxt}.`);
    }
    if (c.excesoReceta) {
      partes.push("Además la cantidad pedida supera 1 mes según la dosis autorizada.");
    }
  } else if (c.estado === "exceso_receta") {
    const hastaTxt = c.hasta ? ` (hasta el ${fechaCorta(c.hasta)})` : "";
    partes.push(
      guardado
        ? `Esta receta cubre ${c.dias} días${hastaTxt}, por encima de 1 mes según la dosis autorizada.`
        : `Esta receta cubre ${c.dias} días${hastaTxt}, por encima de 1 mes según la dosis autorizada. Podés crear el pedido igual.`,
    );
  } else if (c.estado === "ok") {
    const hastaTxt = c.hasta ? ` (próxima renovación estimada: ${fechaCorta(c.hasta)})` : "";
    partes.push(`Esta receta cubre ${c.dias} ${c.dias === 1 ? "día" : "días"}${hastaTxt}.`);
    if (c.anterior && c.anterior.fechaDispensa) {
      partes.push(`Última entrega el ${fechaCorta(c.anterior.fechaDispensa)} (cubría hasta el ${fechaCorta(c.anterior.hasta)}): corresponde renovar.`);
    }
    if (c.anterior === null) partes.push("Sin entregas previas registradas.");
  }

  if (c.enCurso) {
    partes.push(textoPedidoEnCurso(c.enCurso));
  }
  return partes.join(" ");
}
