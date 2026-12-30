import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { leerCierres, SIN_CIERRES, type Cierres, type Importacion } from "@/lib/coberturas/cierres";

// Lecturas de cerrar los importadores, siempre con la sesión de quien mira: RLS deja
// pasar solo a quien tiene gestiona_coberturas. Si la base todavía no tiene la tabla,
// se muestra todo abierto (la base igual rechaza lo que corresponda) y se loguea solo el código.

export const getCierres = cache(async (): Promise<Cierres> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("cob_importacion_cierres").select("cual, cerrado_por_nombre, cerrado_en");
  if (error) {
    console.error("cob_importacion_cierres falló:", error.code ?? "sin código");
    return SIN_CIERRES;
  }
  return leerCierres(data);
});

// ¿Ya hay algo importado? Pedidos: alguno con importado = true. Padrón: algún afiliado
// (el padrón no marca de dónde vino cada uno).
export async function hayDatosImportados(cual: Importacion): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } =
    cual === "pedidos"
      ? await supabase.from("cob_pedidos").select("id").eq("importado", true).limit(1)
      : await supabase.from("cob_afiliados").select("id").limit(1);
  if (error) {
    console.error("hayDatosImportados falló:", error.code ?? "sin código");
    return false;
  }
  return (data ?? []).length > 0;
}
