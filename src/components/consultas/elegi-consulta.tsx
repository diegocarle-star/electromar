import Link from "next/link";
import { TEXTOS } from "@/lib/consultas/textos";

// Lo que va en el panel derecho cuando no hay ninguna consulta abierta
// (solo se ve en el escritorio: en el celular ese panel no aparece).
export function ElegiConsulta({ paraAdmin }: { paraAdmin?: boolean }) {
  return (
    <div className="m-auto max-w-sm px-6 text-center">
      <h3 className="subtitulo">{paraAdmin ? TEXTOS.elegiUnaAdmin : TEXTOS.elegiUna}</h3>
      {!paraAdmin && (
        <Link href="/consultas/nueva" className="boton mt-4 min-h-11">
          {TEXTOS.nuevaConsulta}
        </Link>
      )}
    </div>
  );
}
