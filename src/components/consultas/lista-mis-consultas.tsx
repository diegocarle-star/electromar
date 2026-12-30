import Link from "next/link";
import type { ResumenConsulta } from "@/lib/consultas";
import { numeroConsulta, primeraLinea } from "@/lib/consultas/formato";
import { TEXTOS } from "@/lib/consultas/textos";
import { EtiquetaEstado } from "@/components/consultas/etiqueta-estado";
import { ListaConversaciones } from "@/components/chat/lista-conversaciones";

// Panel izquierdo del empleado: "Mis consultas". Cada fila lleva al chat; las
// que tienen una respuesta sin leer llevan el punto y la etiqueta.
export function ListaMisConsultas({
  consultas,
  seleccionadaId,
}: {
  consultas: ResumenConsulta[];
  seleccionadaId: number | null;
}) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-linea-suave px-4 py-3">
        <h2 className="titulo">{TEXTOS.misConsultas}</h2>
        <Link href="/consultas/nueva" className="boton min-h-11 shrink-0">
          {TEXTOS.nuevaConsulta}
        </Link>
      </div>

      {consultas.length === 0 ? (
        <div className="px-5 py-8">
          <h3 className="text-lg font-semibold text-oscuro">{TEXTOS.vacioTitulo}</h3>
          <p className="mt-2 max-w-[60ch] text-gris">{TEXTOS.vacioTexto}</p>
        </div>
      ) : (
        <ListaConversaciones
          seleccionadaId={seleccionadaId}
          textoSinLeer={TEXTOS.respuestaNueva}
          filas={consultas.map((c) => ({
            id: c.id,
            href: `/consultas/${c.id}`,
            titulo: `${numeroConsulta(c.id)} · ${c.herramienta ?? TEXTOS.sinHerramienta}`,
            extracto: c.ultimoExtracto || primeraLinea(c.mensaje),
            fechaIso: c.ultimoMensajeEn,
            noLeido: c.respuestaNueva,
            etiqueta: (
              <>
                <EtiquetaEstado estado={c.estado} />
                {c.respuestaNueva && (
                  <span className="rounded-full bg-bordo px-2 py-0.5 text-xs font-bold text-white">{TEXTOS.respuestaNueva}</span>
                )}
              </>
            ),
          }))}
        />
      )}
    </>
  );
}
