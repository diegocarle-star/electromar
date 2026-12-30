"use client";

// Editor de un horario: nombre, tolerancias, almuerzo opcional, días y
// tolerancias por día (días con entrada/salida). Crear o editar; guarda con
// `guardarHorario` + `guardarDias`. Controlled + onSubmit + startTransition.
import { useState, useTransition, type FormEvent } from "react";
import { guardarDias, guardarHorario } from "@/app/(portal)/admin/horarios/acciones";
import type { HorarioLista } from "@/lib/horarios";
import { validarHorarioForm } from "@/lib/presencia/horario-fecha";
import { diasAGuardar, tienenMismoHorario, type DiaEditable, type HorarioComun } from "@/lib/presencia/vista";
import { mensajeErrorHorario, MensajeError, MensajeOk } from "./comun";
import { SelectorDias } from "./selector-dias";

type DiaEdicion = DiaEditable;

const HORARIO_COMUN_INICIAL: HorarioComun = { entrada: "09:00", salida: "18:00" };

function diasIniciales(h?: HorarioLista): DiaEdicion[] {
  return [1, 2, 3, 4, 5, 6, 7].map((dia) => {
    const existente = h?.dias.find((d) => d.dia === dia);
    return { dia, activo: Boolean(existente), entrada: existente?.entrada ?? "09:00", salida: existente?.salida ?? "18:00" };
  });
}

function comunInicial(h?: HorarioLista): HorarioComun {
  const primero = h?.dias[0];
  return primero ? { entrada: primero.entrada, salida: primero.salida } : HORARIO_COMUN_INICIAL;
}

function aNumero(valor: string): number {
  if (valor.trim() === "") return 0;
  const n = Number(valor);
  return Number.isFinite(n) ? n : NaN;
}

