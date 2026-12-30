// Next vuelve a montar este envoltorio cada vez que se cambia de sección, así
// que la animación de entrada (.entrada, en globals.css) se repite en cada
// navegación. Es mínima a propósito: se navega muchas veces por día.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="entrada">{children}</div>;
}
