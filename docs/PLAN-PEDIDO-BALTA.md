# Plan: 4 mejoras del portal (vencimientos, comunicados, buscador, adjuntos)

**Estado (28/11/2026): F1 a F4 hechas y probadas en portal-pruebas, sin publicar.** Por pedido de
Agustín va todo en una sola rama, `pedido-balta`, que sale de `vencidas-avisos-cumple` (un commit
por fase). Cambios respecto de este plan, evidencia y lo que falta: `docs/ESTADO_PEDIDO_BALTA.md`.
Publicación: `docs/PUBLICAR_PEDIDO_BALTA.md`.

## Contexto
Después de la charla, Baltazar eligió cuatro mejoras del portal (`grupobssistemas/portal-usuarios`):
1. Ver los vencimientos en el inicio.
2. Confirmación de lectura de los comunicados importantes.
3. Un buscador general.
4. Adjuntos en los chats de tareas y consultas.

La exploración (sobre `origin/main`) mostró que la #2 ya existe en parte: `pide_confirmacion`, `comunicado_lecturas`, el botón "Leí este comunicado" y el detalle "leyeron/faltan" en `admin/novedades/comunicados/[id]`.

Decisiones del usuario:
- **Adjuntos:** fotos (JPG, PNG o WebP) y PDF de hasta 4 MB. Solo los ve quien ya ve ese chat.
- **Vencimientos:** "Tenés N tareas que vencen hoy" según el día calendario de Argentina, más "N vencidas" aparte.
- **Comunicados:**
  - los que piden confirmación no desaparecen del inicio hasta que la persona confirma;
  - vista general de faltantes para los admins;
  - marca "Importante".
- **Buscador:** también busca dentro de los mensajes de los chats.

## Forma de trabajo (igual que la mensajería)
- **Una fase = una rama y un PR.** Worktree hermano desde `origin/main`: `C:\dev\portal-usuarios-<tema>`. No se toca `C:\dev\portal-usuarios`, que usa otra sesión.
- **Orden:** F1 → F2 → F3 → F4. Se mergea cada una antes de abrir la siguiente, porque F1 y F2 tocan `recuadro-hoy.tsx` y `novedades.ts`.
- **Subagentes:** un implementador Sonnet por tarea y un único revisor Sonnet (spec más calidad) por fase.
- **Migraciones:**
  - primero en portal-pruebas (`cpdzdonxgoqxcuabdezy`);
  - después en producción (`dsykufdkblyhpmjgumxc`), con OK explícito;
  - siempre con el SQL Editor en Google Chrome (no Brave), en `begin…commit` y registradas en `supabase_migrations.schema_migrations`;
  - van antes del merge.
- **Merge:** con `gh pr merge N --rebase`, solo con OK. Después se verifica el deploy de Vercel.
- **Reglas fijas:**
  - migraciones aditivas, `security definer` solo si hace falta y siempre con `set search_path=''`;
  - helpers en el esquema `private`;
  - los errores salen como códigos cortos y se traducen en TS;
  - los textos van en el `textos.ts` de cada módulo, en voseo;
  - no se suman dependencias nuevas.
- **Traspaso:** al cerrar cada fase se actualizan `C:\dev\HANDOFF.md` y los `ESTADO_*.md`, sin secretos.

---

## F1 · Vencimientos en el inicio — rama `feat/vencimientos-inicio`, sin migración
- **Función pura `clasificarVencimientos(tareas, ahora)` en `src/lib/tareas/tiempo.ts`.** Devuelve `{ hoy, vencidas }`.
  - "Hoy" = tarea abierta, con `hoyAR(venceEn) === hoyAR(ahora)` y que todavía no venció.
  - "Vencida" = `estaVencida`. Si la hora de hoy ya pasó, cuenta como vencida.
  - Reutiliza `hoyAR` de `src/lib/novedades/fechas.ts`.
