# Plan: rediseño del marco del portal (3 columnas)

Escrito el 17/11/2026. Lo ejecuta Claude Code, por fases y con OK de Agustín entre fases.

- **Prototipo de referencia**: `docs/prototipo-rediseno/index.html`. Para verlo, abrir el archivo en el navegador. También está publicado como artefacto privado en claude.ai.
- **Figma**: archivo "Portal empleados · Rediseño", en los borradores de Agustín. Tiene:
  - los tokens (colores, espacios, radios);
  - los estilos de texto;
  - los componentes `Herramienta` y `Notificación`;
  - la pantalla Inicio en escritorio.

## 0. Antes de empezar

- **Rama**: `rediseno-marco`, que sale de `recibos-y-notificaciones`. El marco nuevo usa los contadores de recibos y novedades, así que necesita esa rama.
- **Orden de publicación**: primero se publica recibos + novedades, siguiendo `docs/PUBLICAR_NOVEDADES.md`. Después, el rediseño, como un merge aparte. Así cada publicación es chica y fácil de deshacer.
- **Base**: el rediseño **no toca la base**. No hay migraciones nuevas, no cambian RLS ni RPC, y no se crean tablas. Publicarlo es solo el merge a `main`.
- **Next 16**: leer `AGENTS.md` y las guías de `node_modules/next/dist/docs/` antes de escribir código. Prestar atención a `template.tsx`, a `Link` y a los componentes de cliente.
- **Base de datos**: `.env.local` apunta a la base de **pruebas**. Para probar se usan los usuarios `admin.pruebas`, `liq.prueba`, `emp.uno` y `emp.dos`.

## 1. Qué cambia y qué no

| Cambia | No cambia |
|---|---|
| El marco: la barra superior pasa a ser una navegación lateral, el área central con encabezado y la columna derecha "del día" | El login (`src/app/login`) |
| El inicio: la lista de herramientas pasa a ser una grilla de tarjetas | Lo que hace cada pantalla interna (recibos, facturas, convertidor, capacitaciones, consultas, novedades, usuarios) |
| El recuadro "Hoy" pasa a ser "Notificaciones del día", con la fecha grande | Permisos, RLS, server actions y funciones de `src/lib/*` (salvo lo que se agrega abajo) |
| Tokens nuevos en `globals.css` (los actuales se mantienen) | Colores de marca: marino #0f2d4f y naranja #f28a1e |

**Fuera de alcance**: el formulario propio de horas extra y el chat del asistente dentro del portal. En el prototipo figuran como **propuesta**. Hoy, horas extra es un enlace al formulario de Google de Diego y el asistente es un enlace a NotebookLM. Cada uno sería un módulo nuevo con su propio plan.

## 2. Archivos

### Nuevos

| Archivo | Qué es |
|---|---|
| `src/lib/marco/secciones.ts` | Única lista de secciones con ruta, título, grupo ("Lo mío", "Administración"), ícono y condición (`esAdmin`, `cargaRecibos`, `activo`). De acá salen el menú lateral y el título del encabezado. |
| `src/components/marco/navegacion.tsx` | Cliente. Menú lateral: marca "Portal empleados", grupos, contadores y `aria-current` según `usePathname()`. En celular funciona como cajón: tecla Escape, telón y foco al primer enlace. |
| `src/components/marco/encabezado.tsx` | Cliente. Muestra el grupo y el título de la sección actual. En celular suma el botón del menú. Cuando no se ve la columna del día, suma la campana (con contador) y el avatar. |
| `src/components/marco/menu-cuenta.tsx` | Cliente. Avatar con iniciales y menú con "Mi cuenta" y "Salir". "Salir" usa la acción `cerrarSesion` que ya existe. |
| `src/components/marco/panel-dia.tsx` | Servidor. Columna derecha con dos bloques: "Para hacer" y "Notificaciones del día". En el inicio (≥ 1200 px) es columna; en el resto, un panel lateral que abre la campana (§3). |
| `src/lib/pendientes.ts` | Lee con la sesión del usuario: comunicados que piden confirmación y no se confirmaron, recibos sin ver (`visto_en` nulo), capacitaciones sin aprobar y respuestas nuevas. Solo lee tablas que ya existen. |
| `src/components/inicio/tarjeta-herramienta.tsx` | Tarjeta de la grilla. Reusa `IconoHerramienta` y mantiene el enlace `/ir/<slug>`. Si la herramienta es un enlace externo, abre en otra pestaña y muestra el ícono de "externo". |
| `src/app/(portal)/template.tsx` | Envoltorio que se vuelve a montar en cada navegación. Lleva la animación de entrada del contenido (ver §4). |

