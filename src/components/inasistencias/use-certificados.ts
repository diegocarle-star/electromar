"use client";

import { useRef, useState } from "react";
import { claveArchivoElegido } from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import type { ArchivoDeLaCarga } from "@/components/coberturas/formularios/selector-archivos";
import { MAX_ARCHIVOS } from "@/lib/inasistencias/archivos";
import { prepararCertificado, sesionVencidaEnNavegador, subirCertificado } from "@/lib/inasistencias/subir";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import type { ArchivoRpc } from "@/lib/inasistencias/tipos";

// Los certificados elegidos: se revisan al elegirlos y se suben recién al enviar.
// Las rutas ya subidas quedan guardadas: si algo falla, el reintento no vuelve a
// subir lo que ya está y nada de lo escrito se pierde.
export function useCertificados(quienSubeId: string) {
  const [archivos, setArchivos] = useState<ArchivoDeLaCarga[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const rutas = useRef(new Map<string, ArchivoRpc>());

  const agregarArchivos = async (files: File[]) => {
    const nuevosAvisos: string[] = [];
    const nuevos: ArchivoDeLaCarga[] = [];
    for (const f of files) {
      const clave = claveArchivoElegido(f);
      if (archivos.some((a) => a.clave === clave) || nuevos.some((a) => a.clave === clave)) continue;
      if (archivos.length + nuevos.length >= MAX_ARCHIVOS) {
        nuevosAvisos.push(T.archivosAyuda);
        break;
      }
      const r = await prepararCertificado(f);
      if (r.ok) nuevos.push({ clave, elegido: r.elegido, subido: false });
      else nuevosAvisos.push(`${f.name || "Archivo"}: ${r.error}`);
    }
    setAvisos(nuevosAvisos);
    setArchivos((lista) => [...lista, ...nuevos]);
  };

  const quitarArchivo = (clave: string) => {
    rutas.current.delete(clave);
    setArchivos((lista) => lista.filter((a) => a.clave !== clave));
  };

  // Sube lo que falta; devuelve las rutas de todos, o null si alguno falla.
  const subirTodo = async (): Promise<ArchivoRpc[] | null> => {
    for (const a of archivos) {
      if (rutas.current.has(a.clave)) continue;
      const subido = await subirCertificado(a.elegido, quienSubeId);
      if (!subido) return null;
      rutas.current.set(a.clave, subido);
      setArchivos((lista) => lista.map((x) => (x.clave === a.clave ? { ...x, subido: true } : x)));
    }
    return archivos.map((a) => rutas.current.get(a.clave)!);
  };

  // Después de un error de la base por esos archivos (usados, perdidos), se vuelven a subir.
  const olvidarSubidos = () => {
    rutas.current.clear();
    setArchivos((lista) => lista.map((a) => ({ ...a, subido: false })));
  };

  // Ya quedaron guardados: la selección se vacía para no mandarlos de nuevo.
  const vaciar = () => {
    rutas.current.clear();
    setArchivos([]);
    setAvisos([]);
  };

  return { archivos, avisos, agregarArchivos, quitarArchivo, subirTodo, olvidarSubidos, vaciar, sesionVencidaEnNavegador };
}
