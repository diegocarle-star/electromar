# Plan: rediseño "SaaS corporativo" del Portal de Empleados

## Contexto

Baltazar quiere llevar el portal (`C:\dev\portal-usuarios`, repo `grupobssistemas/portal-usuarios`) a una estética de SaaS corporativo moderno, siguiendo su maqueta:
- paleta azul institucional, blanco y celestes, con el naranja como acento;
- tarjetas redondeadas con sombra suave y un hero con saludo;
- notificaciones integradas;
- mobile first con menú hamburguesa, sin navegación inferior.

No cambia la lógica: se mantienen todas las rutas, módulos y permisos, y no se agregan dependencias.

**Decisiones del usuario:**
- Ilustración SVG propia en el hero, sin fotos ni personas.
- "Accesos rápidos" sin personalizar: las herramientas siguen agrupadas por área según los permisos.
- Sin modo oscuro, así que el encabezado no lleva sol ni escudo.

**Estado actual:**
- Ya existe un marco de 3 columnas, publicado el 18/11: menú lateral, cajón en el celular con foco, `inert` y Escape, y panel "Lo del día".
- El diseño vive en `DESIGN.md` ("El escritorio de trabajo": plano, sin sombras ni ilustraciones). Este rediseño **lo reemplaza a propósito**, y la regla del `CLAUDE.md` del repo obliga a actualizar `DESIGN.md` y `.impeccable/design.json`.

**Bloqueo de verificación:** el clon no tiene `.env.local` ni los usuarios de prueba (`CLAUDE.local.md`, que no se versiona). Sin eso no se puede ver nada con sesión iniciada. Se implementa igual, pero el PR queda **en borrador** hasta probarlo en el navegador contra la base de **pruebas**, nunca contra producción.

## Forma de trabajo

- Rama `rediseno-saas` desde `main`, en `C:\dev\portal-usuarios`.
- Los commits salen con la identidad local `grupobssistemas`, que ya está configurada, para que Vercel no los bloquee. Un commit chico por fase, en español.
- Se ejecuta con `subagent-driven-development`: un implementador con Sonnet por fase y un único revisor con Sonnet al final.
- Antes de escribir código: `npm install` y leer la guía de `node_modules/next/dist/docs/` (regla de `AGENTS.md`).
- El plan se copia al repo como `docs/PLAN_REDISENO_SAAS.md`, y el estado se lleva en `docs/ESTADO_REDISENO_SAAS.md`, siguiendo la convención del repo.
- Al cerrar, PR a `main` con merge por **rebase**, nunca squash ni push directo: `main` publica en producción.
- `C:\dev\HANDOFF.md` se actualiza al cerrar cada fase y antes de cada commit.

## Fases

**1. Contrato de diseño.** Archivos: `DESIGN.md`, `.impeccable/design.json` y la línea de colores de `CLAUDE.md`.
- Nueva idea central: SaaS claro, ordenado y amable.
- Reglas que cambian:
  - sombra suave en tarjetas (borde fino **o** sombra marcada, nunca las dos fuertes);
  - ilustración decorativa permitida solo en el hero;
  - la acción principal pasa a azul y el naranja queda como acento (contadores, enlaces `naranja-texto`, foco);
  - la barra azul de 3 px se permite solo en el ítem activo del menú;
  - "BUEN DÍA," en mayúsculas chicas se acepta como saludo.

**2. Tokens y componentes base.** Archivo: `src/app/globals.css` (`@theme` y los bloques `.boton`, `.boton-sec`, `.campo`, `.aviso*`, foco y selección, líneas 1–182 y 670–741).
- Tokens nuevos:
  - `--color-azul` #1d4ed8 (blanco sobre él da ~6,7:1) y `--color-azul-hondo` #1e40af;
  - `--color-cielo` #dbeafe y `--color-cielo-suave` #eff6ff;
  - chips `--color-chip-{azul,violeta,verde}-{fondo,texto}`;
  - `--shadow-tarjeta`, `--shadow-tarjeta-hover` y `--radius-xl` (18 px).
- `--color-celeste` se mantiene, porque lo usa el login.
- `.boton` pasa a azul con texto blanco, y `.boton-sec` a blanco con borde.
- Cada par de colores se valida con un script de contraste en el scratchpad (AA).

**3. Marco nuevo, mobile first.** Archivos: `globals.css` (bloques del marco, líneas 196–527 y 830–1015), `src/components/marco/{navegacion,encabezado,marco,menu-cuenta}.tsx` y `src/lib/consultas/textos.ts`.
- Los media del marco se invierten: la base es el celular, y desde 900 px y desde 1200 px se agrega el escritorio. Los cortes siguen alineados con `marco.tsx:15-16`.
- **Menú:** fondo blanco con borde derecho y marca con la cruz naranja. El ítem activo lleva fondo `cielo-suave`, barra azul hecha con `::before` y `aria-current`, como hoy.
- **Pie del menú:** una tarjeta "¿Necesitás ayuda?" que lleva a `/consultas/nueva` y reemplaza a `.marco-pie`. El texto va en `textos.ts`.
- **Cajón (celular):**
  - se agrega un botón "Cerrar menú" dentro del `<nav>`;
  - el fondo no hace scroll mientras está abierto (`body:has(.menu-abierto){overflow:hidden}`);
  - se cierra tocando afuera, como hoy, con el telón.
