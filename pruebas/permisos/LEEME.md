# Prueba de permisos

Arma una base Postgres en memoria (PGlite), aplica todas las migraciones de
`supabase/migrations/` en orden y comprueba quién puede ver y hacer qué:
usuario activo, inactivo, sin sesión y admin. No toca Supabase.

Cubre las herramientas (asignadas y "para todos"), las capacitaciones
(borradores, respuestas correctas ocultas, corrección, intentos), los recibos
de sueldo (permiso "Puede cargar recibos", lotes, publicación, visto, registro
de eventos y que un admin sin el permiso no vea nada), las consultas (quién
lee y escribe, estados, "sin leer", freno de abuso, que nadie falsifique ni
edite mensajes, y el pase de los reportes viejos: se cargan reportes antes de
aplicar `consultas` y se revisa que queden con su primer mensaje) y las
novedades (comunicados: estados, que un publicado no cambie su texto ni por
la API, lecturas a nombre propio; efemérides; cumpleaños que solo lee un
admin y la función `cumpleanos_proximos` con fin de año y 29 de febrero) y
las tareas (solo un admin crea; cada empleado ve y cambia solo las suyas;
bloquear pide motivo; completada y anulada no se reabren; el plazo lo cambia
solo un admin; la hora de Argentina se guarda bien en UTC; el historial no se
edita ni se borra, ni desde el panel; no se borra a quien tiene tareas) y la
mensajería de Consultas (el aviso de Realtime llega al canal del dueño y al de
los admins con solo `{tipo, id}`; cada uno escucha solo su canal y `admins` solo
los admins activos; nadie inserta avisos; `ultimo_extracto` en una línea y hasta
120 caracteres, también en las consultas viejas; el "visto" de cada lado y que
nadie lo escriba directo) y la de Tareas (el chat por tarea: lo leen y escriben
solo el asignado activo y los admins, y otro empleado recibe `tarea_no_encontrada`;
texto de 1 a 2000 caracteres; en una tarea anulada no se escribe y en una completada
sí; los mensajes no se editan ni se borran, ni como superusuario; el freno de 30 por
hora suma consultas y tareas; `ultimo_mensaje_*` y el "visto" de cada lado; el aviso
de Realtime a `u:<asignado>` y a `admins` con solo `{tipo:'tarea', id}`; y que con
Realtime roto el mensaje se guarda igual) y las tareas vencidas (27/11: una vencida
sin habilitar no se completa, ni se pone ni se saca de espera, ni cambia de plazo, pero
sí se anula; solo habilita quien tiene `habilita_vencidas`, sea admin o no, nunca la
suya, con motivo y una nueva fecha futura que no toca la original; pasada la nueva
fecha se vuelve a bloquear; nadie se da el permiso y cada cambio queda en
`permiso_eventos`; `tareas_para_habilitar` devuelve solo lo justo y solo a quien tiene
el permiso), los avisos leídos (cada uno lee y agrega solo los suyos, sin editar ni
borrar, y la clave tiene formato) y "mi cumpleaños" (cada uno lee, carga, cambia y
borra solo el suyo; `cumpleanos_proximos` dice `es_mio`) y la empresa de cada tarea (se
elige al crear, la llamada vieja sin empresa sigue andando, solo un admin la cambia en una
abierta y queda en el historial de cuál a cuál; nadie la escribe directo), y el pedido de
Baltazar: comunicados "Importante" (se cambia en borrador y no después de publicar, ni como
superusuario; cada uno ve solo sus confirmaciones y un admin todas), el buscador (cada uno
encuentra solo lo que ve, también las herramientas, que son las suyas o las generales y activas, o todas si es admin, y sin destino no aparece: ni tareas, chats o consultas ajenas ni borradores; sin tildes; `%` y
`_` escapados; corre con los permisos de quien busca) y los adjuntos de los chats (solo suben
y leen quienes ven el chat, en la ruta exacta; la base rechaza un archivo de otro chat, de otra
persona, ya usado, de otro tipo o de más de 4 MB; no se editan ni se borran; la llamada vieja
sigue andando; el freno de 30 por hora vale igual) y el aviso en vivo al asignar una tarea
(al crear o cambiar `asignado_id` toca `u:<asignado>` con `{tipo:'tarea_nueva', id}`,
sin tocar a otros ni `admins`, sin enviar título ni frenar `crear_tareas` si Realtime
falla, y `private.al_asignar_tarea` privada) y las notificaciones push
(`push_suscripciones` con grants mínimos por columna y RLS propio, tope de 10
suscripciones por persona, `suscripciones_de` y `borrar_suscripcion_vencida`
solo para admins activos, y endpoint `https://`). Para los adjuntos, el Storage de
mentira suma `owner_id`, `metadata` y `created_at`, como el real.

