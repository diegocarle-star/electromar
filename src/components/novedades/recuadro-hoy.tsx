import Link from "next/link";
import type { Usuario } from "@/lib/auth";
import { Icono, type NombreIconoMarco } from "@/components/marco/icono";
import { cantidadHoy, claveDeCumple, claveDeVacaciones, clavesDeHoy, getDatosHoy, type DatosHoy } from "@/lib/novedades";
import {
  claveEfemeride,
  claveHoraExtra,
  claveInasistencia,
  claveTareaHabilitada,
  claveTareaPorVencer,
  claveTareaTarde,
  claveTareaVencida,
} from "@/lib/novedades/avisos";
import { BotonMarcarLeida, BotonMarcarTodas, EnlaceLeible } from "@/components/novedades/aviso-leible";
import { EtiquetaImportante } from "@/components/novedades/etiqueta-importante";
import { formatoDuracionMin, formatoHoraCorta } from "@/lib/horas-extra/calculos";
import { rangoTexto } from "@/components/inasistencias/formato";
import type { AvisoInasistencia } from "@/lib/inasistencias/avisos";
import { TEXTOS_INASISTENCIAS } from "@/lib/inasistencias/textos";
import { filasCampanaPermisos } from "@/lib/permisos-horas/campana";
import { TEXTOS_PERMISOS } from "@/lib/permisos-horas/textos";
import { textoCampana } from "@/lib/avisos-directos/pantalla";
import { TEXTOS_AVISOS_DIRECTOS } from "@/lib/avisos-directos/textos";
import { NOMBRE_ESTADO_PEDIDO, TEXTOS_VACACIONES } from "@/lib/vacaciones/textos";
import { diaSemanaMes, fechaCorta } from "@/lib/novedades/fechas";
import { TEXTOS } from "@/lib/novedades/textos";
import { TEXTOS as TAREAS } from "@/lib/tareas/textos";
import { cantidadAvisos } from "@/lib/tareas";
import { estaHabilitada, faltaParaLimite, fechaHoraAR, formatoDuracion, retraso } from "@/lib/tareas/tiempo";

// "Notificaciones del día": la fecha, cuántas notificaciones hay hoy y una
// fila por novedad. Se pinta en la columna del día y, por debajo de 1200 px,
// dentro del inicio. Los datos salen de getDatosHoy, que tiene `cache`:
// aunque se pinte dos veces en el mismo pedido, la base se consulta una sola vez.
// `idTitulo` tiene que ser distinto en cada lugar (no repetir ids en el HTML).
export async function RecuadroHoy({ usuario, idTitulo }: { usuario: Usuario; idTitulo: string }) {
  const datos = await getDatosHoy(usuario);
  return <RecuadroHoyVista datos={datos} esAdmin={usuario.esAdmin} idTitulo={idTitulo} />;
}

// El número de la campana. Va aparte (y en <Suspense>) para que el marco no
// espere a la base para aparecer.
export async function ContadorDia({ usuario }: { usuario: Usuario }) {
  const n = cantidadHoy(await getDatosHoy(usuario));
  if (n === 0) return null;
  return (
    <>
      <span className="marco-punto" aria-hidden="true">
        {n > 9 ? "9+" : n}
      </span>
      <span className="sr-only">: {n === 1 ? "1 notificación" : `${n} notificaciones`}</span>
    </>
  );
}

type Tipo = "cumple" | "efemeride" | "comunicado" | "consulta" | "tarea";

const ICONO: Record<Tipo, NombreIconoMarco> = {
  cumple: "torta",
  efemeride: "latido",
  comunicado: "megafono",
  consulta: "charla",
  tarea: "tarea",
};

