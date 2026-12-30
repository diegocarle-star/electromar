import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUsuarioActual, puedeAutorizarFormularios, puedeGestionarCoberturas } from "@/lib/auth";
import { contarVencimientosCoberturas } from "@/lib/coberturas";
import { contarPendientesFormularios } from "@/lib/coberturas/autorizaciones-lectura";
import { agruparPorArea, getHerramientas } from "@/lib/herramientas";
import { conHerramientasInternas } from "@/lib/herramientas-internas";
import { saludo } from "@/lib/saludo";
import { TEXTOS as CONSULTAS } from "@/lib/consultas/textos";
import { Icono } from "@/components/marco/icono";
import { TarjetaHerramienta, type TonoChip } from "@/components/inicio/tarjeta-herramienta";
import { RecuadroHoy, RecuadroHoyCargando } from "@/components/novedades/recuadro-hoy";
import { FranjaInstalar } from "@/components/instalar/franja-instalar";
import { FranjaPush } from "@/components/push/franja-push";
import { FranjaCronicidad } from "@/components/coberturas/franja-cronicidad";
import { VideoBienvenida } from "@/components/inicio/video-bienvenida";

// El chip de cada tarjeta rota de color según su lugar dentro del grupo.
const TONOS: TonoChip[] = ["rosa", "verde"];

const AVISOS: Record<string, string> = {
  "no-disponible": "Esa herramienta no está disponible por ahora. Si la necesitás, escribí una consulta.",
};

export default async function Inicio({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string; intro?: string }>;
}) {
  const [usuario, herramientas, { aviso, intro }] = await Promise.all([
    getUsuarioActual(),
    getHerramientas(),
    searchParams,
  ]);
  // Con contraseña provisoria, primero hay que cambiarla.
  if (usuario.activo && usuario.debeCambiarClave) redirect("/cuenta?primera=1");
  // Solo quien gestiona coberturas: cuántos formularios de cronicidad hay que renovar.
  const vencimientosCoberturas = usuario.activo ? await contarVencimientosCoberturas(usuario) : 0;
  const nombre = usuario.nombre.split(" ")[0];
  const gestionaCoberturas = usuario.activo && (await puedeGestionarCoberturas(usuario));
  // Solo el médico: la tarjeta "Autorizar formularios", con cuántos esperan.
  const autorizaFormularios = usuario.activo && (await puedeAutorizarFormularios(usuario));
  const pendientesFormularios = autorizaFormularios ? await contarPendientesFormularios() : null;
  const grupos = agruparPorArea(conHerramientasInternas(herramientas, { gestionaCoberturas, autorizaFormularios, pendientesFormularios }));

  return (
    <div className="inicio">
      {/* La primera vez en este navegador (o pedido desde el menú de la cuenta). */}
      {usuario.activo && <VideoBienvenida pedido={intro === "1"} />}

      <FranjaInstalar />
      {usuario.activo && <FranjaPush />}
      <FranjaCronicidad cantidad={vencimientosCoberturas} />

      <header className="hero">
        <div className="hero-texto">
          <h2 className="titulo hero-titulo">
            <span className="hero-saludo">{saludo()},</span>{" "}
            <span className="hero-nombre">{nombre}</span> <span aria-hidden="true">👋</span>
          </h2>
          <p className="hero-bajada">Elegí con qué querés trabajar.</p>
          <span className="hero-raya" aria-hidden="true" />
        </div>
      </header>

      {aviso && AVISOS[aviso] && (
        <p role="status" className="aviso mt-5">
          {AVISOS[aviso]}
        </p>
      )}

      {/* "Notificaciones del día". Desde 1200 px van en la columna derecha y
          esta copia se esconde (hoy-en-inicio). Va en <Suspense>: el resto
          del inicio se muestra enseguida y el recuadro llega con sus datos. */}
      {usuario.activo && (
        <div className="hoy-en-inicio">
          <Suspense fallback={<RecuadroHoyCargando />}>
            <RecuadroHoy usuario={usuario} idTitulo="hoy-inicio" />
          </Suspense>
        </div>
      )}

      {grupos.length === 0 ? (
        <div className="mt-5 rounded-[var(--radius-grande)] border border-dashed border-linea px-5 py-6">
          <h3 className="font-semibold text-oscuro">Todavía no tenés herramientas asignadas</h3>
          <p className="mt-1 max-w-[60ch] text-[15px] text-gris">
            Cuando Sistemas te habilite alguna, va a aparecer acá. Si necesitás una, escribí una consulta.
          </p>
        </div>
      ) : (
        grupos.map(({ area, herramientas }, indiceGrupo) => (
          <section key={area} aria-labelledby={`area-${area}`} className="grupo">
            {/* Con una sola área, el título no aporta: queda solo para lectores de pantalla. */}
            <h3 id={`area-${area}`} className={grupos.length === 1 ? "sr-only" : "subtitulo grupo-titulo"}>
              {grupos.length > 1 && <Icono nombre={indiceGrupo === 0 ? "estrella" : "grilla"} className="grupo-icono" />}
              {grupos.length === 1 ? "Herramientas" : area}
            </h3>
            <ul className="herramientas">
              {herramientas.map((h, indice) => (
                <li key={h.id}>
                  <TarjetaHerramienta herramienta={h} tono={TONOS[indice % TONOS.length]} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      <div className="otra">
        <span className="otra-icono" aria-hidden="true">
          <Icono nombre="bombilla" />
        </span>
        <span className="otra-texto">
          <b>{CONSULTAS.lineaInicio}</b> {CONSULTAS.lineaInicioDetalle}
        </span>
        <Link href="/consultas/nueva" className="boton otra-boton">
          {CONSULTAS.escribirConsulta} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}