### Modificados

| Archivo | Cambio |
|---|---|
| `src/app/(portal)/layout.tsx` | Grilla de 3 columnas: navegación, `<main>` (con encabezado) y panel del día. Las consultas de contadores siguen como están. Se mantiene el estado "Tu cuenta no está habilitada". |
| `src/app/(portal)/page.tsx` | Saludo, grilla 2×2 y una línea con enlace a "Escribir una consulta" en lugar del formulario plegado (**decisión 1**). Por debajo de 1200 px, "Notificaciones del día" va dentro del inicio. |
| `src/components/novedades/recuadro-hoy.tsx` | Rediseño visual: número del día grande y tarjetas por tipo (aviso, cumpleaños, efeméride, consulta). Se envuelve `getDatosHoy` en `cache()` de React para que, si se pinta dos veces (panel e inicio), la base se consulte una sola vez. |
| `src/app/globals.css` | Tokens nuevos: `superficie`, `superficie-2`, `linea-suave`, `tinte-*` y radios. Estado `:active` con escala en `.boton` y `.boton-sec`, y `prefers-reduced-motion`, que ya existe. |
| Páginas internas | Su `<h1>` pasa al encabezado del marco y en la página queda un título de sección. Se ajustan anchos, porque desaparece el `max-w-5xl` del layout. Hoy hay 26 `<h1>`/`max-w-5xl` en `(portal)`: se revisan uno por uno. |

### Se borra (al final, cuando nada lo use)

- `src/components/barra-superior.tsx`
- `src/components/lista-herramientas.tsx` (si la grilla la reemplaza del todo)

## 3. Columna "del día" y anchos

Pedido de Agustín (17/11): la columna derecha aparece **solo en el inicio**. En cualquier otra sección se esconde y queda una campana arriba a la derecha, con el número de avisos del día, que abre "Lo del día" como panel lateral desde la derecha. El panel se cierra con la X, tocando afuera o con Escape, y el foco vuelve a la campana. El mismo `<aside>` hace de columna o de panel según la clase del layout, así que no se pinta dos veces.

| Ancho | Inicio | Otras secciones |
|---|---|---|
| ≥ 1200 px | 232 px de menú, el contenido y 300 px de columna del día. El avatar va arriba a la derecha, en la columna | Menú y contenido. Campana y avatar en el encabezado |
| 900–1199 px | Menú y contenido. Las notificaciones van dentro del inicio, debajo de las herramientas. Campana y avatar en el encabezado | Igual que en escritorio |
| < 900 px | Una columna; el menú se abre como cajón desde la izquierda. Primero las herramientas y después las notificaciones | Campana en el encabezado |

**Densidad.** Agustín pidió todo más chico y con menos peso visual:
- **Texto:** base de 15 px, títulos de 22 a 27 px y encabezado de 56 px de alto.
- **Menú:** ítems de 36 px de alto.
- **Tarjetas de herramientas:** en fila, con el ícono de 40 px a la izquierda, y la grilla hasta 760 px de ancho.
- **Campos y botones:** 40 px de alto. Suben a 44 px en pantallas táctiles, y los campos usan 16 px de letra en el celular para que no se agrande la pantalla al tocarlos.

## 4. Movimiento y terminaciones

Revisado el 17/11 con las skills **impeccable** (modo Operate: herramienta de trabajo) y **emil-design-eng** + **animate**. **design-taste-frontend** no aplica: está pensada para sitios de empresa y landings, no para una app interna. Los valores salen del prototipo:

- **Curvas**: `--ease-out: cubic-bezier(.23,1,.32,1)` para todo lo que entra o responde; `cubic-bezier(.32,.72,0,1)` para el cajón. Nunca `ease-in` ni `transition: all`.
- **Cambio de pantalla**: se navega muchas veces al día, así que la animación es mínima: `template.tsx` aplica opacidad 0→1 y 4 px hacia arriba, en 160 ms. No hace falta HTMX: `<Link>` de Next ya cambia solo el contenido y precarga.
- **Al apretar**: escala 0.97 en botones y 0.985 en tarjetas, con transición de `transform` de 160 ms.
- **Hover**: solo dentro de `@media (hover: hover) and (pointer: fine)`, para que en el celular no queden pegados al tocar. La tarjeta cambia borde y fondo, y la flecha se pone naranja.
- **Elevación**: se declara una sola vez. Las tarjetas llevan borde y no sombra; las sombras quedan para lo que flota (menú de cuenta, modal, aviso flotante).
- **Cajón del menú**: 280 ms. **Menú de cuenta**: 160 ms, escala desde 0.96 con origen arriba a la derecha, donde está el avatar. **Modal**: 180 ms desde el centro.
- **Avisos flotantes (toasts)**: transición (no keyframes), para que se puedan interrumpir. Entran y salen por abajo.
- **Movimiento reducido**: sin desplazamientos ni escalas; se conservan los fundidos de opacidad y color.
- **Superficies del navegador**: color de selección, cursor de texto, barra de scroll y `accent-color` sacados de la paleta. Números tabulares (ya estaban).
- **Notificaciones**: sin etiqueta del tipo arriba del título (impeccable la prohíbe). El tipo se ve por el ícono y el color, y se lee en voz para lectores de pantalla.
- **Contraste**: el texto naranja sobre el fondo naranja claro de las etiquetas pasa a `#9a4a00` (5,6:1; antes 4,4:1).

