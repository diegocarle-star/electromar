"use client";

import { BuscadorAlfaBeta } from "@/components/coberturas/buscador-alfabeta";
import { EtiquetaControl } from "@/components/coberturas/pedidos/etiqueta-control";
import type { Droga } from "@/lib/coberturas";
import {
  drogaPreferidaAlfaBeta,
  sugerirEnvaseDesdeAlfaBeta,
} from "@/lib/coberturas/alfabeta-tipos";
import type { ControlItem } from "@/lib/coberturas/control-droga";
import { TEXTOS_CONTROL } from "@/lib/coberturas/control-droga-textos";
import {
  formatoNumeroDosis,
  NOMBRE_UNIDAD_CONCENTRACION,
  NOMBRE_UNIDAD_DOSIS,
  textoEnvase,
  UNIDADES_CONCENTRACION,
  UNIDADES_DOSIS,
  type UnidadConcentracion,
  type UnidadDosis,
} from "@/lib/coberturas/dosis";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS } from "@/lib/coberturas/pedidos-validar";

export type BorradorItemPedido = {
  clave: string;
  drogaId: string;
  descripcion: string;
  cantidad: string;
  cantidadAutorizada: string;
  laboratorio: string;
  aplicaSur: boolean;
  envaseCantidad: string;
  envaseUnidad: UnidadDosis | "";
  concentracionValor: string;
  concentracionUnidad: UnidadConcentracion | "";
};

