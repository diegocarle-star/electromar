"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { enviarFormulario } from "@/app/(portal)/coberturas/formularios-acciones";
import { claveArchivoElegido } from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import type { ArchivoDeLaCarga } from "@/components/coberturas/formularios/selector-archivos";
import { prepararArchivoFormulario, sesionVencidaEnNavegador, subirArchivoFormulario } from "@/components/coberturas/formularios/subir-archivo-formulario";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import { hayCambiosSinEnviar } from "@/lib/coberturas/formularios/carga-segura";
import { campoDeCodigo, erroresDeEnvio, type ErroresBorrador } from "@/lib/coberturas/formularios/ficha";
import type { ArchivoRpc } from "@/lib/coberturas/formularios/tipos";
import { LIMITES_FORMULARIO, MEDICAMENTO_VACIO, type FormularioMedicamento } from "@/lib/coberturas/formularios/validar";

export type ItemMedicamento = { k: number; m: FormularioMedicamento };
const armar = (lista: readonly FormularioMedicamento[], desde: number): ItemMedicamento[] => lista.map((m, i) => ({ k: desde + i, m }));
const CAMPOS_ARCHIVO = new Set(["adjunto_invalido", "adjunto_no_encontrado", "adjunto_usado", "adjunto_grande"]);

// El estado de la carga: lo escrito, los archivos y los errores de cada campo.
// Los archivos suben primero (uno a uno) y las rutas quedan guardadas: si algo
// falla, el reintento no vuelve a subir lo que ya está y nada de lo escrito se pierde.
export function useCargaFormulario(afiliadoId: number, perfilId: string, inicial: readonly FormularioMedicamento[]) {
  // La clave de cada medicamento sale de un contador en el estado (no de un ref
  // ni de un módulo): así el servidor y el navegador arman las mismas ids.
  const arrancar = inicial.length > 0 ? inicial : [MEDICAMENTO_VACIO];
  const [items, setItems] = useState<ItemMedicamento[]>(() => armar(arrancar, 0));
  const [proximo, setProximo] = useState(arrancar.length);
  const [archivos, setArchivos] = useState<ArchivoDeLaCarga[]>([]);
  const rutas = useRef(new Map<string, ArchivoRpc>());
  const [errores, setErrores] = useState<ErroresBorrador | null>(null);
  const [avisosArchivos, setAvisosArchivos] = useState<string[]>([]);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [fase, setFase] = useState<"subiendo" | "enviando" | null>(null);
  const [ocupado, iniciar] = useTransition();

  // Cerrar o recargar la pestaña con algo escrito sin enviar: el navegador pregunta.
  const sinEnviar = hayCambiosSinEnviar(items.map((i) => i.m), arrancar, archivos.length);
  useEffect(() => {
    if (!sinEnviar) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sinEnviar]);

  const cambiar = (k: number, cambio: Partial<FormularioMedicamento>) => {
    setItems((lista) => lista.map((i) => (i.k === k ? { ...i, m: { ...i.m, ...cambio } } : i)));
    setErrores(null);
  };
  const reemplazar = (lista: readonly FormularioMedicamento[]) => {
    setItems(armar(lista, proximo));
    setProximo(proximo + lista.length);
    setErrores(null);
  };
  const agregar = () => {
    setItems((lista) => [...lista, ...armar([MEDICAMENTO_VACIO], proximo)]);
    setProximo(proximo + 1);
  };
  const quitar = (k: number) => setItems((lista) => lista.filter((i) => i.k !== k));

  const agregarArchivos = async (files: File[]) => {
    const avisos: string[] = [];
    const nuevos: ArchivoDeLaCarga[] = [];
    for (const f of files) {
      const clave = claveArchivoElegido(f);
      if (archivos.some((a) => a.clave === clave) || nuevos.some((a) => a.clave === clave)) continue;
      if (archivos.length + nuevos.length >= LIMITES_FORMULARIO.archivosMax) {
        avisos.push(T.archivosAyuda);
        break;
      }
      const r = await prepararArchivoFormulario(f);
      if (r.ok) nuevos.push({ clave, elegido: r.elegido, subido: false });
      else avisos.push(`${f.name || "Archivo"}: ${r.error}`);
    }
    setAvisosArchivos(avisos);
    setArchivos((lista) => [...lista, ...nuevos]);
    setErrores((e) => (e ? { ...e, archivos: null } : e));
  };
  const quitarArchivo = (clave: string) => {
    rutas.current.delete(clave);
    setArchivos((lista) => lista.filter((a) => a.clave !== clave));
  };

  // Sube lo que falta; devuelve las rutas de todos, o null si alguno falla.
  const subirTodo = async (): Promise<ArchivoRpc[] | null> => {
    for (const a of archivos) {
      if (rutas.current.has(a.clave)) continue;
      const subido = await subirArchivoFormulario(a.elegido, perfilId);
      if (!subido) return null;
      rutas.current.set(a.clave, subido);
      setArchivos((lista) => lista.map((x) => (x.clave === a.clave ? { ...x, subido: true } : x)));
    }
    return archivos.map((a) => rutas.current.get(a.clave)!);
  };

  const aplicarErrorDelServidor = (r: { error?: string; codigo?: string; indice?: number }) => {
    const codigo = r.codigo ?? "";
    const campo = campoDeCodigo(codigo);
    if (CAMPOS_ARCHIVO.has(codigo) && codigo !== "adjunto_grande") {
      rutas.current.clear(); // esas rutas ya no sirven: se vuelven a subir
      setArchivos((lista) => lista.map((a) => ({ ...a, subido: false })));
    }
    const base: ErroresBorrador = { porMedicamento: [], medicamentos: null, archivos: null, hayErrores: true };
    if (campo === "general") return setErrorGeneral(r.error ?? null);
    if (campo === "archivos") return setErrores({ ...base, archivos: r.error ?? null });
    if (campo === "medicamentos") return setErrores({ ...base, medicamentos: r.error ?? null });
    const porMedicamento = items.map((_, i) => (i === r.indice ? { [campo]: r.error } : {}));
    setErrores({ ...base, porMedicamento });
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorGeneral(null);
    const previos = erroresDeEnvio(items.map((i) => i.m), archivos.length, { exigirDosisNumerica: true });
    setErrores(previos);
    if (previos.hayErrores) return;
    iniciar(async () => {
      // Con la sesión vencida, la subida falla y el envío manda al login: se pierde lo escrito.
      if (await sesionVencidaEnNavegador()) return setErrorGeneral(T.sesionVencida);
      setFase("subiendo");
      const subidos = await subirTodo();
      if (!subidos) {
        setFase(null);
        return setErrorGeneral((await sesionVencidaEnNavegador()) ? T.sesionVencida : T.errorSubida);
      }
      setFase("enviando");
      try {
        const r = await enviarFormulario({ afiliadoId, medicamentos: items.map((i) => i.m), archivos: subidos });
        if (r?.error) aplicarErrorDelServidor(r);
      } catch {
        // La sesión pudo vencer justo ahora: el servidor contesta algo que no es de la acción.
        setErrorGeneral((await sesionVencidaEnNavegador()) ? T.sesionVencida : T.errorEnvio);
      } finally {
        setFase(null);
      }
    });
  };

  return { items, archivos, errores, avisosArchivos, errorGeneral, fase, ocupado, cambiar, reemplazar, agregar, quitar, agregarArchivos, quitarArchivo, enviar };
}
