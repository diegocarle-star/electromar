# Pruebas de Horas extra

Prueban, sin navegador ni base de datos, las funciones puras del módulo
(`src/lib/horas-extra/`): cálculo de franjas con cruces de medianoche,
validaciones, detección retroactiva, clasificación hábil vs. fin de semana/feriado,
resumen personal, registro por usuario, armado de Excel y mensajes del chat.

Todas las pruebas usan datos 100 % inventados.

Desde la raíz del proyecto:

```
npx tsx pruebas/horas-extra/prueba.ts
```