// Una fila. El tipo no va escrito arriba del título: se ve por el ícono y
// el color, y se lee en voz para lectores de pantalla.
// Con `clave`, la fila se marca leída al abrirla (o con "Marcar leída" si no
// lleva a ningún lado) y desaparece de la tarjeta y de la campana. Sin clave
// (comunicados, consultas, mensajes), se lee como siempre: abriéndola.
function Noti({
  clave,
  etiqueta,
  tipo,
  tipoEnVoz,
  titulo,
  detalle,
  href,
  externo = false,
  destacada = false,
  tono,
}: {
  tipo: Tipo;
  tipoEnVoz: string;
  titulo: string;
  detalle?: string | null;
  href?: string;
  externo?: boolean;
  destacada?: boolean;
  tono?: "error" | "atencion"; // tareas: vencida (rojo) o por vencer / completada tarde
  clave?: string;
  etiqueta?: React.ReactNode; // va arriba del título (por ejemplo, "Importante")
}) {
  const contenido = (
    <>
      <span className="noti-chip">
        <Icono nombre={ICONO[tipo]} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="sr-only">{tipoEnVoz}: </span>
        {etiqueta && <span className="mb-1 block">{etiqueta}</span>}
        <span className="noti-titulo">{titulo}</span>
        {detalle && <span className="noti-detalle">{detalle}</span>}
      </span>
      {href && <Icono nombre={externo ? "externo" : "chevron"} className="noti-ir" />}
      {externo && <span className="sr-only"> (se abre en otra pestaña)</span>}
      {!href && clave && <BotonMarcarLeida clave={clave} sobre={titulo} />}
    </>
  );
  const clase = `noti noti-${tipo}${destacada ? " noti-destacada" : ""}${tono ? ` noti-tarea-${tono}` : ""}`;

  return (
    <li>
      {!href ? (
        <div className={clase}>{contenido}</div>
      ) : clave ? (
        <EnlaceLeible clave={clave} href={href} externo={externo} className={clase}>
          {contenido}
        </EnlaceLeible>
      ) : externo ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={clase}>
          {contenido}
        </a>
      ) : (
        <Link href={href} className={clase}>
          {contenido}
        </Link>
      )}
    </li>
  );
}

// "Sin leer" son los comunicados que la persona todavía no abrió y las
// respuestas nuevas a sus consultas. (Desde el 27/11 todo lo que se ve en la
// tarjeta está sin leer: lo leído ya no viene.)
function haySinLeer({ comunicados, respuestasNuevas, mensajesTareas, horasExtra, inasistencias, permisos, avisosDirectos, vacaciones }: DatosHoy): boolean {
  return (
    avisosDirectos > 0 ||
    vacaciones.pendientesAdmin > 0 ||
    vacaciones.propios.length > 0 ||
    inasistencias.pendientesAdmin > 0 ||
    inasistencias.propios.length > 0 ||
    permisos.pendientesAdmin > 0 ||
    permisos.propios.length > 0 ||
    respuestasNuevas > 0 ||
    mensajesTareas.mias > 0 ||
    mensajesTareas.admin > 0 ||
    mensajesTareas.asignadas > 0 ||
    horasExtra.mensajesNuevosMios > 0 ||
    horasExtra.mensajesNuevosAdmin > 0 ||
    horasExtra.pendientesAdmin.length > 0 ||
    horasExtra.pendientesRendir.length > 0 ||
    comunicados.some((c) => !c.leidoEn)
  );
}

export function RecuadroHoyVista({
  datos,
  esAdmin,
  idTitulo,
}: {
  datos: DatosHoy;
  esAdmin: boolean;
  idTitulo: string;
}) {
  const cantidad = cantidadHoy(datos);
  // Vencimientos propios de hoy (F1): van primero y llevan a "Mis tareas".
  // Se muestran aunque los avisos ya estén leídos: es un resumen del día.
  const { hoy: vencenHoy, vencidas } = datos.tareas.vencimientos;
  const resumen =
    cantidad === 0
      ? TEXTOS.sinNovedades
      : cantidadAvisos(datos.tareas) > 0
        ? TAREAS.resumenTarjeta
        : haySinLeer(datos)
          ? TEXTOS.haySinLeer
          : TEXTOS.alDia;

  return (
    <section aria-labelledby={idTitulo} className="hoy">
      <FilaFecha hoy={datos.hoy} />
      <div className="hoy-fila">
        <span className="hoy-fila-icono" aria-hidden="true">
          <Icono nombre="campana" />
        </span>
        <span className="hoy-num" aria-hidden="true">
          {cantidad}
        </span>
        <span className="min-w-0">
          <h2 id={idTitulo} className="hoy-fila-titulo">
            <span className="sr-only">{cantidad} </span>
            {TEXTOS.notificacionesHoy(cantidad)}
          </h2>
          {/* Si algo falló, no se puede asegurar nada: va solo el aviso de abajo. */}
          {!datos.fallo &&
            (vencenHoy + vencidas > 0 ? (
              <Link href="/tareas" className="hoy-fila-nota hoy-vencimientos">
                {TAREAS.resumenVencimientos(vencenHoy, vencidas)}
              </Link>
            ) : (
              <span className="hoy-fila-nota">{resumen}</span>
            ))}
        </span>
      </div>

      {cantidad > 0 && <UltimasNovedades datos={datos} />}

      {datos.fallo && (
        <p role="status" className="hoy-error">
          {TEXTOS.noSePudo}
        </p>
      )}

      {esAdmin && (
        <footer className="hoy-pie">
          <Link href="/admin/novedades">
            {TEXTOS.administrar}
            <span aria-hidden="true">→</span>
          </Link>
        </footer>
      )}
    </section>
  );
}

