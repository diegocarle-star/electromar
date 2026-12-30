# Pruebas de Cuadros Tarifarios SSS

Prueban, con un Excel **inventado** que copia el armado real (`ejemplo.ts`):

- la lectura de las solapas: bloques Directos/Desregulados, rangos, precios y pie con provincias, coseguro, cápitas y RNEMP;
- los errores con su ubicación (solapa y fila);
- el armado del CSV para la SSS (14 campos, `|`, CRLF, sin encabezado), los duplicados y los avisos;
- que los datos guardados en el navegador no rompan nada si `localStorage` falla.

Cómo correrlas (en una carpeta aparte, para no mezclar archivos):

```
mkdir -p /tmp/cuadros && cd /tmp/cuadros
cp <repo>/src/lib/cuadros-tarifarios/*.ts <repo>/pruebas/cuadros-tarifarios/*.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `N pruebas OK, 0 fallas`.
Correrlas de nuevo cada vez que se toque `src/lib/cuadros-tarifarios/`.