Coberturas especiales, etapa 1 (02/12; datos de salud, todo inventado): el permiso
`gestiona_coberturas` (lo da solo un admin, nunca a sí mismo, y queda en `permiso_eventos`);
las 7 tablas `cob_*` las ve solo quien tiene el permiso y está activo (un admin sin el
permiso, un empleado, un inactivo con el permiso y sin sesión no ven ninguna fila); nadie
escribe directo, ni la operadora: solo las RPC `cob_*`, que rechazan a quien no tiene el
permiso antes de validar nada y devuelven su código ante cada dato inválido (DNI, CUIL con
dígito verificador y del mismo DNI, largos, listas cerradas, claves desconocidas, precios,
fecha futura según el día de Argentina); el historial de formularios no se edita ni se
borra, ni como superusuario; y `cob_estado_cronicidad` con los bordes de 30 días, el día
del vencimiento, fin de mes (31/08 + 6 meses) y años bisiestos; y la vista
`cob_formulario_vigente` (el vigente es el de fecha más alta, a igual fecha el de mayor id:
cargar uno con fecha anterior no lo cambia; respeta la RLS y es `security_invoker`).
También cubre el aviso push diario de Coberturas especiales (`cob_avisos_enviados` sin
acceso para `anon` ni `authenticated`, las 4 RPC `cob_avisos_*` ejecutables solo por
`service_role` con `security definer` y `search_path` vacío, conteo de activos vencidos y
por vencer, filtrado de suscripciones activas con el permiso, reserva diaria idempotente y
borrado de suscripciones vencidas). En la etapa 2 cubre las cuatro tablas nuevas de pedidos
(`cob_pedidos`, `cob_pedido_items`, `cob_cotizaciones` y `cob_pedido_eventos`) con RLS y sin
escritura directa, las 6 RPC `cob_*` (solo `gestiona_coberturas`, rechazando con
`no_autorizado` antes de validar), la compulsa con `exige_marca` y motivo obligatorio, las
transiciones válidas de estados, la dispensa y la alerta de 30 días, el seguimiento SUR, la
imposibilidad de borrar pedidos, el historial append-only inmutable y el solo lectura de los
pedidos importados cerrados, más el importador histórico (`cob_importar_pedidos`: permiso
`gestiona_coberturas` antes de validar, topes, creación de afiliados/droguerías faltantes sin
pisar el padrón, aislamiento de filas inválidas, idempotencia por `importacion_clave` y solo
lectura de cerrados; y, desde el 15/12, que el importador complete `cuil`, `cuil_titular` y `localidad` vacíos de un afiliado existente sin pisar nada, ignorando datos inválidos, sin permiso y de forma idempotente), más los adjuntos privados de Etapa 3 (`cob_adjuntos` y bucket `coberturas`:
RLS, políticas de ruta editable vs cerrada, tope de 20 por pedido, inmutabilidad y RPC `cob_registrar_adjunto`).

