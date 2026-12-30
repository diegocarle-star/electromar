# Plan: recibos de sueldo en el portal de empleados (etapa 1, solo consulta)

Plan para Claude Code. Carpeta del proyecto: `C:\PROYECTOS\portal-usuarios. 3zip\portal-usuarios`.

## 0. Cómo trabajar (leer antes de tocar nada)

- Soy Agustín, estudiante de Sistemas, nivel básico/medio. **Explicame el porqué de cada decisión** y los términos que no sean obvios, en español rioplatense y corto.
- Trabajá **por fases** (sección 9). Al final de cada fase frená, contame qué hiciste y qué probaste, y esperá mi OK.
- **Antes de escribir código hacé la Fase 0** (explorar y reportar). Este plan se escribió sin ver el código: si algo de acá contradice lo que encontrás en el repo, gana el repo y me avisás.
- Separá siempre lo que **verificaste** de lo que **suponés**. Si no sabés algo, preguntame.

### Reglas duras: esto NO va a producción todavía

1. Trabajá en una rama nueva de git: `recibos`. No toques `main`.
2. **No publiques nada**: ni `vercel deploy`, ni `vercel --prod`, ni vistas previas.
3. **No apliques migraciones a Supabase** (ni `supabase db push`, ni SQL por MCP o por el panel). El único proyecto de Supabase que existe es el de producción (`dsykufdkblyhpmjgumxc`). Las migraciones quedan como archivos en `supabase/migrations/` y se prueban con PGlite.
4. No despliegues ni modifiques Edge Functions en Supabase. Si hay que cambiar `admin-usuarios`, dejá el cambio en el código y avisame.
5. No toques el proyecto de Vercel `convertidor-farmanexus`.
6. La clave `service_role` no se usa en el portal ni se copia a ningún archivo.
7. **Nada de recibos reales.** Para probar generá PDF inventados (nombres e importes falsos).
8. No instales dependencias nuevas sin decirme cuál y para qué.

## 1. Qué se construye

Dos partes, ambas detrás del login que ya existe:

- **Mis recibos** (cualquier empleado activo): lista de sus recibos publicados, ver el PDF y descargarlo.
- **Cargar recibos** (solo quien tenga el permiso nuevo): subir los PDF de un período, asignar cada uno a un empleado, publicar, y ver quién ya abrió el suyo.

### Fuera de alcance (no lo hagas aunque parezca fácil)

- Firma del recibo (conforme / en disconformidad): es etapa 2 y necesita consulta legal.
- Leer el contenido del PDF, separar un PDF con todos los recibos o detectar CUIL: no sabemos todavía en qué formato llegan.
- Guardar importes (neto, bruto) en la base. **El portal no guarda sueldos como dato**, solo el archivo.
- Avisos por mail, WhatsApp o Telegram.
- Vacaciones, horas extra, novedades y el resto de "Mi espacio".
- Botón "Hacer una consulta": los reportes actuales los leen los admins, y los admins no deben ver temas de sueldo.

## 2. Contexto del portal (según la documentación, a verificar en Fase 0)

- Next.js 16.4 (App Router, `src/`, `proxy.ts`), `@supabase/ssr`, Tailwind 4. Doble control de sesión: proxy + layout del servidor.
- Login con nombre de usuario; Supabase guarda `usuario@portal.interno`.
- Tablas: `areas`, `perfiles` (usuario, nombre, rol, activo, debe_cambiar_clave, ve_datos_salud), `perfil_areas`, `herramientas`, `perfil_herramientas`, `uso_herramientas`, `reportes` y las de capacitaciones.
- RLS en todas las tablas. Funciones auxiliares de políticas en el esquema `private`. RPC públicas existentes: `marcar_clave_cambiada`, `guardar_capacitacion`, `responder_capacitacion`.
- Altas y reseteos de usuario pasan por la Edge Function `admin-usuarios`.
- Barra superior: Capacitaciones y Mi cuenta para todos; Usuarios y Reportes para admins.
- Pruebas de permisos en `pruebas/permisos/` (PGlite, corre todas las migraciones en orden): 60 de 60 hoy.
- Colores: azul `#0f2d4f`, naranja `#f28a1e`. Sobre naranja el texto va en azul oscuro (blanco no contrasta).
- Aprendizaje previo: formularios con campos controlados se envían con `onSubmit` + `startTransition`, no con `<form action>`.
- **El módulo de capacitaciones es el mejor ejemplo a imitar**: tiene vista de empleado, vista de administración, RPC y pruebas.

