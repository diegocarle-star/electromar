import Link from "next/link";
import type { Tarea } from "@/lib/tareas";
import { tieneMensajeNuevo } from "@/lib/tareas/mensajes";
import { ordenarMisTareas, situacion } from "@/lib/tareas/registro";
import { TEXTOS } from "@/lib/tareas/textos";
import { estaAbierta, fechaHoraAR } from "@/lib/tareas/tiempo";
import { AccesoChat } from "@/components/tareas/acceso-chat";
import { EtiquetasTarea, textoRetraso, tinteFila } from "@/components/tareas/etiquetas";

// "Mis tareas": abiertas por fecha límite (vencidas primero, en rojo; por
// vencer, en rosa) y, debajo, completadas y anuladas. Cada fila lleva al detalle.
export function ListaMisTareas({ tareas, ahora }: { tareas: Tarea[]; ahora: Date }) {
  if (tareas.length === 0) {
    return (
      <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
        <h3 className="text-lg font-semibold text-oscuro">{TEXTOS.vacioTitulo}</h3>
        <p className="mt-2 max-w-[60ch] text-gris">{TEXTOS.vacioTexto}</p>
      </div>
    );
  }

  const ordenadas = ordenarMisTareas(tareas);
  const abiertas = ordenadas.filter(estaAbierta);
  const cerradas = ordenadas.filter((t) => !estaAbierta(t));

  return (
    <div className="space-y-8">
      <section aria-labelledby="titulo-abiertas">
        <h3 id="titulo-abiertas" className="subtitulo mb-3">
          {TEXTOS.abiertas}
        </h3>
        {abiertas.length === 0 ? (
          <p className="aviso aviso-ok">{TEXTOS.sinAbiertas}</p>
        ) : (
          <FilasTareas tareas={abiertas} ahora={ahora} />
        )}
      </section>

      {cerradas.length > 0 && (
        <section aria-labelledby="titulo-cerradas">
          <h3 id="titulo-cerradas" className="subtitulo mb-3">
            {TEXTOS.cerradas}
          </h3>
          <FilasTareas tareas={cerradas} ahora={ahora} />
        </section>
      )}
    </div>
  );
}

function FilasTareas({ tareas, ahora }: { tareas: Tarea[]; ahora: Date }) {
  return (
    <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
      {tareas.map((t) => {
        const retraso = textoRetraso(t);
        return (
          <li
            key={t.id}
            className={`border-b border-linea-suave last:border-b-0 hover:bg-superficie-2 ${tinteFila(situacion(t, ahora))}`}
          >
            <Link
              href={`/tareas/${t.id}`}
              className="block px-5 py-4 sm:px-6"
            >
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className={`font-semibold [overflow-wrap:anywhere] ${t.estado === "anulada" ? "text-gris" : "text-tinta"}`}>
                  {t.titulo}
                </span>
                <EtiquetasTarea tarea={t} ahora={ahora} />
              </span>
              <span className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-gris">
                <span>{TEXTOS.vence(fechaHoraAR(t.venceEn))}</span>
                {t.completadaEn && <span>{TEXTOS.completadaEl(fechaHoraAR(t.completadaEn))}</span>}
                {retraso && <span>{retraso}</span>}
              </span>
              {t.estado === "bloqueada" && t.motivoBloqueo && (
                <span className="mt-1 block text-sm text-tinta [overflow-wrap:anywhere]">
                  <span className="font-semibold">{TEXTOS.motivoBloqueo}:</span> {t.motivoBloqueo}
                </span>
              )}
            </Link>
            <div className="px-5 pb-3 sm:px-6">
              <AccesoChat tareaId={t.id} titulo={t.titulo} ruta="/tareas" nuevo={tieneMensajeNuevo(t, "empleado")} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
