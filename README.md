# Portal interno: Pensando Salud

Portal web con usuario y contraseña donde el equipo encuentra las herramientas
internas (el convertidor, la planilla de facturas y las que vengan).

- **Next.js 16** (la página) + **Supabase** (usuarios y base de datos).
- Seguridad: **RLS** en todas las tablas + verificación de sesión en el servidor.
- Publicado en Vercel, proyecto `portal-usuarios` (separado del convertidor), conectado a
  GitHub: **cada push a `main` publica en producción** (ver sección 5).

---

## 1. Correrlo en tu PC (Windows)

Necesitás Node.js 20 o más nuevo (`node -v` en PowerShell).

1. Descomprimí la carpeta en un lugar fijo, por ejemplo `Documentos\portal-usuarios`.
   Evitá carpetas sincronizadas con OneDrive: `node_modules` tiene miles de archivos.
2. Abrí PowerShell en esa carpeta (en el Explorador: clic derecho > "Abrir en Terminal").
3. Instalá las dependencias (la primera vez, tarda un par de minutos):
   ```powershell
   npm install
   ```
   Si aparece *"la ejecución de scripts está deshabilitada"*, usá `npm.cmd install`
   (y `npm.cmd run dev` en el paso 4).
4. Levantá el portal:
   ```powershell
   npm run dev
   ```
5. Abrí http://localhost:3000. Te va a mandar al login.

El archivo `.env.local` trae la URL y la clave **publishable** del proyecto de Supabase.
Esas dos son públicas por diseño (viajan al navegador): lo que protege los datos es RLS.
**Nunca** pongas ahí la clave `secret` / `service_role`.

**Hay dos bases (proyectos de Supabase):**

| Proyecto | Id | Para qué |
|---|---|---|
| `portal-pruebas` | `cpdzdonxgoqxcuabdezy` | desarrollar y probar, con datos **inventados** |
| producción | `dsykufdkblyhpmjgumxc` | lo que usa la gente; solo se toca para publicar |

- `.env.local` tiene que apuntar a **pruebas**: antes de `npm run dev`, fijate que la URL diga
  `cpdzdonxgoqxcuabdezy`. Si guardás la configuración de producción, que sea en otro archivo
  (por ejemplo `.env.produccion.local`; git ignora todos los `.env*`).
- Las migraciones nuevas se aplican **primero en pruebas** y, recién cuando están probadas, en
  producción (sección 5).
- La base de pruebas tiene, además de las del repo, dos migraciones que existen **solo ahí**
  (`igualar_rls_automatico_de_produccion` e `igualar_funciones_capacitaciones_y_horas_extra`):
  la dejan igual a producción en cosas que producción trae de antes del repo. No se aplican en
  producción.
- Los usuarios de pruebas también se crean desde **Usuarios** (la Edge Function `admin-usuarios`
  está desplegada en los dos proyectos).

### Correr el portal con base local

Una base Supabase en tu PC (Docker), sin tocar `portal-pruebas` ni producción.

1. Tené **Docker Desktop** abierto.
2. La CLI se usa siempre con la versión fija `npx supabase@2.120.0` (no está en `package.json`).
3. `npx supabase@2.120.0 start` levanta la base. `supabase/config.toml` usa los puertos 553xx
   (API 55321, DB 55322, Studio 55323, Mailpit 55324) para convivir con otros proyectos.
4. `npx supabase@2.120.0 db reset` aplica todas las migraciones y `supabase/seed.sql`
   (solo local). `supabase/roles.sql` crea antes un stub de `public.rls_auto_enable()`, que en
   los proyectos hospedados crea el asesor de Supabase.
5. `.env.local`: `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321` y la publishable key que
   muestra `npx supabase@2.120.0 status`. Nunca la `secret`/`service_role`. Opcionalmente
   `GEMINI_API_KEY` (y `GEMINI_MODEL`, por defecto `gemini-3.5-flash-lite`) para la lectura asistida
   con IA en Coberturas especiales; nunca pegar claves reales en archivos versionados.
6. `npm run dev -- --port 3002` y abrí http://localhost:3002.
7. Usuarios de prueba (admin, operadora de coberturas, médico y empleado, con mail `@prueba.local`
   que se escribe completo en "usuario"): las claves están en `CLAUDE.local.md`, que git ignora.

---

## 2. Usuarios: cómo funcionan

- Cada persona entra con un **nombre de usuario** (ej. `laura`) y contraseña, no con un mail.
  Por dentro Supabase guarda el mail ficticio `laura@portal.interno` (ese dominio no existe).
- Los usuarios los crea un **administrador** desde el portal: menú **Usuarios**.
  Ahí se elige el área, las herramientas que puede usar y si es admin.
- La contraseña que pone el admin es **provisoria**: el portal obliga a cambiarla al entrar
  (todas las páginas y acciones mandan a "Mi cuenta" hasta que la cambie). La marca la apaga
  la base sola cuando la clave cambia de verdad; no se puede apagar a mano.
- **Alta en lote** (Usuarios → "alta en lote", `/admin/usuarios/lote`): el admin pega la lista
  de nombres (uno por renglón; el título de la columna se saltea, hasta 20 por vez). El usuario se
  arma como `nombre.apellido` (primer nombre y último apellido, sin tildes ni mayúsculas) y se ve
  una vista previa: las filas repetidas, con un usuario que ya existe, con el mismo nombre completo
  que alguien ya cargado (aunque tenga otro usuario; se compara sin tildes ni mayúsculas) o con un
  nombre inválido no se crean. El servidor inventa una contraseña provisoria al azar por persona (`xxxx-xxxx-xxxx`, sin
  caracteres que se confunden, `crypto.getRandomValues`) y crea las cuentas de a una con la misma
  Edge Function. Las contraseñas se muestran **una sola vez** al admin, con un botón para copiar la
  tabla: no se guardan ni se escriben en ningún log. Se crean como usuarios comunes con las áreas y
  herramientas marcadas; los permisos especiales se dan después, persona por persona.
  Si la pantalla se corta a mitad de un lote, las cuentas que llegaron a crearse aparecen como
  "Ya existe" al reintentar: a esas se les pone una contraseña provisoria nueva desde **Editar**.
- Si alguien se olvida la contraseña, un admin le pone otra provisoria desde su ficha.
  No hay recuperación por mail (los usuarios no tienen mail propio en el portal).
- Un usuario creado por fuera del portal (registro público o panel de Supabase) nace
  **inactivo** y no ve nada hasta que un admin lo active.

