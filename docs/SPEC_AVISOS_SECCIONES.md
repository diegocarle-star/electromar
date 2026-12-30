# Spec: Avisos directos con secciones

Fecha: 28/12/2026. Estado: **diseño aprobado por el usuario el 28/12**; esta spec, pendiente de su OK.
Amplía `docs/SPEC_AVISOS_DIRECTOS.md`, que sigue mandando en todo lo que acá no se nombra.
Plan: `docs/superpowers/plans/2026-12-28-avisos-secciones.md`.

## 1. Problema

Todos los avisos caen en una sola lista. Quien los manda pidió separarlos por tipo, para que quien los recibe
distinga de un vistazo lo que solo hay que saber, lo que está trabado y lo que espera su respuesta.

## 2. Decisiones del usuario (28/12)

| Tema | Decisión |
|---|---|
| Secciones | **Avances**, **Bloqueos y alertas**, **Decisiones requeridas**. |
| Diseño | El de la maqueta: tres tarjetas arriba, lista y lectura en la misma pantalla. |
| Temas | Los cuatro actuales siguen. |
| Avisos ya enviados | Los que pedían una decisión van a Decisiones requeridas; el resto, a Avances. |

## 3. Qué cambia

**Pantalla principal**
- Tres tarjetas con nombre, explicación corta, cuántos esperan algo y cuántos hay en total. Tocar una muestra solo esa sección; tocarla de nuevo, o "Ver todos", muestra todo. En el celular van en una fila, más chicas.
- Debajo, la lista (ícono del tipo, título, tema, fecha, respuestas y estado) y al lado el aviso abierto. Cuando no entran las dos cosas (celular, tableta o ventana angosta: menos de 720 px de contenido, sin contar el menú) se ve primero la lista y el aviso ocupa toda la pantalla, con "Volver a los avisos".
- La búsqueda queda a la vista. Tema, estado y fechas van detrás del botón "Filtros".
- Al abrir un aviso y volver, la sección, los filtros y la página siguen como estaban.

**Aviso nuevo**
- Se abre en un panel al costado (pantalla completa en el celular). Primero se elige el tipo:

| Tipo | Explicación | Botón |
|---|---|---|
| Avance | Para contar cómo viene algo. No pide nada. | Enviar avance |
| Bloqueo o alerta | Para algo trabado o que hay que saber ya. | Enviar alerta |
| Decisión requerida | La otra persona lo aprueba o lo rechaza. | Pedir decisión |

- El tipo reemplaza a la casilla "Necesita tu decisión". Si hay una sección elegida, viene marcada.
- Cerrar el panel con algo escrito pide confirmación: lo escrito no se guarda en ningún lado.

**Aviso abierto**
- Arriba, el tipo y el estado. Un recuadro muestra lo que toca hacer: "Visto", o "Aprobar" y "Rechazar". La conversación va en globos.

## 4. Qué no cambia

La maqueta no mostraba todo. Esto sigue igual:
- Anular con motivo, el estado Anulado, el historial, los archivos (5 por aviso, 1 por respuesta), las páginas de a 20 y elegir a quién va cuando hay más de una persona.
- Quién ve cada aviso, y que nada se edita ni se borra. **El tipo tampoco se cambia después de enviar.**
- "Sin ver" manda: una decisión que no se abrió dice "Sin ver", no "Espera decisión".
- La campana, la notificación genérica del celular y las direcciones `/avisos-directos/<número>`.

## 5. Reglas finas

1. **El rol es de cada aviso, no de la persona.** Alguien que manda y también recibe ve bien las dos cosas.
2. **La lista tiene tres grupos**, en este orden: *Por atender* (lo mismo que cuenta la campana: algo sin ver, por decidir o con una novedad sin leer), *En espera* (decisiones que mandé y todavía no me contestaron, sin novedad) y *Anteriores*. Los grupos vacíos no aparecen.
3. **Lo que dice cada tarjeta**, el primero que valga: "n por decidir" (decisiones que recibí sin resolver), "n por atender", "n en espera", "Al día".
4. Un anulado nunca está en espera. Los números de las tarjetas no cambian con la búsqueda ni los filtros.
5. **En la computadora no se abre ningún aviso solo:** el panel dice "Elegí un aviso". Abrirlo sin que nadie lo pida apagaría una novedad que no se leyó.
6. El título, la sección, los filtros y la búsqueda no van a la dirección, a los registros ni al navegador. El tipo tampoco va en la notificación.
7. Color ámbar nuevo para Bloqueos y alertas: texto `#8a4b00`, fondo `#fdf1de`, borde `#efd6a8`. Cada tipo lleva además ícono y nombre: el color nunca es la única señal.

## 6. Notas técnicas

- **Una migración:** `20261231130000_secciones_de_avisos.sql`. Agrega la columna `tipo` (`avance`, `alerta`, `decision`), completa los avisos existentes y recién después la vuelve obligatoria e inmutable. `pide_decision` queda, atada por un control: es verdadera solo si el tipo es `decision`.
- El nombre no lleva `avisos_directos` a propósito: las pruebas de permisos aplican migraciones por texto del nombre, y así la sección vieja se sigue probando sobre la base vieja.
- `crear_aviso_directo` y `listar_avisos_directos` se reemplazan por versiones con `p_tipo` opcional al final. El código publicado llama por nombre, sin `p_tipo`, y sigue andando. Sin tipo, sale de `pide_decision`.
- RPC nueva `resumen_avisos_directos()`: por tipo, total, por atender, por decidir y en espera.
- No se tocan `public/sw.js`, `contar_avisos_directos`, el timbre, las políticas ni el bucket. No choca con las migraciones de Vacaciones ni de Hospitales.
- **Ninguna prueba existente se modifica.** Las nuevas van en `pruebas/avisos-directos/secciones.prueba.ts` y al final de `pruebas/permisos/probar.mjs`.

## 7. Fuera de alcance

Cambiar el tipo de un aviso enviado, tipos propios, una notificación distinta para las alertas, recordatorios y exportar.

## 8. Criterios de aceptación

- Dados avisos anteriores, después de la migración los que pedían decisión están en Decisiones requeridas y el resto en Avances; ninguna fecha ni estado cambió.
- Dada la migración puesta y el código anterior, crear, listar, decidir y responder funcionan igual que hoy.
- Dado un avance o una alerta, nadie lo puede aprobar ni rechazar, tampoco pidiéndoselo directo a la base.
- Dado que se elige una sección con más de 20 avisos, las páginas y el total son los de esa sección.
- Dado un tercero, aunque sea administrador, no ve avisos ni números de las tarjetas ajenos.
- Dado un aviso abierto desde una notificación, se ve con la lista al lado en la computadora y a pantalla completa en el celular.
- A 375, 900 y 1366 px no hay desborde, todo lo que se toca mide 44 px o más y se puede usar con el teclado.

## 9. Etapas, cada una con OK

Esta spec → código y pruebas en local → `portal-pruebas` → producción (primero la migración, después el código, fuera del horario de trabajo).
La guía y el video de Avisos directos quedan viejos y hay que rehacerlos.
