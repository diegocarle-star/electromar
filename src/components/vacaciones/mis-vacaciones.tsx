import { fechaCorta } from "@/lib/novedades/fechas";
import { avisoDeIngreso, faltaIngreso, periodoAMostrar } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { MisVacaciones, SaldoVacaciones } from "@/lib/vacaciones/tipos";
import { CancelarMiPedido } from "./acciones-pedido";
import { AvisoFaltaIngreso } from "./aviso-falta-ingreso";
import { FormPedido } from "./form-pedido";
import { ZonaResultado } from "./resultado";
import { DeDondeSale, TarjetasSaldo } from "./saldo";
import { TarjetaPedido } from "./tarjeta-pedido";

function Numeros({ datos, actual, mostrado, hoy }: { datos: MisVacaciones; actual: SaldoVacaciones; mostrado: SaldoVacaciones | undefined; hoy: string }) {
  if (actual.fechaIngreso === null) return <AvisoFaltaIngreso propio />;
  const ingreso = fechaCorta(actual.fechaIngreso);
  const aviso = avisoDeIngreso(actual, hoy);
  return (
    <>
      {aviso && (
        <p className="aviso aviso-atencion">
          {aviso === "periodo" ? T.periodoSinIngreso(actual.anio, ingreso) : T.ingresoFuturo(ingreso)}
        </p>
      )}
      {mostrado && (
        <>
          <TarjetasSaldo saldo={mostrado} />
          <DeDondeSale saldo={mostrado} ajustes={datos.ajustes} hoy={hoy} />
        </>
      )}
    </>
  );
}

// El formulario va siempre en el mismo lugar: si cargan la fecha de ingreso
// mientras alguien escribe, la pantalla se refresca sin borrarle nada.
function Saldo({ datos, hoy }: { datos: MisVacaciones; hoy: string }) {
  const actual = datos.saldos[0];
  if (!actual) return <p role="alert" className="aviso aviso-error">{T.errorCarga}</p>;
  const mostrado = periodoAMostrar(datos.saldos, hoy);
  return (
    <>
      <Numeros datos={datos} actual={actual} mostrado={mostrado} hoy={hoy} />
      {(mostrado || faltaIngreso(actual)) && <FormPedido hoy={hoy} saldos={datos.saldos} />}
    </>
  );
}

export function VistaMisVacaciones({ datos, hoy }: { datos: MisVacaciones; hoy: string }) {
  return (
    <ZonaResultado>
      <div>
        <h2 className="titulo">{T.tituloMias}</h2>
        <p className="bajada">{T.bajadaMias}</p>
      </div>
      <Saldo datos={datos} hoy={hoy} />
      <section aria-labelledby="vac-pedidos" className="space-y-3">
        <h3 id="vac-pedidos" className="subtitulo">
          {T.historialMio}
        </h3>
        {datos.pedidos.length === 0 ? (
          <p className="panel text-sm text-gris">{T.sinPedidosMios}</p>
        ) : (
          <ul className="space-y-3">
            {datos.pedidos.map((p) => (
              <li key={p.id}>
                <TarjetaPedido pedido={p}>
                  {p.estado === "pendiente" && <CancelarMiPedido id={p.id} />}
                </TarjetaPedido>
              </li>
            ))}
          </ul>
        )}
      </section>
    </ZonaResultado>
  );
}
