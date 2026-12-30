"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icono } from "@/components/marco/icono";
import {
  crearSedeCartilla,
  editarSedeCartilla,
  eliminarSedeCartilla,
} from "@/app/(portal)/herramientas/prestadores/acciones";
import { TEXTOS } from "@/lib/prestadores/textos";
import type {
  Prestador,
  SedeCartilla,
  ServicioCartilla,
  TipoCartilla,
} from "@/lib/prestadores/tipos";

const T = TEXTOS.cartilla.formulario;

type Props = {
  abierto: boolean;
  tipo: TipoCartilla;
  sede: SedeCartilla | null; // null = alta; con valor = edición
  prestadores: Prestador[];
  sugerencias: {
    rubros?: string[];
    tiposServicio?: string[];
    especialidades?: string[];
    redes: string[];
    provincias: string[];
    zonas?: string[];
  };
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
};

type ServicioEditable = {
  rubro: string;
  tipoServicio: string;
  especialidad: string;
};

export function FormularioCartilla({
  abierto,
  tipo,
  sede,
  prestadores,
  sugerencias,
  onCerrar,
  onGuardado,
}: Props) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const editando = Boolean(sede);

  const [razonSocial, setRazonSocial] = useState(sede?.razonSocial ?? "");
  const [cuit, setCuit] = useState(sede?.cuit ?? "");
  const [prestadorId, setPrestadorId] = useState(sede?.prestadorId ? String(sede.prestadorId) : "");
  const [red, setRed] = useState(sede?.red ?? "");
  const [provincia, setProvincia] = useState(sede?.provincia ?? "");
  const [zona, setZona] = useState(sede?.zona ?? "");
  const [localidad, setLocalidad] = useState(sede?.localidad ?? "");
  const [direccion, setDireccion] = useState(sede?.direccion ?? "");
  const [telefono1, setTelefono1] = useState(sede?.telefono1 ?? "");
  const [telefono2, setTelefono2] = useState(sede?.telefono2 ?? "");
  const [planesBienestar, setPlanesBienestar] = useState(sede?.planesBienestar ?? "");
  const [planesPensando, setPlanesPensando] = useState(sede?.planesPensando ?? "");
  const [observaciones, setObservaciones] = useState(sede?.observaciones ?? "");
  const [servicios, setServicios] = useState<ServicioEditable[]>(() =>
    sede && sede.servicios.length > 0
      ? sede.servicios.map((s) => ({
          rubro: s.rubro ?? "",
          tipoServicio: s.tipoServicio ?? "",
          especialidad: s.especialidad ?? "",
        }))
      : tipo === "medica"
        ? [{ rubro: "", tipoServicio: "", especialidad: "" }]
        : [],
  );

  const [error, setError] = useState("");
  const [confirmandoBaja, setConfirmandoBaja] = useState(false);
  const [enviando, iniciar] = useTransition();

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const actualizarServicio = (idx: number, campo: keyof ServicioEditable, valor: string) => {
    setServicios((prev) => prev.map((sv, i) => (i === idx ? { ...sv, [campo]: valor } : sv)));
  };

  const quitarServicio = (idx: number) => {
    setServicios((prev) => prev.filter((_, i) => i !== idx));
  };

  const agregarServicio = () => {
    setServicios((prev) => [...prev, { rubro: "", tipoServicio: "", especialidad: "" }]);
  };

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    if (!razonSocial.trim()) {
      setError(T.errorNombre);
      return;
    }

    const serviciosLimpios: ServicioCartilla[] =
      tipo === "medica"
        ? servicios
            .map((s) => ({
              rubro: s.rubro.trim() || null,
              tipoServicio: s.tipoServicio.trim() || null,
              especialidad: s.especialidad.trim() || null,
            }))
            .filter((s) => s.rubro || s.tipoServicio || s.especialidad)
        : [];

    const payload = {
      tipo,
      prestadorId: prestadorId ? Number(prestadorId) : null,
      razonSocial,
      cuit,
      direccion,
      zona: tipo === "medica" ? zona : undefined,
      localidad,
      provincia,
      telefono1,
      telefono2,
      planesBienestar,
      planesPensando,
      red,
      servicios: serviciosLimpios,
      observaciones,
    };

    iniciar(async () => {
      const resp = sede
        ? await editarSedeCartilla(sede.id, payload)
        : await crearSedeCartilla(payload);
      if (!resp.ok) {
        setError(resp.error);
        return;
      }
      router.refresh();
      onGuardado(
        sede
          ? T.exitoEditar
          : tipo === "medica"
            ? T.exitoCrearMedica
            : T.exitoCrearFarmacia,
      );
      dialogoRef.current?.close();
    });
  };

  const borrar = () => {
    if (!sede) return;
    setError("");
    iniciar(async () => {
      const resp = await eliminarSedeCartilla(sede.id);
      if (!resp.ok) {
        setError(resp.error);
        return;
      }
      router.refresh();
      onGuardado(tipo === "medica" ? T.exitoEliminarMedica : T.exitoEliminarFarmacia);
      dialogoRef.current?.close();
    });
  };

  const titulo = editando
    ? tipo === "medica"
      ? TEXTOS.cartilla.editarSede
      : TEXTOS.cartilla.editarFarmacia
    : tipo === "medica"
      ? TEXTOS.cartilla.nuevaSede
      : TEXTOS.cartilla.nuevaFarmacia;

  return (
    <dialog
      ref={dialogoRef}
      className="prestador-dialogo"
      aria-labelledby="form-cartilla-titulo"
      onClose={() => {
        setError("");
        setConfirmandoBaja(false);
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !enviando) dialogoRef.current?.close();
      }}
    >
      <form onSubmit={enviar} className="space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-linea-suave pb-4">
          <div>
            <h3 id="form-cartilla-titulo" className="text-lg font-semibold text-oscuro">
              {titulo}
            </h3>
            <p className="mt-1 text-sm text-gris">
              {editando
                ? "El registro se marca como editado manualmente para conservar tus cambios si se reimporta el Excel."
                : "Queda disponible de inmediato y se conserva aunque después se reimporte la Cartilla desde Excel."}
            </p>
          </div>
          <button
            type="button"
            className="marco-icono-btn shrink-0"
            aria-label={TEXTOS.cerrar}
            disabled={enviando}
            onClick={() => dialogoRef.current?.close()}
          >
            <Icono nombre="cerrar" />
          </button>
        </div>

        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-oscuro">Identificación</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="fc-razon" className="mb-1 block text-xs font-semibold text-gris">
                Razón social / Nombre *
              </label>
              <input
                id="fc-razon"
                type="text"
                required
                maxLength={200}
                className="campo"
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="fc-cuit" className="mb-1 block text-xs font-semibold text-gris">
                CUIT (opcional)
              </label>
              <input
                id="fc-cuit"
                type="text"
                maxLength={30}
                className="campo"
                value={cuit}
                onChange={(e) => setCuit(e.target.value)}
                placeholder="30-12345678-9"
              />
            </div>

            <div>
              <label htmlFor="fc-red" className="mb-1 block text-xs font-semibold text-gris">
                Red (vacío = Directo)
              </label>
              <input
                id="fc-red"
                type="text"
                list="fc-lista-redes"
                maxLength={120}
                className="campo"
                value={red}
                onChange={(e) => setRed(e.target.value)}
              />
              <datalist id="fc-lista-redes">
                {sugerencias.redes.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="fc-vinculo" className="mb-1 block text-xs font-semibold text-gris">
                Vínculo con Relevamiento (opcional)
              </label>
              <select
                id="fc-vinculo"
                className="campo"
                value={prestadorId}
                onChange={(e) => setPrestadorId(e.target.value)}
              >
                <option value="">Sin vincular</option>
                {prestadores.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.nombre}
                    {p.cuit ? ` (${p.cuit})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-oscuro">Ubicación y teléfonos</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fc-prov" className="mb-1 block text-xs font-semibold text-gris">
                Provincia
              </label>
              <input
                id="fc-prov"
                type="text"
                list="fc-lista-prov"
                maxLength={100}
                className="campo"
                value={provincia}
                onChange={(e) => setProvincia(e.target.value)}
              />
              <datalist id="fc-lista-prov">
                {sugerencias.provincias.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            {tipo === "medica" && (
              <div>
                <label htmlFor="fc-zona" className="mb-1 block text-xs font-semibold text-gris">
                  Zona
                </label>
                <input
                  id="fc-zona"
                  type="text"
                  list="fc-lista-zonas"
                  maxLength={120}
                  className="campo"
                  value={zona}
                  onChange={(e) => setZona(e.target.value)}
                />
                <datalist id="fc-lista-zonas">
                  {(sugerencias.zonas ?? []).map((z) => (
                    <option key={z} value={z} />
                  ))}
                </datalist>
              </div>
            )}

            <div>
              <label htmlFor="fc-loc" className="mb-1 block text-xs font-semibold text-gris">
                Localidad
              </label>
              <input
                id="fc-loc"
                type="text"
                maxLength={120}
                className="campo"
                value={localidad}
                onChange={(e) => setLocalidad(e.target.value)}
              />
            </div>

            <div className={tipo === "medica" ? "sm:col-span-1" : "sm:col-span-2"}>
              <label htmlFor="fc-dir" className="mb-1 block text-xs font-semibold text-gris">
                Dirección
              </label>
              <input
                id="fc-dir"
                type="text"
                maxLength={250}
                className="campo"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="fc-tel1" className="mb-1 block text-xs font-semibold text-gris">
                Teléfono 1
              </label>
              <input
                id="fc-tel1"
                type="text"
                maxLength={200}
                className="campo"
                value={telefono1}
                onChange={(e) => setTelefono1(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="fc-tel2" className="mb-1 block text-xs font-semibold text-gris">
                Teléfono 2 / WhatsApp
              </label>
              <input
                id="fc-tel2"
                type="text"
                maxLength={250}
                className="campo"
                value={telefono2}
                onChange={(e) => setTelefono2(e.target.value)}
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-oscuro">Planes</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fc-bs" className="mb-1 block text-xs font-semibold text-gris">
                Bienestar Salud (planes o NO)
              </label>
              <input
                id="fc-bs"
                type="text"
                maxLength={120}
                className="campo"
                value={planesBienestar}
                onChange={(e) => setPlanesBienestar(e.target.value)}
                placeholder="Ej.: EC-RG, TODOS o NO"
              />
            </div>
            <div>
              <label htmlFor="fc-ps" className="mb-1 block text-xs font-semibold text-gris">
                Pensando Salud (planes o NO)
              </label>
              <input
                id="fc-ps"
                type="text"
                maxLength={120}
                className="campo"
                value={planesPensando}
                onChange={(e) => setPlanesPensando(e.target.value)}
                placeholder="Ej.: PS100-PS200, TODOS o NO"
              />
            </div>
          </div>
        </fieldset>

        {tipo === "medica" && (
          <fieldset className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-semibold text-oscuro">
                Especialidades y servicios ({servicios.length})
              </legend>
              <button type="button" className="enlace-accion text-xs font-semibold text-bordo hover:underline" onClick={agregarServicio}>
                + {T.agregarServicio}
              </button>
            </div>
            <datalist id="fc-lista-rubros">
              {(sugerencias.rubros ?? []).map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
            <datalist id="fc-lista-tipos">
              {(sugerencias.tiposServicio ?? []).map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <datalist id="fc-lista-esp">
              {(sugerencias.especialidades ?? []).map((esp) => (
                <option key={esp} value={esp} />
              ))}
            </datalist>

            <div className="space-y-2.5">
              {servicios.map((sv, i) => (
                <div
                  key={i}
                  className="grid grid-cols-1 gap-2 rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 p-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
                >
                  <input
                    type="text"
                    list="fc-lista-rubros"
                    className="campo"
                    placeholder="Rubro"
                    aria-label={`Rubro ${i + 1}`}
                    value={sv.rubro}
                    onChange={(e) => actualizarServicio(i, "rubro", e.target.value)}
                  />
                  <input
                    type="text"
                    list="fc-lista-tipos"
                    className="campo"
                    placeholder="Tipo de servicio"
                    aria-label={`Tipo de servicio ${i + 1}`}
                    value={sv.tipoServicio}
                    onChange={(e) => actualizarServicio(i, "tipoServicio", e.target.value)}
                  />
                  <input
                    type="text"
                    list="fc-lista-esp"
                    className="campo"
                    placeholder="Especialidad"
                    aria-label={`Especialidad ${i + 1}`}
                    value={sv.especialidad}
                    onChange={(e) => actualizarServicio(i, "especialidad", e.target.value)}
                  />
                  <button
                    type="button"
                    className="enlace-accion self-center px-2 text-xs font-semibold text-error hover:underline"
                    onClick={() => quitarServicio(i)}
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
          </fieldset>
        )}

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor="fc-obs" className="text-sm font-semibold text-oscuro">
              Observaciones
            </label>
            <span className="text-xs text-gris">{observaciones.length}/500</span>
          </div>
          <textarea
            id="fc-obs"
            rows={2}
            maxLength={500}
            className="campo min-h-[72px] resize-y"
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </div>

        {editando && confirmandoBaja && (
          <div className="aviso aviso-error space-y-3">
            <p className="font-medium">{T.avisoEliminar}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="boton" disabled={enviando} onClick={borrar}>
                {enviando ? TEXTOS.nuevo.eliminando : TEXTOS.nuevo.confirmarEliminar}
              </button>
              <button
                type="button"
                className="boton-sec"
                disabled={enviando}
                onClick={() => setConfirmandoBaja(false)}
              >
                {TEXTOS.nuevo.cancelar}
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linea-suave pt-4">
          <div>
            {editando && !confirmandoBaja && (
              <button
                type="button"
                className="enlace-accion text-sm font-semibold text-error hover:underline"
                disabled={enviando}
                onClick={() => setConfirmandoBaja(true)}
              >
                Eliminar registro
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              className="boton-sec"
              disabled={enviando}
              onClick={() => dialogoRef.current?.close()}
            >
              {TEXTOS.nuevo.cancelar}
            </button>
            <button type="submit" className="boton" disabled={enviando}>
              {enviando ? TEXTOS.nuevo.guardando : editando ? TEXTOS.nuevo.guardarCambios : TEXTOS.nuevo.guardar}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
