# Pruebas del alta en lote (funciones puras)

Prueban, sin base de datos ni internet y con nombres inventados:

- la lectura de la lista pegada: un nombre por renglón, sin el encabezado de la planilla;
- el usuario que se arma con cada nombre (`nombre.apellido`, sin tildes, en minúsculas);
- los problemas de cada fila: repetida en la lista, usuario que ya existe o nombre inválido;
- el máximo de personas por lote;
- la contraseña provisoria: formato `xxxx-xxxx-xxxx`, alfabeto sin caracteres que se confunden
  y sin sesgo al elegir cada carácter.

Cómo correrlas (en una carpeta aparte, para no mezclar archivos):

```
mkdir -p /tmp/alta-lote && cd /tmp/alta-lote
cp <repo>/src/lib/alta-lote.ts <repo>/src/lib/usuarios.ts <repo>/pruebas/alta-lote/prueba.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `N pruebas OK, 0 fallas`.
Correrlas de nuevo cada vez que se toque `src/lib/alta-lote.ts`.
