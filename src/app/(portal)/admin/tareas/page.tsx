import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getTareasAdmin, type Persona, type TareaConPersona } from "@/lib/tareas";
import { FILTROS_EMPRESA, FILTROS_ESTADO, TEXTOS, type FiltroEmpresa, type FiltroEstado } from "@/lib/tareas/textos";
import { Filtros, TablaTareas } from "@/components/tareas/admin";

export const metadata: Metadata = { title: TEXTOS.nombreAdmin };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TareasAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ persona?: string; estado?: string; empresa?: string; ok?: string; n?: string }>;
}) {
  const usuario = await exigirAdmin();
  const params = await searchParams;
  // Solo se usan filtros con forma válida; cualquier otra cosa se ignora.
  const persona = params.persona && UUID.test(params.persona) ? params.persona : undefined;
  const estado = FILTROS_ESTADO.includes(params.estado as FiltroEstado) ? (params.estado as FiltroEstado) : undefined;
  const empresa = FILTROS_EMPRESA.includes(params.empresa as FiltroEmpresa) ? (params.empresa as FiltroEmpresa) : undefined;
  const creadas = params.ok === "creadas" ? Number(params.n) : 0;
  const ahora = new Date();

  let tareas: TareaConPersona[] = [];
  let personas: Persona[] = [];
  let fallo = false;
  try {
    ({ tareas, personas } = await getTareasAdmin({ persona, estado, empresa }, ahora));
  } catch {
    fallo = true;
  }

  return (
    <div className="pantalla-ancha">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{TEXTOS.nombreAdmin}</h2>
          <p className="bajada">{TEXTOS.bajadaAdmin}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/tareas/registro" className="boton-sec min-h-11">
            {TEXTOS.registro}
          </Link>
          <Link href="/admin/tareas/nueva" className="boton min-h-11">
            {TEXTOS.nuevaTarea}
          </Link>
        </div>
      </div>

      {Number.isSafeInteger(creadas) && creadas > 0 && (
        <p role="status" className="aviso aviso-ok mt-6">
          {TEXTOS.creadas(creadas)}
        </p>
      )}

      <div className="mt-8">
        <Filtros personas={personas} persona={persona} estado={estado} empresa={empresa} />
      </div>

      <div className="mt-6">
        {fallo ? (
          <p role="alert" className="aviso aviso-error">
            No se pudieron cargar las tareas. Probá de nuevo en un rato.
          </p>
        ) : (
          <TablaTareas tareas={tareas} ahora={ahora} conFiltros={Boolean(persona || estado || empresa)} yoId={usuario.id} />
        )}
      </div>
    </div>
  );
}