- **`avisosDeTareas` en `src/lib/tareas.ts`.** Ya trae las tareas propias abiertas con `vence_en <= ahora+24h`, así que cubre todo "hoy" sin otra consulta.
  - Se suma `hoy` a `AvisosTareas` y `SIN_AVISOS`.
  - Vale para las tareas **propias**; la de admin (`vencidasAdmin`) sigue igual.
- **`src/components/novedades/recuadro-hoy.tsx`.**
  - La línea genérica `TAREAS.resumenTarjeta` ("Tenés tareas para atender") se reemplaza por "Tenés N tareas que vencen hoy · N vencidas", en singular o plural, con enlace a `/tareas`.
  - Las filas por tarea quedan como están. El número de la campana (`cantidadHoy`) no cambia.
- **Textos** en `src/lib/tareas/textos.ts`.
- **Pruebas** en `pruebas/tareas/prueba.ts`:
  - 23:59 AR cuenta como hoy;
  - 00:00 del día siguiente no;
  - vencida hace 1 minuto es vencida y no hoy;
  - completada o anulada no cuenta;
  - 02:00 UTC cae en el día anterior en AR.

## F2 · Comunicados — rama `feat/comunicados-importantes`, migración `<ts>_comunicados_importante.sql`
- **SQL:**
  - `alter table public.comunicados add column importante boolean not null default false`, con grants de insert y update de la columna iguales a los de `pide_confirmacion`;
  - se recrea **completa** `private.controlar_comunicado()` (se copia de `20261117200000_novedades.sql`) para que `importante` tampoco se pueda cambiar una vez publicado.
- **(a) Que no desaparezca.**
  - En `datosHoyDe`/`comunicadosPublicados` (`src/lib/novedades.ts`) se traen los vigentes **o** los `pide_confirmacion` publicados.
  - Se filtra con la función pura nueva `estaEnInicio(c, hoy, leidoEn)` en `src/lib/novedades/fechas.ts`: `estaDestacado || (pideConfirmacion && !leido)`.
  - Los importantes van primero.
- **(b) Vista de faltantes.**
  - Página `src/app/(portal)/admin/novedades/comunicados/pendientes/page.tsx` que lista a cada persona activa con los comunicados que le faltan confirmar, con enlace a cada uno.
  - Función `getPendientesConfirmacion()` en `src/lib/novedades.ts`, que reutiliza la lógica de `getComunicadoAdmin`/`personasActivas`. No necesita RPC nueva.
  - Enlace desde `src/components/novedades/admin.tsx`.
- **(c) "Importante":**
  - casilla en `src/components/novedades/form-comunicado.tsx`, con el mismo patrón que `pideConfirmacion`;
  - `validarComunicado` (`src/lib/novedades/validar.ts`);
  - `COLUMNAS_COMUNICADO`, el tipo `Comunicado` y `aComunicado`;
  - etiqueta roja "Importante" en la lista, el detalle y el recuadro del inicio, respetando DESIGN.md.
- **Pruebas:**
  - `pruebas/novedades/prueba.ts`: `estaEnInicio` (4 combinaciones) y `validarComunicado` con `importante`.
  - `pruebas/permisos/probar.mjs`:
    - `importante` se puede editar en borrador y falla una vez publicado;
    - un empleado no lo puede escribir;
    - un empleado no lee lecturas ajenas;
    - un admin sí ve los pendientes.
- **Docs:** CLAUDE.md (Novedades) y `docs/PLAN_NOVEDADES.md`.

## F3 · Buscador general — rama `feat/buscador`, migración `<ts>_buscar.sql`
- **SQL:** `public.buscar(p_q text, p_limite int default 5)`.
  - Es **`security invoker`**, así que RLS decide qué ve cada uno.
  - Lleva `set search_path=''`, `revoke` a `public` y `anon`, y `grant execute` a `authenticated`.
  - Valida que la búsqueda tenga entre 2 y 80 caracteres; si no, devuelve el código `busqueda_invalida`.
  - Sin extensiones: usa el helper `private.normalizar(text)` = `translate(lower(x),'áéíóúüñ','aeiouun')`, que es immutable.
  - Escapa `\ % _` y usa `like … escape '\'`.
  - Hace un `union all` con un límite por tipo:
    - tareas: título, descripción y `tarea_mensajes.texto`, agrupados por tarea;
    - consultas: `reportes.mensaje` y `reporte_mensajes.texto`;
    - comunicados: título y cuerpo, de los que RLS deja ver;
    - capacitaciones: título y descripción.
  - Devuelve `(tipo, id, titulo, extracto, fecha)`. El extracto es un `substr` alrededor de la coincidencia.
