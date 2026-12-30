import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getComunicadosAdmin, getCumpleanosAdmin, getEfemeridesAdmin } from "@/lib/novedades";
import { hoyAR } from "@/lib/novedades/fechas";
import { TEXTOS } from "@/lib/novedades/textos";
import { ListaCumpleanos, PESTANAS, Pestanas, TablaComunicados, TablaEfemerides, type Pestana } from "@/components/novedades/admin";
import { FormEfemeride } from "@/components/novedades/form-efemeride";

export const metadata: Metadata = { title: "Administrar novedades" };

const AVISOS: Record<string, string> = {
  borrado: "Borrador borrado.",
  "efemeride-creada": "Efeméride agregada.",
  "efemeride-guardada": "Cambios guardados.",
  "efemeride-borrada": "Efeméride borrada.",
};

export default async function AdminNovedadesPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string; ok?: string; error?: string; editar?: string }>;
}) {
  await exigirAdmin();
  const { ver, ok, error, editar } = await searchParams;
  const pestana: Pestana = PESTANAS.includes(ver as Pestana) ? (ver as Pestana) : "comunicados";
  const hoy = hoyAR();

  // Solo se lee lo de la pestaña que se mira.
  const [comunicados, efemerides, personas] = await Promise.all([
    pestana === "comunicados" ? getComunicadosAdmin() : [],
    pestana === "efemerides" ? getEfemeridesAdmin() : [],
    pestana === "cumpleanos" ? getCumpleanosAdmin() : [],
  ]);
  const enEdicion = editar ? efemerides.find((e) => e.id === Number(editar)) : undefined;

  return (
    <div className="pantalla-ancha">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{TEXTOS.adminTitulo}</h2>
          <p className="bajada">{TEXTOS.adminBajada}</p>
        </div>
        {pestana === "comunicados" && (
          <div className="flex flex-wrap gap-3">
            <Link href="/admin/novedades/comunicados/pendientes" className="boton-sec">
              {TEXTOS.pendientes}
            </Link>
            <Link href="/admin/novedades/comunicados/nuevo" className="boton">
              {TEXTOS.nuevoComunicado}
            </Link>
          </div>
        )}
      </div>

      {ok && AVISOS[ok] && (
        <p role="status" className="aviso aviso-ok mt-6">
          {AVISOS[ok]}
        </p>
      )}
      {error && (
        <p role="alert" className="aviso aviso-error mt-6">
          No se pudo hacer el cambio. Probá de nuevo.
        </p>
      )}

      <div className="mt-8">
        <Pestanas actual={pestana} />
      </div>

      <div className="mt-6">
        {pestana === "comunicados" && <TablaComunicados comunicados={comunicados} hoy={hoy} />}

        {pestana === "efemerides" && (
          <div className="space-y-8">
            <section aria-labelledby="titulo-form-efe" className="panel">
              <h3 id="titulo-form-efe" className="mb-4 text-lg font-semibold text-oscuro">
                {enEdicion ? "Editar efeméride" : "Agregar efeméride"}
              </h3>
              <FormEfemeride
                key={enEdicion?.id ?? "nueva"}
                id={enEdicion?.id}
                inicial={
                  enEdicion && {
                    dia: enEdicion.dia,
                    mes: enEdicion.mes,
                    titulo: enEdicion.titulo,
                    descripcion: enEdicion.descripcion ?? "",
                    enlace: enEdicion.enlace ?? "",
                    activa: enEdicion.activa,
                  }
                }
              />
            </section>
            <section aria-labelledby="titulo-lista-efe">
              <h3 id="titulo-lista-efe" className="mb-3 text-lg font-semibold text-oscuro">
                Todas, por fecha
              </h3>
              <TablaEfemerides efemerides={efemerides} />
            </section>
          </div>
        )}

        {pestana === "cumpleanos" && <ListaCumpleanos personas={personas} />}
      </div>
    </div>
  );
}
