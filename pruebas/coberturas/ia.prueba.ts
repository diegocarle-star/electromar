// Pruebas TDD del puerto LectorDocumentos, normalizadores puros y adaptador
// REST a Gemini (Coberturas especiales, Etapa 3, Tarea 3.2).
// Sin red ni base de datos. Todos los datos son 100 % inventados.
import { ERRORES_ADJUNTOS_COB } from "./adjuntos";
import { crearLectorGemini } from "./ia/gemini-cliente";
import {
  coincideConHabitual,
  emparejarDroga,
  emparejarDrogueria,
  extraerJsonDeTexto,
  normalizarCotizacionIa,
  normalizarRecetaIa,
  normalizarSugerenciaSurIa,
} from "./ia/normalizar";
import {
  armarCuerpoGemini,
  armarSolicitudCotizacion,
  armarSolicitudReceta,
  armarSolicitudSugerenciaSur,
  esNombreModeloValido,
  MODELO_GEMINI_POR_DEFECTO,
} from "./ia/prompts";
import { ERRORES_IA, TEXTOS_IA } from "./ia/textos";
import { CODIGOS_ERROR_IA, type ArchivoParaIa } from "./ia/tipos";
import { ERRORES_IMPORTAR_PEDIDOS } from "./importar-pedidos/textos";
import { ERRORES_PEDIDOS } from "./pedidos-textos";
import { ERRORES_COBERTURAS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else {
    fallas++;
    console.log("FALLA " + mensaje);
  }
};

const HOY = "2026-12-02";
const ARCHIVO_PDF: ArchivoParaIa = { mime: "application/pdf", base64: "JVBERi0xLjcK" };
const ARCHIVO_JPG: ArchivoParaIa = { mime: "image/jpeg", base64: "/9j/4AAQSkZJRg==" };

const DROGUERIAS = [
  { id: 1, nombre: "Rosfar" },
  { id: 2, nombre: "Droguería Líder" },
  { id: 3, nombre: "GLM Group-Pampa" },
];

const DROGAS = [
  { id: 10, nombre: "Metformina", presentacion: "850 mg x 30 comp.", recuperoSur: "no" as const, permiteAlternativo: true },
  { id: 11, nombre: "Tenofovir + emtricitabina", presentacion: "300/200 mg x 30 comp.", recuperoSur: "si" as const, permiteAlternativo: false },
  { id: 12, nombre: "Tamoxifeno", presentacion: "20 mg x 30 comp.", recuperoSur: "si" as const, permiteAlternativo: true },
];

const AFILIADOS = [
  { id: 1, dni: "30111222", apellidoNombre: "Inventado, Juan Prueba", esConfidencial: false, codigoConfidencial: null },
  { id: 2, dni: "30111225", apellidoNombre: "Simulada, Marta Prueba", esConfidencial: true, codigoConfidencial: "FMXYZ" },
];

const HABITUAL = [
  { afiliadoId: 1, drogaId: 10, descripcion: "Metformina 850 mg", cantidadMensual: 2 },
  { afiliadoId: 2, drogaId: 11, descripcion: "Tenofovir + emtricitabina", cantidadMensual: 1 },
];

// --- 1. Textos y errores propios ---
const clavesExistentes = [
  ...Object.keys(ERRORES_COBERTURAS),
  ...Object.keys(ERRORES_PEDIDOS),
  ...Object.keys(ERRORES_ADJUNTOS_COB),
  ...Object.keys(ERRORES_IMPORTAR_PEDIDOS),
];
const hayColisionError = CODIGOS_ERROR_IA.some((cod) =>
  clavesExistentes.some((prev) => cod === prev || cod.includes(prev) || prev.includes(cod)),
);
check(
  CODIGOS_ERROR_IA.length === 7 &&
    !hayColisionError &&
    CODIGOS_ERROR_IA.every((c) => typeof ERRORES_IA[c] === "string" && ERRORES_IA[c].length > 0) &&
    TEXTOS_IA.leerCotizacionBtn.length > 0 &&
    TEXTOS_IA.leerRecetaBtn.length > 0 &&
    TEXTOS_IA.sugerirSurBtn.length > 0,
  "ERRORES_IA cubre los 7 códigos sin colisionar con errores existentes y TEXTOS_IA está completo",
);

