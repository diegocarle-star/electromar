// Une las filas de un mismo DNI (aparece en varias hojas) en un solo afiliado.
// Reglas de precedencia, de la más simple a la más segura:
//  - nombre, condición, obra social, provincia, localidad: gana el primer dato
//    no vacío, en el orden de las hojas del archivo;
//  - formulario: valen todas las fechas (la más alta queda como vigente); un
//    "SI" sin fecha solo cuenta si ninguna hoja trae fecha; "NO" no suma nada;
//  - un confidencial lo es en todas las hojas (el código viene de la hoja HIV);
//  - medicación: una línea por descripción; si alguna viene de recupero SUR,
//    la línea queda marcada.
import { LIMITES, type ProgramaAfiliado } from "../validar";
import type { RegistroFila } from "./fila";
import { acotar, clave, compactar } from "./texto";
import type { AfiliadoImportable, MedicacionImportable, ProblemaFila, TipoProblema } from "./tipos";
import { GRAVEDAD } from "./tipos";

type Anotar = (registro: RegistroFila, tipo: TipoProblema) => void;
export type Unido = { afiliado: AfiliadoImportable; hojas: string[] };

// Si el afiliado es confidencial, el código al final del nombre (en otras hojas) no es parte del nombre.
function nombreSinCodigo(r: RegistroFila, codigo: string | null): string {
  if (!codigo || r.codigo) return r.nombre;
  const partes = r.nombre.split(" ");
  return partes[partes.length - 1] === codigo ? partes.slice(0, -1).join(" ") : r.nombre;
}

function unirProgramas(registros: RegistroFila[]): ProgramaAfiliado[] {
  const porPrograma = new Map<string, ProgramaAfiliado>();
  for (const r of registros) {
    if (r.tipo === "auditoria" || r.tipo === "sur") continue;
    const actual = porPrograma.get(r.tipo);
    porPrograma.set(r.tipo, {
      programa: r.tipo,
      diagnostico: actual?.diagnostico ?? r.diagnostico,
      porcentaje: actual?.porcentaje ?? r.porcentaje,
    });
  }
  return [...porPrograma.values()];
}

function unirMedicaciones(registros: RegistroFila[]): MedicacionImportable[] {
  const porClave = new Map<string, MedicacionImportable>();
  for (const r of registros) {
    if (!r.medicacion) continue;
    const k = clave(r.medicacion);
    const actual = porClave.get(k);
    porClave.set(k, { descripcion: actual?.descripcion ?? r.medicacion, aplica_sur: (actual?.aplica_sur ?? false) || r.tipo === "sur" });
  }
  return [...porClave.values()];
}

// Las notas entran en orden de importancia hasta el límite de la base; si no
// entran todas, la última se recorta y se avisa.
function unirNotas(registros: RegistroFila[]): { notas: string | null; recortadas: boolean } {
  const lineas = [...new Set(registros.flatMap((r) => r.notas))];
  let notas = "";
  for (const linea of lineas) {
    const candidata = notas === "" ? linea : `${notas}\n${linea}`;
    if (candidata.length <= LIMITES.notasMax) {
      notas = candidata;
      continue;
    }
    const espacio = LIMITES.notasMax - (notas === "" ? 0 : notas.length + 1);
    if (espacio > 1) notas = (notas === "" ? "" : `${notas}\n`) + acotar(linea, espacio).texto;
    return { notas, recortadas: true };
  }
  return { notas: notas === "" ? null : notas, recortadas: false };
}

function unirFormularios(registros: RegistroFila[]): Pick<AfiliadoImportable, "formularios" | "formulario_sin_fecha"> {
  const fechas = new Set<string>();
  let sinFecha = false;
  for (const r of registros) {
    if (r.envio?.estado === "con_fecha") fechas.add(r.envio.fecha);
    if (r.envio?.estado === "sin_fecha") sinFecha = true;
  }
  return { formularios: [...fechas].sort(), formulario_sin_fecha: sinFecha && fechas.size === 0 };
}

const primero = <T>(registros: RegistroFila[], leer: (r: RegistroFila) => T | null): T | null => {
  for (const r of registros) {
    const valor = leer(r);
    if (valor !== null) return valor;
  }
  return null;
};

export function unirRegistros(registros: RegistroFila[], anotar: Anotar): Unido {
  const codigo = primero(registros, (r) => r.codigo);
  const base = registros[0];
  const nombre = nombreSinCodigo(base, codigo);
  const hojas = [...new Set(registros.map((r) => r.hoja))];

  registros.forEach((r, i) => {
    if (i === 0) return;
    if (clave(nombreSinCodigo(r, codigo)) !== clave(nombre)) anotar(r, "nombre_distinto");
    // La misma hoja dos veces para el mismo DNI.
    if (registros.slice(0, i).some((anterior) => anterior.hoja === r.hoja)) anotar(r, "dni_repetido_en_hoja");
  });

  const obra = primero(registros, (r) => r.obraSocial);
  const { notas, recortadas } = unirNotas(registros);
  if (recortadas) anotar(base, "notas_recortadas");

  return {
    hojas,
    afiliado: {
      dni: base.dni,
      cuil: primero(registros, (r) => r.cuil),
      apellido_nombre: compactar(nombre),
      es_confidencial: codigo !== null,
      codigo_confidencial: codigo,
      condicion: primero(registros, (r) => r.condicion),
      obra_social: obra?.nombre ?? null,
      plan: obra?.plan ?? null,
      provincia: primero(registros, (r) => r.provincia),
      localidad: primero(registros, (r) => r.localidad),
      notas,
      ...unirFormularios(registros),
      programas: unirProgramas(registros),
      medicaciones: unirMedicaciones(registros),
    },
  };
}

export const problemaDe = (r: RegistroFila, tipo: TipoProblema): ProblemaFila => ({
  hoja: r.hoja,
  fila: r.fila,
  tipo,
  gravedad: GRAVEDAD[tipo],
});
