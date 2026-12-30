// Multi-pestaña de Presencia. Funciones puras con `Almacen` inyectado
// (localStorage en el navegador; storage falso en las pruebas). Sin PII.
//
// Registro en `CLAVE_PESTANAS`: JSON con `{ [idPestana]: marcaDeTiempoMs }`.
//   - `decidirLider(almacen, id, ahora)`: registra/renueva la pestaña, saca
//     marcas vencidas y devuelve si `id` es la líder (id menor entre las vivas).
//   - `esUltimaPestana(almacen, id)`: verdadero solo si el contador está en 1
//     y la única pestaña registrada es `id`.
//   - `removerPestana(almacen, id)`: saca la pestaña del registro.
// El componente `<Latido />` suma `BroadcastChannel("presencia")` (con
// `storage` como respaldo) para revisar el liderazgo cuando entra/sale alguien.

export type Almacen = {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
};

export const CLAVE_PESTANAS = "presencia.pestanas";
export const CLAVE_ULTIMO_LATIDO = "presencia.ultimo_latido";
export const CANAL_PRESENCIA = "presencia";
// Renovación periódica: si una pestaña se cayó sin avisar, su marca vence.
export const TTL_PESTANA_MS = 120_000;
// Si pasaron >= 45 s sin ningún latido exitoso compartido, una pestaña no líder
// toma el relevo automáticamente (por ejemplo, si la líder fue dormida por el SO/navegador).
export const UMBRAL_RESPALDO_MS = 45_000;

type RegistroPestanas = Record<string, number>;

function leerRegistro(almacen: Almacen): RegistroPestanas {
  try {
    const crudo = almacen.getItem(CLAVE_PESTANAS);
    if (!crudo) return {};
    const valor: unknown = JSON.parse(crudo);
    if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
    const registro: RegistroPestanas = {};
    for (const [id, marca] of Object.entries(valor as Record<string, unknown>)) {
      if (typeof marca === "number" && Number.isFinite(marca) && id) registro[id] = marca;
    }
    return registro;
  } catch {
    return {}; // JSON corrupto o storage inaccesible: arrancar de cero
  }
}

function escribirRegistro(almacen: Almacen, registro: RegistroPestanas): void {
  almacen.setItem(CLAVE_PESTANAS, JSON.stringify(registro));
}

// Saca las marcas viejas (la pestaña ya no está; el `pagehide` pudo no llegar).
function podar(registro: RegistroPestanas, ahora: number): RegistroPestanas {
  const vivas: RegistroPestanas = {};
  const minimo = ahora - TTL_PESTANA_MS;
  for (const [id, marca] of Object.entries(registro)) {
    if (marca >= minimo) vivas[id] = marca; // marca == ahora - TTL sigue viva
  }
  return vivas;
}

export function decidirLider(almacen: Almacen, id: string, ahora: number): boolean {
  if (!id || !Number.isFinite(ahora)) return false;

  const registro = podar(leerRegistro(almacen), ahora);
  registro[id] = ahora;
  escribirRegistro(almacen, registro);

  // Líder determinístico: el id menor entre las pestañas vivas.
  let lider: string | null = null;
  for (const tabId of Object.keys(registro)) {
    if (lider === null || tabId < lider) lider = tabId;
  }
  return lider === id;
}

// Re-check de liderazgo SIN renovar marca ni escribir. Se usa en handlers de
// `storage` / BroadcastChannel: si renovara acá, cada evento dispararía otro
// `storage` y ping-pong indefinido. Las renovaciones salen de `decidirLider`
// llamado por el propio tick / entrada / salida, no por eventos ajenos.
export function esLider(almacen: Almacen, id: string): boolean {
  if (!id) return false;
  const registro = leerRegistro(almacen);
  let lider: string | null = null;
  for (const tabId of Object.keys(registro)) {
    if (lider === null || tabId < lider) lider = tabId;
  }
  return lider === id;
}

export function esUltimaPestana(almacen: Almacen, id: string): boolean {
  const ids = Object.keys(leerRegistro(almacen));
  return ids.length === 1 && ids[0] === id; // contador en 1
}

export function removerPestana(almacen: Almacen, id: string): void {
  if (!id) return;
  const registro = leerRegistro(almacen);
  delete registro[id];
  escribirRegistro(almacen, registro);
}

export function leerUltimoLatidoOk(almacen: Almacen): number | null {
  try {
    const crudo = almacen.getItem(CLAVE_ULTIMO_LATIDO);
    if (!crudo) return null;
    const ms = Number(crudo);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  } catch {
    return null;
  }
}

export function registrarUltimoLatidoOk(almacen: Almacen, ahoraMs: number): void {
  if (!Number.isFinite(ahoraMs) || ahoraMs <= 0) return;
  try {
    almacen.setItem(CLAVE_ULTIMO_LATIDO, String(Math.round(ahoraMs)));
  } catch {
    // storage bloqueado o lleno: sigue igual sin frenar latidos
  }
}

export function debeLatirRespaldo({
  esLider: lider,
  ultimoLatidoOkMs,
  ahoraMs,
  umbralMs = UMBRAL_RESPALDO_MS,
}: {
  esLider: boolean;
  ultimoLatidoOkMs: number | null;
  ahoraMs: number;
  umbralMs?: number;
}): boolean {
  if (lider) return true;
  if (!Number.isFinite(ahoraMs)) return false;
  if (ultimoLatidoOkMs === null || !Number.isFinite(ultimoLatidoOkMs)) return true;
  return ahoraMs - ultimoLatidoOkMs >= umbralMs;
}
