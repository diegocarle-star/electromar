import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { buscar } from "@/lib/buscar";
import { agrupar, hrefDeResultado, normalizarConsulta, resaltar, type Resultado } from "@/lib/buscar/formato";
import { NOMBRE_TIPO, ORDEN_TIPOS, TEXTOS } from "@/lib/buscar/textos";
import { fechaCorta, hoyAR } from "@/lib/novedades/fechas";

export const metadata: Metadata = { title: TEXTOS.titulo };

// Buscador general (pedido de Baltazar, F3). Es un formulario GET común: anda
// sin JavaScript y la búsqueda queda en la dirección. La base decide qué ve
// cada uno (la función corre con la sesión de quien busca).
export default async function BuscarPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [usuario, { q: crudo }] = await Promise.all([exigirUsuarioHabilitado(), searchParams]);
  const escrito = typeof crudo === "string" ? crudo : "";
  const q = normalizarConsulta(escrito);

  let resultados: Resultado[] = [];
  let problema: string | null = null;
  if (escrito.trim() !== "" && !q) problema = TEXTOS.invalida;
  else if (q) {
    try {
      resultados = await buscar(q);
    } catch (e) {
      problema = e instanceof Error && e.message === "busqueda_invalida" ? TEXTOS.invalida : TEXTOS.error;
    }
  }
  const grupos = agrupar(resultados, ORDEN_TIPOS);

  return (
    <div className="max-w-3xl">
      <h2 className="titulo">{TEXTOS.titulo}</h2>
      <p className="bajada">{TEXTOS.bajada}</p>

      <form action="/buscar" method="get" role="search" className="mt-6 flex flex-wrap gap-3">
        <label htmlFor="buscar-pagina" className="sr-only">
          {TEXTOS.etiqueta}
        </label>
        <input
          id="buscar-pagina"
          name="q"
          type="search"
          className="campo min-w-0 flex-1"
          defaultValue={escrito}
          placeholder={TEXTOS.placeholder}
          maxLength={80}
          autoComplete="off"
        />
        <button type="submit" className="boton min-h-11">
          {TEXTOS.boton}
        </button>
      </form>

      <div className="mt-8" aria-live="polite">
        {problema ? (
          <p role="alert" className="aviso aviso-error">
            {problema}
          </p>
        ) : !q ? (
          <p className="text-gris">{TEXTOS.vacio}</p>
        ) : grupos.length === 0 ? (
          <p className="aviso">{TEXTOS.sinResultados(q)}</p>
        ) : (
          <div className="space-y-8">
            <p className="text-sm text-gris">
              {TEXTOS.resultados(resultados.length, q)}. {TEXTOS.tope}
            </p>
            {grupos.map((g) => (
              <section key={g.tipo} aria-labelledby={`buscar-${g.tipo}`}>
                <h3 id={`buscar-${g.tipo}`} className="subtitulo mb-3">
                  {NOMBRE_TIPO[g.tipo]}
                </h3>
                <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
                  {g.items.map((r) => (
                    <li key={`${r.tipo}-${r.id}`} className="border-b border-linea-suave last:border-b-0">
                      <EnlaceResultado r={r} esAdmin={usuario.esAdmin}>
                        <span className="block font-semibold text-tinta [overflow-wrap:anywhere]">
                          <Resaltado texto={r.titulo} q={q} />
                        </span>
                        {r.extracto && r.extracto !== r.titulo && (
                          <span className="mt-1 block text-sm text-gris [overflow-wrap:anywhere]">
                            <Resaltado texto={r.extracto} q={q} />
                          </span>
                        )}
                        {r.tipo !== "herramienta" && (
                          <span className="mt-1 block text-xs text-gris">{fechaCorta(hoyAR(new Date(r.fecha)))}</span>
                        )}
                      </EnlaceResultado>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Una herramienta se abre por /ir/<slug>, una ruta del servidor que redirige
// (por eso <a> y no <Link>, igual que en el inicio); si es un enlace externo,
// abre en otra pestaña y lo avisa. El resto son pantallas del portal.
function EnlaceResultado({ r, esAdmin, children }: { r: Resultado; esAdmin: boolean; children: ReactNode }) {
  const clase = "block px-5 py-4 hover:bg-superficie-2 sm:px-6";
  const href = hrefDeResultado(r, esAdmin);
  if (r.tipo !== "herramienta") {
    return (
      <Link href={href} className={clase}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={clase} {...(r.externa ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {children}
      {r.externa && <span className="sr-only"> (se abre en otra pestaña)</span>}
    </a>
  );
}

// Lo encontrado va en <mark>; el resto, texto común (React lo escapa).
function Resaltado({ texto, q }: { texto: string; q: string }) {
  return (
    <>
      {resaltar(texto, q).map((s, i) =>
        s.marca ? (
          <mark key={i} className="rounded-chico bg-rosa-suave px-0.5 text-bordo">
            {s.texto}
          </mark>
        ) : (
          <span key={i}>{s.texto}</span>
        ),
      )}
    </>
  );
}
