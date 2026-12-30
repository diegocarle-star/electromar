# Avisos directos: estado (28/12/2026)

Spec: `docs/SPEC_AVISOS_DIRECTOS.md`. Plan: `docs/superpowers/plans/2026-12-22-avisos-directos.md`. Se publica solo, sin Vacaciones, desde la rama `feat/avisos-directos-solo`.
Migración: `20261227120000_avisos_directos.sql` (aplicada en `portal-pruebas` el 24/12; en producción, antes del merge).

## Qué hay

- **Secciones** (publicadas el 29/12; ver abajo): cada aviso es un avance, un bloqueo o alerta, o una decisión requerida.
- **Quien manda:** crea avisos con tipo, tema, título, detalle y hasta 5 archivos. Puede anular, con motivo, mientras no haya decisión.
- **Quien recibe:** los ve en la campana y en "Lo mío", confirma "Visto", responde (texto, foto o PDF) y aprueba o rechaza (con motivo).
- **Histórico** (`/avisos-directos`): lo por atender arriba, filtros por tema, estado y fechas, búsqueda en título, detalle y respuestas, de a 20.
- Los ven solo las dos partes. Los demás administradores, no.

## Decisiones tomadas al construir

- El acceso sale de `avisos_directos_pares`, no del rol. Sacar el par corta los avisos nuevos; los viejos se siguen viendo.
- Una respuesta nueva se da por leída solo si la pestaña está a la vista.
- Lo que se está escribiendo no se guarda en el navegador (son datos de salud). Se conserva en la pantalla si falla el envío o vence la sesión.
- Si se pierde la respuesta del servidor, la pantalla pide revisar antes de reintentar: no hay clave que evite el duplicado de un aviso sin archivos. El que sobre se anula.
- La notificación del celular dice solo "Tenés una novedad en Avisos directos". "Visto" no manda notificación.

## Verificado

- Permisos en PGlite, reglas y acciones con dobles, `tsc`, lint y build.
- Navegador (`next build` + `next start` contra un Supabase local descartable, datos inventados, 1366 y 375 px), con quien manda, quien recibe, otro admin y un empleado: crear, Visto, responder con foto, rechazar, dos pestañas decidiendo a la vez, anular, falla de subida, respuesta perdida, sesión vencida, buscar, filtrar, paginar y 404 de los ajenos (también pidiéndole directo a la base y al almacenamiento).

## Pendiente o sin probar

- Notificación en un celular real con el portal cerrado.
- Si la base se cae mientras alguien escribe, puede perderse ese texto (el portal no tiene `error.tsx`).
- **Arreglado el 29/12, sin publicar (rama `fix/refresco-sesion-vencida`):** con la sesión vencida, o sin red en un chat abierto, el refresco automático ya no borra lo que se está escribiendo. No refresca y, si venció la sesión, muestra un cartel para entrar en otra pestaña (con el panel de aviso nuevo abierto queda detrás: ahí avisa el propio panel al enviar). Vale para cualquier formulario del portal. Pruebas: `pruebas/sesion`.
- Archivos subidos que nunca se enviaron quedan en el bucket: no hay limpieza automática (como en Inasistencias).
- La ruta de archivos y la subida son casi iguales a las de Inasistencias: se pueden unificar en otra tarea.

## Probado en `portal-pruebas` (24/12/2026)

Migración `20261227120000` aplicada y anotada: 24 funciones iguales al archivo, 5 tablas con RLS, bucket privado, nada para anónimos. Recorrido en el navegador con personas inventadas, junto con Vacaciones y sobre el `main` del 24/12: 113 comprobaciones, 0 fallas.

## Probado solo, para publicar (28/12/2026)

Sobre el `main` del 24/12 y sin Vacaciones, en una base descartable con las migraciones de esta rama: 114 comprobaciones en el navegador, 0 fallas. Permisos 3749, avisos directos 315, las demás suites de `pruebas/`, `tsc`, lint y build, bien.

## Secciones: publicadas el 29/12/2026

