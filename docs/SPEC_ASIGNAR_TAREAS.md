# Spec: que un usuario pueda asignar tareas a las personas que elija un administrador

Fecha: 17/12/2026. Rama `feat/asignar-tareas`. Estado: para aprobar.

## Problema

Hoy solo un administrador crea tareas. Para que alguien reparta trabajo a su gente hay que hacerlo
administrador, y eso le da también usuarios, consultas, presencia y las tareas de todos.

## Objetivo

Un administrador le da a un usuario el permiso **"Puede asignar tareas"** y elige, persona por persona, a
quiénes. Ese usuario crea tareas solo para ellas y sigue solo las que creó.

## Decisiones del usuario (17/12)

| Tema | Decisión |
|---|---|
| A quiénes | Lista de **personas**, una por una (ni áreas ni "todos menos"). |
| Qué maneja | **Seguirlas y chatear**: ve estado e historial de las que creó y usa el chat. Plazo, empresa y anular siguen siendo del administrador. |
| Vencidas | Igual que hoy: habilita quien tiene "Puede habilitar tareas vencidas". |

## Decisiones propuestas (se aprueban con esta spec)

1. **Si se le saca el permiso**, deja de ver las tareas que había asignado. Las tareas siguen y las ven los
   administradores. Si se lo vuelven a dar, las vuelve a ver.
2. **Si se saca a una persona de la lista**, no le puede asignar más, pero sigue viendo lo que ya le asignó.
3. **Nadie está en su propia lista**: el permiso es para asignar a otros.
4. **Un administrador sigue pudiendo asignar a todos**: la lista no lo limita.
5. **Una persona nueva no entra sola en ninguna lista**: hay que marcarla.
6. **El permiso no se lo da nadie a sí mismo** y cada alta o baja queda en `permiso_eventos`, como los demás.

## Qué ve cada uno

- **Administrador, en Usuarios (alta y ficha):** casilla "Puede asignar tareas". Al marcarla aparece
  "¿A quiénes les puede asignar?" con las personas activas, "Marcar todas" y "Desmarcar todas". Hay que
  elegir al menos una. En la ficha propia está deshabilitada. Una inactiva ya marcada se muestra con
  "(inactiva)" y no se pierde al guardar. En la tabla: "Asigna tareas a N personas".
- **Usuario con el permiso:** en el menú, grupo "Lo mío", **"Tareas que asigné"**: la lista, "Nueva tarea"
  (el formulario de hoy, solo con sus personas activas) y el detalle con historial y chat, sin botones para
  cambiar la tarea. El menú y la campana avisan los mensajes nuevos. El buscador lo lleva ahí.
- **Persona asignada:** todo igual que hoy (aviso, push, "La creó …"). Chatea con quien se la asignó y con
  los administradores.
- **Administrador, en Tareas:** ve también las que crearon otros, como cualquiera.

## Requisitos de la base (la autoridad)

- `perfiles.asigna_tareas` y tabla `tarea_asignables (asignador_id, persona_id)` con RLS. La leen el propio
  asignador activo y los administradores. Se escribe solo por RPC de administrador, todo o nada.
- `crear_tareas` (misma firma): administrador, como hoy; con el permiso, solo si **todas** las personas están
  en su lista y activas (`asignado_no_permitido`, no se crea ninguna); sin permiso, `no_autorizado`.
- Leer una tarea, su historial, su chat y sus adjuntos, escribir y marcar leído: además de hoy, quien la creó
  **mientras tenga el permiso y esté activo**. Lo de otros: `tarea_no_encontrada` o cero filas.
- El "visto" de quien asignó va en una columna propia: si compartiera la del administrador, que uno abra
  el chat le apagaría el aviso al otro. Para la persona asignada, "Visto" aparece si lo abrió cualquiera de los dos.
- Los nombres salen de una RPC que devuelve solo las personas de su lista y las de tareas que creó: no se
  abre la lectura de `perfiles`.
- El push de tarea nueva usa una RPC propia, solo para quien creó esa tarea y en los 10 minutos siguientes.
  `suscripciones_de` sigue siendo solo de administradores.
- El timbre de Realtime de un mensaje llega también a quien asignó la tarea, con `{tipo, id}`.

## Fuera de alcance

Áreas completas, reasignar, editar el título, registro por persona para quien asigna, y avisos en la campana
de "vencida" o "completada tarde" para quien asigna (lo ve en su lista).

## Criterios de aceptación

- Dado un usuario sin el permiso, cuando entra a `/tareas/asignadas` o llama a la RPC, no puede.
- Dado uno con permiso sobre Ana, cuando manda Ana y Beto juntos, no se crea ninguna tarea.
- Dado el mismo usuario, no ve ninguna tarea ajena, ni de Ana, si la creó otro.
- Dado que Ana le escribe y un administrador abre el chat, el aviso de quien asignó sigue prendido.
- Dado que se le saca el permiso con la pantalla abierta, la siguiente acción falla sin crear nada.
- Con la migración puesta y el código anterior, el portal funciona igual que hoy.
