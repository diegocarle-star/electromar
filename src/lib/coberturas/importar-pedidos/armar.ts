// Arma pedidos importables y resumen agregado a partir de las hojas leídas
// del Excel de cotizaciones. Cero I/O; los confidenciales se protegen con su código.
import { esEstadoTerminal } from "../estados";
import { celdaATexto, compactar } from "../importar/texto";
import type { HojaLeida } from "../importar/tipos";
import { normalizarDrogueria } from "./droguerias";
import { indicesConPosibleDuplicado } from "./duplicados";
import { armarFila, type ContextoHoja } from "./armar-fila";
import { esBloqueo } from "./fila-identidad";
import { tipoDeHojaPedidos, ubicarColumnasPedidos } from "./hojas";
import { etiquetasDeColumnas } from "./planilla";
import { crearReconocedor, type Reconocedor } from "./reconocer-drogueria";
import type {
  OrigenPedido,
  PedidoImportable,
  ProblemaPedido,
  ResultadoImportacionPedidos,
  ResumenImportacionPedidos,
  TipoProblemaPedido,
} from "./tipos";
import { GRAVEDAD_PEDIDO } from "./tipos";

const hayAlgunDato = (celdas: readonly unknown[]): boolean => celdas.some((c) => compactar(celdaATexto(c)) !== "");

// Nombres de droguería que la propia planilla usa en sus columnas de presupuesto: sirven para
// reconocer esas mismas droguerías cuando aparecen escritas en texto libre.
function catalogoDeDroguerias(hojas: readonly HojaLeida[]): Set<string> {
  const nombres = new Set<string>();
  for (const hoja of hojas) {
    if (!tipoDeHojaPedidos(hoja.nombre)) continue;
    const cols = ubicarColumnasPedidos(hoja.filas);
    if (!cols) continue;
    for (const celdas of hoja.filas.slice(cols.filaEncabezado + 1)) {
      for (const p of cols.presupuestos) {
        const dro = normalizarDrogueria(celdas[p.nombre]);
        if (dro.tipo === "ok") nombres.add(dro.nombre);
      }
    }
  }
  return nombres;
}

function resumir(
  pedidos: readonly PedidoImportable[],
  base: Pick<ResumenImportacionPedidos, "hojas" | "filasLeidas" | "bloqueantes" | "problemasPorTipo">,
): ResumenImportacionPedidos {
  const droguerias = new Set<string>();
  const porEstado: ResumenImportacionPedidos["porEstado"] = {};
  const porCircuito: ResumenImportacionPedidos["porCircuito"] = {};
  let cotizaciones = 0;
  for (const p of pedidos) {
    porEstado[p.estado] = (porEstado[p.estado] ?? 0) + 1;
    porCircuito[p.circuito] = (porCircuito[p.circuito] ?? 0) + 1;
    cotizaciones += p.cotizaciones.length;
    for (const c of p.cotizaciones) droguerias.add(c.drogueria);
  }
  return {
    ...base,
    pedidosValidos: pedidos.length,
    cotizaciones,
    droguerias: [...droguerias].sort((a, b) => a.localeCompare(b, "es")),
    porEstado,
    porCircuito,
  };
}

export function armarImportacionPedidos(hojas: readonly HojaLeida[], hoy: string): ResultadoImportacionPedidos {
  const problemas: ProblemaPedido[] = [];
  const problemasPorTipo: ResumenImportacionPedidos["problemasPorTipo"] = {};
  const sumarProblema = (p: ProblemaPedido) => {
    problemas.push(p);
    problemasPorTipo[p.tipo] = (problemasPorTipo[p.tipo] ?? 0) + 1;
  };
  const avisarEn = (hoja: string, fila: number, tipo: TipoProblemaPedido) =>
    sumarProblema({ hoja, fila, tipo, gravedad: GRAVEDAD_PEDIDO[tipo] });

  const pedidos: PedidoImportable[] = [];
  const origenes: OrigenPedido[] = [];
  const recepcionReal: boolean[] = [];
  const medicaciones: string[] = [];
  const hojasResumen: { nombre: string; filas: number }[] = [];
  const ocurrencias = new Map<string, number>();
  const tieneAbiertoPorDni = new Set<string>();
  const confPorDni = new Map<string, string | null>();
  const reconocer: Reconocedor = crearReconocedor(catalogoDeDroguerias(hojas));
  let filasLeidas = 0;
  let bloqueantes = 0;

  for (const hoja of hojas) {
    const tipo = tipoDeHojaPedidos(hoja.nombre);
    if (!tipo) {
      avisarEn(hoja.nombre, 0, "hoja_desconocida");
      continue;
    }
    const cols = ubicarColumnasPedidos(hoja.filas);
    if (!cols) {
      avisarEn(hoja.nombre, 0, "encabezado_no_encontrado");
      bloqueantes += 1;
      continue;
    }
    const ancho = Math.max(...hoja.filas.map((f) => f.length));
    const ctx: ContextoHoja = {
      tipo,
      cols,
      etiquetas: etiquetasDeColumnas(hoja.filas[cols.filaEncabezado], ancho),
      hoy,
      reconocer,
    };

    let filasHoja = 0;
    for (let i = cols.filaEncabezado + 1; i < hoja.filas.length; i++) {
      if (!hayAlgunDato(hoja.filas[i])) continue;
      filasLeidas += 1;
      filasHoja += 1;
      const numFila = i + 1;

      const resultado = armarFila(hoja.filas[i], ctx, ocurrencias, hoja.comentarios?.[i]);
      if (esBloqueo(resultado)) {
        avisarEn(hoja.nombre, numFila, resultado.bloqueo);
        bloqueantes += 1;
        continue;
      }
      const { pedido } = resultado;
      if (!esEstadoTerminal(pedido.estado)) tieneAbiertoPorDni.add(pedido.dni);
      if (pedido.afiliado.es_confidencial) {
        const previo = confPorDni.get(pedido.dni);
        if (!confPorDni.has(pedido.dni) || (!previo && pedido.afiliado.codigo_confidencial)) {
          confPorDni.set(pedido.dni, pedido.afiliado.codigo_confidencial);
        }
      }
      pedidos.push(pedido);
      origenes.push({ hoja: hoja.nombre, fila: numFila });
      recepcionReal.push(resultado.recepcionReal);
      medicaciones.push(resultado.medicacion);
      for (const t of resultado.avisos) avisarEn(hoja.nombre, numFila, t);
    }
    hojasResumen.push({ nombre: hoja.nombre, filas: filasHoja });
  }

  for (const p of pedidos) {
    p.afiliado.activo = tieneAbiertoPorDni.has(p.dni);
    if (confPorDni.has(p.dni)) {
      p.afiliado.es_confidencial = true;
      if (!p.afiliado.codigo_confidencial) p.afiliado.codigo_confidencial = confPorDni.get(p.dni) ?? null;
    }
  }
  for (const i of indicesConPosibleDuplicado(pedidos, recepcionReal, medicaciones)) {
    avisarEn(origenes[i].hoja, origenes[i].fila, "posible_duplicado");
  }

  return {
    pedidos,
    origenes,
    problemas,
    resumen: resumir(pedidos, { hojas: hojasResumen, filasLeidas, bloqueantes, problemasPorTipo }),
  };
}
