# Prueba de equivalencia del convertidor

Compara el TXT del convertidor original (`original.js`, copia literal de sus funciones)
con el del portal (`src/lib/convertidor/farmanexus.ts`) sobre planillas INVENTADAS
(`generar_excel.js`, sin datos reales).

Cómo correrla (en una carpeta aparte, para no sumar `xlsx` al proyecto):

```
npm i xlsx@0.18.5 typescript@5.9.3
cp ../../src/lib/convertidor/farmanexus.ts nuevo.ts
npx tsc --target es2022 --module commonjs --strict --skipLibCheck nuevo.ts
node comparar.js
```

Resultado esperado: `RESULTADO: 8/8 archivos idénticos byte a byte`.
Correrla de nuevo cada vez que se toque la parte de conversión.
