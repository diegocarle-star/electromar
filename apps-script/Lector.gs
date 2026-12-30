/**
 * Lector de la planilla "Facturas" para el portal interno.
 *
 * Qué hace: cuando el portal lo llama con la clave correcta, devuelve el
 * contenido de las solapas permitidas (texto visible + enlaces). Nada más.
 * No modifica la planilla: solo usa funciones de lectura.
 *
 * Configuración (Configuración del proyecto > Propiedades de la secuencia de comandos):
 *   ID_PLANILLA  lo que va entre /d/ y /edit en el link de la planilla
 *   CLAVE        la crea la función crearClave() (no escribirla a mano)
 */

// Solo estas solapas pueden salir de la planilla, pida lo que pida el portal.
const SOLAPAS_PERMITIDAS = ['Prestadores', 'Droguerias'];

/** El portal llama acá (POST). La clave viaja en el cuerpo, no en el link. */
function doPost(e) {
  let pedido = {};
  try {
    pedido = JSON.parse(e.postData.contents);
  } catch (err) {
    // Cuerpo ilegible: se trata como pedido sin clave.
  }

  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('CLAVE');
  if (!clave || clave.length < 32 || !sonIguales(String(pedido.clave || ''), clave)) {
    return responder({ ok: false, error: 'no_autorizado' });
  }

  const id = props.getProperty('ID_PLANILLA');
  if (!id) return responder({ ok: false, error: 'falta_id_planilla' });

  try {
    const libro = SpreadsheetApp.openById(id);
    const solapas = {};
    SOLAPAS_PERMITIDAS.forEach(function (nombre) {
      const hoja = libro.getSheetByName(nombre);
      if (hoja) solapas[nombre] = leerHoja(hoja);
    });
    return responder({ ok: true, solapas: solapas });
  } catch (err) {
    return responder({ ok: false, error: 'no_se_pudo_leer' });
  }
}

/** Abrir el link en un navegador no muestra nada útil. */
function doGet() {
  return responder({ ok: false, error: 'no_autorizado' });
}

/**
 * Devuelve las filas de una hoja. Cada celda es su texto visible, o
 * [texto, enlace] si la celda tiene un hipervínculo.
 */
function leerHoja(hoja) {
  const rango = hoja.getDataRange();
  const textos = rango.getDisplayValues();
  const ricos = rango.getRichTextValues();
  const formulas = rango.getFormulas();
  return textos.map(function (fila, i) {
    return fila.map(function (texto, j) {
      const enlace = enlaceDe(ricos[i][j], formulas[i][j]);
      return enlace ? [texto, enlace] : texto;
    });
  });
}

function enlaceDe(rico, formula) {
  if (rico) {
    const directo = rico.getLinkUrl();
    if (directo) return directo;
    const tramos = rico.getRuns();
    for (let k = 0; k < tramos.length; k++) {
      const u = tramos[k].getLinkUrl();
      if (u) return u;
    }
  }
  // Celdas armadas con la fórmula =HYPERLINK("https://...";"texto")
  const m = /^=\s*(?:HYPERLINK|HIPERVINCULO)\(\s*"([^"]+)"/i.exec(formula || '');
  return m ? m[1] : null;
}

/** Compara sin cortar en la primera diferencia (no da pistas por tiempo). */
function sonIguales(a, b) {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

function responder(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------------------
// Funciones para correr A MANO desde el editor (botón Ejecutar).
// ---------------------------------------------------------------------------

/** Crea una clave nueva al azar y la guarda. Correrla también para cambiarla. */
function crearClave() {
  const clave = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('CLAVE', clave);
  Logger.log('Clave nueva (copiarla a Vercel, variable PLANILLA_SCRIPT_CLAVE):');
  Logger.log(clave);
}

/** Verifica que el script llega a la planilla. Muestra cantidades, no datos. */
function probar() {
  const id = PropertiesService.getScriptProperties().getProperty('ID_PLANILLA');
  if (!id) throw new Error('Falta cargar la propiedad ID_PLANILLA.');
  const libro = SpreadsheetApp.openById(id);
  Logger.log('Planilla: ' + libro.getName());
  SOLAPAS_PERMITIDAS.forEach(function (nombre) {
    const hoja = libro.getSheetByName(nombre);
    Logger.log(nombre + ': ' + (hoja ? hoja.getLastRow() + ' filas' : 'NO EXISTE'));
  });
}
