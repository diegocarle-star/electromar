# Pruebas del refresco automático

Prueban, sin base de datos ni internet, cuándo el portal puede volver a pedir la pantalla solo (`src/lib/sesion/refresco.ts`):

- con sesión refresca; con la sesión vencida no (iría al login y se perdería lo escrito) y avisa con un cartel;
- sin red espera (Next recargaría la página entera); un error del servicio de sesiones no cuenta como vencida;
- si la consulta falla o la pantalla ya se cerró, no refresca;
- `EscuchaChat` y `RefrescarAlVolver` no llaman a `router.refresh()` directo.

Cómo correrlas (desde la raíz, con Node 24 o más nuevo):

```
node pruebas/sesion/prueba.ts
```

Resultado esperado: `14 pruebas OK, 0 fallas`.
