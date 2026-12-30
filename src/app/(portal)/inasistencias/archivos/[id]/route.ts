import { type NextRequest } from "next/server";
import { entregarCertificado } from "@/lib/inasistencias/entregar-archivo";

// /inasistencias/archivos/<id>: el certificado de un aviso de inasistencia.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return entregarCertificado(request, (await params).id, "inasistencia_archivos");
}
