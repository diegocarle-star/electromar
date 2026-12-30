import Link from "next/link";
import type { ComunicadoAdmin, Efemeride, EstadoComunicado, FilaCumple as DatosFilaCumple } from "@/lib/novedades";
import { diaMesLargo, fechaCorta, hoyAR } from "@/lib/novedades/fechas";
import { NOMBRE_ESTADO_COMUNICADO, TEXTOS } from "@/lib/novedades/textos";
import { borrarEfemeride, cambiarEfemerideActiva } from "@/app/(portal)/admin/novedades/acciones";
import { FilaCumple } from "@/components/novedades/fila-cumple";
import { EtiquetaImportante } from "@/components/novedades/etiqueta-importante";

// Vistas del panel de administración de Novedades (solo dibujan; los datos
// los lee la página, que antes llama a exigirAdmin).

export const PESTANAS = ["comunicados", "efemerides", "cumpleanos"] as const;
export type Pestana = (typeof PESTANAS)[number];

const linkClase = "text-sm font-semibold text-bordo underline-offset-4 hover:underline";

export function EtiquetaComunicado({ estado }: { estado: EstadoComunicado }) {
  const clase =
    estado === "publicado"
      ? "bg-oscuro text-white"
      : estado === "borrador"
        ? "border border-linea bg-papel text-gris"
        : "border border-linea bg-superficie text-gris line-through decoration-gris/50";
  return (
    <span className={`inline-block rounded-chico px-2 py-0.5 text-sm font-semibold ${clase}`}>
      {NOMBRE_ESTADO_COMUNICADO[estado]}
    </span>
  );
}

export function Pestanas({ actual }: { actual: Pestana }) {
  return (
    <nav aria-label="Secciones de novedades" className="flex flex-wrap gap-2 border-b border-linea">
      {PESTANAS.map((p) => (
        <Link
          key={p}
          href={`/admin/novedades?ver=${p}`}
          aria-current={p === actual ? "page" : undefined}
          className={`-mb-px inline-flex min-h-11 items-center border-b-4 px-3 font-semibold ${
            p === actual ? "border-verde text-oscuro" : "border-transparent text-gris hover:text-oscuro"
          }`}
        >
          {TEXTOS.pestanas[p]}
        </Link>
      ))}
    </nav>
  );
}

const diaPublicado = (iso: string | null) => (iso ? fechaCorta(hoyAR(new Date(iso))) : "—");

export function TablaComunicados({ comunicados, hoy }: { comunicados: ComunicadoAdmin[]; hoy: string }) {
  if (comunicados.length === 0) {
    return (
      <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
        <h3 className="text-lg font-semibold text-oscuro">Todavía no hay comunicados</h3>
        <p className="mt-2 max-w-[60ch] text-gris">Creá el primero con “{TEXTOS.nuevoComunicado}”. Empieza como borrador: nadie lo ve hasta que lo publiques.</p>
      </div>
    );
  }
  return (
    <div className="tabla-contenedor">
      <table className="w-full min-w-[44rem] text-left">
        <thead>
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold sm:px-6">Comunicado</th>
            <th scope="col" className="px-3 py-3 font-semibold">Estado</th>
            <th scope="col" className="px-3 py-3 font-semibold">Publicado</th>
            <th scope="col" className="px-3 py-3 font-semibold">En “Hoy” hasta</th>
            <th scope="col" className="px-3 py-3 font-semibold">Lo leyeron</th>
            <th scope="col" className="px-5 py-3 sm:px-6"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {comunicados.map((c) => (
            <tr key={c.id}>
              <th scope="row" className="max-w-[22rem] px-5 py-4 font-semibold text-tinta [overflow-wrap:anywhere] sm:px-6">
                {c.titulo}
                {c.importante && <EtiquetaImportante className="mb-1 block w-fit" />}
                {c.pideConfirmacion && <span className="block text-sm font-normal text-gris">Pide confirmación</span>}
              </th>
              <td className="px-3 py-4"><EtiquetaComunicado estado={c.estado} /></td>
              <td className="px-3 py-4 whitespace-nowrap">{diaPublicado(c.publicadoEn)}</td>
              <td className="px-3 py-4 whitespace-nowrap">
                {c.estado === "publicado" && c.destacarHasta
                  ? c.destacarHasta >= hoy
                    ? fechaCorta(c.destacarHasta)
                    : "Ya no"
                  : "—"}
              </td>
              <td className="px-3 py-4 whitespace-nowrap">{c.estado === "borrador" ? "—" : TEXTOS.lecturas(c.leyeron, c.total)}</td>
              <td className="px-5 py-4 text-right sm:px-6">
                <Link href={`/admin/novedades/comunicados/${c.id}`} className="boton-sec">
                  {TEXTOS.abrir}
                  <span className="sr-only">: {c.titulo}</span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TablaEfemerides({ efemerides }: { efemerides: Efemeride[] }) {
  if (efemerides.length === 0) {
    return <p className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-8 text-gris">Todavía no hay efemérides cargadas.</p>;
  }
  return (
    <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
      {efemerides.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-linea px-5 py-3 last:border-b-0 sm:px-6">
          <div className="min-w-0">
            <p className="text-sm text-gris">
              {diaMesLargo(e.dia, e.mes)}
              {!e.activa && <span className="ml-2 rounded-chico border border-linea bg-papel px-1.5 text-xs font-semibold">Apagada</span>}
            </p>
            <p className={`font-semibold [overflow-wrap:anywhere] ${e.activa ? "text-tinta" : "text-gris"}`}>{e.titulo}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4">
            <Link href={`/admin/novedades?ver=efemerides&editar=${e.id}`} className={`inline-flex min-h-11 items-center ${linkClase}`}>
              Editar<span className="sr-only">: {e.titulo}</span>
            </Link>
            <form action={cambiarEfemerideActiva}>
              <input type="hidden" name="id" value={e.id} />
              <input type="hidden" name="activa" value={e.activa ? "0" : "1"} />
              <button type="submit" className={`min-h-11 cursor-pointer ${linkClase}`}>
                {e.activa ? "Apagar" : "Activar"}
                <span className="sr-only">: {e.titulo}</span>
              </button>
            </form>
            <details className="relative">
              <summary className={`inline-flex min-h-11 cursor-pointer list-none items-center ${linkClase} [&::-webkit-details-marker]:hidden`}>
                Borrar<span className="sr-only">: {e.titulo}</span>
              </summary>
              <form action={borrarEfemeride} className="mt-1 rounded-chico border border-linea bg-papel p-3 text-sm">
                <input type="hidden" name="id" value={e.id} />
                <p className="mb-2">¿Borrar “{e.titulo}”? No se puede deshacer.</p>
                <button type="submit" className="boton-sec min-h-11">Sí, borrar</button>
              </form>
            </details>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ListaCumpleanos({ personas }: { personas: DatosFilaCumple[] }) {
  return (
    <>
      <p className="aviso aviso-atencion mb-4 max-w-2xl text-sm">{TEXTOS.avisoCumples}</p>
      {personas.length === 0 ? (
        <p className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-8 text-gris">No hay usuarios activos.</p>
      ) : (
        <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
          {personas.map((p) => (
            <FilaCumple key={p.id} persona={p} />
          ))}
        </ul>
      )}
    </>
  );
}
