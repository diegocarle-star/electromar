// Prompts y esquemas JSON estructurados para Gemini (sin padrón de afiliados).
// Imports estrictamente relativos para poder probarse sin Next.js.
import type {
  ArchivoParaIa,
  EntradaCotizacionIa,
  EntradaRecetaIa,
  EntradaSugerenciaSurIa,
} from "./tipos";

export const MODELO_GEMINI_POR_DEFECTO = "gemini-3.5-flash-lite";

const PATRON_MODELO = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$/;
export function esNombreModeloValido(modelo: string): boolean {
  return PATRON_MODELO.test(modelo) && !modelo.includes("..");
}

export type ParteGemini =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export type SolicitudGemini = {
  system: string;
  parts: ParteGemini[];
  schema: Record<string, unknown>;
};

export type CuerpoGemini = {
  systemInstruction: { parts: { text: string }[] };
  contents: { role: "user"; parts: ParteGemini[] }[];
  generationConfig: {
    temperature: number;
    responseMimeType: "application/json";
    responseSchema: Record<string, unknown>;
  };
};

export function armarCuerpoGemini(s: SolicitudGemini): CuerpoGemini {
  return {
    systemInstruction: { parts: [{ text: s.system }] },
    contents: [{ role: "user", parts: s.parts }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: s.schema,
    },
  };
}

function partesArchivos(
  archivo: ArchivoParaIa | null | undefined,
  archivos: readonly ArchivoParaIa[] | null | undefined,
): ParteGemini[] {
  const lista = archivos && archivos.length > 0 ? archivos : archivo ? [archivo] : [];
  return lista.map((a) => ({
    inlineData: { mimeType: a.mime, data: a.base64.replace(/\s+/g, "") },
  }));
}

// Esquemas en subconjunto OpenAPI 3.0 compatibles con AI Studio y Vertex AI Express.
const ESQUEMA_COTIZACION: Record<string, unknown> = {
  type: "OBJECT",
  required: ["cotizaciones"],
  properties: {
    cotizaciones: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["drogueria", "estado", "tipoOferta"],
        properties: {
          drogueria: { type: "STRING", nullable: true },
          estado: { type: "STRING", enum: ["completa", "parcial", "no_cotiza"] },
          tipoOferta: { type: "STRING", enum: ["marca", "alternativo"] },
          importe: { type: "NUMBER", nullable: true },
          desglose: {
            type: "ARRAY",
            nullable: true,
            items: {
              type: "OBJECT",
              required: ["itemId", "importe"],
              properties: {
                itemId: { type: "INTEGER" },
                importe: { type: "NUMBER" },
              },
            },
          },
          plazoEntrega: { type: "STRING", nullable: true },
          plazoPago: { type: "STRING", nullable: true },
          observaciones: { type: "STRING", nullable: true },
        },
      },
    },
  },
};

export function armarSolicitudCotizacion(entrada: EntradaCotizacionIa): SolicitudGemini {
  const lineas: string[] = [
    "Extraé todas las ofertas de droguería del presupuesto (puede venir como texto de correo o uno o varios documentos/fotos adjuntas del mismo pedido).",
    "Si no cotiza, marcá estado='no_cotiza' y dejá importe=null. Si es alternativo u opción 2, marcá tipoOferta='alternativo'. Devolvé importes numéricos en ARS sin símbolo.",
  ];
  if (entrada.drogueriasCatalogo && entrada.drogueriasCatalogo.length > 0) {
    const nombres = entrada.drogueriasCatalogo.slice(0, 80).map((d) => d.nombre).join(", ");
    lineas.push(`Droguerías conocidas en catálogo: ${nombres}.`);
  }
  if (entrada.itemsPedido && entrada.itemsPedido.length > 0) {
    const itemsTxt = entrada.itemsPedido
      .slice(0, 30)
      .map((it) => `id=${it.id}: ${it.descripcion} (cant. ${it.cantidadTexto ?? it.cantidad})`)
      .join(" | ");
    lineas.push(`Ítems del pedido para armar desglose si aparece por ítem: ${itemsTxt}.`);
  }
  if (entrada.textoMail && entrada.textoMail.trim() !== "") {
    lineas.push(`Texto del correo/presupuesto:\n${entrada.textoMail.trim()}`);
  }

  return {
    system:
      "Sos un asistente de compras farmacéuticas en Argentina. Respondés exclusivamente JSON válido ajustado al esquema, sin inventar importes ni campos.",
    parts: [{ text: lineas.join("\n\n") }, ...partesArchivos(entrada.archivo, entrada.archivos)],
    schema: ESQUEMA_COTIZACION,
  };
}

