import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Rutas que se pueden ver sin haber iniciado sesión.
const RUTAS_PUBLICAS = ["/login"];

export async function updateSession(request: NextRequest) {
  let respuesta = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          respuesta = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            respuesta.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([key, value]) =>
            respuesta.headers.set(key, value),
          );
        },
      },
    },
  );

  // IMPORTANTE: no poner código entre createServerClient y getClaims().
  // getClaims() verifica el token y, si venció, lo renueva.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const conSesion = Boolean(claims?.sub);

  const ruta = request.nextUrl.pathname;
  const esPublica = RUTAS_PUBLICAS.some((r) => ruta === r || ruta.startsWith(`${r}/`));
  const esRutaExterna = ruta === "/externo" || ruta.startsWith("/externo/");
  const esAdjunto = ruta.startsWith("/adjuntos/");

  // Sin sesión y en una ruta privada → al login.
  if (!conSesion && !esPublica) {
    return redirigir(request, "/login", respuesta);
  }

  if (conSesion && claims?.sub) {
    // UX: aislar al usuario externo en /externo (la seguridad real sigue en RLS).
    const { data: perfil, error } = await supabase
      .from("perfiles")
      .select("tipo, debe_cambiar_clave")
      .eq("id", claims.sub)
      .maybeSingle();

    const esExterno = !error && perfil?.tipo === "externo";
    if (esExterno) {
      if (perfil?.debe_cambiar_clave && !ruta.startsWith("/externo/cuenta") && !esAdjunto) {
        return redirigir(request, "/externo/cuenta?primera=1", respuesta);
      }
      if (esPublica || (!esRutaExterna && !esAdjunto)) {
        return redirigir(request, "/externo", respuesta);
      }
      return respuesta;
    }

    if (!error && esRutaExterna) {
      return redirigir(request, "/", respuesta);
    }
  }

  // Con sesión y en el login → al inicio.
  if (conSesion && esPublica) {
    return redirigir(request, "/", respuesta);
  }

  return respuesta;
}

// Al redirigir hay que copiar las cookies de sesión renovadas;
// si no, el usuario puede quedar deslogueado de golpe.
function redirigir(request: NextRequest, destino: string, base: NextResponse) {
  const url = request.nextUrl.clone();
  const [pathname, search] = destino.split("?");
  url.pathname = pathname;
  const params = new URLSearchParams(search ?? "");
  const rsc = request.nextUrl.searchParams.get("_rsc");
  if (rsc && !params.has("_rsc")) params.set("_rsc", rsc);
  const qs = params.toString();
  url.search = qs ? `?${qs}` : "";
  const redireccion = NextResponse.redirect(url);
  base.cookies.getAll().forEach((cookie) => redireccion.cookies.set(cookie));
  return redireccion;
}
