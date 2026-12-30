import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { getDatosAdmin } from "@/lib/admin";
import { hoyAR } from "@/lib/novedades/fechas";
import { FormResetClave, FormUsuario } from "@/components/form-usuario";

export const metadata: Metadata = { title: "Editar usuario" };

export default async function EditarUsuarioPage({ params }: { params: Promise<{ id: string }> }) {
  const yo = await exigirAdmin();
  const [{ id }, { usuarios, areas, herramientas, horarios, horariosDisponible, cargaRecibosDisponible, habilitaVencidasDisponible, gestionaCoberturasDisponible, editaPrestadoresDisponible, autorizaFormulariosDisponible, asignaTareasDisponible, consultasExternosDisponible, recibeComunicadosDisponible, externos }] =
    await Promise.all([params, getDatosAdmin()]);
  const usuario = usuarios.find((u) => u.id === id);
  if (!usuario) notFound();

  return (
    <div className="max-w-3xl">
      <Link href="/admin/usuarios" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a usuarios
      </Link>
      <h2 className="mt-4 titulo">{usuario.nombre}</h2>
      <p className="mt-1 text-gris">Entra con el usuario “{usuario.usuario}”.</p>

      <section className="mt-8 panel">
        <FormUsuario
          areas={areas}
          herramientas={herramientas}
          horarios={horarios}
          horariosDisponible={horariosDisponible}
          hoy={hoyAR()}
          usuario={usuario}
          esYo={usuario.id === yo.id}
          cargaRecibosDisponible={cargaRecibosDisponible}
          habilitaVencidasDisponible={habilitaVencidasDisponible}
          gestionaCoberturasDisponible={gestionaCoberturasDisponible}
          editaPrestadoresDisponible={editaPrestadoresDisponible}
          autorizaFormulariosDisponible={autorizaFormulariosDisponible}
          asignaTareasDisponible={asignaTareasDisponible}
          consultasExternosDisponible={consultasExternosDisponible}
          recibeComunicadosDisponible={recibeComunicadosDisponible}
          externos={externos}
          personas={usuarios
            .filter((u) => u.tipo === "interno")
            .map(({ id, nombre, usuario, activo }) => ({ id, nombre, usuario, activo }))}
        />
      </section>

      <section className="mt-8 panel" aria-labelledby="reset">
        <h3 id="reset" className="text-xl font-semibold text-oscuro">
          ¿Se olvidó la contraseña?
        </h3>
        <p className="mt-1 mb-5 text-gris">Ponele una provisoria y pasásela. La va a tener que cambiar al entrar.</p>
        <FormResetClave id={usuario.id} />
      </section>
    </div>
  );
}