export function EditorItemsPedido({
  items,
  drogas,
  controles,
  actualizando,
  controlando = false,
  alCambiarItem,
  alElegirDroga,
  alAgregarItem,
  alQuitarItem,
}: {
  items: BorradorItemPedido[];
  drogas: Droga[];
  // El estado de cada ítem contra el formulario autorizado (por clave); avisa y nunca bloquea.
  controles?: Record<string, ControlItem>;
  actualizando?: Record<string, boolean>;
  controlando?: boolean;
  alCambiarItem: (clave: string, cambio: Partial<BorradorItemPedido>) => void;
  alElegirDroga: (clave: string, drogaId: string) => void;
  alAgregarItem: () => void;
  alQuitarItem: (clave: string) => void;
}) {
  return (
    <fieldset className="panel space-y-4">
      <legend className="subtitulo px-1">{TEXTOS_PEDIDOS.itemsPedido}</legend>

      <div className="space-y-4">
        {items.map((item, idx) => {
          const ctl = controles?.[item.clave];
          const aut = ctl?.autorizado ?? null;
          const envCantAut = aut?.envaseCantidad !== undefined && aut?.envaseCantidad !== null ? formatoNumeroDosis(aut.envaseCantidad) : "";
          const envUnidAut = aut?.envaseUnidad ?? "";
          const concValAut = aut?.concentracionValor !== undefined && aut?.concentracionValor !== null ? formatoNumeroDosis(aut.concentracionValor) : "";
          const concUnidAut = aut?.concentracionUnidad ?? "";
          const difiereDeAut =
            item.envaseCantidad.trim() !== envCantAut ||
            item.envaseUnidad !== envUnidAut ||
            item.concentracionValor.trim() !== concValAut ||
            item.concentracionUnidad !== concUnidAut;
          const puedeTraerEnvase = Boolean(
            aut && aut.envaseCantidad !== undefined && aut.envaseCantidad !== null && aut.envaseUnidad && difiereDeAut,
          );
          const etiquetaEnvForm = puedeTraerEnvase && aut
            ? textoEnvase(aut.envaseCantidad ?? null, aut.envaseUnidad ?? null, aut.concentracionValor ?? null, aut.concentracionUnidad ?? null)
            : null;
          return (
            <div key={item.clave} className="space-y-3 rounded-[var(--radius-medio)] border border-linea-suave p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-oscuro">Ítem {idx + 1}</span>
                {items.length > 1 && (
                  <button type="button" className="boton-sec chico" onClick={() => alQuitarItem(item.clave)}>
                    {TEXTOS_PEDIDOS.quitarItem}
                  </button>
                )}
              </div>

              <BuscadorAlfaBeta
                id={`it-alfabeta-${item.clave}`}
                compacto
                etiqueta="Autocompletar desde Alfa Beta"
                placeholder="Droga, marca comercial o troquel…"
                textoBotonElegir="Completar"
                alElegir={(p) => {
                  const droga = drogaPreferidaAlfaBeta(p);
                  const desc = [droga, p.presentacion].filter(Boolean).join(" ").slice(0, LIMITES_PEDIDOS.descripcionMax);
                  const sug = sugerirEnvaseDesdeAlfaBeta(p);
                  const cambio: Partial<BorradorItemPedido> = { descripcion: desc };
                  if (p.laboratorio) cambio.laboratorio = p.laboratorio.slice(0, LIMITES_PEDIDOS.laboratorioMax);
                  if (sug.envaseCantidad && sug.envaseUnidad) {
                    cambio.envaseCantidad = sug.envaseCantidad;
                    cambio.envaseUnidad = sug.envaseUnidad;
                  }
                  if (sug.concentracionValor && sug.concentracionUnidad) {
                    cambio.concentracionValor = sug.concentracionValor;
                    cambio.concentracionUnidad = sug.concentracionUnidad;
                  }
                  alCambiarItem(item.clave, cambio);
                }}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`it-droga-${item.clave}`} className="mb-1 block text-sm font-semibold">
                    {TEXTOS_PEDIDOS.campoDroga}
                  </label>
                  <select
                    id={`it-droga-${item.clave}`}
                    className="campo"
                    value={item.drogaId}
                    onChange={(e) => alElegirDroga(item.clave, e.target.value)}
                  >
                    <option value="">{TEXTOS_PEDIDOS.sinDrogaVademecum}</option>
                    {drogas
                      .filter((d) => d.activo || String(d.id) === item.drogaId)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.presentacion ? `${d.nombre} (${d.presentacion})` : d.nombre}
                          {d.recuperoSur === "si" ? " · SUR" : ""}
                          {!d.activo ? " · Inactiva" : ""}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={`it-desc-${item.clave}`} className="mb-1 block text-sm font-semibold">
                    {TEXTOS_PEDIDOS.campoDescripcionItem}
                  </label>
                  <input
                    id={`it-desc-${item.clave}`}
                    className="campo"
                    maxLength={LIMITES_PEDIDOS.descripcionMax}
                    value={item.descripcion}
                    onChange={(e) => alCambiarItem(item.clave, { descripcion: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-[var(--radius-chico)] border border-linea-suave bg-superficie-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-oscuro">Contenido del envase en la receta (para calcular días de cobertura)</span>
                  {etiquetaEnvForm && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-bordo underline-offset-4 hover:underline"
                      onClick={() =>
                        alCambiarItem(item.clave, {
                          envaseCantidad: envCantAut,
                          envaseUnidad: envUnidAut,
                          concentracionValor: concValAut,
                          concentracionUnidad: concUnidAut,
                        })
                      }
                    >
                      Traer del formulario ({etiquetaEnvForm})
                    </button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <label htmlFor={`it-env-cant-${item.clave}`} className="mb-1 block text-xs font-semibold">
                      Contenido por envase
                    </label>
                    <input
                      id={`it-env-cant-${item.clave}`}
                      className="campo"
                      inputMode="decimal"
                      placeholder="Ej. 30, 120, 300"
                      value={item.envaseCantidad}
                      onChange={(e) => {
                        const v = e.target.value;
                        alCambiarItem(item.clave, {
                          envaseCantidad: v,
                          ...(v.trim() === ""
                            ? { envaseUnidad: "" }
                            : item.envaseUnidad === ""
                              ? { envaseUnidad: "comprimidos" }
                              : {}),
                        });
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor={`it-env-unid-${item.clave}`} className="mb-1 block text-xs font-semibold">
                      Unidad
                    </label>
                    <select
                      id={`it-env-unid-${item.clave}`}
                      className="campo"
                      value={item.envaseUnidad}
                      onChange={(e) => {
                        const u = e.target.value as UnidadDosis | "";
                        alCambiarItem(item.clave, {
                          envaseUnidad: u,
                          ...(u === "" ? { envaseCantidad: "" } : {}),
                        });
                      }}
                    >
                      <option value="">Sin especificar</option>
                      {UNIDADES_DOSIS.map((u) => (
                        <option key={u} value={u}>
                          {NOMBRE_UNIDAD_DOSIS[u]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`it-conc-val-${item.clave}`} className="mb-1 block text-xs font-semibold">
                      Concentración (opc.)
                    </label>
                    <input
                      id={`it-conc-val-${item.clave}`}
                      className="campo"
                      inputMode="decimal"
                      placeholder="Ej. 50 o 100"
                      value={item.concentracionValor}
                      onChange={(e) => {
                        const v = e.target.value;
                        alCambiarItem(item.clave, {
                          concentracionValor: v,
                          ...(v.trim() === ""
                            ? { concentracionUnidad: "" }
                            : item.concentracionUnidad === ""
                              ? { concentracionUnidad: "mg" }
                              : {}),
                        });
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor={`it-conc-unid-${item.clave}`} className="mb-1 block text-xs font-semibold">
                      Unidad conc.
                    </label>
                    <select
                      id={`it-conc-unid-${item.clave}`}
                      className="campo"
                      value={item.concentracionUnidad}
                      onChange={(e) => {
                        const u = e.target.value as UnidadConcentracion | "";
                        alCambiarItem(item.clave, {
                          concentracionUnidad: u,
                          ...(u === "" ? { concentracionValor: "" } : {}),
                        });
                      }}
                    >
                      <option value="">Sin especificar</option>
                      {UNIDADES_CONCENTRACION.map((u) => (
                        <option key={u} value={u}>
                          {NOMBRE_UNIDAD_CONCENTRACION[u]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="min-h-0">
                {ctl?.estado ? (
                  <EtiquetaControl control={ctl} atenuada={Boolean(actualizando?.[item.clave])} />
                ) : (
                  (actualizando?.[item.clave] ?? controlando) && (item.descripcion.trim() !== "" || item.drogaId !== "") && (
                    <p className="text-xs text-gris">{TEXTOS_CONTROL.controlando}</p>
                  )
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor={`it-cant-${item.clave}`} className="mb-1 block text-sm font-semibold">
                    {TEXTOS_PEDIDOS.campoCantidad}
                  </label>
                  <input
                    id={`it-cant-${item.clave}`}
                    className="campo"
                    inputMode="decimal"
                    value={item.cantidad}
                    onChange={(e) => alCambiarItem(item.clave, { cantidad: e.target.value })}
                  />
                </div>

                <div>
                  <label htmlFor={`it-cant-aut-${item.clave}`} className="mb-1 block text-sm font-semibold">
                    {TEXTOS_PEDIDOS.campoCantidadAutorizada}
                  </label>
                  <input
                    id={`it-cant-aut-${item.clave}`}
                    className="campo"
                    inputMode="decimal"
                    value={item.cantidadAutorizada}
                    onChange={(e) => alCambiarItem(item.clave, { cantidadAutorizada: e.target.value })}
                  />
                </div>

                <div>
                  <label htmlFor={`it-lab-${item.clave}`} className="mb-1 block text-sm font-semibold">
                    {TEXTOS_PEDIDOS.campoLaboratorio}
                  </label>
                  <input
                    id={`it-lab-${item.clave}`}
                    className="campo"
                    maxLength={LIMITES_PEDIDOS.laboratorioMax}
                    value={item.laboratorio}
                    onChange={(e) => alCambiarItem(item.clave, { laboratorio: e.target.value })}
                  />
                </div>
              </div>

              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-oscuro"
                  checked={item.aplicaSur}
                  onChange={(e) => alCambiarItem(item.clave, { aplicaSur: e.target.checked })}
                />
                {TEXTOS_PEDIDOS.siAplicaSur}
              </label>
            </div>
          );
        })}
      </div>

      {items.length < LIMITES_PEDIDOS.itemsMax && (
        <button type="button" className="boton-sec" onClick={alAgregarItem}>
          {TEXTOS_PEDIDOS.agregarItem}
        </button>
      )}
    </fieldset>
  );
}
