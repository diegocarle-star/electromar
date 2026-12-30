// Claves de las notificaciones del día: funciones puras (sin base ni red),
// probadas en pruebas/novedades. Sin "server-only".
//
// Los avisos no existen como filas (se calculan al abrir la pantalla), así que
// cada uno tiene una clave que dice QUÉ es y CUÁNDO vuelve a ser nuevo. Cuando
// alguien lo abre (o toca "Marcar leída"), la clave se guarda en avisos_leidos
// y el aviso deja de salir en la tarjeta y en la campana. Si cambia lo que
// importa (otro plazo, una nueva fecha límite, otro año), la clave cambia y el
// aviso vuelve como nuevo, a propósito.
//
// Las claves NO llevan títulos ni motivos: solo números, fechas y, en los
// cumpleaños, el nombre (que ya se ve en la tarjeta).
// Comunicados, consultas y mensajes de tareas no usan claves: ya tienen su
// propia forma de "leído".

type TareaParaClave = { id: number; venceEn: string; habilitadaHasta?: string | null };

// Mismo formato siempre, venga la fecha como venga de la base.
const instante = (fecha: string) => new Date(fecha).toISOString();

// Por vencer: contra la fecha límite que corre (la nueva, si la habilitaron).
export const claveTareaPorVencer = (t: TareaParaClave) =>
  `tarea:${t.id}:por_vencer:${instante(t.habilitadaHasta || t.venceEn)}`;

// Vencida: desde cuándo está así. Mientras la nueva fecha sigue vigente cuenta
// la original (para los admins no es un aviso nuevo); si la nueva también pasó,
// cuenta esa: la tarea se volvió a bloquear y el aviso vuelve aunque se hubiera
// leído el anterior.
export function claveTareaVencida(t: TareaParaClave, ahora: Date): string {
  const hasta = t.habilitadaHasta ? new Date(t.habilitadaHasta).getTime() : null;
  const desde = hasta !== null && ahora.getTime() > hasta ? (t.habilitadaHasta as string) : t.venceEn;
  return `tarea:${t.id}:vencida:${instante(desde)}`;
}

// "Te la habilitaron hasta …" (solo para quien la tiene asignada).
export const claveTareaHabilitada = (t: TareaParaClave) =>
  `tarea:${t.id}:habilitada:${instante(t.habilitadaHasta || t.venceEn)}`;

// "X completó Y tarde" (admins): una sola vez por tarea.
export const claveTareaTarde = (t: { id: number }) => `tarea:${t.id}:tarde`;

// Efemérides: una vez por año. `hoy` = "AAAA-MM-DD" de Argentina.
export const claveEfemeride = (id: number, hoy: string) => `efemeride:${id}:${hoy.slice(0, 4)}`;

// Cumpleaños de otro: el día y el nombre (la función de la base no devuelve
// ningún id, a propósito). El nombre se corta para no pasar los 200 caracteres.
export const claveCumple = (hoy: string, nombre: string) => `cumple:${hoy}:${[...nombre].slice(0, 150).join("")}`;

// El propio ("¡Feliz cumpleaños!"): una vez por año.
export const claveCumplePropio = (hoy: string) => `cumple-propio:${hoy.slice(0, 4)}`;

export const claveHoraExtra = (id: number, tipo: string, instanteIso: string) =>
  `hora-extra:${id}:${tipo}:${instante(instanteIso)}`;

// Inasistencias (solo para quien avisó): `tipo` es el estado en que se resolvió
// ("justificada" / "no_justificada") o "certificado" si le pidieron el
// certificado; `instanteIso` es cuándo pasó (resuelta_en o certificado_pedido_en),
// así que un pedido nuevo o una decisión cambiada vuelven a avisar. Sin motivos.
export const claveInasistencia = (id: number, tipo: string, instanteIso: string) =>
  `inasistencia:${id}:${tipo}:${instante(instanteIso)}`;

// Permisos por horas: mismo criterio y mismo prefijo que las inasistencias (así
// pasa el control de la base). `tipo`: "aprobado", "rechazado" o "comprobante".
export const clavePermisoHoras = (id: number, tipo: string, instanteIso: string) =>
  `inasistencia:permiso-${id}:${tipo}:${instante(instanteIso)}`;

// Vacaciones (solo para el dueño): el estado y `resuelto_en`, así que una
// cancelación posterior a la aprobación vuelve a avisar. Sin fechas del pedido.
export const claveVacaciones = (id: number, estado: string, instanteIso: string) =>
  `vacaciones:${id}:${estado}:${instante(instanteIso)}`;

// La misma regla que el check de la base (avisos_leidos.clave).
const FORMATO = /^(tarea|efemeride|cumple|cumple-propio|hora-extra|inasistencia|vacaciones):/;
export const MAXIMO_CLAVES = 100;

export function esClaveAviso(clave: unknown): clave is string {
  if (typeof clave !== "string") return false;
  const largo = [...clave].length;
  return largo >= 1 && largo <= 200 && !/[\r\n]/.test(clave) && FORMATO.test(clave);
}
