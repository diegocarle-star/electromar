// Pruebas unitarias puras del módulo Prestadores + Cartilla + Farmacias (solo datos inventados).
import {
  clavesAlternativasNombre,
  derivarEntidadesDesdePlanes,
  normalizarCuit,
  normalizarProvincia,
  normalizarRubroCartilla,
  parsearPublicaEnCartilla,
} from "../../src/lib/prestadores/normalizar";
import { parsearExcelPrestadores } from "../../src/lib/prestadores/parsear";
import {
  extraerOpcionesFiltros,
  FILTROS_INICIALES,
  filtrarYOrdenarPrestadores,
} from "../../src/lib/prestadores/filtrar";
import { armarFilasExcelAbm, avisoCbu, filtrarRegistrosAbm } from "../../src/lib/prestadores/abm";
import { parsearExcelCartilla } from "../../src/lib/prestadores/cartilla-parsear";
import { completarCuitsCartilla } from "../../src/lib/prestadores/cartilla-cuit";
import {
  extraerOpcionesCartillaMedica,
  extraerOpcionesFarmacias,
  FILTROS_FARMACIAS_INICIALES,
  FILTROS_MEDICA_INICIALES,
  filtrarYOrdenarCartillaMedica,
  filtrarYOrdenarFarmacias,
} from "../../src/lib/prestadores/cartilla-filtrar";
import {
  armarFilasExcelAbmCartilla,
  filtrarRegistrosAbmCartilla,
} from "../../src/lib/prestadores/cartilla-abm";
import {
  FILTRO_SIN_RED,
  type HojaExcel,
  type Prestador,
  type RegistroAbm,
  type RegistroAbmCartilla,
} from "../../src/lib/prestadores/tipos";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) {
    ok++;
  } else {
    fallas++;
    console.log("FALLA " + mensaje);
  }
};

// 1. Normalización de CUIT, provincia, entidades, publica y rubro
{
  const a = normalizarCuit("30112233445");
  check(a.cuit === "30-11223344-5" && a.cuitDigitos === "30112233445", "CUIT 11 dígitos se formatea con guiones");
  const b = normalizarCuit("30-99887766-1");
  check(b.cuit === "30-99887766-1" && b.cuitDigitos === "30998877661", "CUIT con guiones conserva formato y dígitos");
  const c = normalizarCuit("NO");
  check(c.cuit === null && c.cuitDigitos === null, "CUIT 'NO' pasa a null");
  const d = normalizarCuit("");
  check(d.cuit === null && d.cuitDigitos === null, "CUIT vacío pasa a null");

  check(normalizarProvincia("CIUDAD AUTOMONA DE BUENOS AIRES") === "Ciudad Autónoma de Buenos Aires", "corrige typo AUTOMONA");
  check(normalizarProvincia("CABA") === "Ciudad Autónoma de Buenos Aires", "unifica CABA");
  check(normalizarProvincia("BUENOS AIRES") === "Buenos Aires", "normaliza BUENOS AIRES");
  check(normalizarProvincia("CORDOBA") === "Córdoba", "agrega tilde a Córdoba");
  check(normalizarProvincia("MENDOZA") === "Mendoza", "normaliza MENDOZA");

  const f = derivarEntidadesDesdePlanes("EC-RG-P200");
  check(f.tieneBienestar && f.tienePensando, "EC-RG-P200 activa ambas entidades");
  const soloBs = derivarEntidadesDesdePlanes("EC-RG");
  check(soloBs.tieneBienestar && !soloBs.tienePensando, "EC-RG activa solo Bienestar Salud");
  const soloPs = derivarEntidadesDesdePlanes("PS200-PS300");
  check(!soloPs.tieneBienestar && soloPs.tienePensando, "PS200-PS300 activa solo Pensando Salud");

  check(parsearPublicaEnCartilla("NO") === false, "publica 'NO' -> false");
  check(parsearPublicaEnCartilla("No publica") === false, "publica 'No publica' -> false");
  check(parsearPublicaEnCartilla("SI") === true, "publica 'SI' -> true");
  check(parsearPublicaEnCartilla("") === true, "publica vacío -> true por defecto");

  check(
    normalizarRubroCartilla("CENTROS DE DIAGNOSTCO Y TRATAMIENTO") === "CENTROS DE DIAGNOSTICO Y TRATAMIENTO",
    "corrige typo DIAGNOSTCO en rubro",
  );

  const claves = clavesAlternativasNombre("Sanatorio Prueba (Sede Sur) - GRUPO BASA");
  check(
    claves.includes("SANATORIO PRUEBA"),
    "clavesAlternativasNombre quita paréntesis y sufijo de red GRUPO BASA",
  );
}

