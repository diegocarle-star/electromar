// Pruebas de las funciones puras del chat (sin base ni red).
import { agruparPorDia, fechaParaLista, horaCorta } from "./dias";
import { mostrarVisto } from "./visto";
import { enterEnvia } from "./teclas";
import { esAdjuntoSubido, esIdAdjunto, nombreDescargaSeguro, nombreSeguro, rutaAdjunto, tamanoLegible, tipoPorFirma, validarAdjunto } from "./adjuntos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// Mensaje de prueba: hora UTC, autor.
const msg = (id: number, utc: string, autorClave = "ana") => ({ id, creadoEn: `${utc}Z`, autorClave });

// Miércoles 25/11/2026, 12:00 en Argentina (15:00 UTC).
const AHORA = new Date("2026-11-25T15:00:00Z");

// --- Día de Argentina contra UTC (medianoche) ---
{
  const g = agruparPorDia([msg(1, "2026-11-25T02:59:00"), msg(2, "2026-11-25T03:00:00")], AHORA);
  check(g.length === 2, "03:00 UTC es la medianoche de Argentina: dos días distintos");
  check(g[0].rotulo === "Ayer", "02:59 UTC es 23:59 de ayer en Argentina");
  check(g[1].rotulo === "Hoy", "03:00 UTC ya es hoy en Argentina");
}
{
  // Son las 23:30 en Argentina (02:30 UTC del 26): un mensaje de las 22:00 sigue siendo "Hoy".
  const noche = new Date("2026-11-26T02:30:00Z");
  const g = agruparPorDia([msg(1, "2026-11-26T01:00:00")], noche);
  check(g[0].rotulo === "Hoy", "a las 23:30 de Argentina, un mensaje de las 22:00 es de hoy aunque en UTC ya sea mañana");
  check(g[0].clave === "2026-11-25", "la clave del día es la fecha de Argentina");
}

// --- Rótulos ---
{
  const g = agruparPorDia(
    [msg(1, "2026-11-20T15:00:00"), msg(2, "2025-12-31T15:00:00"), msg(3, "2026-11-24T15:00:00"), msg(4, "2026-11-25T14:00:00")],
    AHORA,
  );
  const porClave = (c: string) => g.find((x) => x.clave === c)?.rotulo;
  check(porClave("2026-11-24") === "Ayer", "ayer se llama Ayer");
  check(porClave("2026-11-25") === "Hoy", "hoy se llama Hoy");
  check(porClave("2026-11-20") === "viernes 20 de noviembre", "fecha larga del mismo año");
  check(porClave("2025-12-31") === "miércoles 31 de diciembre de 2025", "otro año lleva el año");
  check(g.map((x) => x.clave).join() === "2026-11-20,2025-12-31,2026-11-24,2026-11-25", "respeta el orden en que llegan los mensajes");
}
check(agruparPorDia([], AHORA).length === 0, "sin mensajes no hay grupos");

// --- Agrupado de mensajes seguidos del mismo autor ---
{
  const g = agruparPorDia(
    [
      msg(1, "2026-11-25T14:00:00"),
      msg(2, "2026-11-25T14:04:00"), // 4 min después, mismo autor: seguido
      msg(3, "2026-11-25T14:10:00"), // 6 min después del anterior: no
      msg(4, "2026-11-25T14:11:00", "beto"), // otro autor: no
      msg(5, "2026-11-25T14:16:00", "beto"), // exactamente 5 min: sí
    ],
    AHORA,
  )[0].mensajes;
  check(g[0].seguido === false, "el primero del día nunca es seguido");
  check(g[1].seguido === true, "a los 4 minutos, mismo autor: se agrupa");
  check(g[2].seguido === false, "a los 6 minutos se corta el grupo");
  check(g[3].seguido === false, "otro autor corta el grupo");
  check(g[4].seguido === true, "a los 5 minutos justos todavía se agrupa");
}
{
  // 23:58 y 00:01 de Argentina: 3 minutos, pero de días distintos.
  const g = agruparPorDia([msg(1, "2026-11-25T02:58:00"), msg(2, "2026-11-25T03:01:00")], AHORA);
  check(g[1].mensajes[0].seguido === false, "el primero de un día nuevo no se agrupa con el último del día anterior");
}

