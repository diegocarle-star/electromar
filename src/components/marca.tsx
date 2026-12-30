import Image from "next/image";

// Logo oficial de Pensando Salud (lo pasó Diego el 19/11/2026). Los PNG de
// public/marca/ salen de ese archivo, recortados y con fondo transparente:
// no se redibujan, para que la marca quede igual a la original.
const PROPORCION_LOGO = 416 / 640; // alto / ancho de public/marca/logo.png

// La cruz sola. Va chica en el encabezado del celular y gigante (de adorno)
// en el login. Siempre es decorativa: el nombre lo dice el texto de al lado.
export function Isotipo({ tamano, className = "" }: { tamano: number; className?: string }) {
  return <Image src="/marca/isotipo.png" alt="" width={tamano} height={tamano} className={className} />;
}

// El logo completo: la cruz, "Pensando Salud" y "Medicina privada".
export function Logo({ ancho, className = "", prioridad = false }: { ancho: number; className?: string; prioridad?: boolean }) {
  return (
    <Image
      src="/marca/logo.png"
      alt="Pensando Salud"
      width={ancho}
      height={Math.round(ancho * PROPORCION_LOGO)}
      className={className}
      priority={prioridad}
    />
  );
}
