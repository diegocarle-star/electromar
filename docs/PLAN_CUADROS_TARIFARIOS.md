# Plan de implementación: Cuadros Tarifarios SSS

> **Para agentes:** usar `subagent-driven-development` (recomendado) o `executing-plans`, una tarea a la vez. Los pasos llevan casillas (`- [ ]`).

**Objetivo:** sumar al portal la herramienta "Cuadros Tarifarios SSS". Lee el Excel de precios de Bienestar y Eminente y descarga un `.csv` por empresa con el formato de la Res. 645/2025.

**Arquitectura:**
- La lógica es TypeScript puro en `src/lib/cuadros-tarifarios/`, sin React ni SheetJS. Recibe las celdas de cada solapa como matriz, así se prueba con `tsx` sin instalar nada.
- La pantalla es un componente de cliente, como el de Farmanexus. Lee el Excel con SheetJS desde `/vendor/`, guarda los datos por plan en `localStorage` y descarga con `Blob`.
- El alta en el portal es una migración (fila en `herramientas`), una entrada en `secciones.ts` y un ícono.

**Tecnologías:** Next.js 16 (App Router), React 19, Tailwind 4 con los tokens de `globals.css`, y SheetJS 0.20.3 servido desde `public/vendor/xlsx-0.20.3.full.min.js`. Sin dependencias nuevas.

**Especificación:** `docs/SPEC_CUADROS_TARIFARIOS.md`, que se lee junto con este plan.

## Restricciones generales

- Rama `cuadros-tarifarios`, creada desde `main`. No hacer `git push` ni publicar en Vercel sin OK. Commits locales: uno por tarea.
- Respetar todas las reglas de `CLAUDE.md`, sobre todo:
  - toda página arranca con `exigirUsuarioHabilitado()`;
  - estética de `DESIGN.md`: un solo botón bordó por pantalla, avisos con `.aviso*`, cajas con `.panel`;
  - nada de scripts de otros sitios.
- La migración se aplica **primero en pruebas**. Producción solo con OK, y antes del push a `main`.
- Datos de prueba inventados. El Excel real no se sube al repo.
- Textos visibles en español rioplatense, en `src/lib/cuadros-tarifarios/textos.ts`.
- Salida:
  - campos separados por `|`;
  - punto decimal;
  - fin de línea `\r\n`, sin salto al final;
  - solo ASCII;
  - archivo `cuadro_tarifario_<RNEMP>_<AAAAMM>.csv`.
- CABA sale como `CIUDAD AUTONOMA DE BUENOS AIRES`, en la constante `NOMBRE_CABA`.
- Clave de `localStorage`: `cuadros-tarifarios:planes`. Leerla y escribirla siempre dentro de `try/catch`.
- Antes de terminar, sin errores: `npm run lint`, `npm run build` y las pruebas de `pruebas/cuadros-tarifarios`.

## Puntos a revisar

1. **Mes con otra escritura** ("Setiembre"/"Septiembre", mayúsculas, tildes): se lee igual. La prueba va en la Tarea 1.
2. **Precio como texto con coma** (`"92.669,28"`) **o celda vacía:** se interpreta bien o da error. Nunca sale `0`. Tarea 1.
3. **El plan cambia de nombre de un mes a otro:** sus datos guardados no se aplican al plan nuevo, que aparece vacío. Tarea 2.
4. **Un bloque sin pie** (sin RNEMP o sin provincias) **o una solapa sin bloques:** error con solapa y fila, y no se descarga nada. Tarea 1.
5. **Navegador sin `localStorage`** (modo privado o bloqueado): la herramienta funciona igual, avisa que no va a recordar los datos y no se rompe. Tarea 3.

---

### Tarea 1: Lectura del Excel

**Archivos:**
- Crear: `src/lib/cuadros-tarifarios/tipos.ts`
- Crear: `src/lib/cuadros-tarifarios/leer.ts`
- Crear: `pruebas/cuadros-tarifarios/ejemplo.ts`, matrices inventadas con el armado real de las dos solapas
- Crear: `pruebas/cuadros-tarifarios/prueba.ts`
- Crear: `pruebas/cuadros-tarifarios/LEEME.md`, igual que `pruebas/planilla/LEEME.md`

