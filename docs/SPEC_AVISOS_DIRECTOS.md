# Spec: avisos directos de Azul a Eduardo, con histórico

Fecha: 22/12/2026. Portal de empleados de Pensando Salud. Estado: **aprobada por el usuario el 22/12** y programada (estado: `docs/ESTADO_AVISOS_DIRECTOS.md`). Plan: `docs/superpowers/plans/2026-12-22-avisos-directos.md`. Desde el 28/12 la pantalla y la casilla "pide decisión" las reemplaza `docs/SPEC_AVISOS_SECCIONES.md`.

## 1. Problema

Azul necesita avisarle cosas a Eduardo (dueño) y que quede registrado qué le avisó, cuándo lo vio y qué
contestó. Hoy no hay dónde: los comunicados les llegan a todos y las tareas las ven todos los administradores.

## 2. Decisiones del usuario (22/12)

| Tema | Decisión |
|---|---|
| Por dónde | Por el portal. Eduardo ya entra con su usuario. |
| De qué son | Temas generales, casos de afiliados, plata o compras, tareas vencidas. |
| Qué hace Eduardo | Confirma que lo vio, puede responder, y aprueba o rechaza. |
| Quién ve el histórico | Solo Azul y Eduardo. Los demás administradores, no. |
| Casos de afiliados | Con nombre y detalle (datos de salud). |
| Archivos | Sí, foto o PDF. |

## 3. Por qué no alcanza con lo que ya hay

| Opción | Qué le falta |
|---|---|
| **Tareas** (sin construir nada) | La ven todos los administradores, prohíbe datos de afiliados, obliga a poner fecha límite y no tiene aprobar o rechazar. |
| **Consultas** | Va al revés (del empleado a los administradores) y la ven todos ellos. |
| **Comunicados** | Les llegan a todos y no se responden. |
| **Chat actual** | Sus adjuntos los puede abrir cualquier administrador. |

Se arma un módulo chico y separado, que copia la forma de trabajo de Inasistencias.

## 4. Qué se arma

**Azul**, en "Avisos directos" del menú:
- "Nuevo aviso": tema (los cuatro de arriba), título, detalle, archivos y la casilla **"Necesita tu decisión"**.
- Ve cada aviso como *Sin ver*, *Visto*, *Espera decisión*, *Aprobado* o *Rechazado*, con día y hora.

**Eduardo**, en la misma pantalla:
- Le aparece en la campana y, si activó las notificaciones, en el celular.
- Lo abre y toca **"Visto"**. Si pide decisión, toca **"Aprobar"** o **"Rechazar"** (rechazar pide motivo).
- Los que esperan algo de él quedan arriba y siguen en la campana hasta que los atienda.

**Los dos:** conversación dentro de cada aviso, e histórico con filtros por tema, estado y fechas, y búsqueda por texto.

## 5. Decisiones propuestas (se aprueban con esta spec)

1. **Va en un solo sentido:** los avisos los crea Azul; Eduardo responde dentro de cada uno.
2. **Nada se edita ni se borra.** Si Azul se equivoca, lo anula con un motivo mientras Eduardo no haya decidido; queda en el histórico como anulado.
3. **La decisión es definitiva.** Para cambiarla, Azul manda un aviso nuevo.
4. **Abrir no cuenta como visto:** hay que tocar el botón. Aprobar, rechazar o responder también lo marcan.
5. **Archivos:** foto (JPG, PNG, WebP) o PDF, hasta 4 MB cada uno; hasta 5 en el aviso y uno por respuesta.
6. **La notificación del celular es genérica** ("Tenés un aviso nuevo"): sin título, tema ni nombres.
7. **Afiliados confidenciales:** la pantalla recuerda usar el código y no el nombre, como en Coberturas. No lo puede controlar sola.
8. **Quién le avisa a quién** se carga una sola vez al publicar, sin pantalla. Sumar otra pareja después no lleva código, y nadie ve avisos de otra pareja.

## 6. Privacidad

- **Es una segunda excepción a la regla del portal**, que hoy permite datos de afiliados solo en Coberturas. Aprobar esta spec aprueba esa excepción, que se anota en el `CLAUDE.md` del portal.
- **Lo que se saltea:** Azul y Eduardo leen esos casos en los avisos aunque no tengan el permiso de Coberturas. La búsqueda del histórico también mira esos textos, y solo encuentra avisos propios.
- **Límite de "solo Azul y Eduardo":** nadie más los ve desde el portal, pero quien administra la base en Supabase puede leerlos. Pasa igual con todo lo demás.
- El contenido no aparece en el buscador general, los registros técnicos, las direcciones de las páginas ni las notificaciones.
- Las capturas y pruebas usan solo datos inventados.

## 7. Fuera de alcance

- Avisos automáticos por tareas vencidas: los escribe Azul.
- Mail o WhatsApp.
- Fecha límite, urgencia y recordatorios.
- Exportar el histórico a Excel (sacaría datos de salud del portal).
- Que Eduardo inicie avisos, y grupos de más de dos personas.
- Enlace automático a un pedido de Coberturas o a una tarea.

## 8. Notas técnicas

- **Una migración**, numerada después de `20261226120000`. Solo agrega. No toca `perfiles`, `permiso_eventos`, `puede_ver_chat` ni `avisos_leidos`, para no pisar las migraciones pendientes de OSFOT y Coberturas.
- **Tablas:** `avisos_directos_pares` (quién a quién), `avisos_directos`, `avisos_directos_mensajes`, `avisos_directos_archivos` y `avisos_directos_eventos` (las tres últimas, inmutables). RLS: solo el remitente y el destinatario de ese aviso, activos e internos. **`private.es_admin()` no da acceso.**
- **Escritura solo por RPC** (`security definer`, `search_path = ''`, sin `anon`): crear, marcar visto, decidir, responder y anular, más una para las suscripciones push acotada a quien acaba de actuar.
- **Bucket privado propio**, sin modificar ni borrar. Los archivos se entregan con la sesión, sin caché, y dan 404 a quien no corresponde.
- **Campana:** se calcula por estado (pendientes de Eduardo, novedades para Azul). Timbre con `{tipo, id}`, sin texto.
- **Búsqueda del histórico** por Server Action, nunca en la URL.
- `avisos_directos_pares` no se lee ni se escribe desde el portal, salvo la fila propia.

## 9. Criterios de aceptación

- Dado un administrador que no es parte, cuando entra a la dirección del aviso o de un archivo, o consulta la base con su sesión, no obtiene nada.
- Dado alguien sin pareja cargada, no ve el menú y no puede crear avisos.
- Dado un aviso con decisión, solo Eduardo decide, una sola vez, y rechazar sin motivo falla.
- Dado que Eduardo abre un aviso y no toca nada, sigue *Sin ver*.
- Dado un aviso anulado, no se puede responder ni decidir, y sigue en el histórico.
- Dado que Azul o Eduardo se desactivan, esa persona pierde el acceso y la otra conserva el histórico.
- La notificación push y los registros no llevan título, texto ni nombres.
- Con la migración puesta y el código anterior, el portal funciona igual que hoy.

## 10. Cómo se sabe que sirvió

Al mes de publicado: Azul manda por acá los avisos a Eduardo, y se puede encontrar cualquiera con su respuesta sin preguntarle a nadie.

## 11. Para publicar hace falta

Antes de cargar la pareja, confirmar qué usuarios del portal son Azul y Eduardo. Eduardo tiene que activar las
notificaciones en su celular (en iPhone, con el portal instalado).

Etapas, cada una con OK: plan → código y pruebas en local → `portal-pruebas` → producción.
