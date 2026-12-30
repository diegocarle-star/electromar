// Reloj dedicado en Web Worker para los latidos de Presencia (cada 30 s).
// Chrome y Edge frenan `window.setInterval` en pestañas en segundo plano,
// pero mantienen vivos los temporizadores de un Web Worker. Sin estado ni red.

let reloj = null;

self.onmessage = (evento) => {
  const dato = evento && evento.data;
  if (!dato || typeof dato !== "object") return;

  if (dato.tipo === "iniciar") {
    if (reloj !== null) {
      clearInterval(reloj);
      reloj = null;
    }
    const intervalo =
      typeof dato.intervaloMs === "number" && Number.isFinite(dato.intervaloMs) && dato.intervaloMs >= 5000
        ? dato.intervaloMs
        : 30000;
    reloj = setInterval(() => {
      self.postMessage("tick");
    }, intervalo);
  } else if (dato.tipo === "detener") {
    if (reloj !== null) {
      clearInterval(reloj);
      reloj = null;
    }
  }
};
