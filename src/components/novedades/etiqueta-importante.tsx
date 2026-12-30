import { TEXTOS } from "@/lib/novedades/textos";

// "Importante" (F2 de Baltazar): el tinte rojo de estado de DESIGN.md (texto
// error sobre tinte-rojo, ya validado), igual que "Bloqueada · venció el plazo".
export function EtiquetaImportante({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block rounded-chico border border-borde-error bg-tinte-rojo px-2 py-0.5 text-xs font-bold whitespace-nowrap text-error ${className}`}
    >
      {TEXTOS.importante}
    </span>
  );
}
