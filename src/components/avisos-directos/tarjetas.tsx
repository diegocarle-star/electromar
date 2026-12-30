import { textoDeTarjeta } from "@/lib/avisos-directos/pantalla";
import { AYUDA_SECCION, NOMBRE_SECCION, TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { ResumenTipo, TipoAviso } from "@/lib/avisos-directos/tipos";
import { CLASE_TIPO, IconoTipo } from "./tipo-aviso";

// Las tres secciones. Tocar una filtra la lista; tocarla de nuevo muestra todo.
export function TarjetasSecciones({
  resumen,
  elegida,
  alElegir,
}: {
  resumen: readonly ResumenTipo[];
  elegida: TipoAviso | "";
  alElegir: (tipo: TipoAviso | "") => void;
}) {
  return (
    <div role="group" aria-label={T.secciones} className="avd-secciones avd-solo-lista">
      {resumen.map((r) => {
        const texto = textoDeTarjeta(r);
        const activa = elegida === r.tipo;
        return (
          <button key={r.tipo} type="button" className={`avd-seccion ${CLASE_TIPO[r.tipo]}`} aria-pressed={activa} onClick={() => alElegir(activa ? "" : r.tipo)}>
            <IconoTipo tipo={r.tipo} />
            <span>
              <span className="avd-seccion-nombre">{NOMBRE_SECCION[r.tipo]}</span>
              <span className="avd-seccion-ayuda">{AYUDA_SECCION[r.tipo]}</span>
            </span>
            <span className="avd-cuenta">
              <span className={texto === T.alDia ? undefined : "avd-cuenta-pide"}>{texto}</span>
              <span className="avd-total">{T.enTotal(r.total)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
