"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { crearPedido } from "@/app/(portal)/coberturas/pedidos/acciones";
import { registrarAdjuntoPedido } from "@/app/(portal)/coberturas/pedidos/adjuntos-acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import { AsistenteRecetaIa } from "@/components/coberturas/pedidos/asistente-receta-ia";
import { EditorItemsPedido, type BorradorItemPedido } from "@/components/coberturas/pedidos/editor-items-pedido";
import { useControlMedicacion } from "@/components/coberturas/pedidos/usar-control-medicacion";
import { SelectorAfiliado } from "@/components/coberturas/pedidos/selector-afiliado";
import {
  claveArchivoElegido,
  elegirArchivosPedido,
  subirAdjuntoPedido,
  type ArchivoPedidoElegido,
} from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import type { Droga } from "@/lib/coberturas";
import type { AfiliadoParaPedido, MedicacionHabitualPedido } from "@/lib/coberturas-pedidos";
import {
  MAX_ADJUNTOS_POR_PEDIDO,
  NOMBRE_TIPO_ADJUNTO_COB,
  tamanoLegible,
  TIPOS_ADJUNTO_COB,
  type TipoAdjuntoCob,
} from "@/lib/coberturas/adjuntos";
import { resumenSinAutorizar, TEXTOS_CONTROL } from "@/lib/coberturas/control-droga-textos";
import { formatoNumeroDosis } from "@/lib/coberturas/dosis";
import { fechaCorta } from "@/lib/coberturas/formato";
import type { ResultadoRecetaIa } from "@/lib/coberturas/ia/tipos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarNuevoPedido } from "@/lib/coberturas/pedidos-validar";
import { CIRCUITOS, NOMBRE_CIRCUITO, type Circuito } from "@/lib/coberturas/textos";

type AdjuntoEnCola = {
  elegido: ArchivoPedidoElegido;
  tipo: TipoAdjuntoCob;
};

