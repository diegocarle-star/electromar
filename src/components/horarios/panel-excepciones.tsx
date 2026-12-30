"use client";

// Excepciones por persona y fecha: trabaja (con entrada/salida propia),
// libre, feriado. Upsert por (perfil, fecha). `.panel` + `.tabla-contenedor`.
import { useState, useTransition, type FormEvent } from "react";
import { borrarExcepcion, guardarExcepcion, type TipoExcepcionForm } from "@/app/(portal)/admin/horarios/acciones";
import type { ExcepcionLista, PerfilParaHorario } from "@/lib/horarios";
import { Etiqueta } from "@/components/presencia/etiqueta";
import { fechaVisible } from "@/lib/presencia/formato";
import { ConfirmarQuitar } from "./confirmar-quitar";
import { mensajeErrorHorario, MensajeError, MensajeOk } from "./comun";

const TIPOS: { valor: TipoExcepcionForm; etiqueta: string }[] = [
  { valor: "trabaja", etiqueta: "Trabaja" },
  { valor: "libre", etiqueta: "Día libre" },
  { valor: "feriado", etiqueta: "Feriado" },
];

const NOMBRE_TIPO: Record<TipoExcepcionForm, string> = { trabaja: "Trabaja", libre: "Día libre", feriado: "Feriado" };

export function PanelExcepciones({ excepciones, perfiles, hoy }: { excepciones: ExcepcionLista[]; perfiles: PerfilParaHorario[]; hoy: string }) {
  const [perfilId, setPerfilId] = useState("");
  const [fecha, setFecha] = useState(hoy);
  const [tipo, setTipo] = useState<TipoExcepcionForm>("trabaja");
  const [entrada, setEntrada] = useState("09:00");
  const [salida, setSalida] = useState("18:00");
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAviso(null);
    startTransition(async () => {
      const r = await guardarExcepcion({
        perfilId,
        fecha,
        tipo,
        entrada: tipo === "trabaja" ? entrada : null,
        salida: tipo === "trabaja" ? salida : null,
      });
      if (r.error) setError(mensajeErrorHorario(r.error));
      else setAviso("Excepción guardada.");
    });
  }

  function quitar(x: ExcepcionLista) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      const r = await borrarExcepcion({ perfilId: x.perfil_id, fecha: x.fecha });
      if (r.error) setError(mensajeErrorHorario(r.error));
      else setAviso("Excepción quitada.");
    });
  }

  return (
    <div className="space-y-6">
      <section className="panel" aria-labelledby="nueva-excepcion">
        <h3 id="nueva-excepcion" className="subtitulo">
          Nueva excepción
        </h3>
        <p className="mt-1 mb-4 text-gris">Una excepción por persona y fecha; si ya existe, se reemplaza.</p>

        <form onSubmit={enviar} className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="exc-persona" className="mb-1.5 block text-sm font-semibold">
                Persona
              </label>
              <select id="exc-persona" value={perfilId} onChange={(e) => setPerfilId(e.target.value)} className="campo w-full" required>
                <option value="">Elegí una persona</option>
                {perfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exc-fecha" className="mb-1.5 block text-sm font-semibold">
                Fecha
              </label>
              <input id="exc-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="campo w-full" required />
            </div>
            <div>
              <label htmlFor="exc-tipo" className="mb-1.5 block text-sm font-semibold">
                Tipo
              </label>
              <select id="exc-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoExcepcionForm)} className="campo w-full">
                {TIPOS.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.etiqueta}
                  </option>
                ))}
              </select>
            </div>
            {tipo === "trabaja" && (
              <>
                <div>
                  <label htmlFor="exc-entrada" className="mb-1.5 block text-sm font-semibold">
                    Entrada
                  </label>
                  <input id="exc-entrada" type="time" value={entrada} onChange={(e) => setEntrada(e.target.value)} className="campo w-full" required />
                </div>
                <div>
                  <label htmlFor="exc-salida" className="mb-1.5 block text-sm font-semibold">
                    Salida
                  </label>
                  <input id="exc-salida" type="time" value={salida} onChange={(e) => setSalida(e.target.value)} className="campo w-full" required />
                </div>
              </>
            )}
          </div>
          <div>
            <button type="submit" className="boton" disabled={pendiente}>
              Guardar excepción
            </button>
          </div>
        </form>
        <MensajeError texto={error} />
        <MensajeOk texto={aviso} />
      </section>

      <section className="panel" aria-labelledby="lista-excepciones">
        <h3 id="lista-excepciones" className="subtitulo">
          Excepciones cargadas
        </h3>
        {excepciones.length === 0 ? (
          <p className="mt-4 text-gris">No hay excepciones cargadas.</p>
        ) : (
          <ul className="mt-4 grid gap-2">
            {excepciones.map((x) => (
              <li key={`${x.perfil_id}-${x.fecha}`} className="fila-tarjeta">
                <div className="min-w-0">
                  <p className="break-words font-semibold text-oscuro">{x.perfil_nombre}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-gris">
                    {fechaVisible(x.fecha)}
                    <Etiqueta tono={x.tipo === "trabaja" ? "atencion" : "suave"}>{NOMBRE_TIPO[x.tipo]}</Etiqueta>
                    {x.tipo === "trabaja" && x.entrada && x.salida ? `${x.entrada}–${x.salida}` : null}
                  </p>
                </div>
                <ConfirmarQuitar
                  textoBoton="Quitar"
                  etiquetaBoton={`Quitar excepción de ${x.perfil_nombre} el ${fechaVisible(x.fecha)}`}
                  pregunta="¿Quitar esta excepción?"
                  textoConfirmar="Sí, quitar"
                  deshabilitado={pendiente}
                  alConfirmar={() => quitar(x)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
