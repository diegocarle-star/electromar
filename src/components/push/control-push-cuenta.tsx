"use client";

import { BotonInstalar } from "@/components/instalar/boton-instalar";
import { TEXTOS_PUSH } from "@/lib/push/textos";
import { usePush } from "./usar-push";

// Panel en Mi cuenta para activar o desactivar las notificaciones push en
// este dispositivo, o ver qué falta (instalar en iPhone o destrabar permiso).
export function ControlPushCuenta() {
  const { montado, soporte, suscripto, ocupado, error, activar, desactivar } = usePush();

  return (
    <div className="panel mt-4">
      <p className="font-semibold text-oscuro">{TEXTOS_PUSH.cuentaSubtitulo}</p>
      <p className="mt-0.5 text-sm text-gris">{TEXTOS_PUSH.cuentaBajada}</p>

      {!montado ? null : soporte === "instalar-primero-ios" ? (
        <div className="aviso aviso-atencion mt-4 space-y-3">
          <div>
            <p className="font-semibold text-oscuro">{TEXTOS_PUSH.iosInstalarPrimeroTitulo}</p>
            <p className="mt-0.5 text-sm text-gris">{TEXTOS_PUSH.iosInstalarPrimeroDetalle}</p>
          </div>
          <BotonInstalar variante="secundario" />
        </div>
      ) : soporte === "no-compatible" ? (
        <p className="mt-3 text-sm text-gris">{TEXTOS_PUSH.estadoNoCompatible}</p>
      ) : soporte === "sin-clave" ? (
        <p className="mt-3 text-sm text-gris">{TEXTOS_PUSH.estadoSinClave}</p>
      ) : soporte === "bloqueado" ? (
        <div className="aviso mt-4">
          <p className="font-semibold text-oscuro">{TEXTOS_PUSH.bloqueadasTitulo}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gris">
            {TEXTOS_PUSH.bloqueadasPasos.map((paso) => (
              <li key={paso}>{paso}</li>
            ))}
          </ol>
        </div>
      ) : soporte === "otorgado" && suscripto ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-verde-texto">{TEXTOS_PUSH.estadoActivas}</p>
          <button
            type="button"
            className="boton-sec"
            disabled={ocupado}
            onClick={() => void desactivar()}
          >
            {ocupado ? TEXTOS_PUSH.desactivando : TEXTOS_PUSH.botonDesactivar}
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {soporte === "disponible" && (
            <p className="text-sm text-gris">{TEXTOS_PUSH.explicacionPermiso}</p>
          )}
          <button
            type="button"
            className="boton"
            disabled={ocupado}
            onClick={() => void activar()}
          >
            {ocupado ? TEXTOS_PUSH.activando : TEXTOS_PUSH.botonActivar}
          </button>
        </div>
      )}

      <div role="status" aria-live="polite">
        {error && <p className="mt-3 text-sm font-semibold text-error">{error}</p>}
      </div>
    </div>
  );
}