La autorización médica de formularios (15/12): el permiso `autoriza_formularios` (lo da solo un
admin, nunca a sí mismo, y queda en `permiso_eventos`); el médico no lee directo ninguna tabla ni
vista `cob_*` ni archivos de pedidos, y no usa las RPC del área; quien gestiona no decide; quien
cargó uno no lo decide aunque tenga los dos permisos; envío con 1 a 20 medicamentos y 1 a 5
archivos propios y sin usar; un solo pendiente por afiliado; rechazo con motivo, que no cambia la
vigencia; autorización que vence a los 6 meses de hoy y reemplaza la medicación dejando la anterior
en el historial; doble decisión; confidencial con código en la lista; accesos al detalle y archivos
solo después de abrirlo; solicitudes, medicamentos, archivos, accesos e historial inmutables también
como superusuario; `cob_registrar_formulario` cerrada con el importador del padrón andando; y a quién
le llega el aviso push (la prueba de borrar suscripciones se quitó con la función: ya no existe); y los
arreglos del 15/12: el importador del padrón toma fechas solo hasta el 15/12/2026 y ninguna si el afiliado ya
tiene una solicitud, `cob_decidir_formulario` no autoriza a un afiliado de baja ni deja de bloquearlo antes
que a la solicitud, y no se aceptan dos medicamentos iguales.

Además,más las pruebas de Presencia y Prestadores, y el módulo de Horas extra (`horas_extra`, `hora_extra_eventos`, `hora_extra_mensajes`, cruces de medianoche, solapamientos, bloqueo de auto-resolución, rendición/reapertura, chat con adjuntos, `avisos_leidos` y `suscripciones_admins`).

Para las fechas, la prueba reemplaza `private.hoy_ar()` por una fecha fija
(como superusuario) y al final la vuelve a la real.

Cerrar los importadores (15/12, 84 pruebas): `cob_cerrar_importacion` solo para quien tiene
`gestiona_coberturas` (un admin sin el permiso, un empleado, el médico, un inactivo y anon no); nombres
inválidos; una sola vez (el segundo intento, de la misma u otra persona, da `importacion_ya_cerrada` y no
cambia quién ni cuándo); cerrada, `cob_importar_pedidos` y `cob_importar_padron` rechazan el lote
entero con `importacion_cerrada` (válido, ya importado, mitad bueno y mitad malo, vacío, de más de 100)
sin escribir en ninguna tabla `cob_*`, y el permiso se sigue controlando primero; cerrar una no cierra
la otra y el alta manual sigue andando; la tabla de cierres se lee solo con el permiso, no se escribe
directo y no se edita, borra ni vacía (ni como superusuario); el procedimiento documentado para reabrir
(Sistemas) funciona y deja los disparadores activos; y el orden contra un lote en curso (candado
compartido al importar, exclusivo al cerrar). **Límite:** PGlite tiene una sola conexión, así que la
carrera entre un lote real y el cierre no se prueba con dos conexiones: se prueba qué candado toma cada
uno (el orden lo da Postgres).

**Límite de los recibos:** PGlite no trae el Storage de Supabase. La prueba arma
dos tablas de mentira (`storage.buckets` y `storage.objects`) para comprobar la
lógica de las políticas de los archivos, pero **no prueba el servicio de Storage
de verdad** (subir, bajar y borrar un PDF real). Eso hay que probarlo en un
proyecto de Supabase de pruebas antes de usarlo con recibos reales.

**Límite de la mensajería:** PGlite tampoco trae el esquema `realtime`. La prueba
arma uno de mentira: la tabla `realtime.messages` (con RLS), `realtime.send()`
(que inserta ahí, como lo hace Supabase) y `realtime.topic()`, que en Supabase
devuelve el canal al que se une la conexión y acá lee un parámetro
(`realtime.topic`) que la prueba setea antes de consultar. Comprueba a qué
canales avisa la base y qué políticas dejan leer cada canal, pero **no prueba el
servicio Realtime de verdad** (websocket, unirse a un canal privado, que el
aviso llegue al navegador). Eso se prueba en la base de pruebas con dos
navegadores.

Ente y entidad (16/12, migración `20261216180000_coberturas_ente_entidad`; todo inventado): la migración
de datos sobre una base con afiliados viejos (OSFOT, OSCEP, OSYC, EMINENTE, OSMITA, sin obra social y otras con
su nombre anotado en notas, sin repetir ni cortar), que la obra social anterior no se borre, que el check
admita exactamente los 8 pares, los dos vacíos y OSMITA sin ente (45 cruces, contra la función de las RPC),
`cob_guardar_afiliado` (los dos o ninguno, edición que conserva, OSMITA sin ente que ya venía así), los dos
importadores (solo al crear o con los dos vacíos), `ente` y `entidad` en la bandeja de pedidos y en la bandeja y
el detalle del médico, y los accesos.

