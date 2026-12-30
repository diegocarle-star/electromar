# Capacitación de Botmaker para asesores: contenido y publicación

Pedido de Baltazar (16/12/2026). Apartado nuevo **Capacitaciones de Botmaker** con un video propio,
preguntas de repaso y el enlace al curso oficial de Botmaker.

## Contenido

El video es `capacitacion-asesores-botmaker.mp4` (6 min 33 s, con locución; proyecto Remotion fuera
del repo). Usa capturas reales de Botmaker con los nombres y la foto tapados (revisado el 16/12).

- **Apartado:** Capacitaciones de Botmaker · **Orden:** 10
- **Título:** Asesores en Botmaker: cómo atender los chats
- **Descripción:**

  > Los 12 pasos para atender en Botmaker: ponerte Online, revisar los pendientes del día, leer qué
  > hizo la persona con el bot, responder, transferir, posponer, cerrar cada chat y terminar el
  > turno. Dura 6 minutos y medio. Al final hay 6 preguntas de repaso.

### Preguntas (la correcta, con ✔)

1. **¿Con qué estado te llegan chats nuevos?**
   - Online (no disponible)
   - Online, en verde ✔
   - Cualquiera, mientras tengas Botmaker abierto
2. **¿Cómo se cierra un chat cuando la conversación terminó?**
   - Con el cuadrado blanco de arriba, eligiendo cómo terminó ✔
   - Con el botón verde de encendido
   - Cambiando tu estado a Ocupado
3. **El DNI de la persona figura en el padrón. ¿Ya podés darle datos de salud?**
   - Sí, porque el bot ya lo validó
   - Sí, si la persona lo pide por escrito
   - No: primero tenés que confirmar su identidad ✔
4. **Tenés que pasar un chat a otra área. ¿Qué hacés?**
   - Lo transferís a Default Queue para que alguien lo tome
   - Le avisás a la persona, elegís la cola del área y dejás una nota interna con el resumen ✔
   - Lo cerrás y le pedís que escriba de nuevo
5. **Necesitás averiguar algo antes de responder. ¿Qué conviene hacer?**
   - Avisarle cuándo le vas a responder y posponer el chat ✔
   - Dejar el chat abierto sin decir nada
   - Marcarlo como spam para sacarlo de la lista
6. **¿Qué hacés antes de terminar tu turno?**
   - Cerrar el navegador y dejar el estado como está
   - Quedarte Online para que los chats te esperen al otro día
   - Cerrar, transferir o posponer tus chats activos y pasar a Ocupado ✔

## Publicación

Nada de esto se hace sin el OK del usuario. **Migración primero, código después, carga al final.**

1. Aplicar `20261218120000_capacitaciones_botmaker.sql` en `portal-pruebas` y después en producción.
   Control:

   ```sql
   select pg_get_constraintdef(oid) from pg_constraint where conname = 'capacitaciones_serie_valida';
   -- incluye 'ia', 'multisoft' y 'botmaker'
   select descripcion from public.herramientas where slug = 'capacitaciones';  -- nombra a Botmaker
   ```

2. Mergear el PR con **rebase** (push a `main` = deploy) y esperar el deploy "Ready".
3. Subir el video a YouTube como **"No listado"** (no "Privado") y copiar el link de Compartir.
4. En el portal: Capacitaciones > Capacitaciones de Botmaker > **Nueva capacitación**. Cargar lo de
   arriba sin tildar "Publicada", abrirla con "Ver" y comprobar que el video se reproduzca.
   Después tildar "Publicada" y guardar.

No crear capacitaciones de Botmaker antes del paso 2: el portal anterior no conoce ese apartado y
"Administrar capacitaciones" fallaría al mostrarla. Por lo mismo, para volver atrás el código
primero hay que borrar o cambiar de apartado las que se hayan cargado.
