// Arma la importación del padrón a partir de las hojas del Excel: lee las
// filas, junta por DNI, cuenta y lista los problemas. Es pura: el reloj ("hoy")
// entra como parámetro y no toca archivos ni la base.
import { PROGRAMAS, type Programa } from "../textos";
import { leerFila, type RegistroFila } from "./fila";
import { tipoDeHoja, ubicarColumnas } from "./hojas";
import { celdaATexto } from "./texto";
import { GRAVEDAD, type HojaLeida, type ProblemaFila, type ResultadoImportacion, type ResumenImportacion, type TipoProblema } from "./tipos";
import { problemaDe, unirRegistros, type Unido } from "./unir";

const FILA_ENCABEZADO_VISIBLE = 1;
const esFilaVacia = (celdas: readonly unknown[]) => celdas.every((c) => celdaATexto(c).trim() === "");

type Lectura = { registros: RegistroFila[]; problemas: ProblemaFila[]; dnisBloqueados: Set<string>; filasPorHoja: { nombre: string; filas: number }[] };

function leerHojas(hojas: readonly HojaLeida[], hoy: string): Lectura {
  const lectura: Lectura = { registros: [], problemas: [], dnisBloqueados: new Set(), filasPorHoja: [] };
  const anotarHoja = (hoja: string, fila: number, tipo: TipoProblema) =>
    lectura.problemas.push({ hoja, fila, tipo, gravedad: GRAVEDAD[tipo] });

  for (const hoja of hojas) {
    const tipo = tipoDeHoja(hoja.nombre);
    if (!tipo) {
      anotarHoja(hoja.nombre, 0, "hoja_desconocida");
      continue;
    }
    const mapa = ubicarColumnas(hoja.filas);
    if (!mapa) {
      anotarHoja(hoja.nombre, FILA_ENCABEZADO_VISIBLE, "encabezado_no_encontrado");
      continue;
    }
    let filas = 0;
    hoja.filas.forEach((celdas, indice) => {
      if (indice <= mapa.filaEncabezado || esFilaVacia(celdas)) return;
      filas++;
      const numeroFila = indice + 1;
      const leida = leerFila(hoja.nombre, tipo, numeroFila, celdas, mapa, hoy);
      leida.problemas.forEach((p) => anotarHoja(hoja.nombre, numeroFila, p));
      if (leida.registro) lectura.registros.push(leida.registro);
      else if (leida.dniBloqueado) lectura.dnisBloqueados.add(leida.dniBloqueado);
    });
    lectura.filasPorHoja.push({ nombre: hoja.nombre, filas });
  }
  return lectura;
}

function agruparPorDni(registros: RegistroFila[]): RegistroFila[][] {
  const grupos = new Map<string, RegistroFila[]>();
  for (const r of registros) grupos.set(r.dni, [...(grupos.get(r.dni) ?? []), r]);
  return [...grupos.values()];
}

function resumir(unidos: Unido[], lectura: Lectura, problemas: ProblemaFila[]): ResumenImportacion {
  const porPrograma = Object.fromEntries(PROGRAMAS.map((p) => [p, 0])) as Record<Programa, number>;
  const resumen: ResumenImportacion = {
    hojas: lectura.filasPorHoja,
    filasLeidas: lectura.filasPorHoja.reduce((total, h) => total + h.filas, 0),
    afiliadosUnicos: unidos.length,
    unidosEntreHojas: unidos.filter((u) => u.hojas.length > 1).length,
    porPrograma,
    codigosConfidenciales: [],
    formularios: { conFecha: 0, sinFecha: 0, sinFormulario: 0 },
    medicaciones: 0,
    problemasPorTipo: {},
  };
  for (const { afiliado: a } of unidos) {
    a.programas.forEach((p) => (porPrograma[p.programa] += 1));
    if (a.codigo_confidencial) resumen.codigosConfidenciales.push(a.codigo_confidencial);
    if (a.formularios.length > 0) resumen.formularios.conFecha++;
    else if (a.formulario_sin_fecha) resumen.formularios.sinFecha++;
    else resumen.formularios.sinFormulario++;
    resumen.medicaciones += a.medicaciones.length;
  }
  resumen.codigosConfidenciales.sort();
  for (const p of problemas) resumen.problemasPorTipo[p.tipo] = (resumen.problemasPorTipo[p.tipo] ?? 0) + 1;
  return resumen;
}

export function armarImportacion(hojas: readonly HojaLeida[], hoy: string): ResultadoImportacion {
  const lectura = leerHojas(hojas, hoy);
  const problemas = [...lectura.problemas];

  // Un confidencial sin código bloquea todas sus filas: no se importa con nombre.
  const registros = lectura.registros.filter((r) => {
    if (!lectura.dnisBloqueados.has(r.dni)) return true;
    problemas.push(problemaDe(r, "codigo_confidencial_ausente"));
    return false;
  });

  const unidos = agruparPorDni(registros).map((grupo) =>
    unirRegistros(grupo, (registro, tipo) => problemas.push(problemaDe(registro, tipo))),
  );

  const orden = new Map(hojas.map((h, i) => [h.nombre, i]));
  problemas.sort((a, b) => (orden.get(a.hoja) ?? 0) - (orden.get(b.hoja) ?? 0) || a.fila - b.fila);
  return { afiliados: unidos.map((u) => u.afiliado), problemas, resumen: resumir(unidos, lectura, problemas) };
}
