# Spec: vacaciones (días por antigüedad y pedidos)

Fecha: 22/12/2026. Rama propia `feat/vacaciones`, desde `main`, solo local; al terminar se suma a la versión conjunta
(`feat/pendientes-juntos`). No depende de Coberturas, OSFOT ni Avisos directos. **Aprobada el 22/12/2026.**
Modificada el 28/12/2026 con lo que confirmó quien liquida sueldos: años justos y convenio 108/75 (D16 y D17), y el 29/12/2026
a pedido del usuario: sin fecha de ingreso también se puede pedir y conceder (D9 y D18).

## 1. Problema

Hoy no hay dónde ver cuántos días de vacaciones le corresponden a cada uno ni cuántos le quedan, y los pedidos se
manejan por fuera del portal. El portal tampoco guarda la fecha de ingreso, que es el dato del que sale todo.

## 2. Qué se arma

**El empleado**, en "Mi jornada" → pestaña nueva **"Vacaciones"**:
- Ve **Te corresponden**, **Tomados o aprobados** y **Saldo disponible**; si tiene pedidos sin resolver, también **En trámite**.
- Ve de dónde sale el número: fecha de ingreso, antigüedad al 31/12 y ajustes con su motivo.
- Pide: desde, hasta (los días se cuentan solos) y observaciones opcionales. No puede pedir más de lo que tiene.
- Ve el historial y puede cancelar un pedido mientras esté pendiente.

**Los administradores**, en **"Vacaciones"** del menú de Administración:
- **Pendientes:** aprueban o rechazan, con motivo opcional. Ven el saldo de la persona y quién más de sus áreas está de vacaciones en esos días.
- **Personas:** todos en una lista, con fecha de ingreso, días, tomados y saldo. Ahí cargan la fecha de ingreso, los días trabajados y los ajustes.
- **Historial:** todos los pedidos, por persona y por año.
- **Cargar por otro:** vacaciones ya acordadas por fuera del portal, con sus fechas (ver D14).

## 3. Cálculo

La antigüedad se mide **al 31/12 del año**, contando ese día:

| Antigüedad al 31/12 | Días corridos | Ejemplo para 2026 |
|---|---|---|
| Menos de 6 meses | 1 cada 20 trabajados | ingresó el 02/07/2026 o después |
| De 6 meses a menos de 5 años | 14 | del 02/01/2022 al 01/07/2026 |
| De 5 a menos de 10 años | 21 | del 02/01/2017 al 01/01/2022 |
| De 10 a menos de 20 años | 28 | del 02/01/2007 al 01/01/2017 |
| 20 años o más | 35 | 01/01/2007 o antes |

**Convenio 108/75 (Sanidad).** A quien está marcado se le suman los domingos: 1 por cada 7 días completos de la escala. Así, 14 pasan a 16,
21 a 24, 28 a 32 y 35 a 40. Con menos de 7 días no se suma nada. Se muestra ya sumado en "Te corresponden", y abajo se explica de dónde sale.

**Días trabajados (menos de 6 meses).** El portal cuenta desde el ingreso hasta el 31/12 los días laborables del horario de la
persona; donde no hay horario cargado, de lunes a viernes. No depende de cuándo empezó a usar el portal. Saca feriados, días libres e
inasistencias marcadas **"No justificada"**; las justificadas, como una enfermedad, cuentan como trabajadas. Las faltas anteriores al portal no las
conoce: para eso está la carga a mano. Antes de fin de año, los días que faltan se cuentan como
previstos. Se redondea para abajo (39 días = 1). Un administrador puede **escribir la cantidad a mano**; esa manda y se puede volver al cálculo.

**Saldo disponible** = corresponden + ajustes − aprobados. Para pedir también se restan los pendientes, así dos pedidos juntos no se pasan.

**A qué año se cargan.** Los días de un año se usan en vacaciones que **empiecen** entre el 1/10 de ese año y el 30/9 del siguiente. Lo que
sobra no pasa solo: un administrador lo suma al año nuevo como ajuste.

## 4. Decisiones

| # | Tema | Decisión |
|---|---|---|
| D1 | Quién resuelve | **Decidido (22/12):** todos los administradores activos. Nadie resuelve ni ajusta lo propio. Sin rol de supervisor. |
| D2 | Días de años anteriores | **Decidido (22/12):** los suma un administrador, con motivo. |
| D3 | Desde cuándo | **Decidido (22/12):** desde el 1/10 de cada año. Fuera de octubre a abril se puede pedir y decide el administrador. |
| D4 | Días trabajados | **Decidido (22/12):** los calcula el portal y el administrador los puede cargar a mano. |
| D5 | Qué cuenta | Días corridos, con los dos extremos, fines de semana y feriados. |
| D6 | Estados | `pendiente` → `aprobada`, `rechazada` o `cancelada`. Una aprobada solo la cancela un administrador, con motivo, y los días vuelven. |
| D7 | Fechas | El empleado pide desde hoy y hasta un año adelante. Dos pedidos activos de la misma persona no se superponen. |
| D8 | Lo ya tomado antes de esto | Con fechas, por D14. Si no se saben, como ajuste negativo: "Tomó 7 días en octubre". |
| D9 | Sin fecha de ingreso | No ve un número inventado: se le explica que falta la fecha. **Cambiado (29/12):** puede pedir igual y decide un administrador (antes no podía). |
| D10 | Tramos de menos de 7 días | Se avisa a los dos y no se bloquea: la ley permite acordar tramos, de 7 días o más. |
| D11 | Presencia | Un día de vacaciones aprobadas se muestra "Vacaciones" y no "Ausente". Se superpone al leer, como Inasistencias. |
| D12 | Avisos | Campana y celular, sin nombres ni fechas: "Hay un pedido de vacaciones" / "Se actualizó tu pedido de vacaciones". |
| D13 | Quién ve qué | Cada uno, lo suyo; los administradores, todo. Los externos, nada. |
| D14 | Cargar por otro | **Propuesta:** un administrador carga las vacaciones ya acordadas de otra persona, con fechas desde el 1/10 del año en curso. Quedan aprobadas, controlan el saldo y se ven en Presencia. Sirve para el verano ya organizado. |
| D15 | Vacaciones e inasistencia el mismo día | No se bloquea (alguien se puede enfermar en vacaciones). En Presencia se ve "Vacaciones"; al aprobar, el administrador ve el cruce y ajusta si hace falta. |
| D16 | Años justos | **Decidido (28/12):** quien cumple 5, 10 o 20 años justos al 31/12 ya pasa al tramo siguiente. Es más favorable que la ley, que pide "más de". |
| D17 | Convenio 108/75 | **Decidido (28/12):** se marca persona por persona en su ficha, con la fecha de ingreso ya cargada. Nadie arranca marcado. La marca vale para todos los años y cada cambio queda en el historial. Se suman solo los domingos; los feriados, si corresponden, con un ajuste. |
| D18 | Conceder sin fecha de ingreso | **Decidido (29/12):** un administrador puede aprobar el pedido o cargarlo por otro. Como no hay saldo, el portal no pone tope de días: sí controla fechas, superposición y permisos. Siempre avisa que falta cargar la fecha: al pedir, al decidir, al cargar por otro (antes y después) y en Personas. Cuando se carga la fecha, lo concedido se descuenta solo; si se pasa, queda en rojo y no se anula. Desde ese momento lo pendiente vuelve a controlar el saldo. |

