"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Encabezado } from "@/components/marco/encabezado";
import { Icono } from "@/components/marco/icono";
import { MenuCuenta } from "@/components/marco/menu-cuenta";
import { Navegacion, type Contadores } from "@/components/marco/navegacion";
import { AvisoPrivacidad } from "@/components/presencia/aviso-privacidad";
import type { Permisos } from "@/lib/marco/secciones";

const ID_NAV = "marco-nav";
const ID_DIA = "marco-dia";

// Anchos en los que cambia el marco (los mismos que en globals.css).
const CON_CAJON = "(max-width: 899px)"; // el menú es un cajón
const CON_COLUMNA = "(min-width: 1200px)"; // en el inicio, la columna del día se ve fija

// Marco de 3 columnas: menú, área central (encabezado + pantalla) y "Lo del
// día". Es de cliente porque maneja el cajón del celular y el panel del día;
// los datos (permisos y contadores) los trae el layout, del servidor.
export function Marco({
  permisos,
  contadores,
  nombre,
  usuario,
  panelDia,
  contadorDia,
  conAvisoPresencia = false,
  children,
}: {
  permisos: Permisos;
  contadores: Contadores;
  nombre: string;
  usuario: string;
  panelDia?: React.ReactNode; // null para quien no está activo: sin campana ni panel
  contadorDia?: React.ReactNode;
  conAvisoPresencia?: boolean; // activo y sin clave provisoria: se le muestra el aviso de presencia
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const esInicio = pathname === "/";
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [diaAbierto, setDiaAbierto] = useState(false);
  const botonMenu = useRef<HTMLButtonElement>(null);
  const botonDia = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLDivElement>(null);
  const cerrarDia = useRef<HTMLButtonElement>(null);
  // A qué botón vuelve el foco cuando se cierra el cajón o el panel. Se hace
  // después de cerrar porque, mientras están abiertos, ese botón está "inert"
  // y no acepta el foco.
  const volverFocoA = useRef<HTMLButtonElement | null>(null);

  // Al cambiar de pantalla se cierran el cajón y el panel. (Se compara con la
  // ruta anterior durante el render, que es lo que recomienda React en vez
  // de un efecto.)
  const [rutaPrevia, setRutaPrevia] = useState(pathname);
  if (pathname !== rutaPrevia) {
    setRutaPrevia(pathname);
    setMenuAbierto(false);
    setDiaAbierto(false);
  }

  // Si se agranda la ventana y el cajón o el panel dejan de serlo, se cierran
  // (si no, el resto de la pantalla quedaría bloqueada).
  useEffect(() => {
    const cajon = matchMedia(CON_CAJON);
    const columna = matchMedia(CON_COLUMNA);
    const alCambiarCajon = () => !cajon.matches && setMenuAbierto(false);
    const alCambiarColumna = () => columna.matches && setDiaAbierto(false);
    cajon.addEventListener("change", alCambiarCajon);
    columna.addEventListener("change", alCambiarColumna);
    return () => {
      cajon.removeEventListener("change", alCambiarCajon);
      columna.removeEventListener("change", alCambiarColumna);
    };
  }, []);

  useEffect(() => {
    if (menuAbierto || diaAbierto || !volverFocoA.current) return;
    volverFocoA.current.focus();
    volverFocoA.current = null;
  }, [menuAbierto, diaAbierto]);

  // Escape cierra lo que esté abierto.
  useEffect(() => {
    if (!menuAbierto && !diaAbierto) return;
    function tecla(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (menuAbierto) cerrarMenu();
      if (diaAbierto) cerrarPanelDia();
    }
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  });

  function abrirMenu() {
    setMenuAbierto(true);
    // El foco va al primer enlace del menú (después de que se vuelva visible).
    requestAnimationFrame(() => nav.current?.querySelector<HTMLElement>(".marco-item")?.focus());
  }
  function cerrarMenu() {
    volverFocoA.current = botonMenu.current;
    setMenuAbierto(false);
  }
  function abrirPanelDia() {
    setDiaAbierto(true);
    requestAnimationFrame(() => cerrarDia.current?.focus());
  }
  function cerrarPanelDia() {
    volverFocoA.current = botonDia.current;
    setDiaAbierto(false);
  }

  const cuenta = <MenuCuenta nombre={nombre} usuario={usuario} esAdmin={permisos.esAdmin} activo={permisos.activo} />;
  const clases = ["marco", esInicio && "es-inicio", menuAbierto && "menu-abierto", diaAbierto && "dia-abierto"]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={clases}>
      {/* Mientras el cajón o el panel están abiertos, lo de atrás queda
          "inert": no se puede tocar ni llegar con Tab. */}
      <div ref={nav} className="contents" inert={diaAbierto}>
        <Navegacion id={ID_NAV} permisos={permisos} contadores={contadores} alNavegar={() => setMenuAbierto(false)} alCerrar={cerrarMenu} />
      </div>
      <div className="marco-telon" data-para="menu" aria-hidden="true" onClick={cerrarMenu} />
      <div className="marco-telon" data-para="dia" aria-hidden="true" onClick={cerrarPanelDia} />

      <div className="marco-trabajo" inert={menuAbierto || diaAbierto}>
        <Encabezado
          idMenu={ID_NAV}
          menuAbierto={menuAbierto}
          alAbrirMenu={abrirMenu}
          botonMenu={botonMenu}
          idDia={ID_DIA}
          diaAbierto={diaAbierto}
          alAbrirDia={abrirPanelDia}
          botonDia={botonDia}
          conDia={Boolean(panelDia)}
          contadorDia={contadorDia}
          cuenta={cuenta}
        />
        <main className="marco-contenido">
          {/* Aviso de privacidad de presencia en todas las pantallas, hasta que se acepta; NO bloquea. */}
          {conAvisoPresencia && <AvisoPrivacidad />}
          {children}
        </main>
      </div>

      {/* Un solo <aside>: en el inicio (≥ 1200 px) es la columna derecha; en
          el resto, el panel que abre la campana. */}
      <aside id={ID_DIA} className="marco-dia" aria-label="Lo del día" inert={menuAbierto}>
        <div className="marco-dia-barra">
          <span className="solo-panel marco-dia-nombre">Lo del día</span>
          <button
            ref={cerrarDia}
            type="button"
            className="marco-icono-btn solo-panel"
            aria-label="Cerrar lo del día"
            onClick={cerrarPanelDia}
          >
            <Icono nombre="cerrar" />
          </button>
          <div className="solo-columna">{cuenta}</div>
        </div>
        <div className="marco-dia-cuerpo">{panelDia}</div>
      </aside>
    </div>
  );
}
