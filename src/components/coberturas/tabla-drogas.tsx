import type { Droga } from "@/lib/coberturas";
import { NOMBRE_RECUPERO_SUR, TEXTOS } from "@/lib/coberturas/textos";

const dinero = (n: number | null) =>
  n === null ? TEXTOS.sinPrecio : n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });

// Tabla del vademécum: una fila por droga, con el botón para editarla.
export function TablaDrogas({ drogas, alEditar }: { drogas: Droga[]; alEditar: (d: Droga) => void }) {
  return (
    <>
      {drogas.length === 0 ? (
        <p className="text-sm text-gris">{TEXTOS.catalogoVacio}</p>
      ) : (
        <div className="tabla-contenedor">
          <table className="w-full min-w-[46rem] border-collapse text-left">
            <caption className="sr-only">{TEXTOS.tituloDrogas}</caption>
            <thead>
              <tr>
                <th scope="col">{TEXTOS.campoNombre}</th>
                <th scope="col">{TEXTOS.campoRecuperoSur}</th>
                <th scope="col">{TEXTOS.campoPermiteAlternativo}</th>
                <th scope="col">{TEXTOS.campoPrecioGuia}</th>
                <th scope="col">{TEXTOS.campoPrecioMisValidaciones}</th>
                <th scope="col">
                  <span className="sr-only">{TEXTOS.editar}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {drogas.map((d) => (
                <tr key={d.id} className="align-top">
                  <th scope="row" className="font-semibold">
                    {d.nombre}
                    {d.alfabetaRegistro ? (
                      <span className="ml-2 inline-block rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-oscuro align-middle">
                        Alfa Beta
                      </span>
                    ) : null}
                    {d.presentacion && <span className="block text-xs font-normal text-gris">{d.presentacion}</span>}
                    {!d.activo && <span className="block text-xs font-normal text-gris">{TEXTOS.inactivo}</span>}
                  </th>
                  <td className="text-sm">{NOMBRE_RECUPERO_SUR[d.recuperoSur]}</td>
                  <td className="text-sm">{d.permiteAlternativo ? TEXTOS.si : TEXTOS.no}</td>
                  <td className="text-sm whitespace-nowrap">{dinero(d.precioGuia)}</td>
                  <td className="text-sm whitespace-nowrap">{dinero(d.precioMisValidaciones)}</td>
                  <td className="text-right">
                    <button type="button" className="boton-sec chico" onClick={() => alEditar(d)} aria-label={`${TEXTOS.editar}: ${d.nombre}`}>
                      {TEXTOS.editar}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
