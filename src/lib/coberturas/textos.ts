// Textos visibles de "Coberturas especiales", todos juntos para poder
// cambiarlos fácil. Sin "server-only": los usan también los componentes del
// navegador. En la base van los códigos; acá, los nombres.

// Programas de cada afiliado (reemplazan a las hojas del Excel).
export const PROGRAMAS = [
  "diabetes",
  "anticonceptivos",
  "discapacidad",
  "hiv",
  "oncologia",
  "otras",
  "cobertura_70_40",
] as const;
export type Programa = (typeof PROGRAMAS)[number];
export const NOMBRE_PROGRAMA: Record<Programa, string> = {
  diabetes: "Diabetes",
  anticonceptivos: "Anticonceptivos",
  discapacidad: "Discapacidad",
  hiv: "HIV",
  oncologia: "Oncología",
  otras: "Otras",
  cobertura_70_40: "Cobertura 70/40",
};

// Circuito de compra y entrega de cada afiliado.
export const CIRCUITOS = ["estandar", "richardet", "osyc_ec", "bienestar"] as const;
export type Circuito = (typeof CIRCUITOS)[number];
export const NOMBRE_CIRCUITO: Record<Circuito, string> = {
  estandar: "Estándar",
  richardet: "Richardet",
  osyc_ec: "OSYC EC",
  bienestar: "Bienestar",
};

export const CONDICIONES = ["titular", "adherente"] as const;
export type Condicion = (typeof CONDICIONES)[number];
export const NOMBRE_CONDICION: Record<Condicion, string> = {
  titular: "Titular",
  adherente: "Adherente",
};

// ¿La droga se recupera por el SUR?
export const RECUPEROS_SUR = ["si", "no", "condicional"] as const;
export type RecuperoSur = (typeof RECUPEROS_SUR)[number];
export const NOMBRE_RECUPERO_SUR: Record<RecuperoSur, string> = {
  si: "Sí",
  no: "No",
  condicional: "Según el caso",
};

// Estado del formulario de cronicidad (se calcula, no se guarda).
export const ESTADOS_CRONICIDAD = ["vigente", "por_vencer", "vencido", "sin_dato", "sin_formulario"] as const;
export type EstadoCronicidad = (typeof ESTADOS_CRONICIDAD)[number];
export const NOMBRE_ESTADO_CRONICIDAD: Record<EstadoCronicidad, string> = {
  vigente: "Vigente",
  por_vencer: "Por vencer",
  vencido: "Vencido",
  sin_dato: "Sin dato",
  sin_formulario: "Sin formulario",
};

