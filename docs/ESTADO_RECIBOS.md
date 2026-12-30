# Recibos de sueldo: estado al 17/11/2026

> **Actualización 19/11/2026:** publicado en producción el 18/11 (código en `main` y migración
> aplicada). Ver `docs/PUBLICAR_RECIBOS.md`. Las pruebas con clics de la §9 siguen pendientes. Lo
> que sigue es la devolución del 17/11, cuando todavía estaba en la rama `recibos`.

Devolución del trabajo hecho en la rama `recibos`. En cada sección separo:

- ✅ **Verificado**: lo corrí o lo vi con mis propios ojos (salida de un comando, pantalla, archivo).
- ⚠️ **Supuesto / no probado**: lo diseñé o lo leí en la documentación, pero no lo pude comprobar.

Documentos relacionados: `docs/PLAN_RECIBOS.md` (el plan), `docs/PUBLICAR_RECIBOS.md` (pasos para
publicar), `README.md` > "Recibos de sueldo", y las capturas en `docs/capturas/`.

---

## 1. Qué quedó hecho en cada fase

Todo en la rama `recibos`, en commits **locales**: no se hizo `push`. `main` no se tocó (sigue en `48f9e47`).

| Commit | Fase | Qué hace |
|---|---|---|
| `ceaaf2b` | 1 · Base de datos | Migración de recibos (tablas, permiso, políticas, funciones, bucket) + pruebas de permisos (de 60 a 161). |
| `f4fba51` | 1 · Ajuste | Un admin **puede** darse "Puede cargar recibos" a sí mismo (pedido tuyo); igual queda registrado. |
| `717905e` | 2 · Vista del empleado | `/recibos` (Mis recibos), `/recibos/[id]/pdf` (entrega del PDF), enlace en la barra, modo "Datos de ejemplo", pruebas de funciones puras (43). |
| `fd7e1ec` | Docs | Plan y maquetas en `docs/` (este commit lo hiciste vos). |
| `6cda207` | 3 · Base de datos | `agregar_recibo_publicado` (agregar el recibo de quien no tiene en una carga publicada). Se sacó "reemplazar archivo" y el borrado en cargas publicadas. Pruebas de permisos: 174. |
| `8084b66` | 3 · Vista de liquidación | `/recibos/cargar` y `/recibos/cargar/[id]` (subir, revisar, asignar, publicar, seguimiento, agregar), enlace "Cargar recibos", casilla en Usuarios, datos de ejemplo de la carga. Funciones puras: 82. |
| `7251152` | 4 · Cierre | README, `CLAUDE.md`, `.env.example`, `docs/PUBLICAR_RECIBOS.md`. |
| (este) | Devolución | Este archivo y las capturas de `docs/capturas/`. |

En total, entre `main` y `recibos` (antes de este commit): 40 archivos, +3710 / −13 líneas.

---

## 2. Resultados de lint, build y pruebas

✅ **Verificado** hoy, sobre el último commit (`7251152`), después de borrar todo lo temporal:

| Qué | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos (salida 0) |
| `npm run build` | compila sin errores (Next.js 16.4.6, TypeScript OK). Rutas nuevas: `/recibos`, `/recibos/[id]/pdf`, `/recibos/cargar`, `/recibos/cargar/[id]` |
| `pruebas/permisos` (PGlite, aplica las 9 migraciones en orden) | **174 de 174** |
| `pruebas/recibos` (funciones puras) | **82 de 82** |
| `pruebas/capacitaciones` | **49 de 49** |
| `pruebas/planilla` | **50 de 50** (\*) |
| `pruebas/convertidor` | ⚠️ **no la corrí** (\*\*) |

(\*) Su LEEME supone que se corre al lado de la carpeta `apps-script/`. Como la corrí en una
carpeta aparte, le indiqué dónde estaba el script con la variable `LECTOR_GS` (la prueba ya la acepta).

