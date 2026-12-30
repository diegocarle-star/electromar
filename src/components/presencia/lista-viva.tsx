"use client";

// `/presencia` (admin): lista en vivo con tarjetas de resumen que filtran,
// alertas A1/A2 en rojo (con las personas con alerta primero), polling 30–60 s
// vía Server Action `refrescarLista()`. Nada se recarga a mano. Tabla desde
// 900 px y tarjetas en el celular. Sin datos de afiliados; sin PII. Se
// recalcula `alertasDe(filas, ahora)` en cada render.
// Design system: `.cifra*`, `.chip-filtro`, `.tabla-contenedor`, `.etiqueta*`.

import { useCallback, useEffect, useMemo, useState } from "react";
import { refrescarLista } from "@/app/(portal)/presencia/acciones";
import { alertasDe, type Alerta, type FilaViva } from "@/lib/presencia/alertas";
import { TEXTOS_ALERTAS, TEXTOS_VIVA } from "@/lib/presencia/textos";
import { conAlertaPrimero, contarVivos } from "@/lib/presencia/vista";
import { filtrarFilas, type FiltroVivo } from "./filtros-vivos";
import { armarPersona, FilaTabla, TarjetaPersona } from "./persona-viva";
import { ResumenVivo } from "./resumen-vivo";

const INTERVALO_MS = 45_000; // polling 30–60 s

// ---------- Componente ----------

export function ListaViva({ filasIniciales, ahoraInicial }: { filasIniciales: FilaViva[]; ahoraInicial: string }) {
  const [filas, setFilas] = useState<FilaViva[]>(filasIniciales ?? []);
  const [ahora, setAhora] = useState<Date>(() => {
    const d = new Date(ahoraInicial);
    return Number.isNaN(d.getTime()) ? new Date(0) : d;
  });
  const [filtro, setFiltro] = useState<FiltroVivo>("todos");
  const [actualizando, setActualizando] = useState(false);
  const [fallo, setFallo] = useState(false);

  const actualizar = useCallback(async () => {
    setActualizando(true);
    try {
      const nuevas = await refrescarLista();
      setFilas(Array.isArray(nuevas) ? nuevas : []);
      setAhora(new Date());
      setFallo(false);
    } catch {
      setFallo(true); // una actualización perdida no rompe la lista; siguiente intento
    } finally {
      setActualizando(false);
    }
  }, []);

  // Polling 30–60 s; al volver a la pestaña se refresca. Sin recargar a mano.
  useEffect(() => {
    const i = window.setInterval(() => void actualizar(), INTERVALO_MS);
    const alVer = () => {
      if (document.visibilityState === "visible") void actualizar();
    };
    document.addEventListener("visibilitychange", alVer);
    return () => {
      window.clearInterval(i);
      document.removeEventListener("visibilitychange", alVer);
    };
  }, [actualizar]);

  const alertas: Alerta[] = useMemo(() => alertasDe(filas, ahora), [filas, ahora]);
  const alertasPorPerfil = useMemo(() => {
    const mapa = new Map<string, Alerta[]>();
    for (const a of alertas) {
      const lista = mapa.get(a.perfil_id) ?? [];
      lista.push(a);
      mapa.set(a.perfil_id, lista);
    }
    return mapa;
  }, [alertas]);
  const conAlerta = useMemo(() => new Set(alertasPorPerfil.keys()), [alertasPorPerfil]);

  const conteo = useMemo(() => contarVivos(filas, conAlerta), [filas, conAlerta]);
  const personas = useMemo(
    () =>
      conAlertaPrimero(filtrarFilas(filas, filtro, conAlerta), conAlerta).map((fila) =>
        armarPersona(fila, alertasPorPerfil.get(fila.perfil_id) ?? []),
      ),
    [filas, filtro, conAlerta, alertasPorPerfil],
  );

  return (
    <section aria-label={TEXTOS_VIVA.titulo}>
      {/* Para lectores de pantalla: cuántas personas hay y cuántas con alerta. */}
      <p className="sr-only" role="status">
        {TEXTOS_VIVA.conteoTotal(filas.length)} · {TEXTOS_VIVA.conteoAlertas(conteo.conAlerta)}
      </p>

      <ResumenVivo conteo={conteo} filtro={filtro} alElegir={setFiltro} actualizando={actualizando} alActualizar={() => void actualizar()} />

      {fallo ? (
        <p className="aviso aviso-error mt-3" role="alert">
          {TEXTOS_VIVA.errorActualizar}
        </p>
      ) : null}

      <div className="mt-4">
        {personas.length === 0 ? (
          <p className="aviso">{TEXTOS_VIVA.sinPersonas}</p>
        ) : (
          <>
            <div className="tabla-contenedor hidden min-[900px]:block">
              <table className="tabla-presencia min-w-[860px] w-full">
                <thead>
                  <tr>
                    <th className="col-fija">{TEXTOS_VIVA.columnaNombre}</th>
                    <th>{TEXTOS_VIVA.columnaEstado}</th>
                    <th>{TEXTOS_VIVA.columnaAlertas}</th>
                    <th>{TEXTOS_VIVA.horaConexion}</th>
                    <th>{TEXTOS_VIVA.columnaUbicacion}</th>
                    <th>{TEXTOS_VIVA.horarioDelDia}</th>
                  </tr>
                </thead>
                <tbody>
                  {personas.map((p) => (
                    <FilaTabla key={p.fila.perfil_id} persona={p} />
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="grid gap-3 min-[900px]:hidden">
              {personas.map((p) => (
                <TarjetaPersona key={p.fila.perfil_id} persona={p} />
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Las alertas en vivo salen también listadas para lectores de pantalla. */}
      {alertas.length > 0 ? (
        <p className="sr-only" role="status">
          {TEXTOS_ALERTAS.conAlerta}: {alertas.map((a) => `${a.perfil_nombre} ${a.mensaje}`).join("; ")}
        </p>
      ) : null}
    </section>
  );
}
