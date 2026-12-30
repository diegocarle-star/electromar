"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Ref } from "react";
import { Isotipo } from "@/components/marca";
import { Icono } from "@/components/marco/icono";
import { seccionDe } from "@/lib/marco/secciones";

// Barra de arriba del área central: grupo y título de la sección actual.
// En el celular suma el botón del menú; cuando no se ve la columna del día,
// suma la campana y el avatar (que llega como `cuenta`).
export function Encabezado({
  idMenu,
  menuAbierto,
  alAbrirMenu,
  botonMenu,
  idDia,
  diaAbierto,
  alAbrirDia,
  botonDia,
  conDia,
  contadorDia,
  cuenta,
}: {
  idMenu: string;
  menuAbierto: boolean;
  alAbrirMenu: () => void;
  botonMenu: Ref<HTMLButtonElement>;
  idDia: string;
  diaAbierto: boolean;
  alAbrirDia: () => void;
  botonDia: Ref<HTMLButtonElement>;
  conDia: boolean;
  contadorDia: React.ReactNode;
  cuenta: React.ReactNode;
}) {
  const seccion = seccionDe(usePathname());

  return (
    <header className="marco-enc">
      <button
        ref={botonMenu}
        type="button"
        className="marco-icono-btn solo-celular"
        aria-label="Abrir menú"
        aria-controls={idMenu}
        aria-expanded={menuAbierto}
        onClick={alAbrirMenu}
      >
        <Icono nombre="menu" />
      </button>

      {/* Marca compacta: solo en el celular, donde el menú está cerrado. */}
      <Link href="/" className="marco-enc-marca">
        <Isotipo tamano={22} className="shrink-0" />
        <span>Portal empleados</span>
      </Link>

      {/* El <h1> de cada pantalla es este: la sección. En la pantalla queda
          un título de sección (<h2 className="titulo">). En el celular se
          oculta a la vista (queda para lectores de pantalla): ese título de
          la pantalla, o el hero en el inicio, ya dice dónde estás. */}
      <div className="marco-enc-texto">
        <span className="marco-enc-grupo">{seccion.grupo}</span>
        <h1 className="marco-enc-titulo">{seccion.titulo}</h1>
      </div>

      {/* Buscador (F3 de Baltazar): un formulario GET común a /buscar. En la
          compu se ve siempre, aunque esté la columna del día; en el celular va
          como botón con lupa (abajo), para no sumar otra fila. */}
      <form action="/buscar" method="get" role="search" className="marco-buscar">
        <label htmlFor="marco-buscar-q" className="sr-only">
          Buscar en el portal
        </label>
        <Icono nombre="lupa" />
        <input id="marco-buscar-q" name="q" type="search" placeholder="Buscar…" minLength={2} maxLength={80} autoComplete="off" />
      </form>

      <div className="marco-enc-der solo-sin-columna">
        <Link href="/buscar" className="marco-icono-btn solo-celular" aria-label="Buscar">
          <Icono nombre="lupa" />
        </Link>
        {conDia && (
          <button
            ref={botonDia}
            type="button"
            className="marco-icono-btn"
            aria-controls={idDia}
            aria-expanded={diaAbierto}
            onClick={alAbrirDia}
          >
            <Icono nombre="campana" />
            {/* El nombre del botón es "Lo del día" más el número, si hay. */}
            <span className="sr-only">Lo del día</span>
            {contadorDia}
          </button>
        )}
        {cuenta}
      </div>
    </header>
  );
}
