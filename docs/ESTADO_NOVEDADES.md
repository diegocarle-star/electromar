# Novedades: estado y devolución (17/11/2026)

> **Actualización 19/11/2026:** publicado en producción el 18/11 (código en `main` y migración
> aplicada). Ver `docs/PUBLICAR_NOVEDADES.md`. Siguen pendientes las pruebas con clics de la §2 y
> la carga de los datos reales (cumpleaños con el OK de cada persona, efemérides).

Plan: `docs/PLAN_NOVEDADES.md`. Rama: `recibos-y-notificaciones` (sale de `recibos`; ver §3.1).
En cada punto separo ✅ **verificado** (lo corrí o lo vi) de ⚠️ **supuesto / no probado**.

## 1. Qué se hizo

| Commit | Fase | Qué |
|---|---|---|
| `310f66b` | 1 | Migración `20261117200000_novedades.sql`, sección 8 de `pruebas/permisos`, `pruebas/novedades/datos-prueba.sql`. Aplicada y cargada en la base de pruebas. |
| `5e1939b` | 2 | `src/lib/novedades/` (fechas, validaciones, textos), `src/lib/novedades.ts` (lecturas) y 79 pruebas puras. |
| `1f019f7` | 3 | Recuadro "Hoy" en el inicio, `/novedades` y `/novedades/[id]`. |
| `d8ce0d5` | 4 | `/admin/novedades` (comunicados, efemérides, cumpleaños) y la página de lecturas de cada comunicado. |
| (este) | 5 | Revisión visual, capturas, documentación. |

### Base de datos

- `comunicados` (borrador → publicado → archivado), con un trigger que no deja crear algo que
  no sea borrador, saltear o volver estados, ni cambiar título, texto, enlace o "pide
  confirmación" de un publicado (tampoco por la API). Al publicar pone la fecha y, si falta,
  "destacar hasta" = hoy + 7 (día de Argentina).
- `comunicado_lecturas`: cada persona anota la suya (solo elige el comunicado; quién y cuándo los
  pone la base), solo de un publicado y si está activa. No se editan ni se borran.
- `efemerides` y `cumpleanos` (día y mes, con el control `private.dia_mes_valido`: 29/2 sí,
  31/4 no). La tabla de cumpleaños la lee **solo un admin**.
- RPC `cumpleanos_proximos(p_dias)`: solo para activos, `p_dias` de 0 a 31, devuelve nombre,
  día, mes y cuántos faltan (nada más), solo de perfiles activos, con fin de año y 29/2.
- `private.hoy_ar()`: "hoy" en Argentina. Todo lo que depende del día lo usa.

### Pantallas

- **Inicio:** recuadro "Hoy" entre el saludo y las herramientas, dentro de `<Suspense>` (el resto
  del inicio sale enseguida y el recuadro aparece cuando llegan sus datos). Las 5 lecturas van
  en paralelo; si una falla, se muestra el resto y "No se pudo cargar todo".
- `/novedades`, `/novedades/[id]`, `/admin/novedades` (3 pestañas),
  `/admin/novedades/comunicados/nuevo` y `/admin/novedades/comunicados/[id]`.
- Sin cambios en la barra, `layout.tsx`, `form-usuario.tsx`, Usuarios ni `perfiles` (como pide
  el plan). A la administración se entra desde el recuadro ("Administrar novedades") o desde
  `/novedades`.

## 2. Qué se probó

| Prueba | Resultado |
|---|---|
| `pruebas/permisos` (PGlite, todas las migraciones) | ✅ **348 OK, 0 fallas** (252 de antes + 96 de novedades) |
| Motivo de cada "da error" de novedades | ✅ 34 casos: 18 por un control de la tabla (fecha/texto), 7 por RLS, 9 por falta de permiso; ninguno por un error de la prueba |
| `pruebas/novedades` (funciones puras) | ✅ **79 OK, 0 fallas** |
| `pruebas/recibos` / `pruebas/consultas` | ✅ 82 / 50 (no cambiaron) |
| `npm run lint` / `npm run build` | ✅ sin errores |
| Migración en la base de pruebas (`cpdzdonxgoqxcuabdezy`) | ✅ aplicada; `datos-prueba.sql` cargado |
| Quién ve qué, en la base de pruebas (consultas como cada usuario) | ✅ `emp.dos`: solo los 3 publicados, 3 efemérides activas, **0 filas** de cumpleaños, y la función le da los de los próximos 30 días. `admin.pruebas`: todo (5, 4, 3) |
| Advisors > Security (pruebas) | ✅ sin errores; un WARN nuevo esperado (`cumpleanos_proximos` es `security definer` a propósito) |
| `datos-prueba.sql` | ✅ probado en PGlite: se puede correr dos veces sin duplicar, y se frena si no existe `admin.pruebas` |
| SQL para deshacer la base (`docs/PUBLICAR_NOVEDADES.md`) | ✅ probado en PGlite |
| Revisión visual con datos inventados (página temporal, ya borrada) | ✅ ver §2.1 |

