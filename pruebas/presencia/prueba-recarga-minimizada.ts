// Pruebas puras de la recarga con el portal minimizado: el navegador no entrega
// la ubicación a una pestaña oculta, así que se retoma con la última verificada.
import assert from "node:assert/strict";
import type { Almacen } from "../../src/lib/presencia/pestanas.ts";
import { register } from "node:module";

register("./resolver.mjs", import.meta.url);
const {
  CLAVE_UBICACION_RECIENTE,
  VIGENCIA_UBICACION_RECIENTE_MS,
  borrarUbicacionReciente,
  guardarUbicacionReciente,
  leerUbicacionReciente,
  ubicacionParaRetomar,
} = await import("../../src/lib/presencia/ubicacion-reciente.ts");

let total = 0;
function caso(nombre: string, fn: () => void) {
  total++;
  fn();
  console.log(`OK    ${nombre}`);
}

function crearAlmacenMemoria(): Almacen {
  const mapa = new Map<string, string>();
  return {
    getItem: (k) => mapa.get(k) ?? null,
    setItem: (k, v) => {
      mapa.set(k, v);
    },
    removeItem: (k) => {
      mapa.delete(k);
    },
  };
}

const AHORA = 1_800_000_000_000;
const COORD = { lat: -31.4, lng: -64.2 };

function conUbicacion(usuario = "ana"): Almacen {
  const almacen = crearAlmacenMemoria();
  guardarUbicacionReciente(almacen, usuario, COORD, AHORA);
  return almacen;
}

caso("la ubicación guardada se lee para la misma persona", () => {
  assert.deepEqual(leerUbicacionReciente(conUbicacion(), "ana", AHORA + 60_000), COORD);
});

caso("otra persona en la misma pestaña no hereda la ubicación", () => {
  assert.equal(leerUbicacionReciente(conUbicacion(), "bruno", AHORA + 60_000), null);
});

caso("vale hasta el límite y después no", () => {
  const almacen = conUbicacion();
  assert.deepEqual(leerUbicacionReciente(almacen, "ana", AHORA + VIGENCIA_UBICACION_RECIENTE_MS), COORD);
  assert.equal(leerUbicacionReciente(almacen, "ana", AHORA + VIGENCIA_UBICACION_RECIENTE_MS + 1), null);
});

caso("una marca del futuro (reloj cambiado) no vale", () => {
  assert.equal(leerUbicacionReciente(conUbicacion(), "ana", AHORA - 60_000), null);
});

caso("borrar la ubicación la saca", () => {
  const almacen = conUbicacion();
  borrarUbicacionReciente(almacen);
  assert.equal(leerUbicacionReciente(almacen, "ana", AHORA), null);
});

caso("contenido roto, incompleto o fuera de rango no vale", () => {
  const almacen = crearAlmacenMemoria();
  for (const crudo of ["{", "null", "[]", "{}", JSON.stringify({ usuario: "ana", lat: 200, lng: 0, ms: AHORA }), JSON.stringify({ usuario: "ana", lat: 1, lng: 1 })]) {
    almacen.setItem(CLAVE_UBICACION_RECIENTE, crudo);
    assert.equal(leerUbicacionReciente(almacen, "ana", AHORA), null, crudo);
  }
});

caso("no guarda coordenadas inválidas", () => {
  const almacen = crearAlmacenMemoria();
  guardarUbicacionReciente(almacen, "ana", { lat: Number.NaN, lng: 0 }, AHORA);
  assert.equal(almacen.getItem(CLAVE_UBICACION_RECIENTE), null);
});

caso("un almacén bloqueado no rompe nada", () => {
  const falla = () => {
    throw new Error("bloqueado");
  };
  const almacen: Almacen = { getItem: falla, setItem: falla, removeItem: falla };
  guardarUbicacionReciente(almacen, "ana", COORD, AHORA);
  borrarUbicacionReciente(almacen);
  assert.equal(leerUbicacionReciente(almacen, "ana", AHORA), null);
});

caso("minimizado, con permiso y ubicación reciente: retoma", () => {
  assert.deepEqual(ubicacionParaRetomar({ permiso: "granted", visible: false, reciente: COORD }), COORD);
});

caso("a la vista siempre se pide la ubicación de nuevo", () => {
  assert.equal(ubicacionParaRetomar({ permiso: "granted", visible: true, reciente: COORD }), null);
});

caso("sin permiso concedido nunca retoma", () => {
  for (const permiso of ["prompt", "denied", "desconocido"] as const) {
    assert.equal(ubicacionParaRetomar({ permiso, visible: false, reciente: COORD }), null, permiso);
  }
});

caso("minimizado pero sin ubicación reciente no retoma", () => {
  assert.equal(ubicacionParaRetomar({ permiso: "granted", visible: false, reciente: null }), null);
});

console.log(`\n${total} OK, 0 fallas`);
