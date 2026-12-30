import type { Metadata } from "next";
import { PantallaSerie } from "@/components/capacitaciones/pantalla-serie";

export const metadata: Metadata = { title: "Capacitaciones de Botmaker" };

export default function CapacitacionesBotmakerPage() {
  return <PantallaSerie serie="botmaker" />;
}
