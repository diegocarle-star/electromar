import type { AfiliadoParaPedido, MedicacionHabitualPedido } from "@/lib/coberturas-pedidos";
import { fechaCorta } from "@/lib/coberturas/formato";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";

function Botones({ titulo, lineas, alUsar }: { titulo: string; lineas: MedicacionHabitualPedido[]; alUsar: (l: MedicacionHabitualPedido) => void }) {
  if (lineas.length === 0) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-gris">{titulo}</p>
      <div className="flex flex-wrap gap-2">
        {lineas.map((m) => (
          <button key={m.id} type="button" className="boton-sec chico" onClick={() => alUsar(m)}>
            + {m.descripcion}
            {m.cantidadMensual ? ` (${m.cantidadMensual})` : ""}
            {m.aplicaSur ? " · SUR" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}

// Las alertas del afiliado elegido (nunca bloquean) y su medicación, separando
// la que autorizó el médico de la que agregó el área.
export function AvisosYMedicacion({ afiliado, alUsarMedicacion }: { afiliado: AfiliadoParaPedido; alUsarMedicacion: (l: MedicacionHabitualPedido) => void }) {
  return (
    <>
      {afiliado.cronicidadEstado === "vencido" && <p className="aviso aviso-atencion">{TEXTOS_PEDIDOS.alertaCronicidadVencida}</p>}
      {afiliado.formularioPendiente && <p className="aviso aviso-atencion">{TEXTOS_PEDIDOS.alertaFormularioPendiente}</p>}
      {afiliado.alertaDispensaReciente && afiliado.ultimaDispensaFecha && (
        <p className="aviso aviso-atencion">{TEXTOS_PEDIDOS.alertaDispensaReciente(fechaCorta(afiliado.ultimaDispensaFecha))}</p>
      )}
      <Botones titulo={TEXTOS_PEDIDOS.medicacionAutorizadaTitulo} lineas={afiliado.medicacion.filter((m) => m.origen === "formulario")} alUsar={alUsarMedicacion} />
      <Botones titulo={TEXTOS_PEDIDOS.medicacionHabitualSugerida} lineas={afiliado.medicacion.filter((m) => m.origen === "area")} alUsar={alUsarMedicacion} />
    </>
  );
}
