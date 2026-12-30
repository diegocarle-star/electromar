# Tareas v1: estado (25/11/2026)

Plan y diseño técnico: `docs/PLAN_TAREAS.md`. Rama: `tareas` (sale de `main` en `836e7aa`).
**Publicado en producción el 25/11/2026:** migración aplicada y controlada, `main` en `515ce45` y
deploy "Ready" en Vercel (detalle en `docs/PUBLICAR_TAREAS.md`). Falta que un admin real entre y
cree la primera tarea. La rama está en GitHub
(`origin/tareas`, subida por Agustín el 25/11/2026 y comprobada: igual a la local).

En cada punto separo ✅ **verificado** (lo corrí o lo vi) de ⚠️ **no probado**.

## 1. Qué se hizo

| Commit | Fase | Qué |
|---|---|---|
| `f9834f2` | 0 | Diseño técnico en el plan, aprobado por Agustín (D1: colores de `DESIGN.md`; D2 a D5 como se propusieron). |
| `a6a1852` | 1 | Migración `20261124120000_tareas.sql` y sección "Tareas" de `pruebas/permisos` (86 pruebas nuevas). Aplicada **solo** en `portal-pruebas`. |
| `b0ae1ca` | 2 | Pantallas: "Mis tareas" y su detalle; "Tareas" del admin (lista con filtros, nueva, detalle, registro por persona). Menú e ícono. |
| `e155079` | 3 | Avisos en "Notificaciones del día" y en el número de la campana. `pruebas/tareas` (funciones puras). |
| `3be4bb0` | 4 | Arreglo encontrado en la prueba con clics (ver §3) y capturas en `docs/capturas-tareas/`. |
| (este) | — | Documentación: este archivo, `PUBLICAR_TAREAS.md`, README, `CLAUDE.md`, `DESIGN.md`. |

### Base de datos

- `tareas`: una fila por tarea de **una** persona (`pendiente` / `bloqueada` / `completada` /
  `anulada`), con la fecha límite vigente, el motivo de bloqueo o de anulación y la "foto" del
  nombre de quien la creó. Controles que atan estado y columnas (una completada siempre tiene
  hora de completada, una bloqueada siempre tiene motivo, etc.).
- `tarea_eventos`: el historial (creada, bloqueada, desbloqueada, completada, plazo cambiado,
  anulada), con quién y cuándo. Un disparador frena cualquier cambio, borrado o vaciado,
  **también desde el panel de Supabase**.
- Nadie escribe directo en las tablas: solo leen (RLS: cada uno las suyas si está activo; los
  admins, todas). Todo cambio entra por tres RPC: `crear_tareas`, `cambiar_estado_tarea` y
  `cambiar_plazo_tarea`.
- "Vencida" **no** se guarda: se calcula en el código. No hay cron.
- A quien tiene tareas no se lo puede borrar (solo desactivar), igual que con recibos.

## 2. Qué se probó

### ✅ Automático (resultados del 25/11/2026)

```
npm run lint            → sin errores
npx tsc --noEmit        → sin errores
npm run build           → ✓ Compiled successfully (rutas nuevas: /tareas, /tareas/[id],
                          /admin/tareas, /admin/tareas/[id], /admin/tareas/nueva,
                          /admin/tareas/registro)
pruebas/permisos        → 456 pruebas OK, 0 fallas   (370 de antes + 86 de tareas)
pruebas/tareas          → 82 pruebas OK, 0 fallas
pruebas/novedades       → 79 pruebas OK, 0 fallas    (sin cambios: se tocó getDatosHoy)
```

Todas las casillas de prueba del diseño técnico (§9 del plan) están cubiertas.

### ✅ En la base de pruebas (`portal-pruebas`)

- Migración aplicada con el MCP (`apply_migration`, nombre `tareas`). Después: las dos tablas
  con RLS y una política de lectura cada una; `anon` no lee; nadie con sesión inserta ni edita;
  las funciones internas no las ejecuta nadie con sesión (salvo `es_mi_tarea`, que la usa la
  política). Advisors > Security: solo los avisos esperados (las tres RPC nuevas, como todas las
  RPC públicas del portal, y "Leaked password protection").

