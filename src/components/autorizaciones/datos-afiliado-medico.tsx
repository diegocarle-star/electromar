import { EtiquetaEstado } from "@/components/coberturas/etiqueta-estado";
import { fechaCorta, formatoDni } from "@/lib/coberturas/formato";
import { TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import type { DetalleFormulario } from "@/lib/coberturas/formularios/tipos";
import { NOMBRE_PROGRAMA } from "@/lib/coberturas/textos";

// El afiliado completo (el médico necesita el nombre para decidir) y su formulario anterior.
export function DatosAfiliadoMedico({ detalle }: { detalle: DetalleFormulario }) {
  const { afiliado, formulario_anterior: anterior } = detalle;
  return (
    <section aria-labelledby="aut-afiliado" className="panel space-y-4">
      <h3 id="aut-afiliado" className="subtitulo">
        {T.seccionAfiliado}
      </h3>
      <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-semibold text-gris">{T.campoNombre}</dt>
          <dd className="text-tinta [overflow-wrap:anywhere]">{afiliado.nombre}</dd>
        </div>
        <div>
          <dt className="font-semibold text-gris">{T.campoDni}</dt>
          <dd className="text-tinta">{formatoDni(afiliado.dni)}</dd>
        </div>
        {(afiliado.ente || afiliado.entidad) && (
          <div>
            <dt className="font-semibold text-gris">{T.campoEnte}</dt>
            <dd className="text-tinta [overflow-wrap:anywhere]">{afiliado.ente ?? T.sinEnte}</dd>
          </div>
        )}
        {afiliado.entidad && (
          <div>
            <dt className="font-semibold text-gris">{T.campoEntidad}</dt>
            <dd className="text-tinta [overflow-wrap:anywhere]">{afiliado.entidad}</dd>
          </div>
        )}
      </dl>
      <div className="text-sm">
        <h4 className="font-semibold text-gris">{T.campoProgramas}</h4>
        {afiliado.programas.length === 0 ? (
          <p className="text-gris">{T.sinProgramas}</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {afiliado.programas.map((p, i) => (
              <li key={`${p.programa}-${i}`} className="[overflow-wrap:anywhere]">
                <span className="font-semibold">{NOMBRE_PROGRAMA[p.programa] ?? p.programa}</span>
                {p.diagnostico && <span className="text-gris"> · {p.diagnostico}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="text-sm">
        <h4 className="font-semibold text-gris">{T.formularioAnterior}</h4>
        {anterior ? (
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <EtiquetaEstado estado={anterior.estado} />
            <span>{T.anteriorVigenteHasta(anterior.vence, anterior.estado === "vencido")}</span>
            <span className="text-gris">(desde el {fechaCorta(anterior.fecha)})</span>
          </p>
        ) : (
          <p className="text-gris">{T.sinFormularioAnterior}</p>
        )}
      </div>
    </section>
  );
}
