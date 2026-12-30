"use client";

// Pantalla /admin/horarios: pestañas Horarios · Excepciones · Feriados.
// La sección del menú y el título del encabezado salen de
// src/lib/marco/secciones.ts; acá va `<h2 className="titulo">`. Sin lógica de
// servidor: las lecturas llegan resueltas de la página.
import { useState } from "react";
import type { AreaOpcion, AsignacionLista, ExcepcionLista, FeriadoLista, HorarioLista, PerfilParaHorario } from "@/lib/horarios";
import { TEXTOS_HORARIOS } from "@/lib/presencia/textos";
import { idPanel, idPestana, Pestanas, type OpcionPestana } from "@/components/presencia/pestanas";
import { EditorHorario } from "./editor-horario";
import { ListaHorarios } from "./lista-horarios";
import { FormAsignacion } from "./form-asignacion";
import { ListaAsignaciones } from "./lista-asignaciones";
import { PanelExcepciones } from "./panel-excepciones";
import { PanelFeriados } from "./panel-feriados";

type Pestana = "horarios" | "excepciones" | "feriados";
const ID_BASE = "horarios";

export function PantallaHorarios({
  horarios,
  perfiles,
  areas,
  asignaciones,
  excepciones,
  feriados,
  hoy,
  embebida = false,
}: {
  horarios: HorarioLista[];
  perfiles: PerfilParaHorario[];
  areas: AreaOpcion[];
  asignaciones: AsignacionLista[];
  excepciones: ExcepcionLista[];
  feriados: FeriadoLista[];
  hoy: string;
  embebida?: boolean;
}) {
  const [pestana, setPestana] = useState<Pestana>("horarios");
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const editando = horarios.find((h) => h.id === editandoId) ?? null;

  const pestanas: OpcionPestana<Pestana>[] = [
    { valor: "horarios", texto: TEXTOS_HORARIOS.pestanas.horarios },
    { valor: "excepciones", texto: TEXTOS_HORARIOS.pestanas.excepciones },
    { valor: "feriados", texto: TEXTOS_HORARIOS.pestanas.feriados },
  ];

  return (
    <>
      {embebida ? (
        <p className="text-sm text-gris">{TEXTOS_HORARIOS.bajada}</p>
      ) : (
        <>
          <h2 className="titulo">{TEXTOS_HORARIOS.nombre}</h2>
          <p className="bajada">{TEXTOS_HORARIOS.bajada}</p>
        </>
      )}

      <div className={embebida ? "mt-4" : "mt-6"}>
        <Pestanas etiqueta="Secciones de horarios" idBase={ID_BASE} opciones={pestanas} valor={pestana} alCambiar={setPestana} />
      </div>

      {pestana === "horarios" && (
        <div role="tabpanel" id={idPanel(ID_BASE, "horarios")} aria-labelledby={idPestana(ID_BASE, "horarios")} className="mt-2">
          <EditorHorario key={editando ? `e${editando.id}` : "nuevo"} horario={editando ?? undefined} alListo={() => setEditandoId(null)} />
          <ListaHorarios horarios={horarios} editandoId={editandoId} alEditar={setEditandoId} />
          <FormAsignacion horarios={horarios} perfiles={perfiles} areas={areas} hoy={hoy} />
          <ListaAsignaciones asignaciones={asignaciones} />
        </div>
      )}

      {pestana === "excepciones" && (
        <div role="tabpanel" id={idPanel(ID_BASE, "excepciones")} aria-labelledby={idPestana(ID_BASE, "excepciones")} className="mt-6">
          <PanelExcepciones excepciones={excepciones} perfiles={perfiles} hoy={hoy} />
        </div>
      )}

      {pestana === "feriados" && (
        <div role="tabpanel" id={idPanel(ID_BASE, "feriados")} aria-labelledby={idPestana(ID_BASE, "feriados")} className="mt-6">
          <PanelFeriados feriados={feriados} hoy={hoy} />
        </div>
      )}
    </>
  );
}
