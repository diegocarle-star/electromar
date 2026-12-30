import { redirect } from "next/navigation";
import { getUsuarioActual, puedeConsultasExternos, puedeGestionarCoberturas } from "@/lib/auth";
import { EscuchaChat } from "@/components/chat/escucha-chat";
import { Marco } from "@/components/marco/marco";
import { PuertaUbicacion } from "@/components/presencia/puerta-ubicacion";
import { ContadorCampana, PanelDia } from "@/components/marco/panel-dia";
import { contarEsperanRespuesta, contarRespuestasNuevas } from "@/lib/consultas";
import { contarMensajesExternosMenu } from "@/lib/externos-servidor";
import { contarTareasConMensajesNuevos, puedeAsignarTareas, puedeHabilitarVencidas } from "@/lib/tareas";
import { contarHorasExtraMenu } from "@/lib/horas-extra";
import { contarInasistenciasPendientes } from "@/lib/inasistencias";
import { contarPermisosPendientes } from "@/lib/permisos-horas";
import { contarVacacionesPendientes } from "@/lib/vacaciones";
import { puedeCargarRecibos } from "@/lib/recibos-carga";
import { contarAvisosDirectos, tieneAvisosDirectos } from "@/lib/avisos-directos";
import { tienePresenciaActiva } from "@/lib/presencia";
import { requierePuertaGps } from "@/lib/presencia/gps-obligatorio";
import { cerrarSesion } from "./acciones";

// Todo lo que está dentro de (portal) exige sesión. El proxy ya redirige al
// login, pero lo volvemos a verificar acá: nunca confiar en una sola capa.
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const usuario = await getUsuarioActual();
  if (usuario.esExterno) redirect("/externo");
  // Quien asigna tareas sin ser admin suma también las que creó al conteo.
  const [asignaTareas, veConsultasExternos, veAvisosDirectos] = await Promise.all([
    puedeAsignarTareas(usuario),
    puedeConsultasExternos(usuario),
    tieneAvisosDirectos(usuario),
  ]);
  const [
    esperanRespuesta,
    respuestasNuevas,
    mensajesTareas,
    horasExtraMenu,
    mensajesExternos,
    cargaRecibos,
    habilitaVencidas,
    gestionaCoberturas,
    inasistenciasPendientes,
    permisosPendientes,
    avisosDirectos,
    vacacionesPendientes,
  ] = await Promise.all([
    usuario.esAdmin ? contarEsperanRespuesta() : 0,
    usuario.activo ? contarRespuestasNuevas(usuario.id) : 0,
    // Mensajes nuevos en tareas: del lado de asignado ("Mis tareas") y, para
    // admins, del lado admin ("Tareas"). La misma cuenta alimenta la campana.
    usuario.activo ? contarTareasConMensajesNuevos(usuario.id, usuario.esAdmin, asignaTareas) : { mias: 0, admin: 0, asignadas: 0 },
    usuario.activo ? contarHorasExtraMenu(usuario.id, usuario.esAdmin) : { mias: 0, admin: 0 },
    veConsultasExternos ? contarMensajesExternosMenu() : 0,
    puedeCargarRecibos(usuario),
    puedeHabilitarVencidas(usuario),
    puedeGestionarCoberturas(usuario),
    usuario.esAdmin ? contarInasistenciasPendientes() : 0,
    usuario.esAdmin ? contarPermisosPendientes() : 0,
    veAvisosDirectos ? contarAvisosDirectos() : 0,
    usuario.esAdmin ? contarVacacionesPendientes() : 0,
  ]);

  // "Mi jornada" aparece a quien tiene un horario asignado.
  const presenciaActiva = usuario.activo ? await tienePresenciaActiva(usuario.id) : false;
  // Ubicación GPS obligatoria 24/7 para TODOS los usuarios activos (incluyendo
  // admins), salvo mientras cambian la contraseña provisoria (/cuenta).
  const conPuertaGps = requierePuertaGps({
    activo: usuario.activo,
    debeCambiarClave: usuario.debeCambiarClave,
    esExterno: usuario.esExterno,
  });

  const contenido = (
    <>
      {/* El timbre de la mensajería: con cualquier aviso de Realtime se vuelve a pedir
          la pantalla, para que la campana y las insignias se actualicen solas. */}
      {usuario.activo && <EscuchaChat usuarioId={usuario.id} esAdmin={usuario.esAdmin} />}
      <Marco
        permisos={{
          esAdmin: usuario.esAdmin,
          cargaRecibos,
          habilitaVencidas,
          gestionaCoberturas,
          asignaTareas,
          activo: usuario.activo,
          presenciaActiva,
          veConsultasExternos,
          veAvisosDirectos,
        }}
        contadores={{
          esperanRespuesta,
          respuestasNuevas,
          mensajesTareas: mensajesTareas.mias,
          mensajesTareasAdmin: mensajesTareas.admin,
          mensajesTareasAsignadas: mensajesTareas.asignadas,
          horasExtraMias: horasExtraMenu.mias,
          horasExtraAdmin: horasExtraMenu.admin,
          // El número del menú junta faltas y permisos por resolver.
          inasistenciasPendientes: inasistenciasPendientes + permisosPendientes,
          vacacionesPendientes,
          mensajesExternos,
          avisosDirectos,
        }}
        nombre={usuario.nombre}
        usuario={usuario.usuario}
        panelDia={usuario.activo ? <PanelDia usuario={usuario} /> : null}
        contadorDia={usuario.activo ? <ContadorCampana usuario={usuario} /> : null}
        conAvisoPresencia={conPuertaGps}
      >
        {usuario.activo ? (
          children
        ) : (
          <div className="max-w-[60ch]">
            <h2 className="titulo">Tu cuenta no está habilitada</h2>
            <p className="bajada">
              Iniciaste sesión, pero tu usuario está desactivado o todavía no tiene perfil. Pedile a
              Sistemas que lo revise.
            </p>
            <form action={cerrarSesion} className="mt-6">
              <button type="submit" className="boton-sec">Salir</button>
            </form>
          </div>
        )}
      </Marco>
    </>
  );

  if (conPuertaGps) {
    return (
      <PuertaUbicacion nombre={usuario.nombre} usuario={usuario.usuario} alSalir={cerrarSesion}>
        {contenido}
      </PuertaUbicacion>
    );
  }

  return contenido;
}