const ESQUEMA_RECETA: Record<string, unknown> = {
  type: "OBJECT",
  required: ["items"],
  properties: {
    dniODocumento: { type: "STRING", nullable: true },
    nombrePaciente: { type: "STRING", nullable: true },
    fechaPrescripcion: { type: "STRING", nullable: true },
    diagnostico: { type: "STRING", nullable: true },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["descripcion", "cantidad"],
        properties: {
          descripcion: { type: "STRING" },
          cantidad: { type: "NUMBER", nullable: true },
          dosisTexto: { type: "STRING", nullable: true },
          laboratorio: { type: "STRING", nullable: true },
        },
      },
    },
  },
};

export function armarSolicitudReceta(entrada: EntradaRecetaIa): SolicitudGemini {
  const lineas: string[] = [
    "Leé la o las recetas médicas adjuntas (pueden ser varias fotos o páginas del mismo pedido) y consolidá en una única respuesta DNI/CUIL del paciente (si figura), nombre, fecha de prescripción (AAAA-MM-DD), diagnóstico y toda la medicación indicada con cantidad numérica de envases.",
    `Fecha actual de referencia: ${entrada.hoy}.`,
  ];
  if (entrada.drogasCatalogo && entrada.drogasCatalogo.length > 0) {
    const drogas = entrada.drogasCatalogo.slice(0, 120).map((d) => d.nombre).join(", ");
    lineas.push(`Nombres de referencia del vademécum (si coinciden, respetalos): ${drogas}.`);
  }
  if (entrada.textoAclaracion && entrada.textoAclaracion.trim() !== "") {
    lineas.push(`Aclaración adicional de carga: ${entrada.textoAclaracion.trim()}`);
  }

  return {
    system:
      "Sos un asistente de farmacia que extrae datos estructurados de recetas médicas argentinas. Nunca inventes DNI, fechas ni drogas que no figuren en el documento.",
    parts: [{ text: lineas.join("\n\n") }, ...partesArchivos(entrada.archivo, entrada.archivos)],
    schema: ESQUEMA_RECETA,
  };
}

const ESQUEMA_SUR: Record<string, unknown> = {
  type: "OBJECT",
  required: ["drogaNormalizada", "recuperoSur"],
  properties: {
    drogaNormalizada: { type: "STRING" },
    presentacionNormalizada: { type: "STRING", nullable: true },
    diagnosticoNormalizado: { type: "STRING", nullable: true },
    recuperoSur: { type: "STRING", enum: ["si", "no", "condicional"] },
    fundamento: { type: "STRING", nullable: true },
  },
};

export function armarSolicitudSugerenciaSur(entrada: EntradaSugerenciaSurIa): SolicitudGemini {
  const partesTexto = [
    "Normalizá la denominación genérica de la droga (DCI), presentación y diagnóstico en español, y sugerí si suele estar alcanzada por Recupero SUR ante la Superintendencia de Servicios de Salud de Argentina (si / no / condicional).",
    `Droga ingresada: ${entrada.droga.trim()}`,
  ];
  if (entrada.presentacion && entrada.presentacion.trim() !== "") {
    partesTexto.push(`Presentación: ${entrada.presentacion.trim()}`);
  }
  if (entrada.diagnostico && entrada.diagnostico.trim() !== "") {
    partesTexto.push(`Diagnóstico / patología: ${entrada.diagnostico.trim()}`);
  }
  return {
    system:
      "Sos un auditor farmacéutico de obras sociales en Argentina. Respondés exclusivamente JSON según el esquema, conservando criterio conservador ('condicional' si depende de esquema o patología).",
    parts: [{ text: partesTexto.join("\n") }],
    schema: ESQUEMA_SUR,
  };
}
