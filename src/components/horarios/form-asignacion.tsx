"use client";

// Asignación masiva de un horario: buscador + checkbox múltiple por persona,
// selector de ÁREA ENTERA, fecha de efectividad. `asignarHorario` acepta
// `perfiles` y/o `areaId`, más `desde`. Controlled + onSubmit + startTransition.
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { asignarHorario } from "@/app/(portal)/admin/horarios/acciones";
import type { AreaOpcion, HorarioLista, PerfilParaHorario } from "@/lib/horarios";
import { validarHorarioForm } from "@/lib/presencia/horario-fecha";
import { normalizar } from "@/lib/buscar/formato";
import { mensajeErrorHorario, MensajeError, MensajeOk } from "./comun";

export function FormAsignacion({ horarios, perfiles, areas, hoy }: { horarios: HorarioLista[]; perfiles: PerfilParaHorario[]; areas: AreaOpcion[]; hoy: string }) {
  const [horarioId, setHorarioId] = useState("");
  const [desde, setDesde] = useState(hoy);
  const [busqueda, setBusqueda] = useState("");
  const [seleccionados, setSeleccionados] = useState<string[]>([]);
  const [areaId, setAreaId] = useState("");
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const perfilesFiltrados = useMemo(() => {
    const q = normalizar(busqueda.trim());
    if (!q) return perfiles;
    return perfiles.filter((p) => {
      const enNombre = normalizar(p.nombre).includes(q);
      const enUsuario = normalizar(p.usuario).includes(q);
      const enArea = p.areas.some((a) => normalizar(a).includes(q));
      return enNombre || enUsuario || enArea;
    });
  }, [busqueda, perfiles]);

  function togglePerfil(id: string) {
    setSeleccionados((actual) => (actual.includes(id) ? actual.filter((x) => x !== id) : [...actual, id]));
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAviso(null);

    const sinPerfiles = seleccionados.length === 0 && areaId === "";
    if (!horarioId) return setError(mensajeErrorHorario("horario_invalido"));
    if (sinPerfiles) return setError(mensajeErrorHorario("sin_perfiles"));
    if (desde === "") return setError(mensajeErrorHorario("fecha_invalida"));
    const problemaFecha = validarHorarioForm({ nombre: "x", desde });
    if (problemaFecha === "fecha_invalida") return setError(mensajeErrorHorario("fecha_invalida"));

    startTransition(async () => {
      const r = await asignarHorario({
        perfiles: seleccionados,
        areaId: areaId || undefined,
        horarioId,
        desde,
      });
      if (r.error) setError(mensajeErrorHorario(r.error));
      else {
        setAviso("Asignación guardada.");
        setSeleccionados([]);
        setAreaId("");
      }
    });
  }

  return (
    <section className="panel mt-6" aria-labelledby="asignar-horario">
      <h3 id="asignar-horario" className="text-xl font-semibold text-oscuro">
        Asignar horario
      </h3>
      <p className="mt-1 mb-4 text-gris">
        A quién aplica desde la fecha elegida. Se puede elegir varias personas y/o un área entera. Las asignaciones anteriores vigentes se cierran en esa fecha.
      </p>

      <form onSubmit={enviar} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="asignar-horario-cual" className="mb-1.5 block text-sm font-semibold">
              Horario
            </label>
            <select id="asignar-horario-cual" value={horarioId} onChange={(e) => setHorarioId(e.target.value)} className="campo w-full" required>
              <option value="">Elegí un horario</option>
              {horarios.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="asignar-desde" className="mb-1.5 block text-sm font-semibold">
              Con fecha de efectividad
            </label>
            <input id="asignar-desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="campo w-full" required />
          </div>
        </div>

        {/* Personas: buscador + checkbox múltiple */}
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">Personas</legend>
          <label htmlFor="asignar-buscar" className="sr-only">
            Buscar por nombre o área
          </label>
          <input
            id="asignar-buscar"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o área…"
            className="campo mb-3 w-full sm:max-w-sm"
          />
          {perfilesFiltrados.length === 0 ? (
            <p className="text-sm text-gris">Nadie coincide con la búsqueda.</p>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-[8px] border border-linea-suave p-3">
              {perfilesFiltrados.map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={seleccionados.includes(p.id)} onChange={() => togglePerfil(p.id)} className="h-4 w-4 accent-oscuro" />
                  <span>
                    {p.nombre}
                    {p.areas.length > 0 && <span className="text-sm text-gris"> · {p.areas.join(", ")}</span>}
                  </span>
                </label>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-sm text-gris">
            {seleccionados.length === 0 ? "Nadie elegido." : `${seleccionados.length} ${seleccionados.length === 1 ? "persona elegida" : "personas elegidas"}.`}
          </p>
        </fieldset>

        {/* Área entera */}
        <div className="sm:max-w-sm">
          <label htmlFor="asignar-area" className="mb-1.5 block text-sm font-semibold">
            …o un área entera
          </label>
          <select id="asignar-area" value={areaId} onChange={(e) => setAreaId(e.target.value)} className="campo w-full">
            <option value="">Sin área</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </select>
        </div>

        <div>
          <button type="submit" className="boton-sec" disabled={pendiente}>
            Asignar horario
          </button>
        </div>
      </form>
      <MensajeError texto={error} />
      <MensajeOk texto={aviso} />
    </section>
  );
}
