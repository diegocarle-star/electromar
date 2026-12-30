// "Visto" debajo del último mensaje propio (función pura, probada en
// pruebas/chat). En Consultas y en Tareas hay dos lados: el "empleado" (el
// dueño de la consulta o el asignado de la tarea) y el "admin" (cualquiera
// de los admins: hay un solo "visto" por conversación).

export type LadoChat = "empleado" | "admin";

export type EntradaVisto = {
  mirando: LadoChat; // de quién es la pantalla
  mensajes: { creadoEn: string; deAdmin: boolean }[]; // en orden
  vistoPorEmpleadoEn: string | null;
  vistoPorAdminEn: string | null;
};

// Se muestra "Visto" solo si el último mensaje de la conversación es propio y
// el otro lado la abrió DESPUÉS de ese mensaje (en el mismo instante no cuenta).
export function mostrarVisto({ mirando, mensajes, vistoPorEmpleadoEn, vistoPorAdminEn }: EntradaVisto): boolean {
  const ultimo = mensajes[mensajes.length - 1];
  if (!ultimo) return false;

  const esPropio = ultimo.deAdmin === (mirando === "admin");
  if (!esPropio) return false;

  const vistoPorElOtro = mirando === "empleado" ? vistoPorAdminEn : vistoPorEmpleadoEn;
  if (!vistoPorElOtro) return false;
  return Date.parse(vistoPorElOtro) > Date.parse(ultimo.creadoEn);
}
