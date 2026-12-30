# Vacaciones: estado

Rama `feat/avisos-directos-y-vacaciones` (PR 40, en borrador). Spec: `docs/SPEC_VACACIONES.md`.

## Qué hay

- Migraciones `20261228120000_vacaciones.sql`, `20261231120000_vacaciones_convenio.sql` y `20270102120000_vacaciones_sin_ingreso.sql`, en ese orden.
- Empleado: "Mi jornada" → "Vacaciones" (saldo, de dónde sale, pedir, historial y cancelar lo pendiente).
- Administración → "Vacaciones": Pendientes, Personas (con ficha: ingreso, convenio 108/75, días trabajados y ajustes), Historial y Cargar por otro.
- Menú con contador, campana, push genérico (service worker `portal-sin-conexion-v9`) y "Vacaciones" en Presencia.

## Cómo se prueba

```
node pruebas/vacaciones/prueba.ts
node pruebas/vacaciones/pantallas.prueba.ts
node pruebas/push/sw.prueba.ts
```

Los permisos y el cálculo de la base, con `pruebas/permisos/` (ver su `LEEME.md`). Además: `npx tsc --noEmit` y `npm run lint`.

## Verificado en local (22/12/2026)

- Permisos 3508, `prueba.ts` 329, `pantallas.prueba.ts` 82 y las demás suites, `tsc`, lint y build.
- Dos conexiones reales a la vez, contra una base descartable: el saldo nunca se pasa y vale la primera decisión.
- Navegador, a 1366 y 375 px, con personas inventadas: 99 comprobaciones (escala, pedir, aprobar, rechazar, cancelar, ajustes, permisos, campana, Presencia y dos administradores a la vez).
- Sin probar: la notificación en un celular real (lo de `portal-pruebas` se hizo el 24/12, ver abajo). En el navegador, de Presencia se miró solo la vista en vivo; la línea "Aparte: … de vacaciones", los reportes y el historial de Mi jornada tienen solo pruebas automáticas.

## Probado en `portal-pruebas` (24/12/2026)

- Migración `20261228120000` aplicada y anotada: 23 funciones iguales al archivo, 5 tablas con RLS, solo lectura para usuarios, nada para anónimos.
- Junto con avisos directos, sobre el `main` del 24/12 (con permisos por horas): recorrido en el navegador con personas inventadas, 88 comprobaciones, 0 fallas (la 89, el aviso de "sin fecha de ingreso", pasó en una corrida anterior que se cortó). Un día con permiso por horas y vacaciones cuenta como vacaciones.
- En una base local descartable, con el mismo código: cruce de permisos por horas, Vacaciones, avisos directos e inasistencias en campana, menú, Presencia, Mi jornada y reportes (17), pestaña vieja (10) y pedidos simultáneos (7), 0 fallas.
- `pantallas.prueba.ts` se cortaba en este conjunto porque a sus datos inventados les faltaban `permisos` y `avisosDirectos`. Con el OK del usuario (24/12) se agregaron esos dos campos, sin tocar ningún control: 82 OK, 0 fallas.

## Años justos y convenio 108/75 (28/12/2026)

- Quien liquida sueldos confirmó la sección 8 de la spec: con 5, 10 o 20 años justos vale el tramo siguiente, y a quien está en el convenio se le suman los domingos.
- Rama rebasada sobre el `main` con avisos directos ya publicado; caché del service worker en `v9`.
- Verificado en local: permisos 4140, `prueba.ts` 344, `pantallas.prueba.ts` 88 y las demás suites, `tsc`, lint y build. En el navegador, con personas inventadas y a 1366 y 375 px: el recorrido completo de Vacaciones (91; el alto táctil de la marca nueva se midió aparte) y uno propio del convenio (29).
- Con OK del usuario (28/12), el control de la caché en `pruebas/avisos-directos/prueba.ts` pasó de `v8` a `v9`: 315 OK, 0 fallas.
- La migración nueva está en `portal-pruebas` desde el 29/12 (ver abajo).

## Sin fecha de ingreso (29/12/2026)

- A pedido del usuario, quien no tiene la fecha cargada puede pedir, y administración puede aprobar o cargar por otro (D9 y D18 de la spec). Antes la base lo rechazaba.
- Siempre se avisa que falta: a la persona al pedir; al administrador en el pendiente, en Cargar por otro, en la ficha, en Personas (con cuántas faltan) y en el mensaje de lo que acaba de conceder.
- Sin fecha no hay tope de días. Al cargarla, lo concedido se descuenta solo y puede quedar "Pasado por…".
- Con OK del usuario (29/12), dos controles de `pruebas/permisos` que exigían el rechazo pasaron a la regla nueva.
- Rama puesta sobre `main` `14840de`. Verificado en local: permisos 4370, `prueba.ts` 344, `pantallas.prueba.ts` 102, las demás suites, `tsc`, lint y build. En el navegador, a 1366 y 375 px, con personas inventadas y una base descartable: recorrido completo (91; el alto táctil de la marca del convenio se midió aparte), convenio (29) y sin fecha de ingreso (35), incluido que no se pierda lo escrito cuando la pantalla se refresca sola.

## Probado en `portal-pruebas` (29/12/2026)

- Con OK del usuario, `20261231120000` y `20270102120000` aplicadas y anotadas, en una transacción: 24 funciones de 24 iguales al repo, ninguna para anónimos, 5 tablas con RLS y solo lectura, los pedidos que había sin cambios.
- Navegador con el código de esta rama contra esa base, a 1366 y 375 px, con personas inventadas: convenio 29 y sin fecha de ingreso 35, 0 fallas. El recorrido completo no se repitió ahí (se hizo el 24/12 y hoy en local).
- Quedaron las seis personas inventadas desactivadas y con la clave cambiada, 13 pedidos (1 pendiente), 5 fechas de ingreso y una persona marcada en el convenio, todo inventado. No borrar sin OK.

## Publicación (29/12/2026, con OK del usuario)

- Las tres migraciones se aplicaron y anotaron en producción antes que el código, en una transacción: 24 funciones de 24 iguales al repo, ninguna para anónimos, 5 tablas con RLS y solo lectura, 0 filas. El código entra con el PR 40.
- Para volver atrás: revertir el código; las migraciones solo agregan.

## Qué falta

- Cargar la fecha de ingreso de cada persona (se puede pedir sin ella, pero no hay saldo) y marcar a quienes están en el convenio.
- Rehacer la guía y el video de Vacaciones: dicen que sin fecha de ingreso no se puede pedir.
- Preguntar si los feriados que caen dentro de las vacaciones también se suman (art. 26 del convenio). Hoy, con un ajuste.

## Detalles conocidos, sin corregir

- Con una fecha de ingreso futura y días sumados por ajuste, se pueden cargar vacaciones anteriores a ese ingreso.
- Si la pantalla no puede releer los pedidos justo cuando alguien escribe un motivo, el aviso dice "ya cambió de estado" aunque no haya cambiado; lo escrito no se pierde.
- La lectura de más de 1000 personas no tiene prueba propia.
