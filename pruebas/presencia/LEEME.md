# Pruebas de presencia

Prueban, sin base de datos ni internet, las funciones puras de `src/lib/presencia/`
(especificación `docs/SPEC_PRESENCIA.md`, plan `docs/PLAN_PRESENCIA.md`, Task 3):

- **fechas**: `hoyEnZona`, `minutosDesdeMedianoche`, zona `America/Argentina/Buenos_Aires`
  (IANA, nunca offset fijo); "hoy" y hora local en Argentina cerca de la medianoche UTC;
- **cortes**: `cortarPorDia` (parte en cada medianoche de Argentina; las sesiones abiertas
  se cortan hasta `ahora`; la sesión 23:30–00:30 se reparte 30 + 30 min); `fusionarSolapados`
  (dos sesiones solapadas del mismo día no duplican minutos; `minutosSolapados`… está en
  almuerzo); sesiones que no pisan nada no se pisan;
- **almuerzo**: `minutosSolapados`, `esperadoMinutos`, `realesMinutos`. Con almuerzo
  12:00–12:30 descontable, una sesión 8:00–13:00 descuenta 30; 8:00–12:10 descuenta 10;
  sin `descontar_almuerzo` no se descuenta; se descuenta **solo el solapamiento real**
  (no 30 min fijos); los minutos esperados restan la franja si se descuenta;
- **horario-fecha**: `resolverHorarioFecha`. Precedencia **feriado global > excepción
  `libre`/`feriado` > excepción `trabaja` > asignación vigente ese día**; `valid_from`
  inclusivo; `valid_to` **exclusivo**: `valid_from` el 15/12 → el 15 aplica; `valid_to`
  el 15/12 → el 15 ya no aplica, el 14 sí; día ISO 1–7; días sin horario → `null`;
  la excepción `trabaja` pisa al horario fijo con su entrada/salida; el feriado global
  pisa todo (también una excepción `trabaja`); la excepción `libre` ese día → `libre`;
- **cumplimiento**: `cumplimientoPct` = `round(100 * reales / esperados)` **topeado en
  100**; `cumplimientoPct(600, 480) = 100`; `(480, 480) = 100`; `(300, 480) = 63`;
  `esperados = 0` → `null`. `estadoDelDia` con prioridad
  `feriado > libre > sin_horario > ausente > llegada_tarde > salida_anticipada >
  incompleto > a_tiempo`; **`incompleto`**: entró y salió dentro de tolerancia pero
  `minutos_total < minutos_esperados`. `esTarde(primera_vista, entrada, tolerancia)`;
  `salidaAnticipada(ultima_vista, salida, tolerancia)`. Las tolerancias no reducen los
  minutos esperados: solo clasifican la llegada/salida;
- **estados**: `estadoVivo`. **Conectado** (latido ≤120 s y visible hace <10 min);
  **Inactivo** (latido ≤120 s pero visible hace ≥10 min); **Desconectado** (latido
  >120 s o sesión cerrada); **Fuera de horario** (conectado pero fuera de la ventana
  con tolerancias); **Sin horario** (nunca ausente); **Ausente hoy** (en horario, sin
  sesión que solape la ventana, no feriado/libre; sin horario nunca ausente). Horario
  14–22 a las 9:00 sin sesión → **no** ausente. Latido hace 121 s → desconectado.
  Minimizado hace 11 min con latido fresco → conectado;
- **textos**: nombres visibles en voseo (`NOMBRE_ESTADO_DIA`, `NOMBRE_ESTADO_VIVO`,
  `TEXTOS`).

Todas las funciones son puras: el reloj se pasa (`ahora`, `hoy`, `primeraVista`…);
nunca `Date.now()` ni `new Date()` sin argumento. **Todos los datos son inventados.**

Cómo correrlas:

```sh
node pruebas/presencia/prueba.ts
```

(El runner registra un resolutor de módulos para correr TypeScript sin dependencias
nuevas; con Node 24+. Con un Node más viejo, `npx tsx prueba.ts`.)

Incluye la superposición de avisos de inasistencia al leer (Task 4 de Inasistencias): `superponerFilas`
no toca lo de origen; `estadoDeCelda` (calendario semanal con aviso y sin fila); textos y tonos de los
estados con aviso; agregados y resumen (justificada y avisada salen del promedio y de las ausencias, no
justificada cuenta como ausencia, también si es hoy); filtros "ausentes hoy" y "tarde hoy"; lista en vivo
(aviso en lugar de "Ausente" o marca si está conectada, conteos y filtro de ausentes) y alertas A1/A2.

Resultado esperado: `491 pruebas OK, 0 fallas`.

## Recarga con el portal minimizado

```sh
node pruebas/presencia/prueba-recarga-minimizada.ts
```

Si el portal se recarga solo estando minimizado (por ejemplo, al publicarse una versión nueva), el
navegador no entrega la ubicación hasta que se lo vuelve a ver. Con el permiso concedido se retoma con
la última ubicación verificada en esa pestaña (`src/lib/presencia/ubicacion-reciente.ts`): misma
persona, hasta 12 h, en `sessionStorage`; se borra al salir o al perder el permiso. Al volver a la
vista se pide de nuevo.

Resultado esperado: `12 OK, 0 fallas`.
