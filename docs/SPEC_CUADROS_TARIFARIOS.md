# Especificación: Cuadros Tarifarios para la SSS

Fecha: 21/11/2026 · Estado: **para aprobar** · Plan: `docs/PLAN_CUADROS_TARIFARIOS.md`

## Problema

Cada mes hay que informar a la Superintendencia de Servicios de Salud (SSS) los precios de los planes de Bienestar Salud S.A. y Eminente Medicinal S.A. El trámite es "Cuadros Tarifarios" (Res. 645/2025, `manual_cuardrostarifarios_0925.pdf`). Pide un `.csv` estricto, y los precios llegan en un Excel con una solapa por empresa, armado para leer. Pasarlo a mano es lento y fácil de errar. Si el error aparece después de **PRESENTAR**, corregirlo requiere un trámite de reversión.

## Qué se construye

Una herramienta **dentro del Portal de Empleados**, igual que el Convertidor Farmanexus: ruta `/herramientas/cuadros-tarifarios`, detrás del login, con la estética de `DESIGN.md`. El Excel se procesa en el navegador y no se sube a ningún servidor.

## Objetivos

1. Subir el Excel del mes y descargar un `.csv` por empresa (RNEMP), listo para la SSS.
2. Que la SSS lo acepte en el primer intento: "Todas las líneas tienen el formato correcto".
3. No inventar datos: lo que el Excel no trae lo completa una persona.
4. Mostrar los errores antes de descargar y bloquear la descarga mientras haya alguno.

## Fuera de alcance

- Subir el archivo a la SSS o presionar PRESENTAR: lo hace una persona con la clave de la empresa.
- Calcular la tasa de aumento: se escribe a mano.
- Guardar en la base de datos los datos por plan: quedan en el navegador (localStorage).
- Otros armados de Excel distintos del actual.

## Formato de salida (manual SSS)

- Campos separados por `|` y punto decimal.
- **Sin encabezado:** en las capturas del manual, la línea 1 ya es un dato.
- Fin de línea CRLF, sin salto al final, solo ASCII.
- Nombre del archivo: `cuadro_tarifario_<RNEMP>_<AAAAMM>.csv`.

| # | Campo | Origen |
|---|---|---|
| 0 | RNEMP | Línea "RNEMP 117252" |
| 1 | Período | "Vigencia Diciembre 2026" → `202612` |
| 2 | Código de Plan | Vacío (es opcional) |
| 3 | Nombre del Plan | Encabezado de la columna, hasta 50 caracteres ASCII |
| 4 | Valor de Cápita | Fila "Individual", con 2 decimales |
| 5 | Cantidad de Cápitas | Línea "Capitas: N" |
| 6–7 | Rango etario desde y hasta | "De 1 a 29 años" → 1 y 29; "Mayor de 60 años" → 60 y 100 |
| 8 | Región | Una línea por provincia, en mayúsculas y sin tildes |
| 9 | Tipo de Plan | **Lo elige la persona:** I o P |
| 10 | Comercializable | **Lo elige la persona:** 1 o 0 |
| 11 | Permite Copago | "Coseguro: SI" → 1, "NO" → 0 |
| 12 | Tasa de aumento mensual | **La escribe la persona** en %; sale como decimal (2,5 → `0.025`) |
| 13 | Modalidad de Adhesión | "Directos" → 1, "Desregulados" → 0 |

Con el Excel de diciembre 2026 salen 30 líneas para Bienestar (117252) y 30 para Eminente (120689).

## Requisitos

- **R1. Lectura.** Detecta, en cada solapa:
  - los bloques "Nomina Directos/Desregulados - Vigencia <Mes> <Año>": nombre del plan por columna, rangos y precios de "Individual";
  - el pie: provincias, Coseguro, Capitas y RNEMP. El pie vale para los bloques que tiene arriba.
  
  Si falta un dato, da un error con la solapa y la fila.
- **R2. Datos por plan:** tipo, comercializable y tasa.
  - Hay una fila por plan (RNEMP + nombre). Arrancan vacíos y, mientras falte alguno, bloquean la descarga.
  - Se guardan en el navegador y aparecen cargados el mes siguiente.
  - Con todo cargado se ven como resumen, con un botón **"Cambiar datos de los planes"** que vuelve a abrir el formulario.
- **R3. Provincias.**
  - Separa por coma y por "y".
  - Normaliza a las 24 jurisdicciones en mayúsculas y sin tildes.
  - CABA, "Capital Federal" y "Ciudad Autónoma de Buenos Aires" salen como `CIUDAD AUTONOMA DE BUENOS AIRES`.
  - Una provincia desconocida es un error.
- **R4. Validación:**
  - 14 campos por línea.
  - Edades entre 0 y 100, con desde ≤ hasta.
  - Valor mayor que 0.
  - Cápitas entero ≥ 0.
  - Tasa entre 0 % y 100 %.
  - Nombre del plan de 1 a 50 caracteres.
  - Ninguna clave repetida: RNEMP + Período + Plan + Edad desde + Región + Tipo + Comercializable + Modalidad.
- **R5. Avisos que no bloquean:**
  - Desregulados más caro que Directos para el mismo plan y edad.
  - Período distinto del mes siguiente a hoy (fecha de Argentina).
- **R6. Pantalla.** Cuatro pasos:
  1. Planilla.
  2. Datos de los planes.
  3. Revisión: errores y avisos.
  4. Archivos: una tarjeta por empresa con la cantidad de líneas, la vista previa y el botón de descarga.
- **R7. Alta en el portal:**
  - herramienta `cuadros-tarifarios` (tipo `interna`) por migración, con su ícono;
  - la ve quien la tenga asignada, y los admins siempre.

## Verificación

- Pruebas de la lógica en `pruebas/cuadros-tarifarios`, con un Excel inventado que copia el armado real.
- `npm run lint` y `npm run build` sin errores.
- Prueba en el navegador contra la base de pruebas, con Playwright.
- No hay un archivo aceptado por la SSS para comparar. La prueba final es subirlo a la SSS sin presionar PRESENTAR; esa subida la hace una persona.

## Preguntas abiertas

| # | Pregunta | Propuesta mientras tanto |
|---|---|---|
| 1 | Tipo, comercializable y tasa de RG 750, EMI 500 y EMI 550 | Los carga quien use la herramienta |
| 2 | Cómo escribe la SSS a CABA | `CIUDAD AUTONOMA DE BUENOS AIRES` (una constante) |
| 3 | Fin de línea | CRLF, el estándar de CSV (RFC 4180) |
| 4 | Área del inicio donde aparece | Sin área (grupo "General") |
| 5 | Quién la tiene asignada | Se asigna desde Usuarios; los admins la ven siempre |
| 6 | Precio de EMI 550, Desregulados, "Mayor de 60" ($ 288.688,13), mayor que el de Directos | La herramienta avisa |