// --- 2. Extracción tolerante de JSON ---
check(
  (extraerJsonDeTexto('{"a":1}') as { a: number })?.a === 1 &&
    (extraerJsonDeTexto("```json\n{\"b\":\"ok\"}\n```") as { b: string })?.b === "ok" &&
    (extraerJsonDeTexto("Respuesta:\n{\"c\":[1,2]}\nFin") as { c: number[] })?.c?.length === 2 &&
    (extraerJsonDeTexto('Nota {1}: {"cotizaciones":[]} Fin {2}') as { cotizaciones: unknown[] })?.cotizaciones?.length === 0 &&
    extraerJsonDeTexto("texto sin json") === null &&
    extraerJsonDeTexto("{roto:") === null,
  "extraerJsonDeTexto soporta JSON plano, fences markdown, texto con llaves ajenas y rechaza rotos",
);

// --- 3. Emparejamiento con catálogos ---
check(
  emparejarDrogueria("DROG LIDER", DROGUERIAS)?.id === 2 &&
    emparejarDrogueria("ROSAFAR", DROGUERIAS)?.id === 1 &&
    emparejarDrogueria("GLM - PAMPA", DROGUERIAS)?.id === 3 &&
    emparejarDrogueria("Inexistente", DROGUERIAS) === null,
  "emparejarDrogueria resuelve alias históricos y variaciones de puntuación",
);
check(
  emparejarDrogueria("SUR", [{ id: 1, nombre: "Droguería Sur" }, { id: 2, nombre: "Farmacia Sur" }]) === null &&
    emparejarDrogueria("Droguería Sur", [{ id: 1, nombre: "Droguería Sur" }, { id: 2, nombre: "Farmacia Sur" }])?.id === 1 &&
    emparejarDrogueria("Droguería Mediterránea Córdoba", [{ id: 5, nombre: "Nueva Mediterránea Córdoba S.A." }])?.id === 5,
  "emparejarDrogueria evita falsos positivos por ambigüedad sin prefijo y normaliza prefijos en fallback por tokens",
);
const DROGAS_PRES = [
  { id: 101, nombre: "Metformina", presentacion: "500 mg x 30 comp.", recuperoSur: "no" as const, permiteAlternativo: true },
  { id: 102, nombre: "Metformina", presentacion: "850 mg x 30 comp.", recuperoSur: "no" as const, permiteAlternativo: true },
  { id: 103, nombre: "Vitamina D", presentacion: "1000 UI", recuperoSur: "no" as const, permiteAlternativo: true },
  { id: 104, nombre: "Vitamina C", presentacion: "1000 mg", recuperoSur: "no" as const, permiteAlternativo: true },
  { id: 105, nombre: "Factor VIII", presentacion: "500 UI", recuperoSur: "si" as const, permiteAlternativo: false },
  { id: 106, nombre: "Factor IX", presentacion: "500 UI", recuperoSur: "si" as const, permiteAlternativo: false },
  { id: 107, nombre: "Vitamina D3", presentacion: "100000 UI", recuperoSur: "no" as const, permiteAlternativo: true },
];
check(
  emparejarDroga("Tenofovir + Emtricitabina 300/200 mg", DROGAS)?.id === 11 &&
    emparejarDroga("Metformina 850mg", DROGAS)?.id === 10 &&
    emparejarDroga("Metformina 850 mg", DROGAS_PRES)?.id === 102 &&
    emparejarDroga("Metformina", DROGAS_PRES) === null &&
    emparejarDroga("Vitamina C 1000 mg", DROGAS_PRES)?.id === 104 &&
    emparejarDroga("Factor IX 500 UI", DROGAS_PRES)?.id === 106 &&
    emparejarDroga("Solución D30", DROGAS_PRES) === null &&
    emparejarDroga("Droga Desconocida", DROGAS) === null,
  "emparejarDroga desambigua presentaciones, preserva diferenciadores cortos y evita subcadenas sin fronteras",
);
check(
  coincideConHabitual({ descripcion: "Metformina 850 mg", drogaId: 10 }, HABITUAL.slice(0, 1)) &&
    coincideConHabitual({ descripcion: "Tenofovir 300 mg + Emtricitabina 200 mg", drogaId: 11 }, HABITUAL.slice(1, 2)) &&
    !coincideConHabitual({ descripcion: "Insulina glargina 100 UI/ml", drogaId: null }, [{ afiliadoId: 1, drogaId: null, descripcion: "Insulina NPH 100 UI/ml", cantidadMensual: 1 }]) &&
    !coincideConHabitual({ descripcion: "Metformina 1000 mg", drogaId: null }, [{ afiliadoId: 1, drogaId: null, descripcion: "Metformina 850 mg", cantidadMensual: 1 }]) &&
    !coincideConHabitual({ descripcion: "850 mg", drogaId: null }, HABITUAL.slice(0, 1)) &&
    !coincideConHabitual({ descripcion: "Insulina glargina 100 UI/ml", drogaId: null }, HABITUAL.slice(0, 1)),
  "coincideConHabitual detecta coincidencias reales y no se confunde con dosis distintas, NPH/glargina ni fragmentos de unidad",
);

