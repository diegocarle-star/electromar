// Un paso numerado dentro de la tarjeta de un convertidor (Farmanexus,
// Cuadros Tarifarios). El número es decorativo: el título dice el paso.
export function Paso({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-linea px-5 py-6 last:border-b-0 sm:px-6" aria-labelledby={`paso-${n}`}>
      <h3 id={`paso-${n}`} className="mb-4 flex items-center gap-3 font-semibold text-oscuro">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-oscuro text-sm text-white" aria-hidden="true">
          {n}
        </span>
        {titulo}
      </h3>
      {children}
    </section>
  );
}
