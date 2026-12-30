"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { buscarPedidos } from "@/app/(portal)/coberturas/pedidos/bandeja-acciones";
import {
  FILTROS_INICIALES_BANDEJA,
  totalPaginas,
  type ConsultaBandeja,
  type RespuestaBandeja,
} from "@/lib/coberturas/bandeja-pedidos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import type { FiltrosPedidos } from "@/lib/coberturas/pedidos-vista";

const ESPERA_AL_ESCRIBIR_MS = 350;

// Lo último que se miró, para volver de un pedido a la bandeja en el mismo
// lugar. Vive solo en la memoria de esta pestaña (nunca en la URL ni en el
// almacenamiento del navegador) y es de quien lo miró: otra persona que entre
// en la misma pestaña arranca de cero.
let recordada: { usuarioId: string; consulta: ConsultaBandeja } | null = null;

const CONSULTA_INICIAL: ConsultaBandeja = { filtros: FILTROS_INICIALES_BANDEJA, pagina: 1 };

const esInicial = (c: ConsultaBandeja) => c.pagina === 1 && JSON.stringify(c.filtros) === JSON.stringify(FILTROS_INICIALES_BANDEJA);

// Si se corta la red, la Server Action rechaza: se trata como un error más, así
// la bandeja avisa y deja reintentar en vez de quedar "cargando" para siempre.
const buscarSeguro = (consulta: ConsultaBandeja) =>
  buscarPedidos(consulta).catch(() => ({ ok: false as const, error: TEXTOS_PEDIDOS.errorBandeja }));

// Estado de la bandeja: filtros, página, datos y pedidos a la base (Server
// Action). Escribir espera un instante; las respuestas viejas se descartan.
export function useBandejaPedidos(inicial: RespuestaBandeja, usuarioId: string) {
  const [arranque] = useState<ConsultaBandeja>(() =>
    recordada?.usuarioId === usuarioId ? recordada.consulta : CONSULTA_INICIAL,
  );
  const [entrada, setEntrada] = useState<FiltrosPedidos>(arranque.filtros);
  const [consulta, setConsulta] = useState<ConsultaBandeja>(arranque);
  const [datos, setDatos] = useState<RespuestaBandeja>(inicial);
  const [cargando, setCargando] = useState(!esInicial(arranque));
  const [error, setError] = useState<string | null>(null);
  // Hay texto escrito que todavía no se buscó: el Excel espera, para no exportar otra cosa.
  const [escribiendo, setEscribiendo] = useState(false);
  const numeroPedido = useRef(0);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pide a la base y vuelca la respuesta. No toca el estado antes de esperar:
  // quien llama ya marcó "cargando" (o arrancó cargando, al restaurar).
  const pedir = useCallback(async (pedida: ConsultaBandeja) => {
    const mio = ++numeroPedido.current;
    recordada = { usuarioId, consulta: pedida };
    let r = await buscarSeguro(pedida);
    if (mio !== numeroPedido.current) return;
    // Si la página ya no existe (bajó la cantidad de pedidos), vuelve a la última.
    if (r.ok && r.datos.filas.length === 0 && r.datos.total > 0 && pedida.pagina > 1) {
      pedida = { ...pedida, pagina: totalPaginas(r.datos.total) };
      r = await buscarSeguro(pedida);
      if (mio !== numeroPedido.current) return;
      setConsulta(pedida);
      recordada = { usuarioId, consulta: pedida };
    }
    setCargando(false);
    if (r.ok) setDatos(r.datos);
    else setError(r.error || TEXTOS_PEDIDOS.errorBandeja);
  }, [usuarioId]);

  useEffect(() => {
    if (!esInicial(arranque)) void pedir(arranque);
    return () => {
      if (espera.current) clearTimeout(espera.current);
    };
  }, [arranque, pedir]);

  const aplicar = (filtros: FiltrosPedidos, pagina: number) => {
    if (espera.current) clearTimeout(espera.current);
    const nueva = { filtros, pagina };
    setConsulta(nueva);
    setEscribiendo(false);
    setCargando(true);
    setError(null);
    void pedir(nueva);
  };

  const cambiarFiltro = (cambio: Partial<FiltrosPedidos>) => {
    const filtros = { ...entrada, ...cambio };
    setEntrada(filtros);
    aplicar(filtros, 1);
  };

  const escribir = (texto: string) => {
    const filtros = { ...entrada, texto };
    setEntrada(filtros);
    setEscribiendo(true);
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => aplicar(filtros, 1), ESPERA_AL_ESCRIBIR_MS);
  };

  return {
    entrada,
    filtrosAplicados: consulta.filtros,
    pagina: consulta.pagina,
    datos,
    cargando,
    escribiendo,
    error,
    cambiarFiltro,
    escribir,
    irAPagina: (pagina: number) => aplicar(consulta.filtros, pagina),
    reintentar: () => aplicar(consulta.filtros, consulta.pagina),
  };
}
