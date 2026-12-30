# Áreas: agregar, renombrar y borrar (diseño corto, 02/12/2026)

## Para qué
Los admins necesitan manejar las áreas desde el portal, sin pedir una migración ni entrar a
Supabase. Un área **no da permisos**: sirve para ordenar. Marca a qué sector pertenece cada
persona (casillas de la ficha) y agrupa las herramientas en el Inicio.

## Qué entra y qué no
- **Entra:** en `/admin/usuarios`, abajo de la tabla de usuarios, la lista de áreas. Cada fila
  tiene "Renombrar" y "Borrar", y al final hay un campo para agregar un área nueva.
- **No entra:** cambiarle el área a una herramienta, ordenar las áreas a mano ni darle permisos a
  un área.
- **Sería un fracaso:** que se puedan crear dos áreas iguales con distinta escritura
  ("Facturacion" y "Facturación"), o que alguien borre un área sin saber que cambia el Inicio de
  todos.

## Cómo está hoy
- La tabla `public.areas` tiene `id`, `nombre` (único, de 2 a 60 caracteres) y `creado_en`. La
  política "areas: solo admin modifica" ya deja que un admin inserte, actualice y borre, así que
  **no hace falta migración** ni permiso nuevo (tampoco hay nada que sumar a la regla de acceso total).
- Al borrar un área, la base hace dos cosas sola:
  - `perfil_areas` tiene `on delete cascade`: las personas que la tenían la pierden.
  - `herramientas.area_id` tiene `on delete set null`: sus herramientas pasan a "General" en el Inicio.
- `reportes.autor_areas` guarda el nombre como texto. Si un área se renombra o se borra, las
  consultas viejas siguen mostrando el nombre que tenía, y queda así a propósito, como historial.
- En pruebas hay 2 áreas y en producción 19. La pantalla lee las que haya en cada base.

## Formas que se pensaron
- **Recuadro dentro de `/admin/usuarios`, abajo de la tabla** (elegida por Agustín): todo en el
  mismo lugar donde se asignan las áreas.
- **Página aparte `/admin/areas`:** un lugar más para buscar, sin ganar nada con 19 áreas.
- **"+ Nueva área" dentro de las casillas de la ficha:** queda un formulario adentro de otro
  formulario controlado, y la regla de `onSubmit` + `startTransition` lo complica. Descartada.

## Decisiones de Agustín
- Lista de áreas abajo de la tabla de usuarios, con renombrar, borrar y agregar al final.
- Se puede borrar un área **aunque esté en uso**. Antes, una confirmación avisa cuántas personas
  la tienen y qué herramientas pasan a "General" (con sus nombres).
- Prueba1 se borra aparte, desde Supabase y por fuera de esta funcionalidad.

## Decisiones mías (corregibles)
- **Nombre:** se le sacan los espacios del principio y del final y se juntan los espacios dobles.
  Tiene que tener entre 2 y 60 caracteres, igual que la tabla.
- **Repetidos:** al crear y al renombrar, el servidor compara sin tildes ni mayúsculas contra las
  demás áreas (la misma idea que `normalizar` del buscador) y rechaza el nombre si ya existe. El
  `unique` de la base queda como segundo freno.
- **Renombrar:** en la misma fila, el nombre pasa a ser un campo con "Guardar" y "Cancelar".
- **Borrar:** la confirmación aparece en la misma fila, con este texto:
  "La tienen N personas. Estas herramientas pasan a General: X, Y." Si no la usa nadie, dice
  "Nadie la usa". Los botones son "Borrar área" y "Cancelar".
- **Servidor:** cada Server Action nueva arranca con `exigirAdmin()` y escribe con la sesión del
  admin (RLS), nunca con `service_role`. Después hace `revalidatePath("/admin/usuarios")`, y
  así el área nueva aparece enseguida en las casillas de la ficha y del alta en lote.
- **Cuentas para el aviso de borrar:** salen de los datos que ya trae `getDatosAdmin()`. Para
  saber qué herramientas tiene cada área, se suma `area_id` a lo que lee de `herramientas`.
- **Código y pruebas:** las funciones puras (limpiar el nombre, detectar repetidos) van en
  `src/lib/areas/` con su prueba en `pruebas/areas`, como en el resto del proyecto. Los textos
  visibles van en `src/lib/areas/textos.ts`.
- **Diseño visual:** se usan `.panel` y `.tabla-contenedor`, y los "Renombrar" y "Borrar" son `.enlace-accion`,
  según `DESIGN.md`.

## Lo que queda para quien lo construya
- Los mensajes de error exactos y el texto de bienvenida del recuadro.
- Si la lista se muestra como tabla o como lista simple, siempre que respete `DESIGN.md`.
- Probarlo contra la base de pruebas con `admin.pruebas`: crear, repetir con otra escritura,
  renombrar, borrar un área con personas y herramientas, y ver que el Inicio las muestre en "General".
- Antes de terminar: `npm run lint` y `npm run build`. Publicar no necesita migración; el
  push a `main` se hace solo cuando Agustín lo pida.

## Estado (02/12/2026)
Hecho en la rama `claude/agregar-nueva-area-portal-4a2955` y probado contra la base de pruebas con
`admin.pruebas` (`npm run dev`):
- Crear "  Área   de prueba " la guarda como "Área de prueba". "area de PRUEBA" se rechaza
  como repetida y "A" por corta. Si da error, lo escrito no se borra.
- La nueva área aparece enseguida como casilla en la ficha de una persona.
- Renombrar "Área de prueba" a "Área de Prueba" (la misma, con otra escritura) se guarda.
- Borrar un área con 1 persona y 1 herramienta "para todos" avisa "La tiene 1 persona." y "Estas
  herramientas pasan a General: Cargar horas extra.". Después de borrarla, la herramienta queda
  en "General" del Inicio y la persona sin esa área. Un área sin uso avisa "Nadie la usa.".
- En el celular (375 px) no hay desborde y los botones miden 44 px.
- `pruebas/areas`: 21 pruebas OK. `npm run lint` y `npm run build` sin errores.
- La base de pruebas quedó como estaba (2 áreas).

Publicar: no hay migración. Solo hace falta el merge a `main` cuando Agustín lo pida, comprobando
antes que el último deploy de producción esté incluido.