## 3. Decisiones de diseño (con el porqué)

| Decisión | Por qué |
|---|---|
| Los PDF van a **Supabase Storage**, en un bucket privado `recibos` | Un bucket privado no tiene URL pública: cada archivo se pide con sesión y pasa por políticas. |
| Permiso nuevo `perfiles.carga_recibos` (booleano), separado del rol admin | Un admin gestiona usuarios pero no tiene por qué ver sueldos. Mismo patrón que `ve_datos_salud`. |
| **Ser admin no da acceso a ningún recibo ajeno** | Es el punto que más confianza le da al empleado. Tiene que estar en las políticas, no solo en la pantalla. |
| El empleado nunca escribe en las tablas; "visto" se marca con una RPC | Así no puede cambiar otros campos ni marcar recibos ajenos. Mismo patrón que `responder_capacitacion`. |
| El PDF se entrega por una ruta del servidor que revisa la sesión y responde con `Cache-Control: private, no-store` | Evita links que se puedan reenviar y que el archivo quede en cachés compartidas. |
| La subida va del navegador directo a Storage, con la sesión del usuario | Las funciones de Vercel tienen límite de tamaño de pedido (verificá el valor actual en su documentación); subir directo lo esquiva. |
| Un PDF por empleado, asignación manual con ayuda por nombre de archivo | Es lo más simple que funciona sin saber el formato real. |
| Registro de eventos (quién cargó, publicó, abrió, descargó) | En datos de sueldo conviene poder responder "quién vio qué". |

## 4. Modelo de datos (propuesta; ajustá nombres al estilo del repo)

Una migración nueva, por ejemplo `supabase/migrations/<fecha>_recibos.sql`.

**`perfiles`**: agregar `carga_recibos boolean not null default false`. Solo lo cambia un admin (misma regla que `ve_datos_salud`).

**`recibo_lotes`** (una carga de un período)
- `id`, `periodo` (date, siempre día 1 del mes), `tipo` (`mensual` | `aguinaldo` | `otro`), `estado` (`borrador` | `publicado`), `creado_por`, `creado_en`, `publicado_por`, `publicado_en`.
- Único por (`periodo`, `tipo`).

**`recibos`** (un PDF)
- `id`, `lote_id`, `perfil_id` (nulo mientras no esté asignado), `archivo_path` (ruta en el bucket, única), `nombre_original`, `tamano_bytes`, `subido_por`, `subido_en`, `visto_en` (primera vez que lo abrió su dueño).
- Único por (`lote_id`, `perfil_id`): un recibo por persona por lote.
- Ruta en el bucket: `lotes/<lote_id>/<uuid>.pdf`. **El nombre original no va en la ruta** (puede traer nombre y apellido).

**`recibo_eventos`** (auditoría, solo se agrega)
- `id`, `recibo_id` (o `lote_id`), `perfil_id`, `tipo` (`subido`, `asignado`, `publicado`, `visto`, `descargado`, `eliminado`), `en`.

### Políticas (RLS)

- `recibo_lotes`: lee y escribe solo quien tiene `carga_recibos` y está activo. El empleado no necesita leer la tabla directamente si la lista sale de una vista o función; si lo resolvés con política, que solo vea lotes `publicado` donde tiene un recibo.
- `recibos`:
  - Empleado activo: **solo lectura** de filas con `perfil_id = auth.uid()` y lote `publicado`.
  - `carga_recibos`: lee todo; inserta, asigna y borra **solo en lotes en borrador**.
  - Admin sin `carga_recibos`: nada.
- `recibo_eventos`: nadie escribe a mano; lee solo `carga_recibos`.
- **Storage (`storage.objects`, bucket `recibos`)**:
  - Leer: el dueño (existe un recibo con ese `archivo_path`, `perfil_id = auth.uid()` y lote publicado) o quien tiene `carga_recibos`.
  - Subir y borrar: solo `carga_recibos`, y solo bajo `lotes/`.
  - Bucket con límite de tamaño (propongo 5 MB) y tipo permitido `application/pdf`.

### Funciones (RPC)

