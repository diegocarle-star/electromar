import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getDatosAdmin } from "@/lib/admin";
import { hoyAR } from "@/lib/novedades/fechas";
import {
  getAreas as getAreasHorarios,
  getAsignaciones,
  getExcepciones,
  getFeriados,
  getHorarios,
  getPerfilesParaHorarios,
} from "@/lib/horarios";
import { TablaUsuarios } from "@/components/tabla-usuarios";
import { FormUsuario } from "@/components/form-usuario";
import { ListaAreas } from "@/components/lista-areas";
import { ListaExternos } from "@/components/lista-externos";
import { Desplegable } from "@/components/desplegable";
import { PantallaHorarios } from "@/components/horarios/pantalla-horarios";

export const metadata: Metadata = { title: "Usuarios" };

const AVISOS: Record<string, string> = {
  creado: "Usuario creado. Pasale el usuario y la contraseña provisoria a la persona.",
  creado_sin_horario: "Usuario creado, pero no se pudo asignar el horario. Podés asignarlo desde Editar.",
  creado_sin_asignables:
    "Usuario creado, pero no se pudo guardar a quiénes puede asignar tareas. Abrí su ficha y guardalo de nuevo.",
  creado_sin_horario_ni_asignables:
    "Usuario creado, pero no se pudo asignar el horario ni guardar a quiénes puede asignar tareas. Abrí su ficha y guardalos de nuevo.",
  creado_sin_externos:
    "Usuario creado, pero no se pudieron guardar las organizaciones externas asignadas. Abrí su ficha y guardalo de nuevo.",
  guardado: "Cambios guardados.",
};

async function leerDatosHorarios() {
  try {
    const [horarios, perfiles, areas, asignaciones, excepciones, feriados] = await Promise.all([
      getHorarios(),
      getPerfilesParaHorarios(),
      getAreasHorarios(),
      getAsignaciones(),
      getExcepciones(),
      getFeriados(),
    ]);
    return { horarios, perfiles, areas, asignaciones, excepciones, feriados };
  } catch {
    return null;
  }
}

export default async function UsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string }>;
}) {
  await exigirAdmin();
  const [
    {
      usuarios,
      areas,
      herramientas,
      horarios,
      herramientasConArea,
      cargaRecibosDisponible,
      habilitaVencidasDisponible,
      gestionaCoberturasDisponible,
      editaPrestadoresDisponible,
      autorizaFormulariosDisponible,
      asignaTareasDisponible,
      consultasExternosDisponible,
      recibeComunicadosDisponible,
      horariosDisponible,
      externos,
    },
    datosHorarios,
    { ok },
  ] = await Promise.all([getDatosAdmin(), leerDatosHorarios(), searchParams]);
  const hoy = hoyAR();
  const cuentasPorExterno: Record<number, number> = {};
  for (const u of usuarios) {
    if (u.tipo === "externo" && u.externoId != null) {
      cuentasPorExterno[u.externoId] = (cuentasPorExterno[u.externoId] ?? 0) + 1;
    }
  }

  return (
    <div className="pantalla-ancha">
      <h2 className="titulo">Usuarios</h2>
      <p className="bajada">
        Quién puede entrar al portal, a qué área pertenece, qué herramientas ve y qué horario tiene. Abajo, áreas y horarios.
      </p>

      {ok && AVISOS[ok] && (
        <p role="status" className="aviso aviso-ok mt-6">
          {AVISOS[ok]}
        </p>
      )}

      <div className="mt-8">
        <Desplegable
          titulo="Personas"
          resumen={usuarios.length === 1 ? "1 persona" : `${usuarios.length} personas`}
        >
          <TablaUsuarios usuarios={usuarios} areas={areas} herramientas={herramientas} />
        </Desplegable>
      </div>

      <div className="mt-12">
        <ListaAreas
          areas={areas}
          areasDePersonas={usuarios.filter((u) => u.tipo === "interno").map((u) => u.areas)}
          herramientasConArea={herramientasConArea}
        />
      </div>

      {consultasExternosDisponible && (
        <div className="mt-12">
          <ListaExternos externos={externos} cuentasPorExterno={cuentasPorExterno} />
        </div>
      )}

      {horariosDisponible && datosHorarios && (
        <div className="mt-12">
          <Desplegable
            titulo="Horarios"
            resumen={datosHorarios.horarios.length === 1 ? "1 horario" : `${datosHorarios.horarios.length} horarios`}
          >
            <div className="p-5 sm:p-6">
              <PantallaHorarios
                horarios={datosHorarios.horarios}
                perfiles={datosHorarios.perfiles}
                areas={datosHorarios.areas}
                asignaciones={datosHorarios.asignaciones}
                excepciones={datosHorarios.excepciones}
                feriados={datosHorarios.feriados}
                hoy={hoy}
                embebida
              />
            </div>
          </Desplegable>
        </div>
      )}

      <section className="mt-12 panel" aria-labelledby="nuevo">
        <h3 id="nuevo" className="text-xl font-semibold text-oscuro">
          Agregar un usuario
        </h3>
        <p className="mt-1 mb-5 text-gris">
          ¿Son varias personas? Usá el{" "}
          <Link href="/admin/usuarios/lote" className="font-semibold text-bordo underline underline-offset-4">
            alta en lote
          </Link>
          : pegás la lista y el portal inventa las contraseñas provisorias.
        </p>
        <FormUsuario
          areas={areas}
          herramientas={herramientas}
          horarios={horarios}
          horariosDisponible={horariosDisponible}
          hoy={hoy}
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
    </div>
  );
}
