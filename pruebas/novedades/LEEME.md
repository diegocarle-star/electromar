# Pruebas de novedades

Prueban, sin base de datos ni internet, las funciones puras de Novedades:

- "hoy" en hora de Argentina cerca de la medianoche UTC (a las 21 h de
  Argentina ya es "mañana" en UTC);
- el 29 de febrero (en años no bisiestos se muestra el 28/2) y el cruce de fin
  de año;
- cuántos días faltan, el formato "martes 17 de noviembre" y qué comunicado
  va destacado hoy;
- las validaciones de los formularios (los mismos límites que la base);
- qué comunicado va en el inicio (F2 de Baltazar): destacado o que pide confirmación, y nunca
  si ya se leyó o confirmó; "Importante" en la validación;
- las claves de las notificaciones leídas (27/11): qué aviso es y cuándo vuelve
  a ser nuevo (otro plazo, una nueva fecha límite, otro año), que el nombre del
  cumpleañero no pase los 200 caracteres y el mismo formato que exige la base.

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/novedades/{fechas,textos,validar,avisos}.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Con Node 24 o más nuevo no hace falta `tsx`: agregá `.ts` a los `import` de
las copias (`sed -i -E 's#(from "\./[a-z]+)"#\1.ts"#' *.ts`) y corré
`node prueba.ts`.

Incluye `claveInasistencia` (id, estado e instante; un pedido nuevo vuelve a avisar) y que el formato
de la base acepte el prefijo `inasistencia:`.

Resultado esperado: `118 pruebas OK, 0 fallas`.

Los permisos (quién ve y quién puede escribir) se prueban aparte, en
`pruebas/permisos/` (sección 8). Los datos inventados para la base de pruebas
están en `datos-prueba.sql` (**no correr en producción**).