- `marcar_recibo_visto(recibo_id)`: si el recibo es del que llama y está publicado, pone `visto_en` (solo la primera vez) y anota el evento.
- `publicar_lote(lote_id)`: exige `carga_recibos`; publica **solo los recibos asignados**; si hay sin asignar, los deja fuera y lo informa. Todo o nada.
- `registrar_descarga(recibo_id)`: anota el evento de quien descarga (dueño o liquidación).
- Un lote publicado no se edita. Para corregir un recibo mal cargado: acción explícita "reemplazar archivo" que deja evento. Si esto complica mucho, dejalo como pendiente y avisame.

### Preguntas que tenés que hacerme antes de cerrar la migración

- Qué pasa con los recibos si se borra un usuario (propongo: no se pueden borrar usuarios con recibos; se desactivan).
- Si un perfil desactivado puede seguir viendo sus recibos (propongo: no, igual que el resto del portal).

## 5. Pantallas

Seguí el estilo visual que ya tiene el portal (no inventes uno nuevo). Tengo un PDF con las maquetas (`Propuesta_recibos_portal.pdf`): si está en `docs/` del repo, leelo como referencia de estructura, no de píxeles.

### 5.1 `/recibos` — Mis recibos (empleado)

- Enlace "Mis recibos" en la barra superior, para todos los usuarios activos (igual que Capacitaciones).
- Si hay un recibo publicado sin abrir: bloque destacado "Recibo nuevo" con período, tipo y botones **Ver recibo** y **Descargar PDF**.
- Historial agrupado por año, más nuevo arriba. Columnas: Período, Tipo, Disponible desde, Estado (`Nuevo` / `Visto`), acciones Ver y PDF.
- **Sin columna de importes** (el portal no los conoce).
- Texto fijo: "Solo vos y el área que los carga pueden ver tus recibos."
- Estado vacío: "Todavía no tenés recibos cargados."
- Tiene que verse bien en celular (la tabla pasa a lista).

### 5.2 `/recibos/[id]/pdf` — entrega del archivo

