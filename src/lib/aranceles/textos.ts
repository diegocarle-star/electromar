export const TEXTOS = {
  titulo: "Aranceles y convenios",
  volverInicio: "← Volver al inicio",
  sinAccesoTitulo: "No tenés acceso a Aranceles y convenios",
  sinAccesoDetalle:
    "Esta herramienta está habilitada solo para las personas autorizadas de auditoría y administración. Si necesitás usarla, pedile a un administrador que te la asigne desde Usuarios.",

  subtituloPiloto:
    "Consulta por prestador, período de prestación y práctica. Si un mes no tiene archivo nuevo, se muestra automáticamente el último arancel vigente anterior.",

  regiones: {
    TODAS: "Todas las regiones",
    AMBA: "AMBA",
    CORDOBA: "Córdoba",
    MENDOZA: "Mendoza",
  },

  periodos: [
    { valor: "2026-09-01", etiqueta: "Sep 2026" },
    { valor: "2026-10-01", etiqueta: "Oct 2026" },
    { valor: "2026-11-01", etiqueta: "Nov 2026" },
    { valor: "2026-12-01", etiqueta: "Dic 2026" },
    { valor: "", etiqueta: "Último disponible" },
  ] as const,

  origenEtiqueta: {
    excel: "Excel",
    pdf: "PDF",
    docx: "Word",
    manual: "Manual",
  },

  filtros: {
    region: "Región",
    prestador: "Prestador / Convenio",
    todosLosConvenios: "Todos los convenios (buscar por práctica)",
    periodo: "Período a auditar",
    buscarPlaceholder: "Código (ej. 420101) o práctica (ej. ecografía abdominal)…",
    buscarBoton: "Buscar",
    soloSinCodigo: "Solo sin código PMO",
    limpiar: "Limpiar filtros",
  },

  tabla: {
    codigo: "Código",
    descripcion: "Práctica / Descripción",
    importe: "Importe / Estado",
    vigencia: "Vigencia y origen",
    prestador: "Prestador",
    sinCodigoChip: "Sin código",
    sinImporte: "—",
    revisionManualChip: "Revisar original",
    arrastreChip: "Arrastre",
  },

  vacios: {
    sinLote: "Todavía no hay aranceles cargados en la base.",
    sinLoteAdmin: "Usá «Importar JSON» para subir el archivo generado por el extractor de convenios.",
    elegirOEscribir: "Elegí un prestador o escribí al menos 2 letras para buscar una práctica en todos los convenios.",
    sinResultados: "No encontramos prácticas con esos filtros.",
    sinVigenciaAnterior:
      "Este convenio no tiene archivos cargados para ese período ni anteriores.",
  },

  noCargados: {
    titulo: "No cargados en este piloto",
    pendientesBp: "Pendientes por archivos separados Bienestar vs. Pensando",
    excluidos: "Excluidos (FECLIBA, en gestión, revisión)",
    sinAranceles: "Sin aranceles 2025/2026 en Drive",
  },

  importar: {
    abrir: "Importar JSON",
    cerrar: "Cerrar importador",
    titulo: "Importar lote de aranceles (.json)",
    ayuda:
      "Subí el archivo aranceles_piloto_*.json generado localmente. Cada convenio se reemplaza de forma independiente con sus vigencias e ítems.",
    botonSubir: "Iniciar importación",
    importando: "Importando convenios…",
    exito: "Importación completada correctamente.",
    errorArchivo: "Elegí un archivo .json válido generado por el extractor.",
  },

  erroresRpc: {
    no_autorizado: "No tenés permiso para realizar esta acción.",
    lote_no_encontrado: "No encontramos el lote de importación.",
    convenio_invalido: "El formato del convenio no es válido.",
    nombre_invalido: "El nombre del convenio no es válido.",
    region_invalida: "La región debe ser AMBA, CORDOBA o MENDOZA.",
    periodo_invalido: "El período debe tener formato YYYY-MM.",
    tipo_origen_invalido: "El tipo de origen debe ser excel, pdf, docx o manual.",
    archivo_invalido: "El nombre de archivo no es válido.",
    fecha_invalida: "La fecha de corte no es válida.",
    generico: "Ocurrió un error al consultar o guardar los aranceles. Intentá de nuevo.",
  } as Record<string, string>,
};