// 2. Relevamiento: lee SOLO la hoja PRESTADORES (ignora FECLIBA y ACLINOR) y lee publica_en_cartilla
const hojasRelevamiento: HojaExcel[] = [
  {
    nombre: "PRESTADORES",
    filas: [
      [
        "PRESTADOR\n",
        "CUIT",
        "BIENESTAR SALUD",
        "PENSANDO SALUD",
        "RED",
        "ZONA",
        "PROVINICA",
        "PRESTADOR",
        "CONVENIO",
        "USUARIO PRESMED",
        "PLAZO DE PAGO",
        "OBSERVACIONES",
        "PUBLICA EN CARTILLA",
      ],
      [
        "Sanatorio Oeste Ficticio",
        "30-11223344-5",
        "EC-RG",
        "PS100-PS200-PS300",
        "FECLIBA",
        "GBA OESTE",
        "BUENOS AIRES",
        "101",
        "20001",
        "sanatoriooeste",
        "30",
        "",
        "SI",
      ],
      [
        "Asociación Anestesia Ficticia",
        "30998877661",
        "NO",
        "PS200-PS300",
        "",
        "CABA",
        "CIUDAD AUTOMONA DE BUENOS AIRES",
        "102",
        "20002",
        "anestesiafict",
        "60",
        "NO PUBLICA",
        "NO",
      ],
      [
        "Clínica Norte Ficticia",
        "30-22334455-6",
        "EC -MT-RG",
        "NO",
        "BASA",
        "NORTE",
        "MENDOZA",
        "103",
        "NO",
        "clinicanorte",
        "45",
        "",
        "",
      ],
    ],
  },
  {
    nombre: "FECLIBA",
    filas: [
      ["DISTRITO III", "PRESTADOR NOMBRE DE FANTASIA", "CUIT", "RAZON SOCIAL"],
      ["1", "No Debe Entrar FECLIBA", "30554433221", "NO DEBE ENTRAR S.A."],
    ],
  },
  {
    nombre: "ACLINOR",
    filas: [
      ["razon_social", "direccion", "Zona", "Localidad", "Provincia"],
      ["No Debe Entrar ACLINOR", "Av. Ficticia 100", "CENTRO", "Córdoba", "CORDOBA"],
    ],
  },
];

const parseado = parsearExcelPrestadores(hojasRelevamiento);
check(parseado.resumen.total === 3, "Relevamiento importa solo las 3 filas de PRESTADORES");
check(parseado.resumen.desdePrestadores === 3, "desdePrestadores = 3");
check(parseado.resumen.feclibaNuevos === 0 && parseado.resumen.feclibaEnriquecidos === 0 && parseado.resumen.aclinor === 0,
  "FECLIBA y ACLINOR se ignoran en el parser de Relevamiento");
check(parseado.resumen.avisos.length === 0, "no emite avisos por FECLIBA/ACLINOR");
check(
  parseado.filas.find((p) => p.nombre === "Asociación Anestesia Ficticia")?.publicaEnCartilla === false,
  "marca publicaEnCartilla = false desde columna opcional",
);
check(
  parseado.filas.find((p) => p.nombre === "Clínica Norte Ficticia")?.publicaEnCartilla === true,
  "celda vacía de publicaEnCartilla queda en true",
);
check(
  parseado.filas.find((p) => p.nombre === "Sanatorio Oeste Ficticio")?.codigoPrestador === "101",
  "toma la segunda columna PRESTADOR como código",
);

