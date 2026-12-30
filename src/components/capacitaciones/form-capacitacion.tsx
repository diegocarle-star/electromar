"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import {
  borrarCapacitacion,
  guardarCapacitacion,
  type EstadoCapacitacion,
} from "@/app/(portal)/admin/capacitaciones/acciones";
import { extraerVideoId, urlEnYoutube } from "@/lib/capacitaciones/youtube";
import { LIMITES, type PreguntaEditor } from "@/lib/capacitaciones/validar";
import { DATOS_SERIE, RECORDATORIO_MULTISOFT, SERIES, type Serie } from "@/lib/capacitaciones/series";

export type FichaInicial = {
  id: number;
  titulo: string;
  descripcion: string;
  videoId: string;
  publicada: boolean;
  orden: number;
  serie: Serie;
  preguntas: PreguntaEditor[];
};

const preguntaVacia = (): PreguntaEditor => ({ enunciado: "", opciones: ["", ""], correcta: 0 });

// Formulario para crear (sin `inicial`) o editar (con `inicial`) una capacitación.
// Todos los campos viven en el estado del componente: así, si el servidor
// rechaza algo, no se pierde lo que se venía escribiendo.
// `serieInicial`: el apartado con el que arranca una nueva (desde Multisoft
// se llega con la serie ya puesta).
export function FormCapacitacion({ inicial, serieInicial = "ia" }: { inicial?: FichaInicial; serieInicial?: Serie }) {
  const [estado, accion, enviando] = useActionState<EstadoCapacitacion, FormData>(guardarCapacitacion, {});
  const [titulo, setTitulo] = useState(inicial?.titulo ?? "");
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? "");
  const [video, setVideo] = useState(inicial ? urlEnYoutube(inicial.videoId) : "");
  const [orden, setOrden] = useState(String(inicial?.orden ?? 100));
  const [publicada, setPublicada] = useState(inicial?.publicada ?? false);
  const [serie, setSerie] = useState<Serie>(inicial?.serie ?? serieInicial);
  // Las preguntas se conservan en pantalla aunque se elija Multisoft (por si
  // se vuelve a IA), pero a Multisoft se envía siempre la lista vacía.
  const [preguntas, setPreguntas] = useState<PreguntaEditor[]>(inicial?.preguntas ?? []);
  const conCuestionario = DATOS_SERIE[serie].conCuestionario;
  const preguntasQueSeBorran = conCuestionario ? 0 : (inicial?.preguntas.length ?? 0);

  const videoId = extraerVideoId(video);

  // Se envía "a mano" en vez de con <form action>: cuando un formulario con
  // action termina, React lo resetea, y si el servidor rechazó algo se
  // desacomodaría lo que está en pantalla.
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    startTransition(() => accion(datos));
  };

  // Cambia una pregunta sin tocar las demás.
  const cambiar = (i: number, cambio: (p: PreguntaEditor) => PreguntaEditor) =>
    setPreguntas((lista) => lista.map((p, j) => (j === i ? cambio(p) : p)));

  const quitarOpcion = (i: number, k: number) =>
    cambiar(i, (p) => ({
      ...p,
      opciones: p.opciones.filter((_, j) => j !== k),
      // Si se borra la correcta o una anterior, hay que reacomodar la marca.
      correcta: p.correcta === k ? 0 : p.correcta > k ? p.correcta - 1 : p.correcta,
    }));

  return (
    <form onSubmit={enviar} className="space-y-8">
      {inicial && <input type="hidden" name="id" value={inicial.id} />}
      {/* El cuestionario viaja como texto JSON; el servidor lo vuelve a validar. */}
      <input type="hidden" name="preguntas" value={JSON.stringify(conCuestionario ? preguntas : [])} />

      {/* La caja va por fuera: un <legend> dentro de una caja con borde se monta sobre el borde. */}
      <div className="panel">
        <fieldset>
          <legend className="mb-3 text-sm font-semibold">Apartado</legend>
          <div className="flex flex-col gap-3 sm:flex-row sm:gap-8">
            {SERIES.map((s) => (
              <label key={s} className="inline-flex items-start gap-2">
                <input
                  type="radio"
                  name="serie"
                  value={s}
                  checked={serie === s}
                  onChange={() => setSerie(s)}
                  className="mt-1 h-4 w-4 accent-oscuro"
                />
                <span>
                  <span className="font-semibold">{DATOS_SERIE[s].nombre}</span>
                  <span className="block text-sm text-gris">
                    {DATOS_SERIE[s].conCuestionario ? "Video con preguntas de repaso opcionales." : "Grabación sin preguntas."}
                  </span>
                </span>
              </label>
            ))}
          </div>
          {!conCuestionario && <p className="aviso aviso-atencion mt-4 text-sm">{RECORDATORIO_MULTISOFT}</p>}
          {preguntasQueSeBorran > 0 && (
            <p className="aviso aviso-error mt-3 text-sm">
              Al guardar se borran las {preguntasQueSeBorran} {preguntasQueSeBorran === 1 ? "pregunta" : "preguntas"} que
              tenía y sus resultados dejan de verse acá.
            </p>
          )}
        </fieldset>
      </div>

      <section className="space-y-5 panel">
        <div>
          <label htmlFor="titulo" className="mb-1.5 block text-sm font-semibold">
            Título
          </label>
          <input
            id="titulo"
            name="titulo"
            required
            minLength={3}
            maxLength={LIMITES.titulo}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            className="campo"
          />
        </div>

        <div>
          <label htmlFor="descripcion" className="mb-1.5 block text-sm font-semibold">
            Descripción
          </label>
          <textarea
            id="descripcion"
            name="descripcion"
            rows={4}
            maxLength={LIMITES.descripcion}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className="campo"
            aria-describedby="ayuda-descripcion"
          />
          <p id="ayuda-descripcion" className="mt-1.5 text-sm text-gris">
            De qué trata el video y para qué le sirve a quien lo mira.
          </p>
        </div>

        <div>
          <label htmlFor="video" className="mb-1.5 block text-sm font-semibold">
            Link del video de YouTube
          </label>
          <input
            id="video"
            name="video"
            required
            inputMode="url"
            spellCheck={false}
            placeholder="https://youtu.be/…"
            value={video}
            onChange={(e) => setVideo(e.target.value)}
            className="campo"
            aria-describedby="ayuda-video"
          />
          <p id="ayuda-video" className="mt-1.5 text-sm text-gris" aria-live="polite">
            {video.trim() === "" ? (
              "Subí el video a YouTube con visibilidad “No listado” (no “Privado”: un video privado no se puede ver desde el portal) y pegá acá el link del botón Compartir."
            ) : videoId ? (
              <span className="font-semibold text-ok">Link reconocido. Después de guardar, abrí la capacitación y comprobá que el video se reproduzca.</span>
            ) : (
              <span className="font-semibold text-error">No parece un link de YouTube. Copialo desde el botón Compartir del video.</span>
            )}
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-[10rem_1fr] sm:items-start">
          <div>
            <label htmlFor="orden" className="mb-1.5 block text-sm font-semibold">
              Orden en la lista
            </label>
            <input
              id="orden"
              name="orden"
              type="number"
              min={0}
              max={9999}
              step={1}
              value={orden}
              onChange={(e) => setOrden(e.target.value)}
              className="campo"
              aria-describedby="ayuda-orden"
            />
            <p id="ayuda-orden" className="mt-1.5 text-sm text-gris">
              Número más chico = más arriba.
            </p>
          </div>
          <label className="inline-flex items-start gap-2 sm:mt-8">
            <input
              type="checkbox"
              name="publicada"
              checked={publicada}
              onChange={(e) => setPublicada(e.target.checked)}
              className="mt-1 h-4 w-4 accent-oscuro"
            />
            <span>
              <span className="font-semibold">Publicada</span>
              <span className="block text-sm text-gris">
                Sin tildar queda como borrador: solo la ven los administradores.
              </span>
            </span>
          </label>
        </div>
      </section>

      {conCuestionario && (
        <section aria-labelledby="titulo-cuestionario">
          <h3 id="titulo-cuestionario" className="text-xl font-semibold text-oscuro">
            Preguntas de repaso
          </h3>
          <p className="mt-1 max-w-[68ch] text-gris">
            Opcionales. En cada pregunta marcá con el círculo cuál es la opción correcta. Quien responde no ve cuál es
            hasta después de enviar.
          </p>

          <ol className="mt-5 space-y-5">
            {preguntas.map((p, i) => (
              <li key={i} className="panel">
                <div className="flex items-start justify-between gap-4">
                  <label htmlFor={`enunciado-${i}`} className="text-sm font-semibold">
                    Pregunta {i + 1}
                  </label>
                  <button
                    type="button"
                    onClick={() => setPreguntas((lista) => lista.filter((_, j) => j !== i))}
                    className="enlace-accion cursor-pointer text-sm font-semibold text-error underline-offset-4 hover:underline"
                  >
                    Quitar pregunta
                  </button>
                </div>
                <input
                  id={`enunciado-${i}`}
                  value={p.enunciado}
                  maxLength={LIMITES.enunciado}
                  required
                  onChange={(e) => cambiar(i, (q) => ({ ...q, enunciado: e.target.value }))}
                  className="campo mt-1.5"
                />

                <fieldset className="mt-4">
                  <legend className="mb-2 text-sm font-semibold">Opciones (marcá la correcta)</legend>
                  <div className="space-y-2">
                    {p.opciones.map((o, k) => (
                      <div key={k} className="flex items-center gap-3">
                        <input
                          type="radio"
                          name={`correcta-${i}`}
                          checked={p.correcta === k}
                          onChange={() => cambiar(i, (q) => ({ ...q, correcta: k }))}
                          aria-label={`La opción ${k + 1} es la correcta`}
                          className="h-4 w-4 shrink-0 accent-oscuro"
                        />
                        <input
                          value={o}
                          maxLength={LIMITES.opcion}
                          required
                          aria-label={`Pregunta ${i + 1}, opción ${k + 1}`}
                          onChange={(e) =>
                            cambiar(i, (q) => ({
                              ...q,
                              opciones: q.opciones.map((texto, j) => (j === k ? e.target.value : texto)),
                            }))
                          }
                          className="campo"
                        />
                        <button
                          type="button"
                          disabled={p.opciones.length <= LIMITES.opcionesMin}
                          onClick={() => quitarOpcion(i, k)}
                          aria-label={`Quitar la opción ${k + 1} de la pregunta ${i + 1}`}
                          className="enlace-accion shrink-0 cursor-pointer text-sm font-semibold text-gris underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Quitar
                        </button>
                      </div>
                    ))}
                  </div>
                  {p.opciones.length < LIMITES.opcionesMax && (
                    <button
                      type="button"
                      onClick={() => cambiar(i, (q) => ({ ...q, opciones: [...q.opciones, ""] }))}
                      className="mt-3 cursor-pointer text-sm font-semibold text-bordo underline-offset-4 hover:underline"
                    >
                      Agregar opción
                    </button>
                  )}
                </fieldset>
              </li>
            ))}
          </ol>

          {preguntas.length < LIMITES.preguntas && (
            <button
              type="button"
              onClick={() => setPreguntas((lista) => [...lista, preguntaVacia()])}
              className="boton-sec mt-5"
            >
              Agregar pregunta
            </button>
          )}
        </section>
      )}

      <div aria-live="polite">
        {estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}
      </div>

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Guardando…" : inicial ? "Guardar cambios" : "Crear capacitación"}
      </button>
    </form>
  );
}

export function FormBorrarCapacitacion({ id }: { id: number }) {
  const [estado, accion, enviando] = useActionState<EstadoCapacitacion, FormData>(borrarCapacitacion, {});

  return (
    <form action={accion} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <label className="inline-flex items-start gap-2">
        <input type="checkbox" name="confirmo" required className="mt-1 h-4 w-4 accent-oscuro" />
        Entiendo que se borran también las preguntas y los resultados de todos, y que no se puede deshacer.
      </label>
      <div aria-live="polite">
        {estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}
      </div>
      <button type="submit" className="boton-sec" disabled={enviando}>
        {enviando ? "Borrando…" : "Borrar capacitación"}
      </button>
    </form>
  );
}
