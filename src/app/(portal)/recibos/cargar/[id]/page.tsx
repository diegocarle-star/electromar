import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { modoDemo } from "@/lib/recibos";
import { exigirCargaRecibos, getEmpleados, getLote, type DetalleLote, type Empleado } from "@/lib/recibos-carga";
import { etiquetaPeriodo, etiquetaTipo, fechaCorta } from "@/lib/recibos/formato";
import { AvisoDemoCarga } from "@/components/recibos/aviso-demo-carga";
import { SubirRecibos } from "@/components/recibos/subir-recibos";
import { TablaRevision } from "@/components/recibos/tabla-revision";
import { FormPublicar } from "@/components/recibos/form-publicar";
import { AgregarRecibo } from "@/components/recibos/agregar-recibo";
import { BotonBorrarLote } from "@/components/recibos/boton-borrar-lote";

export const metadata: Metadata = { title: "Carga de recibos" };

function Paso({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`paso-${n}`} className="mt-10">
      <h3 id={`paso-${n}`} className="flex items-center gap-3 text-xl font-semibold text-oscuro">
        <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-oscuro text-base text-white">
          {n}
        </span>
        <span>
          <span className="sr-only">Paso {n}: </span>
          {titulo}
        </span>
      </h3>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function LotePage({ params }: { params: Promise<{ id: string }> }) {
  await exigirCargaRecibos();
  const { id } = await params;
  const loteId = Number(id);
  if (!Number.isInteger(loteId) || loteId <= 0) notFound();

  const [lote, empleados] = await Promise.all([getLote(loteId), getEmpleados()]);
  if (!lote) notFound();
  const titulo = `${etiquetaTipo(lote.tipo)} · ${etiquetaPeriodo(lote.periodo)}`;

  return (
    <>
      <Link href="/recibos/cargar" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a las cargas
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h2 className="titulo">{titulo}</h2>
        {lote.estado === "publicado" ? (
          <span className="rounded-chico bg-oscuro px-2 py-0.5 text-sm font-semibold text-white">Publicado</span>
        ) : (
          <span className="rounded-chico border border-linea bg-superficie px-2 py-0.5 text-sm font-semibold text-gris">Borrador</span>
        )}
      </div>
      {modoDemo() && <AvisoDemoCarga />}

      {lote.estado === "borrador" ? (
        <Borrador lote={lote} empleados={empleados} titulo={titulo} />
      ) : (
        <Publicado lote={lote} empleados={empleados} />
      )}
    </>
  );
}

function Borrador({ lote, empleados, titulo }: { lote: DetalleLote; empleados: Empleado[]; titulo: string }) {
  const nombreDe = new Map(empleados.map((e) => [e.id, e.nombre]));
  const asignados = lote.recibos.filter((r) => r.perfilId !== null);
  const sinAsignar = lote.recibos.length - asignados.length;

  return (
    <>
      <p className="bajada">
        Paso 1 listo: el período. Todavía nadie ve estos recibos: es un borrador hasta que lo publiques.
      </p>

      <Paso n={2} titulo="Subir los archivos">
        <SubirRecibos
          loteId={lote.id}
          demo={modoDemo()}
          empleados={empleados.filter((e) => e.activo)}
          ocupados={asignados.map((r) => r.perfilId as string)}
        />
      </Paso>

      <Paso n={3} titulo="Revisar a quién corresponde cada uno">
        {sinAsignar > 0 && (
          <p className="mb-3 font-semibold text-bordo">
            {sinAsignar === 1 ? "1 archivo queda" : `${sinAsignar} archivos quedan`} para revisar: elegí la persona o quitalo.
          </p>
        )}
        <TablaRevision recibos={lote.recibos} empleados={empleados} editable />
      </Paso>

      <Paso n={4} titulo="Publicar">
        <FormPublicar
          loteId={lote.id}
          titulo={titulo}
          sinAsignar={sinAsignar}
          lista={asignados
            .map((r) => ({ persona: nombreDe.get(r.perfilId as string) ?? "Usuario inactivo", archivo: r.nombreOriginal }))
            .sort((a, b) => a.persona.localeCompare(b.persona, "es"))}
        />
      </Paso>

      {lote.recibos.length === 0 && (
        <div className="mt-10">
          <BotonBorrarLote loteId={lote.id} />
        </div>
      )}
    </>
  );
}

function Publicado({ lote, empleados }: { lote: DetalleLote; empleados: Empleado[] }) {
  const nombreDe = new Map(empleados.map((e) => [e.id, e.nombre]));
  const asignados = lote.recibos.filter((r) => r.perfilId !== null);
  const abrieron = asignados
    .filter((r) => r.vistoEn !== null)
    .map((r) => ({ nombre: nombreDe.get(r.perfilId as string) ?? "Usuario inactivo", en: r.vistoEn }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const faltan = asignados
    .filter((r) => r.vistoEn === null)
    .map((r) => nombreDe.get(r.perfilId as string) ?? "Usuario inactivo")
    .sort((a, b) => a.localeCompare(b, "es"));
  const sinAsignar = lote.recibos.length - asignados.length;
  const conRecibo = new Set(asignados.map((r) => r.perfilId));
  const disponibles = empleados.filter((e) => e.activo && !conRecibo.has(e.id));

  return (
    <div className="pantalla-ancha">
      <p className="mt-2 text-gris">
        Publicado el {fechaCorta(lote.publicadoEn)}. Ya no se puede reasignar, quitar ni reemplazar ningún recibo.
      </p>

      <section aria-labelledby="seguimiento" className="mt-8">
        <h3 id="seguimiento" className="text-xl font-semibold text-oscuro">Seguimiento</h3>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { t: "Publicados", v: asignados.length },
            { t: "Lo abrieron", v: abrieron.length },
            { t: "Falta que lo abran", v: faltan.length },
          ].map((x) => (
            <div key={x.t} className="panel">
              <dt className="text-sm text-gris">{x.t}</dt>
              <dd className="mt-1 text-[1.75rem] leading-none font-semibold text-oscuro">{x.v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div className="panel">
            <h4 className="font-semibold text-tinta">Falta que lo abran</h4>
            {faltan.length === 0 ? (
              <p className="mt-2 text-ok font-semibold">Todos lo abrieron.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {faltan.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="panel">
            <h4 className="font-semibold text-tinta">Lo abrieron</h4>
            {abrieron.length === 0 ? (
              <p className="mt-2 text-gris">Nadie todavía.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {abrieron.map((x) => (
                  <li key={x.nombre}>
                    {x.nombre} <span className="text-sm text-gris">· {fechaCorta(x.en)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <p className="mt-3 text-sm text-gris">
          “Lo abrió” = abrió o descargó el PDF desde el portal al menos una vez. No hay aviso por mail: si alguien no lo
          abre, avisale por el canal de siempre.
        </p>
      </section>

      <section aria-labelledby="archivos" className="mt-10">
        <h3 id="archivos" className="text-xl font-semibold text-oscuro">Archivos</h3>
        {sinAsignar > 0 && (
          <p className="mt-2 text-gris">
            {sinAsignar === 1 ? "1 archivo quedó" : `${sinAsignar} archivos quedaron`} sin asignar: no los ve nadie.
          </p>
        )}
        <div className="mt-3">
          <TablaRevision recibos={lote.recibos} empleados={empleados} editable={false} />
        </div>
      </section>

      <section aria-labelledby="agregar" className="mt-10 panel">
        <h3 id="agregar" className="text-xl font-semibold text-oscuro">¿Te olvidaste de alguien?</h3>
        <p className="mt-1 mb-5 max-w-[65ch] text-gris">
          Podés agregar el recibo de una persona que todavía no tiene uno en esta carga. Se publica al momento y queda
          registrado quién lo agregó.
        </p>
        <AgregarRecibo loteId={lote.id} demo={modoDemo()} disponibles={disponibles} />
      </section>
    </div>
  );
}