- **Encabezado en el celular:** ☰, marca compacta, campana y avatar. El `<h1>` de la sección queda visible en las pantallas internas y solo para lectores de pantalla en el inicio.
- **No se toca** la estructura de nodos de `marco.tsx` (`div.contents[inert]` > `nav`, telones, `.marco-trabajo[inert]`, `aside`), ni los ids `marco-nav` y `marco-dia`, ni `volverFocoA`, `matchMedia` y los z-index (39, 40, 44 y 45).

**4. Inicio.** Archivos: `src/app/(portal)/page.tsx`, `src/components/inicio/tarjeta-herramienta.tsx`, `src/components/icono-herramienta.tsx` y un componente nuevo `src/components/inicio/ilustracion-hero.tsx` (SVG inline con `aria-hidden`).
- **Hero:** degradé `cielo` y `<h2 className="titulo">`, con `.hero-saludo` en mayúsculas chicas y `.hero-nombre` grande. El texto accesible sigue siendo "Buen día, Baltazar" (`saludo()` de `src/lib/saludo.ts`). La mano 👋 va con `aria-hidden` y hay una línea azul corta. En el celular, la ilustración se achica o se oculta.
- **Orden en el JSX:** hero, notificaciones (`.hoy-en-inicio`, ahora **antes** de las herramientas, que en el celular quedan arriba como en la maqueta), grupos de herramientas y la franja `.otra` con el botón azul "Escribir una consulta".
- **Grupos:** salen de `agruparPorArea` (`src/lib/herramientas.ts`), sin cambios. Cada uno lleva un título con ícono y una grilla responsive: 1 columna en el celular y `auto-fill minmax(240px)` en el escritorio.
- **Tarjetas:** usan `.tarjeta*` con sombra suave, un chip de color rotado por índice (azul, violeta, verde) y la flecha en un círculo. El hover levanta la tarjeta 2 px, solo con mouse. Los objetivos táctiles miden 44 px o más.

**5. Notificaciones del día.** Archivos: `src/components/novedades/recuadro-hoy.tsx` y los bloques `.hoy*` y `.noti*` de `globals.css`. El número del día crece, la tarjeta lleva sombra y los enlaces siguen en `naranja-texto`. Los datos, la lógica y los ids (`hoy-panel`, `hoy-inicio`) no cambian.

**6. Pantallas internas y login.**
- Clase nueva `.tabla-contenedor`, que reemplaza la cadena repetida en las 7 tablas: `admin/capacitaciones/page.tsx:53`, `admin/capacitaciones/[id]/page.tsx:61`, `recibos/cargar/page.tsx:67`, `vista-facturas.tsx:336` y `:436`, `novedades/admin.tsx:61` y `tabla-revision.tsx:33`.
- `bg-white` pasa a `bg-superficie` en el JSX. Se revisan `bg-naranja` y los botones a mano.
- Pasada a mano por los componentes más cargados: `vista-facturas`, `novedades/admin`, `form-capacitacion`, `convertidor-farmanexus`, `form-usuario`, `vista-recibos` y `recibos/cargar`.
- Login (`src/app/login/page.tsx` y `components/marca.tsx`) con la paleta nueva, sin tocar `acciones.ts`.

**7. Cierre.**
- Movimiento reducido: sumar `.hero`, `.tarjeta*` y los chips a `transform: none`. Nada de `transition: all` ni `ease-in`.
- Pasada de accesibilidad.
- Documentación: `README` ("Marco del portal"), `CLAUDE.md` (regla del marco y colores), `docs/ESTADO_REDISENO_SAAS.md`, y `C:\dev\HANDOFF.md` y la memoria.

## Verificación

1. Después de cada fase: `npm run lint` y `npm run build` sin errores. Se muestra el comando y su salida.
2. `pruebas/*` sigue igual: no se toca lógica. Si alguna fase toca `src/lib`, se corre el script que corresponda según su `LEEME.md`.
3. **En el navegador**, cuando estén `.env.local` (de pruebas) y los usuarios inventados: `npm run dev` y Playwright MCP.
   - Usuarios: `admin.pruebas`, `liq.prueba` y `emp.uno`.
   - Anchos: 1440, 1024, 768, 390 y 360 px.
   - Rutas: todas las del menú y las herramientas.
   - Controles en cada una: `scrollWidth <= innerWidth`, consola sin errores, un solo `<h1>` y `aria-current` en el enlace activo.
   - Teclado: el cajón abre, el foco va al primer enlace, Escape, tocar afuera, el botón de cerrar, y el foco vuelve al ☰. El panel de la campana se prueba igual.
   - Objetivos de 44 px o más en `pointer: coarse` y movimiento reducido emulado.
   - Capturas de antes y después a 1440 y 390 px para mostrarle a Baltazar.
4. Sin esos archivos, el PR queda en borrador y dice explícitamente "no probado en el navegador".
5. Sin probar, como en el rediseño anterior: un celular real y NVDA.

## Fuera de alcance

Personalizar los accesos, modo oscuro, navegación inferior, foto de stock, cambios de base de datos o de permisos, y dependencias nuevas.
