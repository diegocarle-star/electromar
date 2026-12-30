// Textos y ayudas compartidas de Horarios. Sin PII.
import { ERRORES_HORARIOS } from "@/lib/presencia/textos";

export function mensajeErrorHorario(codigo?: string | null): string {
  const clave = codigo ?? "error";
  return ERRORES_HORARIOS[clave] ?? ERRORES_HORARIOS.error;
}

export const etiquetaDia = (dia: number): string => {
  const dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  return dias[dia - 1] ?? `Día ${dia}`;
};

export function MensajeError({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="alert" className="aviso aviso-error mt-3">
      {texto}
    </p>
  );
}

export function MensajeOk({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="status" className="aviso aviso-ok mt-3">
      {texto}
    </p>
  );
}
