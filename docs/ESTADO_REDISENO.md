# Estado: rediseño del marco (3 columnas)

Plan: `docs/PLAN_REDISENO.md`. Prototipo: `docs/prototipo-rediseno/index.html`.
Rama `rediseno-marco`, que sale de `recibos-y-notificaciones`. Hecho el 17/11/2026, fases 1 a 5,
**sin push y sin publicar**. No toca la base: no hay migraciones, ni cambios de RLS, RPC o tablas.

> **Actualización 19/11/2026:** publicado en producción el 18/11, junto con recibos y novedades
> (`37ccfcf` en `main`). Comprobado en el portal publicado: menú lateral, encabezado y "Lo del
> día" en escritorio. Sigue sin probarse en un celular real y con lector de pantalla.

## 1. Decisiones de Agustín (§7 del plan)

| # | Decisión | Cómo quedó |
|---|---|---|
| 1 | Formulario de consulta del inicio | Se reemplazó por una línea al pie con el botón "Escribir una consulta" (`/consultas/nueva`). Se sacó el modo "plegado" de `FormConsulta`. |
| 2 | Descripción en las tarjetas | Sin descripción: la tarjeta lleva solo el ícono y el nombre. |
| 3 | "Para hacer" | Vacío por ahora: en "Lo del día" van solo las "Notificaciones del día". No se hizo `src/lib/pendientes.ts`. |
| 4 | Nombre del portal | "Portal empleados" se queda, en la marca y en el título de la pestaña (`… · Portal empleados`). |

## 2. Qué se hizo, por fase (un commit por fase; la 4, uno por pantalla)

1. **Marco:** `src/lib/marco/secciones.ts` (lista única de secciones), `components/marco/`:
   `navegacion.tsx`, `encabezado.tsx`, `menu-cuenta.tsx`, `icono.tsx` y `marco.tsx`. Este
   último no estaba en el plan: hace falta un contenedor de cliente que maneje el cajón y el
   panel, porque el layout es del servidor. También `template.tsx`, con la entrada de 160 ms.
2. **Panel del día:** `components/marco/panel-dia.tsx` y `recuadro-hoy.tsx` rediseñado (día
   grande, una tarjeta por novedad con ícono y color por tipo, sin etiqueta arriba). La campana
   muestra cuántas hay. `getDatosHoy` usa `cache()`, así que la columna, el inicio y el
   contador hacen una sola consulta por pedido. Los ids no se repiten (`hoy-panel` / `hoy-inicio`).
3. **Inicio:** `components/inicio/tarjeta-herramienta.tsx`. La grilla se agrupa por área (el
   título del área se ve solo si hay más de una). Por debajo de 1200 px, las notificaciones van
   después de las herramientas.
4. **Pantallas internas:** el `<h1>` es el del encabezado. En cada pantalla queda
   `<h2 className="titulo">` y los subtítulos bajan un nivel. Botones y campos de 40 px (44 en
   pantallas táctiles, letra de 16 px en el celular), escala al apretar y hover solo con mouse.
   El contenido tiene 880 px; las pantallas con tablas usan `.pantalla-ancha` (1200 px):
   Facturas, Usuarios, Consultas (admin), Publicar novedades y la revisión de Cargar recibos.
5. **Limpieza:** se borraron `barra-superior.tsx` y `lista-herramientas.tsx`, y se actualizaron
   los comentarios que hablaban de "la barra". README (sección "Marco del portal") y `CLAUDE.md`
   (regla del marco).

## 3. Pruebas (Playwright, base de pruebas, `npm run dev`)

Usuarios y contraseñas: `CLAUDE.local.md` (no se sube a GitHub).

| Control | Resultado |
|---|---|
| Recorrido a 1440, 1024, 390 y 360 px: sin errores de consola, nada se sale del ancho, el título del encabezado coincide con la sección y el enlace activo tiene `aria-current="page"` | ✅ 116 de 116 (`admin.pruebas` 48, `liq.prueba` 36, `emp.uno` 32) |
| Menú por usuario | ✅ `emp.uno` no ve Administración. `liq.prueba` ve solo "Cargar recibos". `admin.pruebas` ve Usuarios, Consultas, Publicar novedades y Armar capacitaciones, y no ve "Cargar recibos" porque no tiene ese permiso. |
| `emp.uno` entra a `/admin/usuarios` | ✅ lo manda al inicio, igual que antes |
| Cajón del menú (celular): botón, telón y Escape | ✅ el foco va al primer enlace al abrir y vuelve al botón al cerrar; lo de atrás queda `inert` |
| Panel "Lo del día" (campana): X, telón y Escape | ✅ igual que el cajón |
| Menú de cuenta: Escape y clic afuera | ✅ el foco vuelve al avatar |
| Herramientas del inicio | ✅ `admin.pruebas` ve 6 y `emp.uno` ve 3 (lo decide RLS, como antes) |
| Títulos (fase 4), 36 capturas de pantallas y detalles | ✅ un solo `<h1>` por página y sin saltos de nivel |
| Movimiento reducido | ✅ la entrada pasa a fundido y las transiciones solo cambian opacidad o color |
| `npm run lint` y `npm run build` | ✅ sin errores |

Capturas en `docs/capturas-rediseno/` (están en `.gitignore`: muestran nombres, aunque sean
inventados).

**Lo que no se probó:** un celular de verdad (cajón y toques; solo se emuló el ancho) y el
lector de pantalla real (se controlaron `aria-*`, foco y títulos, pero no se escuchó con NVDA).

## 4. Pendientes y notas

- **Orden de publicación** (plan §0): primero recibos + novedades (`docs/PUBLICAR_NOVEDADES.md`)
  y después este rediseño, en un merge aparte. Si `recibos-y-notificaciones` cambia, hay que
  traer esos cambios a esta rama antes de publicar.
- La contraseña de `liq.prueba` se reseteó el 17/11 (Usuarios > contraseña provisoria y
  después Mi cuenta). No se lo borró porque la base no deja: subió los recibos de prueba.
- "Para hacer" (decisión 3) queda para más adelante. Si se hace, iría como un bloque en
  `panel-dia.tsx` debajo de las notificaciones, con lecturas nuevas en `src/lib/pendientes.ts`.
- Durante las pruebas, la conexión con Supabase tuvo cortes largos: una página tardó 5 minutos
  y hubo un error `ERR_NETWORK_IO_SUSPENDED`. No tiene que ver con el código, pero si en
  producción algo tarda, revisar primero la red.
- **Avisos unificados (pedido de Agustín, después de la fase 5):** los 25 avisos con barra de
  color a la izquierda (`border-l-4`) pasaron a un estilo único en `globals.css`: `.aviso`
  (neutro), `.aviso-atencion`, `.aviso-ok` y `.aviso-error`. Llevan borde fino y fondo teñido.
  El recibo nuevo usa `.destacada`, y "Recibo nuevo" pasó a ser una etiqueta al lado del título.
  Incluye el error del login. El detector de impeccable ya no marca nada.
