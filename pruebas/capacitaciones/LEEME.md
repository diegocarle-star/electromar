# Pruebas de capacitaciones

Prueban, sin base de datos ni internet:

- qué links de YouTube se aceptan y cuáles se rechazan;
- la validación de la ficha y del cuestionario antes de guardar;
- las series: IA y Botmaker (preguntas opcionales) y Multisoft (sin preguntas).

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/capacitaciones/{youtube,validar,series}.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `64 pruebas OK, 0 fallas`.

Los permisos (quién ve y quién puede guardar o responder) se prueban aparte,
en `pruebas/permisos/`.
