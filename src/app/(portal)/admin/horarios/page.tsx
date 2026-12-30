import { redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";

// Horarios pasó a vivir dentro de Usuarios (/admin/usuarios).
// Redirigimos los enlaces viejos en lugar de mostrar 404.
export default async function HorariosPage() {
  await exigirAdmin();
  redirect("/admin/usuarios");
}