// 3. Búsqueda, filtros (incluido publica) y ordenamiento de Relevamiento
{
  const opciones = extraerOpcionesFiltros(parseado.filas);
  check(opciones.haySinRed === true, "detecta prestadores sin red");
  check(opciones.redes.includes("FECLIBA") && opciones.redes.includes("BASA"), "extrae redes");

  const porCuitSinGuion = filtrarYOrdenarPrestadores(parseado.filas, { ...FILTROS_INICIALES, texto: "30112233445" }, "nombre-asc");
  check(porCuitSinGuion.length === 1 && porCuitSinGuion[0].nombre === "Sanatorio Oeste Ficticio", "busca CUIT sin guiones");

  const porCuitConGuion = filtrarYOrdenarPrestadores(parseado.filas, { ...FILTROS_INICIALES, texto: "30-99887766-1" }, "nombre-asc");
  check(porCuitConGuion.length === 1 && porCuitConGuion[0].nombre === "Asociación Anestesia Ficticia", "busca CUIT con guiones");

  const soloSinRed = filtrarYOrdenarPrestadores(parseado.filas, { ...FILTROS_INICIALES, red: FILTRO_SIN_RED }, "nombre-asc");
  check(soloSinRed.length === 1 && soloSinRed[0].nombre === "Asociación Anestesia Ficticia", "filtra por Sin red");

  const noPublica = filtrarYOrdenarPrestadores(parseado.filas, { ...FILTROS_INICIALES, publica: "no" }, "nombre-asc");
  check(noPublica.length === 1 && noPublica[0].nombre === "Asociación Anestesia Ficticia", "filtra publica = no");

  const siPublica = filtrarYOrdenarPrestadores(parseado.filas, { ...FILTROS_INICIALES, publica: "si" }, "nombre-asc");
  check(siPublica.length === 2, "filtra publica = si");

  const porPlazo = filtrarYOrdenarPrestadores(parseado.filas, FILTROS_INICIALES, "plazo");
  check(porPlazo[0].plazoPago === "30" && porPlazo[1].plazoPago === "45" && porPlazo[2].plazoPago === "60", "ordena por plazo numérico");
}

// 4. Exportación ABM de Relevamiento y validación suave de CBU
{
  check(avisoCbu("") === null, "CBU vacío no avisa");
  check(avisoCbu("0110000000000000000001") === null, "CBU de 22 dígitos es válido");
  check(avisoCbu("0110000000") !== null, "CBU incompleto muestra aviso");

  const registros: RegistroAbm[] = [
    {
      id: 1,
      prestadorId: 10,
      tipo: "ALTA",
      codigoPrestador: "777",
      convenio: "88888",
      prestadorNombre: "Clínica Nueva Ficticia",
      cuit: "30-77665544-3",
      cambios: [
        { campo: "Nombre", antes: null, despues: "Clínica Nueva Ficticia" },
        { campo: "Banco", antes: null, despues: "Banco Ficticio" },
      ],
      resumen: "Nombre: Clínica Nueva Ficticia | Banco: Banco Ficticio",
      usuarioNombre: "Admin Pruebas",
      creadoEn: "2026-12-15T15:00:00Z",
    },
    {
      id: 2,
      prestadorId: 10,
      tipo: "MODIFICACION",
      codigoPrestador: "777",
      convenio: "88888",
      prestadorNombre: "Clínica Nueva Ficticia",
      cuit: "30-77665544-3",
      cambios: [
        { campo: "Correo · Facturación", antes: "a@ficticio.test", despues: "b@ficticio.test" },
        { campo: "Teléfonos", antes: "11-1111", despues: "11-2222" },
      ],
      resumen: "Correo · Facturación: a@ficticio.test → b@ficticio.test | Teléfonos: 11-1111 → 11-2222",
      usuarioNombre: "Admin Pruebas",
      creadoEn: "2026-12-16T15:00:00Z",
    },
  ];

  check(filtrarRegistrosAbm(registros, { tipo: "MODIFICACION", desde: "", hasta: "" }).length === 1, "filtra ABM por tipo");
  check(filtrarRegistrosAbm(registros, { tipo: "TODOS", desde: "2026-12-16", hasta: "2026-12-16" }).length === 1, "filtra ABM por fecha AR");

  const excel = armarFilasExcelAbm(registros);
  check(excel.resumen.length === 2 && excel.detalle.length === 4, "armarFilasExcelAbm genera 2 solapas correctas");
}

