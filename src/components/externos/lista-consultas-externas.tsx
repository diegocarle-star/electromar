import Link from "next/link";
import type { ReactNode } from "react";
import { ListaConversaciones } from "@/components/chat/lista-conversaciones";
import { EtiquetaEstadoExterna } from "@/components/externos/etiqueta-estado-externa";
import {
  tieneMensajesNuevos,
  type LadoConsulta,
  type ResumenConsultaExterna,
} from "@/lib/externos/estado";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export function ListaConsultasExternas({
  titulo,
  consultas,
  seleccionadaId,
  vista,
  basePath,
  puedeAbrir,
  filtros,
  queryString = "",
}: {
  titulo: string;
  consultas: ResumenConsultaExterna[];
  seleccionadaId: number | null;
  vista: LadoConsulta;
  basePath: string;
  puedeAbrir: boolean;
  filtros?: ReactNode;
  queryString?: string;
}) {
  const vacioTitulo = vista === "externo" ? TEXTOS_EXTERNOS.vacioExternoTitulo : TEXTOS_EXTERNOS.vacioInternoTitulo;
  const vacioTexto = vista === "externo" ? TEXTOS_EXTERNOS.vacioExternoTexto : TEXTOS_EXTERNOS.vacioInternoTexto;

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-linea-suave px-4 py-3">
        <h2 className="titulo">{titulo}</h2>
        {puedeAbrir && (
          <Link href={`${basePath}/nueva`} className="boton min-h-11 shrink-0">
            {TEXTOS_EXTERNOS.nuevaConsulta}
          </Link>
        )}
      </div>

      {filtros}

      {consultas.length === 0 ? (
        <div className="px-5 py-8">
          <h3 className="text-lg font-semibold text-oscuro">{vacioTitulo}</h3>
          <p className="mt-2 max-w-[60ch] text-gris">{vacioTexto}</p>
        </div>
      ) : (
        <ListaConversaciones
          seleccionadaId={seleccionadaId}
          textoSinLeer={TEXTOS_EXTERNOS.mensajeNuevo}
          filas={consultas.map((c) => {
            const noLeido = tieneMensajesNuevos({
              ultimoMensajeEn: c.ultimo_mensaje_en,
              ultimoMensajeDe: c.ultimo_mensaje_de,
              vistoEn: c.visto_en,
              miLado: vista,
            });
            const subtitulo =
              vista === "interno"
                ? `${c.externo_nombre ?? "Externo"} · ${c.abierta_por_nombre}`
                : c.abierta_desde === "interno"
                  ? TEXTOS_EXTERNOS.abiertaDesdeInterno
                  : `${TEXTOS_EXTERNOS.abiertaPor}: ${c.abierta_por_nombre}`;
            const extracto =
              vista === "interno" && c.estado === "finalizada" && c.nombre_expediente
                ? `Exp.: ${c.nombre_expediente}`
                : `Último mensaje: ${c.ultimo_mensaje_de === "externo" ? (c.externo_nombre ?? "Organización externa") : TEXTOS_EXTERNOS.entidadInterna}`;

            return {
              id: c.id,
              href: `${basePath}/${c.id}${queryString}`,
              titulo: `#${c.id} · ${c.asunto}`,
              subtitulo,
              extracto,
              fechaIso: c.ultimo_mensaje_en,
              noLeido,
              etiqueta: (
                <>
                  <EtiquetaEstadoExterna estado={c.estado} />
                  {vista === "interno" && c.externo_nombre && (
                    <span className="rounded-chico border border-linea-suave bg-superficie-2 px-2 py-0.5 text-xs font-semibold text-oscuro">
                      {c.externo_nombre}
                    </span>
                  )}
                  {noLeido && (
                    <span className="rounded-full bg-bordo px-2 py-0.5 text-xs font-bold text-white">
                      {TEXTOS_EXTERNOS.mensajeNuevo}
                    </span>
                  )}
                </>
              ),
            };
          })}
        />
      )}
    </>
  );
}
