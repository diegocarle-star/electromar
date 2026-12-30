// Pruebas de comoInstalar (sin navegador ni red).
import { comoInstalar, type ComoInstalar } from "./plataforma";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

const UA = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  windowsChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1",
  ipadComoMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  firefoxWindows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
};

function caso(
  userAgent: string,
  extra: { tactil?: boolean; instalada?: boolean; aviso?: boolean },
): ComoInstalar {
  return comoInstalar({
    userAgent,
    plataformaTactil: extra.tactil ?? false,
    estaInstalada: extra.instalada ?? false,
    hayAvisoNativo: extra.aviso ?? false,
  });
}

check(caso(UA.androidChrome, { tactil: true, aviso: true }) === "nativo", "Android Chrome con aviso → nativo");
check(caso(UA.windowsChrome, { aviso: true }) === "nativo", "Windows Chrome con aviso → nativo");
check(caso(UA.windowsEdge, { aviso: true }) === "nativo", "Windows Edge con aviso → nativo");
check(caso(UA.iphoneSafari, { tactil: true }) === "ios", "iPhone Safari → ios");
check(caso(UA.iphoneChrome, { tactil: true }) === "ios", "Chrome en iOS (CriOS) → ios");
check(caso(UA.ipadComoMac, { tactil: true }) === "ios", "iPad que se presenta como Mac, táctil → ios");
check(caso(UA.macSafari, {}) === "safari-mac", "Safari de Mac → safari-mac");
check(caso(UA.macChrome, {}) === "nada", "Chrome de Mac sin aviso → nada");
check(caso(UA.firefoxWindows, {}) === "nada", "Firefox de Windows → nada");
check(caso(UA.androidChrome, { tactil: true }) === "nada", "Android sin aviso → nada");
check(caso(UA.androidChrome, { tactil: true, aviso: true, instalada: true }) === "nada", "instalada con aviso → nada");
check(caso(UA.iphoneSafari, { tactil: true, instalada: true }) === "nada", "iPhone ya instalado → nada");
check(caso(UA.macSafari, { instalada: true }) === "nada", "Safari de Mac ya instalado → nada");
check(caso(UA.iphoneSafari, { tactil: true, aviso: true }) === "nativo", "el aviso nativo gana sobre iOS");
check(caso("", {}) === "nada", "user agent vacío → nada");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
process.exit(fallas ? 1 : 0);
