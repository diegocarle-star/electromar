import type { Metadata } from "next";
import { PantallaSerie } from "@/components/capacitaciones/pantalla-serie";

export const metadata: Metadata = { title: "Capacitaciones de Multisoft" };

export default function CapacitacionesMultisoftPage() {
  return <PantallaSerie serie="multisoft" />;
}