- Ruta del servidor. Revisa sesión y permiso, baja el archivo de Storage **con la sesión del usuario** (no con `service_role`) y lo devuelve.
- `?descargar=1` → `Content-Disposition: attachment` con nombre neutro (`recibo-2026-10.pdf`); sin eso, `inline` para verlo en una pestaña.
- Cabeceras: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`.
- Si el que abre es el dueño: llama a `marcar_recibo_visto`. Siempre: `registrar_descarga`.
- Si no tiene permiso o no existe: 404 (no 403, para no confirmar que el recibo existe).

### 5.3 `/recibos/cargar` — Cargar recibos (permiso `carga_recibos`)

- Enlace "Cargar recibos" en la barra, visible solo con el permiso. Sin permiso, la ruta redirige al inicio.
- Lista de lotes (período, tipo, estado, cuántos recibos, cuántos vistos) y botón "Nueva carga".
- Flujo de una carga:
  1. **Período**: mes, año y tipo. Si ya existe ese lote, abrirlo en vez de duplicar.
  2. **Archivos**: selector múltiple y arrastrar. Validar en el navegador antes de subir: extensión `.pdf`, primeros bytes `%PDF`, tamaño máximo. Mostrar progreso y errores por archivo.
  3. **Revisión**: tabla con archivo, empleado y estado (`Asignado` / `Para revisar`). Empleado elegible con un desplegable de usuarios activos. Sugerencia automática: si el nombre del archivo (sin extensión, sin mayúsculas) empieza con un nombre de usuario existente, proponerlo; nunca asignar sin que se vea en pantalla. Avisar si dos archivos apuntan a la misma persona.
  4. **Publicar**: resumen ("Se publican 5 recibos; 1 queda sin asignar") y confirmación.
- **Seguimiento** de un lote publicado: cuántos lo abrieron y quiénes faltan. Sin botón de recordatorio (no hay canal de aviso).

### 5.4 Panel de admin, Usuarios

- En alta y edición, casilla **"Puede cargar recibos"**, al lado de "Puede ver datos de afiliados". Fijate por dónde se guarda `ve_datos_salud` y hacé lo mismo.

## 6. Seguridad: lo que tiene que cumplirse sí o sí

- La pantalla nunca es la única barrera: todo permiso se decide en la base (RLS) y se vuelve a revisar en el servidor.
- Ningún ID de recibo adivinable da acceso: probá pedir `/recibos/<id ajeno>/pdf` con otro usuario.
- No escribir en logs nombres de archivo originales ni datos de personas.
- `uso_herramientas` hoy no guarda datos personales: no lo uses para recibos; para eso está `recibo_eventos`.
- Límite conocido que hay que dejar escrito en el README: **quien entra al panel de Supabase de la empresa puede ver los archivos** aunque el portal no se lo permita. Eso se resuelve con quién tiene esa cuenta, no con código.
- Otro límite: un admin podría darse a sí mismo el permiso `carga_recibos`. Mitigación en esta etapa: que el cambio de ese permiso quede registrado (quién y cuándo). Decime cómo lo resolverías.

## 7. Pruebas

- Ampliar `pruebas/permisos/` (PGlite) con casos nuevos. Mínimo:
  - Empleado ve solo sus recibos publicados; no ve borradores ni recibos ajenos.
  - Admin sin `carga_recibos` no ve ningún recibo ni lote.
  - `carga_recibos` ve todo; no puede modificar un lote publicado.
  - Nadie cambia `visto_en` a mano; `marcar_recibo_visto` falla con recibo ajeno o en borrador y no pisa la primera fecha.
  - `publicar_lote` deja afuera los sin asignar y falla sin permiso.
  - Usuario inactivo no ve nada.
  - Solo un admin cambia `carga_recibos`.
- Las 60 pruebas actuales tienen que seguir pasando.
- **Las políticas de Storage no se pueden probar en PGlite** (no existe el esquema `storage`). Decilo en el informe como "no probado" y no lo des por bueno.
- Pruebas de las funciones puras (sugerencia por nombre de archivo, validación de PDF, formato de período).
- `npm run lint` y `npm run build` sin errores.

## 8. Cómo verlo funcionando sin tocar producción

Hoy no hay base de pruebas (no tengo Docker; hay un solo proyecto de Supabase). Proponeme la opción que te parezca mejor y **no avances sin mi OK**:

- **A (propuesta):** modo "Datos de ejemplo" para las pantallas, con datos inventados en el código y un cartel visible, como se hizo con Facturas recibidas. Sirve para revisar diseño y flujo; no prueba permisos reales ni Storage.
- **B:** un segundo proyecto de Supabase solo para pruebas, con usuarios y PDF inventados, y `.env.local` apuntando ahí. Prueba todo de punta a punta, pero es crear algo en la cuenta de la empresa: lo decido yo.

En cualquier caso `.env.local` no se sube a git.

## 9. Fases

**Fase 0 · Explorar y reportar (sin escribir código)**
- Leé `README`, `package.json`, `src/`, `supabase/migrations/`, `pruebas/` y el módulo de capacitaciones.
- Contame: versiones reales, cómo se resuelven sesión y permisos, cómo se arma la barra superior, cómo se guarda `ve_datos_salud`, y qué de este plan no encaja con el código.
- Confirmá que estás en la rama `recibos`.

**Fase 1 · Base de datos**
- Migración (tablas, columna, políticas, funciones, bucket) + pruebas de permisos nuevas. Sin pantallas todavía.

**Fase 2 · Vista del empleado**
- `/recibos`, ruta del PDF, enlace en la barra.

**Fase 3 · Vista de liquidación**
- `/recibos/cargar` completo y la casilla en Usuarios.

**Fase 4 · Cierre**
- README: cómo funciona, cómo se da el permiso, límites conocidos, qué no se probó.
- Lista de pasos para publicar más adelante (migración, bucket, variables), **sin ejecutarlos**.
- Commits chicos y con mensaje claro en la rama `recibos`.

## 10. Criterios de aceptación

- Un empleado ve y descarga solo sus recibos publicados, desde compu y celular.
- Un admin sin permiso no puede ver ni un recibo, ni por pantalla ni pidiendo la ruta directa.
- Liquidación puede crear un lote, subir PDF, asignarlos, publicar y ver quién abrió.
- Todas las pruebas pasan, lint y build limpios.
- No se publicó nada ni se tocó Supabase ni Vercel.
- El informe final separa lo verificado de lo no probado.

## 11. Preguntas abiertas del negocio (no las resuelvas vos, anotalas)

- Quién liquida y quién va a cargar los recibos.
- En qué formato llegan: un PDF por persona o uno solo con todos, y de qué sistema salen.
- Si se cargan recibos anteriores y desde qué mes.
- Cuánto tiempo se guardan.
- Si la etapa 2 (firma) va, y con qué tipo de firma.
- Planes pagos de Vercel y Supabase y auditoría de seguridad antes de usarlo con recibos reales.
