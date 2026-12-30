# Pruebas de la lectura de la planilla

Prueban, sin conectarse a Google y con datos inventados:

- cómo se agrupan las filas en facturas y qué pasa si falta una columna;
- el script `apps-script/Lector.gs` de verdad, corrido contra una planilla simulada:
  sin la clave no devuelve nada, y con la clave devuelve solo las dos solapas permitidas;
- el recorrido completo script -> portal -> facturas, con los tres tipos de enlace;
- que el portal manda la clave en el cuerpo del pedido y nunca en el link.

Cómo correrlas (en una carpeta aparte):

```
cp ../../src/lib/planilla/{tipos,parsear,apps-script,demo}.ts .
sed -i '/import "server-only";/d' apps-script.ts
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `50 pruebas OK, 0 fallas`.
