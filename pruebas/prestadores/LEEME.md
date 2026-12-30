# Pruebas de Prestadores

Prueban, sin navegador ni base de datos, las funciones puras del módulo
(`src/lib/prestadores/`): normalización de CUIT/provincia/entidades, parseo
unificado de las 3 hojas (`PRESTADORES`, `FECLIBA` y `ACLINOR`) sin duplicar
prestadores de FECLIBA, manejo de filas separadoras de distrito, búsqueda con o
sin guiones, filtros por entidad/red/provincia/zona/plazo y ordenamiento.

Todas las pruebas usan prestadores 100 % inventados.

Desde la raíz del proyecto:

```
npx tsx pruebas/prestadores/prueba.ts
```
