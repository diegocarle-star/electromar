# PLAN · Apartado "Multisoft" en el portal (01/12/2026)

> **Cambio de plan (01/12, Agustín, ya hecho):** no hay página "Multisoft". En su lugar:
> la tarjeta "Capacitaciones" del inicio abre un apartado con dos tarjetas para elegir
> (Capacitaciones de IA / Capacitaciones de Multisoft), y el **Asistente de Multisoft** es una
> tarjeta propia del inicio, pegada al de Infomedical. Respuestas a la §8: 1) link pasado (se
> guarda sin `?authuser=1`); 2) para todos; 3) sin página Multisoft; 4) la carpeta de Drive se
> descarta; 5) no hace falta saber quién vio; 6) nombres OK. Lo que quedó hecho, en
> `docs/ESTADO_MULTISOFT.md`; cómo publicar, en `docs/PUBLICAR_MULTISOFT.md`. Lo de abajo es el
> plan original.

> Plan armado en un chat del proyecto **sin acceso al código** (no se pudo abrir la carpeta ni el repo).
> Todo lo que dice "verificar" es una suposición sobre cómo está hecho hoy el portal: **la Fase 0 manda**.
> Guardá este archivo como `docs/PLAN_MULTISOFT.md` en una rama nueva `multisoft` y commitealo ahí.

## 1. Qué se pide (dicho por Agustín)

Una herramienta nueva llamada **Multisoft** (Multisoft es el sistema contable de la empresa). Adentro:

1. **Botón destacado "Asistente de Multisoft"** → lleva a un asistente que armó Agustín (NotebookLM con
   transcripciones y resúmenes de las capacitaciones de Multisoft). **Es lo más importante del apartado**:
   tiene que ser lo primero que se ve, grande, arriba de todo.
2. **Capacitaciones de Multisoft**: grabaciones de videollamadas subidas a YouTube. **Mismo formato que las
   Capacitaciones de IA** (lista + vista del video incrustado, título, descripción, carga desde el portal por un
   admin, sin tocar código), **pero sin el cuestionario del final**.

Fuera de alcance: chat del asistente dentro del portal, seguimiento de quién vio cada video, subir videos al
portal (se suben a YouTube), cambios en Capacitaciones de IA más allá de lo necesario para reutilizarlas.

## 2. Enfoque (lo más simple que funcione)

**Reutilizar el módulo de Capacitaciones de IA, no copiarlo.**

* Las capacitaciones pasan a tener una **serie** (`ia` | `multisoft`). Las que ya existen quedan como `ia`.
* El **cuestionario se vuelve opcional por serie**: la serie `multisoft` nunca muestra cuestionario ni lo pide
  al cargar. La serie `ia` sigue exactamente igual que hoy.
* El apartado **Multisoft** es una página nueva que muestra: botón del asistente + lista de capacitaciones de la
  serie `multisoft`, usando los mismos componentes de lista y de video.
* El asistente es un **enlace** (como "Asistente de Infomedical"): se abre en pestaña nueva por el mecanismo de
  enlaces que ya existe (`/ir/<slug>`). No se incrusta: NotebookLM no se puede meter en un iframe (inferencia; no
  hace falta probarlo) y así no hay que tocar la CSP.

Por qué así: una sola tabla, un solo editor y un solo componente de video = menos código que mantener y menos
lugares donde pueden fallar los permisos (RLS). Copiar el módulo entero duplicaría tablas, políticas y pantallas.

## 3. Fase 0 · Leer y confirmar (PARAR al final y esperar el OK de Agustín)

1. `git status` y `git pull` en `main`. **La PC estaba atrasada al 29/11** (no tenía `8163b00`, notificaciones
   push). Si no coincide con GitHub, avisar y no seguir.
2. Leer `CLAUDE.md`, `README.md` (secciones "Capacitaciones" y enlaces/herramientas), `DESIGN.md`, y el código
   de Capacitaciones de IA (tablas, migraciones, políticas RLS, páginas, editor de admin, componente de video,
   cuestionario y su registro de respuestas).