Spec: `docs/SPEC_AVISOS_SECCIONES.md`. Plan: `docs/superpowers/plans/2026-12-28-avisos-secciones.md`. Rama `feat/avisos-directos-secciones`. Migración: `20261231130000_secciones_de_avisos.sql`.

- **Pantalla:** tres tarjetas que filtran, la lista y, al lado, el aviso abierto. Todo vive en `src/app/(portal)/avisos-directos/layout.tsx` (`Bandeja`): al abrir un aviso y volver siguen la sección, los filtros y la página. El aviso nuevo es un panel; `/avisos-directos/nuevo` lleva a la lista.
- **Privacidad:** la sección y los filtros no van en la dirección ni en el navegador. Una respuesta a medio escribir se conserva al pasar a otro aviso, solo en la memoria de la pantalla.
- **Avisos ya enviados:** los que pedían decisión pasan a Decisiones requeridas; el resto, a Avances.
- **Verificado:** permisos 3800 (con Aranceles, `main` `98bf40c`), avisos directos 315 y 43, las demás suites, `tsc`, lint y build. Navegador contra un Supabase local descartable con personas inventadas (1366, 1100, 900, 375 y 320 px): 143 comprobaciones, 0 fallas. El código publicado (`4e9705b`) también anda con la migración ya aplicada: 8 comprobaciones, 0 fallas.
- **En `portal-pruebas` (29/12):** migración aplicada y anotada; las 5 funciones quedan iguales al archivo, nada para anónimos, RLS puesta. Los 34 avisos del 24/12 se repartieron bien (30 Avances, 4 Decisiones). Navegador con personas inventadas: 150 comprobaciones bien; el registro del servidor se miró aparte y no guarda nada de los avisos. El SQL Editor refrescó el esquema solo. Quedan las seis personas inventadas desactivadas y con la clave cambiada, 99 avisos inventados (eran 34) y 4 pares (era 1: se sumaron bruno a carla, y otro.admin con empleado en los dos sentidos). No se repitió ahí: el código publicado con la migración nueva, la comparación de todo el esquema ni el recorrido de sesión vencida (los tres, solo en local).
- **Arreglado el 29/12, después de probar en `portal-pruebas`:** en el panel de aviso nuevo, con la rueda del mouse se iban de la pantalla el título y la cruz (los campos de archivo ocultos quedaban fuera de la zona que se desplaza). Con prueba en `secciones.prueba.ts` y medido en 1280, 1366 y 390 px. Se repitieron en una base local descartable los recorridos de compu, celular, ajenos y casos raros: 142 comprobaciones, 0 fallas.
- **Sin explicar:** mientras una persona inventada iniciaba sesión, el servidor local de prueba (Windows, `next start`) se cerró una vez con código `0xC0000409`, sin mensaje. No se encontró la causa. El 24/12 se había cerrado dos veces con Vacaciones, antes de este cambio. Al levantarlo de nuevo, el mismo ingreso anduvo.
- **Publicado el 29/12 (PR 42), con estos pasos:** migración en producción **antes** que el código; PR y merge por rebase; rehacer la guía y el video. Cambia la firma de dos funciones: anotar también el refresco del esquema (`notify pgrst, 'reload schema'`) si el SQL Editor no lo hace solo.
- **Volver atrás:** revertir el código alcanza: el anterior funciona con la migración puesta.

## Publicar (cada paso con su OK)

1. Aplicar la migración en pruebas y probar. **Hecho el 24/12.**
2. Aplicarla en producción **antes** que el código. Solo agrega.
3. PR y merge a `main` por rebase.
4. Cargar el par en `avisos_directos_pares` (quién manda y quién recibe).
5. Quien recibe activa las notificaciones en su celular.

`public/sw.js` pasa a caché `v8`. Vacaciones (PR 40) también lo toca: al pasarla sobre `main` tiene que subir a `v9`.

## Para volver atrás

Sacar el par (nadie crea avisos nuevos) o revertir el código: la migración solo agrega y el código anterior ignora las tablas nuevas.