Crear usuarios necesita la clave `service_role`. Para que esa clave no salga nunca de
Supabase, el alta la hace la Edge Function `supabase/functions/admin-usuarios`, que
verifica que quien llama sea un admin activo.

En el panel de Supabase (Authentication), desde el 20/11/2026: *"Allow new users to sign up"*
**desactivado**, largo mínimo de contraseña **10** (igual que el portal) e ingreso por link mágico
u OTP por mail **apagado** (los mails son ficticios). Los usuarios se siguen creando desde el
portal, por la Edge Function.

Consultas: lo que escriben los usuarios desde el inicio llega al menú **Consultas** (solo
admins) y se responde en un chat. Ver la sección "Consultas" más abajo.

Para cargar o cambiar el enlace de una herramienta: Table Editor > `herramientas` >
columna `destino` (tiene que empezar con `https://`).

### Convertidor Farmanexus (versión portal, en prueba)

Ruta `/herramientas/convertidor-farmanexus`. Es el mismo convertidor que usa Laura
(`convertidor-farmanexus` en Vercel), pasado adentro del portal:

- `src/lib/convertidor/farmanexus.ts`: la conversión es una **copia fiel** del original.
  El TXT sale idéntico byte a byte (probado con planillas inventadas de 1 a 2000 filas).
  No tocar esa parte sin volver a comparar contra el original.
- Lo nuevo es la **revisión**: antes de descargar avisa qué datos el formato de Presmed
  recortaría (errores: bloquean la descarga) y qué datos se completan solos o se descartan
  (avisos: no bloquean).
- La planilla se procesa en el navegador con SheetJS 0.20.3, la misma versión que el original.
  Se sirve desde el propio portal (`public/vendor/`), no desde `cdn.sheetjs.com`: así la CSP no
  deja entrar scripts de otros sitios.

### Facturas recibidas (en prueba)

Ruta `/herramientas/facturas`. Muestra la planilla de facturas (solapas **Prestadores** y
**Droguerias**) ordenada: filtros, totales, resumen por prestador y exportación a Excel.

- Es **solo lectura**: los cambios se siguen haciendo en la planilla.
- Lee la planilla a través de un script de Google (Apps Script) y la guarda en memoria **60 segundos**: un mail nuevo
  aparece en el portal en menos de un minuto. El botón "Actualizar ahora" fuerza otra lectura.
- Las columnas se buscan por su **título**. Si en la planilla se renombra una columna
  obligatoria (Fecha Email, Prestador, Cuit Prestador, Nro de Factura, Total Facturado),
  la pantalla avisa cuál falta. Si se agregan columnas nuevas, no pasa nada.
- Una factura con varias filas (una por afiliado) se muestra como una sola, con su detalle.
- **Datos de afiliados**: el servidor solo los manda a quien tiene el permiso
  "Puede ver datos de afiliados" (se marca en Usuarios) o es admin.
- Mientras no estén cargadas las dos variables `PLANILLA_SCRIPT_...`, muestra **datos inventados**.

#### Conectar la planilla de facturas (una sola vez)

Cómo funciona: un script aparte (`apps-script/Lector.gs`), publicado como "aplicación web"
de Google, lee las solapas Prestadores y Droguerias. El portal lo llama con una **clave
secreta**; sin la clave, el script no devuelve nada. No hace falta Google Cloud.

Hacelo con la **cuenta de Google de la empresa** (no una personal) y que esa cuenta tenga
la planilla compartida como **Lector**: así el script no puede modificarla aunque quisiera.

1. Entrá a https://script.google.com > **Nuevo proyecto**. Ponele de nombre
   `Lector planilla - portal`.
2. Borrá lo que trae `Código.gs` y pegá el contenido completo de `apps-script/Lector.gs`.
   Guardá (Ctrl+S).
3. Engranaje (**Configuración del proyecto**) > **Propiedades de la secuencia de comandos**
   > Agregar propiedad: `ID_PLANILLA` = lo que está entre `/d/` y `/edit` en el link de la
   planilla. Guardá.
4. Volvé al editor. Arriba, elegí la función **`probar`** y tocá **Ejecutar**. Google pide
   autorizar: elegí la cuenta, "Configuración avanzada" > "Ir a Lector planilla" > Permitir.
   En el registro tiene que aparecer el nombre de la planilla y cuántas filas tiene cada solapa.
5. Elegí la función **`crearClave`** y tocá **Ejecutar**. En el registro aparece la clave
   (64 letras y números). Copiala: va a Vercel en el paso 8.
   **Es una contraseña**: no la mandes por chat ni la subas a GitHub.
6. **Implementar** > **Nueva implementación** > tipo **Aplicación web**:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
   > Implementar.
7. Copiá la **URL de la aplicación web** (termina en `/exec`).
8. En Vercel > proyecto `portal-usuarios` > Settings > Environment Variables, cargá como
   **Sensitive** (Production):
   - `PLANILLA_SCRIPT_URL`: la URL del paso 7.
   - `PLANILLA_SCRIPT_CLAVE`: la clave del paso 5.
9. Volvé a publicar el portal. El aviso "Datos de ejemplo" desaparece.

Para tener en cuenta:

- **"Cualquier usuario" no significa que cualquiera vea los datos**: quien abra la URL sin
  la clave recibe `no_autorizado`. La protección es la clave.
- **Si se filtra la clave**: ejecutá `crearClave` de nuevo, actualizá `PLANILLA_SCRIPT_CLAVE`
  en Vercel y volvé a publicar. La clave vieja deja de servir al instante.
- **Para cortar el acceso**: Implementar > Administrar implementaciones > Archivar.
- **Si cambiás el script**: Implementar > Administrar implementaciones > lápiz > Versión:
  **Nueva versión** > Implementar. Si no, sigue corriendo la versión vieja. La URL no cambia.
- El script solo deja salir las solapas `Prestadores` y `Droguerias`.

### Capacitaciones

Sección para todos los usuarios activos (tarjeta "Capacitaciones" del inicio y menú lateral).
Tiene tres apartados que se eligen con tarjetas en `/capacitaciones`:

- **Capacitaciones de IA** (`/capacitaciones/ia`): videos con preguntas de repaso opcionales.
- **Capacitaciones de Multisoft** (`/capacitaciones/multisoft`): grabaciones del sistema contable,
  **sin preguntas** (lo controla también la base: `guardar_capacitacion` las rechaza).
