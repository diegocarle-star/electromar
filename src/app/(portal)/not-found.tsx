import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Página no encontrada" };

// Se ve cuando una pantalla del portal llama a notFound(): una tarea o una consulta
// que no existe o que no es de quien la pide. A propósito no distingue los dos casos,
// para no contar si algo ajeno existe.
export default function NoEncontradaPortal() {
  return (
    <div className="max-w-2xl">
      <h2 className="titulo">No encontramos esta página</h2>
      <p className="bajada">Puede que no exista, que se haya borrado o que no tengas acceso.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/" className="boton">
          Ir al inicio
        </Link>
        <Link href="/consultas/nueva" className="boton-sec">
          Escribirle a Sistemas
        </Link>
      </div>
    </div>
  );
}
