import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUsuarioActual } from "@/lib/auth";
import { getMisRecibos } from "@/lib/recibos";
import { puedeCargarRecibos } from "@/lib/recibos-carga";
import { VistaRecibos } from "@/components/recibos/vista-recibos";
import { RefrescarAlVolver } from "@/components/recibos/refrescar-al-volver";

export const metadata: Metadata = { title: "Mis recibos" };

export default async function MisRecibosPage() {
  const usuario = await getUsuarioActual();
  // Con la contraseña provisoria (la conoce quien dio el alta) no se muestran
  // recibos: primero hay que cambiarla.
  if (usuario.activo && usuario.debeCambiarClave) redirect("/cuenta?primera=1");

  // RLS decide qué devuelve la base: cada uno recibe solo sus recibos publicados.
  const [{ recibos, origen, error }, cargaRecibos] = await Promise.all([
    getMisRecibos(usuario.id),
    puedeCargarRecibos(usuario),
  ]);

  return (
    <>
      <RefrescarAlVolver />
      <VistaRecibos recibos={recibos} origen={origen} error={error} cargaRecibos={cargaRecibos} />
    </>
  );
}