- **Capacitaciones de Botmaker** (`/capacitaciones/botmaker`, 16/12/2026): para los asesores que
  atienden chats, con preguntas opcionales. Abajo muestra el curso oficial de Botmaker, que se abre
  en otra pestaña (el portal no sabe quién lo hizo), y el manual en PDF, que está en
  `public/manuales/` y pide sesión. Enlaces y textos: `manual` y `cursoOficial`, en
  `src/lib/capacitaciones/series.ts`. Para actualizar el manual se reemplaza el PDF en esa carpeta.

Publicado el 01/12/2026, con las 3 grabaciones de Multisoft cargadas. Cada capacitación tiene su `serie` (`ia`, `multisoft` o `botmaker`) y se ve en `/capacitaciones/<id>`. El
**Asistente de Multisoft** y el **de Botmaker** (NotebookLM) son tarjetas del inicio, pegadas al de
Infomedical (los tres son los primeros de "General"). Estado: `docs/ESTADO_MULTISOFT.md`; publicación:
`docs/PUBLICAR_MULTISOFT.md`.

**Cargar una capacitación (admin, sin tocar código):**

1. Subí el video a YouTube con visibilidad **"No listado"**. No uses "Privado": un video privado
   no se reproduce dentro del portal. Dejá permitida la inserción (viene así por defecto).
2. En el portal: Capacitaciones > **Administrar** > **Nueva capacitación** (o "Nueva
   capacitación" dentro de cada apartado, que ya viene con el apartado elegido).
3. Elegí el **Apartado**, completá título, descripción y pegá el link del botón Compartir de YouTube.
4. Solo en IA y Botmaker, opcional: agregá preguntas (hasta 20, de 2 a 6 opciones) y marcá la correcta de cada
   una. En Multisoft no hay preguntas; revisá que la grabación no muestre datos reales.
5. Guardala sin tildar "Publicada" (borrador), abrila con "Ver" y comprobá que el video se
   reproduzca. Después tildá "Publicada" y guardá.

**Cargadas:** la serie "Capacitaciones de IA" (10 videos, del 01 "Qué es la IA y para qué me
sirve" al 10 "Qué IA uso para cada tarea"), cargada y publicada el 19/11/2026. Cada una tiene 3
preguntas de 3 opciones escritas a partir de la transcripción del video. Se editan desde
Armar capacitaciones > Editar y resultados.

**Para tener en cuenta:**

- El resultado queda a nombre del usuario que inició sesión: no se escribe nombre y apellido.
- La corrección la hace la base. Las respuestas correctas no llegan al navegador antes de responder.
- Después de enviar, la persona ve cuáles falló y la correcta, y puede reintentar. En
  "Editar y resultados" el admin ve el **primer intento** aparte del mejor.
- Editar el cuestionario no borra los resultados anteriores. Borrar la capacitación sí.
- El portal no puede saber si alguien miró el video, solo si respondió.
- "No listado" no es secreto: quien tenga el link lo ve en YouTube. No mostrar en los videos
  pantallas de Infomedical ni datos reales.

### Recibos de sueldo (publicado el 18/11/2026; faltan las pruebas con clics)

Etapa 1, **solo consulta**: cada empleado ve y descarga sus recibos en PDF, y el área que
liquida los carga. La firma (conforme / en disconformidad) es la etapa 2 y no está hecha.
Está en `main` y en producción desde el 18/11/2026 (ver `docs/PUBLICAR_RECIBOS.md`). Plan completo:
`docs/PLAN_RECIBOS.md`. Maquetas: `docs/Propuesta_recibos_portal.pdf`.

**Cómo funciona:**

- **Mis recibos** (`/recibos`, todos los usuarios activos): el recibo nuevo arriba y el
  historial por año. "Ver" lo abre en otra pestaña y "PDF" lo descarga con un nombre neutro
  (`recibo-2026-10.pdf`). El portal **no guarda importes**: solo el archivo.
- **Cargar recibos** (`/recibos/cargar`, solo con el permiso): 1) período y tipo, 2) subir
  los PDF (uno por persona; si el nombre del archivo empieza con el usuario, se propone esa
  persona), 3) revisar y asignar, 4) publicar con confirmación. Después, **seguimiento**:
  quién lo abrió y a quién le falta.
- Si después de publicar falta el recibo de alguien, se puede **agregar** (solo para quien no
  tiene uno en esa carga). Sale publicado al momento y queda registrado quién lo agregó.
- Los PDF van a un bucket **privado** de Supabase Storage (`recibos`, máximo 4 MB, solo PDF).
  Se suben directo desde el navegador con la sesión de quien carga, y se entregan por
  `/recibos/<id>/pdf`, que revisa la sesión y responde sin caché. Si no existe o no es tuyo:
  404 (no se confirma que exista).
- Queda registro (`recibo_eventos`) de cada subida, asignación, publicación, agregado, apertura
  y descarga.

**Quién ve qué:**

| | Sus recibos | Recibos de otros | Cargar y publicar |
|---|---|---|---|
| Empleado activo | sí (publicados) | no | no |
| Con "Puede cargar recibos" | sí | **sí, todos** | sí |
| Admin sin ese permiso | sí (los suyos) | **no** | no |
| Usuario inactivo | no | no | no |

Ser admin **no** da acceso a recibos ajenos: eso está en la base (RLS), no solo en la pantalla.

**Cómo se da el permiso:** Usuarios > editar a la persona > tildar **"Puede cargar recibos"**.
Cada vez que se da o se saca queda anotado en `permiso_eventos` (a quién, quién y cuándo),
también si un admin se lo da a sí mismo. Esa tabla la leen solo los admins y nadie la edita.

**Ver las pantallas sin base ("Datos de ejemplo"):** con `RECIBOS_DEMO=1` en `.env.local`,
`/recibos` y `/recibos/cargar` muestran personas, recibos y PDF inventados, con un cartel. En ese
modo pueden entrar a la carga los admins, los datos viven en la memoria del servidor (se borran
al reiniciar `npm run dev`) y los PDF no se suben a ningún lado. **Nunca cargar `RECIBOS_DEMO` en Vercel.**

**Límites conocidos (decididos, no son errores):**

- **Quien entra al panel de Supabase de la empresa puede ver todos los PDF**, aunque el portal
  no se lo permita. Eso se resuelve con quién tiene esa cuenta, no con código.
- Un admin puede ponerle una contraseña provisoria a un empleado y entrar como él. Se aceptó
  porque los admins son de confianza plena.
