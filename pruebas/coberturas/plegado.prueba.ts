// Pruebas de cuándo arranca plegado un grupo de Vencimientos (src/lib/coberturas/plegado.ts).
// Sin base ni red. Solo números: no hay datos de afiliados.
import { arrancaPlegado, MAXIMO_ABIERTO_EN_CELULAR } from "./plegado";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

const N = MAXIMO_ABIERTO_EN_CELULAR;
check(N === 10, "en el celular se abre solo lo que entra en una pantalla o dos (10 tarjetas)");
check(!arrancaPlegado({ cantidad: 0, esCelular: true }), "un grupo vacío no se pliega (muestra su aviso)");
check(!arrancaPlegado({ cantidad: N, esCelular: true }), "con la cantidad justa arranca abierto en el celular");
check(arrancaPlegado({ cantidad: N + 1, esCelular: true }), "con una más arranca plegado en el celular");
check(arrancaPlegado({ cantidad: 193, esCelular: true }), "193 'sin dato' arrancan plegados en el celular");
check(!arrancaPlegado({ cantidad: 193, esCelular: false }), "en la compu nunca arranca plegado");
check(!arrancaPlegado({ cantidad: 3, esCelular: true }), "los grupos cortos arrancan abiertos en el celular");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
