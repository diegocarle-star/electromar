import type { LineaMedicacion } from "@/lib/coberturas";
import { TEXTOS } from "@/lib/coberturas/textos";

// Líneas de medicación del afiliado, con editar, quitar y la confirmación de la baja.
export function ListaMedicacion({
  lineas,
  enBaja,
  ocupado,
  alEditar,
  alPedirBaja,
  alCancelarBaja,
  alQuitar,
}: {
  lineas: LineaMedicacion[];
  enBaja: number | null;
  ocupado: boolean;
  alEditar: (l: LineaMedicacion) => void;
  alPedirBaja: (id: number) => void;
  alCancelarBaja: () => void;
  alQuitar: (id: number) => void;
}) {
  return (
    <>
      {lineas.length === 0 ? (
        <p className="text-sm text-gris">{TEXTOS.sinMedicacion}</p>
      ) : (
        <ul className="divide-y divide-linea-suave">
          {lineas.map((l) => (
            <li key={l.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-tinta [overflow-wrap:anywhere]">{l.descripcion}</p>
                  <p className="text-sm text-gris">
                    {[l.droga, l.cantidadMensual !== null ? TEXTOS.cantidadPorMes(l.cantidadMensual) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="boton-sec chico" onClick={() => alEditar(l)} aria-label={`${TEXTOS.editar}: ${l.descripcion}`}>
                    {TEXTOS.editar}
                  </button>
                  <button type="button" className="boton-sec chico" onClick={() => alPedirBaja(l.id)} aria-label={`${TEXTOS.quitar}: ${l.descripcion}`}>
                    {TEXTOS.quitar}
                  </button>
                </div>
              </div>
              {enBaja === l.id && (
                <div className="aviso aviso-atencion mt-3 flex flex-wrap items-center gap-3">
                  <span>{TEXTOS.confirmarQuitar}</span>
                  <button type="button" className="boton chico" onClick={() => alQuitar(l.id)} disabled={ocupado}>
                    {TEXTOS.siQuitar}
                  </button>
                  <button type="button" className="boton-sec chico" onClick={() => alCancelarBaja()}>
                    {TEXTOS.cancelar}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