- Nadie puede darse a sí mismo "Puede cargar recibos", "datos de afiliados" ni cambiarse el rol
  (desde el 20/11/2026 lo impide la base). Lo tiene que hacer otro admin, y queda registrado.
- Un usuario **desactivado** no ve sus recibos (tampoco los viejos). Un usuario con recibos, o
  que cargó recibos, **no se puede borrar**: se desactiva.
- "Lo abrió" = abrió o descargó el PDF desde el portal al menos una vez.
- No hay avisos por mail ni recordatorios: el aviso es el bloque "Recibo nuevo" al entrar.
- Freno contra el abuso: 300 aperturas o descargas por hora por persona.

**Pendientes (no hechos a propósito):**

- **Corregir una carga publicada.** Hoy no se puede reasignar, quitar ni reemplazar un recibo
  de una carga publicada; solo agregar el de quien no tiene. Si un recibo salió mal, hay que
  decidir el procedimiento (por ejemplo, una carga de tipo "Otro" para ese mes) o programar un
  "reemplazar archivo" que deje registro.
- Los archivos que quedaron **sin asignar** en una carga publicada se guardan y no los ve nadie,
  pero no se pueden borrar desde el portal.
- Si una subida falla a mitad de camino, puede quedar un PDF **huérfano** en Storage (sin
  recibo, nadie lo ve). Limpieza manual desde el panel, si hiciera falta.
- Etapa 2 (firma), leer el contenido del PDF, separar un PDF con todos los recibos, avisos.

**Qué está probado y qué no:**

- Probado: pruebas de permisos (PGlite, todas las migraciones; 252 junto con consultas), 82 de
  funciones puras, lint, build, y las pantallas con "Datos de ejemplo" (compu y celular).
- Probado en la **base de pruebas** (17/11): la migración y el bucket en Supabase real; cargar,
  subir, quitar, asignar y publicar; el empleado abre y descarga su recibo; los eventos; y quién
  ve qué recibos y archivos (consultado en la base como cada usuario).
- **Falta probar con clics** (queda para el final del proyecto): el 404 con un recibo ajeno,
  bajar directo de Storage un archivo ajeno, agregar a una carga publicada, desactivar a un
  empleado, el seguimiento y el celular. Detalle en `docs/ESTADO_RECIBOS.md` §9.

### Marco del portal (rediseño de noviembre de 2026)

Plan: `docs/PLAN_REDISENO_SAAS.md`; estado: `docs/ESTADO_REDISENO_SAAS.md`. No toca la base.

- **Menú lateral blanco** (fijo desde 900 px) con Inicio, Novedades, "Lo mío" y "Administración"
  (solo lo que cada uno puede usar), y al pie la tarjeta "¿Necesitás ayuda?". En el celular es un
  cajón con botón para cerrar adentro.
- **Encabezado** de una sola fila en el celular (☰, marca, campana "Lo del día" y avatar); el
  título de la sección queda para lectores de pantalla.
- **Inicio** con un hero (saludo y nombre, con formas de color), herramientas como tarjetas por área y
  la columna "Lo del día" desde 1200 px.
- **Video de bienvenida** (21/11/2026): 23,7 s, sin sonido, en `public/intro/`. Se abre solo la
  primera vez que alguien llega al inicio en ese navegador (se recuerda en `localStorage`, clave
  `portal.bienvenida.vista`; no toca la base) y se vuelve a ver desde el menú de la cuenta (`/?intro=1`).
  Componente `src/components/inicio/video-bienvenida.tsx` y textos en `src/lib/bienvenida/textos.ts`.
  El video se hizo con Remotion en un proyecto aparte, fuera del repo (`C:\dev\portal-video`): los
  textos se editan en su `src/copy.ts` y se vuelve a renderizar con `pnpm render:all`. Si cambia lo que
  dice el video, actualizar también la transcripción de `textos.ts`.
- **Marca:** logo oficial de Pensando Salud (`public/marca/`, componentes `Logo` e `Isotipo`) y
  los colores del logo: bordó para actuar, verde para "dónde estás", rosa y grises de fondo. El
  criterio estético completo está en `DESIGN.md`.
- **Clases para las pantallas:** `.panel` (cajas y formularios), `.tabla-contenedor` (tablas con
  scroll adentro) y `.enlace-accion` (enlaces chicos con 44 px de alto en táctil).
- Para agregar una sección: sumarla en `src/lib/marco/secciones.ts` (ruta, título, grupo,
  ícono y quién la ve). Eso solo decide qué se muestra: el permiso de verdad sigue en la página
  y en la base.

### Consultas

Antes "Reportar un problema" era un mensaje de ida. Ahora es una **conversación**:

- **Empleado:** desde el inicio (enlace "Escribir una consulta", al pie) o desde **Mis
  consultas** > Nueva consulta. Al enviar entra al chat de esa consulta. En **Mis consultas** ve
  las suyas con el estado; las que tienen una respuesta sin leer aparecen marcadas, y el menú
  lateral muestra cuántas son.
- **Admins:** en **Consultas** ven las de todos. Por defecto, las que **esperan respuesta** (lo
  último lo escribió el empleado y no está resuelta); el menú lateral muestra cuántas son. También hay
  filtros "En curso", "Resueltas" y "Todas". En el chat responden y cambian el estado a mano.
- **Estados automáticos:** si un admin responde una consulta abierta, pasa a "en curso". Si el
  empleado escribe en una resuelta, se reabre. Un admin que abre una consulta propia cuenta como
  empleado en esa consulta.
- **Chat en vivo, de dos paneles** (mensajería, sin publicar; `docs/PLAN_MENSAJERIA.md`): a la
  izquierda la lista (último mensaje, hora y un punto si hay algo sin leer) y a la derecha la
  conversación; en el celular, una sola a la vez con "Volver". Los mensajes llegan sin recargar,
  aparece "Visto" debajo de tu último mensaje cuando la otra parte lo leyó, y en la compu Enter
  envía (Shift+Enter hace salto de línea; en pantalla táctil, Enter hace salto de línea y se
  envía con el botón). Si el aviso en vivo no conecta, el chat abierto se refresca solo cada 5
  segundos. No hay avisos por mail.

**Para tener en cuenta:**

- Todos los admins leen todas las consultas. Por eso, arriba de cada cuadro de texto, un aviso
  pide no escribir datos de afiliados ni de sueldos.
- Texto plano, hasta 2000 caracteres por mensaje, sin adjuntos. Los mensajes no se editan ni se
  borran (es el registro).