- **Código:**
  - `src/lib/buscar.ts` (server-only, hace el rpc);
  - `src/lib/buscar/formato.ts` (puro): `normalizarConsulta`, `hrefDeResultado` (las rutas reales se verifican con `git ls-tree`) y `resaltar`, que devuelve segmentos para `<mark>` sin `dangerouslySetInnerHTML`;
  - página `src/app/(portal)/buscar/page.tsx` con `exigirUsuarioHabilitado()`, `searchParams.q` y los resultados agrupados por tipo;
  - caja en `src/components/marco/encabezado.tsx` como `<form action="/buscar" method="get">`, también visible cuando aparece la columna del día;
  - la entrada `/buscar` va en `src/lib/marco/secciones.ts` con título, sin estar en el menú.
- **Pruebas:**
  - `pruebas/buscar/prueba.ts` (nuevo): normalizar, href, resaltar y comodines.
  - `probar.mjs`:
    - un empleado no encuentra tareas, mensajes ni consultas ajenas, ni borradores de comunicados o capacitaciones;
    - un admin ve todo;
    - `%` y `_` no devuelven todo;
    - con tilde encuentra lo escrito sin tilde;
    - una búsqueda de 1 carácter da error;
    - `anon` no puede ejecutar la función.
- **Costo:** `like '%x%'` secuencial, aceptable con el volumen actual. Queda documentado en el PLAN.

## F4 · Adjuntos en chats — rama `feat/adjuntos-chat`, migración `<ts>_adjuntos_chat.sql`
- **Bucket `chats`:** privado, con `file_size_limit = 4194304` y `allowed_mime_types` jpeg, png, webp y pdf. Se crea igual que el de `recibos`, en `20261117120000_recibos.sql`.
- **Tabla `public.mensaje_adjuntos`:**
  - columnas `id uuid`, `tipo ('consulta'|'tarea')`, `chat_id`, `mensaje_id`, `ruta unique`, `mime` (check), `bytes` (≤ 4 MB), `nombre` (saneado), `autor_id`, `creado_en`;
  - inmutable, con el mismo trigger que `tarea_mensajes`;
  - RLS de lectura con el helper nuevo `private.puede_ver_chat(tipo, id)`, que reutiliza `es_mi_tarea`, `es_mi_consulta` y `es_admin`.
- **Políticas de `storage.objects` del bucket `chats`:**
  - **insert:** la ruta tiene que cumplir `^chats/(consulta|tarea)/[0-9]+/<uuid>\.(jpg|png|webp|pdf)$` y además `puede_ver_chat`;
  - **select:** solo con `puede_ver_chat`;
  - sin update ni delete.
- **Flujo:**
  1. El navegador valida los magic bytes y el tamaño, y sube con su sesión (patrón de `src/components/recibos/archivo.ts`).
  2. La server action llama a `enviar_mensaje_tarea`/`enviar_mensaje_consulta`, que se recrean con los parámetros opcionales `p_adjunto_ruta`, `p_adjunto_nombre` y `p_adjunto_mime`, en `default null`.
  3. En la misma transacción, la RPC:
     - verifica que la ruta sea de ese chat;
     - confirma que el objeto exista en `storage.objects` con `owner = auth.uid()` y toma su tamaño real;
     - controla que el objeto no se haya usado ya;
     - crea el mensaje y la fila del adjunto.
  4. El rate limit `frenar_mensajes` no cambia.
