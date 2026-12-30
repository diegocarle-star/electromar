"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { buscarAvisos } from "@/app/(portal)/avisos-directos/acciones";
import {
  cantidadPaginas,
  crearTurnos,
  idDeRuta,
  paginaFueraDeRango,
  puedePaginar,
  tipoVacio,
} from "@/lib/avisos-directos/pantalla";
import { ERROR_GENERICO_AVISOS_DIRECTOS, NOMBRE_SECCION, TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { Destinatario, FiltrosAvisos, ResultadoBusqueda, ResumenTipo, TipoAviso } from "@/lib/avisos-directos/tipos";
import { ConBorradores } from "./borradores";
import { FiltrosAvisosDirectos } from "./filtros";
import { idItemAviso, ListaAvisos } from "./lista";
import { PanelNuevo } from "./panel-nuevo";
import { TarjetasSecciones } from "./tarjetas";

const SIN_FILTROS: FiltrosAvisos = { tipo: "", tema: "", estado: "", desde: "", hasta: "", texto: "" };
const PAUSA_AL_ESCRIBIR = 400;

// Las secciones, la lista y, al lado, el aviso abierto (`children`, la página). Vive
// en el layout: al abrir un aviso y volver, la sección, los filtros y la página
// siguen como estaban. Viajan por Server Action: nunca en la URL (pueden ser
// datos de salud).
export function Bandeja({
  inicial,
  resumen,
  destinatarios,
  quienSubeId,
  children,
}: {
  inicial: ResultadoBusqueda;
  resumen: readonly ResumenTipo[];
  destinatarios: readonly Destinatario[];
  quienSubeId: string;
  children: ReactNode;
}) {
  const abierto = idDeRuta(useSelectedLayoutSegment() ?? "");
  const [filtros, setFiltros] = useState<FiltrosAvisos>(SIN_FILTROS); // lo que está elegido o escrito
  const [vista, setVista] = useState({ filtros: SIN_FILTROS, pagina: 1, resultado: inicial });
  const [buscando, setBuscando] = useState(false);
  const [turnos] = useState(crearTurnos);
  const pedido = useRef({ filtros: SIN_FILTROS, pagina: 1 }); // lo último pedido
  const vistoInicial = useRef(inicial);
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const anterior = useRef(abierto);
  const titulo = useRef<HTMLHeadingElement>(null);
  const textoError = useRef<HTMLParagraphElement>(null);

  const pedir = async (f: FiltrosAvisos, pagina: number): Promise<void> => {
    pedido.current = { filtros: f, pagina };
    const turno = turnos.nuevo();
    let resultado: ResultadoBusqueda;
    try {
      resultado = await buscarAvisos(f, pagina);
    } catch {
      resultado = { error: ERROR_GENERICO_AVISOS_DIRECTOS };
    }
    if (!turnos.esVigente(turno)) return;
    if (!resultado.error && paginaFueraDeRango(resultado.total ?? 0, pagina)) return pedir(f, 1);
    setVista({ filtros: f, pagina, resultado });
    setBuscando(false);
  };

  // Con un cambio en vivo llega otra `inicial`: se repite la búsqueda vigente.
  useEffect(() => {
    if (vistoInicial.current === inicial) return;
    vistoInicial.current = inicial;
    void pedir(pedido.current.filtros, pedido.current.pagina);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia `inicial`
  }, [inicial]);

  // Con error desaparece el paginador: si tenía el foco, va al mensaje.
  useEffect(() => {
    if (vista.resultado.error && document.activeElement === document.body) textoError.current?.focus();
  }, [vista]);

  useEffect(() => () => clearTimeout(espera.current), []);

  // Cuando se ve una cosa a la vez (celular), el foco acompaña: al abrir va al
  // aviso y al volver, a su lugar en la lista. Con las dos a la vista queda donde está.
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = abierto;
    if (antes === abierto) return;
    if (abierto === null) {
      if (antes !== null) (document.getElementById(idItemAviso(antes)) ?? titulo.current)?.focus();
    } else if (titulo.current?.offsetParent === null) {
      window.scrollTo(0, 0);
      document.getElementById("avd-titulo-aviso")?.focus({ preventScroll: true });
    }
  }, [abierto]);

  const buscar = (f: FiltrosAvisos, pagina = 1) => {
    clearTimeout(espera.current);
    setBuscando(true);
    void pedir(f, pagina);
  };
  const elegir = (cambio: FiltrosAvisos) => {
    const nuevos = { ...filtros, ...cambio };
    setFiltros(nuevos);
    buscar(nuevos);
  };
  const escribir = (texto: string) => {
    const nuevos = { ...filtros, texto };
    setFiltros(nuevos);
    clearTimeout(espera.current);
    espera.current = setTimeout(() => buscar(nuevos), PAUSA_AL_ESCRIBIR);
  };
  const elegirSeccion = (tipo: TipoAviso | "") => elegir({ tipo });
  // El botón que se tocó desaparece: el foco va al título de la lista.
  const alTitulo = () => titulo.current?.focus();
  const limpiar = () => {
    elegir({ ...SIN_FILTROS, tipo: filtros.tipo });
    alTitulo();
  };

  const { resultado, pagina } = vista;
  const total = resultado.total ?? 0;
  const paginas = cantidadPaginas(total);
  const vacio = resultado.error ? null : tipoVacio(vista.filtros, total);
  const irA = (destino: number) => puedePaginar(destino, paginas, buscando) && buscar(vista.filtros, destino);
  const seccion = filtros.tipo ?? "";

  return (
    <ConBorradores>
      <div className="avd pantalla-ancha">
        <div className={abierto === null ? "avd-en-lista" : "avd-leyendo"}>
          <div className="avd-solo-lista flex items-start justify-between gap-4">
            <div>
              <h2 className="titulo">{T.titulo}</h2>
              <p className="bajada">{T.bajada}</p>
            </div>
            {destinatarios.length > 0 && (
              <PanelNuevo
                destinatarios={destinatarios}
                quienSubeId={quienSubeId}
                seccion={seccion}
                // Que el aviso recién enviado se vea en la lista.
                alEnviar={(tipo) => seccion && seccion !== tipo && elegirSeccion("")}
              />
            )}
          </div>

          <TarjetasSecciones resumen={resumen} elegida={seccion} alElegir={elegirSeccion} />

          <FiltrosAvisosDirectos
            filtros={filtros}
            alElegir={elegir}
            alEscribir={escribir}
            alBuscar={() => buscar(filtros)}
            alLimpiar={limpiar}
            titulo={
              <>
                <h3 ref={titulo} tabIndex={-1} className="avd-barra-titulo">
                  {seccion ? NOMBRE_SECCION[seccion] : T.todosLosAvisos}
                  {!resultado.error && <span> · {total}</span>}
                </h3>
                {seccion && (
                  <button
                    type="button"
                    className="boton-sec min-h-11"
                    onClick={() => {
                      elegirSeccion("");
                      alTitulo();
                    }}
                  >
                    {T.verTodos}
                  </button>
                )}
              </>
            }
          />

          <div className="avd-dos">
            <div className="avd-solo-lista space-y-5" aria-busy={buscando}>
              <p role="status" className="sr-only">
                {buscando ? T.buscando : resultado.error || vacio ? "" : T.cantidad(total)}
              </p>
              {resultado.error && (
                <p ref={textoError} tabIndex={-1} role="alert" className="aviso aviso-error">
                  {resultado.error}
                </p>
              )}
              {vacio && (
                <p className="avd-vacio">
                  <strong>{vacio === "sin_avisos" ? T.sinAvisos : T.sinResultados}</strong>
                </p>
              )}
              <ListaAvisos avisos={resultado.avisos ?? []} abierto={abierto} />

              {/* Sin `disabled`: quien pagina con el teclado perdería el foco. */}
              {paginas > 1 && (
                <nav aria-label={T.paginacion} className="flex flex-wrap items-center justify-center gap-3">
                  <button type="button" className="boton-sec min-h-11 aria-disabled:opacity-55" aria-disabled={!puedePaginar(pagina - 1, paginas, buscando)} onClick={() => irA(pagina - 1)}>
                    {T.anterior}
                  </button>
                  <span className="text-sm font-semibold tabular-nums">{T.pagina(pagina, paginas)}</span>
                  <button type="button" className="boton-sec min-h-11 aria-disabled:opacity-55" aria-disabled={!puedePaginar(pagina + 1, paginas, buscando)} onClick={() => irA(pagina + 1)}>
                    {T.siguiente}
                  </button>
                </nav>
              )}
            </div>
            <div className="avd-lectura min-w-0">{children}</div>
          </div>
        </div>
      </div>
    </ConBorradores>
  );
}
