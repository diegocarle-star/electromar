"use client";

import { useState, useTransition, type FormEvent } from "react";
import { guardarMedicacion, quitarMedicacion } from "@/app/(portal)/coberturas/acciones";
import { FormMedicacion, type BorradorMedicacion } from "@/components/coberturas/form-medicacion";
import { ListaMedicacion } from "@/components/coberturas/lista-medicacion";
import type { LineaMedicacion } from "@/lib/coberturas";
import { parsearNumero } from "@/lib/coberturas/padron";
import { ERRORES_COBERTURAS, TEXTOS } from "@/lib/coberturas/textos";
import { validarMedicacion } from "@/lib/coberturas/validar";

type OpcionDroga = { id: number; texto: string };
type Borrador = BorradorMedicacion;

const VACIO: Borrador = { id: null, drogaId: "", descripcion: "", cantidad: "" };

// Medicación habitual del afiliado: alta, edición y baja de cada línea.
// La baja pide confirmación porque borra la línea.
export function Medicacion({
  afiliadoId,
  lineas,
  drogas,
}: {
  afiliadoId: number;
  lineas: LineaMedicacion[];
  drogas: OpcionDroga[];
}) {
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [enBaja, setEnBaja] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const cambiar = (cambio: Partial<Borrador>) => {
    setBorrador((b) => (b ? { ...b, ...cambio } : b));
    setError(null);
  };

  const elegirDroga = (valor: string) => {
    const droga = drogas.find((d) => String(d.id) === valor);
    // Si la descripción está vacía, se sugiere el nombre de la droga.
    cambiar({ drogaId: valor, ...(borrador?.descripcion === "" && droga ? { descripcion: droga.texto } : {}) });
  };

  const abrir = (nuevo: Borrador) => {
    setBorrador(nuevo);
    setEnBaja(null);
    setMensaje(null);
    setError(null);
  };

  const editar = (l: LineaMedicacion) =>
    abrir({
      id: l.id,
      drogaId: l.drogaId?.toString() ?? "",
      descripcion: l.descripcion,
      cantidad: l.cantidadMensual?.toString().replace(".", ",") ?? "",
    });

  const guardar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!borrador) return;
    const cantidad = parsearNumero(borrador.cantidad);
    const problema =
      cantidad === "invalido"
        ? ERRORES_COBERTURAS.cantidad_invalida
        : validarMedicacion({ descripcion: borrador.descripcion, cantidadMensual: cantidad });
    if (problema) {
      setError(problema);
      return;
    }
    iniciar(async () => {
      const r = await guardarMedicacion(afiliadoId, {
        id: borrador.id,
        drogaId: borrador.drogaId === "" ? null : Number(borrador.drogaId),
        descripcion: borrador.descripcion,
        cantidadMensual: borrador.cantidad,
      });
      if (r?.error) {
        setError(r.error);
        return;
      }
      setBorrador(null);
      setMensaje(TEXTOS.medicacionGuardada);
    });
  };

  const quitar = (id: number) =>
    iniciar(async () => {
      const r = await quitarMedicacion(afiliadoId, id);
      setEnBaja(null);
      if (r?.error) setError(r.error);
      else setMensaje(TEXTOS.medicacionQuitada);
    });

  return (
    <div className="space-y-4">
      <ListaMedicacion
        lineas={lineas}
        enBaja={enBaja}
        ocupado={ocupado}
        alEditar={editar}
        alPedirBaja={setEnBaja}
        alCancelarBaja={() => setEnBaja(null)}
        alQuitar={quitar}
      />

      {borrador ? (
        <FormMedicacion
          borrador={borrador}
          drogas={drogas}
          ocupado={ocupado}
          alEnviar={guardar}
          alCambiar={cambiar}
          alElegirDroga={elegirDroga}
          alCancelar={() => setBorrador(null)}
        />
      ) : (
        <button type="button" className="boton-sec" onClick={() => abrir(VACIO)}>
          {TEXTOS.agregarMedicacion}
        </button>
      )}

      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </div>
  );
}