// --- 4. Normalización de cotización ---
const cotNorm = normalizarCotizacionIa(
  {
    cotizaciones: [
      {
        drogueria: "DROG LIDER",
        estado: "completa",
        tipoOferta: "marca",
        importe: "$ 125.400,50",
        desglose: [
          { itemId: 101, importe: 80000.556 },
          { itemId: 101, importe: 90000 },
          { itemId: 999, importe: 5000 },
        ],
        plazoEntrega: "24/48 hs\nen depósito",
        plazoPago: "60 días " + "x".repeat(90),
        observaciones: "Stock disponible",
      },
      {
        drogueria: "ROSAFAR",
        estado: "no_cotiza",
        tipoOferta: "marca",
        importe: 9999,
        observaciones: "Sin stock",
      },
      {
        drogueria: "GLM GROUP - PAMPA",
        estado: "parcial",
        tipoOferta: "alternativo",
        importe: null,
      },
    ],
  },
  {
    itemsPedido: [
      { id: 101, descripcion: "Metformina 850 mg", cantidad: 2 },
      { id: 102, descripcion: "Tamoxifeno 20 mg", cantidad: 1 },
    ],
    drogueriasCatalogo: DROGUERIAS,
  },
);
check(
  cotNorm !== null &&
    cotNorm.cotizaciones.length === 2 &&
    cotNorm.cotizaciones[0].drogueriaId === 2 &&
    cotNorm.cotizaciones[0].importe === 125400.5 &&
    cotNorm.cotizaciones[0].desglose.length === 1 &&
    cotNorm.cotizaciones[0].desglose[0].importe === 80000.56 &&
    cotNorm.cotizaciones[0].plazoEntrega === "24/48 hs en depósito" &&
    (cotNorm.cotizaciones[0].plazoPago?.length ?? 0) <= 80 &&
    cotNorm.cotizaciones[1].drogueriaId === 1 &&
    cotNorm.cotizaciones[1].estado === "no_cotiza" &&
    cotNorm.cotizaciones[1].importe === null,
  "normalizarCotizacionIa sanea montos, desglose, plazos, no_cotiza y descarta ofertas sin importe",
);
check(normalizarCotizacionIa(null, {}) === null && normalizarCotizacionIa({ cotizaciones: "mal" }, {}) === null,
  "normalizarCotizacionIa devuelve null ante JSON inválido");