(\*\*) Necesita instalar `xlsx` en una carpeta aparte (`npm i xlsx@0.18.5`) y la regla es no instalar
nada sin avisarte. ✅ Verifiqué con `git diff main..recibos` que la rama **no cambió nada** del
convertidor, de capacitaciones, de la planilla ni de `apps-script/`.

Cómo se corre cada una: el `LEEME.md` de su carpeta. Todas se corren fuera del proyecto, en una carpeta temporal.

---

## 3. Decisiones que tomé y que no estaban en el plan

Las que vos ya aprobaste o pediste van marcadas con "(tu OK)".

**Base de datos**

| Decisión | Por qué |
|---|---|
| Tope de **4 MB** por PDF (el plan proponía 5) | Vercel corta en 4,5 MB lo que devuelve una función. Además el PDF se entrega "en streaming" (por partes). |
| Identificador de recibo `uuid` (no un número 1, 2, 3…) | No se puede adivinar el de otro. Es una barrera más, no la única. |
| Tabla `permiso_eventos` + disparador (trigger) que anota cada cambio de "Puede cargar recibos" (tu OK) | El plan pedía que el cambio quede registrado y que te dijera cómo. Un *trigger* es código que la base corre sola: anota aunque el cambio no pase por el portal. |
| Función `empleados_para_recibos()` | Quien carga no es admin y no puede leer la tabla `perfiles`. La función le da solo id, usuario, nombre y si está activo (ni el rol ni otros permisos). |
| Permisos por columna (además de RLS) | RLS decide quién; los permisos por columna deciden qué campos se pueden escribir. Así nadie toca `visto_en` ni el estado de una carga a mano. |
| Freno de 300 aperturas/descargas por hora por persona | Evita que alguien llene el registro de eventos. Mismo patrón que en capacitaciones. |
| No se puede borrar a un usuario con recibos o que cargó recibos (tu OK) | El registro tiene que sobrevivir. Se desactiva en vez de borrarse. |
| En una carga publicada se registran dos eventos al agregar: `subido` y `agregado` | `subido` lo pone el disparador de siempre; `agregado` deja claro que fue después de publicar. |
| Editar la migración en el mismo archivo (y no una nueva por cada cambio) | Nunca se aplicó en ningún lado. `CLAUDE.md` prohíbe editar migraciones **ya aplicadas**. |

**Portal**

| Decisión | Por qué |
|---|---|
| El permiso `carga_recibos` se lee en una consulta **aparte**, no en `getUsuarioActual()` | Si producción todavía no tiene la migración, esa consulta falla sola y el login sigue andando. |
| La casilla de Usuarios se **oculta** (con un aviso) si la base no tiene la columna | Mismo motivo: el panel de Usuarios no se rompe antes de la migración. |
| Con contraseña provisoria no se ven recibos (ni la lista ni el PDF) | Esa contraseña la conoce quien dio el alta. |
| Los enlaces al PDF son `<a>` y no `<Link>` | Next "adelanta" la carga de los `<Link>` visibles: eso marcaría recibos como vistos sin abrirlos. |
| Primero se registra el evento y **después** se entrega el PDF | Si no se puede anotar quién lo abrió, no se entrega. |
| La lista se actualiza sola al volver a la pestaña | El recibo pasa de "Nuevo" a "Visto" sin recargar. |
| Subida con el cliente de Supabase **del navegador** (`createBrowserClient`, ya instalado) | El archivo va directo a Storage con la sesión de quien carga; no pasa por Vercel. No agregué dependencias. |
| Archivos de a uno y hasta 60 por tanda | El progreso se entiende y no satura. |
| Si la base rechaza un archivo ya subido, el portal lo borra de Storage | Para no dejar archivos huérfanos (si ese borrado falla, queda uno, pero nadie lo ve). |
| Sugerencia por nombre de archivo: el archivo tiene que **empezar** con el usuario, seguido de un separador o el final; gana el usuario más largo; usuarios de menos de 3 letras no cuentan | Para no confundir `ana` con `anabel`, ni `laura` con `laura.gomez`. |
| La sugerencia se guarda como asignación, pero se ve en la revisión y en el resumen de publicar, y se cambia con un clic | El plan pedía "nunca asignar sin que se vea en pantalla": nada se publica sin pasar por esa lista y tildar la confirmación. |
| Si dos archivos parecen de la misma persona, el segundo queda "Para revisar" con aviso | La base no deja dos recibos de la misma persona en una carga. |
| Aviso antes de publicar: los sin asignar quedan guardados y después no se pueden borrar | Consecuencia de tu decisión de no borrar nada en cargas publicadas. |
| Botón "Borrar esta carga vacía" (solo borrador sin archivos) | Por si se abre una carga por error. |
| Período sugerido = mes anterior (hora de Argentina) | Es el que normalmente se liquida. |
| Texto de la casilla Administrador: "gestiona usuarios y herramientas; no ve recibos de sueldo" | El texto viejo decía "ve todo", y ya no es cierto. |
| Modo "Datos de ejemplo" también para la carga, en la memoria del servidor; en ese modo entran los **admins** | La base real todavía no tiene el permiso. Lo dice un cartel en pantalla. |