// 5. Parser de Cartilla médica y Farmacias
const hojasCartilla: HojaExcel[] = [
  {
    nombre: "PENSANDO - BIENESTAR 2026",
    filas: [
      [
        "razon_social",
        "CUIT",
        "Rubro",
        "Tipo de Servicio",
        "Especialidad",
        "direccion",
        "Zona",
        "Localidad",
        "Provincia",
        "telefono1",
        "telefono 2",
        "Plan BIENESTAR",
        "Plan PENSANDO ",
        "Red",
      ],
      // Dos servicios distintos en la misma sede -> 1 sola sede con 2 servicios
      [
        "Sanatorio Oeste Ficticio (Sede Central) - GRUPO BASA",
        "",
        "CENTROS DE DIAGNOSTCO Y TRATAMIENTO",
        "DIAGNOSTICO",
        "ECOGRAFIA",
        "Av. Rivadavia 1000",
        "GBA OESTE",
        "Morón",
        "BUENOS AIRES",
        "011-4000-1111",
        "WhatsApp 11-9999-0000",
        "EC-RG",
        "PS100-PS200",
        "FECLIBA",
      ],
      [
        "Sanatorio Oeste Ficticio (Sede Central) - GRUPO BASA",
        "",
        "CENTROS DE DIAGNOSTCO Y TRATAMIENTO",
        "DIAGNOSTICO",
        "RADIOLOGIA",
        "Av. Rivadavia 1000",
        "GBA OESTE",
        "Morón",
        "BUENOS AIRES",
        "011-4000-1111",
        "",
        "EC-RG",
        "PS100-PS200",
        "FECLIBA",
      ],
      // Duplicado exacto de servicio -> se deduplica
      [
        "Sanatorio Oeste Ficticio (Sede Central) - GRUPO BASA",
        "",
        "CENTROS DE DIAGNOSTICO Y TRATAMIENTO",
        "DIAGNOSTICO",
        "ECOGRAFIA",
        "Av. Rivadavia 1000",
        "GBA OESTE",
        "Morón",
        "BUENOS AIRES",
        "011-4000-1111",
        "",
        "EC-RG",
        "PS100-PS200",
        "FECLIBA",
      ],
      // Typo menor para probar match por similitud (BAUSTISTA vs BAUTISTA)
      [
        "Sanatorio San Juan Baustista",
        "",
        "SANATORIOS Y CLINICAS",
        "INTERNACION",
        "CLINICA MEDICA",
        "Calle 200",
        "CABA",
        "Caballito",
        "CIUDAD AUTOMONA DE BUENOS AIRES",
        "011-4000-2222",
        "",
        "NO",
        "PS200",
        "DIRECTA",
      ],
      // Miembro de red centralizada (FOCIBA) -> hereda CUIT de la red madre
      [
        "Consultorio Odontológico Inventado",
        "",
        "ODONTOLOGIA",
        "CONSULTORIO",
        "ORTODONCIA",
        "Av. Siempreviva 742",
        "CABA",
        "Palermo",
        "CABA",
        "011-4000-3333",
        "",
        "EC-RG",
        "PS100",
        "FOCIBA",
      ],
      // Miembro de red NO centralizada (FECLIBA) sin match individual -> NO debe heredar CUIT de otro miembro
      [
        "Policlínico Totalmente Nuevo Inventado",
        "",
        "CONSULTORIOS EXTERNOS",
        "AMBULATORIO",
        "CARDIOLOGIA",
        "Calle 300",
        "GBA SUR",
        "Quilmes",
        "BUENOS AIRES",
        "011-4000-4444",
        "",
        "EC-RG",
        "PS100",
        "FECLIBA",
      ],
      // Sede que ya trae CUIT propio en el archivo
      [
        "Instituto Con Cuit Archivo",
        "30-66778899-0",
        "CONSULTORIOS EXTERNOS",
        "AMBULATORIO",
        "DERMATOLOGIA",
        "Calle 400",
        "CENTRO",
        "Córdoba",
        "CORDOBA",
        "351-4000-5555",
        "",
        "EC",
        "PS300",
        "DIRECTA",
      ],
    ],
  },
  {
    nombre: "FARMACIAS",
    filas: [
      [
        "razon_social",
        "Localidad",
        "direccion",
        "telefono1",
        "Provincia",
        "Planes PENSANDO",
        "Planes BIENESTAR SALUD",
        "RED",
      ],
      [
        "Farmacia del Sol Ficticia",
        "Caballito",
        "Av. Acoyte 100 -CP: 1405 -Tel:",
        "011-4000-6666",
        "CIUDAD AUTOMONA DE BUENOS AIRES",
        "TODOS",
        "TODOS",
        "FARMANEXUS",
      ],
      // Duplicada -> debe deduplicarse
      [
        "Farmacia del Sol Ficticia",
        "Caballito",
        "Av. Acoyte 100 -CP: 1405 -Tel:",
        "011-4000-6666",
        "CABA",
        "TODOS",
        "TODOS",
        "FARMANEXUS",
      ],
      [
        "Farmacia Directa Inventada",
        "Lomas",
        "Calle Falsa 55 -CP: 1832",
        "011-4000-7777",
        "BUENOS AIRES",
        "PS100",
        "NO",
        "DIRECTA",
      ],
    ],
  },
];