// --- 5. Normalización de receta y privacidad HIV ---
const recNorm = normalizarRecetaIa(
  {
    dniODocumento: "20-30111222-0",
    nombrePaciente: "Inventado, Juan Prueba",
    fechaPrescripcion: "2026-11-28",
    diagnostico: "Diabetes tipo 2",
    items: [
      { descripcion: "Insulina Glargina 100 UI/ml", cantidad: "2 CAJAS", dosisTexto: "1 aplicación diaria", laboratorio: "Lab Ficticio" },
    ],
  },
  {
    archivo: ARCHIVO_JPG,
    hoy: HOY,
    afiliados: AFILIADOS,
    drogasCatalogo: DROGAS,
    medicacionHabitual: HABITUAL,
  },
);
check(
  recNorm !== null &&
    recNorm.dniDetectado === "30111222" &&
    recNorm.afiliadoSugeridoId === 1 &&
    !recNorm.afiliadoEsConfidencial &&
    recNorm.fechaPrescripcion === "2026-11-28" &&
    recNorm.items.length === 1 &&
    recNorm.items[0].cantidad === 2 &&
    recNorm.difiereHabitual === true &&
    recNorm.alertasHabitual.length > 0,
  "normalizarRecetaIa extrae DNI desde CUIL, empareja afiliado y alerta diferencia con medicación habitual",
);

const recHiv = normalizarRecetaIa(
  {
    dniODocumento: "30.111.225",
    nombrePaciente: "Simulada, Marta Prueba",
    fechaPrescripcion: "2099-01-01",
    diagnostico: "Control",
    items: [{ descripcion: "Tenofovir + emtricitabina 300/200 mg", cantidad: 1 }],
  },
  {
    archivo: ARCHIVO_PDF,
    hoy: HOY,
    afiliados: AFILIADOS,
    drogasCatalogo: DROGAS,
    medicacionHabitual: HABITUAL,
  },
);
check(
  recHiv !== null &&
    recHiv.afiliadoSugeridoId === 2 &&
    recHiv.afiliadoEsConfidencial === true &&
    recHiv.afiliadoCodigo === "FMXYZ" &&
    recHiv.dniDetectado === null &&
    recHiv.nombreDetectado === null &&
    recHiv.fechaPrescripcion === null &&
    recHiv.avisos.some((a) => /futura/i.test(a)) &&
    recHiv.items[0].drogaId === 11 &&
    recHiv.items[0].aplicaSur === true &&
    recHiv.difiereHabitual === false,
  "normalizarRecetaIa oculta nombre/DNI en afiliados confidenciales, rechaza fecha futura y sugiere SUR",
);

// --- 6. Normalización de sugerencia SUR ---
const surNorm = normalizarSugerenciaSurIa(
  {
    drogaNormalizada: "Tenofovir + emtricitabina",
    presentacionNormalizada: "300/200 mg x 30 comp.",
    diagnosticoNormalizado: "Retrovirosis crónica",
    recuperoSur: "invalido",
    fundamento: "Incluido en esquema vigente",
  },
  { droga: "tenofovir + emtricitabina", drogasCatalogo: DROGAS },
);
check(
  surNorm !== null && surNorm.drogaId === 11 && surNorm.recuperoSur === "si",
  "normalizarSugerenciaSurIa prioriza recuperoSur del vademécum si la droga coincide",
);
const surNueva = normalizarSugerenciaSurIa(
  {
    drogaNormalizada: "Droga Ficticia Nueva",
    presentacionNormalizada: "100 mg",
    diagnosticoNormalizado: "Oncología\nexperimental",
    recuperoSur: "cualquier_cosa",
    fundamento: "Revisar anexo",
  },
  { droga: "Droga Ficticia Nueva", drogasCatalogo: DROGAS },
);
check(
  surNueva !== null &&
    surNueva.drogaId === null &&
    surNueva.recuperoSur === "condicional" &&
    surNueva.diagnosticoNormalizado === "Oncología experimental",
  "normalizarSugerenciaSurIa limpia saltos de línea y cae a condicional si el enum no coincide",
);