**Las pruebas encontraron tres errores míos, ya corregidos:**

1. El trigger de comunicados "protegía" `creado_por` y eso impedía borrar el usuario de un admin
   que escribió comunicados (la base no podía dejarlo vacío). Ahora no lo toca: esa columna ya
   no la puede cambiar el navegador por permisos.
2. El trigger de cumpleaños pisaba "cargado por" también cuando la base lo vaciaba al borrar a
   quien lo cargó. Ahora solo lo anota al crear o al cambiar la fecha.
3. Si un admin editaba y publicaba en el mismo paso, el texto no se limpiaba de espacios en los
   bordes. Ahora sí (con su prueba).

### 2.1 Revisión visual

Página temporal con datos inventados (sin base, sin sesión), a **360 px** y **800 px** (el panel
del navegador no da más de 800 px de ancho; ya es el diseño de escritorio, que empieza en 768).
Capturas en `docs/capturas/novedades-*.jpg`:

| Archivo | Qué muestra |
|---|---|
| `novedades-01-recuadro-hoy-celular.jpg` | Recuadro "Hoy" a 360 px: cumpleaños, efeméride con "Ver más", comunicados con "Confirmá que lo leíste" y "Nuevo", respuestas de consultas. |
| `novedades-02-recuadro-hoy-escritorio.jpg` | El mismo a 800 px, y abajo el recuadro cuando una lectura falla. |
| `novedades-03-lista-novedades.jpg` | `/novedades`: comunicados (por confirmar, sin leer, leído), efemérides y cumpleaños de 30 días. |
| `novedades-04-comunicado-confirmar-celular.jpg` | Un comunicado a 360 px: párrafos, link largo sin espacios (se corta sin romper el ancho), enlace y "Leí este comunicado". |
| `novedades-05-admin-comunicados.jpg` | Admin, comunicados: publicado (3 de 5), borrador y archivado. |
| `novedades-06-admin-efemerides.jpg` | Admin, efemérides: formulario y lista (una apagada). |
| `novedades-07-admin-cumpleanos-celular.jpg` | Admin, cumpleaños a 360 px, con el aviso de pedir el OK. |

✅ Sin scroll horizontal a 360 px; todos los enlaces y botones del recuadro miden 44 px o más.
✅ El selector de fecha acomoda el día (31 de marzo → abril queda 30) y el formulario muestra el
error sin llamar al servidor. ✅ Sin errores del portal en la consola ni en el servidor.
De la revisión salió un arreglo: con una lectura fallida, el recuadro decía a la vez "Hoy no hay
novedades" y "No se pudo cargar todo"; ahora muestra solo el aviso.

### 2.2 ⚠️ Falta probar con clics (queda para el final del proyecto)

Agustín decidió (17/11) hacer todas las pruebas con clics al terminar el proyecto. En la base de
pruebas ya están los datos inventados (`datos-prueba.sql`) y los usuarios `admin.pruebas`,
`liq.prueba`, `emp.uno` y `emp.dos`. Lista (sección 6.5 del plan):

1. El admin crea un borrador y lo publica.
2. El empleado lo ve en el recuadro con "Nuevo", lo abre, y confirma uno que pide confirmación.
3. El admin ve "1 de N" y quién falta.
4. Archivar lo saca del recuadro y de `/novedades`.
5. El cumpleaños y la efeméride de hoy aparecen en el inicio real.
6. Otro empleado pegando `/novedades/<número de un borrador>` recibe 404.
7. Medir cuánto tarda el inicio (no se pudo sin sesión; ver §4).
8. Ver el inicio real, con la barra, a 360 px.

## 3. Decisiones tomadas fuera del plan (o que lo cambian)

1. **Rama:** sale de `recibos` y se llama `recibos-y-notificaciones` (pedido de Agustín), no
   `novedades` desde `main`. Publicar novedades implica publicar recibos (ver
   `docs/PUBLICAR_NOVEDADES.md`).
