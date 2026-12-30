"use client";

import { useEffect, useRef } from "react";
import { marcarConsultaLeidaExternoAccion } from "@/app/(externo)/externo/acciones";
import { marcarConsultaLeidaInternoAccion } from "@/app/(portal)/consultas-externas/acciones";
import type { LadoConsulta } from "@/lib/externos/estado";

export function MarcarLeidaExterna({
  lado,
  consultaId,
  ultimoMensajeEn,
  sinLeer,
}: {
  lado: LadoConsulta;
  consultaId: number;
  ultimoMensajeEn: string;
  sinLeer: boolean;
}) {
  const ultimaMarcaRef = useRef<string | null>(null);

  useEffect(() => {
    if (!sinLeer) return;
    const clave = `${lado}:${consultaId}:${ultimoMensajeEn}`;
    if (ultimaMarcaRef.current === clave) return;
    ultimaMarcaRef.current = clave;

    if (lado === "externo") {
      void marcarConsultaLeidaExternoAccion(consultaId);
    } else {
      void marcarConsultaLeidaInternoAccion(consultaId);
    }
  }, [lado, consultaId, ultimoMensajeEn, sinLeer]);

  return null;
}
