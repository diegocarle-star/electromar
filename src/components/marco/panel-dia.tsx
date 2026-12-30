import { Suspense } from "react";
import type { Usuario } from "@/lib/auth";
import { ContadorDia, RecuadroHoy, RecuadroHoyCargando } from "@/components/novedades/recuadro-hoy";

// Contenido de la columna (o panel) "Lo del día". Es del servidor: lee las
// novedades con la sesión de quien mira.
// Decisión 3 del rediseño (17/11): por ahora va solo "Notificaciones del día";
// el bloque "Para hacer" queda para más adelante.
export function PanelDia({ usuario }: { usuario: Usuario }) {
  return (
    <Suspense fallback={<RecuadroHoyCargando />}>
      <RecuadroHoy usuario={usuario} idTitulo="hoy-panel" />
    </Suspense>
  );
}

// El número de la campana del encabezado.
export function ContadorCampana({ usuario }: { usuario: Usuario }) {
  return (
    <Suspense fallback={null}>
      <ContadorDia usuario={usuario} />
    </Suspense>
  );
}
