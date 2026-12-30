import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { obtenerPlanilla } from "@/lib/planilla/fuente";
import { sinDatosDeSalud } from "@/lib/planilla/parsear";
import { VistaFacturas } from "@/components/facturas/vista-facturas";

export const metadata: Metadata = { title: "Facturas recibidas" };

const SLUG = "facturas-portal";

export default async function FacturasPage({
  searchParams,
}: {
  searchParams: Promise<{ actualizar?: string }>;
}) {
  // ¿Puede usarla? Lo decide RLS: si no la tiene asignada (y no es admin), no la ve.
  const supabase = await createClient();
  const [{ data: herramienta }, usuario, { actualizar }] = await Promise.all([
    supabase.from("herramientas").select("id").eq("slug", SLUG).maybeSingle(),
    exigirUsuarioHabilitado(),
    searchParams,
  ]);

  if (!herramienta) {
    return (
      <div className="max-w-[60ch]">
        <h2 className="titulo">No tenés acceso a esta herramienta</h2>
        <p className="mt-3 text-gris">Si la necesitás, pedile a Sistemas que te la habilite.</p>
        <Link href="/" className="boton-sec mt-6">
          Volver al inicio
        </Link>
      </div>
    );
  }

  const planilla = await obtenerPlanilla({ forzar: actualizar === "1" });
  // Los datos de afiliados NO salen del servidor si el usuario no tiene permiso.
  const facturas = usuario.veDatosSalud ? planilla.facturas : planilla.facturas.map(sinDatosDeSalud);

  return (
    <div className="pantalla-ancha">
      <Link href="/" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver al inicio
      </Link>
      <h2 className="mt-4 titulo">Facturas recibidas</h2>
      <p className="bajada mb-6">
        Las facturas de prestadores y droguerías que llegan por mail, tal como quedan en la planilla. Filtrá, mirá los totales
        y exportá lo que necesites.
      </p>
      <VistaFacturas
        facturas={facturas}
        origen={planilla.origen}
        leidaEn={planilla.leidaEn}
        avisos={planilla.avisos}
        puedeVerSalud={usuario.veDatosSalud}
      />
    </div>
  );
}
