import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { materializarDiarioSiCorresponde, materializarHoy } from "@/lib/presencia";
import { TEXTOS_VIVA } from "@/lib/presencia/textos";
import { ListaViva } from "@/components/presencia/lista-viva";
import { MapaConectados } from "@/components/presencia/mapa";
import { refrescarLista } from "@/app/(portal)/presencia/acciones";

export const metadata: Metadata = { title: TEXTOS_VIVA.titulo };

function codigoError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const e = error as { code?: unknown };
    if (typeof e.code === "string" && e.code) return e.code;
    if (typeof e.code === "number") return String(e.code);
  }
  return "sin_codigo";
}

// /presencia (admin): lista en vivo con horario, estado, alertas A1/A2,
// filtros rápidos; polling 30–60 s sin recargar. Toda página nueva arranca
// con exigirAdmin(). Gate diario + `materializarHoy` (hoy se recalcula);
// nada acá es dato de afiliados; sin PII en logs.
export default async function PresenciaPage() {
  await exigirAdmin();

  // Gate diario (spec §5): best-effort; nunca rompe la pantalla.
  await materializarDiarioSiCorresponde();

  // Hoy se recalcula al pedir. Best-effort: si falla, la lista en vivo vive igual.
  try {
    await materializarHoy();
  } catch (error) {
    console.error("materializarHoy:", codigoError(error));
  }

  let filasIniciales: Awaited<ReturnType<typeof refrescarLista>> = [];
  let falloInicial = false;
  try {
    filasIniciales = await refrescarLista(); // re-verifica admin; solo datos propios + personal
  } catch (error) {
    falloInicial = true;
    console.error("refrescarLista:", codigoError(error));
  }

  return (
    <div className="pantalla-ancha">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="titulo">{TEXTOS_VIVA.titulo}</h2>
          <p className="bajada">{TEXTOS_VIVA.bajada}</p>
        </div>
        <Link href="/presencia/reportes" className="boton-sec">
          {TEXTOS_VIVA.verReportes}
        </Link>
      </div>
      {falloInicial ? (
        <p className="aviso aviso-error mt-4" role="alert">
          {TEXTOS_VIVA.errorCarga}
        </p>
      ) : null}
      <div className="mt-4">
        <ListaViva filasIniciales={filasIniciales} ahoraInicial={new Date().toISOString()} />
      </div>
      {/* Mapa Leaflet (dynamic ssr:false en `mapa.tsx`); un pin por conectado. */}
      <MapaConectados filasIniciales={filasIniciales} />
    </div>
  );
}