### ✅ Con clics (Playwright contra `npm run dev`, 25/11/2026 entre las 00:06 y las 00:13)

Con `admin.pruebas` y `emp.uno`, en dos sesiones separadas. Datos inventados.

1. El menú muestra "Mis tareas" en "Lo mío" y "Tareas" en "Administración".
2. "Nueva tarea": el aviso de privacidad está; con el formulario vacío avisa "El título es muy
   corto"; con dos personas el botón dice "Crear 2 tareas". Se crearon dos tareas (emp.uno y
   emp.dos) con plazo a las **00:11** (cruzando la medianoche de Argentina: en la base quedó
   `03:11 UTC`). Aviso "Se crearon 2 tareas."
3. emp.uno: en la tarjeta del día, fila rosa "Vence en 3 min" y la campana con **1**; en "Mis
   tareas", la etiqueta "Vence en 3 min" (bordó sobre rosa-suave).
4. emp.uno: `/admin/tareas` lo manda al inicio; `/tareas/2` (la de emp.dos) da **404**.
5. emp.uno la bloquea con motivo → sigue en rosa con "Vence en 2 min" + "Bloqueada" + el motivo
   (después del arreglo de §3); la desbloquea → historial "Creada / Bloqueada (con motivo) /
   Desbloqueada", con quién y la hora.
6. Admin: filtros por persona y por "Vencidas" andan; filtros inventados en la dirección se
   ignoran.
7. Pasadas las 00:11: el admin ve en la tarjeta **dos filas rojas** "Tarea vencida: … · Empleado
   Uno/Dos · hace 1 min", la nota "Tenés tareas para atender" y la campana con **2**. emp.uno ve
   la suya en rojo en la tarjeta y en la lista ("Vencida hace 1 min").
8. emp.uno la completa (pide confirmación: no se reabre) → "Con 1 min de retraso" y desaparecen
   los botones.
9. Admin: en la tarjeta, la fila roja de emp.dos y la rosa "Empleado Uno completó … · Con 1 min
   de retraso"; campana **2**. En "Registro por persona": Empleado Uno 1 completada tarde ("1 min
   de retraso"), Empleado Dos 1 vencida sin completar ("hace 1 min"). Capturas:
   `docs/capturas-tareas/registro-admin.png` y `lista-admin.png`.
10. Admin, en la tarea de emp.dos: cambiar el plazo a una fecha pasada avisa; a mañana 18:00
    queda "Plazo cambiado · De 25/11 00:11 a 26/11 18:00"; anular sin motivo avisa "Contá el
    motivo."; con motivo queda anulada y sin botones.
11. Consola del navegador: 0 errores (los avisos son del logo, de antes). El servidor solo mostró
    errores de una sesión vieja vencida del navegador de pruebas, no de Tareas.

En la base de pruebas quedaron esas dos tareas (inventadas): la #1 completada tarde y la #2
anulada.

### ⚠️ No probado

- **emp.dos no entró** (tiene la contraseña provisoria pendiente); su lado se probó con emp.uno
  y con las pruebas de permisos.
- En la pantalla, el error "Contá el motivo" al **bloquear** sin motivo (sí al anular; el
  bloqueo sin motivo está probado en la base y en `pruebas/tareas`).
- Un admin con una tarea **propia** (en su detalle de admin aparecen también los botones de
  empleado): no se probó con clics.
- La vista en **celular** (no se sacaron capturas angostas) y lectores de pantalla.
- Nada en **producción**.

## 3. Qué se arregló en la prueba con clics

Una tarea **bloqueada** que vencía en menos de 24 h perdía el tinte rosa y la etiqueta "Vence
en…", porque el cálculo miraba "bloqueada" antes que "por vencer". El plan pide que el reloj siga
corriendo para las bloqueadas, así que ahora se mira primero si venció o está por vencer y la
etiqueta "Bloqueada" se suma al lado. Se agregó la prueba que faltaba (`pruebas/tareas`).

