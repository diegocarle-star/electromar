import Link from "next/link";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getCapacitaciones } from "@/lib/capacitaciones";
import { DATOS_SERIE, type Serie } from "@/lib/capacitaciones/series";
import { Complemento } from "@/components/capacitaciones/complemento";
import { ListaCapacitaciones } from "@/components/capacitaciones/lista";

// La lista de un apartado (/capacitaciones/ia, /multisoft y /botmaker).
// Las pantallas son iguales salvo los textos: por eso comparten esto.
export async function PantallaSerie({ serie }: { serie: Serie }) {
  const usuario = await exigirUsuarioHabilitado();
  // RLS decide qué devuelve: publicadas para todos, borradores solo para admins.
  const capacitaciones = await getCapacitaciones(usuario.id, serie);
  const datos = DATOS_SERIE[serie];

  return (
    <>
      <Link
        href="/capacitaciones"
        className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
      >
        Volver a capacitaciones
      </Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{datos.nombre}</h2>
          <p className="bajada">{datos.bajada}</p>
        </div>
        {usuario.esAdmin && (
          <Link href={`/admin/capacitaciones/nueva?serie=${serie}`} className="boton-sec">
            Nueva capacitación
          </Link>
        )}
      </div>

      <div className="mt-8">
        <ListaCapacitaciones serie={serie} capacitaciones={capacitaciones} />
      </div>

      {(datos.manual || datos.cursoOficial) && (
        <div className="mt-10 space-y-5">
          {datos.manual && <Complemento datos={datos.manual} boton="Abrir el manual" />}
          {datos.cursoOficial && <Complemento datos={datos.cursoOficial} boton="Abrir el curso" />}
        </div>
      )}
    </>
  );
}
