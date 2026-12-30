# Pruebas de herramientas internas por permiso

Prueban, sin navegador ni base de datos, que Coberturas especiales aparece entre las herramientas
del inicio solo con `gestiona_coberturas` (`src/lib/herramientas-internas.ts`) y que ya no está en el
menú de Administración (`src/lib/marco/secciones.ts`).

Desde la raíz del proyecto:

```
npx tsx pruebas/herramientas-internas/prueba.ts
```

Resultado esperado: `17 pruebas OK, 0 fallas`.
