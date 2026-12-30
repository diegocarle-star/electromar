// Pruebas puras del respaldo de latidos en segundo plano y tolerancia a fallos GPS transitorios.
import assert from "node:assert/strict";
import {
  CLAVE_ULTIMO_LATIDO,
  UMBRAL_RESPALDO_MS,
  debeLatirRespaldo,
  leerUltimoLatidoOk,
  registrarUltimoLatidoOk,
  type Almacen,
} from "../../src/lib/presencia/pestanas.ts";
import {
  MAX_FALLOS_GPS_TRANSITORIOS,
  debeBloquearTrasErrorRefrescoGps,
} from "../../src/lib/presencia/gps-obligatorio.ts";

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

caso("debeLatirRespaldo: si es líder siempre late", () => {
  assert.equal(debeLatirRespaldo({ esLider: true, ultimoLatidoOkMs: 1_000_000, ahoraMs: 1_001_000 }), true);
});

caso("debeLatirRespaldo: si no es líder pero nunca hubo latido registrado, toma el relevo", () => {
  assert.equal(debeLatirRespaldo({ esLider: false, ultimoLatidoOkMs: null, ahoraMs: 1_000_000 }), true);
});

caso("debeLatirRespaldo: si la líder latió recién (<45 s), la no líder no duplica", () => {
  assert.equal(
    debeLatirRespaldo({ esLider: false, ultimoLatidoOkMs: 1_000_000, ahoraMs: 1_000_000 + UMBRAL_RESPALDO_MS - 1 }),
    false,
  );
});

caso("debeLatirRespaldo: si pasaron >=45 s desde el último latido ok, la no líder toma el relevo", () => {
  assert.equal(
    debeLatirRespaldo({ esLider: false, ultimoLatidoOkMs: 1_000_000, ahoraMs: 1_000_000 + UMBRAL_RESPALDO_MS }),
    true,
  );
});

caso("registrarUltimoLatidoOk y leerUltimoLatidoOk persisten correctamente", () => {
  const a = crearAlmacenMemoria();
  assert.equal(leerUltimoLatidoOk(a), null);
  registrarUltimoLatidoOk(a, 1_700_000_000_123.4);
  assert.equal(a.getItem(CLAVE_ULTIMO_LATIDO), "1700000000123");
  assert.equal(leerUltimoLatidoOk(a), 1700000000123);
});

caso("debeBloquearTrasErrorRefrescoGps: denegado o sin_soporte bloquean al instante", () => {
  assert.equal(debeBloquearTrasErrorRefrescoGps({ motivo: "denegado", fallosConsecutivos: 1 }), true);
  assert.equal(debeBloquearTrasErrorRefrescoGps({ motivo: "sin_soporte", fallosConsecutivos: 1 }), true);
});

caso("debeBloquearTrasErrorRefrescoGps: timeout o no_disponible toleran fallos transitorios hasta el umbral", () => {
  assert.equal(debeBloquearTrasErrorRefrescoGps({ motivo: "timeout", fallosConsecutivos: 1 }), false);
  assert.equal(debeBloquearTrasErrorRefrescoGps({ motivo: "no_disponible", fallosConsecutivos: 2 }), false);
  assert.equal(
    debeBloquearTrasErrorRefrescoGps({ motivo: "timeout", fallosConsecutivos: MAX_FALLOS_GPS_TRANSITORIOS }),
    true,
  );
});

console.log(`\n${total} pruebas OK, 0 fallas`);
