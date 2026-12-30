---
name: Portal empleados · Pensando Salud
description: Portal interno de una red de salud; SaaS corporativo claro, ordenado y amable, con la paleta del logo (bordó y verde).
colors:
  bordo: "#a01745"
  bordo-hondo: "#85123a"
  rosa: "#fbe4ee"
  rosa-suave: "#fdf2f6"
  verde: "#5e9e22"
  verde-claro: "#72b22e"
  verde-texto: "#3a7310"
  verde-suave: "#eef6e5"
  chip-rosa-fondo: "#fbe4ee"
  chip-rosa-texto: "#a01745"
  chip-verde-fondo: "#eaf5dc"
  chip-verde-texto: "#3a7310"
  oscuro: "#1f2430"
  oscuro-hondo: "#15181f"
  gris-claro: "#c9ccd6"
  papel: "#f7f7f9"
  superficie: "#ffffff"
  superficie-2: "#f8f8fa"
  linea: "#dcdde3"
  linea-suave: "#ececf0"
  tinta: "#262a33"
  gris: "#5f6470"
  tinte-neutro: "#f0f0f3"
  tinte-ok: "#e6f3ec"
  tinte-rojo: "#fbeaea"
  borde-atencion: "#f2c4d6"
  borde-ok: "#bfe0cc"
  borde-error: "#f2d4d2"
  ok: "#1d6b3f"
  error: "#a3221c"
  seleccion: "#f6cfe0"
  scroll: "#c9ccd6"
typography:
  numeral:
    fontFamily: "Instrument Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
  display:
    fontFamily: "Instrument Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(30px, 4.2vw, 44px)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Instrument Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(22px, 2.4vw, 27px)"
    fontWeight: 650
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Instrument Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Instrument Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"tnum\" 1"
  label:
    fontFamily: "Instrument Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.3
  caption:
    fontFamily: "Instrument Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  chico: "8px"
  medio: "12px"
  grande: "16px"
  xl: "20px"
  pastilla: "11px"
  circulo: "50%"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.bordo}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.chico}"
    padding: "0 18px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.bordo-hondo}"
  button-secondary:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.oscuro}"
    rounded: "{rounded.chico}"
    padding: "0 14px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.rosa-suave}"
  button-accent:
    backgroundColor: "{colors.verde}"
    textColor: "{colors.oscuro-hondo}"
    rounded: "{rounded.chico}"
    padding: "0 16px"
    height: "40px"
  button-accent-hover:
    backgroundColor: "{colors.verde-claro}"
  input:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.chico}"
    padding: "8px 11px"
    height: "40px"
  nav-item:
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.chico}"
    padding: "0 10px"
    height: "40px"
  nav-item-active:
    backgroundColor: "{colors.verde-suave}"
    textColor: "{colors.verde-texto}"
  tool-card:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.grande}"
    padding: "16px"
  hero:
    backgroundColor: "{colors.superficie-2}"
    textColor: "{colors.oscuro}"
    rounded: "{rounded.xl}"
    padding: "24px 28px"
  notice:
    backgroundColor: "{colors.superficie-2}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.medio}"
    padding: "12px 14px"
  notice-attention:
    backgroundColor: "{colors.rosa-suave}"
  notice-ok:
    backgroundColor: "{colors.tinte-ok}"
  notice-error:
    backgroundColor: "{colors.tinte-rojo}"
    textColor: "{colors.error}"
  counter-badge:
    backgroundColor: "{colors.bordo}"
    textColor: "{colors.superficie}"
    rounded: "10px"
    height: "20px"
    padding: "0 6px"
---

# Design System: Portal empleados · Pensando Salud

## Overview

**Creative North Star: "El SaaS amable"**

El portal es una herramienta de trabajo con cara de producto moderno: **claro, ordenado y amable**. Un menú blanco a la izquierda, una mesa con tarjetas de sombra suave en el centro, y un hero con saludo que recibe a quien entra. Lo usan unas cinco personas todos los días, así que cada decisión se mide por cuánto ayuda a terminar una tarea rápido y sin dudar; la calidez está en el saludo, los rosas y verdes suaves y las esquinas redondeadas, no en el adorno.