- Como mucho 30 mensajes por hora por persona (freno contra abuso).
- Si se borra un usuario, sus consultas y mensajes quedan, con su nombre.
- Los "reportes" viejos pasaron a ser consultas, con su mensaje como primer mensaje. En la base
  la tabla se sigue llamando `reportes`, y la ruta de admin, `/admin/reportes`.

### Novedades (comunicados, efemérides y cumpleaños; publicado el 18/11/2026)

Pedido de la empresa: un lugar para comunicados oficiales, las efemérides de salud y los
cumpleaños. Todo queda **dentro del portal**: no hay mails, WhatsApp ni notificaciones del
navegador. Plan: `docs/PLAN_NOVEDADES.md`; estado: `docs/ESTADO_NOVEDADES.md`.

- **"Notificaciones del día"** (todos los usuarios activos): cumpleaños de hoy, la efeméride
  de hoy, los comunicados destacados ("Nuevo", o "Confirmá que lo leíste" si piden
  confirmación) y si tenés respuestas sin leer en tus consultas. Si no hay nada: "Hoy no hay
  novedades." Abajo, "Ver todas las novedades" y, para admins, "Administrar novedades". Se ve
  en la columna derecha del inicio (en pantallas anchas), dentro del inicio (en las angostas)
  y en el panel que abre la campana, que muestra cuántas hay. **Desde el 27/11 (sin publicar):**
  lo leído sale de la tarjeta y de la campana. Se lee abriéndolo (tocar el aviso de una tarea,
  abrir el comunicado o confirmarlo si lo pide); lo que no lleva a ningún lado (cumpleaños,
  efeméride sin enlace) tiene "Marcar leída", y arriba está "Marcar todas como leídas".
- **Novedades** (`/novedades`): los comunicados publicados (Sin leer / Leído) y las efemérides
  y cumpleaños de los próximos 30 días. Cada comunicado se abre en `/novedades/<número>`; si
  no pide confirmación queda leído al abrirlo, si la pide hay un botón "Leí este comunicado".
- **Administrar novedades** (`/admin/novedades`, solo admins), con tres pestañas:
  - **Comunicados:** nuevo (empieza como borrador), editar el borrador, publicar, archivar y
    borrar borradores. Por cada uno, quién lo leyó y quién no ("3 de 5").
  - **Efemérides:** día y mes (se repiten todos los años), título, descripción y enlace
    opcional; activar/apagar y borrar.
  - **Cumpleaños:** la lista de usuarios activos con su día y mes.

**Reglas (decididas, no son errores):**

- **Un comunicado publicado no se edita** (ni el texto, ni el enlace, ni si pide
  confirmación): es comunicación oficial y la gente pudo haber confirmado que leyó *ese*
  texto. Para corregir: archivarlo y publicar uno nuevo. Lo controla la base, así que tampoco
  se puede cambiar por la API. Sí se puede cambiar hasta cuándo aparece en "Hoy".
- Estados: borrador → publicado → archivado, sin vuelta atrás. Solo se borran borradores.
- "Destacado": aparece en "Hoy" hasta la fecha que elija el admin; si no elige, 7 días.
- **Cumpleaños: solo día y mes, nunca el año**, y solo con el OK de cada persona. Desde el
  27/11 (sin publicar) cada uno lo carga en **Mi cuenta > Mi cumpleaños** (eso es el OK); el
  admin lo sigue pudiendo cargar para quien no tiene usuario. Los empleados no pueden leer la
  tabla (salvo su propia fila): ven nombre y fecha por la función `cumpleanos_proximos`
  (no devuelve nada más que eso y `es_mio`, para el "¡Feliz cumpleaños!" del que cumple). Un 29/2 se muestra el 28/2 en los años no bisiestos.
- **"Hoy" es el día de Argentina**, no el de UTC (a las 21 h de Argentina ya es "mañana" en
  UTC): lo calcula la base (`private.hoy_ar()`) y el portal (`src/lib/novedades/fechas.ts`).
- Comunicados para todos los usuarios activos (no por área ni por persona), texto plano y un
  enlace opcional (siempre `https://`), sin imágenes ni adjuntos.

### Tareas (v1; publicado el 25/11/2026)

Pedido de la reunión del 24/11/2026: una bandeja de tareas para darle algo a **una** persona
(los comunicados les llegan a todos). Todo dentro del portal: sin mails, WhatsApp ni avisos del
navegador. Plan: `docs/PLAN_TAREAS.md`; estado: `docs/ESTADO_TAREAS.md`; publicación:
`docs/PUBLICAR_TAREAS.md`.

- **Mis tareas** (`/tareas`, en "Lo mío"): las propias, abiertas por fecha límite (las vencidas
  primero, en rojo; las que vencen en 24 h o menos, en rosa) y debajo las completadas y anuladas.
  En el detalle: "Estoy trabado" (pide el motivo), "Ya puedo seguir", "Marcar completada" (no se
  reabre) y el historial. Arriba de la lista, **"Tus números"**: hechas (a tiempo y tarde),
  bloqueadas, pendientes (y cuántas vencen en 24 h) y vencidas sin hacer, desde siempre y sin las
  anuladas (`resumenPersonal` en `src/lib/tareas/registro.ts`, sin consultas nuevas).
- **Tareas** (`/admin/tareas`, solo admins): lista con filtros (persona, estado y "vencidas"),
  **Nueva tarea** (título, descripción opcional, una o varias personas y fecha y hora límite de
  Argentina; con varias personas se crea una tarea por cada una), el detalle con "Cambiar plazo"
  y "Anular" (con motivo), y **Registro por persona** (asignadas, a tiempo, tarde con el retraso
  de cada una, vencidas sin completar con cuánto llevan, bloqueadas y anuladas).
- **Chat de cada tarea** (mensajería, sin publicar): en el detalle, el panel "Conversación" entre
  la persona asignada y los admins, igual que el de Consultas (en una tarea anulada es solo de
  lectura). En las listas, "Abrir chat" y, si hay algo sin leer, "Mensaje nuevo"; el inicio y la
  campana avisan "Tenés N mensajes nuevos en tus tareas", y el menú muestra la cantidad.
- **Notificaciones del día y campana:** el empleado ve sus tareas por vencer (24 h) y vencidas;
  los admins, las vencidas de todos y las completadas tarde durante las 24 h siguientes. Se
  calcula al abrir la pantalla.

**Reglas (decididas, no son errores):**