export const TEXTOS = {
  // Aviso fijo: acá sí hay datos de salud, pero no van a ningún otro lado.
  privacidad: "Estos son datos de salud: no los copies a chats, consultas ni tareas.",
  confidencialSinCodigo: "Confidencial",
  // Lugar del DNI de un confidencial en listas y Excel: el DNI solo se ve en la ficha.
  dniOculto: "—",

  // Navegación del módulo
  nombre: "Coberturas especiales",
  navegacion: "Secciones de coberturas especiales",
  padron: "Padrón",
  vencimientos: "Vencimientos",
  vademecum: "Vademécum",
  importar: "Importar",
  nuevoAfiliado: "Nuevo afiliado",
  volverAlPadron: "Volver al padrón",
  volverALaFicha: "Volver a la ficha",
  cancelar: "Cancelar",
  guardando: "Guardando…",
  errorCarga: "No se pudieron cargar los datos. Probá de nuevo en un rato.",

  // Padrón
  bajadaPadron: "Todos los afiliados en un solo lugar, con el estado de su formulario de cronicidad.",
  buscar: "Buscar por DNI, nombre o código",
  filtroPrograma: "Programa",
  filtroEnte: "Ente",
  filtroEntidad: "Entidad",
  filtroEnteSinCompletar: (n: number) => `Ente sin completar (${n})`,
  filtroCircuito: "Circuito",
  todos: "Todos",
  masFiltros: "Más filtros",
  todas: "Todas",
  verInactivos: "Incluir afiliados dados de baja",
  estadoDelFormulario: "Estado del formulario",
  mostrando: (n: number, total: number) => `Mostrando ${n} de ${total} ${total === 1 ? "afiliado" : "afiliados"}.`,
  sinResultados: "No hay afiliados con esos filtros.",
  padronVacio: "Todavía no hay afiliados cargados. Podés cargar el primero con “Nuevo afiliado”.",
  exportar: "Descargar Excel",
  exportando: "Preparando…",
  errorExcel: "No se pudo armar el Excel. Probá de nuevo.",
  columnaAfiliado: "Afiliado",
  columnaDni: "DNI",
  columnaEnteEntidad: "Ente / Entidad",
  columnaCircuito: "Circuito",
  columnaProgramas: "Programas",
  columnaFormulario: "Formulario de cronicidad",
  dadoDeBaja: "De baja",
  sinProgramas: "Sin programas",
  sinEnte: "Sin ente",

  // Vencimientos
  bajadaVencimientos: "Los formularios de cronicidad que hay que renovar. Vencen a los 6 meses de su fecha.",
  tituloVencidos: "Vencidos",
  tituloPorVencer: "Por vencer (30 días o menos)",
  tituloSinDato: "Sin dato: figura “SI” pero sin fecha",
  tituloSinFormulario: "Sin formulario",
  vacioSeccion: "No hay afiliados en esta situación.",
  todoAlDia: "No hay formularios vencidos ni por vencer.",
  vencioHace: (dias: number) => (dias === 1 ? "Venció ayer" : `Venció hace ${dias} días`),
  venceEn: (dias: number) => (dias === 0 ? "Vence hoy" : dias === 1 ? "Vence mañana" : `Vence en ${dias} días`),
  venceElDia: (fecha: string) => `Vence el ${fecha}`,
  franjaTitulo: (n: number) =>
    n === 1
      ? "Tenés 1 formulario de cronicidad vencido o por vencer"
      : `Tenés ${n} formularios de cronicidad vencidos o por vencer`,
  franjaBajada: "Mirá la bandeja para ver de quiénes son.",
  franjaBoton: "Ver la bandeja",

  // Ficha
  fichaDatos: "Datos",
  fichaProgramas: "Programas",
  fichaFormulario: "Formulario de cronicidad",
  fichaMedicacion: "Medicación habitual",
  editarDatos: "Editar datos",
  campoDni: "DNI",
  campoCuil: "CUIL",
  campoCuilTitular: "CUIL del titular",
  campoApellidoNombre: "Apellido y nombre",
  campoCondicion: "Condición",
  campoEnte: "Ente",
  campoEntidad: "Entidad",
  campoPlan: "Plan",
  campoProvincia: "Provincia",
  campoLocalidad: "Localidad",
  campoCircuito: "Circuito",
  campoLugarRetiro: "Lugar de retiro",
  campoNotas: "Notas",
  campoEstado: "Estado",
  sinCargar: "Sin cargar",
  afiliadoActivo: "Activo",
  afiliadoDeBaja: "Dado de baja",
  confidencialAviso: "Afiliado confidencial: en listas, bandeja y Excel se muestra solo con su código.",
  codigoConfidencial: "Código confidencial",
  esConfidencial: "Es confidencial (se muestra con un código en vez del nombre)",
  porcentaje: "Porcentaje que cubre",
  diagnostico: "Diagnóstico",
  sinDatoAviso: "Figura “SI” en el Excel, pero sin fecha. Cargá el formulario para completarlo.",
  pendienteAutorizacion: "Pendiente de autorización",

  // Alta y edición
  tituloNuevo: "Nuevo afiliado",
  tituloEditar: "Editar datos",
  guardarAfiliado: "Guardar afiliado",
  ayudaDni: "Sin puntos, de 7 u 8 números.",
  ayudaCuil: "Opcional. 11 números; tiene que ser del mismo DNI.",
  sinCondicion: "Sin indicar",
  sinEnteElegido: "Sin ente",
  elegiPrimeroEnte: "Elegí primero el ente",
  sinEntidadElegida: "Sin entidad",
  ayudaEnteEntidad: "La entidad depende del ente. Si elegís Eminente, queda la entidad Pensando.",
  avisoEnteSinCompletar: "Falta elegir el ente de esta entidad.",
  activoCasilla: "Afiliado activo (si lo desmarcás, queda de baja y no cuenta en los avisos)",
  programasAyuda: "Marcá los programas en los que está el afiliado.",

  // Medicación
  sinMedicacion: "Todavía no hay medicación cargada.",
  agregarMedicacion: "Agregar medicación",
  editarMedicacion: "Editar medicación",
  campoDroga: "Droga del vademécum (opcional)",
  sinDroga: "Sin droga del vademécum",
  campoDescripcion: "Medicación",
  campoCantidad: "Cantidad por mes (opcional)",
  guardarMedicacion: "Guardar medicación",
  medicacionGuardada: "Medicación guardada.",
  quitar: "Quitar",
  editar: "Editar",
  confirmarQuitar: "Se borra esta línea de la medicación habitual y no queda registro. ¿Seguro?",
  siQuitar: "Sí, quitar",
  medicacionQuitada: "Medicación quitada.",
  cantidadPorMes: (n: number) => `${n.toLocaleString("es-AR")} por mes`,

  // Vademécum
  bajadaVademecum: "Las drogas con su recupero por el SUR y precios de referencia, más las droguerías.",
  tituloDrogas: "Drogas",
  tituloDroguerias: "Droguerías",
  agregarDroga: "Agregar droga",
  editarDroga: "Editar droga",
  guardarDroga: "Guardar droga",
  campoNombre: "Nombre",
  campoPresentacion: "Presentación",
  campoRecuperoSur: "Recupero por el SUR",
  campoPermiteAlternativo: "Permite alternativo",
  campoPrecioGuia: "Precio guía",
  campoPrecioMisValidaciones: "Precio Mis Validaciones",
  campoActivo: "Activo",
  sinPrecio: "Sin precio",
  agregar: "Agregar",
  guardar: "Guardar",
  guardado: "Guardado.",
  nuevaDrogueria: "Nueva droguería",
  catalogoVacio: "Todavía no hay nada cargado.",
  si: "Sí",
  no: "No",
  inactivo: "Inactivo",
};