---

## 4. La migración

Archivo: `supabase/migrations/20261117120000_recibos.sql`

**Crea:**

- Columna `perfiles.carga_recibos` ("Puede cargar recibos").
- Tablas (todas con RLS activo y sin acceso para `anon`):
  - `permiso_eventos`: cambios del permiso (lee solo admin, nadie escribe a mano).
  - `recibo_lotes`: una carga (período, tipo, borrador/publicado).
  - `recibos`: un PDF (carga, persona, ruta en Storage, nombre original, tamaño, primera vez visto).
  - `recibo_eventos`: registro (`subido`, `asignado`, `publicado`, `agregado`, `visto`, `descargado`, `eliminado`).
- Políticas:
  - `permiso_eventos`: "solo admin lee".
  - `recibo_lotes`: "leer si cargás o si tenés un recibo publicado", "crear solo quien carga", "borrar solo borradores".
  - `recibos`: "leer los propios publicados o todos si cargás", "subir solo en borrador", "asignar solo en borrador", "borrar solo en borrador".
  - `recibo_eventos`: "leer solo quien carga".
  - `storage.objects` (bucket `recibos`): "leer archivo propio publicado o si cargás", "subir archivo solo quien carga" (solo bajo `lotes/<n>/<uuid>.pdf`), "borrar archivo solo quien carga" (nunca uno de una carga publicada). No hay política de "update": un archivo subido no se pisa.
- Bucket `recibos`: **privado**, máximo 4 MB, solo `application/pdf`.
- Funciones que llama el portal (RPC): `empleados_para_recibos`, `publicar_lote`, `agregar_recibo_publicado`, `marcar_recibo_visto`, `registrar_descarga`.
- Funciones auxiliares (esquema `private`, no expuesto): `carga_recibos`, `estado_lote`, `tiene_recibo_en_lote`, `es_mi_archivo_publicado`, `archivo_en_uso_publicado`, `frenar_eventos_recibo`, `registrar_cambio_carga_recibos`, `anotar_evento_recibo`.
- Disparadores: `al_cambiar_carga_recibos`, `al_subir_recibo`, `al_asignar_recibo`, `al_eliminar_recibo`.

**¿Se aplicó en Supabase? No.**

- ✅ Verificado: en toda la sesión no corrí `supabase db push`, ni SQL por MCP, ni nada contra el
  proyecto `dsykufdkblyhpmjgumxc`. La única herramienta de Supabase que usé fue la **búsqueda en
  la documentación** (no toca ningún proyecto). Tampoco desplegué Edge Functions ni toqué Vercel.
- ✅ Verificado: las pruebas en el navegador y las capturas corrieron con una dirección de Supabase
  **falsa** (`http://127.0.0.1:9`), así que no hubo pedidos a la base real.
