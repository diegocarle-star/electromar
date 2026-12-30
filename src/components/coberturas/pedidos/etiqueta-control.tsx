import type { ControlItem } from "@/lib/coberturas/control-droga";
import {
  detalleControl,
  NOMBRE_ESTADO_CONTROL,
  SIGNO_ESTADO_CONTROL,
  TEXTOS_CONTROL,
  TONO_ESTADO_CONTROL,
  type TonoControl,
} from "@/lib/coberturas/control-droga-textos";
import {
  detalleCobertura,
  nombreCobertura,
  SIGNO_ESTADO_COBERTURA,
  textoPedidoEnCurso,
  TONO_ESTADO_COBERTURA,
  type CoberturaItem,
  type TonoCobertura,
} from "@/lib/coberturas/dosis";

const ESTILOS: Record<TonoControl | TonoCobertura, string> = {
  ok: "border-borde-ok bg-tinte-ok text-ok",
  aviso: "border-borde-atencion bg-rosa-suave text-bordo",
  atencion: "border-borde-error bg-tinte-rojo text-error",
};

// El estado de cobertura y dosis (días que cubre, stock previo, exceso mensual o pedido en curso).
export function EtiquetaCobertura({
  cobertura,
  atenuada = false,
  guardado = false,
  otraPresentacion = false,
}: {
  cobertura: CoberturaItem;
  atenuada?: boolean;
  guardado?: boolean;
  otraPresentacion?: boolean;
}) {
  const texto = detalleCobertura(cobertura, { guardado, otraPresentacion });
  return (
    <div className={`space-y-1 transition-opacity duration-150 ${atenuada ? "opacity-55" : ""}`}>
      <span
        className={`inline-flex min-h-[22px] items-center gap-1 rounded-[11px] border px-2 text-xs font-semibold ${ESTILOS[TONO_ESTADO_COBERTURA[cobertura.estado]]}`}
      >
        <span aria-hidden="true">{SIGNO_ESTADO_COBERTURA[cobertura.estado]}</span>
        {nombreCobertura(cobertura)}
      </span>
      <p className="text-xs text-gris [overflow-wrap:anywhere]">{texto}</p>
    </div>
  );
}

// El estado de la droga con palabras y un signo (nunca solo con color) y, abajo, la explicación.
// Si atenuada es true, mantiene la última etiqueta visible mientras llega la respuesta nueva (sin parpadeo).
export function EtiquetaControl({
  control,
  conDetalle = true,
  atenuada = false,
  conCobertura = true,
  guardado = false,
}: {
  control: ControlItem;
  conDetalle?: boolean;
  atenuada?: boolean;
  conCobertura?: boolean;
  guardado?: boolean;
}) {
  if (control.estado === null) return null;
  const detalle = conDetalle ? detalleControl(control) : null;
  const cobertura = conCobertura ? control.cobertura : null;
  // El pedido en curso se dice una sola vez: si la cobertura ya lo muestra, no se repite acá.
  const enCurso = control.enCurso && !cobertura?.enCurso ? control.enCurso : null;
  return (
    <div className={`space-y-2 transition-opacity duration-150 ${atenuada ? "opacity-55" : ""}`}>
      <div className="space-y-1">
        <span className={`inline-flex min-h-[22px] items-center gap-1 rounded-[11px] border px-2 text-xs font-semibold ${ESTILOS[TONO_ESTADO_CONTROL[control.estado]]}`}>
          <span aria-hidden="true">{SIGNO_ESTADO_CONTROL[control.estado]}</span>
          {NOMBRE_ESTADO_CONTROL[control.estado]}
        </span>
        {detalle && <p className="text-xs text-gris [overflow-wrap:anywhere]">{detalle}</p>}
        {enCurso && <p className="text-xs text-gris [overflow-wrap:anywhere]">{textoPedidoEnCurso(enCurso)}</p>}
      </div>
      {cobertura && <EtiquetaCobertura cobertura={cobertura} guardado={guardado} otraPresentacion={control.estado === "otra_presentacion"} />}
    </div>
  );
}

// "Hoy está autorizada": aparte, sin tocar lo que quedó guardado.
export function AvisoAutorizadaHoy() {
  return (
    <p className="inline-flex items-center gap-1 text-xs font-semibold text-ok">
      <span aria-hidden="true">✓</span>
      {TEXTOS_CONTROL.hoyAutorizada}
    </p>
  );
}