// "Jueves, 19 de noviembre" con el calendario.
function FilaFecha({ hoy }: { hoy: string }) {
  const { dia, semana, mes } = diaSemanaMes(hoy);
  return (
    <div className="hoy-fila">
      <span className="hoy-fila-icono" aria-hidden="true">
        <Icono nombre="calendario" />
      </span>
      <span className="min-w-0">
        <span className="hoy-fila-titulo hoy-fecha">
          {semana}, {dia} de {mes}
        </span>
        <span className="hoy-fila-nota">{TEXTOS.fechaActual}</span>
      </span>
    </div>
  );
}

function UltimasNovedades({ datos }: { datos: DatosHoy }) {
  const { cumpleanos, efemerides, comunicados, respuestasNuevas, hoy } = datos;
  return (
    <div className="hoy-ultimas">
      <div className="hoy-ultimas-cab">
        <h3>
          <Icono nombre="megafono" />
          {TEXTOS.ultimas}
        </h3>
        <span className="hoy-acciones">
          <BotonMarcarTodas claves={clavesDeHoy(datos)} />
          <Link href="/novedades">
            {TEXTOS.verTodasCorto}
            <span className="sr-only"> las novedades</span>
            <span aria-hidden="true">→</span>
          </Link>
        </span>
      </div>
      <ul className="hoy-lista">
        {/* Las tareas van primero: es lo más urgente. */}
        <AvisosTareasFilas datos={datos} />
        <AvisosHorasExtraFilas datos={datos} />
        <AvisosInasistenciasFilas datos={datos} />
        {filasCampanaPermisos(datos.permisos).map(({ id, ...fila }) => (
          <Noti key={id} tipo="tarea" tipoEnVoz={TEXTOS_PERMISOS.campana.tipoEnVoz} {...fila} />
        ))}

        {/* Solo la cantidad. Sin clave: sigue hasta que se atienden. */}
        {datos.avisosDirectos > 0 && (
          <Noti
            tipo="consulta"
            tipoEnVoz={TEXTOS_AVISOS_DIRECTOS.campanaTipo}
            titulo={textoCampana(datos.avisosDirectos)}
            detalle={TEXTOS_AVISOS_DIRECTOS.campanaDetalle}
            href="/avisos-directos"
            destacada
          />
        )}

        <AvisosVacacionesFilas datos={datos} />

        {comunicados.map((c) => {
          const marca = c.leidoEn ? null : c.pideConfirmacion ? TEXTOS.confirmaLectura : TEXTOS.nuevo;
          return (
            <Noti
              key={`m-${c.id}`}
              tipo="comunicado"
              tipoEnVoz={TEXTOS.comunicado}
              titulo={c.titulo}
              detalle={marca}
              href={`/novedades/${c.id}`}
              destacada={Boolean(marca)}
              etiqueta={c.importante ? <EtiquetaImportante /> : undefined}
            />
          );
        })}

        {respuestasNuevas > 0 && (
          <Noti
            tipo="consulta"
            tipoEnVoz="Consultas"
            titulo={TEXTOS.respuestasNuevas(respuestasNuevas)}
            detalle={TEXTOS.verConsultas}
            href="/consultas"
          />
        )}

        {/* El que cumple ve su saludo en vez de "Hoy cumple …". */}
        {cumpleanos.map((c) => (
          <Noti
            key={`c-${c.nombre}`}
            tipo="cumple"
            tipoEnVoz={TEXTOS.cumpleanos}
            titulo={c.esMio ? TEXTOS.cumplePropio(c.nombre) : TEXTOS.cumpleHoy(c.nombre)}
            detalle={c.esMio ? TEXTOS.detalleCumplePropio : null}
            clave={claveDeCumple(c, hoy)}
          />
        ))}

        {efemerides.map((e) => (
          <Noti
            key={`e-${e.id}`}
            tipo="efemeride"
            tipoEnVoz={TEXTOS.efemeride}
            titulo={e.titulo}
            detalle={e.descripcion}
            href={e.enlace ?? undefined}
            externo={Boolean(e.enlace)}
            clave={claveEfemeride(e.id, hoy)}
          />
        ))}
      </ul>
    </div>
  );
}