// --- Hora corta y fecha de la lista ---
check(horaCorta("2026-11-25T03:30:00Z") === "00:30", "hora corta en Argentina (UTC-3)");
check(horaCorta("2026-11-25T15:05:00Z") === "12:05", "hora corta con minutos de un dígito");
check(fechaParaLista("2026-11-25T14:32:00Z", AHORA) === "11:32", "en la lista, hoy muestra la hora");
check(fechaParaLista("2026-11-24T15:00:00Z", AHORA) === "Ayer", "en la lista, ayer dice Ayer");
check(fechaParaLista("2026-11-20T15:00:00Z", AHORA) === "20/11", "en la lista, otro día del año muestra día/mes");
check(fechaParaLista("2025-12-31T15:00:00Z", AHORA) === "31/12/2025", "en la lista, otro año lleva el año");

// --- "Visto" ---
{
  const m = (utc: string, deAdmin: boolean) => ({ creadoEn: `${utc}Z`, deAdmin });
  const hilo = [m("2026-11-25T14:00:00", false), m("2026-11-25T14:05:00", true), m("2026-11-25T14:10:00", false)];
  const t = (utc: string | null) => (utc ? `${utc}Z` : null);

  check(
    mostrarVisto({ mirando: "empleado", mensajes: hilo, vistoPorEmpleadoEn: null, vistoPorAdminEn: t("2026-11-25T14:20:00") }),
    "empleado: lo último es suyo y un admin lo abrió después: Visto",
  );
  check(
    !mostrarVisto({ mirando: "empleado", mensajes: hilo, vistoPorEmpleadoEn: null, vistoPorAdminEn: t("2026-11-25T14:07:00") }),
    "empleado: el admin lo abrió antes de su último mensaje: sin Visto",
  );
  check(
    !mostrarVisto({ mirando: "empleado", mensajes: hilo, vistoPorEmpleadoEn: null, vistoPorAdminEn: null }),
    "empleado: ningún admin lo abrió: sin Visto",
  );
  const respondido = [...hilo, m("2026-11-25T14:15:00", true)];
  check(
    !mostrarVisto({ mirando: "empleado", mensajes: respondido, vistoPorEmpleadoEn: null, vistoPorAdminEn: t("2026-11-25T14:30:00") }),
    "empleado: si lo último lo escribió el admin, no hay Visto debajo",
  );
  check(
    mostrarVisto({ mirando: "admin", mensajes: respondido, vistoPorEmpleadoEn: t("2026-11-25T14:20:00"), vistoPorAdminEn: null }),
    "admin: lo último es de un admin y el empleado lo leyó después: Visto",
  );
  check(
    !mostrarVisto({ mirando: "admin", mensajes: respondido, vistoPorEmpleadoEn: t("2026-11-25T14:12:00"), vistoPorAdminEn: null }),
    "admin: el empleado leyó antes del último mensaje: sin Visto",
  );
  check(
    !mostrarVisto({ mirando: "admin", mensajes: hilo, vistoPorEmpleadoEn: t("2026-11-25T15:00:00"), vistoPorAdminEn: null }),
    "admin: lo último lo escribió el empleado: sin Visto",
  );
  check(
    !mostrarVisto({ mirando: "admin", mensajes: [], vistoPorEmpleadoEn: t("2026-11-25T15:00:00"), vistoPorAdminEn: null }),
    "sin mensajes no hay Visto",
  );
  check(
    !mostrarVisto({ mirando: "empleado", mensajes: hilo, vistoPorEmpleadoEn: null, vistoPorAdminEn: t("2026-11-25T14:10:00") }),
    "visto en el mismo instante del mensaje: todavía no cuenta (tiene que ser posterior)",
  );
}

// --- Enter envía o no ---
const tecla = (o: Partial<{ shiftKey: boolean; isComposing: boolean; tactil: boolean }> = {}) =>
  enterEnvia({ shiftKey: false, isComposing: false, tactil: false, ...o });
check(tecla() === true, "Enter solo, con mouse: envía");
check(tecla({ shiftKey: true }) === false, "Shift+Enter: salto de línea");
check(tecla({ isComposing: true }) === false, "Enter mientras se compone con IME: no envía");
check(tecla({ tactil: true }) === false, "en pantalla táctil, Enter hace salto de línea");
check(tecla({ shiftKey: true, tactil: true, isComposing: true }) === false, "todo junto: no envía");

