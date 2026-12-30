import { fechaCorta } from "@/lib/novedades/fechas";
import { estadoIngreso } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { DetallePersonaVacaciones, SaldoVacaciones } from "@/lib/vacaciones/tipos";
import { AvisoFaltaIngreso } from "./aviso-falta-ingreso";
import { FormAjuste, FormConvenio, FormDias, FormIngreso } from "./ficha-forms";
import { PedidosAdmin } from "./lista-pedidos";
import { ZonaResultado } from "./resultado";
import { DeDondeSale, TarjetasSaldo } from "./saldo";

function Resumen({ saldo, ajustes, hoy, propia }: { saldo: SaldoVacaciones; ajustes: DetallePersonaVacaciones["ajustes"]; hoy: string; propia: boolean }) {
  if (saldo.fechaIngreso === null) return <AvisoFaltaIngreso propio={propia} />;
  const futuro = estadoIngreso(saldo.fechaIngreso, saldo.anio) === "futuro";
  return (
    <>
      {futuro && <p className="aviso aviso-atencion">{T.periodoSinIngreso(saldo.anio, fechaCorta(saldo.fechaIngreso))}</p>}
      {(!futuro || saldo.disponible !== 0) && <TarjetasSaldo saldo={saldo} deOtro />}
      <DeDondeSale saldo={saldo} ajustes={ajustes} hoy={hoy} deOtro />
    </>
  );
}

// La ficha de una persona en un año. Lo propio se mira pero no se toca, y sobre
// quien ya no está activo solo se pueden cancelar sus pedidos.
export function Ficha({
  persona,
  anio,
  adminId,
  hoy,
}: {
  persona: DetallePersonaVacaciones;
  anio: number;
  adminId: string;
  hoy: string;
}) {
  const { saldo, perfilId } = persona;
  const propia = perfilId === adminId;
  return (
    <ZonaResultado>
      {propia && <p className="aviso aviso-atencion">{T.loResuelveOtro}</p>}
      {saldo ? <Resumen saldo={saldo} ajustes={persona.ajustes} hoy={hoy} propia={propia} /> : <p className="aviso aviso-atencion">{T.inactiva}</p>}
      {saldo && !propia && (
        <div key={anio} className="grid items-start gap-4 md:grid-cols-2">
          <FormIngreso perfilId={perfilId} fecha={saldo.fechaIngreso} hoy={hoy} />
          {saldo.fechaIngreso !== null && <FormConvenio perfilId={perfilId} convenio={saldo.convenio} />}
          {/* Solo cuando se usan (1 cada 20): si no, se guardaría un número que no se ve. */}
          {saldo.trabajados !== null && <FormDias perfilId={perfilId} anio={anio} dias={saldo.trabajados} aMano={saldo.trabajadosAMano} />}
          <FormAjuste perfilId={perfilId} anio={anio} />
        </div>
      )}
      <section aria-labelledby="vac-ficha-pedidos" className="space-y-3">
        <h3 id="vac-ficha-pedidos" className="subtitulo">
          {T.pedidosDelAnio(anio)}
        </h3>
        <PedidosAdmin pedidos={persona.pedidos} adminId={adminId} vacio={T.sinPedidos} />
      </section>
    </ZonaResultado>
  );
}