// Filas de tareas. "Vencida" y "por vencer" ya vienen calculadas con la hora
// del pedido (getDatosHoy); acá solo se arma el texto.
function AvisosTareasFilas({ datos }: { datos: DatosHoy }) {
  const { porVencer, vencidas, habilitadas, vencidasAdmin, tardeAdmin, paraHabilitar } = datos.tareas;
  const { mias, admin, asignadas } = datos.mensajesTareas;
  // El mismo instante con que se calcularon las listas y las claves.
  const ahora = new Date(datos.ahora);
  const bloqueo = (motivo: string | null) => (motivo ? ` · ${TAREAS.motivoBloqueo}: ${motivo}` : "");
  const hace = (t: Parameters<typeof faltaParaLimite>[0]) => formatoDuracion(-faltaParaLimite(t, ahora));
  return (
    <>
      {mias > 0 && (
        <Noti
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.mensajesNuevosMias(mias)}
          detalle={TAREAS.verMisTareas}
          href="/tareas"
          tono="atencion"
        />
      )}
      {admin > 0 && (
        <Noti
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.mensajesNuevosAdmin(admin)}
          detalle={TAREAS.verTareas}
          href="/admin/tareas"
          tono="atencion"
        />
      )}
      {asignadas > 0 && (
        <Noti
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.mensajesNuevosAsignadas(asignadas)}
          detalle={TAREAS.verTareasAsignadas}
          href="/tareas/asignadas"
          tono="atencion"
        />
      )}
      {/* Mías, bloqueadas por plazo: qué hacer. */}
      {vencidas.map((t) => (
        <Noti
          key={`tv-${t.id}`}
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.avisoVencidaMia(t.titulo)}
          detalle={TAREAS.detalleVencidaMia(hace(t)) + bloqueo(t.motivoBloqueo)}
          href={`/tareas/${t.id}`}
          tono="error"
          clave={claveTareaVencida(t, ahora)}
        />
      ))}
      {/* Quien habilita sin ser admin: las de otros que esperan. */}
      {paraHabilitar.map((t) => (
        <Noti
          key={`th-${t.id}`}
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.avisoParaHabilitar(t.titulo)}
          detalle={TAREAS.detalleVencidaAdmin(t.asignadoNombre, hace(t)) + bloqueo(t.motivoBloqueo)}
          href="/tareas/vencidas"
          tono="error"
          clave={claveTareaVencida(t, ahora)}
        />
      ))}
      {vencidasAdmin.map((t) => (
        <Noti
          key={`ta-${t.id}`}
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.avisoVencida(t.titulo)}
          detalle={
            (estaHabilitada(t, ahora) && t.habilitadaHasta
              ? TAREAS.detalleVencidaHabilitada(t.asignadoNombre, fechaHoraAR(t.habilitadaHasta))
              : TAREAS.detalleVencidaAdmin(t.asignadoNombre, hace(t))) + bloqueo(t.motivoBloqueo)
          }
          href={`/admin/tareas/${t.id}`}
          tono={estaHabilitada(t, ahora) ? "atencion" : "error"}
          clave={claveTareaVencida(t, ahora)}
        />
      ))}
      {/* Mías, habilitadas: hasta cuándo. */}
      {habilitadas.map((t) => (
        <Noti
          key={`tb-${t.id}`}
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.avisoHabilitada(t.titulo)}
          detalle={TAREAS.detalleHabilitada(fechaHoraAR(t.habilitadaHasta ?? t.venceEn)) + bloqueo(t.motivoBloqueo)}
          href={`/tareas/${t.id}`}
          tono="atencion"
          clave={claveTareaHabilitada(t)}
        />
      ))}
      {porVencer.map((t) => (
        <Noti
          key={`tp-${t.id}`}
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.avisoPorVencer(t.titulo)}
          detalle={TAREAS.venceEn(formatoDuracion(faltaParaLimite(t, ahora))) + bloqueo(t.motivoBloqueo)}
          href={`/tareas/${t.id}`}
          tono="atencion"
          clave={claveTareaPorVencer(t)}
        />
      ))}
      {tardeAdmin.map((t) => (
        <Noti
          key={`tt-${t.id}`}
          tipo="tarea"
          tipoEnVoz={TAREAS.tarea}
          titulo={TAREAS.avisoTarde(t.asignadoNombre, t.titulo)}
          detalle={TAREAS.detalleTarde(formatoDuracion(retraso(t) ?? 0))}
          href={`/admin/tareas/${t.id}`}
          tono="atencion"
          clave={claveTareaTarde(t)}
        />
      ))}
    </>
  );
}