// --- 7. Prompts y seguridad (sin padrón ni PII ajena en el prompt) ---
const cuerpoCot = armarCuerpoGemini(
  armarSolicitudCotizacion({
    textoMail: "Presupuesto Rosfar: Metformina $ 12000",
    itemsPedido: [{ id: 101, descripcion: "Metformina 850 mg", cantidad: 2 }],
    drogueriasCatalogo: DROGUERIAS,
  }),
);
const solRec = armarSolicitudReceta({
  archivo: ARCHIVO_JPG,
  hoy: HOY,
  afiliados: AFILIADOS,
  drogasCatalogo: DROGAS,
});
const solSur = armarSolicitudSugerenciaSur({ droga: "Tamoxifeno", presentacion: "20 mg", diagnostico: "Oncología" });
const textoPromptRec = JSON.stringify(armarCuerpoGemini(solRec));
check(
  cuerpoCot.generationConfig.responseMimeType === "application/json" &&
    !!cuerpoCot.generationConfig.responseSchema &&
    !!armarCuerpoGemini(solRec).contents[0].parts.some((p) => "inlineData" in p) &&
    !!armarCuerpoGemini(solSur).generationConfig.responseSchema &&
    !textoPromptRec.includes("Simulada") &&
    !textoPromptRec.includes("30111225") &&
    !textoPromptRec.includes("FMXYZ") &&
    !textoPromptRec.includes("30111222"),
  "prompts usan responseSchema JSON, inlineData cuando hay archivo y nunca envían padrón de afiliados",
);
check(
  MODELO_GEMINI_POR_DEFECTO === "gemini-3.5-flash-lite" &&
    esNombreModeloValido(MODELO_GEMINI_POR_DEFECTO) &&
    esNombreModeloValido("gemini-2.5-pro") &&
    !esNombreModeloValido("../otra-ruta") &&
    !esNombreModeloValido("gemini?key=1"),
  "esNombreModeloValido bloquea path traversal y query injection y usa gemini-3.5-flash-lite por defecto",
);

