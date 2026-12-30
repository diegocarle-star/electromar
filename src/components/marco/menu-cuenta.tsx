"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { cerrarSesion } from "@/app/(portal)/acciones";
import { BotonInstalar } from "@/components/instalar/boton-instalar";
import { Icono } from "@/components/marco/icono";
import { TEXTOS as ACERCA } from "@/lib/acerca/textos";
import { TEXTOS as BIENVENIDA } from "@/lib/bienvenida/textos";

// "Agustina Gómez" → "AG". Si hay una sola palabra, las dos primeras letras.
function iniciales(nombre: string) {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const letras = partes.length > 1 ? partes[0][0] + partes[1][0] : (partes[0] ?? "?").slice(0, 2);
  return letras.toUpperCase();
}

// Avatar con un menú chico: "Mi cuenta", "Video de bienvenida" y "Salir". Es un botón que muestra
// u oculta una lista de enlaces (patrón "disclosure"), no un menú de
// aplicación: así se usa con Tab como cualquier enlace.
export function MenuCuenta({
  nombre,
  usuario,
  esAdmin,
  activo,
}: {
  nombre: string;
  usuario: string;
  esAdmin: boolean;
  activo: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const idMenu = useId();

  // Se cierra tocando afuera o con Escape (y el foco vuelve al avatar).
  useEffect(() => {
    if (!abierto) return;
    function afuera(e: PointerEvent) {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setAbierto(false);
        boton.current?.focus();
      }
    }
    document.addEventListener("pointerdown", afuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", afuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  return (
    <div
      ref={caja}
      className="relative"
      // Si el foco sale del menú con Tab, se cierra.
      onBlur={(e) => {
        if (!caja.current?.contains(e.relatedTarget as Node | null)) setAbierto(false);
      }}
    >
      <button
        ref={boton}
        type="button"
        className="marco-avatar-btn"
        aria-expanded={abierto}
        aria-controls={idMenu}
        aria-label={`Mi cuenta: ${nombre}`}
        onClick={() => setAbierto((v) => !v)}
      >
        <span className="marco-avatar" aria-hidden="true">
          {iniciales(nombre)}
        </span>
      </button>

      <div id={idMenu} className="marco-menu" data-abierto={abierto}>
        <div className="marco-menu-quien">
          <b className="block truncate">{nombre}</b>
          <span className="block truncate">
            {usuario}
            {esAdmin && " · Admin"}
          </span>
        </div>
        <ul>
          {activo && (
            <li>
              <Link href="/cuenta" className="marco-menu-op" onClick={() => setAbierto(false)}>
                <Icono nombre="usuario" />
                Mi cuenta
              </Link>
            </li>
          )}
          {activo && (
            <li>
              <Link href="/?intro=1" className="marco-menu-op" onClick={() => setAbierto(false)}>
                <Icono nombre="reproducir" />
                {BIENVENIDA.enMenu}
              </Link>
            </li>
          )}
          {activo && (
            <li>
              <Link href="/acerca" className="marco-menu-op" onClick={() => setAbierto(false)}>
                <Icono nombre="info" />
                {ACERCA.enMenuCuenta}
              </Link>
            </li>
          )}
          <li>
            <BotonInstalar
              variante="enlace" alPulsar={() => setAbierto(false)}
              // El ítem queda en un menú ya cerrado: el foco vuelve al avatar.
              alCerrarPasos={() => boton.current?.focus()}
            />
          </li>
          <li>
            <form action={cerrarSesion}>
              <button type="submit" className="marco-menu-op">
                <Icono nombre="salir" />
                Salir
              </button>
            </form>
          </li>
        </ul>
      </div>
    </div>
  );
}
