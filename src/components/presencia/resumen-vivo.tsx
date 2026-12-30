// Parte de arriba de /presencia: 4 tarjetas con número grande que filtran la
// lista (aria-pressed) y chips chicos para los demás filtros. Solo presentación.

import type { ConteoVivo } from "@/lib/presencia/vista";
import { TEXTOS_VIVA } from "@/lib/presencia/textos";
import { FILTROS_CHIP, type FiltroVivo } from "./filtros-vivos";

type Tarjeta = { filtro: FiltroVivo; titulo: string; cantidad: number; critica?: boolean };

export function ResumenVivo({
  conteo,
  filtro,
  alElegir,
  actualizando,
  alActualizar,
}: {
  conteo: ConteoVivo;
  filtro: FiltroVivo;
  alElegir: (filtro: FiltroVivo) => void;
  actualizando: boolean;
  alActualizar: () => void;
}) {
  const tarjetas: Tarjeta[] = [
    { filtro: "conectados", titulo: TEXTOS_VIVA.cifras.conectados, cantidad: conteo.conectados },
    { filtro: "ausentes", titulo: TEXTOS_VIVA.cifras.ausentes, cantidad: conteo.ausentes },
    { filtro: "alertas", titulo: TEXTOS_VIVA.cifras.alertas, cantidad: conteo.conAlerta, critica: conteo.conAlerta > 0 },
  ];

  // Tocar la tarjeta activa vuelve a mostrar a todos.
  const elegir = (valor: FiltroVivo) => alElegir(filtro === valor ? "todos" : valor);

  return (
    <>
      <div className="cifras cifras-tres" role="group" aria-label={TEXTOS_VIVA.cifrasTitulo}>
        {tarjetas.map((t) => (
          <button
            key={t.filtro}
            type="button"
            className={`cifra ${t.critica ? "cifra-error" : ""}`}
            aria-pressed={filtro === t.filtro}
            onClick={() => elegir(t.filtro)}
          >
            <span className="cifra-numero">{t.cantidad}</span>
            <span className="cifra-texto">{t.titulo}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={TEXTOS_VIVA.filtrosTitulo}>
        {FILTROS_CHIP.map((valor) => (
          <button key={valor} type="button" className="chip-filtro" aria-pressed={filtro === valor} onClick={() => alElegir(valor)}>
            {TEXTOS_VIVA.filtros[valor] ?? valor}
          </button>
        ))}
        <button type="button" className="chip-filtro" onClick={alActualizar} disabled={actualizando}>
          {actualizando ? TEXTOS_VIVA.actualizando : TEXTOS_VIVA.refrescar}
        </button>
      </div>
    </>
  );
}
