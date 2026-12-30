// `/mi-jornada`: lo de hoy (estado, avance, últimos 7 días), el histórico 30/90
// días, el horario vigente (con historial y excepciones plegables) y el día a
// día. SOLO datos propios; sin PII extra. Voseo. Componente de presentación
// (sin acceso a la base); cada bloque vive en su archivo `jornada-*.tsx`.

import type { FilaDiariaVista } from "@/lib/presencia/materializar";
import type { ResumenPeriodo } from "@/lib/presencia/resumen-periodo";
import { TEXTOS_MI_JORNADA as T } from "@/lib/presencia/textos";
import type { EstadoVivo, HorarioDelDia } from "@/lib/presencia/tipos";
import { JornadaDiaADia } from "./jornada-dia-a-dia";
import { JornadaHistorico } from "./jornada-historico";
import { JornadaHoy } from "./jornada-hoy";
import { JornadaHorario } from "./jornada-horario";
import type { AsignacionJornada, ExcepcionJornada, HorarioVigenteJornada } from "./jornada-tipos";

export type {
  AsignacionJornada,
  DiaSemanaJornada,
  ExcepcionJornada,
  HorarioVigenteJornada,
  TipoExcepcionJornada,
} from "./jornada-tipos";

export function ResumenJornada({
  nombre,
  estadoVivo,
  conSesion,
  horarioHoy,
  horarioVigente,
  asignacionVigente,
  asignaciones,
  excepciones,
  diaHoy,
  filasRecientes,
  historico30,
  historico90,
  hoy,
}: {
  nombre: string;
  estadoVivo: EstadoVivo;
  conSesion: boolean;
  horarioHoy: HorarioDelDia | null;
  horarioVigente: HorarioVigenteJornada | null;
  asignacionVigente: AsignacionJornada | null;
  asignaciones: AsignacionJornada[];
  excepciones: ExcepcionJornada[];
  diaHoy: FilaDiariaVista | null;
  filasRecientes: FilaDiariaVista[]; // últimos 30 días, ordenadas por fecha asc
  historico30: ResumenPeriodo;
  historico90: ResumenPeriodo;
  hoy: string;
}) {
  return (
    <div>
      <h2 className="titulo">{T.titulo}</h2>
      <p className="bajada">
        {nombre} · {T.bajada}
      </p>

      <div className="mt-4 grid gap-4">
        <JornadaHoy estadoVivo={estadoVivo} conSesion={conSesion} horarioHoy={horarioHoy} diaHoy={diaHoy} filasRecientes={filasRecientes} hoy={hoy} />
        <JornadaHistorico historico30={historico30} historico90={historico90} />
        <JornadaHorario horarioVigente={horarioVigente} asignacionVigente={asignacionVigente} asignaciones={asignaciones} excepciones={excepciones} />
        <JornadaDiaADia filasRecientes={filasRecientes} />
      </div>
    </div>
  );
}
