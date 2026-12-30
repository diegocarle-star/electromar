import { redirect } from "next/navigation";

// El aviso nuevo ahora se escribe en un panel de la pantalla principal. Esta
// dirección queda por si alguien la tenía guardada.
export default function NuevoAvisoDirectoPage() {
  redirect("/avisos-directos");
}
