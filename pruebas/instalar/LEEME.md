# Pruebas de la instalación del portal

Prueban, sin navegador ni internet, la función pura `comoInstalar`
(`src/lib/instalar/plataforma.ts`): según el navegador y si el portal ya está
instalado, decide si se instala con el aviso nativo, con instrucciones (iPhone,
iPad, Safari de Mac) o si no se ofrece nada.

Cómo correrlas (en una carpeta aparte, sin instalar nada en el repo):

```
cp ../../src/lib/instalar/plataforma.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `15 pruebas OK, 0 fallas`.
