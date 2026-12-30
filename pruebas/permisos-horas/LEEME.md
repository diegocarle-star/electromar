# Pruebas de Permisos por horas

Prueban, sin base de datos ni internet, las funciones puras de `src/lib/permisos-horas/` y el contenido del push:

- horas: `10:00:00` y `10:00` son lo mismo; `25:00`, `9:5` y segundos sueltos se rechazan;
- pedido: bordes de fecha (30/31 atrás, 365/366 adelante) y de duración (14/15 minutos), motivo y comentario, y contra el horario del día (libre o feriado, fuera de la jornada, toda la jornada);
- resolución y cancelación del dueño (aprobado: solo hasta la hora de inicio);
- Presencia: la tabla de la spec, permiso sobre el almuerzo, al principio, al medio y al final, dos en un día, horario cambiado, hoy sin terminar y `permisoDeHoy` (en el minuto de fin ya terminó);
- sin permisos, las filas salen iguales;
- pantallas: fecha y horario, duración (“3 h 30 min”), comprobante pedido y qué botones ve un administrador según estado, si es propio y si ya empezó;
- Presencia en vivo y resúmenes: A1/A2 y ausente durante y después del permiso, falta más permiso, períodos sin horas a favor, columna de la exportación y filas de la campana;
- un texto por cada código de error de la migración, registro por mes (solo los aprobados suman horas), campana y push sin datos personales, con destino aceptado por `public/sw.js`.

Todo con datos inventados. Lo que ve cada rol en la base se prueba en `pruebas/permisos/`.

Cómo correrlas (desde la raíz del proyecto, con Node 24 o más nuevo):

```
node pruebas/permisos-horas/prueba.ts
```

Resultado esperado: `292 pruebas OK, 0 fallas`.
