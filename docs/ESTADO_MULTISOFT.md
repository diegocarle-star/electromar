# Estado · Capacitaciones de Multisoft y Asistente de Multisoft (01/12/2026)

Rama `multisoft`. **Publicado en producción el 01/12/2026** (ver `docs/PUBLICAR_MULTISOFT.md`;
las 3 grabaciones reales ya están cargadas). Plan original:
`docs/PLAN_MULTISOFT.md` (con el cambio de plan anotado arriba de todo).

## 1. Qué quedó hecho

**Lo que ve un empleado**

- Inicio, sección "General": la tarjeta **Capacitaciones** (antes "Capacitaciones de IA") y la
  tarjeta **Asistente de Multisoft**, que abre el cuaderno de NotebookLM en otra pestaña. Los dos
  asistentes (Infomedical y Multisoft) son las dos primeras tarjetas de "General": quedan siempre
  uno al lado del otro (uno abajo del otro en el celular).
- "General" va siempre al final del inicio (antes dependía del número de orden).
- `/capacitaciones`: dos tarjetas para elegir, **Capacitaciones de IA** y **Capacitaciones de
  Multisoft**, con cuántos videos hay en cada una. El menú lateral sigue teniendo "Capacitaciones".
- `/capacitaciones/ia`: la lista de siempre (con "Hecha: 2 de 3 bien", etc.).
- `/capacitaciones/multisoft`: la lista de grabaciones, sin nada de cuestionario.
- `/capacitaciones/<número>`: el video; las de IA con sus preguntas, las de Multisoft sin. El
  "Volver" lleva a la lista del apartado.

**Lo que hace un admin**

- En el editor (Armar capacitaciones > Nueva capacitación, o "Nueva capacitación" dentro de cada
  apartado) se elige el **Apartado**. Con Multisoft se ocultan las preguntas y aparece el
  recordatorio de no mostrar datos reales. Si una de IA con preguntas se pasa a Multisoft, avisa
  que se borran.
- La tabla de Armar capacitaciones tiene la columna "Apartado"; en Multisoft, Preguntas y
  Respondieron muestran "—".

**Base de datos** (5 migraciones nuevas, aplicadas y probadas en **pruebas**; en producción no):

| Archivo | Qué hace |
|---|---|
| `20261201120000_capacitaciones_multisoft.sql` | Columna `capacitaciones.serie` ('ia' o 'multisoft', las viejas quedan en 'ia'). `guardar_capacitacion` la recibe y rechaza preguntas en Multisoft. |
| `20261201130000_herramienta_multisoft.sql` | Primer plan: herramientas "Multisoft" y "Asistente de Multisoft" y la columna `en_inicio`. |
| `20261201140000_asistente_multisoft_enlace.sql` | El link del cuaderno (sin `?authuser=1`). |
| `20261201150000_capacitaciones_apartado.sql` | Cambio de plan: "Capacitaciones" como nombre, borra la herramienta "multisoft" y la columna `en_inicio`. |
| `20261201160000_asistentes_juntos.sql` | Infomedical orden 1, Asistente de Multisoft orden 2. |

Las políticas RLS no cambiaron. Las 130000 y 150000 se anulan entre sí en parte: quedaron las dos
porque la regla es no editar una migración ya aplicada (estaban en pruebas).

**Pruebas**

- `pruebas/permisos`: **897 OK, 0 fallas** (serie, Multisoft sin preguntas, llamada vieja sin
  serie, empleados no escriben ni cambian la serie, buscador, orden de los asistentes).
- `pruebas/capacitaciones`: **55 OK, 0 fallas** (validación de la serie).
- `npm run lint`, `npx tsc --noEmit` y `npm run build` sin errores.
- Datos inventados en pruebas: `pruebas/multisoft/datos-prueba.sql` (3 de Multisoft, 1 de IA con
  una pregunta). Se puede volver a correr.

## 2. Probado con clics (base de pruebas, `npm run dev`)

- `emp.uno`: inicio con Capacitaciones, Infomedical, Asistente de Multisoft y horas extra; las
  tarjetas de los asistentes abren en otra pestaña por `/ir/<slug>`. `/capacitaciones` muestra 1
  video de IA y 2 grabaciones (no ve el borrador). Lista de Multisoft y video sin cuestionario.
- `admin.pruebas`: carga una de Multisoft desde el editor (sin preguntas) y aparece en la lista;
  el cuestionario de IA sigue andando ("Respondiste bien 1 de 1"); inicio con "Facturación" arriba
  y los dos asistentes lado a lado en "General"; `/capacitaciones` en celular (390 px).
- El video se reproduce incrustado (probado en Playwright). En el navegador integrado de Claude se
  ve negro porque no carga sitios de otros dominios: no es un problema del portal.

## 3. Sin probar / pendiente de Agustín

- **Que el cuaderno de NotebookLM se abra con otra cuenta** (no la tuya): si pide permiso o cuenta
  de Google, a los empleados no les va a andar. Compartirlo como "Cualquier persona con el
  enlace" (solo lectura) y probarlo desde otra cuenta o una ventana de incógnito.
- **Que las 3 grabaciones no muestren datos reales** (afiliados, sueldos, montos, caras o nombres
  sin OK). "No listado" no es privado. Los 3 links responden y se pueden incrustar (comprobado el
  01/12), pero el contenido no lo vio nadie desde el portal.
- Abrir el cuaderno de verdad desde el botón (no se probó para no entrar a Google con tu cuenta).
- Las 3 grabaciones reales se cargan **en producción, después de publicar**, desde el editor (no
  van en la base de pruebas: ahí los datos son inventados).
