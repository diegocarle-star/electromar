// Pruebas de la validación previa de "Consultas a externos" en Usuarios. Sin base ni red.
import { register } from "node:module";

register(new URL("../presencia/resolver.mjs", import.meta.url));

const {
  EXTERNOS_MAXIMO,
  hayCambioResponsablesExternos,
  leerResponsablesExternos,
  textoErrorResponsablesExternos,
} = await import("../../src/lib/usuarios/externos-responsables");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

check(
  JSON.stringify(leerResponsablesExternos({ disponible: false, marcada: true, ids: ["1"] })) === '{"cambiar":false}',
  "no disponible: no cambia",
);
check(
  JSON.stringify(leerResponsablesExternos({ disponible: true, marcada: false, ids: ["1", "basura"] })) ===
    '{"cambiar":true,"puede":false,"externos":[]}',
  "desmarcada: apaga y vacía",
);
check(
  "error" in leerResponsablesExternos({ disponible: true, marcada: true, ids: [] }),
  "marcada sin externos: pide elegir al menos uno",
);
check(
  "error" in leerResponsablesExternos({ disponible: true, marcada: true, ids: ["0"] }),
  "id <= 0 rechaza",
);
check(
  "error" in leerResponsablesExternos({ disponible: true, marcada: true, ids: ["1", "1"] }),
  "ids repetidos rechaza",
);
const bien = leerResponsablesExternos({ disponible: true, marcada: true, ids: ["2", "1"] });
check(
  "cambiar" in bien && bien.cambiar === true && bien.puede === true && bien.externos.join() === "2,1",
  "marcada con ids válidos: devuelve enteros positivos",
);
const tope = Array.from({ length: EXTERNOS_MAXIMO }, (_, i) => String(i + 1));
check("cambiar" in leerResponsablesExternos({ disponible: true, marcada: true, ids: tope }), "justo tope sirve");
check(
  "error" in leerResponsablesExternos({ disponible: true, marcada: true, ids: [...tope, "999"] }),
  "más del tope rechaza",
);
check(
  !hayCambioResponsablesExternos({ puede: true, externos: [1, 2] }, { puede: true, externos: [2, 1] }),
  "mismo conjunto distinto orden: sin cambio",
);
check(
  hayCambioResponsablesExternos({ puede: true, externos: [1] }, { puede: true, externos: [1, 2] }),
  "cambio en lista detectado",
);
check(
  textoErrorResponsablesExternos("algo con secreto").includes("secreto") === false,
  "error desconocido es genérico",
);

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
