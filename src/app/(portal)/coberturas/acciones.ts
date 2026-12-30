"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirCoberturas } from "@/lib/auth";
import { parsearNumero } from "@/lib/coberturas/padron";
import { codigoErrorFormulario, mensajeErrorFormulario } from "@/lib/coberturas/formularios/textos";
import { codigoDeErrorEnteEntidad, ERRORES_ENTE_ENTIDAD } from "@/lib/coberturas/ente-entidad-textos";
import { codigoErrorAlfaBeta, ERRORES_ALFABETA } from "@/lib/coberturas/alfabeta-tipos";
import { ERRORES_COBERTURAS, ERROR_GENERICO, RECUPEROS_SUR } from "@/lib/coberturas/textos";
import {
  codigoDeError,
  rutaVolverCoberturas,
  validarAfiliado,
  validarMedicacion,
  type FormularioAfiliado,
} from "@/lib/coberturas/validar";

// Acciones de Coberturas especiales (datos de salud). Todas arrancan con
// exigirCoberturas() (el permiso, no ser admin), revisan los datos con las
// mismas funciones que los formularios y llaman a las RPC cob_*, que vuelven a
// controlar todo. Nunca se loguea nada de los datos: solo el código de error.

export type Resultado = { ok?: boolean; error?: string };

const CODIGOS = Object.keys(ERRORES_COBERTURAS);

// No se exporta: en un archivo "use server", todo lo exportado se puede
// llamar desde el navegador.
function traducirError(funcion: string, error: { message: string; code?: string }): string {
  const codigo = codigoDeError(error.message);
  if (codigo && CODIGOS.includes(codigo)) return ERRORES_COBERTURAS[codigo];
  const codigoEnte = codigoDeErrorEnteEntidad(error.message);
  if (codigoEnte) return ERRORES_ENTE_ENTIDAD[codigoEnte];
  const codigoAb = codigoErrorAlfaBeta(error.message);
  if (codigoAb) return ERRORES_ALFABETA[codigoAb];
  // Códigos del circuito del médico (por ejemplo medicacion_autorizada).
  if (codigoErrorFormulario(error.message)) return mensajeErrorFormulario(error.message);
  console.error(`${funcion} falló:`, error.code ?? "sin código");
  return ERROR_GENERICO;
}

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const esIdONulo = (n: unknown): n is number | null => n === null || esId(n);
const esTexto = (v: unknown): v is string => typeof v === "string";

// --- afiliados ---
// Alta (id null) o edición. Si sale bien, vuelve a la ruta segura indicada o a la ficha.
export async function guardarAfiliado(
  id: number | null,
  datos: FormularioAfiliado,
  volver?: string | null,
): Promise<Resultado> {
  await exigirCoberturas();
  if (!esIdONulo(id)) return { error: ERROR_GENERICO };
  const v = validarAfiliado(datos);
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_guardar_afiliado", { p_id: id, p_datos: v.datos });
  if (error) return { error: traducirError("cob_guardar_afiliado", error) };
  if (!esId(data)) return { error: ERROR_GENERICO };
  const destino = rutaVolverCoberturas(volver) ?? `/coberturas/afiliados/${data}`;
  redirect(destino);
}

// --- medicación habitual ---
export type DatosMedicacion = {
  id: number | null;
  drogaId: number | null;
  descripcion: string;
  cantidadMensual: string;
};

export async function guardarMedicacion(afiliadoId: number, datos: DatosMedicacion): Promise<Resultado> {
  await exigirCoberturas();
  if (!esId(afiliadoId) || !datos || !esIdONulo(datos.id) || !esIdONulo(datos.drogaId)) return { error: ERROR_GENERICO };
  const cantidad = parsearNumero(esTexto(datos.cantidadMensual) ? datos.cantidadMensual : "");
  if (cantidad === "invalido") return { error: ERRORES_COBERTURAS.cantidad_invalida };
  const problema = validarMedicacion({ descripcion: datos.descripcion, cantidadMensual: cantidad });
  if (problema) return { error: problema };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_guardar_medicacion", {
    p_id: datos.id,
    p_afiliado_id: afiliadoId,
    p_droga_id: datos.drogaId,
    p_descripcion: datos.descripcion,
    p_cantidad_mensual: cantidad,
    p_baja: false,
  });
  if (error) return { error: traducirError("cob_guardar_medicacion", error) };
  refresh();
  return { ok: true };
}