- ⚠️ No consulté la base real para confirmarlo desde ahí (sería tocar producción, aunque fuera solo leer).

---

## 5. Rutas nuevas y quién puede entrar

| Ruta | Quién entra | Qué pasa con el resto |
|---|---|---|
| `/recibos` (Mis recibos) | Cualquier usuario activo con sesión. Ve **solo sus** recibos publicados. | Sin sesión → login. Inactivo → "Tu cuenta no está habilitada". Contraseña provisoria → a cambiarla. |
| `/recibos/<id>/pdf` (`?descargar=1` para bajarlo) | El dueño (recibo publicado, cuenta activa) o quien tiene "Puede cargar recibos". | Sin sesión → login. Cualquier otro caso (ajeno, borrador, no existe, id inválido, admin sin permiso) → **404**. |
| `/recibos/cargar` | Quien tiene "Puede cargar recibos" y está activo. En datos de ejemplo: los admins. | Redirige al inicio. |
| `/recibos/cargar/<id>` | Igual que la anterior. | Redirige al inicio; id inexistente → 404. |
| `/admin/usuarios` (ya existía) | Solo admins. Suma la casilla "Puede cargar recibos". | — |

✅ Verificado en datos de ejemplo: un empleado sin permiso es redirigido desde `/recibos/cargar` y
`/recibos/cargar/2`, recibe 404 al pedir un PDF de la carga y no ve el enlace "Cargar recibos". Las
cabeceras del PDF salen bien (`inline` / `attachment`, `Cache-Control: private, no-store`,
`X-Content-Type-Options: nosniff`), y un id inexistente o inválido da 404.

✅ Verificado en PGlite (174 pruebas): un admin sin el permiso no ve ningún recibo, carga, evento ni
archivo; un empleado no ve recibos ajenos aunque sepa el id; un inactivo no ve nada.

⚠️ No probado con sesión real contra Supabase (ver sección 9).

---

## 6. Modo "Datos de ejemplo" (`RECIBOS_DEMO=1`)

**Qué funciona** (✅ visto en el navegador):

- `/recibos`: 9 recibos inventados (2025 y 2026, sueldos y aguinaldos), uno "Nuevo", con el cartel.
- "Ver" y "PDF" entregan un PDF inventado ("RECIBO DE EJEMPLO · Datos inventados").
- `/recibos/cargar`: dos cargas inventadas (septiembre publicada y octubre en borrador) y 6 personas inventadas (una inactiva).
- Todo el circuito de carga: nueva carga (si existe, la abre), subir (con validación y sugerencia),
  asignar, quitar, publicar con confirmación, seguimiento, agregar a una carga publicada, borrar una carga vacía.

**Qué no funciona o es distinto:**

- Los PDF **no se suben**: solo se anotan nombre y tamaño. "Ver" muestra siempre el PDF genérico.
- Lo que se publica en la carga **no aparece** en "Mis recibos": son dos juegos de datos separados.
- Abrir un recibo en "Mis recibos" **no** lo pasa a "Visto" (no hay base que lo anote).
- Los datos de la carga viven en la memoria del servidor: se reinician al reiniciar `npm run dev`.
- En este modo, a la carga entran **los admins** (con la base real, solo quien tenga el permiso).
- La casilla "Puede cargar recibos" de Usuarios **no aparece**: necesita la columna en la base.
  Para la captura usé una página temporal (ver sección 11).
- **El login sigue siendo real**: con tu `.env.local`, `npm run dev` inicia sesión contra el Supabase
  de producción (es lo mismo que pasaba antes de los recibos). Solo se leen datos, no se escribe nada de recibos.

---

## 7. Límites conocidos y riesgos de seguridad

**Decididos (no son errores):**

