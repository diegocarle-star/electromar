# Pruebas de consultas

Prueban, sin base de datos ni internet, las funciones puras del chat:

- de qué lado va cada burbuja y qué nombre lleva;
- cuándo una consulta tiene una respuesta sin leer y cuándo espera respuesta;
- la validación del texto (los mismos límites que la base: 5 para abrir, 1 a 2000);
- la primera línea que se muestra en las listas;
- el punto de "sin leer" de los admins (`sinLeerAdmin`);
- los mensajes ya listos para el chat (`mensajesParaChat`).

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/consultas/{formato,textos}.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `61 pruebas OK, 0 fallas`.

Los permisos (quién ve y quién puede escribir) se prueban aparte, en
`pruebas/permisos/`.
