"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { registrarRecibo } from "@/app/(portal)/recibos/cargar/acciones";
import { rutaArchivo, sugerirEmpleado } from "@/lib/recibos/formato";
import type { Empleado } from "@/lib/recibos-carga";
import { descartarDeStorage, nombreVisible, subirAStorage, tamanoLegible, validarArchivo } from "./archivo";

type Estado = "esperando" | "subiendo" | "listo" | "aviso" | "error";
type Item = { clave: string; nombre: string; tamano: number; estado: Estado; detalle: string };

const MAXIMO_POR_VEZ = 60;

const ESTILO: Record<Estado, string> = {
  esperando: "text-gris",
  subiendo: "text-gris",
  listo: "text-ok font-semibold",
  aviso: "text-bordo font-semibold",
  error: "text-error font-semibold",
};

// Paso 2 de la carga: elegir o arrastrar los PDF. Cada archivo se valida en
// el navegador, se sube directo a Storage y se anota en la base. Si el nombre
// del archivo empieza con un usuario, se lo propone; la asignación se ve (y
// se cambia) en la revisión, antes de publicar.
export function SubirRecibos({
  loteId,
  demo,
  empleados,
  ocupados,
}: {
  loteId: number;
  demo: boolean;
  empleados: Empleado[]; // solo activos
  ocupados: string[]; // personas que ya tienen recibo en esta carga
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [trabajando, setTrabajando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);

  const actualizar = (clave: string, cambios: Partial<Item>) =>
    setItems((lista) => lista.map((i) => (i.clave === clave ? { ...i, ...cambios } : i)));

  async function procesar(archivos: File[]) {
    if (trabajando || archivos.length === 0) return;
    const lote = archivos.slice(0, MAXIMO_POR_VEZ);
    const nuevos = lote.map((a, n) => ({
      clave: `${Date.now()}-${n}`,
      nombre: nombreVisible(a),
      tamano: a.size,
      estado: "esperando" as Estado,
      detalle: "En espera",
    }));
    setItems((lista) => [...nuevos, ...lista]);
    setTrabajando(true);

    // Personas que ya tienen recibo (en la carga o en esta misma tanda).
    const usados = new Set(ocupados);
    // Uno por uno: es más lento, pero el progreso se entiende y no satura.
    for (let n = 0; n < lote.length; n++) {
      const archivo = lote[n];
      const { clave } = nuevos[n];
      actualizar(clave, { estado: "subiendo", detalle: "Revisando…" });

      const problema = await validarArchivo(archivo);
      if (problema) {
        actualizar(clave, { estado: "error", detalle: problema });
        continue;
      }

      const sugerido = sugerirEmpleado(archivo.name, empleados);
      const repetido = sugerido !== null && usados.has(sugerido.id);
      const perfilId = sugerido && !repetido ? sugerido.id : null;

      const ruta = rutaArchivo(loteId, crypto.randomUUID());
      if (!demo) {
        actualizar(clave, { detalle: "Subiendo…" });
        const errorSubida = await subirAStorage(ruta, archivo);
        if (errorSubida) {
          actualizar(clave, { estado: "error", detalle: errorSubida });
          continue;
        }
      }

      const r = await registrarRecibo({ loteId, ruta, nombre: archivo.name, tamano: archivo.size, perfilId });
      if (r.error) {
        if (!demo) await descartarDeStorage(ruta);
        actualizar(clave, { estado: "error", detalle: r.error });
        continue;
      }
      if (r.perfilId) usados.add(r.perfilId);

      if (repetido || r.aviso) {
        const quien = sugerido?.nombre ?? "alguien";
        actualizar(clave, {
          estado: "aviso",
          detalle: `Subido, para revisar: parecía de ${quien}, que ya tiene un recibo en esta carga.`,
        });
      } else if (r.perfilId) {
        const quien = empleados.find((e) => e.id === r.perfilId)?.nombre ?? "";
        actualizar(clave, { estado: "listo", detalle: `Subido · sugerido: ${quien} (revisalo abajo)` });
      } else {
        actualizar(clave, { estado: "aviso", detalle: "Subido · para revisar: elegí a quién corresponde." });
      }
    }

    setTrabajando(false);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  const hechos = items.filter((i) => i.estado !== "esperando" && i.estado !== "subiendo").length;

  return (
    <div>
      <label
        htmlFor="archivos-recibos"
        onDragOver={(e) => {
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastrando(false);
          procesar(Array.from(e.dataTransfer.files));
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-medio border-2 border-dashed px-6 py-10 text-center transition-colors ${
          arrastrando ? "border-bordo bg-superficie" : "border-linea bg-superficie hover:border-gris"
        } ${trabajando ? "pointer-events-none opacity-60" : ""}`}
      >
        <span className="text-lg font-semibold text-oscuro">Arrastrá los PDF acá</span>
        <span className="mt-1 text-gris">o tocá para elegirlos. Un PDF por persona, hasta 4 MB cada uno.</span>
        <span className="boton-sec mt-4">Elegir archivos</span>
        <input
          ref={input}
          id="archivos-recibos"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          disabled={trabajando}
          className="sr-only"
          onChange={(e) => procesar(Array.from(e.target.files ?? []))}
        />
      </label>
      <p className="mt-2 text-sm text-gris">
        Si el nombre del archivo empieza con el usuario de la persona (por ejemplo <code>ana_octubre.pdf</code>), el portal
        lo propone. Nada se publica hasta que confirmes en el paso 4.
        {demo && " En “Datos de ejemplo” los archivos no se suben: solo se anotan su nombre y su tamaño."}
      </p>

      {items.length > 0 && (
        <div className="mt-5" aria-live="polite">
          <p className="text-sm font-semibold">
            {trabajando ? `Procesando ${hechos} de ${items.length}…` : `Listo: ${hechos} de ${items.length} procesados.`}
          </p>
          <ul className="mt-2 overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
            {items.map((i) => (
              <li key={i.clave} className="grid gap-1 border-b border-linea px-4 py-3 last:border-b-0 sm:grid-cols-[1fr_auto] sm:gap-4">
                <span className="break-all">
                  {i.nombre} <span className="text-sm text-gris">({tamanoLegible(i.tamano)})</span>
                </span>
                <span className={`text-sm ${ESTILO[i.estado]}`}>{i.detalle}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