La marca es **Pensando Salud** y su **logo oficial** (una cruz bordó y verde) manda sobre la paleta: la acción es **bordó**, el **verde** marca dónde estás y adorna, y el oscuro ordena títulos y texto fuerte. El logo es el PNG oficial de `public/marca/` (completo en el menú y el login; la cruz sola en el encabezado del celular y el favicon): no se redibuja y va siempre sobre fondo claro. La densidad es media: texto base de 15 px, ítems del menú de 40 px, botones y campos de 40 px (44 px en táctil). Se mueve poco y rápido: 160 ms para lo que responde, 280 ms para lo que se desliza.

No es un sitio de marketing (sin fotos, personas ni frases de venta), no es un sistema viejo de obra social (sin tablas grises apretadas ni letras chiquitas) y no es una app de juegos (sin colores saturados por todos lados).

**Key Characteristics:**
- Mobile first: una columna con menú en cajón; menú fijo desde 900 px y columna "del día" desde 1200 px.
- Tarjetas redondeadas con borde muy suave y sombra suave; lo que flota, con sombra más marcada.
- Bordó para actuar, verde para ubicar y adornar, oscuro para titular.
- Una sola familia tipográfica (Instrument Sans) con números tabulares.
- Movimiento corto, de salida fuerte, y con versión para "movimiento reducido".

## Colors

Base clara y neutra (papel, blanco, grises) con un bordó que actúa y un verde que acompaña, los dos del logo. Ratios WCAG calculados con la fórmula de luminancia relativa.