- Solo los admins crean, anulan y cambian el plazo; solo la persona asignada bloquea,
  desbloquea y completa (ni un admin la completa por ella).
- **"Vencida" no se guarda: se calcula** (abierta y con la fecha límite pasada; a la hora exacta
  todavía no). Una bloqueada también vence: el reloj sigue y el motivo se muestra al lado.
- El retraso se calcula contra la fecha límite **vigente** (si el admin la cambió, la nueva). El
  plazo se cambia solo en tareas abiertas y a una fecha futura.
- Completada y anulada no se reabren. Las anuladas no cuentan en el registro.
- El historial (`tarea_eventos`) no se edita ni se borra, ni desde el panel. A quien tiene tareas
  no se lo puede borrar: se lo desactiva.
- Sin datos de afiliados ni de salud: el formulario y los motivos lo avisan ("usá solo números
  de trámite").

### Tareas vencidas bloqueadas, empresa, notificaciones leídas y mi cumpleaños (27/11/2026, sin publicar)

Pedido de Eduardo y de Agustín. Plan: `docs/PLAN_VENCIDAS_AVISOS_CUMPLE.md`; estado:
`docs/ESTADO_VENCIDAS_AVISOS_CUMPLE.md`; publicación: `docs/PUBLICAR_VENCIDAS_AVISOS_CUMPLE.md`.

- **Una tarea vencida queda bloqueada:** "Bloqueada · venció el plazo" (rojo, con candado). La
  persona no la puede completar, ni ponerla en espera, ni sacarla de espera (lo frena la base, no
  solo la pantalla). Ve "Se venció el plazo. Para poder completarla, hablá con Azul." El chat de
  la tarea sigue abierto. Un admin la puede anular igual.
- **"En espera"** es lo que antes se llamaba "Bloqueada" (lo marca el empleado con "Necesito a un
  compañero"). En la base el estado sigue siendo `bloqueada`.
- **Habilitar:** solo quien tiene el permiso **"Puede habilitar tareas vencidas"** (se da en
  Usuarios; sirve aunque no sea admin; nadie se lo da a sí mismo y nadie habilita su propia
  tarea). Pide un motivo y una **nueva fecha límite** obligatoria. La fecha original no cambia:
  si la completa, queda "completada tarde, con X de retraso". Si la nueva fecha también pasa, se
  vuelve a bloquear. A una vencida ya no se le cambia el plazo: se habilita.
- **Vencidas para habilitar** (`/tareas/vencidas`, en el menú solo con el permiso): las vencidas
  de los demás con lo justo (título, persona, cuándo venció, motivo de la espera y cuántas veces
  se habilitó) y el botón "Habilitar". El registro por persona suma "Habilitaciones".
- **Empresa de cada tarea:** al crear se elige Pensando Salud, Bienestar Salud, Eminente
  Medicinal o "Sin asignar" (la opción de entrada). La lista de Tareas tiene el filtro "Empresa"
  (también "Sin asignar") y una columna nueva; el detalle la muestra y un admin la puede cambiar
  mientras la tarea está abierta ("Cambiar empresa", queda en el historial).
- **Antes de vencer, igual que siempre:** "Vence en …" en las últimas 24 h (también antes de la
  nueva fecha de una habilitada).

### Pedido de Baltazar: vencimientos, comunicados importantes, buscador y adjuntos (28/11/2026, sin publicar)

Rama `pedido-balta` (sale de `vencidas-avisos-cumple`). Plan: `docs/PLAN-PEDIDO-BALTA.md`; estado:
`docs/ESTADO_PEDIDO_BALTA.md`; publicación: `docs/PUBLICAR_PEDIDO_BALTA.md`.

- **Vencimientos en el inicio:** bajo "Notificaciones de hoy", "Tenés N tareas que vencen hoy · N
  vencidas" (día de Argentina; vencidas = bloqueadas por plazo), con enlace a Mis tareas.
- **Comunicados:** casilla "Importante" (etiqueta roja, primero en el inicio, no cambia después
  de publicar). Los que piden confirmación quedan en el inicio hasta confirmarlos. Los admins
  tienen "Faltan confirmar" (`/admin/novedades/comunicados/pendientes`): cada persona con lo que
  le falta.
- **Buscador:** caja en el encabezado (en el celular, lupa) y `/buscar`. Busca en herramientas
  (se abren desde ahí; solo las que ya ves en el inicio), tareas y sus
  chats, consultas y sus mensajes, comunicados y capacitaciones, sin tildes ni mayúsculas. Cada uno
  encuentra solo lo que ya podía ver.
- **Adjuntos en los chats** de tareas y consultas: clip para una foto (JPG, PNG, WebP) o un PDF de
  hasta 4 MB. Los ven solo quienes ven ese chat; se abren por `/adjuntos/<id>`. Un SVG o un
  programa renombrado no pasan (se revisa la firma del archivo, en el navegador y en el servidor).

---

## 3. Cómo está armado

```
src/
  proxy.ts                  Corre antes de cada página: renueva la sesión y
                            manda al login a quien no inició sesión.
  lib/supabase/             Clientes de Supabase (servidor y proxy).
  lib/auth.ts               getUsuarioActual(): sesión + perfil. exigirAdmin().
  lib/usuarios.ts           Paso de nombre de usuario a mail interno.
  lib/admin.ts              Datos del panel de administración.
  lib/planilla/             Lectura de la planilla de facturas (script de Google o datos de ejemplo).
  lib/convertidor/          Conversión Farmanexus -> Presmed.
  lib/herramientas.ts       Lee las herramientas (el filtro lo hace RLS).
  lib/consultas.ts          Lecturas de consultas (empleado y admin) y contadores del menú.
  lib/consultas/            Textos visibles (textos.ts) y funciones puras de Consultas (formato.ts).
  lib/chat/                 Chat compartido por Consultas y Tareas: funciones puras (días, "Visto",
                            teclas), textos y el timbre de Realtime (timbre.ts).
  components/chat/          El chat: conversación, caja de mensaje, lista y dos paneles, y la
                            escucha del timbre (escucha-chat.tsx).
  lib/novedades.ts          Lecturas de novedades ("Notificaciones del día", /novedades y administración).
  lib/novedades/            Fechas en hora de Argentina (fechas.ts), validaciones (validar.ts) y textos.
  app/login/                Pantalla de login y su acción.
  app/(portal)/             Todo lo que exige sesión: inicio, Mi cuenta, Mis consultas.
  app/(portal)/admin/       Paneles de Usuarios y Consultas (/admin/reportes) (solo admin).
  app/ir/[slug]/route.ts    Registra el uso y redirige a la herramienta.
  app/(portal)/recibos/     Mis recibos, la entrega del PDF y "Cargar recibos".
  lib/recibos*.ts, lib/recibos/   Lectura de recibos, datos de ejemplo y funciones puras.
  lib/supabase/navegador.ts Cliente del navegador: solo para subir PDF a Storage.
  lib/marco/secciones.ts    Lista única de secciones: de acá salen el menú lateral y el título del encabezado.
  components/marco/         Marco de 3 columnas: menú, encabezado, menú de cuenta y "Lo del día".
  app/(portal)/template.tsx Entrada suave del contenido al cambiar de sección.
  components/               Partes de la interfaz.
supabase/migrations/        Cambios de la base, en orden.
supabase/functions/         Edge Function de alta de usuarios.
apps-script/                Script que se pega en Google para leer la planilla.
```

### Base de datos

| Tabla | Para qué | Quién lee | Quién modifica |
|---|---|---|---|
| `perfiles` | usuario, nombre, rol, activo | el propio usuario, admin | solo admin |
| `areas` | áreas de la empresa | usuarios activos | solo admin |
| `perfil_areas` | qué áreas tiene cada persona | el propio, admin | solo admin |
| `herramientas` | lo que aparece en el inicio | las asignadas y las marcadas `para_todos`; admin todas | solo admin |
| `perfil_herramientas` | qué herramientas usa cada persona | el propio, admin | solo admin |
| `uso_herramientas` | quién abrió qué y cuándo | solo admin | cada uno registra el suyo |
| `reportes` | cabecera de cada consulta: primer mensaje, estado, foto del autor, último mensaje, "visto" | el propio (si está activo), admin | nadie inserta directo: `abrir_consulta`; el estado a mano: admin |
| `reporte_mensajes` | los mensajes de cada consulta (con foto del autor) | los de sus consultas (si está activo), admin | nadie a mano: `enviar_mensaje_consulta`; no se editan ni se borran |
| `capacitaciones` | video (id de YouTube), título, descripción, publicada | publicadas: usuarios activos; borradores: admin | solo admin |
| `capacitacion_preguntas`, `capacitacion_opciones` | el cuestionario | igual que su capacitación | solo admin |
| `capacitacion_correctas` | cuál es la opción correcta | **solo admin** | solo admin |
| `capacitacion_intentos` | quién respondió y cuánto sacó (con foto del autor) | el propio, admin | nadie a mano: los anota `responder_capacitacion` |
| `recibo_lotes` | una carga: período, tipo, borrador/publicado | quien carga recibos; el empleado, la de sus recibos publicados | quien carga (crear y borrar borradores); publicar solo con `publicar_lote` |
| `recibos` | un PDF: carga, persona, ruta en Storage, primera vez que lo abrió | el propio (publicado); quien carga, todos. **Un admin, no** | quien carga, solo en borrador; agregar a una publicada solo con `agregar_recibo_publicado` |
| `recibo_eventos` | registro: subido, asignado, publicado, agregado, visto, descargado, eliminado | solo quien carga recibos | nadie a mano |
| `permiso_eventos` | cambios de "Puede cargar recibos" | solo admin | nadie a mano (lo escribe la base) |
| `comunicados` | comunicados oficiales: texto, enlace, estado, hasta cuándo destacado | publicados: usuarios activos; borradores y archivados: admin | solo admin; un publicado no cambia su texto (trigger) |
| `comunicado_lecturas` | quién leyó (o confirmó) cada comunicado | las propias, admin | cada uno anota la suya, de un publicado; no se editan ni se borran |
| `efemerides` | efemérides de salud (día y mes) | activas: usuarios activos; admin todas | solo admin |
| `cumpleanos` | día y mes de cumpleaños (sin año) | **solo admin** (los demás, por `cumpleanos_proximos`) | solo admin |
| `tareas` | una tarea de una persona: título, descripción, estado, fecha límite vigente, motivos, foto de quien la creó | la propia (si está activo), admin | nadie a mano: `crear_tareas` (admin), `cambiar_estado_tarea` (asignado o admin para anular), `cambiar_plazo_tarea` (admin) |
| `tarea_mensajes` | el chat de cada tarea (con foto del autor y de qué lado escribió) | los de sus tareas (si está activo), admin | nadie a mano: `enviar_mensaje_tarea`; no se editan ni se borran, ni desde el panel |
| `tarea_eventos` | historial de cada tarea: creada, bloqueada, desbloqueada, completada, plazo cambiado, anulada (quién y cuándo) | los de sus tareas (si está activo), admin | nadie a mano (lo escriben las RPC); no se edita ni se borra, ni desde el panel |
| `push_suscripciones` | suscripciones Web Push de cada dispositivo (endpoint, p256dh, auth) | solo el propio usuario (si está activo); las lee un admin al enviar vía `suscripciones_de` | cada uno guarda o borra las suyas (tope 10); las vencidas se limpian con `borrar_suscripcion_vencida` |

**Realtime es solo un timbre.** Cuando se guarda un mensaje, la base manda un aviso con
`realtime.send` por un canal privado: `u:<uuid de la persona>` (el dueño de la consulta o el
asignado de la tarea) y `admins`. El aviso lleva solo `{tipo, id}`, nunca el texto. El navegador,
al oírlo, vuelve a pedir la pantalla al servidor, y los datos siguen viniendo con RLS como
siempre. Las políticas de `realtime.messages` dejan escuchar solo el canal propio (y `admins` a
los admins), y no hay política de insert: el navegador no puede mandar avisos. Si el aviso falla,
el mensaje se guarda igual (`private.tocar_timbre`).

Para desactivar a alguien sin borrarlo: `perfiles.activo = false`.

---

## 4. Controles para la auditoría

- [x] Registro público desactivado en Supabase (20/11/2026).
- [ ] RLS activo en todas las tablas (`Advisors > Security` sin errores).
- [ ] Probado con un usuario común: solo ve sus herramientas, no puede cambiarse el rol,
      no puede crear usuarios ni herramientas.
- [ ] La Edge Function `admin-usuarios` rechaza a quien no es admin (401/403).
- [ ] Sin sesión, la API no devuelve nada de ninguna tabla.
- [ ] Ninguna clave `secret`/`service_role` en el código ni en `.env.local`.
- [ ] Las rutas privadas redirigen al login sin sesión (proxy + layout).
- [ ] Al publicar: previews de Vercel protegidos (Deployment Protection).
- [ ] Permisos del Google Sheets revisados: "Restringido", no "cualquiera con el enlace".
- [ ] La URL del script sin clave devuelve `no_autorizado`; la clave solo está en Vercel (Sensitive).
- [ ] Recibos: bucket `recibos` **privado**; un admin sin el permiso no abre `/recibos/<id ajeno>/pdf` (404).
- [ ] Recibos: `RECIBOS_DEMO` **no** está cargada en Vercel.
- [ ] Recibos: revisar quién tiene acceso al panel de Supabase (ve todos los PDF).
- [ ] Seguridad (20/11): la respuesta de cualquier página trae `Content-Security-Policy`; nadie
      se cambia sus propios permisos; con contraseña provisoria todo manda a "Mi cuenta".
      Detalle y pasos: `docs/PUBLICAR_SEGURIDAD.md`; auditoría completa: `SECURITY_AUDIT.md`.
- [ ] Consultas: un usuario común no ve la consulta de otro (`/consultas/<número ajeno>` da 404).
- [ ] Novedades: un usuario común no ve borradores (`/novedades/<número de un borrador>` da 404) ni puede leer la tabla `cumpleanos`.
- [ ] Tareas: un usuario común no ve la tarea de otro (`/tareas/<número ajeno>` da 404) ni entra a `/admin/tareas`.

---

## Instalar el portal como app

El portal se puede instalar para abrirlo con su ícono, sin barra del navegador (solo en la versión publicada, no en `npm run dev`). Aparece el botón "Instalar el portal" en el inicio, en el login y en el menú de la cuenta.

- **Android (Chrome) y PC (Chrome o Edge):** tocá "Instalar el portal" y aceptá.
- **iPhone / iPad (Safari):** Compartir (cuadrado con flecha) → "Agregar a inicio" → "Agregar".
- **Mac (Safari):** Archivo → "Agregar al Dock".

No guarda datos en el equipo: sin internet solo muestra "No hay conexión".

## Avisos y notificaciones de tareas

Cuando un admin crea una tarea para un empleado:

- **Con el portal abierto** (en una pestaña o en la app instalada): suena un aviso corto (después del primer clic o tecla en la página) y aparece el cartel **"Tenés una tarea nueva"** con el enlace directo a la tarea. Se puede silenciar por navegador desde **Mi cuenta → Avisos → Sonido de avisos**.
- **Con el portal cerrado** (notificación push del sistema): si la persona activó las notificaciones en ese dispositivo, le llega el aviso del sistema y al tocarlo se abre la tarea.

### Cómo activar las notificaciones push

- **En PC (Chrome o Edge):** entrá al portal (o a la app instalada), tocá **"Activar notificaciones"** en la franja del inicio o en **Mi cuenta**, y elegí **Permitir** cuando pregunte el navegador. Si no suenan, revisá en Windows que Chrome o Edge tengan notificaciones activadas y que "No molestar" esté apagado.
- **En Android (Chrome o app instalada):** tocá **"Activar notificaciones"** y elegí **Permitir**. Si no suenan, revisá Ajustes → Apps → Chrome (o Portal) → Notificaciones activadas y con sonido.
- **En iPhone / iPad (iOS 16.4 o más nuevo):** primero hay que **instalar el portal** desde Safari (Compartir → "Agregar a inicio"). Después abrí el portal desde el ícono instalado, tocá **"Activar notificaciones"** y elegí **Permitir**. Si no suenan, revisá Ajustes → Notificaciones → Portal (Permitir notificaciones y Sonidos) y el modo Concentración.

### Configuración VAPID (una sola vez por entorno)

1. Generá el par de claves ejecutando `npx web-push generate-vapid-keys` en una terminal local (la clave privada **nunca** va al repo ni al chat).
2. Cargá en Vercel (Production y Preview) y en tu `.env.local` (contra `portal-pruebas`):
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`: clave pública generada.
   - `VAPID_PRIVATE_KEY` (marcar como **Sensitive** en Vercel): clave privada generada.
   - `VAPID_SUBJECT`: un correo genérico de Sistemas en formato `mailto:sistemas@...`.

### Aviso diario de Coberturas especiales

Corre fuera del portal desde la Edge Function `supabase/functions/avisos-coberturas` (programada a las 8:00 de Argentina con `supabase/cron/avisos-coberturas.sql`, `pg_cron`, `pg_net` y Vault). El portal sigue sin `service_role`, y el push nunca lleva datos de salud (solo "Tenés N formularios de cronicidad vencidos o por vencer", con enlace a `/coberturas/vencimientos`). Para activarla en un proyecto hospedado hay que desplegar la función, cargar `AVISOS_COBERTURAS_SECRETO` (≥32 caracteres) y las tres variables VAPID como secretos de Edge Functions, guardar URL y secreto en Vault, y correr el script de cron en el SQL Editor (en local se prueba con `npx supabase@2.120.0 functions serve avisos-coberturas --env-file supabase/functions/.env`).

## 5. Cómo se publica

Vercel está conectado al repo de GitHub (`grupobssistemas/portal-usuarios`, rama de producción
`main`). Las otras ramas (`recibos`, etc.) no deberían publicarse: en Vercel > Settings > Git >
Ignored Build Step tiene que estar "Only build production".

0. Probarlo antes en la base de **pruebas** (sección 1): migración aplicada ahí, `npm run dev`
   con `.env.local` apuntando a pruebas, y recorrer los controles del módulo con usuarios
   inventados.
1. Si el cambio trae una migración nueva en `supabase/migrations/`, **aplicarla primero** en
   producción (SQL Editor, o el MCP con `apply_migration` sobre `dsykufdkblyhpmjgumxc`). El código
   nuevo suele necesitar la base nueva; al revés, el código viejo puede romperse por un rato
   (decidirlo caso por caso).
2. Antes de subir: `npm run lint`, `npm run build` y las pruebas de `pruebas/`.
3. Comprobar que lo publicado ahora está incluido en `main` (Vercel > Deployments muestra el
   commit; tiene que ser un commit anterior de `main`), para no pisar una versión más nueva.
4. `git push` desde `main` → Vercel publica solo. Revisar que el deploy quede "Ready" y que
   Runtime Errors esté vacío.
5. Si algo sale mal: Vercel > Deployments > el deploy anterior > **Instant Rollback** (vuelve el
   código; la base no, por eso cada migración tiene que convivir con el código anterior o traer
   su vuelta atrás escrita).