Control de la droga del pedido (17/12, migraciones `20261217120000_coberturas_control_droga` y `20261217140000_coberturas_control_droga_revisar`; todo inventado): tabla compartida de 228 pares con propiedad 0 falsas autorizadas, estado `a_revisar` y motivo `droga_y_texto` al contradecirse vademécum y descripción, dosis sin unidad, unidades equivalentes, paréntesis, dos drogas en un renglón, lista cerrada de sales, formas/vías/talle contradictorios, `cob_controlar_medicacion`, persistencia idéntica en `cob_crear_pedido`, constraints de coherencia y filtro/conteo en `cob_bandeja_pedidos`.

Control de dosis y cobertura en días (17/12, migración `20261217160000_coberturas_control_dosis`; todo inventado): campos estructurados en formularios y pedidos (`comprimidos`, `ml`, `ui`, `mg`, `mcg`, `unidades`, concentración `mg`/`mcg`/`g`/`ui_ml` y `a_demanda`), conversión pura (`cob_dosis_total_en_unidad`), jarabe 120 ml a 2 ml/día = 60 días (1 frasco indiviso OK, 2 frascos exceso, pedido a los 30 días anticipado, borde exacto del margen de 10 días), comprimidos con cambio de caja y de mg, insulinas `ml × UI/ml`, pedido en curso, datos para el médico en `cob_formulario_detalle`, validaciones estrictas y persistencia en `cob_crear_pedido`.

Asignar tareas con permiso (17/12, migración `20261220120000_tareas_asignadores`; todo inventado, 134 pruebas): el permiso `asigna_tareas` (apagado por defecto, nadie se lo da a sí mismo, altas y bajas en `permiso_eventos`) y la lista de personas por asignador (`tarea_asignables`: se lee solo la propia o, un admin, todas; nadie escribe directo, ni un admin). `guardar_asignables` solo para admin: lista vacía, nula, repetida, con nulos, inexistente, con el propio asignador, de más de 200 o sobre un perfil inexistente se rechazan con su código; reemplaza la lista entera conservando a quien sigue, si falla queda la anterior, apagar vacía la lista y no anota eventos de más. `crear_tareas`: sin permiso `no_autorizado`; a una persona de la lista sí; a otra, a una mezcla o a sí mismo `asignado_no_permitido` y ninguna fila nueva; a una inactiva `asignados_invalidos`; las validaciones de título y plazo conservan su orden; un admin sigue asignando a cualquiera; queda una sola `crear_tareas`. Quien asignó ve su tarea, su historial y su chat y ninguna ajena (ni de la misma persona si la creó un admin u otro asignador), no puede anular, completar, bloquear, cambiar plazo ni empresa ni habilitar vencidas, escribe en el chat del lado admin (no en anuladas ni ajenas), recibe el timbre con solo `{tipo, id}` (sin repetirlo a un admin creador), sube y lee adjuntos de su chat (los de hora extra siguen igual), marca solo `visto_por_asignador_en` (el admin solo el suyo) y, si es también el asignado, manda el lado de la persona asignada. `personas_asignables` (su lista más las de tareas que creó, `asignable = false` si ya no están) y `suscripciones_de_tarea` (solo quien la creó, dentro de 10 minutos, con la asignada activa y actualizando `ultimo_uso_en`; `suscripciones_de` sigue solo de admins). Con el permiso retirado, la cuenta inactiva o un ex admin sin el permiso no crea, no lee y no escribe; si se lo vuelven a dar, vuelve a ver lo que creó.

