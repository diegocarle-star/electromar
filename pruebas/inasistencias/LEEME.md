# Pruebas de Inasistencias

Prueban, sin base de datos ni internet, las funciones puras de `src/lib/inasistencias/` (incluido `registro.ts`) y el contenido del push:

- avisos: bordes de fechas (hoy, 30 y 31 días atrás, 60 y 61 días de largo, hoy + 365 y + 366), fechas inexistentes o mal escritas, motivo fuera de la lista, "otro" sin comentario y comentario de hasta 500;
- resolución: "no justificada" y cambiar una decisión exigen motivo; no se resuelve como avisada ni cancelada;
- `superponer`: feriado, libre y sin horario mandan; cualquier otro estado de un día cubierto cambia a "aviso" / "justificada" / "no justificada"; las canceladas y los avisos de otra persona no cuentan; los días `desde` y `hasta` entran;
- rango de un mes, orden para administración (pendientes primero) y archivos (ruta `<quien sube>/<uuid>.<ext>`, hasta 5, sin repetidos);
- registro por persona y mes (`registro.ts`): días corridos del aviso que caen en el mes (un aviso que cruza de mes se reparte), canceladas no cuentan, una fila por persona y orden por nombre; meses del selector;
- un texto propio para cada código de error de la base;
- campana (`avisos.ts`): resoluciones de los últimos 7 días (a los 7 justos todavía avisa) y certificados pedidos sin atender (un archivo posterior al pedido lo atiende), sin canceladas ni motivos;
- el push es genérico: sin nombre, motivo ni estado.

Todo con datos inventados. Lo que ve cada rol y el ciclo completo en la base se prueba en `pruebas/permisos/`.

Cómo correrlas (desde la raíz del proyecto, con Node 24 o más nuevo):

```
node pruebas/inasistencias/prueba.ts
```

Resultado esperado: `136 pruebas OK, 0 fallas`.
