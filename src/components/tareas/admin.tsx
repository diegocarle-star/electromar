import Link from "next/link";
import type { Persona, TareaConPersona } from "@/lib/tareas";
import { ladoDeTarea, tieneMensajeNuevo } from "@/lib/tareas/mensajes";
import { registroPorPersona, registroVacio, situacion } from "@/lib/tareas/registro";
import {
  EMPRESAS,
  FILTROS_ESTADO,
  NOMBRE_EMPRESA,
  NOMBRE_FILTRO,
  nombreEmpresa,
  SIN_EMPRESA,
  TEXTOS,
  type FiltroEmpresa,
  type FiltroEstado,
} from "@/lib/tareas/textos";
import { fechaHoraAR, formatoDuracion } from "@/lib/tareas/tiempo";
import { AccesoChat } from "@/components/tareas/acceso-chat";
import { EtiquetasTarea, textoRetraso, tinteFila } from "@/components/tareas/etiquetas";

// Vistas del panel de Tareas de los admins (solo dibujan; los datos los lee
// la página, que antes llama a exigirAdmin).

// Filtros por URL (?persona=…&estado=…). Es un formulario GET común: anda
// sin JavaScript y el filtro queda en la dirección (se puede compartir).
export function Filtros({
  personas,
  persona,
  estado,
  empresa,
}: {
  personas: Persona[];
  persona?: string;
  estado?: FiltroEstado;
  empresa?: FiltroEmpresa;
}) {
  return (
    <form method="get" action="/admin/tareas" className="flex flex-wrap items-end gap-3" aria-label="Filtrar tareas">
      <div>
        <label htmlFor="filtro-persona" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.filtroPersona}
        </label>
        <select id="filtro-persona" name="persona" className="campo w-56" defaultValue={persona ?? ""}>
          <option value="">{TEXTOS.todas}</option>
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.activo ? "" : " (inactiva)"}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="filtro-estado" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.filtroEstado}
        </label>
        <select id="filtro-estado" name="estado" className="campo w-44" defaultValue={estado ?? ""}>
          <option value="">{TEXTOS.todas}</option>
          {FILTROS_ESTADO.map((f) => (
            <option key={f} value={f}>
              {NOMBRE_FILTRO[f]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="filtro-empresa" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.filtroEmpresa}
        </label>
        <select id="filtro-empresa" name="empresa" className="campo w-48" defaultValue={empresa ?? ""}>
          <option value="">{TEXTOS.todas}</option>
          {EMPRESAS.map((e) => (
            <option key={e} value={e}>
              {NOMBRE_EMPRESA[e]}
            </option>
          ))}
          <option value="sin">{SIN_EMPRESA}</option>
        </select>
      </div>
      <button type="submit" className="boton-sec min-h-11">
        {TEXTOS.filtrar}
      </button>
      {(persona || estado || empresa) && (
        <Link href="/admin/tareas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          {TEXTOS.limpiarFiltros}
        </Link>
      )}
    </form>
  );
}

export function TablaTareas({
  tareas,
  ahora,
  conFiltros,
  yoId,
  rutaBase = "/admin/tareas",
  comoAsignador = false,
  vacioTexto = TEXTOS.vacioAdmin,
}: {
  tareas: TareaConPersona[];
  ahora: Date;
  conFiltros: boolean;
  yoId: string; // para saber de qué lado mira cada tarea (en las propias, como asignado)
  rutaBase?: string; // adónde llevan "Ver" y "Abrir chat" (el panel de admins o "Tareas que asigné")
  comoAsignador?: boolean; // quien asigna sin ser admin: el punto de mensaje nuevo usa su propia marca
  vacioTexto?: string;
}) {
  if (tareas.length === 0) {
    return (
      <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
        <p className="text-gris">{conFiltros ? TEXTOS.sinResultados : vacioTexto}</p>
      </div>
    );
  }
  return (
    <div className="tabla-contenedor">
      <table className="w-full min-w-[52rem] text-left">
        <thead>
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold sm:px-6">{TEXTOS.columnaTarea}</th>
            <th scope="col" className="px-3 py-3 font-semibold">{TEXTOS.columnaPersona}</th>
            <th scope="col" className="px-3 py-3 font-semibold">{TEXTOS.columnaEmpresa}</th>
            <th scope="col" className="px-3 py-3 font-semibold">{TEXTOS.columnaEstado}</th>
            <th scope="col" className="px-3 py-3 font-semibold">{TEXTOS.columnaVence}</th>
            <th scope="col" className="px-5 py-3 sm:px-6"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {tareas.map((t) => {
            const retraso = textoRetraso(t);
            return (
              <tr key={t.id} className={tinteFila(situacion(t, ahora))}>
                <th scope="row" className="max-w-[22rem] px-5 py-4 font-semibold text-tinta [overflow-wrap:anywhere] sm:px-6">
                  {t.titulo}
                  {t.estado === "bloqueada" && t.motivoBloqueo && (
                    <span className="block text-sm font-normal text-gris">
                      {TEXTOS.motivoBloqueo}: {t.motivoBloqueo}
                    </span>
                  )}
                </th>
                <td className="px-3 py-4">{t.asignadoNombre}</td>
                <td className={`px-3 py-4 ${t.empresa ? "" : "text-gris"}`}>{nombreEmpresa(t.empresa)}</td>
                <td className="px-3 py-4">
                  <EtiquetasTarea tarea={t} ahora={ahora} />
                  {retraso && <span className="mt-1 block text-sm text-gris">{retraso}</span>}
                </td>
                <td className="px-3 py-4 whitespace-nowrap">{fechaHoraAR(t.venceEn)}</td>
                <td className="px-5 py-4 text-right sm:px-6">
                  <div className="flex flex-col items-end gap-1.5">
                    <Link href={`${rutaBase}/${t.id}`} className="boton-sec">
                      {TEXTOS.ver}
                      <span className="sr-only">: {t.titulo}</span>
                    </Link>
                    <AccesoChat
                      tareaId={t.id}
                      titulo={t.titulo}
                      ruta={rutaBase}
                      nuevo={tieneMensajeNuevo(t, comoAsignador ? "asignador" : (ladoDeTarea(t, { id: yoId, esAdmin: true }) ?? "admin"))}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Registro por persona: una tarjeta por cada persona que tiene (o tuvo) tareas,
// más las activas que todavía no tienen ninguna.
export function Registro({
  tareas,
  personas,
  ahora,
  habilitaciones,
}: {
  tareas: TareaConPersona[];
  personas: Persona[];
  ahora: Date;
  habilitaciones: Map<number, number>; // id de tarea → veces que se habilitó
}) {
  const registro = registroPorPersona(tareas, ahora, habilitaciones);
  const lista = personas.filter((p) => p.activo || registro.has(p.id));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {lista.map((p) => {
        const r = registro.get(p.id) ?? registroVacio();
        const titulo = `registro-${p.id}`;
        return (
          <section key={p.id} className="panel" aria-labelledby={titulo}>
            <h3 id={titulo} className="subtitulo">
              {p.nombre}
              {!p.activo && <span className="ml-2 text-sm font-normal text-gris">(inactiva)</span>}
            </h3>
            {r.asignadas + r.anuladas === 0 ? (
              <p className="mt-3 text-sm text-gris">{TEXTOS.sinTareasPersona}</p>
            ) : (
              <>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <Numero titulo={TEXTOS.asignadas} valor={r.asignadas} />
                  <Numero titulo={TEXTOS.completadasATiempo} valor={r.aTiempo} />
                  <Numero titulo={TEXTOS.completadasTarde} valor={r.tarde.length} />
                  <Numero titulo={TEXTOS.vencidasAbiertas} valor={r.vencidas.length} alerta={r.vencidas.length > 0} />
                  <Numero titulo={TEXTOS.enEspera} valor={r.enEspera} />
                  <Numero titulo={TEXTOS.anuladas} valor={r.anuladas} />
                  <Numero titulo={TEXTOS.habilitaciones} valor={r.habilitaciones} />
                </dl>
                <Items titulo={TEXTOS.vencidasAbiertas} items={r.vencidas} texto={(m) => `hace ${formatoDuracion(m)}`} />
                <Items titulo={TEXTOS.completadasTarde} items={r.tarde} texto={(m) => `${formatoDuracion(m)} de retraso`} />
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Numero({ titulo, valor, alerta = false }: { titulo: string; valor: number; alerta?: boolean }) {
  return (
    <div className={`rounded-medio border px-3 py-2 ${alerta ? "border-borde-error bg-tinte-rojo" : "border-linea-suave bg-superficie-2"}`}>
      <dt className={alerta ? "text-error" : "text-gris"}>{titulo}</dt>
      <dd className={`text-xl font-semibold ${alerta ? "text-error" : "text-oscuro"}`}>{valor}</dd>
    </div>
  );
}

function Items({
  titulo,
  items,
  texto,
}: {
  titulo: string;
  items: { id: number; titulo: string; milis: number }[];
  texto: (milis: number) => string;
}) {
  if (items.length === 0) return null;
  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold text-oscuro">{titulo}</h4>
      <ul className="mt-1 space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap justify-between gap-x-4">
            <Link href={`/admin/tareas/${i.id}`} className="text-bordo underline-offset-4 hover:underline [overflow-wrap:anywhere]">
              {i.titulo}
            </Link>
            <span className="text-gris">{texto(i.milis)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