3. Verificar y anotar en la respuesta:
   * Cómo se guardan hoy las capacitaciones y las preguntas (nombres reales de tablas y columnas).
   * Si el cuestionario ya es opcional en algún lado o si el código asume que siempre hay preguntas.
   * Cómo se registra una herramienta en la tabla `herramientas` (tipos: `enlace`, página interna, etc.),
     cómo se asigna a áreas y cómo se marca `para_todos`.
   * Cómo se dibuja el ícono (`src/components/icono-herramienta.tsx`).
   * Que el `frame-src` de la CSP (`next.config.ts`) ya permita YouTube (debería, por las capacitaciones de IA).
4. Proponer el diseño concreto (nombres de columna, rutas, archivos que se tocan) y **responder o dejar
   marcadas** las preguntas abiertas de la sección 8. Si algo del repo contradice este plan, gana el repo:
   decirlo.
5. **Parar y esperar el OK.**

## 4. Fase 1 · Base de datos (solo base de pruebas)

* Migración nueva (archivo en el repo, mismo formato que las anteriores):
  * Columna `serie` en la tabla de capacitaciones: `text not null default 'ia'`, con `check (serie in ('ia','multisoft'))`.
    Las filas existentes quedan en `ia` por el default.
  * Índice por `serie` si el listado filtra por ahí (son pocas filas: opcional).
  * **Las políticas RLS no cambian** salvo que hoy dependan de algo que se rompa con la columna nueva. Verificar
    que leer siga siendo para usuarios logueados y escribir solo para admins.
  * Si en la base algo obliga a tener preguntas (trigger, constraint), que no aplique a `multisoft`.
* Aplicarla **solo en `portal-pruebas`** (`cpdzdonxgoqxcuabdezy`). Nunca en producción en este plan.
* Sumar 2 o 3 capacitaciones `multisoft` inventadas en pruebas (videos públicos cualquiera de YouTube, sin datos
  reales).
* Pruebas: si existen `pruebas/permisos` (PGlite), agregar casos: un empleado lee capacitaciones `multisoft`, un
  empleado no puede crear ni editar, un admin sí; las de `ia` siguen igual.

## 5. Fase 2 · Pantallas

**Página Multisoft** (ruta a definir en la Fase 0 siguiendo el patrón de las herramientas internas, por ejemplo
`/herramientas/multisoft`):

