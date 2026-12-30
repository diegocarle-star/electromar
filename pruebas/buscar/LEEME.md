# Pruebas del buscador

Prueban, sin base de datos ni internet, las funciones puras del buscador
(`src/lib/buscar/formato.ts`, pedido de Baltazar F3):

- `normalizar`: minúsculas y sin tildes, igual que `private.normalizar` de la base y sin
  cambiar el largo;
- la consulta: de 2 a 80 caracteres, sin espacios de más; los comodines (`%`, `_`) quedan
  como letras (la base los escapa);
- a qué pantalla lleva cada resultado (tarea y consulta propias o ajenas, empleado o admin; una tarea
  ajena de quien no es admin va a `/tareas/asignadas/<id>`;
  comunicados y capacitaciones);
- `resaltar`: marca lo encontrado sin tildes ni mayúsculas, todas las veces, también con
  emojis, y devuelve texto (nunca HTML);
- que se agrupe por tipo en orden (las herramientas, primero) y que una herramienta lleve a `/ir/<slug>`.

Lo que ve cada uno (que nadie encuentre lo ajeno) se prueba en `pruebas/permisos/`.

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/buscar/{formato,textos}.ts ../../pruebas/buscar/prueba.ts .
echo '{"type":"module"}' > package.json
sed -i -E 's#(from "\./[a-z]+)"#\1.ts"#' *.ts
node prueba.ts
```

(Con Node 24 o más nuevo; con uno más viejo, saltear el `sed` y correr `npx tsx prueba.ts`.)

Resultado esperado: `32 pruebas OK, 0 fallas`.
