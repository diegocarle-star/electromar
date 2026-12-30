// La marca "Permiso 10:00–12:00" de un día: acompaña al estado, no lo reemplaza.

import { Etiqueta } from "@/components/presencia/etiqueta";
import { TEXTOS_PERMISOS } from "@/lib/permisos-horas/textos";

export function MarcaPermiso({ permisos }: { permisos?: readonly { desde: string; hasta: string }[] }) {
  return permisos?.map((p) => (
    <Etiqueta key={p.desde} tono="suave">
      {TEXTOS_PERMISOS.marca(p.desde, p.hasta)}
    </Etiqueta>
  ));
}