**Interfaces que produce** (en `tipos.ts`):

```ts
export type Celda = string | number | null;
export type Hoja = { nombre: string; celdas: Celda[][] }; // filas x columnas, índice 0 = fila 1
export type Modalidad = 0 | 1; // 1 = Directo, 0 = Desregula
export type Hallazgo = { gravedad: "error" | "aviso"; mensaje: string; donde?: string }; // donde: "BIENESTAR, fila 12"
export type Precio = { plan: string; desde: number; hasta: number; valor: number };
export type Bloque = {
  hoja: string; fila: number; empresa: string; modalidad: Modalidad; periodo: number;
  precios: Precio[]; regiones: string[]; copago: 0 | 1; capitas: number; rnemp: number;
};
```

**En `leer.ts`:**
- `leerLibro(hojas: Hoja[]): { bloques: Bloque[]; hallazgos: Hallazgo[] }`
- Auxiliares exportados para las pruebas:
  - `parsearPeriodo(texto: string): number | null`
  - `parsearRango(texto: string): { desde: number; hasta: number } | null`
  - `parsearValor(c: Celda): number | null`
  - `separarRegiones(texto: string): string[]`
  - `normalizarProvincia(texto: string): string | null`
- Constantes `NOMBRE_CABA` y `PROVINCIAS`: las 23 provincias en mayúsculas y sin tildes, más CABA.

**Cómo se lee una solapa** (el algoritmo que las pruebas no fijan):
- **Empresa:** la primera celda de texto de la fila que tiene, en la columna B, un texto terminado en "S.A".
- **Bloque:**
  - empieza en una fila cuya columna A coincide con `/n[oó]mina\s+(directos|desregulados)\s*-\s*vigencia\s+(\S+)\s+(\d{4})/i`;
  - en la fila siguiente, "DETALLE" en A y el plan de cada columna desde B hasta la última celda con dato;
  - después, la fila de rangos;
  - después, la fila con "Individual" en A y los precios.
- **Pie:** tras los bloques vienen hasta cuatro líneas en A:
  - provincias (la primera que no es Coseguro, Capitas ni RNEMP);
  - `Coseguro: SI|NO`;
  - `Capitas: N`;
  - `RNEMP N`.
  
  Ese pie se aplica a todos los bloques que tiene arriba desde el pie anterior. En EMINENTE hay dos grupos de bloques, cada uno con su pie.

- [ ] **Paso 1: escribir las pruebas que fallan** en `prueba.ts`, con el estilo `check(cond, msg)` de `pruebas/planilla/prueba.ts`:

```ts
check(parsearPeriodo("   Nomina Directos - Vigencia Diciembre 2026") === 202612, "período diciembre");
check(parsearPeriodo("Nomina Desregulados - Vigencia SETIEMBRE 2026") === 202609, "setiembre");
check(parsearPeriodo("Nomina Directos - Vigencia Septiembre 2026") === 202609, "septiembre");
check(parsearPeriodo("Nomina Directos - Vigencia Marzoo 2026") === null, "mes desconocido");
check(JSON.stringify(parsearRango("De 1 a 29 años")) === '{"desde":1,"hasta":29}', "rango de/a");
check(JSON.stringify(parsearRango("Mayor de 60 años")) === '{"desde":60,"hasta":100}', "mayor de");
check(parsearRango("Todos") === null, "rango desconocido");
check(parsearValor(92669.28279) === 92669.28279 && parsearValor("92.669,28") === 92669.28, "valor número y texto");
check(parsearValor("") === null && parsearValor(null) === null && parsearValor("abc") === null, "valor vacío o basura");
check(JSON.stringify(separarRegiones("Buenos Aires, CABA,Córdoba")) === '["Buenos Aires","CABA","Córdoba"]', "regiones con coma");
check(JSON.stringify(separarRegiones("Buenos Aires y CABA")) === '["Buenos Aires","CABA"]', "regiones con y");
check(normalizarProvincia("Córdoba") === "CORDOBA" && normalizarProvincia(" entre ríos ") === "ENTRE RIOS", "provincia sin tildes");
check(normalizarProvincia("CABA") === NOMBRE_CABA && normalizarProvincia("Capital Federal") === NOMBRE_CABA, "CABA");
check(normalizarProvincia("Cordova") === null, "provincia desconocida");

const { bloques, hallazgos } = leerLibro(ejemploDiciembre()); // ejemplo.ts: misma forma que el Excel real
check(hallazgos.filter((h) => h.gravedad === "error").length === 0, "ejemplo sin errores");
check(bloques.length === 6, `bloques: ${bloques.length}`); // 2 Bienestar + 4 Eminente
const b0 = bloques[0];
check(b0.empresa === "BIENESTAR SALUD S.A" && b0.rnemp === 117252 && b0.modalidad === 1 && b0.periodo === 202612, "primer bloque");
check(b0.precios.length === 5 && b0.precios[0].plan === "Plan RG 750" && b0.precios[4].desde === 60, "precios del bloque");
check(JSON.stringify(b0.regiones) === `["BUENOS AIRES","${NOMBRE_CABA}","CORDOBA"]` && b0.copago === 1 && b0.capitas === 0, "pie de Bienestar");
check(bloques[2].rnemp === 120689 && bloques[2].regiones.join() === "CORDOBA" && bloques[2].copago === 0, "pie del primer grupo de Eminente");
check(bloques[4].precios[0].plan === "Plan EMI 550" && bloques[4].regiones.length === 2, "segundo grupo de Eminente");
// errores con ubicación
const sinRnemp = ejemploDiciembre(); quitarFilaQueEmpiece(sinRnemp, "BIENESTAR", "RNEMP");
check(leerLibro(sinRnemp).hallazgos.some((h) => h.gravedad === "error" && /RNEMP/.test(h.mensaje) && /BIENESTAR/.test(h.donde ?? "")), "falta RNEMP");
const precioVacio = ejemploDiciembre(); ponerCelda(precioVacio, "BIENESTAR", 5, 2, ""); // fila 5, columna C
check(leerLibro(precioVacio).hallazgos.some((h) => h.gravedad === "error" && /fila 5/.test(h.donde ?? "")), "precio vacío");
check(leerLibro([{ nombre: "VACIA", celdas: [[null]] }]).hallazgos.some((h) => h.gravedad === "error"), "solapa sin bloques");
```

`ejemplo.ts` exporta tres funciones:
- `ejemploDiciembre(): Hoja[]`, con el mismo armado del Excel de diciembre y precios inventados (por ejemplo, 100000, 120000…);
- `quitarFilaQueEmpiece(hojas, hoja, prefijo)`;
- `ponerCelda(hojas, hoja, fila1, col0, valor)`.

- [ ] **Paso 2: correr y ver que falla.** Según `LEEME.md`: `cp ../../src/lib/cuadros-tarifarios/*.ts .` y después `npx tsx prueba.ts`. Esperado: falla por funciones que no existen.
- [ ] **Paso 3: implementar `tipos.ts` y `leer.ts`.**
  - Los nombres de los meses se comparan sin tildes y en minúscula, y aceptan "setiembre".
  - `parsearValor` reutiliza la lógica de `parseLocaleNumber` de `src/lib/convertidor/farmanexus.ts`, pero devuelve `null` en lugar de `0`. Se importa, no se copia; si no se puede importar, se mueve a un auxiliar común.
- [ ] **Paso 4: correr.** Esperado: `N pruebas OK, 0 fallas`.
- [ ] **Paso 5: commit** — `feat(cuadros): lectura del Excel de precios`

### Tarea 2: Armado de los CSV y validación

