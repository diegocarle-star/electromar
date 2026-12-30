import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormCargaFormulario } from "@/components/coberturas/formularios/form-carga-formulario";
import { exigirCoberturas } from "@/lib/auth";
import { getFicha, type Ficha } from "@/lib/coberturas";
import { estadoCronicidad } from "@/lib/coberturas/cronicidad";
import { nombreVisible } from "@/lib/coberturas/formato";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import {
  accionCarga,
  precargarDesdeMedicamentos,
  precargarDesdeVigente,
  separarMedicacion,
  solicitudPendiente,
  type SolicitudFicha,
} from "@/lib/coberturas/formularios/ficha";
import { getSolicitudesAfiliado } from "@/lib/coberturas/formularios-lectura";
import { formularioVigente } from "@/lib/coberturas/padron";
import { TEXTOS } from "@/lib/coberturas/textos";
import { hoyAR } from "@/lib/novedades/fechas";

// Sin el nombre del afiliado ni datos de salud en el título de la pestaña.
export const metadata: Metadata = { title: T.tituloCarga };

const ID = /^[1-9]\d{0,15}$/;

export default async function CargarFormularioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ corregir?: string }>;
}) {
  const usuario = await exigirCoberturas();
  const [{ id: texto }, { corregir }] = await Promise.all([params, searchParams]);
  if (!ID.test(texto)) notFound();

  let ficha: Ficha | null = null;
  let solicitudes: SolicitudFicha[] = [];
  try {
    [ficha, solicitudes] = await Promise.all([getFicha(Number(texto)), getSolicitudesAfiliado(Number(texto))]);
  } catch (e) {
    console.error("cargar formulario:", e instanceof Error ? e.message : "error");
    return (
      <p role="alert" className="aviso aviso-error max-w-3xl">
        {TEXTOS.errorCarga}
      </p>
    );
  }
  if (!ficha) notFound();

  const fecha = formularioVigente(ficha.formularios)?.fecha ?? null;
  const estado = estadoCronicidad(fecha, hoyAR(), ficha.formularioSinFecha);
  const accion = accionCarga({ activo: ficha.activo, hayPendiente: solicitudPendiente(solicitudes) !== null, estado });

  // Corregir: solo un rechazado de ESTE afiliado (el id de la dirección no se cree).
  const aCorregir = corregir && ID.test(corregir) ? solicitudes.find((s) => s.id === Number(corregir) && s.estado === "rechazado") : undefined;
  const { autorizadas, delArea } = separarMedicacion(ficha.medicacion, solicitudes);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href={`/coberturas/afiliados/${ficha.id}`} className="text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          ← {T.volverALaFicha}
        </Link>
        <h2 className="titulo mt-3">{accion.etiqueta}</h2>
        <p className="mt-1 font-semibold [overflow-wrap:anywhere]">{nombreVisible(ficha)}</p>
        <p className="aviso aviso-atencion mt-3">{TEXTOS.privacidad}</p>
        {aCorregir?.motivoRechazo && <p className="aviso mt-3 [overflow-wrap:anywhere]">{T.ultimoRechazado(aCorregir.motivoRechazo)}</p>}
        {!aCorregir && <p className="bajada mt-3">{T.introCarga}</p>}
      </div>
      {accion.puede ? (
        <FormCargaFormulario
          afiliadoId={ficha.id}
          perfilId={usuario.id}
          inicial={aCorregir ? precargarDesdeMedicamentos(aCorregir.medicamentos) : []}
          vigente={precargarDesdeVigente(autorizadas, delArea)}
        />
      ) : (
        <p role="alert" className="aviso aviso-atencion">
          {accion.motivoBloqueo}
        </p>
      )}
    </div>
  );
}
