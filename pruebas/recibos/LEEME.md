# Pruebas de recibos (funciones puras)

Prueban, sin base de datos ni internet:

- el formato del período, del tipo y de las fechas (en hora de Argentina);
- el nombre con el que se descarga el PDF (neutro, sin datos de la persona);
- el orden del historial, los grupos por año y cuál es el "recibo nuevo";
- que el PDF de los datos de ejemplo esté bien armado;
- la carga: armado del período, ruta del archivo en Storage, validación del
  PDF antes de subirlo (extensión, tamaño y que por dentro empiece con %PDF) y
  la sugerencia de persona según el nombre del archivo.

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/recibos/{formato,demo}.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `82 pruebas OK, 0 fallas`.

Los permisos (quién ve qué recibo) se prueban aparte, en `pruebas/permisos/`.
