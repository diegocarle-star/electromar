# Pruebas de Consultas a externos

Prueban, sin base de datos ni internet, las funciones puras de `src/lib/externos/`:

- validaciones de asunto (3–120 en una línea), mensaje (1–2000 o adjunto), nombre de expediente (3–120 en una línea), resumen (20–4000), motivo de reapertura (3–500) y nombre de organización externa (2–80, normalizado sin tildes ni mayúsculas);
- cálculo de mensajes nuevos / sin leer por lado (`externo` vs `interno`) y contador total;
- enmascaramiento de mensajes para el chat compartido (`PanelChat`) respetando `"Pensando Salud"` del lado externo y autores reales del lado interno;
- traducción de códigos de error SQL sin exponer mensajes crudos ni datos internos.

Cómo correrlas:

```
node pruebas/externos/prueba.ts
```

(Node 24 o más nuevo.)
