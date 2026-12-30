# Pruebas de Áreas

Prueban, sin base de datos ni internet, las reglas puras de Áreas (`src/lib/areas/reglas.ts`,
02/12/2026):

- `limpiarNombre`: saca los espacios de los bordes, junta los de adentro y, si no es texto, da vacío;
- `validarNombre`: de 2 a 60 caracteres, contados como la base (un emoji es uno solo), y "General" reservado (es el grupo del Inicio de las herramientas sin área);
- `soloExistentes`: al guardar una ficha abierta, deja solo las áreas que siguen existiendo;
- `buscarRepetida`: compara sin tildes ni mayúsculas, y al renombrar no cuenta el área propia;
- `resumenUso` y `textoUso`: el aviso de borrar (cuántas personas, qué herramientas pasan a
  General, singular y "Nadie la usa.").

Que solo un admin pueda crear, renombrar o borrar lo decide RLS (política "areas: solo admin
modifica" de la migración inicial).

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/areas/{reglas,textos}.ts ../../pruebas/areas/prueba.ts .
echo '{"type":"module"}' > package.json
sed -i -E 's#(from "\./[a-z]+)"#\1.ts"#' *.ts
node prueba.ts
```

(Con Node 24 o más nuevo; con uno más viejo, saltear el `sed` y correr `npx tsx prueba.ts`.)

Resultado esperado: `21 pruebas OK, 0 fallas`.
