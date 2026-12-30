# Estado: rediseño "SaaS corporativo"

Plan: `docs/PLAN_REDISENO_SAAS.md`. **Publicado en producción el 19/11/2026** (PR #2, merge con
rebase; Vercel lo publicó sin errores). No toca la base: no hay migraciones ni cambios de RLS,
RPC o tablas, y no cambia lógica, textos visibles ni permisos. Por eso, si algo falla, alcanza con
Vercel > Deployments > el deploy anterior > **Instant Rollback**.

> **Actualización 19/11 (PR #5, publicado en producción el 19/11):** pedido de Diego. El portal usa el logo oficial y el nombre
> "Pensando Salud", y la paleta pasó a los colores del logo: bordó en lugar de azul, rosa en lugar
> de cielo, verde para el ítem activo y grises neutros en lugar de marino. Los tokens se
> renombraron (`azul` → `bordo`, `cielo` → `rosa`, `marino` → `oscuro`, `naranja` → `verde`). Lo
> que sigue describe la versión azul del 19/11; los colores vigentes están en `DESIGN.md`. También se sacó la ilustración de la compu del hero
> (`ilustracion-hero.tsx`): quedan solo el texto y las formas de color.

> **Después, también el 19/11 y publicados:**
> - **PR #7:** la tarjeta "Notificaciones del día" se rearmó como la maqueta de Baltazar: una fila
>   con la fecha, otra con cuántas notificaciones hay hoy (el número grande en bordó) y "Últimas
>   novedades" con una fila por novedad y chip redondo rosa o verde. Los datos no cambian. No
>   muestra horas ("hace 2 horas"): las novedades no las guardan.
> - **PR #8:** en pantallas bajas (775 px de alto) el menú comprimía el logo y "Portal empleados"
>   quedaba encima de "Inicio". Ahora nada del menú se achica (`flex-shrink: 0`) y, si no entra,
>   hace scroll; el adorno del pie se desplaza con el contenido (`background-attachment: local`).

## 1. Qué se hizo, por fase (un commit por fase, en `main`)

| Commit | Fase | Qué quedó |
|---|---|---|
| `17c90ec`-`b1f2d40` | 1 y 2 | Contrato de diseño (`DESIGN.md`, `.impeccable/design.json`) y tokens en `globals.css`: azul, cielo, chips de color, sombras de tarjeta, radios 8/12/16/20. Botones principal azul, secundario con hover cielo y de acento naranja. |
| `cfd9fbc` | 3 | Marco mobile first: menú blanco con ítem activo en cielo y barra azul, tarjeta "¿Necesitás ayuda?" al pie, encabezado de una fila en el celular (☰, marca, campana, avatar) y cajón con botón para cerrar adentro. Se mantienen foco, `inert` y Escape. |
| `4196e03` | 4 y 5 | Inicio con hero (saludo, nombre, ilustración SVG propia), herramientas por área con chips de color y franja "Escribir una consulta". Notificaciones del día con sombra y número grande. |
| `573e578` | 6 | `.panel` y `.tabla-contenedor` en las pantallas internas, avisos sin barra lateral y login con panel de marca. |
| `7b89aec` | 7 | Pasada final (detalle abajo) y documentación. |

Pasada final (fase 7):

- `.panel` y `.tabla-contenedor` dentro de `@layer components`: las utilidades de Tailwind les
  ganan sin `!` (se sacaron `p-6!`/`md:p-8!` del login) y se quitaron las clases repetidas de
  los `<thead>`.
- La flecha de la tarjeta, en hover, queda cielo-suave con borde y ícono azules (como dice `DESIGN.md`).
- `ilustracion-hero.tsx` usa `var(--color-…)` en lugar de hex.
- Objetivos táctiles de 44 px: ver sección 3.
- `DESIGN.md` alineado al código (saludo del hero gris, 0,14em, 600: 4,96:1 sobre el cielo;
  nombre `clamp(30px, 4.2vw, 44px)`; menú de 240 px).

## 2. Clases y tokens nuevos

- Clases: `.panel` (cajas y formularios), `.tabla-contenedor` (tablas con scroll adentro),
  `.enlace-accion` (enlaces y botones de acción chicos; 44 px de alto en táctil), `.hero*`,
  `.tarjeta*`, `.marco-ayuda*`, `.aviso-*`.
- Tokens en `@theme`: `azul`, `azul-hondo`, `cielo`, `cielo-suave`, `chip-{azul,violeta,verde}-{fondo,texto}`,
  `superficie-2`, `linea-suave`, sombras de tarjeta y radios `chico/medio/grande/xl`.
- En táctil o por debajo de 900 px: casillas y círculos de 20 px, y su `<label>` de 44 px como mínimo.

## 3. Cómo se verificó

- **Datos:** Supabase falso local (servidor propio con datos inventados, no versionado), contra
  `next dev` en el puerto 3001.
- **Recorrido** con 3 usuarios por 5 anchos (1440, 1024, 768, 390 y 360): sin scroll horizontal,
  un solo `<h1>`, `aria-current` en el ítem activo (salvo `/cuenta`, que no está en el menú por
  diseño) y consola sin errores.
- Cajón, panel "Lo del día" y teclado (foco al abrir y al cerrar, Escape). Movimiento reducido:
  solo fundidos.
- **Táctil (390 px):** "Volver a…", "Actualizar ahora", pestañas y botones de orden de Facturas
  miden 44 px; casillas de 20 px y sus etiquetas de 44 a 45 px. A 1440 px las casillas siguen
  en 16 px y los enlaces no cambian de aspecto.
- `npm run lint`, `npx tsc --noEmit` y `npm run build` en 0 con el código final.
- Login con un clic real: entra y lleva al inicio.
- **En producción (19/11, después del deploy), en escritorio y con un usuario admin real:**
  inicio, Mis recibos, Novedades, Mis consultas, Capacitaciones, Usuarios y Facturas cargan sin
  avisos de error, sin scroll horizontal y con un solo `<h1>`.
- **En un celular real (19/11):** Baltazar lo revisó en su teléfono, en producción, y anda bien.

## 4. Qué NO se probó

- La base de pruebas real: se publicó sin pasar por ella, por decisión de Baltazar (el cambio es
  solo visual y se revierte con Instant Rollback).
- Lector de pantalla real (NVDA): se controlaron `aria-*`, foco y títulos.
- Tab real: en parte se reemplazó por foco programático.

## 5. Pendientes

- Las pantallas que guardan datos (recibos, consultas, novedades, capacitaciones) se vieron con
  datos inventados y, en producción, solo en lectura: conviene usarlas una vez con cuidado.
