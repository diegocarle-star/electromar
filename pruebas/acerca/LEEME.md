# Pruebas de Acerca del portal

Prueban, sin navegador ni base de datos, el registro en el marco (`src/lib/marco/secciones.ts`)
y los textos de «Acerca del portal» (`src/lib/acerca/textos.ts`):

- `/acerca` resuelve título e ícono en el encabezado y queda fuera del menú superior (`enMenu: false`, Opción B);
- solo usuarios activos ven `/acerca`, y al visitarla no deja marcada "Inicio" ni otra sección;
- Baltazar Vila y Agustín Villegas figuran al mismo nivel, con un rol único compartido y en la firma del Login y pie del menú.

Cómo correrlas desde la raíz del proyecto:

```
npx tsx pruebas/acerca/prueba.ts
```

Resultado esperado: `18 pruebas OK, 0 fallas`.
