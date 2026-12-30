# Pruebas de "Puede asignar tareas" en Usuarios

Prueban, sin base de datos ni internet, la validación previa que hacen `crearUsuario` y
`guardarUsuario` (`src/lib/usuarios/asignables.ts`) antes de escribir nada:

- si la casilla no estaba en pantalla (la base no tiene la migración), no se toca nada;
- desmarcada: se apaga el permiso y se vacía la lista;
- marcada: hay que elegir al menos una persona; los ids tienen forma de UUID, sin repetidos, sin la
  propia ficha y hasta 200;
- si cambió algo respecto de lo guardado (permiso o conjunto de personas, sin importar el orden);
- el texto que ve el admin para cada código de error de `guardar_asignables` (nunca el mensaje crudo).

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/usuarios/asignables.ts ../../pruebas/usuarios/prueba.ts .
echo '{"type":"module"}' > package.json
sed -i -E 's#(from "\./[a-z]+)"#\1.ts"#' *.ts
node prueba.ts
```

(Con Node 24 o más nuevo; con uno más viejo, saltear el `sed` y correr `npx tsx prueba.ts`.)

Resultado esperado: `25 pruebas OK, 0 fallas`.
