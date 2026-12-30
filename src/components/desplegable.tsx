import type { ReactNode, SyntheticEvent } from "react";
import { Icono } from "@/components/marco/icono";

// Bloque que se abre y se cierra tocando la cabecera (usa <details>, así anda
// con teclado y lector de pantalla sin código extra). Cerrado por defecto.
// La cabecera es una barra entera con una flecha en un círculo, para que se
// note que se despliega y no parezca que falta la lista.
//
// Sin "use client": la página de Usuarios (servidor) lo usa directo; la lista
// de áreas (navegador) además le pasa `abierto` y `alCambiar` para abrirlo sola.
export function Desplegable({
  titulo,
  resumen,
  abierto,
  alCambiar,
  children,
}: {
  titulo: string;
  resumen?: string; // p. ej. "8 personas": se lee en la cabecera aun cerrado
  abierto?: boolean;
  alCambiar?: (abierto: boolean) => void;
  children: ReactNode;
}) {
  const alToggle = alCambiar
    ? (e: SyntheticEvent<HTMLDetailsElement>) => alCambiar(e.currentTarget.open)
    : undefined;
  return (
    <details className="desplegable group" open={abierto} onToggle={alToggle}>
      <summary className="desplegable-cabecera">
        <span className="min-w-0">
          <span className="block font-semibold text-oscuro">{titulo}</span>
          {resumen && <span className="block text-sm text-gris">{resumen}</span>}
        </span>
        <span className="desplegable-pista">
          <span className="group-open:hidden">Mostrar</span>
          <span className="hidden group-open:inline">Ocultar</span>
          <span className="desplegable-flecha">
            <Icono nombre="chevron" />
          </span>
        </span>
      </summary>
      <div className="desplegable-cuerpo">{children}</div>
    </details>
  );
}
