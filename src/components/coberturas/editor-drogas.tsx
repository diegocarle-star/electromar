"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { guardarDroga } from "@/app/(portal)/coberturas/acciones";
import { sugerirSurDrogaConIa } from "@/app/(portal)/coberturas/ia/acciones";
import type { Droga } from "@/lib/coberturas";
import { FormDroga, type BorradorDroga } from "@/components/coberturas/form-droga";
import { TablaDrogas } from "@/components/coberturas/tabla-drogas";
import { TEXTOS_IA } from "@/lib/coberturas/ia/textos";
import { TEXTOS } from "@/lib/coberturas/textos";

type Borrador = BorradorDroga;

const NUEVA: Borrador = {
  id: null,
  nombre: "",
  presentacion: "",
  recuperoSur: "no",
  permiteAlternativo: true,
  precioGuia: "",
  precioMisValidaciones: "",
  activo: true,
  alfabetaRegistro: null,
};

const aTexto = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ","));

function aBorrador(d: Droga): Borrador {
  return {
    id: d.id,
    nombre: d.nombre,
    presentacion: d.presentacion ?? "",
    recuperoSur: d.recuperoSur,
    permiteAlternativo: d.permiteAlternativo,
    precioGuia: aTexto(d.precioGuia),
    precioMisValidaciones: aTexto(d.precioMisValidaciones),
    activo: d.activo,
    alfabetaRegistro: d.alfabetaRegistro ?? null,
  };
}

// Vademécum: tabla de drogas y un formulario para dar de alta o editar una.
export function EditorDrogas({
  drogas,
  iaHabilitada = false,
  borradorInicial = null,
}: {
  drogas: Droga[];
  iaHabilitada?: boolean;
  borradorInicial?: BorradorDroga | null;
}) {
  const solicitudIaRef = useRef(0);
  const [borrador, setBorrador] = useState<Borrador | null>(borradorInicial);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [avisoIa, setAvisoIa] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const [consultandoIa, iniciarIa] = useTransition();

  const cambiar = (cambio: Partial<Borrador>) => {
    solicitudIaRef.current++;
    setBorrador((b) => (b ? { ...b, ...cambio } : b));
    setError(null);
    setAvisoIa(null);
  };

  const abrir = (b: Borrador) => {
    solicitudIaRef.current++;
    setBorrador(b);
    setError(null);
    setMensaje(null);
    setAvisoIa(null);
  };

  const pedirSugerenciaSur = () => {
    if (!borrador || consultandoIa || guardando) return;
    const ticket = ++solicitudIaRef.current;
    setError(null);
    setAvisoIa(null);
    const droga = borrador.nombre;
    const presentacion = borrador.presentacion;

    iniciarIa(async () => {
      const r = await sugerirSurDrogaConIa({ droga, presentacion });
      if (solicitudIaRef.current !== ticket) return;
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setBorrador((actual) =>
        actual
          ? {
              ...actual,
              nombre: r.datos.drogaNormalizada,
              presentacion: r.datos.presentacionNormalizada ?? actual.presentacion,
              recuperoSur: r.datos.recuperoSur,
            }
          : actual,
      );
      setAvisoIa(
        r.datos.fundamento
          ? `${TEXTOS_IA.surSugerido} (${r.datos.fundamento})`
          : TEXTOS_IA.surSugerido,
      );
    });
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!borrador || consultandoIa) return;
    solicitudIaRef.current++;
    iniciar(async () => {
      const r = await guardarDroga(borrador.id, borrador);
      if (r?.error) {
        setError(r.error);
        return;
      }
      setBorrador(null);
      setAvisoIa(null);
      setMensaje(TEXTOS.guardado);
    });
  };

  return (
    <div className="space-y-4">
      <TablaDrogas drogas={drogas} alEditar={(d) => abrir(aBorrador(d))} />

      {borrador ? (
        <FormDroga
          borrador={borrador}
          error={error}
          guardando={guardando}
          iaHabilitada={iaHabilitada}
          consultandoIa={consultandoIa}
          avisoIa={avisoIa}
          alSugerirSur={pedirSugerenciaSur}
          alEnviar={enviar}
          alCambiar={cambiar}
          alCancelar={() => {
            solicitudIaRef.current++;
            setBorrador(null);
            setAvisoIa(null);
          }}
        />
      ) : (
        <button type="button" className="boton-sec" onClick={() => abrir(NUEVA)}>
          {TEXTOS.agregarDroga}
        </button>
      )}
      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
    </div>
  );
}