**Archivos:**
- Crear: `src/lib/cuadros-tarifarios/armar.ts`
- Modificar: `pruebas/cuadros-tarifarios/prueba.ts`, sumando una sección

**Consume:** `Bloque`, `Hallazgo` y `leerLibro` de la Tarea 1.

**Produce:**

```ts
export type DatosPlan = { tipo: "I" | "P"; comercializable: 0 | 1; tasaPorcentaje: number }; // 2.5 = 2,5 %
export type Archivo = { rnemp: number; empresa: string; periodo: number; lineas: string[]; contenido: string; nombre: string };
export function clavePlan(rnemp: number, plan: string): string;            // `${rnemp}|${plan}`
export function planesDe(bloques: Bloque[]): { clave: string; rnemp: number; empresa: string; plan: string }[]; // sin repetir, en orden
export function formatearTasa(porcentaje: number): string;                  // 2.5 → "0.025", 0 → "0", 100 → "1"
export function armarArchivos(
  bloques: Bloque[],
  datos: Record<string, DatosPlan | undefined>,
  opciones?: { periodoEsperado?: number },
): { archivos: Archivo[]; hallazgos: Hallazgo[] };
```

Cada línea, en este orden y unida con `|`:
`rnemp, periodo, "", plan, valor.toFixed(2), capitas, desde, hasta, region, tipo, comercializable, copago, formatearTasa(tasa), modalidad`

Hay una línea por precio × región de cada bloque. Los archivos van agrupados por RNEMP, en el orden en que aparecen, con `contenido = lineas.join("\r\n")`.

- [ ] **Paso 1: escribir las pruebas que fallan:**

```ts
const datosOk = Object.fromEntries(planesDe(bloques).map((p) => [p.clave, { tipo: "I", comercializable: 1, tasaPorcentaje: 2.5 }]));
check(planesDe(bloques).map((p) => p.clave).join() === "117252|Plan RG 750,120689|Plan EMI 500,120689|Plan EMI 550", "planes");
check(formatearTasa(2.5) === "0.025" && formatearTasa(0) === "0" && formatearTasa(100) === "1" && formatearTasa(10) === "0.1", "tasa");
const r = armarArchivos(bloques, datosOk, { periodoEsperado: 202612 });
check(r.hallazgos.filter((h) => h.gravedad === "error").length === 0, "sin errores");
check(r.archivos.length === 2 && r.archivos[0].lineas.length === 30 && r.archivos[1].lineas.length === 30, "2 archivos de 30 líneas");
check(r.archivos[0].nombre === "cuadro_tarifario_117252_202612.csv", "nombre del archivo");
check(r.archivos[0].lineas[0] === `117252|202612||Plan RG 750|${(100000).toFixed(2)}|0|1|29|BUENOS AIRES|I|1|1|0.025|1`, "primera línea exacta"); // con el valor inventado del ejemplo
check(r.archivos.every((a) => a.lineas.every((l) => l.split("|").length === 14 && /^[\x20-\x7E]+$/.test(l))), "14 campos ASCII");
check(r.archivos[0].contenido.includes("\r\n") && !r.archivos[0].contenido.endsWith("\r\n"), "CRLF sin salto final");
// faltan datos de un plan
const sinUno = { ...datosOk, ["120689|Plan EMI 550"]: undefined };
check(armarArchivos(bloques, sinUno).hallazgos.some((h) => h.gravedad === "error" && /EMI 550/.test(h.mensaje)), "faltan datos del plan");
// tasa fuera de rango
check(armarArchivos(bloques, { ...datosOk, ["117252|Plan RG 750"]: { tipo: "I", comercializable: 1, tasaPorcentaje: 150 } }).hallazgos.some((h) => h.gravedad === "error"), "tasa > 100 %");
// duplicado: el mismo bloque dos veces
check(armarArchivos([...bloques, bloques[0]], datosOk).hallazgos.some((h) => h.gravedad === "error" && /repet/i.test(h.mensaje)), "duplicado");
// avisos
check(armarArchivos(bloques, datosOk, { periodoEsperado: 202701 }).hallazgos.some((h) => h.gravedad === "aviso" && /per[ií]odo/i.test(h.mensaje)), "período inesperado");
// ejemplo.ts reproduce el caso real: EMI 550, Desregulados, Mayor de 60 más caro que Directos
check(r.hallazgos.some((h) => h.gravedad === "aviso" && /EMI 550/.test(h.mensaje) && /60/.test(h.mensaje)), "aviso desregulados > directos");
// plan renombrado: los datos guardados no se le aplican
const renombrado = bloques.map((b) => ({ ...b, precios: b.precios.map((p) => ({ ...p, plan: p.plan.replace("RG 750", "RG 760") })) }));
check(armarArchivos(renombrado, datosOk).hallazgos.some((h) => h.gravedad === "error" && /RG 760/.test(h.mensaje)), "plan renombrado pide datos");
```

