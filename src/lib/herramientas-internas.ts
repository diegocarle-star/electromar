// Herramientas que no viven en la tabla `herramientas` sino que dependen de un
// permiso propio (hoy, Coberturas especiales). Se suman a "tus herramientas" del
// inicio solo para quien tiene el permiso. Sin "server-only": es lógica pura.
//
// OJO: esto solo decide qué se MUESTRA. La seguridad de verdad sigue en
// exigirCoberturas() (cada página y acción) y en la RLS de las tablas cob_*.
import { TEXTOS as COBERTURAS } from "@/lib/coberturas/textos";
import { TEXTOS_MEDICO } from "@/lib/coberturas/formularios/medico-textos";
import type { Herramienta } from "@/lib/herramientas";

export const SLUG_COBERTURAS = "coberturas-especiales";
export const SLUG_AUTORIZAR_FORMULARIOS = "autorizar-formularios";

const COBERTURAS_ESPECIALES: Herramienta = {
  id: -1, // no existe en la tabla: no choca con los ids reales (key de React)
  slug: SLUG_COBERTURAS,
  nombre: COBERTURAS.nombre,
  descripcion: null,
  tipo: "interna",
  configurada: true,
  area: null, // cae en "General", que va al final
  destinoDirecto: "/coberturas",
};

// La bandeja del médico: vive en /autorizaciones (fuera de /coberturas, que es
// del área). Con la cantidad de pendientes debajo del nombre, si se pudo leer.
function autorizarFormularios(pendientes: number | null | undefined): Herramienta {
  return {
    id: -2,
    slug: SLUG_AUTORIZAR_FORMULARIOS,
    nombre: TEXTOS_MEDICO.nombre,
    descripcion: null,
    tipo: "interna",
    configurada: true,
    area: null,
    destinoDirecto: "/autorizaciones",
    ...(typeof pendientes === "number" ? { nota: pendientes > 0 ? TEXTOS_MEDICO.tarjetaPendientes(pendientes) : TEXTOS_MEDICO.tarjetaAlDia } : {}),
  };
}

// `autorizaFormularios` y `pendientesFormularios` son opcionales: lo que ya
// llamaba a esta función con solo `gestionaCoberturas` sigue andando igual.
export function conHerramientasInternas(
  lista: Herramienta[],
  permisos: { gestionaCoberturas: boolean; autorizaFormularios?: boolean; pendientesFormularios?: number | null },
): Herramienta[] {
  return [
    ...lista,
    ...(permisos.gestionaCoberturas ? [COBERTURAS_ESPECIALES] : []),
    ...(permisos.autorizaFormularios ? [autorizarFormularios(permisos.pendientesFormularios)] : []),
  ];
}
