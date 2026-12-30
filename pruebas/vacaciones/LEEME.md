# Pruebas de Vacaciones

Sin base de datos ni internet. Prueban:

- cuentas de fechas (`calculo.ts`): período del 1/10 al 30/9, días corridos (cruce de año y 29/02/2028), tramo de menos de 7 y antigüedad al 31/12;
- validaciones con los bordes de cada fecha, el ajuste, la fecha de ingreso y la resolución;
- un texto propio para cada código de error de las migraciones;
- el convenio 108/75: lectura de la marca y los domingos, la acción que lo guarda y el texto que explica la suma;
- sin fecha de ingreso: quién la tiene pendiente, los avisos y que nada trabe el pedido;
- campana y su clave, push genérico (sin nombres, fechas ni estado) y timbre;
- Presencia: las vacaciones ganan sobre una inasistencia y quedan fuera del promedio, las ausencias y las alertas, y se cuentan aparte; los tres llamadores usan `getDiasCubiertos`;
- las lecturas reales (`src/lib/vacaciones.ts`) contra una base de mentira: si algo falla lanzan (los contadores y la campana no), `null` no se vuelve 0 y leen más de 1000 filas;
- las acciones reales con los permisos de `src/lib/auth.ts`: sin sesión, inactivo, no admin, error de la base y camino feliz.

`resolver.mjs` reemplaza solo lo que sale del proyecto (Next, React, Supabase y web-push). La escala de días y el saldo los calcula la base: se prueban en `pruebas/permisos/`.

Cómo correrlas (desde la raíz del proyecto, con Node 24 o más nuevo):

```
node pruebas/vacaciones/prueba.ts
```

Resultado esperado: `344 pruebas OK, 0 fallas`.

Las cuentas y textos de las pantallas, el menú y la campana van aparte:

```
node pruebas/vacaciones/pantallas.prueba.ts
```

Resultado esperado: `102 pruebas OK, 0 fallas`.