1. **Quien entra al panel de Supabase de la empresa ve todos los PDF.** Se resuelve con quién tiene esa cuenta.
2. Un admin puede ponerle una contraseña provisoria a un empleado y entrar como él. Se aceptó: los admins son de confianza plena.
3. Un admin puede darse a sí mismo "Puede cargar recibos". Queda registrado en `permiso_eventos`.
4. Quien tiene "Puede cargar recibos" ve los recibos de **todos**.
5. Un usuario desactivado no ve sus recibos (tampoco los viejos).

**Riesgos que conviene tener presentes:**

6. ⚠️ **La sesión vive en cookies que el navegador puede leer** (así trabaja `@supabase/ssr` por
   defecto; ya era así antes de los recibos). Si algún día se cuela código malicioso en el portal
   (XSS), podría usar la sesión. Con recibos de sueldo esto pesa más. Mitigación: no meter HTML de
   terceros y hacer la auditoría de seguridad antes de usarlo con recibos reales.
7. Los PDF no se revisan por dentro (solo extensión, tamaño y que empiecen con `%PDF`). Los sube solo
   personal de confianza y se entregan como `application/pdf` con `nosniff`.
8. `recibos.nombre_original` guarda el nombre del archivo, que puede traer nombre y apellido. Lo ve
   solo quien carga; no va en la ruta de Storage ni en los registros (`console.error` lleva solo códigos de error).
9. Al registrar un recibo no se comprueba que el archivo exista en Storage. Si falta, el empleado recibe 404.
10. Pueden quedar PDF huérfanos en Storage si una subida falla a mitad de camino. Nadie los ve; se limpian a mano.
11. `RECIBOS_DEMO` **nunca** tiene que estar en Vercel: mostraría datos inventados y dejaría a los admins entrar a la carga de ejemplo.
12. ⚠️ Las políticas de Storage, la creación del bucket y la subida real **no están probadas** contra Supabase (sección 9).
13. Hoy los proyectos de Vercel y Supabase están en **planes gratuitos**.

---

## 8. Pendientes y preguntas abiertas

**Pendientes de código (no hechos a propósito):**

- Corregir una carga publicada: hoy no se puede reasignar, quitar ni reemplazar. Hay que decidir el
  procedimiento (por ejemplo, una carga "Otro" para ese mes) o programar un "reemplazar archivo" que deje registro.
- Borrar los archivos que quedaron sin asignar en una carga publicada (hoy quedan para siempre).
- Etapa 2 (firma), leer el contenido del PDF, separar un PDF con todos los recibos, avisos por mail o WhatsApp.

**Preguntas del negocio (del plan y de la propuesta):**

1. ¿Quién liquida y quién va a cargar los recibos?
2. ¿En qué formato llegan: un PDF por persona o uno solo con todos, y de qué sistema salen?
3. ¿Se cargan recibos anteriores? ¿Desde qué mes?
4. ¿Cuánto tiempo se guardan?
5. ¿Va la etapa 2 (firma)? ¿Con qué tipo de firma? (consulta legal o contable)
6. ¿Se pasa a planes pagos de Vercel y Supabase? ¿Cuándo se hace la auditoría de seguridad?
7. ¿Quién tiene acceso al panel de Supabase?
8. ¿Qué se hace si un recibo publicado salió mal?
9. Un ex empleado (desactivado) pierde acceso a sus recibos: ¿hace falta otra forma de dárselos?

---

## 9. Qué está probado en un Supabase real y qué NO

Actualizado el 17/11/2026 (Fase 2 de `docs/PLAN_UNIR_RECIBOS.md`). Se probó en la **base de
pruebas** (`portal-pruebas`, `cpdzdonxgoqxcuabdezy`) con el código de `recibos` ya unido a `main`
(commit `3861303`), corriendo `npm run dev` en la PC. Usuarios inventados: `admin.pruebas` (admin
**sin** el permiso), `liq.prueba` (con "Puede cargar recibos", no admin), `emp.uno` y `emp.dos`.
PDF inventados (nombres e importes falsos).

### ✅ Verificado

