import type { NombreIconoMarco } from "@/components/marco/icono";

export type TonoModuloAcerca = "rosa" | "verde";

// Textos visibles de «Acerca del portal» y sus accesos (pie del menú, menú de
// cuenta y firma del login). Sin "server-only": se importan en servidor y cliente.
export const TEXTOS = {
  titulo: "Acerca del portal",
  bajada:
    "Plataforma interna desarrollada a medida para el trabajo diario del equipo de Pensando Salud, Bienestar Salud y Eminente Medicinal.",

  desarrolloTitulo: "Desarrollo del portal",
  autores: [
    { iniciales: "BV", nombre: "Baltazar Vila" },
    { iniciales: "AV", nombre: "Agustín Villegas" },
  ],
  rolAutor: "Desarrollo integral · Área de Sistemas",
  desarrolloDetalle:
    "Diseñaron y desarrollaron en conjunto todo el portal: arquitectura, interfaz, base de datos, seguridad, herramientas operativas y automatizaciones.",

  modulosTitulo: "Qué reúne el portal",
  modulos: [
    {
      icono: "grilla" as NombreIconoMarco,
      tono: "rosa" as TonoModuloAcerca,
      titulo: "Herramientas operativas",
      detalle: "Convertidor Farmanexus, Cuadros Tarifarios SSS y seguimiento de facturas.",
    },
    {
      icono: "tarea" as NombreIconoMarco,
      tono: "verde" as TonoModuloAcerca,
      titulo: "Tareas y avisos",
      detalle: "Asignación por empresa, vencimientos, timbre en vivo y notificaciones push.",
    },
    {
      icono: "recibo" as NombreIconoMarco,
      tono: "verde" as TonoModuloAcerca,
      titulo: "Recibos digitales",
      detalle: "Consulta y descarga privada de recibos de sueldo para cada integrante.",
    },
    {
      icono: "charla" as NombreIconoMarco,
      tono: "rosa" as TonoModuloAcerca,
      titulo: "Comunicación y formación",
      detalle: "Comunicados internos, buscador general, capacitaciones y consultas con adjuntos.",
    },
  ],

  sugerenciaTitulo: "¿Se te ocurre una mejora o herramienta nueva?",
  sugerenciaDetalle: "Escribinos desde Consultas para evaluarla con el equipo de Sistemas.",
  sugerenciaBoton: "Escribir una consulta",
  piePagina: "Desarrollado por Baltazar Vila y Agustín Villegas · Área de Sistemas · Pensando Salud",

  // Pie del menú lateral y menú del avatar (Opción B)
  pieMenuTitulo: "Acerca del portal",
  pieMenuAutores: "Baltazar Vila · Agustín Villegas",
  enMenuCuenta: "Acerca del portal",

  // Firma en el Login
  loginFirma: "Desarrollado por Baltazar Vila y Agustín Villegas",
  loginArea: "Área de Sistemas · Pensando Salud",
} as const;