## 5. Base de datos

Migración `20261228120000_vacaciones.sql`. Solo agrega. RLS en todo, lectura para el dueño y los administradores, escritura solo por RPC:
- Lo del 28/12 va en otra migración, `20261231120000_vacaciones_convenio.sql`, porque la primera ya está aplicada en `portal-pruebas`.
- Lo del 29/12 (sin fecha de ingreso), en `20270102120000_vacaciones_sin_ingreso.sql`: solo cambia el control del saldo.
- `vacaciones_legajos`: persona, fecha de ingreso y si está en el convenio 108/75. Aparte de `perfiles`, para no tocar sus permisos.
- `vacaciones_periodos`: persona, año y días trabajados cargados a mano.
- `vacaciones_ajustes`: persona, año, días (+/−), motivo, autor. No se edita ni se borra: se compensa con otro.
- `vacaciones_pedidos`: persona, año, desde, hasta, días, observaciones, estado y quién resolvió, cuándo y por qué.
- `vacaciones_eventos`: historial inmutable de pedidos y también de cambios de fecha de ingreso, de días trabajados y del convenio.

El saldo se calcula en la base, en una sola función, y nunca se guarda. Pedir, aprobar y ajustar toman un candado por persona y
**vuelven a controlar el saldo**: dos pestañas o dos administradores a la vez no pueden pasarse.

Si un cambio de fecha, un ajuste o una ausencia deja el saldo en negativo, lo aprobado no se toca: se muestra en rojo para que lo mire un administrador.

## 6. Criterios de aceptación

- [ ] La tabla del punto 3 se cumple en cada borde: un día antes, el justo y uno después.
- [ ] Un pedido que empieza el 30/9 se carga al año anterior y uno del 1/10, al nuevo. Quien ingresa después del 31/12 tiene 0 días de ese año.
- [ ] Con 14 días y 10 aprobados, pedir 5 da error y pedir 4 anda. Con 4 pendientes, pedir 1 más da error.
- [ ] Al aprobar, el saldo baja en la pantalla del empleado sin recargar. Al rechazar o cancelar, no queda descontado.
- [ ] Dos aprobaciones simultáneas que juntas se pasan del saldo: entra una sola.
- [ ] Un empleado no ve ni toca lo ajeno, tampoco pidiéndoselo directo a la base. Un administrador no resuelve lo propio.
- [ ] Días trabajados a mano pisan el cálculo y se puede volver atrás. Todo cambio queda con autor y fecha.
- [ ] Presencia muestra "Vacaciones" solo en las aprobadas.
- [ ] Sin fecha de ingreso se puede pedir, aprobar y cargar por otro, siempre con el aviso de que falta. Al cargarla, lo aprobado se descuenta del saldo.
- [ ] Anda en computadora y a 375 px. Todas las pruebas que ya existen siguen en verde.

## 7. Fuera de esta versión

- Rol de supervisor, calendario del equipo y carga masiva de fechas de ingreso.
- Plata: recibos, adelanto o liquidación de vacaciones.
- Quien trabajó menos de la mitad del año por una licencia larga (art. 151): se corrige con un ajuste.
- Otros convenios con más días que la ley, los feriados del 108/75 y vacaciones interrumpidas por enfermedad: también con ajuste.

## 8. Confirmado con quien liquida sueldos (28/12/2026)

1. El redondeo para abajo en "1 cada 20": está bien.
2. Los bordes: quien ingresó el 01/07/2026 tiene 14 días; el 31/12/2021 y el 01/01/2022, 21. Con el mismo criterio se movieron los cortes de 10 y 20 años.
3. El convenio 108/75 suma los domingos.

**Para preguntar:** el artículo 26 del convenio, según dos copias que hay en internet (rama institutos sin internación), suma también los feriados
nacionales y optativos que caen dentro de las vacaciones. El usuario decidió arrancar solo con los domingos.

La escala coincide con el art. 150 de la LCT, salvo los años justos (D16). La reforma de este año (Ley 27.802) cambió los tramos y el aviso previo, no la cantidad de días;
esto último sale de notas periodísticas, no del texto oficial.