Inasistencias (21/12, migración `20261223120000_inasistencias`; todo inventado, 255 pruebas): tablas `inasistencias`, `inasistencia_archivos` e `inasistencia_eventos` con RLS (solo lectura: el dueño activo y cualquier admin activo; un externo, un inactivo y un admin inactivo no ven nada; archivos y eventos inmutables, también como superusuario), bucket privado `certificados` (se sube solo a la carpeta propia con la ruta exacta y solo un interno activo; se lee si el archivo está en un aviso que se puede ver o es propio y todavía sin registrar (quien subió y deja de ser admin ya no lo lee); sin update ni delete), `avisar_inasistencia` (propia o, un admin, por otro interno activo; fechas de 30 días atrás a 1 año adelante y hasta 60 días con bordes exactos; los 8 motivos; comentario obligatorio con `otro` y máximo 500; archivos: forma, existencia, dueño, usado, 4 MB y tope de 5), superposición (cuentan avisada, justificada y no justificada; una cancelada no bloquea; candado por persona), `agregar_certificado_inasistencia` (tope de 5 en total, apaga el pedido de certificado, no sobre una cancelada), `resolver_inasistencia` (solo admin, nunca la propia, motivo para no justificada y para cambiar una decisión, mismo estado y cancelada dan `transicion_invalida`, historial con los dos eventos), `pedir_certificado_inasistencia`, `cancelar_inasistencia` (el dueño solo si está avisada; un admin con motivo), el mismo `inasistencia_no_encontrada` para un aviso ajeno y uno inexistente, `inasistencias_dias` (sin canceladas y sin motivo, comentario ni archivos; un empleado solo lo suyo), `inasistencia_suscripciones` (solo quien actuó en los últimos 10 minutos: el dueño avisa a los admins menos él, un admin ajeno al dueño), el timbre `{tipo:'inasistencia', id}` a `u:<dueño>` y `admins` sin texto, y el prefijo `inasistencia:` de `avisos_leidos` sin perder los anteriores.

Permisos por horas (23/12, migración `20261229120000_permisos_horas`; todo inventado, 221 pruebas): tablas `permisos_horas`, `permiso_horas_archivos` y `permiso_horas_eventos` con RLS (solo lectura: el dueño activo y cualquier admin activo; archivos y eventos inmutables), `pedir_permiso_horas` (propio o, un admin, por otro interno activo; fecha de 30 días atrás a 365 adelante; al menos 15 minutos en minutos enteros; los motivos y el comentario de inasistencias; choca con otro permiso pendiente o aprobado, tocarse en el borde vale, y con una falta no cancelada), comprobantes en el bucket `certificados` (un archivo usado en un permiso no entra en una falta y al revés; se repite del lado de las faltas lo que cambió en las dos funciones reemplazadas), `resolver_permiso_horas` (nunca el propio; motivo para rechazar y para cambiar la decisión; un rechazado no se reaprueba pisando otro), `pedir_comprobante_permiso`, `agregar_comprobante_permiso`, `cancelar_permiso_horas` (el dueño: pendiente siempre, aprobado solo antes de que empiece; un admin ajeno, con motivo), el mismo `permiso_no_encontrado` para uno ajeno y uno inexistente, `permisos_horas_dias` (solo aprobados, sin motivo ni archivos), push acotado, timbre `{tipo:'inasistencia', id}` y clave `inasistencia:permiso-<id>:…` en `avisos_leidos`.

Avisos directos (22/12, migración `20261227120000_avisos_directos`; todo inventado, 312 pruebas): avisos privados de una persona a otra, que pueden llevar datos de salud. Las tablas `avisos_directos*`, el bucket privado `avisos-directos` y cada RPC, contra un admin ajeno, un empleado, la otra pareja, un inactivo, un externo y `anon` (ningún admin ve avisos ajenos; los pares no se leen; nadie escribe directo; nada se edita, borra ni vacía, tampoco como superusuario), crear solo con el par, confirmar, decidir (`aprobado` o `rechazado`, una sola vez), responder y anular con cada código y en los dos órdenes, novedades y `marcar_leido` con una hora anterior a la respuesta, archivos (dueño, usado, tipo, 4 MB, 5 en el aviso y 1 por respuesta), sacar el par o desactivar a una parte, campana y listado (pendientes primero, estado de pantalla, día de Argentina, páginas de 20, `%`, `_` y tildes, solo avisos propios), que `buscar()` no los devuelva, suscripciones push dentro de 10 minutos (también tras una segunda respuesta) y el timbre `{tipo:'aviso_directo', id}` solo a las dos partes. PGlite tiene una sola conexión: las carreras se prueban en secuencia y comprobando que las RPC toman la fila con la ayuda que usa `for update`, no con dos sesiones a la vez.