// --- adjuntos (F4 de Baltazar) ---
const bytes = (...xs: number[]) => new Uint8Array([...xs, ...new Array(Math.max(0, 12 - xs.length)).fill(0)]);
const texto = (s: string) => bytes(...[...s].map((c) => c.charCodeAt(0)));
const JPG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const WEBP = texto("RIFF\u0000\u0000\u0000\u0000WEBP");
const PDF = texto("%PDF-1.7");
check(tipoPorFirma(JPG) === "image/jpeg" && tipoPorFirma(PNG) === "image/png", "firma: JPG y PNG");
check(tipoPorFirma(WEBP) === "image/webp" && tipoPorFirma(PDF) === "application/pdf", "firma: WebP y PDF");
check(tipoPorFirma(texto("RIFF\u0000\u0000\u0000\u0000WAVE")) === null, "firma: un RIFF que no es WebP (audio) no pasa");
check(tipoPorFirma(texto("<svg xmlns=")) === null, "firma: un SVG no es una foto permitida");
check(tipoPorFirma(texto("MZ\u0090\u0000")) === null, "firma: un .exe no pasa");
const ok4 = validarAdjunto(4 * 1024 * 1024, PNG, "image/png");
check(ok4.ok && ok4.mime === "image/png" && ok4.extension === "png", "4 MB justos: pasa");
check(!validarAdjunto(4 * 1024 * 1024 + 1, PNG, "image/png").ok, "4 MB y 1 byte: no pasa");
check(!validarAdjunto(0, PNG, "image/png").ok, "vacío: no pasa");
check(!validarAdjunto(1000, texto("<svg xmlns="), "image/png").ok, "SVG disfrazado de PNG: no pasa");
check(!validarAdjunto(1000, texto("MZ\u0090\u0000"), "application/pdf").ok, ".exe renombrado como PDF: no pasa");
check(!validarAdjunto(1000, JPG, "image/png").ok, "dice PNG pero por dentro es JPG: no pasa");
check(validarAdjunto(1000, JPG, "").ok, "sin tipo declarado, alcanza con la firma");
check(nombreSeguro("../../etc/passwd", "pdf") === "passwd", "nombre: sin caminos (../)");
check(nombreSeguro("C:\\Users\\ana\\foto.png", "png") === "foto.png", "nombre: sin barras de Windows");
check(nombreSeguro("hola\u0000\u0007mundo.pdf", "pdf") === "holamundo.pdf", "nombre: sin caracteres de control");
check(nombreSeguro("..", "jpg") === "archivo.jpg" && nombreSeguro("   ", "pdf") === "archivo.pdf", "nombre: vacío o '..' → archivo.<ext>");
check([...nombreSeguro("x".repeat(300) + ".pdf", "pdf")].length === 120, "nombre: hasta 120 letras");
check(nombreSeguro("Trámite Ñandú 😀.pdf", "pdf") === "Trámite Ñandú 😀.pdf", "nombre: tildes y emojis quedan");
const U1 = "0f8b2c3d-1e2f-4a5b-8c9d-0e1f2a3b4c5d";
check(rutaAdjunto("tarea", 12, U1, "png") === `tarea/12/${U1}.png`, "ruta del adjunto");
check(esAdjuntoSubido({ ruta: `consulta/3/${U1}.pdf`, nombre: "a.pdf", mime: "application/pdf" }), "adjunto subido válido");
check(!esAdjuntoSubido({ ruta: `consulta/3/${U1}.pdf`, nombre: "a.pdf", mime: "image/png" }), "adjunto: el tipo no coincide con la extensión");
check(!esAdjuntoSubido({ ruta: `../tarea/3/${U1}.pdf`, nombre: "a", mime: "application/pdf" }), "adjunto: ruta con ../ no");
check(!esAdjuntoSubido({ ruta: `tarea/3/${U1}.svg`, nombre: "a", mime: "image/svg+xml" }), "adjunto: SVG no");
check(!esAdjuntoSubido(null) && !esAdjuntoSubido("texto"), "adjunto: si no es un objeto, no");
check(nombreDescargaSeguro('Trámite "x";.pdf') === "Tramite x.pdf", "nombre para la descarga: solo letras seguras");
check(esIdAdjunto(U1) && !esIdAdjunto("1") && !esIdAdjunto(`${U1}/..`), "id de adjunto: solo uuid");
check(tamanoLegible(1500) === "1 KB" && tamanoLegible(3 * 1024 * 1024) === "3.0 MB", "tamaño legible");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