export function FormNuevoPedido({
  afiliados,
  drogas,
  hoy,
  afiliadoInicialId,
  iaHabilitada = false,
}: {
  afiliados: AfiliadoParaPedido[];
  drogas: Droga[];
  hoy: string;
  afiliadoInicialId: number | null;
  iaHabilitada?: boolean;
}) {
  const router = useRouter();
  const inicial = afiliadoInicialId ? afiliados.find((a) => a.id === afiliadoInicialId) ?? null : null;
  const seq = useRef(2);
  const inputAdjRef = useRef<HTMLInputElement>(null);

  const nuevoVacio = (): BorradorItemPedido => ({
    clave: `item-${seq.current++}`,
    drogaId: "",
    descripcion: "",
    cantidad: "1",
    cantidadAutorizada: "",
    laboratorio: "",
    aplicaSur: false,
    envaseCantidad: "",
    envaseUnidad: "",
    concentracionValor: "",
    concentracionUnidad: "",
  });

  const [afiliadoId, setAfiliadoId] = useState<number | null>(inicial?.id ?? null);
  const [circuito, setCircuito] = useState<Circuito>(inicial?.circuito ?? "estandar");
  const [situacionSss, setSituacionSss] = useState("");
  const [lugarEntrega, setLugarEntrega] = useState(inicial?.lugarRetiro ?? "");
  const [precioGuia, setPrecioGuia] = useState("");
  const [precioMisValidaciones, setPrecioMisValidaciones] = useState("");
  const [exigeMarca, setExigeMarca] = useState(false);
  const [observaciones, setObservaciones] = useState("");
  const [items, setItems] = useState<BorradorItemPedido[]>([
    {
      clave: "item-1",
      drogaId: "",
      descripcion: "",
      cantidad: "1",
      cantidadAutorizada: "",
      laboratorio: "",
      aplicaSur: false,
      envaseCantidad: "",
      envaseUnidad: "",
      concentracionValor: "",
      concentracionUnidad: "",
    },
  ]);
  const [tipoAdjuntoNuevo, setTipoAdjuntoNuevo] = useState<TipoAdjuntoCob>("receta");
  const [adjuntosCola, setAdjuntosCola] = useState<AdjuntoEnCola[]>([]);
  const [pedidoCreadoId, setPedidoCreadoId] = useState<number | null>(null);
  const [progresoAdjuntos, setProgresoAdjuntos] = useState<string | null>(null);
  const [errorAdjuntos, setErrorAdjuntos] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  // Cada ítem contra el último formulario autorizado: avisa, nunca bloquea.
  const control = useControlMedicacion(afiliadoId, items);
  const textoResumenControl = resumenSinAutorizar(control.resumen);

  const seleccionarAfiliado = (af: AfiliadoParaPedido) => {
    setAfiliadoId(af.id);
    setCircuito(af.circuito);
    setLugarEntrega(af.lugarRetiro ?? "");
    setError(null);
  };

  const sumarArchivosACola = (nuevos: readonly ArchivoPedidoElegido[], tipo: TipoAdjuntoCob) => {
    if (nuevos.length === 0) return;
    setAdjuntosCola((prev) => {
      const claves = new Set(prev.map((x) => claveArchivoElegido(x.elegido.archivo)));
      const salida = [...prev];
      for (const elegido of nuevos) {
        if (salida.length >= MAX_ADJUNTOS_POR_PEDIDO) break;
        const c = claveArchivoElegido(elegido.archivo);
        if (claves.has(c)) continue;
        claves.add(c);
        salida.push({ elegido, tipo });
      }
      return salida;
    });
  };

  const aplicarRecetaIa = (r: ResultadoRecetaIa, archivosOriginales: ArchivoPedidoElegido[]) => {
    if (r.afiliadoSugeridoId !== null) {
      const af = afiliados.find((a) => a.id === r.afiliadoSugeridoId);
      if (af) seleccionarAfiliado(af);
    }
    // Regla operativa: la fecha de recepción queda fija en hoy (no la pisa la fecha de prescripción).
    if (r.diagnostico) {
      const diag = `Diagnóstico: ${r.diagnostico}`.slice(0, LIMITES_PEDIDOS.observacionesPedidoMax);
      setObservaciones((prev) => (prev.trim() === "" ? diag : prev));
    }
    if (r.items.length > 0) {
      setItems(
        r.items.slice(0, LIMITES_PEDIDOS.itemsMax).map((it) => ({
          clave: `item-${seq.current++}`,
          drogaId: it.drogaId !== null && drogas.some((d) => d.id === it.drogaId) ? String(it.drogaId) : "",
          descripcion: it.descripcion,
          cantidad: String(it.cantidad).replace(".", ","),
          cantidadAutorizada: "",
          laboratorio: it.laboratorio ?? "",
          aplicaSur: it.aplicaSur,
          envaseCantidad: "",
          envaseUnidad: "",
          concentracionValor: "",
          concentracionUnidad: "",
        })),
      );
    }
    sumarArchivosACola(archivosOriginales, "receta");
    setError(null);
  };

  const alElegirAdjuntos = async (e: ChangeEvent<HTMLInputElement>) => {
    const lista = e.target.files;
    if (!lista || lista.length === 0) return;
    const existentes = adjuntosCola.map((x) => x.elegido);
    const r = await elegirArchivosPedido(lista, MAX_ADJUNTOS_POR_PEDIDO, existentes);
    e.target.value = "";

    const avisos: string[] = [...r.errores];
    if (r.omitidosPorCupo > 0) {
      avisos.push(`Se omitieron ${r.omitidosPorCupo} archivo(s): el máximo es ${MAX_ADJUNTOS_POR_PEDIDO} por pedido.`);
    }
    sumarArchivosACola(r.validos, tipoAdjuntoNuevo);
    setErrorAdjuntos(avisos.length > 0 ? avisos.join(" ") : null);
  };

  const quitarAdjunto = (clave: string) => {
    setAdjuntosCola((prev) => prev.filter((x) => claveArchivoElegido(x.elegido.archivo) !== clave));
    setErrorAdjuntos(null);
  };

  const cambiarTipoAdjunto = (clave: string, tipo: TipoAdjuntoCob) => {
    setAdjuntosCola((prev) =>
      prev.map((x) => (claveArchivoElegido(x.elegido.archivo) === clave ? { ...x, tipo } : x)),
    );
  };

  const agregarDesdeHabitual = (m: MedicacionHabitualPedido) => {
    const sugerido: BorradorItemPedido = {
      clave: `item-${seq.current++}`,
      drogaId: m.drogaId ? String(m.drogaId) : "",
      descripcion: m.descripcion,
      cantidad: m.cantidadMensual ? String(m.cantidadMensual).replace(".", ",") : "1",
      cantidadAutorizada: "",
      laboratorio: "",
      aplicaSur: m.aplicaSur,
      envaseCantidad: m.envaseCantidad !== undefined && m.envaseCantidad !== null ? formatoNumeroDosis(m.envaseCantidad) : "",
      envaseUnidad: m.envaseUnidad ?? "",
      concentracionValor: m.concentracionValor !== undefined && m.concentracionValor !== null ? formatoNumeroDosis(m.concentracionValor) : "",
      concentracionUnidad: m.concentracionUnidad ?? "",
    };
    setItems((prev) => {
      const primeroVacio = prev.length === 1 && prev[0].descripcion.trim() === "" && prev[0].drogaId === "";
      return primeroVacio ? [sugerido] : prev.length < LIMITES_PEDIDOS.itemsMax ? [...prev, sugerido] : prev;
    });
    setError(null);
  };

  const elegirDroga = (clave: string, drogaId: string) => {
    const d = drogas.find((x) => String(x.id) === drogaId);
    setItems((prev) =>
      prev.map((it) => {
        if (it.clave !== clave) return it;
        const nombreDroga = d ? (d.presentacion ? `${d.nombre} (${d.presentacion})` : d.nombre) : "";
        return {
          ...it,
          drogaId,
          descripcion: it.descripcion.trim() === "" && nombreDroga ? nombreDroga : it.descripcion,
          aplicaSur: d ? d.recuperoSur === "si" : it.aplicaSur,
        };
      }),
    );
    setError(null);
  };

  const subirLoteAdjuntos = async (idPedido: number, lote: AdjuntoEnCola[]) => {
    const fallidos: AdjuntoEnCola[] = [];
    const errores: string[] = [];

    for (let i = 0; i < lote.length; i++) {
      const item = lote[i];
      setProgresoAdjuntos(
        lote.length > 1 ? `Subiendo adjunto ${i + 1} de ${lote.length}…` : "Subiendo adjunto…",
      );
      const subido = await subirAdjuntoPedido(item.elegido, idPedido);
      if (!subido) {
        fallidos.push(item);
        errores.push(`${item.elegido.nombre}: no se pudo subir.`);
        continue;
      }
      const res = await registrarAdjuntoPedido(idPedido, {
        ...subido,
        tipo: item.tipo,
        cotizacionId: null,
      });
      if (res.error) {
        fallidos.push(item);
        errores.push(`${item.elegido.nombre}: ${res.error}`);
      }
    }

    setProgresoAdjuntos(null);
    if (fallidos.length === 0) {
      router.push(`/coberturas/pedidos/${idPedido}`);
      return;
    }

    setPedidoCreadoId(idPedido);
    setAdjuntosCola(fallidos);
    setError(
      `El pedido se creó correctamente, pero falló la subida de ${fallidos.length} archivo(s): ${errores.join(" ")} Podés reintentar acá o abrir el pedido y subirlos después.`,
    );
  };

  const reintentarAdjuntos = () => {
    if (!pedidoCreadoId || adjuntosCola.length === 0 || guardando) return;
    setError(null);
    const lote = [...adjuntosCola];
    iniciar(async () => {
      await subirLoteAdjuntos(pedidoCreadoId, lote);
    });
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pedidoCreadoId) {
      reintentarAdjuntos();
      return;
    }

    const payload = {
      afiliadoId,
      circuito,
      fechaRecepcion: hoy,
      situacionSss,
      lugarEntrega,
      precioGuia,
      precioMisValidaciones,
      exigeMarca,
      observaciones,
      items: items.map((it) => ({
        drogaId: it.drogaId === "" ? null : Number(it.drogaId),
        descripcion: it.descripcion,
        cantidad: it.cantidad,
        cantidadAutorizada: it.cantidadAutorizada,
        laboratorio: it.laboratorio,
        aplicaSur: it.aplicaSur,
        envaseCantidad: it.envaseCantidad,
        envaseUnidad: it.envaseUnidad,
        concentracionValor: it.concentracionValor,
        concentracionUnidad: it.concentracionUnidad,
      })),
    };
    const v = validarNuevoPedido(payload, hoy);
    if (!v.ok) {
      setError(v.error);
      return;
    }

    const lote = [...adjuntosCola];
    setError(null);
    iniciar(async () => {
      if (lote.length === 0) {
        const r = await crearPedido(payload);
        if (r?.error) setError(r.error);
        return;
      }

      const r = await crearPedido(payload, { redirigir: false });
      if (r?.error || !r?.id) {
        setError(r?.error ?? "No pudimos crear el pedido.");
        return;
      }
      await subirLoteAdjuntos(r.id, lote);
    });
  };

  return (
    <div className="max-w-4xl space-y-6">
      <AsistenteRecetaIa iaHabilitada={iaHabilitada} alAplicarReceta={aplicarRecetaIa} />

      <form onSubmit={enviar} className="space-y-6" noValidate>
        <SelectorAfiliado afiliados={afiliados} seleccionadoId={afiliadoId} alSeleccionar={seleccionarAfiliado} alUsarMedicacion={agregarDesdeHabitual} />

        <div className="panel space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo id="ped-circuito" etiqueta={TEXTOS_PEDIDOS.campoCircuito}>
              <select id="ped-circuito" className="campo" value={circuito} onChange={(e) => setCircuito(e.target.value as Circuito)}>
                {CIRCUITOS.map((c) => (
                  <option key={c} value={c}>
                    {NOMBRE_CIRCUITO[c]}
                  </option>
                ))}
              </select>
            </Campo>
            <div>
              <p className="mb-1.5 block text-sm font-semibold">{TEXTOS_PEDIDOS.campoFechaRecepcion}</p>
              <p className="campo bg-superficie-2 font-semibold text-oscuro">
                Hoy, {fechaCorta(hoy)}
              </p>
              <p className="mt-1 text-xs text-gris">{TEXTOS_PEDIDOS.fechaRecepcionAutomatica}</p>
            </div>
            <Campo id="ped-sss" etiqueta={TEXTOS_PEDIDOS.campoSituacionSss}>
              <input id="ped-sss" className="campo" maxLength={LIMITES_PEDIDOS.situacionSssMax} value={situacionSss} onChange={(e) => setSituacionSss(e.target.value)} />
            </Campo>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Campo id="ped-lugar" etiqueta={TEXTOS_PEDIDOS.campoLugarEntrega}>
              <input id="ped-lugar" className="campo" maxLength={LIMITES_PEDIDOS.lugarEntregaMax} value={lugarEntrega} onChange={(e) => setLugarEntrega(e.target.value)} />
            </Campo>
            <Campo id="ped-guia" etiqueta={TEXTOS_PEDIDOS.campoPrecioGuia}>
              <input id="ped-guia" className="campo" inputMode="decimal" value={precioGuia} onChange={(e) => setPrecioGuia(e.target.value)} />
            </Campo>
            <Campo id="ped-mis" etiqueta={TEXTOS_PEDIDOS.campoPrecioMisValidaciones}>
              <input id="ped-mis" className="campo" inputMode="decimal" value={precioMisValidaciones} onChange={(e) => setPrecioMisValidaciones(e.target.value)} />
            </Campo>
          </div>

          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={exigeMarca} onChange={(e) => setExigeMarca(e.target.checked)} />
            {TEXTOS_PEDIDOS.campoExigeMarca}
          </label>

          <Campo id="ped-obs" etiqueta={TEXTOS_PEDIDOS.campoObservaciones}>
            <textarea id="ped-obs" rows={3} className="campo" maxLength={LIMITES_PEDIDOS.observacionesPedidoMax} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
          </Campo>
        </div>

        <EditorItemsPedido
          items={items}
          drogas={drogas}
          controles={control.controles}
          actualizando={control.actualizando}
          controlando={control.controlando}
          alCambiarItem={(clave, c) => { setItems((prev) => prev.map((it) => (it.clave === clave ? { ...it, ...c } : it))); setError(null); }}
          alElegirDroga={elegirDroga}
          alAgregarItem={() => setItems((prev) => [...prev, nuevoVacio()])}
          alQuitarItem={(clave) => setItems((prev) => prev.filter((it) => it.clave !== clave))}
        />

        <section aria-labelledby="ped-nuevo-adjuntos" className="panel space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="ped-nuevo-adjuntos" className="subtitulo">
              Fotos y adjuntos del pedido ({adjuntosCola.length} / {MAX_ADJUNTOS_POR_PEDIDO})
            </h3>
            <span className="text-xs text-gris">
              Opcional · podés sumar varias fotos o PDF a la vez (máx. 4 MB c/u)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="ped-nuevo-tipo-adj" className="sr-only">
              Tipo de adjunto
            </label>
            <select
              id="ped-nuevo-tipo-adj"
              className="campo w-auto"
              disabled={guardando}
              value={tipoAdjuntoNuevo}
              onChange={(e) => setTipoAdjuntoNuevo(e.target.value as TipoAdjuntoCob)}
            >
              {TIPOS_ADJUNTO_COB.map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_TIPO_ADJUNTO_COB[t]}
                </option>
              ))}
            </select>

            <label htmlFor="ped-nuevo-archivos" className="sr-only">
              Elegir fotos o PDF para adjuntar al pedido
            </label>
            <input
              ref={inputAdjRef}
              id="ped-nuevo-archivos"
              type="file"
              multiple
              disabled={guardando || adjuntosCola.length >= MAX_ADJUNTOS_POR_PEDIDO}
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="max-w-full text-sm file:mr-3 file:rounded-[var(--radius-chico)] file:border file:border-linea file:bg-superficie-2 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-oscuro"
              onChange={alElegirAdjuntos}
            />
          </div>

          {adjuntosCola.length > 0 && (
            <ul className="space-y-2 rounded-[var(--radius-chico)] bg-superficie-2 p-3 text-xs">
              {adjuntosCola.map((item) => {
                const clave = claveArchivoElegido(item.elegido.archivo);
                return (
                  <li key={clave} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-tinta [overflow-wrap:anywhere]">
                      {item.elegido.nombre}{" "}
                      <span className="text-gris">({tamanoLegible(item.elegido.archivo.size)})</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Tipo para ${item.elegido.nombre}`}
                        className="rounded-[var(--radius-chico)] border border-linea bg-superficie px-2 py-1 text-xs"
                        disabled={guardando}
                        value={item.tipo}
                        onChange={(e) => cambiarTipoAdjunto(clave, e.target.value as TipoAdjuntoCob)}
                      >
                        {TIPOS_ADJUNTO_COB.map((t) => (
                          <option key={t} value={t}>
                            {NOMBRE_TIPO_ADJUNTO_COB[t]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={guardando}
                        onClick={() => quitarAdjunto(clave)}
                        className="font-semibold text-bordo underline-offset-4 hover:underline"
                      >
                        Quitar
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div aria-live="polite">
            {errorAdjuntos && <p className="text-sm font-semibold text-error">{errorAdjuntos}</p>}
          </div>
        </section>

        <div aria-live="polite" className="space-y-2">
          {!pedidoCreadoId && textoResumenControl && <p className="aviso aviso-atencion">{textoResumenControl}</p>}
          {!pedidoCreadoId && control.fallo && !textoResumenControl && <p className="text-sm text-gris">{TEXTOS_CONTROL.noSePudo}</p>}
        </div>

        <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

        <div className="flex flex-wrap items-center gap-4">
          {pedidoCreadoId ? (
            <>
              <button type="submit" className="boton min-h-11" disabled={guardando}>
                {guardando ? (progresoAdjuntos ?? TEXTOS_PEDIDOS.guardando) : "Reintentar adjuntos fallidos"}
              </button>
              <Link href={`/coberturas/pedidos/${pedidoCreadoId}`} className="boton-sec min-h-11 inline-flex items-center">
                Ir al pedido creado
              </Link>
            </>
          ) : (
            <>
              <button type="submit" className="boton min-h-11" disabled={guardando}>
                {guardando ? (progresoAdjuntos ?? TEXTOS_PEDIDOS.guardando) : TEXTOS_PEDIDOS.crearPedido}
              </button>
              <Link href="/coberturas/pedidos" className="inline-flex min-h-11 items-center text-sm font-semibold text-bordo underline-offset-4 hover:underline">
                {TEXTOS_PEDIDOS.cancelar}
              </Link>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
