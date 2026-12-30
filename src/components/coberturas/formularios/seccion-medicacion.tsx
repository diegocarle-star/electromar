import { HistorialMedicacion } from "@/components/coberturas/formularios/historial-medicacion";
import { MedicacionAutorizada } from "@/components/coberturas/formularios/medicacion-autorizada";
import { Medicacion } from "@/components/coberturas/medicacion";
import type { LineaMedicacion } from "@/lib/coberturas";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import type { LineaAutorizada } from "@/lib/coberturas/formularios/ficha";
import type { LineaHistorialMedicacion } from "@/lib/coberturas/formularios-lectura";
import { TEXTOS } from "@/lib/coberturas/textos";

// La medicación del afiliado en tres partes: lo que autorizó el médico (sin
// editar), lo que cargó el área (editable) y lo anterior (desplegable).
export function SeccionMedicacion({
  afiliadoId,
  autorizadas,
  delArea,
  drogas,
  historial,
}: {
  afiliadoId: number;
  autorizadas: readonly LineaAutorizada<LineaMedicacion>[];
  delArea: LineaMedicacion[];
  drogas: { id: number; texto: string }[];
  historial: readonly LineaHistorialMedicacion[];
}) {
  return (
    <section aria-labelledby="cob-medicacion" className="panel space-y-5">
      <h3 id="cob-medicacion" className="subtitulo">
        {TEXTOS.fichaMedicacion}
      </h3>
      <MedicacionAutorizada lineas={autorizadas} />
      <div className="space-y-2">
        {autorizadas.length > 0 && (
          <>
            <h4 className="text-sm font-semibold">{T.medicacionDelArea}</h4>
            <p className="text-sm text-gris">{T.medicacionDelAreaAyuda}</p>
          </>
        )}
        <Medicacion afiliadoId={afiliadoId} lineas={delArea} drogas={drogas} />
      </div>
      <HistorialMedicacion lineas={historial} />
    </section>
  );
}
