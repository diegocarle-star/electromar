import Link from "next/link";
import { importacionAbierta } from "@/lib/coberturas/cierres";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { TEXTOS } from "@/lib/coberturas/textos";
import { getCierres } from "@/lib/coberturas-cierres";

const ENLACES = [
  { ruta: "/coberturas", texto: TEXTOS.padron },
  { ruta: "/coberturas/pedidos", texto: TEXTOS_PEDIDOS.titulo },
  { ruta: "/coberturas/vencimientos", texto: TEXTOS.vencimientos },
  { ruta: "/coberturas/vademecum", texto: TEXTOS.vademecum },
  { ruta: "/coberturas/importar", texto: TEXTOS.importar },
] as const;

// Las pantallas del módulo, una al lado de la otra. `actual` es la ruta de la
// pantalla en la que se está (se marca con aria-current). "Importar" se oculta cuando
// la importación del padrón está cerrada (salvo en esa misma pantalla, que explica por qué).
export async function Subnavegacion({ actual }: { actual: (typeof ENLACES)[number]["ruta"] }) {
  const esPedidos = actual === "/coberturas/pedidos";
  const padronAbierto = importacionAbierta((await getCierres()).padron);
  const enlaces = ENLACES.filter((e) => e.ruta !== "/coberturas/importar" || padronAbierto || actual === e.ruta);
  return (
    <nav aria-label={TEXTOS.navegacion} className="mb-6 flex flex-wrap items-center gap-2">
      {enlaces.map((e) => (
        <Link
          key={e.ruta}
          href={e.ruta}
          aria-current={e.ruta === actual ? "page" : undefined}
          className={`inline-flex min-h-10 items-center rounded-[var(--radius-chico)] px-3 text-sm font-semibold ${
            e.ruta === actual ? "bg-verde-suave text-verde-texto" : "text-tinta hover:bg-tinte-neutro"
          }`}
        >
          {e.texto}
        </Link>
      ))}
      <Link
        href={esPedidos ? "/coberturas/pedidos/nuevo" : "/coberturas/afiliados/nuevo"}
        className="boton ml-auto"
      >
        {esPedidos ? TEXTOS_PEDIDOS.nuevoPedido : TEXTOS.nuevoAfiliado}
      </Link>
    </nav>
  );
}
