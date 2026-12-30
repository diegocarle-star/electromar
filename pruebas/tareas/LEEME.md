# Pruebas de tareas

Prueban, sin base de datos ni internet, las funciones puras de Tareas:

- "vencida" (se calcula: abierta y con la fecha límite pasada; a la hora exacta
  todavía no) y "por vencer" (24 h o menos), también para las bloqueadas;
- "completada tarde": el retraso contra la fecha límite vigente y el aviso a los
  admins, que dura 24 h desde que se completó;
- el formato del retraso ("45 min", "3 h 20 min", "2 días 4 h");
- la hora de Argentina cerca de la medianoche UTC (02:30 UTC del 25 = 23:30 del
  24) y el valor del campo de fecha y hora;
- el orden de "Mis tareas", el registro por persona (las anuladas no cuentan) y
  las validaciones del formulario (los mismos límites que la base);
- el chat de cada tarea: cuándo hay un mensaje nuevo para cada lado (asignado o admin),
  de qué lado mira cada persona, cuántas tareas tienen mensajes nuevos (menú, campana y
  tarjeta del día) y cómo se arman las burbujas;
- las vencidas (27/11): bloqueada por plazo (a la hora exacta todavía no), habilitada
  con una nueva fecha (a la hora exacta todavía vale), que pasada la nueva fecha se vuelve
  a bloquear, "por vencer" también antes de la nueva fecha, que el retraso sigue contra la
  fecha original, "En espera" en el registro y el panel, las habilitaciones por persona y
  que el nombre de quien habilita sale de una sola constante;
- los vencimientos del día para el inicio (pedido de Baltazar): "vence hoy" según el día de
  Argentina (23:59 sí, 00:00 del día siguiente no, 02:00 UTC es el día anterior), vencidas
  aparte, habilitadas con la nueva fecha y los textos en singular y plural;
- la empresa de la tarea (27/11): las tres empresas y "Sin asignar", y que otra cosa no pase;
- los avisos en vivo de tarea nueva (`leerAvisoTimbre`, `esTareaNueva`, `debeSonarAviso`,
  preferencia de silencio y `rutaDeTareaNueva`);
- asignar tareas con permiso (17/12): el lado "asignador" del chat (su propia marca de visto, que un
  admin no la apaga), `vistoDelOtroLado`, `ladoDeTarea` con el creador, el conteo `asignadas` y el texto
  de `asignado_no_permitido`;
- que haya un texto para cada código de error de la base.

Cómo correrlas (en una carpeta aparte; `tiempo.ts` usa la zona horaria de
`novedades/fechas.ts`, por eso va en su carpeta al lado):

```
mkdir -p tareas novedades
cp <proyecto>/src/lib/tareas/{tiempo,registro,validar,textos,mensajes,aviso}.ts <proyecto>/pruebas/tareas/prueba.ts tareas/
cp <proyecto>/src/lib/novedades/fechas.ts novedades/
echo '{"type":"module"}' > package.json
sed -i -E 's#(from "\.\.?/[a-z/]+)"#\1.ts"#' tareas/*.ts novedades/*.ts
node tareas/prueba.ts
```

(Con Node 24 o más nuevo; con uno más viejo, saltear el `sed` y correr
`npx tsx tareas/prueba.ts`.)

Resultado esperado: `208 pruebas OK, 0 fallas`.

Los permisos (quién ve y quién puede cambiar cada tarea) se prueban aparte, en
`pruebas/permisos/` (sección "Tareas").

## Datos de prueba para la base de pruebas

`datos-prueba.sql` carga 9 tareas **inventadas** (todas terminan en "(prueba)") para
`admin.pruebas`, `emp.uno`, `emp.dos` y `emp.tres`, con las horas calculadas desde "ahora":
una por vencer, una vencida, una bloqueada por vencer, una completada tarde, una completada a
tiempo, una anulada, varias con tiempo y una del admin. Cada una con su historial.

- Correrlo en el SQL Editor de `portal-pruebas` (o con el MCP sobre `cpdzdonxgoqxcuabdezy`).
- **Nunca en producción**: se frena solo si no encuentra `admin.pruebas`.
- Se puede volver a correr cuando las horas ya no sirvan (por ejemplo, al día siguiente): borra
  lo que cargó la vez anterior y lo arma de nuevo. Las tareas que no terminan en "(prueba)" no
  las toca.