2. **Sección 8** de `probar.mjs` (el plan decía 6: ya existían la 6, recibos, y la 7, consultas).
   Usa usuarios propios para no depender de cómo quedan los de secciones anteriores.
3. **"Hoy" controlable en las pruebas:** se reemplaza `private.hoy_ar()` por una fecha fija (como
   superusuario) y al final se vuelve a la real. No hay ninguna puerta para hacer esto desde la
   API.
4. **Leer dos veces:** insert simple y, si la base responde "duplicado" (23505), se toma como ya
   leído. No uso `upsert` porque necesitaría más permisos sobre la tabla.
5. **`cumpleanos_proximos` con un inactivo:** da error `no_autorizado` (no lista vacía), igual que
   las otras RPC. El recuadro lo atrapa y muestra el resto.
6. **Día y mes que devuelve la RPC:** los de la fecha en que cae ese año (un 29/2 sale 28/2 en
   años no bisiestos), así la pantalla no tiene que recalcular.
7. **"Nuevo" vs. "Confirmá que lo leíste":** un comunicado que pide confirmación no se marca al
   abrirlo, así que no hay forma de saber si "lo abrió": muestra solo "Confirmá que lo leíste".
8. **Se marca leído desde el navegador** al abrir el comunicado (como en consultas), no al armar
   la página.
9. **Título en una sola línea** (control en la base y en el formulario).
10. **"3 de 5"** cuenta solo a los usuarios activos de hoy (las lecturas de alguien desactivado
    no suman).
11. **Publicar publica lo último guardado.** Si el admin cambió el formulario y no guardó, eso no
    se publica (el cuadro de confirmación lo dice).
12. **"Sacarlo del recuadro ya"** pone "destacar hasta" = ayer.
13. **Cumpleaños:** se guarda con "cambiar; si no había, crear", no con `upsert` (pediría permiso
    para cambiar `perfil_id`, que el navegador no tiene).
14. **Recuadro en `<Suspense>`** para que no frene el resto del inicio, y solo para usuarios
    activos.
15. **`datos-prueba.sql`** apaga un momento el trigger para poder borrar publicados de una carga
    anterior (solo lo puede hacer el dueño de la base, no la API).

## 4. Límites conocidos y riesgos

- ⚠️ **Tiempo del inicio no medido** (hace falta sesión). Son 5 lecturas en paralelo, dentro de
  `<Suspense>`: no deberían frenar el resto. `contarRespuestasNuevas` se consulta dos veces por
  pedido (barra y recuadro); se podría unificar si hiciera falta.
- **Cumpleaños es un dato personal:** no sale por ninguna otra vía. La pestaña de admin lee la
  tabla después de `exigirAdmin()`, y RLS igual se la niega a cualquier otro.
- **Texto de un publicado:** inmutable por trigger (probado, también por la API y para admins).
  Si hay un error, la salida es archivar y publicar otro.
- **Registro del servidor en desarrollo:** `npm run dev` imprime los argumentos de las acciones
  (por ejemplo el título de un comunicado). Según la documentación de Next, solo pasa en
  desarrollo (igual que con recibos).
- **La barra no tiene un link a Novedades** (el plan pide no tocarla: no entra cómoda en
  celular). Se llega por el recuadro "Hoy".
- Sin avisos por mail ni notificaciones del navegador (fuera de alcance).

## 5. Pasos para publicar

En `docs/PUBLICAR_NOVEDADES.md` (no ejecutados).

## 6. Archivos

```
supabase/migrations/20261117200000_novedades.sql
src/lib/novedades.ts                      lecturas (server-only)
src/lib/novedades/fechas.ts               fechas en hora de Argentina (puras)
src/lib/novedades/validar.ts              validaciones de formularios (puras)
src/lib/novedades/textos.ts               textos visibles
src/components/novedades/                 recuadro, listas, formularios, admin
src/app/(portal)/page.tsx                 + recuadro "Hoy"
src/app/(portal)/novedades/               /novedades, /novedades/[id], acciones
src/app/(portal)/admin/novedades/         pestañas, comunicado nuevo y detalle, acciones
pruebas/permisos/probar.mjs               sección 8) Novedades
pruebas/novedades/                        pruebas puras y datos-prueba.sql
docs/capturas/novedades-*.jpg             revisión visual
```
