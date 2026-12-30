import Link from "next/link";
import { FILTROS_ADMIN, type ConsultaAdmin, type FiltroAdmin } from "@/lib/consultas";
import { numeroConsulta, primeraLinea } from "@/lib/consultas/formato";
import { FILTROS_ADMIN_TEXTO, TEXTOS } from "@/lib/consultas/textos";
import { EtiquetaEstado } from "@/components/consultas/etiqueta-estado";
import { ListaConversaciones } from "@/components/chat/lista-conversaciones";

// Panel izquierdo de los admins: los filtros de siempre arriba y, abajo, las
// consultas. Cada fila lleva al chat y conserva el filtro elegido.
//
// Punto de "sin leer" (regla): lo último lo escribió el empleado y ningún admin
// la abrió después (visto_por_admin_en). La etiqueta "Espera respuesta" es otra
// cosa: sigue puesta hasta que un admin responda o la resuelva, aunque ya la
// haya abierto (es la misma regla del número del menú).
export function ListaConsultasAdmin({
  consultas,
  filtro,
  seleccionadaId,
}: {
  consultas: ConsultaAdmin[];
  filtro: FiltroAdmin;
  seleccionadaId: number | null;
}) {
  return (
    <>
      <div className="shrink-0 border-b border-linea-suave px-4 py-3">
        <h2 className="titulo">{TEXTOS.nombre}</h2>
        <nav aria-label="Filtrar consultas" className="mt-3 flex flex-wrap gap-2">
          {FILTROS_ADMIN.map((f) => (
            <Link
              key={f}
              href={`/admin/reportes?filtro=${f}`}
              aria-current={f === filtro ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${
                f === filtro ? "bg-oscuro text-white" : "border border-linea bg-superficie text-oscuro hover:border-oscuro"
              }`}
            >
              {FILTROS_ADMIN_TEXTO[f]}
            </Link>
          ))}
        </nav>
      </div>

      {consultas.length === 0 ? (
        <div className="px-5 py-8">
          <h3 className="text-lg font-semibold text-oscuro">
            {filtro === "esperan" ? TEXTOS.adminVacioEsperan : TEXTOS.adminVacio}
          </h3>
          <p className="mt-2 max-w-[60ch] text-gris">{TEXTOS.adminVacioTexto}</p>
        </div>
      ) : (
        <ListaConversaciones
          seleccionadaId={seleccionadaId}
          textoSinLeer={TEXTOS.sinLeer}
          filas={consultas.map((c) => ({
            id: c.id,
            href: `/admin/reportes/${c.id}?filtro=${filtro}`,
            titulo: `${numeroConsulta(c.id)} · ${c.autorNombre ?? TEXTOS.usuarioBorrado}`,
            subtitulo: `${c.autorAreas ?? TEXTOS.sinArea} · ${c.herramienta ?? TEXTOS.sinHerramienta}`,
            extracto: c.ultimoExtracto || primeraLinea(c.mensaje),
            fechaIso: c.ultimoMensajeEn,
            noLeido: c.sinLeerAdmin,
            etiqueta: (
              <>
                <EtiquetaEstado estado={c.estado} />
                {c.esperaRespuesta && (
                  <span className="rounded-full bg-bordo px-2 py-0.5 text-xs font-bold text-white">{TEXTOS.esperaRespuesta}</span>
                )}
              </>
            ),
          }))}
        />
      )}
    </>
  );
}