export function EditorHorario({ horario, alListo }: { horario?: HorarioLista; alListo?: () => void }) {
  const editando = Boolean(horario);
  const [nombre, setNombre] = useState(horario?.nombre ?? "");
  const [toleranciaLlegadaMin, setToleranciaLlegadaMin] = useState(String(horario?.tolerancia_llegada_min ?? 0));
  const [toleranciaSalidaMin, setToleranciaSalidaMin] = useState(String(horario?.tolerancia_salida_min ?? 0));
  const [almuerzoDesde, setAlmuerzoDesde] = useState(horario?.almuerzo_desde ?? "");
  const [almuerzoHasta, setAlmuerzoHasta] = useState(horario?.almuerzo_hasta ?? "");
  const [descontarAlmuerzo, setDescontarAlmuerzo] = useState(horario?.descontar_almuerzo ?? false);
  const [dias, setDias] = useState<DiaEdicion[]>(() => diasIniciales(horario));
  const [mismoHorario, setMismoHorario] = useState(() => tienenMismoHorario(horario?.dias ?? []));
  const [comun, setComun] = useState<HorarioComun>(() => comunInicial(horario));

  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const diasActivos = diasAGuardar(dias, mismoHorario, comun);

  function cambiarDia(dia: number, cambios: Partial<DiaEdicion>) {
    setDias((actual) => actual.map((d) => (d.dia === dia ? { ...d, ...cambios } : d)));
  }

  // Al apagar "mismo horario", cada día arranca con el horario común; al prenderlo,
  // el común sale del primer día elegido.
  function cambiarMismo(mismo: boolean) {
    if (mismo) {
      const primero = dias.find((d) => d.activo);
      if (primero) setComun({ entrada: primero.entrada, salida: primero.salida });
    } else {
      setDias((actual) => actual.map((d) => ({ ...d, entrada: comun.entrada, salida: comun.salida })));
    }
    setMismoHorario(mismo);
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAviso(null);

    const tolLlegada = aNumero(toleranciaLlegadaMin);
    const tolSalida = aNumero(toleranciaSalidaMin);

    const problema = validarHorarioForm({
      nombre,
      toleranciaLlegadaMin: tolLlegada,
      toleranciaSalidaMin: tolSalida,
      almuerzoDesde: almuerzoDesde.trim() || null,
      almuerzoHasta: almuerzoHasta.trim() || null,
      descontarAlmuerzo,
      dias: diasActivos,
    });
    if (problema) {
      setError(mensajeErrorHorario(problema));
      return;
    }

    startTransition(async () => {
      const r1 = await guardarHorario({
        id: horario?.id ?? null,
        nombre,
        toleranciaLlegadaMin: tolLlegada,
        toleranciaSalidaMin: tolSalida,
        almuerzoDesde: almuerzoDesde.trim() || null,
        almuerzoHasta: almuerzoHasta.trim() || null,
        descontarAlmuerzo,
      });
      if (r1.error) {
        setError(mensajeErrorHorario(r1.error));
        return;
      }
      const horarioId = r1.id ?? horario?.id;
      if (!horarioId) {
        setError(mensajeErrorHorario("error"));
        return;
      }
      const r2 = await guardarDias({ horarioId, dias: diasActivos });
      if (r2.error) {
        setError(mensajeErrorHorario(r2.error));
        return;
      }
      setAviso(editando ? "Cambios guardados." : "Horario creado.");
      if (!editando) {
        setNombre("");
        setToleranciaLlegadaMin("0");
        setToleranciaSalidaMin("0");
        setAlmuerzoDesde("");
        setAlmuerzoHasta("");
        setDescontarAlmuerzo(false);
        setDias(diasIniciales());
        setMismoHorario(true);
        setComun(HORARIO_COMUN_INICIAL);
      }
      alListo?.();
    });
  }

  const idBase = horario ? `horario-${horario.id}` : "horario-nuevo";

  return (
    <form onSubmit={enviar} className="panel mt-4">
      <h3 className="subtitulo">{editando ? `Editar: ${horario?.nombre}` : "Nuevo horario"}</h3>

      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor={`${idBase}-nombre`} className="mb-1.5 block text-sm font-semibold">
            Nombre
          </label>
          <input
            id={`${idBase}-nombre`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={80}
            required
            className="campo w-full"
            placeholder="Ej. Jornada 8 h"
          />
        </div>

        <div>
          <label htmlFor={`${idBase}-tol-llegada`} className="mb-1.5 block text-sm font-semibold">
            Tolerancia de llegada (minutos)
          </label>
          <input
            id={`${idBase}-tol-llegada`}
            type="number"
            min={0}
            step={1}
            value={toleranciaLlegadaMin}
            onChange={(e) => setToleranciaLlegadaMin(e.target.value)}
            className="campo w-full"
          />
        </div>
        <div>
          <label htmlFor={`${idBase}-tol-salida`} className="mb-1.5 block text-sm font-semibold">
            Tolerancia de salida (minutos)
          </label>
          <input
            id={`${idBase}-tol-salida`}
            type="number"
            min={0}
            step={1}
            value={toleranciaSalidaMin}
            onChange={(e) => setToleranciaSalidaMin(e.target.value)}
            className="campo w-full"
          />
        </div>

        {/* Almuerzo opcional */}
        <div>
          <label htmlFor={`${idBase}-almuerzo-desde`} className="mb-1.5 block text-sm font-semibold">
            Almuerzo desde (opcional)
          </label>
          <input
            id={`${idBase}-almuerzo-desde`}
            type="time"
            value={almuerzoDesde}
            onChange={(e) => setAlmuerzoDesde(e.target.value)}
            className="campo w-full"
          />
        </div>
        <div>
          <label htmlFor={`${idBase}-almuerzo-hasta`} className="mb-1.5 block text-sm font-semibold">
            Almuerzo hasta (opcional)
          </label>
          <input
            id={`${idBase}-almuerzo-hasta`}
            type="time"
            value={almuerzoHasta}
            onChange={(e) => setAlmuerzoHasta(e.target.value)}
            className="campo w-full"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={descontarAlmuerzo}
              onChange={(e) => setDescontarAlmuerzo(e.target.checked)}
              disabled={!almuerzoDesde && !almuerzoHasta}
              className="h-4 w-4 accent-oscuro"
            />
            Descontar el solapamiento real con la franja de almuerzo
          </label>
        </div>
      </div>

      <SelectorDias
        idBase={idBase}
        dias={dias}
        mismoHorario={mismoHorario}
        comun={comun}
        alAlternarDia={(dia) => cambiarDia(dia, { activo: !dias.find((d) => d.dia === dia)?.activo })}
        alCambiarMismo={cambiarMismo}
        alCambiarComun={(cambios) => setComun((actual) => ({ ...actual, ...cambios }))}
        alCambiarDia={cambiarDia}
      />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="submit" className="boton" disabled={pendiente}>
          {editando ? "Guardar cambios" : "Crear horario"}
        </button>
        {editando && (
          <button type="button" className="boton-sec" onClick={alListo} disabled={pendiente}>
            Cerrar
          </button>
        )}
      </div>
      <MensajeError texto={error} />
      <MensajeOk texto={aviso} />
    </form>
  );
}
