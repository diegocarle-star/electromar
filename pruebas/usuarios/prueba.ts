// Pruebas de la validación previa de "Puede asignar tareas" en Usuarios. Sin base ni red.
import { ASIGNABLES_MAXIMO, hayCambioAsignables, leerAsignables, textoErrorAsignables } from "./asignables";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const A = uuid(1);
const B = uuid(2);
const YO = uuid(9);

// --- si la casilla no estaba en pantalla, no se toca nada ---
check(JSON.stringify(leerAsignables({ disponible: false, marcada: true, ids: [A] })) === '{"cambiar":false}', "no disponible: no cambia");
check(JSON.stringify(leerAsignables({ disponible: false, marcada: false, ids: [] })) === '{"cambiar":false}', "no disponible y sin marcar: no cambia");

// --- desmarcada: apaga y vacía, aunque lleguen ids sueltos ---
const apaga = leerAsignables({ disponible: true, marcada: false, ids: [A, "basura"] });
check("cambiar" in apaga && apaga.cambiar === true && apaga.puede === false && apaga.personas.length === 0, "desmarcada: apaga y vacía");

// --- marcada ---
const bien = leerAsignables({ disponible: true, marcada: true, ids: [A, B] });
check("cambiar" in bien && bien.cambiar === true && bien.puede === true && bien.personas.join() === [A, B].join(), "marcada con personas: las devuelve");
const MAYUS = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA";
const mayus = leerAsignables({ disponible: true, marcada: true, ids: [MAYUS] });
check("cambiar" in mayus && mayus.cambiar === true && mayus.personas[0] === MAYUS.toLowerCase(), "marcada: el id se pasa a minúsculas");
const sinNadie = leerAsignables({ disponible: true, marcada: true, ids: [] });
check("error" in sinNadie && sinNadie.error === "Elegí al menos una persona a la que pueda asignarle tareas.", "marcada sin personas: pide elegir");
check("error" in leerAsignables({ disponible: true, marcada: true, ids: [A, A] }), "marcada: repetidos, error");
check("error" in leerAsignables({ disponible: true, marcada: true, ids: [A, "no-es-uuid"] }), "marcada: id sin forma de UUID, error");
check("error" in leerAsignables({ disponible: true, marcada: true, ids: [""] }), "marcada: id vacío, error");
check("error" in leerAsignables({ disponible: true, marcada: true, ids: [A, YO], propioId: YO }), "marcada: la propia persona, error");
const tope = Array.from({ length: ASIGNABLES_MAXIMO }, (_, i) => uuid(100 + i));
check("cambiar" in leerAsignables({ disponible: true, marcada: true, ids: tope }), "marcada: justo el tope, sirve");
check("error" in leerAsignables({ disponible: true, marcada: true, ids: [...tope, uuid(999)] }), "marcada: más del tope, error");

// --- ¿cambió algo? ---
check(!hayCambioAsignables({ puede: false, personas: [] }, { puede: false, personas: [] }), "cambio: apagado y apagado, no");
check(hayCambioAsignables({ puede: false, personas: [] }, { puede: true, personas: [A] }), "cambio: se prende, sí");
check(hayCambioAsignables({ puede: true, personas: [A] }, { puede: false, personas: [] }), "cambio: se apaga, sí");
check(!hayCambioAsignables({ puede: true, personas: [A, B] }, { puede: true, personas: [B, A] }), "cambio: mismo conjunto en otro orden, no");
check(hayCambioAsignables({ puede: true, personas: [A] }, { puede: true, personas: [A, B] }), "cambio: se suma una, sí");
check(hayCambioAsignables({ puede: true, personas: [A, B] }, { puede: true, personas: [A] }), "cambio: se saca una, sí");
check(hayCambioAsignables({ puede: true, personas: [A] }, { puede: true, personas: [B] }), "cambio: otra persona, sí");

// --- textos de error de la base ---
check(textoErrorAsignables("asignables_vacios") === "Elegí al menos una persona a la que pueda asignarle tareas.", "texto: vacíos");
check(textoErrorAsignables("asignables_invalidos").length > 10, "texto: inválidos");
check(textoErrorAsignables("no_podes_cambiar_tus_permisos").includes("tus"), "texto: la propia ficha");
check(textoErrorAsignables("no_autorizado").length > 10, "texto: no autorizado");
check(textoErrorAsignables("algo raro con Juan Pérez").includes("Juan") === false, "texto: lo desconocido es genérico y no repite el mensaje");
check(textoErrorAsignables(undefined).length > 10, "texto: sin código, genérico");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