Los clics los hizo Agustín; Claude comprobó cada paso en la base y en Storage (consultas de solo
lectura) y en el registro del servidor.

- **La migración corre entera en Supabase:** bucket `recibos` privado, 4 MB, solo
  `application/pdf`; las 3 políticas de `storage.objects`; ninguna tabla sin RLS.
- **Advisors > Security:** sin errores. Solo avisos (WARN) esperados: las 10 funciones
  `security definer` que son las RPC públicas a propósito, y "Leaked password protection".
- **Casilla "Puede cargar recibos"** guarda en la base y deja registro en `permiso_eventos`
  (a `liq.prueba`, por `admin.pruebas`).
- **Carga:** liquidación crea la carga (octubre 2026, mensual) y sube los PDF directo a Storage.
  Quedan en `lotes/1/<uuid>.pdf`, sin nombres de personas. El PDF de 5 MB se rechazó antes de
  subirlo (no llegó a Storage). `emp.uno_2026-10.pdf` quedó asignado solo a `emp.uno`.
- **Quitar un recibo en borrador** borra su archivo de Storage.
- **Asignar y publicar** funcionan: la carga queda publicada, con fecha y con quién la publicó.
- **El empleado** (`emp.uno`) ve su recibo, lo abre y lo descarga por `/recibos/<id>/pdf`. Queda
  `visto_en` y los eventos "visto" y "descargado".
- **`recibo_eventos`** registró: 3 subidos, el descargado de liquidación revisando, eliminado,
  asignado, publicado, visto y descargado del empleado.
- **Quién ve qué, en la base.** Se consultó haciéndose pasar por cada usuario (rol
  `authenticated` + su id: la misma RLS que usan la API y Storage):

  | Usuario | Recibos | Archivos en Storage | Eventos |
  |---|---|---|---|
  | `emp.uno` | solo el suyo | 1 (el suyo) | 0 |
  | `emp.dos` | solo el suyo | 1 (**no** ve el de emp.uno) | 0 |
  | `admin.pruebas` (sin permiso) | **ninguno** | **0** | 0 |
  | `liq.prueba` | los 2 | 2 | 9 |
  | sin sesión (`anon`) | rechazado (`permission denied`) | 0 | — |

### ⚠️ Falta probar (con clics)

Agustín decidió (17/11) dejar estas pruebas para **el final del proyecto**, antes de publicar.
Los datos de prueba quedaron cargados en la base de pruebas. Los PDF están en
`C:\PROYECTOS\portal-usuarios. 3zip\pdf-prueba` (fuera del repo), con `agregado-liq.pdf` listo
para el punto 3.

1. `emp.dos` pega el link del recibo de `emp.uno` → **404**. El admin sin permiso, lo mismo, y
   tampoco entra a `/recibos/cargar`. (La barrera de la base está verificada arriba; falta ver la
   respuesta de la página.)
2. Bajar directo de Storage un archivo ajeno con la sesión de un empleado (consola o Postman).
   Verificado solo a nivel de política (SQL), no con la API de Storage.
3. Agregar a una carga publicada (`agregar_recibo_publicado`): el empleado lo ve al momento.
4. Desactivar a un empleado → deja de ver sus recibos.
5. Seguimiento de liquidación ("lo abrió" / "le falta").
6. Ver y descargar en el celular.
7. La prueba del convertidor (sección 2).

**Nota sobre el registro del servidor:** con `npm run dev`, Next imprime en la consola los
argumentos de las acciones del servidor, entre ellos el nombre del archivo
(`registrarRecibo({"nombre":"emp.uno_2026-10.pdf",...})`). Según la documentación de Next 16
(`next.config` > `logging.serverFunctions`) eso pasa **solo en desarrollo**. Supuesto, no
verificado en Vercel: revisar Runtime Logs después de la primera carga en producción. Si se quiere
apagar también en desarrollo: `logging: { serverFunctions: false }` en `next.config.ts`.

---

## 10. Pasos para publicar más adelante (NO ejecutados)

