import { urlEnYoutube, urlIncrustada } from "@/lib/capacitaciones/youtube";

// El video de YouTube incrustado en la página. `videoId` viene de la base,
// donde un check garantiza que son 11 caracteres válidos: no puede colarse
// un link a otro sitio.
export function Video({ videoId, titulo }: { videoId: string; titulo: string }) {
  return (
    <div>
      <div className="aspect-video overflow-hidden rounded-medio border border-linea bg-oscuro-hondo">
        <iframe
          src={urlIncrustada(videoId)}
          title={`Video: ${titulo}`}
          className="h-full w-full"
          loading="lazy"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
      <p className="mt-2 text-sm text-gris">
        ¿No se ve el video?{" "}
        <a
          href={urlEnYoutube(videoId)}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-bordo underline-offset-4 hover:underline"
        >
          Abrilo en YouTube
        </a>
        .
      </p>
    </div>
  );
}
