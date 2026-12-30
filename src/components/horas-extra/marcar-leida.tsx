"use client";

import { startTransition, useEffect } from "react";
import { marcarHoraExtraLeidaAdminAccion } from "@/app/(portal)/admin/horas-extra/acciones";
import { marcarHoraExtraLeidaAccion } from "@/app/(portal)/mi-jornada/horas-extra/acciones";

export function MarcarHoraExtraLeida({
  horaExtraId,
  sinLeer,
  modo = "usuario",
}: {
  horaExtraId: number;
  sinLeer: boolean;
  modo?: "usuario" | "admin";
}) {
  useEffect(() => {
    if (!sinLeer) return;
    startTransition(async () => {
      if (modo === "admin") await marcarHoraExtraLeidaAdminAccion(horaExtraId);
      else await marcarHoraExtraLeidaAccion(horaExtraId);
    });
  }, [horaExtraId, sinLeer, modo]);

  return null;
}