// Inasistencias: a los admins, una fila con cuántas hay por resolver; a quien
// avisó, una por cada resolución reciente o certificado pedido. Sin motivos.
function AvisosInasistenciasFilas({ datos }: { datos: DatosHoy }) {
  const { pendientesAdmin, propios } = datos.inasistencias;
  const C = TEXTOS_INASISTENCIAS.campana;
  const titulo = (a: AvisoInasistencia) =>
    a.tipo === "justificada" ? C.justificada : a.tipo === "no_justificada" ? C.noJustificada : C.certificadoPedido;
  return (
    <>
      {pendientesAdmin > 0 && (
        <Noti
          tipo="tarea"
          tipoEnVoz={C.tipoEnVoz}
          titulo={C.porResolver(pendientesAdmin)}
          detalle={C.irAInasistencias}
          href="/admin/inasistencias"
          tono="atencion"
        />
      )}
      {propios.map((a) => (
        <Noti
          key={`ina-${a.id}-${a.tipo}`}
          tipo="tarea"
          tipoEnVoz={C.tipoEnVoz}
          titulo={titulo(a)}
          detalle={`${rangoTexto(a.desde, a.hasta)} · ${C.verAviso}`}
          href={`/mi-jornada/inasistencias/${a.id}`}
          tono={a.tipo === "justificada" ? undefined : "atencion"}
          clave={claveInasistencia(a.id, a.tipo, a.instante)}
        />
      ))}
    </>
  );
}

// Vacaciones: a los admins, cuántos pedidos hay por resolver; al dueño, lo que
// se resolvió o le cargaron. Sin nombres ni fechas (D12).
function AvisosVacacionesFilas({ datos }: { datos: DatosHoy }) {
  const { pendientesAdmin, propios } = datos.vacaciones;
  const C = TEXTOS_VACACIONES.campana;
  return (
    <>
      {pendientesAdmin > 0 && (
        <Noti
          tipo="tarea"
          tipoEnVoz={C.tipoEnVoz}
          titulo={C.porResolver(pendientesAdmin)}
          detalle={C.irAAdmin}
          href="/admin/vacaciones"
          tono="atencion"
        />
      )}
      {propios.map((a) => (
        <Noti
          key={`vac-${a.id}-${a.estado}`}
          tipo="tarea"
          tipoEnVoz={C.tipoEnVoz}
          titulo={a.cargada && a.estado === "aprobada" ? C.cargadas : C.actualizado}
          detalle={`${NOMBRE_ESTADO_PEDIDO[a.estado]} · ${C.verMias}`}
          href="/mi-jornada/vacaciones"
          tono={a.estado === "aprobada" ? undefined : "atencion"}
          clave={claveDeVacaciones(a)}
        />
      ))}
    </>
  );
}