* Arriba, **tarjeta grande del Asistente de Multisoft**: título, una línea de qué es ("Preguntale tus dudas sobre
  Multisoft, armado con las capacitaciones"), botón bordó "Abrir asistente" que abre en pestaña nueva. Debajo, en
  chico, el aviso fijo: **"No escribas datos de afiliados, de sueldos ni datos personales."** (el del Asistente de
  Infomedical se perdió; este no tiene que perderse).
* Abajo, **"Capacitaciones grabadas"**: la misma lista y la misma vista de video que Capacitaciones de IA,
  filtradas por `serie = 'multisoft'`, **sin cuestionario, sin "completado" y sin nada que pida respuestas**.
* Estado vacío amable si todavía no hay videos ("Todavía no hay capacitaciones cargadas").
* Las grabaciones de videollamadas suelen ser largas (inferencia): que la vista no asuma 4-7 minutos (nada de
  barras de progreso ni textos que lo den por hecho).
* Estilo según `DESIGN.md` (bordó para la acción, verde para "dónde estás", tarjetas redondeadas). Que se vea bien
  en celular.

**Capacitaciones de IA:** no debe cambiar nada visible. Su listado filtra `serie = 'ia'` (así los videos de
Multisoft no aparecen ahí).

## 6. Fase 3 · Carga desde el portal (admin)

* En el editor de capacitaciones que ya existe, elegir la **serie** al crear (o un botón "Nueva capacitación" dentro
  de cada apartado que ya venga con la serie puesta; elegir lo más simple según cómo está hecho el editor).
* Si la serie es `multisoft`, el editor **no muestra la parte de preguntas** y deja guardar sin preguntas.
* Mismos campos que hoy: título, descripción, link de YouTube (validar que sea un link de YouTube, como hoy).
* Recordatorio fijo en el editor de Multisoft: *"Antes de subir: revisá que la grabación no muestre datos reales
  (afiliados, sueldos, montos) ni caras o nombres de quien no dio su OK. En YouTube, como 'No listado'."*

## 7. Fase 4 · Registrar la herramienta, probar y documentar

* Fila nueva en `herramientas` para **Multisoft** (página interna), con ícono propio en
  `icono-herramienta.tsx` (algo de "contabilidad/libro", dibujado como los demás, sin logos de terceros).
* Fila (o configuración equivalente) para el **enlace del Asistente de Multisoft** con su slug para `/ir/<slug>`.
  **El link real lo pasa Agustín**: dejar un placeholder claro y no inventar URLs.
* Visibilidad: ver la pregunta 2 de la sección 8. Que se pueda cambiar después sin código (por áreas o
  `para_todos`, como el resto).
* La fila de seed/migración de la herramienta va en un archivo aparte de la migración de la Fase 1, para poder
  aplicarla después de confirmar el link.
* Antes de dar por terminado: `npm run lint`, `npx tsc --noEmit`, `npm run build`, las pruebas que existan y
  **pruebas con clics en la base de pruebas** con `admin.pruebas` y `emp.uno`:
  1. El empleado ve Multisoft, abre el asistente (pestaña nueva) y ve un video sin cuestionario.
  2. El admin carga una capacitación de Multisoft sin preguntas y aparece en la lista.
  3. Capacitaciones de IA: siguen apareciendo solo las de IA, con su cuestionario funcionando.
  4. Vista en celular.
* Dejar `docs/ESTADO_MULTISOFT.md` (qué quedó hecho, probado y sin probar) y `docs/PUBLICAR_MULTISOFT.md`
  (orden: migración en producción con OK → consultas de control → PR a `main` con rebase → controles en
  producción → vuelta atrás).
* Actualizar `README.md` (sección del módulo).
* **No publicar.** Publicar en producción necesita que Agustín diga "publicá en producción".

## 8. Preguntas abiertas (Agustín las contesta en la Fase 0)

1. **Link del Asistente de Multisoft** y cómo está compartido. Si es NotebookLM: ¿"cualquiera con el enlace"
   (solo lectura)? ¿Pide cuenta de Google para abrirlo? Si pide cuenta, los empleados sin Gmail no lo van a poder
   usar.
2. **¿Quién ve el apartado?** ¿Todos (como el Asistente de Infomedical) o solo el área de Contabilidad + admins?
   Propuesta por defecto: **todos**, cambiable sin código.
3. **¿Reemplaza al pedido de Diego del 20/11?** Él había pedido un apartado que llevara a una **carpeta de Google
   Drive** con las capacitaciones de Multisoft. Este plan pasa a videos de YouTube dentro del portal. ¿Se descarta
   la carpeta de Drive o se suma un link "Ver todas en Drive"? Propuesta: descartarla (un solo lugar).
4. ¿Hace falta saber **quién vio** cada grabación? Propuesta: **no** en esta versión (sin cuestionario no hay
   registro; se puede sumar un "Marcar como vista" más adelante).
5. Nombres: "Multisoft" para la herramienta y "Asistente de Multisoft" para el botón. ¿Ok?

## 9. Riesgos

* **Grabaciones de videollamadas con datos reales** (lo más importante): una videollamada de un sistema contable
  muy probablemente muestra montos, proveedores, sueldos o nombres, y las caras/voces de quienes participaron.
  "No listado" en YouTube **no es privado**: cualquiera con el link lo ve, y el link queda en el portal. La regla de
  las capacitaciones era "sin datos reales". Alternativas si las grabaciones tienen datos: editarlas antes de
  subir, subirlas como **"Privado"** compartido con cuentas puntuales (no se incrusta bien para quien no tenga
  acceso), o dejarlas en una carpeta de Drive restringida. Decidirlo **antes de subir el primer video**.
* El asistente de NotebookLM está armado con transcripciones de esas mismas llamadas: si alguien abre el link, ve
  todo lo que el cuaderno contiene. Revisar que las fuentes no tengan datos reales.
* Si NotebookLM pide cuenta de Google, el botón "más importante" no le funciona a quien no tenga una.
* Tocar Capacitaciones de IA para reutilizarlas puede romper su cuestionario: por eso la prueba 3 de la Fase 4.
* "Automatically expose new tables" de Supabase está prendido: este plan **no crea tablas nuevas** (solo una
  columna), así que no suma exposición; si en la Fase 0 aparece la necesidad de una tabla, que tenga RLS desde el
  primer commit.
