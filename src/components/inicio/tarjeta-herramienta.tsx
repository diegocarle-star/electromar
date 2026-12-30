import { IconoHerramienta } from "@/components/icono-herramienta";
import { Icono } from "@/components/marco/icono";
import { hrefHerramienta } from "@/lib/buscar/formato";
import type { Herramienta } from "@/lib/herramientas";

// Tarjeta de una herramienta en la grilla del inicio. Toda la tarjeta es el
// enlace, que pasa por /ir/<slug> (ahí se registra el uso y se valida el
// destino); las internas por permiso llevan su ruta directa (`destinoDirecto`). Si es un enlace externo, abre en otra pestaña y lo avisa.
// Sin descripción: decisión 2 del rediseño (solo el nombre).
// `tono` pinta el chip del ícono (alterna por posición dentro del grupo; es decorativo).
export type TonoChip = "rosa" | "verde";

export function TarjetaHerramienta({ herramienta: h, tono }: { herramienta: Herramienta; tono: TonoChip }) {
  const externa = h.tipo === "enlace";
  const contenido = (
    <>
      <IconoHerramienta slug={h.slug} className={`tarjeta-dibujo chip-${tono}`} claseDibujo="h-[22px] w-[22px]" />
      <span className="min-w-0 flex-1">
        <span className="tarjeta-nombre">{h.nombre}</span>
        {!h.configurada && <span className="tarjeta-nota">Falta configurar el enlace</span>}
        {h.configurada && h.nota && <span className="tarjeta-nota">{h.nota}</span>}
      </span>
      {h.configurada && (
        <span className="tarjeta-flecha" aria-hidden="true">
          <Icono nombre={externa ? "externo" : "flecha"} className="h-4 w-4" />
        </span>
      )}
    </>
  );

  if (!h.configurada) {
    return <div className="tarjeta tarjeta-inactiva">{contenido}</div>;
  }
  return (
    // <a> y no <Link>: /ir/<slug> es una ruta del servidor que redirige.
    <a
      href={h.destinoDirecto ?? hrefHerramienta(h.slug)}
      className="tarjeta"
      {...(externa ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {contenido}
      {externa && <span className="sr-only"> (se abre en otra pestaña)</span>}
    </a>
  );
}
