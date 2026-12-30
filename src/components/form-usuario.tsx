"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { crearUsuario, guardarUsuario, resetearClave, type EstadoAdmin } from "@/app/(portal)/admin/acciones";
import type { ExternoItem, FilaUsuario, Opcion, PersonaAsignable } from "@/lib/admin";
import { PermisoAsignarTareas } from "@/components/permiso-asignar-tareas";
import { PermisoConsultasExternos } from "@/components/permiso-consultas-externos";
import { fechaCorta } from "@/lib/novedades/fechas";

export function Casillas({
  titulo,
  campo,
  opciones,
  marcadas,
  vacio,
}: {
  titulo: string;
  campo: string;
  opciones: Opcion[];
  marcadas: number[];
  vacio: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{titulo}</legend>
      {opciones.length === 0 ? (
        <p className="text-sm text-gris">{vacio}</p>
      ) : (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {opciones.map((o) => (
            <label key={o.id} className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                name={campo}
                value={o.id}
                defaultChecked={marcadas.includes(o.id)}
                className="h-4 w-4 accent-oscuro"
              />
              {o.nombre}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

// Un solo formulario para dar de alta (sin `usuario`) y para editar (con `usuario`).
export function FormUsuario({
  areas,
  herramientas,
  horarios = [],
  horariosDisponible = false,
  hoy = "",
  usuario,
  esYo = false,
  cargaRecibosDisponible = false,
  habilitaVencidasDisponible = false,
  gestionaCoberturasDisponible = false,
  editaPrestadoresDisponible = false,
  autorizaFormulariosDisponible = false,
  asignaTareasDisponible = false,
  consultasExternosDisponible = false,
  recibeComunicadosDisponible = false,
  externos = [],
  personas = [],
}: {
  areas: Opcion[];
  herramientas: Opcion[];
  horarios?: Opcion[];
  horariosDisponible?: boolean;
  hoy?: string;
  usuario?: FilaUsuario;
  esYo?: boolean;
  cargaRecibosDisponible?: boolean; // la base ya tiene la migración de recibos
  habilitaVencidasDisponible?: boolean; // la base ya tiene la migración de vencidas (27/11)
  gestionaCoberturasDisponible?: boolean; // la base ya tiene la migración de coberturas (02/12)
  editaPrestadoresDisponible?: boolean; // la base ya tiene la migración de prestadores (15/12)
  autorizaFormulariosDisponible?: boolean; // la base ya tiene la migración de formularios del médico (15/12)
  asignaTareasDisponible?: boolean; // la base ya tiene la migración de asignar tareas (20/12)
  consultasExternosDisponible?: boolean;
  recibeComunicadosDisponible?: boolean; // la base ya tiene la migración de recibe_comunicados (23/12)
  externos?: ExternoItem[];
  personas?: PersonaAsignable[]; // para elegir a quiénes puede asignarles tareas
}) {
  const editando = Boolean(usuario);
  const [tipo, setTipo] = useState<"interno" | "externo">(usuario?.tipo ?? "interno");
  const [externoId, setExternoId] = useState<string>(usuario?.externoId ? String(usuario.externoId) : "");
  const [usuarioValor, setUsuarioValor] = useState(usuario?.usuario ?? "");
  const usuarioLimpio = usuarioValor.trim().toLowerCase();
  const cambiaUsuario = editando && usuario != null && usuarioLimpio !== usuario.usuario;
  const exigirPatronUsuario = !editando || !(usuario?.usuario ?? "").includes("@");
  const inicialHorarioId = usuario?.horarioVigente ? String(usuario.horarioVigente.horarioId) : "";
  const [horarioId, setHorarioId] = useState(inicialHorarioId);
  const [horarioDesde, setHorarioDesde] = useState(hoy);
  const horarioVigenteArchivado =
    usuario?.horarioVigente && !horarios.some((h) => h.id === usuario.horarioVigente?.horarioId)
      ? usuario.horarioVigente
      : null;
  const mostrarFechaDesde = horarioId !== "" && (!editando || horarioId !== inicialHorarioId);
  const quitaHorarioExistente = editando && inicialHorarioId !== "" && horarioId === "";
  const [estado, accion, enviando] = useActionState<EstadoAdmin, FormData>(
    editando ? guardarUsuario : crearUsuario,
    {},
  );

  function manejarEnvio(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    startTransition(() => {
      accion(datos);
    });
  }

  return (
    <form onSubmit={manejarEnvio} className="space-y-6">
      {usuario && <input type="hidden" name="id" value={usuario.id} />}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="nombre" className="mb-1.5 block text-sm font-semibold">
            Nombre y apellido
          </label>
          <input id="nombre" name="nombre" required maxLength={80} defaultValue={usuario?.nombre} className="campo" />
        </div>
        <div>
          <label htmlFor="usuario" className="mb-1.5 block text-sm font-semibold">
            Usuario para entrar
          </label>
          <input
            id="usuario"
            name="usuario"
            required
            autoCapitalize="none"
            spellCheck={false}
            value={usuarioValor}
            onChange={(e) => setUsuarioValor(e.target.value)}
            pattern={exigirPatronUsuario ? "[a-z0-9][a-z0-9._\\-]{2,29}" : undefined}
            className="campo"
            aria-describedby="ayuda-usuario"
          />
          <p id="ayuda-usuario" className="mt-1.5 text-sm text-gris">
            {editando
              ? "En minúsculas y sin espacios. Si lo cambiás, la persona tendrá que entrar con el usuario nuevo."
              : "En minúsculas y sin espacios (letras, números, punto o guion)."}
          </p>
        </div>
        {!editando && (
          <div>
            <label htmlFor="clave" className="mb-1.5 block text-sm font-semibold">
              Contraseña provisoria
            </label>
            <input
              id="clave"
              name="clave"
              type="text"
              required
              minLength={10}
              autoComplete="off"
              className="campo"
              aria-describedby="ayuda-clave"
            />
            <p id="ayuda-clave" className="mt-1.5 text-sm text-gris">
              Mínimo 10 caracteres. La persona la cambia la primera vez que entra.
            </p>
          </div>
        )}
      </div>

      {cambiaUsuario && usuario && (
        <p role="status" className="aviso aviso-atencion text-sm">
          Al guardar, el usuario para entrar va a cambiar de “{usuario.usuario}” a “{usuarioLimpio || "…"}”. La
          contraseña no cambia, pero avisale para que entre con el usuario nuevo.
        </p>
      )}

      {consultasExternosDisponible && (
        <div>
          <label htmlFor="tipo-cuenta" className="mb-1.5 block text-sm font-semibold">
            Tipo de cuenta
          </label>
          {esYo && <input type="hidden" name="tipo" value={tipo} />}
          <select
            id="tipo-cuenta"
            name={esYo ? undefined : "tipo"}
            value={tipo}
            disabled={esYo}
            onChange={(e) => setTipo(e.target.value === "externo" ? "externo" : "interno")}
            className="campo max-w-md"
          >
            <option value="interno">Usuario interno (Pensando Salud)</option>
            <option value="externo">Usuario externo (solo Consultas a externos)</option>
          </select>
        </div>
      )}

      {tipo === "externo" ? (
        <div className="space-y-4">
          <div>
            <label htmlFor="externoId" className="mb-1.5 block text-sm font-semibold">
              Organización externa
            </label>
            <select
              id="externoId"
              name="externoId"
              required
              value={externoId}
              onChange={(e) => setExternoId(e.target.value)}
              className="campo max-w-md"
            >
              <option value="">Elegí una organización externa</option>
              {externos
                .filter((ext) => ext.activo || String(ext.id) === externoId)
                .map((ext) => (
                  <option key={ext.id} value={String(ext.id)}>
                    {ext.nombre}
                    {!ext.activo ? " (inactiva)" : ""}
                  </option>
                ))}
            </select>
          </div>
          <p className="aviso text-sm">
            Los usuarios externos solo acceden a sus consultas en /externo, sin herramientas internas, sin asignaciones
            ni seguimiento de ubicación GPS.
          </p>
          {editando && (
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                name="activo"
                defaultChecked={usuario?.activo}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Cuenta activa
            </label>
          )}
        </div>
      ) : (
        <>
          <Casillas
            titulo="Áreas"
            campo="areas"
            opciones={areas}
            marcadas={usuario?.areas ?? []}
            vacio="Todavía no hay áreas cargadas."
          />
          <Casillas
            titulo="Herramientas que puede usar"
            campo="herramientas"
            opciones={herramientas}
            marcadas={usuario?.herramientas ?? []}
            vacio="Todavía no hay herramientas cargadas."
          />

          {horariosDisponible && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Horario</legend>
          <input type="hidden" name="horariosDisponible" value="1" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="horarioId" className="mb-1.5 block text-sm text-gris">
                Horario asignado
              </label>
              <select
                id="horarioId"
                name="horarioId"
                value={horarioId}
                onChange={(e) => setHorarioId(e.target.value)}
                className="campo"
              >
                <option value="">Sin horario</option>
                {horarioVigenteArchivado && (
                  <option value={String(horarioVigenteArchivado.horarioId)}>
                    {horarioVigenteArchivado.horarioNombre} (archivado)
                  </option>
                )}
                {horarios.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    {h.nombre}
                  </option>
                ))}
              </select>
            </div>
            {mostrarFechaDesde && (
              <div>
                <label htmlFor="horarioDesde" className="mb-1.5 block text-sm text-gris">
                  Vigente desde
                </label>
                <input
                  id="horarioDesde"
                  name="horarioDesde"
                  type="date"
                  required
                  value={horarioDesde}
                  onChange={(e) => setHorarioDesde(e.target.value)}
                  className="campo"
                />
              </div>
            )}
          </div>
          {quitaHorarioExistente && usuario?.horarioVigente && (
            <p role="status" className="aviso aviso-atencion mt-3 text-sm">
              Al guardar, se anula el horario actual ({usuario.horarioVigente.horarioNombre}, vigente desde{" "}
              {fechaCorta(usuario.horarioVigente.validFrom)}) y se recalcula Presencia desde esa fecha. Si querés conservar el
              historial sin días fijos, elegí un horario como “Sin horario fijo”.
            </p>
          )}
          {usuario?.horarioProximo && (
            <p className="mt-2 text-sm text-gris">
              Próximo cambio programado: {usuario.horarioProximo.horarioNombre} desde{" "}
              {fechaCorta(usuario.horarioProximo.validFrom)}.
            </p>
          )}
          {horarios.length === 0 && (
            <p className="mt-2 text-sm text-gris">
              Todavía no hay horarios cargados. Podés crearlos en el desplegable Horarios de Usuarios.
            </p>
          )}
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Permisos</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              name="esAdmin"
              defaultChecked={usuario?.esAdmin}
              disabled={esYo}
              className="h-4 w-4 accent-oscuro"
            />
            Administrador (gestiona usuarios y herramientas; no ve recibos de sueldo)
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              name="veDatosSalud"
              defaultChecked={usuario?.veDatosSalud}
              disabled={esYo}
              className="h-4 w-4 accent-oscuro"
            />
            Puede ver datos de afiliados (nombre, plan, autorización)
          </label>
          {cargaRecibosDisponible && (
            <label className="inline-flex items-center gap-2">
              <input type="hidden" name="cargaRecibosDisponible" value="1" />
              <input
                type="checkbox"
                name="cargaRecibos"
                defaultChecked={usuario?.cargaRecibos}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Puede cargar recibos (sube, publica y ve los recibos de sueldo de todos)
            </label>
          )}
          {habilitaVencidasDisponible && (
            <label className="inline-flex items-center gap-2">
              <input type="hidden" name="habilitaVencidasDisponible" value="1" />
              <input
                type="checkbox"
                name="habilitaVencidas"
                defaultChecked={usuario?.habilitaVencidas}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Puede habilitar tareas vencidas (de los demás, con motivo y nueva fecha; no hace falta ser administrador)
            </label>
          )}
          {gestionaCoberturasDisponible && (
            <label className="inline-flex items-center gap-2">
              <input type="hidden" name="gestionaCoberturasDisponible" value="1" />
              <input
                type="checkbox"
                name="gestionaCoberturas"
                defaultChecked={usuario?.gestionaCoberturas}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Gestiona coberturas especiales (padrón con datos de salud; ser administrador no alcanza)
            </label>
          )}
          {editaPrestadoresDisponible && (
            <label className="inline-flex items-center gap-2">
              <input type="hidden" name="editaPrestadoresDisponible" value="1" />
              <input
                type="checkbox"
                name="editaPrestadores"
                defaultChecked={usuario?.editaPrestadores}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Puede editar prestadores (agrega, edita, suma observaciones y actualiza el Excel; ser administrador no alcanza)
            </label>
          )}
          {autorizaFormulariosDisponible && (
            <label className="inline-flex items-center gap-2">
              <input type="hidden" name="autorizaFormulariosDisponible" value="1" />
              <input
                type="checkbox"
                name="autorizaFormularios"
                defaultChecked={usuario?.autorizaFormularios}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Autoriza formularios de coberturas (el médico: ve y decide solo los formularios que se le envían, no el padrón; ser administrador no alcanza)
            </label>
          )}
          {asignaTareasDisponible && (
            <PermisoAsignarTareas
              personas={personas}
              fichaId={usuario?.id}
              asignaTareas={usuario?.asignaTareas ?? false}
              asignables={usuario?.asignables ?? []}
              esAdmin={usuario?.esAdmin ?? false}
              esYo={esYo}
            />
          )}
          {consultasExternosDisponible && (
            <PermisoConsultasExternos
              externos={externos}
              consultasExternos={usuario?.consultasExternos ?? false}
              asignados={usuario?.externosAsignados ?? []}
              esAdmin={usuario?.esAdmin ?? false}
              esYo={esYo}
            />
          )}
          {recibeComunicadosDisponible && (
            <label className="inline-flex items-center gap-2">
              <input type="hidden" name="recibeComunicadosDisponible" value="1" />
              <input
                type="checkbox"
                name="recibeComunicados"
                defaultChecked={usuario ? usuario.recibeComunicados : true}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Recibe comunicados de Novedades (avisos en el inicio y sección Comunicados)
            </label>
          )}
          {editando && (
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                name="activo"
                defaultChecked={usuario?.activo}
                disabled={esYo}
                className="h-4 w-4 accent-oscuro"
              />
              Cuenta activa
            </label>
          )}
        </div>
        {esYo && (
          <p className="mt-2 text-sm text-gris">
            Esta es tu cuenta: tus permisos y si la cuenta está activa los cambia otro administrador.
          </p>
        )}
        {!cargaRecibosDisponible && (
          <p className="mt-2 text-sm text-gris">
            La casilla “Puede cargar recibos” aparece cuando se aplique en la base la migración de recibos.
          </p>
        )}
      </fieldset>
        </>
      )}

      <div aria-live="polite">
        {estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}
      </div>

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Guardando…" : editando ? "Guardar cambios" : "Crear usuario"}
      </button>
    </form>
  );
}

export function FormResetClave({ id }: { id: string }) {
  const [estado, accion, enviando] = useActionState<EstadoAdmin, FormData>(resetearClave, {});

  return (
    <form action={accion} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <div>
        <label htmlFor="clave-nueva" className="mb-1.5 block text-sm font-semibold">
          Nueva contraseña provisoria
        </label>
        <input id="clave-nueva" name="clave" type="text" required minLength={10} autoComplete="off" className="campo max-w-sm" />
      </div>
      <div aria-live="polite">
        {estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}
        {estado.ok && (
          <p className="text-sm font-semibold text-ok">
            Contraseña cambiada. Pasásela a la persona: el portal le va a pedir que la cambie al entrar.
          </p>
        )}
      </div>
      <button type="submit" className="boton-sec" disabled={enviando}>
        {enviando ? "Cambiando…" : "Poner contraseña provisoria"}
      </button>
    </form>
  );
}
