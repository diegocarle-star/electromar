// Textos visibles de la instalación del portal como app.

export const TEXTOS = {
  boton: "Instalar el portal",
  franjaTitulo: "Instalá el portal en tu celular o compu",
  franjaBajada: "Queda como una app, con su ícono, y entrás más rápido.",
  ahoraNo: "Ahora no",
  ahoraNoAria: "Ahora no: no mostrar este aviso por un tiempo",
  dialogoTituloIos: "Instalar el portal en tu iPhone o iPad",
  dialogoTituloMac: "Instalar el portal en tu Mac",
  entendido: "Entendido",
  cerrar: "Cerrar las instrucciones",
  pasosIos: [
    "Tocá el botón Compartir (el cuadrado con la flecha hacia arriba).",
    "Elegí «Agregar a inicio».",
    "Tocá «Agregar».",
  ],
  pasosSafariMac: ["En el menú de arriba, abrí Archivo.", "Elegí «Agregar al Dock».", "Tocá «Agregar»."],
} as const;

// En este navegador se recuerda hasta cuándo no mostrar la franja del inicio.
export const CLAVE_POSPONER = "portal:instalar:posponer-hasta";
export const DIAS_POSPONER = 30;