### Primary
- **Bordó institucional** (bordo, #a01745): la acción. Fondo del botón principal (texto blanco, 7,77:1), enlaces de acción, número de notificaciones de hoy, nombre del hero, avatar y contadores. Su variante **bordo-hondo** (#85123a) es hover y pressed.
- **Rosa** (rosa #fbe4ee) y **rosa suave** (rosa-suave #fdf2f6): los tintes del bordó. Chips, hover, franja "¿Te falta una herramienta?", notificaciones "sin leer" y avisos de atención. El bordó sobre rosa da 6,45:1 y sobre rosa-suave 7,11:1.
- **Verde** (verde, #5e9e22): relleno de acento. Barras, íconos, bordes y el botón de acento. **Nunca texto**: sobre blanco da solo 3,29:1. **Verde claro** (verde-claro, #72b22e) es el verde del logo: solo adornos y hover del botón de acento.
- **Verde para texto** (verde-texto, #3a7310): el verde legible. Sobre verde-suave 5,21:1 y sobre blanco 5,24:1. **Verde suave** (verde-suave, #eef6e5) es el fondo del ítem activo del menú y de la tarjeta de ayuda.
- **Oscuro** (oscuro, #1f2430): títulos, texto fuerte. Sobre blanco 15,52:1. **Oscuro hondo** (#15181f) es el texto sobre el verde de acento (5,40:1).

### Chips de herramientas
Dos pares fondo/ícono que alternan por posición en las tarjetas del inicio:
- **Rosa**: fondo #fbe4ee, ícono #a01745 (6,45:1).
- **Verde**: fondo #eaf5dc, ícono #3a7310 (5,11:1).

Son decorativos y alternan sin significado; el nombre de la herramienta va aparte.

### Neutral
- **Papel** (papel, #f7f7f9): fondo general. Gris sobre papel 5,54:1.
- **Superficie** (superficie, #fff): tarjetas, menú, campos, paneles. **Superficie suave** (#f8f8fa): franjas y avisos neutros.
- **Línea** (#dcdde3): bordes de campos y separadores firmes. **Línea suave** (#ececf0): borde muy suave de las tarjetas.
- **Tinta** (#262a33): texto principal. **Gris** (#5f6470): texto secundario e íconos en reposo; sobre blanco 5,93:1.
- **Tinte neutro** (#f0f0f3): hover de los ítems del menú y fondos neutros.
- **Gris claro** (#c9ccd6): texto sobre oscuro (9,67:1).

### Tintes de estado
Rosa suave (atención), tinte ok y tinte rojo para chips de notificaciones, avisos y etiquetas, con su borde (borde-atencion #f2c4d6, borde-ok, borde-error) y el tono fuerte como texto: bordó 7,11:1 sobre rosa-suave, ok 5,70:1, error 6,44:1. La **selección** (#f6cfe0) pinta el halo de los campos con foco.

### Named Rules
**The Bordó Actúa Rule.** La acción principal es bordó, una por pantalla. El verde de relleno solo aparece como botón de acento si hace falta una segunda señal; ante la duda, bordó o secundario.

**The Texto Legible Rule.** Texto de color sobre blanco, papel o tintes va en bordó (7,77:1 sobre blanco, 6,45:1 sobre rosa, 7,11:1 sobre rosa-suave) o en verde-texto (5,24:1 sobre blanco, 5,21:1 sobre verde-suave). El verde de relleno y el verde claro nunca son color de texto.

**The Foco Visible Rule.** El foco es un contorno de 3 px en bordó, separado 2 px: contra blanco 7,77:1 (mínimo exigido, 3:1).

## Typography

**Display Font:** Instrument Sans Variable (con ui-sans-serif, system-ui)
**Body Font:** Instrument Sans Variable
**Label/Mono Font:** la misma; no hay monoespaciada.

**Character:** Una sola familia, geométrica y cálida, que carga títulos, botones, datos y texto corrido. La jerarquía sale del peso (400, 500, 600, 650, 700) y de pasos de tamaño chicos, no de mezclar fuentes. Números tabulares en todo el portal.

### Hierarchy
- **Numeral** (700, 40 px, interlineado 1, -0,03em): cuántas notificaciones hay hoy, en bordó.
- **Display** (700, de 30 a 44 px con `clamp(30px, 4.2vw, 44px)`, -0,03em): solo el nombre en el hero del inicio (`.hero-nombre`), en bordó.
- **Headline** (650, de 22 a 27 px, 1,15, -0,02em): el título de cada pantalla (`.titulo`, un `<h2>`). Con `text-wrap: balance`.
- **Title** (650, 16 px; 18 px en celular): el `<h1>` del encabezado y los nombres de tarjetas (15 px).
- **Body** (400, 15 px, 1,5): texto corrido y bajadas (`.bajada`, hasta 62ch). En el celular los campos suben a 16 px.
- **Label** (500, 14 px): ítems del menú, botones (650 el primario, 600 el secundario).
- **Caption** (600, 12 px): títulos de grupo del menú, el grupo sobre el título del encabezado y los contadores.

### Named Rules
**The Un Solo h1 Rule.** El `<h1>` de cada pantalla es el del encabezado del marco. En la pantalla va `<h2 class="titulo">` y los subtítulos desde `<h3>`, sin saltar niveles. En el inicio el `<h1>` queda solo para lectores de pantalla y el saludo del hero es el `<h2>`.

**The Sin Rótulo Rule.** Nada de etiquetas en mayúsculas arriba de un título. **Única excepción:** el saludo del hero ("BUEN DÍA,"), en mayúsculas chicas (12 px, 600, espaciado de 0,14em, color gris: más de 5:1 sobre el fondo del hero, más que el 4,5:1 mínimo) arriba del nombre grande. Es un saludo, no un rótulo de categoría. El texto accesible sigue siendo "Buen día, Nombre" y la mano 👋 va con `aria-hidden`.

## Layout

**Mobile first.** La base es el celular: una columna, encabezado con ☰, la cruz del logo, la campana y el avatar, y el menú como cajón. Dos cortes agregan el escritorio:

- **Desde 900 px:** el menú queda fijo a la izquierda (240 px, `sticky` y con scroll propio) y desaparecen el ☰ y el telón.
- **Desde 1200 px:** en el inicio aparece la columna del día (300 px) a la derecha. En el resto de las pantallas queda la campana, que abre "Lo del día" como panel desde la derecha (340 px).

Hasta 1199 px las notificaciones del día van **dentro del inicio, antes de las herramientas**. El encabezado mide 56 px (60 px en celular), pegado arriba, fondo blanco al 92 % con desenfoque de 8 px.

El contenido llega hasta **880 px**; las pantallas con tablas anchas se marcan como **pantalla ancha** y llegan a 1200 px. Las herramientas del inicio van en 1 columna en el celular y en `auto-fill` con columnas de 240 px como mínimo en el escritorio. La columna del menú fijo mide 240 px. Márgenes laterales de 16 a 32 px. Ritmo: grupos apretados (4 a 12 px) y separación generosa entre bloques (24 a 32 px).

## Elevation & Depth

Capas de color (papel, superficie, rosa-suave y verde-suave) más **sombra suave** en las tarjetas y **sombra marcada** solo en lo que flota. Las sombras son de gris neutro (`rgb(31 36 48 / …)`).

### Shadow Vocabulary
- **Tarjeta** (`0 1px 2px rgb(31 36 48 / 0.04), 0 4px 16px rgb(31 36 48 / 0.06)`): tarjetas de herramientas, hero, notificaciones del día y recuadros. Con borde de línea suave.
- **Tarjeta hover** (`0 2px 4px rgb(31 36 48 / 0.05), 0 8px 24px rgb(31 36 48 / 0.10)`): al pasar el mouse, junto con subir 2 px.
- **Flota** (`0 2px 4px rgb(31 36 48 / 0.06), 0 12px 28px rgb(31 36 48 / 0.12)`): lo que flota encima de todo: menú de cuenta, cajón del menú en el celular y panel "Lo del día".

### Named Rules
**The Borde Fino y Sombra Suave Rule.** Una tarjeta lleva borde fino (linea-suave) y sombra suave. Nunca borde fuerte con sombra fuerte: el borde firme (linea) es para campos y tablas; la sombra marcada, solo para lo que flota.

## Shapes

Esquinas redondeadas en cuatro pasos: **chico** (8 px) para botones, campos e ítems del menú; **medio** (12 px) para avisos, el menú de cuenta y las notificaciones; **grande** (16 px) para tarjetas de herramientas y recuadros; **xl** (20 px) para el hero y las tarjetas grandes. Las etiquetas son pastillas (11 px de radio, 22 px de alto); el avatar, la flecha de las tarjetas y los contadores son círculos. Los bordes son de 1 px.

## Components

Firmes y amables: responden al toque (se achican apenas) y no se lucen de más.

### Buttons
- **Shape:** esquinas chicas (8 px), 40 px de alto (44 px en táctil).
- **Primary:** fondo bordó, texto blanco (7,77:1) en 14 px y peso 650. Uno por pantalla. Hover y pressed: bordo-hondo.
- **Secondary:** fondo blanco, borde línea de 1 px, texto oscuro en peso 600. Hover (solo mouse): borde bordó y fondo rosa-suave. Variante **chica** de 32 px.
- **Acento:** fondo verde con texto oscuro hondo (5,40:1); hover en verde-claro. Solo si hace falta una segunda señal.
- **Focus:** contorno de 3 px en bordó, separado 2 px. **Active:** escala 0,97 en 160 ms. Deshabilitado: opacidad 0,55.

### Chips
- **Etiquetas:** pastillas de 22 px con tinte de fondo y tono fuerte ("Recibo nuevo", estados). Las insignias (Admin, Sin controlar, Abierta, sin leer) llevan fondo bordó y texto blanco.
- **Contadores:** bordó con texto blanco, de 20 px en el menú o de 18 px con borde blanco sobre la campana. Se leen en voz ("2 esperan respuesta").

### Hero del inicio
Ancho completo, fondo con degradé a 120° de blanco a superficie-2 y a verde-suave, borde linea-suave, esquinas xl y sombra tarjeta. De adorno lleva un **arco verde** (anillo del verde del logo al 22 %) arriba a la derecha y una **media luna bordó** abajo a la derecha. Arriba, el saludo en mayúsculas chicas ("BUEN DÍA,"); debajo, el nombre en display y en bordó; la bajada; y una raya bordó corta (40 × 3 px, redondeada).
- **Sin ilustración:** el hero lleva solo el texto y las formas de color (arco verde y media luna bordó). La compu en SVG que había se sacó el 19/11 a pedido de Baltazar.

### Cards / Containers
- **Corner Style:** grande (16 px). **Background:** superficie. **Border:** linea-suave de 1 px. **Shadow:** tarjeta. **Padding:** 16 a 20 px.
- **Tarjeta de herramienta:** chip de 44 px con color alternado (rosa o verde), nombre en 650 y una flecha en un círculo rosa-suave con flecha bordó. Toda la tarjeta es el enlace. Con mouse sube 2 px, toma la sombra hover y la flecha pasa a fondo rosa con borde bordó. Si abre otra pestaña lleva el ícono de "externo" y lo dice en voz. Objetivo táctil de 44 px o más.
- **Grupos de herramientas:** por área, cada uno con un título (`<h3>`) con ícono.
- **Franja final:** "¿Te falta una herramienta?": fondo rosa-suave, borde rosa, ícono bordó en un cuadro blanco, texto de ayuda y el botón bordó "Escribir una consulta".

### Inputs / Fields
- **Style:** fondo blanco, borde línea de 1 px, esquinas chicas, 40 px de alto, texto de 15 px (16 px en celular).
- **Contraseña con ojito:** el campo lleva adentro, a la derecha, un botón de 44 px con el ícono de ojo en gris. Al tocarlo muestra lo escrito, el ícono pasa a ojo tachado en bordó y `aria-pressed` queda en true. Se oculta el ojito propio de Edge para que no aparezcan dos.
- **Focus:** borde bordó y halo de 3 px en rosa. **Hover:** borde gris (solo con mouse).

### Navigation
- **Menú lateral:** fondo blanco con borde derecho de línea suave. Arriba, el logo oficial de Pensando Salud y "Portal empleados"; grupos con título de 12 px; ítems de 40 px (44 px en táctil) con ícono de 18 px en gris. En escritorio (desde 900 px) cierra con un adorno al pie (media luna bordó y arco verde, en gradientes radiales), con relleno inferior para que no tape la tarjeta de ayuda.
- **Activo:** fondo verde-suave, texto e ícono verde-texto, peso 650, `aria-current="page"` y una **barra verde de 3 px redondeada** a la izquierda (`::before`). Es la única barra lateral permitida en el sistema. Las herramientas marcan "Inicio".
- **Hover:** fondo tinte-neutro, solo con mouse.
- **Grupo plegable (Administración):** cerrado por defecto, como una fila con borde suave y fondo superficie-2: título, debajo "N opciones" en gris, el contador sumado de lo que hay adentro (si hay) y una flecha bordó que gira 90° al abrir. Se abre solo si la pantalla actual es del grupo.
- **Pie del menú:** tarjeta "¿Necesitás ayuda?" con fondo verde-suave, el ícono en un círculo blanco con verde-texto, un texto corto y un enlace a escribir una consulta (hover: borde interno verde). Debajo va el recuadro compacto **"Acerca del portal"** (`Baltazar Vila · Agustín Villegas`) hacia `/acerca`, con borde suave y en verde-suave al estar activo, siempre por encima del adorno inferior.
- **Adorno al pie (desde 900 px):** una media luna bordó y un arco verde (el verde del logo al 50 %), hechos con gradientes radiales en el fondo del menú. Van al final del contenido del menú (`background-attachment: local`): si el menú hace scroll, se desplazan con él y los ítems nunca pasan por encima. Un relleno inferior de 104 px deja la tarjeta de ayuda por encima. Nada del menú se achica (`flex-shrink: 0`): si no entra en la altura de la pantalla, el menú hace scroll. En el cajón del celular no van.
- **Celular:** cajón desde la izquierda en 280 ms con la curva del cajón, un telón detrás y lo de atrás inerte. Lleva un **botón de cerrar** adentro; se cierra también con Escape, con el telón o al elegir un enlace, y el foco vuelve al ☰. Con el cajón abierto, el fondo no hace scroll. **Sin navegación inferior.**
- **Encabezado:** el grupo en 12 px arriba del título de la sección (el `<h1>`), la campana con su contador y el avatar bordó con iniciales.

### Video de bienvenida
`<dialog>` modal centrado, de hasta 960 px, blanco, con esquinas xl, sombra flota y telón oscuro al 55 %. Adentro van el título (subtítulo), el botón redondo de cerrar, el video 16:9 con esquinas medias y, al pie, "Lo podés volver a ver desde el menú de tu cuenta." y el botón principal "Empezar". El video arranca solo y en silencio (no tiene sonido), salvo con movimiento reducido. La ventana entra con un fundido de 200 ms. El video sigue la paleta y la tipografía del portal, sin fotos ni personas.

### Login
Dos zonas: el **panel de marca** (arriba en el celular, a la izquierda en escritorio) con degradé de rosa-suave a rosa, el logo oficial completo, "Portal interno" en gris, en escritorio el titular "Las herramientas del equipo, en un solo lugar." en oscuro, y al pie la firma de desarrollo (**Baltazar Vila** y **Agustín Villegas** · Área de Sistemas); de adorno, la cruz del logo grande y recortada en la esquina, al 20 %. Al lado, el formulario en un panel blanco con el botón principal bordó. El panel es claro a propósito: el bordó y el verde del logo no se leen sobre un fondo oscuro.

### Desplegables
- **Desplegable** (`src/components/desplegable.tsx`, `<details>`): para listas largas que no hace falta ver siempre (personas y áreas en Usuarios). Cerrado por defecto. Cabecera de 56 px con borde suave y sombra de tarjeta (sin sombra dentro de un `.panel`): título, debajo cuántos hay en gris, y a la derecha "Mostrar"/"Ocultar" en bordó con la flecha en un círculo rosa-suave que gira al abrir. Con mouse, borde bordó. Lo que se usa siempre (como "Nueva área") va fuera del desplegable.

### Avisos
Borde de 1 px, esquinas medias (12 px), 12 × 14 px de relleno y 14 px de texto. Neutro, atención (rosa), ok (verde) o error (rojo, con el texto en rojo). Nunca una barra gruesa a un costado.

### Notificaciones del día
Tarjeta blanca con tres partes separadas por líneas suaves. **Fecha:** ícono de calendario bordó de 28 px, "Jueves, 19 de noviembre" en 650 y "Fecha actual" en gris. **Cantidad:** campana bordó, el **numeral** bordó con cuántas notificaciones hay hoy, "Notificaciones de hoy" (es el `<h2>` de la tarjeta) y una nota: "Tenés novedades sin leer" si hay comunicados sin abrir o respuestas nuevas, "Estás al día" si no, "Hoy no hay novedades." si no hay nada (cumpleaños y efemérides cuentan, pero no se "leen"). **Últimas novedades:** título con megáfono bordó y "Ver todas →" subrayado a la derecha; una fila por novedad con chip **redondo** de 44 px (rosa con bordó para comunicados y consultas, verde para cumpleaños y efemérides), título en 650 y detalle de 13 px en gris, y a la derecha una flecha `›` bordó (o el ícono de enlace externo). Un comunicado sin leer tiñe la fila de rosa-suave y su marca ("Confirmá que lo leíste") va en bordó. Para admins, al pie, "Administrar novedades →". No se muestran horas ("hace 2 horas"): las novedades no las guardan. **Tareas** (van primero, son lo más urgente): la fila entera teñida y con borde, el chip en blanco con el ícono de tarea; **vencida** en tinte rojo con el detalle en rojo error ("Empleado Dos · hace 3 h"), **por vencer** y **completada tarde** en rosa-suave con el detalle en bordó ("Vence en 5 h", "Con 2 h de retraso"). Las tareas sí muestran cuánto falta o cuánto pasó, porque tienen hora límite. Si hay avisos de tareas, la nota dice "Tenés tareas para atender". Hasta 1199 px va antes de las herramientas; desde 1200 px, en la columna derecha (300 px, con 12 px de margen).

### Chat (Consultas y tareas)
Se reusa tal cual (`src/components/chat/`). **Burbujas:** esquinas medias con la esquina de abajo del lado de quien habla casi recta; las propias a la derecha en `oscuro` con texto blanco, las del otro lado a la izquierda en blanco con borde de línea. Hasta 88 % del ancho en celular y 75 % desde `sm`; adentro, el nombre (solo del otro lado, o de otro admin) y la hora en 12 px. Los mensajes seguidos del mismo autor se juntan (4 px entre ellos). **Separador de día:** pastilla centrada de `tinte-neutro` con "Hoy", "Ayer" o la fecha. **"Visto":** 12 px, peso 600, gris, debajo del último mensaje propio. **Enviando:** la burbuja al 70 % y "Enviando…" en lugar de la hora. **Caja fija abajo:** los mensajes tienen su scroll y la caja no se mueve; el aviso de datos va arriba de ella. **Dos paneles:** lista a la izquierda y conversación a la derecha desde 1200 px; debajo, una sola con "Volver". Un punto bordó de 10 px más el texto "Mensaje nuevo" marca lo no leído: nunca solo color.

### Instalar el portal
**Franja del inicio** (`src/components/instalar/franja-instalar.tsx`): arriba de todo, fondo rosa-suave con borde fino de atención y esquinas medias (nunca barra a un costado). Título 15 px en 600 ("Instalá el portal en tu celular o compu"), bajada de 14 px en gris, el botón principal "Instalar el portal" y el secundario "Ahora no", que la oculta 30 días (localStorage). Solo aparece si el navegador permite instalar y el portal no está instalado. Sin aviso nativo (iPhone, iPad, Safari de Mac), el botón abre un `<dialog>` con los pasos. También hay un botón en el login y un ítem en el menú de cuenta.

### Menú de cuenta
Se abre desde el avatar con escala desde 0,96, origen arriba a la derecha, en 160 ms. Muestra nombre, usuario, "Admin" si corresponde, "Mi cuenta", "Video de bienvenida", "Acerca del portal", "Instalar el portal" (solo si se puede instalar) y "Salir". Se cierra con Escape, tocando afuera o con Tab hacia afuera. Flota (sombra flota).

## Do's and Don'ts

### Do:
- **Do** agregar una sección nueva solo en la lista de secciones del marco: de ahí salen el menú y el título del encabezado.
- **Do** usar la curva de salida (`--ease-salida`, `cubic-bezier(0.23, 1, 0.32, 1)`) para lo que entra o responde, y la del cajón (`--ease-cajon`, `cubic-bezier(0.32, 0.72, 0, 1)`) para lo que se desliza.
- **Do** mantener las transiciones entre 150 y 280 ms, y el cambio de pantalla en 160 ms.
- **Do** poner el hover dentro de `@media (hover: hover) and (pointer: fine)`.
- **Do** dejar, con "movimiento reducido", solo fundidos de opacidad y color: sin `transform` en hero, tarjetas y chips.
- **Do** validar cada par texto/fondo nuevo: texto normal 4,5:1 o más; íconos y bordes de foco 3:1 o más.
- **Do** usar el logo oficial de `public/marca/` tal cual y siempre sobre fondo claro.
- **Do** marcar como pantalla ancha solo las que tienen tablas anchas.

### Don't:
- **Don't** parecer un sitio de marketing: sin fotos, personas ni frases de venta. Ninguna ilustración: el hero solo lleva formas de color.
- **Don't** parecer un sistema viejo de obra social: sin tablas grises apretadas ni letras chiquitas.
- **Don't** parecer una app de juegos: sin colores saturados por todos lados.
- **Don't** usar `transition: all`, `ease-in` ni animaciones desde `scale(0)`.
- **Don't** combinar borde fuerte con sombra fuerte.
- **Don't** usar barras de color a un costado de avisos, tarjetas o listas; la única es la de 3 px del ítem activo del menú.
- **Don't** escribir texto con el verde de relleno (3,29:1 sobre blanco); usar verde-texto, o bordó para texto de color.
- **Don't** redibujar, recolorear ni poner el logo sobre fondos oscuros u ocupados.
- **Don't** poner etiquetas en mayúsculas arriba de los títulos, salvo el saludo del hero.
- **Don't** agregar navegación inferior en el celular.

- **Tablas de Coberturas en el celular (menos de 900 px):** pasan a tarjetas con CSS (`.tabla-tarjetas` en `globals.css`) sobre el mismo marcado, con roles ARIA explícitos. Cada celda lleva `data-etiqueta`, `order-N` elige qué va primero y `.celda-mitad` qué comparte renglón; lo que se toca mide 44 px. Los filtros se pliegan detrás de "Más filtros" y "Ver indicadores"; los grupos de Vencimientos se pliegan (`SeccionPlegable`).