## 3 bis. Panel personal (26/11/2026)

Pedido de Baltazar: cada persona ve sus números arriba de "Mis tareas" (`/tareas`), desde siempre:
hechas (a tiempo y tarde), bloqueadas, pendientes (y cuántas vencen en 24 h) y vencidas sin hacer.
Las anuladas no cuentan, y una bloqueada vencida cuenta en las dos, como en el registro del
admin. Función pura `resumenPersonal` (`src/lib/tareas/registro.ts`) y componente
`src/components/tareas/panel-personal.tsx`. Sin cambios en la base.

- ✅ `pruebas/tareas`: 8 pruebas nuevas, primero en rojo: **116 OK, 0 fallas**. Lint y build OK.
- ✅ Navegador (base falsa, `next start`):
  - `emp.demo`: 1 hecha, 1 bloqueada, 2 pendientes (1 por vencer) y 0 vencidas, coinciden con la
    lista;
  - `martina.ruiz`: 1 vencida, con la tarjeta en rojo;
  - sin tareas se muestra igual, todo en 0 (cambio del 26/11/2026: antes se escondía y no se
    veía que existía);
  - 390 px sin scroll horizontal y sin errores.

## 4. Otras cosas para Agustín

- **Base de pruebas y migración de seguridad (resuelto el 25/11/2026):** a la base de pruebas le
  faltaba `20261119200000_seguridad_claves_y_permisos.sql`. Por eso, al cambiar la contraseña
  provisoria, el portal seguía pidiendo cambiarla: desde el 20/11 la marca la apaga un disparador
  de esa migración. Se aplicó en pruebas (la misma que ya estaba en producción) y se probó con
  clics: alta de `emp.tres`, provisoria nueva para `emp.dos`, cambio de clave de los dos y nueva
  entrada sin volver a "Mi cuenta". Las claves nuevas están en `CLAUDE.local.md`.
- **Entorno de pruebas al día (25/11/2026, 01:13):** la base de pruebas tiene las 14 migraciones
  del repo (la de cuadros tarifarios ya estaba cargada y ahora figura en el historial) y las 9
  tareas inventadas de `pruebas/tareas/datos-prueba.sql`. Comprobado con Playwright: los 5
  usuarios de prueba entran sin volver a "Mi cuenta" y cada uno ve sus tareas y avisos.
- Decisiones tomadas dentro de lo aprobado: el admin no completa ni bloquea tareas ajenas (solo
  anula y cambia el plazo); a un admin, una tarea propia vencida le aparece una sola vez en la
  tarjeta (en la lista de admin, con su nombre); cada aviso de tarea suma 1 al número de la
  campana.

## 5. Asignar tareas con permiso (17/12/2026, rama `feat/asignar-tareas`, sin publicar)

Spec `docs/SPEC_ASIGNAR_TAREAS.md`, plan `docs/superpowers/plans/2026-12-17-asignar-tareas.md`, migración
`20261220120000_tareas_asignadores.sql`.

- ✅ Pruebas: permisos 2762 OK (134 nuevas), tareas 208, buscar 32 y usuarios 25 (nueva), todas sin fallas; `tsc`, lint y build limpios.
- ✅ Prueba con clics en una base local descartable (datos inventados), escritorio y celular, 23/23 sin errores de consola: el admin da el permiso con una persona (sin personas no guarda), quien asigna ve solo a esa persona, crea, chatea y recibe el aviso aunque un admin haya abierto el chat; la persona asignada la recibe y contesta; la base rechaza asignarle a alguien fuera de la lista; sin el permiso deja de entrar y de leer lo que creó.
- ⚠️ No probado: el push con el portal cerrado (no hay claves VAPID en local) y el código actual de `main` contra la base migrada (sí lo cubren las 2628 pruebas previas de permisos, que siguen en verde).
