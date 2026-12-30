# Pruebas de notificaciones push

Prueban, sin navegador, base de datos ni internet, las funciones puras de
`src/lib/push/validar.ts`:

- validación de suscripciones Web Push (formato `toJSON()`, solo `https://`, bloqueo
  de `localhost` y redes privadas/internas);
- decodificación de claves públicas VAPID (base64url a `Uint8Array`);
- armado del contenido de la notificación de tarea nueva (recorte de títulos largos y
  enlace `/tareas/<id>`);
- detección del soporte según dispositivo (incluyendo iPhone sin app instalada vs
  instalada, permiso bloqueado, otorgado o sin clave VAPID);
- emparejado entre personas asignadas e ids devueltos por `crear_tareas`.

Cómo correrlas (en una carpeta aparte, sin instalar nada en el proyecto; `validar.ts`
usa `instalar/plataforma.ts`, por eso va en su carpeta al lado):

```
mkdir -p push instalar
cp <proyecto>/src/lib/push/{validar,textos}.ts <proyecto>/pruebas/push/prueba.ts push/
cp <proyecto>/src/lib/instalar/plataforma.ts instalar/
echo '{"type":"module"}' > package.json
sed -i -E 's#(from "\.\.?/[a-z/]+)"#\1.ts"#' push/*.ts
node push/prueba.ts
```

(Con Node 24 o más nuevo; con uno más viejo, saltear el `sed` y correr
`npx tsx push/prueba.ts`.)

Resultado esperado: `33 pruebas OK, 0 fallas`.

## A qué pantalla lleva cada aviso (`sw.prueba.ts`)

Carga el `public/sw.js` real con `node:vm` y un `self` falso, dispara `push` y mira el destino
que recibe `showNotification`: tareas, Coberturas, Autorizaciones, Horas extra, Inasistencias y
Vacaciones abren su pantalla; cualquier otro destino abre `/tareas`. Desde la raíz del proyecto, con Node 24
o más nuevo:

```
node pruebas/push/sw.prueba.ts
```

Resultado esperado: `41 pruebas OK, 0 fallas`.
