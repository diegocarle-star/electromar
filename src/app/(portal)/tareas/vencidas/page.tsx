import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getTareasParaHabilitar, puedeHabilitarVencidas, type TareaParaHabilitar } from "@/lib/tareas";
import { TEXTOS } from "@/lib/tareas/textos";
import { estaHabilitada, fechaHoraLargaAR, paraInput } from "@/lib/tareas/tiempo";
import { EtiquetasTarea } from "@/components/tareas/etiquetas";
import { FormHabilitar } from "@/components/tareas/form-habilitar";

export const metadata: Metadata = { title: TEXTOS.vencidasParaHabilitar };

// Para quien tiene el permiso "Puede habilitar tareas vencidas", sea admin o
// no: las vencidas de las demás personas, con lo justo para decidir (sin
// descripción, chat ni historial). Sin el permiso, 404. La base lo vuelve a
// controlar (tareas_para_habilitar y habilitar_tarea_vencida).
export default async function VencidasParaHabilitarPage() {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await puedeHabilitarVencidas(usuario))) notFound();
  const ahora = new Date();

  let tareas: TareaParaHabilitar[] = [];
  let fallo = false;
  try {
    tareas = await getTareasParaHabilitar();
  } catch {
    fallo = true;
  }
  // Primero las que nadie habilitó (son las que traban a alguien).
  const ordenadas = [...tareas].sort(
    (a, b) => Number(estaHabilitada(a, ahora)) - Number(estaHabilitada(b, ahora)) || a.venceEn.localeCompare(b.venceEn),
  );

  return (
    <div className="max-w-3xl">
      <h2 className="titulo">{TEXTOS.vencidasParaHabilitar}</h2>
      <p className="bajada">{TEXTOS.bajadaParaHabilitar}</p>
      <div className="mt-8">
        {fallo ? (
          <p role="alert" className="aviso aviso-error">
            No se pudieron cargar las tareas vencidas. Probá de nuevo en un rato.
          </p>
        ) : ordenadas.length === 0 ? (
          <p className="aviso aviso-ok">{TEXTOS.vacioParaHabilitar}</p>
        ) : (
          <ul className="space-y-4">
            {ordenadas.map((t) => (
              <li key={t.id} className="panel">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="text-lg font-semibold text-oscuro [overflow-wrap:anywhere]">{t.titulo}</h3>
                  <EtiquetasTarea tarea={t} ahora={ahora} />
                </div>
                <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-gris">{TEXTOS.asignadaA}</dt>
                    <dd className="text-tinta">{t.asignadoNombre}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-gris">{TEXTOS.fechaLimiteOriginal}</dt>
                    <dd className="text-tinta">
                      {TEXTOS.vencioEl(fechaHoraLargaAR(t.venceEn))}
                      <span className="block text-gris">{TEXTOS.vecesHabilitada(t.habilitaciones)}</span>
                    </dd>
                  </div>
                  {t.habilitadaHasta && (
                    <div>
                      <dt className="font-semibold text-gris">{TEXTOS.nuevaFechaLimite}</dt>
                      <dd className="text-tinta">{fechaHoraLargaAR(t.habilitadaHasta)}</dd>
                    </div>
                  )}
                </dl>
                {t.estado === "bloqueada" && t.motivoBloqueo && (
                  <p className="aviso mt-4 text-sm [overflow-wrap:anywhere]">
                    <span className="font-semibold">{TEXTOS.motivoBloqueo}:</span> {t.motivoBloqueo}
                  </p>
                )}
                <div className="mt-4 border-t border-linea-suave pt-4">
                  <FormHabilitar tareaId={t.id} minimo={paraInput(ahora)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