Detalle completo en `docs/PUBLICAR_RECIBOS.md`. Resumen:

1. **Probar en la base de pruebas:** hecho en parte el 17/11 (ver sección 9). Lo que falta
   queda para el final del proyecto.
2. **Producción**:
   - Comparar la carpeta con el último deploy de Vercel (SHA-1), como dice `CLAUDE.md`.
   - Aplicar `20261117120000_recibos.sql`: crea tablas, permiso, funciones y el bucket `recibos`.
   - Revisar en el panel que el bucket diga **Private**, 4 MB y `application/pdf`, y que Advisors > Security no tenga errores.
   - Variables de Vercel: **no hace falta ninguna nueva**. Confirmar que `RECIBOS_DEMO` **no** está.
   - Unir `recibos` a `main` y publicar el proyecto `portal-usuarios` (nunca el convertidor).
   - Darle "Puede cargar recibos" a quien liquide.
   - Primera carga con un solo recibo inventado, como prueba.
3. **Antes de recibos reales**: las decisiones de la sección 8.

---

## 11. Capturas (`docs/capturas/`)

| Archivo | Qué muestra |
|---|---|
| `01-mis-recibos-escritorio.png` | Mis recibos en compu (1280 px): cartel, recibo nuevo, historial por año. |
| `02-mis-recibos-celular.png` | La misma pantalla a **390 px** de ancho (la imagen mide 780 px porque se sacó a doble densidad, como un celular). |
| `03-recibo-abierto.png` | El PDF de ejemplo abierto en el visor del navegador. |
| `04-cargar-recibos-lista.png` | Cargar recibos: nueva carga y lista (un borrador, una publicada). |
| `05-revision-asignado-y-para-revisar.png` | Revisión: un archivo "Asignado" y otro "Para revisar". |
| `06-confirmar-publicar.png` | Página completa con el paso 4: resumen, aviso y confirmación tildada. |
| `07-seguimiento-quien-abrio.png` | Seguimiento: quién lo abrió (con fecha) y a quién le falta. |
| `08-usuarios-casilla-carga-recibos.png` | Usuarios: la tabla con "Carga recibos" y la ficha con la casilla tildada. |

Cómo las saqué, ✅ sin tu contraseña, sin crear usuarios y sin tocar Supabase ni Vercel:

- Corrí `npm run dev` con un montaje **temporal**, ya revertido y nunca commiteado:
  - un `.env.development.local` con una dirección de Supabase falsa y `RECIBOS_DEMO=1` (tu `.env.local` no se tocó);
  - un usuario falso ("Admin Ejemplo" o "Ana Ejemplo") en lugar del login;
  - el proxy sin pedir sesión.
- Saqué las PNG con Edge sin pantalla (perfil temporal, no el tuyo), manejado con un script de Node.
  No se instaló nada. Antes de cada captura saqué el botón "N" de las herramientas de desarrollo de Next.
- Todas tienen el cartel **"Datos de ejemplo"**, salvo la 03. Esa es el PDF en sí, que dice
  "RECIBO DE EJEMPLO · Datos inventados: no es un recibo real".
- La **08** no es la página real `/admin/usuarios`: es una página temporal que muestra los componentes
  reales de Usuarios (la tabla y el formulario) con personas inventadas y un cartel agregado solo
  para la captura. Lo hice así porque la casilla solo aparece cuando la base tiene la migración, y
  esa pantalla no tiene modo de ejemplo.
- En la 06, la casilla de confirmación la tildó el script. No se publicó nada.

---

## 12. git status final

✅ Verificado antes de este commit: en la rama `recibos`, lo único sin commitear era
`docs/ESTADO_RECIBOS.md` (este archivo) y `docs/capturas/`, y los dos van en este commit. No quedó
nada temporal: ni el usuario falso, ni el salteo del login, ni la página de captura, ni `.env.development.local`.
`.env.local` sigue fuera de git (lo ignora `.gitignore`).
