// Pruebas de la lógica pura de "Repartir entre droguerías" (reparto.ts). Sin base ni red.
// Todos los datos son inventados.
import { armarReparto, diferenciaDePrecios, evaluarEleccion, nombresRepartidos, type CotizacionReparto } from "./reparto";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else fallas++;
  console.log((condicion ? "OK    " : "FALLA ") + mensaje);
};

const cot = (id: number, drogueriaId: number, precios: [number | null, number | null], extra: Partial<CotizacionReparto> = {}): CotizacionReparto => ({
  id,
  drogueriaId,
  drogueriaNombre: `Droguería ${drogueriaId}`,
  estado: "completa",
  tipoOferta: "marca",
  importe: 1000,
  desglose: precios.flatMap((importe, i) => (importe === null ? [] : [{ item_id: i + 1, importe }])),
  ...extra,
});
const items = [{ id: 1 }, { id: 2 }];
const base = [cot(10, 1, [100, 200]), cot(11, 2, [150, 140])];
const reparto = armarReparto(base, items, false);
const ids = (n: number) => reparto.items[n].ofertas.map((o) => o.cotizacionId).join(",");

check(ids(0) === "10,11" && ids(1) === "11,10", "ofertas por medicamento, de menor a mayor precio");
check(reparto.items[0].masBarata?.cotizacionId === 10 && reparto.items[1].masBarata?.cotizacionId === 11, "marca la más barata de cada medicamento");
check(reparto.sePuedeRepartir, "con dos medicamentos, precios y dos droguerías se puede repartir");

const conExcluidas = [
  ...base,
  cot(12, 3, [1, 1], { estado: "no_cotiza", importe: null }),
  cot(13, 4, [2, 2], { tipoOferta: "alternativo" }),
  cot(14, 5, [3, null], { estado: "parcial" }),
  cot(15, 6, [null, null], { desglose: null }),
];
const conMarca = armarReparto(conExcluidas, items, true);
check(
  conMarca.items[0].ofertas.map((o) => o.cotizacionId).join(",") === "14,10,11" && conMarca.items[1].ofertas.length === 2,
  "no cuentan las que no cotizan, las alternativas si exige marca ni las sin precio; las parciales sí",
);
check(armarReparto(conExcluidas, items, false).items[0].masBarata?.cotizacionId === 13, "sin exigir marca el alternativo compite");

check(!armarReparto(base, [{ id: 1 }], false).sePuedeRepartir, "con un solo medicamento no se puede repartir");
check(!armarReparto(base, [{ id: 1 }, { id: 2 }, { id: 3 }], false).sePuedeRepartir, "si un medicamento no tiene precios no se puede repartir");
check(!armarReparto([cot(10, 1, [100, 200])], items, false).sePuedeRepartir, "con una sola droguería no se puede repartir");
check(
  !armarReparto([cot(10, 1, [100, 200]), cot(11, 1, [90, 90], { tipoOferta: "alternativo" })], items, false).sePuedeRepartir,
  "dos ofertas de la misma droguería son una sola droguería",
);
check(armarReparto([cot(10, 1, [100, null]), cot(11, 2, [null, 140])], items, false).sePuedeRepartir, "alcanza con que cada droguería tenga algún precio");

const elegida = evaluarEleccion(reparto, { 1: 10, 2: 11 });
check(elegida.total === 240 && !elegida.faltaElegir && !elegida.unaSolaDrogueria && !elegida.requiereMotivo, "las más baratas: total y sin motivo");
check(elegida.elegidas.map((e) => `${e.itemId}:${e.oferta.cotizacionId}`).join(",") === "1:10,2:11", "devuelve las ofertas elegidas");
const cruzada = evaluarEleccion(reparto, { 1: 11, 2: 10 });
check(cruzada.total === 350 && cruzada.requiereMotivo, "si no va a la más barata requiere motivo");
const nada = evaluarEleccion(reparto, {});
check(nada.total === 0 && nada.faltaElegir && !nada.unaSolaDrogueria && !nada.requiereMotivo, "sin elegir nada falta elegir");
const media = evaluarEleccion(reparto, { 1: 10 });
check(media.total === 100 && media.faltaElegir && !media.unaSolaDrogueria, "falta un medicamento");
const sola = evaluarEleccion(reparto, { 1: 10, 2: 10 });
check(sola.unaSolaDrogueria && !sola.faltaElegir, "la misma droguería para todo");
const vieja = evaluarEleccion(armarReparto([cot(10, 1, [100, null]), cot(11, 2, [150, 140])], items, false), { 1: 10, 2: 10 });
check(vieja.faltaElegir && vieja.total === 100 && vieja.elegidas.length === 1, "una elección que quedó sin precio cuenta como no elegida");

const empate = armarReparto([...base, cot(16, 3, [100, 999])], items, false);
check(!evaluarEleccion(empate, { 1: 16, 2: 11 }).requiereMotivo, "con el mismo precio no requiere motivo");
const centavos = armarReparto([cot(10, 1, [0.1, 5]), cot(11, 2, [5, 0.2])], items, false);
check(evaluarEleccion(centavos, { 1: 10, 2: 11 }).total === 0.3, "suma en centavos");

check(nombresRepartidos(["Zeta", "Alfa", "Zeta"]) === "Alfa + Zeta", "nombres distintos, en orden alfabético");
check(nombresRepartidos([]) === "", "sin nombres no muestra nada");

const dif = (precios: string[], total: string) => JSON.stringify(diferenciaDePrecios(precios, total));
check(dif(["100", "140,50"], "250") === JSON.stringify({ suma: 240.5, total: 250 }), "avisa cuando los precios no suman el total");
check(dif(["0,1", "0,2"], "0,3") === "null", "no avisa si coinciden, sin errores de decimales");
check(dif(["100", ""], "250") === JSON.stringify({ suma: 100, total: 250 }), "con precios a medias también avisa");
check(dif(["100"], "250") === "null", "con un solo medicamento no avisa");
check(dif(["", ""], "250") === "null", "sin precios cargados no avisa");
check(dif(["100", "abc"], "250") === "null" && dif(["100", "1"], "") === "null", "con datos a medio escribir no avisa");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