- [ ] **Paso 2: correr.** Esperado: fallan las nuevas.
- [ ] **Paso 3: implementar `armar.ts`.**
  - El nombre del plan se pasa a ASCII sin tildes y sin `|`. Si queda vacío o pasa de 50 caracteres, es error.
  - La clave de duplicados es la del manual: RNEMP, período, plan, desde, región, tipo, comercializable y modalidad.
- [ ] **Paso 4: correr.** Esperado: `N pruebas OK, 0 fallas`.
- [ ] **Paso 5: commit** — `feat(cuadros): armado y validación del CSV para la SSS`

### Tarea 3: Pantalla de la herramienta

**Archivos:**
- Crear: `src/lib/cuadros-tarifarios/textos.ts`, con los textos visibles
- Crear: `src/lib/cuadros-tarifarios/guardados.ts`:
  - `leerDatosGuardados(): { datos: Record<string, DatosPlan>; disponible: boolean }`
  - `guardarDatos(d: Record<string, DatosPlan>): boolean`
  
  Las dos con `try/catch` y validando la forma de lo leído (si algo no es `DatosPlan`, se descarta).
- Crear: `src/components/cuadros-tarifarios/convertidor-cuadros.tsx`, `export function ConvertidorCuadros()`
- Crear: `src/app/(portal)/herramientas/cuadros-tarifarios/page.tsx`, copiando el patrón de `herramientas/convertidor-farmanexus/page.tsx`:
  - `SLUG = "cuadros-tarifarios"`;
  - título `<h2 className="titulo">Cuadros Tarifarios para la SSS</h2>` y una bajada.
- Modificar: `src/lib/marco/secciones.ts`. Sumar, junto a la del convertidor Farmanexus:
  `{ ruta: "/herramientas/cuadros-tarifarios", titulo: "Cuadros Tarifarios SSS", grupo: "Herramientas", condicion: "todos", enMenu: false }`
- Modificar: `src/components/icono-herramienta.tsx`. Entrada `"cuadros-tarifarios"`: una tabla de precios con un signo $, en trazos de 24×24 como el resto.

**Consume:** `leerLibro` (Tarea 1); `planesDe`, `armarArchivos`, `clavePlan` y `DatosPlan` (Tarea 2); `hoyAR` y `partes` de `src/lib/novedades/fechas.ts`, para calcular `periodoEsperado`, el mes siguiente a hoy en Argentina.

**Pantalla:** cuatro pasos con el mismo componente `Paso` que el convertidor Farmanexus. Conviene moverlo a `src/components/convertidor/paso.tsx` y usarlo desde los dos.

1. **Planilla:** zona para arrastrar o elegir el archivo, que lee todas las solapas con `XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null })`. Usa el `SHEETJS_URL` de `/vendor/`, igual que Farmanexus.
2. **Datos de los planes:**
   - Si falta algún dato o se apretó "Cambiar datos de los planes", muestra una tabla: plan, empresa, selector Integral/Parcial, selector Sí/No y campo `%` con coma decimal. Al pie, el botón secundario "Guardar datos".
   - Si están todos, muestra un resumen de una línea por plan y el botón secundario **"Cambiar datos de los planes"**.
   - Sin `localStorage`: `.aviso` neutro, "No se pueden recordar los datos en este navegador; vas a tener que cargarlos cada vez".
