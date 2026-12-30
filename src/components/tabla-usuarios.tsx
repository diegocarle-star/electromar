import Link from "next/link";
import type { FilaUsuario, Opcion } from "@/lib/admin";
import { fechaCorta } from "@/lib/novedades/fechas";

const nombres = (ids: number[], opciones: Opcion[]) =>
  opciones.filter((o) => ids.includes(o.id)).map((o) => o.nombre).join(", ");

function Estado({ u }: { u: FilaUsuario }) {
  if (!u.activo) return <span className="font-semibold text-error">Inactiva</span>;
  if (u.debeCambiarClave) return <span className="text-gris">Contraseña provisoria</span>;
  return <span className="font-semibold text-ok">Activa</span>;
}

export function TablaUsuarios({
  usuarios,
  areas,
  herramientas,
}: {
  usuarios: FilaUsuario[];
  areas: Opcion[];
  herramientas: Opcion[];
}) {
  return (
    <div className="tabla-contenedor">
      <table className="w-full min-w-[54rem] border-collapse text-left">
        <thead>
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">Persona</th>
            <th scope="col" className="px-3 py-3 font-semibold">Áreas</th>
            <th scope="col" className="px-3 py-3 font-semibold">Herramientas</th>
            <th scope="col" className="px-3 py-3 font-semibold">Horarios</th>
            <th scope="col" className="px-3 py-3 font-semibold">Cuenta</th>
            <th scope="col" className="px-5 py-3"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {usuarios.map((u) => (
            <tr key={u.id} className="align-top">
              <td className="px-5 py-4">
                <span className="block font-semibold text-tinta">
                  {u.nombre}
                  {u.tipo === "externo" && (
                    <span className="ml-2 rounded-chico bg-oscuro px-1.5 py-0.5 text-xs font-semibold text-white">
                      Externo{u.externoNombre ? ` · ${u.externoNombre}` : ""}
                    </span>
                  )}
                  {u.esAdmin && (
                    <span className="ml-2 rounded-chico bg-bordo px-1.5 py-0.5 text-xs font-semibold text-white">Admin</span>
                  )}
                </span>
                <span className="block text-sm text-gris">{u.usuario}</span>
                {u.tipo === "interno" && !u.esAdmin && u.veDatosSalud && (
                  <span className="mt-1 block text-xs text-gris">Ve datos de afiliados</span>
                )}
                {u.cargaRecibos && <span className="mt-1 block text-xs text-gris">Carga recibos</span>}
                {u.habilitaVencidas && <span className="mt-1 block text-xs text-gris">Habilita tareas vencidas</span>}
                {u.gestionaCoberturas && <span className="mt-1 block text-xs text-gris">Gestiona coberturas especiales</span>}
                {u.editaPrestadores && <span className="mt-1 block text-xs text-gris">Edita prestadores</span>}
                {u.autorizaFormularios && <span className="mt-1 block text-xs text-gris">Autoriza formularios de coberturas</span>}
                {u.asignaTareas && (
                  <span className="mt-1 block text-xs text-gris">
                    Asigna tareas a {u.asignables.length} {u.asignables.length === 1 ? "persona" : "personas"}
                  </span>
                )}
                {u.consultasExternos && (
                  <span className="mt-1 block text-xs text-gris">
                    Consultas a externos ({u.externosAsignados.length}{" "}
                    {u.externosAsignados.length === 1 ? "organización" : "organizaciones"})
                  </span>
                )}
                {u.tipo === "interno" && !u.recibeComunicados && (
                  <span className="mt-1 block text-xs text-gris">No recibe comunicados</span>
                )}
              </td>
              <td className="px-3 py-4">
                {u.tipo === "externo" ? (
                  <span className="text-gris">Externo</span>
                ) : (
                  nombres(u.areas, areas) || <span className="text-gris">Sin área</span>
                )}
              </td>
              <td className="px-3 py-4">
                {u.tipo === "externo" ? (
                  <span className="text-gris">Solo portal externo</span>
                ) : u.esAdmin ? (
                  "Todas"
                ) : (
                  nombres(u.herramientas, herramientas) || <span className="text-gris">Ninguna</span>
                )}
              </td>
              <td className="px-3 py-4 text-sm">
                {u.tipo === "externo" ? (
                  <span className="block text-gris">No aplica</span>
                ) : u.horarioVigente ? (
                  <span className="block">{u.horarioVigente.horarioNombre}</span>
                ) : (
                  <span className="block text-gris">Sin horario</span>
                )}
                {u.tipo === "interno" && u.horarioProximo && (
                  <span className="mt-0.5 block text-xs text-gris">
                    Desde {fechaCorta(u.horarioProximo.validFrom)}: {u.horarioProximo.horarioNombre}
                  </span>
                )}
              </td>
              <td className="px-3 py-4 text-sm"><Estado u={u} /></td>
              <td className="px-5 py-4 text-right">
                <Link
                  href={`/admin/usuarios/${u.id}`}
                  className="font-semibold text-bordo underline-offset-4 hover:underline"
                  aria-label={`Editar a ${u.nombre}`}
                >
                  Editar
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