- **Mensaje con solo un adjunto:** la RPC guarda como texto "📎 <nombre>". Así no se tocan los `check` de texto de las tablas de mensajes, que son inmutables, y el extracto y el aviso funcionan solos.
- **Descarga:** ruta `src/app/(portal)/adjuntos/[id]/route.ts`, sin extensión en la URL para que pase por `src/proxy.ts`.
  - Lee el adjunto con la sesión del usuario (RLS), lo baja de storage y revisa en el servidor los magic bytes contra el `mime` guardado.
  - Responde con el `Content-Type` guardado, `nosniff`, `private, no-store` y `Content-Disposition` con un nombre saneado.
  - Si no corresponde, responde 404.
  - Las imágenes se ven con `img-src 'self'`; los PDF se abren en otra pestaña. La CSP de `next.config.ts` no cambia salvo que haga falta (como con el PDF de los recibos).
- **Huérfanos:** quedan cuando alguien sube un archivo y no manda el mensaje. Se limpian con la función `private.limpiar_adjuntos_huerfanos()`, que borra los de más de 24 h sin fila. Se corre a mano y queda documentada (en Hobby no hay cron).
- **UI:**
  - `src/components/chat/caja-mensaje.tsx`: botón de clip, vista previa y quitar.
  - `panel-chat.tsx`: el mensaje optimista muestra "Subiendo…".
  - `conversacion.tsx`: miniatura para las imágenes y chip con ícono para los PDF.
  - `src/lib/chat/tipos.ts`: se suma `adjunto?` a `MensajeChat`.
  - Acciones `src/app/(portal)/{consultas,tareas}/acciones.ts` y lecturas en `src/lib/{consultas,tareas}.ts` (join con los adjuntos).
- **Puro:** `src/lib/chat/adjuntos.ts` con `validarAdjunto` (magic bytes de JPEG, PNG, WebP y `%PDF-`; rechaza SVG y un mime que no coincide), `extensionDe`, `nombreSeguro` y `rutaAdjunto`.
- **Pruebas:**
  - `pruebas/chat/prueba.ts`:
    - magic bytes de cada formato;
    - SVG disfrazado de PNG;
    - 4 MB justo y +1 byte;
    - `../` y caracteres raros en el nombre.
  - `probar.mjs`:
    - un tercero no sube ni lee en un chat ajeno;
    - un admin sí;
    - la RPC rechaza una ruta de otro chat y un objeto reutilizado;
    - una tarea anulada no acepta adjuntos;
    - un adjunto no se edita ni se borra;
    - el rate limit se mantiene.
- **Docs:**
  - CLAUDE.md y `docs/PLAN_MENSAJERIA.md`: hoy dicen "sin adjuntos". Se reemplaza por la regla nueva y el riesgo de datos de afiliados (solo los participantes y los admins).
  - `ESTADO_`/`PUBLICAR_MENSAJERIA.md`.
  - Nuevos `comment on` en las tablas.

---

## Verificación (cada fase, antes del PR)
1. Pruebas puras del módulo, según el LEEME de cada `pruebas/<modulo>`, con `npx tsx prueba.ts`. Todas en verde, mostrando el conteo.
2. Suite de permisos: `node pruebas/permisos/probar.mjs <worktree>/supabase/migrations`. Hoy da 596 OK y tiene que subir sin fallas.
3. `npm run lint` y `npm run build` en el worktree.
4. **Navegador:** build local contra el Supabase falso (`supabase-falso/servidor.mjs`, ampliado con los datos o las RPC nuevas), en mobile y desktop. Se revisan los casos de cada fase:
   - **F1:** una tarea que vence hoy y una vencida.
   - **F2:** un comunicado importante sin confirmar que sigue en el inicio, y la página de pendientes.
   - **F3:** una búsqueda con tilde y una con `%`.
   - **F4:** subir JPG, PNG, WebP y PDF; rechazar uno de 5 MB, un .svg y un .exe renombrado; un 404 para otro usuario; la consola sin violaciones de CSP.
5. Migración aplicada en portal-pruebas y controlada con un `select` de solo lectura. En F4, además, el Realtime de un mensaje con adjunto.
6. Con OK: migración en producción, consultas de control, merge por rebase y control del deploy en Vercel. Después, chequeo en producción sin sesión.
