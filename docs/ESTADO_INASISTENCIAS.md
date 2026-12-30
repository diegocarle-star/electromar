# Inasistencias y certificados: estado (21/12/2026)

Spec: `docs/SPEC_INASISTENCIAS.md`. Plan: `docs/superpowers/plans/2026-12-21-inasistencias.md`. **Publicado en producción el 22/12/2026** (PR 36 y 37).
Migración: `20261223120000_inasistencias.sql` (aplicada en producción).
Permisos por horas (salir un rato y volver): `docs/ESTADO_PERMISOS_HORAS.md`.

## Qué hay

- **Empleado** (`/mi-jornada/inasistencias`, con o sin horario): avisa con fechas y motivo, sube certificados ahora o después, ve el estado y cancela mientras no esté resuelta.
- **Administradores** (`/admin/inasistencias`): justifican, no justifican, cambian la decisión, piden el certificado, cargan por otra persona y ven el registro por mes. Nadie resuelve la propia.
- **Presencia:** el aviso se superpone al leer (`superponer`, `src/lib/inasistencias/dias.ts`). `presencia_diaria` guarda siempre el dato crudo.

## Decisiones tomadas al construir

- Motivos y certificados los ven todos los admins activos y el dueño (decisión del usuario, 21/12).
- "Avisó" y "Ausencia justificada" salen del promedio y del conteo de ausencias. "No justificada" cuenta como ausencia, y no como día trabajado aunque la persona haya entrado a avisar.
- Un archivo registrado lo lee solo quien ve el aviso; el que lo subió, solo mientras no esté registrado.
- Al cancelar, `resuelta_*` conserva la última decisión; la pantalla no la muestra.

## Pendiente o sin probar

- Push con el portal cerrado (sin claves en local) y dos avisos simultáneos de la misma persona (el candado se revisó leyendo el código).
- Archivos subidos que nunca se enviaron quedan en el bucket `certificados`, como en `coberturas-formularios`: no hay limpieza automática.
- Fuera de esta versión: vacaciones. Llegar tarde o irse antes se resuelve con un permiso por horas.

## Para volver atrás

Revertir el código alcanza: la migración solo agrega, y el código anterior ignora las tablas nuevas.