3. **Revisión:** errores en `.aviso-error` y avisos en `.aviso-atencion`, con su ubicación.
4. **Archivos:** una tarjeta `.panel` por empresa, con el nombre, el RNEMP, el período, la cantidad de líneas y una vista previa de las primeras 5 líneas en monoespaciado, con scroll horizontal.
   - El primer archivo lleva el botón bordó `.boton` "Descargar CSV"; los demás, `.boton-sec`, para respetar la regla de un solo bordó.
   - Con errores, los botones quedan deshabilitados y se explica por qué.

- [ ] **Paso 1:** implementar `guardados.ts` y sumar a `prueba.ts`, con un `localStorage` falso (objeto en `globalThis`):
  - guarda y lee;
  - un JSON roto devuelve `{}`;
  - si `localStorage` tira error, `disponible === false` y no se rompe.
  
  Correr: `N pruebas OK, 0 fallas`.
- [ ] **Paso 2:** implementar la página, el componente, `secciones.ts` y el ícono.
- [ ] **Paso 3:** `npm run lint` y `npm run build`. Esperado: sin errores.
- [ ] **Paso 4: commit** — `feat(cuadros): pantalla de Cuadros Tarifarios en el portal`

### Tarea 4: Alta de la herramienta y prueba en el navegador

**Archivos:**
- Crear: `supabase/migrations/20261121120000_cuadros_tarifarios.sql`

```sql
-- Cuadros Tarifarios para la SSS: herramienta interna (corre en el portal, detrás del login).
-- Sin área (grupo "General") hasta que se defina. La ven los admins y quien la tenga asignada.
insert into public.herramientas (slug, nombre, descripcion, tipo, destino, orden, area_id) values
  ('cuadros-tarifarios', 'Cuadros Tarifarios SSS',
   'Pasa el Excel de precios de Bienestar y Eminente al archivo que pide la Superintendencia para el trámite de Cuadros Tarifarios.',
   'interna', '/herramientas/cuadros-tarifarios', 20, null);
```

- [ ] **Paso 1:** correr `pruebas/permisos` (PGlite), según su `LEEME.md`, con la migración nueva. Esperado: todo OK.
- [ ] **Paso 2: con OK del usuario,** aplicar la migración en **pruebas** (`portal-pruebas`), siguiendo el README, sección 5.
- [ ] **Paso 3:** `npm run dev` contra pruebas (revisar `.env.local`). Con Playwright y el usuario `admin.pruebas`:
  - abrir la herramienta desde el inicio;
  - subir un Excel generado desde `ejemploDiciembre()` (no el real);
  - completar los datos de los 3 planes;
  - ver los 2 archivos de 30 líneas y el aviso de EMI 550;
  - descargar y comprobar el contenido;
  - recargar y ver que los datos siguen cargados, y que "Cambiar datos de los planes" los vuelve editables;
  - con `emp.uno` sin asignar, ver "No tenés acceso a esta herramienta";
  - revisar en 375 px de ancho que no haya scroll horizontal fuera de la vista previa.
- [ ] **Paso 4: con OK del usuario,** probar con el Excel real (`Downloads\PRECIOS BIENESTAR Y EMINENTE DICIEMBRE 2026.xlsx`) y dejar el CSV en Descargas para que la persona lo suba a la SSS **sin presionar PRESENTAR**.
- [ ] **Paso 5: commit** — `feat(cuadros): alta de la herramienta en el portal`
- [ ] **Paso 6:** actualizar `C:\dev\HANDOFF.md` con el estado, sin secretos.

### Publicación (fuera de este plan, solo con OK)

1. Migración en producción.
2. PR a `main`.
3. Merge, que publica.
4. Asignar la herramienta desde Usuarios.

Antes de todo eso, comprobar que el último deploy de producción esté incluido en `main`.
