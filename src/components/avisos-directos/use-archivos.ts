"use client";

import { useState } from "react";
import { claveArchivoElegido, type ArchivoPedidoElegido } from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import {
  debeVolverASubir,
  marcarSubido,
  olvidarSubidos,
  paraMandar,
  porSubir,
  prepararSinLanzar,
  sumarArchivos,
  type ArchivoConSubida,
} from "@/lib/avisos-directos/pantalla";
import { prepararArchivoAviso, sesionVencidaEnNavegador, subirArchivoAviso } from "@/lib/avisos-directos/subir";
import { TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { ArchivoRpc } from "@/lib/avisos-directos/tipos";

type Elegido = ArchivoConSubida<ArchivoPedidoElegido>;

// Los archivos elegidos: se revisan al elegirlos y se suben recién al enviar. Lo
// subido queda guardado en el estado, así el reintento no lo vuelve a subir.
export function useArchivos(quienSubeId: string, maximo: number, textoTope: string) {
  const [lista, setLista] = useState<Elegido[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  // Mientras se revisa (o achica) una foto no se puede enviar: saldría sin ella.
  const [preparando, setPreparando] = useState(0);

  const agregar = async (files: File[]) => {
    setPreparando((n) => n + 1);
    try {
      const nuevos: Elegido[] = [];
      const problemas: string[] = [];
      for (const f of files) {
        const r = await prepararSinLanzar(() => prepararArchivoAviso(f));
        if (r.ok) nuevos.push({ clave: claveArchivoElegido(f), elegido: r.elegido, rpc: null });
        else problemas.push(`${f.name || "Archivo"}: ${r.error}`);
      }
      if (sumarArchivos(lista, nuevos, maximo).sobran > 0) problemas.push(textoTope);
      setAvisos(problemas);
      setLista((actual) => sumarArchivos(actual, nuevos, maximo).lista);
    } finally {
      setPreparando((n) => n - 1);
    }
  };

  // Sube lo que falta. Devuelve lo que va a la acción, o null si algo falló.
  const subirTodo = async (): Promise<ArchivoRpc[] | null> => {
    let actual: readonly Elegido[] = lista;
    for (const a of porSubir(lista)) {
      const rpc = await subirArchivoAviso(a.elegido, quienSubeId);
      if (!rpc) return null;
      actual = marcarSubido(actual, a.clave, rpc);
      setLista((l) => marcarSubido(l, a.clave, rpc));
    }
    return paraMandar(actual);
  };

  // Sube y recién después manda (para pasarle a useEnvio).
  const subirY = async <R extends { error?: string }>(accion: (archivos: ArchivoRpc[]) => Promise<R>) => {
    const archivos = await subirTodo();
    if (!archivos) {
      const error = (await sesionVencidaEnNavegador()) ? T.sesionVencida : T.errorSubida;
      return { error, local: true };
    }
    const r = await accion(archivos);
    if (r.error && debeVolverASubir(r.error)) setLista(olvidarSubidos);
    return r;
  };

  return {
    // Con la forma que pide SelectorArchivos.
    paraElegir: lista.map((a) => ({ clave: a.clave, elegido: a.elegido, subido: a.rpc !== null })),
    cantidad: lista.length,
    avisos,
    preparando: preparando > 0,
    agregar: (files: File[]) => void agregar(files),
    quitar: (clave: string) => setLista((l) => l.filter((a) => a.clave !== clave)),
    vaciar: () => {
      setLista([]);
      setAvisos([]);
    },
    subirY,
  };
}
