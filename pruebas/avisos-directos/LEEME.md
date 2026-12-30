# Pruebas de Avisos directos

Prueban, sin base de datos ni internet y con datos inventados:

- reglas puras (`src/lib/avisos-directos/`): los seis estados visibles, qué botones hay por estado y rol, los bordes de cada límite (título 3 a 120, detalle 1 a 4000, respuesta hasta 2000, motivo 1 a 500, 5 archivos por aviso y 1 por respuesta, ruta de la propia carpeta) y un texto propio para cada código de error de la migración;
- la lógica de las pantallas (`pantalla.ts`: menú y campana, qué se sube y qué se manda al reintentar, búsquedas desordenadas, cuándo marcar leído);
- push genérico, timbre `aviso_directo` y destinos del service worker (`public/sw.js`, cargado con `node:vm`);
- el código de servidor (acciones, lecturas y ruta de archivos) contra un Supabase falso (`dobles.mjs`): parámetros de cada RPC, el texto buscado solo por RPC, logs sin contenido, la hora de "leído" tal cual vino, el push que nunca frena y el 404 de los archivos.

Lo que ve cada persona en la base se prueba aparte (permisos, con PGlite).

Cómo correrlas (desde la raíz del proyecto, con Node 24 o más nuevo):

```
node pruebas/avisos-directos/prueba.ts
node pruebas/avisos-directos/secciones.prueba.ts
```

Resultado esperado: `315 pruebas OK, 0 fallas` y `43 pruebas OK, 0 fallas`. La segunda prueba las secciones: tipos, tarjetas, grupos de la lista y lo que viaja a cada RPC.