Importador con varios ítems (migración `20261226120000_coberturas_importar_items`; todo inventado):
`items_adicionales` en orden, `cantidad_texto`, `cobertura_auditoria`, anulados solo con motivo, validación
atómica en la base, `cantidad_texto` en la bandeja y su limpieza al cambiar la cantidad.

Vacaciones (28/12, migración `20261228120000_vacaciones`; todo inventado, 346 pruebas, con "hoy" fijado en 2031): las 5 tablas `vacaciones_*` con RLS (solo lectura: el dueño activo y cualquier admin activo; ajustes y eventos inmutables, también como superusuario), las 9 RPC (security definer, sin `anon`) probadas contra dueño, otro empleado, admin, admin sobre sí mismo, inactivo, externo, admin inactivo y `anon`, con la base sin cambios después de cada error; `vacaciones_anio` y `vacaciones_dias_ley` en cada borde; días trabajados (lunes a viernes, horario con su vigencia, feriados, excepciones, inasistencias justificadas y no justificadas, carga a mano y vuelta al cálculo); saldo al pedir, cargar, aprobar, rechazar y cancelar, saldo negativo y sin fecha de ingreso; superposición; períodos con hoy en 30/9, 1/10, 31/12 y 1/1; candado por persona (por lectura del código: PGlite no tiene concurrencia real); push acotado, timbre `{tipo:'vacaciones', id}` y el prefijo `vacaciones:` de `avisos_leidos`.

Vacaciones, años justos y convenio (28/12, migración `20261231120000_vacaciones_convenio`; todo inventado): la escala con 5, 10 y 20 años justos y un día menos, `guardar_convenio_vacaciones` contra empleado, admin sobre sí mismo, inactivo y `anon`, los domingos en cada tramo (con menos de 7 días, ninguno), el saldo que controla los pedidos, sacar la marca con días ya aprobados y el historial. El 28/12 se corrigieron, con el OK del usuario, tres controles de `vacaciones_dias_ley` que esperaban el tramo anterior con los años justos.

Cómo correrla (en una carpeta aparte, para no instalar nada en el proyecto):

```
npm i @electric-sql/pglite
cp <proyecto>/pruebas/permisos/probar.mjs .
node probar.mjs <proyecto>/supabase/migrations
```

Vacaciones sin fecha de ingreso (29/12, migración `20270102120000_vacaciones_sin_ingreso`; todo inventado): se pide, se aprueba y se carga por otro sin saldo que controlar; fechas, superposición y permisos no cambian; al cargar la fecha, lo concedido se descuenta y lo pendiente vuelve a controlar el saldo.

Acuerdo con el médico (01/01, migración `20270101120000_coberturas_acuerdo_medico`; todo inventado, 55 pruebas):
`cob_acordar_con_medico` solo con `gestiona_coberturas`, validaciones de claves, monto, detalle, fecha y montos
SUR, estados permitidos, importados cerrados, exige una cotización cargada, deja droguería y cotización en null,
CHECK de coherencia, evento, bandeja (muestra "Acuerdo con el médico", nunca el detalle) y después disponible y
dispensado.

Repartir entre droguerías (01/01, migración `20270101140000_coberturas_repartir_droguerias`; todo inventado, 91 pruebas):
`cob_repartir_adjudicacion` solo con `gestiona_coberturas`, todos los ítems una vez, cotizaciones del pedido con precio
para cada ítem, al menos dos droguerías, motivo si no va al precio más bajo, estados e importados cerrados, SUR
precargado y manual, tope del importe, evento sin medicamentos, CHECKs y bandeja (nombres unidos y búsqueda; los
pedidos normales y con acuerdo quedan igual).

Resultado esperado: `4370 pruebas OK, 0 fallas`.

Correrla cada vez que se agregue una migración que toque políticas o funciones.
