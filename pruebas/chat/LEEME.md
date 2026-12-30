# Pruebas del chat

Prueban, sin base de datos ni internet, las funciones puras del chat compartido
(Consultas y, después, Tareas):

- el día de Argentina contra UTC: a las 03:00 UTC empieza el día; a las 23:30
  de Argentina, un mensaje de las 22:00 sigue siendo "Hoy";
- los rótulos "Hoy", "Ayer", la fecha larga y la fecha corta de la lista;
- el agrupado de mensajes seguidos del mismo autor (hasta 5 minutos, y nunca
  entre días);
- cuándo se muestra "Visto" (solo si lo último es propio y el otro lado lo abrió
  después);
- si Enter envía (no con Shift, ni mientras se compone con IME, ni en pantallas
  táctiles);
- los adjuntos (F4 de Baltazar): la firma de JPG, PNG, WebP y PDF (un SVG o un .exe
  disfrazados no pasan, ni un archivo que dice un tipo y es otro), 4 MB justos sí y un
  byte más no, nombres sin caminos (`../`), barras ni caracteres de control, la ruta en el
  bucket y lo que manda el navegador al enviar.

Cómo correrlas (en una carpeta aparte, sin instalar nada en el repo):

```
cp ../../src/lib/chat/{dias,visto,teclas,adjuntos}.ts .
echo '{"type":"module"}' > package.json
npx tsx prueba.ts
```

Resultado esperado: `64 pruebas OK, 0 fallas`.
