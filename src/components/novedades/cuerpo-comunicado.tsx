import { parrafos } from "@/lib/novedades/validar";
import { TEXTOS } from "@/lib/novedades/textos";

// El texto de un comunicado: texto plano en párrafos (React escapa todo, no
// se interpreta HTML) y el enlace opcional, que siempre es https.
export function CuerpoComunicado({ cuerpo, enlace }: { cuerpo: string; enlace: string | null }) {
  return (
    <div className="max-w-[65ch] space-y-4 text-tinta">
      {parrafos(cuerpo).map((p, i) => (
        <p key={i} className="whitespace-pre-line [overflow-wrap:anywhere]">
          {p}
        </p>
      ))}
      {enlace?.startsWith("https://") && (
        <p>
          <a
            href={enlace}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-semibold text-bordo underline underline-offset-4 [overflow-wrap:anywhere]"
          >
            {TEXTOS.enlace}
            <span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        </p>
      )}
    </div>
  );
}
