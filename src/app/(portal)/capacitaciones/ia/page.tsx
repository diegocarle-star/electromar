import type { Metadata } from "next";
import { PantallaSerie } from "@/components/capacitaciones/pantalla-serie";

export const metadata: Metadata = { title: "Capacitaciones de IA" };

export default function CapacitacionesIaPage() {
  return <PantallaSerie serie="ia" />;
}
