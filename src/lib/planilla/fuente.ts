import "server-only";
import { configScript, leerSolapas } from "./apps-script";
import { solapasDemo } from "./demo";
import { parsearHoja, type Celda } from "./parsear";
import type { Planilla } from "./tipos";

// Solapas que se muestran en el portal (nombres exactos de la planilla).
const SOLAPAS = { Prestadores: "Prestador", Droguerias: "Droguería" } as const;

// La planilla se vuelve a leer como mucho una vez por minuto (por servidor).
// Así un mail nuevo aparece en el portal en menos de un minuto, sin pedirle
// al script la planilla entera cada vez que alguien abre la página.
const VIGENCIA_MS = 60_000;
const MINIMO_ENTRE_LECTURAS_MS = 10_000;

let guardada: { planilla: Planilla; en: number } | null = null;

export async function obtenerPlanilla({ forzar = false } = {}): Promise<Planilla> {
  const edad = guardada ? Date.now() - guardada.en : Infinity;
  if (guardada && (edad < MINIMO_ENTRE_LECTURAS_MS || (!forzar && edad < VIGENCIA_MS))) {
    return guardada.planilla;
  }

  let solapas: Record<string, Celda[][]>;
  let origen: Planilla["origen"] = "google";
  try {
    const cfg = configScript();
    solapas = cfg ? await leerSolapas(cfg) : solapasDemo();
    if (!cfg) origen = "demo";
  } catch (e) {
    // Si la lectura falla, mostramos lo último que se leyó bien (avisando).
    if (guardada) {
      return { ...guardada.planilla, avisos: [...guardada.planilla.avisos, (e as Error).message] };
    }
    return { origen: "google", leidaEn: new Date().toISOString(), facturas: [], avisos: [(e as Error).message] };
  }

  const facturas = [];
  const avisos: string[] = [];
  for (const [nombre, emisor] of Object.entries(SOLAPAS)) {
    const filas = solapas[nombre];
    if (!filas) {
      avisos.push(`No se encontró la solapa "${nombre}" en la planilla.`);
      continue;
    }
    const r = parsearHoja(nombre, emisor, filas);
    facturas.push(...r.facturas);
    avisos.push(...r.avisos);
  }
  facturas.sort((a, b) => (b.fechaMail ?? "").localeCompare(a.fechaMail ?? ""));

  const planilla: Planilla = { origen, leidaEn: new Date().toISOString(), facturas, avisos };
  guardada = { planilla, en: Date.now() };
  return planilla;
}
