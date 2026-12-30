"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import {
  ipDePeticion,
  resolverUbicacion,
  ubicacionVercel,
  type CabecerasPeticion,
  type Ubicacion,
} from "@/lib/presencia/ip";
import {
  cerrar,
  iniciar,
  latida,
  materializarDiarioSiCorresponde,
  type DatosUbicacion,
  type FuentePresencia,
} from "@/lib/presencia";

// Presencia (heartbeat). Toda action arranca con exigirUsuarioHabilitado().
// El perfil sale siempre de auth.uid() en la RPC; acá no viaja perfil_id.
// GPS OBLIGATORIO 24/7 (15/12): aplica a todos los usuarios activos en todo
// horario. `<PuertaUbicacion>` exige coordenadas válidas antes de montar
// `<Latido />`, y la base guarda lat/lng válidas siempre (24/7).
// Sin datos de afiliados. Nada de logs con PII.

function numeroONull(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function fuenteValida(valor: unknown): FuentePresencia {
  return valor === "gps" || valor === "ip" || valor === "ninguna" ? valor : "ninguna";
}

function textoONull(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function coordenadasValidas(lat: number | null, lng: number | null): boolean {
  return (
    lat !== null &&
    lng !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

async function resolverUbicacionSegura(ip: string): Promise<Ubicacion | null> {
  try {
    return await resolverUbicacion(ip); // server-side, cache 24 h + ipapi.co best-effort
  } catch {
    return null;
  }
}

async function headersPeticionSeguro(): Promise<CabecerasPeticion> {
  try {
    return await headers();
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------
// iniciarPresencia: abre sesión para cualquier usuario activo (24/7).
// `fuente: 'gps'` con lat/lng válidas siempre (también fuera de horario).
// Además resuelve ciudad/provincia/país por IP en el servidor para mostrar
// la localidad legible en /presencia sin pisar las coordenadas GPS.
// ---------------------------------------------------------------------
export async function iniciarPresencia(ub: DatosUbicacion): Promise<{ ok: boolean }> {
  const usuario = await exigirUsuarioHabilitado();
  const entrada = ub ?? {};
  const fuenteSolicitada = fuenteValida(entrada.fuente);
  const latSolicitada = numeroONull(entrada.lat);
  const lngSolicitada = numeroONull(entrada.lng);

  const peticionHeaders = await headersPeticionSeguro();
  let ipServidor: string | null = null;
  try {
    ipServidor = ipDePeticion(peticionHeaders);
  } catch {
    ipServidor = null;
  }

  let ubicacionIp: Ubicacion | null = null;
  try {
    ubicacionIp = ubicacionVercel(peticionHeaders);
  } catch {
    ubicacionIp = null;
  }
  if (!ubicacionIp && ipServidor) ubicacionIp = await resolverUbicacionSegura(ipServidor);

  const ciudad = ubicacionIp ? textoONull(ubicacionIp.ciudad) : null;
  const provincia = ubicacionIp ? textoONull(ubicacionIp.provincia) : null;
  const pais = ubicacionIp ? textoONull(ubicacionIp.pais) : null;

  let fuente: FuentePresencia = "ninguna";
  let lat: number | null = null;
  let lng: number | null = null;

  if (fuenteSolicitada === "gps" && coordenadasValidas(latSolicitada, lngSolicitada)) {
    fuente = "gps";
    lat = latSolicitada;
    lng = lngSolicitada;
  } else if (ubicacionIp) {
    fuente = "ip";
    lat = numeroONull(ubicacionIp.lat);
    lng = numeroONull(ubicacionIp.lng);
  }

  await iniciar({
    ip: textoONull(ipServidor ?? null),
    ciudad,
    provincia,
    pais,
    lat,
    lng,
    fuente,
  });

  // Gate diario: solo si quien entra es admin, y después de responder:
  // nunca demora ni rompe la entrada.
  if (usuario.esAdmin) {
    after(async () => {
      await materializarDiarioSiCorresponde();
    });
  }

  return { ok: true };
}

// ---------------------------------------------------------------------
// enviarLatido: latido cada 30 s (solo el líder de pestañas llama).
// `lat`/`lng` válidas se guardan siempre (24/7). `visible` = alguna pestaña visible.
// ---------------------------------------------------------------------
export async function enviarLatido(entrada: {
  visible: boolean;
  lat: number | null;
  lng: number | null;
}): Promise<{ ok: boolean }> {
  await exigirUsuarioHabilitado();

  const latRecibida = numeroONull(entrada?.lat);
  const lngRecibida = numeroONull(entrada?.lng);
  const conCoordenadas = coordenadasValidas(latRecibida, lngRecibida);

  let ok = false;
  try {
    ok = await latida({
      visible: entrada?.visible === true,
      lat: conCoordenadas ? latRecibida : null,
      lng: conCoordenadas ? lngRecibida : null,
    });
  } catch {
    ok = false; // un latido perdido no rompe el portal; el siguiente reintenta
  }

  return { ok };
}

// ---------------------------------------------------------------------
// cerrarPresencia: cierra la sesión abierta propia (idempotente).
// En logout se llama ANTES de supabase.auth.signOut() (auth.uid() aún válido).
// ---------------------------------------------------------------------
export async function cerrarPresencia(): Promise<void> {
  await exigirUsuarioHabilitado();
  try {
    await cerrar();
  } catch {
    // Presencia nunca impide salir; si no se pudo cerrar, vence por hueco >120 s.
  }
}
