import Link from "next/link";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

// Sin la fecha de ingreso se puede pedir y conceder igual, pero siempre se avisa
// que falta. `propio`: se le habla a la persona. `perfilId`: enlace para cargarla.
export function AvisoFaltaIngreso({ perfilId, propio = false }: { perfilId?: string; propio?: boolean }) {
  if (propio) return <p className="aviso aviso-atencion">{T.faltaIngreso}</p>;
  return (
    <div className="aviso aviso-atencion">
      <p>{T.faltaSuIngreso}</p>
      {perfilId && (
        <Link
          href={`/admin/vacaciones/personas/${perfilId}`}
          className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
        >
          {T.cargarSuIngreso}
        </Link>
      )}
    </div>
  );
}
