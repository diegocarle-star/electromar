// Refresco automático con cuidado: nunca lleva al login ni recarga la pantalla
// si eso borraría lo que la persona está escribiendo. Sin base ni red.
import { readFileSync } from "node:fs";
import { register } from "node:module";

register(new URL("../presencia/resolver.mjs", import.meta.url));
register(new URL("../avisos-directos/dobles.mjs", import.meta.url));

const { decidirRefresco, refrescarConCuidado } = await import("../../src/lib/sesion/refresco");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- Qué hacer según lo que dice Supabase ---
check(decidirRefresco({ hayUsuario: true, error: null }) === "refrescar", "con sesión se refresca");
check(decidirRefresco({ hayUsuario: false, error: null }) === "sesion_vencida", "sin usuario: venció");
check(
  decidirRefresco({ hayUsuario: false, error: { name: "AuthSessionMissingError", status: 400 } }) === "sesion_vencida",
  "sin cookies de sesión: venció",
);
check(
  decidirRefresco({ hayUsuario: false, error: { name: "AuthApiError", status: 403 } }) === "sesion_vencida",
  "sesión cerrada en el servidor: venció",
);
check(
  decidirRefresco({ hayUsuario: false, error: { name: "AuthRetryableFetchError", status: 0 } }) === "esperar",
  "sin red: no se refresca (Next recargaría toda la página)",
);
check(
  decidirRefresco({ hayUsuario: false, error: { name: "AuthRetryableFetchError", status: 503 } }) === "refrescar",
  "Supabase Auth con problemas: no prueba que la sesión venció, sigue como siempre",
);
check(
  decidirRefresco({ hayUsuario: false, error: { name: "AuthApiError", status: 429 } }) === "refrescar",
  "demasiados pedidos: sigue como siempre",
);

// --- El refresco completo ---
const correr = async (consultar: () => Promise<{ hayUsuario: boolean; error: { name?: string; status?: number } | null }>, sigue = true) => {
  const hechos: string[] = [];
  await refrescarConCuidado({
    consultar,
    sigueMontado: () => sigue,
    refrescar: () => hechos.push("refrescar"),
    alSaberSesion: (vencida: boolean) => hechos.push(vencida ? "vencida" : "vigente"),
  });
  return hechos.join(",");
};
check((await correr(async () => ({ hayUsuario: true, error: null }))) === "vigente,refrescar", "vigente: refresca y saca el cartel");
check((await correr(async () => ({ hayUsuario: false, error: null }))) === "vencida", "vencida: avisa y NO refresca");
check(
  (await correr(async () => ({ hayUsuario: false, error: { name: "AuthRetryableFetchError", status: 0 } }))) === "",
  "sin red: no refresca ni dice que venció",
);
check((await correr(async () => Promise.reject(new Error("bloqueo")))) === "", "si la consulta explota, no refresca ni rompe");
check((await correr(async () => ({ hayUsuario: true, error: null }), false)) === "vigente", "si la pantalla ya se cerró, no refresca");

// --- Nadie refresca solo sin pasar por acá ---
for (const archivo of ["chat/escucha-chat.tsx", "recibos/refrescar-al-volver.tsx"]) {
  const codigo = readFileSync(new URL(`../../src/components/${archivo}`, import.meta.url), "utf8");
  check(!/router\.refresh\(\)/.test(codigo.replace(/\/\/.*$/gm, "")), `${archivo}: no usa router.refresh() directo`);
}

console.log(`${ok} pruebas OK, ${fallas} fallas`);
process.exit(fallas ? 1 : 0);