// --- 8. Cliente Gemini con fetch inyectado (sin red) ---
async function probarClienteGemini() {
  let llamados = 0;
  const lectorSinClave = crearLectorGemini({
    apiKey: "",
    fetchFn: async () => {
      llamados++;
      throw new Error("no debe llamarse");
    },
  });
  const resSinClave = await lectorSinClave.leerCotizacion({ textoMail: "Rosfar $100" });
  check(!resSinClave.ok && resSinClave.codigo === "ia_no_configurada" && llamados === 0,
    "sin GEMINI_API_KEY falla con ia_no_configurada antes de llamar a fetch");

  const lectorModeloMalo = crearLectorGemini({ apiKey: "clave-test-ficticia", modelo: "../malo" });
  const resModeloMalo = await lectorModeloMalo.sugerirSurYNormalizar({ droga: "Metformina" });
  check(!resModeloMalo.ok && resModeloMalo.codigo === "ia_no_configurada",
    "modelo inválido falla seguro sin salir a red");

  let ultimaUrl = "";
  let ultimoHeaderClave = "";
  const lectorVacio = crearLectorGemini({ apiKey: "clave-test-ficticia" });
  const resVacia = await lectorVacio.leerCotizacion({ textoMail: "   ", archivo: null });
  check(!resVacia.ok && resVacia.codigo === "ia_entrada_invalida",
    "leerCotizacion sin texto ni archivo devuelve ia_entrada_invalida");

  const lectorBadFile = crearLectorGemini({ apiKey: "clave-test-ficticia" });
  const resBadMime = await lectorBadFile.leerReceta({
    archivo: { mime: "image/svg+xml" as never, base64: "PHN2Zz4=" },
    hoy: HOY,
  });
  check(!resBadMime.ok && resBadMime.codigo === "ia_archivo_invalido",
    "leerReceta rechaza MIME no permitido");

  const crearMock = (status: number, body: unknown, lanzar?: Error) =>
    crearLectorGemini({
      apiKey: "clave-test-ficticia",
      fetchFn: async (url, init) => {
        ultimaUrl = String(url);
        const headers = init?.headers as Record<string, string>;
        ultimoHeaderClave = headers["x-goog-api-key"] ?? "";
        if (lanzar) throw lanzar;
        return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      },
    });

  const resOkCot = await crearMock(200, {
    candidates: [
      {
        content: {
          parts: [
            { text: JSON.stringify({ cotizaciones: [{ drogueria: "Rosfar", estado: "completa", tipoOferta: "marca", importe: 45000 }] }) },
          ],
        },
      },
    ],
  }).leerCotizacion({ textoMail: "Rosfar $45000", drogueriasCatalogo: DROGUERIAS });
  check(
    resOkCot.ok &&
      resOkCot.datos.cotizaciones[0].drogueriaId === 1 &&
      !ultimaUrl.includes("key=") &&
      ultimoHeaderClave === "clave-test-ficticia",
    "crearLectorGemini manda API key por header (nunca URL) y normaliza respuesta de cotización",
  );

  const urlsVistas: string[] = [];
  const headersVistos: string[] = [];
  for (const claveMock of ["AQ.falsa123", "AIzaFalsa123"]) {
    await crearLectorGemini({
      apiKey: claveMock,
      fetchFn: async (url, init) => {
        urlsVistas.push(String(url));
        headersVistos.push((init?.headers as Record<string, string>)["x-goog-api-key"] ?? "");
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ drogaNormalizada: "Metformina", recuperoSur: "no" }) }],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    }).sugerirSurYNormalizar({ droga: "Metformina" });
  }
  const urlEsperada =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";
  check(
    urlsVistas.length === 2 &&
      urlsVistas.every((u) => u === urlEsperada) &&
      headersVistos[0] === "AQ.falsa123" &&
      headersVistos[1] === "AIzaFalsa123",
    "crearLectorGemini usa generativelanguage v1beta con gemini-3.5-flash-lite para claves AQ. y AIza",
  );

  const resOkRec = await crearMock(200, {
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                dniODocumento: "30111225",
                nombrePaciente: "Simulada, Marta Prueba",
                fechaPrescripcion: "2026-11-30",
                diagnostico: "HIV",
                items: [{ descripcion: "Tenofovir + emtricitabina", cantidad: 1 }],
              }),
            },
          ],
        },
      },
    ],
  }).leerReceta({ archivo: ARCHIVO_PDF, hoy: HOY, afiliados: AFILIADOS, drogasCatalogo: DROGAS, medicacionHabitual: HABITUAL });
  check(
    resOkRec.ok &&
      resOkRec.datos.afiliadoSugeridoId === 2 &&
      resOkRec.datos.dniDetectado === null &&
      resOkRec.datos.nombreDetectado === null,
    "crearLectorGemini aplica protección de confidenciales también en el flujo completo de leerReceta",
  );

  const resOkSur = await crearMock(200, {
    candidates: [
      {
        finishReason: "STOP",
        content: {
          parts: [
            { thought: true, text: "razonamiento interno" },
            {
              text: JSON.stringify({
                drogaNormalizada: "Metformina",
                presentacionNormalizada: "850 mg x 30 comp.",
                diagnosticoNormalizado: "Diabetes",
                recuperoSur: "no",
                fundamento: "Tratamiento oral común",
              }),
            },
          ],
        },
      },
    ],
  }).sugerirSurYNormalizar({ droga: "metformina", drogasCatalogo: DROGAS });
  check(resOkSur.ok && resOkSur.datos.drogaId === 10 && resOkSur.datos.recuperoSur === "no",
    "crearLectorGemini soporta sugerirSurYNormalizar e ignora partes thought");

  const r429 = await crearMock(429, {}).sugerirSurYNormalizar({ droga: "Metformina" });
  const r500 = await crearMock(500, {}).sugerirSurYNormalizar({ droga: "Metformina" });
  const rTimeout = await crearMock(200, {}, Object.assign(new Error("timeout"), { name: "TimeoutError" })).sugerirSurYNormalizar({ droga: "Metformina" });
  const rRoto = await crearMock(200, { candidates: [{ content: { parts: [{ text: "no json" }] } }] }).sugerirSurYNormalizar({ droga: "Metformina" });
  check(
    !r429.ok && r429.codigo === "ia_limite_cuota" &&
      !r500.ok && r500.codigo === "ia_error_proveedor" &&
      !rTimeout.ok && rTimeout.codigo === "ia_timeout" &&
      !rRoto.ok && rRoto.codigo === "ia_respuesta_invalida",
    "crearLectorGemini traduce 429, 500, TimeoutError y JSON inválido a códigos estables",
  );

  // --- 9. Cobertura de bordes y validación estricta agregados en revisión ---
  const cotBordes = normalizarCotizacionIa(
    {
      cotizaciones: [
        {
          drogueria: "Rosfar",
          estado: " NO_COTIZA ",
          tipoOferta: " ALTERNATIVO ",
          importe: 1000,
        },
        {
          drogueria: "Droguería Líder",
          estado: "completa",
          tipoOferta: "marca",
          importe: "Sin stock",
          desglose: [{ itemId: null, importe: 100 }, { itemId: "", importe: 200 }],
        },
      ],
    },
    { itemsPedido: [{ id: 0, descripcion: "Item cero inválido", cantidad: 1 }], drogueriasCatalogo: DROGUERIAS },
  );
  const cotVacia = normalizarCotizacionIa({ cotizaciones: [{ drogueria: "Rosfar", importe: "abc" }] }, {});
  check(
    cotBordes !== null &&
      cotBordes.cotizaciones.length === 2 &&
      cotBordes.cotizaciones[0].estado === "no_cotiza" &&
      cotBordes.cotizaciones[0].tipoOferta === "alternativo" &&
      cotBordes.cotizaciones[1].estado === "no_cotiza" &&
      cotBordes.cotizaciones[1].importe === null &&
      cotBordes.cotizaciones[1].desglose.length === 0 &&
      cotVacia !== null &&
      cotVacia.cotizaciones.length === 0 &&
      cotVacia.avisos.length === 1,
    "normalizarCotizacionIa normaliza mayúsculas/espacios, Sin stock, desglose seguro y emite avisoSinOfertasValidas",
  );

  const recDesconocido = normalizarRecetaIa(
    { dniODocumento: "39999888", nombrePaciente: "NN", items: [{ descripcion: "Metformina", cantidad: 1 }] },
    { hoy: HOY, afiliados: AFILIADOS, drogasCatalogo: DROGAS },
  );
  const surTilde = normalizarSugerenciaSurIa(
    {
      drogaNormalizada: "Droga Nueva",
      presentacionNormalizada: "",
      diagnosticoNormalizado: "",
      recuperoSur: " Sí ",
      fundamento: "Anexo vigente",
    },
    { droga: "Droga Nueva", presentacion: "100 mg", diagnostico: "Oncología" },
  );
  check(
    recDesconocido !== null &&
      recDesconocido.afiliadoSugeridoId === null &&
      !recDesconocido.afiliadoEsConfidencial &&
      recDesconocido.afiliadoCodigo === null &&
      surTilde !== null &&
      surTilde.recuperoSur === "si" &&
      surTilde.presentacionNormalizada === "100 mg" &&
      surTilde.diagnosticoNormalizado === "Oncología",
    "normalizarRecetaIa (DNI desconocido) y normalizarSugerenciaSurIa (' Sí ' y fallbacks vacíos) funcionan",
  );

  const lector = crearLectorGemini({ apiKey: "clave-test-ficticia" });
  const rNullArch = await lector.leerReceta({ archivo: null as unknown as ArchivoParaIa, hoy: HOY });
  const rB64Roto = await lector.leerReceta({ archivo: { mime: "image/jpeg", base64: "====" }, hoy: HOY });
  const rFirmaMala = await lector.leerReceta({ archivo: { mime: "image/jpeg", base64: "PHN2Zz4=" }, hoy: HOY });
  const rGrande = await lector.leerCotizacion({
    archivo: { mime: "application/pdf", base64: "JVBERi0xLjcK" + "A".repeat(5_600_000) },
  });
  const rTextoLargo = await lector.leerCotizacion({ textoMail: "x".repeat(25_001) });
  const rDrogaCorta = await lector.sugerirSurYNormalizar({ droga: "x" });
  check(
    !rNullArch.ok && rNullArch.codigo === "ia_archivo_invalido" &&
      !rB64Roto.ok && rB64Roto.codigo === "ia_archivo_invalido" &&
      !rFirmaMala.ok && rFirmaMala.codigo === "ia_archivo_invalido" &&
      !rGrande.ok && rGrande.codigo === "ia_archivo_invalido" &&
      !rTextoLargo.ok && rTextoLargo.codigo === "ia_entrada_invalida" &&
      !rDrogaCorta.ok && rDrogaCorta.codigo === "ia_entrada_invalida",
    "crearLectorGemini valida archivo nulo, base64 corrupto, firma por bytes, tope 4 MB y límites de entrada",
  );

  const rTruncado = await crearMock(200, {
    candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"cotizaciones":[]}' }] } }],
  }).leerCotizacion({ textoMail: "Rosfar $100" });
  const rBloqueado = await crearMock(200, {
    promptFeedback: { blockReason: "SAFETY" },
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"cotizaciones":[]}' }] } }],
  }).leerCotizacion({ textoMail: "Rosfar $100" });
  const rBodyRoto = await crearLectorGemini({
    apiKey: "clave-test-ficticia",
    fetchFn: async () => new Response("no-json", { status: 200 }),
  }).sugerirSurYNormalizar({ droga: "Metformina" });
  const rTimeoutJson = await crearLectorGemini({
    apiKey: "clave-test-ficticia",
    fetchFn: async () =>
      ({
        ok: true,
        status: 200,
        json: async () => {
          throw Object.assign(new Error("aborted"), { name: "TimeoutError" });
        },
      }) as unknown as Response,
  }).sugerirSurYNormalizar({ droga: "Metformina" });
  check(
    !rTruncado.ok && rTruncado.codigo === "ia_respuesta_invalida" &&
      !rBloqueado.ok && rBloqueado.codigo === "ia_respuesta_invalida" &&
      !rBodyRoto.ok && rBodyRoto.codigo === "ia_respuesta_invalida" &&
      !rTimeoutJson.ok && rTimeoutJson.codigo === "ia_timeout",
    "crearLectorGemini rechaza MAX_TOKENS, blockReason, body JSON roto y TimeoutError al leer el cuerpo",
  );

  // --- 10. Varios archivos en una sola lectura IA ---
  let partesEnviadas = 0;
  const lectorMulti = crearLectorGemini({
    apiKey: "clave-test-ficticia",
    fetchFn: async (_url, init) => {
      const cuerpo = JSON.parse(String(init?.body ?? "{}")) as { contents?: { parts?: unknown[] }[] };
      partesEnviadas = (cuerpo.contents?.[0]?.parts ?? []).filter((p) => typeof p === "object" && p !== null && "inlineData" in p).length;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      dniODocumento: "30111222",
                      items: [
                        { descripcion: "Metformina 850 mg", cantidad: 1 },
                        { descripcion: "Tamoxifeno 20 mg", cantidad: 2 },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });
  const resMultiRec = await lectorMulti.leerReceta({
    archivos: [ARCHIVO_JPG, ARCHIVO_PDF],
    hoy: HOY,
    afiliados: AFILIADOS,
    drogasCatalogo: DROGAS,
  });
  const rDemasiados = await lector.leerReceta({
    archivos: [ARCHIVO_JPG, ARCHIVO_JPG, ARCHIVO_JPG, ARCHIVO_JPG, ARCHIVO_JPG, ARCHIVO_JPG],
    hoy: HOY,
  });
  const rVacioMulti = await lector.leerReceta({ archivos: [], hoy: HOY });
  check(
    resMultiRec.ok &&
      partesEnviadas === 2 &&
      resMultiRec.datos.items.length === 2 &&
      !rDemasiados.ok && rDemasiados.codigo === "ia_archivo_invalido" &&
      !rVacioMulti.ok && rVacioMulti.codigo === "ia_archivo_invalido",
    "crearLectorGemini envía múltiples inlineData en leerReceta, rechaza > 5 archivos y rechaza lista vacía",
  );
}

probarClienteGemini().then(() => {
  console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
  if (fallas) process.exit(1);
});
