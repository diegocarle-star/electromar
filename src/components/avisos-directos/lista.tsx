import Link from "next/link";
import { agruparAvisos } from "@/lib/avisos-directos/pantalla";
import { NOMBRE_TEMA, NOMBRE_TIPO, TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { AvisoResumen } from "@/lib/avisos-directos/tipos";
import { fechaHoraLargaAR } from "@/lib/tareas/tiempo";
import { ChipEstadoAviso } from "./estado-chip";
import { IconoTipo } from "./tipo-aviso";

export const idItemAviso = (id: number) => `avd-item-${id}`;

export function ListaAvisos({ avisos, abierto }: { avisos: readonly AvisoResumen[]; abierto: number | null }) {
  const { porAtender, enEspera, anteriores } = agruparAvisos(avisos);
  return (
    <>
      <Grupo titulo={T.porAtender} avisos={porAtender} abierto={abierto} />
      <Grupo titulo={T.enEspera} avisos={enEspera} abierto={abierto} />
      <Grupo titulo={T.anteriores} avisos={anteriores} abierto={abierto} />
    </>
  );
}

function Grupo({ titulo, avisos, abierto }: { titulo: string; avisos: readonly AvisoResumen[]; abierto: number | null }) {
  if (avisos.length === 0) return null;
  return (
    <section>
      <h4 className="avd-grupo">{titulo}</h4>
      <ul className="avd-lista">
        {avisos.map((a) => (
          <li key={a.id}>
            {/* scroll={false}: en la computadora el aviso ya está a la vista; en el celular sube Bandeja. */}
            <Link id={idItemAviso(a.id)} href={`/avisos-directos/${a.id}`} scroll={false} className="avd-item" data-pendiente={a.pendiente} aria-current={a.id === abierto ? "page" : undefined}>
              <IconoTipo tipo={a.tipo} />
              <span className="avd-item-titulo">
                <span className="sr-only">{NOMBRE_TIPO[a.tipo]}: </span>
                {a.titulo}
              </span>
              <span className="avd-item-datos">
                {a.soyRemitente ? T.a(a.destinatarioNombre) : T.de(a.remitenteNombre)} · {NOMBRE_TEMA[a.tema]} ·{" "}
                <span className="whitespace-nowrap">{fechaHoraLargaAR(a.creadoEn)}</span>
                {a.respuestas > 0 && ` · ${T.respuestas(a.respuestas)}`}
              </span>
              <ChipEstadoAviso estado={a.estado} pideDecision={a.pideDecision} vistoEn={a.vistoEn} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
