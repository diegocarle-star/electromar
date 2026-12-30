"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/marca";
import { Icono } from "@/components/marco/icono";
import { TEXTOS as ACERCA } from "@/lib/acerca/textos";
import { TEXTOS as CONSULTAS } from "@/lib/consultas/textos";
import { gruposDelMenu, rutaActivaDelMenu, type Contador, type Permisos } from "@/lib/marco/secciones";

export type Contadores = Record<Contador, number>;

// Grupo del menú que se pliega (pedido de Agustín, 02/12).
const PLEGABLE = "Administración";

// Cómo se lee cada contador en voz (lectores de pantalla).
const EN_VOZ: Record<Contador, (n: number) => string> = {
  respuestasNuevas: (n) => (n === 1 ? "respuesta nueva" : "respuestas nuevas"),
  esperanRespuesta: (n) => (n === 1 ? "espera respuesta" : "esperan respuesta"),
  mensajesTareas: (n) => (n === 1 ? "tarea con mensajes nuevos" : "tareas con mensajes nuevos"),
  mensajesTareasAdmin: (n) => (n === 1 ? "tarea con mensajes nuevos" : "tareas con mensajes nuevos"),
  mensajesTareasAsignadas: (n) => (n === 1 ? "tarea asignada con mensajes nuevos" : "tareas asignadas con mensajes nuevos"),
  horasExtraMias: (n) => (n === 1 ? "aviso en horas extra" : "avisos en horas extra"),
  horasExtraAdmin: (n) => (n === 1 ? "pedido de horas extra pendiente" : "pedidos de horas extra pendientes"),
  inasistenciasPendientes: (n) => (n === 1 ? "inasistencia o permiso por resolver" : "inasistencias o permisos por resolver"),
  vacacionesPendientes: (n) => (n === 1 ? "pedido de vacaciones pendiente" : "pedidos de vacaciones pendientes"),
  mensajesExternos: (n) => (n === 1 ? "consulta externa con mensajes nuevos" : "consultas externas con mensajes nuevos"),
  avisosDirectos: (n) => (n === 1 ? "aviso directo por atender" : "avisos directos por atender"),
};

// Menú lateral. En pantallas anchas es una columna fija; en el celular es un
// cajón que abre el botón del encabezado (eso lo maneja el Marco).
export function Navegacion({
  id,
  permisos,
  contadores,
  alNavegar,
  alCerrar,
}: {
  id: string;
  permisos: Permisos;
  contadores: Contadores;
  alNavegar: () => void;
  alCerrar?: () => void; // solo el cajón del celular lo usa (botón "Cerrar menú")
}) {
  const pathname = usePathname();
  const activa = rutaActivaDelMenu(pathname);
  const grupos = gruposDelMenu(permisos);

  // "Administración" va plegada: cerrada por defecto y abierta sola si la
  // pantalla actual es de ese grupo (así siempre se ve dónde estás). Una vez
  // abierta queda así al navegar, hasta que la cierren.
  const enAdmin = grupos.some((g) => g.grupo === PLEGABLE && g.secciones.some((s) => s.ruta === activa));
  const [adminAbierto, setAdminAbierto] = useState(enAdmin);
  const [rutaVista, setRutaVista] = useState(activa);
  if (rutaVista !== activa) {
    setRutaVista(activa);
    if (enAdmin) setAdminAbierto(true);
  }

  return (
    <nav id={id} className="marco-nav" aria-label="Secciones del portal">
      <Link href="/" className="marco-marca" onClick={alNavegar}>
        <Logo ancho={132} />
        <span>Portal empleados</span>
      </Link>

      {/* Solo se ve en el celular. No lleva .marco-item: al abrir, el foco va
          al primer enlace del menú, no a este botón. */}
      {alCerrar && (
        <button type="button" className="marco-icono-btn marco-nav-cerrar solo-celular" aria-label="Cerrar menú" onClick={alCerrar}>
          <Icono nombre="cerrar" />
        </button>
      )}

      {grupos.map(({ grupo, secciones }, i) => {
        const lista = (
          <ul aria-labelledby={i > 0 && grupo !== PLEGABLE ? `${id}-${i}` : undefined}>
            {secciones.map((s) => {
              const n = s.contador ? contadores[s.contador] : 0;
              return (
                <li key={s.ruta}>
                  <Link
                    href={s.ruta}
                    className="marco-item"
                    aria-current={activa === s.ruta ? "page" : undefined}
                    onClick={alNavegar}
                  >
                    {s.icono && <Icono nombre={s.icono} />}
                    <span className="truncate">{s.titulo}</span>
                    {s.contador && n > 0 && (
                      <span className="marco-num">
                        {n}
                        <span className="sr-only"> {EN_VOZ[s.contador](n)}</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        );

        if (grupo === PLEGABLE) {
          // Cerrado, suma los contadores de adentro para que no se pierdan.
          const pendientes = secciones.reduce((t, s) => t + (s.contador ? contadores[s.contador] : 0), 0);
          const cuantas = secciones.length === 1 ? "1 opción" : `${secciones.length} opciones`;
          return (
            <div key={grupo} className="marco-grupo">
              <button
                type="button"
                className="marco-grupo-boton"
                aria-expanded={adminAbierto}
                aria-controls={`${id}-admin`}
                onClick={() => setAdminAbierto((a) => !a)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block">{grupo}</span>
                  <span className="marco-grupo-cuantas">{adminAbierto ? "Ocultar" : cuantas}</span>
                </span>
                {!adminAbierto && pendientes > 0 ? (
                  <span className="marco-num">
                    {pendientes}
                    <span className="sr-only"> pendientes</span>
                  </span>
                ) : null}
                <Icono nombre="chevron" />
              </button>
              <div id={`${id}-admin`} className="marco-grupo-plegable" data-abierto={adminAbierto || undefined} inert={!adminAbierto}>
                <div>{lista}</div>
              </div>
            </div>
          );
        }

        return (
          <div key={grupo} className="marco-grupo">
            {/* El primer grupo (Inicio y Novedades) va sin título. */}
            {i > 0 && <h2 id={`${id}-${i}`}>{grupo}</h2>}
            {lista}
          </div>
        );
      })}

      <div className="marco-pie">
        <Link href="/consultas/nueva" className="marco-ayuda" onClick={alNavegar}>
          <span className="marco-ayuda-icono">
            <Icono nombre="charla" />
          </span>
          <span className="marco-ayuda-texto">
            <b>{CONSULTAS.ayudaTitulo}</b>
            <span>{CONSULTAS.ayudaDetalle}</span>
          </span>
          <Icono nombre="flecha" />
        </Link>
        {permisos.activo && (
          <Link
            href="/acerca"
            className="marco-acerca"
            aria-current={pathname === "/acerca" ? "page" : undefined}
            onClick={alNavegar}
          >
            <Icono nombre="info" />
            <span className="marco-acerca-texto">
              <b>{ACERCA.pieMenuTitulo}</b>
              <span>{ACERCA.pieMenuAutores}</span>
            </span>
          </Link>
        )}
      </div>
    </nav>
  );
}
