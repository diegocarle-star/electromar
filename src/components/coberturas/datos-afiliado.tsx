import { Campo } from "@/components/coberturas/campo-formulario";
import type { Estado } from "@/components/coberturas/estado-afiliado";
import { ENTES, entidadAlCambiarEnte, entidadesDe } from "@/lib/coberturas/ente-entidad";
import { CIRCUITOS, CONDICIONES, NOMBRE_CIRCUITO, NOMBRE_CONDICION, TEXTOS } from "@/lib/coberturas/textos";
import { LIMITES } from "@/lib/coberturas/validar";

// Datos personales y de cobertura del afiliado (primer bloque del formulario).
export function DatosAfiliado({ e, cambiar }: { e: Estado; cambiar: (cambio: Partial<Estado>) => void }) {
  const entidades = entidadesDe(e.ente);
  // Un afiliado que ya estaba con entidad OSMITA y sin ente: se muestra tal cual, hasta que se elija el ente.
  const entidadSinEnte = e.ente === "" && e.entidad !== "";
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      <legend className="subtitulo mb-3">{TEXTOS.fichaDatos}</legend>
      <Campo id="cob-dni" etiqueta={TEXTOS.campoDni} ayuda={TEXTOS.ayudaDni}>
        <input id="cob-dni" className="campo" inputMode="numeric" autoComplete="off" value={e.dni} onChange={(x) => cambiar({ dni: x.target.value })} />
      </Campo>
      <Campo id="cob-nombre" etiqueta={TEXTOS.campoApellidoNombre}>
        <input id="cob-nombre" className="campo" autoComplete="off" maxLength={LIMITES.nombreAfiliadoMax} value={e.apellidoNombre} onChange={(x) => cambiar({ apellidoNombre: x.target.value })} />
      </Campo>
      <Campo id="cob-cuil" etiqueta={TEXTOS.campoCuil} ayuda={TEXTOS.ayudaCuil}>
        <input id="cob-cuil" className="campo" inputMode="numeric" autoComplete="off" value={e.cuil} onChange={(x) => cambiar({ cuil: x.target.value })} />
      </Campo>
      <Campo id="cob-cuil-titular" etiqueta={TEXTOS.campoCuilTitular}>
        <input id="cob-cuil-titular" className="campo" inputMode="numeric" autoComplete="off" value={e.cuilTitular} onChange={(x) => cambiar({ cuilTitular: x.target.value })} />
      </Campo>
      <Campo id="cob-condicion" etiqueta={TEXTOS.campoCondicion}>
        <select id="cob-condicion" className="campo" value={e.condicion} onChange={(x) => cambiar({ condicion: x.target.value })}>
          <option value="">{TEXTOS.sinCondicion}</option>
          {CONDICIONES.map((c) => (
            <option key={c} value={c}>
              {NOMBRE_CONDICION[c]}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id="cob-ente" etiqueta={TEXTOS.campoEnte} ayuda={TEXTOS.ayudaEnteEntidad}>
        <select
          id="cob-ente"
          className="campo"
          value={e.ente}
          onChange={(x) => cambiar({ ente: x.target.value, entidad: entidadAlCambiarEnte(x.target.value, e.entidad) })}
        >
          <option value="">{TEXTOS.sinEnteElegido}</option>
          {ENTES.map((en) => (
            <option key={en} value={en}>
              {en}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id="cob-entidad" etiqueta={TEXTOS.campoEntidad} ayuda={entidadSinEnte ? TEXTOS.avisoEnteSinCompletar : undefined}>
        <select
          id="cob-entidad"
          className="campo"
          value={e.entidad}
          disabled={e.ente === ""}
          onChange={(x) => cambiar({ entidad: x.target.value })}
        >
          <option value="">{e.ente === "" && !entidadSinEnte ? TEXTOS.elegiPrimeroEnte : TEXTOS.sinEntidadElegida}</option>
          {entidadSinEnte && <option value={e.entidad}>{e.entidad}</option>}
          {entidades.map((en) => (
            <option key={en} value={en}>
              {en}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id="cob-plan" etiqueta={TEXTOS.campoPlan}>
        <input id="cob-plan" className="campo" maxLength={LIMITES.planMax} value={e.plan} onChange={(x) => cambiar({ plan: x.target.value })} />
      </Campo>
      <Campo id="cob-circuito" etiqueta={TEXTOS.campoCircuito}>
        <select id="cob-circuito" className="campo" value={e.circuito} onChange={(x) => cambiar({ circuito: x.target.value })}>
          {CIRCUITOS.map((c) => (
            <option key={c} value={c}>
              {NOMBRE_CIRCUITO[c]}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id="cob-provincia" etiqueta={TEXTOS.campoProvincia}>
        <input id="cob-provincia" className="campo" maxLength={LIMITES.provinciaMax} value={e.provincia} onChange={(x) => cambiar({ provincia: x.target.value })} />
      </Campo>
      <Campo id="cob-localidad" etiqueta={TEXTOS.campoLocalidad}>
        <input id="cob-localidad" className="campo" maxLength={LIMITES.localidadMax} value={e.localidad} onChange={(x) => cambiar({ localidad: x.target.value })} />
      </Campo>
      <Campo id="cob-retiro" etiqueta={TEXTOS.campoLugarRetiro}>
        <input id="cob-retiro" className="campo" maxLength={LIMITES.lugarRetiroMax} value={e.lugarRetiro} onChange={(x) => cambiar({ lugarRetiro: x.target.value })} />
      </Campo>
      <div className="sm:col-span-2">
        <label htmlFor="cob-notas" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.campoNotas}
        </label>
        <textarea id="cob-notas" rows={3} className="campo" maxLength={LIMITES.notasMax} value={e.notas} onChange={(x) => cambiar({ notas: x.target.value })} />
      </div>
    </fieldset>
  );
}