## 5. Fases

Cada fase termina con `npm run lint` y `npm run build` sin errores, y con Playwright en la base de pruebas (§6).

| Fase | Trabajo | Validación |
|---|---|---|
| **1. Marco** | `secciones.ts`, navegación, encabezado, menú de cuenta y layout de 3 columnas. El panel del día queda vacío. | Todas las rutas abren con el marco nuevo. `emp.uno` no ve el grupo Administración. `liq.prueba` ve "Cargar recibos". |
| **2. Panel del día** | `panel-dia.tsx`, `pendientes.ts` y rediseño de `recuadro-hoy.tsx`. | Con los datos inventados de pruebas aparecen cumpleaños, efeméride y comunicado. Si se marca un recibo como visto, desaparece de "Para hacer". |
| **3. Inicio** | Grilla de tarjetas y línea de consulta. | Cada usuario de prueba ve solo sus herramientas (RLS igual que hoy). |
| **4. Pantallas internas** | Títulos y anchos, una pantalla por commit. | Capturas en escritorio y celular de cada pantalla. |
| **5. Limpieza y documentación** | Borrar los componentes viejos y actualizar `CLAUDE.md`, el README y `docs/ESTADO_REDISENO.md`. | lint, build y la pasada completa de Playwright. |

## 6. Pruebas con Playwright

- **Anchos**: 1440×900, 1024×768, 390×844 y 360×740.
- **Usuarios**: `admin.pruebas`, `liq.prueba` y `emp.uno`.
- **Recorrido**: Inicio, Novedades, Mis recibos, Capacitaciones, Mis consultas, Mi cuenta, Convertidor y Planilla de facturas. Para los admins se suman Usuarios, Consultas, Cargar recibos y Publicar novedades.
- **Qué se controla en cada pantalla**:
  - sin errores de consola;
  - `scrollWidth <= clientWidth`, o sea, que nada se salga del ancho;
  - el título del encabezado coincide con la sección;
  - el enlace activo tiene `aria-current="page"`.
- **Celular**: abrir y cerrar el cajón con el botón, con el telón y con Escape.
- **Capturas**: van en `docs/capturas-rediseno/`. No se suben a GitHub si muestran nombres, aunque sean inventados de la base de pruebas.

## 7. Decisiones pendientes (de Agustín)

1. **Formulario de consulta del inicio**: reemplazarlo por un enlace a "Escribir una consulta" (recomendado, para que el inicio quede más limpio) o dejarlo plegado al final.
2. **Descripción corta en las tarjetas**: el 16/11 se sacaron las descripciones del inicio. Las opciones son volver a ponerlas, que es una migración chica que solo actualiza `herramientas.descripcion`, o dejar la tarjeta solo con el nombre.
3. **"Para hacer"**: en la columna derecha arriba, como propone el prototipo, o dejar ese bloque vacío por ahora.
4. **Nombre del portal**: "Portal empleados" es provisorio. Aparece en la marca y en el título de la pestaña.

## 8. Riesgos

- **Rama base sin publicar**: `recibos-y-notificaciones` todavía no está en `main`. Si cambia, hay que traer esos cambios a `rediseno-marco` antes de seguir.
- **Columnas fijas**: con las columnas laterales `sticky` y scroll propio, un menú largo (admin con todo) en pantallas bajas tiene que poder hacer scroll. Probarlo a 1024×768.
- **Panel del día pintado dos veces**: por debajo de 1200 px se pinta en dos lugares. Hay que usar `cache()` para no duplicar consultas y no poner ids repetidos en el HTML.
- **Accesibilidad del cajón**: el foco tiene que volver al botón al cerrarlo, y el contenido de atrás tiene que quedar `inert` mientras está abierto.