const cartillaParseada = parsearExcelCartilla(hojasCartilla);
check(cartillaParseada.resumen.filasMedicasOriginales === 7, "cartilla: cuenta 7 filas médicas originales");
check(cartillaParseada.resumen.sedesMedicas === 5, "cartilla: agrupa en 5 sedes médicas únicas");
check(cartillaParseada.sedesMedicas[0].servicios.length === 2, "cartilla: deduplica servicios (incluye typo DIAGNOSTCO)");
check(
  cartillaParseada.sedesMedicas[0].servicios[0].rubro === "CENTROS DE DIAGNOSTICO Y TRATAMIENTO",
  "cartilla: normaliza rubro con typo DIAGNOSTCO",
);
check(cartillaParseada.resumen.farmacias === 2, "cartilla: deduplica farmacias (3 -> 2)");
check(
  cartillaParseada.farmacias[0].direccion === "Av. Acoyte 100 -CP: 1405",
  "cartilla: limpia sufijo vacío -Tel: en dirección de farmacia",
);
check(
  cartillaParseada.farmacias[0].provincia === "Ciudad Autónoma de Buenos Aires",
  "cartilla: normaliza provincia en farmacias",
);

// 6. Cruce determinístico de CUITs (archivo + individual + similitud + herencia de Red madre + sin falsos)
const prestadoresBaseCruce: Prestador[] = [
  {
    ...parseado.filas[0],
    id: 10,
    orden: 0,
    nombre: "Sanatorio Oeste Ficticio",
    cuit: "30-11223344-5",
    cuitDigitos: "30112233445",
    provincia: "Buenos Aires",
    red: "FECLIBA",
    editadoManualmente: false,
    actualizadoEn: null,
  },
  {
    ...parseado.filas[0],
    id: 20,
    orden: 1,
    nombre: "Sanatorio San Juan Bautista",
    cuit: "30-22223333-4",
    cuitDigitos: "30222233334",
    provincia: "Ciudad Autónoma de Buenos Aires",
    red: null,
    editadoManualmente: false,
    actualizadoEn: null,
  },
  {
    ...parseado.filas[0],
    id: 30,
    orden: 2,
    nombre: "FOCIBA - FEDERACION ODONTOLOGICA CABA",
    cuit: "30-33334444-5",
    cuitDigitos: "30333344445",
    provincia: "Ciudad Autónoma de Buenos Aires",
    red: null,
    editadoManualmente: false,
    actualizadoEn: null,
  },
  {
    ...parseado.filas[0],
    id: 40,
    orden: 3,
    nombre: "PROYECTA MILENIUM S.A.FARMANEXUS",
    cuit: "30-44445555-6",
    cuitDigitos: "30444455556",
    provincia: "Ciudad Autónoma de Buenos Aires",
    red: null,
    editadoManualmente: false,
    actualizadoEn: null,
  },
];

const cruce = completarCuitsCartilla(
  [...cartillaParseada.sedesMedicas, ...cartillaParseada.farmacias],
  prestadoresBaseCruce,
);
check(cruce.resumen.archivo === 1, "cruce: conserva 1 CUIT del archivo");
check(cruce.resumen.individual === 2, "cruce: resuelve 2 matches individuales (exacto + similitud por typo)");
check(cruce.resumen.red === 2, "cruce: hereda 2 CUITs de Red madre (FOCIBA y FARMANEXUS)");
check(cruce.resumen.sinCuit === 2, "cruce: deja 2 sin CUIT (FECLIBA sin match y farmacia directa)");

const medOeste = cruce.sedes.find((s) => s.razonSocial.includes("Oeste Ficticio"))!;
check(medOeste.cuitOrigen === "individual" && medOeste.prestadorId === 10, "cruce: match exacto limpiando paréntesis/sufijo vincula prestadorId=10");

const medTypo = cruce.sedes.find((s) => s.razonSocial.includes("Baustista"))!;
check(medTypo.cuitOrigen === "individual" && medTypo.cuit === "30-22223333-4", "cruce: similitud atrapa typo Baustista/Bautista");

const medFociba = cruce.sedes.find((s) => s.razonSocial.includes("Odontológico"))!;
check(medFociba.cuitOrigen === "red" && medFociba.cuit === "30-33334444-5", "cruce: FOCIBA hereda CUIT de red madre");

const medFeclibaNuevo = cruce.sedes.find((s) => s.razonSocial.includes("Policlínico Totalmente Nuevo"))!;
check(medFeclibaNuevo.cuit === null && medFeclibaNuevo.cuitOrigen === null, "cruce: FECLIBA sin match individual NO hereda CUIT ajeno");