// Lo que ve la persona por cada código que devuelve la base (RPC cob_*).
// Ningún código puede estar contenido en otro: se buscan por texto.
export const ERRORES_COBERTURAS: Record<string, string> = {
  no_autorizado: "No tenés permiso para gestionar coberturas especiales.",
  datos_invalidos: "Faltan datos o hay alguno que no corresponde. Recargá la página y probá de nuevo.",
  // Afiliados
  dni_invalido: "El DNI tiene que tener 7 u 8 números, sin puntos.",
  dni_repetido: "Ya hay un afiliado con ese DNI.",
  cuil_invalido: "El CUIL no es válido: revisá los 11 números.",
  cuil_no_coincide: "El CUIL no corresponde a ese DNI.",
  cuil_titular_invalido: "El CUIL del titular no es válido: revisá los 11 números.",
  nombre_afiliado_invalido: "Escribí el apellido y nombre (de 2 a 120 caracteres, en una línea).",
  codigo_invalido: "Un afiliado confidencial necesita su código (letras y números, sin espacios); si no es confidencial, va sin código.",
  condicion_invalida: "Elegí titular o adherente.",
  circuito_invalido: "Elegí uno de los circuitos de la lista.",
  obra_social_no_encontrada: "No encontramos esa obra social.",
  plan_invalido: "El plan es muy largo (máximo 60 caracteres, en una línea).",
  provincia_invalida: "La provincia es muy larga (máximo 60 caracteres, en una línea).",
  localidad_invalida: "La localidad es muy larga (máximo 80 caracteres, en una línea).",
  lugar_retiro_invalido: "El lugar de retiro es muy largo (máximo 120 caracteres, en una línea).",
  notas_largas: "Las notas son muy largas (máximo 1000 caracteres).",
  programa_invalido: "Elegí uno de los programas de la lista.",
  programa_repetido: "Ese programa ya está cargado.",
  diagnostico_invalido: "El diagnóstico es muy largo (máximo 200 caracteres, en una línea).",
  porcentaje_invalido: "El porcentaje va solo en la cobertura 70/40, de 1 a 100.",
  afiliado_no_encontrado: "No encontramos ese afiliado.",
  // Formularios de cronicidad
  fecha_invalida: "Elegí la fecha del formulario (desde el año 2000).",
  fecha_futura: "La fecha del formulario no puede ser posterior a hoy.",
  // Medicación habitual
  descripcion_invalida: "Escribí la medicación (de 2 a 200 caracteres, en una línea).",
  cantidad_invalida: "La cantidad por mes tiene que ser mayor a 0 y hasta 1000.",
  medicacion_no_encontrada: "No encontramos esa medicación. Recargá la página.",
  droga_no_encontrada: "No encontramos esa droga en el vademécum.",
  // Catálogos
  nombre_invalido: "Escribí el nombre (de 2 a 80 caracteres en catálogos, 120 en drogas, en una línea).",
  nombre_repetido: "Ya hay uno con ese nombre.",
  presentacion_invalida: "La presentación es muy larga (máximo 120 caracteres, en una línea).",
  recupero_sur_invalido: "Elegí si se recupera por el SUR: sí, no o según el caso.",
  precio_invalido: "El precio tiene que ser un número mayor a 0.",
  droga_repetida: "Esa droga, con esa presentación, ya está en el vademécum.",
  drogueria_no_encontrada: "No encontramos esa droguería.",
};

export const ERROR_GENERICO = "No se pudo guardar. Probá de nuevo en un rato.";
