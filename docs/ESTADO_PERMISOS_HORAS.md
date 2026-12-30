# Permisos por horas: estado (24/12/2026)

Spec: `docs/SPEC_PERMISOS_HORAS.md`. Plan: `docs/superpowers/plans/2026-12-23-permisos-horas.md`. **Publicado en producción el 24/12/2026** (rama `feat/permisos-horas`).
Migración: `20261229120000_permisos_horas.sql` (aplicada en `portal-pruebas` el 23/12 y en producción el 24/12).

## Qué hay

- **Empleado** (`/mi-jornada/inasistencias`): pide permiso para un día y un horario, con motivo y comprobante opcional. Ve el estado, sube el comprobante después y cancela: el pendiente siempre, el aprobado hasta la hora en que empieza.
- **Administradores** (`/admin/inasistencias`): aprueban, rechazan (con motivo), cambian la decisión, piden el comprobante, cancelan y cargan por otra persona. Nadie resuelve el propio. El registro por mes suma las horas aprobadas.
- **Presencia:** las horas aprobadas no se exigen. Se ajusta al leer; `presencia_diaria` guarda siempre el dato crudo. En vivo dice "De permiso hasta las…" y no saltan alertas mientras dura.
- **Avisos:** campana, contador del menú y push, sin nombre, motivo ni horario.

## Decisiones tomadas al construir

- Con una falta y un permiso el mismo día manda la falta: ese día queda como si el permiso no existiera.
- Si el permiso llega hasta el almuerzo descontado, la entrada (o la salida) y los plazos de las alertas saltan al otro lado del almuerzo.
- Permisos que cubren toda la jornada (dos contiguos, o un cambio de horario posterior): si no trabajó, el día sale del promedio; si trabajó algo, figura a tiempo.
- El registro suma las horas pedidas, sin descontar el almuerzo.
- Volver a aprobar un permiso rechazado controla otra vez que no se pise con otro.
- Un archivo ya registrado en una falta no se puede usar en un permiso, ni al revés.

## Pendiente o sin probar

- Push real con el portal cerrado y dos pedidos simultáneos de la misma persona.
- Si después de aprobar cambia el horario, la lista en vivo puede decir "De permiso hasta…" fuera de la jornada nueva. Los reportes sí usan solo la parte que cae adentro.
- El calendario semanal de reportes y los casilleros de 7 días no muestran la marca del permiso: está en las tablas.
- De antes de este cambio: Mi jornada en el celular y Reportes en pantallas de 1366 px desbordan a lo ancho.

## Publicación

Con OK del usuario: 1) migración en `portal-pruebas` (23/12); 2) migración en producción (24/12); 3) código, por rebase (24/12).
Comparte archivos de Presencia, Mi jornada, campana y menú con Vacaciones y avisos directos (sin publicar): la segunda rama en salir se pasa sobre `main` y repite las pruebas.

## Para volver atrás

Revertir el código alcanza: la migración solo agrega tablas y funciones, y las dos funciones que reemplaza siguen valiendo con el código anterior.