const farmaNexus = cruce.sedes.find((s) => s.razonSocial.includes("del Sol"))!;
check(farmaNexus.cuitOrigen === "red" && farmaNexus.cuit === "30-44445555-6", "cruce: FARMANEXUS hereda CUIT de PROYECTA MILENIUM S.A.FARMANEXUS");

// 7. Filtros en cascada y búsqueda de Cartilla médica y Farmacias
{
  const medicas = cruce.sedes.filter((s) => s.tipo === "medica");
  const farmacias = cruce.sedes.filter((s) => s.tipo === "farmacia");

  const opMed = extraerOpcionesCartillaMedica(medicas, { rubro: "ODONTOLOGIA" });
  check(opMed.especialidades.length === 1 && opMed.especialidades[0] === "ORTODONCIA", "opciones médicas filtran especialidades por rubro");

  const porEsp = filtrarYOrdenarCartillaMedica(
    medicas,
    { ...FILTROS_MEDICA_INICIALES, especialidad: "RADIOLOGIA" },
    "nombre-asc",
  );
  check(porEsp.length === 1 && porEsp[0].razonSocial.includes("Oeste"), "filtra sedes médicas por especialidad");

  const porTextoEsp = filtrarYOrdenarCartillaMedica(
    medicas,
    { ...FILTROS_MEDICA_INICIALES, texto: "ecografia 30112233445" },
    "nombre-asc",
  );
  check(porTextoEsp.length === 1, "busca combinando especialidad + CUIT sin guiones");

  const opFarm = extraerOpcionesFarmacias(farmacias, { provincia: "Buenos Aires" });
  check(opFarm.localidades.length === 1 && opFarm.localidades[0] === "Lomas", "opciones farmacias filtran localidades por provincia");

  const soloFn = filtrarYOrdenarFarmacias(farmacias, { ...FILTROS_FARMACIAS_INICIALES, red: "FARMANEXUS" }, "nombre-asc");
  check(soloFn.length === 1 && soloFn[0].razonSocial.includes("del Sol"), "filtra farmacias por red");

  const soloBs = filtrarYOrdenarFarmacias(farmacias, { ...FILTROS_FARMACIAS_INICIALES, entidad: "bienestar" }, "nombre-asc");
  check(soloBs.length === 1 && soloBs[0].razonSocial.includes("del Sol"), "filtra farmacias por entidad Bienestar");
}

// 8. Exportación ABM de Cartilla (2 solapas)
{
  const regsCart: RegistroAbmCartilla[] = [
    {
      id: 1,
      sedeId: 100,
      ambito: "medica",
      tipo: "ALTA",
      razonSocial: "Clínica Cartilla Ficticia",
      cuit: "30-11112222-3",
      localidad: "Morón",
      red: "DIRECTA",
      cambios: [{ campo: "Razón social", antes: null, despues: "Clínica Cartilla Ficticia" }],
      resumen: "Razón social: Clínica Cartilla Ficticia",
      usuarioNombre: "Editor Prueba",
      creadoEn: "2026-12-23T14:00:00Z",
    },
    {
      id: 2,
      sedeId: 200,
      ambito: "farmacia",
      tipo: "MODIFICACION",
      razonSocial: "Farmacia Prueba",
      cuit: "30-44445555-6",
      localidad: "Palermo",
      red: "FARMANEXUS",
      cambios: [{ campo: "Teléfono 1", antes: "11-1111", despues: "11-2222" }],
      resumen: "Teléfono 1: 11-1111 → 11-2222",
      usuarioNombre: "Editor Prueba",
      creadoEn: "2026-12-23T16:00:00Z",
    },
  ];

  const soloFarm = filtrarRegistrosAbmCartilla(regsCart, { ambito: "farmacia", tipo: "TODOS", desde: "", hasta: "" });
  check(soloFarm.length === 1 && soloFarm[0].ambito === "farmacia", "filtra ABM cartilla por ámbito farmacia");

  const excelCart = armarFilasExcelAbmCartilla(regsCart);
  check(excelCart.resumen.length === 2 && excelCart.resumen[0]["Ámbito"] === "Cartilla médica", "excel ABM cartilla solapa ABM");
  check(excelCart.detalle.length === 2 && excelCart.detalle[1]["Campo"] === "Teléfono 1", "excel ABM cartilla solapa Detalle por campo");
}

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