// La baja borra la línea (decisión en docs/PLAN_COBERTURAS.md).
export async function quitarMedicacion(afiliadoId: number, id: number): Promise<Resultado> {
  await exigirCoberturas();
  if (!esId(afiliadoId) || !esId(id)) return { error: ERROR_GENERICO };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_guardar_medicacion", {
    p_id: id,
    p_afiliado_id: afiliadoId,
    p_droga_id: null,
    p_descripcion: null,
    p_cantidad_mensual: null,
    p_baja: true,
  });
  if (error) return { error: traducirError("cob_guardar_medicacion", error) };
  refresh();
  return { ok: true };
}

// --- catálogos ---
// El catálogo de obras sociales dejó de editarse desde la app (16/12): quedó como dato histórico.
export async function guardarDrogueria(id: number | null, nombre: string, activo: boolean): Promise<Resultado> {
  await exigirCoberturas();
  if (!esIdONulo(id) || !esTexto(nombre) || typeof activo !== "boolean") return { error: ERROR_GENERICO };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_guardar_drogueria", { p_id: id, p_nombre: nombre, p_activo: activo });
  if (error) return { error: traducirError("cob_guardar_drogueria", error) };
  refresh();
  return { ok: true };
}

export type DatosDroga = {
  nombre: string;
  presentacion: string;
  recuperoSur: string;
  permiteAlternativo: boolean;
  precioGuia: string;
  precioMisValidaciones: string;
  activo: boolean;
  alfabetaRegistro?: number | null;
};

export async function guardarDroga(id: number | null, datos: DatosDroga): Promise<Resultado> {
  await exigirCoberturas();
  if (!esIdONulo(id) || !datos) return { error: ERROR_GENERICO };
  if (!(RECUPEROS_SUR as readonly string[]).includes(datos.recuperoSur)) return { error: ERRORES_COBERTURAS.recupero_sur_invalido };
  const precioGuia = parsearNumero(esTexto(datos.precioGuia) ? datos.precioGuia : "");
  const precioMis = parsearNumero(esTexto(datos.precioMisValidaciones) ? datos.precioMisValidaciones : "");
  if (precioGuia === "invalido" || precioMis === "invalido") return { error: ERRORES_COBERTURAS.precio_invalido };
  if (typeof datos.permiteAlternativo !== "boolean" || typeof datos.activo !== "boolean") return { error: ERROR_GENERICO };

  const alfabetaRegistro =
    datos.alfabetaRegistro === undefined
      ? undefined
      : datos.alfabetaRegistro === null
        ? null
        : esId(datos.alfabetaRegistro)
          ? datos.alfabetaRegistro
          : "invalido";
  if (alfabetaRegistro === "invalido") return { error: ERRORES_ALFABETA.alfabeta_invalido };

  const supabase = await createClient();
  const payload: Record<string, unknown> = {
    nombre: datos.nombre,
    presentacion: esTexto(datos.presentacion) && datos.presentacion.trim() !== "" ? datos.presentacion : null,
    recupero_sur: datos.recuperoSur,
    permite_alternativo: datos.permiteAlternativo,
    precio_guia: precioGuia,
    precio_mis_validaciones: precioMis,
    activo: datos.activo,
  };
  if (alfabetaRegistro !== undefined) {
    payload.alfabeta_registro = alfabetaRegistro;
  }
  const { error } = await supabase.rpc("cob_guardar_droga", {
    p_id: id,
    p_datos: payload,
  });
  if (error) return { error: traducirError("cob_guardar_droga", error) };
  refresh();
  return { ok: true };
}