function AvisosHorasExtraFilas({ datos }: { datos: DatosHoy }) {
  const {
    pendientesRendir,
    resolucionesUsuario,
    mensajesNuevosMios,
    pendientesAdmin,
    rendicionesRecientes,
    mensajesNuevosAdmin,
  } = datos.horasExtra;

  return (
    <>
      {mensajesNuevosMios > 0 && (
        <Noti
          tipo="tarea"
          tipoEnVoz="Horas extra"
          titulo={
            mensajesNuevosMios === 1
              ? "Tenés 1 mensaje nuevo en tus horas extra"
              : `Tenés mensajes nuevos en ${mensajesNuevosMios} pedidos de horas extra`
          }
          detalle="Ver mis horas extra"
          href="/mi-jornada/horas-extra"
          tono="atencion"
        />
      )}
      {mensajesNuevosAdmin > 0 && (
        <Noti
          tipo="tarea"
          tipoEnVoz="Horas extra"
          titulo={
            mensajesNuevosAdmin === 1
              ? "1 chat de horas extra con mensajes nuevos"
              : `${mensajesNuevosAdmin} chats de horas extra con mensajes nuevos`
          }
          detalle="Ir a Horas extra"
          href="/admin/horas-extra"
          tono="atencion"
        />
      )}
      {pendientesAdmin.map((h) => (
        <Noti
          key={`he-adm-p-${h.id}`}
          tipo="tarea"
          tipoEnVoz="Horas extra"
          titulo={`Pedido de horas extra de ${h.autorNombre ?? "Usuario"}`}
          detalle={`${fechaCorta(h.fecha)} · ${formatoHoraCorta(h.horaDesde)} a ${formatoHoraCorta(h.horaHasta)} (${formatoDuracionMin(h.duracionMin)})`}
          href={`/admin/horas-extra/${h.id}`}
          tono="atencion"
          clave={claveHoraExtra(h.id, "pendiente", h.creadoEn)}
        />
      ))}
      {rendicionesRecientes.map((h) => (
        <Noti
          key={`he-adm-r-${h.id}`}
          tipo="tarea"
          tipoEnVoz="Horas extra"
          titulo={`${h.autorNombre ?? "Usuario"} cargó lo realizado en horas extra`}
          detalle={`${fechaCorta(h.fecha)} · ${formatoDuracionMin(h.duracionMin)}`}
          href={`/admin/horas-extra/${h.id}`}
          clave={claveHoraExtra(h.id, "rendida", h.rendidaEn ?? h.actualizadoEn)}
        />
      ))}
      {pendientesRendir.map((h) => (
        <Noti
          key={`he-mia-a-${h.id}`}
          tipo="tarea"
          tipoEnVoz="Horas extra"
          titulo={`Horas extra aprobadas (${fechaCorta(h.fecha)})`}
          detalle="Cargá qué hiciste realmente para dejarlo asentado"
          href={`/mi-jornada/horas-extra/${h.id}`}
          tono="atencion"
          clave={claveHoraExtra(h.id, "aprobada", h.actualizadoEn)}
        />
      ))}
      {resolucionesUsuario.map((h) => (
        <Noti
          key={`he-mia-res-${h.id}`}
          tipo="tarea"
          tipoEnVoz="Horas extra"
          titulo={
            h.estado === "rechazada"
              ? `Pedido de horas extra rechazado (${fechaCorta(h.fecha)})`
              : `Pedido de horas extra anulado (${fechaCorta(h.fecha)})`
          }
          detalle={h.motivoResolucion ?? h.motivoAnulacion ?? "Abrí el detalle para ver más"}
          href={`/mi-jornada/horas-extra/${h.id}`}
          tono="error"
          clave={claveHoraExtra(h.id, h.estado, h.actualizadoEn)}
        />
      ))}
    </>
  );
}

// Lo que se ve mientras llegan los datos (el resto de la pantalla ya está).
export function RecuadroHoyCargando() {
  return (
    <section aria-label="Notificaciones del día" aria-busy="true" className="hoy">
      {(["calendario", "campana"] as const).map((icono) => (
        <div key={icono} className="hoy-fila" aria-hidden="true">
          <span className="hoy-fila-icono">
            <Icono nombre={icono} />
          </span>
          <span className="grid flex-1 gap-2">
            <span className="h-4 w-2/3 animate-pulse rounded bg-papel" />
            <span className="h-3 w-1/3 animate-pulse rounded bg-papel" />
          </span>
        </div>
      ))}
    </section>
  );
}
