// Cuándo arranca plegado un grupo de Vencimientos. En el celular, un grupo largo
// (por ejemplo 193 "sin dato") obligaría a bajar miles de píxeles para llegar al
// siguiente: arranca plegado y se abre con un toque. En la compu siempre arranca abierto.
export const MAXIMO_ABIERTO_EN_CELULAR = 10;

export function arrancaPlegado({ cantidad, esCelular }: { cantidad: number; esCelular: boolean }): boolean {
  return esCelular && cantidad > MAXIMO_ABIERTO_EN_CELULAR;
}
