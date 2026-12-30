import { type NextRequest } from "next/server";
import { entregarCertificado } from "@/lib/inasistencias/entregar-archivo";

// /inasistencias/archivos/permiso/<id>: el comprobante de un permiso por horas.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return entregarCertificado(request, (await params).id, "permiso_horas_archivos");
}
