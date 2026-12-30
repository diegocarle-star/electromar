"use client";

import Link from "next/link";
import { useId } from "react";
import { CamposMedicamento } from "@/components/coberturas/formularios/campos-medicamento";
import { SelectorArchivos } from "@/components/coberturas/formularios/selector-archivos";
import { useCargaFormulario } from "@/components/coberturas/formularios/use-carga-formulario";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import { LIMITES_FORMULARIO, MEDICAMENTO_VACIO, type FormularioMedicamento } from "@/lib/coberturas/formularios/validar";

const estaVacio = (m: FormularioMedicamento) => Object.entries(m).every(([campo, v]) => v === MEDICAMENTO_VACIO[campo as keyof FormularioMedicamento]);

// La carga del formulario de cronicidad: de 1 a 20 medicamentos con sus cinco
// datos y de 1 a 5 archivos. `inicial` viene del servidor (un rechazado que se
// corrige); `vigente` es la medicación para partir sin tipear de nuevo.
export function FormCargaFormulario({
  afiliadoId,
  perfilId,
  inicial,
  vigente,
}: {
  afiliadoId: number;
  perfilId: string;
  inicial: FormularioMedicamento[];
  vigente: FormularioMedicamento[];
}) {
  const idBase = useId();
  const c = useCargaFormulario(afiliadoId, perfilId, inicial);
  const sinTocar = c.items.every((i) => estaVacio(i.m));
  const mensajeBoton = c.fase === "subiendo" ? T.subiendo : c.fase === "enviando" ? T.enviando : T.enviar;
  return (
    <form onSubmit={c.enviar} className="space-y-6" noValidate>
      <section aria-labelledby={`${idBase}-meds`} className="panel space-y-4">
        <h3 id={`${idBase}-meds`} className="subtitulo">{T.medicamentosTitulo}</h3>
        {sinTocar && vigente.length > 0 && (
          <button type="button" className="boton-sec" onClick={() => c.reemplazar(vigente)} disabled={c.ocupado}>
            {T.partirDeVigente(vigente.length)}
          </button>
        )}
        {c.items.map((item, i) => (
          <CamposMedicamento
            key={item.k}
            idBase={`${idBase}-m${item.k}`}
            numero={i + 1}
            valor={item.m}
            errores={c.errores?.porMedicamento[i] ?? {}}
            puedeQuitar={c.items.length > 1}
            alCambiar={(cambio) => c.cambiar(item.k, cambio)}
            alQuitar={() => c.quitar(item.k)}
          />
        ))}
        <div aria-live="polite">{c.errores?.medicamentos && <p className="text-sm font-semibold text-error">{c.errores.medicamentos}</p>}</div>
        {c.items.length < LIMITES_FORMULARIO.medicamentosMax && (
          <button type="button" className="boton-sec" onClick={c.agregar} disabled={c.ocupado}>{T.agregarMedicamento}</button>
        )}
      </section>
      <section className="panel">
        <SelectorArchivos archivos={c.archivos} error={c.errores?.archivos ?? null} avisos={c.avisosArchivos} deshabilitado={c.ocupado} alAgregar={c.agregarArchivos} alQuitar={c.quitarArchivo} />
      </section>
      <div aria-live="polite" className="space-y-2">
        {c.errores?.hayErrores && <p role="alert" className="text-sm font-semibold text-error">{T.hayErrores}</p>}
        {c.errorGeneral && <p role="alert" className="text-sm font-semibold text-error">{c.errorGeneral}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton" disabled={c.ocupado}>{mensajeBoton}</button>
        <Link href={`/coberturas/afiliados/${afiliadoId}`} className="boton-sec">{T.cancelarCarga}</Link>
      </div>
    </form>
  );
}
