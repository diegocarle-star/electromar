// Cuentas de fechas de Vacaciones. La escala de días y el saldo NO se calculan
// acá: eso lo hace la base. Funciones puras, probadas en pruebas/vacaciones.
import { diasEntre, esFechaIso } from "../inasistencias/dias";

// El período de un año empieza el 1/10.
export function anioDeVacaciones(desde: string): number {
  const anio = Number(desde.slice(0, 4));
  return Number(desde.slice(5, 7)) >= 10 ? anio : anio - 1;
}

// Con los dos extremos; 0 si las fechas faltan o están al revés.
export function diasCorridos(desde: string, hasta: string): number {
  if (!esFechaIso(desde) || !esFechaIso(hasta)) return 0;
  return Math.max(0, diasEntre(desde, hasta) + 1);
}

const TRAMO_MINIMO_DIAS = 7;

export const esTramoCorto = (dias: number): boolean => dias > 0 && dias < TRAMO_MINIMO_DIAS;

// Suma meses como Postgres: si el día no existe en ese mes, queda el último.
function sumarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m - 1 + meses + 1, 0));
  ultimo.setUTCDate(Math.min(d, ultimo.getUTCDate()));
  return ultimo.toISOString().slice(0, 10);
}

const contar = (n: number, uno: string, varios: string) => (n > 0 ? `${n} ${n === 1 ? uno : varios}` : "");

// Antigüedad al 31/12 contando ese día (o sea, hasta el 1/1 siguiente), con los
// mismos bordes que la escala de la base.
export function antiguedadTexto(ingreso: string, anio: number): string {
  const corte = `${anio + 1}-01-01`;
  if (!esFechaIso(ingreso) || ingreso >= corte) return "sin antigüedad";

  let meses = (anio + 1 - Number(ingreso.slice(0, 4))) * 12 + 1 - Number(ingreso.slice(5, 7));
  while (sumarMeses(ingreso, meses) > corte) meses--;
  const dias = diasEntre(sumarMeses(ingreso, meses), corte);

  const partes = [
    contar(Math.floor(meses / 12), "año", "años"),
    contar(meses % 12, "mes", "meses"),
    contar(dias, "día", "días"),
  ].filter(Boolean);
  const ultima = partes.pop() as string;
  return partes.length > 0 ? `${partes.join(", ")} y ${ultima}` : ultima;
}
