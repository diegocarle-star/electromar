// Prueba de permisos: arma una base Postgres en memoria (PGlite), aplica las
// migraciones en orden y comprueba quién puede ver y hacer qué.
// No toca Supabase. Uso: node probar.mjs <carpeta de migraciones>
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const db = new PGlite();
let pruebas = 0;
let fallas = 0;
const ok = (c, m) => {
  pruebas++;
  if (!c) fallas++;
  console.log((c ? "OK    " : "FALLA ") + m);
};

// Lo mínimo de Supabase que usan las migraciones: roles, auth.users y auth.uid().
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant usage on schema public to authenticated, anon;
  create function public.rls_auto_enable() returns void language sql as $$ select 1 $$;
`);

// Storage de mentira: PGlite no trae el esquema "storage" de Supabase. Estas
// dos tablas alcanzan para que la migración de recibos se aplique y para
// probar la LÓGICA de sus políticas (quién lee, sube y borra cada archivo).
// No prueba el servicio de Storage de verdad: eso sigue sin probar.
await db.exec(`
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id), name text,
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated, anon;
  grant select, insert, update, delete on storage.objects to authenticated, anon;
`);

// Realtime de mentira: PGlite no trae el esquema "realtime" de Supabase. Estas
// piezas alcanzan para probar la LÓGICA de la mensajería de Consultas: a qué
// canales avisa la base y quién puede leer cada canal (políticas). No prueba el
// servicio Realtime de verdad (websocket, autorización al unirse al canal).
//  - realtime.messages: la tabla donde Supabase deja los avisos de broadcast.
//  - realtime.topic(): en Supabase devuelve el canal al que se está uniendo la
//    conexión. Acá lee un GUC que la prueba setea antes de consultar.
//  - realtime.send(): lo llama la base (security definer), no el usuario.
//  - Grants como en Supabase: authenticated lee e inserta; lo que frena el
//    insert es RLS (no hay política), no la falta de permiso.
await db.exec(`
  create schema realtime;
  create table realtime.messages (
    id bigint generated always as identity primary key,
    topic text not null, extension text not null, event text,
    payload jsonb, private boolean default false,
    inserted_at timestamptz not null default now()
  );
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$
    select nullif(current_setting('realtime.topic', true), '')
  $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql security definer set search_path = '' as $$
    insert into realtime.messages (topic, extension, event, payload, private)
    values (topic, 'broadcast', event, payload, private)
  $$;
  grant usage on schema realtime to authenticated, anon;
  grant select, insert on realtime.messages to authenticated;
`);

const archivos = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const aplicar = async (f) => {
  await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  console.log("\n-- aplicada " + f);
};
const hasta = async (nombre) => {
  if (!archivos.some((f) => f.includes(nombre))) return;
  while (archivos.length) {
    const f = archivos.shift();
    await aplicar(f);
    if (f.includes(nombre)) return;
  }
};

const U = {
  admin: "00000000-0000-0000-0000-00000000000a",
  laura: "00000000-0000-0000-0000-00000000000b",
  nuevo: "00000000-0000-0000-0000-00000000000c",
  inactivo: "00000000-0000-0000-0000-00000000000d",
};
// Ejecuta una consulta como lo haría el portal: con el rol y el usuario de la sesión.
async function como(rol, uid, sql, params = []) {
  await db.exec(`set role ${rol}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  try {
    return { rows: (await db.query(sql, params)).rows };
  } catch (e) {
    return { error: e.message, rows: [] };
  } finally {
    await db.exec("reset role");
  }
}
const usuario = (uid, sql, params) => como("authenticated", uid, sql, params);
const slugs = (r) => r.rows.map((x) => x.slug).sort().join(",");
const H = "select slug from public.herramientas";

// =====================================================================
// 1) Antes de los enlaces generales
// =====================================================================
await hasta("planilla_facturas");
await db.exec(`
  insert into auth.users (id, email) values
    ('${U.admin}','admin@portal.interno'), ('${U.laura}','laura@portal.interno'),
    ('${U.nuevo}','nuevo@portal.interno'), ('${U.inactivo}','inactivo@portal.interno');
  update public.perfiles set activo = true where id in ('${U.admin}','${U.laura}','${U.nuevo}');
  update public.perfiles set rol = 'admin' where id = '${U.admin}';
  insert into public.perfil_herramientas select '${U.laura}', id from public.herramientas where slug = 'convertidor';
  insert into public.perfil_herramientas select '${U.inactivo}', id from public.herramientas where slug = 'convertidor';
`);
ok(slugs(await usuario(U.laura, H)) === "convertidor", "antes: laura ve solo el convertidor que tiene asignado");

// =====================================================================
// 2) Enlaces generales (para_todos)
// =====================================================================
await hasta("enlaces_generales");
ok(slugs(await usuario(U.laura, H)) === "convertidor,dudas-infomedical", "laura ve lo asignado + el enlace general");
ok(slugs(await usuario(U.nuevo, H)) === "dudas-infomedical", "usuario activo sin nada asignado ve solo el enlace general");
ok(slugs(await usuario(U.inactivo, H)) === "", "usuario INACTIVO no ve nada (ni lo general)");
let r = await como("anon", null, H);
ok(!!r.error, "sin sesión no ve nada: " + r.error);
ok(slugs(await usuario(U.admin, H)) === "convertidor,convertidor-portal,dudas-infomedical,facturas,facturas-portal,horas-extra", "admin ve todo, incluida horas-extra desactivada");
r = await usuario(U.laura, "update public.herramientas set para_todos = true where slug = 'facturas-portal' returning slug");
ok(r.rows.length === 0, "laura NO puede marcar para_todos");
r = await usuario(U.laura, "update public.herramientas set activa = true, destino = 'https://example.com' where slug = 'horas-extra' returning slug");
ok(r.rows.length === 0, "laura NO puede activar horas-extra");
r = await usuario(U.laura, "insert into public.herramientas (slug,nombre,tipo,para_todos) values ('truco','Truco','enlace',true)");
ok(!!r.error, "laura NO puede crear herramientas");
r = await usuario(U.nuevo, "insert into public.uso_herramientas (herramienta_id) select id from public.herramientas where slug='dudas-infomedical'");
ok(!r.error, "usuario activo puede registrar uso del enlace general");
r = await usuario(U.admin, "update public.herramientas set destino = 'https://forms.gle/ejemplo', activa = true where slug = 'horas-extra' returning slug");
ok(r.rows.length === 1, "admin puede cargar el link y activar horas-extra");
ok(slugs(await usuario(U.nuevo, H)) === "dudas-infomedical,horas-extra", "al activarla, todos los activos ven horas-extra");
ok(slugs(await usuario(U.inactivo, H)) === "", "el inactivo sigue sin ver nada");

// =====================================================================
// 3) Convertidor integrado
// =====================================================================
await hasta("convertidor_integrado");
ok(slugs(await usuario(U.admin, H)) === "convertidor-portal,dudas-infomedical,facturas,facturas-portal,horas-extra", "admin ya no ve el enlace viejo al convertidor");
ok(slugs(await usuario(U.laura, H)) === "dudas-infomedical,horas-extra", "quien tenía solo el enlace viejo no recibe el nuevo automáticamente");
r = await db.query("select nombre, orden from public.herramientas where slug = 'convertidor-portal'");
ok(r.rows[0].nombre === "Convertidor Farmanexus a Presmed" && r.rows[0].orden === 10, "el convertidor integrado quedó con el nombre definitivo");
r = await db.query("select count(*)::int n from public.perfil_herramientas ph left join public.herramientas h on h.id = ph.herramienta_id where h.id is null");
ok(r.rows[0].n === 0, "no quedaron asignaciones huérfanas");

// =====================================================================
// 4) Capacitaciones
// =====================================================================
await hasta("capacitaciones");
const GUARDAR = "select public.guardar_capacitacion($1::bigint, $2::jsonb) as id";
const RESPONDER = "select public.responder_capacitacion($1::bigint, $2::jsonb) as r";
const ficha = (extra = {}) => ({
  titulo: "Cómo pedirle un resumen a la IA",
  descripcion: "Video de ejemplo.",
  video_id: "abcDEF123_-",
  publicada: false,
  orden: 10,
  preguntas: [
    { enunciado: "¿Qué conviene darle a la IA?", opciones: ["Contexto", "Nada", "Datos de afiliados"], correcta: 0 },
    { enunciado: "¿Hay que revisar lo que responde?", opciones: ["No", "Sí, siempre"], correcta: 1 },
  ],
  ...extra,
});

ok(slugs(await usuario(U.nuevo, H)).includes("capacitaciones"), "todos los activos ven 'Capacitaciones' en el inicio");

// -- solo el admin crea
r = await usuario(U.laura, GUARDAR, [null, JSON.stringify(ficha())]);
ok(/solo_admin/.test(r.error ?? ""), "laura NO puede crear capacitaciones con la función");
r = await usuario(U.laura, "insert into public.capacitaciones (titulo, video_id) values ('Truco', 'abcDEF123_-')");
ok(!!r.error, "laura NO puede crear capacitaciones escribiendo en la tabla");
r = await como("anon", null, GUARDAR, [null, JSON.stringify(ficha())]);
ok(!!r.error, "sin sesión no se puede llamar a guardar_capacitacion");
r = await usuario(U.admin, GUARDAR, [null, JSON.stringify(ficha())]);
ok(!r.error && r.rows[0].id > 0, "admin crea una capacitación en borrador " + (r.error ?? ""));
const ID = r.rows[0]?.id;

// -- borrador: invisible para empleados
r = await usuario(U.laura, "select id from public.capacitaciones");
ok(r.rows.length === 0, "laura NO ve el borrador");
r = await usuario(U.laura, "select id from public.capacitacion_preguntas");
ok(r.rows.length === 0, "laura NO ve las preguntas del borrador");
r = await usuario(U.laura, "select id from public.capacitacion_opciones");
ok(r.rows.length === 0, "laura NO ve las opciones del borrador");
r = await usuario(U.laura, RESPONDER, [ID, "{}"]);
ok(/no_disponible/.test(r.error ?? ""), "laura NO puede responder un borrador");

// -- validaciones y "todo o nada"
r = await usuario(U.admin, GUARDAR, [ID, JSON.stringify(ficha({ preguntas: [ficha().preguntas[0], { enunciado: "Mal armada", opciones: ["Una sola"], correcta: 0 }] }))]);
ok(/opciones_invalidas/.test(r.error ?? ""), "rechaza una pregunta con una sola opción");
r = await db.query("select count(*)::int n from public.capacitacion_preguntas where capacitacion_id = $1", [ID]);
ok(r.rows[0].n === 2, "si el guardado falla, el cuestionario anterior queda intacto (todo o nada)");
r = await usuario(U.admin, GUARDAR, [ID, JSON.stringify(ficha({ preguntas: [{ enunciado: "Sin correcta", opciones: ["A", "B"], correcta: 5 }] }))]);
ok(/opciones_invalidas/.test(r.error ?? ""), "rechaza una pregunta cuya correcta no existe");
r = await usuario(U.admin, GUARDAR, [null, JSON.stringify(ficha({ video_id: "https://malo.com/x" }))]);
ok(!!r.error, "rechaza un video que no es un identificador de YouTube");
r = await usuario(U.admin, GUARDAR, [999999, JSON.stringify(ficha())]);
ok(/no_existe/.test(r.error ?? ""), "editar una capacitación que no existe da error");

// -- publicar
r = await usuario(U.admin, GUARDAR, [ID, JSON.stringify(ficha({ publicada: true }))]);
ok(!r.error && r.rows[0].id === ID, "admin publica (edita la misma capacitación)");
r = await usuario(U.laura, "select id, titulo from public.capacitaciones");
ok(r.rows.length === 1, "laura ahora ve la capacitación publicada");
const preguntas = (await usuario(U.laura, "select id from public.capacitacion_preguntas order by orden")).rows.map((x) => x.id);
ok(preguntas.length === 2, "laura ve las 2 preguntas");
const opciones = (await usuario(U.laura, "select id, pregunta_id, texto from public.capacitacion_opciones order by pregunta_id, orden")).rows;
ok(opciones.length === 5, "laura ve las 5 opciones");
r = await usuario(U.laura, "select * from public.capacitacion_correctas");
ok(r.rows.length === 0, "laura NO puede leer las respuestas correctas");
r = await usuario(U.admin, "select * from public.capacitacion_correctas");
ok(r.rows.length === 2, "admin sí lee las respuestas correctas (para el editor)");
r = await usuario(U.inactivo, "select id from public.capacitaciones");
ok(r.rows.length === 0, "usuario inactivo no ve capacitaciones");
r = await como("anon", null, "select id from public.capacitaciones");
ok(!!r.error, "sin sesión no se ven capacitaciones");

// -- responder
const de = (pid, texto) => opciones.find((o) => o.pregunta_id === pid && o.texto === texto).id;
const bien = { [preguntas[0]]: de(preguntas[0], "Contexto"), [preguntas[1]]: de(preguntas[1], "Sí, siempre") };
const mitad = { [preguntas[0]]: de(preguntas[0], "Contexto"), [preguntas[1]]: de(preguntas[1], "No") };
r = await usuario(U.laura, RESPONDER, [ID, JSON.stringify({ [preguntas[0]]: bien[preguntas[0]] })]);
ok(/faltan_respuestas/.test(r.error ?? ""), "no se puede enviar con preguntas sin responder");
r = await usuario(U.laura, RESPONDER, [ID, JSON.stringify(mitad)]);
ok(r.rows[0]?.r.correctas === 1 && r.rows[0]?.r.total === 2, "laura responde 1 bien y 1 mal: 1 de 2");
ok(r.rows[0]?.r.detalle?.[1]?.acerto === false && r.rows[0]?.r.detalle?.[1]?.correcta === bien[preguntas[1]], "el resultado dice cuál falló y cuál era la correcta");
r = await usuario(U.laura, RESPONDER, [ID, JSON.stringify(bien)]);
ok(r.rows[0]?.r.correctas === 2, "segundo intento, todo bien: 2 de 2");
r = await usuario(U.nuevo, RESPONDER, [ID, JSON.stringify({ [preguntas[0]]: bien[preguntas[1]], [preguntas[1]]: 123456 })]);
ok(r.rows[0]?.r.correctas === 0, "opciones de otra pregunta o inventadas cuentan como mal");
r = await usuario(U.inactivo, RESPONDER, [ID, JSON.stringify(bien)]);
ok(/no_autorizado/.test(r.error ?? ""), "usuario inactivo no puede responder");
r = await como("anon", null, RESPONDER, [ID, JSON.stringify(bien)]);
ok(!!r.error, "sin sesión no se puede responder");

// -- intentos
r = await usuario(U.laura, "select autor_usuario, autor_nombre, correctas, total from public.capacitacion_intentos order by id");
ok(r.rows.length === 2 && r.rows[0].autor_usuario === "laura", "laura ve sus 2 intentos, anotados a su nombre");
r = await usuario(U.nuevo, "select id from public.capacitacion_intentos");
ok(r.rows.length === 1, "otro usuario ve solo el suyo");
r = await usuario(U.admin, "select id from public.capacitacion_intentos");
ok(r.rows.length === 3, "admin ve los intentos de todos");
r = await usuario(U.laura, `insert into public.capacitacion_intentos (capacitacion_id, perfil_id, correctas, total) values (${ID}, '${U.laura}', 2, 2)`);
ok(!!r.error, "laura NO puede inventarse un intento");
r = await usuario(U.laura, "update public.capacitacion_intentos set correctas = total");
ok(!!r.error, "laura NO puede corregirse la nota");
r = await usuario(U.laura, "delete from public.capacitacion_intentos");
ok(!!r.error, "laura NO puede borrar intentos");

// -- editar el cuestionario no toca los intentos ya hechos
r = await usuario(U.admin, GUARDAR, [ID, JSON.stringify(ficha({ publicada: true, preguntas: [ficha().preguntas[0]] }))]);
r = await db.query("select count(*)::int n from public.capacitacion_intentos where capacitacion_id = $1", [ID]);
ok(r.rows[0].n === 3, "editar el cuestionario conserva los intentos anteriores");
r = await usuario(U.laura, RESPONDER, [ID, JSON.stringify(bien)]);
ok(/faltan_respuestas/.test(r.error ?? ""), "responder con preguntas viejas (cuestionario cambiado) pide volver a cargar");

// -- freno de abuso
const p1 = (await usuario(U.nuevo, "select id from public.capacitacion_preguntas")).rows[0].id;
let ultimo;
for (let i = 0; i < 31; i++) ultimo = await usuario(U.nuevo, RESPONDER, [ID, JSON.stringify({ [p1]: 1 })]);
ok(/demasiados_intentos/.test(ultimo.error ?? ""), "corta después de 30 intentos en una hora");

// -- borrar usuario y borrar capacitación
await db.exec(`delete from auth.users where id = '${U.laura}'`);
r = await db.query("select count(*)::int n from public.capacitacion_intentos where autor_usuario = 'laura' and perfil_id is null");
ok(r.rows[0].n === 2, "si se borra el usuario, sus intentos quedan con su nombre");
r = await usuario(U.nuevo, "delete from public.capacitaciones returning id");
ok(r.rows.length === 0, "un usuario común NO puede borrar capacitaciones");
r = await usuario(U.admin, "delete from public.capacitaciones where id = $1 returning id", [ID]);
ok(r.rows.length === 1, "admin puede borrar una capacitación");
r = await db.query("select (select count(*) from public.capacitacion_preguntas)::int p, (select count(*) from public.capacitacion_opciones)::int o, (select count(*) from public.capacitacion_correctas)::int c, (select count(*) from public.capacitacion_intentos)::int i");
ok(r.rows[0].p === 0 && r.rows[0].o === 0 && r.rows[0].c === 0 && r.rows[0].i === 0, "al borrarla se va todo lo suyo (preguntas, opciones, correctas, intentos)");

// =====================================================================
// 5) Inicio minimalista (no cambia permisos)
// =====================================================================
await hasta("inicio_minimalista");
r = await db.query("select count(*)::int n from public.herramientas where descripcion is not null");
ok(r.rows[0].n === 0, "inicio minimalista: las herramientas quedaron sin descripción");
ok(slugs(await usuario(U.nuevo, H)) === "capacitaciones,dudas-infomedical,horas-extra", "y cada uno sigue viendo lo mismo que antes");

// =====================================================================
// 6) Recibos de sueldo
// =====================================================================
await hasta("recibos");
Object.assign(U, {
  admin2: "00000000-0000-0000-0000-00000000000e",
  liq: "00000000-0000-0000-0000-00000000000f", // carga recibos, NO es admin
  ana: "00000000-0000-0000-0000-000000000010",
  beto: "00000000-0000-0000-0000-000000000011",
  temporal: "00000000-0000-0000-0000-000000000012",
});
await db.exec(`
  insert into auth.users (id, email) values
    ('${U.admin2}','admin2@portal.interno'), ('${U.liq}','liquidacion@portal.interno'),
    ('${U.ana}','ana@portal.interno'), ('${U.beto}','beto@portal.interno'),
    ('${U.temporal}','temporal@portal.interno');
  update public.perfiles set activo = true where id in ('${U.admin2}','${U.liq}','${U.ana}','${U.beto}','${U.temporal}');
  update public.perfiles set rol = 'admin' where id = '${U.admin2}';
`);
const cuenta = async (uid, tabla) => (await usuario(uid, `select count(*)::int n from ${tabla}`)).rows[0]?.n;
const DAR = (a, valor = true) => `update public.perfiles set carga_recibos = ${valor} where id = '${a}' returning id`;

// -- el permiso "Puede cargar recibos"
r = await usuario(U.ana, DAR(U.ana));
ok(r.rows.length === 0, "ana NO puede darse el permiso de cargar recibos");
r = await usuario(U.admin, DAR(U.liq));
ok(r.rows.length === 1, "un admin le da el permiso a otra persona (liquidación)");
r = await usuario(U.admin, DAR(U.admin));
ok(r.rows.length === 1, "un admin puede darse el permiso a sí mismo " + (r.error ?? ""));
r = await usuario(U.admin2, DAR(U.admin, false));
ok(r.rows.length === 1, "otro admin se lo puede sacar");
r = await usuario(U.liq, DAR(U.ana));
ok(r.rows.length === 0, "quien carga recibos (sin ser admin) NO puede dar el permiso");
r = await usuario(U.admin2, "select valor, perfil_usuario, cambiado_por_usuario from public.permiso_eventos order by id");
ok(
  r.rows.length === 3 && r.rows[0].perfil_usuario === "liquidacion" && r.rows[0].cambiado_por_usuario === "admin" &&
    r.rows[1].perfil_usuario === "admin" && r.rows[1].cambiado_por_usuario === "admin" && r.rows[1].valor === true &&
    r.rows[2].cambiado_por_usuario === "admin2" && r.rows[2].valor === false,
  "cada cambio queda anotado (también el de un admin a sí mismo): a quién, quién lo hizo y si se dio o se sacó",
);
ok((await cuenta(U.ana, "public.permiso_eventos")) === 0 && (await cuenta(U.liq, "public.permiso_eventos")) === 0, "el registro de permisos lo leen solo los admins");
r = await usuario(U.admin, "delete from public.permiso_eventos");
ok(!!r.error, "ni un admin puede borrar el registro de permisos");
r = await usuario(U.admin, "update public.permiso_eventos set valor = true");
ok(!!r.error, "ni un admin puede editar el registro de permisos");
r = await usuario(U.admin, "insert into public.permiso_eventos (permiso, valor) values ('carga_recibos', true)");
ok(!!r.error, "ni un admin puede inventar filas en el registro de permisos");

// -- lista de personas para asignar
const EMPLEADOS = "select usuario from public.empleados_para_recibos()";
r = await usuario(U.liq, EMPLEADOS);
ok(r.rows.some((x) => x.usuario === "ana") && r.rows.some((x) => x.usuario === "inactivo"), "quien carga recibos recibe la lista de personas");
ok((await cuenta(U.liq, "public.perfiles")) === 1, "pero NO lee la tabla de perfiles (solo su propia fila)");
r = await usuario(U.ana, EMPLEADOS);
ok(/sin_permiso/.test(r.error ?? ""), "ana NO puede pedir la lista de personas");
r = await usuario(U.admin, EMPLEADOS);
ok(/sin_permiso/.test(r.error ?? ""), "un admin sin el permiso tampoco (por esa función)");

// -- lotes
const LOTE = "insert into public.recibo_lotes (periodo, tipo) values ($1, $2) returning id";
r = await usuario(U.ana, LOTE, ["2026-10-01", "mensual"]);
ok(!!r.error, "ana NO puede crear un lote");
r = await usuario(U.admin, LOTE, ["2026-10-01", "mensual"]);
ok(!!r.error, "un admin sin el permiso NO puede crear un lote");
r = await usuario(U.liq, LOTE, ["2026-10-01", "mensual"]);
ok(r.rows.length === 1, "liquidación crea el lote de octubre " + (r.error ?? ""));
const L = r.rows[0]?.id;
r = await usuario(U.liq, LOTE, ["2026-10-15", "mensual"]);
ok(!!r.error, "el período tiene que ser el día 1 del mes");
r = await usuario(U.liq, LOTE, ["2026-10-01", "mensual"]);
ok(!!r.error, "no se puede duplicar un lote (mismo período y tipo)");
r = await usuario(U.liq, "insert into public.recibo_lotes (periodo, tipo, estado) values ('2026-11-01', 'mensual', 'publicado')");
ok(!!r.error, "no se puede crear un lote ya publicado");
r = await usuario(U.liq, `update public.recibo_lotes set estado = 'publicado' where id = ${L}`);
ok(!!r.error, "no se puede publicar a mano: solo con publicar_lote");

// -- archivos (Storage de mentira: prueba la lógica de las políticas)
const uuid = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ruta = (lote, n) => `lotes/${lote}/${uuid(n)}.pdf`;
const SUBIR = "insert into storage.objects (bucket_id, name) values ('recibos', $1)";
const ARCHIVOS = "select name from storage.objects where bucket_id = 'recibos' order by name";
const BORRAR_ARCHIVO = "delete from storage.objects where bucket_id = 'recibos' and name = $1 returning name";
const nombres = (x) => x.rows.map((f) => f.name).join(",");
r = await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'recibos'");
ok(
  r.rows[0]?.public === false && Number(r.rows[0]?.file_size_limit) === 4194304 && r.rows[0]?.allowed_mime_types.join() === "application/pdf",
  "el bucket 'recibos' es privado, con tope de 4 MB y solo PDF",
);
r = await usuario(U.ana, SUBIR, [ruta(L, 1)]);
ok(!!r.error, "ana NO puede subir archivos");
r = await usuario(U.admin, SUBIR, [ruta(L, 1)]);
ok(!!r.error, "un admin sin el permiso NO puede subir archivos");
r = await usuario(U.liq, SUBIR, [ruta(L, 1)]);
ok(!r.error, "liquidación sube un archivo " + (r.error ?? ""));
await usuario(U.liq, SUBIR, [ruta(L, 2)]);
await usuario(U.liq, SUBIR, [ruta(L, 3)]);
r = await usuario(U.liq, SUBIR, [`otra-carpeta/${uuid(9)}.pdf`]);
ok(!!r.error, "no se puede subir fuera de lotes/");
r = await usuario(U.liq, SUBIR, [`lotes/${L}/Perez Juan octubre.pdf`]);
ok(!!r.error, "la ruta no puede llevar el nombre original (puede traer nombre y apellido)");
r = await usuario(U.liq, "update storage.objects set name = name || 'x' where bucket_id = 'recibos' returning name");
ok(r.rows.length === 0, "un archivo subido no se puede pisar ni mover");

// -- recibos en borrador
const RECIBO =
  "insert into public.recibos (lote_id, perfil_id, archivo_path, nombre_original, tamano_bytes) values ($1, $2, $3, $4, $5) returning id";
r = await usuario(U.ana, RECIBO, [L, U.ana, ruta(L, 1), "a.pdf", 52000]);
ok(!!r.error, "ana NO puede cargar recibos");
r = await usuario(U.admin, RECIBO, [L, U.ana, ruta(L, 1), "a.pdf", 52000]);
ok(!!r.error, "un admin sin el permiso NO puede cargar recibos");
r = await usuario(U.liq, RECIBO, [L, U.ana, ruta(L, 1), "ana.pdf", 52000]);
ok(r.rows.length === 1, "liquidación carga el recibo de ana " + (r.error ?? ""));
const RA = r.rows[0]?.id;
const RB = (await usuario(U.liq, RECIBO, [L, U.beto, ruta(L, 2), "beto.pdf", 48000])).rows[0]?.id;
const RS = (await usuario(U.liq, RECIBO, [L, null, ruta(L, 3), "sin-nombre.pdf", 50000])).rows[0]?.id;
ok(!!RB && !!RS, "y el de beto, más uno sin asignar");
r = await usuario(U.liq, RECIBO, [L, U.ana, ruta(L, 4), "otro.pdf", 1000]);
ok(!!r.error, "no puede haber dos recibos de la misma persona en un lote");
r = await usuario(U.liq, RECIBO, [L, null, `lotes/999999/${uuid(4)}.pdf`, "otro.pdf", 1000]);
ok(!!r.error, "la ruta del archivo tiene que ser la de ese lote");
r = await usuario(U.liq, RECIBO, [L, null, ruta(L, 1), "otro.pdf", 1000]);
ok(!!r.error, "un mismo archivo no puede ser de dos recibos");
r = await usuario(U.liq, RECIBO, [L, null, ruta(L, 4), "grande.pdf", 5000000]);
ok(!!r.error, "no se acepta un archivo de más de 4 MB");

ok((await cuenta(U.liq, "public.recibos")) === 3 && nombres(await usuario(U.liq, ARCHIVOS)).split(",").length === 3, "liquidación ve los 3 recibos y los 3 archivos");
ok((await cuenta(U.ana, "public.recibos")) === 0 && (await cuenta(U.ana, "public.recibo_lotes")) === 0, "ana NO ve su recibo mientras el lote está en borrador");
ok(nombres(await usuario(U.ana, ARCHIVOS)) === "", "ni puede bajar el archivo en borrador");
const VISTO = "select public.marcar_recibo_visto($1::uuid) as r";
const DESCARGA = "select public.registrar_descarga($1::uuid)";
r = await usuario(U.ana, VISTO, [RA]);
ok(/no_disponible/.test(r.error ?? ""), "marcar_recibo_visto falla con un recibo en borrador");
r = await usuario(U.liq, `update public.recibos set perfil_id = '${U.nuevo}' where id = '${RS}' returning id`);
ok(r.rows.length === 1, "en borrador se puede asignar un recibo");
r = await usuario(U.liq, `update public.recibos set perfil_id = null where id = '${RS}' returning id`);
ok(r.rows.length === 1, "y volver a dejarlo sin asignar");
r = await usuario(U.liq, "update public.recibos set visto_en = now()");
ok(!!r.error, "nadie cambia visto_en a mano (ni quien carga)");
r = await usuario(U.liq, `update public.recibos set archivo_path = '${ruta(L, 4)}' where id = '${RS}'`);
ok(!!r.error, "ni cambia a mano el archivo de un recibo");

// -- publicar
const PUBLICAR = "select public.publicar_lote($1::bigint) as r";
r = await usuario(U.ana, PUBLICAR, [L]);
ok(/sin_permiso/.test(r.error ?? ""), "ana NO puede publicar");
r = await usuario(U.admin, PUBLICAR, [L]);
ok(/sin_permiso/.test(r.error ?? ""), "un admin sin el permiso NO puede publicar");
const L2 = (await usuario(U.liq, LOTE, ["2026-12-01", "aguinaldo"])).rows[0]?.id;
r = await usuario(U.liq, PUBLICAR, [L2]);
ok(/sin_asignados/.test(r.error ?? ""), "no se publica un lote sin recibos asignados");
r = await usuario(U.liq, PUBLICAR, [999999]);
ok(/no_existe/.test(r.error ?? ""), "publicar un lote que no existe da error");
r = await usuario(U.liq, `delete from public.recibo_lotes where id = ${L2} returning id`);
ok(r.rows.length === 1, "un lote en borrador (vacío) se puede borrar");
r = await usuario(U.liq, PUBLICAR, [L]);
ok(r.rows[0]?.r.publicados === 2 && r.rows[0]?.r.sin_asignar === 1, "publica los 2 asignados y avisa que 1 quedó sin asignar " + (r.error ?? ""));
r = await usuario(U.liq, PUBLICAR, [L]);
ok(/ya_publicado/.test(r.error ?? ""), "no se publica dos veces");

// -- después de publicar: cada uno ve SOLO lo suyo
r = await usuario(U.ana, "select id from public.recibos");
ok(r.rows.length === 1 && r.rows[0].id === RA, "ana ve solo su recibo publicado");
ok((await cuenta(U.ana, "public.recibo_lotes")) === 1, "y el lote al que pertenece");
r = await usuario(U.ana, "select id from public.recibos where id = $1", [RB]);
ok(r.rows.length === 0, "ana NO ve el recibo de beto aunque sepa su identificador");
ok(nombres(await usuario(U.ana, ARCHIVOS)) === ruta(L, 1), "ana puede bajar solo su archivo");
ok(nombres(await usuario(U.beto, ARCHIVOS)) === ruta(L, 2), "beto, solo el suyo");
ok(
  (await cuenta(U.nuevo, "public.recibos")) === 0 && (await cuenta(U.nuevo, "public.recibo_lotes")) === 0 && nombres(await usuario(U.nuevo, ARCHIVOS)) === "",
  "quien no tiene recibo en el lote no ve nada (ni el lote)",
);
ok(
  (await cuenta(U.admin, "public.recibos")) === 0 && (await cuenta(U.admin, "public.recibo_lotes")) === 0 &&
    (await cuenta(U.admin, "public.recibo_eventos")) === 0 && nombres(await usuario(U.admin, ARCHIVOS)) === "",
  "un ADMIN sin el permiso no ve ningún recibo, lote, evento ni archivo",
);
r = await usuario(U.admin, DESCARGA, [RA]);
ok(/no_disponible/.test(r.error ?? ""), "y registrar_descarga le responde igual que si el recibo no existiera");

// -- un lote publicado no se edita
r = await usuario(U.liq, `update public.recibos set perfil_id = '${U.nuevo}' where id = '${RA}' returning id`);
ok(r.rows.length === 0, "publicado: no se puede reasignar un recibo");
r = await usuario(U.liq, `delete from public.recibos where id = '${RA}' returning id`);
ok(r.rows.length === 0, "publicado: no se puede borrar un recibo asignado");
await usuario(U.liq, SUBIR, [ruta(L, 5)]);
r = await usuario(U.liq, RECIBO, [L, U.nuevo, ruta(L, 5), "tarde.pdf", 1000]);
ok(!!r.error, "publicado: no se pueden agregar recibos");
r = await usuario(U.liq, `delete from public.recibo_lotes where id = ${L} returning id`);
ok(r.rows.length === 0, "publicado: no se puede borrar el lote");
r = await usuario(U.liq, BORRAR_ARCHIVO, [ruta(L, 1)]);
ok(r.rows.length === 0, "publicado: no se puede borrar el archivo de un recibo");
r = await usuario(U.liq, `delete from public.recibos where id = '${RS}' returning id`);
ok(r.rows.length === 0, "publicado: tampoco se borra el que quedó sin asignar");
r = await usuario(U.liq, BORRAR_ARCHIVO, [ruta(L, 3)]);
ok(r.rows.length === 0, "ni su archivo");
r = await usuario(U.liq, `update public.recibos set perfil_id = '${U.nuevo}' where id = '${RS}' returning id`);
ok(r.rows.length === 0, "ni se asigna después de publicar");
r = await usuario(U.ana, BORRAR_ARCHIVO, [ruta(L, 1)]);
ok(r.rows.length === 0, "ana NO puede borrar archivos (ni el suyo)");

// -- visto y descargas
const vistoEn = async (id) => (await db.query("select visto_en from public.recibos where id = $1", [id])).rows[0]?.visto_en;
r = await usuario(U.ana, VISTO, [RA]);
ok(r.rows[0]?.r === true, "ana abre su recibo: queda marcado como visto " + (r.error ?? ""));
const primera = await vistoEn(RA);
r = await usuario(U.ana, VISTO, [RA]);
ok(r.rows[0]?.r === false && primera !== null && String(await vistoEn(RA)) === String(primera), "abrirlo otra vez NO pisa la primera fecha");
r = await usuario(U.ana, VISTO, [RB]);
ok(/no_disponible/.test(r.error ?? ""), "marcar_recibo_visto falla con un recibo ajeno");
r = await usuario(U.liq, VISTO, [RB]);
ok(/no_disponible/.test(r.error ?? "") && (await vistoEn(RB)) === null, "quien carga NO puede marcar como visto el recibo de otro");
r = await usuario(U.ana, "update public.recibos set visto_en = null");
ok(!!r.error, "ana NO puede cambiar visto_en a mano");
r = await usuario(U.ana, DESCARGA, [RA]);
ok(!r.error, "la descarga de ana queda registrada " + (r.error ?? ""));
r = await usuario(U.ana, DESCARGA, [RB]);
ok(/no_disponible/.test(r.error ?? ""), "ana NO puede registrar una descarga de un recibo ajeno");
r = await usuario(U.liq, DESCARGA, [RB]);
ok(!r.error, "si liquidación abre un recibo, también queda registrado");

// -- agregar un recibo a un lote ya publicado (para quien no tiene)
const AGREGAR = "select public.agregar_recibo_publicado($1::bigint, $2::uuid, $3, $4, $5::int) as id";
r = await usuario(U.ana, AGREGAR, [L, U.nuevo, ruta(L, 5), "tarde.pdf", 1000]);
ok(/sin_permiso/.test(r.error ?? ""), "ana NO puede agregar recibos a un lote publicado");
r = await usuario(U.admin2, AGREGAR, [L, U.nuevo, ruta(L, 5), "tarde.pdf", 1000]);
ok(/sin_permiso/.test(r.error ?? ""), "un admin sin carga_recibos tampoco");
r = await como("anon", null, AGREGAR, [L, U.nuevo, ruta(L, 5), "tarde.pdf", 1000]);
ok(!!r.error, "sin sesión tampoco");
r = await usuario(U.liq, AGREGAR, [L, U.ana, ruta(L, 5), "tarde.pdf", 1000]);
ok(/ya_tiene_recibo/.test(r.error ?? ""), "NO se agrega un recibo a quien ya tiene uno en el lote");
r = await usuario(U.liq, AGREGAR, [L, U.inactivo, ruta(L, 5), "tarde.pdf", 1000]);
ok(/empleado_invalido/.test(r.error ?? ""), "NO se agrega a un usuario inactivo");
r = await usuario(U.liq, AGREGAR, [L, "00000000-0000-0000-0000-0000000000ff", ruta(L, 5), "tarde.pdf", 1000]);
ok(/empleado_invalido/.test(r.error ?? ""), "ni a alguien que no existe");
r = await usuario(U.liq, AGREGAR, [L, U.nuevo, ruta(L, 1), "tarde.pdf", 1000]);
ok(!!r.error, "NO se agrega con el archivo de otro recibo");
r = await usuario(U.liq, AGREGAR, [L, U.nuevo, `lotes/999999/${uuid(5)}.pdf`, "tarde.pdf", 1000]);
ok(!!r.error, "NO se agrega con un archivo de otro lote");
r = await usuario(U.liq, AGREGAR, [999999, U.nuevo, ruta(L, 5), "tarde.pdf", 1000]);
ok(/no_existe/.test(r.error ?? ""), "agregar a un lote que no existe da error");
r = await usuario(U.liq, AGREGAR, [L, U.nuevo, ruta(L, 5), "tarde.pdf", 1000]);
ok(!r.error && !!r.rows[0]?.id, "liquidación agrega el recibo que faltaba (al usuario 'nuevo') " + (r.error ?? ""));
const RN = r.rows[0]?.id;
r = await usuario(U.nuevo, "select id from public.recibos");
ok(r.rows.length === 1 && r.rows[0].id === RN, "el recibo agregado se ve al momento (ya publicado)");
ok(nombres(await usuario(U.nuevo, ARCHIVOS)) === ruta(L, 5), "y su dueño puede bajar el archivo");
r = await usuario(U.liq, "select hecho_por, dueno_id from public.recibo_eventos where tipo = 'agregado'");
ok(r.rows.length === 1 && r.rows[0].hecho_por === U.liq && r.rows[0].dueno_id === U.nuevo, "queda el evento 'agregado': quién lo agregó y para quién");
r = await usuario(U.liq, AGREGAR, [L, U.nuevo, ruta(L, 6), "otra.pdf", 1000]);
ok(/ya_tiene_recibo/.test(r.error ?? ""), "no se le agrega un segundo recibo a la misma persona");
r = await usuario(U.liq, `delete from public.recibos where id = '${RN}' returning id`);
ok(r.rows.length === 0, "el recibo agregado tampoco se puede borrar");
r = await usuario(U.liq, BORRAR_ARCHIVO, [ruta(L, 5)]);
ok(r.rows.length === 0, "ni su archivo");

// -- en un borrador sí se borra (y no se usa agregar_recibo_publicado)
const L3 = (await usuario(U.liq, LOTE, ["2026-11-01", "mensual"])).rows[0]?.id;
r = await usuario(U.liq, AGREGAR, [L3, U.ana, ruta(L3, 7), "nov.pdf", 1000]);
ok(/no_publicado/.test(r.error ?? ""), "agregar_recibo_publicado no sirve para un borrador");
await usuario(U.liq, SUBIR, [ruta(L3, 7)]);
const R3 = (await usuario(U.liq, RECIBO, [L3, U.ana, ruta(L3, 7), "nov.pdf", 1000])).rows[0]?.id;
r = await usuario(U.liq, `delete from public.recibos where id = '${R3}' returning id`);
ok(r.rows.length === 1, "en un borrador, quien carga puede quitar un recibo");
r = await usuario(U.liq, BORRAR_ARCHIVO, [ruta(L3, 7)]);
ok(r.rows.length === 1, "y borrar su archivo");
r = await usuario(U.liq, `delete from public.recibo_lotes where id = ${L3} returning id`);
ok(r.rows.length === 1, "y borrar el borrador vacío");

// -- registro de eventos
r = await usuario(U.liq, "select tipo, count(*)::int n from public.recibo_eventos group by tipo");
const ev = Object.fromEntries(r.rows.map((x) => [x.tipo, x.n]));
ok(
  ev.subido === 5 && ev.asignado === 2 && ev.publicado === 1 && ev.agregado === 1 && ev.visto === 1 && ev.descargado === 2 && ev.eliminado === 1,
  "queda registro de todo: subidas, asignaciones, publicación, agregados, vistas, descargas y bajas " + JSON.stringify(ev),
);
ok((await cuenta(U.ana, "public.recibo_eventos")) === 0, "ana NO lee el registro de eventos");
r = await usuario(U.liq, "insert into public.recibo_eventos (tipo) values ('visto')");
ok(!!r.error, "nadie agrega eventos a mano");
r = await usuario(U.liq, "delete from public.recibo_eventos");
ok(!!r.error, "nadie borra eventos");
r = await usuario(U.liq, "update public.recibo_eventos set tipo = 'visto'");
ok(!!r.error, "nadie edita eventos");

// -- freno de abuso
let ultimaDescarga;
for (let i = 0; i < 300; i++) ultimaDescarga = await usuario(U.liq, DESCARGA, [RB]);
ok(/demasiados_pedidos/.test(ultimaDescarga.error ?? ""), "corta después de 300 aperturas o descargas en una hora");

// -- usuarios inactivos
await usuario(U.admin, `update public.perfiles set activo = false where id in ('${U.beto}', '${U.liq}')`);
ok(
  (await cuenta(U.beto, "public.recibos")) === 0 && (await cuenta(U.beto, "public.recibo_lotes")) === 0 && nombres(await usuario(U.beto, ARCHIVOS)) === "",
  "un usuario INACTIVO no ve sus recibos ni sus archivos",
);
r = await usuario(U.beto, VISTO, [RB]);
ok(/no_autorizado/.test(r.error ?? ""), "ni puede marcarlos como vistos");
ok(
  (await cuenta(U.liq, "public.recibos")) === 0 && (await cuenta(U.liq, "public.recibo_eventos")) === 0 && nombres(await usuario(U.liq, ARCHIVOS)) === "",
  "quien carga recibos, si queda INACTIVO, deja de ver todo",
);
r = await usuario(U.liq, LOTE, ["2027-01-01", "mensual"]);
ok(!!r.error, "y no puede crear lotes");

// -- sin sesión
r = await como("anon", null, "select id from public.recibos");
ok(!!r.error, "sin sesión no se ven recibos");
r = await como("anon", null, VISTO, [RA]);
ok(!!r.error, "sin sesión no se puede llamar a las funciones de recibos");
ok(nombres(await como("anon", null, ARCHIVOS)) === "", "sin sesión no se ve ningún archivo");

// -- borrar usuarios
const borrarUsuario = async (id) => {
  try {
    await db.exec(`delete from auth.users where id = '${id}'`);
    return null;
  } catch (e) {
    return e.message;
  }
};
ok(!!(await borrarUsuario(U.ana)), "NO se puede borrar a un usuario que tiene recibos");
ok(!!(await borrarUsuario(U.liq)), "ni a quien cargó recibos");
ok((await borrarUsuario(U.temporal)) === null, "un usuario sin recibos se puede borrar como siempre");

// =====================================================================
// 7) Consultas tipo chat
// =====================================================================
// La migración de recibos (20261117120000) es anterior a la de consultas
// (20261117150000): acá ya está aplicada y los reportes viejos se cargan
// antes de hasta("consultas").

// -- más gente (datos inventados): otro empleado, otro admin y uno que se va a borrar
Object.assign(U, {
  // IDs y nombres que no chocan con los de la sección de recibos
  // (el "temporal" de recibos ya se borró, así que ese nombre queda libre)
  pedro: "00000000-0000-0000-0000-000000000013",
  admin3: "00000000-0000-0000-0000-000000000014",
  temporal: "00000000-0000-0000-0000-000000000015",
});
await db.exec(`
  insert into auth.users (id, email) values
    ('${U.pedro}','pedro@portal.interno'), ('${U.admin3}','admin3@portal.interno'), ('${U.temporal}','temporal@portal.interno');
  update public.perfiles set activo = true where id in ('${U.pedro}','${U.admin3}','${U.temporal}');
  update public.perfiles set rol = 'admin' where id = '${U.admin3}';
`);

// -- reportes "viejos", cargados como hoy (insert directo), ANTES de la migración nueva
const idDe = (res) => res.rows[0]?.id;
const viejo = {};
viejo.abierto = idDe(await usuario(U.nuevo, "insert into public.reportes (mensaje) values ('La planilla no carga') returning id"));
viejo.resuelto = idDe(await usuario(U.nuevo, "insert into public.reportes (mensaje) values ('Necesito acceso al convertidor') returning id"));
await usuario(U.admin, "update public.reportes set estado = 'resuelto' where id = $1", [viejo.resuelto]);
viejo.borrado = idDe(await usuario(U.temporal, "insert into public.reportes (mensaje) values ('Mensaje de alguien que se va') returning id"));
await db.exec(`delete from auth.users where id = '${U.temporal}'`);
// uno anterior a la "foto" del autor (como los primeros reportes)
viejo.sinFoto = idDe(await db.query(`insert into public.reportes (perfil_id, mensaje) values ('${U.nuevo}', 'Reporte de los primeros días') returning id`));
await db.exec(`update public.reportes set autor_usuario = null, autor_nombre = null where id = ${viejo.sinFoto}`);
// uno del usuario inactivo (cargado cuando estaba activo)
viejo.inactivo = idDe(await db.query(`insert into public.reportes (perfil_id, mensaje) values ('${U.inactivo}', 'Reporte de alguien que ya no está activo') returning id`));
ok(Object.values(viejo).every(Boolean), "se cargaron 5 reportes viejos antes de la migración");
const antes = (await db.query("select id, mensaje, estado, creado_en from public.reportes order by id")).rows;

await hasta("consultas");

const ABRIR = "select public.abrir_consulta($1::bigint, $2::text) as id";
const ENVIAR = "select public.enviar_mensaje_consulta($1::bigint, $2::text) as id";
const LEIDA = "select public.marcar_consulta_leida($1::bigint)";
const mensajes = async (id) => (await db.query("select * from public.reporte_mensajes where reporte_id = $1 order by id", [id])).rows;
const cabecera = async (id) => (await db.query("select * from public.reportes where id = $1", [id])).rows[0];
const herramienta = async (slug) => (await db.query("select id from public.herramientas where slug = $1", [slug])).rows[0].id;

// -- migración de los reportes viejos
let todoBien = true;
for (const a of antes) {
  const m = await mensajes(a.id);
  const c = await cabecera(a.id);
  if (
    m.length !== 1 || m[0].texto !== a.mensaje || m[0].de_admin !== false ||
    +m[0].creado_en !== +a.creado_en || +c.ultimo_mensaje_en !== +a.creado_en ||
    c.ultimo_mensaje_de !== "empleado" || c.estado !== a.estado || c.visto_por_autor_en !== null
  ) todoBien = false;
}
ok(todoBien, "cada reporte viejo quedó con su primer mensaje (mismo texto y fecha), su estado y 'último mensaje' completo");
let m = await mensajes(viejo.borrado);
ok(m[0].autor_id === null && m[0].autor_usuario === "temporal", "reporte de un usuario ya borrado: el mensaje queda con la foto del autor");
m = await mensajes(viejo.sinFoto);
ok(m[0].autor_usuario === "nuevo" && m[0].autor_id === U.nuevo, "reporte sin foto: el autor del mensaje se toma del perfil");
ok((await cabecera(viejo.resuelto)).estado === "resuelto", "un reporte viejo resuelto sigue resuelto");

// -- abrir una consulta
const general = await herramienta("dudas-infomedical");
r = await usuario(U.nuevo, ABRIR, [general, "  No me anda el asistente  "]);
const C1 = idDe(r);
ok(!!C1, "empleado activo abre una consulta" + (r.error ? ": " + r.error : ""));
let c = await cabecera(C1);
m = await mensajes(C1);
ok(m.length === 1 && m[0].texto === "No me anda el asistente" && m[0].autor_usuario === "nuevo" && m[0].de_admin === false,
  "nace con su primer mensaje (sin los espacios de las puntas) y la foto del autor");
ok(c.mensaje === "No me anda el asistente" && c.estado === "abierto" && c.autor_usuario === "nuevo" && c.ultimo_mensaje_de === "empleado" && +c.ultimo_mensaje_en === +m[0].creado_en,
  "la cabecera queda abierta, con el primer mensaje y 'último mensaje' del empleado");
r = await usuario(U.nuevo, ABRIR, [null, "Consulta sin herramienta"]);
ok(!!idDe(r), "se puede abrir sin herramienta");
r = await usuario(U.nuevo, ABRIR, [await herramienta("facturas-portal"), "Herramienta que no tengo"]);
ok(/herramienta_invalida/.test(r.error ?? ""), "no se puede abrir con una herramienta que no ve");
r = await usuario(U.nuevo, ABRIR, [999999, "Herramienta que no existe"]);
ok(/herramienta_invalida/.test(r.error ?? ""), "ni con una que no existe");
r = await usuario(U.nuevo, ABRIR, [null, "cuat"]);
ok(/texto_corto/.test(r.error ?? ""), "abrir: 4 caracteres no alcanza");
r = await usuario(U.nuevo, ABRIR, [null, "   cuat \n\t "]);
ok(/texto_corto/.test(r.error ?? ""), "abrir: los espacios y saltos de las puntas no cuentan");
r = await usuario(U.nuevo, ABRIR, [null, "cinco"]);
ok(!!idDe(r), "abrir: 5 caracteres alcanza");
r = await usuario(U.nuevo, ABRIR, [null, "x".repeat(2000)]);
ok(!!idDe(r), "abrir: 2000 caracteres entra");
r = await usuario(U.nuevo, ABRIR, [null, "x".repeat(2001)]);
ok(/texto_largo/.test(r.error ?? ""), "abrir: 2001 caracteres no entra");
r = await usuario(U.nuevo, ABRIR, [null, null]);
ok(/texto_corto/.test(r.error ?? ""), "abrir: sin texto no");
r = await usuario(U.nuevo, "insert into public.reportes (mensaje) values ('Directo a la tabla') returning id");
ok(!!r.error, "ya NO se puede insertar directo en reportes");
r = await usuario(U.inactivo, ABRIR, [null, "Soy inactivo"]);
ok(/no_autorizado/.test(r.error ?? ""), "un inactivo no abre consultas");
r = await como("anon", null, ABRIR, [null, "Sin sesión"]);
ok(!!r.error, "sin sesión no abre consultas");

// -- quién lee qué
r = await usuario(U.nuevo, "select id from public.reportes where id = $1", [C1]);
ok(r.rows.length === 1, "el dueño ve su consulta");
r = await usuario(U.nuevo, "select id from public.reporte_mensajes where reporte_id = $1", [C1]);
ok(r.rows.length === 1, "el dueño ve los mensajes de su consulta");
r = await usuario(U.pedro, "select id from public.reportes where id = $1", [C1]);
ok(r.rows.length === 0, "otro empleado NO ve la consulta ajena");
r = await usuario(U.pedro, "select id from public.reporte_mensajes");
ok(r.rows.length === 0, "otro empleado NO ve ningún mensaje ajeno");
r = await usuario(U.inactivo, "select id from public.reportes");
ok(r.rows.length === 0, "un inactivo ya NO ve ni sus propios reportes");
r = await usuario(U.inactivo, "select id from public.reporte_mensajes");
ok(r.rows.length === 0, "un inactivo NO ve mensajes, ni los suyos");
r = await como("anon", null, "select id from public.reporte_mensajes");
ok(!!r.error, "sin sesión no se leen mensajes");
const totalMensajes = (await db.query("select count(*)::int n from public.reporte_mensajes")).rows[0].n;
r = await usuario(U.admin, "select id from public.reporte_mensajes");
ok(r.rows.length === totalMensajes, "un admin ve todos los mensajes");
r = await usuario(U.admin3, "select id from public.reportes");
ok(r.rows.length === (await db.query("select count(*)::int n from public.reportes")).rows[0].n, "otro admin también ve todas las consultas");

// -- escribir en una consulta
r = await usuario(U.nuevo, ENVIAR, [C1, "Probé de nuevo y sigue igual"]);
ok(!!idDe(r), "el dueño escribe en su consulta");
ok((await cabecera(C1)).estado === "abierto", "si escribe el dueño en una abierta, sigue abierta");
const ajena = await usuario(U.pedro, ENVIAR, [C1, "Me meto en la ajena"]);
const inexistente = await usuario(U.pedro, ENVIAR, [999999, "Una que no existe"]);
ok(/consulta_no_encontrada/.test(ajena.error ?? ""), "otro empleado NO escribe en la consulta ajena");
ok(ajena.error === inexistente.error, "el error de 'ajena' es igual al de 'no existe'");
r = await usuario(U.pedro, ENVIAR, [C1, ""]);
ok(r.error === ajena.error, "en una ajena, aunque el texto esté vacío, el error es el mismo");
r = await usuario(U.inactivo, ENVIAR, [viejo.inactivo, "Escribo en la mía"]);
ok(/no_autorizado/.test(r.error ?? ""), "un inactivo no escribe ni en la suya");
r = await como("anon", null, ENVIAR, [C1, "Sin sesión"]);
ok(!!r.error, "sin sesión no se escribe");
r = await usuario(U.nuevo, ENVIAR, [C1, ""]);
ok(/texto_vacio/.test(r.error ?? ""), "mensaje: 0 caracteres no");
r = await usuario(U.nuevo, ENVIAR, [C1, "   \n\t  "]);
ok(/texto_vacio/.test(r.error ?? ""), "mensaje: solo espacios y saltos no");
r = await usuario(U.nuevo, ENVIAR, [C1, "k"]);
ok(!!idDe(r), "mensaje: 1 carácter alcanza");
r = await usuario(U.nuevo, ENVIAR, [C1, "y".repeat(2000)]);
ok(!!idDe(r), "mensaje: 2000 caracteres entra");
r = await usuario(U.nuevo, ENVIAR, [C1, "y".repeat(2001)]);
ok(/texto_largo/.test(r.error ?? ""), "mensaje: 2001 caracteres no entra");
r = await usuario(U.nuevo, ENVIAR, [C1, "Línea 1\nLínea 2"]);
m = await mensajes(C1);
ok(m.at(-1).texto === "Línea 1\nLínea 2", "los saltos de línea del medio se guardan tal cual");

// -- responde un admin
r = await usuario(U.admin, ENVIAR, [C1, "Hola, ya lo miramos"]);
m = await mensajes(C1);
c = await cabecera(C1);
ok(!!idDe(r) && m.at(-1).de_admin === true && m.at(-1).autor_usuario === "admin", "el admin responde y su mensaje queda como de admin");
ok(c.estado === "en_curso" && c.ultimo_mensaje_de === "admin", "al responder un admin, la consulta pasa de abierta a en curso");
ok(c.actualizado_por === "admin" && c.actualizado_en !== null, "el cambio de estado queda anotado (cuándo y qué admin)");
const noLeida = "select (ultimo_mensaje_de = 'admin' and ultimo_mensaje_en > coalesce(visto_por_autor_en, '-infinity')) as nueva from public.reportes where id = $1";
ok((await usuario(U.nuevo, noLeida, [C1])).rows[0].nueva === true, "el dueño tiene una respuesta sin leer");
r = await usuario(U.admin3, LEIDA, [C1]);
ok(!r.error && (await cabecera(C1)).visto_por_autor_en === null, "marcar leída siendo admin (no dueño) no hace nada ni da error");
r = await usuario(U.pedro, LEIDA, [C1]);
ok(!r.error && (await cabecera(C1)).visto_por_autor_en === null, "marcar leída una ajena no hace nada ni da error");
r = await usuario(U.nuevo, LEIDA, [C1]);
ok(!r.error && (await usuario(U.nuevo, noLeida, [C1])).rows[0].nueva === false, "el dueño la marca leída y deja de estar 'nueva'");
ok((await cabecera(C1)).estado === "en_curso", "marcar leída no cambia el estado");
await usuario(U.admin3, ENVIAR, [C1, "Otra respuesta"]);
ok((await usuario(U.nuevo, noLeida, [C1])).rows[0].nueva === true, "una respuesta nueva vuelve a marcarla sin leer");
ok((await cabecera(C1)).estado === "en_curso", "un admin que escribe en una en curso no cambia el estado");

// -- resolver y reabrir
r = await usuario(U.admin, "update public.reportes set estado = 'resuelto' where id = $1 returning id", [C1]);
ok(r.rows.length === 1, "el admin sigue pudiendo cambiar el estado a mano");
await usuario(U.admin3, ENVIAR, [C1, "Te dejo un último dato"]);
ok((await cabecera(C1)).estado === "resuelto", "un admin que escribe en una resuelta no la reabre");
await usuario(U.nuevo, ENVIAR, [C1, "Volvió a fallar"]);
c = await cabecera(C1);
ok(c.estado === "abierto" && c.ultimo_mensaje_de === "empleado", "si el dueño escribe en una resuelta, se reabre");
ok(c.actualizado_por === "nuevo", "la reapertura queda anotada a nombre del dueño");

// -- un admin que abre su propia consulta cuenta como empleado
const CA = idDe(await usuario(U.admin, ABRIR, [null, "Consulta del propio admin"]));
await usuario(U.admin, ENVIAR, [CA, "Agrego algo"]);
c = await cabecera(CA);
m = await mensajes(CA);
ok(m.every((x) => x.de_admin === false) && c.ultimo_mensaje_de === "empleado" && c.estado === "abierto",
  "en su propia consulta, el admin escribe como dueño (no pasa a en curso)");
await usuario(U.admin3, ENVIAR, [CA, "Te respondo yo"]);
c = await cabecera(CA);
ok((await mensajes(CA)).at(-1).de_admin === true && c.estado === "en_curso", "otro admin le responde como admin");

// -- nadie escribe directo ni falsifica
r = await usuario(U.nuevo, `insert into public.reporte_mensajes (reporte_id, autor_id, de_admin, texto) values (${C1}, '${U.nuevo}', true, 'Falso')`);
ok(!!r.error, "el dueño NO inserta mensajes directo (ni se hace pasar por admin)");
r = await usuario(U.admin, `insert into public.reporte_mensajes (reporte_id, autor_id, de_admin, texto) values (${C1}, '${U.admin}', true, 'Directo')`);
ok(!!r.error, "un admin tampoco inserta directo");
r = await usuario(U.admin, "update public.reporte_mensajes set texto = 'Editado'");
ok(!!r.error, "nadie edita mensajes (ni un admin)");
r = await usuario(U.nuevo, "update public.reporte_mensajes set texto = 'Editado' where reporte_id = $1", [C1]);
ok(!!r.error, "el dueño tampoco edita sus mensajes");
r = await usuario(U.admin, "delete from public.reporte_mensajes");
ok(!!r.error, "nadie borra mensajes (ni un admin)");
r = await usuario(U.admin, "update public.reportes set ultimo_mensaje_de = 'empleado' where id = $1", [C1]);
ok(!!r.error, "un admin NO cambia 'último mensaje'");
r = await usuario(U.admin, "update public.reportes set visto_por_autor_en = now() where id = $1", [C1]);
ok(!!r.error, "un admin NO cambia 'visto por el autor'");
r = await usuario(U.admin, "update public.reportes set autor_usuario = 'otro', mensaje = 'otro' where id = $1", [C1]);
ok(!!r.error, "un admin NO cambia la foto del autor ni el primer mensaje");
r = await usuario(U.nuevo, "update public.reportes set visto_por_autor_en = now() where id = $1 returning id", [C1]);
ok(!!r.error || r.rows.length === 0, "el dueño NO escribe 'visto' a mano (solo con la función)");
r = await usuario(U.nuevo, "update public.reportes set estado = 'resuelto' where id = $1 returning id", [C1]);
ok(r.rows.length === 0, "el dueño NO cambia el estado a mano");
// La base completa todo sola, aunque alguien inserte por el panel (sin las funciones).
const P = idDe(await db.query(`insert into public.reportes (perfil_id, mensaje, ultimo_mensaje_de, visto_por_autor_en) values ('${U.admin3}', 'Cargado desde el panel', 'admin', now()) returning id`));
c = await cabecera(P);
ok((await mensajes(P)).length === 1 && c.ultimo_mensaje_de === "empleado" && c.visto_por_autor_en === null,
  "toda consulta nace con su primer mensaje y no se puede inventar 'último mensaje' ni 'visto'");

// -- funciones: solo con sesión
r = await db.query(`select
  has_function_privilege('anon', 'public.abrir_consulta(bigint, text)', 'execute') a,
  has_function_privilege('anon', 'public.enviar_mensaje_consulta(bigint, text)', 'execute') e,
  has_function_privilege('anon', 'public.marcar_consulta_leida(bigint)', 'execute') l,
  has_function_privilege('authenticated', 'private.limpiar_texto(text)', 'execute') t,
  has_function_privilege('authenticated', 'private.frenar_mensajes(uuid)', 'execute') f`);
ok(Object.values(r.rows[0]).every((x) => x === false), "anon no ejecuta las funciones nuevas; las auxiliares internas no se llaman desde la API");

// -- freno de abuso: 30 mensajes por hora por persona (contando el que abre)
const CP = idDe(await usuario(U.pedro, ABRIR, [null, "Consulta de pedro"]));
let enviados = 1;
for (let i = 0; i < 29; i++) if (idDe(await usuario(U.pedro, ENVIAR, [CP, `Mensaje ${i}`]))) enviados++;
ok(enviados === 30, "se pueden mandar 30 mensajes en una hora");
r = await usuario(U.pedro, ENVIAR, [CP, "El 31"]);
ok(/demasiados_mensajes/.test(r.error ?? ""), "el mensaje 31 de la hora se frena");
r = await usuario(U.pedro, ABRIR, [null, "Abrir otra después del freno"]);
ok(/demasiados_mensajes/.test(r.error ?? ""), "abrir otra consulta también cuenta para el freno");
r = await usuario(U.nuevo, ENVIAR, [CP, "No soy pedro"]);
ok(/consulta_no_encontrada/.test(r.error ?? ""), "el freno de uno no afecta al resto (y la ajena sigue cerrada)");

// -- borrar un usuario conserva sus consultas y mensajes
// Se borra a pedro y no a "nuevo": nuevo tiene un recibo (sección 6) y un
// usuario con recibos no se puede borrar.
const dePedro = (await db.query(`select count(*)::int n from public.reporte_mensajes where autor_id = '${U.pedro}'`)).rows[0].n;
const consultasDePedro = (await db.query(`select id from public.reportes where perfil_id = '${U.pedro}'`)).rows.map((x) => x.id);
await db.exec(`delete from auth.users where id = '${U.pedro}'`);
r = await db.query("select count(*)::int n from public.reporte_mensajes where autor_id is null and autor_usuario = 'pedro'");
ok(dePedro > 0 && r.rows[0].n === dePedro, "si se borra el usuario, sus mensajes quedan con su nombre");
r = await db.query("select count(*)::int n from public.reportes where perfil_id is null and id = any($1::bigint[])", [consultasDePedro]);
ok(consultasDePedro.length > 0 && r.rows[0].n === consultasDePedro.length, "y sus consultas también (sin vínculo, pero no se borran)");
r = await usuario(U.admin, ENVIAR, [CP, "Respuesta a alguien que ya no está"]);
ok(!!idDe(r), "un admin puede seguir escribiendo en la consulta de un usuario borrado");

// -- borrar una consulta (solo desde el panel) se lleva sus mensajes
await db.exec(`delete from public.reportes where id = ${CP}`);
ok((await mensajes(CP)).length === 0, "si se borra una consulta, se van sus mensajes");

// =====================================================================
// 8) Novedades: comunicados, lecturas, efemérides y cumpleaños
// =====================================================================
await hasta("novedades");
// Gente propia de esta sección (datos inventados), para no depender de cómo
// quedaron los usuarios de las secciones anteriores.
Object.assign(U, {
  nadm: "00000000-0000-0000-0000-000000000020",
  nemp: "00000000-0000-0000-0000-000000000021",
  nemp2: "00000000-0000-0000-0000-000000000022",
  ninac: "00000000-0000-0000-0000-000000000023",
});
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${U.nadm}','nov.admin@portal.interno','{"nombre":"Nora Admin"}'),
    ('${U.nemp}','nov.ana@portal.interno','{"nombre":"Ana Ejemplo"}'),
    ('${U.nemp2}','nov.beto@portal.interno','{"nombre":"Beto Prueba"}'),
    ('${U.ninac}','nov.inactivo@portal.interno','{"nombre":"Ina Activa"}');
  update public.perfiles set activo = true where id in ('${U.nadm}','${U.nemp}','${U.nemp2}');
  update public.perfiles set rol = 'admin' where id = '${U.nadm}';
`);
// "Hoy" controlable: la base usa private.hoy_ar() para todo lo que depende
// del día. En la prueba se reemplaza por una fecha fija (como superusuario).
const fijarHoy = (fecha) =>
  db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select '${fecha}'::date $$`);
await fijarHoy("2026-11-17");

const NUEVO_COM = "insert into public.comunicados (titulo, cuerpo, enlace, pide_confirmacion, destacar_hasta) values ($1, $2, $3, $4, $5) returning id, estado, autor_nombre, creado_por";
const comunicado = async (id) => (await db.query("select * from public.comunicados where id = $1", [id])).rows[0];
const ids = (res) => res.rows.map((x) => Number(x.id)).sort((a, b) => a - b).join(",");

// -- crear: solo admin, siempre como borrador
r = await usuario(U.nemp, NUEVO_COM, ["Hola a todos", "Texto", null, false, null]);
ok(!!r.error, "un empleado NO puede crear comunicados");
r = await como("anon", null, NUEVO_COM, ["Hola a todos", "Texto", null, false, null]);
ok(!!r.error, "sin sesión tampoco");
r = await usuario(U.ninac, NUEVO_COM, ["Hola a todos", "Texto", null, false, null]);
ok(!!r.error, "un usuario inactivo tampoco");
r = await usuario(U.nadm, NUEVO_COM, ["  Cambio de horario  ", "\n  Desde el lunes abrimos a las 8.\n\nGracias.  \n", "https://ejemplo.com/horario", false, null]);
const C_A = Number(r.rows[0]?.id);
ok(r.rows[0]?.estado === "borrador" && r.rows[0]?.creado_por === U.nadm && r.rows[0]?.autor_nombre === "Nora Admin", "admin crea un borrador, a su nombre (con foto del nombre)");
let com = await comunicado(C_A);
ok(com.titulo === "Cambio de horario" && com.cuerpo === "Desde el lunes abrimos a las 8.\n\nGracias.", "se sacan los espacios y saltos de los bordes (los párrafos quedan)");
r = await usuario(U.nadm, "insert into public.comunicados (titulo, cuerpo, estado) values ('Directo', 'Publicado de una', 'publicado') returning id");
ok(!!r.error, "no se puede crear un comunicado ya publicado (ni siquiera un admin)");
r = await usuario(U.nadm, "insert into public.comunicados (titulo, cuerpo, creado_por) values ('Falso', 'Texto', $1) returning id", [U.nemp]);
ok(!!r.error, "no se puede elegir el autor (columna sin permiso)");
for (const [t, cu, e, m] of [
  ["ab", "Texto", null, "título de 2 caracteres"],
  ["x".repeat(121), "Texto", null, "título de 121 caracteres"],
  ["Dos\nlíneas", "Texto", null, "título con salto de línea"],
  ["Título bien", "   ", null, "cuerpo vacío"],
  ["Título bien", "x".repeat(5001), null, "cuerpo de 5001"],
  ["Título bien", "Texto", "http://inseguro.com", "enlace sin https"],
  ["Título bien", "Texto", "javascript:alert(1)", "enlace javascript:"],
]) {
  r = await usuario(U.nadm, NUEVO_COM, [t, cu, e, false, null]);
  ok(!!r.error, `se rechaza: ${m}`);
}
r = await usuario(U.nadm, NUEVO_COM, ["abc", "x".repeat(5000), null, true, null]);
ok(!r.error, "título de 3 y cuerpo de 5000 se aceptan");
const C_B = Number(r.rows[0]?.id); // pide confirmación
r = await usuario(U.nadm, NUEVO_COM, ["Borrador que queda", "Nunca se publica", null, false, null]);
const C_BORR = Number(r.rows[0]?.id);

// -- borrador: lo ve solo el admin; se edita libremente
r = await usuario(U.nemp, "select id from public.comunicados");
ok(r.rows.length === 0, "un empleado NO ve borradores");
r = await usuario(U.nadm, "select id from public.comunicados");
ok(r.rows.length === 3, "admin ve los borradores");
r = await usuario(U.nadm, "update public.comunicados set titulo = 'Nuevo horario' where id = $1 returning titulo", [C_A]);
ok(r.rows[0]?.titulo === "Nuevo horario", "un borrador se edita");
r = await usuario(U.nemp, "update public.comunicados set titulo = 'Hackeado' where id = $1 returning id", [C_A]);
ok(r.rows.length === 0 && (await comunicado(C_A)).titulo === "Nuevo horario", "un empleado NO puede editar");

// -- transiciones
r = await usuario(U.nadm, "update public.comunicados set estado = 'archivado' where id = $1 returning id", [C_A]);
ok(/transicion_invalida/.test(r.error ?? ""), "de borrador no se pasa directo a archivado");
r = await usuario(U.nemp, "update public.comunicados set estado = 'publicado' where id = $1 returning id", [C_A]);
ok(r.rows.length === 0 && (await comunicado(C_A)).estado === "borrador", "un empleado NO puede publicar");
r = await usuario(U.nadm, "update public.comunicados set estado = 'publicado' where id = $1 returning estado, publicado_en, destacar_hasta", [C_A]);
ok(r.rows[0]?.estado === "publicado" && !!r.rows[0]?.publicado_en, "admin publica (queda la fecha de publicación)");
ok(String(r.rows[0]?.destacar_hasta?.toISOString?.() ?? r.rows[0]?.destacar_hasta).startsWith("2026-11-24"), "sin 'destacar hasta', queda destacado 7 días (hoy en Argentina + 7)");
r = await usuario(U.nadm, "update public.comunicados set estado = 'publicado', destacar_hasta = '2026-11-30' where id = $1 returning destacar_hasta", [C_B]);
ok(String(r.rows[0]?.destacar_hasta?.toISOString?.() ?? r.rows[0]?.destacar_hasta).startsWith("2026-11-30"), "con 'destacar hasta', se respeta");
for (const [col, val] of [["titulo", "Otro título"], ["cuerpo", "Otro texto"], ["enlace", "https://otro.com"], ["pide_confirmacion", true]]) {
  r = await usuario(U.nadm, `update public.comunicados set ${col} = $2 where id = $1 returning id`, [C_A, val]);
  ok(/comunicado_publicado_no_se_edita/.test(r.error ?? ""), `publicado: no cambia ${col} (ni un admin, ni por la API)`);
}
r = await usuario(U.nadm, "update public.comunicados set destacar_hasta = '2026-11-17' where id = $1 returning id", [C_A]);
ok(r.rows.length === 1, "publicado: sí se puede acortar 'destacar hasta'");
r = await usuario(U.nadm, "update public.comunicados set publicado_en = now() - interval '1 year' where id = $1 returning id", [C_A]);
ok(!!r.error, "nadie cambia la fecha de publicación (columna sin permiso)");
r = await usuario(U.nadm, "update public.comunicados set estado = 'borrador' where id = $1 returning id", [C_A]);
ok(/transicion_invalida/.test(r.error ?? ""), "un publicado no vuelve a borrador");
r = await usuario(U.nadm, "delete from public.comunicados where id = $1 returning id", [C_A]);
ok(r.rows.length === 0, "un publicado no se borra");
r = await usuario(U.nemp, "delete from public.comunicados where id = $1 returning id", [C_BORR]);
ok(r.rows.length === 0, "un empleado NO borra borradores");

// -- quién ve qué
ok(ids(await usuario(U.nemp, "select id from public.comunicados")) === [C_A, C_B].sort((a, b) => a - b).join(","), "el empleado ve solo los publicados");
r = await usuario(U.ninac, "select id from public.comunicados");
ok(r.rows.length === 0, "un inactivo no ve nada");
r = await como("anon", null, "select id from public.comunicados");
ok(!!r.error, "sin sesión no se ven comunicados");

// -- lecturas
const LEER = "insert into public.comunicado_lecturas (comunicado_id) values ($1) returning perfil_id";
r = await usuario(U.nemp, LEER, [C_A]);
ok(r.rows[0]?.perfil_id === U.nemp, "el empleado anota que leyó (a su nombre)");
r = await usuario(U.nemp, LEER, [C_A]);
ok(/duplicate key|unique/.test(r.error ?? ""), "leer dos veces da 'duplicado' (el portal lo toma como ya leído)");
r = await usuario(U.nemp, "insert into public.comunicado_lecturas (comunicado_id, perfil_id) values ($1, $2)", [C_B, U.nemp2]);
ok(!!r.error, "no se puede anotar la lectura de otro");
r = await usuario(U.nemp, "insert into public.comunicado_lecturas (comunicado_id, leido_en) values ($1, now() - interval '1 day')", [C_B]);
ok(!!r.error, "ni elegir la fecha de lectura");
r = await usuario(U.nemp, LEER, [C_BORR]);
ok(!!r.error, "no se anota la lectura de un borrador");
r = await usuario(U.ninac, LEER, [C_A]);
ok(!!r.error, "un inactivo no anota lecturas");
await usuario(U.nemp2, LEER, [C_B]);
r = await usuario(U.nemp, "select comunicado_id from public.comunicado_lecturas");
ok(r.rows.length === 1 && Number(r.rows[0].comunicado_id) === C_A, "cada uno ve solo sus lecturas");
r = await usuario(U.nadm, "select count(*)::int n from public.comunicado_lecturas");
ok(r.rows[0].n === 2, "el admin ve todas");
r = await usuario(U.nemp, "update public.comunicado_lecturas set leido_en = now() returning perfil_id");
ok(!!r.error || r.rows.length === 0, "una lectura no se edita");
r = await usuario(U.nemp, "delete from public.comunicado_lecturas returning perfil_id");
ok(!!r.error || r.rows.length === 0, "ni se borra");
r = await usuario(U.nadm, "delete from public.comunicado_lecturas returning perfil_id");
ok(!!r.error || r.rows.length === 0, "ni siquiera un admin la borra");

// -- archivar
r = await usuario(U.nadm, "update public.comunicados set estado = 'archivado' where id = $1 returning estado", [C_A]);
ok(r.rows[0]?.estado === "archivado", "admin archiva un publicado");
ok(ids(await usuario(U.nemp, "select id from public.comunicados")) === String(C_B), "archivado: el empleado ya no lo ve");
r = await usuario(U.nadm, "update public.comunicados set estado = 'publicado' where id = $1 returning id", [C_A]);
ok(/transicion_invalida/.test(r.error ?? ""), "un archivado no vuelve a publicado");
r = await usuario(U.nemp2, LEER, [C_A]);
ok(!!r.error, "no se anota la lectura de un archivado");
r = await usuario(U.nadm, "delete from public.comunicados where id = $1 returning id", [C_BORR]);
ok(r.rows.length === 1, "admin borra un borrador");

// -- efemérides
const NUEVA_EF = "insert into public.efemerides (dia, mes, titulo, descripcion, enlace, activa) values ($1, $2, $3, $4, $5, $6) returning id";
r = await usuario(U.nemp, NUEVA_EF, [17, 11, "Día inventado", null, null, true]);
ok(!!r.error, "un empleado NO crea efemérides");
for (const [d, m] of [[31, 4], [30, 2], [0, 1], [1, 13], [32, 1], [1, 0]]) {
  r = await usuario(U.nadm, NUEVA_EF, [d, m, "Fecha mala", null, null, true]);
  ok(!!r.error, `efeméride: se rechaza ${d}/${m}`);
}
r = await usuario(U.nadm, NUEVA_EF, [29, 2, "Día del 29 inventado", null, null, true]);
ok(!r.error, "efeméride: el 29/2 se acepta");
const EF_HOY = Number((await usuario(U.nadm, NUEVA_EF, [17, 11, "Día de algo inventado", "Descripción breve", "https://ejemplo.com/dia", true])).rows[0]?.id);
const EF_OFF = Number((await usuario(U.nadm, NUEVA_EF, [18, 11, "Efeméride apagada", null, null, false])).rows[0]?.id);
r = await usuario(U.nadm, NUEVA_EF, [1, 1, "Enlace malo", null, "ftp://x", true]);
ok(!!r.error, "efeméride: enlace sin https se rechaza");
r = await usuario(U.nemp, "select id from public.efemerides");
ok(r.rows.length === 2 && !r.rows.some((x) => Number(x.id) === EF_OFF), "el empleado ve solo las activas");
r = await usuario(U.nadm, "select id from public.efemerides");
ok(r.rows.length === 3, "admin ve todas (también las apagadas)");
r = await usuario(U.ninac, "select id from public.efemerides");
ok(r.rows.length === 0, "un inactivo no ve efemérides");
r = await usuario(U.nemp, "update public.efemerides set titulo = 'Cambiada' where id = $1 returning id", [EF_HOY]);
ok(r.rows.length === 0, "un empleado NO edita efemérides");
r = await usuario(U.nemp, "delete from public.efemerides where id = $1 returning id", [EF_HOY]);
ok(r.rows.length === 0, "ni las borra");
r = await usuario(U.nadm, "update public.efemerides set activa = true where id = $1 returning id", [EF_OFF]);
ok(r.rows.length === 1, "admin activa y desactiva");
r = await usuario(U.nadm, "delete from public.efemerides where id = $1 returning id", [EF_OFF]);
ok(r.rows.length === 1, "admin borra");

// -- cumpleaños: la tabla solo la lee un admin
const CUMPLE = "insert into public.cumpleanos (perfil_id, dia, mes) values ($1, $2, $3) returning cargado_por";
r = await usuario(U.nemp, CUMPLE, [U.nemp, 17, 11]);
ok(!!r.error, "un empleado NO carga cumpleaños (ni el suyo)");
for (const [d, m] of [[31, 4], [30, 2], [0, 1], [1, 13]]) {
  r = await usuario(U.nadm, CUMPLE, [U.nemp, d, m]);
  ok(!!r.error, `cumpleaños: se rechaza ${d}/${m}`);
}
r = await usuario(U.nadm, CUMPLE, [U.nemp, 17, 11]);
ok(r.rows[0]?.cargado_por === U.nadm, "admin carga un cumpleaños (queda quién lo cargó)");
await usuario(U.nadm, CUMPLE, [U.nemp2, 29, 2]);
await usuario(U.nadm, CUMPLE, [U.nadm, 20, 11]);
await usuario(U.nadm, CUMPLE, [U.ninac, 17, 11]); // inactivo: no tiene que salir nunca
r = await usuario(U.nemp, "select * from public.cumpleanos");
ok(r.rows.length === 0, "un empleado NO lee la tabla de cumpleaños");
r = await como("anon", null, "select * from public.cumpleanos");
ok(!!r.error, "sin sesión tampoco");
r = await usuario(U.nemp, "update public.cumpleanos set dia = 1 returning perfil_id");
ok(r.rows.length === 0, "un empleado NO cambia cumpleaños");
r = await usuario(U.nadm, "update public.cumpleanos set dia = 18 where perfil_id = $1 returning dia", [U.nadm]);
ok(Number(r.rows[0]?.dia) === 18, "admin cambia un cumpleaños");

// -- la función de cumpleaños
const PROX = "select * from public.cumpleanos_proximos($1)";
const lista = (res) => res.rows.map((x) => `${x.nombre} ${x.dia}/${x.mes} +${x.faltan}`).join(" | ");
r = await usuario(U.nemp, PROX, [0]);
ok(lista(r) === "Ana Ejemplo 17/11 +0", "hoy (17/11): sale el cumpleaños de hoy, sin el inactivo");
ok(r.rows.length > 0 && Object.keys(r.rows[0]).sort().join(",") === "dia,faltan,mes,nombre", "devuelve SOLO nombre, día, mes y cuántos faltan");
r = await usuario(U.nemp, PROX, [7]);
ok(lista(r) === "Ana Ejemplo 17/11 +0 | Nora Admin 18/11 +1", "próximos 7 días, ordenados");
r = await usuario(U.ninac, PROX, [0]);
ok(/no_autorizado/.test(r.error ?? ""), "un inactivo no puede usar la función");
r = await como("anon", null, PROX, [0]);
ok(!!r.error, "sin sesión tampoco");
for (const d of [-1, 32]) {
  r = await usuario(U.nemp, PROX, [d]);
  ok(/dias_invalidos/.test(r.error ?? ""), `días fuera de rango (${d}) da error`);
}
r = await usuario(U.nemp, "select * from public.cumpleanos_proximos(null)");
ok(/dias_invalidos/.test(r.error ?? ""), "días vacío da error");
// fin de año: hoy 28/12, el 2/1 entra en los próximos 7 días
await usuario(U.nadm, "update public.cumpleanos set dia = 2, mes = 1 where perfil_id = $1", [U.nadm]);
await fijarHoy("2026-12-28");
r = await usuario(U.nemp, PROX, [7]);
ok(lista(r) === "Nora Admin 2/1 +5", "fin de año: el 28/12 ya muestra el 2/1 (faltan 5)");
// 29 de febrero
await fijarHoy("2027-02-28");
r = await usuario(U.nemp, PROX, [0]);
ok(lista(r) === "Beto Prueba 28/2 +0", "29/2 en año no bisiesto: se muestra el 28/2");
await fijarHoy("2028-02-28");
r = await usuario(U.nemp, PROX, [1]);
ok(lista(r) === "Beto Prueba 29/2 +1", "en año bisiesto, el 29/2 es el 29/2");
await fijarHoy("2027-03-01");
r = await usuario(U.nemp, PROX, [0]);
ok(r.rows.length === 0, "el 1/3 de un año no bisiesto ya pasó (no se repite)");
// "hoy" de Argentina y no de UTC: con la función real
await db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$`);
r = await db.query("select private.hoy_ar() = (now() at time zone 'America/Argentina/Buenos_Aires')::date as ok, (select (timestamptz '2026-11-18 01:30:00+00' at time zone 'America/Argentina/Buenos_Aires')::date)::text as fecha");
ok(r.rows[0].ok && r.rows[0].fecha === "2026-11-17", "hoy_ar usa la hora de Argentina (01:30 UTC del 18 = 17 en Argentina)");

// -- editar y publicar en el mismo paso también limpia los bordes
await fijarHoy("2026-11-17");
r = await usuario(U.nadm, NUEVO_COM, ["Último aviso", "Texto", null, false, null]);
r = await usuario(U.nadm, "update public.comunicados set titulo = '  Último aviso corregido  ', estado = 'publicado' where id = $1 returning titulo, estado", [Number(r.rows[0]?.id)]);
ok(r.rows[0]?.titulo === "Último aviso corregido" && r.rows[0]?.estado === "publicado", "editar y publicar a la vez: el título queda sin espacios en los bordes");

// -- borrar un perfil borra su cumpleaños y sus lecturas
r = await db.query(`select (select count(*) from public.cumpleanos where perfil_id = '${U.nemp2}')::int c, (select count(*) from public.comunicado_lecturas where perfil_id = '${U.nemp2}')::int l`);
ok(r.rows[0].c === 1 && r.rows[0].l === 1, "beto tiene cumpleaños y una lectura");
await db.exec(`delete from auth.users where id = '${U.nemp2}'`);
r = await db.query(`select (select count(*) from public.cumpleanos where perfil_id = '${U.nemp2}')::int c, (select count(*) from public.comunicado_lecturas where perfil_id = '${U.nemp2}')::int l`);
ok(r.rows[0].c === 0 && r.rows[0].l === 0, "al borrarlo se van su cumpleaños y sus lecturas");
await db.exec(`delete from auth.users where id = '${U.nadm}'`);
com = await comunicado(C_A);
ok(com && com.creado_por === null && com.autor_nombre === "Nora Admin", "si se borra el autor, el comunicado queda (con su nombre)");
r = await db.query(`select dia, mes, cargado_por from public.cumpleanos where perfil_id = '${U.nemp}'`);
ok(r.rows.length === 1 && r.rows[0].cargado_por === null && Number(r.rows[0].dia) === 17, "y el cumpleaños que cargó queda, sin 'cargado por'");

// =====================================================================
// Seguridad (auditoría del 19/11): clave provisoria y permisos propios
// =====================================================================
// En Supabase, auth.users tiene la columna de la clave (encriptada); la
// tabla de mentira de esta prueba no la traía.
await db.exec("alter table auth.users add column if not exists encrypted_password text");
await hasta("seguridad_claves_y_permisos");
// Auth de Supabase y el panel escriben sin sesión de usuario: `como` deja
// la última sesión puesta, así que antes de simularlos se borra.
const sinSesion = () => db.exec("select set_config('request.jwt.claim.sub', '', false)");
const marca = async (uid) =>
  (await db.query(`select debe_cambiar_clave from public.perfiles where id = '${uid}'`)).rows[0]?.debe_cambiar_clave;

// -- la marca de clave provisoria ya no se apaga a mano
await sinSesion();
await db.exec(`update public.perfiles set debe_cambiar_clave = true where id in ('${U.ana}', '${U.admin}')`);
r = await usuario(U.ana, "select public.marcar_clave_cambiada()");
ok(!!r.error && (await marca(U.ana)) === true, "nadie puede apagar su marca de clave provisoria sin cambiar la clave");
r = await usuario(U.ana, `update public.perfiles set debe_cambiar_clave = false where id = '${U.ana}' returning id`);
ok(r.rows.length === 0 && (await marca(U.ana)) === true, "un empleado tampoco, actualizando su perfil por la API");
r = await usuario(U.admin, `update public.perfiles set debe_cambiar_clave = false where id = '${U.admin}' returning id`);
ok(/no_podes_cambiar_tus_permisos/.test(r.error ?? "") && (await marca(U.admin)) === true, "ni un admin con la suya");
// -- cambiar la clave (lo hace Auth de Supabase, sin sesión) sí la apaga
await sinSesion();
await db.exec(`update auth.users set email = 'ana@portal.interno' where id = '${U.ana}'`);
ok((await marca(U.ana)) === true, "un cambio en auth.users que no es la clave deja la marca como está");
await db.exec(`update auth.users set encrypted_password = 'clave-nueva' where id in ('${U.ana}', '${U.admin}')`);
ok((await marca(U.ana)) === false && (await marca(U.admin)) === false, "al cambiar la clave, la marca se apaga sola");
// -- el reset de un admin (Edge Function): cambia la clave y vuelve a prender la marca
await db.exec(`update auth.users set encrypted_password = 'provisoria' where id = '${U.ana}'`);
await db.exec(`update public.perfiles set debe_cambiar_clave = true where id = '${U.ana}'`);
ok((await marca(U.ana)) === true, "después de un reset de clave, la marca queda prendida");
r = await db.query("select has_function_privilege('authenticated', 'private.al_cambiar_clave()', 'execute') as puede");
ok(r.rows[0].puede === false, "nadie con sesión puede ejecutar la función del disparador de la clave");

// -- nadie se cambia sus propios permisos
const PROPIO = (campo, valor) => `update public.perfiles set ${campo} = ${valor} where id = '${U.admin}' returning id`;
r = await usuario(U.admin, PROPIO("carga_recibos", true));
ok(/no_podes_cambiar_tus_permisos/.test(r.error ?? ""), "un admin NO puede darse a sí mismo el permiso de cargar recibos");
r = await usuario(U.admin, PROPIO("ve_datos_salud", true));
ok(/no_podes_cambiar_tus_permisos/.test(r.error ?? ""), "ni el de ver datos de salud");
r = await usuario(U.admin, PROPIO("rol", "'usuario'"));
ok(/no_podes_cambiar_tus_permisos/.test(r.error ?? ""), "ni cambiarse el rol");
r = await usuario(U.admin, PROPIO("nombre", "'Admin Principal'"));
ok(r.rows.length === 1, "pero sí puede cambiar su propio nombre");
r = await usuario(
  U.admin,
  `update public.perfiles set nombre = 'Admin', carga_recibos = carga_recibos, ve_datos_salud = ve_datos_salud, rol = rol where id = '${U.admin}' returning id`,
);
ok(r.rows.length === 1, "guardar su ficha sin cambiar los permisos no falla");
r = await usuario(U.admin, `update public.perfiles set carga_recibos = true where id = '${U.ana}' returning id`);
ok(r.rows.length === 1, "un admin sigue pudiendo darle el permiso a otra persona");
r = await usuario(U.admin2, PROPIO("carga_recibos", true));
ok(r.rows.length === 1, "y otro admin se lo puede dar a él (queda anotado en permiso_eventos)");
await sinSesion();
await db.exec(`update public.perfiles set carga_recibos = false where id = '${U.admin}'`);
r = await db.query(`select carga_recibos from public.perfiles where id = '${U.admin}'`);
ok(r.rows[0].carga_recibos === false, "desde el panel de Supabase (sin sesión) se puede cambiar cualquier permiso");
r = await db.query("select has_function_privilege('authenticated', 'private.bloquear_autoasignacion()', 'execute') as puede");
ok(r.rows[0].puede === false, "nadie con sesión puede ejecutar la función que bloquea");

// =====================================================================
// Cuadros Tarifarios SSS: herramienta interna, solo para quien la tenga asignada
// =====================================================================
await hasta("cuadros_tarifarios");
const CT = "select slug from public.herramientas where slug = 'cuadros-tarifarios'";
r = await db.query("select tipo, destino, activa, para_todos from public.herramientas where slug = 'cuadros-tarifarios'");
ok(r.rows.length === 1 && r.rows[0].tipo === "interna" && r.rows[0].destino === "/herramientas/cuadros-tarifarios" && r.rows[0].activa === true && r.rows[0].para_todos === false, "cuadros-tarifarios: interna, activa y no es para todos");
ok(slugs(await usuario(U.admin, CT)) === "cuadros-tarifarios", "cuadros-tarifarios: el admin la ve");
ok(slugs(await usuario(U.nuevo, CT)) === "", "cuadros-tarifarios: un activo sin asignación no la ve");
await db.exec(`insert into public.perfil_herramientas select '${U.nuevo}', id from public.herramientas where slug = 'cuadros-tarifarios'`);
ok(slugs(await usuario(U.nuevo, CT)) === "cuadros-tarifarios", "cuadros-tarifarios: con asignación la ve");
ok(slugs(await usuario(U.inactivo, CT)) === "", "cuadros-tarifarios: el inactivo no la ve");
r = await como("anon", null, CT);
ok(!!r.error || r.rows.length === 0, "cuadros-tarifarios: sin sesión no la ve");

// =====================================================================
// Tareas: solo admins crean; cada uno ve y toca solo lo suyo; historial fijo
// =====================================================================
await hasta("tareas");
// Gente propia de esta sección (datos inventados).
Object.assign(U, {
  tadm: "00000000-0000-0000-0000-000000000030",
  tana: "00000000-0000-0000-0000-000000000031",
  tbeto: "00000000-0000-0000-0000-000000000032",
  tinac: "00000000-0000-0000-0000-000000000033",
});
await sinSesion();
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${U.tadm}','tar.admin@portal.interno','{"nombre":"Tomás Admin"}'),
    ('${U.tana}','tar.ana@portal.interno','{"nombre":"Ana Tarea"}'),
    ('${U.tbeto}','tar.beto@portal.interno','{"nombre":"Beto Tarea"}'),
    ('${U.tinac}','tar.inactivo@portal.interno','{"nombre":"Ina Tarea"}');
  update public.perfiles set activo = true where id in ('${U.tadm}','${U.tana}','${U.tbeto}');
  update public.perfiles set rol = 'admin' where id = '${U.tadm}';
`);
const FUTURO = "2099-11-25 00:30"; // hora de Argentina
const CREAR = "select * from public.crear_tareas($1, $2, $3::uuid[], $4::timestamp) as id";
const ESTADO = "select public.cambiar_estado_tarea($1, $2, $3)";
const PLAZO = "select public.cambiar_plazo_tarea($1, $2::timestamp)";
const err = (r, codigo) => new RegExp(codigo).test(r.error ?? "");

r = await db.query("select relname from pg_class where relname in ('tareas','tarea_eventos') and relrowsecurity");
ok(r.rows.length === 2, "tareas: las dos tablas tienen RLS");
r = await como("anon", null, "select id from public.tareas");
ok(!!r.error || r.rows.length === 0, "tareas: sin sesión no se lee nada");
r = await como("anon", null, "select id from public.tarea_eventos");
ok(!!r.error || r.rows.length === 0, "tarea_eventos: sin sesión no se lee nada");
r = await db.query("select has_function_privilege('anon', 'public.crear_tareas(text, text, uuid[], timestamp)', 'execute') as puede");
ok(r.rows[0].puede === false, "tareas: sin sesión no se puede llamar a crear_tareas");

// -- crear
r = await usuario(U.tadm, CREAR, ["  Revisar trámites 1234  ", "Detalle de prueba", [U.tana, U.tbeto], FUTURO]);
ok(!r.error && r.rows.length === 2, "el admin crea 2 tareas de una vez (una por persona)" + (r.error ? ": " + r.error : ""));
const [TA, TB] = r.rows.map((x) => Number(x.id));
r = await db.query("select asignado_id, titulo, estado, creado_por_nombre, vence_en = timestamptz '2099-11-25 03:30:00+00' as hora_ok from public.tareas where id in ($1, $2) order by id", [TA, TB]);
ok(r.rows.length === 2 && r.rows[0].asignado_id === U.tana && r.rows[1].asignado_id === U.tbeto, "cada tarea quedó a nombre de su persona");
ok(r.rows.every((x) => x.titulo === "Revisar trámites 1234" && x.estado === "pendiente"), "título sin espacios en los bordes y estado pendiente");
ok(r.rows.every((x) => x.creado_por_nombre === "Tomás Admin"), "queda la foto del nombre del admin que la creó");
ok(r.rows.every((x) => x.hora_ok), "las 00:30 de Argentina quedan guardadas como 03:30 UTC");
r = await db.query("select count(*)::int n from public.tarea_eventos where tarea_id in ($1, $2) and tipo = 'creada' and autor_id = $3 and vence_despues is not null", [TA, TB, U.tadm]);
ok(r.rows[0].n === 2, "un evento 'creada' por tarea, con autor y plazo");

r = await usuario(U.tana, CREAR, ["Tarea trucha", null, [U.tana], FUTURO]);
ok(err(r, "no_autorizado"), "un empleado NO puede crear tareas");
r = await usuario(U.tinac, CREAR, ["Tarea trucha", null, [U.tana], FUTURO]);
ok(err(r, "no_autorizado"), "un inactivo NO puede crear tareas");
r = await usuario(U.tadm, CREAR, ["Tarde", null, [U.tana], "2000-01-01 10:00"]);
ok(err(r, "plazo_pasado"), "no se crea con el plazo en el pasado");
r = await usuario(U.tadm, CREAR, ["Sin plazo", null, [U.tana], null]);
ok(err(r, "plazo_pasado"), "no se crea sin plazo");
r = await usuario(U.tadm, CREAR, ["   ", null, [U.tana], FUTURO]);
ok(err(r, "titulo_invalido"), "no se crea con el título vacío");
r = await usuario(U.tadm, CREAR, ["x".repeat(121), null, [U.tana], FUTURO]);
ok(err(r, "titulo_invalido"), "no se crea con un título de 121 caracteres");
r = await usuario(U.tadm, CREAR, ["x".repeat(120), null, [U.tana], FUTURO]);
ok(!r.error && r.rows.length === 1, "con 120 caracteres sí");
const TLARGA = Number(r.rows[0]?.id);
r = await usuario(U.tadm, CREAR, ["Dos líneas\notra", null, [U.tana], FUTURO]);
ok(err(r, "titulo_invalido"), "no se crea con un título de dos líneas");
r = await usuario(U.tadm, CREAR, ["Larga", "x".repeat(1001), [U.tana], FUTURO]);
ok(err(r, "descripcion_larga"), "no se crea con una descripción de 1001");
r = await usuario(U.tadm, CREAR, ["Nadie", null, [], FUTURO]);
ok(err(r, "asignados_invalidos"), "no se crea sin personas");
r = await usuario(U.tadm, CREAR, ["Repetida", null, [U.tana, U.tana], FUTURO]);
ok(err(r, "asignados_invalidos"), "no se crea con una persona repetida");
r = await usuario(U.tadm, CREAR, ["Inactiva", null, [U.tinac], FUTURO]);
ok(err(r, "asignados_invalidos"), "no se crea para una persona inactiva");
r = await usuario(U.tadm, CREAR, ["Inexistente", null, ["00000000-0000-0000-0000-0000000000ff"], FUTURO]);
ok(err(r, "asignados_invalidos"), "no se crea para una persona que no existe");
r = await db.query("select count(*)::int n from public.tareas where titulo in ('Repetida', 'Inactiva')");
ok(r.rows[0].n === 0, "si algo falla, no queda ninguna tarea a medias");

// -- quién ve qué
const idsVisibles = async (uid) => (await usuario(uid, "select id from public.tareas order by id")).rows.map((x) => Number(x.id));
ok(JSON.stringify(await idsVisibles(U.tana)) === JSON.stringify([TA, TLARGA]), "ana ve solo sus tareas");
ok(JSON.stringify(await idsVisibles(U.tbeto)) === JSON.stringify([TB]), "beto ve solo la suya");
ok((await idsVisibles(U.tadm)).includes(TA) && (await idsVisibles(U.tadm)).includes(TB), "el admin ve las de todos");
r = await usuario(U.tana, "select id from public.tarea_eventos where tarea_id = $1", [TB]);
ok(r.rows.length === 0, "ana NO ve el historial de la tarea de beto");
r = await usuario(U.tana, "select id from public.tarea_eventos where tarea_id = $1", [TA]);
ok(r.rows.length === 1, "ana ve el historial de la suya");

// -- nadie escribe directo
r = await usuario(U.tana, "insert into public.tareas (titulo, asignado_id, vence_en) values ('Directa', $1, now() + interval '1 day')", [U.tana]);
ok(!!r.error, "ana NO puede insertar directo en tareas");
r = await usuario(U.tana, "update public.tareas set estado = 'completada', completada_en = now() where id = $1 returning id", [TA]);
ok(!!r.error || r.rows.length === 0, "ana NO puede cambiar su tarea directo (sin pasar por la función)");
r = await usuario(U.tadm, "update public.tareas set vence_en = now() + interval '9 days' where id = $1 returning id", [TA]);
ok(!!r.error || r.rows.length === 0, "ni un admin puede cambiar una tarea directo");
r = await usuario(U.tana, "delete from public.tareas where id = $1 returning id", [TA]);
ok(!!r.error || r.rows.length === 0, "ana NO puede borrar su tarea");
r = await usuario(U.tana, "insert into public.tarea_eventos (tarea_id, tipo) values ($1, 'completada')", [TA]);
ok(!!r.error, "ana NO puede inventar eventos");

// -- bloquear y desbloquear
r = await usuario(U.tana, ESTADO, [TA, "bloqueada", null]);
ok(err(r, "motivo_obligatorio"), "ana NO bloquea sin motivo");
r = await usuario(U.tana, ESTADO, [TA, "bloqueada", "   "]);
ok(err(r, "motivo_obligatorio"), "ni con un motivo de puros espacios");
r = await usuario(U.tana, ESTADO, [TA, "bloqueada", "x".repeat(501)]);
ok(err(r, "motivo_largo"), "ni con un motivo de 501");
r = await usuario(U.tana, ESTADO, [TA, "bloqueada", " Espero el trámite 5678 de Beto "]);
ok(!r.error, "ana bloquea su tarea con motivo" + (r.error ? ": " + r.error : ""));
r = await db.query("select estado, motivo_bloqueo from public.tareas where id = $1", [TA]);
ok(r.rows[0].estado === "bloqueada" && r.rows[0].motivo_bloqueo === "Espero el trámite 5678 de Beto", "queda bloqueada, con el motivo limpio");
r = await db.query("select motivo, autor_nombre from public.tarea_eventos where tarea_id = $1 and tipo = 'bloqueada'", [TA]);
ok(r.rows.length === 1 && r.rows[0].motivo === "Espero el trámite 5678 de Beto" && r.rows[0].autor_nombre === "Ana Tarea", "evento 'bloqueada' con el motivo y quién");
r = await usuario(U.tana, ESTADO, [TA, "bloqueada", "otra vez"]);
ok(err(r, "transicion_invalida"), "no se bloquea dos veces");
r = await usuario(U.tana, ESTADO, [TA, "pendiente", null]);
ok(!r.error, "ana la desbloquea");
r = await db.query("select estado, motivo_bloqueo from public.tareas where id = $1", [TA]);
ok(r.rows[0].estado === "pendiente" && r.rows[0].motivo_bloqueo === null, "vuelve a pendiente y se borra el motivo (queda en el historial)");
r = await db.query("select count(*)::int n from public.tarea_eventos where tarea_id = $1 and tipo = 'desbloqueada'", [TA]);
ok(r.rows[0].n === 1, "evento 'desbloqueada'");
r = await usuario(U.tana, ESTADO, [TA, "pendiente", null]);
ok(err(r, "transicion_invalida"), "no se desbloquea una que no está bloqueada");
r = await usuario(U.tana, ESTADO, [TA, "inventado", null]);
ok(err(r, "estado_invalido"), "un estado que no existe da error");

// -- tareas ajenas y roles
for (const [estado, motivo] of [["bloqueada", "motivo"], ["completada", null], ["anulada", "motivo"]]) {
  r = await usuario(U.tana, ESTADO, [TB, estado, motivo]);
  ok(err(r, "tarea_no_encontrada"), `ana NO puede pasar a '${estado}' la tarea de beto (como si no existiera)`);
}
r = await usuario(U.tana, ESTADO, [999999, "completada", null]);
ok(err(r, "tarea_no_encontrada"), "una tarea que no existe da el mismo error");
r = await usuario(U.tana, ESTADO, [TA, "anulada", "no quiero"]);
ok(err(r, "solo_admin"), "ana NO puede anular su propia tarea");
r = await usuario(U.tadm, ESTADO, [TA, "completada", null]);
ok(err(r, "solo_asignado"), "el admin NO completa la tarea por ana");
r = await usuario(U.tadm, ESTADO, [TA, "bloqueada", "motivo"]);
ok(err(r, "solo_asignado"), "ni la bloquea por ella");

// -- completar (también desde bloqueada, decisión D2) y no reabrir
r = await usuario(U.tbeto, ESTADO, [TB, "bloqueada", "Falta un dato"]);
r = await usuario(U.tbeto, ESTADO, [TB, "completada", null]);
ok(!r.error, "beto completa su tarea bloqueada sin desbloquearla antes");
r = await db.query("select estado, completada_en is not null as hora, motivo_bloqueo from public.tareas where id = $1", [TB]);
ok(r.rows[0].estado === "completada" && r.rows[0].hora && r.rows[0].motivo_bloqueo === null, "queda completada con la hora exacta y sin motivo de bloqueo");
r = await usuario(U.tana, ESTADO, [TA, "completada", null]);
ok(!r.error, "ana completa su tarea");
for (const [estado, motivo] of [["pendiente", null], ["bloqueada", "x"], ["completada", null]]) {
  r = await usuario(U.tana, ESTADO, [TA, estado, motivo]);
  ok(err(r, "transicion_invalida"), `una completada no pasa a '${estado}' (no se reabre)`);
}
r = await usuario(U.tadm, ESTADO, [TA, "anulada", "Ya no hace falta"]);
ok(err(r, "transicion_invalida"), "ni el admin anula una completada");

// -- anular
r = await usuario(U.tadm, ESTADO, [TLARGA, "anulada", null]);
ok(err(r, "motivo_obligatorio"), "el admin NO anula sin motivo");
r = await usuario(U.tadm, ESTADO, [TLARGA, "anulada", "Se cargó por error"]);
ok(!r.error, "el admin anula con motivo");
r = await db.query("select t.estado, t.motivo_anulacion, e.motivo from public.tareas t join public.tarea_eventos e on e.tarea_id = t.id and e.tipo = 'anulada' where t.id = $1", [TLARGA]);
ok(r.rows.length === 1 && r.rows[0].estado === "anulada" && r.rows[0].motivo === "Se cargó por error", "queda anulada, con el motivo en la tarea y en el historial");
r = await usuario(U.tana, ESTADO, [TLARGA, "completada", null]);
ok(err(r, "transicion_invalida"), "una anulada no se completa");

// -- cambiar el plazo
r = await usuario(U.tadm, CREAR, ["Con plazo a mover", null, [U.tana], FUTURO]);
const TP = Number(r.rows[0]?.id);
r = await usuario(U.tana, PLAZO, [TP, "2099-12-01 10:00"]);
ok(err(r, "solo_admin"), "ana NO puede cambiar el plazo de su tarea");
r = await usuario(U.tbeto, PLAZO, [TP, "2099-12-01 10:00"]);
ok(err(r, "tarea_no_encontrada"), "beto, con una tarea ajena, ni se entera de que existe");
r = await usuario(U.tadm, PLAZO, [TP, "2000-01-01 10:00"]);
ok(err(r, "plazo_pasado"), "no se cambia a una fecha pasada");
r = await usuario(U.tadm, PLAZO, [TP, FUTURO]);
ok(err(r, "plazo_igual"), "ni a la misma fecha");
r = await usuario(U.tadm, PLAZO, [TP, "2099-12-01 10:00"]);
ok(!r.error, "el admin cambia el plazo" + (r.error ? ": " + r.error : ""));
r = await db.query("select vence_antes = timestamptz '2099-11-25 03:30+00' as de, vence_despues = timestamptz '2099-12-01 13:00+00' as a from public.tarea_eventos where tarea_id = $1 and tipo = 'plazo_cambiado'", [TP]);
ok(r.rows.length === 1 && r.rows[0].de && r.rows[0].a, "evento 'plazo_cambiado' con de → a");
r = await db.query("select vence_en = timestamptz '2099-12-01 13:00+00' as ok from public.tareas where id = $1", [TP]);
ok(r.rows[0].ok, "la tarea queda con la fecha nueva");
r = await usuario(U.tadm, PLAZO, [TA, "2099-12-02 10:00"]);
ok(err(r, "transicion_invalida"), "no se cambia el plazo de una completada");
r = await usuario(U.tadm, PLAZO, [TLARGA, "2099-12-02 10:00"]);
ok(err(r, "transicion_invalida"), "ni el de una anulada");

// -- el historial no se toca
await sinSesion();
r = await db.query("update public.tarea_eventos set motivo = 'cambiado' where tarea_id = $1", [TA]).catch((e) => ({ error: e.message }));
ok(err(r, "historial_no_se_modifica"), "nadie (ni el superusuario) puede editar un evento");
r = await db.query("delete from public.tarea_eventos where tarea_id = $1", [TA]).catch((e) => ({ error: e.message }));
ok(err(r, "historial_no_se_modifica"), "ni borrarlo");
r = await db.query("truncate public.tarea_eventos").catch((e) => ({ error: e.message }));
ok(!!r.error, "ni vaciar la tabla");
r = await db.query("delete from public.tareas where id = $1", [TP]).catch((e) => ({ error: e.message }));
ok(!!r.error, "una tarea con historial no se puede borrar");
r = await db.query("delete from auth.users where id = $1", [U.tbeto]).catch((e) => ({ error: e.message }));
ok(!!r.error, "no se puede borrar a un usuario que tiene tareas (se lo desactiva)");

// -- un inactivo no ve ni toca nada
await db.exec(`update public.perfiles set activo = false where id = '${U.tana}'`);
ok((await idsVisibles(U.tana)).length === 0, "ana inactiva no ve sus tareas");
r = await usuario(U.tana, "select id from public.tarea_eventos");
ok(r.rows.length === 0, "ni su historial");
r = await usuario(U.tana, ESTADO, [TP, "bloqueada", "motivo"]);
ok(err(r, "no_autorizado"), "ni puede cambiarlas");
r = await usuario(U.tana, PLAZO, [TP, "2099-12-03 10:00"]);
ok(err(r, "no_autorizado"), "ni tocar el plazo");
await db.exec(`update public.perfiles set activo = true where id = '${U.tana}'`);

// -- funciones internas
for (const f of [
  "private.anotar_evento_tarea(bigint, text, text, timestamptz, timestamptz)",
  "private.hora_ar(timestamp)",
  "private.motivo_valido(text)",
  "private.tarea_evento_inmutable()",
]) {
  r = await db.query(`select has_function_privilege('authenticated', '${f}', 'execute') as puede`);
  ok(r.rows[0].puede === false, `nadie con sesión puede ejecutar ${f.split("(")[0]}`);
}

// =====================================================================
// Mensajería · Consultas: visto por lado, extracto y timbre de Realtime
// =====================================================================
// Una consulta vieja con varias líneas y muy larga, cargada ANTES de la
// migración (cuando todavía no existe el trigger que arma el extracto).
const textoLargo = "Primera línea\n\n  segunda línea\t" + "x".repeat(200);
const viejoLargo = (await db.query("select id from public.reportes order by id limit 1")).rows[0].id;
await db.query(
  "insert into public.reporte_mensajes (reporte_id, autor_id, de_admin, texto, creado_en) values ($1, $2, true, $3, now() + interval '1 minute')",
  [viejoLargo, U.admin, textoLargo],
);
await hasta("mensajeria_consultas");
await sinSesion();

const extractoDe = (t) => t.trim().replace(/\s+/g, " ").slice(0, 120);
let todosCompletos = true;
let cantidadViejas = 0;
for (const c of (await db.query("select id, ultimo_extracto from public.reportes")).rows) {
  const ult = (await db.query("select texto from public.reporte_mensajes where reporte_id = $1 order by creado_en desc, id desc limit 1", [c.id])).rows[0];
  cantidadViejas++;
  if (c.ultimo_extracto !== extractoDe(ult.texto)) todosCompletos = false;
}
ok(cantidadViejas > 5 && todosCompletos, "las consultas viejas quedaron con el extracto de su último mensaje");
const largoViejo = await cabecera(viejoLargo);
ok(largoViejo.ultimo_extracto === extractoDe(textoLargo) && largoViejo.ultimo_extracto.length === 120 && !/[\n\t]/.test(largoViejo.ultimo_extracto),
  "una consulta vieja larga y de varias líneas quedó en una línea y en 120 caracteres");
ok(largoViejo.visto_por_admin_en === null, "las consultas viejas arrancan sin visto de admin");

Object.assign(U, {
  madmin: "00000000-0000-0000-0000-000000000040",
  mana: "00000000-0000-0000-0000-000000000041",
  mbeto: "00000000-0000-0000-0000-000000000042",
  minac: "00000000-0000-0000-0000-000000000043",
});
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${U.madmin}','men.admin@portal.interno','{"nombre":"Marta Admin"}'),
    ('${U.mana}','men.ana@portal.interno','{"nombre":"Ana Mensaje"}'),
    ('${U.mbeto}','men.beto@portal.interno','{"nombre":"Beto Mensaje"}'),
    ('${U.minac}','men.inactivo@portal.interno','{"nombre":"Ina Mensaje"}');
  update public.perfiles set activo = true where id in ('${U.madmin}','${U.mana}','${U.mbeto}','${U.minac}');
  update public.perfiles set rol = 'admin' where id = '${U.madmin}';
  delete from realtime.messages;
`);

const avisos = async (topic) => (await db.query("select * from realtime.messages where topic = $1 order by id", [topic])).rows;
// Escuchar un canal: el GUC hace de "canal al que me uno" y se lee solo lo de ese canal.
async function escuchar(uid, topic, rol = "authenticated") {
  await db.exec(`select set_config('realtime.topic', '${topic ?? ""}', false)`);
  const res = await como(rol, uid, "select id from realtime.messages where topic = $1", [topic ?? ""]);
  await db.exec("select set_config('realtime.topic', '', false)");
  return res;
}
// jsonb reordena las claves: se compara el objeto, no el texto.
const esAviso = (payload, id) => Object.keys(payload ?? {}).sort().join() === "id,tipo" && payload.tipo === "consulta" && Number(payload.id) === Number(id);

// -- timbre
r = await usuario(U.mana, ABRIR, [null, "Ana: no me anda la impresora"]);
const MA = Number(idDe(r));
let aDueno = await avisos(`u:${U.mana}`);
let aAdmins = await avisos("admins");
ok(aDueno.length === 1 && aAdmins.length === 1, "abrir_consulta avisa al dueño (u:<id>) y a los admins");
ok(esAviso(aDueno[0]?.payload, MA) && esAviso(aAdmins[0]?.payload, MA),
  "el aviso es exactamente {tipo:'consulta', id}");
ok(aDueno[0]?.extension === "broadcast" && aDueno[0]?.event === "nuevo" && aDueno[0]?.private === true, "el aviso es un broadcast 'nuevo' por canal privado");
ok(!JSON.stringify(aDueno.concat(aAdmins)).includes("impresora"), "el aviso no lleva el texto del mensaje");

await usuario(U.mana, ENVIAR, [MA, "Ana: sigue sin andar"]);
ok((await avisos(`u:${U.mana}`)).length === 2 && (await avisos("admins")).length === 2, "un mensaje del dueño avisa al dueño y a los admins");
await usuario(U.madmin, ENVIAR, [MA, "Marta: ya lo miro"]);
aDueno = await avisos(`u:${U.mana}`);
aAdmins = await avisos("admins");
ok(aDueno.length === 3 && aAdmins.length === 3, "un mensaje de un admin avisa al dueño y a los admins");
ok(aDueno.concat(aAdmins).every((a) => esAviso(a.payload, MA)), "todos los avisos de la consulta llevan solo {tipo, id}");

r = await usuario(U.mbeto, ABRIR, [null, "Beto: necesito acceso a facturas"]);
const MB = Number(idDe(r));
ok((await avisos(`u:${U.mbeto}`)).length === 1 && (await avisos(`u:${U.mana}`)).length === 3, "el aviso de la consulta de beto no va al canal de ana");
r = await usuario(U.minac, ABRIR, [null, "Ina: antes de irme, una duda"]);
const MI = Number(idDe(r));
await db.exec(`update public.perfiles set activo = false where id = '${U.minac}'`);

// -- políticas del canal
ok((await escuchar(U.mana, `u:${U.mana}`)).rows.length === 3, "ana escucha los avisos de su canal");
ok((await escuchar(U.mana, `u:${U.mbeto}`)).rows.length === 0, "ana NO escucha el canal de otro empleado");
ok((await escuchar(U.mana, "admins")).rows.length === 0, "ana NO escucha el canal admins");
ok((await escuchar(U.mana, null)).rows.length === 0, "sin canal elegido no se lee nada");
ok((await escuchar(U.mbeto, `u:${U.mbeto}`)).rows.length === 1, "beto escucha su propio canal");
const totalAdmins = (await avisos("admins")).length;
ok(totalAdmins >= 5 && (await escuchar(U.madmin, "admins")).rows.length === totalAdmins, "un admin escucha el canal admins");
ok((await escuchar(U.madmin, `u:${U.mana}`)).rows.length === 0, "un admin tampoco escucha el canal personal de otro");
ok((await escuchar(U.minac, `u:${U.minac}`)).rows.length === 0 && (await avisos(`u:${U.minac}`)).length === 1, "un usuario inactivo no escucha ni su propio canal");
ok((await escuchar(U.minac, "admins")).rows.length === 0, "un usuario inactivo no escucha admins");
await db.exec(`update public.perfiles set activo = false where id = '${U.madmin}'`);
ok((await escuchar(U.madmin, "admins")).rows.length === 0, "un admin desactivado no escucha admins");
await db.exec(`update public.perfiles set activo = true where id = '${U.madmin}'`);
r = await escuchar(null, "admins", "anon");
ok(!!r.error || r.rows.length === 0, "sin sesión no se escucha nada");

r = await usuario(U.mana, "insert into realtime.messages (topic, extension, event, payload, private) values ($1, 'broadcast', 'nuevo', '{}', true)", [`u:${U.mbeto}`]);
ok(/row-level security/.test(r.error ?? ""), "authenticated NO puede insertar avisos (RLS, sin política de insert)" + (r.error ? ": " + r.error : ""));
r = await usuario(U.madmin, "insert into realtime.messages (topic, extension, event, payload, private) values ('admins', 'broadcast', 'nuevo', '{}', true)");
ok(/row-level security/.test(r.error ?? ""), "ni siquiera un admin puede insertar avisos");
r = await db.query("select count(*)::int n from pg_policies where schemaname = 'realtime' and tablename = 'messages' and cmd in ('INSERT','ALL','UPDATE','DELETE')");
ok(r.rows[0].n === 0, "realtime.messages no tiene políticas de escritura");
r = await db.query("select count(*)::int n from pg_policies where schemaname = 'realtime' and tablename = 'messages' and cmd = 'SELECT' and roles = '{authenticated}'");
ok(r.rows[0].n === 1, "realtime.messages tiene una sola política de lectura, solo para authenticated");

// -- ultimo_extracto
ok((await cabecera(MA)).ultimo_extracto === "Marta: ya lo miro", "ultimo_extracto sigue al último mensaje");
ok((await cabecera(MB)).ultimo_extracto === "Beto: necesito acceso a facturas", "abrir_consulta deja el primer mensaje como extracto");
await usuario(U.mbeto, ENVIAR, [MB, "Línea uno\nLínea dos\r\n\r\n\tLínea tres"]);
ok((await cabecera(MB)).ultimo_extracto === "Línea uno Línea dos Línea tres", "el extracto queda en una sola línea (saltos cambiados por espacio)");
await usuario(U.mbeto, ENVIAR, [MB, "z".repeat(300)]);
ok((await cabecera(MB)).ultimo_extracto === "z".repeat(120), "el extracto se corta en 120 caracteres");
await usuario(U.mbeto, ENVIAR, [MB, "y".repeat(120)]);
ok((await cabecera(MB)).ultimo_extracto === "y".repeat(120), "un mensaje de justo 120 caracteres entra entero");
await usuario(U.mbeto, ENVIAR, [MB, "corto"]);
ok((await cabecera(MB)).ultimo_extracto === "corto", "un mensaje nuevo reemplaza al extracto anterior");
ok((await cabecera(MB)).estado === "abierto", "el trigger no cambia el estado");

// -- el timbre nunca frena el mensaje: se rompe realtime.send y se escribe igual
await db.exec("alter function realtime.send(jsonb, text, text, boolean) rename to send_ok; create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $$ begin raise exception 'realtime roto'; end $$;");
r = await usuario(U.mana, ENVIAR, [MA, "Ana: con el timbre roto"]);
ok(!r.error && !!idDe(r), "con Realtime roto, enviar_mensaje_consulta guarda el mensaje igual" + (r.error ? ": " + r.error : ""));
ok((await cabecera(MA)).ultimo_extracto === "Ana: con el timbre roto" && (await mensajes(MA)).some((x) => x.texto === "Ana: con el timbre roto"), "con Realtime roto, el mensaje y el extracto quedan guardados");
r = await usuario(U.mana, ABRIR, [null, "Ana: abrir con el timbre roto"]);
ok(!r.error && !!idDe(r), "con Realtime roto, abrir_consulta también funciona");
await db.exec("drop function realtime.send(jsonb, text, text, boolean); alter function realtime.send_ok(jsonb, text, text, boolean) rename to send;");
r = await db.query("select has_function_privilege('authenticated', 'private.tocar_timbre(text, text, bigint)', 'execute') as puede");
ok(r.rows[0].puede === false, "nadie con sesión puede ejecutar private.tocar_timbre");
const antesTimbre = (await avisos("admins")).length;
await usuario(U.mana, ENVIAR, [MA, "Ana: timbre repuesto"]);
ok((await avisos("admins")).length === antesTimbre + 1, "restaurado Realtime, vuelve a sonar el timbre");

// -- "visto" por lado
let cm = await cabecera(MA);
ok(cm.visto_por_autor_en === null && cm.visto_por_admin_en === null, "una consulta nueva no está vista por nadie");
r = await usuario(U.madmin, LEIDA, [MA]);
cm = await cabecera(MA);
ok(!r.error && cm.visto_por_admin_en !== null && cm.visto_por_autor_en === null, "un admin que no es el dueño marca visto_por_admin_en y no toca visto_por_autor_en");
const vistoAdmin = +cm.visto_por_admin_en;
r = await usuario(U.mana, LEIDA, [MA]);
cm = await cabecera(MA);
ok(!r.error && cm.visto_por_autor_en !== null && +cm.visto_por_admin_en === vistoAdmin, "el dueño marca visto_por_autor_en y no toca el del admin");
const antesAjeno = await cabecera(MA);
r = await usuario(U.mbeto, LEIDA, [MA]);
cm = await cabecera(MA);
ok(!r.error && +cm.visto_por_autor_en === +antesAjeno.visto_por_autor_en && +cm.visto_por_admin_en === +antesAjeno.visto_por_admin_en, "un empleado ajeno no cambia nada (sin error, como siempre)");
const antesInac = await cabecera(MI);
r = await usuario(U.minac, LEIDA, [MI]);
ok(!r.error && (await cabecera(MI)).visto_por_autor_en === antesInac.visto_por_autor_en, "un inactivo no marca nada");
r = await usuario(U.madmin, ABRIR, [null, "Marta: una consulta propia"]);
const MM = Number(idDe(r));
await usuario(U.madmin, LEIDA, [MM]);
cm = await cabecera(MM);
ok(cm.visto_por_autor_en !== null && cm.visto_por_admin_en === null, "un admin en su propia consulta cuenta como dueño (lado autor)");
r = await usuario(U.madmin, "update public.reportes set visto_por_admin_en = now() where id = $1", [MA]);
ok(!!r.error, "nadie escribe visto_por_admin_en directo (ni un admin)");
r = await usuario(U.mana, "update public.reportes set ultimo_extracto = 'otro' where id = $1", [MA]);
ok(!!r.error, "nadie escribe ultimo_extracto directo");
r = await db.query(`select
  has_column_privilege('authenticated', 'public.reportes', 'visto_por_admin_en', 'update') u1,
  has_column_privilege('authenticated', 'public.reportes', 'visto_por_admin_en', 'insert') i1,
  has_column_privilege('authenticated', 'public.reportes', 'ultimo_extracto', 'update') u2,
  has_column_privilege('authenticated', 'public.reportes', 'ultimo_extracto', 'insert') i2`);
ok(!r.rows[0].u1 && !r.rows[0].i1 && !r.rows[0].u2 && !r.rows[0].i2, "no hay grant de insert ni update en las columnas nuevas");
r = await db.query("select has_function_privilege('anon', 'public.marcar_consulta_leida(bigint)', 'execute') a");
ok(r.rows[0].a === false, "sin sesión no se llama a marcar_consulta_leida");
for (const f of ["private.al_crear_mensaje_consulta()", "private.extracto_mensaje(text)"]) {
  r = await db.query(`select has_function_privilege('authenticated', '${f}', 'execute') as puede`);
  ok(r.rows[0].puede === false, `nadie con sesión puede ejecutar ${f.split("(")[0]}`);
}

// =====================================================================
// Mensajería · Tareas: chat por tarea, visto por lado y timbre de Realtime
// =====================================================================
// "q" no deja que una función o tabla que todavía no existe corte la prueba:
// el error vuelve en el resultado y la comprobación cuenta como FALLA.
const q = (sql, params) => db.query(sql, params).catch((e) => ({ error: e.message, rows: [] }));
await hasta("tarea_mensajes");
await sinSesion();
Object.assign(U, {
  cadm: "00000000-0000-0000-0000-000000000050",
  cadm2: "00000000-0000-0000-0000-000000000051",
  cana: "00000000-0000-0000-0000-000000000052",
  cbeto: "00000000-0000-0000-0000-000000000053",
  cinac: "00000000-0000-0000-0000-000000000054",
  cfre: "00000000-0000-0000-0000-000000000055",
});
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${U.cadm}','chat.admin@portal.interno','{"nombre":"Carla Admin"}'),
    ('${U.cadm2}','chat.admin2@portal.interno','{"nombre":"Camilo Admin"}'),
    ('${U.cana}','chat.ana@portal.interno','{"nombre":"Ana Chat"}'),
    ('${U.cbeto}','chat.beto@portal.interno','{"nombre":"Beto Chat"}'),
    ('${U.cinac}','chat.inactivo@portal.interno','{"nombre":"Ina Chat"}'),
    ('${U.cfre}','chat.freno@portal.interno','{"nombre":"Fer Freno"}');
  update public.perfiles set activo = true where id in ('${U.cadm}','${U.cadm2}','${U.cana}','${U.cbeto}','${U.cinac}','${U.cfre}');
  update public.perfiles set rol = 'admin' where id in ('${U.cadm}','${U.cadm2}');
`);
const ENVIAR_T = "select public.enviar_mensaje_tarea($1::bigint, $2::text) as id";
const LEIDA_T = "select public.marcar_tarea_leida($1::bigint)";
const tarea = async (id) => (await db.query("select * from public.tareas where id = $1", [id])).rows[0];
const mensajesT = async (id) => (await q("select * from public.tarea_mensajes where tarea_id = $1 order by id", [id])).rows;
const crearPara = async (adm, titulo, persona) => Number((await usuario(adm, CREAR, [titulo, null, `{${persona}}`, FUTURO])).rows[0]?.id);
const esAvisoT = (payload, id) => Object.keys(payload ?? {}).sort().join() === "id,tipo" && payload.tipo === "tarea" && Number(payload.id) === Number(id);

const TCA = await crearPara(U.cadm, "Chat de Ana", U.cana);
const TCB = await crearPara(U.cadm, "Chat de Beto", U.cbeto);
const TCI = await crearPara(U.cadm, "Chat de Ina", U.cinac);
const TCAD = await crearPara(U.cadm, "Chat de la admin", U.cadm);
await db.exec(`update public.perfiles set activo = false where id = '${U.cinac}'`);
await db.exec("delete from realtime.messages");

// -- la tabla: RLS, grants e índice
r = await q("select relrowsecurity from pg_class where relname = 'tarea_mensajes' and relnamespace = 'public'::regnamespace");
ok(r.rows[0]?.relrowsecurity === true, "tarea_mensajes tiene RLS activo");
r = await q(`select has_table_privilege('authenticated', 'public.tarea_mensajes', 'select') s,
  has_table_privilege('authenticated', 'public.tarea_mensajes', 'insert') i,
  has_table_privilege('authenticated', 'public.tarea_mensajes', 'update') u,
  has_table_privilege('authenticated', 'public.tarea_mensajes', 'delete') d,
  has_table_privilege('anon', 'public.tarea_mensajes', 'select') a`);
ok(r.rows[0]?.s === true && r.rows[0]?.i === false && r.rows[0]?.u === false && r.rows[0]?.d === false && r.rows[0]?.a === false,
  "tarea_mensajes: authenticated solo lee; anon nada" + (r.error ? ": " + r.error : ""));
r = await q("select count(*)::int n from pg_indexes where schemaname = 'public' and tablename = 'tarea_mensajes' and indexdef ilike '%(tarea_id, creado_en)%'");
ok(r.rows[0]?.n === 1, "tarea_mensajes tiene el índice (tarea_id, creado_en)");

// -- quién escribe
r = await usuario(U.cana, ENVIAR_T, [TCA, "  Ana: ya empecé  "]);
const m1 = Number(idDe(r));
ok(!r.error && m1 > 0, "el asignado escribe en su tarea" + (r.error ? ": " + r.error : ""));
let ms = await mensajesT(TCA);
ok(ms.length === 1 && ms[0].texto === "Ana: ya empecé" && ms[0].de_admin === false && ms[0].autor_id === U.cana && ms[0].autor_nombre === "Ana Chat",
  "el mensaje queda limpio, con autor y foto del nombre, y no es de admin");
r = await usuario(U.cadm, ENVIAR_T, [TCA, "Carla: gracias, avisame"]);
ok(!r.error, "un admin escribe en la tarea de otro" + (r.error ? ": " + r.error : ""));
r = await usuario(U.cadm2, ENVIAR_T, [TCA, "Camilo: yo también miro"]);
ok(!r.error, "cualquier admin escribe, no solo quien la creó" + (r.error ? ": " + r.error : ""));
ms = await mensajesT(TCA);
ok(ms.length === 3 && ms[1].de_admin === true && ms[2].de_admin === true && ms[1].autor_nombre === "Carla Admin", "los mensajes de admins van con de_admin = true");
r = await usuario(U.cbeto, ENVIAR_T, [TCA, "Beto: me meto"]);
ok(err(r, "tarea_no_encontrada"), "otro empleado recibe tarea_no_encontrada" + (r.error ? "" : " (no dio error)"));
r = await usuario(U.cbeto, ENVIAR_T, [999999, "no existe"]);
ok(err(r, "tarea_no_encontrada"), "una tarea que no existe da el mismo error");
r = await usuario(U.cinac, ENVIAR_T, [TCI, "Ina: sigo acá"]);
ok(err(r, "no_autorizado"), "un inactivo no escribe, ni en su propia tarea" + (r.error ? "" : " (no dio error)"));
r = await como("anon", null, ENVIAR_T, [TCA, "anon"]);
ok(!!r.error, "sin sesión no se llama a enviar_mensaje_tarea");
r = await q("select has_function_privilege('anon', 'public.enviar_mensaje_tarea(bigint, text)', 'execute') a, has_function_privilege('authenticated', 'public.enviar_mensaje_tarea(bigint, text)', 'execute') u");
ok(r.rows[0]?.a === false && r.rows[0]?.u === true, "enviar_mensaje_tarea: anon no, authenticated sí");
r = await usuario(U.cana, "insert into public.tarea_mensajes (tarea_id, autor_id, de_admin, texto) values ($1, $2, false, 'directo')", [TCA, U.cana]);
ok(!!r.error, "insertar directo en tarea_mensajes falla (no hay grant)");
r = await usuario(U.cadm, "insert into public.tarea_mensajes (tarea_id, autor_id, de_admin, texto) values ($1, $2, true, 'directo')", [TCA, U.cadm]);
ok(!!r.error, "ni un admin inserta directo");

// -- validaciones
const antesVal = (await mensajesT(TCA)).length;
for (const [txt, nombre] of [["", "vacío"], ["   \n\t  ", "de solo espacios"], [null, "nulo"]]) {
  r = await usuario(U.cana, ENVIAR_T, [TCA, txt]);
  ok(err(r, "texto_vacio"), `un texto ${nombre} se rechaza (texto_vacio)`);
}
r = await usuario(U.cana, ENVIAR_T, [TCA, "x".repeat(2001)]);
ok(err(r, "texto_largo"), "más de 2000 caracteres se rechaza (texto_largo)");
r = await usuario(U.cana, ENVIAR_T, [TCA, "x".repeat(2000)]);
ok(!r.error, "2000 caracteres justos entran" + (r.error ? ": " + r.error : ""));
r = await usuario(U.cana, ENVIAR_T, [TCA, "x".repeat(2000) + "   \n"]);
ok(!r.error, "los espacios del borde no cuentan para el largo");
ok((await mensajesT(TCA)).length === antesVal + 2, "los rechazados no dejaron nada guardado");

// -- estados de la tarea
await usuario(U.cbeto, ESTADO, [TCB, "completada", null]);
r = await usuario(U.cbeto, ENVIAR_T, [TCB, "Beto: terminé"]);
ok(!r.error, "en una tarea completada se puede escribir" + (r.error ? ": " + r.error : ""));
r = await usuario(U.cadm, ENVIAR_T, [TCB, "Carla: gracias"]);
ok(!r.error, "un admin también escribe en una completada" + (r.error ? ": " + r.error : ""));
const TCX = await crearPara(U.cadm, "Chat anulada", U.cbeto);
await usuario(U.cbeto, ENVIAR_T, [TCX, "Beto: antes de anularse"]);
await usuario(U.cadm, ESTADO, [TCX, "anulada", "ya no hace falta"]);
r = await usuario(U.cbeto, ENVIAR_T, [TCX, "Beto: después"]);
ok(err(r, "tarea_anulada"), "en una tarea anulada el asignado recibe tarea_anulada" + (r.error ? "" : " (no dio error)"));
r = await usuario(U.cadm, ENVIAR_T, [TCX, "Carla: después"]);
ok(err(r, "tarea_anulada"), "en una tarea anulada ni un admin escribe");
ok((await mensajesT(TCX)).length === 1, "la anulada conserva su mensaje anterior y no suma nada");
r = await usuario(U.cbeto, "select id from public.tarea_mensajes where tarea_id = $1", [TCX]);
ok(r.rows.length === 1, "en una anulada el asignado sigue leyendo la conversación");

// -- quién lee
r = await usuario(U.cana, "select id from public.tarea_mensajes where tarea_id = $1", [TCA]);
ok(r.rows.length === (await mensajesT(TCA)).length && r.rows.length >= 3, "el asignado lee los mensajes de su tarea");
r = await usuario(U.cana, "select id from public.tarea_mensajes where tarea_id <> $1", [TCA]);
ok(r.rows.length === 0, "el asignado no lee los de las tareas de otros");
r = await usuario(U.cadm2, "select id from public.tarea_mensajes");
ok(r.rows.length === (await q("select id from public.tarea_mensajes")).rows.length && r.rows.length > 0, "un admin lee los mensajes de todas las tareas");
r = await usuario(U.cbeto, "select id from public.tarea_mensajes where tarea_id = $1", [TCA]);
ok(r.rows.length === 0, "otro empleado no lee la conversación");
r = await usuario(U.cinac, "select id from public.tarea_mensajes");
ok(r.rows.length === 0, "un inactivo no lee ninguna conversación, ni la de su tarea");
r = await como("anon", null, "select id from public.tarea_mensajes");
ok(!!r.error || r.rows.length === 0, "sin sesión no se lee nada");
await db.exec(`update public.perfiles set activo = false where id = '${U.cana}'`);
r = await usuario(U.cana, "select id from public.tarea_mensajes");
ok(r.rows.length === 0, "un asignado desactivado después deja de leer");
await db.exec(`update public.perfiles set activo = true where id = '${U.cana}'`);
await db.exec(`update public.perfiles set activo = false where id = '${U.cadm2}'`);
r = await usuario(U.cadm2, "select id from public.tarea_mensajes");
ok(r.rows.length === 0, "un admin desactivado no lee");
await db.exec(`update public.perfiles set activo = true where id = '${U.cadm2}'`);

// -- inmutable
const mid = ms[0]?.id ?? 0;
r = await q("update public.tarea_mensajes set texto = 'editado' where id = $1", [mid]);
ok(!!r.error, "nadie (ni el superusuario) edita un mensaje" + (r.error ? "" : " (no dio error)"));
r = await q("delete from public.tarea_mensajes where id = $1", [mid]);
ok(!!r.error, "ni lo borra");
r = await q("truncate public.tarea_mensajes");
ok(!!r.error, "ni vacía la tabla");
r = await usuario(U.cadm, "update public.tarea_mensajes set texto = 'editado' where id = $1", [mid]);
ok(!!r.error, "un admin con sesión tampoco edita");
r = await usuario(U.cadm, "delete from public.tarea_mensajes where id = $1", [mid]);
ok(!!r.error && (await mensajesT(TCA))[0]?.id === mid, "ni borra con sesión");
r = await q("select confdeltype from pg_constraint where conrelid = 'public.tarea_mensajes'::regclass and contype = 'f' and confrelid = 'public.tareas'::regclass");
ok(r.rows[0]?.confdeltype === "r", "la clave a tareas es on delete restrict");
r = await q("delete from public.tareas where id = $1", [TCX]);
ok(!!r.error, "no se puede borrar una tarea con mensajes");

// -- ultimo_mensaje_en / ultimo_mensaje_de
let tt = await tarea(TCAD);
ok(tt.ultimo_mensaje_en === null && tt.ultimo_mensaje_de === null && tt.visto_por_asignado_en === null && tt.visto_por_admin_en === null, "una tarea nueva arranca sin mensajes ni vistos");
const TCN = await crearPara(U.cadm, "Chat orden", U.cana);
await usuario(U.cana, ENVIAR_T, [TCN, "uno"]);
tt = await tarea(TCN);
ok(tt.ultimo_mensaje_de === "asignado" && tt.ultimo_mensaje_en !== null, "escribe el asignado: ultimo_mensaje_de = asignado");
await usuario(U.cadm2, ENVIAR_T, [TCN, "dos"]);
tt = await tarea(TCN);
ok(tt.ultimo_mensaje_de === "admin", "escribe un admin que no es el asignado: ultimo_mensaje_de = admin");
const enAdmin = +tt.ultimo_mensaje_en;
await usuario(U.cana, ENVIAR_T, [TCN, "tres"]);
tt = await tarea(TCN);
ok(tt.ultimo_mensaje_de === "asignado" && +tt.ultimo_mensaje_en >= enAdmin, "vuelve a escribir el asignado: vuelve a asignado");
r = await usuario(U.cadm, ENVIAR_T, [TCAD, "Carla: nota para mí"]);
tt = await tarea(TCAD);
ok(!r.error && tt.ultimo_mensaje_de === "asignado", "un admin asignado a su propia tarea cuenta como asignado" + (r.error ? ": " + r.error : ""));
ok((await mensajesT(TCAD))[0]?.de_admin === false, "y su mensaje no es de_admin");
r = await usuario(U.cadm2, ENVIAR_T, [TCAD, "Camilo: ok"]);
ok((await mensajesT(TCAD))[1]?.de_admin === true && (await tarea(TCAD)).ultimo_mensaje_de === "admin", "otro admin en la tarea de un admin sí es de_admin");
tt = await tarea(TCN);
ok(tt.estado === "pendiente", "escribir no cambia el estado");
r = await q("select count(*)::int n from public.tarea_eventos where tarea_id = $1", [TCN]);
ok(r.rows[0]?.n === 1, "escribir no suma eventos al historial");

// -- columnas nuevas de tareas: las ve quien ya ve la tarea
r = await usuario(U.cana, "select ultimo_mensaje_en, ultimo_mensaje_de, visto_por_asignado_en, visto_por_admin_en from public.tareas where id = $1", [TCN]);
ok(!r.error && r.rows.length === 1 && r.rows[0].ultimo_mensaje_de === "asignado", "el asignado ve las columnas nuevas de su tarea" + (r.error ? ": " + r.error : ""));
r = await usuario(U.cadm2, "select ultimo_mensaje_de from public.tareas where id = $1", [TCN]);
ok(r.rows.length === 1, "un admin las ve");
r = await usuario(U.cbeto, "select ultimo_mensaje_de from public.tareas where id = $1", [TCN]);
ok(r.rows.length === 0, "otro empleado no ve la tarea ni sus columnas");
r = await usuario(U.cadm, "update public.tareas set ultimo_mensaje_de = 'admin', visto_por_admin_en = now(), visto_por_asignado_en = now(), ultimo_mensaje_en = now() where id = $1", [TCN]);
ok(!!r.error, "nadie escribe las columnas nuevas directo, ni un admin");
r = await q(`select has_column_privilege('authenticated', 'public.tareas', 'ultimo_mensaje_en', 'update') a,
  has_column_privilege('authenticated', 'public.tareas', 'visto_por_asignado_en', 'update') b,
  has_column_privilege('authenticated', 'public.tareas', 'visto_por_admin_en', 'insert') c`);
ok(r.rows[0]?.a === false && r.rows[0]?.b === false && r.rows[0]?.c === false, "no hay grant de escritura en las columnas nuevas");

// -- marcar_tarea_leida
r = await q("select has_function_privilege('anon', 'public.marcar_tarea_leida(bigint)', 'execute') a, has_function_privilege('authenticated', 'public.marcar_tarea_leida(bigint)', 'execute') u");
ok(r.rows[0]?.a === false && r.rows[0]?.u === true, "marcar_tarea_leida: anon no, authenticated sí");
r = await usuario(U.cana, LEIDA_T, [TCN]);
tt = await tarea(TCN);
ok(!r.error && tt.visto_por_asignado_en !== null && tt.visto_por_admin_en === null, "el asignado marca visto_por_asignado_en y no toca el del admin" + (r.error ? ": " + r.error : ""));
const vAsig = +tt.visto_por_asignado_en;
r = await usuario(U.cadm2, LEIDA_T, [TCN]);
tt = await tarea(TCN);
ok(!r.error && tt.visto_por_admin_en !== null && +tt.visto_por_asignado_en === vAsig, "un admin que no es el asignado marca visto_por_admin_en y no toca el del asignado" + (r.error ? ": " + r.error : ""));
const antesAj = await tarea(TCN);
r = await usuario(U.cbeto, LEIDA_T, [TCN]);
tt = await tarea(TCN);
ok(err(r, "tarea_no_encontrada") && +tt.visto_por_admin_en === +antesAj.visto_por_admin_en && +tt.visto_por_asignado_en === +antesAj.visto_por_asignado_en, "un ajeno recibe tarea_no_encontrada y no cambia nada");
r = await usuario(U.cana, LEIDA_T, [999999]);
ok(err(r, "tarea_no_encontrada"), "una tarea inexistente da tarea_no_encontrada");
r = await usuario(U.cinac, LEIDA_T, [TCI]);
ok(err(r, "no_autorizado") && (await tarea(TCI)).visto_por_asignado_en === null, "un inactivo no marca nada");
r = await usuario(U.cadm, LEIDA_T, [TCAD]);
tt = await tarea(TCAD);
ok(!r.error && tt.visto_por_asignado_en !== null && tt.visto_por_admin_en === null, "un admin en su propia tarea cuenta como asignado");
r = await usuario(U.cana, LEIDA_T, [TCX]);
ok(err(r, "tarea_no_encontrada"), "marcar la tarea (anulada) de otro tampoco");
r = await usuario(U.cbeto, LEIDA_T, [TCX]);
ok(!r.error, "en una tarea anulada el asignado puede marcar como leída" + (r.error ? ": " + r.error : ""));
ok((await tarea(TCN)).estado === "pendiente", "marcar como leída no cambia el estado");

// -- timbre
await db.exec("delete from realtime.messages");
r = await usuario(U.cana, ENVIAR_T, [TCN, "Ana: timbre secreto"]);
const aAsig = await avisos(`u:${U.cana}`);
const aAdm = await avisos("admins");
ok(aAsig.length === 1 && aAdm.length === 1, "un mensaje avisa al asignado (u:<id>) y a los admins");
ok(esAvisoT(aAsig[0]?.payload, TCN) && esAvisoT(aAdm[0]?.payload, TCN), "el aviso es exactamente {tipo:'tarea', id}");
ok(aAsig[0]?.extension === "broadcast" && aAsig[0]?.event === "nuevo" && aAsig[0]?.private === true, "es un broadcast 'nuevo' por canal privado");
ok(!JSON.stringify(aAsig.concat(aAdm)).includes("secreto"), "el aviso no lleva el texto");
await usuario(U.cadm2, ENVIAR_T, [TCN, "Camilo: respuesta"]);
ok((await avisos(`u:${U.cana}`)).length === 2 && (await avisos("admins")).length === 2, "un mensaje de un admin avisa igual al asignado y a los admins");
ok((await avisos(`u:${U.cadm2}`)).length === 0 && (await avisos(`u:${U.cbeto}`)).length === 0, "no avisa al canal de quien escribe ni al de otros");
ok((await avisos(`u:${U.cana}`)).concat(await avisos("admins")).every((a) => esAvisoT(a.payload, TCN)), "todos los avisos llevan solo {tipo, id}");
await usuario(U.cbeto, ENVIAR_T, [TCN, "ajeno"]);
ok((await avisos("admins")).length === 2, "un mensaje rechazado no avisa a nadie");
ok((await escuchar(U.cana, `u:${U.cana}`)).rows.length === 2, "el asignado escucha sus avisos de tarea");
ok((await escuchar(U.cbeto, `u:${U.cana}`)).rows.length === 0, "otro empleado no escucha el canal del asignado");

// -- el timbre nunca frena el mensaje
await db.exec("alter function realtime.send(jsonb, text, text, boolean) rename to send_ok; create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $$ begin raise exception 'realtime roto'; end $$;");
r = await usuario(U.cana, ENVIAR_T, [TCN, "Ana: con el timbre roto"]);
ok(!r.error && !!idDe(r), "con Realtime roto, enviar_mensaje_tarea guarda el mensaje igual" + (r.error ? ": " + r.error : ""));
tt = await tarea(TCN);
ok((await mensajesT(TCN)).some((x) => x.texto === "Ana: con el timbre roto") && tt.ultimo_mensaje_de === "asignado", "con Realtime roto, el mensaje y ultimo_mensaje_* quedan guardados");
await db.exec("drop function realtime.send(jsonb, text, text, boolean); alter function realtime.send_ok(jsonb, text, text, boolean) rename to send;");
const antesT = (await avisos("admins")).length;
await usuario(U.cana, ENVIAR_T, [TCN, "Ana: timbre repuesto"]);
ok((await avisos("admins")).length === antesT + 1, "restaurado Realtime, vuelve a sonar el timbre");

// -- freno: 30 por hora sumando consultas y tareas
const TCF = await crearPara(U.cadm, "Chat freno", U.cfre);
r = await usuario(U.cfre, ABRIR, [null, "Fer: consulta para el freno"]);
const CF = Number(idDe(r));
for (let i = 0; i < 14; i++) await usuario(U.cfre, ENVIAR, [CF, `consulta ${i}`]);
for (let i = 0; i < 15; i++) {
  r = await usuario(U.cfre, ENVIAR_T, [TCF, `tarea ${i}`]);
  if (r.error) break;
}
const totalFreno = (await q("select (select count(*) from public.reporte_mensajes where autor_id = $1) + (select count(*) from public.tarea_mensajes where autor_id = $1) as n", [U.cfre])).rows[0]?.n;
ok(Number(totalFreno) === 30 && !r.error, "30 mensajes entre consultas y tareas entran (1 + 14 de consulta, 15 de tarea)");
r = await usuario(U.cfre, ENVIAR_T, [TCF, "el 31"]);
ok(err(r, "demasiados_mensajes"), "el mensaje 31 en una tarea da demasiados_mensajes (suma las dos tablas)" + (r.error ? "" : " (no dio error)"));
r = await usuario(U.cfre, ENVIAR, [CF, "el 31 en consulta"]);
ok(err(r, "demasiados_mensajes"), "y en una consulta también: el freno es de la persona");
r = await usuario(U.cfre, ABRIR, [null, "Fer: otra consulta"]);
ok(err(r, "demasiados_mensajes"), "tampoco puede abrir otra consulta");
r = await usuario(U.cadm, ENVIAR_T, [TCF, "Carla: yo sí puedo"]);
ok(!r.error, "el freno no alcanza a otra persona" + (r.error ? ": " + r.error : ""));

// -- a quien escribió no se lo borra (se lo desactiva); el mensaje queda intacto
const antesBorrar = (await mensajesT(TCA)).length;
r = await q("delete from public.perfiles where id = $1", [U.cadm2]);
ok(!!r.error && /foreign key constraint "tarea_mensajes_autor_id_fkey"/.test(r.error), "no se puede borrar a un perfil que escribió un mensaje de tarea" + (r.error ? "" : " (no dio error)"));
ok((await q("select id from public.perfiles where id = $1", [U.cadm2])).rows.length === 1, "el perfil sigue ahí");
ms = await mensajesT(TCA);
ok(ms.length === antesBorrar && ms.some((x) => x.autor_id === U.cadm2 && x.autor_nombre === "Camilo Admin"), "y su mensaje queda intacto, con autor y nombre");

// -- funciones internas
for (const f of ["private.al_crear_mensaje_tarea()", "private.tarea_mensaje_inmutable()"]) {
  r = await q(`select has_function_privilege('authenticated', '${f}', 'execute') as puede`);
  ok(r.rows[0]?.puede === false, `nadie con sesión puede ejecutar ${f.split("(")[0]}`);
}

// =====================================================================
// Vencidas bloqueadas, avisos leídos y mi cumpleaños (27/11)
// =====================================================================
await hasta("vencidas_avisos_cumple");
await sinSesion();
Object.assign(U, {
  vadm: "00000000-0000-0000-0000-000000000060", // admin SIN el permiso
  vhab: "00000000-0000-0000-0000-000000000061", // admin CON el permiso
  vliq: "00000000-0000-0000-0000-000000000062", // NO admin, CON el permiso
  vana: "00000000-0000-0000-0000-000000000063",
  vbeto: "00000000-0000-0000-0000-000000000064",
  vinac: "00000000-0000-0000-0000-000000000065", // con el permiso, pero inactivo
  vtmp: "00000000-0000-0000-0000-000000000066", // se desactiva más abajo
});
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${U.vadm}','ven.admin@portal.interno','{"nombre":"Vera Admin"}'),
    ('${U.vhab}','ven.habilita@portal.interno','{"nombre":"Hilda Habilita"}'),
    ('${U.vliq}','ven.liq@portal.interno','{"nombre":"Lito Habilita"}'),
    ('${U.vana}','ven.ana@portal.interno','{"nombre":"Ana Vence"}'),
    ('${U.vbeto}','ven.beto@portal.interno','{"nombre":"Beto Vence"}'),
    ('${U.vinac}','ven.inactivo@portal.interno','{"nombre":"Ina Vence"}'),
    ('${U.vtmp}','ven.tmp@portal.interno','{"nombre":"Tito Vence"}');
  update public.perfiles set activo = true where id in ('${U.vadm}','${U.vhab}','${U.vliq}','${U.vana}','${U.vbeto}','${U.vinac}','${U.vtmp}');
  update public.perfiles set rol = 'admin' where id in ('${U.vadm}','${U.vhab}');
`);
const HAB = "select public.habilitar_tarea_vencida($1::bigint, $2::text, $3::timestamp)";
const PARA_HAB = "select * from public.tareas_para_habilitar()";
const DAR_HAB = (a, valor = true) => `update public.perfiles set habilita_vencidas = ${valor} where id = '${a}' returning id`;
const NUEVA = "2099-12-01 18:00"; // hora de Argentina = 21:00 UTC
const vencer = (ids) => q(`update public.tareas set vence_en = now() - interval '2 hours' where id in (${ids.join(",")})`);
const fila = async (id) => (await db.query("select * from public.tareas where id = $1", [id])).rows[0];
const eventosDe = async (id, tipo) => (await db.query("select * from public.tarea_eventos where tarea_id = $1 and tipo = $2 order by id", [id, tipo])).rows;

// -- el permiso
r = await q("select column_default, is_nullable from information_schema.columns where table_name = 'perfiles' and column_name = 'habilita_vencidas'");
ok(r.rows[0]?.column_default === "false" && r.rows[0]?.is_nullable === "NO", "habilita_vencidas: columna nueva, falso por defecto");
r = await usuario(U.vadm, DAR_HAB(U.vhab));
ok(r.rows.length === 1, "un admin le da el permiso a otra persona" + (r.error ? ": " + r.error : ""));
r = await q("select valor, perfil_id, cambiado_por, cambiado_por_usuario from public.permiso_eventos where permiso = 'habilita_vencidas' order by id");
ok(r.rows.length === 1 && r.rows[0].valor === true && r.rows[0].perfil_id === U.vhab && r.rows[0].cambiado_por === U.vadm && r.rows[0].cambiado_por_usuario === "ven.admin", "el cambio queda en permiso_eventos (a quién, quién y que se lo dio)");
await usuario(U.vadm, DAR_HAB(U.vliq));
await usuario(U.vadm, DAR_HAB(U.vinac));
r = await usuario(U.vhab, DAR_HAB(U.vhab, false));
ok(err(r, "no_podes_cambiar_tus_permisos"), "nadie se cambia su propio habilita_vencidas (ni para sacárselo)");
r = await usuario(U.vadm, DAR_HAB(U.vadm));
ok(err(r, "no_podes_cambiar_tus_permisos"), "un admin no se da el permiso a sí mismo");
r = await usuario(U.vliq, DAR_HAB(U.vbeto));
ok(!!r.error || r.rows.length === 0, "un no admin con el permiso NO se lo puede dar a otro");
r = await usuario(U.vana, DAR_HAB(U.vana));
ok(!!r.error || r.rows.length === 0, "un empleado no se da el permiso");
ok((await q("select habilita_vencidas from public.perfiles where id = $1", [U.vana])).rows[0]?.habilita_vencidas === false, "y sigue sin tenerlo");
await sinSesion();
await db.exec(`update public.perfiles set activo = false where id = '${U.vinac}'`);
for (const f of ["private.registrar_cambio_habilita_vencidas()"]) {
  r = await q(`select has_function_privilege('authenticated', '${f}', 'execute') as puede`);
  ok(r.rows[0]?.puede === false, `nadie con sesión puede ejecutar ${f.split("(")[0]}`);
}
r = await q("select has_function_privilege('anon', 'public.habilitar_tarea_vencida(bigint, text, timestamp)', 'execute') a, has_function_privilege('anon', 'public.tareas_para_habilitar()', 'execute') b");
ok(r.rows[0]?.a === false && r.rows[0]?.b === false, "sin sesión no se llama a habilitar_tarea_vencida ni a tareas_para_habilitar");

// -- tareas de prueba
const V1 = await crearPara(U.vadm, "Vence 1 de Ana", U.vana);
const V2 = await crearPara(U.vadm, "Vence 2 de Ana (en espera)", U.vana);
const V3 = await crearPara(U.vadm, "Vence 3 de Ana (gracia que vence)", U.vana);
const V4 = await crearPara(U.vadm, "Vence de Hilda", U.vhab);
const V5 = await crearPara(U.vadm, "No vence de Beto", U.vbeto);
const V6 = await crearPara(U.vadm, "Vence 4 de Ana", U.vana);
const V7 = await crearPara(U.vadm, "Vence de Beto, se anula", U.vbeto);
const V8 = await crearPara(U.vadm, "Vence de Tito (inactivo)", U.vtmp);
ok([V1, V2, V3, V4, V5, V6, V7, V8].every((x) => x > 0), "se crean las tareas de prueba");
r = await usuario(U.vana, ESTADO, [V2, "bloqueada", "Espero a Facturación"]);
ok(!r.error, "antes de vencer, Ana pone una en espera");
r = await vencer([V1, V2, V3, V4, V6, V7, V8]);
ok(!r.error, "(se vencen a mano, como superusuario)");
await sinSesion();
await db.exec(`update public.perfiles set activo = false where id = '${U.vtmp}'`);
const venceV1 = (await fila(V1)).vence_en;

// -- vencida = bloqueada para el asignado
r = await usuario(U.vana, ESTADO, [V1, "completada", null]);
ok(err(r, "tarea_vencida"), "Ana NO completa una tarea vencida" + (r.error ? "" : " (no dio error)"));
r = await usuario(U.vana, ESTADO, [V1, "bloqueada", "Necesito a Beto"]);
ok(err(r, "tarea_vencida"), "ni la pone en espera");
r = await usuario(U.vana, ESTADO, [V2, "pendiente", null]);
ok(err(r, "tarea_vencida"), "ni saca de espera una que se venció en espera");
r = await usuario(U.vana, ESTADO, [V2, "completada", null]);
ok(err(r, "tarea_vencida"), "ni completa la que estaba en espera");
ok((await fila(V1)).estado === "pendiente" && (await fila(V2)).estado === "bloqueada" && (await fila(V2)).motivo_bloqueo === "Espero a Facturación", "las tareas quedan como estaban (la en espera, con su motivo)");
r = await usuario(U.vbeto, ESTADO, [V5, "bloqueada", "Espero a Ana"]);
ok(!r.error, "una que no venció se sigue poniendo en espera");
r = await usuario(U.vadm, ESTADO, [V7, "anulada", "Ya no hace falta"]);
ok(!r.error && (await fila(V7)).estado === "anulada", "un admin anula una vencida (anular se puede siempre)");

// -- cambiar el plazo de una vencida ya no se puede
r = await usuario(U.vadm, PLAZO, [V1, NUEVA]);
ok(err(r, "tarea_vencida_usar_habilitar"), "cambiar el plazo de una vencida da tarea_vencida_usar_habilitar");
r = await usuario(U.vhab, PLAZO, [V1, NUEVA]);
ok(err(r, "tarea_vencida_usar_habilitar"), "tampoco quien tiene el permiso");
r = await usuario(U.vadm, PLAZO, [V5, "2099-11-30 10:00"]);
ok(!r.error, "a una que no venció se le cambia el plazo como siempre");

// -- quién NO habilita
r = await usuario(U.vadm, HAB, [V1, "Lo hablamos", NUEVA]);
ok(err(r, "tarea_no_encontrada"), "un admin SIN el permiso no habilita (tarea_no_encontrada)");
r = await usuario(U.vana, HAB, [V1, "Me la habilito", NUEVA]);
ok(err(r, "solo_habilitador"), "Ana no habilita la suya sin el permiso (solo_habilitador)");
r = await usuario(U.vbeto, HAB, [V1, "Se la habilito", NUEVA]);
ok(err(r, "tarea_no_encontrada"), "otro empleado recibe tarea_no_encontrada (no sabe si existe)");
r = await usuario(U.vinac, HAB, [V1, "Soy inactivo", NUEVA]);
ok(err(r, "no_autorizado"), "un inactivo con el permiso no habilita");
r = await como("anon", null, HAB, [V1, "Sin sesión", NUEVA]);
ok(!!r.error, "sin sesión tampoco");
r = await usuario(U.vhab, HAB, [V4, "La mía", NUEVA]);
ok(err(r, "no_habilitas_la_tuya"), "quien tiene el permiso no habilita su propia tarea");
r = await usuario(U.vhab, HAB, [V5, "No venció", NUEVA]);
ok(err(r, "tarea_no_vencida"), "no se habilita una que no venció");
r = await usuario(U.vhab, HAB, [V7, "Está anulada", NUEVA]);
ok(err(r, "transicion_invalida"), "ni una anulada");
r = await usuario(U.vhab, HAB, [999999, "No existe", NUEVA]);
ok(err(r, "tarea_no_encontrada"), "ni una que no existe");
for (const [m, codigo, que] of [[null, "motivo_obligatorio", "sin motivo"], ["   ", "motivo_obligatorio", "con el motivo en blanco"], ["x".repeat(501), "motivo_largo", "con un motivo de 501"]]) {
  r = await usuario(U.vhab, HAB, [V1, m, NUEVA]);
  ok(err(r, codigo), `no se habilita ${que} (${codigo})`);
}
r = await usuario(U.vhab, HAB, [V1, "Lo hablamos", null]);
ok(err(r, "plazo_pasado"), "no se habilita sin nueva fecha límite");
r = await usuario(U.vhab, HAB, [V1, "Lo hablamos", "2000-01-01 10:00"]);
ok(err(r, "plazo_pasado"), "ni con una nueva fecha en el pasado");
ok((await fila(V1)).habilitada_hasta === null && (await eventosDe(V1, "habilitada")).length === 0, "después de los rechazos, nada cambió");

// -- habilitar
r = await usuario(U.vhab, HAB, [V1, "  Hablado con Ana: le faltaba un dato  ", NUEVA]);
ok(!r.error, "quien tiene el permiso (admin) habilita una vencida" + (r.error ? ": " + r.error : ""));
let f1 = await fila(V1);
r = await db.query("select $1::timestamptz = timestamptz '2099-12-01 21:00:00+00' as ok", [f1.habilitada_hasta]);
ok(r.rows[0].ok, "la nueva fecha (18:00 de Argentina) queda como 21:00 UTC");
ok(+f1.vence_en === +venceV1 && f1.estado === "pendiente", "no toca la fecha límite original ni el estado");
let evH = await eventosDe(V1, "habilitada");
ok(evH.length === 1 && evH[0].motivo === "Hablado con Ana: le faltaba un dato" && evH[0].autor_id === U.vhab && evH[0].autor_nombre === "Hilda Habilita", "queda el evento 'habilitada' con motivo limpio y autor");
ok(evH.length === 1 && +evH[0].vence_antes === +venceV1 && +evH[0].vence_despues === +f1.habilitada_hasta, "el evento guarda de qué fecha a cuál");
r = await usuario(U.vana, "select id from public.tarea_eventos where tarea_id = $1 and tipo = 'habilitada'", [V1]);
ok(r.rows.length === 1, "Ana ve el evento en el historial de su tarea");
r = await usuario(U.vliq, HAB, [V2, "Ya llegó la respuesta de Facturación", NUEVA]);
ok(!r.error, "un NO admin con el permiso también habilita" + (r.error ? ": " + r.error : ""));
ok((await fila(V2)).estado === "bloqueada" && (await fila(V2)).motivo_bloqueo === "Espero a Facturación", "la que estaba en espera sigue en espera, con su motivo");

// -- dentro de la nueva fecha, el asignado vuelve a poder
r = await usuario(U.vana, ESTADO, [V1, "completada", null]);
ok(!r.error, "Ana completa la habilitada" + (r.error ? ": " + r.error : ""));
f1 = await fila(V1);
ok(f1.estado === "completada" && +f1.completada_en > +f1.vence_en, "queda completada TARDE (contra la fecha original)");
r = await usuario(U.vana, ESTADO, [V2, "pendiente", null]);
ok(!r.error, "Ana saca de espera la habilitada");
r = await usuario(U.vana, ESTADO, [V2, "bloqueada", "Otra vez espero"]);
ok(!r.error, "y la puede volver a poner en espera");
r = await usuario(U.vhab, HAB, [V1, "Ya completada", NUEVA]);
ok(err(r, "transicion_invalida"), "una completada no se habilita");

// -- se termina la nueva fecha: se vuelve a bloquear
r = await usuario(U.vhab, HAB, [V3, "Primera vez", NUEVA]);
ok(!r.error, "se habilita la tercera");
r = await q(`update public.tareas set habilitada_hasta = now() - interval '1 minute' where id = ${V3}`);
ok(!r.error, "(se vence también la nueva fecha, a mano)");
r = await usuario(U.vana, ESTADO, [V3, "completada", null]);
ok(err(r, "tarea_vencida"), "pasada la nueva fecha, se vuelve a bloquear");
r = await usuario(U.vadm, PLAZO, [V3, NUEVA]);
ok(err(r, "tarea_vencida_usar_habilitar"), "y tampoco se le cambia el plazo");
r = await usuario(U.vhab, HAB, [V3, "Segunda vez", NUEVA]);
ok(!r.error && (await eventosDe(V3, "habilitada")).length === 2, "se vuelve a habilitar: dos eventos 'habilitada'");
r = await usuario(U.vana, ESTADO, [V3, "completada", null]);
ok(!r.error, "y ahora sí la completa");

// -- nadie escribe la fecha nueva directo
r = await usuario(U.vana, "update public.tareas set habilitada_hasta = now() + interval '9 days' where id = $1 returning id", [V6]);
ok(!!r.error || r.rows.length === 0, "Ana NO se pone una nueva fecha directo");
r = await usuario(U.vhab, "update public.tareas set habilitada_hasta = now() + interval '9 days' where id = $1 returning id", [V6]);
ok(!!r.error || r.rows.length === 0, "ni quien tiene el permiso, sin pasar por la función");
r = await q(`update public.tareas set habilitada_hasta = vence_en - interval '1 hour' where id = ${V6}`);
ok(/tareas_habilitada_despues_de_vencer/.test(r.error ?? ""), "la base no acepta una nueva fecha anterior a la original");
r = await q(`insert into public.tarea_eventos (tarea_id, tipo, vence_antes, vence_despues) values (${V6}, 'habilitada', now(), now())`);
ok(/tarea_eventos_motivo_segun_tipo/.test(r.error ?? ""), "un evento 'habilitada' sin motivo no entra (check)");
r = await q(`insert into public.tarea_eventos (tarea_id, tipo, motivo, vence_despues) values (${V6}, 'habilitada', 'x', now())`);
ok(/tarea_eventos_vence_antes_segun_tipo/.test(r.error ?? ""), "ni sin la fecha de antes");

// -- tareas_para_habilitar
r = await usuario(U.vliq, PARA_HAB);
ok(!r.error && ids(r) === [V2, V4, V6].sort((a, b) => a - b).join(","), "el NO admin con el permiso ve las vencidas abiertas de otros (sin completadas — la 3 ya se completó —, anuladas, no vencidas ni de inactivos)" + (r.error ? ": " + r.error : " → " + ids(r)));
ok(r.rows.length > 0 && Object.keys(r.rows[0]).sort().join(",") === "asignado_nombre,estado,habilitaciones,habilitada_hasta,id,motivo_bloqueo,titulo,vence_en", "devuelve SOLO lo justo (sin descripción ni chat)");
const filaV2 = r.rows.find((x) => Number(x.id) === V2);
ok(filaV2?.asignado_nombre === "Ana Vence" && filaV2?.estado === "bloqueada" && filaV2?.motivo_bloqueo === "Otra vez espero" && filaV2?.habilitaciones === 1, "con el nombre de la persona, el motivo de la espera y cuántas veces se habilitó");
r = await usuario(U.vhab, PARA_HAB);
ok(!r.error && !ids(r).split(",").includes(String(V4)), "quien tiene el permiso no ve la suya en la lista");
for (const [uid, quien] of [[U.vana, "un empleado"], [U.vadm, "un admin sin el permiso"], [U.vinac, "un inactivo con el permiso"]]) {
  r = await usuario(uid, PARA_HAB);
  ok(err(r, "no_autorizado"), `${quien} no puede usar tareas_para_habilitar`);
}
r = await como("anon", null, PARA_HAB);
ok(!!r.error, "sin sesión tampoco");
r = await usuario(U.vliq, "select id from public.tareas");
ok(r.rows.length === 0, "el NO admin con el permiso sigue sin leer las tareas de otros directo");
r = await usuario(U.vliq, "select id from public.tarea_eventos");
ok(r.rows.length === 0, "ni su historial");

// -- avisos leídos
const LEER_AVISO = "insert into public.avisos_leidos (clave) values ($1) returning perfil_id";
r = await db.query("select relrowsecurity from pg_class where relname = 'avisos_leidos'");
ok(r.rows[0]?.relrowsecurity === true, "avisos_leidos tiene RLS");
r = await usuario(U.vana, LEER_AVISO, [`tarea:${V6}:vencida:2026-11-27T10:00:00Z`]);
ok(r.rows[0]?.perfil_id === U.vana, "Ana marca un aviso leído (queda a su nombre)" + (r.error ? ": " + r.error : ""));
r = await usuario(U.vana, LEER_AVISO, [`tarea:${V6}:vencida:2026-11-27T10:00:00Z`]);
ok(/duplicate key|avisos_leidos_pkey/.test(r.error ?? ""), "marcarlo dos veces da 'duplicado' (el portal lo toma como ya leído)");
await usuario(U.vana, LEER_AVISO, ["cumple:2026-11-27:Beto Vence"]);
r = await usuario(U.vbeto, LEER_AVISO, ["cumple:2026-11-27:Beto Vence"]);
ok(!r.error, "Beto marca la misma clave para él (cada uno tiene las suyas)");
r = await usuario(U.vana, "insert into public.avisos_leidos (perfil_id, clave) values ($1, 'tarea:1:tarde') returning perfil_id", [U.vbeto]);
ok(!!r.error, "Ana NO marca avisos a nombre de Beto");
r = await usuario(U.vana, "insert into public.avisos_leidos (clave, leido_en) values ('tarea:1:tarde', now() - interval '1 year')");
ok(!!r.error, "ni elige la fecha de lectura");
r = await usuario(U.vana, "select clave from public.avisos_leidos order by clave");
ok(r.rows.length === 2, "Ana ve solo las suyas (2)");
r = await usuario(U.vadm, "select clave from public.avisos_leidos");
ok(r.rows.length === 0, "un admin no ve las de los demás");
for (const [clave, que] of [["otra:cosa", "con un tipo desconocido"], ["tarea:1\nx", "con un salto de línea"], ["tarea:" + "x".repeat(195), "de 201 caracteres"], ["", "vacía"]]) {
  r = await usuario(U.vana, LEER_AVISO, [clave]);
  ok(/avisos_leidos_clave_check/.test(r.error ?? ""), `no entra una clave ${que}`);
}
for (const pref of ["efemeride:3:2026", "cumple-propio:2026"]) {
  r = await usuario(U.vana, LEER_AVISO, [pref]);
  ok(!r.error, `entra una clave "${pref}"`);
}
r = await usuario(U.vana, "update public.avisos_leidos set leido_en = now() returning clave");
ok(!!r.error || r.rows.length === 0, "los avisos leídos no se editan");
r = await usuario(U.vana, "delete from public.avisos_leidos returning clave");
ok(!!r.error || r.rows.length === 0, "ni se borran");
r = await usuario(U.vinac, LEER_AVISO, ["tarea:1:tarde"]);
ok(!!r.error, "un inactivo no marca avisos");
r = await como("anon", null, "select * from public.avisos_leidos");
ok(!!r.error, "sin sesión no se lee nada");

// -- mi cumpleaños
const MI_CUMPLE = "insert into public.cumpleanos (perfil_id, dia, mes) values ($1, $2, $3) returning cargado_por";
await usuario(U.vadm, MI_CUMPLE, [U.vbeto, 6, 3]); // lo carga un admin
r = await usuario(U.vana, MI_CUMPLE, [U.vana, 5, 3]);
ok(r.rows[0]?.cargado_por === U.vana, "Ana carga su cumpleaños (queda que lo cargó ella)" + (r.error ? ": " + r.error : ""));
r = await usuario(U.vana, MI_CUMPLE, [U.vbeto, 7, 3]);
ok(!!r.error, "Ana NO carga el de otro");
r = await usuario(U.vana, "select perfil_id, dia, mes from public.cumpleanos");
ok(r.rows.length === 1 && r.rows[0].perfil_id === U.vana, "Ana lee solo su fila");
r = await usuario(U.vana, "update public.cumpleanos set dia = 8 where perfil_id = $1 returning dia", [U.vana]);
ok(Number(r.rows[0]?.dia) === 8, "Ana cambia el suyo");
r = await usuario(U.vana, "update public.cumpleanos set dia = 9 where perfil_id = $1 returning dia", [U.vbeto]);
ok(r.rows.length === 0, "no cambia el de Beto");
r = await usuario(U.vana, "update public.cumpleanos set perfil_id = $1 where perfil_id = $2 returning perfil_id", [U.vbeto, U.vana]);
ok(!!r.error, "ni se pasa el suyo a nombre de otro");
r = await usuario(U.vana, "update public.cumpleanos set dia = 31, mes = 4 where perfil_id = $1 returning dia", [U.vana]);
ok(!!r.error, "una fecha que no existe (31/4) no entra");
r = await usuario(U.vana, "delete from public.cumpleanos where perfil_id = $1 returning perfil_id", [U.vbeto]);
ok(r.rows.length === 0, "no borra el de Beto");
r = await usuario(U.vadm, "select perfil_id from public.cumpleanos where perfil_id in ($1, $2)", [U.vana, U.vbeto]);
ok(r.rows.length === 2, "un admin sigue leyendo todos");
r = await usuario(U.vana, "delete from public.cumpleanos where perfil_id = $1 returning perfil_id", [U.vana]);
ok(r.rows.length === 1, "Ana borra el suyo ('Quitar')");
r = await usuario(U.vinac, MI_CUMPLE, [U.vinac, 1, 1]);
ok(!!r.error, "un inactivo no carga el suyo");

// -- cumpleanos_proximos dice cuál es el mío
await fijarHoy("2026-11-27");
await usuario(U.vana, MI_CUMPLE, [U.vana, 27, 11]);
r = await usuario(U.vana, PROX, [0]);
ok(r.rows.length === 1 && r.rows[0].nombre === "Ana Vence" && r.rows[0].es_mio === true, "a Ana su cumpleaños le sale con es_mio");
ok(Object.keys(r.rows[0] ?? {}).sort().join(",") === "dia,es_mio,faltan,mes,nombre", "devuelve SOLO nombre, día, mes, cuántos faltan y es_mio");
r = await usuario(U.vbeto, PROX, [0]);
ok(r.rows.length === 1 && r.rows[0].es_mio === false, "a Beto el de Ana le sale sin es_mio");
r = await usuario(U.vinac, PROX, [0]);
ok(err(r, "no_autorizado"), "un inactivo sigue sin poder usarla");
await db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$`);

// =====================================================================
// Empresa de cada tarea (27/11)
// =====================================================================
await hasta("tareas_empresa");
await sinSesion();
const CREAR_E = "select * from public.crear_tareas($1, $2, $3::uuid[], $4::timestamp, $5) as id";
const EMPRESA = "select public.cambiar_empresa_tarea($1::bigint, $2::text)";
const empresaDe = async (id) => (await db.query("select empresa from public.tareas where id = $1", [id])).rows[0]?.empresa;

r = await usuario(U.vadm, CREAR_E, ["Con empresa (prueba)", null, `{${U.vana},${U.vbeto}}`, FUTURO, "bienestar"]);
ok(!r.error && r.rows.length === 2, "el admin crea tareas con empresa" + (r.error ? ": " + r.error : ""));
const [E1, E2] = r.rows.map((x) => Number(x.id));
ok((await empresaDe(E1)) === "bienestar" && (await empresaDe(E2)) === "bienestar", "las dos quedan con Bienestar Salud");
r = await usuario(U.vadm, CREAR, ["Sin empresa (prueba)", null, `{${U.vana}}`, FUTURO]);
const E3 = Number(r.rows[0]?.id);
ok(!r.error && (await empresaDe(E3)) === null, "la llamada vieja (sin empresa) sigue andando y queda Sin asignar");
r = await usuario(U.vadm, CREAR_E, ["Vacía (prueba)", null, `{${U.vana}}`, FUTURO, "  "]);
ok(!r.error && (await empresaDe(Number(r.rows[0]?.id))) === null, "empresa en blanco = Sin asignar");
r = await usuario(U.vadm, CREAR_E, ["Trucha (prueba)", null, `{${U.vana}}`, FUTURO, "otra"]);
ok(err(r, "empresa_invalida"), "una empresa que no existe da empresa_invalida");
r = await usuario(U.vana, CREAR_E, ["Empleado (prueba)", null, `{${U.vana}}`, FUTURO, "pensando"]);
ok(err(r, "no_autorizado"), "un empleado sigue sin poder crear");
r = await q("select has_function_privilege('anon', 'public.crear_tareas(text, text, uuid[], timestamp, text)', 'execute') a, has_function_privilege('anon', 'public.cambiar_empresa_tarea(bigint, text)', 'execute') b");
ok(r.rows[0]?.a === false && r.rows[0]?.b === false, "sin sesión no se llama a crear_tareas ni a cambiar_empresa_tarea");
r = await q("select count(*)::int n from pg_proc where proname = 'crear_tareas'");
ok(r.rows[0]?.n === 1, "queda una sola crear_tareas (la vieja se borró)");

// -- cambiar la empresa
r = await usuario(U.vadm, EMPRESA, [E1, "eminente"]);
ok(!r.error && (await empresaDe(E1)) === "eminente", "un admin cambia la empresa" + (r.error ? ": " + r.error : ""));
r = await q("select empresa_antes, empresa_despues, autor_id, autor_nombre from public.tarea_eventos where tarea_id = $1 and tipo = 'empresa_cambiada'", [E1]);
ok(r.rows.length === 1 && r.rows[0].empresa_antes === "bienestar" && r.rows[0].empresa_despues === "eminente" && r.rows[0].autor_id === U.vadm && r.rows[0].autor_nombre === "Vera Admin", "queda en el historial de cuál a cuál, con autor");
r = await usuario(U.vadm, EMPRESA, [E1, null]);
ok(!r.error && (await empresaDe(E1)) === null, "se puede pasar a Sin asignar");
r = await usuario(U.vadm, EMPRESA, [E1, ""]);
ok(err(r, "empresa_igual"), "si ya es esa (Sin asignar), empresa_igual");
r = await usuario(U.vadm, EMPRESA, [E1, "otra"]);
ok(err(r, "empresa_invalida"), "una empresa que no existe da empresa_invalida");
r = await usuario(U.vana, EMPRESA, [E1, "pensando"]);
ok(err(r, "solo_admin"), "el asignado no cambia la empresa (solo_admin)");
r = await usuario(U.vbeto, EMPRESA, [E1, "pensando"]);
ok(err(r, "tarea_no_encontrada"), "otro empleado recibe tarea_no_encontrada");
r = await usuario(U.vinac, EMPRESA, [E1, "pensando"]);
ok(err(r, "no_autorizado"), "un inactivo no cambia nada");
r = await usuario(U.vadm, EMPRESA, [999999, "pensando"]);
ok(err(r, "tarea_no_encontrada"), "una que no existe da tarea_no_encontrada");
await usuario(U.vadm, ESTADO, [E2, "anulada", "Ya no hace falta"]);
r = await usuario(U.vadm, EMPRESA, [E2, "pensando"]);
ok(err(r, "transicion_invalida"), "a una anulada no se le cambia la empresa");
await vencer([E3]);
r = await usuario(U.vadm, EMPRESA, [E3, "pensando"]);
ok(!r.error && (await empresaDe(E3)) === "pensando", "a una vencida sí (es un dato, no desbloquea)");
r = await usuario(U.vana, "update public.tareas set empresa = 'pensando' where id = $1 returning id", [E1]);
ok(!!r.error || r.rows.length === 0, "nadie cambia la empresa directo en la tabla");
r = await q(`update public.tareas set empresa = 'otra' where id = ${E1}`);
ok(/tareas_empresa_check/.test(r.error ?? ""), "la base no acepta un código de empresa desconocido");
r = await q(`insert into public.tarea_eventos (tarea_id, tipo, empresa_antes, empresa_despues) values (${E1}, 'empresa_cambiada', 'pensando', 'pensando')`);
ok(/tarea_eventos_empresa_segun_tipo/.test(r.error ?? ""), "un cambio de empresa 'de X a X' no entra (check)");
r = await q(`insert into public.tarea_eventos (tarea_id, tipo, motivo, empresa_antes) values (${E1}, 'anulada', 'x', 'pensando')`);
ok(/tarea_eventos_empresa_segun_tipo/.test(r.error ?? ""), "otros eventos no llevan empresa (check)");
r = await usuario(U.vana, "select empresa from public.tareas where id = $1", [E3]);
ok(r.rows[0]?.empresa === "pensando", "el asignado ve la empresa de su tarea");
r = await q("select has_function_privilege('authenticated', 'private.empresa_valida(text)', 'execute') as puede");
ok(r.rows[0]?.puede === false, "nadie con sesión puede ejecutar private.empresa_valida");

// =====================================================================
// Comunicados "Importante" y pendientes de confirmar (F2 de Baltazar)
// =====================================================================
await hasta("comunicados_importante");
await sinSesion();
const NUEVO_IMP = "insert into public.comunicados (titulo, cuerpo, pide_confirmacion, importante) values ($1, $2, $3, $4) returning id, importante";
r = await usuario(U.vadm, NUEVO_IMP, ["Importante de prueba", "Texto inventado", true, true]);
ok(!r.error && r.rows[0]?.importante === true, "un admin crea un borrador importante" + (r.error ? ": " + r.error : ""));
const CI = Number(r.rows[0]?.id);
r = await usuario(U.vadm, "update public.comunicados set importante = false where id = $1 returning importante", [CI]);
ok(!r.error && r.rows[0]?.importante === false, "en borrador, importante se puede cambiar");
await usuario(U.vadm, "update public.comunicados set importante = true where id = $1", [CI]);
r = await usuario(U.vadm, "update public.comunicados set estado = 'publicado' where id = $1 returning estado", [CI]);
ok(r.rows[0]?.estado === "publicado", "se publica");
r = await usuario(U.vadm, "update public.comunicados set importante = false where id = $1 returning importante", [CI]);
ok(err(r, "comunicado_publicado_no_se_edita"), "publicado, importante ya no cambia (comunicado_publicado_no_se_edita)");
r = await q(`update public.comunicados set importante = false where id = ${CI}`);
ok(err(r, "comunicado_publicado_no_se_edita"), "ni como superusuario (lo frena el disparador)");
r = await usuario(U.vadm, "update public.comunicados set destacar_hasta = '2099-01-01' where id = $1 returning id", [CI]);
ok(!r.error && r.rows.length === 1, "lo demás que ya se podía (destacar hasta) sigue igual");
r = await usuario(U.vana, NUEVO_IMP, ["De un empleado", "Texto", false, true]);
ok(!!r.error, "un empleado no crea comunicados (ni importantes)");
r = await usuario(U.vana, "update public.comunicados set importante = false where id = $1 returning id", [CI]);
ok(!!r.error || r.rows.length === 0, "un empleado no cambia importante");
r = await usuario(U.vana, "select importante from public.comunicados where id = $1", [CI]);
ok(r.rows[0]?.importante === true, "un empleado ve que es importante");
// lecturas: cada uno las suyas; un admin, todas (la vista de pendientes)
await usuario(U.vana, "insert into public.comunicado_lecturas (comunicado_id) values ($1)", [CI]);
r = await usuario(U.vbeto, "select perfil_id from public.comunicado_lecturas where comunicado_id = $1", [CI]);
ok(r.rows.length === 0, "un empleado no ve las confirmaciones de otros");
r = await usuario(U.vana, "select perfil_id from public.comunicado_lecturas where comunicado_id = $1", [CI]);
ok(r.rows.length === 1 && r.rows[0].perfil_id === U.vana, "cada uno ve la suya");
r = await usuario(U.vadm, "select perfil_id from public.comunicado_lecturas where comunicado_id = $1", [CI]);
ok(r.rows.some((x) => x.perfil_id === U.vana), "un admin ve todas (para la vista de pendientes)");
r = await q("select has_function_privilege('authenticated', 'private.controlar_comunicado()', 'execute') as puede");
ok(r.rows[0]?.puede === false, "nadie con sesión puede ejecutar private.controlar_comunicado");

// =====================================================================
// Buscador (F3 de Baltazar): cada uno encuentra solo lo que ya puede ver
// =====================================================================
await hasta("buscar");
await sinSesion();
const BUSCAR = "select * from public.buscar($1::text, $2::integer)";
const idsTipo = (res, tipo) => res.rows.filter((x) => x.tipo === tipo).map((x) => Number(x.id)).sort((a, b) => a - b);
// Datos inventados con una palabra rara ("zapallito") para no chocar con lo demás.
const TB_ANA = Number((await usuario(U.vadm, CREAR, ["Revisar el zapallito de Ana (prueba)", null, `{${U.vana}}`, FUTURO])).rows[0]?.id);
const TB_BETO = Number((await usuario(U.vadm, CREAR, ["Revisar el zapallito de Beto (prueba)", null, `{${U.vbeto}}`, FUTURO])).rows[0]?.id);
const TB_CHAT = Number((await usuario(U.vadm, CREAR, ["Otra de Beto (prueba)", null, `{${U.vbeto}}`, FUTURO])).rows[0]?.id);
r = await usuario(U.vbeto, ENVIAR_T, [TB_CHAT, "Me falta el ZAPALLITO del trámite"]);
ok(!r.error, "(Beto escribe en el chat de su tarea)" + (r.error ? ": " + r.error : ""));
const CB_BETO = Number((await usuario(U.vbeto, ABRIR, [null, "Consulta de Beto sobre el zapallito"])).rows[0]?.id);
const CB_ANA = Number((await usuario(U.vana, ABRIR, [null, "Consulta de Ana sin la palabra"])).rows[0]?.id);
await usuario(U.vana, ENVIAR, [CB_ANA, "Ahora sí: zapallito"]);
r = await usuario(U.vadm, "insert into public.comunicados (titulo, cuerpo) values ('Borrador del zapallito', 'Texto') returning id");
const COM_B = Number(r.rows[0]?.id);
r = await usuario(U.vadm, "insert into public.comunicados (titulo, cuerpo) values ('Publicado', 'Habla del zapallito') returning id");
const COM_P = Number(r.rows[0]?.id);
await usuario(U.vadm, "update public.comunicados set estado = 'publicado' where id = $1", [COM_P]);
r = await usuario(U.vadm, "insert into public.capacitaciones (titulo, descripcion, video_id) values ('Capacitación zapallito (borrador)', '', 'abcdefghijk') returning id");
const CAP_B = Number(r.rows[0]?.id);
r = await usuario(U.vadm, "insert into public.capacitaciones (titulo, descripcion, video_id, publicada) values ('Capacitación publicada', 'Sobre el zapallito', 'abcdefghijl', true) returning id");
const CAP_P = Number(r.rows[0]?.id);
ok([TB_ANA, TB_BETO, TB_CHAT, CB_BETO, CB_ANA, COM_B, COM_P, CAP_B, CAP_P].every((x) => x > 0), "(se cargan los datos de la búsqueda)");

r = await usuario(U.vana, BUSCAR, ["zapallito", 20]);
ok(!r.error, "un empleado busca" + (r.error ? ": " + r.error : ""));
ok(JSON.stringify(idsTipo(r, "tarea")) === JSON.stringify([TB_ANA]), "Ana encuentra solo SU tarea (ni la de Beto ni el chat de Beto)");
ok(JSON.stringify(idsTipo(r, "consulta")) === JSON.stringify([CB_ANA]), "Ana encuentra su consulta (por un mensaje) y no la de Beto");
ok(JSON.stringify(idsTipo(r, "comunicado")) === JSON.stringify([COM_P]), "Ana encuentra el comunicado publicado y no el borrador");
ok(JSON.stringify(idsTipo(r, "capacitacion")) === JSON.stringify([CAP_P]), "Ana encuentra la capacitación publicada y no el borrador");
ok(r.rows.find((x) => Number(x.id) === TB_ANA && x.tipo === "tarea")?.mio === true, "su tarea viene marcada como propia");
ok(r.rows.length > 0 && Object.keys(r.rows[0]).sort().join() === "extracto,fecha,id,mio,tipo,titulo", "devuelve solo tipo, id, título, extracto, fecha y mio");
r = await usuario(U.vbeto, BUSCAR, ["zapallito", 20]);
ok(JSON.stringify(idsTipo(r, "tarea")) === JSON.stringify([TB_BETO, TB_CHAT].sort((a, b) => a - b)), "Beto encuentra sus dos tareas (una por el chat)");
ok(r.rows.find((x) => Number(x.id) === TB_CHAT)?.extracto.toLowerCase().includes("zapallito"), "el extracto muestra el mensaje donde aparece");
r = await usuario(U.vadm, BUSCAR, ["zapallito", 20]);
ok(idsTipo(r, "tarea").length === 3 && idsTipo(r, "consulta").length === 2 && idsTipo(r, "comunicado").length === 2 && idsTipo(r, "capacitacion").length === 2, "un admin encuentra todo (también borradores)");
r = await usuario(U.vliq, BUSCAR, ["zapallito", 20]);
ok(idsTipo(r, "tarea").length === 0, "quien habilita vencidas sin ser admin no encuentra tareas ajenas");

// -- tildes, mayúsculas y comodines
r = await usuario(U.vadm, BUSCAR, ["ZAPÁLLITO", 20]);
ok(idsTipo(r, "tarea").length === 3, "con mayúsculas y tilde encuentra lo escrito sin tilde");
r = await usuario(U.vadm, "insert into public.comunicados (titulo, cuerpo) values ('Trámite con tilde', 'Texto') returning id");
r = await usuario(U.vadm, BUSCAR, ["tramite con", 20]);
ok(r.rows.some((x) => x.tipo === "comunicado" && x.titulo === "Trámite con tilde"), "sin tilde encuentra lo escrito con tilde");
r = await usuario(U.vadm, BUSCAR, ["%%", 20]);
ok(!r.error && r.rows.length === 0, "buscar %% no devuelve todo (se escapa)");
r = await usuario(U.vadm, BUSCAR, ["__", 20]);
ok(!r.error && r.rows.length === 0, "buscar __ no devuelve todo (se escapa)");
r = await usuario(U.vadm, BUSCAR, ["z", 5]);
ok(err(r, "busqueda_invalida"), "1 carácter da busqueda_invalida");
r = await usuario(U.vadm, BUSCAR, ["x".repeat(81), 5]);
ok(err(r, "busqueda_invalida"), "81 caracteres da busqueda_invalida");
r = await usuario(U.vadm, BUSCAR, ["zapallito", 1]);
ok(idsTipo(r, "tarea").length === 1, "el límite por tipo se respeta");
r = await usuario(U.vinac, BUSCAR, ["zapallito", 5]);
ok(err(r, "no_autorizado"), "un inactivo no busca");
r = await q("select has_function_privilege('anon', 'public.buscar(text, integer)', 'execute') as a, prosecdef from pg_proc where proname = 'buscar'");
ok(r.rows[0]?.a === false && r.rows[0]?.prosecdef === false, "sin sesión no se puede llamar, y corre con los permisos de quien busca (security invoker)");

// =====================================================================
// Adjuntos en los chats (F4 de Baltazar)
// =====================================================================
// El Storage de mentira suma lo que la base usa del real: quién subió el
// archivo (owner_id, lo pone Storage), su tamaño y tipo (metadata) y cuándo.
await db.exec(`
  alter table storage.objects
    add column if not exists owner uuid,
    add column if not exists owner_id text default nullif(current_setting('request.jwt.claim.sub', true), ''),
    add column if not exists metadata jsonb,
    add column if not exists created_at timestamptz default now();
`);
await hasta("adjuntos_chat");
await sinSesion();
const UA = () => crypto.randomUUID();
const SUBIR_CHAT = "insert into storage.objects (bucket_id, name, metadata) values ('chats', $1, $2::jsonb) returning name";
const meta = (mime, size = 1000) => JSON.stringify({ mimetype: mime, size });
const ENVIAR_TA = "select public.enviar_mensaje_tarea($1::bigint, $2::text, $3, $4, $5) as id";
const ENVIAR_CA = "select public.enviar_mensaje_consulta($1::bigint, $2::text, $3, $4, $5) as id";
const adjuntoDe = async (mensajeId, tipo) => (await db.query("select * from public.mensaje_adjuntos where mensaje_id = $1 and tipo = $2", [mensajeId, tipo])).rows[0];

r = await q("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'chats'");
ok(r.rows[0]?.public === false && Number(r.rows[0]?.file_size_limit) === 4194304 && r.rows[0]?.allowed_mime_types.join() === "image/jpeg,image/png,image/webp,application/pdf", "bucket chats: privado, 4 MB, solo JPG, PNG, WebP y PDF");

const TA_ADJ = Number((await usuario(U.vadm, CREAR, ["Con adjuntos (prueba)", null, `{${U.vana}}`, FUTURO])).rows[0]?.id);
const TA_OTRA = Number((await usuario(U.vadm, CREAR, ["Otra de Ana (prueba)", null, `{${U.vana}}`, FUTURO])).rows[0]?.id);
const CB_ADJ = Number((await usuario(U.vbeto, ABRIR, [null, "Consulta de Beto con adjunto"])).rows[0]?.id);
ok(TA_ADJ > 0 && TA_OTRA > 0 && CB_ADJ > 0, "(tareas y consulta de prueba)");

// -- subir
const R1 = `tarea/${TA_ADJ}/${UA()}.png`;
r = await usuario(U.vana, SUBIR_CHAT, [R1, meta("image/png")]);
ok(!r.error && r.rows.length === 1, "la asignada sube un archivo al chat de su tarea" + (r.error ? ": " + r.error : ""));
r = await usuario(U.vbeto, SUBIR_CHAT, [`tarea/${TA_ADJ}/${UA()}.png`, meta("image/png")]);
ok(!!r.error, "otro empleado NO sube al chat de una tarea ajena");
r = await usuario(U.vana, SUBIR_CHAT, [`tarea/${TA_ADJ}/${UA()}.svg`, meta("image/svg+xml")]);
ok(!!r.error, "una ruta con otra extensión (svg) no entra");
r = await usuario(U.vana, SUBIR_CHAT, [`tarea/${TA_ADJ}/../${UA()}.png`, meta("image/png")]);
ok(!!r.error, "una ruta con ../ no entra");
r = await usuario(U.vana, SUBIR_CHAT, [`consulta/${CB_ADJ}/${UA()}.pdf`, meta("application/pdf")]);
ok(!!r.error, "Ana no sube a la consulta de Beto");
const RADM = `tarea/${TA_ADJ}/${UA()}.pdf`;
r = await usuario(U.vadm, SUBIR_CHAT, [RADM, meta("application/pdf")]);
ok(!r.error, "un admin sube a cualquier chat");
r = await usuario(U.vinac, SUBIR_CHAT, [`tarea/${TA_ADJ}/${UA()}.png`, meta("image/png")]);
ok(!!r.error, "un inactivo no sube");

// -- leer el archivo
r = await usuario(U.vbeto, "select name from storage.objects where bucket_id = 'chats' and name = $1", [R1]);
ok(r.rows.length === 0, "otro empleado NO ve el archivo de un chat ajeno");
r = await usuario(U.vana, "select name from storage.objects where bucket_id = 'chats' and name = $1", [R1]);
ok(r.rows.length === 1, "la asignada lo ve");
r = await usuario(U.vadm, "select name from storage.objects where bucket_id = 'chats' and name = $1", [R1]);
ok(r.rows.length === 1, "un admin lo ve");
r = await usuario(U.vana, "update storage.objects set name = $2 where name = $1 returning name", [R1, `tarea/${TA_ADJ}/${UA()}.png`]);
ok(!!r.error || r.rows.length === 0, "un archivo subido no se mueve");
r = await usuario(U.vana, "delete from storage.objects where name = $1 returning name", [R1]);
ok(!!r.error || r.rows.length === 0, "ni se borra");

// -- mandar el mensaje con el adjunto
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "", R1, "../../foto\u0007 de Ana.png", "image/png"]);
ok(!r.error, "manda un mensaje con solo el adjunto" + (r.error ? ": " + r.error : ""));
const M1 = Number(r.rows[0]?.id);
r = await q("select texto from public.tarea_mensajes where id = $1", [M1]);
ok(r.rows[0]?.texto === "📎 ....foto de Ana.png", "sin texto, el mensaje dice 📎 y el nombre limpio (sin barras ni control)");
let a1 = await adjuntoDe(M1, "tarea");
ok(a1 && a1.ruta === R1 && a1.mime === "image/png" && Number(a1.bytes) === 1000 && a1.autor_id === U.vana && Number(a1.chat_id) === TA_ADJ, "queda la fila del adjunto con tamaño real, tipo y autor");
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "Otra vez", R1, "foto.png", "image/png"]);
ok(err(r, "adjunto_usado"), "el mismo archivo no se usa dos veces (adjunto_usado)");
const R2 = `tarea/${TA_ADJ}/${UA()}.png`;
await usuario(U.vana, SUBIR_CHAT, [R2, meta("image/png")]);
r = await usuario(U.vana, ENVIAR_TA, [TA_OTRA, "A otra tarea", R2, "foto.png", "image/png"]);
ok(err(r, "adjunto_invalido"), "un archivo de otro chat no sirve (adjunto_invalido)");
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "Con otro tipo", R2, "foto.png", "application/pdf"]);
ok(err(r, "adjunto_invalido"), "si el tipo no coincide con la extensión, no (adjunto_invalido)");
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "Del admin", RADM, "a.pdf", "application/pdf"]);
ok(err(r, "adjunto_no_encontrado"), "no se usa un archivo que subió otra persona (adjunto_no_encontrado)");
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "Inventado", `tarea/${TA_ADJ}/${UA()}.png`, "x.png", "image/png"]);
ok(err(r, "adjunto_no_encontrado"), "ni uno que no existe");
const RG = `tarea/${TA_ADJ}/${UA()}.pdf`;
await usuario(U.vana, SUBIR_CHAT, [RG, meta("application/pdf", 4194305)]);
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "Grande", RG, "g.pdf", "application/pdf"]);
ok(err(r, "adjunto_grande"), "uno de más de 4 MB no (adjunto_grande)");
const RM = `tarea/${TA_ADJ}/${UA()}.png`;
await usuario(U.vana, SUBIR_CHAT, [RM, meta("image/jpeg")]);
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "Mentira", RM, "m.png", "image/png"]);
ok(err(r, "adjunto_invalido"), "si Storage anotó otro tipo, no (adjunto_invalido)");
r = await usuario(U.vana, ENVIAR_TA, [TA_ADJ, "Con texto y foto", R2, "foto2.png", "image/png"]);
ok(!r.error, "con texto y foto, entra" + (r.error ? ": " + r.error : ""));
const M2 = Number(r.rows[0]?.id);
ok((await q("select texto from public.tarea_mensajes where id = $1", [M2])).rows[0]?.texto === "Con texto y foto", "con texto, el texto queda como lo escribió");
r = await usuario(U.vana, "select public.enviar_mensaje_tarea($1::bigint, $2::text) as id", [TA_ADJ, "Sin adjunto, como antes"]);
ok(!r.error, "la llamada vieja (sin adjunto) sigue andando");

// -- quién ve los adjuntos
r = await usuario(U.vana, "select id from public.mensaje_adjuntos where chat_id = $1 and tipo = 'tarea'", [TA_ADJ]);
ok(r.rows.length === 2, "la asignada ve los adjuntos de su tarea");
r = await usuario(U.vbeto, "select id from public.mensaje_adjuntos where chat_id = $1 and tipo = 'tarea'", [TA_ADJ]);
ok(r.rows.length === 0, "otro empleado no los ve");
r = await usuario(U.vadm, "select id from public.mensaje_adjuntos where chat_id = $1 and tipo = 'tarea'", [TA_ADJ]);
ok(r.rows.length === 2, "un admin los ve");
r = await como("anon", null, "select id from public.mensaje_adjuntos");
ok(!!r.error || r.rows.length === 0, "sin sesión no se ve nada");
r = await usuario(U.vana, "insert into public.mensaje_adjuntos (tipo, chat_id, mensaje_id, ruta, mime, bytes, nombre) values ('tarea', $1, 1, 'x', 'image/png', 1, 'x')", [TA_ADJ]);
ok(!!r.error, "nadie inserta adjuntos directo");
r = await usuario(U.vadm, "update public.mensaje_adjuntos set nombre = 'otro' where mensaje_id = $1 returning id", [M1]);
ok(!!r.error || r.rows.length === 0, "un adjunto no se edita (ni un admin)");
r = await q(`update public.mensaje_adjuntos set nombre = 'otro' where mensaje_id = ${M1}`);
ok(err(r, "adjunto_no_se_modifica"), "ni como superusuario (disparador)");
r = await q(`delete from public.mensaje_adjuntos where mensaje_id = ${M1}`);
ok(err(r, "adjunto_no_se_modifica"), "ni se borra");

// -- consultas
const RC = `consulta/${CB_ADJ}/${UA()}.pdf`;
r = await usuario(U.vbeto, SUBIR_CHAT, [RC, meta("application/pdf", 2048)]);
ok(!r.error, "el dueño sube a su consulta");
r = await usuario(U.vbeto, ENVIAR_CA, [CB_ADJ, "Te mando el PDF", RC, "constancia.pdf", "application/pdf"]);
ok(!r.error, "manda un mensaje de consulta con adjunto" + (r.error ? ": " + r.error : ""));
r = await usuario(U.vana, "select id from public.mensaje_adjuntos where tipo = 'consulta' and chat_id = $1", [CB_ADJ]);
ok(r.rows.length === 0, "Ana no ve los adjuntos de la consulta de Beto");
r = await usuario(U.vadm, "select id from public.mensaje_adjuntos where tipo = 'consulta' and chat_id = $1", [CB_ADJ]);
ok(r.rows.length === 1, "un admin sí");
r = await usuario(U.vbeto, "select public.enviar_mensaje_consulta($1::bigint, $2::text) as id", [CB_ADJ, "Sin adjunto"]);
ok(!r.error, "la llamada vieja de consultas sigue andando");

// -- tarea anulada y freno
const RAN = `tarea/${TA_OTRA}/${UA()}.png`;
await usuario(U.vana, SUBIR_CHAT, [RAN, meta("image/png")]);
await usuario(U.vadm, ESTADO, [TA_OTRA, "anulada", "Ya no hace falta"]);
r = await usuario(U.vana, ENVIAR_TA, [TA_OTRA, "", RAN, "x.png", "image/png"]);
ok(err(r, "tarea_anulada"), "una tarea anulada no acepta adjuntos");
const RF = `tarea/${TCF}/${UA()}.png`;
await usuario(U.cfre, SUBIR_CHAT, [RF, meta("image/png")]);
r = await usuario(U.cfre, ENVIAR_TA, [TCF, "", RF, "f.png", "image/png"]);
ok(err(r, "demasiados_mensajes"), "el freno de 30 por hora sigue valiendo con adjuntos");

// -- huérfanos y funciones internas
await q(`update storage.objects set created_at = now() - interval '2 days' where name = '${RADM}'`);
r = await q("select ruta from private.adjuntos_huerfanos()");
ok(r.rows.some((x) => x.ruta === RADM) && !r.rows.some((x) => x.ruta === R1), "adjuntos_huerfanos lista los viejos sin mensaje (y no los usados)");
for (const f of ["private.adjuntos_huerfanos()", "private.validar_adjunto(text, bigint, text, text, text)", "private.adjunto_inmutable()"]) {
  r = await q(`select has_function_privilege('authenticated', '${f}', 'execute') as puede`);
  ok(r.rows[0]?.puede === false, `nadie con sesión puede ejecutar ${f.split("(")[0]}`);
}

// =====================================================================
// Timbre de tarea nueva (al crear o reasignar una tarea)
// =====================================================================
await hasta("timbre_tarea_nueva");
await sinSesion();
await db.exec("delete from realtime.messages");

const esAvisoNueva = (payload, id) =>
  Object.keys(payload ?? {}).sort().join() === "id,tipo" &&
  payload.tipo === "tarea_nueva" &&
  Number(payload.id) === Number(id);

const TNA = await crearPara(U.cadm, "Aviso nueva Ana", U.cana);
ok(TNA > 0, "se crea tarea con trigger de tarea nueva activo");
let avAna = await avisos(`u:${U.cana}`);
ok(avAna.length === 1 && esAvisoNueva(avAna[0]?.payload, TNA), "crear tarea toca el timbre de u:<asignado> con {tipo:'tarea_nueva', id}");
ok(avAna[0]?.extension === "broadcast" && avAna[0]?.event === "nuevo" && avAna[0]?.private === true, "el aviso de tarea nueva es broadcast privado con evento 'nuevo'");
ok(!JSON.stringify(avAna).includes("Aviso nueva Ana"), "el aviso de tarea nueva no lleva título ni datos");
ok(
  (await avisos(`u:${U.cbeto}`)).length === 0 && (await avisos(`u:${U.cadm}`)).length === 0 && (await avisos("admins")).length === 0,
  "crear tarea no toca el canal de otra persona ni el canal admins",
);

// -- crear para dos personas en la misma llamada
r = await usuario(U.cadm, CREAR, ["Lote dos", null, [U.cana, U.cbeto], FUTURO]);
ok(!r.error && r.rows.length === 2, "crear para dos personas crea dos tareas");
const [TNL1, TNL2] = r.rows.map((x) => Number(x.id));
avAna = await avisos(`u:${U.cana}`);
const avBeto = await avisos(`u:${U.cbeto}`);
ok(avAna.length === 2 && esAvisoNueva(avAna[1]?.payload, TNL1), "la primera persona recibe su tarea nueva");
ok(avBeto.length === 1 && esAvisoNueva(avBeto[0]?.payload, TNL2), "la segunda persona recibe solo la suya");

// -- privacidad de escucha: otro empleado no lee u:<asignado>
ok((await escuchar(U.cana, `u:${U.cana}`)).rows.length === 2, "el asignado escucha sus avisos de tarea nueva");
ok((await escuchar(U.cbeto, `u:${U.cana}`)).rows.length === 0, "otro empleado sigue sin poder escuchar el canal de Ana");

// -- cambiar estado o plazo no vuelve a disparar tarea_nueva
await usuario(U.cana, ESTADO, [TNA, "bloqueada", "Espero comprobante"]);
await usuario(U.cadm, PLAZO, [TNA, "2099-12-01 10:00"]);
ok((await avisos(`u:${U.cana}`)).length === 2, "cambiar estado o plazo no dispara tarea_nueva");

// -- si cambia asignado_id (reasignación), avisa al nuevo asignado y no al anterior
await db.exec(`update public.tareas set asignado_id = '${U.cbeto}' where id = ${TNA}`);
ok(
  (await avisos(`u:${U.cana}`)).length === 2 &&
    (await avisos(`u:${U.cbeto}`)).length === 2 &&
    esAvisoNueva((await avisos(`u:${U.cbeto}`))[1]?.payload, TNA),
  "si cambia asignado_id avisa solo al nuevo asignado",
);

// -- con Realtime roto, crear la tarea sigue funcionando
await db.exec("alter function realtime.send(jsonb, text, text, boolean) rename to send_ok; create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $$ begin raise exception 'realtime roto'; end $$;");
const TN_ROTO = await crearPara(U.cadm, "Con timbre roto", U.cana);
ok(TN_ROTO > 0 && !!(await tarea(TN_ROTO)), "con Realtime roto, crear_tareas guarda la tarea igual");
await db.exec("drop function realtime.send(jsonb, text, text, boolean); alter function realtime.send_ok(jsonb, text, text, boolean) rename to send;");

// -- función del trigger privada
for (const role of ["anon", "authenticated"]) {
  r = await q(`select has_function_privilege('${role}', 'private.al_asignar_tarea()', 'execute') as puede`);
  ok(r.rows[0]?.puede === false, `${role} no puede ejecutar private.al_asignar_tarea`);
}

// =====================================================================
// Notificaciones push (push_suscripciones, tope 10 y RPC de admins)
// =====================================================================
await hasta("notificaciones_push");
await sinSesion();

const SUB_P256DH = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8";
const SUB_AUTH = "tBHItJI5svbpez7KI4CCXg";
const INS_SUB = "insert into public.push_suscripciones (endpoint, p256dh, auth) values ($1, $2, $3) returning id, perfil_id";
const SUS_DE = "select * from public.suscripciones_de($1::uuid)";
const BORRAR_VENCIDA = "select public.borrar_suscripcion_vencida($1::text)";

// -- RLS y privilegios de tabla y columnas
r = await q("select relrowsecurity from pg_class where relname = 'push_suscripciones' and relnamespace = 'public'::regnamespace");
ok(r.rows[0]?.relrowsecurity === true, "push_suscripciones tiene RLS activo");
r = await q(`select
  has_table_privilege('anon', 'public.push_suscripciones', 'select') as1,
  has_table_privilege('anon', 'public.push_suscripciones', 'insert') ai1,
  has_column_privilege('authenticated', 'public.push_suscripciones', 'endpoint', 'select') us_ep,
  has_column_privilege('authenticated', 'public.push_suscripciones', 'auth', 'select') us_auth,
  has_column_privilege('authenticated', 'public.push_suscripciones', 'p256dh', 'select') us_p256,
  has_table_privilege('authenticated', 'public.push_suscripciones', 'update') uu1,
  has_table_privilege('authenticated', 'public.push_suscripciones', 'delete') ud1,
  has_column_privilege('authenticated', 'public.push_suscripciones', 'perfil_id', 'insert') uip,
  has_column_privilege('authenticated', 'public.push_suscripciones', 'endpoint', 'insert') uie`);
ok(!r.rows[0]?.as1 && !r.rows[0]?.ai1, "anon no tiene permisos en push_suscripciones");
ok(
  r.rows[0]?.us_ep && !r.rows[0]?.us_auth && !r.rows[0]?.us_p256 &&
    !r.rows[0]?.uu1 && r.rows[0]?.ud1 && !r.rows[0]?.uip && r.rows[0]?.uie,
  "authenticated tiene grants mínimos por columna (lee sin p256dh/auth, inserta sin perfil_id, borra y no hace update)",
);
r = await q("select has_function_privilege('anon', 'public.suscripciones_de(uuid)', 'execute') a1, has_function_privilege('anon', 'public.borrar_suscripcion_vencida(text)', 'execute') a2");
ok(!r.rows[0]?.a1 && !r.rows[0]?.a2, "anon no puede ejecutar las RPC de push");

// -- validaciones de endpoint y claves
r = await usuario(U.cana, INS_SUB, ["http://fcm.googleapis.com/fcm/send/insecure", SUB_P256DH, SUB_AUTH]);
ok(!!r.error, "rechaza endpoint http:// (solo https://)");
r = await usuario(U.cana, INS_SUB, ["https://fcm.googleapis.com/con espacios", SUB_P256DH, SUB_AUTH]);
ok(!!r.error, "rechaza endpoint con espacios");
r = await usuario(U.cana, INS_SUB, ["https://fcm.googleapis.com/fcm/send/ana-bad", "corta", SUB_AUTH]);
ok(!!r.error, "rechaza p256dh demasiado corta");
r = await usuario(U.cana, INS_SUB, ["https://fcm.googleapis.com/fcm/send/ana-bad2", SUB_P256DH, "invalida!@#"]);
ok(!!r.error, "rechaza auth con caracteres inválidos");

// -- cada usuario activo guarda, ve y borra solo sus suscripciones (ni admins leen ajenas por select)
r = await usuario(U.cana, INS_SUB, ["https://fcm.googleapis.com/fcm/send/ana-1", SUB_P256DH, SUB_AUTH]);
ok(!r.error && r.rows[0]?.perfil_id === U.cana, "ana guarda su suscripción a nombre propio" + (r.error ? ": " + r.error : ""));
r = await usuario(U.cinac, INS_SUB, ["https://fcm.googleapis.com/fcm/send/ina-1", SUB_P256DH, SUB_AUTH]);
ok(!!r.error, "un usuario inactivo NO puede guardar suscripciones");
ok((await usuario(U.cana, "select endpoint from public.push_suscripciones")).rows.length === 1, "ana ve su suscripción");
ok((await usuario(U.cbeto, "select endpoint from public.push_suscripciones")).rows.length === 0, "beto NO ve la suscripción de ana");
ok((await usuario(U.cadm, "select endpoint from public.push_suscripciones")).rows.length === 0, "ni un admin ve suscripciones ajenas haciendo select directo");
r = await usuario(U.cbeto, "delete from public.push_suscripciones where endpoint = $1 returning id", ["https://fcm.googleapis.com/fcm/send/ana-1"]);
ok(!r.error && r.rows.length === 0, "beto NO puede borrar la suscripción de ana");

// -- suscripciones_de: solo admins activos, y solo de perfiles activos
r = await como("anon", null, SUS_DE, [U.cana]);
ok(!!r.error, "anon no llama a suscripciones_de");
r = await usuario(U.cbeto, SUS_DE, [U.cana]);
ok(err(r, "no_autorizado"), "un empleado común recibe no_autorizado en suscripciones_de");
r = await usuario(U.cinac, SUS_DE, [U.cana]);
ok(err(r, "no_autorizado"), "un inactivo recibe no_autorizado en suscripciones_de");
r = await usuario(U.cadm, SUS_DE, [U.cana]);
ok(!r.error && r.rows.length === 1 && r.rows[0]?.endpoint === "https://fcm.googleapis.com/fcm/send/ana-1" && r.rows[0]?.p256dh === SUB_P256DH,
  "un admin activo obtiene endpoint, p256dh y auth con suscripciones_de" + (r.error ? ": " + r.error : ""));

await sinSesion();
await db.exec(`insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth) values ('${U.cinac}', 'https://fcm.googleapis.com/fcm/send/ina-super', '${SUB_P256DH}', '${SUB_AUTH}')`);
r = await usuario(U.cadm, SUS_DE, [U.cinac]);
ok(!r.error && r.rows.length === 0, "suscripciones_de no devuelve suscripciones de un usuario inactivo");

// -- borrar_suscripcion_vencida: solo admins activos
r = await usuario(U.cbeto, BORRAR_VENCIDA, ["https://fcm.googleapis.com/fcm/send/ana-1"]);
ok(err(r, "no_autorizado"), "un empleado no puede llamar a borrar_suscripcion_vencida");
r = await usuario(U.cinac, BORRAR_VENCIDA, ["https://fcm.googleapis.com/fcm/send/ana-1"]);
ok(err(r, "no_autorizado"), "un inactivo no puede llamar a borrar_suscripcion_vencida");
r = await usuario(U.cadm, BORRAR_VENCIDA, ["https://fcm.googleapis.com/fcm/send/ana-1"]);
ok(!r.error && (await usuario(U.cadm, SUS_DE, [U.cana])).rows.length === 0, "un admin activo borra la suscripción vencida");

// -- límite de 10 suscripciones por persona (borra las más viejas y respeta a los demás)
await usuario(U.cbeto, INS_SUB, ["https://fcm.googleapis.com/fcm/send/beto-1", SUB_P256DH, SUB_AUTH]);
for (let i = 1; i <= 12; i++) {
  const num = String(i).padStart(2, "0");
  await usuario(U.cana, INS_SUB, [`https://fcm.googleapis.com/fcm/send/ana-${num}`, SUB_P256DH, SUB_AUTH]);
}
const subsAna = (await usuario(U.cana, "select endpoint from public.push_suscripciones order by id")).rows.map((x) => x.endpoint);
ok(
  subsAna.length === 10 &&
    subsAna[0] === "https://fcm.googleapis.com/fcm/send/ana-03" &&
    subsAna[9] === "https://fcm.googleapis.com/fcm/send/ana-12",
  "tope de 10 suscripciones por persona: guarda las 10 más recientes y borra las 2 más viejas",
);
ok((await usuario(U.cbeto, "select endpoint from public.push_suscripciones")).rows.length === 1, "el límite de ana no afecta las suscripciones de beto");

// -- borrar la propia
r = await usuario(U.cana, "delete from public.push_suscripciones where endpoint = $1 returning id", ["https://fcm.googleapis.com/fcm/send/ana-12"]);
ok(!r.error && r.rows.length === 1 && (await usuario(U.cana, "select endpoint from public.push_suscripciones")).rows.length === 9,
  "ana puede desactivar (borrar) su propia suscripción");

// -- función del trigger privada
for (const role of ["anon", "authenticated"]) {
  r = await q(`select has_function_privilege('${role}', 'private.limitar_suscripciones_push()', 'execute') as puede`);
  ok(r.rows[0]?.puede === false, `${role} no puede ejecutar private.limitar_suscripciones_push`);
}

// =====================================================================
// Buscador de herramientas (30/11): solo las que la persona puede abrir
// =====================================================================
await hasta("buscar_herramientas");
await sinSesion();
const BUSCAR_H = "select * from public.buscar($1::text, $2::integer)";
const nombresH = (res) => res.rows.filter((x) => x.tipo === "herramienta").map((x) => x.titulo).sort().join("|");
// Datos inventados con una palabra rara ("Zorzal") para no chocar con lo demás.
await db.exec(`
  insert into public.herramientas (slug, nombre, descripcion, tipo, destino, activa, para_todos) values
    ('zorzal-asignada', 'Zorzal asignada', null, 'enlace', 'https://example.com/a', true, false),
    ('zorzal-ajena', 'Zorzal ajena', null, 'enlace', 'https://example.com/b', true, false),
    ('zorzal-general', 'Zorzal para todos', 'Sirve para cualquiera', 'enlace', 'https://example.com/c', true, true),
    ('zorzal-inactiva', 'Zorzal inactiva', null, 'enlace', 'https://example.com/d', false, true),
    ('zorzal-sin-destino', 'Zorzal sin destino', null, 'enlace', null, true, true),
    ('zorzal-interna', 'Zorzal interna', 'Abre el módulo de CAMIÓN', 'interna', '/herramientas/zorzal', true, false);
  insert into public.perfil_herramientas select '${U.cana}', id from public.herramientas where slug in ('zorzal-asignada', 'zorzal-interna');
  insert into public.perfil_herramientas select '${U.cinac}', id from public.herramientas where slug = 'zorzal-asignada';
`);
r = await usuario(U.cana, BUSCAR_H, ["zorzal", 20]);
ok(!r.error, "buscar herramientas: anda" + (r.error ? ": " + r.error : ""));
ok(nombresH(r) === "Zorzal asignada|Zorzal interna|Zorzal para todos", "Ana encuentra la asignada, la interna y la general; no la ajena, la inactiva ni la sin destino (" + nombresH(r) + ")");
const aH = (await usuario(U.cana, H)).rows.map((x) => x.slug).filter((x) => x.startsWith("zorzal-") && x !== "zorzal-sin-destino").sort().join();
const bH = r.rows.filter((x) => x.tipo === "herramienta").length;
ok(aH.split(",").length === bH, "lo que Ana encuentra coincide con lo que ve en el inicio (salvo la que no tiene destino)");
ok(r.rows.filter((x) => x.tipo === "herramienta").every((x) => x.mio === false), "las herramientas vienen con mio = false");
r = await usuario(U.cana, BUSCAR_H, ["ZÓRZAL ASIGNADA", 20]);
ok(nombresH(r) === "Zorzal asignada", "sin importar mayúsculas ni tildes");
r = await usuario(U.cana, BUSCAR_H, ["camion", 20]);
ok(nombresH(r) === "Zorzal interna" && r.rows.find((x) => x.tipo === "herramienta")?.extracto.includes("CAMIÓN"), "busca también en la descripción y la muestra en el extracto");
r = await usuario(U.cbeto, BUSCAR_H, ["zorzal", 20]);
ok(nombresH(r) === "Zorzal para todos", "Beto (sin nada asignado) encuentra solo la general");
r = await usuario(U.cbeto, BUSCAR_H, ["zorzal ajena", 20]);
ok(nombresH(r) === "", "Beto NO encuentra una herramienta que no tiene, ni escribiendo su nombre");
r = await usuario(U.cadm, BUSCAR_H, ["zorzal", 20]);
ok(nombresH(r) === "Zorzal ajena|Zorzal asignada|Zorzal inactiva|Zorzal interna|Zorzal para todos", "un admin encuentra lo mismo que ve en el inicio (todas, también la inactiva) menos la sin destino");
r = await usuario(U.cinac, BUSCAR_H, ["zorzal", 20]);
ok(err(r, "no_autorizado"), "un inactivo no busca herramientas");
r = await usuario(U.cana, BUSCAR_H, ["zorzal", 2]);
ok(r.rows.filter((x) => x.tipo === "herramienta").length === 2, "el límite por tipo vale para herramientas");
r = await usuario(U.cana, BUSCAR_H, ["%%", 20]);
ok(!r.error && nombresH(r) === "", "buscar %% tampoco trae todas las herramientas");
r = await q("select has_function_privilege('anon', 'public.buscar(text, integer)', 'execute') as a, prosecdef from pg_proc where proname = 'buscar'");
ok(r.rows[0]?.a === false && r.rows[0]?.prosecdef === false, "buscar sigue sin acceso anónimo y como security invoker");
await sinSesion();

// =====================================================================
// Multisoft (01/12): capacitaciones con serie y sin cuestionario
// =====================================================================
await hasta("capacitaciones_multisoft");
await sinSesion();
const GUARDAR_M = "select public.guardar_capacitacion($1::bigint, $2::jsonb) as id";
const fichaM = (extra = {}) => ({
  titulo: "Multisoft: carga de compras (inventada)",
  descripcion: "Grabación de prueba.",
  video_id: "mltSOFT_001",
  publicada: true,
  orden: 10,
  serie: "multisoft",
  preguntas: [],
  ...extra,
});
const unaPregunta = [{ enunciado: "¿Pregunta de prueba?", opciones: ["Sí", "No"], correcta: 0 }];
const cuantasCap = async () => (await db.query("select count(*)::int n from public.capacitaciones")).rows[0].n;

r = await db.query("select count(*)::int n from public.capacitaciones where serie <> 'ia'");
ok(r.rows[0].n === 0 && (await cuantasCap()) > 0, "las capacitaciones que ya existían quedan en la serie 'ia'");

r = await usuario(U.cadm, GUARDAR_M, [null, fichaM()]);
ok(!r.error && r.rows[0].id > 0, "admin crea una capacitación de Multisoft sin preguntas" + (r.error ? ": " + r.error : ""));
const MS = r.rows[0]?.id;
r = await db.query("select serie from public.capacitaciones where id = $1", [MS]);
ok(r.rows[0]?.serie === "multisoft", "queda guardada con serie 'multisoft'");

const capAntes = await cuantasCap();
r = await usuario(U.cadm, GUARDAR_M, [null, fichaM({ preguntas: unaPregunta })]);
ok(err(r, "multisoft_sin_preguntas") && (await cuantasCap()) === capAntes, "Multisoft con preguntas se rechaza y no queda nada guardado a medias");

r = await usuario(U.cadm, GUARDAR_M, [null, fichaM({ serie: "otra" })]);
ok(!!r.error && (await cuantasCap()) === capAntes, "una serie que no existe se rechaza");

r = await usuario(U.cadm, GUARDAR_M, [null, { ...fichaM({ serie: undefined, preguntas: unaPregunta }), titulo: "IA sin serie (portal viejo)" }]);
ok(!r.error, "una llamada sin serie (portal viejo) sigue andando" + (r.error ? ": " + r.error : ""));
const IA = r.rows[0]?.id;
r = await db.query("select serie, (select count(*)::int from public.capacitacion_preguntas p where p.capacitacion_id = c.id) n from public.capacitaciones c where id = $1", [IA]);
ok(r.rows[0]?.serie === "ia" && r.rows[0]?.n === 1, "sin serie, al crear queda en 'ia' con su pregunta");

r = await usuario(U.cadm, GUARDAR_M, [MS, { ...fichaM({ titulo: "Multisoft editada" }), serie: undefined }]);
r = await db.query("select serie, titulo from public.capacitaciones where id = $1", [MS]);
ok(r.rows[0]?.serie === "multisoft" && r.rows[0]?.titulo === "Multisoft editada", "sin serie, al editar se conserva la que tenía");

r = await usuario(U.cadm, GUARDAR_M, [IA, fichaM({ titulo: "Pasa a Multisoft", preguntas: unaPregunta })]);
r = await db.query("select serie, titulo, (select count(*)::int from public.capacitacion_preguntas p where p.capacitacion_id = c.id) n from public.capacitaciones c where id = $1", [IA]);
ok(r.rows[0]?.serie === "ia" && r.rows[0]?.n === 1 && r.rows[0]?.titulo !== "Pasa a Multisoft", "pasar a Multisoft con preguntas se rechaza y la capacitación queda como estaba");
r = await usuario(U.cadm, GUARDAR_M, [IA, fichaM({ titulo: "Pasa a Multisoft" })]);
r = await db.query("select serie, (select count(*)::int from public.capacitacion_preguntas p where p.capacitacion_id = c.id) n from public.capacitaciones c where id = $1", [IA]);
ok(r.rows[0]?.serie === "multisoft" && r.rows[0]?.n === 0, "pasar a Multisoft sin preguntas se puede y borra el cuestionario");

// -- empleados: leen las publicadas de Multisoft, no escriben
r = await usuario(U.cadm, GUARDAR_M, [null, fichaM({ titulo: "Multisoft borrador", publicada: false })]);
const MS_B = r.rows[0]?.id;
r = await usuario(U.cana, "select id from public.capacitaciones where serie = 'multisoft' order by id");
ok(r.rows.some((x) => x.id === MS) && !r.rows.some((x) => x.id === MS_B), "un empleado ve las de Multisoft publicadas y no los borradores");
r = await usuario(U.cinac, "select id from public.capacitaciones where serie = 'multisoft'");
ok(r.rows.length === 0, "un inactivo no ve capacitaciones de Multisoft");
r = await como("anon", null, "select id from public.capacitaciones where serie = 'multisoft'");
ok(!!r.error || r.rows.length === 0, "sin sesión no se ven capacitaciones de Multisoft");
r = await usuario(U.cana, GUARDAR_M, [null, fichaM()]);
ok(err(r, "solo_admin"), "un empleado no puede crear una de Multisoft con la función");
r = await usuario(U.cana, "insert into public.capacitaciones (titulo, video_id, serie) values ('Truco', 'abcDEF123_-', 'multisoft')");
ok(!!r.error, "un empleado no puede crear una de Multisoft escribiendo en la tabla");
r = await usuario(U.cana, "update public.capacitaciones set serie = 'ia' where id = $1 returning id", [MS]);
ok(r.rows.length === 0, "un empleado no puede cambiarle la serie");
r = await usuario(U.cana, "select public.responder_capacitacion($1::bigint, '{}'::jsonb) as r", [MS]);
ok(err(r, "sin_preguntas"), "una de Multisoft no se puede responder (no tiene cuestionario)");

// =====================================================================
// Multisoft (01/12): herramientas y "en_inicio"
// =====================================================================
await hasta("herramienta_multisoft");
await sinSesion();
const HM = "select slug, en_inicio, destino from public.herramientas where slug in ('multisoft', 'asistente-multisoft') order by slug";
r = await usuario(U.cbeto, HM);
ok(r.rows.map((x) => x.slug).join() === "asistente-multisoft,multisoft", "un empleado sin nada asignado ve Multisoft y su asistente (para todos)");
ok(r.rows.find((x) => x.slug === "multisoft")?.en_inicio === true && r.rows.find((x) => x.slug === "asistente-multisoft")?.en_inicio === false,
  "Multisoft va al inicio y el asistente no");
ok(r.rows.find((x) => x.slug === "asistente-multisoft")?.destino === null, "el asistente queda sin enlace hasta tener el link real");
r = await usuario(U.cinac, HM);
ok(r.rows.length === 0, "un inactivo no ve Multisoft ni el asistente");
r = await db.query("select count(*)::int n from public.herramientas where not en_inicio");
ok(r.rows[0].n === 1, "las herramientas que ya existían siguen en el inicio");
r = await usuario(U.cbeto, "update public.herramientas set en_inicio = true where slug = 'asistente-multisoft' returning slug");
ok(r.rows.length === 0, "un empleado no puede cambiar en_inicio");
r = await usuario(U.cbeto, "update public.herramientas set destino = 'https://example.com' where slug = 'asistente-multisoft' returning slug");
ok(r.rows.length === 0, "un empleado no puede cargarle el enlace al asistente");
r = await usuario(U.cbeto, BUSCAR_H, ["multisoft", 20]);
ok(nombresH(r) === "Multisoft", "el buscador encuentra Multisoft y no el asistente mientras no tenga enlace (" + nombresH(r) + ")");
r = await usuario(U.cadm, "update public.herramientas set destino = 'https://example.com/asistente' where slug = 'asistente-multisoft' returning slug");
ok(r.rows.length === 1, "un admin puede cargarle el enlace");
r = await usuario(U.cbeto, BUSCAR_H, ["asistente de multisoft", 20]);
ok(nombresH(r) === "Asistente de Multisoft|Multisoft", "con enlace, el buscador también encuentra el asistente (y Multisoft, que lo nombra en su descripción): " + nombresH(r));
await sinSesion();

await hasta("asistente_multisoft_enlace");
r = await db.query("select destino from public.herramientas where slug = 'asistente-multisoft'");
ok(/^https:\/\/notebook\.google\.com\/notebook\/[0-9a-f-]{36}$/.test(r.rows[0]?.destino ?? ""), "el asistente queda con el link del cuaderno, sin ?authuser");

// -- Cambio de plan: "Capacitaciones" con IA y Multisoft adentro; el asistente, tarjeta propia
await hasta("capacitaciones_apartado");
await sinSesion();
r = await usuario(U.cbeto, "select slug, nombre, orden from public.herramientas where slug in ('capacitaciones', 'dudas-infomedical', 'asistente-multisoft', 'horas-extra', 'multisoft') order by orden");
ok(r.rows.map((x) => x.slug).join() === "capacitaciones,dudas-infomedical,asistente-multisoft,horas-extra",
  "un empleado ve Capacitaciones, Infomedical, el Asistente de Multisoft pegado a Infomedical y horas extra; ya no hay 'multisoft' (" + r.rows.map((x) => x.slug).join() + ")");
ok(r.rows[0]?.nombre === "Capacitaciones", "la tarjeta de capacitaciones se llama 'Capacitaciones'");
r = await q("select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name = 'herramientas' and column_name = 'en_inicio'");
ok(r.rows[0].n === 0, "la columna en_inicio ya no existe");
r = await usuario(U.cinac, "select slug from public.herramientas where slug = 'asistente-multisoft'");
ok(r.rows.length === 0, "un inactivo sigue sin ver el asistente");
r = await usuario(U.cana, "select serie, count(*)::int n from public.capacitaciones group by serie order by serie");
ok(r.rows.some((x) => x.serie === "multisoft") && !r.error, "las capacitaciones de Multisoft siguen ahí después del cambio");
await sinSesion();

// -- Los dos asistentes, primeros de "General" (siempre juntos en la grilla)
await hasta("asistentes_juntos");
await sinSesion();
r = await usuario(U.cbeto, "select slug from public.herramientas where area_id is null order by orden, nombre");
ok(r.rows.slice(0, 2).map((x) => x.slug).join() === "dudas-infomedical,asistente-multisoft",
  "los dos asistentes son los primeros de General (" + r.rows.map((x) => x.slug).join() + ")");
r = await usuario(U.cbeto, "update public.herramientas set orden = 0 where slug = 'capacitaciones' returning slug");
ok(r.rows.length === 0, "un empleado no puede cambiar el orden de las herramientas");
await sinSesion();

// =====================================================================
// Coberturas especiales, etapa 1 (02/12): padrón, catálogos y cronicidad.
// Datos de salud: los ve y los escribe SOLO quien tiene gestiona_coberturas
// (ser admin no alcanza) y solo por las RPC. Todo inventado.
// =====================================================================
await hasta("coberturas_padron");
await sinSesion();
Object.assign(U, {
  kadm: "00000000-0000-0000-0000-000000000070", // admin SIN el permiso
  kop: "00000000-0000-0000-0000-000000000071", // operadora: NO admin, CON el permiso
  kemp: "00000000-0000-0000-0000-000000000072", // empleado común
  kinac: "00000000-0000-0000-0000-000000000073", // con el permiso, pero inactivo
  kadm2: "00000000-0000-0000-0000-000000000074", // admin CON el permiso
});
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${U.kadm}','cob.admin@portal.interno','{"nombre":"Kevin Admin"}'),
    ('${U.kop}','cob.operadora@portal.interno','{"nombre":"Olga Operadora"}'),
    ('${U.kemp}','cob.empleado@portal.interno','{"nombre":"Emilio Empleado"}'),
    ('${U.kinac}','cob.inactivo@portal.interno','{"nombre":"Inés Inactiva"}'),
    ('${U.kadm2}','cob.admin2@portal.interno','{"nombre":"Karina Admin"}');
  update public.perfiles set activo = true where id in ('${U.kadm}','${U.kop}','${U.kemp}','${U.kinac}','${U.kadm2}');
  update public.perfiles set rol = 'admin' where id in ('${U.kadm}','${U.kadm2}');
`);
const DAR_COB = (a, valor = true) => `update public.perfiles set gestiona_coberturas = ${valor} where id = '${a}' returning id`;
const COB = {
  os: "select public.cob_guardar_obra_social($1::bigint, $2::text, $3::boolean) as id",
  drogueria: "select public.cob_guardar_drogueria($1::bigint, $2::text, $3::boolean) as id",
  droga: "select public.cob_guardar_droga($1::bigint, $2::jsonb) as id",
  afiliado: "select public.cob_guardar_afiliado($1::bigint, $2::jsonb) as id",
  formulario: "select public.cob_registrar_formulario($1::bigint, $2::date) as id",
  medicacion: "select public.cob_guardar_medicacion($1::bigint, $2::bigint, $3::bigint, $4::text, $5::numeric, $6::boolean) as id",
};
const FIRMAS_COB = [
  "public.cob_guardar_obra_social(bigint, text, boolean)",
  "public.cob_guardar_drogueria(bigint, text, boolean)",
  "public.cob_guardar_droga(bigint, jsonb)",
  "public.cob_guardar_afiliado(bigint, jsonb)",
  "public.cob_registrar_formulario(bigint, date)",
  "public.cob_guardar_medicacion(bigint, bigint, bigint, text, numeric, boolean)",
  "public.cob_estado_cronicidad(date, date, boolean)",
];
const TABLAS_COB = [
  "cob_obras_sociales", "cob_droguerias", "cob_drogas", "cob_afiliados",
  "cob_afiliado_programas", "cob_formularios_cronicidad", "cob_medicacion_habitual",
];
const idCob = (r) => Number(r.rows[0]?.id);
const afiliado = (extra = {}) => ({
  dni: "30111222",
  cuil: "20301112220",
  cuil_titular: null,
  apellido_nombre: "Pérez Inventado, Juan",
  es_confidencial: false,
  codigo_confidencial: null,
  condicion: "titular",
  obra_social_id: null,
  plan: null,
  provincia: "Santa Fe",
  localidad: "Rosario",
  circuito: "estandar",
  lugar_retiro: null,
  activo: true,
  notas: null,
  programas: [{ programa: "diabetes", diagnostico: "DBT 2 (inventado)", porcentaje: null }],
  ...extra,
});
const droga = (extra = {}) => ({
  nombre: "Metformina inventada",
  presentacion: "850 mg x 30",
  recupero_sur: "no",
  permite_alternativo: true,
  precio_guia: 1500.5,
  precio_mis_validaciones: null,
  activo: true,
  ...extra,
});

// -- el permiso
r = await q("select column_default, is_nullable from information_schema.columns where table_name = 'perfiles' and column_name = 'gestiona_coberturas'");
ok(r.rows[0]?.column_default === "false" && r.rows[0]?.is_nullable === "NO", "gestiona_coberturas: columna nueva, falso por defecto");
r = await usuario(U.kadm, DAR_COB(U.kop));
ok(r.rows.length === 1, "un admin le da gestiona_coberturas a otra persona" + (r.error ? ": " + r.error : ""));
r = await q("select valor, perfil_id, cambiado_por, cambiado_por_usuario from public.permiso_eventos where permiso = 'gestiona_coberturas' order by id");
ok(r.rows.length === 1 && r.rows[0].valor === true && r.rows[0].perfil_id === U.kop && r.rows[0].cambiado_por === U.kadm && r.rows[0].cambiado_por_usuario === "cob.admin",
  "el cambio de gestiona_coberturas queda en permiso_eventos");
await usuario(U.kadm, DAR_COB(U.kinac));
await usuario(U.kadm, DAR_COB(U.kadm2));
r = await usuario(U.kadm2, DAR_COB(U.kadm2, false));
ok(err(r, "no_podes_cambiar_tus_permisos"), "un admin con el permiso no se lo saca a sí mismo");
r = await usuario(U.kop, DAR_COB(U.kop, false));
ok((!!r.error || r.rows.length === 0)
  && (await q("select gestiona_coberturas from public.perfiles where id = $1", [U.kop])).rows[0]?.gestiona_coberturas === true,
  "la operadora (no admin) no se cambia su propio permiso");
r = await usuario(U.kadm, DAR_COB(U.kadm));
ok(err(r, "no_podes_cambiar_tus_permisos"), "un admin no se da gestiona_coberturas a sí mismo");
r = await usuario(U.kop, DAR_COB(U.kemp));
ok(!!r.error || r.rows.length === 0, "la operadora (no admin) NO le da el permiso a otro");
r = await usuario(U.kemp, DAR_COB(U.kemp));
ok(!!r.error || r.rows.length === 0, "un empleado no se da gestiona_coberturas");
ok((await q("select gestiona_coberturas from public.perfiles where id = $1", [U.kemp])).rows[0]?.gestiona_coberturas === false, "y sigue sin tenerlo");
ok((await q("select gestiona_coberturas from public.perfiles where id = $1", [U.kadm])).rows[0]?.gestiona_coberturas === false, "el admin sigue sin tenerlo");
await sinSesion();
ok((await q("select gestiona_coberturas from public.perfiles where id = $1", [U.kinac])).rows[0]?.gestiona_coberturas === true, "el futuro inactivo sí tiene el permiso (la prueba de abajo no pasa en vacío)");
await db.exec(`update public.perfiles set activo = false where id = '${U.kinac}'`);
r = await q("select has_function_privilege('authenticated', 'private.registrar_cambio_gestiona_coberturas()', 'execute') as puede");
ok(r.rows[0]?.puede === false, "nadie con sesión ejecuta registrar_cambio_gestiona_coberturas");
r = await q("select has_function_privilege('anon', 'private.gestiona_coberturas()', 'execute') as a");
ok(r.rows[0]?.a === false, "sin sesión no se llama a private.gestiona_coberturas");
for (const f of FIRMAS_COB) {
  r = await q(`select has_function_privilege('anon', '${f}', 'execute') as a, has_function_privilege('authenticated', '${f}', 'execute') as b`);
  ok(r.rows[0]?.a === false && r.rows[0]?.b === true, `${f.split("(")[0]}: sin acceso anónimo, sí con sesión`);
}
r = await q(`select p.proname, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname in ('public', 'private') and (p.proname like 'cob\\_%' or p.proname like '%gestiona_coberturas')`);
ok(r.rows.length >= 9 && r.rows.every((x) => (x.proconfig ?? []).some((c) => c === 'search_path=""' || c === "search_path=")),
  "todas las funciones de coberturas fijan search_path vacío (" + r.rows.length + ")");
ok(r.rows.filter((x) => x.proname.startsWith("cob_guardar") || x.proname === "cob_registrar_formulario").length === 6
  && r.rows.filter((x) => x.proname.startsWith("cob_guardar") || x.proname === "cob_registrar_formulario").every((x) => x.prosecdef),
  "las 6 RPC de escritura son security definer");

// -- la operadora carga catálogos y padrón (solo por RPC)
r = await usuario(U.kop, COB.os, [null, "  OSFOT Inventada ", true]);
ok(!r.error && idCob(r) > 0, "operadora crea una obra social" + (r.error ? ": " + r.error : ""));
const OS1 = idCob(r);
ok((await q("select nombre from public.cob_obras_sociales where id = $1", [OS1])).rows[0]?.nombre === "OSFOT Inventada", "el nombre se guarda limpio");
r = await usuario(U.kop, COB.os, [null, "osfot inventada", true]);
ok(err(r, "nombre_repetido"), "obra social repetida (sin importar mayúsculas)");
r = await usuario(U.kop, COB.os, [null, "X", true]);
ok(err(r, "nombre_invalido"), "obra social con nombre de 1 letra");
r = await usuario(U.kop, COB.os, [null, "x".repeat(81), true]);
ok(err(r, "nombre_invalido"), "obra social con nombre de 81 caracteres");
r = await usuario(U.kop, COB.os, [null, "OSFOT\nDos", true]);
ok(err(r, "nombre_invalido"), "obra social con salto de línea");
r = await usuario(U.kop, COB.os, [OS1, "OSFOT Inventada", null]);
ok(err(r, "datos_invalidos"), "obra social sin activo");
r = await usuario(U.kop, COB.os, [OS1, "OSFOT Inventada Editada", false]);
ok(idCob(r) === OS1 && (await q("select activo from public.cob_obras_sociales where id = $1", [OS1])).rows[0]?.activo === false, "operadora edita y desactiva una obra social");
await usuario(U.kop, COB.os, [OS1, "OSFOT Inventada", true]);
r = await usuario(U.kop, COB.os, [999999, "Otra", true]);
ok(err(r, "obra_social_no_encontrada"), "editar una obra social que no existe");

r = await usuario(U.kop, COB.drogueria, [null, "Droguería Inventada", true]);
ok(!r.error && idCob(r) > 0, "operadora crea una droguería" + (r.error ? ": " + r.error : ""));
const DG1 = idCob(r);
r = await usuario(U.kop, COB.drogueria, [null, "DROGUERÍA INVENTADA", true]);
ok(err(r, "nombre_repetido"), "droguería repetida");
r = await usuario(U.kop, COB.drogueria, [999999, "Otra", true]);
ok(err(r, "drogueria_no_encontrada"), "editar una droguería que no existe");
r = await usuario(U.kop, COB.drogueria, [DG1, "Droguería Inventada SA", true]);
ok(idCob(r) === DG1, "operadora edita una droguería");

r = await usuario(U.kop, COB.droga, [null, droga()]);
ok(!r.error && idCob(r) > 0, "operadora crea una droga del vademécum" + (r.error ? ": " + r.error : ""));
const DR1 = idCob(r);
r = await q("select precio_guia::text p, recupero_sur from public.cob_drogas where id = $1", [DR1]);
ok(r.rows[0]?.p === "1500.50" && r.rows[0]?.recupero_sur === "no", "la droga se guarda con su precio y recupero SUR");
r = await usuario(U.kop, COB.droga, [null, droga({ nombre: "METFORMINA INVENTADA" })]);
ok(err(r, "droga_repetida"), "misma droga y presentación: repetida");
r = await usuario(U.kop, COB.droga, [null, droga({ presentacion: "1000 mg x 30" })]);
ok(!r.error, "misma droga con otra presentación sí");
r = await usuario(U.kop, COB.droga, [null, droga({ nombre: "Sin presentación inventada", presentacion: null, recupero_sur: "condicional" })]);
ok(!r.error, "droga sin presentación y recupero condicional" + (r.error ? ": " + r.error : ""));
r = await usuario(U.kop, COB.droga, [null, droga({ recupero_sur: "tal_vez" })]);
ok(err(r, "recupero_sur_invalido"), "recupero SUR fuera de la lista");
r = await usuario(U.kop, COB.droga, [null, droga({ precio_guia: -1 })]);
ok(err(r, "precio_invalido"), "precio negativo");
r = await usuario(U.kop, COB.droga, [null, droga({ precio_guia: 1e15 })]);
ok(err(r, "precio_invalido"), "precio gigante da un código, no el error crudo");
r = await usuario(U.kop, COB.droga, [null, droga({ precio_guia: 0.004 })]);
ok(err(r, "precio_invalido"), "un precio que redondeado da 0 se rechaza con su código");
r = await usuario(U.kop, COB.droga, [null, droga({ precio_guia: 9999999999.996 })]);
ok(err(r, "precio_invalido"), "un precio que redondeado no entra se rechaza con su código");
r = await usuario(U.kop, COB.droga, [null, droga({ precio_guia: "mil" })]);
ok(err(r, "precio_invalido"), "precio que no es número");
r = await usuario(U.kop, COB.droga, [null, droga({ nombre: "" })]);
ok(err(r, "nombre_invalido"), "droga sin nombre");
r = await usuario(U.kop, COB.droga, [null, droga({ presentacion: "x".repeat(121) })]);
ok(err(r, "presentacion_invalida"), "presentación muy larga");
r = await usuario(U.kop, COB.droga, [null, droga({ permite_alternativo: "si" })]);
ok(err(r, "datos_invalidos"), "permite_alternativo tiene que ser verdadero o falso");
r = await usuario(U.kop, COB.droga, [null, droga({ inventado: 1 })]);
ok(err(r, "datos_invalidos"), "una clave desconocida se rechaza");
r = await usuario(U.kop, COB.droga, [null, null]);
ok(err(r, "datos_invalidos"), "droga sin datos");
r = await usuario(U.kop, COB.droga, [999999, droga({ nombre: "Otra inventada" })]);
ok(err(r, "droga_no_encontrada"), "editar una droga que no existe");
r = await usuario(U.kop, COB.droga, [DR1, droga({ recupero_sur: "si", precio_mis_validaciones: 1200 })]);
ok(idCob(r) === DR1 && (await q("select recupero_sur from public.cob_drogas where id = $1", [DR1])).rows[0]?.recupero_sur === "si", "operadora edita una droga");

// afiliados
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ obra_social_id: OS1 })]);
ok(!r.error && idCob(r) > 0, "operadora da de alta un afiliado con su programa" + (r.error ? ": " + r.error : ""));
const AF1 = idCob(r);
r = await q("select dni, cuil, formulario_sin_fecha, creado_por from public.cob_afiliados where id = $1", [AF1]);
ok(r.rows[0]?.dni === "30111222" && r.rows[0]?.cuil === "20301112220" && r.rows[0]?.formulario_sin_fecha === false && r.rows[0]?.creado_por === U.kop,
  "el afiliado queda con DNI, CUIL, sin la marca 'SI sin fecha' y con quién lo cargó");
r = await q("select programa, diagnostico from public.cob_afiliado_programas where afiliado_id = $1", [AF1]);
ok(r.rows.length === 1 && r.rows[0].programa === "diabetes", "su programa queda guardado");

r = await usuario(U.kop, COB.afiliado, [null, afiliado({ cuil: null })]);
ok(err(r, "dni_repetido"), "el DNI es único");
for (const [dni, desc] of [["123456", "6 dígitos"], ["123456789", "9 dígitos"], ["01234567", "empieza con 0"], ["3011122a", "con letras"], [null, "vacío"]]) {
  r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni, cuil: null })]);
  ok(err(r, "dni_invalido"), "DNI inválido: " + desc);
}
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: 30111223, cuil: null })]);
ok(err(r, "datos_invalidos"), "el DNI va como texto");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: "20301112231" })]);
ok(err(r, "cuil_invalido"), "CUIL con dígito verificador equivocado");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: "2030111223" })]);
ok(err(r, "cuil_invalido"), "CUIL de 10 dígitos");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: "20301112220" })]);
ok(err(r, "cuil_no_coincide"), "CUIL válido pero de otro DNI");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, cuil_titular: "20301112221" })]);
ok(err(r, "cuil_titular_invalido"), "CUIL del titular inválido");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, apellido_nombre: "A" })]);
ok(err(r, "nombre_afiliado_invalido"), "nombre del afiliado muy corto");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, apellido_nombre: "x".repeat(121) })]);
ok(err(r, "nombre_afiliado_invalido"), "nombre del afiliado muy largo");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, es_confidencial: true })]);
ok(err(r, "codigo_invalido"), "confidencial sin código");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, codigo_confidencial: "FMXYZ" })]);
ok(err(r, "codigo_invalido"), "código sin ser confidencial");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, es_confidencial: true, codigo_confidencial: "F M" })]);
ok(err(r, "codigo_invalido"), "código con espacios");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, condicion: "primo" })]);
ok(err(r, "condicion_invalida"), "condición fuera de la lista");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, circuito: "otro" })]);
ok(err(r, "circuito_invalido"), "circuito fuera de la lista");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, circuito: null })]);
ok(err(r, "circuito_invalido"), "circuito vacío");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, obra_social_id: 999999 })]);
ok(err(r, "obra_social_no_encontrada"), "obra social que no existe");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, plan: "x".repeat(61) })]);
ok(err(r, "plan_invalido"), "plan muy largo");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, provincia: "x".repeat(61) })]);
ok(err(r, "provincia_invalida"), "provincia muy larga");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, localidad: "x".repeat(81) })]);
ok(err(r, "localidad_invalida"), "localidad muy larga");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, lugar_retiro: "x".repeat(121) })]);
ok(err(r, "lugar_retiro_invalido"), "lugar de retiro muy largo");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, notas: "x".repeat(1001) })]);
ok(err(r, "notas_largas"), "notas muy largas");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, programas: [{ programa: "magia", diagnostico: null, porcentaje: null }] })]);
ok(err(r, "programa_invalido"), "programa fuera de la lista");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, programas: [{ programa: "hiv" }, { programa: "hiv" }] })]);
ok(err(r, "programa_repetido"), "programa repetido");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, programas: [{ programa: "diabetes", porcentaje: 70 }] })]);
ok(err(r, "porcentaje_invalido"), "porcentaje en un programa que no es 70/40");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, programas: [{ programa: "cobertura_70_40", porcentaje: 150 }] })]);
ok(err(r, "porcentaje_invalido"), "porcentaje mayor a 100");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, programas: [{ programa: "otras", diagnostico: "x".repeat(201) }] })]);
ok(err(r, "diagnostico_invalido"), "diagnóstico muy largo");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, programas: "diabetes" })]);
ok(err(r, "datos_invalidos"), "programas tiene que ser una lista");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, programas: [{ programa: "hiv", extra: 1 }] })]);
ok(err(r, "datos_invalidos"), "clave desconocida en un programa");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, inventada: true })]);
ok(err(r, "datos_invalidos"), "clave desconocida en el afiliado");
r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "30111223", cuil: null, es_confidencial: "no" })]);
ok(err(r, "datos_invalidos"), "es_confidencial tiene que ser verdadero o falso");
r = await usuario(U.kop, COB.afiliado, [null, null]);
ok(err(r, "datos_invalidos"), "afiliado sin datos");
r = await usuario(U.kop, COB.afiliado, [999999, afiliado({ dni: "30111223", cuil: null })]);
ok(err(r, "afiliado_no_encontrado"), "editar un afiliado que no existe");
ok((await q("select count(*)::int n from public.cob_afiliados")).rows[0].n === 1, "ningún alta rechazada dejó filas a medias");

r = await usuario(U.kop, COB.afiliado, [null, afiliado({
  dni: "30111225", cuil: "23301112254", apellido_nombre: "Gómez Ficticia, Ana", es_confidencial: true, codigo_confidencial: " fmxyz ",
  condicion: "adherente", cuil_titular: "20301112220", circuito: "richardet", formulario_sin_fecha: true,
  programas: [{ programa: "hiv", diagnostico: null, porcentaje: null }, { programa: "cobertura_70_40", diagnostico: "inventado", porcentaje: 70 }],
})]);
ok(!r.error && idCob(r) > 0, "alta de un afiliado confidencial con dos programas y 'SI sin fecha'" + (r.error ? ": " + r.error : ""));
const AF2 = idCob(r);
r = await q("select codigo_confidencial, formulario_sin_fecha from public.cob_afiliados where id = $1", [AF2]);
ok(r.rows[0]?.codigo_confidencial === "FMXYZ" && r.rows[0]?.formulario_sin_fecha === true, "el código queda en mayúsculas y la marca 'SI sin fecha' guardada");
r = await usuario(U.kop, COB.afiliado, [AF2, afiliado({
  dni: "30111225", cuil: "23301112254", apellido_nombre: "Gómez Ficticia, Ana", es_confidencial: true, codigo_confidencial: "FMXYZ",
  condicion: "adherente", circuito: "richardet", programas: [{ programa: "hiv" }],
})]);
ok(idCob(r) === AF2, "operadora edita el afiliado" + (r.error ? ": " + r.error : ""));
r = await q("select string_agg(programa, ',' order by programa) p from public.cob_afiliado_programas where afiliado_id = $1", [AF2]);
ok(r.rows[0]?.p === "hiv", "al editar, los programas se reemplazan por los nuevos");
ok((await q("select formulario_sin_fecha from public.cob_afiliados where id = $1", [AF2])).rows[0]?.formulario_sin_fecha === true,
  "si no se manda la marca 'SI sin fecha', se conserva");
r = await usuario(U.kop, COB.afiliado, [AF2, afiliado({ dni: "30111222", cuil: null })]);
ok(err(r, "dni_repetido"), "al editar, no se puede usar el DNI de otro afiliado");
const fichaAF2 = afiliado({ dni: "30111225", cuil: null, apellido_nombre: "Gómez Ficticia, Ana", es_confidencial: true, codigo_confidencial: "FMXYZ", programas: [{ programa: "hiv" }] });
await usuario(U.kop, COB.afiliado, [AF2, { ...fichaAF2, activo: false }]);
r = await usuario(U.kop, COB.afiliado, [AF2, { ...fichaAF2, activo: undefined }]);
ok(!r.error && (await q("select activo from public.cob_afiliados where id = $1", [AF2])).rows[0]?.activo === false,
  "al editar sin mandar 'activo', un afiliado dado de baja sigue de baja");
await usuario(U.kop, COB.afiliado, [AF2, fichaAF2]);

// formularios de cronicidad
const HOY = (await db.query("select private.hoy_ar()::text d")).rows[0].d;
const MANANA = (await db.query("select (private.hoy_ar() + 1)::text d")).rows[0].d;
r = await usuario(U.kop, COB.formulario, [AF2, HOY]);
ok(!r.error && idCob(r) > 0, "operadora registra un formulario con fecha de hoy" + (r.error ? ": " + r.error : ""));
r = await q("select cargado_por from public.cob_formularios_cronicidad where afiliado_id = $1", [AF2]);
ok(r.rows.length === 1 && r.rows[0].cargado_por === U.kop, "el formulario queda con quién lo cargó");
ok((await q("select formulario_sin_fecha from public.cob_afiliados where id = $1", [AF2])).rows[0]?.formulario_sin_fecha === false,
  "registrar un formulario apaga la marca 'SI sin fecha'");
r = await usuario(U.kop, COB.formulario, [AF1, MANANA]);
ok(err(r, "fecha_futura"), "un formulario con fecha de mañana (Argentina) se rechaza");
r = await usuario(U.kop, COB.formulario, [AF1, null]);
ok(err(r, "fecha_invalida"), "formulario sin fecha");
r = await usuario(U.kop, COB.formulario, [AF1, "1999-12-31"]);
ok(err(r, "fecha_invalida"), "formulario de antes del 2000");
r = await usuario(U.kop, COB.formulario, [999999, HOY]);
ok(err(r, "afiliado_no_encontrado"), "formulario de un afiliado que no existe");
r = await usuario(U.kop, COB.formulario, [AF1, "2026-06-02"]);
ok(!r.error, "formulario con fecha pasada");
r = await usuario(U.kop, "update public.cob_formularios_cronicidad set fecha = '2026-01-01' where afiliado_id = $1 returning id", [AF1]);
ok(!!r.error, "el historial de formularios no se edita");
r = await q("update public.cob_formularios_cronicidad set fecha = '2026-01-01' where afiliado_id = $1", [AF1]);
ok(!!r.error, "ni siquiera desde el panel (superusuario)");
r = await q("delete from public.cob_formularios_cronicidad where afiliado_id = $1", [AF1]);
ok(!!r.error, "ni se borra desde el panel");

// formulario vigente = el de fecha más alta (desempate: mayor id)
const VIGENTE = "select id, fecha::text f from public.cob_formulario_vigente where afiliado_id = $1";
r = await usuario(U.kop, VIGENTE, [AF1]);
const F_VIGENTE = r.rows[0]?.id;
ok(r.rows.length === 1 && r.rows[0].f === "2026-06-02", "vigente: con un solo formulario, ese" + (r.error ? ": " + r.error : ""));
r = await usuario(U.kop, COB.formulario, [AF1, "2026-03-01"]);
ok(!r.error, "se carga un formulario con fecha anterior a la vigente");
r = await usuario(U.kop, VIGENTE, [AF1]);
ok(r.rows.length === 1 && r.rows[0].id === F_VIGENTE && r.rows[0].f === "2026-06-02",
  "vigente: cargar un formulario con fecha anterior NO cambia el vigente (aunque tenga mayor id)");
r = await usuario(U.kop, COB.formulario, [AF1, "2026-06-02"]);
const F_MISMA_FECHA = idCob(r);
r = await usuario(U.kop, VIGENTE, [AF1]);
ok(r.rows.length === 1 && r.rows[0].id === F_MISMA_FECHA && F_MISMA_FECHA > F_VIGENTE,
  "vigente: con la misma fecha, gana el de mayor id");
r = await usuario(U.kop, COB.formulario, [AF1, "2026-09-15"]);
r = await usuario(U.kop, VIGENTE, [AF1]);
ok(r.rows.length === 1 && r.rows[0].f === "2026-09-15", "vigente: un formulario con fecha más alta pasa a ser el vigente");
r = await q("select count(*)::int n from public.cob_formulario_vigente");
ok(r.rows[0].n === (await q("select count(distinct afiliado_id)::int n from public.cob_formularios_cronicidad")).rows[0].n,
  "vigente: una sola fila por afiliado con formularios");
r = await usuario(U.kemp, "select count(*)::int n from public.cob_formulario_vigente");
ok(r.error ? true : r.rows[0].n === 0, "vigente: un empleado no ve nada en la vista (respeta la RLS)");
r = await como("anon", null, "select count(*) from public.cob_formulario_vigente");
ok(!!r.error, "vigente: sin sesión no se consulta la vista");
r = await q("select reloptions from pg_class where relname = 'cob_formulario_vigente'");
ok(JSON.stringify(r.rows[0]?.reloptions ?? []).includes("security_invoker=true"), "vigente: la vista es security_invoker");

// medicación habitual
r = await usuario(U.kop, COB.medicacion, [null, AF1, DR1, "Metformina 850 (inventada)", 2, false]);
ok(!r.error && idCob(r) > 0, "operadora agrega una línea de medicación" + (r.error ? ": " + r.error : ""));
const MED1 = idCob(r);
r = await usuario(U.kop, COB.medicacion, [null, AF1, null, "Insulina sin vademécum (inventada)", null, false]);
ok(!r.error, "medicación sin droga del vademécum y sin cantidad");
r = await usuario(U.kop, COB.medicacion, [MED1, AF1, DR1, "Metformina 1000 (inventada)", 3, false]);
ok(idCob(r) === MED1 && (await q("select cantidad_mensual::text c from public.cob_medicacion_habitual where id = $1", [MED1])).rows[0]?.c === "3.00", "operadora edita la línea");
r = await usuario(U.kop, COB.medicacion, [MED1, AF2, DR1, "Cambio de afiliado", 1, false]);
ok(err(r, "medicacion_no_encontrada"), "una línea no se pasa a otro afiliado");
r = await usuario(U.kop, COB.medicacion, [null, AF1, DR1, "M", 1, false]);
ok(err(r, "descripcion_invalida"), "descripción muy corta");
r = await usuario(U.kop, COB.medicacion, [null, AF1, DR1, "x".repeat(201), 1, false]);
ok(err(r, "descripcion_invalida"), "descripción muy larga");
for (const c of [0, -1, 1001, 1e12, 0.004, 1000.006]) {
  r = await usuario(U.kop, COB.medicacion, [null, AF1, DR1, "Metformina (inventada)", c, false]);
  ok(err(r, "cantidad_invalida"), "cantidad inválida: " + c);
}
r = await usuario(U.kop, COB.medicacion, [null, AF1, 999999, "Metformina (inventada)", 1, false]);
ok(err(r, "droga_no_encontrada"), "droga que no existe");
r = await usuario(U.kop, COB.medicacion, [null, 999999, DR1, "Metformina (inventada)", 1, false]);
ok(err(r, "afiliado_no_encontrado"), "medicación de un afiliado que no existe");
r = await usuario(U.kop, COB.medicacion, [999999, AF1, DR1, "Metformina (inventada)", 1, false]);
ok(err(r, "medicacion_no_encontrada"), "editar una línea que no existe");
r = await usuario(U.kop, COB.medicacion, [null, AF1, DR1, "Metformina (inventada)", 1, null]);
ok(err(r, "datos_invalidos"), "baja tiene que ser verdadero o falso");
r = await usuario(U.kop, COB.medicacion, [null, AF1, null, null, null, true]);
ok(err(r, "medicacion_no_encontrada"), "baja sin decir qué línea");
r = await usuario(U.kop, COB.medicacion, [MED1, AF1, null, null, null, true]);
ok(idCob(r) === MED1 && (await q("select count(*)::int n from public.cob_medicacion_habitual where id = $1", [MED1])).rows[0].n === 0, "operadora da de baja la línea");
r = await usuario(U.kop, COB.medicacion, [null, AF1, DR1, "Metformina 850 (inventada)", 2, false]);
const MED2 = idCob(r);

// -- quién ve qué
const cuentaCob = async (uid, tabla) => {
  const res = uid === null ? await como("anon", null, `select count(*)::int n from public.${tabla}`) : await usuario(uid, `select count(*)::int n from public.${tabla}`);
  return res.error ? 0 : res.rows[0].n;
};
let todas = true;
for (const t of TABLAS_COB) todas = todas && (await cuentaCob(U.kop, t)) > 0;
ok(todas, "la operadora ve filas en las 7 tablas de coberturas");
for (const t of TABLAS_COB) todas = todas && (await cuentaCob(U.kadm2, t)) > 0;
ok(todas, "un admin CON el permiso también las ve");
for (const [uid, quien] of [[U.kadm, "un admin SIN el permiso"], [U.kemp, "un empleado"], [U.kinac, "un inactivo con el permiso"], [null, "sin sesión"]]) {
  let nada = true;
  for (const t of TABLAS_COB) nada = nada && (await cuentaCob(uid, t)) === 0;
  ok(nada, `${quien} no ve ninguna fila de las 7 tablas de coberturas`);
}
r = await como("anon", null, "select count(*) from public.cob_afiliados");
ok(!!r.error, "sin sesión ni siquiera puede consultar la tabla de afiliados");

// -- las RPC: solo con el permiso
const llamadas = [
  [COB.os, [null, "Obra social intrusa", true]],
  [COB.drogueria, [null, "Droguería intrusa", true]],
  [COB.droga, [null, droga({ nombre: "Droga intrusa" })]],
  [COB.afiliado, [null, afiliado({ dni: "40999888", cuil: null })]],
  [COB.afiliado, [AF1, afiliado()]],
  [COB.formulario, [AF1, HOY]],
  [COB.medicacion, [null, AF1, null, "Intrusa (inventada)", 1, false]],
  [COB.medicacion, [MED2, AF1, null, null, null, true]],
];
for (const [uid, quien] of [[U.kadm, "un admin SIN el permiso"], [U.kemp, "un empleado"], [U.kinac, "un inactivo con el permiso"]]) {
  let todasRechazadas = true;
  for (const [sql, params] of llamadas) todasRechazadas = todasRechazadas && err(await usuario(uid, sql, params), "no_autorizado");
  ok(todasRechazadas, `${quien} recibe no_autorizado en todas las RPC de coberturas`);
}
r = await usuario(U.kemp, COB.afiliado, [null, afiliado({ dni: "30111222", cuil: null })]);
ok(err(r, "no_autorizado") && !err(r, "dni_repetido"), "sin permiso no se puede averiguar si un DNI existe");
r = await usuario(U.kemp, COB.formulario, [999999, HOY]);
ok(err(r, "no_autorizado"), "sin permiso no se puede averiguar si un afiliado existe");
let anonRpc = true;
for (const [sql, params] of llamadas) anonRpc = anonRpc && !!(await como("anon", null, sql, params)).error;
ok(anonRpc, "sin sesión no se llama a ninguna RPC de coberturas");
ok((await q("select count(*)::int n from public.cob_afiliados where dni = '40999888'")).rows[0].n === 0, "ninguna llamada rechazada dejó filas");
ok((await q("select count(*)::int n from public.cob_medicacion_habitual where id = $1", [MED2])).rows[0].n === 1, "ni borró la medicación");

// -- nadie escribe directo, ni la operadora
const directas = {
  cob_obras_sociales: ["insert into public.cob_obras_sociales (nombre) values ('Directa')", "update public.cob_obras_sociales set nombre = 'Cambiada'", "delete from public.cob_obras_sociales"],
  cob_droguerias: ["insert into public.cob_droguerias (nombre) values ('Directa')", "update public.cob_droguerias set nombre = 'Cambiada'", "delete from public.cob_droguerias"],
  cob_drogas: ["insert into public.cob_drogas (nombre, recupero_sur) values ('Directa', 'no')", "update public.cob_drogas set nombre = 'Cambiada'", "delete from public.cob_drogas"],
  cob_afiliados: ["insert into public.cob_afiliados (dni, apellido_nombre) values ('40999888', 'Directo Inventado')", "update public.cob_afiliados set apellido_nombre = 'Cambiado'", "delete from public.cob_afiliados"],
  cob_afiliado_programas: [`insert into public.cob_afiliado_programas (afiliado_id, programa) values (${AF1}, 'hiv')`, "update public.cob_afiliado_programas set diagnostico = 'x'", "delete from public.cob_afiliado_programas"],
  cob_formularios_cronicidad: [`insert into public.cob_formularios_cronicidad (afiliado_id, fecha) values (${AF1}, '2026-01-01')`, "update public.cob_formularios_cronicidad set fecha = '2026-01-01'", "delete from public.cob_formularios_cronicidad"],
  cob_medicacion_habitual: [`insert into public.cob_medicacion_habitual (afiliado_id, descripcion) values (${AF1}, 'Directa')`, "update public.cob_medicacion_habitual set descripcion = 'Cambiada'", "delete from public.cob_medicacion_habitual"],
};
for (const [tabla, sentencias] of Object.entries(directas)) {
  let fallan = true;
  for (const s of sentencias) fallan = fallan && !!(await usuario(U.kop, s)).error;
  ok(fallan, `${tabla}: ni la operadora inserta, edita ni borra directo (solo por RPC)`);
}
let anonFalla = true;
for (const sentencias of Object.values(directas)) for (const s of sentencias) anonFalla = anonFalla && !!(await como("anon", null, s)).error;
ok(anonFalla, "sin sesión no se escribe en ninguna tabla de coberturas");

// -- estado de cronicidad: función pura, mismos bordes que src/lib/coberturas/cronicidad.ts
const ESTADO_COB = "select public.cob_estado_cronicidad($1::date, $2::date, $3::boolean) as e";
const casos = [
  ["2026-06-02", "2026-11-01", false, "vigente", "31 días antes"],
  ["2026-06-02", "2026-11-02", false, "por_vencer", "30 días antes"],
  ["2026-06-02", "2026-12-01", false, "por_vencer", "1 día antes"],
  ["2026-06-02", "2026-12-02", false, "por_vencer", "el día del vencimiento"],
  ["2026-06-02", "2026-12-03", false, "vencido", "el día siguiente"],
  ["2026-08-31", "2027-02-28", false, "por_vencer", "31/08 vence el 28/02"],
  ["2026-08-31", "2027-03-01", false, "vencido", "31/08: el 01/03 ya venció"],
  ["2027-08-31", "2028-02-29", false, "por_vencer", "bisiesto: vence el 29/02"],
  ["2027-08-31", "2028-03-01", false, "vencido", "bisiesto: el 01/03 ya venció"],
  [null, "2026-12-02", false, "sin_formulario", "sin fecha ni marca"],
  [null, "2026-12-02", true, "sin_dato", "sin fecha con 'SI'"],
  ["2026-06-02", "2026-11-01", true, "vigente", "con fecha, la marca no cuentaCob"],
];
for (const [fecha, hoy, sinFecha, esperado, desc] of casos) {
  r = await usuario(U.kemp, ESTADO_COB, [fecha, hoy, sinFecha]);
  ok(r.rows[0]?.e === esperado, `cob_estado_cronicidad: ${desc} = ${esperado}` + (r.error ? ": " + r.error : ` (${r.rows[0]?.e})`));
}
r = await q("select provolatile from pg_proc where proname = 'cob_estado_cronicidad'");
ok(r.rows[0]?.provolatile === "i", "cob_estado_cronicidad es immutable (no lee el reloj)");
r = await usuario(U.kemp, "select public.cob_estado_cronicidad($1::date, $2::date) as e", [null, "2026-12-02"]);
ok(r.rows[0]?.e === "sin_formulario", "cob_estado_cronicidad también se llama con dos parámetros" + (r.error ? ": " + r.error : ""));
await sinSesion();

// =====================================================================
// Coberturas especiales: importador del padrón (02/12). cob_importar_padron
// es idempotente por DNI, no pisa lo cargado a mano y solo la usa quien tiene
// gestiona_coberturas. Todo inventado.
// =====================================================================
await hasta("coberturas_importar");
await sinSesion();
{
const IMP = "select public.cob_importar_padron($1::jsonb) as r";
const importar = (uid, lote) => usuario(uid, IMP, [JSON.stringify(lote)]);
const cuentaTabla = async (t) => (await q(`select count(*)::int n from public.${t}`)).rows[0].n;
const instantanea = async () => (await Promise.all(["cob_afiliados", "cob_afiliado_programas", "cob_formularios_cronicidad", "cob_medicacion_habitual", "cob_obras_sociales"].map(cuentaTabla))).join(",");
const item = (extra = {}) => ({
  dni: "41000001",
  cuil: null,
  apellido_nombre: "Importada Inventada, Ana",
  es_confidencial: false,
  codigo_confidencial: null,
  condicion: "titular",
  obra_social: "OSFOT Importada",
  plan: "ACCESMED",
  provincia: "Córdoba",
  localidad: "Río Cuarto",
  notas: "Obra social en el padrón: OSFOT ACCESMED (inventada)\nAuditoría OSFOT: patología: inventada",
  formularios: ["2026-03-01", "2026-09-01"],
  formulario_sin_fecha: false,
  programas: [
    { programa: "diabetes", diagnostico: "DBT 2 (inventado)", porcentaje: null },
    { programa: "cobertura_70_40", diagnostico: "HTA (inventada)", porcentaje: 70 },
  ],
  medicaciones: [
    { descripcion: "METFORMINA 850 importada", aplica_sur: false },
    { descripcion: "Insulina Importada", aplica_sur: true },
  ],
  ...extra,
});
const itemB = () => item({
  dni: "41000002", apellido_nombre: "Confidencial Inventada, Beatriz", es_confidencial: true, codigo_confidencial: "ZZQXK",
  obra_social: "osfot importada", plan: null, notas: null, formularios: [], formulario_sin_fecha: true,
  programas: [{ programa: "hiv", diagnostico: "HIV", porcentaje: null }], medicaciones: [],
});
const itemMalo = () => item({ dni: "123" });

// -- la función y sus permisos
ok((await q("select has_function_privilege('authenticated', 'public.cob_importar_padron(jsonb)', 'execute') p")).rows[0].p === true, "cob_importar_padron: la ejecuta quien tiene sesión");
ok((await q("select has_function_privilege('anon', 'public.cob_importar_padron(jsonb)', 'execute') p")).rows[0].p === false, "cob_importar_padron: sin sesión no se ejecuta");
ok((await q("select has_function_privilege('authenticated', 'private.cob_importar_afiliado(jsonb)', 'execute') p")).rows[0].p === false, "cob_importar_afiliado: nadie con sesión la llama directo");
r = await q(`select proname, prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where proname in ('cob_importar_padron', 'cob_importar_afiliado') and n.nspname in ('public', 'private')`);
ok(r.rows.length === 2 && r.rows.every((x) => x.prosecdef && /search_path=/.test(x.c) && x.c.includes('\\"\\"')), "las dos funciones del importador son security definer con search_path vacío");
r = await usuario(U.kop, "select private.cob_importar_afiliado('{}'::jsonb)");
ok(!!r.error, "ni la operadora llama a la función privada por la API");
r = await q("select column_default, is_nullable from information_schema.columns where table_name = 'cob_medicacion_habitual' and column_name = 'aplica_sur'");
ok(r.rows[0]?.column_default === "false" && r.rows[0]?.is_nullable === "NO", "aplica_sur: columna nueva, falso por defecto");

// -- sin permiso: nada
let antes = await instantanea();
for (const [uid, quien] of [[U.kadm, "un admin SIN el permiso"], [U.kemp, "un empleado"], [U.kinac, "un inactivo con el permiso"]]) {
  r = await importar(uid, [item()]);
  ok(err(r, "no_autorizado"), `${quien} no importa: no_autorizado`);
}
r = await como("anon", null, IMP, [JSON.stringify([item()])]);
ok(!!r.error, "sin sesión no se llama a cob_importar_padron");
ok((await instantanea()) === antes, "ningún intento sin permiso dejó filas");
r = await importar(U.kemp, "esto no es un lote");
ok(err(r, "no_autorizado"), "sin permiso ni se revisa el lote (no se averigua nada)");

// -- lote inválido: se rechaza entero
for (const [lote, codigo, desc] of [
  [{}, "lote_invalido", "un objeto"], [[], "lote_invalido", "un lote vacío"], ["texto", "lote_invalido", "un texto"], [7, "lote_invalido", "un número"],
  [Array.from({ length: 101 }, () => item()), "lote_muy_grande", "101 afiliados"],
]) {
  r = await importar(U.kop, lote);
  ok(err(r, codigo), `lote inválido (${desc}): ${codigo}`);
}
r = await usuario(U.kop, IMP, [null]);
ok(err(r, "lote_invalido"), "lote inválido (nulo): lote_invalido");
ok((await instantanea()) === antes, "un lote rechazado no deja nada");
r = await importar(U.kop, Array.from({ length: 100 }, (_, i) => item({ dni: String(42000000 + i), formularios: [], medicaciones: [], notas: null })));
ok(!r.error && r.rows[0].r.creados === 100 && r.rows[0].r.con_problemas === 0, "el tope es 100: un lote de 100 entra" + (r.error ? ": " + r.error : ""));
await q("delete from public.cob_afiliado_programas where afiliado_id in (select id from public.cob_afiliados where dni between '42000000' and '42000099')");
await q("delete from public.cob_afiliados where dni between '42000000' and '42000099'");

// -- importar de cero
antes = await instantanea();
r = await importar(U.kop, [item(), itemB(), itemMalo()]);
const res1 = r.rows[0]?.r;
ok(!r.error && res1.creados === 2 && res1.actualizados === 0 && res1.sin_cambios === 0 && res1.con_problemas === 1, "importar: 2 creados y 1 con problemas" + (r.error ? ": " + r.error : ""));
ok(JSON.stringify(res1.problemas) === '[{"codigo":"dni_invalido","indice":3}]', "importar: el problema dice la posición y el código, sin datos del afiliado");
ok(!JSON.stringify(res1).includes("Inventada") && !JSON.stringify(res1).includes("41000001"), "importar: la respuesta nunca lleva nombres ni DNI");
r = await q("select id, creado_por, condicion, plan, provincia, notas, formulario_sin_fecha, es_confidencial from public.cob_afiliados where dni = '41000001'");
const IA = r.rows[0];
ok(!!IA && IA.creado_por === U.kop && IA.condicion === "titular" && IA.plan === "ACCESMED" && IA.formulario_sin_fecha === false, "importar: el afiliado queda con sus datos y quién lo cargó");
ok(IA.notas.split("\n").length === 2, "importar: las dos líneas de notas");
r = await q("select programa, porcentaje from public.cob_afiliado_programas where afiliado_id = $1 order by programa", [IA.id]);
ok(r.rows.map((x) => x.programa).join() === "cobertura_70_40,diabetes" && r.rows[0].porcentaje === 70, "importar: los programas (con el porcentaje del 70/40)");
r = await q("select fecha::text f from public.cob_formularios_cronicidad where afiliado_id = $1 order by fecha", [IA.id]);
ok(r.rows.map((x) => x.f).join() === "2026-03-01,2026-09-01", "importar: un formulario por fecha");
r = await q("select fecha::text f from public.cob_formulario_vigente where afiliado_id = $1", [IA.id]);
ok(r.rows[0]?.f === "2026-09-01", "importar: el vigente es el de la fecha más alta");
r = await q("select descripcion, aplica_sur from public.cob_medicacion_habitual where afiliado_id = $1 order by descripcion", [IA.id]);
ok(r.rows.length === 2 && r.rows.find((x) => x.descripcion === "Insulina Importada")?.aplica_sur === true && r.rows.find((x) => x.descripcion.startsWith("METFORMINA"))?.aplica_sur === false,
  "importar: la medicación con su marca SUR");
r = await q("select a.es_confidencial, a.codigo_confidencial, a.formulario_sin_fecha, a.activo, o.nombre os from public.cob_afiliados a left join public.cob_obras_sociales o on o.id = a.obra_social_id where a.dni = '41000002'");
ok(r.rows[0]?.es_confidencial === true && r.rows[0].codigo_confidencial === "ZZQXK" && r.rows[0].formulario_sin_fecha === true && r.rows[0].activo === true, "importar: el confidencial con su código y el 'SI' sin fecha");
ok(r.rows[0]?.os === "OSFOT Importada", "importar: la obra social se busca sin importar mayúsculas y se crea una sola vez");
ok((await q("select count(*)::int n from public.cob_afiliados where dni = '123'")).rows[0].n === 0, "importar: el afiliado inválido no deja nada");
const despues1 = await instantanea();

// -- importar de nuevo: no duplica nada
r = await importar(U.kop, [item(), itemB(), itemMalo()]);
const res2 = r.rows[0]?.r;
ok(res2?.creados === 0 && res2.actualizados === 0 && res2.sin_cambios === 2 && res2.con_problemas === 1, "reimportar: 0 creados, 0 actualizados, 2 sin cambios" + (r.error ? ": " + r.error : ""));
ok((await instantanea()) === despues1, "reimportar: no cambia ninguna cuenta (afiliados, programas, formularios, medicación, obras sociales)");
r = await q("select notas from public.cob_afiliados where dni = '41000001'");
ok(r.rows[0].notas === IA.notas, "reimportar: las notas no se repiten");
r = await q("select count(*)::int n from public.cob_afiliados where actualizado_en > creado_en and dni in ('41000001', '41000002')");
ok(r.rows[0].n === 0, "reimportar: ni siquiera se vuelve a escribir el afiliado");

// -- importar sobre un afiliado que ya existe: suma, no pisa
r = await q("select id, apellido_nombre, condicion, provincia, localidad, obra_social_id from public.cob_afiliados where id = $1", [AF1]);
const antesAF1 = r.rows[0];
const progAntes = (await q("select count(*)::int n from public.cob_afiliado_programas where afiliado_id = $1", [AF1])).rows[0].n;
const itemExistente = () => item({
  dni: "30111222", apellido_nombre: "Otro Nombre Del Excel", condicion: "adherente", provincia: "Otra Provincia", localidad: "Otra Localidad",
  obra_social: "OSFOT Importada", plan: "RG", notas: "Nota importada sobre existente", formularios: ["2026-01-15"],
  programas: [{ programa: "oncologia", diagnostico: "CA (inventado)", porcentaje: null }, { programa: "diabetes", diagnostico: "OTRO DIAG", porcentaje: null }],
  medicaciones: [{ descripcion: "Droga Existente Importada", aplica_sur: false }],
});
r = await importar(U.kop, [itemExistente()]);
ok(!r.error && r.rows[0].r.actualizados === 1 && r.rows[0].r.creados === 0 && r.rows[0].r.con_problemas === 0, "existente: se cuenta como actualizado" + (r.error ? ": " + r.error : ""));
r = await q("select apellido_nombre, condicion, provincia, localidad, obra_social_id, notas from public.cob_afiliados where id = $1", [AF1]);
ok(r.rows[0].apellido_nombre === antesAF1.apellido_nombre && r.rows[0].condicion === antesAF1.condicion && r.rows[0].provincia === antesAF1.provincia && r.rows[0].localidad === antesAF1.localidad,
  "existente: no pisa el nombre, la condición, la provincia ni la localidad que ya tenía");
ok(r.rows[0].obra_social_id === antesAF1.obra_social_id || antesAF1.obra_social_id === null, "existente: la obra social que ya tenía no cambia");
ok((r.rows[0].notas ?? "").includes("Nota importada sobre existente"), "existente: suma sus notas");
r = await q("select programa, diagnostico from public.cob_afiliado_programas where afiliado_id = $1 order by programa", [AF1]);
ok(r.rows.length === progAntes + 1 && r.rows.find((x) => x.programa === "oncologia")?.diagnostico === "CA (inventado)" && r.rows.find((x) => x.programa === "diabetes")?.diagnostico === "DBT 2 (inventado)",
  "existente: suma el programa nuevo y no cambia el diagnóstico del que ya tenía");
ok((await q("select count(*)::int n from public.cob_formularios_cronicidad where afiliado_id = $1 and fecha = '2026-01-15'", [AF1])).rows[0].n === 1, "existente: carga el formulario nuevo");
const despues2 = await instantanea();
r = await importar(U.kop, [itemExistente()]);
ok(r.rows[0]?.r.sin_cambios === 1 && r.rows[0].r.actualizados === 0 && (await instantanea()) === despues2, "existente: reimportar tampoco duplica");
ok((await q("select count(*)::int n from public.cob_formularios_cronicidad where afiliado_id = $1 and fecha = '2026-01-15'", [AF1])).rows[0].n === 1, "existente: ni el formulario de la misma fecha");
r = await q("select count(*)::int n from public.cob_medicacion_habitual where afiliado_id = $1 and descripcion = 'Droga Existente Importada'", [AF1]);
ok(r.rows[0].n === 1, "existente: ni la línea de medicación");

// -- medicación: una línea por descripción (sin tildes ni mayúsculas); SUR se prende
r = await importar(U.kop, [item({ dni: "41000003", formularios: [], notas: null, medicaciones: [{ descripcion: "Amoxicilina Ácida", aplica_sur: false }] })]);
r = await importar(U.kop, [item({ dni: "41000003", formularios: [], notas: null, medicaciones: [{ descripcion: "amoxicilina acida", aplica_sur: true }, { descripcion: "AMOXICILINA  ÁCIDA", aplica_sur: false }] })]);
ok(r.rows[0]?.r.actualizados === 1, "medicación: prender la marca SUR cuenta como actualizado");
r = await q("select m.descripcion, m.aplica_sur from public.cob_medicacion_habitual m join public.cob_afiliados a on a.id = m.afiliado_id where a.dni = '41000003'");
ok(r.rows.length === 1 && r.rows[0].descripcion === "Amoxicilina Ácida" && r.rows[0].aplica_sur === true, "medicación: misma descripción con otra grafía es una línea, y queda marcada SUR");
const MEDSUR = (await q("select m.id from public.cob_medicacion_habitual m join public.cob_afiliados a on a.id = m.afiliado_id where a.dni = '41000003'")).rows[0].id;
const AF3 = (await q("select id from public.cob_afiliados where dni = '41000003'")).rows[0].id;
r = await usuario(U.kop, COB.medicacion, [MEDSUR, AF3, null, "Amoxicilina editada a mano", null, false]);
ok(!r.error && (await q("select aplica_sur from public.cob_medicacion_habitual where id = $1", [MEDSUR])).rows[0].aplica_sur === true, "medicación: editarla a mano no le saca la marca SUR");

// -- un confidencial del Excel hace confidencial al afiliado que ya estaba cargado
r = await importar(U.kop, [item({ dni: "41000004", formularios: [], notas: null, medicaciones: [] })]);
r = await importar(U.kop, [item({ dni: "41000004", es_confidencial: true, codigo_confidencial: "QWERT", formularios: [], notas: null, medicaciones: [], programas: [{ programa: "hiv", diagnostico: null, porcentaje: null }] })]);
r = await q("select es_confidencial, codigo_confidencial from public.cob_afiliados where dni = '41000004'");
ok(r.rows[0]?.es_confidencial === true && r.rows[0].codigo_confidencial === "QWERT", "un afiliado que el Excel marca confidencial pasa a confidencial");
await importar(U.kop, [item({ dni: "41000004", formularios: [], notas: null, medicaciones: [] })]);
r = await q("select es_confidencial from public.cob_afiliados where dni = '41000004'");
ok(r.rows[0]?.es_confidencial === true, "y uno confidencial no deja de serlo por importar sin marca");

// -- validación por afiliado: el mismo criterio que cob_guardar_afiliado
antes = await instantanea();
const malos = [
  [item({ dni: "41000010", condicion: "otra" }), "condicion_invalida"],
  [item({ dni: "41000011", es_confidencial: true, codigo_confidencial: null }), "codigo_invalido"],
  [item({ dni: "41000012", cuil: "20301112220" }), "cuil_no_coincide"],
  [item({ dni: "41000013", programas: [{ programa: "diabetes", diagnostico: null, porcentaje: null }, { programa: "diabetes", diagnostico: null, porcentaje: null }] }), "programa_repetido"],
  [item({ dni: "41000014", programas: [{ programa: "inventado", diagnostico: null, porcentaje: null }] }), "programa_invalido"],
  [item({ dni: "41000015", programas: [{ programa: "diabetes", diagnostico: null, porcentaje: 70 }] }), "porcentaje_invalido"],
  [item({ dni: "41000016", formularios: ["2026-13-45"] }), "fecha_invalida"],
  [item({ dni: "41000017", formularios: ["26/08/2026"] }), "fecha_invalida"],
  [item({ dni: "41000018", formularios: ["1999-12-31"] }), "fecha_invalida"],
  [item({ dni: "41000019", formularios: ["2999-01-01"] }), "fecha_futura"],
  [item({ dni: "41000020", medicaciones: [{ descripcion: "x", aplica_sur: false }] }), "descripcion_invalida"],
  [item({ dni: "41000021", medicaciones: [{ descripcion: "x".repeat(201), aplica_sur: false }] }), "descripcion_invalida"],
  [item({ dni: "41000022", medicaciones: [{ descripcion: "Droga", aplica_sur: "si" }] }), "datos_invalidos"],
  [item({ dni: "41000023", medicaciones: [{ descripcion: "Droga", nombre: "extra" }] }), "datos_invalidos"],
  [{ ...item({ dni: "41000024" }), clave_inventada: 1 }, "datos_invalidos"],
  [item({ dni: "41000025", apellido_nombre: "A" }), "nombre_afiliado_invalido"],
  [item({ dni: "41000026", apellido_nombre: null }), "nombre_afiliado_invalido"],
  [item({ dni: "41000027", obra_social: "x" }), "obra_social_no_encontrada"],
  [item({ dni: "41000028", plan: "p".repeat(61) }), "plan_invalido"],
  [item({ dni: "0123456" }), "dni_invalido"],
  [item({ dni: 41000029 }), "datos_invalidos"],
  [item({ dni: "41000030", formularios: "2026-01-01" }), "datos_invalidos"],
  [item({ dni: "41000031", programas: null }), "datos_invalidos"],
  [7, "datos_invalidos"],
  [null, "datos_invalidos"],
];
r = await importar(U.kop, malos.map(([x]) => x));
ok(!r.error && r.rows[0].r.con_problemas === malos.length && r.rows[0].r.creados === 0, "validación: ninguno de los afiliados inválidos se carga" + (r.error ? ": " + r.error : ""));
const codigosPorIndice = Object.fromEntries((r.rows[0]?.r.problemas ?? []).map((p) => [p.indice, p.codigo]));
for (const [i, [, codigo]] of malos.entries()) ok(codigosPorIndice[i + 1] === codigo, `validación: afiliado inválido #${i + 1} da ${codigo} (dio ${codigosPorIndice[i + 1]})`);
ok((await instantanea()) === antes, "validación: los inválidos no dejan filas (ni a medias)");
r = await importar(U.kop, [itemMalo(), item({ dni: "41000040", formularios: [], notas: null, medicaciones: [] }), { x: 1 }]);
ok(r.rows[0]?.r.creados === 1 && r.rows[0].r.con_problemas === 2, "un afiliado inválido no frena a los que están bien");

// -- notas: lo que no entra en 1000 caracteres se informa
const linea = (c) => c.repeat(400);
r = await importar(U.kop, [item({ dni: "41000050", formularios: [], medicaciones: [], notas: [linea("a"), linea("b"), linea("c")].join("\n") })]);
ok(r.rows[0]?.r.creados === 1 && r.rows[0].r.notas_omitidas === 1, "notas: la línea que no entra se informa y el afiliado igual se carga");
ok((await q("select char_length(notas)::int n from public.cob_afiliados where dni = '41000050'")).rows[0].n <= 1000, "notas: nunca pasan de 1000 caracteres");

// -- notas: se compara la línea completa, no un pedazo
await importar(U.kop, [item({ dni: "41000060", formularios: [], medicaciones: [], notas: "Alergia a la penicilina inventada" })]);
r = await importar(U.kop, [item({ dni: "41000060", formularios: [], medicaciones: [], notas: "penicilina" })]);
ok(r.rows[0]?.r.actualizados === 1, "notas: una línea que es solo un pedazo de otra se agrega igual");
ok((await q("select notas from public.cob_afiliados where dni = '41000060'")).rows[0].notas === "Alergia a la penicilina inventada\npenicilina", "notas: quedan las dos líneas");
r = await importar(U.kop, [item({ dni: "41000060", formularios: [], medicaciones: [], notas: "penicilina\nAlergia a la penicilina inventada" })]);
ok(r.rows[0]?.r.sin_cambios === 1, "notas: las líneas completas que ya están no se repiten");

// -- la operadora no se salta el padrón: lo importado se ve solo con el permiso
let nadaVisible = true;
for (const uid of [U.kadm, U.kemp, U.kinac]) nadaVisible = nadaVisible && (await cuentaCob(uid, "cob_afiliados")) === 0 && (await cuentaCob(uid, "cob_medicacion_habitual")) === 0;
ok(nadaVisible, "lo importado lo ve solo quien tiene el permiso (admin sin permiso, empleado e inactivo no ven nada)");
await sinSesion();


}

// =====================================================================
// Coberturas especiales: aviso push diario (02/12). Solo service_role
// ejecuta cob_avisos_*; nadie con sesión ni anon lee cob_avisos_enviados
// ni ejecuta las RPC. Todo inventado.
// =====================================================================
await hasta("coberturas_aviso_diario");
await sinSesion();
{
  const sr = (sql, params = []) => como("service_role", null, sql, params);

  // -- tabla cob_avisos_enviados: RLS activo y sin acceso para anon ni authenticated
  r = await q("select relrowsecurity from pg_class where relname = 'cob_avisos_enviados' and relnamespace = 'public'::regnamespace");
  ok(r.rows[0]?.relrowsecurity === true, "cob_avisos_enviados tiene RLS activo");
  r = await q("select has_table_privilege('anon', 'public.cob_avisos_enviados', 'select') as1, has_table_privilege('anon', 'public.cob_avisos_enviados', 'insert') ai1, has_table_privilege('authenticated', 'public.cob_avisos_enviados', 'select') us1, has_table_privilege('authenticated', 'public.cob_avisos_enviados', 'insert') ui1, has_table_privilege('authenticated', 'public.cob_avisos_enviados', 'update') uu1, has_table_privilege('authenticated', 'public.cob_avisos_enviados', 'delete') ud1");
  ok(!r.rows[0]?.as1 && !r.rows[0]?.ai1 && !r.rows[0]?.us1 && !r.rows[0]?.ui1 && !r.rows[0]?.uu1 && !r.rows[0]?.ud1,
    "ni anon ni authenticated tienen privilegios sobre cob_avisos_enviados");

  for (const [uid, quien] of [[null, "anon"], [U.kemp, "empleado"], [U.kadm, "admin sin permiso"], [U.kinac, "inactivo con permiso"], [U.kop, "operadora"], [U.kadm2, "admin con permiso"]]) {
    const sel = uid === null
      ? await como("anon", null, "select fecha from public.cob_avisos_enviados")
      : await usuario(uid, "select fecha from public.cob_avisos_enviados");
    const ins = uid === null
      ? await como("anon", null, "insert into public.cob_avisos_enviados (fecha, cantidad) values ('2026-12-01', 1)")
      : await usuario(uid, "insert into public.cob_avisos_enviados (fecha, cantidad) values ('2026-12-01', 1)");
    ok(!!sel.error && !!ins.error, `${quien} no lee ni inserta en cob_avisos_enviados`);
  }

  // -- las 4 RPC: solo service_role, security definer y search_path vacío
  const FIRMAS_AVISO = [
    "public.cob_avisos_contar(date)",
    "public.cob_avisos_suscripciones()",
    "public.cob_avisos_reservar_dia(date, integer)",
    "public.cob_avisos_borrar_suscripcion(text)",
  ];
  for (const f of FIRMAS_AVISO) {
    r = await q(`select has_function_privilege('public', '${f}', 'execute') pub, has_function_privilege('anon', '${f}', 'execute') an, has_function_privilege('authenticated', '${f}', 'execute') au, has_function_privilege('service_role', '${f}', 'execute') sr`);
    ok(!r.rows[0]?.pub && !r.rows[0]?.an && !r.rows[0]?.au && r.rows[0]?.sr === true,
      `${f.split("(")[0]}: solo service_role tiene execute`);
  }
  r = await q(`select proname, prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and proname like 'cob\\_avisos\\_%'`);
  ok(r.rows.length === 4 && r.rows.every((x) => x.prosecdef && /search_path=/.test(x.c) && x.c.includes('\\"\\"')),
    "las 4 RPC cob_avisos_* son security definer con search_path vacío");

  const llamadasAviso = [
    ["select public.cob_avisos_contar('2026-12-02'::date) as n", []],
    ["select endpoint from public.cob_avisos_suscripciones()", []],
    ["select public.cob_avisos_reservar_dia('2026-12-02'::date, 1) as ok", []],
    ["select public.cob_avisos_borrar_suscripcion('https://push.inventado.test/x')", []],
  ];
  for (const [uid, quien] of [[null, "anon"], [U.kemp, "empleado"], [U.kadm, "admin sin permiso"], [U.kinac, "inactivo con permiso"], [U.kop, "operadora"], [U.kadm2, "admin con permiso"]]) {
    let todasFallan = true;
    for (const [sql, params] of llamadasAviso) {
      const res = uid === null ? await como("anon", null, sql, params) : await usuario(uid, sql, params);
      todasFallan = todasFallan && !!res.error;
    }
    ok(todasFallan, `${quien} no puede ejecutar ninguna RPC cob_avisos_*`);
  }

  // -- cob_avisos_contar como service_role
  r = await sr("select public.cob_avisos_contar(null::date) as n");
  ok(!r.error && r.rows[0]?.n === 0, "cob_avisos_contar(null) devuelve 0" + (r.error ? ": " + r.error : ""));

  const antesContar = (await sr("select public.cob_avisos_contar('2026-12-02'::date) as n")).rows[0]?.n;
  const altaCob = async (dni, extra = {}) => idCob(await usuario(U.kop, COB.afiliado, [null, afiliado({ dni, cuil: null, ...extra })]));
  const afVenc = await altaCob("42000001");
  const afPorV = await altaCob("42000002");
  const afVig = await altaCob("42000003");
  await altaCob("42000004", { formulario_sin_fecha: true }); // sin_dato
  await altaCob("42000005", { formulario_sin_fecha: false }); // sin_formulario
  const afInac = await altaCob("42000006", { activo: false });
  await usuario(U.kop, COB.formulario, [afVenc, "2026-06-01"]); // vencido al 2026-12-02
  await usuario(U.kop, COB.formulario, [afPorV, "2026-06-02"]); // por_vencer el 2026-12-02
  await usuario(U.kop, COB.formulario, [afVig, "2026-09-01"]); // vigente al 2026-12-02
  await usuario(U.kop, COB.formulario, [afInac, "2026-06-01"]); // inactivo vencido
  await sinSesion();

  const despuesContar = (await sr("select public.cob_avisos_contar('2026-12-02'::date) as n")).rows[0]?.n;
  const esperadoSuper = (await q(`select count(*)::int n from public.cob_afiliados a left join public.cob_formulario_vigente v on v.afiliado_id = a.id
    where a.activo and public.cob_estado_cronicidad(v.fecha, '2026-12-02'::date, a.formulario_sin_fecha) in ('vencido', 'por_vencer')`)).rows[0].n;
  ok(despuesContar - antesContar === 2 && despuesContar === esperadoSuper,
    `cob_avisos_contar cuenta solo activos vencidos y por vencer (+2, total ${despuesContar})`);

  // -- cob_avisos_suscripciones como service_role
  const sub = (uid, tag) => [uid, `https://push.inventado.test/sub/${tag}`, `P256DH_INVENTADA_${tag}_0123456789`, `AUTH_INV_${tag}`];
  for (const row of [sub(U.kop, "kop"), sub(U.kadm2, "kadm2"), sub(U.kadm, "kadm"), sub(U.kemp, "kemp"), sub(U.kinac, "kinac")]) {
    await db.query("insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)", row);
  }
  r = await sr("select endpoint, p256dh, auth from public.cob_avisos_suscripciones() order by endpoint");
  const endpoints = r.rows.map((x) => x.endpoint).join(",");
  ok(!r.error && r.rows.length === 2
    && endpoints === "https://push.inventado.test/sub/kadm2,https://push.inventado.test/sub/kop"
    && r.rows.every((x) => x.p256dh.startsWith("P256DH_INVENTADA_") && x.auth.startsWith("AUTH_INV_")),
    "cob_avisos_suscripciones devuelve solo suscripciones de perfiles activos con gestiona_coberturas");

  // -- cob_avisos_reservar_dia como service_role
  ok(err(await sr("select public.cob_avisos_reservar_dia(null::date, 5)"), "datos_invalidos"), "reservar_dia rechaza fecha nula");
  ok(err(await sr("select public.cob_avisos_reservar_dia('2026-12-02'::date, null::integer)"), "datos_invalidos"), "reservar_dia rechaza cantidad nula");
  ok(err(await sr("select public.cob_avisos_reservar_dia('2026-12-02'::date, -1)"), "datos_invalidos"), "reservar_dia rechaza cantidad negativa");
  r = await sr("select public.cob_avisos_reservar_dia('2026-12-02'::date, 5) ok");
  ok(!r.error && r.rows[0]?.ok === true, "reservar_dia devuelve true la primera vez del día");
  r = await sr("select public.cob_avisos_reservar_dia('2026-12-02'::date, 9) ok");
  ok(!r.error && r.rows[0]?.ok === false, "reservar_dia devuelve false en el segundo intento del mismo día");
  r = await q("select cantidad from public.cob_avisos_enviados where fecha = '2026-12-02'::date");
  ok(r.rows.length === 1 && r.rows[0].cantidad === 5, "el segundo intento no duplica ni pisa la cantidad del día");
  r = await sr("select public.cob_avisos_reservar_dia('2026-12-03'::date, 0) ok");
  ok(!r.error && r.rows[0]?.ok === true, "reservar_dia permite otro día distinto");

  // -- cob_avisos_borrar_suscripcion como service_role
  r = await sr("select public.cob_avisos_borrar_suscripcion(null::text)");
  ok(!r.error, "borrar_suscripcion ignora null sin error");
  r = await sr("select public.cob_avisos_borrar_suscripcion('')");
  ok(!r.error, "borrar_suscripcion ignora vacío sin error");
  r = await sr("select public.cob_avisos_borrar_suscripcion('https://push.inventado.test/sub/kop')");
  ok(!r.error, "borrar_suscripcion borra el endpoint indicado" + (r.error ? ": " + r.error : ""));
  r = await sr("select endpoint from public.cob_avisos_suscripciones()");
  ok(r.rows.length === 1 && r.rows[0].endpoint === "https://push.inventado.test/sub/kadm2",
    "solo se borró la suscripción vencida; la otra sigue");
  await sinSesion();
}

// =====================================================================
// Coberturas especiales, etapa 2 (02/12): pedidos, cotizaciones,
// compulsa, estados, dispensa, seguimiento SUR y eventos append-only.
// Solo quien tiene gestiona_coberturas lee/escribe (vía RPC cob_*).
// =====================================================================
await hasta("coberturas_pedidos");
await sinSesion();
{
  const TABLAS_PED = ["cob_pedidos", "cob_pedido_items", "cob_cotizaciones", "cob_pedido_eventos"];
  const FIRMAS_PED = [
    "public.cob_crear_pedido(jsonb)",
    "public.cob_guardar_cotizacion(bigint, jsonb)",
    "public.cob_adjudicar(bigint, jsonb)",
    "public.cob_cambiar_estado(bigint, text, text, date)",
    "public.cob_registrar_dispensa(bigint, date, text, text)",
    "public.cob_actualizar_seguimiento(bigint, jsonb)",
  ];
  const PRIVADAS_PED = [
    "private.cob_anotar_evento_pedido(bigint, text, text, text, text)",
    "private.cob_id_opcional(jsonb, text, text)",
    "private.cob_validar_fecha_directa(date, date)",
    "private.cob_fecha_pedido(jsonb, text, date)",
    "private.cob_aplicar_montos_sur(bigint, jsonb)",
    "private.cob_pedido_no_se_borra()",
    "private.cob_pedido_evento_inmutable()",
  ];

  // -- permisos de funciones y metadatos de seguridad
  for (const f of FIRMAS_PED) {
    r = await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') b`);
    ok(r.rows[0]?.a === false && r.rows[0]?.b === true, `${f.split("(")[0]}: sin acceso anónimo, sí con sesión`);
  }
  for (const f of PRIVADAS_PED) {
    r = await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') b`);
    ok(r.rows[0]?.a === false && r.rows[0]?.b === false, `${f.split("(")[0]}: privada, nadie con sesión ni anon la ejecuta`);
  }
  r = await q(`select proname, prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and proname in ('cob_crear_pedido','cob_guardar_cotizacion','cob_adjudicar','cob_cambiar_estado','cob_registrar_dispensa','cob_actualizar_seguimiento')`);
  ok(r.rows.length === 6 && r.rows.every((x) => x.prosecdef && /search_path=/.test(x.c) && x.c.includes('\\"\\"')),
    "las 6 RPC de pedidos son security definer con search_path vacío");

  // -- fechas relativas al reloj de Argentina de la prueba
  const HOY_PED = (await q("select private.hoy_ar()::text d")).rows[0].d;
  const MANANA_PED = (await q("select (private.hoy_ar() + 1)::text d")).rows[0].d;
  const VENCIDA_PED = (await q("select (private.hoy_ar() - 250)::text d")).rows[0].d;

  // -- preparar afiliado y droguerías inventadas
  const AFP1 = idCob(await usuario(U.kop, COB.afiliado, [null, afiliado({
    dni: "43000001", cuil: null, circuito: "richardet", lugar_retiro: "Sede Inventada",
  })]));
  await usuario(U.kop, COB.formulario, [AFP1, VENCIDA_PED]);
  const DG2 = idCob(await usuario(U.kop, COB.drogueria, [null, "Droguería Dos Inventada", true]));
  const DG3 = idCob(await usuario(U.kop, COB.drogueria, [null, "Droguería Tres Inventada", true]));
  const DG4 = idCob(await usuario(U.kop, COB.drogueria, [null, "Droguería Cuatro Inventada", true]));
  const DG5 = idCob(await usuario(U.kop, COB.drogueria, [null, "Droguería Cinco Inventada", true]));
  const DG1_ID = (await q("select id from public.cob_droguerias where nombre like 'Droguería Inventada%' order by id limit 1")).rows[0].id;
  const DR1_SUR = (await q("select id from public.cob_drogas where recupero_sur = 'si' order by id limit 1")).rows[0].id;

  const PED = {
    crear: "select public.cob_crear_pedido($1::jsonb) as r",
    cotizar: "select public.cob_guardar_cotizacion($1::bigint, $2::jsonb) as id",
    adjudicar: "select public.cob_adjudicar($1::bigint, $2::jsonb) as id",
    estado: "select public.cob_cambiar_estado($1::bigint, $2::text, $3::text, $4::date) as id",
    dispensa: "select public.cob_registrar_dispensa($1::bigint, $2::date, $3::text, $4::text) as id",
    seguimiento: "select public.cob_actualizar_seguimiento($1::bigint, $2::jsonb) as id",
  };

  // -- cob_crear_pedido: herencia, sur_estado automático, validaciones y alerta de cronicidad
  ok(err(await usuario(U.kop, PED.crear, [{ afiliado_id: AFP1, items: [] }]), "items_requeridos"), "crear_pedido exige al menos un ítem");
  ok(err(await usuario(U.kop, PED.crear, [{ afiliado_id: AFP1, fecha_recepcion: MANANA_PED, items: [{ descripcion: "Droga A", cantidad: 1 }] }]), "fecha_futura"), "crear_pedido rechaza fecha futura");
  ok(err(await usuario(U.kop, PED.crear, [{ afiliado_id: AFP1, extra: 1, items: [{ descripcion: "Droga A", cantidad: 1 }] }]), "datos_invalidos"), "crear_pedido rechaza claves desconocidas");
  ok(err(await usuario(U.kop, PED.crear, [{ afiliado_id: 999999, items: [{ descripcion: "Droga A", cantidad: 1 }] }]), "afiliado_no_encontrado"), "crear_pedido rechaza afiliado inexistente");

  r = await usuario(U.kop, PED.crear, [{
    afiliado_id: AFP1,
    situacion_sss: "SI - TIT - RG",
    exige_marca: true,
    precio_guia: 120000,
    items: [
      { droga_id: DR1_SUR, descripcion: "Droga SUR Inventada", cantidad: 2, laboratorio: "Lab Uno" },
      { descripcion: "Insumo Sin SUR Inventado", cantidad: 1, aplica_sur: false },
    ],
  }]);
  const resCrear1 = r.rows[0]?.r;
  const P1 = resCrear1?.id;
  ok(!r.error && P1 > 0 && resCrear1.numero > 0 && resCrear1.alerta_cronicidad_vencida === true && resCrear1.alerta_dispensa_reciente === false,
    "crear_pedido crea pedido, devuelve número y alerta cronicidad vencida" + (r.error ? ": " + r.error : ""));
  r = await q("select circuito, lugar_entrega, estado, sur_estado from public.cob_pedidos where id = $1", [P1]);
  ok(r.rows[0]?.circuito === "richardet" && r.rows[0]?.lugar_entrega === "Sede Inventada" && r.rows[0]?.estado === "recibida" && r.rows[0]?.sur_estado === "pendiente",
    "crear_pedido hereda circuito y lugar_retiro del afiliado y fija sur_estado=pendiente");
  const P1_ITEMS = (await q("select id, aplica_sur from public.cob_pedido_items where pedido_id = $1 order by id", [P1])).rows;
  const P1_ITEM_SUR = P1_ITEMS.find((x) => x.aplica_sur).id;
  const P1_ITEM_NO_SUR = P1_ITEMS.find((x) => !x.aplica_sur).id;

  // -- segundo pedido sin SUR para probar sin_items_sur y otra transición
  r = await usuario(U.kop, PED.crear, [{
    afiliado_id: AFP1,
    exige_marca: false,
    items: [{ descripcion: "Medicamento Común Inventado", cantidad: 3, aplica_sur: false }],
  }]);
  const P2 = r.rows[0]?.r?.id;
  const P2_ITEM = (await q("select id from public.cob_pedido_items where pedido_id = $1", [P2])).rows[0].id;
  ok((await q("select sur_estado from public.cob_pedidos where id = $1", [P2])).rows[0].sur_estado === "no_aplica",
    "pedido sin ítems SUR nace con sur_estado = no_aplica");

  // -- cob_guardar_cotizacion: 4+ droguerías, upsert, avance automático y validaciones
  ok(err(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG1_ID, estado: "no_cotiza", importe: 100 }]), "importe_invalido"),
    "no_cotiza rechaza importe");
  ok(err(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG1_ID, estado: "no_cotiza", desglose: [{ item_id: P1_ITEM_SUR, importe: 10 }] }]), "desglose_invalido"),
    "no_cotiza rechaza desglose");
  ok(err(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG1_ID, estado: "completa" }]), "importe_invalido"),
    "completa exige importe");
  ok(err(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG1_ID, estado: "completa", importe: 1000, desglose: [{ item_id: P2_ITEM, importe: 1000 }] }]), "desglose_invalido"),
    "desglose rechaza ítem de otro pedido");
  ok(err(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG1_ID, estado: "completa", importe: 1000, desglose: [{ item_id: P1_ITEM_SUR, importe: 500 }, { item_id: P1_ITEM_SUR, importe: 500 }] }]), "desglose_invalido"),
    "desglose rechaza ítem repetido");

  const COT_PARCIAL = idCob(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG1_ID, estado: "parcial", tipo_oferta: "marca", importe: 50000 }]));
  ok((await q("select estado, fecha_pedido_droguerias from public.cob_pedidos where id = $1", [P1])).rows[0]?.estado === "en_cotizacion",
    "la primera cotización avanza recibida -> en_cotizacion");
  const COT_ALT = idCob(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG2, estado: "completa", tipo_oferta: "alternativo", importe: 70000 }]));
  const COT_MARCA_BARATA = idCob(await usuario(U.kop, PED.cotizar, [P1, {
    drogueria_id: DG3, estado: "completa", tipo_oferta: "marca", importe: 90000,
    desglose: [{ item_id: P1_ITEM_SUR, importe: 65000 }, { item_id: P1_ITEM_NO_SUR, importe: 25000 }],
    plazo_entrega: "48 hs", plazo_pago: "30 días",
  }]));
  const COT_MARCA_CARA = idCob(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG4, estado: "completa", tipo_oferta: "marca", importe: 110000 }]));
  const COT_MARCA_CARA_2 = idCob(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG4, estado: "completa", tipo_oferta: "marca", importe: 105000 }]));
  const COT_NO = idCob(await usuario(U.kop, PED.cotizar, [P1, { drogueria_id: DG5, estado: "no_cotiza" }]));
  ok(COT_MARCA_CARA === COT_MARCA_CARA_2 && (await q("select count(*)::int n from public.cob_cotizaciones where pedido_id = $1", [P1])).rows[0].n === 5,
    "5 cotizaciones de 5 droguerías sin tope de 3 y upsert actualiza la existente");

  // -- cob_adjudicar: compulsa, exige_marca, motivo obligatorio y precarga SUR
  ok(err(await usuario(U.kop, PED.adjudicar, [P1, { cotizacion_id: COT_NO }]), "cotizacion_no_adjudicable"),
    "no se puede adjudicar una cotización no_cotiza");
  ok(err(await usuario(U.kop, PED.adjudicar, [P1, { cotizacion_id: COT_ALT }]), "alternativo_no_permitido"),
    "con exige_marca, rechaza oferta alternativa aunque sea más barata");
  ok(err(await usuario(U.kop, PED.adjudicar, [P1, { cotizacion_id: COT_MARCA_CARA }]), "motivo_requerido"),
    "elegir marca más cara sin motivo exige motivo_eleccion");
  ok(err(await usuario(U.kop, PED.adjudicar, [P1, { cotizacion_id: COT_PARCIAL }]), "motivo_requerido"),
    "elegir cotización parcial exige motivo_eleccion");

  r = await usuario(U.kop, PED.adjudicar, [P1, { cotizacion_id: COT_MARCA_BARATA, autorizado_por_texto: "Auditoría Médica" }]);
  ok(!r.error && (await q("select estado, drogueria_adjudicada_id, monto_adjudicado::text m from public.cob_pedidos where id = $1", [P1])).rows[0]?.estado === "adjudicado",
    "adjudicar la mejor oferta completa no exige motivo" + (r.error ? ": " + r.error : ""));
  r = await q("select id, monto_sur::text m from public.cob_pedido_items where pedido_id = $1 order by id", [P1]);
  ok(r.rows.find((x) => x.id === P1_ITEM_SUR)?.m === "65000.00" && r.rows.find((x) => x.id === P1_ITEM_NO_SUR)?.m === null,
    "adjudicar precarga monto_sur desde desglose solo en ítems aplica_sur");
  ok(err(await usuario(U.kop, PED.seguimiento, [P1, { montos_sur: [{ item_id: P1_ITEM_NO_SUR, monto_sur: 1000 }] }]), "monto_sur_invalido"),
    "no se puede cargar monto_sur a un ítem sin aplica_sur");

  // -- cob_cambiar_estado y cob_registrar_dispensa
  ok(err(await usuario(U.kop, PED.estado, [P2, "adjudicado", null, null]), "transicion_invalida"), "P2 en recibida no salta directo a adjudicado");
  ok(err(await usuario(U.kop, PED.estado, [P2, "dispensado", null, null]), "transicion_invalida"), "P2 no salta directo a dispensado");
  ok(err(await usuario(U.kop, PED.estado, [P2, "anulado", "no", null]), "motivo_requerido"), "anular exige motivo >= 3 caracteres");
  ok(!err(await usuario(U.kop, PED.estado, [P2, "en_cotizacion", null, null]), "transicion_invalida"), "recibida -> en_cotizacion válido");
  r = await usuario(U.kop, PED.estado, [P2, "en_autorizacion", null, HOY_PED]);
  ok(!r.error, "en_cotizacion -> en_autorizacion válido");
  r = await usuario(U.kop, PED.estado, [P2, "anulado", "Receta vencida inventada", null]);
  ok(!r.error && (await q("select estado from public.cob_pedidos where id = $1", [P2])).rows[0]?.estado === "anulado", "anular con motivo funciona");
  ok(err(await usuario(U.kop, PED.estado, [P2, "recibida", null, null]), "transicion_invalida"), "anulado no se reabre");
  ok(err(await usuario(U.kop, PED.seguimiento, [P2, { informado_coberturas: true }]), "pedido_no_editable"), "seguimiento rechazado en anulado");

  r = await usuario(U.kop, PED.estado, [P1, "disponible", null, null]);
  ok(!r.error, "adjudicado -> disponible válido");
  ok(err(await usuario(U.kop, PED.dispensa, [P1, null, null, null]), "fecha_invalida"), "dispensa exige fecha");
  ok(err(await usuario(U.kop, PED.dispensa, [P1, MANANA_PED, null, null]), "fecha_futura"), "dispensa rechaza fecha futura");
  r = await usuario(U.kop, PED.dispensa, [P1, HOY_PED, "Retiró titular", "Sin novedad"]);
  ok(!r.error && (await q("select estado from public.cob_pedidos where id = $1", [P1])).rows[0]?.estado === "dispensado", "dispensa pasa el pedido a dispensado");
  ok(err(await usuario(U.kop, PED.estado, [P1, "disponible", null, null]), "transicion_invalida"), "dispensado no vuelve atrás");

  // -- seguimiento SUR en P1 y rechazo sin ítems SUR en otro pedido abierto P3
  r = await usuario(U.kop, PED.seguimiento, [P1, { informado_coberturas: true, factura_recibida: true, sur_estado: "presentado" }]);
  ok(!r.error && (await q("select sur_estado, factura_recibida from public.cob_pedidos where id = $1", [P1])).rows[0]?.sur_estado === "presentado",
    "actualiza seguimiento SUR a presentado en pedido dispensado");
  r = await usuario(U.kop, PED.crear, [{ afiliado_id: AFP1, items: [{ descripcion: "Sin SUR", cantidad: 1, aplica_sur: false }] }]);
  const P3 = r.rows[0]?.r?.id;
  ok(r.rows[0]?.r?.alerta_dispensa_reciente === true && r.rows[0]?.r?.ultima_dispensa_fecha === HOY_PED,
    "nuevo pedido dentro de 30 días avisa dispensa reciente");
  ok(err(await usuario(U.kop, PED.seguimiento, [P3, { sur_estado: "pendiente" }]), "sin_items_sur"),
    "no se puede marcar sur_estado=pendiente si el pedido no tiene ítems SUR");

  // -- inmutabilidad y no borrado (incluso superusuario)
  ok(err(await q("delete from public.cob_pedidos where id = $1", [P1]), "pedido_no_se_borra"), "no se pueden borrar pedidos ni como superusuario");
  ok(err(await q("truncate public.cob_pedidos cascade"), "pedido_no_se_borra"), "tampoco con truncate");
  ok(err(await q("update public.cob_pedido_eventos set detalle = 'Truco' where pedido_id = $1", [P1]), "historial_no_se_modifica"),
    "el historial de eventos no se edita ni como superusuario");
  ok(err(await q("delete from public.cob_pedido_eventos where pedido_id = $1", [P1]), "historial_no_se_modifica"),
    "el historial de eventos no se borra ni como superusuario");

  // -- pedidos históricos importados cerrados: solo lectura (abiertos sí se editan)
  const P_IMP = (await q(`insert into public.cob_pedidos (afiliado_id, circuito, estado, fecha_recepcion, importado)
    values ($1, 'estandar', 'dispensado', '2024-05-10', true) returning id`, [AFP1])).rows[0].id;
  const P_IMP_ANUL = (await q(`insert into public.cob_pedidos (afiliado_id, circuito, estado, fecha_recepcion, motivo_anulacion, importado)
    values ($1, 'estandar', 'anulado', '2024-05-10', 'Histórico anulado', true) returning id`, [AFP1])).rows[0].id;
  const P_IMP_AB = (await q(`insert into public.cob_pedidos (afiliado_id, circuito, estado, fecha_recepcion, importado)
    values ($1, 'estandar', 'en_cotizacion', '2024-05-10', true) returning id`, [AFP1])).rows[0].id;
  ok(
    err(await usuario(U.kop, PED.cotizar, [P_IMP, { drogueria_id: DG1_ID, estado: "completa", importe: 1000 }]), "pedido_solo_lectura") &&
      err(await usuario(U.kop, PED.adjudicar, [P_IMP, { cotizacion_id: COT_MARCA_BARATA }]), "pedido_solo_lectura") &&
      err(await usuario(U.kop, PED.estado, [P_IMP, "anulado", "prueba", null]), "pedido_solo_lectura") &&
      err(await usuario(U.kop, PED.dispensa, [P_IMP, HOY_PED, null, null]), "pedido_solo_lectura") &&
      err(await usuario(U.kop, PED.seguimiento, [P_IMP, { factura_recibida: true }]), "pedido_solo_lectura") &&
      err(await usuario(U.kop, PED.estado, [P_IMP_ANUL, "en_cotizacion", null, null]), "pedido_solo_lectura"),
    "pedido importado cerrado (dispensado o anulado) es de solo lectura en todas las RPC",
  );
  ok(!err(await usuario(U.kop, PED.seguimiento, [P_IMP_AB, { observaciones: "Abierto importado editable" }]), "pedido_solo_lectura"),
    "pedido importado abierto sigue siendo editable");

  // -- truncate en eventos, adjudicar más cara con motivo + montos_sur explícito y dispensa directa desde adjudicado
  ok(err(await q("truncate public.cob_pedido_eventos"), "historial_no_se_modifica"), "tampoco se truncan los eventos");
  const P4 = (await usuario(U.kop, PED.crear, [{
    afiliado_id: AFP1, exige_marca: false,
    items: [{ droga_id: DR1_SUR, descripcion: "Droga SUR P4", cantidad: 1 }],
  }])).rows[0]?.r?.id;
  const P4_ITEM = (await q("select id from public.cob_pedido_items where pedido_id = $1", [P4])).rows[0].id;
  await usuario(U.kop, PED.cotizar, [P4, { drogueria_id: DG2, estado: "completa", tipo_oferta: "alternativo", importe: 50000 }]);
  const P4_CARA = idCob(await usuario(U.kop, PED.cotizar, [P4, { drogueria_id: DG3, estado: "completa", tipo_oferta: "marca", importe: 70000 }]));
  r = await usuario(U.kop, PED.adjudicar, [P4, {
    cotizacion_id: P4_CARA, motivo_eleccion: "Se eligió marca original", montos_sur: [{ item_id: P4_ITEM, monto_sur: 45000 }],
  }]);
  ok(!r.error && (await q("select monto_sur::text m from public.cob_pedido_items where id = $1", [P4_ITEM])).rows[0]?.m === "45000.00",
    "adjudicar más cara con motivo y montos_sur explícitos funciona");
  r = await usuario(U.kop, PED.dispensa, [P4, HOY_PED, null, null]);
  ok(!r.error && (await q("select estado from public.cob_pedidos where id = $1", [P4])).rows[0]?.estado === "dispensado",
    "dispensa también funciona directo desde adjudicado");
  ok(err(await usuario(U.kop, PED.crear, [{ afiliado_id: AFP1, items: [{ descripcion: "Droga A", cantidad: 10001 }] }]), "cantidad_item_invalida"),
    "crear_pedido rechaza cantidad > 10000 con cantidad_item_invalida");
  const P5 = (await usuario(U.kop, PED.crear, [{
    afiliado_id: AFP1, items: [{ droga_id: DR1_SUR, descripcion: "Droga SUR P5", cantidad: 1 }],
  }])).rows[0]?.r?.id;
  const P5_ITEM = (await q("select id from public.cob_pedido_items where pedido_id = $1", [P5])).rows[0].id;
  const P5_COT = idCob(await usuario(U.kop, PED.cotizar, [P5, {
    drogueria_id: DG2, estado: "completa", tipo_oferta: "marca", importe: 60000, desglose: [{ item_id: P5_ITEM, importe: 55000 }],
  }]));
  r = await usuario(U.kop, PED.adjudicar, [P5, { cotizacion_id: P5_COT, montos_sur: [] }]);
  ok(!r.error && (await q("select monto_sur::text m from public.cob_pedido_items where id = $1", [P5_ITEM])).rows[0]?.m === "55000.00",
    "adjudicar con montos_sur vacío igual precarga desde desglose");

  // -- acceso: RLS en las 4 tablas, no escritura directa, y no_autorizado antes de validar
  let opVeTodas = true;
  let adm2VeTodas = true;
  for (const t of TABLAS_PED) {
    opVeTodas = opVeTodas && (await cuentaCob(U.kop, t)) > 0;
    adm2VeTodas = adm2VeTodas && (await cuentaCob(U.kadm2, t)) > 0;
  }
  ok(opVeTodas && adm2VeTodas, "operadora y admin CON permiso ven filas en las 4 tablas de pedidos");

  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con permiso"], [null, "anon"]]) {
    let nada = true;
    for (const t of TABLAS_PED) nada = nada && (await cuentaCob(uid, t)) === 0;
    ok(nada, `${quien} no ve ninguna fila de las 4 tablas de pedidos`);
  }

  for (const t of TABLAS_PED) {
    const delOp = await usuario(U.kop, `delete from public.${t}`);
    const delAn = await como("anon", null, `select count(*) from public.${t}`);
    ok(!!delOp.error && !!delAn.error, `${t}: ni operadora escribe directo ni anon consulta`);
  }

  const llamadasPed = [
    [PED.crear, [{ afiliado_id: 999999, items: [] }]],
    [PED.cotizar, [999999, {}]],
    [PED.adjudicar, [999999, {}]],
    [PED.estado, [999999, "anulado", "x", null]],
    [PED.dispensa, [999999, HOY_PED, null, null]],
    [PED.seguimiento, [999999, {}]],
  ];
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con permiso"]]) {
    let todasRechazadas = true;
    for (const [sql, params] of llamadasPed) todasRechazadas = todasRechazadas && err(await usuario(uid, sql, params), "no_autorizado");
    ok(todasRechazadas, `${quien} recibe no_autorizado antes de validar en todas las RPC de pedidos`);
  }
  let anonFallaPed = true;
  for (const [sql, params] of llamadasPed) anonFallaPed = anonFallaPed && !!(await como("anon", null, sql, params)).error;
  ok(anonFallaPed, "anon no ejecuta ninguna RPC de pedidos");
  await sinSesion();
}

// =====================================================================
// Coberturas especiales (etapa 2, tarea 2.3): cob_importar_pedidos
// =====================================================================
await hasta("coberturas_importar_pedidos");
if ((await q("select 1 from pg_proc where proname = 'cob_importar_pedidos'")).rows.length === 1) {
  await sinSesion();
  r = await q("select has_function_privilege('anon', 'public.cob_importar_pedidos(jsonb)', 'execute') a, has_function_privilege('authenticated', 'public.cob_importar_pedidos(jsonb)', 'execute') u, has_function_privilege('authenticated', 'private.cob_importar_pedido(jsonb)', 'execute') priv");
  ok(r.rows[0]?.a === false && r.rows[0]?.u === true && r.rows[0]?.priv === false,
    "cob_importar_pedidos: sin acceso anon, sí authenticated; private inaccesible");

  r = await q(`select prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and proname = 'cob_importar_pedidos'`);
  ok(r.rows.length === 1 && r.rows[0].prosecdef && /search_path=/.test(r.rows[0].c) && r.rows[0].c.includes('\\"\\"'),
    "cob_importar_pedidos es security definer con search_path vacío");

  const IMP_PED = "select public.cob_importar_pedidos($1::jsonb) as r";
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con permiso"]]) {
    ok(err(await usuario(uid, IMP_PED, ["[]"]), "no_autorizado"), `${quien} recibe no_autorizado antes de validar cob_importar_pedidos`);
  }
  ok(!!(await como("anon", null, IMP_PED, ["[]"])).error, "anon no ejecuta cob_importar_pedidos");

  ok(err(await usuario(U.kop, IMP_PED, ["[]"]), "lote_invalido"), "cob_importar_pedidos rechaza lote vacío");
  ok(err(await usuario(U.kop, IMP_PED, [Array.from({ length: 101 }, () => ({}))]), "lote_invalido"), "cob_importar_pedidos rechaza >100");

  const payloadBase = (overrides = {}) => ({
    importacion_clave: "imp:test_000000000000000000000001",
    dni: "42000003", // ya existe en el padrón de pruebas previo
    afiliado: {
      cuil: null, cuil_titular: null, apellido_nombre: "Nombre Que No Debe Pisar", es_confidencial: false, codigo_confidencial: null,
      obra_social: "OSFOT", plan: null, provincia: "Córdoba", localidad: "Córdoba", circuito: "estandar", activo: false,
    },
    circuito: "estandar",
    estado: "dispensado",
    situacion_sss: "SI - TIT",
    fecha_recepcion: "2025-11-10",
    fecha_pedido_droguerias: "2025-11-11",
    fecha_presupuestos: "2025-11-12",
    fecha_autorizacion: "2025-11-13",
    fecha_dispensa: null,
    autorizado_por_texto: null,
    exige_marca: false,
    precio_guia: 95000,
    precio_mis_validaciones: null,
    monto_adjudicado: 70000,
    cotizacion_adjudicada_indice: 0,
    motivo_eleccion: null,
    lugar_entrega: "Farmacia Demo",
    informado_coberturas: true,
    factura_recibida: false,
    observaciones: "Pedido histórico de prueba",
    item: { descripcion: "Medicación Histórica Ficticia", cantidad: 2, cantidad_autorizada: 2, laboratorio: "Lab Ficticio", aplica_sur: false },
    cotizaciones: [
      { drogueria: "Droguería Histórica Inventada", estado: "completa", tipo_oferta: "marca", importe: 70000, observaciones: null },
      { drogueria: "Droguería Segunda Inventada", estado: "completa", tipo_oferta: "marca", importe: 80000, observaciones: null },
    ],
    ...overrides,
  });

  const loteMixto = [
    // 1) Pedido cerrado vinculado al afiliado 42000003 sin modificarlo
    payloadBase(),
    // 2) Pedido abierto para afiliado histórico nuevo (45000001) y droguería nueva
    payloadBase({
      importacion_clave: "imp:test_000000000000000000000002",
      dni: "45000001",
      afiliado: {
        cuil: null, cuil_titular: null, apellido_nombre: "Afiliado Histórico Nuevo", es_confidencial: false, codigo_confidencial: null,
        obra_social: "Obra Histórica Inventada", plan: "RG", provincia: "Córdoba", localidad: "Villa Allende", circuito: "richardet", activo: true,
      },
      circuito: "richardet",
      estado: "en_cotizacion",
      fecha_autorizacion: null,
      monto_adjudicado: null,
      cotizacion_adjudicada_indice: null,
      cotizaciones: [{ drogueria: "Droguería Nueva Importada", estado: "completa", tipo_oferta: "marca", importe: 50000, observaciones: null }],
    }),
    // 3) Pedido HIV nuevo sin código -> falla aislado y no bloquea a los anteriores
    payloadBase({
      importacion_clave: "imp:test_000000000000000000000003",
      dni: "45000002",
      afiliado: {
        cuil: null, cuil_titular: null, apellido_nombre: "Paciente Sin Codigo", es_confidencial: true, codigo_confidencial: null,
        obra_social: null, plan: null, provincia: null, localidad: null, circuito: "estandar", activo: false,
      },
    }),
  ];

  const nombreAntes = (await q("select apellido_nombre, activo from public.cob_afiliados where dni = '42000003'")).rows[0];
  r = await usuario(U.kop, IMP_PED, [loteMixto]);
  const resImp1 = r.rows[0]?.r;
  ok(
    !r.error &&
      resImp1?.creados === 2 &&
      resImp1?.sin_cambios === 0 &&
      resImp1?.con_problemas === 1 &&
      resImp1?.afiliados_creados === 1 &&
      resImp1?.droguerias_creadas === 3 &&
      resImp1?.cotizaciones_creadas === 3 &&
      resImp1?.problemas?.[0]?.indice === 3 &&
      resImp1?.problemas?.[0]?.codigo === "codigo_requerido",
    "cob_importar_pedidos crea pedidos, afiliado faltante, droguerías, cotizaciones y aísla fila inválida" + (r.error ? ": " + r.error : ""),
  );

  const nombreDespues = (await q("select apellido_nombre, activo from public.cob_afiliados where dni = '42000003'")).rows[0];
  ok(nombreAntes?.apellido_nombre === nombreDespues?.apellido_nombre && nombreAntes?.activo === nombreDespues?.activo,
    "cob_importar_pedidos vincula afiliado existente sin modificar sus datos del padrón");

  // Idempotencia: repetir los 2 pedidos válidos da sin_cambios: 2, creados: 0
  r = await usuario(U.kop, IMP_PED, [[loteMixto[0], loteMixto[1]]]);
  const resImp2 = r.rows[0]?.r;
  ok(!r.error && resImp2?.creados === 0 && resImp2?.sin_cambios === 2 && resImp2?.con_problemas === 0,
    "cob_importar_pedidos es 100% idempotente por importacion_clave");

  // Verificar solo lectura en el importado cerrado y editable en el abierto
  const idImpCerrado = (await q("select id from public.cob_pedidos where importacion_clave = 'imp:test_000000000000000000000001'")).rows[0]?.id;
  const idImpAbierto = (await q("select id from public.cob_pedidos where importacion_clave = 'imp:test_000000000000000000000002'")).rows[0]?.id;
  ok(
    err(await usuario(U.kop, "select public.cob_actualizar_seguimiento($1::bigint, $2::jsonb)", [idImpCerrado, { factura_recibida: true }]), "pedido_solo_lectura") &&
      !(await usuario(U.kop, "select public.cob_cambiar_estado($1::bigint, $2::text, $3::text, $4::date)", [idImpAbierto, "en_autorizacion", null, null])).error,
    "pedido importado cerrado queda de solo lectura y el abierto sigue editable",
  );

  // Casos borde en cob_importar_pedidos: clave repetida en el mismo lote, claves desconocidas, índice inválido/no_cotiza y exige_marca
  const loteBordes = [
    payloadBase({ importacion_clave: "imp:test_dup_en_lote_000000001", dni: "42000003" }),
    payloadBase({ importacion_clave: "imp:test_dup_en_lote_000000001", dni: "42000003" }),
    { ...payloadBase({ importacion_clave: "imp:test_extra_000000000000002", dni: "42000003" }), extra_prohibida: 1 },
    payloadBase({ importacion_clave: "imp:test_idx_dec_0000000000003", dni: "42000003", cotizacion_adjudicada_indice: 0.5 }),
    payloadBase({ importacion_clave: "imp:test_idx_oob_0000000000004", dni: "42000003", cotizacion_adjudicada_indice: 5 }),
    payloadBase({
      importacion_clave: "imp:test_nocot_000000000000005",
      dni: "42000003",
      cotizacion_adjudicada_indice: 0,
      cotizaciones: [{ drogueria: "Rosfar", estado: "no_cotiza", tipo_oferta: "marca", importe: null, observaciones: null }],
    }),
    payloadBase({
      importacion_clave: "imp:test_marca_000000000000006",
      dni: "42000003",
      exige_marca: true,
      cotizacion_adjudicada_indice: 0,
      cotizaciones: [{ drogueria: "Rosfar", estado: "completa", tipo_oferta: "alternativo", importe: 9000, observaciones: null }],
    }),
  ];
  r = await usuario(U.kop, IMP_PED, [loteBordes]);
  const resBordes = r.rows[0]?.r;
  ok(
    !r.error &&
      resBordes?.creados === 1 &&
      resBordes?.sin_cambios === 1 &&
      resBordes?.con_problemas === 5 &&
      resBordes?.problemas?.[0]?.codigo === "datos_invalidos" &&
      resBordes?.problemas?.[1]?.codigo === "datos_invalidos" &&
      resBordes?.problemas?.[2]?.codigo === "datos_invalidos" &&
      resBordes?.problemas?.[3]?.codigo === "cotizacion_no_adjudicable" &&
      resBordes?.problemas?.[4]?.codigo === "alternativo_no_permitido",
    "cob_importar_pedidos deduplica clave repetida en el lote y rechaza clave extra, índice inválido/no_cotiza y alternativo con exige_marca" +
      (r.error ? ": " + r.error : " (" + JSON.stringify(resBordes) + ")"),
  );
  await sinSesion();
}

// =====================================================================
// Coberturas especiales (etapa 3, tarea 3.1): cob_adjuntos y bucket coberturas
// =====================================================================
await hasta("coberturas_adjuntos");
if ((await q("select 1 from pg_proc where proname = 'cob_registrar_adjunto'")).rows.length === 1) {
  await sinSesion();
  const SUBIR_COB = "insert into storage.objects (bucket_id, name, metadata) values ('coberturas', $1, $2::jsonb) returning name";
  const REG_ADJ = "select public.cob_registrar_adjunto($1::bigint, $2::text, $3::text, $4::text, $5::text, $6::bigint) as id";

  // Bucket coberturas: privado, 4 MB, solo JPG, PNG, WebP y PDF
  r = await q("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'coberturas'");
  ok(
    r.rows[0]?.public === false &&
      Number(r.rows[0]?.file_size_limit) === 4194304 &&
      r.rows[0]?.allowed_mime_types.join() === "image/jpeg,image/png,image/webp,application/pdf",
    "bucket coberturas: privado, 4 MB, solo JPG, PNG, WebP y PDF",
  );

  // Seguridad de RPC y función privada de huérfanos
  r = await q(`select proname, prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where (n.nspname = 'public' and proname = 'cob_registrar_adjunto')
                  or (n.nspname = 'private' and proname in ('cob_puede_leer_ruta_adjunto', 'cob_puede_subir_ruta_adjunto', 'cob_adjuntos_huerfanos'))`);
  ok(r.rows.length === 4 && r.rows.every((x) => x.prosecdef && /search_path=/.test(x.c) && x.c.includes('\\"\\"')),
    "funciones de adjuntos coberturas son security definer con search_path vacío");

  r = await q(`select has_function_privilege('anon', 'public.cob_registrar_adjunto(bigint, text, text, text, text, bigint)', 'execute') a,
                      has_function_privilege('authenticated', 'public.cob_registrar_adjunto(bigint, text, text, text, text, bigint)', 'execute') u,
                      has_function_privilege('anon', 'private.cob_puede_leer_ruta_adjunto(text)', 'execute') la,
                      has_function_privilege('anon', 'private.cob_puede_subir_ruta_adjunto(text)', 'execute') sa,
                      has_function_privilege('authenticated', 'private.cob_adjuntos_huerfanos()', 'execute') ha,
                      has_function_privilege('anon', 'private.cob_adjuntos_huerfanos()', 'execute') hn`);
  ok(!r.rows[0]?.a && r.rows[0]?.u === true && !r.rows[0]?.la && !r.rows[0]?.sa && !r.rows[0]?.ha && !r.rows[0]?.hn,
    "cob_registrar_adjunto: sin anon, sí authenticated; helpers privadas protegidas");

  const pAbierto = (await q("select p.id from public.cob_pedidos p where not p.importado and p.estado not in ('dispensado', 'anulado') and exists (select 1 from public.cob_cotizaciones c where c.pedido_id = p.id) order by p.id limit 1")).rows[0]?.id;
  const pAnulado = (await q("select id from public.cob_pedidos where estado = 'anulado' order by id limit 1")).rows[0]?.id;
  const pHistCerrado = (await q("select id from public.cob_pedidos where importado and estado in ('dispensado', 'anulado') order by id limit 1")).rows[0]?.id;
  const cotPedAbierto = (await q("select id from public.cob_cotizaciones where pedido_id = $1 limit 1", [pAbierto])).rows[0]?.id;
  const cotOtroPed = (await q("select id from public.cob_cotizaciones where pedido_id <> $1 limit 1", [pAbierto])).rows[0]?.id;
  ok(pAbierto > 0 && pAnulado > 0 && pHistCerrado > 0 && cotPedAbierto > 0 && cotOtroPed > 0,
    "(pedidos y cotizaciones base presentes para pruebas de adjuntos)");

  // Storage: permisos, rutas, estados y no edición/borrado
  const rutaReceta = `pedido/${pAbierto}/${UA()}.pdf`;
  const rutaCot = `pedido/${pAbierto}/${UA()}.jpg`;
  r = await usuario(U.kop, SUBIR_COB, [rutaReceta, meta("application/pdf", 2048)]);
  ok(!r.error && r.rows.length === 1, "operadora sube archivo en bucket coberturas" + (r.error ? ": " + r.error : ""));

  ok(
    !!(await usuario(U.kadm, SUBIR_COB, [`pedido/${pAbierto}/${UA()}.pdf`, meta("application/pdf")])).error &&
      !!(await usuario(U.kemp, SUBIR_COB, [`pedido/${pAbierto}/${UA()}.pdf`, meta("application/pdf")])).error &&
      !!(await usuario(U.kinac, SUBIR_COB, [`pedido/${pAbierto}/${UA()}.pdf`, meta("application/pdf")])).error &&
      !!(await como("anon", null, SUBIR_COB, [`pedido/${pAbierto}/${UA()}.pdf`, meta("application/pdf")])).error,
    "admin sin permiso, empleado, inactivo con permiso y anon NO suben a coberturas",
  );

  ok(
    !!(await usuario(U.kop, SUBIR_COB, [`pedido/${pAbierto}/${UA()}.svg`, meta("image/svg+xml")])).error &&
      !!(await usuario(U.kop, SUBIR_COB, [`pedido/${pAbierto}/../${UA()}.pdf`, meta("application/pdf")])).error &&
      !!(await usuario(U.kop, SUBIR_COB, [`pedido/9999999/${UA()}.pdf`, meta("application/pdf")])).error &&
      !!(await usuario(U.kop, SUBIR_COB, [`pedido/${pAnulado}/${UA()}.pdf`, meta("application/pdf")])).error &&
      !!(await usuario(U.kop, SUBIR_COB, [`pedido/${pHistCerrado}/${UA()}.pdf`, meta("application/pdf")])).error,
    "storage coberturas rechaza svg, traversal, pedido inexistente, anulado e histórico cerrado",
  );

  const resAnonObj = await como("anon", null, "select name from storage.objects where bucket_id = 'coberturas' and name = $1", [rutaReceta]);
  ok(
    (await usuario(U.kop, "select name from storage.objects where bucket_id = 'coberturas' and name = $1", [rutaReceta])).rows.length === 1 &&
      (await usuario(U.kadm2, "select name from storage.objects where bucket_id = 'coberturas' and name = $1", [rutaReceta])).rows.length === 1 &&
      (await usuario(U.kadm, "select name from storage.objects where bucket_id = 'coberturas' and name = $1", [rutaReceta])).rows.length === 0 &&
      (await usuario(U.kemp, "select name from storage.objects where bucket_id = 'coberturas' and name = $1", [rutaReceta])).rows.length === 0 &&
      (await usuario(U.kinac, "select name from storage.objects where bucket_id = 'coberturas' and name = $1", [rutaReceta])).rows.length === 0 &&
      (!!resAnonObj.error || resAnonObj.rows.length === 0),
    "storage coberturas: solo perfiles activos con gestiona_coberturas leen objetos",
  );

  r = await usuario(U.kop, "update storage.objects set name = $2 where bucket_id = 'coberturas' and name = $1 returning name",
    [rutaReceta, `pedido/${pAbierto}/${UA()}.pdf`]);
  const delObj = await usuario(U.kop, "delete from storage.objects where bucket_id = 'coberturas' and name = $1 returning name", [rutaReceta]);
  ok(!r.error && r.rows.length === 0 && !delObj.error && delObj.rows.length === 0,
    "storage coberturas impide update y delete incluso a operadora");

  // RPC cob_registrar_adjunto: autorización antes de validar
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con permiso"]]) {
    ok(err(await usuario(uid, REG_ADJ, [pAbierto, "receta", rutaReceta, "receta.pdf", "application/pdf", null]), "no_autorizado"),
      `${quien} recibe no_autorizado antes de validar cob_registrar_adjunto`);
  }
  ok(!!(await como("anon", null, REG_ADJ, [pAbierto, "receta", rutaReceta, "receta.pdf", "application/pdf", null])).error,
    "anon no ejecuta cob_registrar_adjunto");

  // Alta válida de receta y cotización con cotizacion_id
  const rRegRec = await usuario(U.kop, REG_ADJ, [pAbierto, "receta", rutaReceta, "../receta\nfinal.pdf", "application/pdf", null]);
  ok(!rRegRec.error && !!rRegRec.rows[0]?.id, "cob_registrar_adjunto registra receta y limpia nombre" + (rRegRec.error ? ": " + rRegRec.error : ""));

  await usuario(U.kop, SUBIR_COB, [rutaCot, meta("image/jpeg", 4096)]);
  const rRegCot = await usuario(U.kop, REG_ADJ, [pAbierto, "cotizacion", rutaCot, "ppto-rosfar.jpg", "image/jpeg", cotPedAbierto]);
  ok(!rRegCot.error && !!rRegCot.rows[0]?.id, "cob_registrar_adjunto vincula cotizacion_id del mismo pedido");

  // Validaciones negativas de cob_registrar_adjunto
  const rutaGrande = `pedido/${pAbierto}/${UA()}.pdf`;
  const rutaOtroUser = `pedido/${pAbierto}/${UA()}.pdf`;
  const rutaUnused = `pedido/${pAbierto}/${UA()}.png`;
  await usuario(U.kop, SUBIR_COB, [rutaGrande, meta("application/pdf", 4194305)]);
  await usuario(U.kadm2, SUBIR_COB, [rutaOtroUser, meta("application/pdf", 1024)]);
  await usuario(U.kop, SUBIR_COB, [rutaUnused, meta("image/png", 1024)]);

  ok(
    err(await usuario(U.kop, REG_ADJ, [pAbierto, "factura", rutaUnused, "f.png", "image/png", null]), "tipo_archivo_invalido") &&
      err(await usuario(U.kop, REG_ADJ, [pAbierto, "receta", rutaUnused, "r.png", "image/png", cotPedAbierto]), "adjunto_invalido") &&
      err(await usuario(U.kop, REG_ADJ, [pAbierto, "cotizacion", rutaUnused, "c.png", "image/png", cotOtroPed]), "cotizacion_no_encontrada") &&
      err(await usuario(U.kop, REG_ADJ, [pAbierto, "receta", rutaOtroUser, "o.pdf", "application/pdf", null]), "adjunto_no_encontrado") &&
      err(await usuario(U.kop, REG_ADJ, [pAbierto, "receta", rutaReceta, "dup.pdf", "application/pdf", null]), "adjunto_usado") &&
      err(await usuario(U.kop, REG_ADJ, [pAbierto, "receta", rutaGrande, "g.pdf", "application/pdf", null]), "adjunto_grande") &&
      err(await usuario(U.kop, REG_ADJ, [pAbierto, "receta", rutaUnused, "m.png", "image/jpeg", null]), "adjunto_invalido") &&
      err(await usuario(U.kop, REG_ADJ, [pAnulado, "receta", `pedido/${pAnulado}/${UA()}.pdf`, "a.pdf", "application/pdf", null]), "pedido_no_editable") &&
      err(await usuario(U.kop, REG_ADJ, [pHistCerrado, "receta", `pedido/${pHistCerrado}/${UA()}.pdf`, "c.pdf", "application/pdf", null]), "pedido_solo_lectura"),
    "cob_registrar_adjunto rechaza tipo inválido, cotizacion_id cruzada/ajena, dueño distinto, reuso, >4 MB, MIME cruzado, anulado y cerrado histórico",
  );

  // Tope de 20 adjuntos por pedido (ya hay 2 en pAbierto), tamaño 0, fallback '..' y huérfanos
  const rutaVacia = `pedido/${pAbierto}/${UA()}.png`;
  await usuario(U.kop, SUBIR_COB, [rutaVacia, meta("image/png", 0)]);
  ok(err(await usuario(U.kop, REG_ADJ, [pAbierto, "otro", rutaVacia, "vacio.png", "image/png", null]), "adjunto_invalido"),
    "cob_registrar_adjunto rechaza archivo vacío (0 bytes)");

  const rPunto = `pedido/${pAbierto}/${UA()}.png`;
  await usuario(U.kop, SUBIR_COB, [rPunto, meta("image/png", 512)]);
  await usuario(U.kop, REG_ADJ, [pAbierto, "otro", rPunto, "..", "image/png", null]);
  ok((await q("select nombre from public.cob_adjuntos where ruta = $1", [rPunto])).rows[0]?.nombre === "archivo.png",
    "cob_registrar_adjunto reemplaza nombre '..' por 'archivo.<ext>'");

  for (let i = 0; i < 17; i++) {
    const ri = `pedido/${pAbierto}/${UA()}.png`;
    await usuario(U.kop, SUBIR_COB, [ri, meta("image/png", 512)]);
    await usuario(U.kop, REG_ADJ, [pAbierto, "otro", ri, `extra-${i}.png`, "image/png", null]);
  }
  const r21 = `pedido/${pAbierto}/${UA()}.png`;
  await usuario(U.kop, SUBIR_COB, [r21, meta("image/png", 512)]);
  ok(err(await usuario(U.kop, REG_ADJ, [pAbierto, "otro", r21, "extra-21.png", "image/png", null]), "limite_adjuntos"),
    "cob_registrar_adjunto impone tope de 20 adjuntos por pedido");

  const rHuerfana = `pedido/${pAbierto}/${UA()}.pdf`;
  await q(`insert into storage.objects (bucket_id, name, metadata, created_at) values ('coberturas', '${rHuerfana}', '{"mimetype":"application/pdf","size":100}'::jsonb, now() - interval '25 hours')`);
  const huerfanos = (await q("select ruta from private.cob_adjuntos_huerfanos()")).rows.map((x) => x.ruta);
  ok(huerfanos.includes(rHuerfana) && !huerfanos.includes(rutaReceta),
    "private.cob_adjuntos_huerfanos lista archivos > 24 h sin registro y excluye los registrados");

  // RLS e inmutabilidad en cob_adjuntos
  ok(
    (await usuario(U.kop, "select id from public.cob_adjuntos where pedido_id = $1", [pAbierto])).rows.length === 20 &&
      (await usuario(U.kadm2, "select id from public.cob_adjuntos where pedido_id = $1", [pAbierto])).rows.length === 20 &&
      (await usuario(U.kadm, "select id from public.cob_adjuntos")).rows.length === 0 &&
      (await usuario(U.kemp, "select id from public.cob_adjuntos")).rows.length === 0 &&
      (await usuario(U.kinac, "select id from public.cob_adjuntos")).rows.length === 0 &&
      !!(await como("anon", null, "select id from public.cob_adjuntos")).error,
    "cob_adjuntos: RLS solo permite lectura a perfiles activos con gestiona_coberturas",
  );

  const idAdj = rRegRec.rows[0].id;
  ok(
    !!(await usuario(U.kop, "insert into public.cob_adjuntos (pedido_id, tipo, ruta, mime, bytes, nombre, cargado_por_nombre) values ($1, 'otro', 'x', 'image/png', 1, 'x', 'x')", [pAbierto])).error &&
      !!(await usuario(U.kop, "update public.cob_adjuntos set nombre = 'otro' where id = $1", [idAdj])).error &&
      err(await q(`update public.cob_adjuntos set nombre = 'otro' where id = '${idAdj}'`), "adjunto_no_se_modifica") &&
      err(await q(`delete from public.cob_adjuntos where id = '${idAdj}'`), "adjunto_no_se_modifica") &&
      err(await q("truncate table public.cob_adjuntos"), "adjunto_no_se_modifica"),
    "cob_adjuntos es append-only e inmutable incluso como superusuario",
  );
  await sinSesion();
}

// =====================================================================
// Presencia (Migración 1): presencia_sesiones + RPC presencia_*
// (usuarios activos a esta altura: U.admin, U.nuevo; inactivo: U.inactivo)
// =====================================================================
await hasta("presencia_sesiones");
await sinSesion();

const EMP = U.nuevo; // empleado activo
const PRE_INICIAR = "select * from public.presencia_iniciar($1::text,$2::text,$3::text,$4::text,$5::double precision,$6::double precision,$7::text)";
const PRE_LATIDA = "select * from public.presencia_latida($1::boolean,$2::double precision,$3::double precision)";
const PRE_ACEPTA = "select public.presencia_acepta($1::text)";
const PRE_LISTA = "select * from public.presencia_lista()";
const PRE_MI = "select * from public.presencia_mi_estado()";
const PRE_CERRAR = "select public.presencia_cerrar()";
const PRE_LIMPIAR = "select public.presencia_limpiar()";
const PRE_IP_LEER = "select * from public.presencia_ip_leer($1::text)";
const PRE_IP_GUARDAR = "select public.presencia_ip_guardar($1::text,$2::text,$3::text,$4::text,$5::double precision,$6::double precision)";
const iniciarArgs = [null, null, null, null, null, null, "ninguna"];
const nombreRpc = (sql) => sql.split("(")[0].replace(/select \* from /, "").replace(/select /, "").trim();

// -- RLS y privilegios mínimos (por columna, patrón push_suscripciones)
r = await q("select relrowsecurity from pg_class where relname = 'presencia_sesiones' and relnamespace = 'public'::regnamespace");
ok(r.rows[0]?.relrowsecurity === true, "presencia_sesiones tiene RLS activo");
r = await q(`select
  has_table_privilege('anon','public.presencia_sesiones','select') anon_sel,
  has_table_privilege('anon','public.presencia_sesiones','insert') anon_ins,
  has_column_privilege('authenticated','public.presencia_sesiones','id','select') sel,
  has_table_privilege('authenticated','public.presencia_sesiones','insert') ins,
  has_table_privilege('authenticated','public.presencia_sesiones','update') upd,
  has_table_privilege('authenticated','public.presencia_sesiones','delete') del,
  has_table_privilege('anon','public.presencia_ips','select') anon_ips,
  has_table_privilege('authenticated','public.presencia_ips','select') ips,
  has_table_privilege('authenticated','public.presencia_ips','insert') ips_ins,
  has_table_privilege('anon','public.presencia_limpieza','select') anon_limp,
  has_table_privilege('authenticated','public.presencia_limpieza','select') limp,
  has_table_privilege('authenticated','public.presencia_limpieza','insert') limp_ins,
  has_column_privilege('authenticated','public.presencia_aceptaciones','version','select') acep_sel,
  has_table_privilege('authenticated','public.presencia_aceptaciones','insert') acep_ins,
  has_table_privilege('anon','public.presencia_aceptaciones','select') anon_acep`);
const g = r.rows[0];
ok(!!g && !g.anon_sel && !g.anon_ins && !g.anon_ips && !g.anon_limp && !g.anon_acep, "anon no tiene permisos en las tablas de presencia");
ok(!!g && g.sel && !g.ins && !g.upd && !g.del, "presencia_sesiones: authenticated solo select");
ok(!!g && !g.ips && !g.ips_ins && !g.limp && !g.limp_ins, "presencia_ips y presencia_limpieza sin grants para authenticated");
ok(!!g && g.acep_sel && !g.acep_ins, "presencia_aceptaciones: lee solo lo suyo, inserta solo por RPC");
ok(!!(await como("anon", null, "select * from public.presencia_sesiones")).error, "anon no ve presencia_sesiones");

// -- empleado activo: iniciar abre sesión propia
r = await usuario(EMP, PRE_INICIAR, iniciarArgs);
ok(!r.error && r.rows[0]?.perfil_id === EMP && r.rows[0]?.ended_at === null &&
  r.rows[0]?.active_seconds === 0 && r.rows[0]?.inactive_seconds === 0 && r.rows[0]?.fuente === "ninguna" &&
  r.rows[0]?.last_heartbeat_at != null && r.rows[0]?.started_at != null,
  "presencia_iniciar abre sesión propia" + (r.error ? ": " + r.error : ""));

// -- segundo usuario (admin) para ver RLS
r = await usuario(U.admin, PRE_INICIAR, iniciarArgs);
ok(!r.error, "admin activo también puede iniciar sesión de presencia" + (r.error ? ": " + r.error : ""));
ok((await usuario(EMP, "select id from public.presencia_sesiones")).rows.length === 1, "empleado lee solo sus propias sesiones");
ok((await usuario(U.admin, "select id from public.presencia_sesiones")).rows.length === 2, "admin lee todas las sesiones");
ok((await usuario(U.inactivo, "select id from public.presencia_sesiones")).rows.length === 0, "inactivo no lee sesiones");

// -- no escritura directa (ni admin)
ok(!!(await usuario(U.admin, "insert into public.presencia_sesiones (perfil_id) values ($1)", [U.admin])).error, "nadie inserta sesiones directo (ni admin)");
ok(!!(await usuario(U.admin, "update public.presencia_sesiones set active_seconds = 9999 where perfil_id = $1", [U.admin])).error, "nadie edita sesiones directo (ni admin)");
ok(!!(await usuario(EMP, "delete from public.presencia_sesiones where perfil_id = $1", [EMP])).error, "nadie borra sesiones directo");
ok(!!(await usuario(U.admin, "insert into public.presencia_ips (ip) values ('1.1.1.1')")).error, "nadie inserta en presencia_ips directo");
ok(!!(await usuario(U.admin, "insert into public.presencia_limpieza (ultima_corrida) values (now())")).error, "nadie inserta en presencia_limpieza directo");
ok(!!(await usuario(EMP, "insert into public.presencia_aceptaciones (perfil_id, version) values ($1, 'v1')", [EMP])).error, "nadie inserta aceptaciones directo");

// -- una sola sesión abierta por perfil (índice único parcial)
r = await q("insert into public.presencia_sesiones (perfil_id, last_heartbeat_at) values ($1, now())", [EMP]);
ok(!!r.error, "una segunda sesión abierta del mismo perfil falla por el índice único parcial");

// -- RPC: anon no ejecuta ninguna; inactivo tampoco
const listaPresencia = [
  [PRE_INICIAR, iniciarArgs], [PRE_LATIDA, [true, null, null]], [PRE_CERRAR, []], [PRE_LIMPIAR, []],
  [PRE_ACEPTA, ["v1"]], [PRE_LISTA, []], [PRE_MI, []], [PRE_IP_LEER, ["1.1.1.1"]], [PRE_IP_GUARDAR, ["1.1.1.1", null, null, null, null, null]],
];
for (const [sql, params] of listaPresencia) {
  ok(!!(await como("anon", null, sql, params)).error, "anon no ejecuta " + nombreRpc(sql));
}
ok(!!(await como("anon", U.admin, PRE_LISTA)).error, "un admin sin sesión no ejecuta presencia_lista");
for (const [sql, params] of listaPresencia) {
  ok(!!(await usuario(U.inactivo, sql, params)).error, "un inactivo no ejecuta " + nombreRpc(sql));
}

// -- empleado activo sí puede iniciar/latida/cerrar/acepta
r = await usuario(U.admin, PRE_INICIAR, iniciarArgs); // asegura sesión abierta propia del admin (reabre la cerrada)
ok(!r.error, "empleado activo ejecuta presencia_iniciar" + (r.error ? ": " + r.error : ""));
r = await usuario(U.admin, PRE_LATIDA, [true, null, null]);
ok(!r.error, "empleado activo ejecuta presencia_latida" + (r.error ? ": " + r.error : ""));
r = await usuario(U.admin, PRE_ACEPTA, ["v1"]);
ok(!r.error, "empleado activo ejecuta presencia_acepta" + (r.error ? ": " + r.error : ""));
r = await usuario(U.admin, PRE_CERRAR);
ok(!r.error, "empleado activo ejecuta presencia_cerrar" + (r.error ? ": " + r.error : ""));

// -- presencia_lista: solo admin
ok(!!(await usuario(EMP, PRE_LISTA)).error, "empleado no ejecuta presencia_lista");
r = await usuario(U.admin, PRE_LISTA);
ok(!r.error && r.rows.length >= 1, "admin ejecuta presencia_lista" + (r.error ? ": " + r.error : ""));
ok(!r.error && r.rows.every((x) => x.perfil_id != null && x.usuario != null && x.last_heartbeat_at !== undefined), "presencia_lista devuelve perfiles activos + última sesión + latidos");
ok(!r.error && r.rows.every((x) => x.active_seconds !== undefined && x.inactive_seconds !== undefined), "presencia_lista datos crudos");

// -- presencia_mi_estado: lo suyo
r = await usuario(EMP, PRE_MI);
ok(!r.error && r.rows.length === 1 && r.rows[0].perfil_id === EMP, "presencia_mi_estado devuelve solo lo suyo" + (r.error ? ": " + r.error : ""));

// -- presencia_latida acumula delta con reloj del servidor; visible=false suma inactive_seconds
// usamos una persona fresca (sin sesión propia previa): admin ya tiene; empleado (EMP) tiene abierta -> usar admin
await q("update public.presencia_sesiones set last_heartbeat_at = now() - interval '60 seconds' where perfil_id = $1 and ended_at is null", [U.admin]);
// admin puede no tener sesión abierta tras presencia_cerrar; reabrimos limpio:
if ((await q("select id from public.presencia_sesiones where perfil_id = $1 and ended_at is null", [U.admin])).rows.length === 0) {
  await usuario(U.admin, PRE_INICIAR, iniciarArgs);
}
await q("update public.presencia_sesiones set last_heartbeat_at = now() - interval '60 seconds' where perfil_id = $1 and ended_at is null", [U.admin]);
let s1 = await usuario(U.admin, PRE_LATIDA, [true, null, null]);
ok(!s1.error && s1.rows[0].active_seconds >= 59, "presencia_latida suma el delta a active_seconds con reloj del servidor" + (s1.error ? ": " + s1.error : ""));
const activeTrasVisible = s1.rows[0].active_seconds;
await q("update public.presencia_sesiones set last_heartbeat_at = now() - interval '30 seconds' where perfil_id = $1 and ended_at is null", [U.admin]);
let s2 = await usuario(U.admin, PRE_LATIDA, [false, null, null]);
ok(!s2.error && s2.rows[0].inactive_seconds >= 29 && s2.rows[0].active_seconds >= activeTrasVisible,
  "con visible=false suma a inactive_seconds" + (s2.error ? ": " + s2.error : ""));

// -- presencia_latida con coordenadas: las guarda y fuente pasa a 'gps'
await q("update public.presencia_sesiones set last_heartbeat_at = now() - interval '10 seconds' where perfil_id = $1 and ended_at is null", [U.admin]);
let sGps = await usuario(U.admin, PRE_LATIDA, [true, -34.6, -58.4]);
ok(!sGps.error && sGps.rows[0].lat === -34.6 && sGps.rows[0].lng === -58.4 && sGps.rows[0].fuente === "gps",
  "presencia_latida guarda p_lat/p_lng y fuente='gps'" + (sGps.error ? ": " + sGps.error : ""));

// -- hueco > 120 s: cierra con ended_at = last_heartbeat_at y abre otra sin contar el hueco
const abiertaAntes = (await q("select id, last_heartbeat_at from public.presencia_sesiones where perfil_id = $1 and ended_at is null", [U.admin])).rows[0];
await q("update public.presencia_sesiones set last_heartbeat_at = now() - interval '121 seconds' where id = $1", [abiertaAntes.id]);
const hueco = await usuario(U.admin, PRE_LATIDA, [true, null, null]);
const cerrada = (await q("select ended_at, last_heartbeat_at from public.presencia_sesiones where id = $1", [abiertaAntes.id])).rows[0];
ok(!hueco.error && hueco.rows[0].id !== abiertaAntes.id && hueco.rows[0].active_seconds === 0 && hueco.rows[0].inactive_seconds === 0,
  "hueco >120 s: la sesión nueva arranca en 0 sin contar el hueco" + (hueco.error ? ": " + hueco.error : ""));
ok(cerrada && String(cerrada.ended_at) === String(cerrada.last_heartbeat_at), "hueco >120 s: cierra la anterior con ended_at = last_heartbeat_at");

// -- presencia_cerrar: pone ended_at en la abierta; dos veces seguidas no rompe
r = await usuario(U.admin, PRE_CERRAR);
ok(!r.error, "presencia_cerrar no rompe" + (r.error ? ": " + r.error : ""));
ok((await q("select ended_at from public.presencia_sesiones where perfil_id = $1 and ended_at is null", [U.admin])).rows.length === 0, "presencia_cerrar cierra la sesión abierta");
r = await usuario(U.admin, PRE_CERRAR);
ok(!r.error, "presencia_cerrar dos veces seguidas no rompe" + (r.error ? ": " + r.error : ""));

// -- presencia_limpiar
await q(`insert into public.presencia_sesiones (perfil_id, started_at, ended_at, last_heartbeat_at, lat, lng)
  values ($1, now() - interval '91 days', now() - interval '91 days' + interval '1 hour', now() - interval '91 days' + interval '1 hour', -34.6, -58.4)`, [EMP]);
const idPurgar = (await q("select id from public.presencia_sesiones where perfil_id = $1 and started_at < now() - interval '90 days' order by id desc limit 1", [EMP])).rows[0].id;
await q(`insert into public.presencia_sesiones (perfil_id, started_at, ended_at, last_heartbeat_at, lat, lng)
  values ($1, now() - interval '31 days', now() - interval '30 days' + interval '1 hour', now() - interval '30 days' + interval '1 hour', -34.6, -58.4)`, [EMP]);
const id30 = (await q("select id from public.presencia_sesiones where perfil_id = $1 and started_at < now() - interval '30 days' and started_at >= now() - interval '90 days' order by id desc limit 1", [EMP])).rows[0].id;
await q("insert into public.presencia_ips (ip, ciudad, consultado_en) values ('8.8.8.8', 'X', now() - interval '25 hours')");
await q("insert into public.presencia_ips (ip, ciudad, consultado_en) values ('9.9.9.9', 'Y', now())");
await hasta("presencia_seguridad"); // aplica en orden horarios, diaria y la nueva ola de seguridad
const limpiarRes = await usuario(EMP, PRE_LIMPIAR);
ok(!!limpiarRes.error?.includes("no_autorizado"), "empleado activo NO ejecuta presencia_limpiar (admin-only)" + (limpiarRes.error ? ": " + limpiarRes.error : ""));
ok((await q("select id from public.presencia_sesiones where id = $1", [idPurgar])).rows.length === 1, "intento no-admin no purga sesiones ajenas ni propias");
const limpiarAdminRes = await usuario(U.admin, PRE_LIMPIAR);
ok(!limpiarAdminRes.error, "admin ejecuta presencia_limpiar" + (limpiarAdminRes.error ? ": " + limpiarAdminRes.error : ""));
ok((await q("select id from public.presencia_sesiones where id = $1", [idPurgar])).rows.length === 0, "presencia_limpiar admin borra sesiones >90 días");
const p30 = (await q("select lat, lng from public.presencia_sesiones where id = $1", [id30])).rows[0];
ok(p30 && p30.lat === null && p30.lng === null, "presencia_limpiar pone lat/lng a null en sesiones >30 días");
ok((await q("select ip from public.presencia_ips where ip = '8.8.8.8'")).rows.length === 0, "presencia_limpiar borra presencia_ips >24 h");
ok((await q("select ip from public.presencia_ips where ip = '9.9.9.9'")).rows.length === 1, "presencia_limpiar conserva caché de IP <24 h");
ok((await q("select ultima_corrida from public.presencia_limpieza where ultima_corrida = private.hoy_ar()")).rows.length === 1, "presencia_limpiar registra la fecha en presencia_limpieza");

// -- presencia_aceptaciones: cada uno inserta lo suyo solo por RPC y lee solo lo suyo
await usuario(EMP, PRE_ACEPTA, ["v1"]);
await usuario(EMP, PRE_ACEPTA, ["v1"]); // idempotente
await usuario(U.admin, PRE_ACEPTA, ["v1"]);
ok((await usuario(EMP, "select version from public.presencia_aceptaciones")).rows.length === 1, "presencia_acepta registra aceptación única por versión");
ok((await usuario(EMP, "select version from public.presencia_aceptaciones")).rows[0].version === "v1", "lectura propia de presencia_aceptaciones");
ok((await usuario(U.admin, "select version from public.presencia_aceptaciones")).rows.filter((x) => x.version === "v1").length >= 1 &&
  (await usuario(U.admin, "select version from public.presencia_aceptaciones")).rows.length === 1, "no se ven aceptaciones ajenas");
ok(!!(await usuario(EMP, PRE_ACEPTA, [""])).error, "presencia_acepta rechaza versión vacía");

// -- caché de IP solo por RPC (presencia_ip_leer / presencia_ip_guardar)
r = await usuario(EMP, PRE_IP_GUARDAR, ["203.0.113.5", "Córdoba", "Córdoba", "Argentina", -31.4, -64.2]);
ok(!r.error, "presencia_ip_guardar guarda la caché propia" + (r.error ? ": " + r.error : ""));
r = await usuario(U.admin, PRE_IP_LEER, ["203.0.113.5"]);
ok(!r.error && r.rows.length === 0, "presencia_ip_leer no lee caché de otro perfil, ni siendo admin" + (r.error ? ": " + r.error : ""));
r = await usuario(EMP, PRE_IP_LEER, ["203.0.113.5"]);
ok(!r.error && r.rows.length === 1, "presencia_ip_leer accesible a empleado activo");
r = await usuario(EMP, PRE_IP_GUARDAR, ["203.0.113.5", "Rosario", "Santa Fe", "Argentina", -32.9, -60.7]);
r = await usuario(EMP, PRE_IP_LEER, ["203.0.113.5"]);
ok(!r.error && r.rows.length === 1 && r.rows[0].ciudad === "Rosario", "presencia_ip_guardar actualiza la caché (upsert)");
ok((await usuario(EMP, PRE_IP_LEER, ["203.0.113.99"])).rows.length === 0, "presencia_ip_leer sin resultado cuando no hay caché");
ok((await usuario(EMP, "select ip from public.presencia_ips")).rows.length === 0, "sin grants de lectura directa en presencia_ips");
ok(!!(await usuario(EMP, PRE_IP_GUARDAR, ["", null, null, null, null, null])).error, "presencia_ip_guardar rechaza ip vacía");

// =====================================================================
// Datos de afiliados del bot (07/12): enlace a la planilla, solo asignados
// =====================================================================
await hasta("herramienta_datos_afiliados");
await sinSesion();
const DA = "select slug from public.herramientas where slug = 'datos-afiliados-bot'";
r = await db.query("select tipo, destino, activa, para_todos from public.herramientas where slug = 'datos-afiliados-bot'");
ok(r.rows.length === 1 && r.rows[0].tipo === "enlace" && /^https:\/\/docs\.google\.com\/spreadsheets\//.test(r.rows[0].destino) && r.rows[0].activa === true && r.rows[0].para_todos === false, "datos-afiliados-bot: enlace a la planilla, activa y no es para todos");
ok(slugs(await usuario(U.admin, DA)) === "datos-afiliados-bot", "datos-afiliados-bot: el admin la ve");
ok(slugs(await usuario(U.nuevo, DA)) === "", "datos-afiliados-bot: un activo sin asignación no la ve");
await db.exec(`insert into public.perfil_herramientas select '${U.nuevo}', id from public.herramientas where slug = 'datos-afiliados-bot'`);
ok(slugs(await usuario(U.nuevo, DA)) === "datos-afiliados-bot", "datos-afiliados-bot: con asignación la ve");
ok(slugs(await usuario(U.inactivo, DA)) === "", "datos-afiliados-bot: el inactivo no la ve");
r = await como("anon", null, DA);
ok(!!r.error || r.rows.length === 0, "datos-afiliados-bot: sin sesión no la ve");

// -- todas las tablas públicas con RLS
r = await db.query("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity");
ok(r.rows.length === 0, "todas las tablas tienen RLS activo" + (r.rows.length ? ": faltan " + r.rows.map((x) => x.relname).join(", ") : ""));

// =====================================================================
// Presencia Task 2: horarios con historial, excepciones y feriados
// =====================================================================
await hasta("presencia_horarios");

const P2_GUARDAR = "select * from public.horario_guardar($1::bigint,$2::text,$3::int,$4::int,$5::time,$6::time,$7::boolean)";
const P2_DIAS = "select * from public.horario_dias_guardar($1::bigint,$2::jsonb)";
const P2_ARCHIVAR = "select * from public.horario_archivar($1::bigint)";
const P2_ASIGNAR = "select * from public.horario_asignar($1::uuid[],$2::bigint,$3::bigint,$4::date)";
const P2_ASIGNAR_ANULAR = "select public.horario_asignacion_anular($1::uuid,$2::date)";
const P2_EXCEPCION = "select * from public.horario_excepcion_guardar($1::uuid,$2::date,$3::text,$4::time,$5::time)";
const P2_EXCEPCION_BORRAR = "select public.horario_excepcion_borrar($1::uuid,$2::date)";
const P2_FERIADO = "select * from public.feriado_guardar($1::date,$2::text)";
const P2_FERIADO_BORRAR = "select public.feriado_borrar($1::date)";
const P2_LATIDA = PRE_LATIDA;

async function crearHorarioP2(nombre) {
  const r = await usuario(U.admin, P2_GUARDAR, [null, nombre, 0, 0, null, null, false]);
  if (r.error) throw new Error("crearHorarioP2: " + r.error);
  return r.rows[0].id;
}
const p2hoy = async (mas = 0) => (await q(`select (private.hoy_ar() + ${mas}::int)::text as d`)).rows[0].d;

// -- Tablas con RLS: admin lee todo; el empleado solo lo suyo; escritura directa imposible (ni admin)
{
  const h = await crearHorarioP2("Presencia P2 acceso");
  const P = "00000000-0000-0000-0000-0000000000e1";
  await db.exec(`insert into auth.users (id, email) values ('${P}','p2acceso@portal.interno') on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values ('${P}','p2acceso','P2 Acceso','usuario',true) on conflict do nothing`);
  const desde = await p2hoy(1);
  r = await usuario(U.admin, P2_ASIGNAR, [[U.nuevo], null, h, desde]);
  ok(!r.error, "P2: admin asigna horario a empleado" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.admin, P2_ASIGNAR, [[P], null, h, desde]);
  ok(!r.error, "P2: admin asigna horario a otra persona" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.admin, "select * from public.horario_asignaciones");
  ok(r.rows.filter((x) => String(x.horario_id) === String(h)).length === 2, "P2: admin lee todas las asignaciones");
  r = await usuario(U.nuevo, "select * from public.horario_asignaciones");
  const propias = r.rows.filter((x) => String(x.horario_id) === String(h));
  ok(!r.error && propias.length === 1 && propias[0].perfil_id === U.nuevo, "P2: el empleado lee solo su asignación" + (r.error ? ": " + r.error : ""));
  ok(!r.rows.some((x) => x.perfil_id === P), "P2: el empleado no ve asignaciones ajenas");
  r = await usuario(U.admin, "select * from public.horario_asignaciones where perfil_id = $1", [P]);
  ok(r.rows.length === 1, "P2: admin lee asignaciones de cualquiera");
  r = await usuario(U.admin, `insert into public.horarios (nombre) values ('trucho P2') returning id`);
  ok(!!r.error, "P2: ni admin escribe horarios directo");
  r = await usuario(U.admin, `insert into public.horario_dias (horario_id, dia, entrada, salida) values (${h},1,'08:00','16:00')`);
  ok(!!r.error, "P2: ni admin escribe horario_dias directo");
  r = await usuario(U.admin, `insert into public.horario_asignaciones (perfil_id, horario_id, valid_from) values ('${U.admin}', ${h}, private.hoy_ar())`);
  ok(!!r.error, "P2: ni admin escribe horario_asignaciones directo");
  r = await usuario(U.admin, `insert into public.horario_excepciones (perfil_id, fecha, tipo) values ('${U.admin}', private.hoy_ar(), 'libre')`);
  ok(!!r.error, "P2: ni admin escribe horario_excepciones directo");
  r = await usuario(U.admin, `insert into public.feriados (fecha) values (private.hoy_ar())`);
  ok(!!r.error, "P2: ni admin escribe feriados directo");
  r = await usuario(U.nuevo, `update public.horarios set nombre = 'x' where id = ${h}`);
  ok(!!r.error || (await q("select nombre from public.horarios where id = $1", [h])).rows[0].nombre === "Presencia P2 acceso", "P2: el empleado no edita horarios");
  await db.exec(`delete from public.horario_asignaciones where horario_id = ${h}`);
}

// -- RPCs horario_* / feriado_*: anon e inactivos no; empleado común no; admin sí
{
  const h = await crearHorarioP2("Presencia P2 permisos");
  const desde = await p2hoy(1);
  const hoy = await p2hoy(0);
  const casos = [
    [P2_GUARDAR, [null, "Presencia P2 permisos RPC", 0, 0, null, null, false], (rr) => !!rr.error],
    [P2_DIAS, [h, [{ dia: 1, entrada: "08:00", salida: "16:00" }]], (rr) => !!rr.error],
    [P2_ARCHIVAR, [h], (rr) => !!rr.error],
    [P2_ASIGNAR, [[U.nuevo], null, h, desde], (rr) => !!rr.error],
    [P2_ASIGNAR_ANULAR, [U.nuevo, desde], (rr) => !!rr.error],
    [P2_EXCEPCION, [U.nuevo, hoy, "libre", null, null], (rr) => !!rr.error],
    [P2_EXCEPCION_BORRAR, [U.nuevo, hoy], (rr) => !!rr.error],
    [P2_FERIADO, [hoy, "Feriado P2"], (rr) => !!rr.error],
    [P2_FERIADO_BORRAR, [hoy], (rr) => !!rr.error],
  ];
  for (const [sql, params] of casos) {
    r = await como("anon", null, sql, params);
    ok(!!r.error, "P2: anon no puede " + sql.slice(0, 60));
    r = await usuario(U.inactivo, sql, params);
    ok(!!r.error, "P2: inactivo no puede " + sql.slice(0, 60));
    r = await usuario(U.nuevo, sql, params);
    ok(!!r.error, "P2: empleado común no puede " + sql.slice(0, 60));
  }
  // admin sí
  let a;
  a = await usuario(U.admin, P2_DIAS, [h, [{ dia: 1, entrada: "08:00", salida: "16:00" }]]);
  ok(!a.error, "P2: admin horario_dias_guardar" + (a.error ? ": " + a.error : ""));
  a = await usuario(U.admin, P2_ASIGNAR, [[U.nuevo], null, h, desde]);
  ok(!a.error, "P2: admin horario_asignar" + (a.error ? ": " + a.error : ""));
  const asignacion = (await q("select perfil_id, valid_from::text from public.horario_asignaciones where horario_id = $1 and perfil_id = $2 order by valid_from desc limit 1", [h, U.nuevo])).rows[0];
  a = await usuario(U.admin, P2_ASIGNAR_ANULAR, [U.nuevo, asignacion.valid_from]);
  ok(!a.error, "P2: admin horario_asignacion_anular" + (a.error ? ": " + a.error : ""));
  a = await usuario(U.admin, P2_EXCEPCION, [U.nuevo, hoy, "libre", null, null]);
  ok(!a.error, "P2: admin horario_excepcion_guardar" + (a.error ? ": " + a.error : ""));
  a = await usuario(U.admin, P2_EXCEPCION_BORRAR, [U.nuevo, hoy]);
  ok(!a.error, "P2: admin horario_excepcion_borrar" + (a.error ? ": " + a.error : ""));
  a = await usuario(U.admin, P2_FERIADO, [hoy, "Feriado P2"]);
  ok(!a.error, "P2: admin feriado_guardar" + (a.error ? ": " + a.error : ""));
  a = await usuario(U.admin, P2_FERIADO_BORRAR, [hoy]);
  ok(!a.error, "P2: admin feriado_borrar" + (a.error ? ": " + a.error : ""));
  a = await usuario(U.admin, P2_GUARDAR, [null, "Presencia P2 permisos RPC", 0, 0, null, null, false]);
  ok(!a.error, "P2: admin horario_guardar" + (a.error ? ": " + a.error : ""));
  const h2 = a.rows[0].id;
  a = await usuario(U.admin, P2_ARCHIVAR, [h2]);
  ok(!a.error, "P2: admin horario_archivar" + (a.error ? ": " + a.error : ""));
  await db.exec(`delete from public.horario_asignaciones where horario_id = ${h}`);
}

// -- horario_asignar con perfiles[] (5 de una) y con area_id; desde en el futuro respeta la fecha
{
  const h = await crearHorarioP2("Presencia P2 grupo");
  const ids = [1, 2, 3, 4, 5].map((n) => `00000000-0000-0000-0000-0000000000a${n}`);
  for (let i = 0; i < ids.length; i++) {
    await db.exec(`insert into auth.users (id, email) values ('${ids[i]}','p2a${i}@portal.interno') on conflict do nothing`);
    await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values ('${ids[i]}','p2a${i}','P2 A${i}','usuario',true) on conflict do nothing`);
  }
  const desdeFuturo = await p2hoy(15);
  r = await usuario(U.admin, P2_ASIGNAR, [ids, null, h, desdeFuturo]);
  ok(!r.error, "P2: horario_asignar con perfiles[] no rompe" + (r.error ? ": " + r.error : ""));
  let filas = (await q("select perfil_id, valid_from::text, valid_to::text, horario_id from public.horario_asignaciones where perfil_id = any($1::uuid[])", [ids])).rows;
  ok(filas.length === 5, "P2: horario_asignar asigna 5 personas de una");
  ok(filas.every((x) => x.valid_from === desdeFuturo && x.valid_to === null && String(x.horario_id) === String(h)), "P2: desde en el futuro respeta la fecha");
  ok(filas.every((x) => ids.includes(x.perfil_id)), "P2: perfiles[] a nombre de cada persona");
  await q("delete from public.horario_asignaciones where perfil_id = any($1::uuid[])", [ids]);

  // por area entera
  const area = (await q("insert into public.areas (nombre) values ('Presencia P2 area') returning id")).rows[0].id;
  for (const id of ids) await db.exec(`insert into public.perfil_areas (perfil_id, area_id) values ('${id}', ${area}) on conflict do nothing`);
  r = await usuario(U.admin, P2_ASIGNAR, [null, area, h, desdeFuturo]);
  ok(!r.error, "P2: horario_asignar con area_id no rompe" + (r.error ? ": " + r.error : ""));
  filas = (await q("select perfil_id, valid_from::text, horario_id from public.horario_asignaciones where perfil_id = any($1::uuid[])", [ids])).rows;
  ok(filas.length === 5 && filas.every((x) => x.valid_from === desdeFuturo), "P2: horario_asignar por area_id asigna a todos desde la fecha");
}

// -- horario_asignar cierra la anterior (valid_to = desde, exclusivo '[)'); una sola vigente; contiguas sí, solapadas no
{
  const h1 = await crearHorarioP2("Presencia P2 cierre 1");
  const h2 = await crearHorarioP2("Presencia P2 cierre 2");
  const P = "00000000-0000-0000-0000-0000000000b1";
  await db.exec(`insert into auth.users (id, email) values ('${P}','p2b1@portal.interno') on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values ('${P}','p2b1','P2 B1','usuario',true) on conflict do nothing`);
  const hoy = await p2hoy(0);
  const desdeAntes = await p2hoy(-30);
  const desde = await p2hoy(10);
  r = await usuario(U.admin, P2_ASIGNAR, [[P], null, h1, desdeAntes]);
  ok(!r.error, "P2: primera asignación entra" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.admin, P2_ASIGNAR, [[P], null, h2, desde]);
  ok(!r.error, "P2: segunda asignación entra" + (r.error ? ": " + r.error : ""));
  const filas = (await q("select perfil_id, horario_id, valid_from::text, valid_to::text from public.horario_asignaciones where perfil_id = $1 order by valid_from", [P])).rows;
  ok(filas.length === 2, "P2: dos asignaciones con historial, no se borra la anterior");
  const anterior = filas[0];
  const nueva = filas[1];
  ok(anterior.valid_to === desde && nueva.valid_from === desde, "P2: horario_asignar cierra la anterior con valid_to = desde");
  ok(nueva.valid_from === anterior.valid_to, "P2: contiguas con valid_to exclusivo + valid_from siguiente");
  ok(anterior.valid_to !== anterior.valid_from, "P2: no se crean rangos vacíos");
}

// Contiguas sí / solapadas no (nivel base, rango '[)')
{
  const h = await crearHorarioP2("Presencia P2 rangos");
  const P = "00000000-0000-0000-0000-0000000000c1";
  await db.exec(`insert into auth.users (id, email) values ('${P}','p2c1@portal.interno') on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values ('${P}','p2c1','P2 C1','usuario',true) on conflict do nothing`);
  // contiguas
  await db.exec(`insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to) values ('${P}', ${h}, date '2026-12-01', date '2026-12-15'), ('${P}', ${h}, date '2026-12-15', date '2026-12-30')`);
  ok((await q("select perfil_id from public.horario_asignaciones where perfil_id = $1", [P])).rows.length === 2, "P2: dos contiguas entran (valid_to = siguiente valid_from, '[)')");
  await db.exec(`delete from public.horario_asignaciones where perfil_id = '${P}'`);
  // solapadas
  await db.exec(`insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to) values ('${P}', ${h}, date '2026-12-01', date '2026-12-15')`);
  r = await q(`insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to) values ('${P}', ${h}, date '2026-12-14', date '2026-12-30')`);
  ok(!!r.error, "P2: dos asignaciones solapadas del mismo perfil fallan");
  r = await q(`insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to) values ('${P}', ${h}, date '2026-12-05', date '2026-12-10')`);
  ok(!!r.error, "P2: una asignación contenida en otra solapada falla");
  r = await q(`insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to) values ('${P}', ${h}, date '2026-12-01', null)`);
  ok(!!r.error, "P2: una infinita solapada con la cerrada falla");
}

// -- horario_dias exige salida > entrada; dia 1-7; unique por dia
{
  const h = await crearHorarioP2("Presencia P2 dias");
  r = await usuario(U.admin, P2_DIAS, [h, [{ dia: 1, entrada: "08:00", salida: "08:00" }]]);
  ok(!!r.error, "P2: horario_dias exige salida > entrada (iguales)");
  r = await usuario(U.admin, P2_DIAS, [h, [{ dia: 1, entrada: "16:00", salida: "08:00" }]]);
  ok(!!r.error, "P2: horario_dias exige salida > entrada (salida menor)");
  r = await usuario(U.admin, P2_DIAS, [h, [{ dia: 0, entrada: "08:00", salida: "16:00" }]]);
  ok(!!r.error, "P2: horario_dias dia no puede ser 0");
  r = await usuario(U.admin, P2_DIAS, [h, [{ dia: 8, entrada: "08:00", salida: "16:00" }]]);
  ok(!!r.error, "P2: horario_dias dia no puede ser 8");
  r = await usuario(U.admin, P2_DIAS, [h, [{ dia: 1, entrada: "08:00", salida: "16:00" }, { dia: 1, entrada: "09:00", salida: "17:00" }]]);
  ok(!!r.error, "P2: horario_dias no repite el mismo dia");
  r = await usuario(U.admin, P2_DIAS, [h, [{ dia: 1, entrada: "08:00", salida: "16:00" }, { dia: 3, entrada: "09:00", salida: "17:00" }]]);
  ok(!r.error, "P2: horario_dias guarda días válidos" + (r.error ? ": " + r.error : ""));
  ok((await q("select dia from public.horario_dias where horario_id = $1 order by dia", [h])).rows.length === 2, "P2: reemplaza los días del horario");
}

// -- horario_excepciones: tipos, unicidad por perfil+fecha, entrada/salida en 'trabaja'
{
  const hoy = await p2hoy(0);
  const P = U.nuevo;
  r = await usuario(U.admin, P2_EXCEPCION, [P, hoy, "otro", null, null]);
  ok(!!r.error, "P2: excepción rechaza tipo desconocido");
  r = await usuario(U.admin, P2_EXCEPCION, [P, hoy, "trabaja", null, null]);
  ok(!!r.error, "P2: excepción 'trabaja' exige entrada/salida");
  r = await usuario(U.admin, P2_EXCEPCION, [P, hoy, "trabaja", "12:00", "08:00"]);
  ok(!!r.error, "P2: excepción 'trabaja' exige salida > entrada");
  r = await usuario(U.admin, P2_EXCEPCION, [P, hoy, "trabaja", "08:00", "12:00"]);
  ok(!r.error, "P2: excepción 'trabaja' con entrada/salida entra" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.admin, P2_EXCEPCION, [P, hoy, "libre", null, null]);
  ok(!r.error, "P2: re-guardar la excepción del día la actualiza" + (r.error ? ": " + r.error : ""));
  const filas = (await q("select tipo, entrada, salida from public.horario_excepciones where perfil_id = $1 and fecha = $2", [P, hoy])).rows;
  ok(filas.length === 1 && filas[0].tipo === "libre", "P2: una excepción por persona y fecha");
  r = await usuario(U.admin, P2_EXCEPCION_BORRAR, [P, hoy]);
  ok(!r.error, "P2: horario_excepcion_borrar no rompe" + (r.error ? ": " + r.error : ""));
  ok((await q("select fecha from public.horario_excepciones where perfil_id = $1 and fecha = $2", [P, hoy])).rows.length === 0, "P2: horario_excepcion_borrar borra");
}

// -- presencia_latida: coordenadas fuera de horario se descartan; en horario se guardan
async function p2ProgramarHoyTodo() {
  const h = await crearHorarioP2("Presencia P2 jornada " + Math.random().toString(36).slice(2, 8));
  const dias = [1, 2, 3, 4, 5, 6, 7].map((dia) => ({ dia, entrada: "00:00", salida: "23:59:59" }));
  const r = await usuario(U.admin, P2_DIAS, [h, dias]);
  if (r.error) throw new Error("p2ProgramarHoyTodo: " + r.error);
  return h;
}
{
  const EMP2 = U.nuevo;
  await db.exec(`delete from public.presencia_sesiones where perfil_id = '${EMP2}'`);
  await q("delete from public.horario_asignaciones where perfil_id = $1", [EMP2]);
  const h = await p2ProgramarHoyTodo();
  r = await usuario(U.admin, P2_ASIGNAR, [[EMP2], null, h, await p2hoy(-1)]);
  ok(!r.error, "P2: asigna horario vigente para probar coordenadas" + (r.error ? ": " + r.error : ""));

  // en horario
  let s = await usuario(EMP2, P2_LATIDA, [true, -34.6, -58.4]);
  ok(!s.error, "P2: presencia_latida en horario no rompe" + (s.error ? ": " + s.error : ""));
  ok(s.rows[0].lat === -34.6 && s.rows[0].lng === -58.4 && s.rows[0].fuente === "gps", "P2: en horario las coordenadas se guardan (fuente gps)");
  // cortar sesión para probar fuera de horario
  await db.exec(`delete from public.presencia_sesiones where perfil_id = '${EMP2}'`);
  // fuera de horario: sin horario_dias ese día (no hay horario esa ventana); reemplazar por ventana que no incluye ahora
  // vaciar dias del horario vigente y poner solo un dia que no sea hoy -> "no schedule that day"
  const asignacion = (await q("select horario_id from public.horario_asignaciones where perfil_id = $1 order by valid_from desc limit 1", [EMP2])).rows[0];
  const diaHoy = (await q(`select extract(isodow from (now() at time zone 'America/Argentina/Buenos_Aires'))::int as dia`)).rows[0].dia;
  const diaOtro = (diaHoy % 7) + 1;
  const seteo = await usuario(U.admin, P2_DIAS, [asignacion.horario_id, [{ dia: diaOtro, entrada: "00:00", salida: "23:59:59" }]]);
  ok(!seteo.error, "P2: se reemplazan los días para dejar fuera de horario" + (seteo.error ? ": " + seteo.error : ""));
  s = await usuario(EMP2, P2_LATIDA, [true, -34.6, -58.4]);
  ok(!s.error, "P2: presencia_latida fuera de horario no rompe" + (s.error ? ": " + s.error : ""));
  ok(s.rows[0].lat === null && s.rows[0].lng === null, "P2: fuera de horario las coordenadas quedan null");
  ok(s.rows[0].fuente !== "gps", "P2: fuera de horario no se pasa a fuente gps");
  // ...y con una ventana que no incluye la hora actual
  const ahoraMin = (await q(`select extract(hour from (now() at time zone 'America/Argentina/Buenos_Aires'))::int * 60 + extract(minute from (now() at time zone 'America/Argentina/Buenos_Aires'))::int as m`)).rows[0].m;
  let a, b;
  if (ahoraMin >= 60) { a = ahoraMin - 60; b = ahoraMin - 30; } else { a = ahoraMin + 30; b = ahoraMin + 60; }
  const fmt = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const seteo2 = await usuario(U.admin, P2_DIAS, [asignacion.horario_id, [{ dia: diaHoy, entrada: fmt(a), salida: fmt(b) }]]);
  ok(!seteo2.error, "P2: ventana que no incluye la hora actual" + (seteo2.error ? ": " + seteo2.error : ""));
  await db.exec(`delete from public.presencia_sesiones where perfil_id = '${EMP2}'`);
  s = await usuario(EMP2, P2_LATIDA, [true, -34.6, -58.4]);
  ok(s.rows[0].lat === null && s.rows[0].lng === null && s.rows[0].fuente !== "gps", "P2: fuera de la ventana [entrada - tol, salida + tol] se descartan coordenadas");
  await db.exec(`delete from public.presencia_sesiones where perfil_id = '${EMP2}'`);
}

// -- parked Task 1: corte por cambio de día calendario AR con hueco <120 s
{
  const EMP3 = U.nuevo;
  await db.exec(`delete from public.presencia_sesiones where perfil_id = '${EMP3}'`);
  const vAhora = "2026-12-07T03:00:10Z"; // 2026-12-07 00:00:10 en AR
  const vLast = "2026-12-07T02:59:50Z";  // 2026-12-06 23:59:50 en AR; hueco = 20 s
  await db.exec(`insert into public.presencia_sesiones (perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at, active_seconds, inactive_seconds)
    values ('${EMP3}', timestamptz '${vLast}' - interval '1 hour', null, timestamptz '${vLast}', timestamptz '${vLast}', 0, 0)`);
  const originalId = (await q("select id from public.presencia_sesiones where perfil_id = $1", [EMP3])).rows[0].id;

  let renombrada = false;
  let creada = false;
  try {
    await db.exec("alter function pg_catalog.now() rename to p2_now_real");
    renombrada = true;
    await db.exec(`create function pg_catalog.now() returns timestamptz language sql stable as $$ select timestamptz '${vAhora}' $$`);
    creada = true;
    const antes = (await q(`select (timestamptz '${vLast}' at time zone 'America/Argentina/Buenos_Aires')::date::text as dia_antes, (timestamptz '${vAhora}' at time zone 'America/Argentina/Buenos_Aires')::date::text as dia_ahora, extract(epoch from (timestamptz '${vAhora}' - timestamptz '${vLast}')) as hueco`)).rows[0];
    ok(Number(antes.hueco) <= 120, "P2: calendar-day setup tiene hueco <120 s");
    ok(antes.dia_antes !== antes.dia_ahora, "P2: calendar-day setup cruza día AR (no es el caso >120 s)");
    ok(antes.dia_antes === "2026-12-06" && antes.dia_ahora === "2026-12-07", "P2: last_heartbeat_at queda en el día AR anterior");

    const r2 = await usuario(EMP3, P2_LATIDA, [true, null, null]);
    ok(!r2.error, "P2: presencia_latida no rompe con cambio de día" + (r2.error ? ": " + r2.error : ""));
    ok(String(r2.rows[0].id) !== String(originalId), "P2: cambio de día calendario cierra y reabre con hueco <120 s");
    ok(r2.rows[0].active_seconds === 0 && r2.rows[0].inactive_seconds === 0, "P2: la sesión nueva arranca en 0 sin contar el hueco");
    const cerrada = (await q("select ended_at, last_heartbeat_at from public.presencia_sesiones where id = $1", [originalId])).rows[0];
    ok(!!(cerrada && String(cerrada.ended_at) === String(cerrada.last_heartbeat_at)), "P2: la anterior cierra con ended_at = last_heartbeat_at");
    const nueva = (await q("select id from public.presencia_sesiones where perfil_id = $1 and ended_at is null order by id desc limit 1", [EMP3])).rows[0];
    ok(nueva && String(nueva.id) === String(r2.rows[0].id), "P2: la sesión nueva queda abierta");
  } finally {
    if (creada) await db.exec("drop function pg_catalog.now()");
    if (renombrada) await db.exec("alter function pg_catalog.p2_now_real() rename to now");
  }
  await db.exec(`delete from public.presencia_sesiones where perfil_id = '${EMP3}'`);
}

// =====================================================================
// Presencia Task 6: presencia_diaria + presencia_guardar_diaria + presencia_reporte
// =====================================================================
await hasta("presencia_diaria");

const P6_GUARDAR = "select public.presencia_guardar_diaria($1::jsonb)";
const P6_REPORTE = "select * from public.presencia_reporte($1::date,$2::date)";

function filaDiariaP6(perfilId, fecha, minutosTotal = 60) {
  return {
    perfil_id: perfilId,
    fecha,
    minutos_total: minutosTotal,
    minutos_activo: minutosTotal,
    minutos_inactivo: 0,
    minutos_esperados: 480,
    primera_vista: `${fecha}T11:00:00Z`,
    ultima_vista: `${fecha}T12:00:00Z`,
    estado: "incompleto",
    cumplimiento_pct: 12,
  };
}

// -- tabla con RLS; escritura solo por RPC; lectura propia o admin
{
  const hoyP6 = await p2hoy(0);
  await db.exec(`delete from public.presencia_diaria where fecha = '${hoyP6}'::date`);

  // anon no puede nada
  r = await como("anon", null, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.nuevo, hoyP6)])]);
  ok(!!r.error, "P6: anon no ejecuta presencia_guardar_diaria");
  r = await como("anon", null, P6_REPORTE, [hoyP6, hoyP6]);
  ok(!!r.error, "P6: anon no ejecuta presencia_reporte");
  r = await como("anon", null, "select perfil_id from public.presencia_diaria");
  ok(!!r.error, "P6: anon no lee presencia_diaria");
  ok((await como("anon", null, "select perfil_id from public.presencia_diaria")).rows.length === 0, "P6: anon no ve filas");

  // inactivo no
  r = await usuario(U.inactivo, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.inactivo, hoyP6)])]);
  ok(!!r.error, "P6: inactivo no ejecuta presencia_guardar_diaria");
  r = await usuario(U.inactivo, P6_REPORTE, [hoyP6, hoyP6]);
  ok(!!r.error, "P6: inactivo no ejecuta presencia_reporte");

  // no admin: solo filas suyas
  r = await usuario(U.nuevo, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.admin, hoyP6)])]);
  ok(!!r.error, "P6: no admin no puede guardar filas ajenas");
  ok(
    !(await q("select perfil_id from public.presencia_diaria where fecha = $1::date", [hoyP6])).rows.some((x) => x.perfil_id === U.admin),
    "P6: el intento ajeno no dejó nada",
  );
  r = await usuario(U.nuevo, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.nuevo, hoyP6)])]);
  ok(!!r.error?.includes("no_autorizado"), "P6: no admin NO puede persistir ni sus filas (admin-only)" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.nuevo, hoyP6)])]);
  ok(!r.error, "P6: admin sí persiste la fila de un empleado" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.nuevo, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.nuevo, hoyP6), filaDiariaP6(U.admin, hoyP6)])]);
  ok(!!r.error, "P6: no admin no mezcla sus filas con ajenas");

  // lectura: propio o admin
  ok((await usuario(U.nuevo, "select perfil_id from public.presencia_diaria")).rows.length === 1, "P6: empleado lee lo suyo");
  const vistaAjena = (await usuario(U.nuevo, "select perfil_id from public.presencia_diaria")).rows;
  ok(!vistaAjena.some((x) => x.perfil_id === U.admin), "P6: empleado no ve ajenos");
  ok((await usuario(U.admin, "select perfil_id from public.presencia_diaria")).rows.length >= 1, "P6: admin lee todo");

  // admin: cualquier fila + upsert
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.admin, hoyP6, 240), filaDiariaP6(U.nuevo, hoyP6, 120)])]);
  ok(!r.error, "P6: admin guarda filas de cualquiera" + (r.error ? ": " + r.error : ""));
  ok(
    (await q("select minutos_total from public.presencia_diaria where perfil_id = $1::uuid and fecha = $2::date", [U.nuevo, hoyP6])).rows[0].minutos_total === 120,
    "P6: upsert por (perfil_id, fecha); admin pisa la fila propia de otro",
  );
  ok((await usuario(U.nuevo, "select perfil_id from public.presencia_diaria")).rows.length === 1, "P6: la fila del empleado quedó");

  // nadie escribe directo
  r = await usuario(U.admin, "insert into public.presencia_diaria (perfil_id, fecha) values ($1::uuid, $2::date)", [U.admin, await p2hoy(1)]);
  ok(!!r.error, "P6: ni admin inserta directo");
  r = await usuario(U.nuevo, "update public.presencia_diaria set minutos_total = 1", []);
  ok(!!r.error, "P6: ni propio update directo");
  r = await usuario(U.admin, "delete from public.presencia_diaria", []);
  ok(!!r.error, "P6: ni admin borra directo");

  // presencia_reporte: solo admin; datos de perfil; rango
  r = await usuario(U.nuevo, P6_REPORTE, [hoyP6, hoyP6]);
  ok(!!r.error, "P6: no admin no ejecuta presencia_reporte");
  r = await usuario(U.admin, P6_REPORTE, [hoyP6, hoyP6]);
  ok(!r.error, "P6: admin ejecuta presencia_reporte" + (r.error ? ": " + r.error : ""));
  const rep = (r.rows ?? []).find((x) => String(x.perfil_id) === U.admin);
  ok(!!rep, "P6: reporte trae la fila");
  ok(rep && typeof rep.usuario === "string" && typeof rep.nombre === "string" && typeof rep.rol === "string", "P6: datos de perfil");
  ok(rep && Number(rep.minutos_total) === 240 && rep.estado === "incompleto", "P6: valores de presencia_diaria en el reporte");
  r = await usuario(U.admin, P6_REPORTE, [hoyP6, await p2hoy(-1)]);
  ok(!!r.error, "P6: rango invertido rechazado");

  // validación
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([{ ...filaDiariaP6(U.admin, hoyP6), minutos_total: -1 }])]);
  ok(!!r.error, "P6: minutos negativos rechazados");
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([{ ...filaDiariaP6(U.admin, hoyP6), estado: "otro" }])]);
  ok(!!r.error, "P6: estado desconocido rechazado");
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([{ ...filaDiariaP6(U.admin, hoyP6), cumplimiento_pct: 101 }])]);
  ok(!!r.error, "P6: cumplimiento >100 rechazado");
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([{ ...filaDiariaP6(U.admin, hoyP6), cumplimiento_pct: null }])]);
  ok(!r.error, "P6: cumplimiento null (sin esperados) entra");
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([{ ...filaDiariaP6(U.admin, hoyP6), fecha: "2026-13-01" }])]);
  ok(!!r.error, "P6: fecha inválida rechazada");
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([{ ...filaDiariaP6(U.admin, hoyP6), perfil_id: "no-es-uuid" }])]);
  ok(!!r.error, "P6: perfil_id inválido rechazado");
  r = await usuario(U.admin, P6_GUARDAR, ["{}"]);
  ok(!!r.error, "P6: p_filas no array rechazado");
  r = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([])]);
  ok(!r.error, "P6: lote vacío no rompe");
}

// =====================================================================
// Final review: ola de seguridad Presencia (migración 20261208120000)
// Los tres bloques históricos autorizados ya probaron sus reglas nuevas;
// acá se agregan aislamiento entre perfiles y día efectivo para coordenadas.
// =====================================================================

// F1: con dos perfiles con sesiones >90 días, el intento no-admin no purga a nadie.
{
  await db.exec(`insert into public.presencia_sesiones (perfil_id, started_at, ended_at, last_heartbeat_at)
    values ('${U.nuevo}', now() - interval '92 days', now() - interval '92 days' + interval '1 hour', now() - interval '92 days' + interval '1 hour'),
           ('${U.admin}', now() - interval '92 days', now() - interval '92 days' + interval '1 hour', now() - interval '92 days' + interval '1 hour')`);
  const viejas = async () => (await q("select id from public.presencia_sesiones where started_at < now() - interval '91 days' and perfil_id = any($1::uuid[])", [[U.nuevo, U.admin]])).rows.length;
  const antes = await viejas();
  const denegado = await usuario(U.nuevo, PRE_LIMPIAR);
  ok(!!denegado.error?.includes("no_autorizado"), "F1: gate no-admin recibe no_autorizado al intentar limpiar");
  ok(antes >= 2 && (await viejas()) === antes, "F1: gate no-admin no purga sesiones de dos perfiles");
  const permitido = await usuario(U.admin, PRE_LIMPIAR);
  ok(!permitido.error && (await viejas()) === 0, "F1: admin sí ejecuta la purga global posterior");
}

// F4: misma IP, dos cachés independientes; nadie lee ni pisa la del otro.
{
  const ipF4 = "198.51.100.77";
  await q("delete from public.presencia_ips where ip = $1", [ipF4]);
  let rr = await usuario(U.nuevo, PRE_IP_GUARDAR, [ipF4, "Cache Empleado", null, "AR", -30.1, -60.1]);
  ok(!rr.error, "F4: empleado guarda su propia caché");
  rr = await usuario(U.admin, PRE_IP_LEER, [ipF4]);
  ok(!rr.error && rr.rows.length === 0, "F4: admin no puede leer la entrada del empleado");
  rr = await usuario(U.admin, PRE_IP_GUARDAR, [ipF4, "Cache Admin", null, "AR", -31.1, -61.1]);
  ok(!rr.error, "F4: admin escribe una entrada separada para la misma IP");
  const propia = await usuario(U.nuevo, PRE_IP_LEER, [ipF4]);
  const admin = await usuario(U.admin, PRE_IP_LEER, [ipF4]);
  ok(propia.rows[0]?.ciudad === "Cache Empleado" && admin.rows[0]?.ciudad === "Cache Admin", "F4: escritura cruzada no pisa la caché del otro perfil");
  const cantidad = await q("select perfil_id from public.presencia_ips where ip = $1", [ipF4]);
  ok(cantidad.rows.length === 2 && new Set(cantidad.rows.map((x) => x.perfil_id)).size === 2, "F4: unicidad efectiva por (perfil_id, ip)");
}

// F5: persistencia diaria admin-only, sin fila residual tras el intento no-admin.
{
  const fechaF5 = await p2hoy(20);
  await q("delete from public.presencia_diaria where perfil_id = $1 and fecha = $2", [U.nuevo, fechaF5]);
  let rr = await usuario(U.nuevo, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.nuevo, fechaF5)])]);
  ok(!!rr.error?.includes("no_autorizado"), "F5: no-admin recibe no_autorizado al persistir su propia fila");
  ok((await q("select perfil_id from public.presencia_diaria where perfil_id = $1 and fecha = $2", [U.nuevo, fechaF5])).rows.length === 0, "F5: intento no-admin no persiste nada");
  rr = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([filaDiariaP6(U.nuevo, fechaF5)])]);
  ok(!rr.error && (await q("select perfil_id from public.presencia_diaria where perfil_id = $1 and fecha = $2", [U.nuevo, fechaF5])).rows.length === 1, "F5: admin persiste la misma fila");
}

// G: helper de horario, coordenadas, topes de texto, cierres sin hueco, en_curso y calculado_en.
// Los perfiles se crean y se ACTIVAN a mano (el alta por auth.users los deja inactivos).
{
  const crearActivo = async (id, usuarioNombre) => {
    await db.exec(`insert into auth.users (id, email) values ('${id}','${usuarioNombre}@portal.interno') on conflict do nothing`);
    await db.exec(`update public.perfiles set activo = true, usuario = '${usuarioNombre}' where id = '${id}'`);
  };
  const G1 = "00000000-0000-0000-0000-0000000000e1";
  const G2 = "00000000-0000-0000-0000-0000000000e2";
  const G3 = "00000000-0000-0000-0000-0000000000e3";
  await crearActivo(G1, "presenciag1");
  await crearActivo(G2, "presenciag2");
  await crearActivo(G3, "presenciag3");
  // Los bloques F8 y A (más abajo) crean sus perfiles con "on conflict do nothing", pero el alta
  // en auth.users los deja inactivos y todas sus RPC darían no_autorizado: se crean y activan acá.
  await crearActivo("00000000-0000-0000-0000-0000000000f8", "presenciaf8");
  await crearActivo("00000000-0000-0000-0000-0000000000f9", "presenciaf9");
  const hoyG = await p2hoy(0);
  await q("delete from public.feriados where fecha = $1", [hoyG]);
  const enAr = async (hhmm) => (await q("select (($1::date + $2::time) at time zone 'America/Argentina/Buenos_Aires')::text as t", [hoyG, hhmm])).rows[0].t;
  const enHorarioG = async (perfil, hhmm) => (await q("select private.presencia_en_horario($1::uuid, $2::timestamptz) as v", [perfil, await enAr(hhmm)])).rows[0].v;
  const diaIso = (await q("select extract(isodow from $1::date)::int as d", [hoyG])).rows[0].d;

  // el helper no es ejecutable por usuarios
  ok(!!(await usuario(G1, "select private.presencia_en_horario($1::uuid, now())", [G1])).error, "G: el helper de horario no es ejecutable por authenticated");

  // ventana 10:00–12:00 con tolerancias 30 (llegada) y 15 (salida)
  let rr = await usuario(U.admin, P2_GUARDAR, [null, "Presencia G tolerancias", 30, 15, null, null, false]);
  const hG = rr.rows[0].id;
  await usuario(U.admin, P2_DIAS, [hG, [{ dia: diaIso, entrada: "10:00", salida: "12:00" }]]);
  rr = await usuario(U.admin, P2_ASIGNAR, [[G2], null, hG, await p2hoy(-1)]);
  ok(!rr.error, "G: asigna el horario con tolerancias" + (rr.error ? ": " + rr.error : ""));
  ok((await enHorarioG(G2, "09:29")) === false && (await enHorarioG(G2, "09:30")) === true, "G: el límite de llegada incluye la tolerancia (inclusivo)");
  ok((await enHorarioG(G2, "12:15")) === true && (await enHorarioG(G2, "12:16")) === false, "G: el límite de salida incluye la tolerancia (inclusivo)");
  ok((await enHorarioG(G3, "11:00")) === false, "G: sin asignación ni excepción no está en horario");

  // excepción 'trabaja': pisa la ventana y hereda las tolerancias de la asignación vigente
  await usuario(U.admin, P2_EXCEPCION, [G2, hoyG, "trabaja", "14:00", "16:00"]);
  ok((await enHorarioG(G2, "11:00")) === false && (await enHorarioG(G2, "13:30")) === true && (await enHorarioG(G2, "13:29")) === false && (await enHorarioG(G2, "16:15")) === true,
    "G: la excepción trabaja pisa al horario fijo y hereda las tolerancias");
  await usuario(U.admin, P2_EXCEPCION, [G3, hoyG, "trabaja", "14:00", "16:00"]);
  ok((await enHorarioG(G3, "13:59")) === false && (await enHorarioG(G3, "14:00")) === true && (await enHorarioG(G3, "16:01")) === false, "G: la excepción trabaja sin asignación no tiene tolerancias");
  await usuario(U.admin, P2_EXCEPCION, [G2, hoyG, "libre", null, null]);
  ok((await enHorarioG(G2, "11:00")) === false, "G: excepción libre → no está en horario");
  await usuario(U.admin, P2_EXCEPCION_BORRAR, [G2, hoyG]);
  ok((await enHorarioG(G2, "11:00")) === true, "G: sin excepción vuelve al horario fijo");
  await usuario(U.admin, P2_FERIADO, [hoyG, "Feriado G inventado"]);
  ok((await enHorarioG(G2, "11:00")) === false && (await enHorarioG(G3, "15:00")) === false, "G: el feriado global pisa todo");
  await usuario(U.admin, P2_FERIADO_BORRAR, [hoyG]);
  await usuario(U.admin, P2_EXCEPCION_BORRAR, [G3, hoyG]);

  // iniciar: coordenadas inválidas se descartan sin romper (G1 con jornada de todo el día)
  const hTodo = await p2ProgramarHoyTodo();
  await usuario(U.admin, P2_ASIGNAR, [[G1], null, hTodo, await p2hoy(-1)]);
  const lat = (r) => r.rows[0]?.lat;
  rr = await usuario(G1, PRE_INICIAR, ["1.2.3.4", "Ciudad", null, "AR", 95, -58, "gps"]);
  ok(!rr.error && lat(rr) === null && rr.rows[0].lng === null && rr.rows[0].fuente === "ip", "G: iniciar descarta latitud fuera de rango y la fuente baja a ip");
  rr = await usuario(G1, PRE_INICIAR, [null, null, null, null, -34.6, null, "gps"]);
  ok(!rr.error && lat(rr) === null && rr.rows[0].fuente === "ninguna", "G: iniciar descarta coordenadas incompletas");
  rr = await usuario(G1, PRE_INICIAR, [null, null, null, null, -34.6, -200, "gps"]);
  ok(!rr.error && lat(rr) === null, "G: iniciar descarta longitud fuera de rango");
  rr = await usuario(G1, PRE_INICIAR, [null, null, null, null, -34.6, -58.4, "gps"]);
  ok(!rr.error && lat(rr) === -34.6 && rr.rows[0].fuente === "gps", "G: iniciar guarda coordenadas válidas en horario");
  rr = await usuario(G1, PRE_LATIDA, [true, 123, -58.4]);
  ok(!rr.error && lat(rr) === -34.6, "G: latida con latitud fuera de rango no pisa la ubicación ni rompe");
  rr = await usuario(G1, PRE_LATIDA, [true, -34.7, null]);
  ok(!rr.error && lat(rr) === -34.6, "G: latida con coordenadas incompletas no pisa la ubicación");

  // topes de texto
  rr = await usuario(G1, PRE_INICIAR, ["9".repeat(100), "c".repeat(300), "p".repeat(300), "x".repeat(300), null, null, "ip"]);
  ok(!rr.error && rr.rows[0].ip.length === 64 && rr.rows[0].ciudad.length === 120 && rr.rows[0].provincia.length === 120 && rr.rows[0].pais.length === 120, "G: iniciar acota ip y textos de ubicación");
  rr = await usuario(G1, PRE_IP_GUARDAR, ["8".repeat(100), "c".repeat(300), null, null, 95, -58]);
  ok(!rr.error, "G: ip_guardar acota sin romper");
  const ipG = (await q("select ip, ciudad, lat from public.presencia_ips where perfil_id = $1 and ip like '8888%'", [G1])).rows[0];
  ok(ipG && ipG.ip.length === 64 && ipG.ciudad.length === 120 && ipG.lat === null, "G: ip_guardar acota textos y descarta coordenadas fuera de rango");
  ok(!!(await q("insert into public.presencia_ips (ip) values ('7.7.7.7')")).error, "G: una fila nueva de presencia_ips sin perfil_id es rechazada");

  // cierre de una abierta sin latidos: termina en el último latido; fresca, en ahora
  await q("delete from public.presencia_sesiones where perfil_id = $1", [G1]);
  await usuario(G1, PRE_INICIAR, iniciarArgs);
  await q("update public.presencia_sesiones set started_at = now() - interval '3 hours', last_heartbeat_at = now() - interval '2 hours' where perfil_id = $1 and ended_at is null", [G1]);
  await usuario(G1, PRE_INICIAR, iniciarArgs);
  let cierre = (await q("select ended_at, last_heartbeat_at from public.presencia_sesiones where perfil_id = $1 and ended_at is not null order by id desc limit 1", [G1])).rows[0];
  ok(cierre && String(cierre.ended_at) === String(cierre.last_heartbeat_at), "G: iniciar cierra la abierta sin latidos en su último latido");
  await q("update public.presencia_sesiones set started_at = now() - interval '1 hour', last_heartbeat_at = now() - interval '30 seconds' where perfil_id = $1 and ended_at is null", [G1]);
  await usuario(G1, PRE_CERRAR);
  cierre = (await q("select (ended_at > last_heartbeat_at) as despues from public.presencia_sesiones where perfil_id = $1 and ended_at is not null order by id desc limit 1", [G1])).rows[0];
  ok(cierre?.despues === true, "G: cerrar con latido fresco termina en ahora");
  await usuario(G1, PRE_INICIAR, iniciarArgs);
  await q("update public.presencia_sesiones set started_at = now() - interval '3 hours', last_heartbeat_at = now() - interval '2 hours' where perfil_id = $1 and ended_at is null", [G1]);
  await usuario(G1, PRE_CERRAR);
  cierre = (await q("select ended_at, last_heartbeat_at from public.presencia_sesiones where perfil_id = $1 and ended_at is not null order by id desc limit 1", [G1])).rows[0];
  ok(cierre && String(cierre.ended_at) === String(cierre.last_heartbeat_at), "G: cerrar una abierta sin latidos la termina en su último latido");

  // presencia_diaria: en_curso y calculado_en lo pone la base
  const filaEc = { ...filaDiariaP6(G1, hoyG, 120), estado: "en_curso", cumplimiento_pct: null, calculado_en: "2000-01-01T00:00:00Z" };
  rr = await usuario(U.admin, P6_GUARDAR, [JSON.stringify([filaEc])]);
  ok(!rr.error, "G: guardar_diaria acepta el estado en_curso con cumplimiento null" + (rr.error ? ": " + rr.error : ""));
  rr = await usuario(U.admin, "select estado, cumplimiento_pct, (calculado_en > now() - interval '1 minute') as reciente from public.presencia_diaria where perfil_id = $1 and fecha = $2", [G1, hoyG]);
  ok(rr.rows[0]?.estado === "en_curso" && rr.rows[0]?.cumplimiento_pct === null && rr.rows[0]?.reciente === true, "G: calculado_en lo pone la base (ignora el del cliente) y el admin lo lee");
  rr = await usuario(U.admin, P6_REPORTE, [hoyG, hoyG]);
  ok(!rr.error && rr.rows.some((x) => x.perfil_id === G1 && x.estado === "en_curso"), "G: presencia_reporte devuelve el día en curso");
  rr = await usuario(G1, "select calculado_en from public.presencia_diaria where perfil_id = $1", [G1]);
  ok(!rr.error && rr.rows.length === 1, "G: cada uno lee el calculado_en de lo suyo");
  ok(!!(await usuario(U.admin, "update public.presencia_diaria set calculado_en = now() where perfil_id = $1", [G1])).error, "G: nadie escribe calculado_en directo");
}

// F8: iniciar y latida comparten día efectivo: asignación + excepciones + feriados.
{
  const P8 = "00000000-0000-0000-0000-0000000000f8";
  await db.exec(`insert into auth.users (id, email) values ('${P8}','presenciaf8@portal.interno') on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values ('${P8}','presenciaf8','P8','usuario',true) on conflict do nothing`);
  await q("delete from public.presencia_sesiones where perfil_id = $1", [P8]);
  await q("delete from public.horario_asignaciones where perfil_id = $1", [P8]);
  await q("delete from public.horario_excepciones where perfil_id = $1", [P8]);
  const hoyF8 = await p2hoy(0);
  await q("delete from public.feriados where fecha = $1", [hoyF8]);
  const h8 = await p2ProgramarHoyTodo();
  let rr = await usuario(U.admin, P2_ASIGNAR, [[P8], null, h8, await p2hoy(-1)]);
  ok(!rr.error, "F8: horario asignado para coordenadas");
  const argsGps = [null, null, null, null, -34.6, -58.4, "gps"];

  rr = await usuario(P8, PRE_INICIAR, argsGps);
  ok(!rr.error && rr.rows[0]?.lat === -34.6 && rr.rows[0]?.fuente === "gps", "F8: presencia_iniciar acepta GPS dentro de la asignación vigente");
  rr = await usuario(P8, PRE_LATIDA, [true, -34.61, -58.41]);
  ok(!rr.error && rr.rows[0]?.lat === -34.61 && rr.rows[0]?.fuente === "gps", "F8: presencia_latida acepta GPS dentro de la asignación vigente");

  rr = await usuario(U.admin, P2_EXCEPCION, [P8, hoyF8, "libre", null, null]);
  ok(!rr.error, "F8: excepción libre preparada");
  rr = await usuario(P8, PRE_INICIAR, argsGps);
  ok(!rr.error && rr.rows[0]?.lat === null && rr.rows[0]?.lng === null && rr.rows[0]?.fuente !== "gps", "F8: presencia_iniciar descarta GPS en excepción libre");
  rr = await usuario(P8, PRE_LATIDA, [true, -34.62, -58.42]);
  ok(!rr.error && rr.rows[0]?.lat === null && rr.rows[0]?.lng === null && rr.rows[0]?.fuente !== "gps", "F8: presencia_latida descarta GPS en excepción libre");

  rr = await usuario(U.admin, P2_EXCEPCION, [P8, hoyF8, "trabaja", "00:00", "23:59:59"]);
  ok(!rr.error, "F8: excepción trabaja preparada");
  rr = await usuario(U.admin, P2_FERIADO, [hoyF8, "Feriado F8 inventado"]);
  ok(!rr.error, "F8: feriado global preparado");
  rr = await usuario(P8, PRE_INICIAR, argsGps);
  ok(!rr.error && rr.rows[0]?.lat === null && rr.rows[0]?.lng === null && rr.rows[0]?.fuente !== "gps", "F8: feriado global pisa excepción trabaja al iniciar");
  rr = await usuario(P8, PRE_LATIDA, [true, -34.63, -58.43]);
  ok(!rr.error && rr.rows[0]?.lat === null && rr.rows[0]?.lng === null && rr.rows[0]?.fuente !== "gps", "F8: feriado global pisa excepción trabaja al latir");
  await q("delete from public.feriados where fecha = $1", [hoyF8]);
  rr = await usuario(P8, PRE_LATIDA, [true, -34.64, -58.44]);
  ok(!rr.error && rr.rows[0]?.lat === -34.64 && rr.rows[0]?.fuente === "gps", "F8: sin feriado, excepción trabaja vuelve a aceptar GPS");
}

// A: iniciar/cerrar tampoco convierten un hueco >120 s en tiempo conectado.
{
  const PA = "00000000-0000-0000-0000-0000000000f9";
  await db.exec(`insert into auth.users (id, email) values ('${PA}','presenciaf9@portal.interno') on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values ('${PA}','presenciaf9','PA','usuario',true) on conflict do nothing`);
  await q("delete from public.presencia_sesiones where perfil_id = $1", [PA]);
  await usuario(PA, PRE_INICIAR, iniciarArgs);
  const primera = (await q("select id from public.presencia_sesiones where perfil_id = $1 and ended_at is null", [PA])).rows[0].id;
  await q("update public.presencia_sesiones set last_heartbeat_at = now() - interval '2 hours' where id = $1", [primera]);
  let rr = await usuario(PA, PRE_INICIAR, iniciarArgs);
  const cerradaAlIniciar = (await q("select ended_at, last_heartbeat_at from public.presencia_sesiones where id = $1", [primera])).rows[0];
  ok(!rr.error && String(cerradaAlIniciar.ended_at) === String(cerradaAlIniciar.last_heartbeat_at), "A: presencia_iniciar cierra la abierta stale en last_heartbeat_at");

  const abierta = (await q("select id from public.presencia_sesiones where perfil_id = $1 and ended_at is null", [PA])).rows[0].id;
  await q("update public.presencia_sesiones set last_heartbeat_at = now() - interval '2 hours' where id = $1", [abierta]);
  rr = await usuario(PA, PRE_CERRAR);
  const cerradaAlCerrar = (await q("select ended_at, last_heartbeat_at from public.presencia_sesiones where id = $1", [abierta])).rows[0];
  ok(!rr.error && String(cerradaAlCerrar.ended_at) === String(cerradaAlCerrar.last_heartbeat_at), "A: presencia_cerrar cierra la abierta stale en last_heartbeat_at");
}

// H: al cortar por hueco fuera de horario, la sesión nueva no hereda el GPS de la vieja.
{
  const PH = "00000000-0000-0000-0000-0000000000a8";
  await db.exec(`insert into auth.users (id, email) values ('${PH}','presenciah@portal.interno') on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values ('${PH}','presenciah','PH','usuario',true) on conflict (id) do update set activo = true`);
  const abrirVieja = (ciudad) => q(`insert into public.presencia_sesiones (perfil_id, started_at, last_heartbeat_at, ciudad, lat, lng, fuente)
    values ($1, now() - interval '3 hours', now() - interval '2 hours', $2, -34.6, -58.4, 'gps')`, [PH, ciudad]);
  await abrirVieja("Rosario");
  let rr = await usuario(PH, PRE_LATIDA, [true, null, null]);
  ok(!rr.error && rr.rows[0]?.lat === null && rr.rows[0]?.lng === null, "H: la sesión nueva no hereda coordenadas" + (rr.error ? ": " + rr.error : ""));
  ok(rr.rows[0]?.ciudad === "Rosario" && rr.rows[0]?.fuente === "ip", "H: conserva la ciudad y la fuente pasa a ip");
  await q("delete from public.presencia_sesiones where perfil_id = $1", [PH]);
  await abrirVieja(null);
  rr = await usuario(PH, PRE_LATIDA, [true, null, null]);
  ok(!rr.error && rr.rows[0]?.lat === null && rr.rows[0]?.fuente === "ninguna", "H: sin ciudad, la fuente queda ninguna");
  ok((await q("select 1 from information_schema.columns where table_name = 'horario_asignaciones' and column_name = 'creado_en' and is_nullable = 'NO'")).rows.length === 1, "H: horario_asignaciones guarda cuándo se cargó");
}

// ---------------------------------------------------------------------
// Coberturas especiales: mejoras operativas (09/12/2026).
//   - cob_crear_pedido fija siempre fecha_recepcion = private.hoy_ar().
//   - cob_guardar_observaciones_pedido actualiza solo observaciones en
//     cualquier pedido (incluso históricos importados cerrados o anulados).
// ---------------------------------------------------------------------
await hasta("coberturas_mejoras_operativas");
{
  const HOY_MO = (await q("select private.hoy_ar()::text d")).rows[0].d;
  const AF_MO = (await q("select id from public.cob_afiliados order by id limit 1")).rows[0].id;

  // Permisos de la nueva RPC y security definer con search_path vacío
  let r = await q(`select has_function_privilege('anon', 'public.cob_guardar_observaciones_pedido(bigint, text)', 'execute') a,
                          has_function_privilege('authenticated', 'public.cob_guardar_observaciones_pedido(bigint, text)', 'execute') b`);
  ok(r.rows[0]?.a === false && r.rows[0]?.b === true,
    "cob_guardar_observaciones_pedido: anon no ejecuta, authenticated sí");

  r = await q(`select prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and proname in ('cob_crear_pedido', 'cob_guardar_observaciones_pedido')`);
  ok(r.rows.length === 2 && r.rows.every((x) => x.prosecdef && /search_path=/.test(x.c) && x.c.includes('\\"\\"')),
    "cob_crear_pedido y cob_guardar_observaciones_pedido son security definer con search_path vacío");

  // cob_crear_pedido siempre guarda fecha_recepcion = hoy_ar(), ignorando fechas enviadas
  r = await usuario(U.kop, "select public.cob_crear_pedido($1::jsonb) as r", [{
    afiliado_id: AF_MO,
    fecha_recepcion: "2024-01-15",
    items: [{ descripcion: "Medicación fecha fija", cantidad: 1 }],
  }]);
  const P_MO = r.rows[0]?.r?.id;
  const fGuardada = (await q("select fecha_recepcion::text f from public.cob_pedidos where id = $1", [P_MO])).rows[0]?.f;
  ok(!r.error && P_MO > 0 && fGuardada === HOY_MO,
    "cob_crear_pedido fija fecha_recepcion en hoy aunque manden una fecha anterior");

  // Permisos: sin gestiona_coberturas (empleado, admin sin permiso, inactivo) falla con no_autorizado
  for (const [nombre, uid] of [["empleado", U.kemp], ["admin sin permiso", U.kadm], ["inactivo", U.kinac]]) {
    r = await usuario(uid, "select public.cob_guardar_observaciones_pedido($1::bigint, $2::text)", [P_MO, "Intento no autorizado"]);
    ok(err(r, "no_autorizado"), `cob_guardar_observaciones_pedido: ${nombre} recibe no_autorizado`);
  }

  // Validaciones
  ok(err(await usuario(U.kop, "select public.cob_guardar_observaciones_pedido($1::bigint, $2::text)", [999999, "Nota"]), "pedido_no_encontrado"),
    "cob_guardar_observaciones_pedido rechaza pedido inexistente");
  ok(err(await usuario(U.kop, "select public.cob_guardar_observaciones_pedido($1::bigint, $2::text)", [P_MO, "x".repeat(2001)]), "observaciones_largas"),
    "cob_guardar_observaciones_pedido rechaza texto mayor a 2000 caracteres");

  // Funciona en pedido histórico importado dispensado sin tocar el resto ni habilitar seguimiento
  const P_HIST_DISP = (await q(`insert into public.cob_pedidos (afiliado_id, circuito, estado, fecha_recepcion, monto_adjudicado, importado)
    values ($1, 'estandar', 'dispensado', '2024-04-01', 12345.67, true) returning id`, [AF_MO])).rows[0].id;
  r = await usuario(U.kop, "select public.cob_guardar_observaciones_pedido($1::bigint, $2::text) as id", [P_HIST_DISP, "Aclaración histórica\nsegunda línea"]);
  const postHist = (await q("select estado, monto_adjudicado::text m, observaciones from public.cob_pedidos where id = $1", [P_HIST_DISP])).rows[0];
  ok(!r.error && postHist?.estado === "dispensado" && postHist?.m === "12345.67" && postHist?.observaciones === "Aclaración histórica\nsegunda línea",
    "cob_guardar_observaciones_pedido actualiza observaciones en pedido histórico dispensado sin alterar otros campos");

  const evHist = (await q("select tipo, estado_anterior, estado_nuevo from public.cob_pedido_eventos where pedido_id = $1 order by id desc limit 1", [P_HIST_DISP])).rows[0];
  ok(evHist?.tipo === "observaciones_actualizadas" && evHist?.estado_anterior === "dispensado" && evHist?.estado_nuevo === "dispensado",
    "cob_guardar_observaciones_pedido registra evento observaciones_actualizadas");

  // Funciona en pedido anulado y borra a null si mandan vacío
  const P_HIST_ANUL = (await q(`insert into public.cob_pedidos (afiliado_id, circuito, estado, fecha_recepcion, motivo_anulacion, importado)
    values ($1, 'estandar', 'anulado', '2024-04-02', 'Motivo de prueba', true) returning id`, [AF_MO])).rows[0].id;
  r = await usuario(U.kop, "select public.cob_guardar_observaciones_pedido($1::bigint, $2::text) as id", [P_HIST_ANUL, "Nota en anulado"]);
  ok(!r.error && (await q("select observaciones from public.cob_pedidos where id = $1", [P_HIST_ANUL])).rows[0]?.observaciones === "Nota en anulado",
    "cob_guardar_observaciones_pedido funciona en pedido anulado");

  r = await usuario(U.kop, "select public.cob_guardar_observaciones_pedido($1::bigint, $2::text) as id", [P_HIST_ANUL, "   "]);
  ok(!r.error && (await q("select observaciones from public.cob_pedidos where id = $1", [P_HIST_ANUL])).rows[0]?.observaciones === null,
    "cob_guardar_observaciones_pedido limpia observaciones a null cuando llega vacío");

  // El seguimiento en histórico cerrado sigue bloqueado (solo observaciones se habilitó)
  ok(err(await usuario(U.kop, "select public.cob_actualizar_seguimiento($1::bigint, $2::jsonb)", [P_HIST_DISP, { informado_coberturas: true }]), "pedido_solo_lectura"),
    "cob_actualizar_seguimiento sigue rechazando pedidos históricos cerrados");
}

// ---------------------------------------------------------------------
// Prestadores (15/12/2026): herramienta en General (para_todos = false),
// permisos separados (ver por herramienta / editar por perfiles.edita_prestadores),
// tablas prestadores / prestadores_importaciones con RLS y escritura exclusiva
// vía RPC (prestadores_reemplazar, prestador_crear, prestador_editar, prestador_eliminar).
// ---------------------------------------------------------------------
await hasta("20261215150000_prestadores_edicion_y_permiso");
await hasta("20261215160000_prestadores_contactos_banco_abm");
{
  const hPrest = (await q("select id, slug, tipo, destino, area_id, para_todos, activa from public.herramientas where slug = 'prestadores'")).rows[0];
  ok(
    Boolean(hPrest) && hPrest.tipo === "interna" && hPrest.destino === "/herramientas/prestadores" && hPrest.area_id === null && hPrest.para_todos === false && hPrest.activa === true,
    "prestadores: herramienta interna registrada en General con para_todos=false"
  );

  // Permisos de anon y configuración security definer + search_path vacío
  let r = await q(`select has_function_privilege('anon', 'public.prestadores_reemplazar(text, jsonb)', 'execute') a,
                          has_function_privilege('authenticated', 'public.prestadores_reemplazar(text, jsonb)', 'execute') b,
                          has_function_privilege('anon', 'public.prestador_crear(jsonb)', 'execute') c,
                          has_function_privilege('authenticated', 'public.prestador_crear(jsonb)', 'execute') d,
                          has_function_privilege('anon', 'public.prestador_editar(bigint, jsonb)', 'execute') e,
                          has_function_privilege('authenticated', 'public.prestador_editar(bigint, jsonb)', 'execute') f,
                          has_function_privilege('anon', 'public.prestador_eliminar(bigint)', 'execute') g,
                          has_function_privilege('authenticated', 'public.prestador_eliminar(bigint)', 'execute') h,
                          has_table_privilege('anon', 'public.prestadores', 'select') i,
                          has_table_privilege('anon', 'public.prestadores_importaciones', 'select') j`);
  const p0 = r.rows[0] || {};
  ok(p0.a === false && p0.b === true && p0.c === false && p0.d === true && p0.e === false && p0.f === true && p0.g === false && p0.h === true && p0.i === false && p0.j === false,
    "prestadores: anon no tiene select ni execute en ninguna RPC; authenticated tiene execute");

  r = await q(`select prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where (n.nspname = 'public' and proname in ('prestadores_reemplazar', 'prestador_crear', 'prestador_editar', 'prestador_eliminar'))
                   or (n.nspname = 'private' and proname in ('puede_ver_prestadores', 'edita_prestadores'))`);
  ok(r.rows.length === 6 && r.rows.every((x) => x.prosecdef && /search_path=/.test(x.c) && x.c.includes('""')),
    "prestadores: las 4 RPC y 2 funciones auxiliares son security definer con search_path vacío");

  const filaPrueba1 = {
    origen: "prestadores",
    nombre: "Clínica Modelo Ficticia S.A.",
    cuit: "30-11223344-5",
    cuit_digitos: "30112233445",
    bienestar_salud: "EC-RG",
    pensando_salud: "PS100-PS200-PS300",
    tiene_bienestar: true,
    tiene_pensando: true,
    red: "FECLIBA",
    zona: "CABA",
    provincia: "Ciudad Autónoma de Buenos Aires",
    codigo_prestador: "101",
    convenio: "50001",
    plazo_pago: "30",
  };
  const filaPrueba2 = {
    origen: "aclinor",
    nombre: "Sanatorio Serrano Ficticio",
    cuit: null,
    cuit_digitos: null,
    tiene_bienestar: true,
    tiene_pensando: true,
    planes_texto: "EC-MT750-RG750 -PS100 -PS200",
    red: "ACLINOR",
    zona: "CORDOBA CAPITAL",
    localidad: "Córdoba",
    provincia: "Córdoba",
    direccion: "Av. Ficticia 1234",
    codigo_prestador: "202",
  };

  // Nadie se da a sí mismo edita_prestadores
  r = await usuario(U.kadm, "update public.perfiles set edita_prestadores = true where id = $1", [U.kadm]);
  ok(err(r, "no_podes_cambiar_tus_permisos"), "edita_prestadores: un admin no puede dárselo a sí mismo");

  // Admin SIN edita_prestadores (ni empleado ni inactivo) NO puede escribir
  for (const [quien, uid] of [["admin sin permiso", U.kadm], ["empleado", U.kemp], ["inactivo", U.kinac]]) {
    ok(err(await usuario(uid, "select public.prestadores_reemplazar($1::text, $2::jsonb)", ["ficticio.xlsx", JSON.stringify([filaPrueba1])]), "no_autorizado"),
      `prestadores_reemplazar: ${quien} recibe no_autorizado`);
    ok(err(await usuario(uid, "select public.prestador_crear($1::jsonb)", [JSON.stringify({ nombre: "Sin Permiso" })]), "no_autorizado"),
      `prestador_crear: ${quien} recibe no_autorizado`);
  }

  // Admin otorga edita_prestadores a U.kop (no admin) -> queda en permiso_eventos
  r = await usuario(U.kadm, "update public.perfiles set edita_prestadores = true where id = $1", [U.kop]);
  const evPerm = (await q("select permiso, valor from public.permiso_eventos where perfil_id = $1 and permiso = 'edita_prestadores' order by id desc limit 1", [U.kop])).rows[0];
  ok(!r.error && evPerm?.permiso === "edita_prestadores" && evPerm?.valor === true,
    "edita_prestadores: cambio queda registrado en permiso_eventos");

  // Validaciones de entrada con usuario autorizado (U.kop)
  ok(err(await usuario(U.kop, "select public.prestadores_reemplazar($1::text, $2::jsonb)", ["   ", JSON.stringify([filaPrueba1])]), "archivo_invalido"),
    "prestadores_reemplazar rechaza nombre de archivo vacío");
  ok(err(await usuario(U.kop, "select public.prestadores_reemplazar($1::text, $2::jsonb)", ["vacio.xlsx", "[]"]), "sin_filas"),
    "prestadores_reemplazar rechaza arreglo vacío");
  ok(err(await usuario(U.kop, "select public.prestadores_reemplazar($1::text, $2::jsonb)", ["malo.xlsx", JSON.stringify([{ ...filaPrueba1, nombre: " " }])]), "nombre_invalido"),
    "prestadores_reemplazar rechaza fila sin nombre");
  ok(err(await usuario(U.kop, "select public.prestadores_reemplazar($1::text, $2::jsonb)", ["malo.xlsx", JSON.stringify([{ ...filaPrueba1, origen: "otro" }])]), "origen_invalido"),
    "prestadores_reemplazar rechaza origen inválido");
  ok(err(await usuario(U.kop, "select public.prestador_crear($1::jsonb)", [JSON.stringify({ nombre: "   " })]), "nombre_invalido"),
    "prestador_crear rechaza nombre vacío");

  // Nadie escribe ni borra directo en las tablas (ni admin ni editor)
  r = await usuario(U.kadm, "insert into public.prestadores_importaciones (archivo_nombre, cantidad, importado_por_nombre) values ('directo.xlsx', 1, 'Admin')");
  ok(Boolean(r.error), "prestadores_importaciones: admin no puede insertar directo (solo RPC)");

  // Usuario con edita_prestadores importa 2 filas correctamente
  r = await usuario(U.kop, "select public.prestadores_reemplazar($1::text, $2::jsonb) as res", ["relevamiento-v1.xlsx", JSON.stringify([filaPrueba1, filaPrueba2])]);
  const res1 = r.rows[0]?.res;
  ok(!r.error && res1?.cantidad === 2 && res1?.importacion_id > 0, "prestadores_reemplazar: editor autorizado importa 2 filas");

  r = await usuario(U.kop, "delete from public.prestadores");
  ok(Boolean(r.error), "prestadores: nadie puede borrar directo (solo RPC)");

  // RLS lectura separada: admin (sin edita_prestadores) lee; editor (U.kop) lee; empleado sin herramienta (U.kemp) ve 0
  r = await usuario(U.kadm, "select count(*)::int n from public.prestadores");
  ok(!r.error && r.rows[0]?.n === 2, "prestadores RLS: admin sin permiso de edición igual lee las 2 filas");
  r = await usuario(U.kop, "select count(*)::int n from public.prestadores");
  ok(!r.error && r.rows[0]?.n === 2, "prestadores RLS: usuario con edita_prestadores lee las 2 filas");
  r = await usuario(U.kemp, "select count(*)::int n from public.prestadores");
  ok(!r.error && r.rows[0]?.n === 0, "prestadores RLS: empleado sin herramienta asignada ve 0 filas");
  r = await usuario(U.kemp, "select count(*)::int n from public.prestadores_importaciones");
  ok(!r.error && r.rows[0]?.n === 0, "prestadores_importaciones RLS: empleado sin herramienta ve 0 filas");

  // Al asignar solo la herramienta a U.kemp: ve la lista pero NO puede editar ni crear
  await q("insert into public.perfil_herramientas (perfil_id, herramienta_id) values ($1, $2) on conflict do nothing", [U.kemp, hPrest.id]);
  r = await usuario(U.kemp, "select count(*)::int n from public.prestadores");
  ok(!r.error && r.rows[0]?.n === 2, "prestadores RLS: empleado con herramienta asignada lee las 2 filas");
  r = await usuario(U.kemp, "select count(*)::int n from public.prestadores_importaciones");
  ok(!r.error && r.rows[0]?.n === 1, "prestadores_importaciones RLS: empleado con herramienta lee auditoría");
  ok(err(await usuario(U.kemp, "select public.prestador_crear($1::jsonb)", [JSON.stringify({ nombre: "Solo Ver" })]), "no_autorizado"),
    "permisos separados: empleado con acceso de lectura no puede crear prestadores");

  // Alta manual con observaciones, correos por área y datos bancarios (genera ALTA en prestadores_abm)
  r = await usuario(U.kop, "select public.prestador_crear($1::jsonb) as id", [JSON.stringify({
    nombre: "Centro Manual Ficticio",
    cuit: "30-77665544-3",
    cuit_digitos: "30776655443",
    codigo_prestador: "777",
    convenio: "88888",
    bienestar_salud: "EC-RG",
    tiene_bienestar: true,
    tiene_pensando: false,
    provincia: "Córdoba",
    mail_convenios: "conv@ficticio.test",
    mail_facturacion: "fact@ficticio.test",
    mail_pagos: "pagos@ficticio.test",
    mail_autorizaciones: "auto@ficticio.test",
    mail_internacion: "int@ficticio.test",
    banco: "Banco Ficticio S.A.",
    cbu: "0110000000000000000001",
    observaciones: "Alta directa de prueba",
  })]);
  const idManual = r.rows[0]?.id;
  const filaManual = (await q("select origen, importacion_id, observaciones, mail_convenios, mail_facturacion, mail_pagos, mail_autorizaciones, mail_internacion, banco, cbu from public.prestadores where id = $1", [idManual])).rows[0];
  ok(
    !r.error && idManual > 0 && filaManual?.origen === "manual" && filaManual?.importacion_id === null
      && filaManual?.observaciones === "Alta directa de prueba"
      && filaManual?.mail_convenios === "conv@ficticio.test"
      && filaManual?.mail_internacion === "int@ficticio.test"
      && filaManual?.banco === "Banco Ficticio S.A."
      && filaManual?.cbu === "0110000000000000000001",
    "prestador_crear: guarda correos por área, banco/CBU y observaciones"
  );

  // Verificar seguridad de prestadores_abm + registro automático de ALTA
  r = await q("select has_table_privilege('anon', 'public.prestadores_abm', 'select') a");
  ok(r.rows[0]?.a === false, "prestadores_abm: anon no tiene select");
  r = await usuario(U.kop, "insert into public.prestadores_abm (tipo, prestador_nombre, resumen, usuario_nombre) values ('ALTA', 'Directo', 'x', 'x')");
  ok(Boolean(r.error), "prestadores_abm: nadie inserta directo (solo RPC)");
  const abmAlta = (await usuario(U.kemp, "select tipo, codigo_prestador, convenio, prestador_nombre, resumen, jsonb_array_length(cambios) n from public.prestadores_abm where prestador_id = $1", [idManual])).rows[0];
  ok(abmAlta?.tipo === "ALTA" && abmAlta?.codigo_prestador === "777" && abmAlta?.convenio === "88888" && abmAlta?.n >= 10 && abmAlta?.resumen.includes("Banco Ficticio S.A."),
    "prestador_crear registra ALTA en prestadores_abm con nro prestador, convenio y detalle completo");

  // Editar un prestador importado y agregar observaciones/correo/banco (admin sin permiso sigue bloqueado)
  const idImportado = (await q("select id from public.prestadores where origen <> 'manual' order by id limit 1")).rows[0].id;
  ok(err(await usuario(U.kadm, "select public.prestador_editar($1::bigint, $2::jsonb)", [idImportado, JSON.stringify({ nombre: "Admin Sin Permiso" })]), "no_autorizado"),
    "prestador_editar: admin sin edita_prestadores recibe no_autorizado");

  r = await usuario(U.kop, "select public.prestador_editar($1::bigint, $2::jsonb) as id", [idImportado, JSON.stringify({
    nombre: "Clínica Editada Ficticia S.A.",
    cuit: "30-11223344-5",
    cuit_digitos: "30112233445",
    codigo_prestador: "101",
    convenio: "50001",
    bienestar_salud: "EC-RG",
    tiene_bienestar: true,
    tiene_pensando: true,
    mail_pagos: "pagos.nuevo@ficticio.test",
    banco: "Banco Nación Ficticio",
    cbu: "0110000000000000000099",
    observaciones: "Observación agregada desde el portal",
  })]);
  const postEdit = (await q("select nombre, observaciones, mail_pagos, banco, cbu, editado_manualmente, actualizado_en is not null as tiene_fecha from public.prestadores where id = $1", [idImportado])).rows[0];
  ok(!r.error && postEdit?.nombre === "Clínica Editada Ficticia S.A." && postEdit?.observaciones === "Observación agregada desde el portal" && postEdit?.mail_pagos === "pagos.nuevo@ficticio.test" && postEdit?.banco === "Banco Nación Ficticio" && postEdit?.editado_manualmente === true && postEdit?.tiene_fecha === true,
    "prestador_editar: editor modifica datos, correos/banco y observaciones marcando editado_manualmente");

  const abmMod = (await usuario(U.kadm, "select tipo, codigo_prestador, convenio, resumen from public.prestadores_abm where prestador_id = $1 and tipo = 'MODIFICACION' order by id desc limit 1", [idImportado])).rows[0];
  ok(abmMod?.tipo === "MODIFICACION" && abmMod?.codigo_prestador === "101" && abmMod?.convenio === "50001" && abmMod?.resumen.includes("Correo · Pagos: pagos.nuevo@ficticio.test") && abmMod?.resumen.includes("CBU: 0110000000000000000099"),
    "prestador_editar registra MODIFICACION en prestadores_abm con nro prestador, convenio y diff exacto");

  // Reimportar Excel reemplaza filas sin editar pero conserva el manual y el editado manualmente + historial
  r = await usuario(U.kop, "select public.prestadores_reemplazar($1::text, $2::jsonb) as res", ["relevamiento-v2.xlsx", JSON.stringify([filaPrueba2])]);
  const cantTrasReimp = (await usuario(U.kop, "select count(*)::int n from public.prestadores")).rows[0]?.n;
  const cantImp = (await usuario(U.kop, "select count(*)::int n from public.prestadores_importaciones")).rows[0]?.n;
  const sigueManual = (await q("select count(*)::int n from public.prestadores where id = $1 and origen = 'manual'", [idManual])).rows[0]?.n;
  const sigueEditado = (await q("select count(*)::int n from public.prestadores where id = $1 and editado_manualmente", [idImportado])).rows[0]?.n;
  ok(!r.error && cantTrasReimp === 3 && cantImp === 2 && sigueManual === 1 && sigueEditado === 1,
    "prestadores_reemplazar conserva manuales y editados manualmente y mantiene historial");

  // Eliminar prestador registra BAJA en prestadores_abm conservando nro prestador y convenio
  ok(err(await usuario(U.kadm, "select public.prestador_eliminar($1::bigint)", [idManual]), "no_autorizado"),
    "prestador_eliminar: admin sin edita_prestadores recibe no_autorizado");
  ok(err(await usuario(U.kop, "select public.prestador_eliminar($1::bigint)", [999999]), "prestador_no_encontrado"),
    "prestador_eliminar rechaza id inexistente");
  r = await usuario(U.kop, "select public.prestador_eliminar($1::bigint)", [idManual]);
  const trasBorrar = (await q("select count(*)::int n from public.prestadores where id = $1", [idManual])).rows[0]?.n;
  const abmBaja = (await usuario(U.kadm, "select tipo, prestador_id, codigo_prestador, convenio, prestador_nombre, resumen from public.prestadores_abm where tipo = 'BAJA' order by id desc limit 1")).rows[0];
  ok(!r.error && trasBorrar === 0 && abmBaja?.tipo === "BAJA" && abmBaja?.prestador_id === null && abmBaja?.codigo_prestador === "777" && abmBaja?.convenio === "88888" && abmBaja?.prestador_nombre === "Centro Manual Ficticio",
    "prestador_eliminar registra BAJA en prestadores_abm conservando nro prestador, convenio y datos");

  // Usuario inactivo con herramienta y edita_prestadores = true no ve ni edita nada
  await q("insert into public.perfil_herramientas (perfil_id, herramienta_id) values ($1, $2) on conflict do nothing", [U.kinac, hPrest.id]);
  await q("update public.perfiles set edita_prestadores = true where id = $1", [U.kinac]);
  r = await usuario(U.kinac, "select count(*)::int n from public.prestadores");
  ok(!r.error && r.rows[0]?.n === 0, "prestadores RLS: inactivo con herramienta y permiso ve 0 filas");
  ok(err(await usuario(U.kinac, "select public.prestador_crear($1::jsonb)", [JSON.stringify({ nombre: "Inactivo" })]), "no_autorizado"),
    "prestador_crear: inactivo recibe no_autorizado aunque tenga edita_prestadores");
}

// ---------------------------------------------------------------------
// Coberturas especiales: el importador de pedidos completa datos vacíos del afiliado existente (15/12/2026).
//   cuil, cuil_titular y localidad se completan solo si están vacíos; nada se pisa,
//   un dato inválido se ignora y el resto del afiliado no se toca.
// ---------------------------------------------------------------------
await hasta("coberturas_importar_completar_afiliado");
{
  const IMP_COMP = "select public.cob_importar_pedidos($1::jsonb) as r";
  // CUIL válido para un DNI (pesos 5432765432); null si la cuenta da 10.
  const cuilDe = (prefijo, dni) => {
    const base = prefijo + String(dni).padStart(8, "0");
    const suma = [...base].reduce((s, d, i) => s + Number(d) * [5, 4, 3, 2, 7, 6, 5, 4, 3, 2][i], 0);
    const dv = 11 - (suma % 11) === 11 ? 0 : 11 - (suma % 11);
    return dv === 10 ? null : base + dv;
  };
  let dniBase = 46100000;
  const proximoDni = () => {
    while (!(cuilDe("20", ++dniBase) && cuilDe("27", dniBase))) { /* busca un DNI con CUIL posible */ }
    return String(dniBase);
  };
  const [dA, dB, dC, dD, dE, dF] = [proximoDni(), proximoDni(), proximoDni(), proximoDni(), proximoDni(), proximoDni()];
  const ALTA = (dni, nombre, cuil, titular, localidad) =>
    q(`insert into public.cob_afiliados (dni, cuil, cuil_titular, apellido_nombre, provincia, localidad, circuito, activo)
       values ($1, $2, $3, $4, 'Chaco', $5, 'bienestar', false)`, [dni, cuil, titular, nombre, localidad]);
  const TITULAR = "20301112220";
  await ALTA(dA, "Afiliada Vacia Inventada", null, null, null);
  await ALTA(dB, "Afiliado Completo Inventado", cuilDe("20", dB), TITULAR, "Localidad Fija");
  await ALTA(dC, "Afiliada Dos Inventada", null, null, null);
  await ALTA(dD, "Afiliada Tres Inventada", null, null, null);
  await ALTA(dE, "Afiliada Cuatro Inventada", cuilDe("20", dC), null, null); // dato raro: su CUIL es el de otro DNI
  await ALTA(dF, "Afiliada Cinco Inventada", cuilDe("20", dF), TITULAR, null); // solo le falta la localidad

  let nClave = 0;
  const pedido = (dni, afiliado) => ({
    importacion_clave: `imp:completa_${String(++nClave).padStart(18, "0")}`,
    dni, afiliado, circuito: "estandar", estado: "dispensado", situacion_sss: null,
    fecha_recepcion: "2025-11-10", fecha_pedido_droguerias: null, fecha_presupuestos: null, fecha_autorizacion: null, fecha_dispensa: null,
    autorizado_por_texto: null, exige_marca: false, precio_guia: null, precio_mis_validaciones: null, monto_adjudicado: null,
    cotizacion_adjudicada_indice: null, motivo_eleccion: null, lugar_entrega: null, informado_coberturas: false, factura_recibida: false,
    observaciones: null,
    item: { descripcion: "Medicación Completa Ficticia", cantidad: 1, cantidad_autorizada: null, laboratorio: null, aplica_sur: false },
    cotizaciones: [],
  });
  const datosAf = (extra) => ({
    cuil: null, cuil_titular: null, apellido_nombre: "Nombre Distinto", es_confidencial: true, codigo_confidencial: "ZZZZZ",
    obra_social: "Obra Distinta Inventada", plan: "Plan X", provincia: "Salta", localidad: null, circuito: "richardet", activo: true, ...extra,
  });
  const af = async (dni) => (await q(`select cuil, cuil_titular, localidad, apellido_nombre, es_confidencial, codigo_confidencial, obra_social_id,
      plan, provincia, circuito, activo, actualizado_en::text ae, md5(row(a.*)::text) h from public.cob_afiliados a where dni = $1`, [dni])).rows[0];
  const OBS_ANTES = (await q("select count(*)::int n from public.cob_obras_sociales")).rows[0].n;

  // 1) Completa lo vacío y no toca nada más del afiliado.
  const nuevoA = pedido(dA, datosAf({ cuil: cuilDe("20", dA), cuil_titular: TITULAR, localidad: "Villa Completada" }));
  const antesA = await af(dA);
  let r = await usuario(U.kop, IMP_COMP, [[nuevoA]]);
  let despuesA = await af(dA);
  ok(!r.error && r.rows[0]?.r?.creados === 1 && r.rows[0]?.r?.con_problemas === 0 && r.rows[0]?.r?.afiliados_creados === 0,
    "importar pedido de afiliado existente: crea el pedido y no crea afiliado" + (r.error ? ": " + r.error : ""));
  ok(despuesA.cuil === cuilDe("20", dA) && despuesA.cuil_titular === TITULAR && despuesA.localidad === "Villa Completada",
    "importar pedido: completa cuil, cuil_titular y localidad vacíos del afiliado existente");
  ok(["apellido_nombre", "es_confidencial", "codigo_confidencial", "obra_social_id", "plan", "provincia", "circuito", "activo"].every((c) => despuesA[c] === antesA[c]),
    "importar pedido: no toca nombre, confidencialidad, obra social, plan, provincia, circuito ni activo");
  ok((await q("select count(*)::int n from public.cob_obras_sociales")).rows[0].n === OBS_ANTES, "importar pedido: no crea obras sociales para un afiliado existente");

  // 2) Idempotente: repetir el mismo lote no cambia nada y otro pedido con otros datos tampoco pisa.
  r = await usuario(U.kop, IMP_COMP, [[nuevoA]]);
  ok(!r.error && r.rows[0]?.r?.creados === 0 && r.rows[0]?.r?.sin_cambios === 1 && (await af(dA)).h === despuesA.h, "importar pedido: la segunda corrida no cambia nada");
  r = await usuario(U.kop, IMP_COMP, [[pedido(dA, datosAf({ cuil: cuilDe("27", dA), cuil_titular: cuilDe("20", dB), localidad: "Otra Localidad" }))]]);
  ok(!r.error && r.rows[0]?.r?.creados === 1 && (await af(dA)).h === despuesA.h, "importar otro pedido del mismo afiliado: no pisa lo que ya está completo (ni toca actualizado_en)");

  // 3) No pisa datos cargados.
  const antesB = await af(dB);
  r = await usuario(U.kop, IMP_COMP, [[pedido(dB, datosAf({ cuil: cuilDe("27", dB), cuil_titular: cuilDe("20", dA), localidad: "Otra Localidad" }))]]);
  ok(!r.error && r.rows[0]?.r?.creados === 1 && (await af(dB)).h === antesB.h, "importar pedido: no pisa cuil, cuil_titular ni localidad ya cargados");

  // 4) Datos inválidos se ignoran sin rechazar el pedido; lo válido se completa igual.
  r = await usuario(U.kop, IMP_COMP, [[pedido(dC, datosAf({ cuil: cuilDe("20", dA), cuil_titular: "20301112231", localidad: "Localidad Válida" }))]]);
  let dC1 = await af(dC);
  ok(!r.error && r.rows[0]?.r?.creados === 1 && r.rows[0]?.r?.con_problemas === 0 && dC1.cuil === null && dC1.cuil_titular === null && dC1.localidad === "Localidad Válida",
    "importar pedido: no acepta el CUIL de otro DNI ni un titular con dígito verificador malo, y completa la localidad válida" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.kop, IMP_COMP, [[pedido(dC, datosAf({ cuil: "2030111", cuil_titular: 12345678901, localidad: "x".repeat(81) })), pedido(dC, "texto suelto"), pedido(dC, null)]]);
  ok(!r.error && r.rows[0]?.r?.creados === 3 && r.rows[0]?.r?.con_problemas === 0 && (await af(dC)).h === dC1.h,
    "importar pedido: cuil corto, titular que no es texto, localidad larga o afiliado ausente se ignoran sin rechazar");

  // 5) Un CUIL que ya tiene otro afiliado no hace fallar el pedido.
  r = await usuario(U.kop, IMP_COMP, [[pedido(dC, datosAf({ cuil: cuilDe("20", dC), cuil_titular: null, localidad: null }))]]);
  ok(!r.error && r.rows[0]?.r?.creados === 1 && r.rows[0]?.r?.con_problemas === 0 && (await af(dC)).cuil === null,
    "importar pedido: un CUIL que ya tiene otro afiliado no falla ni se asigna");

  // 6) Si solo falta la localidad, se completa solo esa.
  const antesF = await af(dF);
  r = await usuario(U.kop, IMP_COMP, [[pedido(dF, datosAf({ cuil: cuilDe("27", dF), localidad: "Completa Vacía" }))]]);
  const despuesF = await af(dF);
  ok(!r.error && despuesF.localidad === "Completa Vacía" && despuesF.cuil === antesF.cuil && despuesF.cuil_titular === antesF.cuil_titular, "importar pedido: si solo falta la localidad se completa solo esa");

  // 7) Sin permiso no se completa nada.
  const antesD = await af(dD);
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con permiso"]]) {
    r = await usuario(uid, IMP_COMP, [[pedido(dD, datosAf({ cuil: cuilDe("20", dD), cuil_titular: TITULAR, localidad: "No Debe Entrar" }))]]);
    ok(err(r, "no_autorizado") && (await af(dD)).h === antesD.h, `${quien}: no_autorizado y el afiliado queda igual`);
  }
  r = await como("anon", null, IMP_COMP, [JSON.stringify([pedido(dD, datosAf({ localidad: "No Debe Entrar" }))])]);
  ok(!!r.error && (await af(dD)).h === antesD.h, "anon no completa datos de ningún afiliado");

  // 8) La función sigue cerrada y con search_path vacío.
  r = await q(`select prosecdef, proconfig::text c, has_function_privilege('authenticated', 'private.cob_importar_pedido(jsonb)', 'execute') a,
                      has_function_privilege('anon', 'private.cob_importar_pedido(jsonb)', 'execute') b
                 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and proname = 'cob_importar_pedido'`);
  ok(r.rows.length === 1 && r.rows[0].prosecdef && /search_path=/.test(r.rows[0].c) && r.rows[0].c.includes('\\"\\"') && r.rows[0].a === false && r.rows[0].b === false,
    "private.cob_importar_pedido sigue siendo security definer con search_path vacío y sin acceso directo");
  await sinSesion();
}

// =====================================================================
// Coberturas especiales: el médico autoriza los formularios de cronicidad.
// Permiso autoriza_formularios, solicitudes con medicamentos y archivos, la
// decisión (que crea el formulario vigente y pasa la medicación a ser la
// autorizada), lecturas del médico solo por RPC, accesos y avisos push. Todo
// inventado.
// =====================================================================
await hasta("coberturas_formularios_medico");
await sinSesion();
{
  const n = async (sql, params) => (await q(sql, params)).rows[0]?.n;
  const BUCKET_FORM = "coberturas-formularios";
  Object.assign(U, {
    fmed: "00000000-0000-0000-0000-0000000000f1", // médico: solo autoriza_formularios
    fmed2: "00000000-0000-0000-0000-0000000000f2", // otro médico
    fmedin: "00000000-0000-0000-0000-0000000000f3", // médico inactivo
    fambos: "00000000-0000-0000-0000-0000000000f4", // gestiona Y autoriza
  });
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${U.fmed}','form.medico@portal.interno','{"nombre":"Mara Médica"}'),
      ('${U.fmed2}','form.medico2@portal.interno','{"nombre":"Mateo Médico"}'),
      ('${U.fmedin}','form.inactivo@portal.interno','{"nombre":"Irma Inactiva"}'),
      ('${U.fambos}','form.ambos@portal.interno','{"nombre":"Ada Ambos"}');
    update public.perfiles set activo = true where id in ('${U.fmed}','${U.fmed2}','${U.fmedin}','${U.fambos}');
    update public.perfiles set gestiona_coberturas = true where id = '${U.fambos}';
  `);
  const DAR_MED = (a, valor = true) => `update public.perfiles set autoriza_formularios = ${valor} where id = '${a}' returning id`;
  const tieneMed = async (uid) => (await q("select autoriza_formularios a from public.perfiles where id = $1", [uid])).rows[0]?.a;
  const ENVIAR = "select public.cob_enviar_formulario($1::bigint, $2::jsonb, $3::jsonb) as id";
  const CANCELAR = "select public.cob_cancelar_formulario($1::bigint) as id";
  const DECIDIR = "select public.cob_decidir_formulario($1::bigint, $2::boolean, $3::text) as r";
  const BANDEJA = "select public.cob_formularios_bandeja($1::text, $2::integer, $3::integer) as r";
  const DETALLE = "select public.cob_formulario_detalle($1::bigint) as r";
  const CONTAR = "select public.cob_formularios_pendientes() as n";
  const ARCHIVO = "select public.cob_formulario_archivo($1::uuid) as r";
  const SUSCR = "select * from public.cob_formulario_suscripciones($1::bigint)";
  const SUBIR_FORM = `insert into storage.objects (bucket_id, name, metadata) values ('${BUCKET_FORM}', $1, $2::jsonb) returning name`;
  const VER_FORM = `select name from storage.objects where bucket_id = '${BUCKET_FORM}' and name = $1`;
  const rutaForm = (uid, ext = "pdf") => `${uid}/${UA()}.${ext}`;
  const med = (extra = {}) => ({
    nombre_generico: "Metformina Ficticia", presentacion: "850 mg x 30 comp.", dosis_diaria: "2 comprimidos",
    cambio_dosis: false, posologia: "1 cada 12 horas con las comidas", ...extra,
  });
  // Sube un archivo como esa persona y devuelve lo que se manda a la RPC.
  const subir = async (uid, mime = "application/pdf", ext = "pdf", size = 2000) => {
    const ruta = rutaForm(uid, ext);
    const s = await usuario(uid, SUBIR_FORM, [ruta, meta(mime, size)]);
    return { archivo: { ruta, nombre: `formulario inventado.${ext}`, mime }, error: s.error };
  };
  const enviar = async (uid, af, meds = [med()], archivos = null) =>
    usuario(uid, ENVIAR, [af, JSON.stringify(meds), JSON.stringify(archivos ?? [(await subir(uid)).archivo])]);
  let dniForm = 47200000;
  const nuevoAf = async (extra = {}) => {
    dniForm++;
    return idCob(await usuario(U.kop, COB.afiliado, [null, afiliado({
      dni: String(dniForm), cuil: null, apellido_nombre: `Formulario Inventado ${dniForm}`, ...extra,
    })]));
  };
  const solicitud = async (id) => (await q("select * from public.cob_formularios_solicitudes where id = $1", [id])).rows[0];

  // -- 1) El permiso
  r = await q("select column_default, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'perfiles' and column_name = 'autoriza_formularios'");
  ok(r.rows[0]?.column_default === "false" && r.rows[0]?.is_nullable === "NO", "autoriza_formularios: columna nueva, falso por defecto");
  ok((await usuario(U.fmed, "select private.autoriza_formularios() as a")).rows[0]?.a === false, "sin el permiso, private.autoriza_formularios() da falso");
  for (const uid of [U.fmed, U.fmed2, U.fmedin, U.fambos]) r = await usuario(U.kadm, DAR_MED(uid));
  ok(r.rows.length === 1, "un admin le da autoriza_formularios a otra persona" + (r.error ? ": " + r.error : ""));
  r = await q("select valor, cambiado_por, cambiado_por_usuario from public.permiso_eventos where permiso = 'autoriza_formularios' and perfil_id = $1", [U.fmed]);
  ok(r.rows.length === 1 && r.rows[0].valor === true && r.rows[0].cambiado_por === U.kadm && r.rows[0].cambiado_por_usuario === "cob.admin",
    "el cambio de autoriza_formularios queda en permiso_eventos");
  ok(err(await usuario(U.kadm, DAR_MED(U.kadm)), "no_podes_cambiar_tus_permisos"), "un admin no se da autoriza_formularios a sí mismo");
  for (const [uid, quien] of [[U.kemp, "un empleado"], [U.kop, "la operadora"], [U.fmed, "el médico"]]) {
    const antes = await tieneMed(uid);
    await usuario(uid, DAR_MED(uid, !antes));
    await usuario(uid, DAR_MED(U.kadm));
    ok(antes === (uid === U.fmed) && (await tieneMed(uid)) === antes && (await tieneMed(U.kadm)) === false, `${quien} no se cambia autoriza_formularios ni se lo da a otro`);
  }
  await usuario(U.fmed, `update public.perfiles set gestiona_coberturas = true where id = '${U.fmed}'`);
  ok((await q("select gestiona_coberturas g from public.perfiles where id = $1", [U.fmed])).rows[0]?.g === false, "el médico no se da gestiona_coberturas");
  ok(err(await usuario(U.kadm2, `update public.perfiles set edita_prestadores = not edita_prestadores where id = '${U.kadm2}'`), "no_podes_cambiar_tus_permisos")
    && err(await usuario(U.kadm2, DAR_COB(U.kadm2, false)), "no_podes_cambiar_tus_permisos"),
    "los permisos de antes (prestadores y coberturas) siguen protegidos");
  await sinSesion();
  await db.exec(`update public.perfiles set activo = false where id = '${U.fmedin}'`);
  const autoriza = async (uid) => (await usuario(uid, "select private.autoriza_formularios() as a")).rows[0]?.a;
  ok((await autoriza(U.fmed)) === true && (await autoriza(U.fmedin)) === false && (await autoriza(U.kadm)) === false && (await tieneMed(U.fmedin)) === true,
    "private.autoriza_formularios(): verdadero para el médico activo; falso para el inactivo y para un admin sin el permiso");

  // -- 2) Funciones: cerradas, security definer y con search_path vacío
  const FIRMAS_FORM = [
    "public.cob_enviar_formulario(bigint, jsonb, jsonb)", "public.cob_cancelar_formulario(bigint)",
    "public.cob_decidir_formulario(bigint, boolean, text)", "public.cob_formularios_bandeja(text, integer, integer)",
    "public.cob_formulario_detalle(bigint)", "public.cob_formularios_pendientes()", "public.cob_formulario_archivo(uuid)",
    "public.cob_formulario_suscripciones(bigint)",
  ];
  for (const f of FIRMAS_FORM) {
    r = await q(`select prosecdef d, proconfig::text c, has_function_privilege('anon', oid, 'execute') a, has_function_privilege('authenticated', oid, 'execute') b
                   from pg_proc where oid = '${f}'::regprocedure`);
    ok(r.rows[0]?.d === true && (r.rows[0]?.c ?? "").includes('search_path=\\"\\"') && r.rows[0]?.a === false && r.rows[0]?.b === true,
      `${f.split("(")[0]}: security definer, search_path vacío, sin anónimo y con sesión` + (r.error ? ": " + r.error : ""));
  }
  r = await q(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace s on s.oid = p.pronamespace
                where s.nspname = 'private' and (p.proname like 'cob%formulario%' or p.proname like 'cob%medicacion%' or p.proname in ('cob_importar_afiliado', 'registrar_cambio_autoriza_formularios'))
                  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
  ok(r.rows.map((x) => x.f).sort().join() === "private.cob_puede_leer_ruta_formulario(text),private.cob_puede_subir_ruta_formulario(text)",
    "de las funciones privadas solo se pueden llamar las dos de las políticas de Storage (" + r.rows.map((x) => x.f).join() + ")");
  ok(/permission denied/.test((await como("anon", null, "select private.cob_puede_leer_ruta_formulario('x')")).error ?? ""), "sin sesión no se llama a las funciones de las políticas");

  // -- 3) Storage: bucket propio, sube el área, nadie pisa ni borra
  r = await q("select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1", [BUCKET_FORM]);
  ok(r.rows[0]?.public === false && Number(r.rows[0]?.file_size_limit) === 4194304 && r.rows[0]?.allowed_mime_types.join() === "image/jpeg,image/png,image/webp,application/pdf",
    "bucket coberturas-formularios: privado, 4 MB, solo JPG, PNG, WebP y PDF");
  const subeKop = await subir(U.kop);
  const archivoOk = subeKop.archivo;
  ok(!subeKop.error, "la operadora sube un archivo a su carpeta" + (subeKop.error ? ": " + subeKop.error : ""));
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con gestiona"], [U.fmed, "médico"], [U.fmedin, "médico inactivo"]]) {
    ok(/row-level security/.test((await subir(uid)).error ?? ""), `${quien} no sube archivos de formularios`);
  }
  ok(!!(await como("anon", null, SUBIR_FORM, [rutaForm(U.kop), meta("application/pdf")])).error, "sin sesión no se suben archivos de formularios");
  let rechaza = true;
  for (const ruta of [rutaForm(U.fambos), `${U.kop}/${UA()}.svg`, `${U.kop}/../${UA()}.pdf`, `${U.kop}/${UA()}.pdf/otro`, `pedido/1/${UA()}.pdf`, "x.pdf"]) {
    rechaza = rechaza && /row-level security/.test((await usuario(U.kop, SUBIR_FORM, [ruta, meta("application/pdf")])).error ?? "");
  }
  ok(rechaza, "storage de formularios rechaza la carpeta de otra persona, otra extensión, '..' y rutas con otra forma");
  const pisa = await usuario(U.kop, "update storage.objects set name = $2 where name = $1 returning name", [archivoOk.ruta, rutaForm(U.kop)]);
  const borra = await usuario(U.kop, "delete from storage.objects where name = $1 returning name", [archivoOk.ruta]);
  ok(!pisa.error && pisa.rows.length === 0 && !borra.error && borra.rows.length === 0, "storage de formularios: nadie pisa ni borra un archivo");
  ok((await usuario(U.kop, VER_FORM, [archivoOk.ruta])).rows.length === 1 && (await usuario(U.fmed, VER_FORM, [archivoOk.ruta])).rows.length === 0,
    "un archivo subido y sin enviar lo ve el área y no el médico");

  // -- 4) Enviar: quién y con qué
  const AFS = await nuevoAf();
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con gestiona"], [U.fmed, "médico"], [U.fmedin, "médico inactivo"]]) {
    ok(err(await usuario(uid, ENVIAR, [999999, "{}", "[]"]), "no_autorizado"), `${quien}: no_autorizado al enviar, antes de mirar los datos`);
  }
  ok(!!(await como("anon", null, ENVIAR, [AFS, JSON.stringify([med()]), JSON.stringify([archivoOk])])).error, "sin sesión no se envía un formulario");
  const invalidos = [
    ["afiliado inexistente", [999999, [med()], [archivoOk]], "afiliado_no_encontrado"],
    ["sin medicamentos", [AFS, [], [archivoOk]], "medicamentos_requeridos"],
    ["medicamentos que no son una lista", [AFS, {}, [archivoOk]], "datos_invalidos"],
    ["21 medicamentos", [AFS, Array(21).fill(med()), [archivoOk]], "demasiados_medicamentos"],
    ["sin nombre genérico", [AFS, [med({ nombre_generico: " " })], [archivoOk]], "generico_invalido"],
    ["nombre genérico muy largo", [AFS, [med({ nombre_generico: "x".repeat(101) })], [archivoOk]], "generico_invalido"],
    ["nombre genérico con salto de línea", [AFS, [med({ nombre_generico: "Uno\nDos" })], [archivoOk]], "generico_invalido"],
    ["sin presentación", [AFS, [med({ presentacion: null })], [archivoOk]], "presentacion_requerida"],
    ["presentación muy larga", [AFS, [med({ presentacion: "x".repeat(91) })], [archivoOk]], "presentacion_requerida"],
    ["sin dosis diaria", [AFS, [med({ dosis_diaria: "" })], [archivoOk]], "dosis_invalida"],
    ["dosis diaria muy larga", [AFS, [med({ dosis_diaria: "x".repeat(81) })], [archivoOk]], "dosis_invalida"],
    ["sin decir si cambia la dosis", [AFS, [med({ cambio_dosis: null })], [archivoOk]], "cambio_dosis_requerido"],
    ["cambio de dosis que no es sí o no", [AFS, [med({ cambio_dosis: "NO" })], [archivoOk]], "datos_invalidos"],
    ["sin posología", [AFS, [med({ posologia: null })], [archivoOk]], "posologia_invalida"],
    ["posología muy larga", [AFS, [med({ posologia: "x".repeat(501) })], [archivoOk]], "posologia_invalida"],
    ["una clave desconocida", [AFS, [med({ extra: 1 })], [archivoOk]], "datos_invalidos"],
    ["el segundo medicamento incompleto", [AFS, [med(), med({ posologia: "" })], [archivoOk]], "posologia_invalida"],
    ["sin archivo", [AFS, [med()], []], "archivos_requeridos"],
    ["archivos nulos", [AFS, [med()], null], "datos_invalidos"],
    ["6 archivos", [AFS, [med()], Array(6).fill(archivoOk)], "demasiados_archivos"],
    ["el mismo archivo dos veces", [AFS, [med()], [archivoOk, archivoOk]], "adjunto_usado"],
    ["un archivo que no se subió", [AFS, [med()], [{ ...archivoOk, ruta: rutaForm(U.kop) }]], "adjunto_no_encontrado"],
    ["una ruta con otra forma", [AFS, [med()], [{ ...archivoOk, ruta: "../x.pdf" }]], "adjunto_invalido"],
    ["un tipo que no es el del archivo", [AFS, [med()], [{ ...archivoOk, mime: "image/png" }]], "adjunto_invalido"],
  ];
  for (const [desc, [af, meds, arch], codigo] of invalidos) {
    r = await usuario(U.kop, ENVIAR, [af, JSON.stringify(meds), arch === null ? null : JSON.stringify(arch)]);
    ok(err(r, codigo), `enviar ${desc}: ${codigo}` + (err(r, codigo) ? "" : ` (${r.error ?? "sin error"})`));
  }
  const rechazaArchivo = async (archivo, codigo, desc) => ok(err(await usuario(U.kop, ENVIAR, [AFS, JSON.stringify([med()]), JSON.stringify([archivo])]), codigo), `no se envía con ${desc}: ${codigo}`);
  await rechazaArchivo((await subir(U.fambos)).archivo, "adjunto_no_encontrado", "un archivo que subió otra persona");
  await rechazaArchivo((await subir(U.kop, "application/pdf", "pdf", 4194305)).archivo, "adjunto_grande", "un archivo de más de 4 MB");
  await rechazaArchivo((await subir(U.kop, "application/pdf", "pdf", 0)).archivo, "adjunto_invalido", "un archivo vacío");
  await rechazaArchivo({ ...(await subir(U.kop, "image/png", "pdf")).archivo, mime: "application/pdf" }, "adjunto_invalido", "un archivo que en Storage es de otro tipo");
  ok(err(await enviar(U.kop, await nuevoAf({ activo: false })), "afiliado_dado_de_baja"), "no se envía para un afiliado dado de baja");
  ok((await n("select count(*)::int n from public.cob_formularios_solicitudes")) === 0
    && (await n("select count(*)::int n from public.cob_formularios_medicamentos")) === 0
    && (await n("select count(*)::int n from public.cob_formularios_archivos")) === 0, "ningún envío rechazado dejó filas a medias");

  // -- 5) Un envío bueno
  const png = (await subir(U.kop, "image/png", "png")).archivo;
  r = await usuario(U.kop, ENVIAR, [AFS, JSON.stringify([med(), med({ nombre_generico: "  Insulina Ficticia ", presentacion: "100 UI x 5", cambio_dosis: true, posologia: "Antes de\ncenar" })]),
    JSON.stringify([archivoOk, { ...png, nombre: "../foto\ninventada.png" }])]);
  const S1 = idCob(r);
  ok(!r.error && S1 > 0, "la operadora envía el formulario completo en una sola llamada" + (r.error ? ": " + r.error : ""));
  let s = await solicitud(S1);
  ok(s?.estado === "pendiente" && Number(s?.afiliado_id) === AFS && s?.cargado_por === U.kop && s?.cargado_por_nombre === "Olga Operadora" && !!s?.cargado_en
    && s?.decidido_por === null && s?.formulario_id === null && s?.motivo_rechazo === null, "queda pendiente, con quién lo cargó y cuándo");
  r = await q("select nombre_generico, presentacion, dosis_diaria, cambio_dosis, posologia, orden from public.cob_formularios_medicamentos where solicitud_id = $1 order by orden", [S1]);
  ok(r.rows.length === 2 && r.rows[0].orden === 1 && r.rows[0].cambio_dosis === false && r.rows[1].nombre_generico === "Insulina Ficticia" && r.rows[1].cambio_dosis === true && r.rows[1].posologia === "Antes de\ncenar",
    "guarda los medicamentos limpios y en orden");
  r = await q("select ruta, nombre, mime, bytes from public.cob_formularios_archivos where solicitud_id = $1 order by orden", [S1]);
  ok(r.rows.length === 2 && r.rows[0].bytes === 2000 && r.rows[1].nombre === "..fotoinventada.png", "guarda los archivos con su tamaño real y el nombre limpio");
  ok(err(await enviar(U.fambos, AFS), "formulario_en_espera"), "un solo pendiente por afiliado: formulario_en_espera");
  ok(/cob_formularios_un_pendiente/.test((await q("insert into public.cob_formularios_solicitudes (afiliado_id, cargado_por, cargado_por_nombre) values ($1, $2, 'x')", [AFS, U.kop])).error ?? ""),
    "y lo asegura un índice único, aun como superusuario");
  const OTRO = await nuevoAf();
  ok(err(await usuario(U.kop, ENVIAR, [OTRO, JSON.stringify([med()]), JSON.stringify([archivoOk])]), "adjunto_usado"), "un archivo ya usado no sirve para otro formulario");
  r = await q("select column_default d, is_nullable nn from information_schema.columns where table_name = 'cob_formularios_medicamentos' and column_name = 'cambio_dosis'");
  ok(r.rows[0]?.d === null && r.rows[0]?.nn === "NO", "cambio_dosis es obligatorio y sin valor por defecto");

  // -- 6) Nadie lee ni escribe directo lo que no le toca
  const TABLAS_FORM = ["cob_formularios_solicitudes", "cob_formularios_medicamentos", "cob_formularios_archivos", "cob_formularios_accesos", "cob_medicacion_historial"];
  r = await q(`select relname from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity and relname in (${TABLAS_FORM.map((t) => `'${t}'`).join()})`);
  ok(r.rows.length === 5, "las 5 tablas nuevas tienen RLS");
  const filasDe = async (uid, t) => {
    const v = await usuario(uid, `select 1 from public.${t}`);
    return v.error ? -1 : v.rows.length;
  };
  const SIN_AREA = [U.kadm, U.kemp, U.kinac, U.fmed, U.fmedin];
  for (const t of TABLAS_FORM.slice(0, 3)) {
    ok((await filasDe(U.kop, t)) > 0 && (await filasDe(U.kadm2, t)) > 0, `${t}: la ve quien gestiona coberturas`);
    let nadie = !!(await como("anon", null, `select 1 from public.${t}`)).error;
    for (const uid of SIN_AREA) nadie = nadie && (await filasDe(uid, t)) === 0;
    ok(nadie, `${t}: no la ven un admin sin permiso, un empleado, un inactivo, el médico ni sin sesión`);
  }
  const columnaDe = (t) => ({ cob_formularios_solicitudes: "afiliado_id", cob_medicacion_historial: "linea_id" })[t] ?? "solicitud_id";
  for (const t of TABLAS_FORM) {
    let falla = true;
    for (const uid of [U.kop, U.fmed, U.fambos]) {
      for (const sql of [`insert into public.${t} default values`, `update public.${t} set ${columnaDe(t)} = 1`, `delete from public.${t}`]) falla = falla && /permission denied/.test((await usuario(uid, sql)).error ?? "");
    }
    ok(falla, `${t}: ni el área ni el médico escriben directo`);
  }
  const TODAS_COB = (await q("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v') and relname like 'cob\\_%' order by 1")).rows.map((x) => x.relname);
  const visiblesMed = [];
  for (const t of TODAS_COB) if ((await usuario(U.fmed, `select 1 from public.${t} limit 1`)).rows.length > 0) visiblesMed.push(t);
  ok(TODAS_COB.length >= 18 && visiblesMed.length === 0, `el médico no lee directo ninguna tabla ni vista cob_* (${TODAS_COB.length}; ve: ${visiblesMed.join() || "ninguna"})`);
  ok((await usuario(U.fmed, "select name from storage.objects where bucket_id = 'coberturas'")).rows.length === 0
    && (await usuario(U.kop, "select name from storage.objects where bucket_id = 'coberturas'")).rows.length > 0, "el médico no ve ningún archivo de pedidos");
  let cerradas = true;
  for (const [sql, params] of [
    [COB.afiliado, [null, afiliado({ dni: "47999999", cuil: null })]], [COB.medicacion, [null, AFS, null, "Directa Inventada", null, false]],
    ["select public.cob_importar_padron('[]'::jsonb)", []], ["select public.cob_crear_pedido('{}'::jsonb)", []], ["select public.cob_importar_pedidos('[]'::jsonb)", []],
    [CANCELAR, [S1]], ["select public.cob_registrar_adjunto(1::bigint, 'receta', 'x', 'x', 'x', null)", []],
  ]) cerradas = cerradas && err(await usuario(U.fmed, sql, params), "no_autorizado");
  ok(cerradas, "el médico no usa ninguna RPC del área (padrón, medicación, pedidos, adjuntos, cancelar)");

  // -- 7) Bandeja y contador del médico
  const CONF = await nuevoAf({ es_confidencial: true, codigo_confidencial: "QWFRM", apellido_nombre: "Nombre Secreto Inventado", programas: [{ programa: "hiv", diagnostico: "HIV (inventado)", porcentaje: null }] });
  const dniConf = String(dniForm);
  r = await enviar(U.kop, CONF, [med({ nombre_generico: "Tenofovir Ficticio", cambio_dosis: true })]);
  const S2 = idCob(r);
  ok(!r.error && S2 > S1, "se envía el de un afiliado confidencial" + (r.error ? ": " + r.error : ""));
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kop, "quien gestiona"], [U.kinac, "inactivo con gestiona"], [U.fmedin, "médico inactivo"]]) {
    let cerrado = true;
    for (const [sql, p] of [[BANDEJA, ["pendientes", 50, 0]], [BANDEJA, [null, null, null]], [DETALLE, [S1]], [DETALLE, [999999]], [CONTAR, []], [DECIDIR, [S1, true, null]], [DECIDIR, [999999, null, null]]]) {
      cerrado = cerrado && err(await usuario(uid, sql, p), "no_autorizado");
    }
    ok(cerrado, `${quien}: no_autorizado en bandeja, detalle, contador y decisión`);
  }
  let anonNo = true;
  for (const [sql, p] of [[BANDEJA, ["pendientes", 50, 0]], [DETALLE, [S1]], [CONTAR, []], [DECIDIR, [S1, true, null]], [CANCELAR, [S1]], [SUSCR, [S1]], [ARCHIVO, [UA()]]]) {
    anonNo = anonNo && /permission denied/.test((await como("anon", null, sql, p)).error ?? "");
  }
  ok(anonNo, "sin sesión no se llama a ninguna RPC de formularios");
  ok((await usuario(U.fmed, CONTAR)).rows[0]?.n === 2, "el médico cuenta 2 pendientes");
  r = await usuario(U.fmed, BANDEJA, ["pendientes", 50, 0]);
  const b = r.rows[0]?.r;
  ok(b?.total === 2 && b?.filas?.map((f) => f.id).join() === `${S1},${S2}`, "pendientes: del más viejo al más nuevo, con el total" + (r.error ? ": " + r.error : ""));
  const fConf = b?.filas?.[1];
  ok(fConf?.afiliado === "QWFRM" && fConf?.confidencial === true && fConf?.dni === null && fConf?.hay_cambio_dosis === true && fConf?.cantidad_medicamentos === 1
    && !new RegExp(`Secreto|${dniConf}|HIV|hiv|Tenofovir`).test(JSON.stringify(fConf)), "en la lista, un confidencial va con su código, sin nombre, DNI, programa ni medicación");
  ok(b?.filas?.[0]?.afiliado?.startsWith("Formulario Inventado") && /^472\d{5}$/.test(b?.filas?.[0]?.dni ?? "") && b?.filas?.[0]?.cargado_por === "Olga Operadora" && b?.filas?.[0]?.propia === false,
    "los demás van con nombre, DNI y quién lo cargó");
  r = await usuario(U.fmed, BANDEJA, ["pendientes", 1, 1]);
  ok(r.rows[0]?.r?.total === 2 && r.rows[0]?.r?.filas?.length === 1 && r.rows[0]?.r?.filas[0].id === S2, "la bandeja se pagina (límite y desde)");
  r = await usuario(U.fmed, BANDEJA, ["revisados", 50, 0]);
  ok(r.rows[0]?.r?.total === 0 && r.rows[0]?.r?.filas?.length === 0, "revisados: vacío por ahora, con una lista vacía");
  let malas = true;
  for (const p of [["todos", 50, 0], [null, 50, 0], ["pendientes", 0, 0], ["pendientes", 101, 0], ["pendientes", 50, -1], ["pendientes", null, 0]]) malas = malas && err(await usuario(U.fmed, BANDEJA, p), "datos_invalidos");
  ok(malas, "bandeja: vista, límite o desde inválidos dan datos_invalidos");
  ok((await n("select count(*)::int n from public.cob_formularios_accesos")) === 0, "mirar la lista no anota accesos");

  // -- 8) Detalle, accesos y archivos
  const archConf = (await q("select ruta, id from public.cob_formularios_archivos where solicitud_id = $1", [S2])).rows[0] ?? {};
  ok((await usuario(U.fmed, VER_FORM, [archConf.ruta])).rows.length === 0 && err(await usuario(U.fmed, ARCHIVO, [archConf.id]), "archivo_no_disponible"),
    "el médico no baja un archivo sin haber abierto antes el detalle (así todo acceso queda anotado)");
  r = await usuario(U.fmed, DETALLE, [S2]);
  let d = r.rows[0]?.r;
  ok(d?.afiliado?.nombre === "Nombre Secreto Inventado" && d?.afiliado?.codigo === "QWFRM" && d?.afiliado?.confidencial === true && d?.afiliado?.dni === dniConf
    && d?.afiliado?.programas?.[0]?.programa === "hiv" && d?.afiliado?.programas?.[0]?.diagnostico === "HIV (inventado)", "el detalle trae el nombre completo, DNI, programas y diagnóstico" + (r.error ? ": " + r.error : ""));
  ok(d?.solicitud?.id === S2 && d?.solicitud?.estado === "pendiente" && d?.solicitud?.propia === false && d?.medicamentos?.length === 1 && d?.medicamentos[0].cambio_dosis === true && d?.medicamentos[0].posologia === med().posologia
    && d?.archivos?.length === 1 && d?.archivos[0].id === archConf.id && d?.formulario_anterior === null && d?.medicacion_anterior === null, "y la solicitud, sus medicamentos, sus archivos y que no hay nada anterior");
  ok(!!d && !/"(ruta|cuil|localidad|notas|perfil_id|afiliado_id)"/.test(JSON.stringify(d)), "el detalle no trae rutas de archivos, CUIL, localidad, notas ni ids de personas");
  r = await q("select solicitud_id, perfil_id, perfil_nombre, abierto_en from public.cob_formularios_accesos");
  ok(r.rows.length === 1 && Number(r.rows[0].solicitud_id) === S2 && r.rows[0].perfil_id === U.fmed && r.rows[0].perfil_nombre === "Mara Médica" && !!r.rows[0].abierto_en, "abrir el detalle deja anotado quién y cuándo");
  r = await q("select column_name from information_schema.columns where table_name = 'cob_formularios_accesos' order by ordinal_position");
  ok(r.rows.map((x) => x.column_name).join() === "id,solicitud_id,perfil_id,perfil_nombre,abierto_en", "el registro de accesos no tiene datos de salud");
  let soloArea = (await filasDe(U.kop, "cob_formularios_accesos")) === 1 && !!(await como("anon", null, "select 1 from public.cob_formularios_accesos")).error;
  for (const uid of SIN_AREA) soloArea = soloArea && (await filasDe(uid, "cob_formularios_accesos")) === 0;
  ok(soloArea, "los accesos los lee solo quien gestiona coberturas");
  let bajan = (await usuario(U.fmed, VER_FORM, [archConf.ruta])).rows.length === 1 && (await usuario(U.kop, VER_FORM, [archConf.ruta])).rows.length === 1
    && (await como("anon", null, VER_FORM, [archConf.ruta])).rows.length === 0;
  for (const uid of [U.fmed2, U.fmedin, U.kemp, U.kadm, U.kinac]) bajan = bajan && (await usuario(uid, VER_FORM, [archConf.ruta])).rows.length === 0;
  ok(bajan, "después, baja el archivo ese médico y el área; nadie más (ni otro médico que no lo abrió)");
  r = await usuario(U.fmed, ARCHIVO, [archConf.id]);
  ok(r.rows[0]?.r?.ruta === archConf.ruta && r.rows[0]?.r?.mime === "application/pdf" && r.rows[0]?.r?.bytes === 2000 && !!r.rows[0]?.r?.nombre, "cob_formulario_archivo da ruta, nombre, tipo y tamaño para entregarlo");
  ok(!(await usuario(U.kop, ARCHIVO, [archConf.id])).error && err(await usuario(U.kemp, ARCHIVO, [archConf.id]), "no_autorizado") && err(await usuario(U.kadm, ARCHIVO, [UA()]), "no_autorizado")
    && err(await usuario(U.kop, ARCHIVO, [UA()]), "archivo_no_disponible"), "y solo a quien gestiona o autoriza");
  ok(err(await usuario(U.fmed, DETALLE, [999999]), "solicitud_no_encontrada") && err(await usuario(U.fmed, DETALLE, [null]), "solicitud_no_encontrada"), "el detalle de una que no existe da solicitud_no_encontrada");

  // -- 9) Cancelar
  const ACAN = await nuevoAf();
  const S3 = idCob(await enviar(U.kop, ACAN));
  ok(err(await usuario(U.kemp, CANCELAR, [S3]), "no_autorizado") && err(await usuario(U.kadm, CANCELAR, [999999]), "no_autorizado"), "sin gestiona_coberturas no se cancela");
  r = await usuario(U.fambos, CANCELAR, [S3]);
  s = await solicitud(S3);
  ok(idCob(r) === S3 && s?.estado === "cancelado" && s?.cancelado_por === U.fambos && s?.cancelado_por_nombre === "Ada Ambos" && !!s?.cancelado_en && s?.decidido_por === null, "quien gestiona cancela un pendiente y queda quién" + (r.error ? ": " + r.error : ""));
  ok(err(await usuario(U.kop, CANCELAR, [S3]), "solicitud_ya_resuelta") && err(await usuario(U.kop, CANCELAR, [999999]), "solicitud_no_encontrada"), "una cancelada no se cancela otra vez; una que no existe, tampoco");
  ok(err(await usuario(U.fmed, DETALLE, [S3]), "solicitud_no_encontrada") && err(await usuario(U.fmed, DECIDIR, [S3, true, null]), "solicitud_ya_resuelta"), "el médico no ve una cancelada ni la decide");
  r = await enviar(U.kop, ACAN);
  const S4 = idCob(r);
  ok(!r.error && S4 > S3, "después de cancelar se puede enviar otro");

  // -- 10) Decidir: motivo, propia, rechazo
  const HOY_F = (await q("select private.hoy_ar()::text d")).rows[0].d;
  await q("insert into public.cob_formularios_cronicidad (afiliado_id, fecha, cargado_por_nombre) values ($1, private.hoy_ar() - 150, 'Anterior Inventada')", [ACAN]);
  const vigente = async (af) => (await q("select id, fecha::text f, public.cob_estado_cronicidad(fecha, private.hoy_ar()) e from public.cob_formulario_vigente where afiliado_id = $1", [af])).rows[0];
  const antesRech = await vigente(ACAN);
  for (const [params, codigo, desc] of [
    [[S4, false, null], "motivo_requerido", "rechazar sin motivo"], [[S4, false, "  no "], "motivo_requerido", "un motivo de 2 letras"],
    [[S4, false, "x".repeat(501)], "motivo_invalido", "un motivo de 501"], [[S4, null, "x"], "datos_invalidos", "sin decir si autoriza"],
    [[S4, true, "un motivo"], "datos_invalidos", "autorizar con motivo"], [[999999, true, null], "solicitud_no_encontrada", "una que no existe"], [[null, true, null], "solicitud_no_encontrada", "sin id"],
  ]) ok(err(await usuario(U.fmed, DECIDIR, params), codigo), `decidir, ${desc}: ${codigo}`);
  ok((await solicitud(S4))?.estado === "pendiente", "y sigue pendiente");
  const SP = idCob(await enviar(U.fambos, await nuevoAf()));
  ok(err(await usuario(U.fambos, DECIDIR, [SP, true, null]), "solicitud_propia") && err(await usuario(U.fambos, DECIDIR, [SP, false, "Motivo inventado"]), "solicitud_propia"), "quien lo cargó no lo decide, aunque tenga los dos permisos");
  ok((await usuario(U.fambos, BANDEJA, ["pendientes", 50, 0])).rows[0]?.r?.filas?.find((f) => f.id === SP)?.propia === true, "y la bandeja le avisa que es propia");
  ok(/check constraint/.test((await q("update public.cob_formularios_solicitudes set estado = 'rechazado', decidido_por = cargado_por, decidido_por_nombre = 'x', decidido_en = now(), motivo_rechazo = 'directo' where id = $1", [SP])).error ?? ""), "y no se puede ni como superusuario");
  const medAntes = await n("select count(*)::int n from public.cob_medicacion_habitual");
  r = await usuario(U.fmed, DECIDIR, [S4, false, "  Falta la firma\ny el sello  "]);
  s = await solicitud(S4);
  ok(!r.error && r.rows[0]?.r?.estado === "rechazado" && r.rows[0]?.r?.fecha === null && r.rows[0]?.r?.vence === null && s?.estado === "rechazado" && s?.motivo_rechazo === "Falta la firma\ny el sello" && s?.decidido_por === U.fmed && s?.decidido_por_nombre === "Mara Médica" && s?.formulario_id === null,
    "el médico rechaza con motivo" + (r.error ? ": " + r.error : ""));
  const despRech = await vigente(ACAN);
  ok(antesRech?.id > 0 && despRech?.id === antesRech.id && despRech?.f === antesRech.f && (await n("select count(*)::int n from public.cob_medicacion_habitual")) === medAntes, "un rechazo no cambia la vigencia anterior ni la medicación");

  // -- 11) Autorizar: formulario de hoy, vence a los 6 meses, medicación autorizada
  const AAUT = await nuevoAf({ formulario_sin_fecha: true });
  const drogaVad = idCob(await usuario(U.kop, COB.droga, [null, droga({ nombre: "Losartán Ficticio", presentacion: "50 mg x 30 comp." })]));
  for (const [drogaId, desc, cant] of [[null, "METFORMINA FICTICIA 850 MG", 2], [null, "Insulina Ficticia Combinada", 1], [drogaVad, "Losartan nombre viejo", 1], [null, "Aspirina Ficticia 100 mg", 1]]) {
    await usuario(U.kop, COB.medicacion, [null, AAUT, drogaId, desc, cant, false]);
  }
  await q("update public.cob_medicacion_habitual set aplica_sur = true where afiliado_id = $1 and descripcion not like 'Aspirina%'", [AAUT]);
  r = await enviar(U.kop, AAUT, [
    med({ nombre_generico: "Metformina Ficticia" }), med({ nombre_generico: "Insulina Ficticia", presentacion: "100 UI x 5" }),
    med({ nombre_generico: "LOSARTAN ficticio", presentacion: "50 mg x 30 comp.", cambio_dosis: true }), med({ nombre_generico: "Aspirina Ficticia", presentacion: "100 mg x 30" }),
  ]);
  const S5 = idCob(r);
  d = (await usuario(U.fmed, DETALLE, [S5])).rows[0]?.r;
  ok(d?.medicacion_anterior?.origen === "area" && d?.medicacion_anterior?.autorizada_en === null && d?.medicacion_anterior?.lineas?.length === 4
    && d?.medicacion_anterior?.lineas.some((l) => l.descripcion === "METFORMINA FICTICIA 850 MG" && l.cantidad_mensual === 2 && l.dosis_diaria === null),
    "sin una autorización previa, el detalle muestra la medicación que cargó el área");
  const antesAut = await n("select count(*)::int n from public.cob_formularios_cronicidad where afiliado_id = $1", [AAUT]);
  r = await usuario(U.fmed, DECIDIR, [S5, true, "  "]);
  s = await solicitud(S5);
  const vig = await vigente(AAUT);
  const VENCE = (await q("select ($1::date + interval '6 months')::date::text d", [HOY_F])).rows[0].d;
  ok(!r.error && r.rows[0]?.r?.id === S5 && r.rows[0]?.r?.estado === "autorizado" && r.rows[0]?.r?.fecha === HOY_F && r.rows[0]?.r?.vence === VENCE, "autorizar devuelve la fecha de hoy y el vencimiento a 6 meses" + (r.error ? ": " + r.error : ""));
  ok(antesAut === 0 && s?.estado === "autorizado" && Number(s?.formulario_id) === Number(vig?.id) && vig?.f === HOY_F && vig?.e === "vigente", "crea el formulario de cronicidad de hoy y queda enlazado");
  r = await q("select public.cob_estado_cronicidad(fecha, $2::date) a, public.cob_estado_cronicidad(fecha, $2::date + 1) b, cargado_por_nombre c from public.cob_formulario_vigente where afiliado_id = $1", [AAUT, VENCE]);
  ok(r.rows[0]?.a === "por_vencer" && r.rows[0]?.b === "vencido" && r.rows[0]?.c === "Mara Médica", "vence a los 6 meses de hoy y figura el médico");
  ok((await q("select formulario_sin_fecha f from public.cob_afiliados where id = $1", [AAUT])).rows[0]?.f === false, "apaga formulario_sin_fecha");
  r = await q("select m.*, f.dosis_diaria from public.cob_medicacion_habitual m left join public.cob_formularios_medicamentos f on f.id = m.solicitud_medicamento_id where afiliado_id = $1 order by m.id", [AAUT]);
  ok(r.rows.length === 4 && r.rows.every((x) => x.origen === "formulario" && x.dosis_diaria) && r.rows[0].descripcion === "Metformina Ficticia 850 mg x 30 comp.", "la medicación vigente pasa a ser la del formulario, enlazada a sus datos");
  ok(r.rows[0]?.aplica_sur === true, "conserva aplica_sur si la droga coincide (mismo nombre + dosis)");
  ok(r.rows[1]?.aplica_sur === false, "no lo conserva si el nombre coincide solo en parte (puede ser otra droga)");
  ok(r.rows[2]?.aplica_sur === true && Number(r.rows[2]?.droga_id) === drogaVad, "vincula la droga del vademécum (mismo nombre y presentación) y conserva aplica_sur por esa droga");
  ok(r.rows[3]?.aplica_sur === false, "si la de antes no aplicaba al SUR, la nueva tampoco");
  r = await q("select * from public.cob_medicacion_historial where afiliado_id = $1 order by linea_id", [AAUT]);
  ok(r.rows.length === 4 && r.rows.every((x) => x.origen === "area" && Number(x.reemplazada_por) === S5 && x.archivada_en && x.creado_por === U.kop) && r.rows[0].aplica_sur === true && Number(r.rows[0].cantidad_mensual) === 2,
    "la anterior queda en el historial, completa, con su origen y la solicitud que la reemplazó");
  soloArea = (await filasDe(U.kop, "cob_medicacion_historial")) > 0 && !!(await como("anon", null, "select 1 from public.cob_medicacion_historial")).error;
  for (const uid of SIN_AREA) soloArea = soloArea && (await filasDe(uid, "cob_medicacion_historial")) === 0;
  ok(soloArea, "cob_medicacion_historial la ve solo quien gestiona");
  d = (await usuario(U.fmed, DETALLE, [S5])).rows[0]?.r;
  ok(d?.medicacion_anterior?.origen === "area" && d?.medicacion_anterior?.lineas?.length === 4 && d?.formulario_anterior === null && d?.solicitud?.decidido_por === "Mara Médica", "al reabrirla, compara con lo que había antes de decidir (no con lo que ella misma autorizó)");

  // -- 12) Doble decisión y decisión inmutable
  ok(err(await usuario(U.fmed2, DECIDIR, [S5, false, "Otro motivo"]), "solicitud_ya_resuelta") && err(await usuario(U.fmed, DECIDIR, [S5, true, null]), "solicitud_ya_resuelta") && err(await usuario(U.fmed2, DECIDIR, [S4, true, null]), "solicitud_ya_resuelta"),
    "otro médico (o el mismo) no decide dos veces: solicitud_ya_resuelta");
  ok((await n("select count(*)::int n from public.cob_formularios_cronicidad where afiliado_id = $1", [AAUT])) === 1, "y no se crea un segundo formulario");
  r = await q("select prosrc from pg_proc where proname = 'cob_decidir_formulario'");
  ok(/for update/i.test(r.rows[0]?.prosrc ?? ""), "decidir bloquea la fila (dos médicos a la vez: gana uno)");
  ok(err(await usuario(U.kop, CANCELAR, [S5]), "solicitud_ya_resuelta"), "una decidida no se cancela");
  let fijo = true;
  for (const id of [S3, S4, S5]) {
    for (const sql of ["update public.cob_formularios_solicitudes set motivo_rechazo = 'otro motivo' where id = $1", "update public.cob_formularios_solicitudes set estado = 'pendiente' where id = $1", "delete from public.cob_formularios_solicitudes where id = $1"]) {
      fijo = fijo && err(await q(sql, [id]), "historial_no_se_modifica");
    }
  }
  ok(fijo, "una solicitud decidida o cancelada no se edita ni se borra, ni como superusuario");
  ok(err(await q("delete from public.cob_formularios_solicitudes where id = $1", [S1]), "historial_no_se_modifica") && err(await q("update public.cob_formularios_solicitudes set cargado_por_nombre = 'Otra' where id = $1", [S1]), "historial_no_se_modifica")
    && err(await q("update public.cob_formularios_solicitudes set afiliado_id = $2, estado = 'cancelado', cancelado_por = cargado_por, cancelado_por_nombre = 'x', cancelado_en = now() where id = $1", [S1, OTRO]), "historial_no_se_modifica"),
    "una pendiente tampoco se borra ni cambia de datos");
  for (const t of ["cob_formularios_medicamentos", "cob_formularios_archivos", "cob_formularios_accesos", "cob_medicacion_historial"]) {
    ok(err(await q(`update public.${t} set ${columnaDe(t)} = 1`), "historial_no_se_modifica")
      && err(await q(`delete from public.${t}`), "historial_no_se_modifica") && err(await q(`truncate public.${t} cascade`), "historial_no_se_modifica"),
      `${t}: no se edita, borra ni vacía, ni como superusuario`);
  }
  ok(err(await q("truncate public.cob_formularios_solicitudes cascade"), "historial_no_se_modifica"), "las solicitudes tampoco se vacían");
  ok(err(await q("insert into public.cob_formularios_medicamentos (solicitud_id, orden, nombre_generico, presentacion, dosis_diaria, cambio_dosis, posologia) values ($1, 9, 'Colada', 'x', 'x', false, 'x')", [S5]), "historial_no_se_modifica")
    && err(await q("insert into public.cob_formularios_archivos (solicitud_id, orden, ruta, mime, bytes, nombre) values ($1, 5, 'x', 'image/png', 1, 'x')", [S5]), "historial_no_se_modifica"), "a una decidida no se le suman medicamentos ni archivos");

  // -- 13) La medicación autorizada no la cambia el área
  const lineaAut = (await q("select id from public.cob_medicacion_habitual where afiliado_id = $1 order by id limit 1", [AAUT])).rows[0]?.id;
  ok(err(await usuario(U.kop, COB.medicacion, [lineaAut, AAUT, null, "Cambiada a mano", 1, false]), "medicacion_autorizada") && err(await usuario(U.kop, COB.medicacion, [lineaAut, AAUT, null, null, null, true]), "medicacion_autorizada")
    && (await q("select descripcion d from public.cob_medicacion_habitual where id = $1", [lineaAut])).rows[0]?.d === "Metformina Ficticia 850 mg x 30 comp.", "el área no edita ni quita una línea autorizada: medicacion_autorizada");
  r = await usuario(U.kop, COB.medicacion, [null, AAUT, null, "Agregada por el área", 1, false]);
  const lineaArea = idCob(r);
  ok(!r.error && (await q("select origen o from public.cob_medicacion_habitual where id = $1", [lineaArea])).rows[0]?.o === "area" && idCob(await usuario(U.kop, COB.medicacion, [lineaArea, AAUT, null, "Agregada por el área 2", 2, false])) === lineaArea
    && idCob(await usuario(U.kop, COB.medicacion, [lineaArea, AAUT, null, null, null, true])) === lineaArea, "sí agrega, edita y quita las suyas");

  // -- 14) Renovar: compara con lo autorizado y lo guarda en el historial
  r = await enviar(U.kop, AAUT, [med({ dosis_diaria: "3 comprimidos", cambio_dosis: true })]);
  const S6 = idCob(r);
  ok(!r.error && S6 > S5, "se puede renovar antes del vencimiento" + (r.error ? ": " + r.error : ""));
  ok(Number((await vigente(AAUT))?.id) === Number(vig?.id), "mientras está pendiente vale el anterior");
  d = (await usuario(U.fmed2, DETALLE, [S6])).rows[0]?.r;
  ok(d?.formulario_anterior?.fecha === HOY_F && d?.formulario_anterior?.vence === VENCE && d?.formulario_anterior?.estado === "vigente", "el detalle trae el formulario anterior, su vencimiento y su estado");
  ok(d?.medicacion_anterior?.origen === "formulario" && !!d?.medicacion_anterior?.autorizada_en && d?.medicacion_anterior?.lineas?.length === 4 && d?.medicacion_anterior?.lineas[0].nombre_generico === "Metformina Ficticia" && d?.medicacion_anterior?.lineas[0].dosis_diaria === "2 comprimidos",
    "y la medicación autorizada anterior con su dosis");
  r = await usuario(U.fmed2, DECIDIR, [S6, true, null]);
  ok(!r.error && (await n("select count(*)::int n from public.cob_medicacion_habitual where afiliado_id = $1", [AAUT])) === 1, "al autorizar la renovación queda solo la medicación nueva" + (r.error ? ": " + r.error : ""));
  r = await q("select origen, count(*)::int n from public.cob_medicacion_historial where afiliado_id = $1 group by 1 order by 1", [AAUT]);
  ok(r.rows.map((x) => `${x.origen}:${x.n}`).join() === "area:4,formulario:4", "el historial distingue la del área y la del formulario previo");
  ok((await q("select aplica_sur a from public.cob_medicacion_habitual where afiliado_id = $1", [AAUT])).rows[0]?.a === true, "aplica_sur pasa de un formulario al siguiente");
  ok(Number((await vigente(AAUT))?.id) > Number(vig?.id), "el vigente es el de la última autorización");
  r = (await usuario(U.fmed, BANDEJA, ["revisados", 50, 0])).rows[0]?.r;
  ok(r?.total === 3 && r?.filas?.map((f) => f.id).join() === `${S6},${S5},${S4}` && r?.filas?.[2]?.estado === "rechazado" && r?.filas?.[0]?.decidido_por === "Mateo Médico", "revisados: lo último decidido primero, sin las canceladas");

  // -- 15) El atajo de la fecha sola queda cerrado y los importadores siguen andando
  r = await q("select has_function_privilege('authenticated', 'public.cob_registrar_formulario(bigint, date)', 'execute') a, has_function_privilege('anon', 'public.cob_registrar_formulario(bigint, date)', 'execute') b");
  ok(r.rows[0]?.a === false && r.rows[0]?.b === false && /permission denied/.test((await usuario(U.kop, COB.formulario, [AFS, HOY_F])).error ?? ""), "cob_registrar_formulario ya no se llama desde la app, ni con gestiona_coberturas");
  const filaImp = (dni, meds) => ({
    dni, cuil: null, apellido_nombre: "Importado Después Inventado", es_confidencial: false, codigo_confidencial: null, condicion: null, obra_social: null, plan: null, provincia: null, localidad: null, notas: null,
    formularios: ["2025-12-01"], formulario_sin_fecha: false, programas: [], medicaciones: meds.map((x) => ({ descripcion: x, aplica_sur: true })),
  });
  const IMP_P = "select public.cob_importar_padron($1::jsonb) as r";
  r = await usuario(U.kop, IMP_P, [JSON.stringify([filaImp("47900001", ["Importada Inventada 10 mg"])])]);
  ok(r.rows[0]?.r?.creados === 1 && (await n("select count(*)::int n from public.cob_formularios_cronicidad f join public.cob_afiliados a on a.id = f.afiliado_id where a.dni = '47900001'")) === 1
    && (await q("select m.origen o, m.aplica_sur s from public.cob_medicacion_habitual m join public.cob_afiliados a on a.id = m.afiliado_id where a.dni = '47900001'")).rows.map((x) => `${x.o},${x.s}`).join() === "area,true",
    "el importador del padrón sigue cargando formularios con fecha y medicación " + (r.error ?? JSON.stringify(r.rows[0]?.r?.problemas)));
  const dniAut = (await q("select dni from public.cob_afiliados where id = $1", [AAUT])).rows[0]?.dni;
  const loteAut = JSON.stringify([filaImp(dniAut, ["METFORMINA FICTICIA 850 MG", "Nueva del Excel Inventada"])]);
  r = await usuario(U.kop, IMP_P, [loteAut]);
  ok(!r.error && r.rows[0]?.r?.con_problemas === 0 && (await n("select count(*)::int n from public.cob_medicacion_habitual where afiliado_id = $1", [AAUT])) === 1
    && (await n("select count(*)::int n from public.cob_medicacion_historial where afiliado_id = $1 and descripcion = 'Nueva del Excel Inventada' and origen = 'area' and aplica_sur and reemplazada_por is null", [AAUT])) === 1
    && (await n("select count(*)::int n from public.cob_medicacion_historial where afiliado_id = $1", [AAUT])) === 9,
    "importar el Excel no cambia la medicación autorizada: lo nuevo va al historial y lo que ya estaba no se repite " + (r.error ?? JSON.stringify(r.rows[0]?.r)));
  r = await usuario(U.kop, IMP_P, [loteAut]);
  ok(r.rows[0]?.r?.sin_cambios === 1, "y la segunda corrida no cambia nada");
  r = await usuario(U.kop, "select public.cob_crear_pedido($1::jsonb) as r", [JSON.stringify({ afiliado_id: AAUT, items: [{ descripcion: "Metformina Ficticia 850 mg x 30 comp.", cantidad: 1 }] })]);
  ok(!r.error && r.rows[0]?.r?.cronicidad_estado === "vigente", "el pedido nuevo ve el formulario autorizado como vigente" + (r.error ? ": " + r.error : ""));

  // -- 16) Avisos push: a quién, y solo para la solicitud propia
  const punta = (x) => `https://push.prueba.invalid/form-${x}`;
  for (const [uid, x] of [[U.fmed, "med"], [U.fmed2, "med2"], [U.kop, "kop"], [U.fambos, "ambos"], [U.kemp, "emp"]]) await usuario(uid, INS_SUB, [punta(x), SUB_P256DH, SUB_AUTH]);
  await q("insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)", [U.fmedin, punta("medin"), SUB_P256DH, SUB_AUTH]);
  const puntas = (x) => x.rows.map((f) => f.endpoint.split("form-")[1]).sort().join();
  r = await usuario(U.kop, SUSCR, [S1]);
  ok(puntas(r) === "ambos,med,med2" && Object.keys(r.rows[0] ?? {}).sort().join() === "auth,endpoint,p256dh", "quien lo cargó obtiene las suscripciones de los médicos activos (" + (r.error ?? puntas(r)) + ")");
  ok(puntas(await usuario(U.fambos, SUSCR, [SP])) === "med,med2", "sin las propias");
  ok(puntas(await usuario(U.fmed2, SUSCR, [S6])) === "kop", "quien decidió obtiene las de quien lo cargó");
  let cerradoPush = true;
  for (const [uid, id] of [[U.kadm2, S1], [U.fmed, S1], [U.fmed, S6], [U.kop, S6], [U.kop, S3], [U.kemp, S1], [U.kadm, S1], [U.fmedin, S1], [U.kop, 999999], [U.kop, null]]) {
    cerradoPush = cerradoPush && err(await usuario(uid, SUSCR, [id]), "no_autorizado");
  }
  ok(cerradoPush, "nadie más lee suscripciones: ni otra persona del área, ni un médico que no decidió, ni de una cancelada");
  ok(err(await usuario(U.kop, SUS_DE, [U.fmed]), "no_autorizado"), "suscripciones_de sigue siendo solo de admins");
  await db.exec("alter table public.cob_formularios_solicitudes disable trigger user").catch(() => {});
  await q("update public.cob_formularios_solicitudes set cargado_en = now() - interval '16 minutes' where id = $1", [S1]);
  await db.exec("alter table public.cob_formularios_solicitudes enable trigger user").catch(() => {});
  ok(err(await usuario(U.kop, SUSCR, [S1]), "no_autorizado"), "pasados 15 minutos del envío ya no se leen suscripciones");

  // -- 17) Archivos huérfanos, y la vigencia con una fecha fija
  const viejo = rutaForm(U.kop);
  await q(`insert into storage.objects (bucket_id, name, metadata, created_at) values ('${BUCKET_FORM}', $1, $2::jsonb, now() - interval '25 hours')`, [viejo, meta("application/pdf")]);
  await q("update storage.objects set created_at = now() - interval '25 hours' where name = $1", [archConf.ruta]);
  r = await q("select ruta from private.cob_formularios_huerfanos()");
  ok(r.rows.some((x) => x.ruta === viejo) && !r.rows.some((x) => x.ruta === archConf.ruta), "cob_formularios_huerfanos lista los viejos sin enviar, no los usados");
  r = await q("select ruta from private.cob_adjuntos_huerfanos()");
  ok(!r.error && !!archConf.ruta && !r.rows.some((x) => x.ruta === viejo || x.ruta === archConf.ruta), "la limpieza de los pedidos no lista archivos de formularios");
  await db.exec("create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select '2026-08-31'::date $$");
  r = await usuario(U.fmed, DECIDIR, [S2, true, null]);
  ok(r.rows[0]?.r?.fecha === "2026-08-31" && r.rows[0]?.r?.vence === "2027-02-28", "autorizado un 31/08 vence el 28/02 (usa el día de Argentina de la base)" + (r.error ? ": " + r.error : ""));
  await db.exec("create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$");

  // -- 18) Tarea 3: el importador del padrón ya no esquiva al médico
  const fijarHoy = (dia) => db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select '${dia}'::date $$`);
  await fijarHoy("2026-12-31"); // último día en que el Excel todavía carga fechas
  const datosImp = (dni, formularios, extra = {}) => ({
    dni, cuil: null, apellido_nombre: `Importado Tarea Tres ${dni}`, es_confidencial: false, codigo_confidencial: null, condicion: null, obra_social: null, plan: null,
    provincia: null, localidad: null, notas: null, formularios, formulario_sin_fecha: false, programas: [], medicaciones: [], ...extra,
  });
  const importar = (...filas) => usuario(U.kop, IMP_P, [JSON.stringify(filas)]);
  const dePadron = async (dni) => (await q(`select a.id, a.formulario_sin_fecha sf,
      (select count(*)::int from public.cob_formularios_cronicidad f where f.afiliado_id = a.id) forms,
      (select string_agg(f.fecha::text, ',' order by f.fecha) from public.cob_formularios_cronicidad f where f.afiliado_id = a.id) fechas
    from public.cob_afiliados a where a.dni = $1`, [dni])).rows[0];
  r = await importar(datosImp("47910001", ["2026-12-15"]), datosImp("47910002", ["2026-12-16"]), datosImp("47910003", ["2026-12-15", "2026-12-20", "2025-03-02"]));
  ok(!r.error && r.rows[0]?.r?.creados === 3 && r.rows[0]?.r?.con_problemas === 0
    && Object.keys(r.rows[0].r).sort().join() === "actualizados,con_problemas,creados,notas_omitidas,problemas,sin_cambios",
    "importar padrón: la respuesta mantiene su forma y nadie queda rechazado por una fecha de hoy" + (r.error ?? ""));
  ok((await dePadron("47910001")).fechas === "2026-12-15" && (await dePadron("47910001")).sf === false, "una fecha hasta el 15/12/2026 inclusive entra como formulario");
  ok((await dePadron("47910002")).forms === 0 && (await dePadron("47910002")).sf === true, "una fecha posterior no crea formulario: queda como presentado sin fecha");
  ok((await dePadron("47910003")).fechas === "2025-03-02,2026-12-15" && (await dePadron("47910003")).sf === false, "de varias fechas entran las que corresponden y, si alguna entró, no queda sin fecha");
  r = await importar(datosImp("47910001", ["2026-12-15"]), datosImp("47910002", ["2026-12-16"]), datosImp("47910003", ["2026-12-15", "2026-12-20", "2025-03-02"]));
  ok(r.rows[0]?.r?.sin_cambios === 3 && (await dePadron("47910002")).forms === 0, "repetir el mismo lote no cambia nada");
  r = await importar(datosImp("47910001", ["2026-12-21"]));
  ok(!r.error && (await dePadron("47910001")).fechas === "2026-12-15" && (await dePadron("47910001")).sf === false, "quien ya tiene un formulario no recibe otro de fecha nueva ni queda sin fecha");
  r = await importar(datosImp("47910004", ["2027-01-01"]));
  ok(r.rows[0]?.r?.con_problemas === 1 && (await dePadron("47910004")) === undefined, "una fecha futura de verdad sigue siendo un problema de esa fila (fecha_futura)");
  // Con una solicitud en el circuito nuevo (de cualquier estado), el Excel no suma fechas.
  const AIMP = await nuevoAf();
  const dniAImp = (await q("select dni from public.cob_afiliados where id = $1", [AIMP])).rows[0].dni;
  const SIMP = idCob(await enviar(U.kop, AIMP));
  r = await importar(datosImp(dniAImp, ["2025-12-01", "2026-06-01"], { apellido_nombre: "Formulario Inventado" }));
  const antesImp = await dePadron(dniAImp);
  ok(!r.error && r.rows[0]?.r?.con_problemas === 0 && antesImp.forms === 0 && antesImp.sf === true, "con una solicitud pendiente, el Excel no crea formularios: queda presentado sin fecha");
  await usuario(U.kop, CANCELAR, [SIMP]);
  r = await importar(datosImp(dniAImp, ["2025-12-01"], { apellido_nombre: "Formulario Inventado" }));
  ok((await dePadron(dniAImp)).forms === 0, "tampoco con la solicitud cancelada: alcanza con haber entrado al circuito");
  // Los 21 formularios de la planilla actual (todos con fecha de 2026) siguen entrando.
  const veintiuno = Array.from({ length: 21 }, (_, i) => datosImp(String(47920001 + i), [`2026-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`]));
  r = await importar(...veintiuno);
  ok(!r.error && r.rows[0]?.r?.creados === 21 && r.rows[0]?.r?.con_problemas === 0
    && (await n("select count(*)::int n from public.cob_formularios_cronicidad f join public.cob_afiliados a on a.id = f.afiliado_id where a.dni between '47920001' and '47920021'")) === 21,
    "los 21 formularios de la planilla actual (todos de 2026) siguen entrando" + (r.error ?? JSON.stringify(r.rows[0]?.r?.problemas)));
  // Desde el 01/01/2027 el Excel no carga ninguna fecha, tampoco las anteriores al corte.
  await fijarHoy("2027-01-01");
  r = await importar(datosImp("47910005", ["2026-12-15"]), datosImp("47910006", ["2026-08-01"]), datosImp("47910001", ["2026-12-10"]));
  ok(!r.error && r.rows[0]?.r?.con_problemas === 0
    && (await dePadron("47910005")).forms === 0 && (await dePadron("47910005")).sf === true
    && (await dePadron("47910006")).forms === 0 && (await dePadron("47910006")).sf === true,
    "desde el 01/01/2027 ninguna fecha del Excel crea un formulario: queda como presentado sin fecha" + (r.error ?? ""));
  ok((await dePadron("47910001")).fechas === "2026-12-15", "desde el 01/01/2027 quien ya tenía un formulario lo conserva y no suma otro");
  await db.exec("create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$");

  // -- 19) Tarea 3: sin suscripciones borradas por el área; decidir con baja y bloqueo; medicamentos repetidos
  ok((await q("select to_regprocedure('public.cob_formulario_borrar_suscripcion(bigint, text)') as f")).rows[0]?.f === null, "cob_formulario_borrar_suscripcion ya no existe");
  const ABAJA = await nuevoAf();
  const SBAJA = idCob(await enviar(U.kop, ABAJA));
  await q("update public.cob_afiliados set activo = false where id = $1", [ABAJA]);
  r = await usuario(U.fmed, DECIDIR, [SBAJA, true, null]);
  ok(err(r, "afiliado_dado_de_baja") && (await solicitud(SBAJA)).estado === "pendiente"
    && (await n("select count(*)::int n from public.cob_formularios_cronicidad where afiliado_id = $1", [ABAJA])) === 0, "no se autoriza a un afiliado dado de baja y la solicitud sigue pendiente");
  r = await usuario(U.fmed, DECIDIR, [SBAJA, false, "Rechazo inventado de un afiliado dado de baja"]);
  ok(!r.error && r.rows[0]?.r?.estado === "rechazado", "a un afiliado dado de baja sí se le rechaza" + (r.error ? ": " + r.error : ""));
  const defDecidir = (await q("select pg_get_functiondef('public.cob_decidir_formulario(bigint, boolean, text)'::regprocedure) d")).rows[0].d;
  const posAfiliado = defDecidir.search(/from public\.cob_afiliados[^;]*for update/);
  ok(posAfiliado > 0 && posAfiliado < defDecidir.indexOf("cob_medicacion_autorizar") && posAfiliado < defDecidir.search(/from public\.cob_formularios_solicitudes s where s\.id = p_id for update/),
    "cob_decidir_formulario bloquea al afiliado antes de la solicitud y de tocar la medicación (mismo orden que enviar y los importadores)");
  const duplicado = [med(), med({ nombre_generico: " METFORMINA  ficticia", presentacion: "850 MG x 30 comp.", dosis_diaria: "2  Comprimidos", posologia: "1 cada 12 horas con las comídas" })];
  const AREP = await nuevoAf();
  const filasAntes = await n("select count(*)::int n from public.cob_formularios_solicitudes");
  r = await usuario(U.kop, ENVIAR, [AREP, JSON.stringify(duplicado), JSON.stringify([(await subir(U.kop)).archivo])]);
  ok(err(r, "medicamento_repetido") && (await n("select count(*)::int n from public.cob_formularios_solicitudes")) === filasAntes,
    "dos medicamentos iguales (sin distinguir mayúsculas, tildes ni espacios): medicamento_repetido y no queda nada" + (r.error ? ": " + r.error : ""));
  for (const [campo, valor] of [["posologia", "1 cada 8 horas"], ["dosis_diaria", "3 comprimidos"], ["presentacion", "500 mg x 60 comp."], ["nombre_generico", "Otra Droga Ficticia"]]) {
    r = await usuario(U.kop, ENVIAR, [AREP, JSON.stringify([med(), med({ [campo]: valor })]), JSON.stringify([(await subir(U.kop)).archivo])]);
    ok(!r.error, `la misma droga con otra ${campo} no es repetida` + (r.error ? ": " + r.error : ""));
    if (!r.error) await usuario(U.kop, CANCELAR, [idCob(r)]);
  }
  await sinSesion();
}

// =====================================================================
// Coberturas especiales: bandeja de pedidos rápida (cob_bandeja_pedidos).
// Filtros, búsqueda sin tildes, orden, paginado, contadores e indicadores
// resueltos en la base; un confidencial sale sin nombre ni DNI y no se
// encuentra por ellos; solo con gestiona_coberturas. Todo inventado.
// =====================================================================
await hasta("coberturas_bandeja_pedidos");
await sinSesion();
{
  const BANDEJA_PED = "select public.cob_bandeja_pedidos($1::text, $2::text, $3::text, $4::text, $5::integer, $6::integer, $7::boolean) as r";
  const bandeja = (uid, texto = "", estado = "", circuito = "", sur = "", limite = 50, desde = 0, resumen = true) =>
    usuario(uid, BANDEJA_PED, [texto, estado, circuito, sur, limite, desde, resumen]);
  const num = (x) => Number(x);

  // -- datos: 5 pedidos con fechas y estados conocidos (todo con "Bandeja" en los ítems)
  const AB1 = idCob(await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "48100001", cuil: null, apellido_nombre: "Zubiría Núñez Bandeja, Ana", circuito: "estandar" })]));
  const AB2 = idCob(await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "48100002", cuil: null, apellido_nombre: "Zubiria Otra Bandeja, Beto", circuito: "richardet" })]));
  const AB3 = idCob(await usuario(U.kop, COB.afiliado, [null, afiliado({
    dni: "48100003", cuil: null, apellido_nombre: "Secreto Reservado Bandeja, Carla", es_confidencial: true, codigo_confidencial: "QWXZY", circuito: "estandar",
  })]));
  const DGB = idCob(await usuario(U.kop, COB.drogueria, [null, "Droguería Bandeja Inventada", true]));
  const nuevoPed = async (af, items) => {
    const r = await usuario(U.kop, "select public.cob_crear_pedido($1::jsonb) as r", [{ afiliado_id: af, items }]);
    return r.rows[0]?.r?.id;
  };
  const PA = await nuevoPed(AB1, [{ descripcion: "Insulina Glargina Bandeja", cantidad: 2, aplica_sur: false }, { descripcion: "Jeringas Bandeja", cantidad: 1, aplica_sur: false }]);
  const PB = await nuevoPed(AB1, [{ descripcion: "Metformina Bandeja", cantidad: 3, aplica_sur: false }]);
  const PC = await nuevoPed(AB2, [{ descripcion: "Ácido Fólico Bandeja", cantidad: 1, aplica_sur: true }]);
  const PD = await nuevoPed(AB3, [{ descripcion: "Tratamiento Crónico Bandeja", cantidad: 1, aplica_sur: true }]);
  const PE = await nuevoPed(AB2, [{ descripcion: "Pedido Anulado Bandeja", cantidad: 1, aplica_sur: false }]);
  ok([PA, PB, PC, PD, PE].every((x) => x > 0), "bandeja: se crearon los 5 pedidos de prueba");
  const fijar = async (id, set) => {
    const r = await q(`update public.cob_pedidos set ${set} where id = ${id} returning id`);
    ok(!r.error && r.rows.length === 1, `bandeja: se fijaron los datos del pedido ${id}` + (r.error ? ": " + r.error : ""));
  };
  await fijar(PA, "estado = 'recibida', fecha_recepcion = private.hoy_ar() - 30");
  await fijar(PB, "estado = 'en_cotizacion', fecha_recepcion = private.hoy_ar() - 10");
  await fijar(PC, `estado = 'adjudicado', fecha_recepcion = private.hoy_ar() - 5, fecha_autorizacion = private.hoy_ar() - 2, drogueria_adjudicada_id = ${DGB}, monto_adjudicado = 800, precio_guia = 1000, sur_estado = 'pendiente'`);
  await fijar(PD, "estado = 'dispensado', fecha_recepcion = private.hoy_ar() - 20, fecha_autorizacion = private.hoy_ar() - 18, fecha_dispensa = private.hoy_ar() - 13, monto_adjudicado = 2000, precio_guia = 3000, sur_estado = 'cobrado'");
  await fijar(PE, "estado = 'anulado', motivo_anulacion = 'Anulado de prueba', fecha_recepcion = private.hoy_ar() - 40");
  await q("update public.cob_pedido_items set monto_sur = 500 where pedido_id = $1", [PC]);
  await q("update public.cob_pedido_items set monto_sur = 700 where pedido_id = $1", [PD]);
  const ids = (r) => (r.rows[0]?.r?.filas ?? []).map((f) => f.id);
  const res = (r) => r.rows[0]?.r;

  // -- seguridad: función con los permisos y metadatos esperados
  r = await q("select prosecdef, proconfig::text c from pg_proc where oid = 'public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean)'::regprocedure");
  ok(r.rows[0]?.prosecdef === false && /search_path=/.test(r.rows[0]?.c ?? "") && (r.rows[0]?.c ?? "").includes('\\"\\"'),
    "cob_bandeja_pedidos: security invoker y search_path vacío");
  r = await q("select has_function_privilege('anon', 'public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean)', 'execute') a, has_function_privilege('authenticated', 'public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean)', 'execute') b, has_function_privilege('public', 'public.cob_bandeja_pedidos(text, text, text, text, integer, integer, boolean)', 'execute') p");
  ok(r.rows[0]?.a === false && r.rows[0]?.b === true && r.rows[0]?.p === false, "cob_bandeja_pedidos: sin acceso anónimo ni público, sí con sesión");
  r = await como("anon", null, BANDEJA_PED, ["", "", "", "", 50, 0, true]);
  ok(!!r.error && /permission denied/i.test(r.error), "sin sesión (anon) no se puede llamar a la bandeja");

  // -- quién ve: solo gestiona_coberturas activo; el resto, todo en cero y sin filas
  for (const [uid, quien] of [[U.kemp, "un empleado"], [U.kadm, "un admin sin el permiso"], [U.kinac, "alguien con el permiso pero inactivo"], [U.fmed, "el médico"], [U.fmedin, "un médico inactivo"]]) {
    r = await bandeja(uid, "bandeja");
    const x = res(r);
    ok(!r.error && num(x?.total) === 0 && x.filas.length === 0 && num(x.conteo.todos) === 0 && num(x.conteo.en_curso) === 0
      && num(x.kpis.activos) === 0 && num(x.sur.totalRecuperable) === 0 && x.kpis.promedioDiasCompra === null,
      `${quien}: la bandeja viene vacía, con contadores e indicadores en cero` + (r.error ? ": " + r.error : ""));
  }
  r = await bandeja(U.fambos, "bandeja");
  ok(num(res(r)?.total) === 5, "quien gestiona y además autoriza formularios ve la bandeja (el permiso que cuenta es gestiona_coberturas)" + (r.error ? ": " + r.error : ""));

  // -- búsqueda y normalización
  r = await bandeja(U.kop, "bandeja");
  ok(num(res(r)?.total) === 5 && res(r).filas.length === 5, "buscar 'bandeja' encuentra los 5 pedidos" + (r.error ? ": " + r.error : ""));
  for (const t of ["BANDEJA", "  bandéja  ", "BaNdEjA"]) {
    ok(num(res(await bandeja(U.kop, t))?.total) === 5, `la búsqueda no distingue mayúsculas ni tildes ni espacios sobrantes (${JSON.stringify(t)})`);
  }
  ok(ids(await bandeja(U.kop, "zubiria nunez")).sort().join() === [PA, PB].sort().join(), "buscar por nombre sin tildes ('zubiria nunez' = 'Zubiría Núñez') encuentra sus pedidos");
  ok(ids(await bandeja(U.kop, "zubiria")).length === 4, "buscar solo el apellido encuentra a los dos afiliados que lo comparten");
  ok(ids(await bandeja(U.kop, "ZUBIRIA OTRA")).sort().join() === [PC, PE].sort().join(), "buscar por nombre en mayúsculas encuentra al otro afiliado");
  ok(ids(await bandeja(U.kop, "48.100.001")).sort().join() === [PA, PB].sort().join(), "buscar por DNI con puntos encuentra sus pedidos");
  ok(ids(await bandeja(U.kop, "48100002")).sort().join() === [PC, PE].sort().join(), "buscar por DNI sin puntos encuentra sus pedidos");
  const numB = (await q("select numero from public.cob_pedidos where id = $1", [PB])).rows[0].numero;
  ok(ids(await bandeja(U.kop, `#${numB}`)).includes(PB) && ids(await bandeja(U.kop, String(numB))).includes(PB), "buscar por número de pedido (con o sin #) lo encuentra");
  ok(ids(await bandeja(U.kop, "acido folico")).join() === String(PC) && ids(await bandeja(U.kop, "ÁCIDO FÓLICO")).join() === String(PC), "buscar por medicación sin tildes ni mayúsculas");
  ok(ids(await bandeja(U.kop, "jeringas")).join() === String(PA), "buscar por un ítem que no es el primero del pedido lo encuentra");
  ok(ids(await bandeja(U.kop, "drogueria bandeja")).join() === String(PC), "buscar por la droguería adjudicada");
  ok(num(res(await bandeja(U.kop, "ban_eja"))?.total) === 0 && num(res(await bandeja(U.kop, "%bandeja"))?.total) === 0 && num(res(await bandeja(U.kop, "\\"))?.total) === 0,
    "% _ y \\ se buscan como letras, no como comodines");
  ok(num(res(await bandeja(U.kop, "zzz inexistente"))?.total) === 0, "una búsqueda sin coincidencias da total 0");

  // -- filtros y estados
  r = await bandeja(U.kop, "bandeja");
  const cont = res(r).conteo;
  ok(num(cont.todos) === 5 && num(cont.en_curso) === 3 && num(cont.recibida) === 1 && num(cont.en_cotizacion) === 1 && num(cont.adjudicado) === 1
    && num(cont.dispensado) === 1 && num(cont.anulado) === 1 && num(cont.en_autorizacion) === 0 && num(cont.disponible) === 0,
    "los contadores por estado salen del total real que cumple texto, circuito y SUR");
  r = await bandeja(U.kop, "bandeja", "en_curso");
  ok(num(res(r).total) === 3 && ids(r).join() === [PA, PB, PC].join(), "en curso: solo los no terminados, el que más espera primero");
  ok(num(res(r).conteo.todos) === 5 && num(res(r).conteo.dispensado) === 1, "los contadores no se achican al elegir un estado");
  r = await bandeja(U.kop, "bandeja", "");
  ok(ids(r).join() === [PC, PB, PD, PA, PE].join(), "sin filtro de estado: del más nuevo al más viejo");
  r = await bandeja(U.kop, "bandeja", "dispensado");
  ok(ids(r).join() === String(PD) && num(res(r).total) === 1, "filtro por estado dispensado");
  r = await bandeja(U.kop, "bandeja", "anulado");
  ok(ids(r).join() === String(PE), "filtro por estado anulado");
  r = await bandeja(U.kop, "bandeja", "", "richardet");
  ok(ids(r).sort().join() === [PC, PE].sort().join() && num(res(r).conteo.todos) === 2, "filtro por circuito (y los contadores lo respetan)");
  r = await bandeja(U.kop, "bandeja", "", "", "pendiente");
  ok(ids(r).join() === String(PC), "filtro por SUR pendiente");
  r = await bandeja(U.kop, "bandeja", "", "", "cobrado");
  ok(ids(r).join() === String(PD), "filtro por SUR cobrado");
  r = await bandeja(U.kop, "bandeja", "en_curso", "richardet", "pendiente");
  ok(ids(r).join() === String(PC), "texto, estado, circuito y SUR se combinan");
  ok(num(res(await bandeja(U.kop, "bandeja", "dispensado", "richardet"))?.total) === 0, "filtros que no coinciden dan total 0");

  // -- indicadores de lo que cumple todos los filtros
  r = await bandeja(U.kop, "bandeja");
  let k = res(r).kpis, s = res(r).sur;
  ok(num(k.activos) === 4 && num(k.dispensados) === 1 && num(k.promedioDiasCompra) === 2.5 && num(k.promedioDiasDispensa) === 7 && num(k.ahorroTotalVsGuia) === 1200,
    "indicadores: activos sin anulados, promedios de días y ahorro contra la guía" + ` (${JSON.stringify(k)})`);
  ok(num(s.pendiente.cantidad) === 1 && num(s.pendiente.monto) === 500 && num(s.presentado.cantidad) === 0 && num(s.cobrado.cantidad) === 1 && num(s.cobrado.monto) === 700 && num(s.totalRecuperable) === 1200,
    "resumen SUR: cantidades y montos por estado, sin anulados ni 'no aplica'" + ` (${JSON.stringify(s)})`);
  r = await bandeja(U.kop, "bandeja", "en_curso");
  k = res(r).kpis; s = res(r).sur;
  ok(num(k.activos) === 3 && num(k.dispensados) === 0 && k.promedioDiasDispensa === null && num(k.ahorroTotalVsGuia) === 200 && num(s.totalRecuperable) === 500 && num(s.cobrado.cantidad) === 0,
    "los indicadores acompañan al filtro de estado (no a toda la base)");
  r = await bandeja(U.kop, "zzz inexistente");
  ok(num(res(r).kpis.activos) === 0 && res(r).kpis.promedioDiasCompra === null && num(res(r).kpis.ahorroTotalVsGuia) === 0 && num(res(r).sur.totalRecuperable) === 0,
    "sin resultados: indicadores en cero y promedios sin dato");
  r = await bandeja(U.kop, "bandeja", "", "", "", 50, 0, false);
  ok(!r.error && res(r).conteo === null && res(r).kpis === null && res(r).sur === null && res(r).filas.length === 5 && num(res(r).total) === 5,
    "sin resumen (para el Excel): solo filas y total");

  // -- forma de cada fila
  r = await bandeja(U.kop, "bandeja", "", "", "", 50, 0);
  const fPA = res(r).filas.find((f) => f.id === PA), fPC = res(r).filas.find((f) => f.id === PC);
  ok(fPA.cantidad_items === 2 && fPA.primer_item.descripcion === "Insulina Glargina Bandeja" && num(fPA.primer_item.cantidad) === 2 && fPA.cantidad_cotizaciones === 0
    && fPA.afiliado_nombre === "Zubiría Núñez Bandeja, Ana" && fPA.afiliado_dni === "48100001" && fPA.es_confidencial === false && fPA.circuito === "estandar",
    "una fila trae resumen de ítems, cotizaciones y datos del afiliado");
  ok(fPC.drogueria_adjudicada === "Droguería Bandeja Inventada" && num(fPC.monto_adjudicado) === 800 && num(fPC.precio_guia) === 1000 && num(fPC.total_sur) === 500
    && fPC.sur_estado === "pendiente" && /^\d{4}-\d{2}-\d{2}$/.test(fPC.fecha_autorizacion), "una fila trae adjudicación, SUR y fechas");

  // -- paginado
  const todos = [];
  for (const desde of [0, 2, 4]) {
    r = await bandeja(U.kop, "bandeja", "", "", "", 2, desde);
    todos.push(...ids(r));
    ok(num(res(r).total) === 5, `paginado: el total sigue siendo 5 en la página que empieza en ${desde}`);
  }
  ok(todos.join() === [PC, PB, PD, PA, PE].join(), "paginado: las páginas se suceden sin repetir ni saltear filas");
  ok(ids(await bandeja(U.kop, "bandeja", "", "", "", 2, 4)).length === 1 && ids(await bandeja(U.kop, "bandeja", "", "", "", 2, 6)).length === 0, "paginado: la última página trae el resto y una página de más viene vacía");

  // -- confidenciales: solo código, sin nombre ni DNI, e inencontrables por ellos
  r = await bandeja(U.kop, "bandeja");
  const fPD = res(r).filas.find((f) => f.id === PD);
  ok(fPD.afiliado_nombre === "QWXZY" && fPD.afiliado_dni === null && fPD.es_confidencial === true, "un confidencial sale con su código y sin DNI");
  const crudo = JSON.stringify(res(r));
  ok(!/Secreto|Reservado|Carla|48100003/i.test(crudo), "el resultado completo no contiene ni el nombre ni el DNI reales del confidencial");
  for (const t of ["secreto", "RESERVADO", "carla", "secreto reservado", "48100003", "48.100.003", "Reservado Bandeja, Carla"]) {
    const x = res(await bandeja(U.kop, t));
    ok(num(x.total) === 0 && x.filas.length === 0 && num(x.conteo.todos) === 0 && num(x.kpis.activos) === 0,
      `el confidencial no se encuentra buscando ${JSON.stringify(t)} (ni en filas, ni en total, ni en contadores)`);
  }
  ok(ids(await bandeja(U.kop, "qwxzy")).join() === String(PD) && ids(await bandeja(U.kop, "QwXzY", "dispensado")).join() === String(PD), "el confidencial sí se encuentra por su código");
  r = await bandeja(U.kop, "", "", "", "", 500, 0);
  ok(!/Secreto|Reservado|Carla|48100003/i.test(JSON.stringify(res(r))), "ni siquiera sin filtros (todas las filas) aparece el nombre o DNI del confidencial");

  // -- parámetros inválidos
  const malos = [
    ["estado desconocido", ["", "inventado"]], ["circuito desconocido", ["", "", "inventado"]], ["SUR desconocido", ["", "", "", "inventado"]],
    ["límite 0", ["", "", "", "", 0]], ["límite 501", ["", "", "", "", 501]], ["límite negativo", ["", "", "", "", -1]],
    ["desde negativo", ["", "", "", "", 50, -1]], ["texto de 101 caracteres", ["x".repeat(101)]],
    ["estado nulo", ["", null]], ["límite nulo", ["", "", "", "", null]], ["desde nulo", ["", "", "", "", 50, null]], ["resumen nulo", ["", "", "", "", 50, 0, null]],
  ];
  for (const [nombre, args] of malos) {
    const [texto, estado = "", circuito = "", sur = "", limite = 50, desde = 0, resumen = true] = args;
    ok(err(await usuario(U.kop, BANDEJA_PED, [texto, estado, circuito, sur, limite, desde, resumen]), "datos_invalidos"), `parámetro inválido: ${nombre} da datos_invalidos`);
  }
  ok(!(await bandeja(U.kop, "x".repeat(100))).error && !(await bandeja(U.kop, "", "", "", "", 500, 0)).error, "los topes (100 caracteres, 500 filas) son válidos");
  r = await usuario(U.kop, "select public.cob_bandeja_pedidos() as r");
  ok(!r.error && num(res(r).filas.length) <= 50, "sin argumentos: primera página de 50 con todo");
  await sinSesion();
}

// =====================================================================
// Coberturas especiales: cerrar los importadores (cob_cerrar_importacion).
// Una sola vez y a propósito: después de la carga final, otra versión de la planilla
// duplicaría pedidos. Cerrada, cob_importar_pedidos / cob_importar_padron rechazan el
// lote entero con importacion_cerrada sin escribir nada; cerrar una no cierra la otra;
// el cierre no se edita ni se borra. Todo inventado.
// =====================================================================
await hasta("coberturas_cerrar_importacion");
await sinSesion();
{
  const CERRAR = "select public.cob_cerrar_importacion($1::text) as r";
  const IMP_PAD = "select public.cob_importar_padron($1::jsonb) as r";
  const IMP_PEDS = "select public.cob_importar_pedidos($1::jsonb) as r";
  const n = async (sql, params) => (await q(sql, params)).rows[0]?.n;
  const cierres = () => n("select count(*)::int n from public.cob_importacion_cierres");
  // Cuántas filas tiene cada tabla cob_* (menos la de cierres): para probar que un lote rechazado no escribe nada.
  const instantanea = async () => {
    const tablas = (await q("select table_name t from information_schema.tables where table_schema = 'public' and table_name like 'cob\\_%' and table_name <> 'cob_importacion_cierres' order by 1")).rows.map((x) => x.t);
    const cuentas = [];
    for (const t of tablas) cuentas.push(`${t}=${await n(`select count(*)::int n from public.${t}`)}`);
    return cuentas.join(",");
  };
  const filaPadron = (dni) => ({
    dni, cuil: null, apellido_nombre: "Cierre Inventada, Ana", es_confidencial: false, codigo_confidencial: null, condicion: "titular",
    obra_social: "OSFOT Cierre", plan: null, provincia: "Córdoba", localidad: "Río Cuarto", notas: null,
    formularios: [], formulario_sin_fecha: false, programas: [], medicaciones: [],
  });
  const filaPedido = (clave, dni) => ({
    importacion_clave: clave, dni,
    afiliado: { cuil: null, cuil_titular: null, apellido_nombre: "Cierre Pedido Inventado", es_confidencial: false, codigo_confidencial: null,
      obra_social: "OSFOT Cierre", plan: null, provincia: "Córdoba", localidad: "Córdoba", circuito: "estandar", activo: true },
    circuito: "estandar", estado: "dispensado", situacion_sss: null, fecha_recepcion: "2025-11-10", fecha_pedido_droguerias: "2025-11-11",
    fecha_presupuestos: "2025-11-12", fecha_autorizacion: "2025-11-13", fecha_dispensa: "2025-11-20", autorizado_por_texto: null, exige_marca: false,
    precio_guia: 95000, precio_mis_validaciones: null, monto_adjudicado: 70000, cotizacion_adjudicada_indice: 0, motivo_eleccion: null,
    lugar_entrega: "Farmacia Demo", informado_coberturas: true, factura_recibida: false, observaciones: "Pedido de prueba del cierre",
    item: { descripcion: "Medicación Cierre Ficticia", cantidad: 1, cantidad_autorizada: 1, laboratorio: "Lab Ficticio", aplica_sur: false },
    cotizaciones: [{ drogueria: "Droguería Cierre Inventada", estado: "completa", tipo_oferta: "marca", importe: 70000, observaciones: null }],
  });
  const lotePed = (...f) => JSON.stringify(f);

  // -- quién es quién (las secciones anteriores cambiaron permisos: se comprueba, no se supone)
  const perfil = async (uid) => (await q("select activo, rol, gestiona_coberturas g, autoriza_formularios m from public.perfiles where id = $1", [uid])).rows[0];
  const pk = await perfil(U.kop), pa = await perfil(U.kadm), pe = await perfil(U.kemp), pi = await perfil(U.kinac), pm = await perfil(U.fmed), pa2 = await perfil(U.kadm2);
  ok(pk.activo && pk.g && pk.rol !== "admin" && pa.activo && pa.rol === "admin" && !pa.g && pe.activo && !pe.g && !pi.activo && pi.g && pm.activo && pm.m && !pm.g && pa2.activo && pa2.g && pa2.rol === "admin",
    "cierre: operadora con permiso, admin sin permiso, empleado, inactivo con permiso, médico y admin con permiso están como se espera");

  // -- seguridad de las funciones
  let r = await q(`select p.proname, p.prosecdef, pg_get_userbyid(p.proowner) dueno, array_to_string(p.proconfig, ',') cfg,
      has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') u
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = 'cob_cerrar_importacion'`);
  ok(r.rows.length === 1 && r.rows[0].prosecdef && /search_path=/.test(r.rows[0].cfg) && r.rows[0].a === false && r.rows[0].u === true,
    "cob_cerrar_importacion es security definer con search_path fijo; la ejecuta authenticated y no anon");
  r = await q(`select p.proname, has_function_privilege('authenticated', p.oid, 'execute') u, has_function_privilege('anon', p.oid, 'execute') a
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname in ('cob_importacion_exigir_abierta', 'cob_importacion_clave_candado')`);
  ok(r.rows.length === 2 && r.rows.every((x) => !x.u && !x.a), "las dos funciones privadas del cierre no las ejecuta nadie desde la API");
  r = await q("select relrowsecurity rls from pg_class where oid = 'public.cob_importacion_cierres'::regclass");
  ok(r.rows[0]?.rls === true, "cob_importacion_cierres tiene RLS");
  r = await q("select grantee, privilege_type p from information_schema.role_table_grants where table_schema = 'public' and table_name = 'cob_importacion_cierres' and grantee in ('anon', 'authenticated') order by 1, 2");
  ok(r.rows.map((x) => `${x.grantee}:${x.p}`).join() === "authenticated:SELECT", "solo authenticated lee la tabla de cierres; nadie escribe directo");
  r = await q("select polcmd c from pg_policy where polrelid = 'public.cob_importacion_cierres'::regclass");
  ok(r.rows.length === 1 && r.rows[0].c === "r", "la tabla de cierres tiene una única política, de lectura");

  // -- antes de cerrar: quién puede cerrar, qué códigos
  ok(!!(await como("anon", null, CERRAR, ["pedidos"])).error, "anon no ejecuta cob_cerrar_importacion");
  for (const [uid, quien] of [[U.kadm, "un admin sin el permiso"], [U.kemp, "un empleado"], [U.fmed, "el médico"], [U.kinac, "un inactivo con el permiso"]]) {
    ok(err(await usuario(uid, CERRAR, ["pedidos"]), "no_autorizado"), `${quien} no puede cerrar la importación (no_autorizado)`);
  }
  ok((await cierres()) === 0, "nadie sin permiso cerró nada");
  for (const malo of [null, "", "otra", "PEDIDOS", " pedidos", "pedidos ", "padrón", "pedidos;", "todo"]) {
    ok(err(await usuario(U.kop, CERRAR, [malo]), "importacion_desconocida"), `cerrar ${JSON.stringify(malo)} da importacion_desconocida`);
  }
  ok((await cierres()) === 0, "un nombre inválido no cierra nada");

  // -- las dos importaciones andan mientras están abiertas
  r = await usuario(U.kop, IMP_PAD, [JSON.stringify([filaPadron("49100001")])]);
  ok(!r.error && r.rows[0].r.creados === 1, "abierta, la importación del padrón carga" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.kop, IMP_PEDS, [lotePed(filaPedido("imp:cierre_00000000000000000001", "49100002"))]);
  ok(!r.error && r.rows[0].r.creados === 1, "abierta, la importación de pedidos carga" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.kop, "select count(*)::int n from public.cob_importacion_cierres");
  ok(r.rows[0].n === 0, "sin cierres, la operadora ve la tabla vacía");

  // -- cerrar pedidos
  r = await usuario(U.kop, CERRAR, ["pedidos"]);
  ok(!r.error && r.rows[0].r.cual === "pedidos" && r.rows[0].r.cerrado_por_nombre === "Olga Operadora" && !!r.rows[0].r.cerrado_en,
    "la operadora cierra la importación de pedidos (y dice quién)" + (r.error ? ": " + r.error : ""));
  r = await q("select cual, cerrado_por, cerrado_por_nombre, cerrado_en from public.cob_importacion_cierres");
  ok(r.rows.length === 1 && r.rows[0].cual === "pedidos" && r.rows[0].cerrado_por === U.kop && r.rows[0].cerrado_por_nombre === "Olga Operadora" && r.rows[0].cerrado_en instanceof Date,
    "queda una fila con quién y cuándo");
  const cuando = r.rows[0].cerrado_en.toISOString();
  ok(err(await usuario(U.kop, CERRAR, ["pedidos"]), "importacion_ya_cerrada") && err(await usuario(U.kadm2, CERRAR, ["pedidos"]), "importacion_ya_cerrada"),
    "cerrar de nuevo (la misma u otra persona) da importacion_ya_cerrada");
  r = await q("select cerrado_por, cerrado_en from public.cob_importacion_cierres where cual = 'pedidos'");
  ok((await cierres()) === 1 && r.rows[0].cerrado_por === U.kop && r.rows[0].cerrado_en.toISOString() === cuando, "el segundo intento no cambia ni quién ni cuándo");

  // -- cerrada: rechazo del lote entero, sin escribir
  const antes = await instantanea();
  for (const [cual, lote] of [
    ["un lote válido con una clave nueva", lotePed(filaPedido("imp:cierre_00000000000000000002", "49100003"))],
    ["un lote que ya se había importado", lotePed(filaPedido("imp:cierre_00000000000000000001", "49100002"))],
    ["un lote con uno bueno y uno malo", lotePed(filaPedido("imp:cierre_00000000000000000003", "49100004"), { importacion_clave: "x" })],
    ["un lote vacío", "[]"],
    ["un lote de más de 100", JSON.stringify(Array.from({ length: 101 }, () => ({})))],
  ]) {
    r = await usuario(U.kop, IMP_PEDS, [lote]);
    ok(err(r, "importacion_cerrada") && r.rows.length === 0, `cerrada, cob_importar_pedidos rechaza ${cual} con importacion_cerrada`);
  }
  ok((await instantanea()) === antes, "el rechazo no escribió nada en ninguna tabla cob_* (ni afiliados, ni droguerías, ni obras sociales)");
  for (const [uid, quien] of [[U.kadm, "un admin sin permiso"], [U.kemp, "un empleado"], [U.kinac, "un inactivo"], [U.fmed, "el médico"]]) {
    ok(err(await usuario(uid, IMP_PEDS, [lotePed(filaPedido("imp:cierre_00000000000000000004", "49100005"))]), "no_autorizado"), `cerrada, ${quien} sigue recibiendo no_autorizado (el permiso va primero)`);
  }
  ok(!!(await como("anon", null, IMP_PEDS, ["[]"])).error, "anon no ejecuta cob_importar_pedidos cerrada");

  // -- cerrar una no cierra la otra
  r = await usuario(U.kop, IMP_PAD, [JSON.stringify([filaPadron("49100006")])]);
  ok(!r.error && r.rows[0].r.creados === 1, "con pedidos cerrada, la importación del padrón sigue abierta y carga" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.kop, CERRAR, ["pedidos"]);
  ok(err(r, "importacion_ya_cerrada"), "pedidos sigue cerrada");

  // -- cerrar el padrón (otra persona con el permiso)
  r = await usuario(U.kadm2, CERRAR, ["padron"]);
  ok(!r.error && r.rows[0].r.cual === "padron" && r.rows[0].r.cerrado_por_nombre === "Karina Admin", "una admin con el permiso cierra la importación del padrón" + (r.error ? ": " + r.error : ""));
  const antesPad = await instantanea();
  for (const [cual, lote] of [
    ["un lote válido", JSON.stringify([filaPadron("49100007")])],
    ["un lote ya importado", JSON.stringify([filaPadron("49100001")])],
    ["un lote con uno bueno y uno malo", JSON.stringify([filaPadron("49100008"), { dni: "x" }])],
    ["un lote vacío", "[]"],
    ["un lote de más de 100", JSON.stringify(Array.from({ length: 101 }, () => ({})))],
  ]) {
    r = await usuario(U.kop, IMP_PAD, [lote]);
    ok(err(r, "importacion_cerrada") && r.rows.length === 0, `cerrada, cob_importar_padron rechaza ${cual} con importacion_cerrada`);
  }
  ok((await instantanea()) === antesPad, "el rechazo del padrón no escribió nada");
  for (const [uid, quien] of [[U.kadm, "un admin sin permiso"], [U.kemp, "un empleado"], [U.kinac, "un inactivo"], [U.fmed, "el médico"]]) {
    ok(err(await usuario(uid, IMP_PAD, [JSON.stringify([filaPadron("49100009")])]), "no_autorizado"), `cerrado el padrón, ${quien} sigue recibiendo no_autorizado`);
  }
  ok(err(await usuario(U.kop, IMP_PEDS, [lotePed(filaPedido("imp:cierre_00000000000000000005", "49100010"))]), "importacion_cerrada"), "y la de pedidos sigue cerrada");
  ok((await cierres()) === 2, "hay exactamente dos cierres, uno por importación");

  // -- el resto del módulo sigue andando con las importaciones cerradas
  r = await usuario(U.kop, COB.afiliado, [null, afiliado({ dni: "49100011", cuil: null, apellido_nombre: "Alta Manual Cierre, Beto" })]);
  ok(!r.error && idCob(r) > 0, "cerradas las importaciones, el alta manual de afiliados sigue andando" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.kop, "select public.cob_crear_pedido($1::jsonb) as r", [{ afiliado_id: idCob(r), items: [{ descripcion: "Pedido Manual Cierre", cantidad: 1, aplica_sur: false }] }]);
  ok(!r.error && r.rows[0]?.r?.id > 0, "y cargar un pedido nuevo en el sistema también" + (r.error ? ": " + r.error : ""));

  // -- quién lee los cierres
  r = await usuario(U.kop, "select cual, cerrado_por_nombre from public.cob_importacion_cierres order by cual");
  ok(r.rows.map((x) => `${x.cual}:${x.cerrado_por_nombre}`).join() === "padron:Karina Admin,pedidos:Olga Operadora", "quien gestiona coberturas lee quién y cuándo cerró cada una");
  for (const [uid, quien] of [[U.kadm, "un admin sin permiso"], [U.kemp, "un empleado"], [U.kinac, "un inactivo con el permiso"], [U.fmed, "el médico"]]) {
    r = await usuario(uid, "select * from public.cob_importacion_cierres");
    ok(!r.error && r.rows.length === 0, `${quien} no ve ningún cierre`);
  }
  ok(!!(await como("anon", null, "select * from public.cob_importacion_cierres")).error, "anon no puede leer los cierres");

  // -- nadie escribe directo, y lo escrito no se edita ni se borra
  for (const [que, sql] of [
    ["insertar", "insert into public.cob_importacion_cierres (cual, cerrado_por, cerrado_por_nombre) values ('pedidos', '" + U.kop + "', 'X')"],
    ["editar", "update public.cob_importacion_cierres set cerrado_por_nombre = 'Otra'"],
    ["borrar", "delete from public.cob_importacion_cierres"],
    ["vaciar", "truncate public.cob_importacion_cierres"],
  ]) {
    ok(!!(await usuario(U.kop, sql)).error, `la operadora no puede ${que} los cierres a mano`);
    ok(!!(await usuario(U.kadm2, sql)).error, `ni una admin con el permiso puede ${que} los cierres`);
  }
  for (const [que, sql] of [
    ["editar", "update public.cob_importacion_cierres set cerrado_por_nombre = 'Otra'"],
    ["borrar", "delete from public.cob_importacion_cierres"],
    ["vaciar", "truncate public.cob_importacion_cierres"],
  ]) {
    ok(err(await q(sql), "historial_no_se_modifica"), `ni siquiera como superusuario se puede ${que} un cierre (lo frena un disparador)`);
  }
  ok(!(await q("insert into public.cob_importacion_cierres (cual, cerrado_por, cerrado_por_nombre) values ('pedidos', $1, 'X')", [U.kop])).error === false, "dos cierres de la misma importación no caben ni como superusuario");
  ok(!(await q("insert into public.cob_importacion_cierres (cual, cerrado_por, cerrado_por_nombre) values ('otra', $1, 'X')", [U.kop])).error === false, "la tabla solo admite 'pedidos' y 'padron'");
  ok((await cierres()) === 2, "después de todos los intentos siguen los dos cierres");

  // -- cómo se reabre (lo hace Sistemas, nunca la app): el procedimiento de docs/PLAN_COBERTURAS.md
  await db.exec(`alter table public.cob_importacion_cierres disable trigger user;
    delete from public.cob_importacion_cierres where cual = 'padron';
    alter table public.cob_importacion_cierres enable trigger user;`);
  ok((await cierres()) === 1 && (await n("select count(*)::int n from pg_trigger where tgrelid = 'public.cob_importacion_cierres'::regclass and tgenabled = 'D'")) === 0,
    "reabrir (procedimiento documentado): borra solo el cierre pedido y deja los disparadores otra vez activos");
  r = await usuario(U.kop, IMP_PAD, [JSON.stringify([filaPadron("49100012")])]);
  ok(!r.error && r.rows[0].r.creados === 1, "reabierto el padrón, vuelve a importar" + (r.error ? ": " + r.error : ""));
  ok(err(await usuario(U.kop, IMP_PEDS, [lotePed(filaPedido("imp:cierre_00000000000000000006", "49100013"))]), "importacion_cerrada"), "y pedidos sigue cerrada");
  ok(err(await q("delete from public.cob_importacion_cierres"), "historial_no_se_modifica"), "tras reabrir, el cierre sigue siendo inmutable");

  // -- el orden contra un lote en curso: el importador toma el candado compartido y el cierre, el exclusivo
  await db.exec("begin");
  r = await usuario(U.kop, IMP_PAD, [JSON.stringify([filaPadron("49100014")])]);
  const candados = (await q("select mode m, count(*)::int c from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() group by mode order by mode")).rows.map((x) => `${x.m}:${x.c}`).join();
  await db.exec("rollback");
  ok(!r.error && candados === "ShareLock:1", "un lote en curso toma el candado compartido de su importación hasta el fin de la transacción (" + candados + ")");
  await db.exec("begin");
  r = await usuario(U.kadm2, CERRAR, ["padron"]);
  const candadosCierre = (await q("select mode m, count(*)::int c from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() group by mode order by mode")).rows.map((x) => `${x.m}:${x.c}`).join();
  await db.exec("rollback");
  ok(!r.error && candadosCierre === "ExclusiveLock:1", "cerrar toma el candado exclusivo (espera a los lotes en curso) (" + candadosCierre + ")");
  ok((await cierres()) === 1, "y un cierre deshecho no deja nada");
  await sinSesion();
}

// =====================================================================
// Coberturas especiales: Ente y Entidad en lugar de Obra social (16/12).
// Dos campos opcionales con lista cerrada (Bienestar: OSYC, OSMITA, Bienestar;
// Pensando: OSFOT, OSMITA, OSCEP, Eminente; Eminente: Pensando), más OSMITA sin ente.
// La obra social anterior queda como dato histórico. Todo inventado.
// =====================================================================
await sinSesion();
const PARES_VALIDOS = [
  ["Bienestar", "OSYC"], ["Bienestar", "OSMITA"], ["Bienestar", "Bienestar"],
  ["Pensando", "OSFOT"], ["Pensando", "OSMITA"], ["Pensando", "OSCEP"], ["Pensando", "Eminente"],
  ["Eminente", "Pensando"],
];
const ENTES_TODOS = [null, "Bienestar", "Pensando", "Eminente", "Otro"];
const ENTIDADES_TODAS = [null, "OSYC", "OSMITA", "Bienestar", "OSFOT", "OSCEP", "Eminente", "Pensando", "XX"];
const esValido = (ente, entidad) =>
  (ente === null && (entidad === null || entidad === "OSMITA")) || PARES_VALIDOS.some(([a, b]) => a === ente && b === entidad);
{
  const n = async (sql, params) => (await q(sql, params)).rows[0]?.n;
  // -- Datos de antes de la migración: afiliados con cada obra social del catálogo (solo directo, como superusuario)
  // La migración ya se aplicó con el resto (el armado de la prueba aplica todo de una vez): para
  // probarla sobre datos viejos se vuelve al estado anterior (sin las columnas nuevas) y se la
  // aplica de nuevo, el mismo archivo.
  const ARCHIVO_ENTE = "20261216180000_coberturas_ente_entidad.sql";
  await hasta("coberturas_ente_entidad");
  await db.exec("alter table public.cob_afiliados drop column ente, drop column entidad");
  ok((await q("select 1 from information_schema.columns where table_name = 'cob_afiliados' and column_name = 'ente'")).rows.length === 0,
    "ente y entidad: antes de la migración las columnas no existen");
  const catalogo = {};
  for (const nombre of ["OSFOT", "OSCEP", "OSYC", "EMINENTE", "OSMITA", "UP", "PARTICULAR"]) {
    catalogo[nombre] = (await q("insert into public.cob_obras_sociales (nombre) values ($1) returning id", [nombre])).rows[0].id;
  }
  const LARGAS = "x".repeat(990);
  const viejos = [
    ["70000001", "OSFOT", null], ["70000002", "OSCEP", null], ["70000003", "OSYC", null], ["70000004", "EMINENTE", null],
    ["70000005", "OSMITA", null], ["70000006", null, null], ["70000007", "UP", null], ["70000008", "PARTICULAR", "Nota previa inventada"],
    ["70000009", "UP", "Antes figuraba en UP"], ["70000010", "UP", LARGAS], ["70000014", "UP", "Grupo familiar inventado"],
  ];
  for (const [dni, os, notas] of viejos) {
    const e = await q(`insert into public.cob_afiliados (dni, apellido_nombre, obra_social_id, notas, creado_por, actualizado_por)
      values ($1, $2, $3, $4, $5, $5)`, [dni, `Ente Viejo Inventado ${dni}`, os ? catalogo[os] : null, notas, U.kop]);
    if (e.error) ok(false, "no se pudo armar el afiliado viejo: " + e.error);
  }
  const hastaAntes = await n("select count(*)::int n from public.cob_afiliados");
  const otrosAntes = (await q("select md5(string_agg(a.id::text || coalesce(a.obra_social_id, 0)::text || a.dni, ',' order by a.id)) h from public.cob_afiliados a where a.dni not like '700000%'")).rows[0].h;
  const [OSF, OSC, OSY, OSE, OSM, OSN, OSU, OSP, OSU2, OSU3] = viejos.map(([d]) => d);

  await aplicar(ARCHIVO_ENTE);
  ok((await q("select 1 from information_schema.columns where table_name = 'cob_afiliados' and column_name = 'entidad'")).rows.length === 1,
    "la migración de ente y entidad se aplica sobre una base con datos");

  // -- Migración de datos
  const par = async (dni) => (await q("select ente, entidad, notas, obra_social_id from public.cob_afiliados where dni = $1", [dni])).rows[0];
  const parTxt = (x) => `${x.ente ?? "-"}/${x.entidad ?? "-"}`;
  ok(parTxt(await par(OSF)) === "Pensando/OSFOT", "migración: OSFOT pasa a Pensando / OSFOT");
  ok(parTxt(await par(OSC)) === "Pensando/OSCEP", "migración: OSCEP pasa a Pensando / OSCEP");
  ok(parTxt(await par(OSY)) === "Bienestar/OSYC", "migración: OSYC pasa a Bienestar / OSYC");
  ok(parTxt(await par(OSE)) === "Pensando/Eminente", "migración: EMINENTE pasa a Pensando / Eminente");
  ok(parTxt(await par(OSM)) === "-/OSMITA", "migración: OSMITA queda con la entidad y el ente sin completar");
  ok(parTxt(await par(OSN)) === "-/-" && (await par(OSN)).notas === null, "migración: sin obra social queda con los dos vacíos y sin notas");
  let x = await par(OSU);
  ok(parTxt(x) === "-/-" && x.notas === "Obra social en el padrón: UP", "migración: UP queda con los dos vacíos y el valor anterior en notas");
  x = await par(OSP);
  ok(parTxt(x) === "-/-" && x.notas === "Nota previa inventada\nObra social en el padrón: PARTICULAR", "migración: PARTICULAR se suma a las notas que ya tenía");
  x = await par(OSU2);
  ok(parTxt(x) === "-/-" && x.notas === "Antes figuraba en UP", "migración: si el nombre anterior ya está en las notas, no se repite");
  x = await par(OSU3);
  ok(parTxt(x) === "-/-" && x.notas === LARGAS, "migración: si las notas no alcanzan, quedan como estaban (no se corta nada)");
  x = await par("70000014");
  ok(x.notas === "Grupo familiar inventado\nObra social en el padrón: UP", "migración: \"UP\" dentro de otra palabra (grupo) no cuenta como ya anotado");
  ok((await par(OSF)).obra_social_id === catalogo.OSFOT && (await par(OSU)).obra_social_id === catalogo.UP,
    "migración: la obra social anterior queda como dato histórico (no se borra)");
  ok(await n("select count(*)::int n from public.cob_obras_sociales where nombre in ('OSFOT','OSCEP','OSYC','EMINENTE','OSMITA','UP','PARTICULAR')") === 7,
    "migración: el catálogo de obras sociales sigue entero");
  ok(await n("select count(*)::int n from public.cob_afiliados") === hastaAntes, "migración: no se perdió ni se sumó ningún afiliado");
  ok((await q("select md5(string_agg(a.id::text || coalesce(a.obra_social_id, 0)::text || a.dni, ',' order by a.id)) h from public.cob_afiliados a where a.dni not like '700000%'")).rows[0].h === otrosAntes,
    "migración: los afiliados que no son de esta prueba conservan su obra social");
  ok(await n("select count(*)::int n from public.cob_afiliados where (ente is null) <> (entidad is null) and entidad <> 'OSMITA'") === 0,
    "migración: ningún afiliado quedó con un par incompleto distinto de OSMITA");
  ok(await n("select count(*)::int n from public.cob_afiliados where entidad is not null and dni like '700000%'") === 5
    && await n("select count(*)::int n from public.cob_afiliados where entidad is not null and dni not like '700000%'") === 0,
    "migración: solo los 5 afiliados mapeables quedaron con entidad (ningún otro, ni los de pruebas anteriores)");

  // -- El check admite exactamente la lista (y la función de las RPC coincide)
  const afCheck = (await q("select id from public.cob_afiliados where dni = $1", [OSN])).rows[0].id;
  let desacuerdos = 0, aceptados = 0;
  for (const ente of ENTES_TODOS) {
    for (const entidad of ENTIDADES_TODAS) {
      const e = await q("update public.cob_afiliados set ente = $1, entidad = $2 where id = $3", [ente, entidad, afCheck]);
      const acepta = !e.error;
      const fn = (await q("select private.cob_ente_entidad_valido($1, $2) v", [ente, entidad])).rows[0].v;
      if (acepta) aceptados++;
      if (acepta !== esValido(ente, entidad) || fn !== esValido(ente, entidad)) desacuerdos++;
    }
  }
  await q("update public.cob_afiliados set ente = null, entidad = null where id = $1", [afCheck]);
  ok(desacuerdos === 0 && aceptados === 10, `el check de la base admite solo la lista: 8 pares, los dos vacíos y OSMITA sin ente (${aceptados} aceptados de 45, ${desacuerdos} desacuerdos)`);
  r = await q("select has_function_privilege('authenticated', 'private.cob_ente_entidad_valido(text, text)', 'execute') a, has_function_privilege('authenticated', 'private.cob_completar_ente_entidad(bigint, text, text)', 'execute') b, has_function_privilege('anon', 'private.cob_completar_ente_entidad(bigint, text, text)', 'execute') c");
  ok(r.rows[0].a === false && r.rows[0].b === false && r.rows[0].c === false, "las funciones privadas de ente y entidad no las ejecuta nadie desde la API");
  r = await q(`select p.proname, p.prosecdef, array_to_string(p.proconfig, ',') cfg from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'private' and p.proname in ('cob_ente_entidad_valido', 'cob_completar_ente_entidad')`);
  ok(r.rows.length === 2 && r.rows.every((f) => /search_path=/.test(f.cfg)) && r.rows.find((f) => f.proname === "cob_completar_ente_entidad").prosecdef,
    "las dos funciones nuevas fijan search_path vacío (la que escribe es security definer)");

  // -- cob_guardar_afiliado: los dos o ninguno
  let dniEnte = 70100000;
  const nuevo = (extra = {}) => { dniEnte++; return afiliado({ dni: String(dniEnte), cuil: null, apellido_nombre: `Ente Inventado ${dniEnte}`, programas: [], ...extra }); };
  const guardar = (uid, id, datos) => usuario(uid, COB.afiliado, [id, JSON.stringify(datos)]);
  const lee = async (id) => (await q("select ente, entidad, obra_social_id, plan from public.cob_afiliados where id = $1", [id])).rows[0];
  for (const [ente, entidad] of PARES_VALIDOS) {
    r = await guardar(U.kop, null, nuevo({ ente, entidad }));
    const l = !r.error ? await lee(idCob(r)) : null;
    ok(!r.error && l.ente === ente && l.entidad === entidad, `alta con ${ente} / ${entidad}: se guarda` + (r.error ? ": " + r.error : ""));
  }
  r = await guardar(U.kop, null, nuevo());
  ok(!r.error && parTxt(await lee(idCob(r))) === "-/-", "alta sin ente ni entidad: los dos quedan vacíos");
  r = await guardar(U.kop, null, nuevo({ ente: null, entidad: null }));
  ok(!r.error, "alta con los dos en null: se acepta");
  for (const [desc, extra, codigo] of [
    ["ente sin entidad", { ente: "Pensando" }, "ente_entidad_incompleto"],
    ["ente con entidad vacía", { ente: "Pensando", entidad: null }, "ente_entidad_incompleto"],
    ["entidad sin ente", { entidad: "OSFOT" }, "ente_entidad_incompleto"],
    ["OSMITA sin ente en un alta desde la pantalla", { ente: null, entidad: "OSMITA" }, "ente_entidad_incompleto"],
    ["una entidad que no es de ese ente", { ente: "Pensando", entidad: "OSYC" }, "entidad_no_corresponde"],
    ["Bienestar con OSFOT", { ente: "Bienestar", entidad: "OSFOT" }, "entidad_no_corresponde"],
    ["Eminente con OSFOT", { ente: "Eminente", entidad: "OSFOT" }, "entidad_no_corresponde"],
    ["Pensando con Pensando", { ente: "Pensando", entidad: "Pensando" }, "entidad_no_corresponde"],
    ["un ente que no existe", { ente: "Otro", entidad: "OSFOT" }, "ente_invalido"],
    ["una entidad que no existe", { ente: "Pensando", entidad: "XX" }, "entidad_invalida"],
    ["ente en minúsculas", { ente: "pensando", entidad: "OSFOT" }, "ente_invalido"],
    ["ente que no es texto", { ente: 5, entidad: "OSFOT" }, "datos_invalidos"],
    ["entidad que no es texto", { ente: "Pensando", entidad: true }, "datos_invalidos"],
    ["ente demasiado largo", { ente: "x".repeat(21), entidad: "OSFOT" }, "ente_invalido"],
  ]) {
    r = await guardar(U.kop, null, nuevo(extra));
    ok(err(r, codigo), `alta con ${desc}: ${codigo}`);
  }
  // -- edición: cambia, conserva o limpia
  r = await guardar(U.kop, null, nuevo({ ente: "Pensando", entidad: "OSFOT", plan: "Plan inventado" }));
  const A1 = idCob(r);
  r = await guardar(U.kop, A1, nuevo({ dni: String(dniEnte), apellido_nombre: "Ente Editado Inventado", ente: "Bienestar", entidad: "OSYC", plan: "Plan inventado" }));
  ok(!r.error && parTxt(await lee(A1)) === "Bienestar/OSYC", "edición: cambia el par completo" + (r.error ? ": " + r.error : ""));
  r = await guardar(U.kop, A1, nuevo({ dni: String(dniEnte), apellido_nombre: "Ente Editado Inventado", ente: "Pensando", plan: "Plan inventado" }));
  ok(err(r, "entidad_no_corresponde") && parTxt(await lee(A1)) === "Bienestar/OSYC", "edición: cambiar solo el ente con la entidad vieja no cabe (queda como estaba)");
  r = await guardar(U.kop, A1, nuevo({ dni: String(dniEnte), apellido_nombre: "Ente Editado Inventado", plan: "Plan inventado" }));
  ok(!r.error && parTxt(await lee(A1)) === "Bienestar/OSYC", "edición sin las claves: se conserva lo que había");
  r = await guardar(U.kop, A1, nuevo({ dni: String(dniEnte), apellido_nombre: "Ente Editado Inventado", plan: "Plan inventado", ente: null, entidad: null }));
  ok(!r.error && parTxt(await lee(A1)) === "-/-", "edición con los dos en null: se limpian");
  ok((await lee(A1)).plan === "Plan inventado", "el campo Plan sigue como estaba");
  // -- la obra social anterior no se borra al editar sin mandarla
  const afOs = (await q("select id, dni, apellido_nombre from public.cob_afiliados where dni = $1", [OSF])).rows[0];
  const { obra_social_id: _sinObra, ...sinObraSocial } = afiliado({ dni: OSF, cuil: null, apellido_nombre: afOs.apellido_nombre, programas: [], ente: "Pensando", entidad: "OSFOT" });
  r = await guardar(U.kop, afOs.id, sinObraSocial);
  ok(!r.error && (await lee(afOs.id)).obra_social_id === catalogo.OSFOT, "editar sin 'obra_social_id' no borra la obra social anterior (dato histórico)" + (r.error ? ": " + r.error : ""));
  r = await guardar(U.kop, afOs.id, afiliado({ dni: OSF, cuil: null, apellido_nombre: afOs.apellido_nombre, programas: [], obra_social_id: null, ente: "Pensando", entidad: "OSFOT" }));
  ok(!r.error && (await lee(afOs.id)).obra_social_id === null, "la llamada de antes (con 'obra_social_id') sigue andando");
  // -- OSMITA sin ente: el único incompleto que se acepta es el que ya venía así
  const afM = (await q("select id, apellido_nombre from public.cob_afiliados where dni = $1", [OSM])).rows[0];
  const baseM = (extra) => afiliado({ dni: OSM, cuil: null, apellido_nombre: afM.apellido_nombre, programas: [], ...extra });
  r = await guardar(U.kop, afM.id, baseM({ ente: null, entidad: "OSMITA" }));
  ok(!r.error && parTxt(await lee(afM.id)) === "-/OSMITA", "OSMITA sin ente que ya venía así: se puede guardar igual" + (r.error ? ": " + r.error : ""));
  r = await guardar(U.kop, afM.id, baseM({}));
  ok(!r.error && parTxt(await lee(afM.id)) === "-/OSMITA", "OSMITA sin ente: editar sin las claves lo conserva");
  r = await guardar(U.kop, afM.id, baseM({ ente: null, entidad: "OSYC" }));
  ok(err(r, "ente_entidad_incompleto"), "OSMITA sin ente: cambiar a otra entidad sin ente no cabe");
  r = await guardar(U.kop, afM.id, baseM({ ente: "Pensando", entidad: "OSMITA" }));
  ok(!r.error && parTxt(await lee(afM.id)) === "Pensando/OSMITA", "OSMITA sin ente: se completa el ente" + (r.error ? ": " + r.error : ""));
  r = await guardar(U.kop, afM.id, baseM({ ente: null, entidad: "OSMITA" }));
  ok(err(r, "ente_entidad_incompleto") && parTxt(await lee(afM.id)) === "Pensando/OSMITA", "una vez completo, no se puede volver a dejar sin ente");
  r = await guardar(U.kop, afM.id, baseM({ ente: null, entidad: null }));
  ok(!r.error && parTxt(await lee(afM.id)) === "-/-", "y se pueden limpiar los dos");
  // -- accesos
  for (const [uid, quien] of [[U.kadm, "admin sin permiso"], [U.kemp, "empleado"], [U.kinac, "inactivo con permiso"], [U.fmed, "médico"]]) {
    ok(err(await guardar(uid, null, nuevo({ ente: "Pensando", entidad: "OSFOT" })), "no_autorizado"), `${quien}: no puede guardar ente y entidad`);
    ok((await usuario(uid, "select ente, entidad from public.cob_afiliados")).rows.length === 0, `${quien}: no lee el ente ni la entidad de nadie`);
  }
  ok(!!(await como("anon", null, "select ente from public.cob_afiliados")).error, "sin sesión no se lee el ente");
  r = await usuario(U.kop, "update public.cob_afiliados set ente = 'Pensando', entidad = 'OSFOT' where id = $1 returning id", [A1]);
  ok(!!r.error || r.rows.length === 0, "ni la operadora escribe ente y entidad directo: solo por las RPC");
  r = await usuario(U.kop, "select ente, entidad from public.cob_afiliados where dni = $1", [OSF]);
  ok(r.rows.length === 1 && r.rows[0].ente === "Pensando", "la operadora lee el ente y la entidad");

  // -- Importadores: se reabren (procedimiento documentado) para poder probarlos
  await db.exec(`alter table public.cob_importacion_cierres disable trigger user;
    delete from public.cob_importacion_cierres;
    alter table public.cob_importacion_cierres enable trigger user;`);
  const IMP_PAD = "select public.cob_importar_padron($1::jsonb) as r";
  const IMP_PEDS = "select public.cob_importar_pedidos($1::jsonb) as r";
  const filaPad = (dni, extra = {}) => ({
    dni, cuil: null, apellido_nombre: `Importado Ente Inventado ${dni}`, es_confidencial: false, codigo_confidencial: null, condicion: "titular",
    obra_social: "OSFOT", plan: null, provincia: "Córdoba", localidad: "Río Cuarto", notas: null,
    formularios: [], formulario_sin_fecha: false, programas: [], medicaciones: [], ...extra,
  });
  const impPad = (...filas) => usuario(U.kop, IMP_PAD, [JSON.stringify(filas)]);
  const parDe = async (dni) => parTxt(await par(dni));
  r = await impPad(
    filaPad("71000001", { ente: "Pensando", entidad: "OSFOT" }),
    filaPad("71000002", { ente: null, entidad: "OSMITA", obra_social: "OSMITA" }),
    filaPad("71000003", { ente: null, entidad: null, obra_social: "UP" }),
    filaPad("71000004"),
  );
  ok(!r.error && r.rows[0].r.creados === 4 && r.rows[0].r.con_problemas === 0, "importar padrón: crea afiliados con ente y entidad, solo OSMITA o sin nada" + (r.error ? ": " + r.error : ""));
  ok(await parDe("71000001") === "Pensando/OSFOT" && await parDe("71000002") === "-/OSMITA" && await parDe("71000003") === "-/-" && await parDe("71000004") === "-/-",
    "importar padrón: el afiliado nuevo queda con el par, con OSMITA sin ente o con los dos vacíos");
  r = await impPad(filaPad("71000005", { ente: "Pensando", entidad: "OSYC" }), filaPad("71000006", { ente: "Pensando", entidad: null }), filaPad("71000007", { ente: "Otro", entidad: "OSFOT" }));
  ok(!r.error && r.rows[0].r.creados === 0 && r.rows[0].r.con_problemas === 3
    && r.rows[0].r.problemas.map((p) => p.codigo).join() === "entidad_no_corresponde,entidad_no_corresponde,entidad_no_corresponde"
    && await n("select count(*)::int n from public.cob_afiliados where dni in ('71000005','71000006','71000007')") === 0,
    "importar padrón: un par que no es de la lista rechaza ese afiliado y no escribe nada");
  // existente con los dos vacíos: se completan; con valores cargados: no se pisan
  r = await impPad(filaPad("71000003", { ente: "Bienestar", entidad: "OSYC", obra_social: "OSYC" }), filaPad("71000001", { ente: "Bienestar", entidad: "OSYC", obra_social: "OSYC" }));
  ok(!r.error && r.rows[0].r.actualizados === 1 && r.rows[0].r.sin_cambios === 1 && r.rows[0].r.creados === 0, "importar padrón: completar vacíos cuenta como actualizado y lo cargado queda sin cambios" + (r.error ? ": " + r.error : ""));
  ok(await parDe("71000003") === "Bienestar/OSYC" && await parDe("71000001") === "Pensando/OSFOT", "importar padrón: completa los vacíos y nunca pisa lo cargado");
  r = await impPad(filaPad("71000002", { ente: "Pensando", entidad: "OSMITA", obra_social: "OSMITA" }));
  ok(!r.error && r.rows[0].r.sin_cambios === 1 && await parDe("71000002") === "-/OSMITA", "importar padrón: OSMITA sin ente no se completa sola (hay que elegir el ente a mano)");
  r = await impPad(filaPad("71000001", { ente: "Pensando", entidad: "OSFOT" }), filaPad("71000003", { ente: "Bienestar", entidad: "OSYC", obra_social: "OSYC" }));
  ok(!r.error && r.rows[0].r.sin_cambios === 2 && r.rows[0].r.actualizados === 0, "importar padrón: repetir el lote no cambia nada");
  r = await impPad(filaPad("71000008", { ente: "Pensando" }));
  ok(!r.error && r.rows[0].r.con_problemas === 1, "importar padrón: el ente sin entidad se rechaza");
  r = await usuario(U.kop, IMP_PAD, [JSON.stringify([{ ...filaPad("71000009"), ente_raro: "x" }])]);
  ok(!r.error && r.rows[0].r.con_problemas === 1 && r.rows[0].r.problemas[0].codigo === "datos_invalidos", "importar padrón: una clave desconocida sigue rechazándose");
  // -- pedidos
  const filaPed = (clave, dni, af = {}) => ({
    importacion_clave: clave, dni,
    afiliado: { cuil: null, cuil_titular: null, apellido_nombre: `Pedido Ente Inventado ${dni}`, es_confidencial: false, codigo_confidencial: null,
      obra_social: "OSFOT", plan: null, provincia: "Córdoba", localidad: "Córdoba", circuito: "estandar", activo: true, ...af },
    circuito: "estandar", estado: "dispensado", situacion_sss: null, fecha_recepcion: "2025-11-10", fecha_pedido_droguerias: "2025-11-11",
    fecha_presupuestos: "2025-11-12", fecha_autorizacion: "2025-11-13", fecha_dispensa: "2025-11-20", autorizado_por_texto: null, exige_marca: false,
    precio_guia: 95000, precio_mis_validaciones: null, monto_adjudicado: 70000, cotizacion_adjudicada_indice: 0, motivo_eleccion: null,
    lugar_entrega: "Farmacia Demo", informado_coberturas: true, factura_recibida: false, observaciones: "Pedido de prueba de ente",
    item: { descripcion: "Medicación Ente Ficticia", cantidad: 1, cantidad_autorizada: 1, laboratorio: "Lab Ficticio", aplica_sur: false },
    cotizaciones: [{ drogueria: "Droguería Ente Inventada", estado: "completa", tipo_oferta: "marca", importe: 70000, observaciones: null }],
  });
  const impPed = (...filas) => usuario(U.kop, IMP_PEDS, [JSON.stringify(filas)]);
  r = await impPed(
    filaPed("imp:ente_00000000000000000001", "72000001", { ente: "Pensando", entidad: "OSCEP", obra_social: "OSCEP" }),
    filaPed("imp:ente_00000000000000000002", "72000002", { ente: null, entidad: "OSMITA", obra_social: "OSMITA" }),
    filaPed("imp:ente_00000000000000000003", "72000003"),
  );
  ok(!r.error && r.rows[0].r.creados === 3 && r.rows[0].r.afiliados_creados === 3 && r.rows[0].r.con_problemas === 0, "importar pedidos: crea afiliados con ente y entidad" + (r.error ? ": " + r.error : ""));
  ok(await parDe("72000001") === "Pensando/OSCEP" && await parDe("72000002") === "-/OSMITA" && await parDe("72000003") === "-/-", "importar pedidos: el afiliado nuevo queda con el par, con OSMITA sin ente o con los dos vacíos");
  r = await impPed(filaPed("imp:ente_00000000000000000004", "72000004", { ente: "Bienestar", entidad: "OSFOT" }), filaPed("imp:ente_00000000000000000005", "72000005", { ente: "Bienestar" }));
  ok(!r.error && r.rows[0].r.creados === 0 && r.rows[0].r.con_problemas === 2 && await n("select count(*)::int n from public.cob_afiliados where dni in ('72000004','72000005')") === 0,
    "importar pedidos: un par inválido al crear el afiliado rechaza ese pedido");
  r = await impPed(
    filaPed("imp:ente_00000000000000000006", "72000003", { ente: "Pensando", entidad: "OSFOT" }),
    filaPed("imp:ente_00000000000000000007", "72000001", { ente: "Bienestar", entidad: "OSYC" }),
  );
  ok(!r.error && r.rows[0].r.creados === 2 && r.rows[0].r.afiliados_creados === 0, "importar pedidos: sobre afiliados que ya existen crea los pedidos" + (r.error ? ": " + r.error : ""));
  ok(await parDe("72000003") === "Pensando/OSFOT" && await parDe("72000001") === "Pensando/OSCEP", "importar pedidos: completa los vacíos y no pisa lo cargado");
  r = await impPed(filaPed("imp:ente_00000000000000000008", "72000002", { ente: "Pensando", entidad: "OSMITA" }));
  ok(!r.error && r.rows[0].r.creados === 1 && await parDe("72000002") === "-/OSMITA", "importar pedidos: OSMITA sin ente no se completa sola");
  r = await impPed(filaPed("imp:ente_00000000000000000009", "71000004", { ente: "Bienestar", entidad: "OSFOT" }));
  ok(!r.error && r.rows[0].r.creados === 1 && r.rows[0].r.con_problemas === 0 && await parDe("71000004") === "-/-", "importar pedidos: sobre uno que ya existe, un par inválido se ignora y el pedido entra");

  // -- Lecturas: bandeja de pedidos
  r = await usuario(U.kop, "select public.cob_bandeja_pedidos('', '', '', '', 500, 0, false) as r");
  const filas = r.rows[0]?.r?.filas ?? [];
  const f1 = filas.find((f) => f.afiliado_dni === "72000001");
  ok(!r.error && f1?.ente === "Pensando" && f1?.entidad === "OSCEP" && "obra_social" in f1, "bandeja de pedidos: trae ente y entidad (y conserva obra_social)" + (r.error ? ": " + r.error : ""));
  ok(filas.find((f) => f.afiliado_dni === "72000002")?.ente === null && filas.find((f) => f.afiliado_dni === "72000002")?.entidad === "OSMITA", "bandeja de pedidos: OSMITA sin ente llega con el ente vacío");

  // -- Lecturas: bandeja y detalle del médico
  let dniMed = 73000000;
  const solicitud = async (extra) => {
    dniMed++;
    const af = idCob(await guardar(U.kop, null, nuevo({ dni: String(dniMed), ...extra })));
    const ruta = `${U.kop}/${UA()}.pdf`;
    await usuario(U.kop, `insert into storage.objects (bucket_id, name, metadata) values ('coberturas-formularios', $1, $2::jsonb)`, [ruta, meta("application/pdf", 2000)]);
    const e = await usuario(U.kop, "select public.cob_enviar_formulario($1::bigint, $2::jsonb, $3::jsonb) as id", [af, JSON.stringify([{
      nombre_generico: "Metformina Ficticia", presentacion: "850 mg x 30 comp.", dosis_diaria: "2 comprimidos", cambio_dosis: false, posologia: "1 cada 12 horas" }]),
      JSON.stringify([{ ruta, nombre: "formulario inventado.pdf", mime: "application/pdf" }])]);
    return { af, id: idCob(e), error: e.error };
  };
  const S1 = await solicitud({ ente: "Pensando", entidad: "OSFOT" });
  const S2 = await solicitud({});
  ok(!S1.error && !S2.error, "armar dos solicitudes de formulario para el médico" + (S1.error ? ": " + S1.error : "") + (S2.error ? ": " + S2.error : ""));
  r = await usuario(U.fmed, "select public.cob_formularios_bandeja('pendientes', 100, 0) as r");
  const b1 = (r.rows[0]?.r?.filas ?? []).find((f) => f.id === S1.id), b2 = (r.rows[0]?.r?.filas ?? []).find((f) => f.id === S2.id);
  ok(!r.error && b1?.ente === "Pensando" && b1?.entidad === "OSFOT" && b2?.ente === null && b2?.entidad === null && "obra_social" in b1,
    "bandeja del médico: trae ente y entidad (vacíos si no hay) y conserva obra_social" + (r.error ? ": " + r.error : ""));
  r = await usuario(U.fmed, "select public.cob_formulario_detalle($1::bigint) as r", [S1.id]);
  ok(!r.error && r.rows[0].r.afiliado.ente === "Pensando" && r.rows[0].r.afiliado.entidad === "OSFOT" && "obra_social" in r.rows[0].r.afiliado,
    "detalle del médico: trae ente y entidad" + (r.error ? ": " + r.error : ""));
  ok(err(await usuario(U.kemp, "select public.cob_formulario_detalle($1::bigint) as r", [S1.id]), "no_autorizado")
    && err(await usuario(U.kop, "select public.cob_formularios_bandeja('pendientes', 100, 0) as r"), "no_autorizado"),
    "el detalle y la bandeja del médico siguen cerrados a quien no tiene el permiso");
  await sinSesion();
}

// =====================================================================
// Presencia GPS obligatorio 24/7 y retención permanente (15/12)
// =====================================================================
await hasta("presencia_gps_obligatorio_permanente");

{
  const PG = "00000000-0000-0000-0000-000000000901";
  const PG_INAC = "00000000-0000-0000-0000-000000000902";
  await db.exec(`insert into auth.users (id, email) values
    ('${PG}','gps247@portal.interno'),
    ('${PG_INAC}','gpsinac@portal.interno')
    on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values
    ('${PG}','gps247','GPS 24/7','usuario',true),
    ('${PG_INAC}','gpsinac','GPS Inactivo','usuario',false)
    on conflict (id) do update set activo = excluded.activo`);
  await q("delete from public.presencia_sesiones where perfil_id in ($1, $2)", [PG, PG_INAC]);
  await q("delete from public.horario_asignaciones where perfil_id = $1", [PG]);
  await q("delete from public.horario_excepciones where perfil_id = $1", [PG]);

  // 1) Sin horario asignado: presencia_iniciar y presencia_latida guardan GPS 24/7
  let r = await usuario(PG, PRE_INICIAR, ["203.0.113.50", "Mar del Plata", "Buenos Aires", "AR", -38.0055, -57.5426, "gps"]);
  ok(!r.error && r.rows[0]?.lat === -38.0055 && r.rows[0]?.lng === -57.5426 && r.rows[0]?.fuente === "gps" && r.rows[0]?.ciudad === "Mar del Plata",
    "GPS 24/7: presencia_iniciar guarda lat/lng y ciudad incluso sin horario asignado" + (r.error ? ": " + r.error : ""));

  r = await usuario(PG, PRE_LATIDA, [true, -38.01, -57.55]);
  ok(!r.error && r.rows[0]?.lat === -38.01 && r.rows[0]?.lng === -57.55 && r.rows[0]?.fuente === "gps",
    "GPS 24/7: presencia_latida actualiza lat/lng incluso sin horario asignado" + (r.error ? ": " + r.error : ""));

  // 2) En feriado global y excepción libre: sigue guardando GPS 24/7
  const hoyGps = await p2hoy(0);
  await q("delete from public.feriados where fecha = $1", [hoyGps]);
  await usuario(U.admin, P2_EXCEPCION, [PG, hoyGps, "libre", null, null]);
  await usuario(U.admin, P2_FERIADO, [hoyGps, "Feriado GPS 24/7"]);
  r = await usuario(PG, PRE_INICIAR, [null, "Mar del Plata", null, "AR", -38.02, -57.56, "gps"]);
  ok(!r.error && r.rows[0]?.lat === -38.02 && r.rows[0]?.lng === -57.56 && r.rows[0]?.fuente === "gps",
    "GPS 24/7: presencia_iniciar guarda GPS en feriado y día libre");
  r = await usuario(PG, PRE_LATIDA, [true, -38.03, -57.57]);
  ok(!r.error && r.rows[0]?.lat === -38.03 && r.rows[0]?.lng === -57.57 && r.rows[0]?.fuente === "gps",
    "GPS 24/7: presencia_latida guarda GPS en feriado y día libre");
  await q("delete from public.feriados where fecha = $1", [hoyGps]);

  // 3) Coordenadas fuera de rango siguen rechazándose y usuario inactivo sigue bloqueado
  r = await usuario(PG, PRE_INICIAR, [null, "Mar del Plata", null, "AR", 95, -57.5, "gps"]);
  ok(!r.error && r.rows[0]?.lat === null && r.rows[0]?.lng === null && r.rows[0]?.fuente === "ip",
    "GPS 24/7: coordenadas fuera de rango se descartan y no quedan como gps");
  ok(err(await usuario(PG_INAC, PRE_INICIAR, [null, null, null, null, -38, -57, "gps"]), "no_autorizado"),
    "GPS 24/7: usuario inactivo no ejecuta presencia_iniciar");
  ok(err(await usuario(PG_INAC, PRE_LATIDA, [true, -38, -57]), "no_autorizado"),
    "GPS 24/7: usuario inactivo no ejecuta presencia_latida");

  // 4) Retención permanente: presencia_limpiar conserva sesiones >90d y coordenadas >30d
  await q(`insert into public.presencia_sesiones (perfil_id, started_at, ended_at, last_heartbeat_at, lat, lng, fuente)
    values ($1, now() - interval '120 days', now() - interval '120 days' + interval '2 hours', now() - interval '120 days' + interval '2 hours', -38.1, -57.6, 'gps')`, [PG]);
  const id120 = (await q("select id from public.presencia_sesiones where perfil_id = $1 and started_at < now() - interval '90 days' order by id desc limit 1", [PG])).rows[0].id;
  await q(`insert into public.presencia_sesiones (perfil_id, started_at, ended_at, last_heartbeat_at, lat, lng, fuente)
    values ($1, now() - interval '45 days', now() - interval '45 days' + interval '2 hours', now() - interval '45 days' + interval '2 hours', -38.2, -57.7, 'gps')`, [PG]);
  const id45 = (await q("select id from public.presencia_sesiones where perfil_id = $1 and started_at < now() - interval '30 days' and started_at >= now() - interval '90 days' order by id desc limit 1", [PG])).rows[0].id;
  await q("insert into public.presencia_ips (perfil_id, ip, ciudad, consultado_en) values ($1, '198.51.100.1', 'Vieja', now() - interval '25 hours')", [PG]);
  await q("insert into public.presencia_ips (perfil_id, ip, ciudad, consultado_en) values ($1, '198.51.100.2', 'Nueva', now())", [PG]);

  ok(err(await usuario(PG, PRE_LIMPIAR), "no_autorizado"), "Retención permanente: no-admin sigue sin ejecutar presencia_limpiar");
  const resLimp = await usuario(U.admin, PRE_LIMPIAR);
  ok(!resLimp.error, "Retención permanente: admin ejecuta presencia_limpiar sin error" + (resLimp.error ? ": " + resLimp.error : ""));

  const s120 = (await q("select id, lat, lng from public.presencia_sesiones where id = $1", [id120])).rows[0];
  ok(s120 && s120.lat === -38.1 && s120.lng === -57.6, "Retención permanente: presencia_limpiar conserva sesiones y coordenadas >90 días");
  const s45 = (await q("select id, lat, lng from public.presencia_sesiones where id = $1", [id45])).rows[0];
  ok(s45 && s45.lat === -38.2 && s45.lng === -57.7, "Retención permanente: presencia_limpiar conserva lat/lng >30 días");
  ok((await q("select ip from public.presencia_ips where ip = '198.51.100.1'")).rows.length === 0, "Retención permanente: presencia_limpiar sigue purgando caché IP >24 h");
  ok((await q("select ip from public.presencia_ips where ip = '198.51.100.2'")).rows.length === 1, "Retención permanente: presencia_limpiar conserva caché IP <24 h");

  // 5) Aceptación v2 independiente de v1
  await usuario(PG, PRE_ACEPTA, ["v1"]);
  await usuario(PG, PRE_ACEPTA, ["v2"]);
  const vers = (await usuario(PG, "select version from public.presencia_aceptaciones order by version")).rows.map((x) => x.version);
  ok(vers.includes("v1") && vers.includes("v2"), "Aviso v2: presencia_acepta guarda v2 aparte de v1");
}

// =====================================================================
// Módulo de Horas extra (16/12)
// =====================================================================
await hasta("horas_extra");
await sinSesion();

{
  const HE_ADM1 = "00000000-0000-0000-0000-000000000910";
  const HE_ADM2 = "00000000-0000-0000-0000-000000000911";
  const HE_EMP1 = "00000000-0000-0000-0000-000000000912";
  const HE_EMP2 = "00000000-0000-0000-0000-000000000913";
  const HE_INAC = "00000000-0000-0000-0000-000000000914";

  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
    ('${HE_ADM1}', 'he.adm1@portal.interno', '{"nombre":"Hector Admin"}'),
    ('${HE_ADM2}', 'he.adm2@portal.interno', '{"nombre":"Helena Admin"}'),
    ('${HE_EMP1}', 'he.emp1@portal.interno', '{"nombre":"Mateo Empleado"}'),
    ('${HE_EMP2}', 'he.emp2@portal.interno', '{"nombre":"Sofia Empleada"}'),
    ('${HE_INAC}', 'he.inac@portal.interno', '{"nombre":"Ines Inactiva"}')
    on conflict do nothing`);
  await db.exec(`insert into public.perfiles (id, usuario, nombre, rol, activo) values
    ('${HE_ADM1}', 'he.adm1', 'Hector Admin', 'admin', true),
    ('${HE_ADM2}', 'he.adm2', 'Helena Admin', 'admin', true),
    ('${HE_EMP1}', 'he.emp1', 'Mateo Empleado', 'usuario', true),
    ('${HE_EMP2}', 'he.emp2', 'Sofia Empleada', 'usuario', true),
    ('${HE_INAC}', 'he.inac', 'Ines Inactiva', 'usuario', false)
    on conflict (id) do update set rol = excluded.rol, activo = excluded.activo, nombre = excluded.nombre`);

  const HE_CREAR = "select public.crear_hora_extra($1::date, $2::time, $3::time, $4::text, $5::text, $6::text) as id";
  const HE_RESOLVER = "select public.resolver_hora_extra($1::bigint, $2::text, $3::text)";
  const HE_RENDIR = "select public.rendir_hora_extra($1::bigint, $2::text)";
  const HE_REABRIR = "select public.reabrir_rendicion_hora_extra($1::bigint, $2::text)";
  const HE_CANCELAR = "select public.cancelar_hora_extra($1::bigint)";
  const HE_ANULAR = "select public.anular_hora_extra($1::bigint, $2::text)";
  const HE_MSG = "select public.enviar_mensaje_hora_extra($1::bigint, $2::text, $3::text, $4::text, $5::text) as id";
  const HE_LEER = "select public.marcar_hora_extra_leida($1::bigint)";
  const HE_SUS_ADM = "select * from public.suscripciones_admins()";
  const heRow = async (id) => (await q("select * from public.horas_extra where id = $1", [id])).rows[0];
  const heEvs = async (id) => (await q("select * from public.hora_extra_eventos where hora_extra_id = $1 order by id", [id])).rows;
  const heMsgs = async (id) => (await q("select * from public.hora_extra_mensajes where hora_extra_id = $1 order by id", [id])).rows;

  // 1) Herramienta vieja desactivada y sin enlace
  let r = await q("select activa, destino from public.herramientas where slug = 'horas-extra'");
  ok(r.rows[0]?.activa === false && r.rows[0]?.destino === null, "horas-extra: tarjeta vieja del Form queda desactivada y sin destino");
  ok(!slugs(await usuario(HE_EMP1, H)).includes("horas-extra"), "horas-extra: empleado común ya no ve la tarjeta vieja en el inicio");

  // 2) Permisos anon y ausencia de escritura directa
  r = await q(`select
    has_table_privilege('anon', 'public.horas_extra', 'select') a1,
    has_table_privilege('anon', 'public.hora_extra_eventos', 'select') a2,
    has_table_privilege('anon', 'public.hora_extra_mensajes', 'select') a3,
    has_function_privilege('anon', 'public.crear_hora_extra(date, time, time, text, text, text)', 'execute') f1,
    has_function_privilege('anon', 'public.resolver_hora_extra(bigint, text, text)', 'execute') f2,
    has_function_privilege('anon', 'public.suscripciones_admins()', 'execute') f3`);
  ok(!r.rows[0]?.a1 && !r.rows[0]?.a2 && !r.rows[0]?.a3 && !r.rows[0]?.f1 && !r.rows[0]?.f2 && !r.rows[0]?.f3,
    "horas-extra: anon no tiene select ni execute en tablas ni RPC");

  for (const [fn, label] of [
    ["private.es_mi_hora_extra(bigint)", "authenticated"],
  ]) {
    const chk = await q(`select has_function_privilege('${label}', '${fn}', 'execute') p`);
    ok(chk.rows[0]?.p === true, "horas-extra: helper RLS usable por authenticated");
  }
  r = await q("select has_function_privilege('authenticated', 'private.anotar_evento_hora_extra(bigint, text, text)', 'execute') p");
  ok(r.rows[0]?.p === false, "horas-extra: authenticated no ejecuta private.anotar_evento_hora_extra");

  const ayer = await p2hoy(-1);
  const hoyHE = await p2hoy(0);
  const manana = await p2hoy(1);
  const pasado = await p2hoy(2);

  // 3) crear_hora_extra: validaciones, cruce de medianoche, retroactiva y timbre
  await db.exec("delete from realtime.messages");
  ok(err(await usuario(HE_INAC, HE_CREAR, [hoyHE, "18:00", "20:00", "Carga nocturna", null, null]), "no_autorizado"),
    "crear_hora_extra: usuario inactivo recibe no_autorizado");
  ok(err(await usuario(HE_EMP1, HE_CREAR, [await p2hoy(-400), "18:00", "20:00", "Muy vieja", null, null]), "fecha_fuera_de_rango"),
    "crear_hora_extra: rechaza fecha fuera de rango pasado");
  ok(err(await usuario(HE_EMP1, HE_CREAR, [await p2hoy(200), "18:00", "20:00", "Muy futura", null, null]), "fecha_fuera_de_rango"),
    "crear_hora_extra: rechaza fecha fuera de rango futuro");
  ok(err(await usuario(HE_EMP1, HE_CREAR, [hoyHE, "18:00", "18:10", "Muy corta", null, null]), "duracion_invalida"),
    "crear_hora_extra: rechaza menos de 15 minutos");
  ok(err(await usuario(HE_EMP1, HE_CREAR, [hoyHE, "08:00", "00:30", "Más de 16h", null, null]), "duracion_invalida"),
    "crear_hora_extra: rechaza más de 16 horas");
  ok(err(await usuario(HE_EMP1, HE_CREAR, [hoyHE, "18:00", "20:00", "ab", null, null]), "tarea_invalida"),
    "crear_hora_extra: rechaza tarea menor a 3 caracteres");
  ok(err(await usuario(HE_EMP1, HE_CREAR, [hoyHE, "18:00", "20:00", "Tarea válida", "Linea 1\nLinea 2", null]), "solicitado_invalido"),
    "crear_hora_extra: rechaza solicitado_por con salto de línea");

  // Pedido con cruce de medianoche en fecha futura (no retroactivo)
  r = await usuario(HE_EMP1, HE_CREAR, [hoyHE, "22:00", "00:45", "Cierre mensual urgente", "Gerencia", "Feriado parcial"]);
  ok(!r.error && Number(r.rows[0]?.id) > 0, "crear_hora_extra: crea pedido con cruce de medianoche" + (r.error ? ": " + r.error : ""));
  const HE1 = Number(r.rows[0]?.id);
  let row1 = await heRow(HE1);
  ok(row1.cruza_medianoche === true && Number(row1.duracion_min) === 165 && row1.retroactiva === false && row1.estado === "pendiente" && row1.autor_nombre === "Mateo Empleado",
    "crear_hora_extra: calcula 165 min, cruza_medianoche=true, retroactiva=false y foto del autor");
  const avAdmNew = await avisos("admins");
  ok(avAdmNew.length === 1 && avAdmNew[0]?.payload?.tipo === "hora_extra_nueva" && Number(avAdmNew[0]?.payload?.id) === HE1,
    "crear_hora_extra: toca timbre hora_extra_nueva en admins");

  // Pedido retroactivo (ayer)
  r = await usuario(HE_EMP1, HE_CREAR, [ayer, "18:00", "20:00", "Control facturas atrasadas", null, null]);
  ok(!r.error && Number(r.rows[0]?.id) > 0, "crear_hora_extra: permite pedido retroactivo");
  const HE_RETRO = Number(r.rows[0]?.id);
  ok((await heRow(HE_RETRO)).retroactiva === true && (await heRow(HE_RETRO)).duracion_min === 120,
    "crear_hora_extra: marca retroactiva=true y duración 120 min");

  // 4) Bloqueo de solapamiento (incluyendo cruce de medianoche hacia el día siguiente)
  ok(err(await usuario(HE_EMP1, HE_CREAR, [hoyHE, "21:00", "23:00", "Solapa mismo día", null, null]), "horario_superpuesto"),
    "crear_hora_extra: bloquea horario superpuesto en el mismo día");
  ok(err(await usuario(HE_EMP1, HE_CREAR, [manana, "00:30", "02:00", "Solapa día siguiente", null, null]), "horario_superpuesto"),
    "crear_hora_extra: bloquea horario al día siguiente que pisa el cruce de medianoche");
  r = await usuario(HE_EMP1, HE_CREAR, [manana, "00:45", "02:00", "Justo al terminar", null, null]);
  ok(!r.error, "crear_hora_extra: permite horario contiguo exacto (00:45 tras 22:00-00:45)" + (r.error ? ": " + r.error : ""));
  const HE_CONT = Number(r.rows[0]?.id);

  // Otro empleado sí puede pedir la misma franja
  r = await usuario(HE_EMP2, HE_CREAR, [hoyHE, "22:00", "23:30", "Otro empleado misma hora", null, null]);
  ok(!r.error, "crear_hora_extra: el solapamiento es por usuario, otro empleado sí puede");
  const HE_EMP2_ID = Number(r.rows[0]?.id);

  // 5) Aislamiento RLS y prohibición de escritura directa
  ok((await usuario(HE_EMP1, "select id from public.horas_extra")).rows.every((x) => [HE1, HE_RETRO, HE_CONT].includes(Number(x.id))),
    "RLS horas_extra: EMP1 lee solo sus pedidos");
  ok((await usuario(HE_EMP2, "select id from public.horas_extra where id = $1", [HE1])).rows.length === 0,
    "RLS horas_extra: EMP2 no ve el pedido de EMP1");
  ok((await usuario(HE_ADM1, "select id from public.horas_extra where id in ($1, $2)", [HE1, HE_EMP2_ID])).rows.length === 2,
    "RLS horas_extra: admin ve los pedidos de todos");
  ok((await usuario(HE_INAC, "select id from public.horas_extra")).rows.length === 0,
    "RLS horas_extra: inactivo ve 0 filas");
  ok(!!(await usuario(HE_ADM1, "insert into public.horas_extra (perfil_id, fecha, hora_desde, hora_hasta, inicio_en, fin_en, duracion_min, tarea) values ($1, $2, '18:00', '19:00', now(), now() + interval '1 hour', 60, 'Directo')", [HE_EMP1, pasado])).error,
    "horas_extra: ni un admin puede insertar directo");
  r = await usuario(HE_EMP1, "update public.horas_extra set estado = 'aprobada' where id = $1 returning id", [HE1]);
  ok(!!r.error || r.rows.length === 0, "horas_extra: nadie puede hacer update directo");

  // 6) Cancelar pedido pendiente y liberación de franja
  ok(err(await usuario(HE_EMP2, HE_CANCELAR, [HE_CONT]), "hora_extra_no_encontrada"),
    "cancelar_hora_extra: otro empleado recibe hora_extra_no_encontrada");
  r = await usuario(HE_EMP1, HE_CANCELAR, [HE_CONT]);
  ok(!r.error && (await heRow(HE_CONT)).estado === "cancelada", "cancelar_hora_extra: el dueño cancela su pendiente");
  r = await usuario(HE_EMP1, HE_CREAR, [manana, "00:45", "02:00", "Recargada tras cancelar", null, null]);
  ok(!r.error, "crear_hora_extra: franja liberada tras cancelar permite cargar de nuevo");
  const HE_CONT2 = Number(r.rows[0]?.id);

  // 7) resolver_hora_extra (aprobar / rechazar) + bloqueo de auto-aprobación
  r = await usuario(HE_ADM1, HE_CREAR, [pasado, "18:00", "20:00", "Pedido propio de admin", null, null]);
  const HE_ADM_PROPIO = Number(r.rows[0]?.id);

  ok(err(await usuario(HE_EMP2, HE_RESOLVER, [HE1, "aprobada", null]), "no_autorizado"),
    "resolver_hora_extra: empleado común recibe no_autorizado");
  ok(err(await usuario(HE_ADM1, HE_RESOLVER, [HE_ADM_PROPIO, "aprobada", null]), "no_podes_resolver_la_propia"),
    "resolver_hora_extra: admin NO puede aprobar su propio pedido");
  ok(err(await usuario(HE_ADM1, HE_RESOLVER, [HE_ADM_PROPIO, "rechazada", "No corresponde"]), "no_podes_resolver_la_propia"),
    "resolver_hora_extra: admin NO puede rechazar su propio pedido");
  ok(err(await usuario(HE_ADM2, HE_RESOLVER, [HE1, "rechazada", "   "]), "motivo_obligatorio"),
    "resolver_hora_extra: rechazar exige motivo obligatorio");
  ok(err(await usuario(HE_ADM1, HE_RESOLVER, [HE_CONT, "aprobada", null]), "estado_invalido"),
    "resolver_hora_extra: no resuelve una cancelada");

  // Rechazar HE_CONT2 y verificar liberación de horario + timbre
  await db.exec("delete from realtime.messages");
  r = await usuario(HE_ADM1, HE_RESOLVER, [HE_CONT2, "rechazada", "No hace falta ese horario"]);
  ok(!r.error && (await heRow(HE_CONT2)).estado === "rechazada" && (await heRow(HE_CONT2)).motivo_resolucion === "No hace falta ese horario",
    "resolver_hora_extra: admin rechaza con motivo");
  ok((await avisos(`u:${HE_EMP1}`))[0]?.payload?.tipo === "hora_extra_resuelta",
    "resolver_hora_extra: toca timbre hora_extra_resuelta en u:<dueno>");
  r = await usuario(HE_EMP1, HE_CREAR, [manana, "01:00", "02:30", "Nuevo pedido tras rechazo", null, null]);
  ok(!r.error, "crear_hora_extra: franja rechazada no bloquea pedidos nuevos");

  // Aprobar HE1 y verificar que no se puede cancelar después
  r = await usuario(HE_ADM2, HE_RESOLVER, [HE1, "aprobada", "Autorizada por cierre"]);
  ok(!r.error && (await heRow(HE1)).estado === "aprobada" && (await heRow(HE1)).resuelto_por === HE_ADM2 && (await heRow(HE1)).resuelto_por_nombre === "Helena Admin",
    "resolver_hora_extra: otro admin aprueba con comentario opcional");
  ok(err(await usuario(HE_EMP1, HE_CANCELAR, [HE1]), "estado_invalido"),
    "cancelar_hora_extra: no se puede cancelar un pedido ya aprobado");

  // 8) rendir_hora_extra y reabrir_rendicion_hora_extra
  ok(err(await usuario(HE_EMP2, HE_RENDIR, [HE1, "Hice todo el cierre mensual"]), "hora_extra_no_encontrada"),
    "rendir_hora_extra: otro empleado recibe hora_extra_no_encontrada");
  ok(err(await usuario(HE_EMP1, HE_RENDIR, [HE_RETRO, "Todavía pendiente"]), "estado_invalido"),
    "rendir_hora_extra: rechaza pedido aún pendiente");
  ok(err(await usuario(HE_EMP1, HE_RENDIR, [HE1, "Ok"]), "rendicion_invalida"),
    "rendir_hora_extra: rechaza texto menor a 5 caracteres");

  r = await usuario(HE_EMP1, HE_RENDIR, [HE1, "Conciliación completa de comprobantes y carga en planilla."]);
  row1 = await heRow(HE1);
  ok(!r.error && row1.estado === "rendida" && row1.rendicion_texto === "Conciliación completa de comprobantes y carga en planilla." && row1.rendida_en !== null,
    "rendir_hora_extra: usuario rinde lo realizado y queda asentado");

  // Otro admin reabre la rendición
  await usuario(HE_ADM2, HE_RESOLVER, [HE_ADM_PROPIO, "aprobada", null]);
  await usuario(HE_ADM1, HE_RENDIR, [HE_ADM_PROPIO, "Hice prueba de reporte del día."]);
  ok(err(await usuario(HE_ADM1, HE_REABRIR, [HE_ADM_PROPIO, "Falta detalle"]), "no_podes_resolver_la_propia"),
    "reabrir_rendicion_hora_extra: admin no puede reabrir su propia rendición");
  ok(err(await usuario(HE_ADM1, HE_REABRIR, [HE1, "  "]), "motivo_obligatorio"),
    "reabrir_rendicion_hora_extra: exige motivo obligatorio");

  r = await usuario(HE_ADM1, HE_REABRIR, [HE1, "Detallá qué lote procesaste"]);
  row1 = await heRow(HE1);
  ok(!r.error && row1.estado === "aprobada" && row1.rendida_en === null && row1.rendicion_texto === "Conciliación completa de comprobantes y carga en planilla.",
    "reabrir_rendicion_hora_extra: vuelve a aprobada conservando el borrador");
  r = await usuario(HE_EMP1, HE_RENDIR, [HE1, "Conciliación completa del lote diciembre y cierre."]);
  ok(!r.error && (await heRow(HE1)).estado === "rendida", "rendir_hora_extra: usuario vuelve a rendir tras reapertura");
  ok((await heEvs(HE1)).map((x) => x.tipo).join(",") === "creada,aprobada,rendida,rendicion_reabierta,rendida",
    "hora_extra_eventos: registra toda la secuencia exacta de eventos");

  // 9) anular_hora_extra
  ok(err(await usuario(HE_EMP1, HE_ANULAR, [HE_ADM_PROPIO, "No"]), "no_autorizado"),
    "anular_hora_extra: empleado común recibe no_autorizado");
  ok(err(await usuario(HE_ADM1, HE_ANULAR, [HE_RETRO, "Aún pendiente"]), "estado_invalido"),
    "anular_hora_extra: rechaza pedidos pendientes (se rechazan, no se anulan)");
  ok(err(await usuario(HE_ADM1, HE_ANULAR, [HE1, ""]), "motivo_obligatorio"),
    "anular_hora_extra: exige motivo obligatorio");

  r = await usuario(HE_ADM2, HE_ANULAR, [HE_ADM_PROPIO, "Se cargó en día equivocado"]);
  const rowAnul = await heRow(HE_ADM_PROPIO);
  ok(!r.error && rowAnul.estado === "anulada" && rowAnul.anulada_por === HE_ADM2 && rowAnul.motivo_anulacion === "Se cargó en día equivocado",
    "anular_hora_extra: admin anula pedido rendido con motivo y auditoría");
  r = await usuario(HE_ADM1, HE_CREAR, [pasado, "18:00", "20:00", "Recargado en día correcto", null, null]);
  ok(!r.error, "crear_hora_extra: pedido anulado ya no bloquea el rango horario");

  // 10) Inmutabilidad de eventos y mensajes (ni superusuario)
  const ev1 = (await heEvs(HE1))[0]?.id;
  ok(err(await q("update public.hora_extra_eventos set tipo = 'anulada' where id = $1", [ev1]), "historial_no_se_modifica"),
    "hora_extra_eventos: ni superusuario puede editar un evento");
  ok(err(await q("delete from public.hora_extra_eventos where id = $1", [ev1]), "historial_no_se_modifica"),
    "hora_extra_eventos: ni superusuario puede borrar un evento");
  ok(err(await q("truncate public.hora_extra_eventos"), "historial_no_se_modifica"),
    "hora_extra_eventos: ni superusuario puede vaciar eventos");

  // 11) Chat, adjuntos, visto, solo lectura en cancelada/anulada y timbre
  await db.exec("delete from realtime.messages");
  ok(err(await usuario(HE_EMP2, HE_MSG, [HE1, "Me meto", null, null, null]), "hora_extra_no_encontrada"),
    "enviar_mensaje_hora_extra: otro empleado recibe hora_extra_no_encontrada");
  ok(err(await usuario(HE_EMP1, HE_MSG, [HE_CONT, "Sobre cancelada", null, null, null]), "hora_extra_cerrada"),
    "enviar_mensaje_hora_extra: chat cerrado en cancelada");
  ok(err(await usuario(HE_ADM1, HE_MSG, [HE_ADM_PROPIO, "Sobre anulada", null, null, null]), "hora_extra_cerrada"),
    "enviar_mensaje_hora_extra: chat cerrado en anulada");

  r = await usuario(HE_ADM1, HE_MSG, [HE1, "¿Podés subir el comprobante?", null, null, null]);
  ok(!r.error && Number(r.rows[0]?.id) > 0, "enviar_mensaje_hora_extra: admin escribe en pedido rendido");
  const HM1 = Number(r.rows[0]?.id);
  ok((await heRow(HE1)).ultimo_mensaje_de === "admin", "enviar_mensaje_hora_extra: actualiza ultimo_mensaje_de=admin");
  ok((await avisos(`u:${HE_EMP1}`)).some((a) => a.payload?.tipo === "hora_extra" && Number(a.payload?.id) === HE1) &&
     (await avisos("admins")).some((a) => a.payload?.tipo === "hora_extra" && Number(a.payload?.id) === HE1),
    "enviar_mensaje_hora_extra: toca timbre hora_extra en usuario y admins");

  // Adjunto PDF en bucket chats para hora_extra
  const R_HE = `hora_extra/${HE1}/${UA()}.pdf`;
  r = await usuario(HE_EMP1, SUBIR_CHAT, [R_HE, meta("application/pdf", 2048)]);
  ok(!r.error, "Storage chats: dueño sube PDF al chat de su hora extra");
  ok(!!(await usuario(HE_EMP2, SUBIR_CHAT, [`hora_extra/${HE1}/${UA()}.pdf`, meta("application/pdf")])).error,
    "Storage chats: otro empleado no sube al chat de hora extra ajeno");
  r = await usuario(HE_EMP1, HE_MSG, [HE1, "", R_HE, "detalle.pdf", "application/pdf"]);
  ok(!r.error && Number(r.rows[0]?.id) > 0, "enviar_mensaje_hora_extra: envía mensaje con adjunto PDF" + (r.error ? ": " + r.error : ""));
  ok((await usuario(HE_EMP1, "select id from public.mensaje_adjuntos where tipo = 'hora_extra' and chat_id = $1", [HE1])).rows.length === 1,
    "RLS mensaje_adjuntos: el dueño lee su adjunto de hora_extra");
  ok((await usuario(HE_EMP2, "select id from public.mensaje_adjuntos where tipo = 'hora_extra' and chat_id = $1", [HE1])).rows.length === 0,
    "RLS mensaje_adjuntos: otro empleado no ve adjunto de hora_extra ajeno");

  // Inmutabilidad de hora_extra_mensajes
  ok(err(await q("update public.hora_extra_mensajes set texto = 'editado' where id = $1", [HM1]), "mensaje_no_se_modifica"),
    "hora_extra_mensajes: ni superusuario puede editar mensajes");
  ok(err(await q("delete from public.hora_extra_mensajes where id = $1", [HM1]), "mensaje_no_se_modifica"),
    "hora_extra_mensajes: ni superusuario puede borrar mensajes");

  // Marcar leída por cada lado
  await usuario(HE_EMP1, HE_LEER, [HE1]);
  await usuario(HE_ADM1, HE_LEER, [HE1]);
  row1 = await heRow(HE1);
  ok(row1.visto_por_usuario_en !== null && row1.visto_por_admin_en !== null,
    "marcar_hora_extra_leida: guarda visto_por_usuario_en y visto_por_admin_en");

  // 12) avisos_leidos con prefijo hora-extra:
  r = await usuario(HE_EMP1, "insert into public.avisos_leidos (clave) values ($1) returning clave", [`hora-extra:${HE1}:aprobada`]);
  ok(!r.error && r.rows[0]?.clave === `hora-extra:${HE1}:aprobada`, "avisos_leidos: acepta prefijo hora-extra:");

  // 13) suscripciones_admins: devuelve admins activos excluyendo al llamador
  await usuario(HE_ADM1, INS_SUB, ["https://fcm.googleapis.com/fcm/send/he-adm1", SUB_P256DH, SUB_AUTH]);
  await usuario(HE_ADM2, INS_SUB, ["https://fcm.googleapis.com/fcm/send/he-adm2", SUB_P256DH, SUB_AUTH]);
  await usuario(HE_EMP1, INS_SUB, ["https://fcm.googleapis.com/fcm/send/he-emp1", SUB_P256DH, SUB_AUTH]);
  ok(err(await usuario(HE_INAC, HE_SUS_ADM), "no_autorizado"), "suscripciones_admins: inactivo recibe no_autorizado");
  r = await usuario(HE_EMP1, HE_SUS_ADM);
  const epsEmp = r.rows.map((x) => x.endpoint);
  ok(!r.error && epsEmp.includes("https://fcm.googleapis.com/fcm/send/he-adm1") && epsEmp.includes("https://fcm.googleapis.com/fcm/send/he-adm2") && !epsEmp.includes("https://fcm.googleapis.com/fcm/send/he-emp1"),
    "suscripciones_admins: empleado obtiene suscripciones de admins activos y no la propia");
  const epsAdm1 = (await usuario(HE_ADM1, HE_SUS_ADM)).rows.map((x) => x.endpoint);
  ok(!epsAdm1.includes("https://fcm.googleapis.com/fcm/send/he-adm1") && epsAdm1.includes("https://fcm.googleapis.com/fcm/send/he-adm2"),
    "suscripciones_admins: admin llamador queda excluido de sus propios destinatarios");
}

// =====================================================================
// Coberturas especiales: control de la droga del pedido contra el formulario autorizado (17/12).
// La tabla de pares de textos (pruebas/coberturas/control-droga-casos.json) la comparte
// pruebas/coberturas/control-droga.prueba.ts. Todo inventado.
// =====================================================================
await hasta("coberturas_control_droga_revisar");
// La tabla de pares se recorre con las funciones definitivas (incluye los ajustes del 19/12); ver más abajo.
await hasta("coberturas_control_droga_ajustes");
await sinSesion();
{
  const n = async (sql, params) => (await q(sql, params)).rows[0]?.n;
  const CASOS = JSON.parse(fs.readFileSync(path.join(dir, "..", "..", "pruebas", "coberturas", "control-droga-casos.json"), "utf8")).casos;
  const DE_LA_BASE = { igual: "autorizada", otra_presentacion: "otra_presentacion", a_revisar: "a_revisar", distinta: "no_esta" };
  const CTL = "select public.cob_controlar_medicacion($1::bigint, $2::jsonb) as r";
  const PEDIR = "select public.cob_crear_pedido($1::jsonb) as r";
  const SIN_AUTORIZAR = ["a_revisar", "vencido", "no_esta", "sin_formulario", "formulario_anterior"];

  // -- 1) La tabla de pares (200+): la función de la base da lo esperado en cada caso + chequeo de propiedad
  ok(CASOS.length >= 200 && new Set(CASOS.map((c) => c.id)).size === CASOS.length, `la tabla compartida tiene ${CASOS.length} casos con ids distintos`);
  let falsasAutorizadas = 0;
  for (const c of CASOS) {
    const r = await q("select private.cob_control_comparar($1::text, $2::text, $3::text) as r", [c.texto, c.nombre, c.presentacion]);
    const dio = DE_LA_BASE[r.rows[0]?.r];
    if (c.esperado !== "autorizada" && dio === "autorizada") falsasAutorizadas++;
    ok(dio === c.esperado, `control de droga ${c.id}: «${c.texto}» contra «${c.nombre} ${c.presentacion}» da ${c.esperado}` + (dio === c.esperado ? "" : ` (dio ${dio ?? r.error})`));
  }
  ok(falsasAutorizadas === 0, `propiedad sin autorizadas falsas: 0 de ${CASOS.filter((c) => c.esperado !== "autorizada").length} casos marcados como distintos dieron autorizada`);

  // -- 2) Armado: columnas, funciones privadas y permisos
  r = await q("select column_name from information_schema.columns where table_name = 'cob_pedido_items' and column_name like 'control\\_%' order by 1");
  ok(r.rows.map((x) => x.column_name).join(",") === "control_en_pendiente,control_estado,control_medicamento_id,control_motivo,control_solicitud_id", "cob_pedido_items: las 5 columnas del control (con motivo)");
  r = await q(`select p.proname, p.prosecdef, array_to_string(p.proconfig, ',') cfg, obj_description(p.oid, 'pg_proc') c,
      has_function_privilege('authenticated', p.oid, 'execute') a, has_function_privilege('anon', p.oid, 'execute') an
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where (s.nspname = 'private' and p.proname in ('cob_control_preparar', 'cob_control_numero_limpio', 'cob_droga_claves', 'cob_droga_concentraciones', 'cob_droga_magnitudes', 'cob_droga_numeros_sueltos', 'cob_droga_formas', 'cob_control_token_conocido', 'cob_control_comparar', 'cob_control_buscar', 'cob_control_items'))
       or (s.nspname = 'public' and p.proname = 'cob_controlar_medicacion')`);
  ok(r.rows.length === 12 && r.rows.every((f) => /search_path=/.test(f.cfg) && f.c && f.an === false), "las 12 funciones del control fijan search_path vacío, tienen comentario y no las ejecuta anon");
  ok(r.rows.filter((f) => f.a).map((f) => f.proname).join(",") === "cob_controlar_medicacion", "solo cob_controlar_medicacion la ejecuta quien tiene sesión; las privadas, nadie desde la API");
  ok(r.rows.find((f) => f.proname === "cob_controlar_medicacion").prosecdef && r.rows.find((f) => f.proname === "cob_control_items").prosecdef, "las que leen formularios son security definer");

  // -- 3) Armado de afiliados y formularios autorizados
  let dniCtl = 74000000;
  const nuevoAf = async (extra = {}) => {
    dniCtl++;
    return idCob(await usuario(U.kop, COB.afiliado, [null, JSON.stringify(afiliado({ dni: String(dniCtl), cuil: null, apellido_nombre: `Control Inventado ${dniCtl}`, programas: [], ...extra }))]));
  };
  const archivo = async () => {
    const ruta = `${U.kop}/${UA()}.pdf`;
    await usuario(U.kop, "insert into storage.objects (bucket_id, name, metadata) values ('coberturas-formularios', $1, $2::jsonb)", [ruta, meta("application/pdf", 2000)]);
    return [{ ruta, nombre: "formulario inventado.pdf", mime: "application/pdf" }];
  };
  const med = (nombre_generico, presentacion) => ({ nombre_generico, presentacion, dosis_diaria: "2 comprimidos", cambio_dosis: false, posologia: "1 cada 12 horas" });
  const enviar = async (af, meds) => idCob(await usuario(U.kop, "select public.cob_enviar_formulario($1::bigint, $2::jsonb, $3::jsonb) as id", [af, JSON.stringify(meds), JSON.stringify(await archivo())]));
  const autorizar = async (sol) => usuario(U.fmed, "select public.cob_decidir_formulario($1::bigint, true, null) as r", [sol]);
  const conAutorizado = async (...meds) => {
    const af = await nuevoAf();
    const sol = await enviar(af, meds);
    const d = await autorizar(sol);
    return { af, sol, error: d.error };
  };
  const it = (descripcion, droga_id = null) => ({ droga_id, descripcion });
  const control = async (af, items) => (await usuario(U.kop, CTL, [af, JSON.stringify(items)])).rows[0]?.r;
  const estados = (res) => (res ?? []).map((x) => x.estado).join(",");

  // -- 4) Sin formulario, y con uno anterior al circuito (solo fecha)
  const afSin = await nuevoAf();
  let res = await control(afSin, [it("Losartan 50 mg")]);
  ok(estados(res) === "sin_formulario" && res[0].solicitud_id === null && res[0].medicamento_id === null && res[0].en_pendiente === false, "sin ningún formulario: sin_formulario");
  const afAnt = await nuevoAf();
  await q("insert into public.cob_formularios_cronicidad (afiliado_id, fecha) values ($1, private.hoy_ar() - 30)", [afAnt]);
  ok(estados(await control(afAnt, [it("Losartan 50 mg")])) === "formulario_anterior", "con un formulario anterior al circuito y vigente: formulario_anterior (no se sabe qué cubre)");
  const afAntVenc = await nuevoAf();
  await q("insert into public.cob_formularios_cronicidad (afiliado_id, fecha) values ($1, private.hoy_ar() - 300)", [afAntVenc]);
  ok(estados(await control(afAntVenc, [it("Losartan 50 mg")])) === "sin_formulario", "con un formulario anterior vencido: sin_formulario");
  const afSinFecha = await nuevoAf({ formulario_sin_fecha: true });
  ok(estados(await control(afSinFecha, [it("Losartan 50 mg")])) === "sin_formulario", "con un formulario sin fecha (el Excel decía SI): sin_formulario");

  // -- 5) Con un formulario autorizado vigente
  const A = await conAutorizado(med("Losartan", "50 mg x 30 comp."), med("Enalapril", "10 mg"), med("Metformina + Glimepirida", "850/2 mg"));
  ok(!A.error, "armar un formulario autorizado con tres medicamentos" + (A.error ? ": " + A.error : ""));
  const medIds = (await q("select id, orden from public.cob_formularios_medicamentos where solicitud_id = $1 order by orden", [A.sol])).rows.map((x) => x.id);
  res = await control(A.af, [it("LOSARTAN 50 MG X 30 COMP"), it("Losartan 100 mg"), it("Atenolol 50 mg"), it("Metformina + Glimepirida 850/2 mg"), it("Metformina"), it("Enalapril 10mg (Renitec)")]);
  ok(estados(res) === "autorizada,otra_presentacion,no_esta,autorizada,no_esta,a_revisar", "autorizada, otra presentación, no está, la combinación, una sola de la combinación y marca en paréntesis (a_revisar)" + ` (${estados(res)})`);
  ok(res[0].medicamento_id === medIds[0] && res[0].solicitud_id === A.sol && res[1].medicamento_id === medIds[0] && res[3].medicamento_id === medIds[2] && res[2].medicamento_id === null && res[2].solicitud_id === A.sol,
    "cada ítem lleva el formulario y el medicamento con el que se comparó (el que no está, solo el formulario)");
  ok(res[1].autorizado?.presentacion === "50 mg x 30 comp." && res[1].autorizado?.nombre_generico === "Losartan" && res[2].autorizado === null, "otra presentación dice cuál se autorizó");
  ok(typeof res[0].vence === "string" && res[0].en_pendiente === false, "trae el vencimiento y que no hay uno pendiente");
  ok(!JSON.stringify(res).includes("Control Inventado"), "la respuesta no lleva nombres de personas");
  const vence = (await q("select (private.hoy_ar() + interval '6 months')::date::text v")).rows[0].v;
  const enFecha = async (dias) => (await q(`select private.cob_control_items($1, $2::jsonb, ($3::date + $4::int)) r`, [A.af, JSON.stringify([it("Losartan 50 mg")]), vence, dias])).rows[0].r;
  ok(estados(await enFecha(0)) === "autorizada" && estados(await enFecha(1)) === "vencido", "el día del vencimiento todavía vale y al día siguiente da vencido");
  res = await enFecha(1);
  ok(res[0].medicamento_id === medIds[0] && res[0].vence === vence, "un vencido igual dice con qué medicamento coincidió y cuándo venció");
  ok(estados(await q(`select private.cob_control_items($1, $2::jsonb, ($3::date + 40)) r`, [A.af, JSON.stringify([it("Atenolol 50 mg")]), vence]).then((x) => x.rows[0].r)) === "no_esta", "con el formulario vencido, una droga que no figura sigue siendo no_esta");

  // -- 6) Droga del vademécum y descripción escrita: se controlan las dos
  const dg = (await q("insert into public.cob_drogas (nombre, presentacion) values ('Losartan', '50 mg x 30 comp.'), ('Atenolol', '50 mg') returning id")).rows.map((x) => x.id);
  res = await control(A.af, [
    it("Losartan (50 mg x 30 comp.)", dg[0]),
    it("algo escrito a mano 10 mg", dg[0]),
    it("Losartan 50 mg", dg[1]),
    it("Losartan 100 mg", dg[0]),
    it("Atenolol 50 mg", dg[1]),
    it("", dg[0]),
  ]);
  ok(
    estados(res) === "autorizada,a_revisar,a_revisar,a_revisar,no_esta,autorizada" &&
      res[1].motivo === "droga_y_texto" && res[2].motivo === "droga_y_texto" && res[3].motivo === "droga_y_texto" && res[0].motivo === null && res[4].motivo === null,
    "vademécum y texto: autorizada solo si coinciden los dos; si se contradicen, a_revisar con motivo droga_y_texto" + ` (${estados(res)})`,
  );

  // -- 7) Un formulario pendiente que sí la incluye
  const pend = await enviar(A.af, [med("Losartan", "50 mg x 30 comp."), med("Atenolol", "50 mg")]);
  res = await control(A.af, [it("Atenolol 50 mg"), it("Losartan 50 mg"), it("Ibuprofeno 400 mg")]);
  ok(estados(res) === "no_esta,autorizada,no_esta" && res.map((x) => x.en_pendiente).join(",") === "true,true,false",
    "un formulario pendiente que incluye la droga se marca aparte (el estado no cambia)");
  // y al autorizarse el nuevo, manda el último autorizado
  await autorizar(pend);
  res = await control(A.af, [it("Atenolol 50 mg"), it("Enalapril 10 mg")]);
  ok(estados(res) === "autorizada,no_esta" && res.every((x) => x.en_pendiente === false), "con un segundo autorizado manda el último (el medicamento que ya no figura pasa a no_esta)");

  // -- 8) Permisos y datos inválidos
  for (const [uid, quien] of [[U.fmed, "el médico"], [U.kemp, "un empleado"], [U.kadm, "un admin sin el permiso"]]) {
    ok(err(await usuario(uid, CTL, [A.af, "[]"]), "no_autorizado"), `${quien} no puede controlar medicación`);
  }
  ok((await como("anon", null, CTL, [A.af, "[]"])).error?.includes("permission denied"), "sin sesión no se ejecuta");
  for (const [desc, params, codigo] of [
    ["afiliado inexistente", [999999, "[]"], "afiliado_no_encontrado"],
    ["afiliado nulo", [null, "[]"], "datos_invalidos"],
    ["ítems que no son un arreglo", [A.af, "{}"], "datos_invalidos"],
    ["ítems nulos", [A.af, null], "datos_invalidos"],
    ["más de 50 ítems", [A.af, JSON.stringify(Array.from({ length: 51 }, () => it("Losartan")))], "datos_invalidos"],
    ["clave de más en un ítem", [A.af, JSON.stringify([{ descripcion: "Losartan", estado: "autorizada" }])], "datos_invalidos"],
    ["ítem que no es un objeto", [A.af, JSON.stringify(["Losartan"])], "datos_invalidos"],
    ["droga inexistente", [A.af, JSON.stringify([it("Losartan", 999999)])], "droga_no_encontrada"],
    ["descripción de 201 caracteres", [A.af, JSON.stringify([it("x".repeat(201))])], "descripcion_invalida"],
  ]) ok(err(await usuario(U.kop, CTL, params), codigo), `controlar medicación, ${desc}: ${codigo}`);
  res = await control(A.af, [it(""), it("   "), { droga_id: null }]);
  ok(estados(res) === ",," && res.every((x) => x.estado === null), "un ítem todavía vacío no da estado (se está escribiendo)");
  ok((await control(A.af, [])).length === 0, "sin ítems da una lista vacía");

  // -- 9) Al crear el pedido se guarda lo mismo que mostró la pantalla
  const nuevoPedido = (af, items) => usuario(U.kop, PEDIR, [{ afiliado_id: af, items: items.map((x) => ({ descripcion: x.descripcion, droga_id: x.droga_id, cantidad: 1 })) }]);
  const guardados = async (pedidoId) => (await q("select control_estado e, control_motivo mo, control_solicitud_id s, control_medicamento_id m, control_en_pendiente p from public.cob_pedido_items where pedido_id = $1 order by id", [pedidoId])).rows;
  const B = await conAutorizado(med("Losartan", "50 mg x 30 comp."), med("Enalapril", "10 mg"));
  const itemsB = [it("LOSARTAN 50 MG X 30 COMP"), it("Enalapril 5 mg"), it("Atenolol 50 mg"), it("algo", dg[0])];
  const vistoB = await control(B.af, itemsB);
  const pB = await nuevoPedido(B.af, itemsB);
  const gB = await guardados(pB.rows[0]?.r?.id);
  ok(!pB.error && gB.map((x) => x.e).join(",") === estados(vistoB) && gB.every((x, i) => x.s === vistoB[i].solicitud_id && x.m === vistoB[i].medicamento_id && x.p === vistoB[i].en_pendiente && x.mo === vistoB[i].motivo),
    "el pedido guarda estado, motivo, formulario y medicamento tal como los mostró la pantalla" + (pB.error ? ": " + pB.error : ` (${gB.map((x) => x.e)})`));
  ok(pB.rows[0].r.items_sin_autorizar === 2 && gB[3].e === "a_revisar" && gB[3].mo === "droga_y_texto" && Object.keys(pB.rows[0].r).includes("alerta_cronicidad_vencida"), "crear pedido cuenta a_revisar dentro de los ítems sin autorizar (2) y conserva el resto de lo que devolvía");
  const pSin = await nuevoPedido(afSin, [it("Losartan 50 mg"), it("Enalapril 10 mg")]);
  ok(!pSin.error && pSin.rows[0].r.items_sin_autorizar === 2 && (await guardados(pSin.rows[0].r.id)).every((x) => x.e === "sin_formulario" && x.s === null), "un pedido sin formulario se crea igual (avisa y deja seguir) y guarda sin_formulario");
  ok((await n("select count(*)::int n from public.cob_pedido_items i join public.cob_pedidos p on p.id = i.pedido_id where p.importado and i.control_estado is not null")) === 0, "los pedidos importados no tienen control guardado (no se inventa)");
  // Un pedido creado antes del control: sin estado guardado (se simula dejándolo en null).
  await q("update public.cob_pedido_items set control_estado = null, control_en_pendiente = null where pedido_id = $1", [pSin.rows[0].r.id]);
  r = await q("update public.cob_pedido_items set control_estado = 'autorizada' where pedido_id = $1", [pB.rows[0].r.id]);
  ok(r.error?.includes("cob_pedido_items_control_coherente") === true, "la base no admite un estado 'autorizada' sin formulario ni medicamento");
  r = await q("update public.cob_pedido_items set control_estado = 'inventado' where pedido_id = $1", [pB.rows[0].r.id]);
  ok(/control_(estado_valido|coherente)/.test(r.error ?? ""), "la base no admite un estado inventado");
  // Misma regla en los dos lados con una muestra de la tabla compartida
  const muestra = CASOS.filter((c, i) => i % 4 === 0 && c.nombre.length >= 2 && c.texto.trim().length >= 2 && c.texto.length <= 200 && !/\t/.test(c.texto));
  let distintos = 0;
  for (const c of muestra) {
    const F = await conAutorizado(med(c.nombre, c.presentacion));
    const visto = (await control(F.af, [it(c.texto)]))[0];
    const p = await nuevoPedido(F.af, [it(c.texto)]);
    const g = (await guardados(p.rows[0]?.r?.id))[0];
    if (!g || visto.estado !== c.esperado || g.e !== c.esperado || g.m !== visto.medicamento_id) distintos++;
  }
  ok(muestra.length >= 15 && distintos === 0, `la vista previa y lo guardado coinciden con lo esperado en ${muestra.length} casos de la tabla (${distintos} distintos)`);

  // -- 10) Bandeja: filtro y cuenta
  const BAND = "select public.cob_bandeja_pedidos($1::text, $2::text, $3::text, $4::text, $5::integer, $6::integer, $7::boolean, $8::boolean) as r";
  r = await usuario(U.kop, BAND, ["", "", "", "", 500, 0, false, true]);
  const filtradas = r.rows[0]?.r?.filas ?? [];
  const esperadas = await n(`select count(distinct pedido_id)::int n from public.cob_pedido_items where control_estado in ('${SIN_AUTORIZAR.join("', '")}')`);
  ok(!r.error && filtradas.length === esperadas && esperadas > 0 && r.rows[0].r.total === esperadas && filtradas.every((f) => f.items_sin_autorizar > 0),
    `el filtro 'con medicación sin autorizar' trae solo esos pedidos (${filtradas.length} de ${esperadas})` + (r.error ? ": " + r.error : ""));
  r = await usuario(U.kop, BAND, ["", "", "", "", 500, 0, false, false]);
  const todas = r.rows[0]?.r?.filas ?? [];
  ok(todas.find((f) => f.id === pB.rows[0].r.id)?.items_sin_autorizar === 2 && todas.find((f) => f.id === pSin.rows[0].r.id)?.items_sin_autorizar === 0 && todas.length > filtradas.length,
    "sin el filtro vienen todos y cada fila trae su cuenta de ítems sin autorizar (los sin control, cero)");
  ok(todas.find((f) => f.id === pB.rows[0].r.id)?.items_controlados === 4 && todas.find((f) => f.id === pSin.rows[0].r.id)?.items_controlados === 0, "cada fila dice cuántos ítems tienen control guardado (los viejos o importados, cero)");
  ok(err(await usuario(U.kop, BAND, ["", "", "", "", 500, 0, false, null]), "datos_invalidos"), "el filtro nulo se rechaza");
  r = await usuario(U.kop, "select public.cob_bandeja_pedidos('', '', '', '', 500, 0, false) as r");
  ok(!r.error && r.rows[0].r.total === todas.length, "la firma de 7 parámetros sigue andando, sin filtro");
  r = await usuario(U.kemp, BAND, ["", "", "", "", 500, 0, false, true]);
  ok(!r.error && r.rows[0].r.total === 0, "quien no tiene el permiso no ve ningún pedido en la bandeja");
  await sinSesion();
}

// =====================================================================
// Coberturas especiales: control de dosis y cobertura en días por receta (17/12).
// Margen de renovación anticipada: 10 días. Tope mensual: 35 días (aceptando
// 1 solo envase indiviso del tamaño autorizado si no hay stock previo). Todo inventado.
// =====================================================================
await hasta("coberturas_control_dosis");
await sinSesion();
{
  const CTL = "select public.cob_controlar_medicacion($1::bigint, $2::jsonb) as r";
  const PEDIR = "select public.cob_crear_pedido($1::jsonb) as r";
  const DET_MED = "select public.cob_formulario_detalle($1::bigint) as r";

  // -- 1) Funciones privadas y permisos
  let r = await q(`select p.proname, array_to_string(p.proconfig, ',') cfg, obj_description(p.oid, 'pg_proc') c,
      has_function_privilege('authenticated', p.oid, 'execute') a, has_function_privilege('anon', p.oid, 'execute') an
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'private' and p.proname in ('cob_conc_a_mg', 'cob_dosis_total_en_unidad', 'cob_calcular_cobertura')`);
  ok(r.rows.length === 3 && r.rows.every((f) => /search_path=/.test(f.cfg) && f.c && !f.a && !f.an),
    "las 3 funciones de cálculo de dosis son privadas, con search_path vacío y comentario");

  // -- 2) Conversión pura de unidades
  const conv = async (env, cant, unid, cval, cunid, obj) =>
    (await q("select private.cob_dosis_total_en_unidad($1::numeric,$2::numeric,$3::text,$4::numeric,$5::text,$6::text) as n", [env, cant, unid, cval, cunid, obj])).rows[0]?.n;
  ok(Number(await conv(1, 120, "ml", null, null, "ml")) === 120, "jarabe: 1 × 120 ml -> 120 ml");
  ok(Number(await conv(2, 3, "ml", 100, "ui_ml", "ui")) === 600, "insulina: 2 × 3 ml a 100 UI/ml -> 600 UI");
  ok(Number(await conv(1, 1.5, "ml", 300, "ui_ml", "ui")) === 450, "insulina U300: 1 × 1,5 ml a 300 UI/ml -> 450 UI");
  ok(Number(await conv(1, 30, "comprimidos", 50, "mg", "mg")) === 1500, "comprimidos en mg: 30 comp. × 50 mg -> 1500 mg");
  ok(Number(await conv(1, 50, "comprimidos", 0.1, "mg", "mcg")) === 5000, "comprimidos mg->mcg: 50 × 0,1 mg -> 5000 mcg");
  ok((await conv(1, 30, "comprimidos", null, null, "ml")) === null, "unidades incompatibles (comprimidos vs ml) dan null");

  // -- 3) Helpers de afiliados y formularios con dosis estructurada
  let dniDos = 75000000;
  const nuevoAf = async () => {
    dniDos++;
    return idCob(await usuario(U.kop, COB.afiliado, [null, JSON.stringify(afiliado({ dni: String(dniDos), cuil: null, apellido_nombre: `Dosis Inventado ${dniDos}`, programas: [] }))]));
  };
  const archivo = async () => {
    const ruta = `${U.kop}/${UA()}.pdf`;
    await usuario(U.kop, "insert into storage.objects (bucket_id, name, metadata) values ('coberturas-formularios', $1, $2::jsonb)", [ruta, meta("application/pdf", 2000)]);
    return [{ ruta, nombre: "form dosis.pdf", mime: "application/pdf" }];
  };
  const enviar = async (af, meds) => usuario(U.kop, "select public.cob_enviar_formulario($1::bigint, $2::jsonb, $3::jsonb) as id", [af, JSON.stringify(meds), JSON.stringify(await archivo())]);
  const autorizar = async (sol) => usuario(U.fmed, "select public.cob_decidir_formulario($1::bigint, true, null) as r", [sol]);
  const conForm = async (...meds) => {
    const af = await nuevoAf();
    const e = await enviar(af, meds);
    const sol = idCob(e);
    const d = await autorizar(sol);
    return { af, sol, error: e.error || d.error };
  };
  const control = async (af, items) => (await usuario(U.kop, CTL, [af, JSON.stringify(items)])).rows[0]?.r;

  // -- 4) Validaciones estrictas al cargar el formulario
  const afVal = await nuevoAf();
  const baseMed = { nombre_generico: "Jarabe Prueba", presentacion: "120 ml", dosis_diaria: "2 ml/día", cambio_dosis: false, posologia: "2 ml por día" };
  ok(err(await enviar(afVal, [{ ...baseMed, dosis_cantidad: 0, dosis_unidad: "ml" }]), "dosis_valor_invalido"), "dosis_cantidad 0 se rechaza");
  ok(err(await enviar(afVal, [{ ...baseMed, dosis_cantidad: 2 }]), "dosis_valor_invalido"), "dosis_cantidad sin unidad se rechaza");
  ok(err(await enviar(afVal, [{ ...baseMed, a_demanda: true, dosis_cantidad: 2, dosis_unidad: "ml" }]), "dosis_valor_invalido"), "a_demanda con dosis numérica se rechaza");
  ok(err(await enviar(afVal, [{ ...baseMed, dosis_cantidad: 2, dosis_unidad: "cucharadas" }]), "dosis_unidad_invalida"), "unidad de dosis desconocida se rechaza");
  ok(err(await enviar(afVal, [{ ...baseMed, envase_cantidad: 120 }]), "envase_valor_invalido"), "envase_cantidad sin unidad se rechaza");
  ok(err(await enviar(afVal, [{ ...baseMed, concentracion_valor: 50 }]), "concentracion_invalida"), "concentración sin unidad se rechaza");

  // -- 5) Caso Azul: Jarabe 120 ml, dosis 2 ml/día (1 frasco = 60 días)
  const FJar = await conForm({
    nombre_generico: "Amoxicilina Pediatrica", presentacion: "Jarabe 120 ml", dosis_diaria: "2 ml por día", cambio_dosis: false, posologia: "2 ml cada 24 hs",
    dosis_cantidad: 2, dosis_unidad: "ml", envase_cantidad: 120, envase_unidad: "ml",
  });
  ok(!FJar.error, "autorizar formulario de jarabe con dosis estructurada");
  // Médico ve los campos numéricos en cob_formulario_detalle
  const detMed = (await usuario(U.fmed, DET_MED, [FJar.sol])).rows[0]?.r;
  ok(Number(detMed?.medicamentos?.[0]?.dosis_cantidad) === 2 && detMed?.medicamentos?.[0]?.dosis_unidad === "ml" && Number(detMed?.medicamentos?.[0]?.envase_cantidad) === 120,
    "cob_formulario_detalle devuelve dosis y envase estructurados al médico");

  // 1 frasco sin stock previo -> OK (60 días, envase indiviso autorizado)
  let res = await control(FJar.af, [{ droga_id: null, descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" }]);
  ok(res[0]?.cobertura?.estado === "ok" && res[0]?.cobertura?.dias === 60 && res[0]?.cobertura?.exceso_receta === false,
    "jarabe 1 frasco de 120 ml sin stock previo: ok, cubre 60 días");

  // 2 frascos juntos -> exceso_receta (120 días)
  res = await control(FJar.af, [{ droga_id: null, descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 2, envase_cantidad: 120, envase_unidad: "ml" }]);
  ok(res[0]?.cobertura?.estado === "exceso_receta" && res[0]?.cobertura?.dias === 120,
    "jarabe 2 frascos juntos: exceso_receta (120 días)");

  // Crear el primer pedido (queda en curso -> el siguiente avisa pedido en curso)
  const pJar1 = await usuario(U.kop, PEDIR, [{
    afiliado_id: FJar.af,
    items: [{ descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" }],
  }]);
  const idJar1 = pJar1.rows[0]?.r?.id;
  const gJar1 = (await q("select envase_cantidad, envase_unidad, cobertura_dias, cobertura_estado from public.cob_pedido_items where pedido_id = $1", [idJar1])).rows[0];
  ok(!pJar1.error && Number(gJar1.envase_cantidad) === 120 && gJar1.envase_unidad === "ml" && gJar1.cobertura_dias === 60 && gJar1.cobertura_estado === "ok",
    "cob_crear_pedido guarda envase y cobertura (60 días, ok)");

  res = await control(FJar.af, [{ droga_id: null, descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" }]);
  ok(res[0]?.cobertura?.en_curso?.pedido_id === idJar1, "avisa si ya hay un pedido en curso para la misma droga");

  // Simular que el primer frasco se dispensó hace 30 días (quedan 30 días > margen 10 -> pedido_anticipado)
  await q("update public.cob_pedidos set estado = 'dispensado', fecha_dispensa = private.hoy_ar() - 30 where id = $1", [idJar1]);
  res = await control(FJar.af, [{ droga_id: null, descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" }]);
  ok(res[0]?.cobertura?.estado === "pedido_anticipado" && res[0]?.cobertura?.anterior?.pedido_id === idJar1 && res[0]?.cobertura?.anterior?.dias_restantes === 30,
    "jarabe pedido a los 30 días de una entrega de 60 días: pedido_anticipado (quedan 30 días)");

  // Borde exacto del margen de 10 días: hace 49 días (quedan 11 -> anticipado) vs hace 50 días (quedan 10 -> ok)
  await q("update public.cob_pedidos set fecha_dispensa = private.hoy_ar() - 49 where id = $1", [idJar1]);
  res = await control(FJar.af, [{ droga_id: null, descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" }]);
  ok(res[0]?.cobertura?.estado === "pedido_anticipado" && res[0]?.cobertura?.anterior?.dias_restantes === 11,
    "margen 10 días: con 11 días restantes avisa pedido_anticipado");
  await q("update public.cob_pedidos set fecha_dispensa = private.hoy_ar() - 50 where id = $1", [idJar1]);
  res = await control(FJar.af, [{ droga_id: null, descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" }]);
  ok(res[0]?.cobertura?.estado === "ok" && res[0]?.cobertura?.anterior?.dias_restantes === 10,
    "margen 10 días: con 10 días restantes ya habilita renovación (ok)");

  // Guardar un pedido anticipado (nunca bloquea y persiste cobertura_pedido_anterior_id)
  await q("update public.cob_pedidos set fecha_dispensa = private.hoy_ar() - 20 where id = $1", [idJar1]);
  const pJar2 = await usuario(U.kop, PEDIR, [{
    afiliado_id: FJar.af,
    items: [{ descripcion: "Amoxicilina Pediatrica jarabe", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" }],
  }]);
  const gJar2 = (await q("select cobertura_estado, cobertura_pedido_anterior_id, cobertura_hasta_anterior from public.cob_pedido_items where pedido_id = $1", [pJar2.rows[0]?.r?.id])).rows[0];
  ok(!pJar2.error && gJar2.cobertura_estado === "pedido_anticipado" && gJar2.cobertura_pedido_anterior_id === idJar1 && gJar2.cobertura_hasta_anterior !== null,
    "pedido anticipado se crea igual (nunca bloquea) y persiste referencia al pedido anterior");

  // -- 6) Comprimidos (caja x 30 vs x 60 y cambio de mg) + Insulina (UI y ml × UI/ml) + A demanda
  const FMix = await conForm(
    {
      nombre_generico: "Losartan", presentacion: "50 mg x 30 comp.", dosis_diaria: "1 comp./día", cambio_dosis: false, posologia: "1 por mañana",
      dosis_cantidad: 1, dosis_unidad: "comprimidos", envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 50, concentracion_unidad: "mg",
    },
    {
      nombre_generico: "Insulina glargina", presentacion: "100 UI/ml x 3 ml", dosis_diaria: "20 UI/día", cambio_dosis: false, posologia: "20 UI noche",
      dosis_cantidad: 20, dosis_unidad: "ui", envase_cantidad: 3, envase_unidad: "ml", concentracion_valor: 100, concentracion_unidad: "ui_ml",
    },
    {
      nombre_generico: "Salbutamol", presentacion: "Aerosol", dosis_diaria: "Según necesidad", cambio_dosis: false, posologia: "A demanda",
      a_demanda: true,
    },
  );
  ok(!FMix.error, "autorizar formulario combinado (comprimidos, insulina y a demanda)");

  res = await control(FMix.af, [
    { droga_id: null, descripcion: "Losartan 50 mg", cantidad: 1, envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 50, concentracion_unidad: "mg" },
    { droga_id: null, descripcion: "Losartan 50 mg", cantidad: 2, envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 50, concentracion_unidad: "mg" },
    { droga_id: null, descripcion: "Losartan 50 mg", cantidad: 1, envase_cantidad: 60, envase_unidad: "comprimidos", concentracion_valor: 50, concentracion_unidad: "mg" },
    { droga_id: null, descripcion: "Losartan 100 mg", cantidad: 1, envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 100, concentracion_unidad: "mg" },
    { droga_id: null, descripcion: "Insulina glargina 100 UI/ml", cantidad: 2, envase_cantidad: 3, envase_unidad: "ml", concentracion_valor: 100, concentracion_unidad: "ui_ml" },
    { droga_id: null, descripcion: "Insulina glargina 100 UI/ml", cantidad: 5, envase_cantidad: 300, envase_unidad: "ui" },
    { droga_id: null, descripcion: "Salbutamol", cantidad: 1, envase_cantidad: 1, envase_unidad: "unidades" },
    { droga_id: null, descripcion: "Losartan 50 mg", cantidad: 1, envase_cantidad: 120, envase_unidad: "ml" },
  ]);
  ok(res[0]?.cobertura?.estado === "ok" && res[0]?.cobertura?.dias === 30, "comprimidos: 1 caja x 30 -> ok (30 días)");
  ok(res[1]?.cobertura?.estado === "exceso_receta" && res[1]?.cobertura?.dias === 60, "comprimidos: 2 cajas x 30 -> exceso_receta (60 días)");
  ok(res[2]?.cobertura?.estado === "exceso_receta" && res[2]?.cobertura?.dias === 60, "comprimidos: 1 caja x 60 cuando se autorizó x 30 -> exceso_receta (60 días)");
  ok(res[3]?.cobertura?.estado === "exceso_receta" && res[3]?.cobertura?.dias === 60, "comprimidos: 100 mg en vez de 50 mg duplica días -> exceso_receta (60 días)");
  ok(res[4]?.cobertura?.estado === "ok" && res[4]?.cobertura?.dias === 30, "insulina: 2 lapiceras × 3 ml × 100 UI/ml a 20 UI/día -> ok (30 días)");
  ok(res[5]?.cobertura?.estado === "exceso_receta" && res[5]?.cobertura?.dias === 75, "insulina: 5 lapiceras × 300 UI a 20 UI/día -> exceso_receta (75 días)");
  ok(res[6]?.cobertura?.estado === "a_demanda" && res[6]?.cobertura?.dias === null, "medicación a demanda -> a_demanda");
  ok(res[7]?.cobertura?.estado === "unidades_incompatibles" && res[7]?.cobertura?.dias === null, "unidades incompatibles (ml para comp.) -> unidades_incompatibles");

  // -- 7) Bordes corregidos: envase ausente en form, a_revisar/vencido sin cobertura, cruce con droga_id tras renovar
  const FSinEnv = await conForm({
    nombre_generico: "Omeprazol Inventado", presentacion: "Cápsulas", dosis_diaria: "1/día", cambio_dosis: false, posologia: "1 en ayunas",
    dosis_cantidad: 1, dosis_unidad: "comprimidos",
  });
  ok(!FSinEnv.error, "autorizar formulario con dosis numérica pero sin envase_cantidad");
  res = await control(FSinEnv.af, [{ droga_id: null, descripcion: "Omeprazol Inventado", cantidad: 1, envase_cantidad: 90, envase_unidad: "comprimidos" }]);
  ok(res[0]?.cobertura?.estado === "exceso_receta" && res[0]?.cobertura?.dias === 90,
    "sin envase autorizado no aplica excepción de 1 envase indiviso: 90 días -> exceso_receta");

  // Contradicción droga_y_texto (a_revisar) y formulario vencido NO calculan ni guardan cobertura
  const drOtra = idCob(await usuario(U.kop, COB.droga, [null, droga({ nombre: "Metformina Cobertura Inventada", presentacion: "850 mg" })]));
  res = await control(FMix.af, [{ droga_id: drOtra, descripcion: "Losartan 50 mg", cantidad: 1, envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 50, concentracion_unidad: "mg" }]);
  ok(res[0]?.estado === "a_revisar" && res[0]?.motivo === "droga_y_texto" && res[0]?.cobertura === null,
    "contradicción droga_y_texto (a_revisar) no muestra cobertura verde falsa (cobertura = null)");

  await db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$
    select ((now() at time zone 'America/Argentina/Buenos_Aires')::date + interval '7 months')::date
  $$`);
  res = await control(FMix.af, [{ droga_id: null, descripcion: "Losartan 50 mg", cantidad: 1, envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 50, concentracion_unidad: "mg" }]);
  await db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$
    select (now() at time zone 'America/Argentina/Buenos_Aires')::date
  $$`);
  ok(res[0]?.estado === "vencido" && res[0]?.cobertura === null,
    "formulario vencido no calcula cobertura (cobertura = null)");

  // Pedido anterior con droga_id del vademécum + nombre comercial en descripción, tras renovar el formulario
  const drRen = idCob(await usuario(U.kop, COB.droga, [null, droga({ nombre: "Sitagliptina Inventada", presentacion: "100 mg" })]));
  const FRen1 = await conForm({
    nombre_generico: "Sitagliptina Inventada", presentacion: "100 mg x 56 comp.", dosis_diaria: "1 comp./día", cambio_dosis: false, posologia: "1 al día",
    dosis_cantidad: 1, dosis_unidad: "comprimidos", envase_cantidad: 56, envase_unidad: "comprimidos", concentracion_valor: 100, concentracion_unidad: "mg",
  });
  const pRen1 = await usuario(U.kop, PEDIR, [{
    afiliado_id: FRen1.af,
    items: [{ droga_id: drRen, descripcion: "Sitagliptina Inventada 100 mg", cantidad: 1, envase_cantidad: 56, envase_unidad: "comprimidos" }],
  }]);
  const idRen1 = pRen1.rows[0]?.r?.id;
  await q("update public.cob_pedido_items set descripcion = 'Januvia Marca Comercial 100 mg' where pedido_id = $1", [idRen1]);
  await q("update public.cob_pedidos set estado = 'dispensado', fecha_dispensa = private.hoy_ar() - 20 where id = $1", [idRen1]);
  // Renovar el formulario (cambia control_medicamento_id)
  const solRen2 = idCob(await enviar(FRen1.af, [{
    nombre_generico: "Sitagliptina Inventada", presentacion: "100 mg x 56 comp.", dosis_diaria: "1 comp./día", cambio_dosis: false, posologia: "1 al día",
    dosis_cantidad: 1, dosis_unidad: "comprimidos", envase_cantidad: 56, envase_unidad: "comprimidos", concentracion_valor: 100, concentracion_unidad: "mg",
  }]));
  await autorizar(solRen2);
  res = await control(FRen1.af, [{ droga_id: drRen, descripcion: "Sitagliptina Inventada 100 mg", cantidad: 1, envase_cantidad: 56, envase_unidad: "comprimidos" }]);
  ok(res[0]?.cobertura?.estado === "pedido_anticipado" && res[0]?.cobertura?.anterior?.pedido_id === idRen1 && res[0]?.cobertura?.anterior?.dias_restantes === 36,
    "tras renovar formulario, cruza entregas previas por droga_id aunque la receta vieja dijera marca comercial");
  await sinSesion();
}

// =====================================================================
// Capacitaciones de Botmaker (16/12): tercer apartado, con preguntas
// =====================================================================
await hasta("capacitaciones_botmaker");
await sinSesion();
{
  const fichaB = (extra = {}) => fichaM({ titulo: "Botmaker (inventada)", serie: "botmaker", preguntas: unaPregunta, ...extra });

  r = await usuario(U.cadm, GUARDAR_M, [null, fichaB()]);
  ok(!r.error && r.rows[0].id > 0, "admin crea una capacitación de Botmaker con preguntas" + (r.error ? ": " + r.error : ""));
  const BM = r.rows[0]?.id;
  r = await db.query("select serie, (select count(*)::int from public.capacitacion_preguntas p where p.capacitacion_id = c.id) n from public.capacitaciones c where id = $1", [BM]);
  ok(r.rows[0]?.serie === "botmaker" && r.rows[0]?.n === 1, "queda en la serie 'botmaker' con su pregunta");

  r = await usuario(U.cadm, GUARDAR_M, [null, fichaB({ titulo: "Botmaker borrador", publicada: false })]);
  const BM_B = r.rows[0]?.id;
  r = await usuario(U.cana, "select id from public.capacitaciones where serie = 'botmaker'");
  ok(BM && r.rows.some((x) => x.id === BM) && !r.rows.some((x) => x.id === BM_B), "un empleado ve la de Botmaker publicada y no el borrador");
  r = await usuario(U.cinac, "select id from public.capacitaciones where serie = 'botmaker'");
  ok(!r.error && r.rows.length === 0, "un inactivo no ve capacitaciones de Botmaker");
  r = await como("anon", null, "select id from public.capacitaciones where serie = 'botmaker'");
  ok(!!r.error || r.rows.length === 0, "sin sesión no se ven capacitaciones de Botmaker");
  r = await usuario(U.cana, "select pregunta_id from public.capacitacion_correctas");
  ok(!!r.error || r.rows.length === 0, "un empleado no lee las respuestas correctas de Botmaker");
  r = await usuario(U.cana, GUARDAR_M, [null, fichaB()]);
  ok(err(r, "solo_admin"), "un empleado no puede crear una de Botmaker");

  r = await db.query("select p.id as pregunta, c.opcion_id as correcta from public.capacitacion_preguntas p join public.capacitacion_correctas c on c.pregunta_id = p.id where p.capacitacion_id = $1", [BM]);
  const respuesta = JSON.stringify({ [r.rows[0]?.pregunta]: r.rows[0]?.correcta });
  r = await usuario(U.cana, "select public.responder_capacitacion($1::bigint, $2::jsonb) as r", [BM, respuesta]);
  ok(!r.error, "un empleado responde el cuestionario de Botmaker" + (r.error ? ": " + r.error : ""));
  r = await db.query("select correctas, total from public.capacitacion_intentos where capacitacion_id = $1 and perfil_id = $2", [BM, U.cana]);
  ok(r.rows[0]?.correctas === 1 && r.rows[0]?.total === 1, "el resultado queda registrado a su nombre");

  r = await usuario(U.cadm, GUARDAR_M, [null, fichaB({ serie: "otra" })]);
  ok(!!r.error, "una serie que no existe se sigue rechazando");
  r = await usuario(U.cadm, GUARDAR_M, [null, fichaM({ preguntas: unaPregunta })]);
  ok(err(r, "multisoft_sin_preguntas"), "Multisoft sigue sin aceptar preguntas");
  r = await usuario(U.cbeto, "select descripcion from public.herramientas where slug = 'capacitaciones'");
  ok(/Botmaker/.test(r.rows[0]?.descripcion ?? ""), "la tarjeta Capacitaciones nombra a Botmaker (también la encuentra el buscador)");
  await sinSesion();
}

// -- Asistente de Botmaker (16/12): tercer asistente de "General"
await hasta("asistente_botmaker");
await sinSesion();
r = await usuario(U.cbeto, "select slug, tipo, destino from public.herramientas where area_id is null order by orden, nombre");
ok(r.rows.slice(0, 3).map((x) => x.slug).join() === "dudas-infomedical,asistente-multisoft,asistente-botmaker",
  "los tres asistentes son los primeros de General (" + r.rows.map((x) => x.slug).join() + ")");
ok(/^https:\/\/notebook\.google\.com\/notebook\/[0-9a-f-]{36}$/.test(r.rows[2]?.destino ?? "") && r.rows[2]?.tipo === "enlace",
  "el asistente de Botmaker es un enlace al cuaderno, sin ?authuser");
r = await usuario(U.cinac, "select slug from public.herramientas where slug = 'asistente-botmaker'");
ok(r.rows.length === 0, "un inactivo no ve el asistente de Botmaker");
r = await usuario(U.cbeto, "update public.herramientas set destino = 'https://example.com' where slug = 'asistente-botmaker' returning slug");
ok(r.rows.length === 0, "un empleado no puede cambiarle el enlace");
r = await usuario(U.cbeto, BUSCAR_H, ["asistente de botmaker", 20]);
ok(nombresH(r) === "Asistente de Botmaker", "el buscador lo encuentra: " + nombresH(r));
await sinSesion();

// =====================================================================
// Coberturas especiales: ajustes del control de droga y de dosis (19/12).
// Concentración estructurada del formulario, pedido en curso por ítem,
// otra presentación sin los mg de las dos y topes antes de pasar a entero.
// La tabla de pares (control-droga-casos.json) se recorre arriba, ya con esta migración. Todo inventado.
// =====================================================================
await hasta("coberturas_control_droga_ajustes");
await sinSesion();
{
  const CTL = "select public.cob_controlar_medicacion($1::bigint, $2::jsonb) as r";
  const PEDIR = "select public.cob_crear_pedido($1::jsonb) as r";

  let dniAj = 76000000;
  const nuevoAf = async () => {
    dniAj++;
    return idCob(await usuario(U.kop, COB.afiliado, [null, JSON.stringify(afiliado({ dni: String(dniAj), cuil: null, apellido_nombre: `Ajuste Inventado ${dniAj}`, programas: [] }))]));
  };
  const archivo = async () => {
    const ruta = `${U.kop}/${UA()}.pdf`;
    await usuario(U.kop, "insert into storage.objects (bucket_id, name, metadata) values ('coberturas-formularios', $1, $2::jsonb)", [ruta, meta("application/pdf", 2000)]);
    return [{ ruta, nombre: "form ajuste.pdf", mime: "application/pdf" }];
  };
  const conForm = async (...meds) => {
    const af = await nuevoAf();
    const e = await usuario(U.kop, "select public.cob_enviar_formulario($1::bigint, $2::jsonb, $3::jsonb) as id", [af, JSON.stringify(meds), JSON.stringify(await archivo())]);
    const sol = idCob(e);
    const d = await usuario(U.fmed, "select public.cob_decidir_formulario($1::bigint, true, null) as r", [sol]);
    return { af, sol, error: e.error || d.error };
  };
  const medAj = (nombre_generico, presentacion, extra = {}) => ({ nombre_generico, presentacion, dosis_diaria: "1 por día", cambio_dosis: false, posologia: "1 por día", ...extra });
  const control = async (af, items) => (await usuario(U.kop, CTL, [af, JSON.stringify(items)])).rows[0]?.r;
  const pedir = (af, items) => usuario(U.kop, PEDIR, [{ afiliado_id: af, items }]);
  const guardadoCob = async (pedidoId) => (await q("select cobertura_estado e, cobertura_dias d, control_estado c from public.cob_pedido_items where pedido_id = $1 order by id", [pedidoId])).rows;

  // -- 1) Regla 4: la concentración puede estar solo en los campos estructurados
  const FConc = await conForm(medAj("Metformina", "comprimidos", { concentracion_valor: 850, concentracion_unidad: "mg" }));
  ok(!FConc.error, "armar un formulario con la concentración solo en los campos estructurados" + (FConc.error ? ": " + FConc.error : ""));
  let res = await control(FConc.af, [{ descripcion: "Metformina 850 mg" }, { descripcion: "Metformina 1000 mg" }, { descripcion: "Metformina 850" }, { descripcion: "Metformina" }]);
  ok(res?.map((x) => x.estado).join(",") === "autorizada,otra_presentacion,autorizada,autorizada",
    "con 850 mg solo en los campos del formulario: 850 mg autorizada, 1000 mg otra presentación (no un falso aviso)" + ` (${res?.map((x) => x.estado)})`);
  ok(res?.[0]?.autorizado?.presentacion === "comprimidos", "la presentación que vuelve a la pantalla sigue siendo la original");
  const FConcUI = await conForm(medAj("Insulina glargina", "lapicera", { concentracion_valor: 100, concentracion_unidad: "ui_ml" }));
  res = await control(FConcUI.af, [{ descripcion: "Insulina glargina 100 UI/ml" }, { descripcion: "Insulina glargina 300 UI/ml" }]);
  ok(res?.map((x) => x.estado).join(",") === "autorizada,otra_presentacion", "UI/ml estructurada: 100 UI/ml autorizada y 300 UI/ml otra presentación" + ` (${res?.map((x) => x.estado)})`);
  const FSinConc = await conForm(medAj("Metformina", "comprimidos"));
  res = await control(FSinConc.af, [{ descripcion: "Metformina 1000 mg" }]);
  ok(res?.[0]?.estado === "a_revisar", "sin ninguna concentración en el formulario, una escrita en el ítem va a revisar");

  // -- 2) Regla 5: pedido en curso por ítem, también sin autorizar
  const FCur = await conForm(medAj("Losartan", "50 mg x 30 comp."));
  const pCur = await pedir(FCur.af, [
    { descripcion: "Atenolol 50 mg", cantidad: 1 },
    { descripcion: "Losartan (Cozaar) 50 mg", cantidad: 1 },
  ]);
  const idCur = pCur.rows[0]?.r?.id;
  ok(!pCur.error && idCur > 0, "crear el pedido que después queda en curso" + (pCur.error ? ": " + pCur.error : ""));
  res = await control(FCur.af, [{ descripcion: "Atenolol 50 mg" }, { descripcion: "Losartan (Cozaar) 50 mg" }, { descripcion: "Losartan 50 mg" }, { descripcion: "Ibuprofeno 400 mg" }]);
  ok(res?.map((x) => x.estado).join(",") === "no_esta,a_revisar,autorizada,no_esta", "estados del control con pedido en curso" + ` (${res?.map((x) => x.estado)})`);
  ok(res?.[0]?.en_curso?.pedido_id === idCur && res?.[1]?.en_curso?.pedido_id === idCur && res?.[2]?.en_curso?.pedido_id === idCur && res?.[3]?.en_curso === null,
    "avisa el pedido en curso en no_esta, a_revisar y autorizada, y no en una droga sin pedido");
  ok(res?.[1]?.cobertura === null && res?.[2]?.cobertura?.en_curso?.pedido_id === idCur, "a_revisar sigue sin cobertura y cobertura.en_curso se mantiene en la autorizada");
  ok(res?.[0]?.en_curso?.numero > 0 && typeof res?.[0]?.en_curso?.fecha_recepcion === "string", "el aviso trae número y fecha del pedido");
  await q("update public.cob_pedidos set estado = 'anulado', motivo_anulacion = 'Anulado de prueba' where id = $1", [idCur]);
  res = await control(FCur.af, [{ descripcion: "Atenolol 50 mg" }, { descripcion: "Losartan 50 mg" }]);
  ok(res?.every((x) => x.en_curso === null), "un pedido anulado ya no está en curso");
  const afSinForm = await nuevoAf();
  const pSinForm = await pedir(afSinForm, [{ descripcion: "Ibuprofeno 400 mg", cantidad: 1 }]);
  res = await control(afSinForm, [{ descripcion: "Ibuprofeno 400 mg" }]);
  ok(res?.[0]?.estado === "sin_formulario" && res?.[0]?.en_curso?.pedido_id === pSinForm.rows[0]?.r?.id, "sin formulario también avisa el pedido en curso");
  const enOtraFecha = (await q(`select private.cob_control_items($1, $2::jsonb, (private.hoy_ar() + 400)) r`, [FCur.af, JSON.stringify([{ descripcion: "Losartan 50 mg" }])])).rows[0].r;
  ok(enOtraFecha?.[0]?.estado === "vencido", "con el formulario vencido el estado es vencido");
  const pVenc = await pedir(FCur.af, [{ descripcion: "Losartan 50 mg", cantidad: 1 }]);
  const enVenc = (await q(`select private.cob_control_items($1, $2::jsonb, (private.hoy_ar() + 400)) r`, [FCur.af, JSON.stringify([{ descripcion: "Losartan 50 mg" }])])).rows[0].r;
  ok(enVenc?.[0]?.estado === "vencido" && enVenc?.[0]?.en_curso?.pedido_id === pVenc.rows[0]?.r?.id, "un ítem vencido también avisa el pedido en curso");

  // -- 3) Regla 6: otra presentación sin los mg de las dos
  const FMg = await conForm(
    medAj("Losartan Cuenta", "50 mg x 30 comp.", { dosis_cantidad: 1, dosis_unidad: "comprimidos", envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 50, concentracion_unidad: "mg" }),
    medAj("Enalapril Cuenta", "10 mg", { dosis_cantidad: 1, dosis_unidad: "comprimidos", envase_cantidad: 30, envase_unidad: "comprimidos" }),
    medAj("Warfarina Cuenta", "5 mg", { dosis_cantidad: 5, dosis_unidad: "mg", envase_cantidad: 30, envase_unidad: "comprimidos" }),
  );
  ok(!FMg.error, "armar el formulario con tres medicamentos con dosis" + (FMg.error ? ": " + FMg.error : ""));
  const itemMg = (descripcion, conc) => ({ descripcion, cantidad: 1, envase_cantidad: 30, envase_unidad: "comprimidos", ...(conc ? { concentracion_valor: conc, concentracion_unidad: "mg" } : {}) });
  res = await control(FMg.af, [
    itemMg("Losartan Cuenta 100 mg"),
    itemMg("Losartan Cuenta 100 mg", 100),
    itemMg("Enalapril Cuenta 20 mg", 20),
    itemMg("Warfarina Cuenta 10 mg", 10),
    itemMg("Warfarina Cuenta 10 mg"),
  ]);
  ok(res?.map((x) => x.estado).join(",") === "otra_presentacion,otra_presentacion,otra_presentacion,otra_presentacion,otra_presentacion", "las cinco son otra presentación" + ` (${res?.map((x) => x.estado)})`);
  ok(res?.[0]?.cobertura?.estado === "sin_datos_dosis" && res?.[0]?.cobertura?.dias === null && res?.[0]?.cobertura?.exceso_receta === false && res?.[0]?.cobertura?.anterior === null,
    "otra presentación sin los mg del ítem: sin_datos_dosis, sin días ni exceso" + ` (${JSON.stringify(res?.[0]?.cobertura)})`);
  ok(res?.[1]?.cobertura?.estado === "exceso_receta" && res?.[1]?.cobertura?.dias === 60, "con los mg de las dos, sí calcula (100 mg con 50 mg autorizado: 60 días)");
  ok(res?.[2]?.cobertura?.estado === "sin_datos_dosis" && res?.[2]?.cobertura?.dias === null, "sin los mg del formulario tampoco calcula");
  ok(res?.[3]?.cobertura?.dias === 60 && res?.[3]?.cobertura?.estado === "exceso_receta", "dosis en mg y concentración del ítem: calcula sin la del formulario (30 × 10 mg a 5 mg por día)");
  ok(res?.[4]?.cobertura?.estado === "unidades_incompatibles" && res?.[4]?.cobertura?.dias === null, "dosis en mg sin concentración del ítem sigue siendo unidades incompatibles");
  const pMg = await pedir(FMg.af, [{ descripcion: "Enalapril Cuenta 20 mg", cantidad: 1, envase_cantidad: 30, envase_unidad: "comprimidos", concentracion_valor: 20, concentracion_unidad: "mg" }]);
  const gMg = pMg.rows[0]?.r?.id ? await guardadoCob(pMg.rows[0].r.id) : [];
  ok(!pMg.error && gMg[0]?.e === "sin_datos_dosis" && gMg[0]?.d === null && gMg[0]?.c === "otra_presentacion", "el pedido se crea igual y guarda sin_datos_dosis sin días" + (pMg.error ? ": " + pMg.error : ""));

  // -- 4) Regla 8: topar en numeric antes de pasar a entero
  const FDes = await conForm(
    medAj("Desborde Uno", "10 mg", { dosis_cantidad: 0.001, dosis_unidad: "comprimidos", envase_cantidad: 100000, envase_unidad: "comprimidos", concentracion_valor: 10, concentracion_unidad: "mg" }),
    medAj("Desborde Dos", "100000 mg", { dosis_cantidad: 0.001, dosis_unidad: "mg", envase_cantidad: 100000, envase_unidad: "comprimidos", concentracion_valor: 100000, concentracion_unidad: "mg" }),
  );
  ok(!FDes.error, "armar el formulario de los desbordes" + (FDes.error ? ": " + FDes.error : ""));
  const itemDes = [
    { descripcion: "Desborde Uno 10 mg", cantidad: 10000, envase_cantidad: 100000, envase_unidad: "comprimidos", concentracion_valor: 10, concentracion_unidad: "mg" },
    { descripcion: "Desborde Dos 100000 mg", cantidad: 10000, envase_cantidad: 100000, envase_unidad: "comprimidos", concentracion_valor: 100000, concentracion_unidad: "mg" },
  ];
  r = await usuario(U.kop, CTL, [FDes.af, JSON.stringify(itemDes)]);
  res = r.rows[0]?.r;
  ok(!r.error && res?.[0]?.cobertura?.dias === 3650 && res?.[1]?.cobertura?.dias === 3650 && res?.[0]?.cobertura?.exceso_receta === true,
    "cantidad 10000, envase 100000, dosis 0,001: da 3650 días y no un error" + (r.error ? ": " + r.error : ""));
  const pDes = await pedir(FDes.af, itemDes);
  const gDes = pDes.rows[0]?.r?.id ? await guardadoCob(pDes.rows[0].r.id) : [];
  ok(!pDes.error && gDes.length === 2 && gDes.every((g) => g.d === 3650 && g.e === "exceso_receta"), "el pedido con esos números se crea y guarda 3650 días" + (pDes.error ? ": " + pDes.error : ""));

  // -- 5) Pedido en curso de un ítem a_revisar: por lo escrito, no por el medicamento del formulario
  const FCur2 = await conForm(medAj("Losartan", "50 mg x 30 comp."));
  const pCur2 = await pedir(FCur2.af, [{ descripcion: "Losartan 50 mg", cantidad: 1 }]);
  const idCur2 = pCur2.rows[0]?.r?.id;
  res = await control(FCur2.af, [{ descripcion: "Losartan hidroclorotiazida 50/12.5" }, { descripcion: "Losartan 50 mg XR" }, { descripcion: "Losartan 50 mg" }]);
  ok(res?.map((x) => x.estado).join(",") === "a_revisar,a_revisar,autorizada", "estados con un Losartan en curso" + ` (${res?.map((x) => x.estado)})`);
  ok(res?.[0]?.en_curso === null && res?.[1]?.en_curso?.pedido_id === idCur2 && res?.[2]?.en_curso?.pedido_id === idCur2,
    "a_revisar busca por lo escrito: la combinación con hidroclorotiazida no avisa y Losartan 50 mg XR sí" + ` (${JSON.stringify(res?.map((x) => x.en_curso))})`);

  // -- 6) cob_crear_pedido con varios ítems cuando el primero no tiene medicamento
  const guardadosAj = async (pedidoId) => (await q("select control_estado e, control_solicitud_id s, control_medicamento_id m, control_en_pendiente p from public.cob_pedido_items where pedido_id = $1 order by id", [pedidoId])).rows;
  const varios = [{ descripcion: "Ibuprofeno 400 mg", cantidad: 1 }, { descripcion: "Losartan 50 mg", cantidad: 2 }, { descripcion: "Atenolol 50 mg", cantidad: 1 }];
  const afSin3 = await nuevoAf();
  const pSin3 = await pedir(afSin3, varios);
  const gSin3 = pSin3.rows[0]?.r?.id ? await guardadosAj(pSin3.rows[0].r.id) : [];
  ok(!pSin3.error && gSin3.length === 3 && gSin3.every((g) => g.e === "sin_formulario" && g.s === null && g.m === null && g.p === false) && pSin3.rows[0].r.items_sin_autorizar === 3,
    "pedido de varios ítems sin formulario: se crea y guarda sin_formulario en los tres" + (pSin3.error ? ": " + pSin3.error : ` (${gSin3.map((g) => g.e)})`));
  const afAnt3 = await nuevoAf();
  await q("insert into public.cob_formularios_cronicidad (afiliado_id, fecha) values ($1, private.hoy_ar() - 30)", [afAnt3]);
  const pAnt3 = await pedir(afAnt3, varios);
  const gAnt3 = pAnt3.rows[0]?.r?.id ? await guardadosAj(pAnt3.rows[0].r.id) : [];
  ok(!pAnt3.error && gAnt3.length === 3 && gAnt3.every((g) => g.e === "formulario_anterior" && g.s === null && g.m === null) && pAnt3.rows[0].r.items_sin_autorizar === 3,
    "pedido de varios ítems con formulario anterior: se crea y guarda formulario_anterior en los tres" + (pAnt3.error ? ": " + pAnt3.error : ` (${gAnt3.map((g) => g.e)})`));
  const FMixto = await conForm(medAj("Losartan", "50 mg x 30 comp."));
  const vistoMixto = await control(FMixto.af, varios);
  const pMixto = await pedir(FMixto.af, varios);
  const gMixto = pMixto.rows[0]?.r?.id ? await guardadosAj(pMixto.rows[0].r.id) : [];
  ok(!pMixto.error && vistoMixto.map((x) => x.estado).join(",") === "no_esta,autorizada,no_esta" && gMixto.map((g) => g.e).join(",") === "no_esta,autorizada,no_esta" && gMixto[1].m === vistoMixto[1].medicamento_id && gMixto[1].m !== null && gMixto[0].m === null,
    "con formulario, el primero sin medicamento y el segundo con: se guarda cada uno con lo suyo" + (pMixto.error ? ": " + pMixto.error : ` (${gMixto.map((g) => g.e)})`));
  await sinSesion();
}

// =====================================================================
// Tareas: un usuario con permiso asigna a las personas de su lista (17/12,
// migración `tareas_asignadores`). Quien asigna ve, sigue y chatea solo las
// que creó; plazo, empresa, estado y vencidas siguen siendo de administradores.
// Todo inventado. Los ids y nombres no chocan con los de otras secciones.
// =====================================================================
await hasta("tareas_asignadores");
await sinSesion();
{
  const A = {
    adm: "00000000-0000-0000-0000-0000000a5001",
    jefe: "00000000-0000-0000-0000-0000000a5002",
    ana: "00000000-0000-0000-0000-0000000a5003",
    beto: "00000000-0000-0000-0000-0000000a5004",
    tina: "00000000-0000-0000-0000-0000000a5005",
    otro: "00000000-0000-0000-0000-0000000a5006",
    exadm: "00000000-0000-0000-0000-0000000a5007",
    libre: "00000000-0000-0000-0000-0000000a5008",
  };
  const NOEXISTE = "00000000-0000-0000-0000-0000000a59ff";
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${A.adm}','asig.adm@portal.interno','{"nombre":"Alma Admin Asig"}'),
      ('${A.jefe}','asig.jefe@portal.interno','{"nombre":"Jorge Jefe Asig"}'),
      ('${A.ana}','asig.ana@portal.interno','{"nombre":"Ana Asig"}'),
      ('${A.beto}','asig.beto@portal.interno','{"nombre":"Beto Asig"}'),
      ('${A.tina}','asig.tina@portal.interno','{"nombre":"Tina Asig"}'),
      ('${A.otro}','asig.otro@portal.interno','{"nombre":"Oscar Otro Asig"}'),
      ('${A.exadm}','asig.exadm@portal.interno','{"nombre":"Exequiel Ex Admin Asig"}'),
      ('${A.libre}','asig.libre@portal.interno','{"nombre":"Lola Libre Asig"}');
    update public.perfiles set activo = true where id in ('${A.adm}','${A.jefe}','${A.ana}','${A.beto}','${A.otro}','${A.exadm}','${A.libre}');
    update public.perfiles set rol = 'admin' where id in ('${A.adm}','${A.exadm}');
  `);
  // Tina queda inactiva desde el principio: una persona inactiva puede estar en la lista.

  const GUARDAR = "select public.guardar_asignables($1::uuid, $2::boolean, $3::uuid[])";
  const PERSONAS = "select id, nombre, usuario, activo, asignable from public.personas_asignables() order by nombre";
  const SUS_TAREA = "select * from public.suscripciones_de_tarea($1::bigint)";
  const ENVIAR = "select public.enviar_mensaje_tarea($1::bigint, $2::text) as id";
  const HABILITAR = "select public.habilitar_tarea_vencida($1::bigint, $2::text, $3::timestamp)";
  const EMPRESA = "select public.cambiar_empresa_tarea($1::bigint, $2::text)";
  const denegado = (res) => /permission denied/.test(res.error ?? "");
  const mismos = (a, b) => [...a].sort().join() === [...b].sort().join();
  // Cambios hechos "por fuera" (como el panel de Supabase): sin sesión, para que no cuenten como los de alguien.
  const ejec = async (sql) => {
    await sinSesion();
    return db.exec(sql).then(() => ({})).catch((e) => ({ error: e.message }));
  };
  const lista = async (asignador) => (await q("select persona_id from public.tarea_asignables where asignador_id = $1", [asignador])).rows.map((x) => x.persona_id);
  const eventosPermiso = async (perfil) => (await q("select valor from public.permiso_eventos where permiso = 'asigna_tareas' and perfil_id = $1 order by id", [perfil])).rows.map((x) => x.valor);
  const ids = (res) => res.rows.map((x) => Number(x.id)).sort((x, y) => x - y);
  const verTareas = async (uid) => ids(await usuario(uid, "select id from public.tareas"));
  const contar = async (tabla) => Number((await q(`select count(*)::int n from public.${tabla}`)).rows[0]?.n);
  const crear = (uid, titulo, personas) => usuario(uid, CREAR, [titulo, null, personas, FUTURO]);
  const unaFila = async (id) => (await q("select * from public.tareas where id = $1", [id])).rows[0];
  const tocar = async () => (await q("select topic, payload from realtime.messages order by id")).rows;
  const topicos = (filas) => filas.map((x) => x.topic).sort().join();
  const canales = (...c) => [...c].sort().join();
  const masa = (n) => Array.from({ length: n }, (_, i) => "00000000-0000-0000-0000-" + (11534336 + i + 1).toString(16).padStart(12, "0"));

  // -- 1) Estructura y permisos de la base
  let r = await q("select data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name = 'perfiles' and column_name = 'asigna_tareas'");
  ok(r.rows[0]?.data_type === "boolean" && r.rows[0]?.is_nullable === "NO" && r.rows[0]?.column_default === "false", "asignar tareas: perfiles.asigna_tareas es boolean, no nulo y apagado por defecto");
  r = await q("select relrowsecurity from pg_class where relname = 'tarea_asignables' and relnamespace = 'public'::regnamespace");
  ok(r.rows[0]?.relrowsecurity === true, "asignar tareas: tarea_asignables tiene RLS activo");
  r = await q(`select has_table_privilege('anon', 'public.tarea_asignables', 'select') a,
    has_table_privilege('authenticated', 'public.tarea_asignables', 'select') s,
    has_table_privilege('authenticated', 'public.tarea_asignables', 'insert') i,
    has_table_privilege('authenticated', 'public.tarea_asignables', 'update') u,
    has_table_privilege('authenticated', 'public.tarea_asignables', 'delete') d`);
  ok(r.rows[0]?.a === false && r.rows[0]?.s === true && r.rows[0]?.i === false && r.rows[0]?.u === false && r.rows[0]?.d === false, "asignar tareas: tarea_asignables solo se lee (nadie escribe con grants, anon nada)");
  const FUNCIONES = [
    "public.guardar_asignables(uuid, boolean, uuid[])",
    "public.personas_asignables()",
    "public.suscripciones_de_tarea(bigint)",
    "private.asigna_tareas()",
    "private.es_tarea_que_asigne(bigint)",
  ];
  for (const f of FUNCIONES) {
    r = await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') u`);
    ok(r.rows[0]?.a === false && r.rows[0]?.u === true, `asignar tareas: ${f} no la ejecuta anon y sí authenticated`);
  }
  r = await q(`select has_function_privilege('anon', 'private.registrar_cambio_asigna_tareas()', 'execute') a,
    has_function_privilege('authenticated', 'private.registrar_cambio_asigna_tareas()', 'execute') u`);
  ok(r.rows[0]?.a === false && r.rows[0]?.u === false, "asignar tareas: la función del disparador no la ejecuta nadie");
  r = await q(`select count(*)::int n from pg_proc where oid in (
      'public.guardar_asignables(uuid, boolean, uuid[])'::regprocedure, 'public.personas_asignables()'::regprocedure,
      'public.suscripciones_de_tarea(bigint)'::regprocedure, 'private.asigna_tareas()'::regprocedure,
      'private.es_tarea_que_asigne(bigint)'::regprocedure, 'private.registrar_cambio_asigna_tareas()'::regprocedure)
    and array_to_string(proconfig, ',') like '%search_path=""%' and obj_description(oid, 'pg_proc') is not null`);
  ok(r.rows[0]?.n === 6, "asignar tareas: las seis funciones nuevas fijan search_path vacío y tienen comentario");
  r = await q("select has_function_privilege('anon', 'public.crear_tareas(text, text, uuid[], timestamp, text)', 'execute') a, to_regclass('public.tarea_asignables') is not null e");
  ok(r.rows[0]?.a === false && r.rows[0]?.e === true, "asignar tareas: crear_tareas sigue sin poder ejecutarla anon (y la tabla nueva existe)");
  r = await q("select data_type from information_schema.columns where table_schema = 'public' and table_name = 'tareas' and column_name = 'visto_por_asignador_en'");
  ok(r.rows[0]?.data_type === "timestamp with time zone", "asignar tareas: tareas.visto_por_asignador_en es timestamptz");

  // -- 2) guardar_asignables
  r = await usuario(A.jefe, GUARDAR, [A.otro, true, [A.ana]]);
  ok(err(r, "no_autorizado"), "guardar_asignables: un usuario común recibe no_autorizado");
  r = await como("anon", null, GUARDAR, [A.jefe, true, [A.ana]]);
  ok(denegado(r), "guardar_asignables: sin sesión se rechaza por permisos");
  r = await usuario(A.adm, GUARDAR, [A.adm, true, [A.ana]]);
  ok(err(r, "no_podes_cambiar_tus_permisos"), "guardar_asignables: un admin no se da el permiso a sí mismo");
  r = await usuario(A.adm, GUARDAR, [A.adm, false, null]);
  ok(err(r, "no_podes_cambiar_tus_permisos"), "guardar_asignables: tampoco se lo saca a sí mismo");
  r = await usuario(A.adm, "update public.perfiles set asigna_tareas = true where id = $1 returning id", [A.adm]);
  ok(err(r, "no_podes_cambiar_tus_permisos") && (await q("select 1 from public.perfiles where id = $1 and not asigna_tareas", [A.adm])).rows.length === 1, "permiso: un admin no se lo da a sí mismo ni con un update directo");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, []]);
  ok(err(r, "asignables_vacios"), "guardar_asignables: con el permiso prendido, la lista vacía se rechaza");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, null]);
  ok(err(r, "asignables_vacios"), "guardar_asignables: la lista nula también");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, A.ana]]);
  ok(err(r, "asignables_invalidos"), "guardar_asignables: una persona repetida se rechaza");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, null]]);
  ok(err(r, "asignables_invalidos"), "guardar_asignables: una persona nula en la lista se rechaza");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, NOEXISTE]]);
  ok(err(r, "asignables_invalidos"), "guardar_asignables: una persona que no existe se rechaza");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, A.jefe]]);
  ok(err(r, "asignables_invalidos"), "guardar_asignables: el propio asignador en su lista se rechaza");
  r = await usuario(A.adm, GUARDAR, [NOEXISTE, true, [A.ana]]);
  ok(err(r, "asignables_invalidos"), "guardar_asignables: un perfil destino que no existe se rechaza");
  ok((await lista(A.jefe)).length === 0 && (await eventosPermiso(A.jefe)).length === 0 && (await q("select 1 from public.perfiles where id = $1 and not asigna_tareas", [A.jefe])).rows.length === 1, "guardar_asignables: los rechazos no dejaron lista, permiso ni eventos");

  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, A.tina]]);
  ok(!r.error && mismos(await lista(A.jefe), [A.ana, A.tina]), "guardar_asignables: un admin guarda la lista, con una persona inactiva incluida" + (r.error ? ": " + r.error : ""));
  r = await q("select asigna_tareas from public.perfiles where id = $1", [A.jefe]);
  ok(r.rows[0]?.asigna_tareas === true, "guardar_asignables: prende el permiso en el perfil");
  ok(mismos(await eventosPermiso(A.jefe), [true]), "guardar_asignables: el alta queda en permiso_eventos");
  r = await q("select agregado_por, agregado_en from public.tarea_asignables where asignador_id = $1 and persona_id = $2", [A.jefe, A.tina]);
  const tinaAntes = r.rows[0];
  ok(tinaAntes?.agregado_por === A.adm && tinaAntes?.agregado_en !== null, "guardar_asignables: guarda quién agregó a cada persona");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.tina, A.beto]]);
  ok(!r.error && mismos(await lista(A.jefe), [A.tina, A.beto]), "guardar_asignables: reemplaza la lista entera (sale Ana, entra Beto)" + (r.error ? ": " + r.error : ""));
  r = await q("select agregado_en from public.tarea_asignables where asignador_id = $1 and persona_id = $2", [A.jefe, A.tina]);
  ok(!!tinaAntes && String(r.rows[0]?.agregado_en) === String(tinaAntes.agregado_en), "guardar_asignables: quien sigue en la lista conserva su fecha de alta");
  ok(mismos(await eventosPermiso(A.jefe), [true]), "guardar_asignables: guardar con el permiso ya prendido no anota otro evento");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, NOEXISTE]]);
  ok(err(r, "asignables_invalidos") && mismos(await lista(A.jefe), [A.tina, A.beto]), "guardar_asignables: si falla, queda la lista anterior");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, A.tina]]);
  ok(!r.error && mismos(await lista(A.jefe), [A.ana, A.tina]), "guardar_asignables: se vuelve a la lista de Ana y Tina");

  await db.exec(`insert into auth.users (id, email) select ('00000000-0000-0000-0000-' || lpad(to_hex(11534336 + i), 12, '0'))::uuid, 'asig.masa' || i || '@portal.interno' from generate_series(1, 201) i`);
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, masa(200)]);
  ok(!r.error && (await lista(A.jefe)).length === 200, "guardar_asignables: acepta 200 personas (el tope)" + (r.error ? ": " + r.error : ""));
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, masa(201)]);
  ok(err(r, "asignables_invalidos") && (await lista(A.jefe)).length === 200, "guardar_asignables: 201 personas se rechazan y queda la lista de 200");
  r = await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, A.tina]]);
  ok(!r.error && mismos(await lista(A.jefe), [A.ana, A.tina]), "guardar_asignables: se vuelve a la lista de Ana y Tina (otra vez)");

  r = await usuario(A.adm, GUARDAR, [A.otro, true, [A.ana, A.beto]]);
  ok(!r.error && mismos(await lista(A.otro), [A.ana, A.beto]), "guardar_asignables: Oscar queda con Ana y Beto" + (r.error ? ": " + r.error : ""));

  // -- 3) Quién lee las listas
  r = await usuario(A.jefe, "select persona_id from public.tarea_asignables");
  ok(!r.error && mismos(r.rows.map((x) => x.persona_id), [A.ana, A.tina]), "tarea_asignables: Jorge lee solo su lista");
  r = await usuario(A.otro, "select persona_id from public.tarea_asignables");
  ok(!r.error && mismos(r.rows.map((x) => x.persona_id), [A.ana, A.beto]), "tarea_asignables: Oscar lee solo la suya");
  r = await usuario(A.ana, "select persona_id from public.tarea_asignables");
  ok(!r.error && r.rows.length === 0 && (await lista(A.jefe)).length === 2, "tarea_asignables: la persona asignada no ve ninguna lista");
  r = await usuario(A.adm, "select asignador_id from public.tarea_asignables");
  ok(!r.error && r.rows.length === 4, "tarea_asignables: un admin lee todas las listas");
  r = await como("anon", null, "select asignador_id from public.tarea_asignables");
  ok(denegado(r), "tarea_asignables: sin sesión no se lee");

  // -- 4) crear_tareas
  const antes = await contar("tareas");
  r = await crear(A.ana, "Tarea trucha de Ana", [A.beto]);
  ok(err(r, "no_autorizado"), "crear_tareas: sin el permiso, no_autorizado");
  r = await crear(A.jefe, "Tarea de Jorge para Ana", [A.ana]);
  const T_JA = Number(r.rows[0]?.id);
  ok(!r.error && r.rows.length === 1 && T_JA > 0, "crear_tareas: con el permiso, Jorge le asigna a Ana" + (r.error ? ": " + r.error : ""));
  let t = await unaFila(T_JA);
  ok(t?.creado_por === A.jefe && t?.asignado_id === A.ana && t?.creado_por_nombre === "Jorge Jefe Asig" && t?.estado === "pendiente", "crear_tareas: la tarea queda a nombre de Ana, creada por Jorge");
  r = await q("select autor_id, tipo from public.tarea_eventos where tarea_id = $1", [T_JA]);
  ok(r.rows.length === 1 && r.rows[0].tipo === "creada" && r.rows[0].autor_id === A.jefe, "crear_tareas: el evento 'creada' lleva a Jorge de autor");
  const despuesOk = await contar("tareas");
  r = await crear(A.jefe, "Tarea de Jorge para Beto", [A.beto]);
  ok(despuesOk === antes + 1 && err(r, "asignado_no_permitido") && (await contar("tareas")) === despuesOk, "crear_tareas: a Beto (fuera de su lista), asignado_no_permitido y ninguna fila nueva");
  r = await crear(A.jefe, "Tarea mezclada", [A.ana, A.beto]);
  ok(despuesOk === antes + 1 && err(r, "asignado_no_permitido") && (await contar("tareas")) === despuesOk, "crear_tareas: a Ana y Beto juntos, asignado_no_permitido y no se crea ni la de Ana");
  r = await crear(A.jefe, "Tarea para mí", [A.jefe]);
  ok(despuesOk === antes + 1 && err(r, "asignado_no_permitido") && (await contar("tareas")) === despuesOk, "crear_tareas: a sí mismo, asignado_no_permitido y ninguna fila nueva");
  r = await crear(A.jefe, "Tarea para Tina", [A.tina]);
  ok(despuesOk === antes + 1 && err(r, "asignados_invalidos") && (await contar("tareas")) === despuesOk, "crear_tareas: a Tina (inactiva, aunque esté en la lista), asignados_invalidos");
  r = await crear(A.jefe, "x", [A.beto]);
  ok(despuesOk === antes + 1 && err(r, "titulo_invalido"), "crear_tareas: el título inválido se avisa antes que la lista (conserva el orden)");
  r = await usuario(A.jefe, CREAR, ["Tarea vieja", null, [A.beto], "2000-01-01 10:00"]);
  ok(despuesOk === antes + 1 && err(r, "plazo_pasado"), "crear_tareas: el plazo pasado se avisa antes que la lista");
  r = await crear(A.jefe, "Tarea sin nadie", []);
  ok(despuesOk === antes + 1 && err(r, "asignados_invalidos"), "crear_tareas: la lista vacía sigue dando asignados_invalidos");
  r = await usuario(A.adm, CREAR, ["Tarea del admin", null, [A.ana, A.beto, A.libre], FUTURO]);
  ok(!r.error && r.rows.length === 3, "crear_tareas: un admin sigue asignando a cualquiera, esté o no en una lista" + (r.error ? ": " + r.error : ""));
  r = await crear(A.adm, "Tarea del admin para Ana", [A.ana]);
  const T_AA = Number(r.rows[0]?.id);
  r = await crear(A.otro, "Tarea de Oscar para Ana", [A.ana]);
  const T_OA = Number(r.rows[0]?.id);
  r = await crear(A.otro, "Tarea de Oscar para Beto", [A.beto]);
  const T_OB = Number(r.rows[0]?.id);
  r = await crear(A.jefe, "Segunda de Jorge para Ana", [A.ana]);
  const T_JA2 = Number(r.rows[0]?.id);
  r = await crear(A.jefe, "Tercera de Jorge para Ana", [A.ana]);
  const T_JA3 = Number(r.rows[0]?.id);
  r = await crear(A.exadm, "Tarea del futuro ex admin", [A.ana]);
  const T_EX = Number(r.rows[0]?.id);
  ok(T_AA > 0 && T_OA > 0 && T_OB > 0 && T_JA2 > 0 && T_JA3 > 0 && T_EX > 0, "(tareas de prueba creadas)");
  r = await q("select count(*)::int n from pg_proc where proname = 'crear_tareas'");
  ok(r.rows[0]?.n === 1, "crear_tareas: sigue habiendo una sola, con la misma firma");

  // -- 5) Nadie escribe directo
  r = await usuario(A.jefe, "insert into public.tarea_asignables (asignador_id, persona_id) values ($1, $2)", [A.jefe, A.beto]);
  ok(denegado(r), "tarea_asignables: Jorge no se agrega personas con un insert");
  r = await usuario(A.adm, "insert into public.tarea_asignables (asignador_id, persona_id) values ($1, $2)", [A.jefe, A.beto]);
  ok(denegado(r), "tarea_asignables: ni un admin escribe directo, solo por la función");
  r = await usuario(A.adm, "update public.tarea_asignables set persona_id = persona_id where asignador_id = $1", [A.jefe]);
  ok(denegado(r), "tarea_asignables: ni un admin hace update directo");
  r = await usuario(A.adm, "delete from public.tarea_asignables where asignador_id = $1", [A.jefe]);
  ok(denegado(r), "tarea_asignables: ni un admin borra directo");
  r = await usuario(A.jefe, "update public.tareas set visto_por_asignador_en = now() where id = $1", [T_JA]);
  ok(denegado(r), "tareas: Jorge no escribe visto_por_asignador_en directo");
  r = await usuario(A.adm, "update public.tareas set visto_por_asignador_en = now() where id = $1", [T_JA]);
  ok(denegado(r), "tareas: ni un admin escribe visto_por_asignador_en directo");

  // -- 6) Lectura: quién ve qué
  ok(mismos(await verTareas(A.jefe), [T_JA, T_JA2, T_JA3]), "lectura: Jorge ve solo las tareas que creó (ni las del admin ni las de Oscar para Ana)");
  r = await usuario(A.jefe, "select distinct tarea_id as id from public.tarea_eventos");
  ok(mismos(ids(r), [T_JA, T_JA2, T_JA3]), "lectura: Jorge ve el historial de sus tareas y de ninguna otra");
  ok(mismos(await verTareas(A.otro), [T_OA, T_OB]), "lectura: Oscar ve solo las suyas, también la de Ana que creó él");
  const deAna = await verTareas(A.ana);
  ok(mismos(deAna, ids(await q("select id from public.tareas where asignado_id = $1", [A.ana]))) && [T_JA, T_AA, T_OA].every((x) => deAna.includes(x)), "lectura: Ana sigue viendo todas las suyas, quien las haya creado");
  const deBeto = await verTareas(A.beto);
  ok(mismos(deBeto, ids(await q("select id from public.tareas where asignado_id = $1", [A.beto]))) && !deBeto.includes(T_JA) && deBeto.includes(T_OB), "lectura: Beto ve solo las suyas, no las que Jorge hizo para Ana");

  // -- 7) Quien asignó no cambia la tarea
  const congelada = async (id) => (await q("select estado, vence_en, empresa, motivo_anulacion, completada_en from public.tareas where id = $1", [id])).rows[0];
  const tareaAntes = await congelada(T_JA);
  const eventosAntes = await contar("tarea_eventos");
  const jefeVe = (await verTareas(A.jefe)).includes(T_JA);
  r = await usuario(A.jefe, ESTADO, [T_JA, "anulada", "No va más"]);
  ok(jefeVe && err(r, "tarea_no_encontrada"), "quien asignó no puede anular la tarea");
  r = await usuario(A.jefe, ESTADO, [T_JA, "completada", null]);
  ok(jefeVe && err(r, "tarea_no_encontrada"), "quien asignó no puede completar la tarea");
  r = await usuario(A.jefe, ESTADO, [T_JA, "bloqueada", "Espero algo"]);
  ok(jefeVe && err(r, "tarea_no_encontrada"), "quien asignó no puede bloquear la tarea");
  r = await usuario(A.jefe, PLAZO, [T_JA, "2099-12-01 10:00"]);
  ok(jefeVe && err(r, "tarea_no_encontrada"), "quien asignó no puede cambiar el plazo");
  r = await usuario(A.jefe, EMPRESA, [T_JA, "pensando"]);
  ok(jefeVe && err(r, "tarea_no_encontrada"), "quien asignó no puede cambiar la empresa");
  r = await usuario(A.jefe, HABILITAR, [T_JA, "Motivo cualquiera", "2099-12-01 10:00"]);
  ok(jefeVe && !!r.error, "quien asignó no puede habilitar la tarea vencida");
  ok(jefeVe && JSON.stringify(tareaAntes) === JSON.stringify(await congelada(T_JA)) && (await contar("tarea_eventos")) === eventosAntes, "la tarea y su historial quedaron sin cambios");

  // -- 8) Chat
  await db.exec("delete from realtime.messages");
  r = await usuario(A.jefe, ENVIAR, [T_JA, "Hola Ana, ¿cómo va?"]);
  const M1 = Number(r.rows[0]?.id);
  ok(!r.error && M1 > 0, "chat: quien asignó escribe en su tarea" + (r.error ? ": " + r.error : ""));
  r = await q("select de_admin, autor_id from public.tarea_mensajes where id = $1", [M1]);
  t = await unaFila(T_JA);
  ok(r.rows[0]?.de_admin === true && r.rows[0]?.autor_id === A.jefe && t?.ultimo_mensaje_de === "admin", "chat: su mensaje sale del lado admin y la tarea lo anota como 'admin'");
  const tim = await tocar();
  ok(topicos(tim) === canales("admins", `u:${A.ana}`, `u:${A.jefe}`) && tim.every((x) => esAvisoT(x.payload, T_JA)), "chat: el timbre va a la asignada, a quien asignó y a admins, solo con {tipo, id}");
  r = await usuario(A.ana, ENVIAR, [T_JA, "Bien, casi listo"]);
  t = await unaFila(T_JA);
  ok(!r.error && t?.ultimo_mensaje_de === "asignado" && (await mensajesT(T_JA)).length === 2, "chat: la asignada contesta y queda 'asignado'" + (r.error ? ": " + r.error : ""));
  await db.exec("delete from realtime.messages");
  r = await usuario(A.adm, ENVIAR, [T_JA, "Aviso del admin"]);
  const timAdm = await tocar();
  ok(!r.error && (await mensajesT(T_JA)).at(-1)?.de_admin === true && topicos(timAdm) === canales("admins", `u:${A.ana}`, `u:${A.jefe}`), "chat: un admin escribe en una tarea ajena y el aviso llega también a quien asignó");
  await db.exec("delete from realtime.messages");
  r = await usuario(A.adm, ENVIAR, [T_AA, "Aviso en la que creé yo"]);
  const timAA = await tocar();
  ok(!r.error && topicos(timAA) === canales("admins", `u:${A.ana}`), "chat: si la creó un admin, el aviso no va a su canal personal (ya está en admins)");
  r = await usuario(A.jefe, ENVIAR, [T_AA, "Me meto donde no debo"]);
  ok((await verTareas(A.jefe)).includes(T_JA) && err(r, "tarea_no_encontrada"), "chat: quien asignó no escribe en una tarea que creó un admin");
  r = await usuario(A.jefe, ENVIAR, [T_OA, "Me meto donde no debo"]);
  ok((await verTareas(A.jefe)).includes(T_JA) && err(r, "tarea_no_encontrada"), "chat: ni en una de Ana que creó otro asignador");
  await usuario(A.adm, ESTADO, [T_JA2, "anulada", "Prueba de anulación"]);
  r = await usuario(A.jefe, ENVIAR, [T_JA2, "¿Sigue en pie?"]);
  ok(err(r, "tarea_anulada"), "chat: quien asignó no escribe en una tarea anulada");
  r = await usuario(A.jefe, "select id from public.tarea_mensajes");
  ok(r.rows.length === 3 && mismos(ids(r), ids({ rows: await mensajesT(T_JA) })), "chat: Jorge lee los mensajes de su tarea y de ninguna otra (aunque haya en las de Ana)");

  // Una tarea que creó y a la vez es suya: manda el lado de la asignada.
  await sinSesion();
  r = await q("insert into public.tareas (titulo, asignado_id, vence_en, creado_por, creado_por_nombre) values ('Tarea propia de Jorge', $1, now() + interval '1 day', $1, 'Jorge Jefe Asig') returning id", [A.jefe]);
  const T_SELF = Number(r.rows[0]?.id);
  const esAsignadorSelf = await usuario(A.jefe, "select private.es_tarea_que_asigne($1::bigint) as v", [T_SELF]);
  const esAsignadorJA = await usuario(A.jefe, "select private.es_tarea_que_asigne($1::bigint) as v", [T_JA]);
  ok(esAsignadorSelf.rows[0]?.v === false && esAsignadorJA.rows[0]?.v === true, "es_tarea_que_asigne: da false si quien llama es también el asignado, y true si solo la creó");
  r = await usuario(A.jefe, ENVIAR, [T_SELF, "Anotación para mí"]);
  t = await unaFila(T_SELF);
  ok(!r.error && t?.ultimo_mensaje_de === "asignado" && (await mensajesT(T_SELF)).at(-1)?.de_admin === false, "chat: en su propia tarea manda el lado de asignado, aunque la haya creado");
  r = await usuario(A.jefe, LEIDA_T, [T_SELF]);
  t = await unaFila(T_SELF);
  ok(!r.error && t?.visto_por_asignado_en !== null && t?.visto_por_asignador_en === null, "visto: en su propia tarea marca el lado del asignado");

  // -- 9) Adjuntos del chat
  const rutaJ = `tarea/${T_JA}/${UA()}.png`;
  r = await usuario(A.jefe, SUBIR_CHAT, [rutaJ, meta("image/png")]);
  ok(!r.error, "adjuntos: quien asignó sube un archivo al chat de su tarea" + (r.error ? ": " + r.error : ""));
  r = await usuario(A.jefe, SUBIR_CHAT, [`tarea/${T_AA}/${UA()}.png`, meta("image/png")]);
  ok((await verTareas(A.jefe)).includes(T_JA) && !!r.error, "adjuntos: no sube al chat de una tarea que creó un admin");
  r = await usuario(A.jefe, ENVIAR_TA, [T_JA, "", rutaJ, "foto.png", "image/png"]);
  ok(!r.error && !!(await adjuntoDe(Number(r.rows[0]?.id), "tarea")), "adjuntos: manda un mensaje con el adjunto" + (r.error ? ": " + r.error : ""));
  r = await usuario(A.ana, "select name from storage.objects where bucket_id = 'chats' and name = $1", [rutaJ]);
  ok(r.rows.length === 1, "adjuntos: la asignada lee el archivo que subió quien asignó");
  r = await usuario(A.beto, "select name from storage.objects where bucket_id = 'chats' and name = $1", [rutaJ]);
  ok(r.rows.length === 0 && (await q("select 1 from storage.objects where name = $1", [rutaJ])).rows.length === 1, "adjuntos: un tercero no lee ese archivo");
  r = await usuario(A.jefe, "select name from storage.objects where bucket_id = 'chats' and name = $1", [rutaJ]);
  ok(r.rows.length === 1, "adjuntos: quien asignó lee su propio archivo");
  r = await usuario(A.jefe, "select id from public.mensaje_adjuntos where tipo = 'tarea'");
  ok(r.rows.length === 1, "adjuntos: Jorge ve los adjuntos de su tarea y de ninguna otra");
  await sinSesion();
  r = await q("insert into public.horas_extra (perfil_id, autor_nombre, fecha, hora_desde, hora_hasta, inicio_en, fin_en, duracion_min, tarea) values ($1, 'Ana Asig', current_date, '18:00', '20:00', now(), now() + interval '2 hours', 120, 'Hora extra inventada') returning id", [A.ana]);
  const HE_ASIG = Number(r.rows[0]?.id);
  r = await usuario(A.ana, SUBIR_CHAT, [`hora_extra/${HE_ASIG}/${UA()}.pdf`, meta("application/pdf")]);
  const anaSubeHE = !r.error && HE_ASIG > 0;
  r = await usuario(A.jefe, SUBIR_CHAT, [`hora_extra/${HE_ASIG}/${UA()}.pdf`, meta("application/pdf")]);
  const jefeSubeHE = !r.error;
  r = await usuario(A.adm, SUBIR_CHAT, [`hora_extra/${HE_ASIG}/${UA()}.pdf`, meta("application/pdf")]);
  ok(anaSubeHE && !jefeSubeHE && !r.error && (await verTareas(A.jefe)).includes(T_JA), "adjuntos: los de hora extra siguen igual (dueña y admin sí; quien asigna tareas no)");

  // -- 10) Visto
  r = await usuario(A.jefe, LEIDA_T, [T_JA]);
  t = await unaFila(T_JA);
  const vistoJefe = t?.visto_por_asignador_en;
  ok(!r.error && !!vistoJefe && t?.visto_por_admin_en === null && t?.visto_por_asignado_en === null, "visto: quien asignó marca solo visto_por_asignador_en" + (r.error ? ": " + r.error : ""));
  r = await usuario(A.adm, LEIDA_T, [T_JA]);
  t = await unaFila(T_JA);
  ok(!r.error && t?.visto_por_admin_en !== null && String(t?.visto_por_asignador_en) === String(vistoJefe) && t?.visto_por_asignado_en === null, "visto: un admin marca solo visto_por_admin_en y no pisa el de quien asignó");
  r = await usuario(A.ana, LEIDA_T, [T_JA]);
  t = await unaFila(T_JA);
  ok(!r.error && t?.visto_por_asignado_en !== null && String(t?.visto_por_asignador_en) === String(vistoJefe), "visto: la asignada marca solo visto_por_asignado_en");
  r = await usuario(A.jefe, LEIDA_T, [T_AA]);
  t = await unaFila(T_AA);
  ok(!!vistoJefe && err(r, "tarea_no_encontrada") && t?.visto_por_asignador_en === null, "visto: quien asignó no marca una tarea que creó otro");
  r = await usuario(A.beto, LEIDA_T, [T_JA]);
  ok(!!vistoJefe && err(r, "tarea_no_encontrada"), "visto: un tercero recibe tarea_no_encontrada");

  // -- 11) personas_asignables
  const porId = (res) => Object.fromEntries(res.rows.map((x) => [x.id, x]));
  r = await usuario(A.jefe, PERSONAS);
  let pa = porId(r);
  ok(!r.error && mismos(Object.keys(pa), [A.ana, A.tina]) && pa[A.ana]?.asignable === true && pa[A.tina]?.asignable === true && pa[A.tina]?.activo === false && pa[A.ana]?.nombre === "Ana Asig" && pa[A.ana]?.usuario === "asig.ana", "personas_asignables: devuelve su lista (con la inactiva marcada) y nada más, ni a sí mismo");
  await usuario(A.adm, GUARDAR, [A.jefe, true, [A.tina, A.beto]]);
  r = await usuario(A.jefe, PERSONAS);
  pa = porId(r);
  ok(!r.error && mismos(Object.keys(pa), [A.ana, A.tina, A.beto]) && pa[A.ana]?.asignable === false && pa[A.tina]?.asignable === true && pa[A.beto]?.asignable === true, "personas_asignables: suma las de tareas que creó y marca asignable=false si ya no están en la lista");
  await usuario(A.adm, GUARDAR, [A.jefe, true, [A.ana, A.tina]]);
  r = await usuario(A.otro, PERSONAS);
  ok(!r.error && mismos(r.rows.map((x) => x.id), [A.ana, A.beto]), "personas_asignables: Oscar ve solo sus personas");
  const anaSin = (await usuario(A.ana, PERSONAS)).rows.length;
  const admSin = (await usuario(A.adm, PERSONAS)).rows.length;
  ok(anaSin === 0 && admSin === 0 && (await usuario(A.jefe, PERSONAS)).rows.length === 2, "personas_asignables: sin permiso (empleado o admin) devuelve cero filas");
  r = await como("anon", null, PERSONAS);
  ok(denegado(r), "personas_asignables: sin sesión se rechaza");

  // -- 12) suscripciones_de_tarea
  r = await usuario(A.ana, INS_SUB, ["https://fcm.googleapis.com/fcm/send/asig-ana-1", SUB_P256DH, SUB_AUTH]);
  const subAna = !r.error;
  await usuario(A.beto, INS_SUB, ["https://fcm.googleapis.com/fcm/send/asig-beto-1", SUB_P256DH, SUB_AUTH]);
  await ejec("update public.push_suscripciones set ultimo_uso_en = now() - interval '2 days'");
  r = await usuario(A.jefe, SUS_TAREA, [T_JA]);
  ok(subAna && !r.error && r.rows.length === 1 && r.rows[0]?.endpoint === "https://fcm.googleapis.com/fcm/send/asig-ana-1" && r.rows[0]?.p256dh === SUB_P256DH && r.rows[0]?.auth === SUB_AUTH, "suscripciones_de_tarea: quien creó la tarea obtiene las de la asignada" + (r.error ? ": " + r.error : ""));
  r = await q("select count(*)::int n from public.push_suscripciones where perfil_id = $1 and ultimo_uso_en > now() - interval '1 hour'", [A.ana]);
  ok(r.rows[0]?.n === 1, "suscripciones_de_tarea: actualiza ultimo_uso_en, como suscripciones_de");
  r = await usuario(A.ana, SUS_TAREA, [T_JA]);
  ok(err(r, "no_autorizado"), "suscripciones_de_tarea: la asignada no las pide");
  r = await usuario(A.adm, SUS_TAREA, [T_JA]);
  ok(err(r, "no_autorizado"), "suscripciones_de_tarea: un admin que no la creó tampoco");
  r = await usuario(A.jefe, SUS_TAREA, [T_AA]);
  ok(err(r, "no_autorizado"), "suscripciones_de_tarea: no sirve para una tarea que creó otro");
  r = await usuario(A.jefe, SUS_TAREA, [999999]);
  ok(err(r, "no_autorizado"), "suscripciones_de_tarea: una tarea que no existe da lo mismo, no_autorizado");
  await ejec(`update public.tareas set creado_en = now() - interval '11 minutes' where id = ${T_JA3}`);
  r = await usuario(A.jefe, SUS_TAREA, [T_JA3]);
  ok(err(r, "no_autorizado"), "suscripciones_de_tarea: pasados 10 minutos de crearla, ya no");
  const sdJefe = await usuario(A.jefe, "select * from public.suscripciones_de($1::uuid)", [A.ana]);
  r = await usuario(A.adm, "select * from public.suscripciones_de($1::uuid)", [A.ana]);
  ok(err(sdJefe, "no_autorizado") && !r.error && r.rows.length === 1, "suscripciones_de: sigue siendo solo de admins");
  r = await usuario(A.otro, SUS_TAREA, [T_OB]);
  const otroConBeto = r.rows.length;
  await ejec(`update public.perfiles set activo = false where id = '${A.beto}'`);
  r = await usuario(A.otro, SUS_TAREA, [T_OB]);
  await ejec(`update public.perfiles set activo = true where id = '${A.beto}'`);
  ok(otroConBeto === 1 && !r.error && r.rows.length === 0, "suscripciones_de_tarea: si la asignada está inactiva, no devuelve nada");

  // -- 13) Retirar el permiso, desactivar y ex administrador
  const veAntes = await verTareas(A.jefe);
  const eventosJefe = Number((await usuario(A.jefe, "select count(*)::int n from public.tarea_eventos")).rows[0]?.n);
  const mensajesJefe = Number((await usuario(A.jefe, "select count(*)::int n from public.tarea_mensajes")).rows[0]?.n);
  r = await usuario(A.adm, "update public.perfiles set asigna_tareas = false where id = $1 returning id", [A.jefe]);
  const retirado = r.rows.length === 1;
  ok(retirado && mismos(veAntes, [T_JA, T_JA2, T_JA3, T_SELF]) && eventosJefe > 0 && mensajesJefe > 1, "sin permiso: un admin lo retira con un update directo, como los demás permisos");
  r = await crear(A.jefe, "Con el permiso retirado", [A.ana]);
  ok(retirado && err(r, "no_autorizado"), "sin permiso: no crea, aunque siga en la pantalla");
  ok(retirado && mismos(await verTareas(A.jefe), [T_SELF]), "sin permiso: no lee las tareas que había creado (solo la suya propia)");
  const evSin = Number((await usuario(A.jefe, "select count(*)::int n from public.tarea_eventos")).rows[0]?.n);
  const msSin = Number((await usuario(A.jefe, "select count(*)::int n from public.tarea_mensajes")).rows[0]?.n);
  ok(retirado && evSin === 0 && msSin === 1, "sin permiso: no lee historial ni chat de lo que había creado (queda solo el mensaje de su tarea propia)");
  r = await usuario(A.jefe, ENVIAR, [T_JA, "Sigo escribiendo"]);
  ok(retirado && err(r, "tarea_no_encontrada"), "sin permiso: no escribe en el chat");
  r = await usuario(A.jefe, LEIDA_T, [T_JA]);
  ok(retirado && err(r, "tarea_no_encontrada"), "sin permiso: no marca como leído");
  await db.exec("delete from realtime.messages");
  r = await usuario(A.ana, ENVIAR, [T_JA, "Escribe la asignada con el permiso retirado"]);
  ok(retirado && M1 > 0 && !r.error && topicos(await tocar()) === canales("admins", `u:${A.ana}`), "sin permiso: el timbre ya no llega a quien asignó");
  r = await usuario(A.jefe, SUBIR_CHAT, [`tarea/${T_JA}/${UA()}.png`, meta("image/png")]);
  ok(retirado && !!r.error, "sin permiso: no sube archivos al chat");
  r = await usuario(A.jefe, "select persona_id from public.tarea_asignables");
  const sinLista = r.rows.length;
  r = await usuario(A.jefe, PERSONAS);
  ok(retirado && sinLista === 0 && r.rows.length === 0, "sin permiso: no lee su lista ni personas_asignables");
  await ejec(`update public.tareas set creado_en = now() where id = ${T_JA3}`);
  r = await usuario(A.jefe, SUS_TAREA, [T_JA3]);
  ok(retirado && err(r, "no_autorizado"), "sin permiso: no pide suscripciones de la tarea recién creada");
  r = await usuario(A.adm, "update public.perfiles set asigna_tareas = true where id = $1 returning id", [A.jefe]);
  ok(r.rows.length === 1 && mismos(await verTareas(A.jefe), [T_JA, T_JA2, T_JA3, T_SELF]), "sin permiso: si se lo vuelven a dar, vuelve a ver las que creó");
  ok(mismos(await eventosPermiso(A.jefe), [true, false, true]), "sin permiso: cada alta y baja quedó en permiso_eventos");

  // Con el permiso prendido a mano y la lista vacía no puede asignar a nadie.
  r = await usuario(A.adm, "update public.perfiles set asigna_tareas = true where id = $1 returning id", [A.beto]);
  const betoPrendido = r.rows.length === 1;
  r = await crear(A.beto, "Beto sin lista", [A.ana]);
  ok(betoPrendido && (await lista(A.beto)).length === 0 && err(r, "asignado_no_permitido"), "permiso prendido a mano con la lista vacía: no puede asignar a nadie");
  await usuario(A.adm, "update public.perfiles set asigna_tareas = false where id = $1", [A.beto]);

  // Apagar con la función vacía la lista y deja el evento una sola vez.
  r = await usuario(A.adm, GUARDAR, [A.otro, false, []]);
  ok(!r.error && (await lista(A.otro)).length === 0 && mismos(await eventosPermiso(A.otro), [true, false]), "guardar_asignables: con p_puede=false apaga el permiso y vacía la lista" + (r.error ? ": " + r.error : ""));
  r = await usuario(A.adm, GUARDAR, [A.otro, false, [A.ana]]);
  ok(!r.error && (await lista(A.otro)).length === 0 && mismos(await eventosPermiso(A.otro), [true, false]), "guardar_asignables: apagar de nuevo no anota otro evento ni guarda la lista que se le pasa");
  r = await crear(A.otro, "Oscar sin permiso", [A.ana]);
  ok(T_OA > 0 && err(r, "no_autorizado"), "guardar_asignables: apagado, Oscar (que ya había creado tareas) ya no crea más");

  // Inactivo: no crea, no lee, no escribe.
  await ejec(`update public.perfiles set activo = false where id = '${A.jefe}'`);
  r = await crear(A.jefe, "Inactivo creando", [A.ana]);
  const inCrea = err(r, "no_autorizado");
  const inVe = (await verTareas(A.jefe)).length;
  r = await usuario(A.jefe, ENVIAR, [T_JA, "Inactivo escribiendo"]);
  const inEscribe = !!r.error;
  r = await usuario(A.jefe, SUS_TAREA, [T_JA3]);
  const inSus = err(r, "no_autorizado");
  await db.exec("delete from realtime.messages");
  r = await usuario(A.ana, ENVIAR, [T_JA, "Escribe la asignada con el creador inactivo"]);
  const inTimbre = !r.error && topicos(await tocar()) === canales("admins", `u:${A.ana}`);
  await ejec(`update public.perfiles set activo = true where id = '${A.jefe}'`);
  ok(retirado && inCrea && inVe === 0 && inEscribe && inSus && inTimbre && (await verTareas(A.jefe)).includes(T_JA), "inactivo: quien asigna no crea, no lee ni escribe (y al reactivarlo todo vuelve)");

  // Ex administrador sin el permiso: no ve lo que creó.
  const exVeComoAdmin = (await verTareas(A.exadm)).includes(T_EX);
  await ejec(`update public.perfiles set rol = 'usuario' where id = '${A.exadm}'`);
  r = await crear(A.exadm, "Ex admin creando", [A.ana]);
  ok(exVeComoAdmin && (await verTareas(A.exadm)).length === 0 && err(r, "no_autorizado"), "ex admin sin el permiso: no ve lo que creó y ya no crea");
  ok((await verTareas(A.adm)).includes(T_EX), "ex admin sin el permiso: la tarea sigue y la ven los administradores");
  await sinSesion();
}

// =====================================================================
// Consultas a externos (OSFOT, 18/12): aislamiento, bidireccionalidad,
// expediente oculto, enmascaramiento de internos, adjuntos y Realtime
// =====================================================================
await hasta("20261221120000_consultas_externos");
{
  const BASE = 0x0c00000;
  const uid = (n) => "00000000-0000-0000-0000-" + (BASE + n).toString(16).padStart(12, "0");
  const E = {
    adm: uid(1),
    adm2: uid(2),
    respOsfot: uid(3),
    sinPerm: uid(4),
    inactivoInt: uid(5),
    extO1: uid(6),
    extO2: uid(7),
    extOtra: uid(8),
    extInac: uid(9),
  };

  await db.exec(`
    insert into auth.users (id, email) values
      ('${E.adm}', 'ext.adm@portal.interno'),
      ('${E.adm2}', 'ext.adm2@portal.interno'),
      ('${E.respOsfot}', 'ext.resp@portal.interno'),
      ('${E.sinPerm}', 'ext.sinperm@portal.interno'),
      ('${E.inactivoInt}', 'ext.inactivo@portal.interno'),
      ('${E.extO1}', 'osfot.uno@portal.interno'),
      ('${E.extO2}', 'osfot.dos@portal.interno'),
      ('${E.extOtra}', 'otra.uno@portal.interno'),
      ('${E.extInac}', 'osfot.inac@portal.interno');
    update public.perfiles set activo = true, rol = 'admin', nombre = 'Admin Ext', usuario = 'ext.adm' where id = '${E.adm}';
    update public.perfiles set activo = true, rol = 'admin', nombre = 'Admin Dos Ext', usuario = 'ext.adm2' where id = '${E.adm2}';
    update public.perfiles set activo = true, nombre = 'Responsable Osfot Real', usuario = 'ext.resp' where id = '${E.respOsfot}';
    update public.perfiles set activo = true, nombre = 'Sin Permiso Ext', usuario = 'ext.sinperm' where id = '${E.sinPerm}';
    update public.perfiles set activo = false, nombre = 'Inactivo Int', usuario = 'ext.inactivo' where id = '${E.inactivoInt}';
  `);

  const q = (sql, params = []) => db.query(sql, params);
  const sinSesion = () => db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");
  const ejec = async (sql) => {
    await sinSesion();
    return db.exec(sql).then(() => ({})).catch((e) => ({ error: e.message }));
  };
  const err = (res, cod) => !!res?.error && res.error.includes(cod);
  const denegado = (res) => /permission denied/.test(res?.error ?? "");
  const mismos = (a, b) => [...a].sort().join() === [...b].sort().join();
  const tocar = async () => (await q("select topic, payload from realtime.messages order by id")).rows;
  const topicos = (filas) => filas.map((x) => x.topic).sort().join();
  const canales = (...c) => [...c].sort().join();
  const conCanal = async (uidAccion, topic, sql, params = []) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uidAccion}', false); select set_config('realtime.topic', '${topic}', false);`);
    try {
      return { rows: (await db.query(sql, params)).rows };
    } catch (e) {
      return { error: e.message, rows: [] };
    } finally {
      await db.exec("reset role");
    }
  };
  const UA = () => crypto.randomUUID();
  const SUBIR_CHAT = "insert into storage.objects (bucket_id, name, metadata) values ('chats', $1, $2::jsonb) returning name";
  const meta = (mime, size = 1000) => JSON.stringify({ mimetype: mime, size });

  // -- 1) Tablas, RLS y grants mínimos
  const TABLAS_EXT = [
    "externos",
    "externo_responsables",
    "consultas_externas",
    "consultas_externas_mensajes",
    "consultas_externas_eventos",
    "consultas_externas_vistos",
    "externo_aceptaciones",
  ];
  for (const t of TABLAS_EXT) {
    let r = await q("select relrowsecurity from pg_class where relname = $1 and relnamespace = 'public'::regnamespace", [t]);
    ok(r.rows[0]?.relrowsecurity === true, `externos: ${t} tiene RLS activo`);
    r = await q(`select has_table_privilege('anon', 'public.${t}', 'select') a,
      has_table_privilege('authenticated', 'public.${t}', 'insert') i,
      has_table_privilege('authenticated', 'public.${t}', 'update') u,
      has_table_privilege('authenticated', 'public.${t}', 'delete') d`);
    ok(r.rows[0]?.a === false && r.rows[0]?.i === false && r.rows[0]?.u === false && r.rows[0]?.d === false, `externos: ${t} sin grants a anon ni escritura directa`);
  }

  let r = await q(`select
    has_column_privilege('authenticated', 'public.consultas_externas', 'nombre_expediente', 'select') exp_col,
    has_column_privilege('authenticated', 'public.consultas_externas', 'resumen', 'select') res_col,
    has_column_privilege('authenticated', 'public.consultas_externas', 'abierta_por', 'select') ap_col,
    has_column_privilege('authenticated', 'public.consultas_externas', 'abierta_por_nombre', 'select') apn_col,
    has_column_privilege('authenticated', 'public.consultas_externas', 'finalizada_por', 'select') fp_col,
    has_column_privilege('authenticated', 'public.consultas_externas', 'finalizada_por_nombre', 'select') fpn_col,
    has_column_privilege('authenticated', 'public.consultas_externas_mensajes', 'autor_id', 'select') mid_col,
    has_column_privilege('authenticated', 'public.consultas_externas_mensajes', 'autor_nombre', 'select') mnom_col,
    has_column_privilege('authenticated', 'public.consultas_externas_eventos', 'actor_id', 'select') eid_col,
    has_column_privilege('authenticated', 'public.consultas_externas_eventos', 'actor_nombre', 'select') enom_col,
    has_column_privilege('authenticated', 'public.consultas_externas_eventos', 'detalle', 'select') edet_col,
    has_column_privilege('authenticated', 'public.mensaje_adjuntos', 'autor_id', 'select') aid_col`);
  const cols = r.rows[0];
  ok(
    !!cols && !cols.exp_col && !cols.res_col && !cols.ap_col && !cols.apn_col && !cols.fp_col && !cols.fpn_col && !cols.mid_col && !cols.mnom_col && !cols.eid_col && !cols.enom_col && !cols.edet_col && !cols.aid_col,
    "externos: authenticated no tiene grant select en expediente, resumen, detalle ni autores/ids internos",
  );

  // -- 2) guardar_externo
  const GUARDAR_EXT = "select public.guardar_externo($1::bigint, $2::text, $3::boolean) as id";
  r = await usuario(E.sinPerm, GUARDAR_EXT, [null, "OSFOT", true]);
  ok(err(r, "no_autorizado"), "guardar_externo: un usuario común recibe no_autorizado");
  r = await como("anon", null, GUARDAR_EXT, [null, "OSFOT", true]);
  ok(denegado(r), "guardar_externo: anon denegado");
  r = await usuario(E.adm, GUARDAR_EXT, [null, "  OSFOT  ", true]);
  const EXT_OSFOT = Number(r.rows[0]?.id);
  ok(!r.error && EXT_OSFOT > 0, "guardar_externo: admin crea OSFOT");
  r = await usuario(E.adm, GUARDAR_EXT, [null, "ósfot", true]);
  ok(err(r, "externo_duplicado"), "guardar_externo: rechaza duplicado sin importar tildes ni mayúsculas");
  r = await usuario(E.adm, GUARDAR_EXT, [null, "OSCEP", true]);
  const EXT_OTRA = Number(r.rows[0]?.id);
  ok(!r.error && EXT_OTRA > 0 && EXT_OTRA !== EXT_OSFOT, "guardar_externo: admin crea segundo externo");
  r = await usuario(E.adm, GUARDAR_EXT, [EXT_OTRA, "OSCEP Editado", true]);
  ok(!r.error && (await q("select nombre from public.externos where id = $1", [EXT_OTRA])).rows[0]?.nombre === "OSCEP Editado", "guardar_externo: admin renombra organización");

  // Convertir los perfiles inventados en externos reales
  await ejec(`
    update public.perfiles set activo = true, tipo = 'externo', externo_id = ${EXT_OSFOT}, nombre = 'Laura OSFOT', usuario = 'osfot.uno' where id = '${E.extO1}';
    update public.perfiles set activo = true, tipo = 'externo', externo_id = ${EXT_OSFOT}, nombre = 'Carlos OSFOT', usuario = 'osfot.dos' where id = '${E.extO2}';
    update public.perfiles set activo = true, tipo = 'externo', externo_id = ${EXT_OTRA}, nombre = 'Marta Otra', usuario = 'otra.uno' where id = '${E.extOtra}';
    update public.perfiles set activo = false, tipo = 'externo', externo_id = ${EXT_OSFOT}, nombre = 'Inac OSFOT', usuario = 'osfot.inac' where id = '${E.extInac}';
  `);

  // -- 3) Constraints de perfiles y bloquear_autoasignacion
  r = await ejec(`update public.perfiles set externo_id = null where id = '${E.extO1}'`);
  ok(!!r.error, "perfiles check: un externo no puede quedar sin externo_id");
  r = await ejec(`update public.perfiles set rol = 'admin' where id = '${E.extO1}'`);
  ok(!!r.error, "perfiles check: un externo no puede ser admin");
  r = await ejec(`update public.perfiles set consultas_externos = true where id = '${E.extO1}'`);
  ok(!!r.error, "perfiles check: un externo no puede tener permisos internos");
  r = await ejec(`update public.perfiles set externo_id = ${EXT_OSFOT} where id = '${E.sinPerm}'`);
  ok(!!r.error, "perfiles check: un interno no puede tener externo_id");
  r = await usuario(E.adm, "update public.perfiles set consultas_externos = true where id = $1 returning id", [E.adm]);
  ok(err(r, "no_podes_cambiar_tus_permisos"), "bloquear_autoasignacion: nadie se da consultas_externos a sí mismo");
  r = await usuario(E.extO1, "update public.perfiles set tipo = 'interno', externo_id = null where id = $1 returning id", [E.extO1]);
  ok(!!r.error || (await q("select tipo from public.perfiles where id = $1", [E.extO1])).rows[0]?.tipo === "externo", "perfiles: un externo no puede cambiar su tipo");

  // -- 4) guardar_responsables_externos
  const GUARDAR_RESP = "select public.guardar_responsables_externos($1::uuid, $2::boolean, $3::bigint[])";
  r = await usuario(E.sinPerm, GUARDAR_RESP, [E.respOsfot, true, [EXT_OSFOT]]);
  ok(err(r, "no_autorizado"), "guardar_responsables_externos: no admin recibe no_autorizado");
  r = await usuario(E.adm, GUARDAR_RESP, [E.adm, true, [EXT_OSFOT]]);
  ok(err(r, "no_podes_cambiar_tus_permisos"), "guardar_responsables_externos: admin no se asigna a sí mismo");
  r = await usuario(E.adm, GUARDAR_RESP, [E.extO1, true, [EXT_OSFOT]]);
  ok(err(r, "responsables_invalidos"), "guardar_responsables_externos: rechaza asignar permiso a usuario externo");
  r = await usuario(E.adm, GUARDAR_RESP, [E.respOsfot, true, []]);
  ok(err(r, "responsables_vacios"), "guardar_responsables_externos: rechaza lista vacía con p_puede=true");
  r = await usuario(E.adm, GUARDAR_RESP, [E.respOsfot, true, [EXT_OSFOT]]);
  ok(!r.error, "guardar_responsables_externos: admin da permiso solo de OSFOT a responsable" + (r.error ? ": " + r.error : ""));
  r = await q("select valor from public.permiso_eventos where permiso = 'consultas_externos' and perfil_id = $1", [E.respOsfot]);
  ok(r.rows.length === 1 && r.rows[0]?.valor === true, "guardar_responsables_externos: cambio queda registrado en permiso_eventos");

  // -- 5) Aislamiento TOTAL del usuario externo (Fase 0 audit)
  // Cargar datos reales en tablas internas para verificar 0 filas para E.extO1
  await ejec(`
    insert into public.feriados (fecha, motivo) values (current_date, 'Feriado prueba aislamiento') on conflict do nothing;
    insert into public.horarios (nombre) values ('Horario prueba aislamiento');
    insert into public.perfil_herramientas (perfil_id, herramienta_id)
      select '${E.extO1}', id from public.herramientas limit 1 on conflict do nothing;
  `);
  const TABLAS_INTERNAS_CERO = [
    "herramientas",
    "areas",
    "perfil_areas",
    "perfil_herramientas",
    "comunicados",
    "efemerides",
    "capacitaciones",
    "capacitacion_preguntas",
    "capacitacion_opciones",
    "capacitacion_intentos",
    "tareas",
    "tarea_eventos",
    "tarea_mensajes",
    "reportes",
    "reporte_mensajes",
    "recibos",
    "recibo_lotes",
    "presencia_sesiones",
    "presencia_aceptaciones",
    "presencia_diaria",
    "horarios",
    "horario_dias",
    "horario_asignaciones",
    "horario_excepciones",
    "feriados",
    "horas_extra",
    "cob_afiliados",
    "prestadores",
  ];
  let todasCero = true;
  let tablaFallo = "";
  for (const t of TABLAS_INTERNAS_CERO) {
    const res = await usuario(E.extO1, `select * from public.${t} limit 5`);
    if (res.error && !/permission denied/.test(res.error)) {
      todasCero = false;
      tablaFallo = `${t} (${res.error})`;
      break;
    }
    if ((res.rows?.length ?? 0) > 0) {
      todasCero = false;
      tablaFallo = `${t} devolvió ${res.rows.length} filas`;
      break;
    }
  }
  ok(todasCero, "aislamiento: usuario externo ve 0 filas en todas las tablas internas (incluida feriados)" + (tablaFallo ? " — falló: " + tablaFallo : ""));

  r = await usuario(E.extO1, "select id from public.perfiles");
  ok(r.rows.length === 1 && r.rows[0]?.id === E.extO1, "aislamiento: externo lee solo su propio perfil, nunca ajenos");

  // Externo rechazado en RPCs internas y excluido de listados/asignaciones internas
  ok(err(await usuario(E.extO1, "select public.abrir_consulta(null, 'Prueba externa en internas')"), "no_autorizado"), "aislamiento: externo no abre consulta interna");
  ok(err(await usuario(E.extO1, "select public.presencia_iniciar(null, null, null, null, -34.6, -58.4, 'gps')"), "no_autorizado"), "aislamiento: externo no inicia presencia");
  ok(err(await usuario(E.extO1, "select * from public.buscar('a', 5)"), "no_autorizado"), "aislamiento: externo no usa el buscador interno");
  ok(err(await usuario(E.extO1, "select * from public.cumpleanos_proximos(7)"), "no_autorizado"), "aislamiento: externo no lee cumpleaños internos");

  const listaPresencia = await usuario(E.adm, "select perfil_id from public.presencia_lista()");
  ok(!listaPresencia.error && !listaPresencia.rows.some((x) => x.perfil_id === E.extO1), "exclusión: externo no aparece en presencia_lista");
  const empleadosRecibos = await (async () => {
    await usuario(E.adm, "update public.perfiles set carga_recibos = true where id = $1", [E.adm2]);
    return usuario(E.adm2, "select id from public.empleados_para_recibos()");
  })();
  ok(!empleadosRecibos.error && !empleadosRecibos.rows.some((x) => x.id === E.extO1), "exclusión: externo no aparece en empleados_para_recibos");
  r = await usuario(E.adm, "select public.crear_tareas('Tarea para externo', null, $1::uuid[], (now() + interval '1 day')::timestamp)", [[E.extO1]]);
  ok(err(r, "asignados_invalidos"), "exclusión: no se pueden asignar tareas internas a un externo");
  const horarioIdExt = Number((await q("select id from public.horarios order by id desc limit 1")).rows[0]?.id);
  r = await usuario(E.adm, "select public.horario_asignar($1::uuid[], null, $2::bigint, current_date)", [[E.extO1], horarioIdExt]);
  ok(err(r, "perfil_invalido"), "exclusión: no se puede asignar horario de presencia a un externo");

  // -- 6) Flujo bidireccional, apertura y visibilidad por organización
  const ABRIR_EXT = "select public.abrir_consulta_externa($1::bigint, $2::text, $3::text) as id";
  const ENVIAR_EXT = "select public.enviar_mensaje_consulta_externa($1::bigint, $2::text, $3, $4, $5) as id";
  const LEIDA_EXT = "select public.marcar_consulta_externa_leida($1::bigint)";
  const FINALIZAR_EXT = "select public.finalizar_consulta_externa($1::bigint, $2::text, $3::text)";
  const REABRIR_EXT = "select public.reabrir_consulta_externa($1::bigint, $2::text)";
  const LISTAR_E = "select * from public.listar_consultas_externas_externo()";
  const DETALLE_E = "select public.detalle_consulta_externa_externo($1::bigint) as d";
  const LISTAR_I = "select * from public.listar_consultas_externas_interno()";
  const DETALLE_I = "select public.detalle_consulta_externa_interno($1::bigint) as d";

  r = await usuario(E.extO1, ABRIR_EXT, [EXT_OTRA, "Intrusión en otra org", "Hola"]);
  ok(err(r, "no_autorizado"), "abrir: externo de OSFOT no abre consulta en otro externo");
  r = await usuario(E.extInac, ABRIR_EXT, [EXT_OSFOT, "Inactivo", "Hola"]);
  ok(err(r, "no_autorizado"), "abrir: externo inactivo no abre consulta");
  r = await usuario(E.adm, ABRIR_EXT, [EXT_OSFOT, "Admin sin permiso", "Hola"]);
  ok(err(r, "no_autorizado"), "abrir: admin sin permiso para OSFOT no abre consulta");
  r = await usuario(E.respOsfot, ABRIR_EXT, [EXT_OTRA, "Resp en otro ext", "Hola"]);
  ok(err(r, "no_autorizado"), "abrir: responsable de OSFOT no abre consulta en otro externo");

  await db.exec("delete from realtime.messages");
  r = await usuario(E.extO1, ABRIR_EXT, [EXT_OSFOT, "Autorización afiliado 1", "Necesitamos autorización urgente"]);
  const C1 = Number(r.rows[0]?.id);
  ok(!r.error && C1 > 0, "abrir: externo de OSFOT abre consulta C1" + (r.error ? ": " + r.error : ""));
  let tim = await tocar();
  ok(topicos(tim) === canales("admins", `ext:${EXT_OSFOT}`, `u:${E.respOsfot}`) && tim.every((x) => x.payload?.tipo === "externa" && Number(x.payload?.id) === C1), "timbre al abrir C1: llega a ext:<osfot>, u:<responsable> y admins con solo {tipo:'externa', id}");

  r = await usuario(E.respOsfot, ABRIR_EXT, [EXT_OSFOT, "Pedido documentación desde PS", "Por favor enviar protocolo"]);
  const C2 = Number(r.rows[0]?.id);
  ok(!r.error && C2 > 0, "abrir: responsable de Pensando Salud abre consulta C2 hacia OSFOT");

  // Visibilidad en listas
  const listO2 = (await usuario(E.extO2, LISTAR_E)).rows.map((x) => Number(x.id));
  const listOtra = (await usuario(E.extOtra, LISTAR_E)).rows;
  const listResp = (await usuario(E.respOsfot, LISTAR_I)).rows.map((x) => Number(x.id));
  const listAdm = (await usuario(E.adm, LISTAR_I)).rows.map((x) => Number(x.id));
  const listSinPerm = await usuario(E.sinPerm, LISTAR_I);
  ok(mismos(listO2, [C1, C2]), "visibilidad externo: otro usuario de OSFOT ve todas las consultas de OSFOT (C1 y C2)");
  ok(listOtra.length === 0, "visibilidad externo: usuario de otra organización ve 0 consultas de OSFOT");
  ok(mismos(listResp, [C1, C2]), "visibilidad interno: responsable de OSFOT ve C1 y C2");
  ok(mismos(listAdm, [C1, C2]), "visibilidad admin: admin sin el permiso ve C1 y C2 para supervisar");
  ok(err(listSinPerm, "no_autorizado"), "visibilidad interno: usuario sin permiso recibe no_autorizado");

  // Admin sin permiso es solo lectura (supervisión)
  r = await usuario(E.adm, ENVIAR_EXT, [C1, "Admin sin permiso escribe", null, null, null]);
  ok(err(r, "no_autorizado"), "supervisión: admin sin permiso para OSFOT no escribe mensajes");
  r = await usuario(E.adm, FINALIZAR_EXT, [C1, "EXP-01", "Resumen suficientemente largo para probar cierre."]);
  ok(err(r, "no_autorizado"), "supervisión: admin sin permiso para OSFOT no finaliza");

  // -- 7) Chat bidireccional, adjuntos y enmascaramiento D10
  r = await usuario(E.respOsfot, ENVIAR_EXT, [C1, "Recibido, lo revisamos hoy.", null, null, null]);
  ok(!r.error, "chat: responsable de OSFOT responde en C1");
  const detExt = (await usuario(E.extO1, DETALLE_E, [C2])).rows[0]?.d;
  const detExtJson = JSON.stringify(detExt);
  ok(
    detExt &&
      detExt.consulta?.abierta_por_nombre === "Pensando Salud" &&
      detExt.mensajes?.[0]?.autor_nombre === "Pensando Salud" &&
      detExt.mensajes?.[0]?.autor_id === null &&
      detExt.eventos?.[0]?.actor_nombre === "Pensando Salud" &&
      !detExtJson.includes(E.respOsfot) &&
      !detExtJson.includes("Responsable Osfot Real"),
    "enmascaramiento D10: en C2 abierta por Pensando Salud, el externo solo ve 'Pensando Salud' y nunca id ni nombre real interno",
  );
  const detExtC1 = (await usuario(E.extO2, DETALLE_E, [C1])).rows[0]?.d;
  ok(
    detExtC1 &&
      detExtC1.mensajes?.some((m) => m.lado === "externo" && m.autor_nombre === "Laura OSFOT") &&
      detExtC1.mensajes?.every((m) => m.lado !== "interno" || (m.autor_nombre === "Pensando Salud" && m.autor_id === null)),
    "enmascaramiento D10: en C1 el externo ve el nombre de su compañera de OSFOT y al interno como 'Pensando Salud'",
  );
  ok(err(await usuario(E.extO1, DETALLE_I, [C1]), "no_autorizado"), "enmascaramiento: externo no puede llamar detalle_consulta_externa_interno");

  const detInt = (await usuario(E.adm, DETALLE_I, [C1])).rows[0]?.d;
  ok(
    detInt &&
      detInt.mensajes?.some((m) => m.lado === "interno" && m.autor_nombre === "Responsable Osfot Real" && m.autor_id === E.respOsfot) &&
      detInt.consulta?.puede_responder === false,
    "lado interno D10: el admin ve quién contestó cada mensaje y que su propia fila está en supervisión (puede_responder=false)",
  );

  // Adjuntos en externa
  const REXT1 = `externa/${C1}/${UA()}.png`;
  r = await usuario(E.extO1, SUBIR_CHAT, [REXT1, meta("image/png")]);
  ok(!r.error, "adjuntos externa: externo sube foto a su consulta");
  r = await usuario(E.extOtra, SUBIR_CHAT, [`externa/${C1}/${UA()}.png`, meta("image/png")]);
  ok(!!r.error, "adjuntos externa: externo de otra org no sube a C1");
  r = await usuario(E.extO1, ENVIAR_EXT, [C1, "", REXT1, "receta.png", "image/png"]);
  ok(!r.error, "adjuntos externa: envía mensaje con solo adjunto");
  r = await usuario(E.extO2, "select name from storage.objects where bucket_id = 'chats' and name = $1", [REXT1]);
  ok(r.rows.length === 1, "adjuntos externa: otro usuario de OSFOT lee el archivo en Storage");
  r = await usuario(E.extOtra, "select name from storage.objects where bucket_id = 'chats' and name = $1", [REXT1]);
  ok(r.rows.length === 0, "adjuntos externa: otra organización no lee el archivo en Storage");
  r = await usuario(E.respOsfot, "select name from storage.objects where bucket_id = 'chats' and name = $1", [REXT1]);
  ok(r.rows.length === 1, "adjuntos externa: responsable interno lee el archivo");

  // -- 8) Finalizar, ocultar expediente/resumen D8 y Reabrir
  r = await usuario(E.extO1, FINALIZAR_EXT, [C1, "EXP-TRAMPA", "Resumen inventado por externo"]);
  ok(err(r, "no_autorizado"), "finalizar: un externo no finaliza");
  r = await usuario(E.respOsfot, FINALIZAR_EXT, [C1, "EXP-2026-001", "Cobertura evaluada y autorizada por auditoría interna."]);
  ok(!r.error, "finalizar: responsable finaliza C1 con expediente y resumen" + (r.error ? ": " + r.error : ""));

  const detExtFin = (await usuario(E.extO1, DETALLE_E, [C1])).rows[0]?.d;
  const detExtFinStr = JSON.stringify(detExtFin);
  ok(
    detExtFin?.consulta?.estado === "finalizada" &&
      !detExtFinStr.includes("EXP-2026-001") &&
      !detExtFinStr.includes("Cobertura evaluada") &&
      detExtFin?.consulta?.nombre_expediente === undefined &&
      detExtFin?.consulta?.resumen === undefined,
    "expediente oculto D8: el externo ve estado finalizada pero nunca nombre_expediente ni resumen",
  );
  const detIntFin = (await usuario(E.respOsfot, DETALLE_I, [C1])).rows[0]?.d;
  ok(
    detIntFin?.consulta?.nombre_expediente === "EXP-2026-001" &&
      detIntFin?.consulta?.resumen === "Cobertura evaluada y autorizada por auditoría interna.",
    "expediente interno D8: responsable y admin ven nombre de expediente y resumen",
  );

  // No se escribe en consulta finalizada
  r = await usuario(E.extO1, ENVIAR_EXT, [C1, "Intento después de finalizar", null, null, null]);
  ok(err(r, "consulta_finalizada"), "finalizada: externo no puede escribir en consulta finalizada");
  r = await usuario(E.respOsfot, ENVIAR_EXT, [C1, "Intento interno en finalizada", null, null, null]);
  ok(err(r, "consulta_finalizada"), "finalizada: responsable tampoco escribe sin reabrir");

  // Reabrir
  r = await usuario(E.extO1, REABRIR_EXT, [C1, "Quiero reabrir desde afuera"]);
  ok(err(r, "no_autorizado"), "reabrir: un externo no reabre");
  r = await usuario(E.respOsfot, REABRIR_EXT, [C1, "Falta adjuntar estudio complementario"]);
  ok(!r.error, "reabrir: responsable reabre con motivo" + (r.error ? ": " + r.error : ""));

  const detExtReab = (await usuario(E.extO1, DETALLE_E, [C1])).rows[0]?.d;
  const detExtReabStr = JSON.stringify(detExtReab);
  const detIntReab = (await usuario(E.respOsfot, DETALLE_I, [C1])).rows[0]?.d;
  ok(
    detExtReab?.consulta?.estado === "abierta" &&
      !detExtReabStr.includes("Falta adjuntar estudio") &&
      detExtReab?.eventos?.some((e) => e.tipo === "reabierta" && e.actor_nombre === "Pensando Salud") &&
      detIntReab?.eventos?.some((e) => e.tipo === "reabierta" && (e.detalle ?? "").includes("Falta adjuntar estudio")),
    "reabrir: externo ve evento Reabierta por Pensando Salud sin el motivo interno; interno ve el motivo",
  );

  // Tras reabrir vuelven a escribir
  r = await usuario(E.extO1, ENVIAR_EXT, [C1, "Envío lo faltante", null, null, null]);
  ok(!r.error, "reabrir: tras reabrir se puede volver a escribir");

  // -- 9) Inmutabilidad append-only + Realtime + baja de organización externa
  r = await ejec(`update public.consultas_externas_mensajes set texto = 'Alterado' where consulta_id = ${C1}`);
  ok(err(r, "mensaje_no_se_modifica"), "append-only: consultas_externas_mensajes bloquea update incluso como superusuario");
  r = await ejec(`delete from public.consultas_externas_mensajes where consulta_id = ${C1}`);
  ok(err(r, "mensaje_no_se_modifica"), "append-only: consultas_externas_mensajes bloquea delete incluso como superusuario");
  r = await ejec(`update public.consultas_externas_eventos set tipo = 'abierta' where consulta_id = ${C1}`);
  ok(err(r, "historial_no_se_modifica"), "append-only: consultas_externas_eventos bloquea update incluso como superusuario");
  r = await ejec(`delete from public.consultas_externas_eventos where consulta_id = ${C1}`);
  ok(err(r, "historial_no_se_modifica"), "append-only: consultas_externas_eventos bloquea delete incluso como superusuario");

  // Realtime: externo lee solo su canal ext:<su_org>
  r = await conCanal(E.extO1, `ext:${EXT_OSFOT}`, "select topic from realtime.messages");
  ok(!r.error && r.rows.length > 0, "realtime: externo lee los avisos de su organización");
  r = await conCanal(E.extOtra, `ext:${EXT_OSFOT}`, "select topic from realtime.messages");
  ok(!r.error && r.rows.length === 0, "realtime: otro externo no lee el canal de OSFOT");
  r = await conCanal(E.extO1, `u:${E.extO1}`, "select topic from realtime.messages");
  ok(!r.error && r.rows.length === 0, "realtime: externo no lee canales internos u:<id>");
  r = await conCanal(E.extO1, "admins", "select topic from realtime.messages");
  ok(!r.error && r.rows.length === 0, "realtime: externo no lee el canal admins");

  // Vistos + privacidad externo
  r = await usuario(E.extO1, LEIDA_EXT, [C1]);
  ok(!r.error, "visto: externo marca consulta como leída");
  r = await usuario(E.extOtra, LEIDA_EXT, [C1]);
  ok(err(r, "consulta_no_encontrada"), "visto: externo de otra org no marca consulta ajena");
  r = await usuario(E.extO1, "select public.externo_acepta_privacidad('v1')");
  ok(!r.error && (await usuario(E.extO1, "select version from public.externo_aceptaciones")).rows.length === 1, "privacidad externo: registra aceptación propia");

  // Desactivar organización bloquea al externo
  await usuario(E.adm, GUARDAR_EXT, [EXT_OSFOT, "OSFOT", false]);
  r = await usuario(E.extO1, ENVIAR_EXT, [C1, "Con org desactivada", null, null, null]);
  ok(err(r, "no_autorizado"), "externo desactivado: usuarios de la organización quedan bloqueados");
  await usuario(E.adm, GUARDAR_EXT, [EXT_OSFOT, "OSFOT", true]);

  // Ninguna RPC nueva ejecutable por anon
  const RPCS_EXT = [
    "public.guardar_externo(bigint, text, boolean)",
    "public.guardar_responsables_externos(uuid, boolean, bigint[])",
    "public.abrir_consulta_externa(bigint, text, text)",
    "public.enviar_mensaje_consulta_externa(bigint, text, text, text, text)",
    "public.marcar_consulta_externa_leida(bigint)",
    "public.finalizar_consulta_externa(bigint, text, text)",
    "public.reabrir_consulta_externa(bigint, text)",
    "public.externo_acepta_privacidad(text)",
    "public.listar_consultas_externas_externo()",
    "public.detalle_consulta_externa_externo(bigint)",
    "public.listar_consultas_externas_interno()",
    "public.detalle_consulta_externa_interno(bigint)",
  ];
  for (const fn of RPCS_EXT) {
    r = await q(`select has_function_privilege('anon', '${fn}', 'execute') a, has_function_privilege('authenticated', '${fn}', 'execute') u`);
    ok(r.rows[0]?.a === false && r.rows[0]?.u === true, `rpc ext: ${fn} revocada a anon y habilitada a authenticated`);
  }

  // Las ramas previas de puede_ver_chat siguen funcionando
  r = await usuario(E.respOsfot, "select private.puede_ver_chat('externa', $1::bigint) v", [C1]);
  ok(r.rows[0]?.v === true, "puede_ver_chat: externa funciona para responsable");
  r = await usuario(E.extO1, "select private.puede_ver_chat('externa', $1::bigint) v", [C1]);
  ok(r.rows[0]?.v === true, "puede_ver_chat: externa funciona para externo de la organización");
  r = await usuario(E.extO1, "select private.puede_ver_chat('tarea', 1::bigint) v");
  ok(r.rows[0]?.v === false, "puede_ver_chat: externo nunca ve chats de tareas internas");

  await sinSesion();
}

// =====================================================================
// Vademécum Nacional Alfa Beta (20261222120000)
// =====================================================================
await hasta("coberturas_vademecum_alfabeta");
{
  const q = (sql, params) => db.query(sql, params);
  const sinSesion = () => db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  const err = (res, cod) => Boolean(res?.error && res.error.includes(cod));

  const A_ADM = "00000000-0000-0000-0000-00000000ab01";
  const A_COB = "00000000-0000-0000-0000-00000000ab02";
  const A_EMP = "00000000-0000-0000-0000-00000000ab03";
  const A_EXT = "00000000-0000-0000-0000-00000000ab04";

  await q(`grant usage on schema public to service_role;`);
  await q(`insert into auth.users (id, email) values
    ('${A_ADM}','ab_adm@portal.interno'),
    ('${A_COB}','ab_cob@portal.interno'),
    ('${A_EMP}','ab_emp@portal.interno'),
    ('${A_EXT}','ab_ext@externo.local')`);
  await q(`update public.perfiles set activo = true, rol = 'admin', gestiona_coberturas = false where id = '${A_ADM}'`);
  await q(`update public.perfiles set activo = true, gestiona_coberturas = true where id = '${A_COB}'`);
  await q(`update public.perfiles set activo = true, gestiona_coberturas = false where id = '${A_EMP}'`);
  const orgId = (await q(`insert into public.externos (nombre, activo) values ('AB_ORG_TEST', true) returning id`)).rows[0].id;
  await q(`update public.perfiles set activo = true, tipo = 'externo', externo_id = ${orgId}, gestiona_coberturas = false where id = '${A_EXT}'`);

  // 1) Privilegios de RPCs
  const rpcsServiceOnly = [
    "public.cob_alfabeta_sync_estado()",
    "public.cob_alfabeta_sync_iniciar(text, uuid, integer, integer, text, text)",
    "public.cob_alfabeta_sync_maestros(jsonb)",
    "public.cob_alfabeta_sync_lote(jsonb)",
    "public.cob_alfabeta_sync_cerrar(bigint, text, integer, integer, integer, text)",
  ];
  for (const fn of rpcsServiceOnly) {
    r = await q(`select has_function_privilege('anon', '${fn}', 'execute') a, has_function_privilege('authenticated', '${fn}', 'execute') u, has_function_privilege('service_role', '${fn}', 'execute') s`);
    ok(r.rows[0]?.a === false && r.rows[0]?.u === false && r.rows[0]?.s === true, `alfabeta: ${fn} solo service_role`);
  }

  const rpcsPortal = [
    "public.cob_alfabeta_puede_sincronizar()",
    "public.cob_alfabeta_resumen()",
    "public.cob_alfabeta_buscar(text, boolean, integer)",
    "public.cob_alfabeta_manual_iniciar(text, text)",
    "public.cob_alfabeta_manual_maestros(jsonb)",
    "public.cob_alfabeta_manual_lote(jsonb)",
    "public.cob_alfabeta_manual_cerrar(bigint, text, integer, integer, integer, text)",
  ];
  for (const fn of rpcsPortal) {
    r = await q(`select has_function_privilege('anon', '${fn}', 'execute') a, has_function_privilege('authenticated', '${fn}', 'execute') u`);
    ok(r.rows[0]?.a === false && r.rows[0]?.u === true, `alfabeta: ${fn} revocada a anon y habilitada a authenticated`);
  }

  // 2) Carga vía service_role
  const maestros = {
    monodro: [{ codigo: 101, descripcion: "amoxicilina" }, { codigo: 202, descripcion: "omeprazol" }],
    nuevadro: [{ codigo: 101, descripcion: "amoxicilina" }, { codigo: 202, descripcion: "omeprazol" }],
    forma: [{ codigo: 2, descripcion: "Comprimidos" }],
    upotenci: [{ codigo: 3, descripcion: "mg" }],
    via: [{ codigo: 2, descripcion: "Oral" }],
    laboratorio: [{ codigo: 21, descripcion: "Laboratorios Bago S.A." }],
  };
  const lote = [
    {
      nro_registro: 90001,
      troquel: "5621001",
      cod_barra: "7798011654581",
      nombre_comercial: "AMOXITRAL",
      presentacion: "500 mg comp. x 16",
      laboratorio: "Austral",
      cod_laboratorio: 20,
      monodroga_codigo: 101,
      monodroga_texto: "amoxicilina",
      drogas_texto: "amoxicilina",
      potencia: "500",
      unidad_potencia: "mg",
      forma: "Comprimidos",
      via: "Oral",
      unidades: 16,
      precio_sugerido: 28710.00,
      fecha_vigencia: "2026-12-16",
      tipo_venta: 2,
      controlado: null,
      heladera: false,
      importado: false,
      activo: true,
      drogas: [{ droga_codigo: 101, droga_texto: "amoxicilina", potencia: "500", unidad_potencia: "mg" }],
    },
    {
      nro_registro: 90002,
      troquel: "5025342",
      cod_barra: "7790375270445",
      nombre_comercial: "ULCOZOL 40",
      presentacion: "40 mg comp. x 28",
      laboratorio: "Laboratorios Bago S.A.",
      cod_laboratorio: 21,
      monodroga_codigo: 202,
      monodroga_texto: "omeprazol",
      drogas_texto: "omeprazol",
      potencia: "40",
      unidad_potencia: "mg",
      forma: "Comprimidos",
      via: "Oral",
      unidades: 28,
      precio_sugerido: 42274.57,
      fecha_vigencia: "2026-11-21",
      tipo_venta: 2,
      controlado: null,
      heladera: false,
      importado: false,
      activo: true,
      drogas: [{ droga_codigo: 202, droga_texto: "omeprazol", potencia: "40", unidad_potencia: "mg" }],
    },
    {
      nro_registro: 90003,
      troquel: "8888881",
      nombre_comercial: "MARCA AMBIGUA",
      presentacion: "10 mg comp. x 30",
      monodroga_texto: "amoxicilina",
      drogas_texto: "amoxicilina",
      activo: true,
      drogas: [],
    },
    {
      nro_registro: 90004,
      troquel: "8888882",
      nombre_comercial: "MARCA AMBIGUA",
      presentacion: "20 mg comp. x 30",
      monodroga_texto: "omeprazol",
      drogas_texto: "omeprazol",
      activo: true,
      drogas: [],
    },
  ];

  r = await como("service_role", null, "select public.cob_alfabeta_sync_iniciar('cron', null, 799, 3911, 'mensual', '20261130_TEXTO.zip') as id");
  ok(!r.error && r.rows[0]?.id > 0, "alfabeta: service_role inicia corrida sync");
  const syncId = r.rows[0]?.id;

  r = await como("service_role", null, "select public.cob_alfabeta_sync_maestros($1::jsonb) as n", [JSON.stringify(maestros)]);
  ok(!r.error && r.rows[0]?.n === 4, "alfabeta: service_role importa maestros (monodro + nuevadro)");

  r = await como("service_role", null, "select public.cob_alfabeta_sync_lote($1::jsonb) as res", [JSON.stringify(lote)]);
  ok(!r.error && r.rows[0]?.res?.productos === 4, "alfabeta: service_role importa lote de productos");

  r = await como("service_role", null, "select public.cob_alfabeta_sync_cerrar($1::bigint, 'ok', 4, 4, 0, null)", [syncId]);
  ok(!r.error, "alfabeta: service_role cierra corrida sync");

  r = await como("service_role", null, "select public.cob_alfabeta_sync_estado() as e");
  ok(!r.error && r.rows[0]?.e?.total_productos === 4 && r.rows[0]?.e?.ultima_edicion_mensual === 799 && r.rows[0]?.e?.ultimo_alfabeta_id === 3911,
    "alfabeta: estado sync refleja totales, edición y último id");

  // 3) Permisos de lectura y escritura para roles no autorizados vs gestiona_coberturas
  r = await como("anon", null, "select * from public.cob_alfabeta_productos");
  ok(!!r.error, "alfabeta: anon no lee productos");
  r = await usuario(A_EMP, "select * from public.cob_alfabeta_productos");
  ok(!r.error && r.rows.length === 0, "alfabeta: empleado sin permiso lee 0 productos");
  r = await usuario(A_EXT, "select * from public.cob_alfabeta_productos");
  ok(!r.error && r.rows.length === 0, "alfabeta: externo lee 0 productos");
  r = await usuario(A_ADM, "select * from public.cob_alfabeta_productos");
  ok(!r.error && r.rows.length === 0, "alfabeta: admin sin gestiona_coberturas lee 0 productos");
  r = await usuario(A_EMP, "select public.cob_alfabeta_buscar('amox', true, 10)");
  ok(err(r, "no_autorizado"), "alfabeta: empleado sin permiso no busca");
  r = await usuario(A_EXT, "select public.cob_alfabeta_resumen()");
  ok(err(r, "no_autorizado"), "alfabeta: externo no ve resumen");
  r = await usuario(A_COB, "select public.cob_alfabeta_sync_estado()");
  ok(!!r.error, "alfabeta: usuario de coberturas no ejecuta sync_estado (solo service_role)");

  r = await usuario(A_COB, "select public.cob_alfabeta_puede_sincronizar() as ok");
  ok(!r.error && r.rows[0]?.ok === true, "alfabeta: usuario de coberturas puede sincronizar");
  r = await usuario(A_EMP, "select public.cob_alfabeta_puede_sincronizar() as ok");
  ok(!r.error && r.rows[0]?.ok === false, "alfabeta: empleado común no puede sincronizar");
  r = await usuario(A_COB, "select * from public.cob_alfabeta_buscar('omeprazol', true, 10)");
  ok(!r.error && r.rows.some((x) => x.nro_registro === 90002), "alfabeta: búsqueda por monodroga devuelve ULCOZOL 40");
  r = await usuario(A_COB, "select * from public.cob_alfabeta_buscar('5621001', true, 10)");
  ok(!r.error && r.rows.length === 1 && r.rows[0].nro_registro === 90001, "alfabeta: búsqueda por troquel devuelve AMOXITRAL");
  r = await usuario(A_COB, "select public.cob_alfabeta_resumen() as res");
  ok(!r.error && r.rows[0]?.res?.total_productos === 4 && r.rows[0]?.res?.total_monodrogas === 2, "alfabeta: resumen devuelve conteos correctos");

  // 4) Vínculo en cob_drogas actualiza precio_guia SIN pisar recupero_sur
  const drogaId = (await usuario(A_COB, "select public.cob_guardar_droga(null, $1::jsonb) as id", [JSON.stringify({
    nombre: "Omeprazol AlfaTest",
    presentacion: "40 mg comp x 28",
    recupero_sur: "si",
    permite_alternativo: false,
    precio_guia: 10000,
    precio_mis_validaciones: 9500,
    activo: true,
    alfabeta_registro: 90002,
  })])).rows[0]?.id;
  ok(drogaId > 0, "alfabeta: cob_guardar_droga acepta alfabeta_registro válido");

  r = await usuario(A_COB, "select public.cob_guardar_droga(null, $1::jsonb)", [JSON.stringify({
    nombre: "Droga Inválida",
    recupero_sur: "no",
    alfabeta_registro: 999999,
  })]);
  ok(err(r, "alfabeta_no_encontrado"), "alfabeta: cob_guardar_droga rechaza alfabeta_registro inexistente");

  const lotePrecio = [{ ...lote[1], precio_sugerido: 45000.00 }];
  r = await como("service_role", null, "select public.cob_alfabeta_sync_lote($1::jsonb) as res", [JSON.stringify(lotePrecio)]);
  ok(!r.error && r.rows[0]?.res?.precios_actualizados === 1, "alfabeta: lote actualiza precio_guia en cob_drogas vinculada");
  const dCheck = (await q(`select precio_guia, recupero_sur, permite_alternativo, precio_mis_validaciones from public.cob_drogas where id = ${drogaId}`)).rows[0];
  ok(Number(dCheck.precio_guia) === 45000 && dCheck.recupero_sur === "si" && dCheck.permite_alternativo === false && Number(dCheck.precio_mis_validaciones) === 9500,
    "alfabeta: actualiza precio_guia sin pisar recupero_sur, permite_alternativo ni precio_mis_validaciones");

  // 5) Resolución de marca comercial y troquel en control de droga
  r = await q("select private.cob_alfabeta_resolver_texto('AMOXITRAL 500 mg comp. x 16') as t");
  ok(!r.error && r.rows[0]?.t === "amoxicilina 500 mg comp. x 16", "alfabeta: resuelve marca comercial conservando dosis/forma (" + r.rows[0]?.t + ")");
  r = await q("select private.cob_alfabeta_resolver_texto('5621001') as t");
  ok(!r.error && (r.rows[0]?.t ?? "").startsWith("amoxicilina"), "alfabeta: resuelve troquel exacto (" + r.rows[0]?.t + ")");
  r = await q("select private.cob_alfabeta_resolver_texto('MARCA AMBIGUA 10 mg') as t");
  ok(!r.error && r.rows[0]?.t === null, "alfabeta: no inventa cuando una marca tiene drogas ambiguas");

  // 6) Control de droga real contra solicitud autorizada (marca comercial en ítem vs genérico en formulario)
  const afId = (await q(`insert into public.cob_afiliados (dni, apellido_nombre, circuito, activo) values ('39111222', 'Afiliado AlfaTest', 'estandar', true) returning id`)).rows[0].id;
  const formCronId = (await q(`insert into public.cob_formularios_cronicidad (afiliado_id, fecha, cargado_por, cargado_por_nombre) values (${afId}, current_date, '${A_COB}', 'Operador') returning id`)).rows[0].id;
  const solId = (await q(`insert into public.cob_formularios_solicitudes (afiliado_id, estado, cargado_por, cargado_por_nombre)
    values (${afId}, 'pendiente', '${A_COB}', 'Operador') returning id`)).rows[0].id;
  await q(`insert into public.cob_formularios_medicamentos (solicitud_id, orden, nombre_generico, presentacion, dosis_diaria, cambio_dosis, posologia, concentracion_valor, concentracion_unidad)
    values (${solId}, 1, 'Amoxicilina', '500 mg comp', '1 cada 8 hs', false, '1 comprimido cada 8 horas', 500, 'mg')`);
  await q(`update public.cob_formularios_solicitudes set estado = 'autorizado', decidido_por = '${A_ADM}', decidido_por_nombre = 'Medico', decidido_en = now(), formulario_id = ${formCronId} where id = ${solId}`);

  const buscarMarca = (await q(`select * from private.cob_control_buscar(${solId}, 'AMOXITRAL 500 mg comp.')`)).rows[0];
  ok(buscarMarca?.resultado === "igual", "alfabeta: cob_control_buscar autoriza marca comercial AMOXITRAL 500 mg contra Amoxicilina 500 mg (" + buscarMarca?.resultado + ")");
  const buscarOtra = (await q(`select * from private.cob_control_buscar(${solId}, 'AMOXITRAL 1 g comp.')`)).rows[0];
  ok(buscarOtra?.resultado === "otra_presentacion", "alfabeta: cob_control_buscar detecta otra_presentacion para AMOXITRAL 1 g vs 500 mg (" + buscarOtra?.resultado + ")");

  // 7) Flujo manual desde portal
  r = await usuario(A_COB, "select public.cob_alfabeta_manual_iniciar('diario', 'manual_test.zip') as id");
  ok(!r.error && r.rows[0]?.id > 0, "alfabeta: usuario de coberturas puede iniciar importación manual");
  const mId = r.rows[0]?.id;
  r = await usuario(A_COB, "select public.cob_alfabeta_manual_cerrar($1::bigint, 'ok', 0, 0, 0, null)", [mId]);
  ok(!r.error, "alfabeta: usuario de coberturas cierra su importación manual");

  await sinSesion();
}

// =====================================================================
// Inasistencias: el empleado avisa que falta y sube certificados (datos de
// salud: solo el dueño y los admins). Tablas, bucket privado "certificados",
// RPC de todo el ciclo, superposición para Presencia, push acotado, timbre y
// prefijo de avisos_leidos. Todo inventado.
// =====================================================================
await hasta("inasistencias");
await sinSesion();
try {
  const I = {
    adm: "00000000-0000-0000-1a5a-000000000001", // admin
    adm2: "00000000-0000-0000-1a5a-000000000002", // otro admin
    emp: "00000000-0000-0000-1a5a-000000000003", // empleado dueño
    emp2: "00000000-0000-0000-1a5a-000000000004", // otro empleado
    inac: "00000000-0000-0000-1a5a-000000000005", // empleado inactivo
    ext: "00000000-0000-0000-1a5a-000000000006", // externo activo
    admInac: "00000000-0000-0000-1a5a-000000000007", // admin inactivo
    emp3: "00000000-0000-0000-1a5a-000000000008", // para fechas límite
  };
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${I.adm}','ina.admin@portal.interno','{"nombre":"Ada Admin Ina"}'),
      ('${I.adm2}','ina.admin2@portal.interno','{"nombre":"Abel Admin Ina"}'),
      ('${I.emp}','ina.emp@portal.interno','{"nombre":"Emma Empleada Ina"}'),
      ('${I.emp2}','ina.emp2@portal.interno','{"nombre":"Eloy Empleado Ina"}'),
      ('${I.inac}','ina.inac@portal.interno','{"nombre":"Irma Inactiva Ina"}'),
      ('${I.ext}','ina.ext@portal.interno','{"nombre":"Xavi Externo Ina"}'),
      ('${I.admInac}','ina.admin.inac@portal.interno','{"nombre":"Alda Admin Inactiva Ina"}'),
      ('${I.emp3}','ina.emp3@portal.interno','{"nombre":"Enzo Empleado Ina"}');
    update public.perfiles set activo = true
     where id in ('${I.adm}','${I.adm2}','${I.emp}','${I.emp2}','${I.ext}','${I.emp3}');
    update public.perfiles set rol = 'admin' where id in ('${I.adm}','${I.adm2}','${I.admInac}');
    insert into public.externos (nombre) values ('Externa Inasistencias');
    update public.perfiles
       set tipo = 'externo', externo_id = (select id from public.externos where nombre = 'Externa Inasistencias')
     where id = '${I.ext}';
    delete from realtime.messages;
  `);

  const dia = async (n) =>
    (await q("select (((now() at time zone 'America/Argentina/Buenos_Aires')::date) + $1::int)::text as d", [n])).rows[0]?.d;
  const AV = "select public.avisar_inasistencia($1::uuid, $2::date, $3::date, $4::text, $5::text, $6::jsonb) as id";
  const AGREGAR = "select public.agregar_certificado_inasistencia($1::bigint, $2::jsonb)";
  const RESOLVER = "select public.resolver_inasistencia($1::bigint, $2::text, $3::text)";
  const PEDIR = "select public.pedir_certificado_inasistencia($1::bigint)";
  const CANCELAR = "select public.cancelar_inasistencia($1::bigint, $2::text)";
  const DIAS = "select perfil_id, desde::text as desde, hasta::text as hasta, estado from public.inasistencias_dias($1::date, $2::date)";
  const SUSC = "select * from public.inasistencia_suscripciones($1::bigint)";
  const SUBIR_CE = "insert into storage.objects (bucket_id, name, metadata) values ('certificados', $1, $2::jsonb) returning name";
  const VER_CE = "select name from storage.objects where bucket_id = 'certificados' and name = $1";
  const avisar = (uid, perfil, d, h, motivo = "enfermedad", com = null, arch = []) =>
    usuario(uid, AV, [perfil, d, h, motivo, com, JSON.stringify(arch)]);
  const ids = (r) => r.rows[0]?.id;
  const nuevo = async (uid, d, h, motivo = "enfermedad", com = null, arch = [], perfil = null) =>
    Number(ids(await avisar(uid, perfil, d, h, motivo, com, arch)));
  const fila = async (id) => (await q("select * from public.inasistencias where id = $1", [id])).rows[0];
  const tipos = async (id) =>
    (await q("select tipo from public.inasistencia_eventos where inasistencia_id = $1 order by id", [id])).rows.map((x) => x.tipo).join(",");
  const libre = (uid) => q("update public.inasistencias set estado = 'cancelada' where perfil_id = $1", [uid]);
  const rutaCe = (uid, ext = "pdf") => `${uid}/${UA()}.${ext}`;
  const subirCe = async (uid, ext = "pdf", mime = "application/pdf", size = 2000) => {
    const nombre = rutaCe(uid, ext);
    const res = await usuario(uid, SUBIR_CE, [nombre, meta(mime, size)]);
    return res.error ? null : nombre;
  };
  const arch = (ruta, nombre = "certificado.pdf", mime = "application/pdf") => ({ ruta, nombre, mime });
  const nombresDe = (r) => r.rows.map((x) => x.name);
  const nFilas = async (uid, tabla) => {
    const res = await usuario(uid, `select count(*)::int as n from public.${tabla}`);
    return res.error ? -1 : res.rows[0]?.n;
  };
  const HOY = await dia(0);
  const denegado = (res) => /permission denied/.test(res?.error ?? "");
  let r;

  // ---- 1) Estructura -------------------------------------------------
  r = await q(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relname in ('inasistencias', 'inasistencia_archivos', 'inasistencia_eventos')`);
  ok(r.rows.length === 3 && r.rows.every((x) => x.relrowsecurity), "inasistencias: las tres tablas existen con RLS activo");
  r = await q(`select count(*)::int n from pg_policies
                where schemaname = 'public' and tablename in ('inasistencias', 'inasistencia_archivos', 'inasistencia_eventos')
                  and cmd <> 'SELECT'`);
  ok(!r.error && r.rows[0]?.n === 0 && (await nFilas(I.adm, "inasistencias")) >= 0, "inasistencias: las tres tablas solo tienen políticas de lectura");
  for (const tabla of ["inasistencias", "inasistencia_archivos", "inasistencia_eventos"]) {
    r = await usuario(I.adm, `insert into public.${tabla} default values`);
    ok(denegado(r), `inasistencias: ${tabla} no se escribe directo ni siendo admin`);
  }
  r = await q("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'certificados'");
  ok(r.rows.length === 1 && r.rows[0].public === false && Number(r.rows[0].file_size_limit) === 4194304
    && [...r.rows[0].allowed_mime_types].sort().join() === "application/pdf,image/jpeg,image/png,image/webp",
  "bucket certificados: privado, 4 MB, solo JPG, PNG, WebP y PDF");
  const FIRMAS = [
    "public.avisar_inasistencia(uuid,date,date,text,text,jsonb)",
    "public.agregar_certificado_inasistencia(bigint,jsonb)",
    "public.resolver_inasistencia(bigint,text,text)",
    "public.pedir_certificado_inasistencia(bigint)",
    "public.cancelar_inasistencia(bigint,text)",
    "public.inasistencias_dias(date,date)",
    "public.inasistencia_suscripciones(bigint)",
  ];
  const permisos = [];
  for (const f of FIRMAS) {
    r = await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') u,
                        p.prosecdef, p.proconfig
                   from pg_proc p where p.oid = '${f}'::regprocedure`);
    permisos.push(!r.error && r.rows[0]?.a === false && r.rows[0]?.u === true && r.rows[0]?.prosecdef === true
      && (r.rows[0]?.proconfig ?? []).some((c) => c === 'search_path=""' || c === "search_path="));
  }
  ok(permisos.length === 7 && permisos.every(Boolean), "inasistencias: las 7 RPC son security definer con search_path vacío, sin anon y con authenticated");
  r = await q("select pg_get_function_result('public.inasistencias_dias(date,date)'::regprocedure) as t");
  ok(!r.error && r.rows[0]?.t === "TABLE(perfil_id uuid, desde date, hasta date, estado text)", "inasistencias_dias solo devuelve persona, fechas y estado (nunca motivo, comentario ni archivos)");
  r = await q("select prosrc from pg_proc where oid = 'public.avisar_inasistencia(uuid,date,date,text,text,jsonb)'::regprocedure");
  ok(!r.error && /pg_advisory_xact_lock/.test(r.rows[0]?.prosrc ?? ""), "avisar_inasistencia toma el candado por persona antes de controlar la superposición");

  // ---- 2) Quién puede avisar ----------------------------------------
  const d1 = await dia(3);
  const d2 = await dia(4);
  r = await avisar(I.emp, null, d1, d2, "enfermedad", "Gripe");
  const A1 = Number(ids(r));
  ok(!r.error && A1 > 0, "avisar: un empleado se avisa a sí mismo (p_perfil nulo)");
  let f = await fila(A1);
  ok(f?.perfil_id === I.emp && f?.estado === "avisada" && f?.cargada_por === I.emp && f?.motivo === "enfermedad" && f?.comentario === "Gripe"
    && f?.certificado_pedido_en === null && f?.resuelta_por === null && f?.cargada_por_nombre === "Emma Empleada Ina",
  "avisar: queda avisada, con su dueño, quien la cargó y el comentario");
  ok((await tipos(A1)) === "avisada", "avisar: deja el evento 'avisada'");
  r = await avisar(I.emp2, I.emp2, d1, d2);
  ok(!r.error && ids(r) > 0, "avisar: indicar el propio perfil es lo mismo que dejarlo nulo");
  await libre(I.emp2);
  r = await avisar(I.emp2, I.emp, await dia(10), await dia(11));
  ok(A1 > 0 && err(r, "no_autorizado"), "avisar: un empleado no avisa por otro");
  r = await avisar(I.ext, null, d1, d2);
  ok(A1 > 0 && err(r, "no_autorizado"), "avisar: un externo no avisa");
  r = await avisar(I.inac, null, d1, d2);
  ok(A1 > 0 && err(r, "no_autorizado"), "avisar: un empleado inactivo no avisa");
  r = await avisar(I.admInac, null, d1, d2);
  ok(A1 > 0 && err(r, "no_autorizado"), "avisar: un admin inactivo no avisa");
  r = await como("anon", null, AV, [null, d1, d2, "enfermedad", null, "[]"]);
  ok(denegado(r), "avisar: anon denegado");
  await sinSesion();
  r = await q(AV, [null, d1, d2, "enfermedad", null, "[]"]);
  ok(A1 > 0 && err(r, "no_autorizado"), "avisar: sin sesión no_autorizado");

  const dA = await dia(20);
  const dB = await dia(21);
  r = await avisar(I.adm, I.emp2, dA, dB, "turno_medico");
  const A2 = Number(ids(r));
  f = await fila(A2);
  ok(!r.error && A2 > 0 && f?.perfil_id === I.emp2 && f?.cargada_por === I.adm && f?.cargada_por_nombre === "Ada Admin Ina",
  "avisar: un admin carga por otro y queda quién lo cargó");
  r = await q("select autor_id from public.inasistencia_eventos where inasistencia_id = $1", [A2]);
  ok(r.rows.length === 1 && r.rows[0].autor_id === I.adm, "avisar: el evento 'avisada' lleva al admin como autor");
  for (const [quien, p] of [["inactiva", I.inac], ["externa", I.ext], ["inexistente", "00000000-0000-0000-1a5a-0000000000ff"], ["admin inactivo", I.admInac]]) {
    r = await avisar(I.adm, p, await dia(30), await dia(31));
    ok(A2 > 0 && err(r, "persona_invalida"), `avisar: un admin no carga por una persona ${quien} (persona_invalida)`);
  }

  // ---- 3) Fechas ------------------------------------------------------
  const intentarFechas = async (d, h, motivo = "enfermedad") => avisar(I.emp3, null, d, h, motivo);
  for (const [que, d, h] of [
    ["desde nulo", null, HOY], ["hasta nulo", HOY, null], ["hasta antes que desde", await dia(5), await dia(4)],
    ["desde 31 días atrás", await dia(-31), await dia(-30)], ["hasta a 366 días", await dia(360), await dia(366)],
    ["61 días", await dia(10), await dia(70)],
  ]) {
    r = await intentarFechas(d, h);
    ok(A1 > 0 && err(r, "fechas_invalidas"), `avisar: ${que} da fechas_invalidas`);
  }
  for (const [que, d, h] of [
    ["un solo día", await dia(40), await dia(40)], ["desde 30 días atrás", await dia(-30), await dia(-30)],
    ["hasta a 365 días", await dia(365), await dia(365)], ["60 días justos", await dia(100), await dia(159)],
  ]) {
    r = await intentarFechas(d, h);
    ok(!r.error && ids(r) > 0, `avisar: ${que} se acepta`);
    await libre(I.emp3);
  }

  // ---- 4) Motivo y comentario ----------------------------------------
  const MOTIVOS = ["enfermedad", "turno_medico", "familiar_enfermo", "examen", "tramite", "mudanza", "fallecimiento_familiar", "otro"];
  const aceptados = [];
  for (const m of MOTIVOS) {
    r = await avisar(I.emp3, null, await dia(50), await dia(51), m, "Detalle del motivo");
    aceptados.push(!r.error && ids(r) > 0);
    await libre(I.emp3);
  }
  ok(aceptados.length === 8 && aceptados.every(Boolean), "avisar: acepta los 8 motivos de la lista");
  for (const m of ["vacaciones", "", null, "ENFERMEDAD", "enfermedad ", "turno medico"]) {
    r = await avisar(I.emp3, null, await dia(50), await dia(51), m);
    ok(A1 > 0 && err(r, "motivo_invalido"), `avisar: el motivo ${JSON.stringify(m)} da motivo_invalido`);
  }
  for (const com of [null, "", "  ", "ab", " ab "]) {
    r = await avisar(I.emp3, null, await dia(50), await dia(51), "otro", com);
    ok(A1 > 0 && err(r, "comentario_obligatorio"), `avisar: 'otro' con comentario ${JSON.stringify(com)} da comentario_obligatorio`);
  }
  r = await avisar(I.emp3, null, await dia(50), await dia(51), "otro", "abc");
  ok(!r.error && ids(r) > 0, "avisar: 'otro' con 3 caracteres alcanza");
  await libre(I.emp3);
  r = await avisar(I.emp3, null, await dia(50), await dia(51), "examen", null);
  ok(!r.error && ids(r) > 0 && (await fila(Number(ids(r))))?.comentario === null, "avisar: sin 'otro' el comentario es opcional y queda nulo");
  await libre(I.emp3);
  r = await avisar(I.emp3, null, await dia(50), await dia(51), "examen", "x".repeat(501));
  ok(A1 > 0 && err(r, "comentario_largo"), "avisar: 501 caracteres dan comentario_largo aunque no sea 'otro'");
  r = await avisar(I.emp3, null, await dia(50), await dia(51), "otro", "x".repeat(501));
  ok(A1 > 0 && err(r, "comentario_largo"), "avisar: 501 caracteres dan comentario_largo también con 'otro'");
  r = await avisar(I.emp3, null, await dia(50), await dia(51), "examen", "x".repeat(500));
  ok(!r.error && ids(r) > 0, "avisar: 500 caracteres se aceptan");
  await libre(I.emp3);
  r = await q(`insert into public.inasistencias (perfil_id, desde, hasta, motivo, comentario, estado, cargada_por, cargada_por_nombre)
               values ($1, current_date, current_date, 'otro', null, 'avisada', $1, 'x') returning id`, [I.emp3]);
  ok(A1 > 0 && /check/.test(r.error ?? ""), "inasistencias: la tabla misma exige comentario con 'otro'");
  r = await q(`insert into public.inasistencias (perfil_id, desde, hasta, motivo, estado, cargada_por, cargada_por_nombre)
               values ($1, current_date + 2, current_date, 'examen', 'avisada', $1, 'x') returning id`, [I.emp3]);
  ok(A1 > 0 && /check/.test(r.error ?? ""), "inasistencias: la tabla misma exige hasta >= desde");
  r = await q(`insert into public.inasistencias (perfil_id, desde, hasta, motivo, estado, cargada_por, cargada_por_nombre)
               values ($1, current_date, current_date, 'examen', 'no_justificada', $1, 'x') returning id`, [I.emp3]);
  ok(A1 > 0 && /check/.test(r.error ?? ""), "inasistencias: la tabla misma ata el estado resuelto a quién y cuándo lo resolvió");

  // ---- 5) Superposición ----------------------------------------------
  const base = await dia(200);
  const s1 = await nuevo(I.emp3, base, await dia(204));
  ok(s1 > 0, "superposición: el primer aviso entra");
  for (const [que, d, h] of [
    ["mismo rango", base, await dia(204)], ["adentro", await dia(201), await dia(202)],
    ["toca el último día", await dia(204), await dia(206)], ["toca el primer día", await dia(198), base],
    ["lo cubre", await dia(190), await dia(210)],
  ]) {
    r = await avisar(I.emp3, null, d, h);
    ok(s1 > 0 && err(r, "fechas_superpuestas"), `superposición: ${que} da fechas_superpuestas`);
  }
  r = await avisar(I.adm, I.emp3, await dia(202), await dia(203));
  ok(s1 > 0 && err(r, "fechas_superpuestas"), "superposición: un admin tampoco carga por encima de un aviso de esa persona");
  const s2 = await nuevo(I.emp3, await dia(205), await dia(206));
  ok(s2 > 0, "superposición: el día siguiente no se pisa");
  r = await avisar(I.emp, null, base, await dia(204));
  ok(!r.error && ids(r) > 0, "superposición: otra persona puede avisar las mismas fechas");
  await libre(I.emp);
  await usuario(I.adm, RESOLVER, [s1, "justificada", null]);
  r = await avisar(I.emp3, null, base, base);
  ok(s1 > 0 && err(r, "fechas_superpuestas"), "superposición: una justificada sigue bloqueando las fechas");
  await usuario(I.adm, RESOLVER, [s1, "no_justificada", "Sin respaldo"]);
  r = await avisar(I.emp3, null, base, base);
  ok(s1 > 0 && err(r, "fechas_superpuestas"), "superposición: una no justificada sigue bloqueando las fechas");
  await usuario(I.adm, CANCELAR, [s1, "Duplicada"]);
  r = await avisar(I.emp3, null, base, await dia(204));
  ok(s1 > 0 && !r.error && ids(r) > 0, "superposición: una cancelada no bloquea las fechas");
  await libre(I.emp3);

  // ---- 6) Archivos al avisar -----------------------------------------
  const rutaOk = await subirCe(I.emp);
  ok(!!rutaOk, "storage: un empleado sube un PDF a su carpeta");
  const dF = await dia(60);
  for (const [que, lista] of [
    ["algo que no es una lista", { ruta: rutaOk }],
    ["un elemento que no es objeto", ["x"]],
    ["una clave de más", [{ ...arch(rutaOk), extra: 1 }]],
    ["sin nombre", [{ ruta: rutaOk, mime: "application/pdf" }]],
    ["una ruta que no tiene la forma", [arch("cualquier/cosa.pdf")]],
    ["una extensión que no es", [arch(`${I.emp}/${UA()}.exe`)]],
    ["un tipo que no coincide con la extensión", [arch(rutaOk, "c.pdf", "image/png")]],
  ]) {
    r = await usuario(I.emp, AV, [null, dF, dF, "enfermedad", null, JSON.stringify(lista)]);
    ok(!!rutaOk && err(r, "archivos_invalidos"), `avisar: ${que} da archivos_invalidos`);
  }
  r = await avisar(I.emp, null, dF, dF, "enfermedad", null, [arch(rutaCe(I.emp))]);
  ok(!!rutaOk && err(r, "archivo_no_encontrado"), "avisar: un archivo que no se subió da archivo_no_encontrado");
  const rutaDeOtro = await subirCe(I.emp2);
  r = await avisar(I.emp, null, dF, dF, "enfermedad", null, [arch(rutaDeOtro)]);
  ok(!!rutaOk && !!rutaDeOtro && err(r, "archivo_no_encontrado"), "avisar: un archivo subido por otra persona da archivo_no_encontrado");
  const rutaPng = await subirCe(I.emp, "png", "image/jpeg");
  r = await avisar(I.emp, null, dF, dF, "enfermedad", null, [arch(rutaPng, "foto.png", "image/png")]);
  ok(!!rutaPng && err(r, "archivos_invalidos"), "avisar: si el tipo declarado no es el del archivo subido, archivos_invalidos");
  const rutaGrande = await subirCe(I.emp, "pdf", "application/pdf", 4194305);
  r = await avisar(I.emp, null, dF, dF, "enfermedad", null, [arch(rutaGrande)]);
  ok(!!rutaGrande && err(r, "archivo_grande"), "avisar: más de 4 MB da archivo_grande");
  const rutaJusta = await subirCe(I.emp, "pdf", "application/pdf", 4194304);
  r = await avisar(I.emp, null, dF, dF, "enfermedad", null, [arch(rutaOk, "  Cert\u0001/medico\\1.pdf  "), arch(rutaJusta, "justo.pdf")]);
  const A3 = Number(ids(r));
  ok(!r.error && A3 > 0, "avisar: con dos archivos (uno de 4 MB justos) se acepta");
  r = await q("select ruta, nombre, mime, bytes, subido_por from public.inasistencia_archivos where inasistencia_id = $1 order by bytes", [A3]);
  ok(r.rows.length === 2 && r.rows[0].ruta === rutaOk && r.rows[0].bytes === 2000 && r.rows[0].subido_por === I.emp
    && r.rows[0].nombre === "Certmedico1.pdf" && r.rows[1].bytes === 4194304,
  "avisar: guarda ruta, tamaño real, quién subió y el nombre sin controles ni barras");
  ok((await tipos(A3)) === "avisada", "avisar: con archivos igual deja un solo evento 'avisada'");
  await libre(I.emp);
  r = await avisar(I.emp, null, await dia(61), await dia(61), "enfermedad", null, [arch(rutaOk)]);
  ok(!!rutaOk && err(r, "archivo_usado"), "avisar: un archivo ya usado da archivo_usado");
  const repetida = await subirCe(I.emp);
  r = await avisar(I.emp, null, await dia(62), await dia(62), "enfermedad", null, [arch(repetida), arch(repetida)]);
  ok(!!repetida && err(r, "archivo_usado"), "avisar: el mismo archivo dos veces en una lista da archivo_usado");
  const seis = [];
  for (let i = 0; i < 6; i++) seis.push(arch(await subirCe(I.emp), `c${i}.pdf`));
  r = await avisar(I.emp, null, await dia(63), await dia(63), "enfermedad", null, seis);
  ok(seis.every((x) => x.ruta) && err(r, "demasiados_archivos"), "avisar: 6 archivos dan demasiados_archivos");
  r = await avisar(I.emp, null, await dia(63), await dia(63), "enfermedad", null, seis.slice(0, 5));
  const A4 = Number(ids(r));
  ok(!r.error && A4 > 0 && (await q("select count(*)::int n from public.inasistencia_archivos where inasistencia_id = $1", [A4])).rows[0]?.n === 5,
  "avisar: 5 archivos se aceptan");
  r = await avisar(I.emp, null, await dia(64), await dia(64), "enfermedad", null, seis.slice(0, 1));
  ok(A4 > 0 && err(r, "archivo_usado"), "avisar: un archivo de otro aviso da archivo_usado");
  await libre(I.emp);

  // ---- 7) Storage: quién sube y quién lee -----------------------------
  const rutaAdm = await subirCe(I.adm, "jpg", "image/jpeg");
  ok(!!rutaAdm, "storage: un admin sube a su propia carpeta");
  for (const [quien, uid] of [["un empleado", I.emp], ["un admin", I.adm]]) {
    const n = rutaCe(I.emp2);
    r = await usuario(uid, SUBIR_CE, [n, meta("application/pdf")]);
    ok(!!rutaOk && !!rutaAdm && /row-level security/.test(r.error ?? ""), `storage: ${quien} no sube a la carpeta de otra persona`);
  }
  for (const [que, n] of [
    ["una ruta sin carpeta", `${UA()}.pdf`], ["una extensión que no es", `${I.emp}/${UA()}.exe`],
    ["un nombre que no es uuid", `${I.emp}/certificado.pdf`], ["una subcarpeta de más", `${I.emp}/x/${UA()}.pdf`],
    ["un svg", `${I.emp}/${UA()}.svg`], ["una extensión en mayúsculas", `${I.emp}/${UA()}.PDF`],
  ]) {
    r = await usuario(I.emp, SUBIR_CE, [n, meta("application/pdf")]);
    ok(!!rutaOk && /row-level security/.test(r.error ?? ""), `storage: no sube ${que}`);
  }
  for (const ext of ["jpg", "png", "webp", "pdf"]) {
    r = await usuario(I.emp, SUBIR_CE, [rutaCe(I.emp, ext), meta("application/pdf")]);
    ok(!r.error, `storage: acepta la extensión ${ext}`);
  }
  for (const [quien, uid] of [["un externo", I.ext], ["un inactivo", I.inac], ["un admin inactivo", I.admInac]]) {
    r = await usuario(uid, SUBIR_CE, [rutaCe(uid), meta("application/pdf")]);
    ok(!!rutaOk && /row-level security/.test(r.error ?? ""), `storage: ${quien} no sube nada ni a su carpeta`);
  }
  r = await como("anon", null, SUBIR_CE, [rutaCe(I.emp), meta("application/pdf")]);
  ok(!!rutaOk && !!r.error, "storage: anon no sube");
  r = await usuario(I.emp, "update storage.objects set name = $2 where bucket_id = 'certificados' and name = $1 returning name", [rutaOk, rutaCe(I.emp)]);
  const r2 = await usuario(I.emp, "delete from storage.objects where bucket_id = 'certificados' and name = $1 returning name", [rutaOk]);
  ok(!!rutaOk && !r.error && r.rows.length === 0 && !r2.error && r2.rows.length === 0 && (await usuario(I.emp, VER_CE, [rutaOk])).rows.length === 1,
  "storage: un archivo subido no se pisa ni se borra (sin políticas de update ni delete)");

  // Leer: A3 (con rutaOk) es de emp; A2 la cargó un admin con un archivo del admin para emp2.
  const rutaCargada = await subirCe(I.adm, "pdf", "application/pdf", 3000);
  const rutaSinUsar = await subirCe(I.emp);
  const A5 = await nuevo(I.adm, await dia(70), await dia(70), "enfermedad", null, [arch(rutaCargada)], I.emp2);
  ok(A5 > 0, "avisar: un admin carga por otro con un archivo de su propia carpeta");
  ok((await usuario(I.emp, VER_CE, [rutaOk])).rows.length === 1, "storage: el dueño lee un archivo registrado en su aviso");
  ok((await usuario(I.adm, VER_CE, [rutaOk])).rows.length === 1 && (await usuario(I.adm2, VER_CE, [rutaOk])).rows.length === 1,
    "storage: todos los admins leen un archivo registrado");
  ok((await usuario(I.emp2, VER_CE, [rutaCargada])).rows.length === 1, "storage: el dueño lee el archivo que subió el admin por él");
  ok((await usuario(I.emp, VER_CE, [rutaOk])).rows.length === 1 && !(await usuario(I.emp2, VER_CE, [rutaOk])).error
    && (await usuario(I.emp2, VER_CE, [rutaOk])).rows.length === 0, "storage: otro empleado no lee el archivo de un aviso ajeno");
  ok((await usuario(I.emp, VER_CE, [rutaOk])).rows.length === 1 && (await usuario(I.ext, VER_CE, [rutaOk])).rows.length === 0
    && !(await usuario(I.ext, VER_CE, [rutaOk])).error, "storage: un externo no lee nada");
  ok((await usuario(I.emp, VER_CE, [rutaOk])).rows.length === 1 && (await usuario(I.inac, VER_CE, [rutaOk])).rows.length === 0
    && (await usuario(I.admInac, VER_CE, [rutaOk])).rows.length === 0, "storage: ni un inactivo ni un admin inactivo leen nada");
  ok((await usuario(I.emp, VER_CE, [rutaSinUsar])).rows.length === 1, "storage: quien subió un archivo todavía sin registrar puede leerlo");
  ok((await usuario(I.emp, VER_CE, [rutaSinUsar])).rows.length === 1 && (await usuario(I.adm, VER_CE, [rutaSinUsar])).rows.length === 0
    && (await usuario(I.emp2, VER_CE, [rutaSinUsar])).rows.length === 0, "storage: un archivo sin registrar de otra persona no lo lee nadie más (ni un admin)");
  r = await como("anon", null, VER_CE, [rutaOk]);
  ok(!!rutaOk && (!r.error ? r.rows.length === 0 : true) && (await usuario(I.emp, VER_CE, [rutaOk])).rows.length === 1, "storage: anon no lee");
  await libre(I.emp2);
  // Quien subió un archivo ya registrado y deja de ser admin no lo sigue leyendo: lo registrado solo lo lee quien ve el aviso.
  await sinSesion();
  await q("update public.perfiles set rol = 'usuario' where id = $1", [I.adm]);
  r = await usuario(I.adm, VER_CE, [rutaCargada]);
  const quedaLeyendo = !r.error && r.rows.length === 1;
  await sinSesion();
  await q("update public.perfiles set rol = 'admin' where id = $1", [I.adm]);
  ok(A5 > 0 && !quedaLeyendo && (await usuario(I.adm, VER_CE, [rutaCargada])).rows.length === 1,
    "storage: un admin que cargó un certificado por otra persona y deja de ser admin ya no lo lee");

  // ---- 8) Lectura de las tablas --------------------------------------
  const TABLAS = ["inasistencias", "inasistencia_archivos", "inasistencia_eventos"];
  for (const t of TABLAS) {
    const total = (await q(`select count(*)::int n from public.${t}`)).rows[0]?.n;
    const propios = (await q(`select count(*)::int n from public.${t} x where ${t === "inasistencias" ? "x.perfil_id" : "(select i.perfil_id from public.inasistencias i where i.id = x.inasistencia_id)"} = $1`, [I.emp])).rows[0]?.n;
    ok(total > 0 && (await nFilas(I.adm, t)) === total && (await nFilas(I.adm2, t)) === total, `lectura: ${t}: todos los admins ven todo`);
    ok(propios > 0 && (await nFilas(I.emp, t)) === propios, `lectura: ${t}: el dueño ve solo lo suyo`);
    ok(propios > 0 && (await nFilas(I.emp3, t)) >= 0 && (await nFilas(I.emp3, t)) < total, `lectura: ${t}: otro empleado no ve lo ajeno`);
    ok(total > 0 && (await nFilas(I.ext, t)) === 0 && (await nFilas(I.inac, t)) === 0 && (await nFilas(I.admInac, t)) === 0,
      `lectura: ${t}: un externo, un inactivo y un admin inactivo no ven nada`);
    r = await como("anon", null, `select * from public.${t}`);
    ok(total > 0 && denegado(r), `lectura: ${t}: anon denegado`);
  }
  r = await usuario(I.emp2, "select id from public.inasistencias where perfil_id = $1", [I.emp]);
  ok(A1 > 0 && !r.error && r.rows.length === 0, "lectura: un empleado no encuentra el aviso de otro ni preguntando por su dueño");
  r = await usuario(I.adm, "select private.es_admin() a");
  const r3 = await usuario(I.ext, "select private.es_admin() a");
  const r4 = await usuario(I.admInac, "select private.es_admin() a");
  ok(r.rows[0]?.a === true && r3.rows[0]?.a === false && r4.rows[0]?.a === false, "es_admin: un admin activo sí; un externo y un admin inactivo no");

  // ---- 9) agregar_certificado ----------------------------------------
  const dC = await dia(80);
  const C1 = await nuevo(I.emp, dC, dC);
  const rc1 = await subirCe(I.emp);
  await q("update public.inasistencias set certificado_pedido_en = now() where id = $1", [C1]);
  r = await usuario(I.emp, AGREGAR, [C1, JSON.stringify([arch(rc1, "luego.pdf")])]);
  f = await fila(C1);
  ok(!r.error && C1 > 0 && f?.certificado_pedido_en === null && (await tipos(C1)) === "avisada,certificado_agregado",
  "agregar_certificado: el dueño lo agrega, apaga el pedido de certificado y deja el evento");
  const rc2 = await subirCe(I.adm);
  r = await usuario(I.adm, AGREGAR, [C1, JSON.stringify([arch(rc2, "del-admin.pdf")])]);
  ok(!r.error && (await q("select count(*)::int n from public.inasistencia_archivos where inasistencia_id = $1", [C1])).rows[0]?.n === 2
    && (await q("select subido_por from public.inasistencia_archivos where ruta = $1", [rc2])).rows[0]?.subido_por === I.adm,
  "agregar_certificado: un admin también lo agrega y queda quién subió cada uno");
  const rc3 = await subirCe(I.emp2);
  r = await usuario(I.emp2, AGREGAR, [C1, JSON.stringify([arch(rc3)])]);
  const rNoExiste = await usuario(I.emp2, AGREGAR, [999999, JSON.stringify([arch(rc3)])]);
  ok(C1 > 0 && err(r, "inasistencia_no_encontrada") && err(rNoExiste, "inasistencia_no_encontrada") && r.error === rNoExiste.error,
    "agregar_certificado: el aviso de otro y uno inexistente dan el mismo inasistencia_no_encontrada");
  r = await usuario(I.adm, AGREGAR, [999999, JSON.stringify([arch(rc3)])]);
  ok(C1 > 0 && err(r, "inasistencia_no_encontrada"), "agregar_certificado: un admin sobre un id inexistente da inasistencia_no_encontrada");
  for (const [quien, uid] of [["un externo", I.ext], ["un inactivo", I.inac], ["un admin inactivo", I.admInac]]) {
    r = await usuario(uid, AGREGAR, [C1, JSON.stringify([arch(rc3)])]);
    ok(C1 > 0 && err(r, "no_autorizado"), `agregar_certificado: ${quien} no_autorizado`);
  }
  r = await usuario(I.emp, AGREGAR, [C1, "[]"]);
  ok(C1 > 0 && err(r, "archivos_invalidos"), "agregar_certificado: una lista vacía da archivos_invalidos");
  r = await usuario(I.emp, AGREGAR, [C1, JSON.stringify([arch(rc1)])]);
  ok(C1 > 0 && err(r, "archivo_usado"), "agregar_certificado: un archivo ya usado da archivo_usado");
  r = await usuario(I.emp, AGREGAR, [C1, JSON.stringify([arch(rutaCe(I.emp))])]);
  ok(C1 > 0 && err(r, "archivo_no_encontrado"), "agregar_certificado: un archivo que no existe da archivo_no_encontrado");
  const rcG = await subirCe(I.emp, "pdf", "application/pdf", 5000000);
  r = await usuario(I.emp, AGREGAR, [C1, JSON.stringify([arch(rcG)])]);
  ok(!!rcG && err(r, "archivo_grande"), "agregar_certificado: más de 4 MB da archivo_grande");
  const tres = [];
  for (let i = 0; i < 4; i++) tres.push(arch(await subirCe(I.emp), `t${i}.pdf`));
  r = await usuario(I.emp, AGREGAR, [C1, JSON.stringify(tres)]);
  ok(tres.every((x) => x.ruta) && err(r, "demasiados_archivos"), "agregar_certificado: sumar 4 a 2 existentes da demasiados_archivos (el tope de 5 es en total)");
  r = await usuario(I.emp, AGREGAR, [C1, JSON.stringify(tres.slice(0, 3))]);
  ok(!r.error && (await q("select count(*)::int n from public.inasistencia_archivos where inasistencia_id = $1", [C1])).rows[0]?.n === 5,
  "agregar_certificado: llegar justo a 5 se acepta");
  r = await usuario(I.emp, AGREGAR, [C1, JSON.stringify(tres.slice(3, 4))]);
  ok(C1 > 0 && err(r, "demasiados_archivos"), "agregar_certificado: el sexto archivo da demasiados_archivos");
  await usuario(I.adm, RESOLVER, [C1, "no_justificada", "Sin certificado válido"]);
  const rc4 = await subirCe(I.emp);
  r = await usuario(I.emp, AGREGAR, [(await nuevo(I.emp, await dia(81), await dia(81))), JSON.stringify([arch(rc4)])]);
  ok(!r.error, "agregar_certificado: se puede agregar a un aviso todavía no resuelto");
  const C2 = await nuevo(I.emp3, await dia(82), await dia(82));
  await usuario(I.adm, RESOLVER, [C2, "no_justificada", "Falta certificado"]);
  const rc5 = await subirCe(I.emp3);
  r = await usuario(I.emp3, AGREGAR, [C2, JSON.stringify([arch(rc5)])]);
  ok(C2 > 0 && !r.error && (await fila(C2))?.estado === "no_justificada", "agregar_certificado: se puede agregar a una no justificada (no cambia el estado)");
  const C3 = await nuevo(I.emp3, await dia(83), await dia(83));
  await usuario(I.adm, RESOLVER, [C3, "justificada", null]);
  r = await usuario(I.emp3, AGREGAR, [C3, JSON.stringify([arch(await subirCe(I.emp3))])]);
  ok(C3 > 0 && !r.error, "agregar_certificado: se puede agregar a una justificada");
  await usuario(I.emp3, CANCELAR, [(await nuevo(I.emp3, await dia(84), await dia(84))), null]);
  const C4 = Number((await q("select id from public.inasistencias where perfil_id = $1 and desde = $2::date", [I.emp3, await dia(84)])).rows[0]?.id);
  r = await usuario(I.emp3, AGREGAR, [C4, JSON.stringify([arch(await subirCe(I.emp3))])]);
  ok(C4 > 0 && (await fila(C4))?.estado === "cancelada" && err(r, "transicion_invalida"), "agregar_certificado: a una cancelada da transicion_invalida");
  await libre(I.emp3);

  // ---- 10) resolver --------------------------------------------------
  const dR = await dia(90);
  const R1 = await nuevo(I.emp, dR, dR);
  r = await usuario(I.emp, RESOLVER, [R1, "justificada", null]);
  ok(R1 > 0 && err(r, "no_autorizado"), "resolver: un empleado no resuelve ni la suya");
  r = await usuario(I.emp, RESOLVER, [999999, "justificada", null]);
  ok(R1 > 0 && err(r, "no_autorizado"), "resolver: un empleado sobre un id inexistente también no_autorizado (antes de mirar si existe)");
  for (const [quien, uid] of [["un externo", I.ext], ["un admin inactivo", I.admInac]]) {
    r = await usuario(uid, RESOLVER, [R1, "justificada", null]);
    ok(R1 > 0 && err(r, "no_autorizado"), `resolver: ${quien} no_autorizado`);
  }
  r = await como("anon", null, RESOLVER, [R1, "justificada", null]);
  ok(denegado(r), "resolver: anon denegado");
  for (const e of ["avisada", "cancelada", "otro", "", null, "JUSTIFICADA"]) {
    r = await usuario(I.adm, RESOLVER, [R1, e, "Motivo"]);
    ok(R1 > 0 && err(r, "estado_invalido"), `resolver: el estado ${JSON.stringify(e)} da estado_invalido`);
  }
  r = await usuario(I.adm, RESOLVER, [999999, "justificada", null]);
  ok(R1 > 0 && err(r, "inasistencia_no_encontrada"), "resolver: un admin sobre un id inexistente da inasistencia_no_encontrada");
  const Rpropia = await nuevo(I.adm, await dia(91), await dia(91));
  r = await usuario(I.adm, RESOLVER, [Rpropia, "justificada", null]);
  ok(Rpropia > 0 && err(r, "no_resolves_la_tuya"), "resolver: un admin no resuelve la suya");
  r = await usuario(I.adm2, RESOLVER, [Rpropia, "justificada", null]);
  ok(Rpropia > 0 && !r.error && (await fila(Rpropia))?.estado === "justificada", "resolver: la de un admin la resuelve otro admin");
  r = await usuario(I.adm, RESOLVER, [R1, "no_justificada", null]);
  ok(R1 > 0 && err(r, "motivo_obligatorio"), "resolver: no justificada exige motivo");
  r = await usuario(I.adm, RESOLVER, [R1, "no_justificada", "   "]);
  ok(R1 > 0 && err(r, "motivo_obligatorio"), "resolver: un motivo en blanco no vale");
  r = await usuario(I.adm, RESOLVER, [R1, "no_justificada", "x".repeat(501)]);
  ok(R1 > 0 && err(r, "motivo_largo"), "resolver: 501 caracteres dan motivo_largo");
  r = await usuario(I.adm, RESOLVER, [R1, "justificada", "x".repeat(501)]);
  ok(R1 > 0 && err(r, "motivo_largo"), "resolver: 501 caracteres dan motivo_largo también al justificar");
  ok((await fila(R1))?.estado === "avisada" && (await tipos(R1)) === "avisada", "resolver: los rechazos no tocan el aviso ni agregan eventos");
  r = await usuario(I.adm, RESOLVER, [R1, "justificada", null]);
  f = await fila(R1);
  ok(!r.error && f?.estado === "justificada" && f?.resuelta_por === I.adm && f?.resuelta_por_nombre === "Ada Admin Ina" && !!f?.resuelta_en && f?.motivo_resolucion === null,
  "resolver: justificar sin motivo anota quién y cuándo");
  r = await usuario(I.adm, RESOLVER, [R1, "justificada", "otra vez"]);
  ok(R1 > 0 && err(r, "transicion_invalida"), "resolver: dos veces igual da transicion_invalida");
  r = await usuario(I.adm2, RESOLVER, [R1, "no_justificada", null]);
  ok(R1 > 0 && err(r, "motivo_obligatorio"), "resolver: justificada → no justificada exige motivo");
  r = await usuario(I.adm2, RESOLVER, [R1, "no_justificada", "El certificado no es del día"]);
  f = await fila(R1);
  ok(!r.error && f?.estado === "no_justificada" && f?.resuelta_por === I.adm2 && f?.motivo_resolucion === "El certificado no es del día"
    && (await tipos(R1)) === "avisada,justificada,no_justificada",
  "resolver: justificada → no justificada con motivo cambia la decisión y deja los dos eventos");
  r = await usuario(I.adm, RESOLVER, [R1, "justificada", null]);
  ok(R1 > 0 && err(r, "motivo_obligatorio"), "resolver: no justificada → justificada también exige motivo");
  r = await usuario(I.adm, RESOLVER, [R1, "justificada", "Llegó el certificado"]);
  ok(!r.error && (await tipos(R1)) === "avisada,justificada,no_justificada,justificada", "resolver: cambiar de nuevo con motivo queda en el historial");
  r = await q("select motivo from public.inasistencia_eventos where inasistencia_id = $1 and tipo = 'no_justificada'", [R1]);
  ok(r.rows[0]?.motivo === "El certificado no es del día", "resolver: el evento guarda el motivo de esa decisión");
  const R2 = await nuevo(I.emp3, await dia(92), await dia(92));
  await usuario(I.emp3, CANCELAR, [R2, null]);
  r = await usuario(I.adm, RESOLVER, [R2, "justificada", null]);
  ok(R2 > 0 && err(r, "transicion_invalida"), "resolver: una cancelada da transicion_invalida");
  r = await usuario(I.adm, RESOLVER, [R2, "no_justificada", "Motivo"]);
  ok(R2 > 0 && err(r, "transicion_invalida"), "resolver: una cancelada da transicion_invalida también con motivo");

  // ---- 11) pedir_certificado -----------------------------------------
  const P1 = await nuevo(I.emp3, await dia(95), await dia(95));
  r = await usuario(I.adm, PEDIR, [P1]);
  ok(P1 > 0 && !r.error && !!(await fila(P1))?.certificado_pedido_en && (await tipos(P1)) === "avisada,certificado_pedido",
  "pedir_certificado: un admin lo pide sobre una avisada y queda el evento");
  r = await usuario(I.emp3, PEDIR, [P1]);
  ok(P1 > 0 && err(r, "no_autorizado"), "pedir_certificado: el dueño no lo pide");
  r = await usuario(I.ext, PEDIR, [P1]);
  ok(P1 > 0 && err(r, "no_autorizado"), "pedir_certificado: un externo no lo pide");
  r = await usuario(I.admInac, PEDIR, [P1]);
  ok(P1 > 0 && err(r, "no_autorizado"), "pedir_certificado: un admin inactivo no lo pide");
  r = await usuario(I.adm, PEDIR, [999999]);
  ok(P1 > 0 && err(r, "inasistencia_no_encontrada"), "pedir_certificado: un id inexistente da inasistencia_no_encontrada");
  const Ppropia = await nuevo(I.adm, await dia(96), await dia(96));
  r = await usuario(I.adm, PEDIR, [Ppropia]);
  ok(Ppropia > 0 && err(r, "no_resolves_la_tuya"), "pedir_certificado: un admin no lo pide sobre la suya");
  await usuario(I.adm, RESOLVER, [P1, "no_justificada", "Sin certificado"]);
  r = await usuario(I.adm2, PEDIR, [P1]);
  ok(!r.error, "pedir_certificado: se puede pedir sobre una no justificada");
  await usuario(I.adm, RESOLVER, [P1, "justificada", "Aceptada igual"]);
  r = await usuario(I.adm2, PEDIR, [P1]);
  ok(!r.error, "pedir_certificado: se puede pedir sobre una justificada");
  const P2 = await nuevo(I.emp2, await dia(97), await dia(97));
  await usuario(I.emp2, CANCELAR, [P2, null]);
  r = await usuario(I.adm, PEDIR, [P2]);
  ok(P2 > 0 && err(r, "transicion_invalida"), "pedir_certificado: sobre una cancelada da transicion_invalida");
  await libre(I.emp3);
  await libre(I.emp2);

  // ---- 12) cancelar --------------------------------------------------
  const K1 = await nuevo(I.emp, await dia(100), await dia(100));
  r = await usuario(I.emp2, CANCELAR, [K1, null]);
  const rK = await usuario(I.emp2, CANCELAR, [999999, null]);
  ok(K1 > 0 && err(r, "inasistencia_no_encontrada") && r.error === rK.error, "cancelar: el aviso de otro y uno inexistente dan el mismo inasistencia_no_encontrada");
  for (const [quien, uid] of [["un externo", I.ext], ["un inactivo", I.inac]]) {
    r = await usuario(uid, CANCELAR, [K1, null]);
    ok(K1 > 0 && err(r, "no_autorizado"), `cancelar: ${quien} no_autorizado`);
  }
  r = await usuario(I.emp, CANCELAR, [K1, "x".repeat(501)]);
  ok(K1 > 0 && err(r, "motivo_largo"), "cancelar: 501 caracteres dan motivo_largo");
  r = await usuario(I.emp, CANCELAR, [K1, null]);
  f = await fila(K1);
  ok(!r.error && f?.estado === "cancelada" && (await tipos(K1)) === "avisada,cancelada", "cancelar: el dueño cancela una avisada sin motivo");
  r = await usuario(I.emp, CANCELAR, [K1, null]);
  ok(K1 > 0 && err(r, "transicion_invalida"), "cancelar: el dueño sobre una cancelada da transicion_invalida");
  r = await usuario(I.adm, CANCELAR, [K1, "Ya estaba"]);
  ok(K1 > 0 && err(r, "transicion_invalida"), "cancelar: un admin sobre una cancelada da transicion_invalida");
  const K2 = await nuevo(I.emp, await dia(101), await dia(101));
  await usuario(I.adm, RESOLVER, [K2, "justificada", null]);
  r = await usuario(I.emp, CANCELAR, [K2, "Ya no hace falta"]);
  ok(K2 > 0 && err(r, "transicion_invalida") && (await fila(K2))?.estado === "justificada", "cancelar: el dueño no cancela una resuelta");
  r = await usuario(I.adm, CANCELAR, [K2, null]);
  ok(K2 > 0 && err(r, "motivo_obligatorio"), "cancelar: un admin exige motivo");
  r = await usuario(I.adm, CANCELAR, [K2, "  "]);
  ok(K2 > 0 && err(r, "motivo_obligatorio"), "cancelar: un admin con motivo en blanco da motivo_obligatorio");
  r = await usuario(I.adm, CANCELAR, [K2, "Se cargó por error"]);
  ok(!r.error && (await fila(K2))?.estado === "cancelada" && (await tipos(K2)) === "avisada,justificada,cancelada",
  "cancelar: un admin cancela una resuelta con motivo");
  r = await q("select motivo, autor_id from public.inasistencia_eventos where inasistencia_id = $1 and tipo = 'cancelada'", [K2]);
  ok(r.rows[0]?.motivo === "Se cargó por error" && r.rows[0]?.autor_id === I.adm, "cancelar: el evento guarda motivo y autor");
  const K3 = await nuevo(I.emp2, await dia(102), await dia(102));
  r = await usuario(I.adm, CANCELAR, [K3, "Lo pidió por teléfono"]);
  ok(K3 > 0 && !r.error && (await fila(K3))?.estado === "cancelada", "cancelar: un admin cancela una avisada ajena con motivo");
  const K4 = await nuevo(I.adm, await dia(103), await dia(103));
  const K5 = await nuevo(I.adm, await dia(104), await dia(104));
  await usuario(I.adm2, RESOLVER, [K5, "justificada", null]);
  r = await usuario(I.adm, CANCELAR, [K5, "Quiero sacarla"]);
  ok(K5 > 0 && err(r, "transicion_invalida"), "cancelar: un admin sobre una propia resuelta se trata como dueño (transicion_invalida)");
  r = await usuario(I.adm, CANCELAR, [K4, null]);
  ok(K4 > 0 && !r.error && (await fila(K4))?.estado === "cancelada", "cancelar: un admin cancela su propia avisada como dueño, sin motivo");
  r = await como("anon", null, CANCELAR, [K1, null]);
  ok(denegado(r), "cancelar: anon denegado");
  await libre(I.emp);
  await libre(I.adm);
  await libre(I.emp2);

  // ---- 13) inasistencias_dias ----------------------------------------
  await q("update public.inasistencias set estado = 'cancelada'");
  const dd = await dia(300);
  const DAV = await nuevo(I.emp, dd, await dia(301));
  const DJU = await nuevo(I.emp2, await dia(302), await dia(303));
  await usuario(I.adm, RESOLVER, [DJU, "justificada", null]);
  const DNO = await nuevo(I.emp3, await dia(304), await dia(305));
  await usuario(I.adm, RESOLVER, [DNO, "no_justificada", "Sin certificado"]);
  const DCA = await nuevo(I.adm2, await dia(306), await dia(307));
  await usuario(I.adm2, CANCELAR, [DCA, null]);
  r = await usuario(I.adm, DIAS, [dd, await dia(310)]);
  const porPersona = Object.fromEntries(r.rows.map((x) => [x.perfil_id, x.estado]));
  ok(!r.error && r.rows.length === 3 && porPersona[I.emp] === "avisada" && porPersona[I.emp2] === "justificada" && porPersona[I.emp3] === "no_justificada",
  "inasistencias_dias: un admin ve a todos con su estado");
  ok(!r.rows.some((x) => x.perfil_id === I.adm2) && DCA > 0, "inasistencias_dias: no devuelve las canceladas");
  ok(r.rows.length > 0 && r.rows.every((x) => Object.keys(x).sort().join() === "desde,estado,hasta,perfil_id"), "inasistencias_dias: solo las columnas perfil_id, desde, hasta y estado");
  r = await usuario(I.emp, DIAS, [dd, await dia(310)]);
  ok(!r.error && r.rows.length === 1 && r.rows[0].perfil_id === I.emp && r.rows[0].desde === dd, "inasistencias_dias: un empleado ve solo lo suyo");
  r = await usuario(I.emp, DIAS, [await dia(302), await dia(310)]);
  ok(!r.error && r.rows.length === 0 && DJU > 0, "inasistencias_dias: un empleado no ve lo de otro aunque el rango lo cubra");
  r = await usuario(I.adm, DIAS, [await dia(302), await dia(302)]);
  ok(!r.error && r.rows.length === 1 && r.rows[0].perfil_id === I.emp2, "inasistencias_dias: incluye lo que toca el rango aunque empiece antes (302 está dentro de 302-303)");
  r = await usuario(I.adm, DIAS, [await dia(308), await dia(320)]);
  ok(!r.error && r.rows.length === 0 && DAV > 0, "inasistencias_dias: un rango sin avisos devuelve vacío");
  r = await usuario(I.adm, DIAS, [await dia(5), await dia(4)]);
  ok(err(r, "fechas_invalidas"), "inasistencias_dias: un rango al revés da fechas_invalidas");
  r = await usuario(I.adm, DIAS, [null, await dia(4)]);
  ok(err(r, "fechas_invalidas"), "inasistencias_dias: un rango nulo da fechas_invalidas");
  r = await usuario(I.ext, DIAS, [dd, await dia(310)]);
  ok(DAV > 0 && err(r, "no_autorizado"), "inasistencias_dias: un externo no_autorizado");
  r = await usuario(I.inac, DIAS, [dd, await dia(310)]);
  ok(DAV > 0 && err(r, "no_autorizado"), "inasistencias_dias: un inactivo no_autorizado");
  r = await como("anon", null, DIAS, [dd, await dia(310)]);
  ok(denegado(r), "inasistencias_dias: anon denegado");
  await q("update public.inasistencias set estado = 'cancelada'");

  // ---- 14) Push acotado ----------------------------------------------
  await q("delete from public.push_suscripciones");
  const sus = async (uid, n) => q("insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth) values ($1, $2, 'p256dh-de-prueba-1234', 'auth-de-prueba') returning id", [uid, `https://push.ejemplo.test/${n}`]);
  for (const [uid, n] of [[I.adm, "adm"], [I.adm2, "adm2"], [I.emp, "emp"], [I.emp2, "emp2"], [I.admInac, "adminac"], [I.ext, "ext"]]) await sus(uid, n);
  const fin = (r) => r.rows.map((x) => x.endpoint.split("/").pop()).sort().join(",");
  const S1 = await nuevo(I.emp, await dia(120), await dia(120));
  r = await usuario(I.emp, SUSC, [S1]);
  ok(S1 > 0 && !r.error && fin(r) === "adm,adm2", "suscripciones: si avisó el dueño, las de los admins activos (no inactivos ni empleados)");
  ok(r.rows.length > 0 && r.rows.every((x) => Object.keys(x).sort().join() === "auth,endpoint,p256dh"), "suscripciones: solo endpoint, p256dh y auth");
  r = await usuario(I.adm, SUSC, [S1]);
  ok(S1 > 0 && err(r, "no_autorizado"), "suscripciones: un admin que no actuó no_autorizado");
  r = await usuario(I.emp2, SUSC, [S1]);
  ok(S1 > 0 && err(r, "no_autorizado"), "suscripciones: otro empleado no_autorizado");
  r = await usuario(I.emp, SUSC, [999999]);
  ok(S1 > 0 && err(r, "no_autorizado"), "suscripciones: un id inexistente no_autorizado");
  r = await usuario(I.ext, SUSC, [S1]);
  ok(S1 > 0 && err(r, "no_autorizado"), "suscripciones: un externo no_autorizado");
  r = await como("anon", null, SUSC, [S1]);
  ok(denegado(r), "suscripciones: anon denegado");
  await usuario(I.adm, RESOLVER, [S1, "justificada", null]);
  r = await usuario(I.adm, SUSC, [S1]);
  ok(!r.error && fin(r) === "emp", "suscripciones: si resolvió un admin, las del dueño");
  r = await usuario(I.adm2, SUSC, [S1]);
  ok(S1 > 0 && err(r, "no_autorizado"), "suscripciones: otro admin que no actuó sigue no_autorizado");
  const S2 = await nuevo(I.adm, await dia(121), await dia(121), "enfermedad", null, [], I.emp2);
  r = await usuario(I.adm, SUSC, [S2]);
  ok(S2 > 0 && !r.error && fin(r) === "emp2", "suscripciones: si un admin cargó por otro, las del dueño y no las de otros admins");
  r = await usuario(I.emp2, SUSC, [S2]);
  ok(S2 > 0 && err(r, "no_autorizado"), "suscripciones: el dueño que no actuó no_autorizado");
  const S3 = await nuevo(I.adm, await dia(122), await dia(122));
  r = await usuario(I.adm, SUSC, [S3]);
  ok(S3 > 0 && !r.error && fin(r) === "adm2", "suscripciones: si un admin avisó la suya, las de los otros admins (no la propia)");
  r = await usuario(I.adm2, RESOLVER, [S3, "justificada", null]);
  r = await usuario(I.adm2, SUSC, [S3]);
  ok(!r.error && fin(r) === "adm", "suscripciones: un admin que resuelve la de otro admin avisa a ese admin");
  await q("update public.push_suscripciones set ultimo_uso_en = now() - interval '1 day'");
  await usuario(I.emp, SUSC, [S1]);
  const S4 = await nuevo(I.emp2, await dia(123), await dia(123));
  await usuario(I.emp2, SUSC, [S4]);
  r = await q("select count(*)::int n from public.push_suscripciones where ultimo_uso_en > now() - interval '1 hour'");
  ok(r.rows[0]?.n === 2, "suscripciones: marca el último uso solo de las que devuelve");
  // Un evento propio de hace más de 10 minutos ya no alcanza.
  const S5 = await nuevo(I.emp3, await dia(126), await dia(126));
  await q("alter table public.inasistencia_eventos disable trigger user");
  await q("update public.inasistencia_eventos set creado_en = now() - interval '11 minutes' where inasistencia_id = $1", [S5]);
  await q("alter table public.inasistencia_eventos enable trigger user");
  r = await usuario(I.emp3, SUSC, [S5]);
  ok(S5 > 0 && err(r, "no_autorizado"), "suscripciones: pasados 10 minutos desde su acción, no_autorizado");
  await q("update public.inasistencias set estado = 'cancelada'");
  await q("delete from public.push_suscripciones");

  // ---- 15) Timbre -----------------------------------------------------
  await q("delete from realtime.messages");
  const T1 = await nuevo(I.emp, await dia(130), await dia(130), "otro", "Texto privado del comentario");
  const tDueno = await avisos(`u:${I.emp}`);
  const tAdmins = await avisos("admins");
  ok(T1 > 0 && tDueno.length === 1 && tAdmins.length === 1 && tDueno[0].payload?.tipo === "inasistencia" && Number(tDueno[0].payload?.id) === T1
    && Object.keys(tDueno[0].payload).sort().join() === "id,tipo",
  "timbre: avisar toca a u:<dueño> y a admins con solo {tipo, id}");
  await q("delete from realtime.messages");
  await usuario(I.adm, RESOLVER, [T1, "no_justificada", "Motivo privado de la resolución"]);
  ok((await avisos(`u:${I.emp}`)).length === 1 && (await avisos("admins")).length === 1, "timbre: resolver toca al dueño y a admins");
  await q("delete from realtime.messages");
  await usuario(I.adm, PEDIR, [T1]);
  ok((await avisos(`u:${I.emp}`)).length === 1 && (await avisos("admins")).length === 1, "timbre: pedir certificado toca al dueño y a admins");
  await q("delete from realtime.messages");
  await usuario(I.emp, AGREGAR, [T1, JSON.stringify([arch(await subirCe(I.emp))])]);
  ok((await avisos(`u:${I.emp}`)).length === 1 && (await avisos("admins")).length === 1, "timbre: agregar certificado toca al dueño y a admins");
  await q("delete from realtime.messages");
  await usuario(I.adm, CANCELAR, [T1, "Motivo privado de la cancelación"]);
  ok((await avisos(`u:${I.emp}`)).length === 1 && (await avisos("admins")).length === 1, "timbre: cancelar toca al dueño y a admins");
  r = await q("select payload::text t from realtime.messages");
  ok(r.rows.length === 2 && r.rows.every((x) => !/privado/i.test(x.t)), "timbre: ni el comentario ni los motivos viajan en el aviso");
  await q("delete from realtime.messages");
  const T2 = await nuevo(I.adm, await dia(131), await dia(131), "enfermedad", null, [], I.emp2);
  ok(T2 > 0 && (await avisos(`u:${I.emp2}`)).length === 1 && (await avisos(`u:${I.adm}`)).length === 0, "timbre: si un admin carga por otro, toca al dueño (no a la cuenta del admin)");
  await q("update public.inasistencias set estado = 'cancelada'");

  // ---- 16) Historial inmutable ----------------------------------------
  r = await q("update public.inasistencia_eventos set motivo = 'x'");
  ok((await q("select count(*)::int n from public.inasistencia_eventos")).rows[0]?.n > 0 && /historial_no_se_modifica/.test(r.error ?? ""), "eventos: no se editan ni como superusuario");
  r = await q("delete from public.inasistencia_eventos");
  ok(/historial_no_se_modifica/.test(r.error ?? ""), "eventos: no se borran");
  r = await q("truncate public.inasistencia_eventos");
  ok(/historial_no_se_modifica/.test(r.error ?? ""), "eventos: no se vacían");
  r = await q("update public.inasistencia_archivos set nombre = 'x'");
  ok((await q("select count(*)::int n from public.inasistencia_archivos")).rows[0]?.n > 0 && /historial_no_se_modifica/.test(r.error ?? ""), "archivos de aviso: no se editan");
  r = await q("delete from public.inasistencia_archivos");
  ok(/historial_no_se_modifica/.test(r.error ?? ""), "archivos de aviso: no se borran");
  r = await q("truncate public.inasistencia_archivos");
  ok(/historial_no_se_modifica/.test(r.error ?? ""), "archivos de aviso: no se vacían");

  // ---- 17) avisos_leidos ----------------------------------------------
  const LEER = "insert into public.avisos_leidos (clave) values ($1) returning clave";
  for (const clave of ["tarea:1:tarde", "efemeride:2026-12-21", "cumple:2026-12-21:1", "cumple-propio:2026-12-21", "hora-extra:7:aprobada"]) {
    r = await usuario(I.emp, LEER, [clave]);
    ok(!r.error && r.rows[0]?.clave === clave, `avisos_leidos: la clave vieja ${clave} sigue valiendo`);
  }
  r = await usuario(I.emp, LEER, [`inasistencia:${T1}:resuelta`]);
  ok(!r.error && r.rows[0]?.clave === `inasistencia:${T1}:resuelta`, "avisos_leidos: acepta el prefijo inasistencia:");
  for (const clave of ["inasistencia", "inasistencias:1", "Inasistencia:1", "otra:1", "inasistencia:1\n2"]) {
    r = await usuario(I.emp, LEER, [clave]);
    ok(/avisos_leidos_clave_check/.test(r.error ?? ""), `avisos_leidos: no entra una clave ${JSON.stringify(clave)}`);
  }
  await sinSesion();
} catch (e) {
  ok(false, "inasistencias: la sección se cortó por un error inesperado: " + e.message);
}
await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");

// =====================================================================
// Recibe comunicados (23/12/2026):
// Un interno con recibe_comunicados = false no ve comunicados (ni por
// buscar), no puede registrar lecturas, pero SÍ ve efemérides y
// cumpleaños. Externos siguen viendo 0. Nadie se cambia el propio.
// =====================================================================
await hasta("20261223160000_perfiles_recibe_comunicados");
await sinSesion();
try {
  const RC = {
    adm: "00000000-0000-0000-c000-000000000001",
    adm2: "00000000-0000-0000-c000-000000000002",
    emp: "00000000-0000-0000-c000-000000000003",
    ext: "00000000-0000-0000-c000-000000000004",
  };
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${RC.adm}','rc.admin@portal.interno','{"nombre":"Admin RC"}'),
      ('${RC.adm2}','rc.admin2@portal.interno','{"nombre":"Admin2 RC"}'),
      ('${RC.emp}','rc.emp@portal.interno','{"nombre":"Contador RC"}'),
      ('${RC.ext}','rc.ext@portal.interno','{"nombre":"Externo RC"}');
    update public.perfiles set activo = true where id in ('${RC.adm}','${RC.adm2}','${RC.emp}','${RC.ext}');
    update public.perfiles set rol = 'admin' where id in ('${RC.adm}','${RC.adm2}');
    insert into public.externos (nombre) values ('Externa RC');
    update public.perfiles
       set tipo = 'externo', externo_id = (select id from public.externos where nombre = 'Externa RC')
     where id = '${RC.ext}';
  `);

  // Creamos y publicamos un comunicado, una efeméride y un cumpleaños.
  let r = await usuario(
    RC.adm,
    "insert into public.comunicados (titulo, cuerpo) values ('Aviso interno RC', 'Palabra clave xilofonoRC') returning id",
  );
  const COM_RC = Number(r.rows[0]?.id);
  ok(!r.error && COM_RC > 0, "recibe_comunicados: admin crea borrador de comunicado");
  r = await usuario(RC.adm, "update public.comunicados set estado = 'publicado' where id = $1", [COM_RC]);
  ok(!r.error, "recibe_comunicados: admin publica comunicado");

  r = await usuario(
    RC.adm,
    "insert into public.efemerides (dia, mes, titulo, activa) values (15, 5, 'Efeméride RC', true) returning id",
  );
  const EFE_RC = Number(r.rows[0]?.id);
  ok(!r.error && EFE_RC > 0, "recibe_comunicados: admin crea efeméride activa");
  await q(`insert into public.cumpleanos (perfil_id, dia, mes) values ('${RC.adm2}', 1, 1) on conflict (perfil_id) do nothing`);

  // Por defecto (true), el interno ve el comunicado, lo encuentra en buscar y puede leerlo.
  r = await usuario(RC.emp, "select id from public.comunicados where id = $1", [COM_RC]);
  ok(!r.error && r.rows.length === 1, "recibe_comunicados: default true deja ver comunicado publicado");
  r = await usuario(RC.emp, "select tipo, id from public.buscar('xilofonoRC', 10)");
  ok(!r.error && r.rows.some((x) => x.tipo === "comunicado" && Number(x.id) === COM_RC), "recibe_comunicados: default true encuentra en buscar");

  // Nadie se puede cambiar su propio recibe_comunicados.
  r = await usuario(RC.adm, "update public.perfiles set recibe_comunicados = false where id = $1", [RC.adm]);
  ok(/no_podes_cambiar_tus_permisos/.test(r.error ?? ""), "recibe_comunicados: admin no puede cambiar el propio");
  r = await usuario(RC.emp, "update public.perfiles set recibe_comunicados = false where id = $1", [RC.emp]);
  ok(/no_podes_cambiar_tus_permisos/.test(r.error ?? "") || (r.rows?.length ?? 0) === 0, "recibe_comunicados: empleado no puede cambiar el propio");

  // Otro admin apaga recibe_comunicados al interno.
  r = await usuario(RC.adm, "update public.perfiles set recibe_comunicados = false where id = $1 returning recibe_comunicados", [RC.emp]);
  ok(!r.error && r.rows[0]?.recibe_comunicados === false, "recibe_comunicados: admin puede apagarlo a otro usuario");

  // Con recibe_comunicados = false: 0 comunicados, 0 en buscar, no puede insertar lectura.
  r = await usuario(RC.emp, "select id from public.comunicados where id = $1", [COM_RC]);
  ok(!r.error && r.rows.length === 0, "recibe_comunicados: con false ve 0 comunicados (retroactivo)");
  r = await usuario(RC.emp, "select tipo, id from public.buscar('xilofonoRC', 10)");
  ok(!r.error && !r.rows.some((x) => x.tipo === "comunicado"), "recibe_comunicados: con false no encuentra comunicados en buscar");
  r = await usuario(RC.emp, "insert into public.comunicado_lecturas (comunicado_id) values ($1)", [COM_RC]);
  ok(Boolean(r.error), "recibe_comunicados: con false no puede insertar en comunicado_lecturas");

  // Pero SÍ sigue viendo efemérides activas y cumpleaños próximos.
  r = await usuario(RC.emp, "select id from public.efemerides where id = $1", [EFE_RC]);
  ok(!r.error && r.rows.length === 1, "recibe_comunicados: con false sigue viendo efemérides activas");
  r = await usuario(RC.emp, "select * from public.cumpleanos_proximos(30)");
  ok(!r.error, "recibe_comunicados: con false sigue pudiendo llamar cumpleanos_proximos");

  // Externo sigue viendo 0 comunicados y no puede insertar lecturas.
  r = await usuario(RC.ext, "select id from public.comunicados where id = $1", [COM_RC]);
  ok(!r.error && r.rows.length === 0, "recibe_comunicados: externo ve 0 comunicados");
  r = await usuario(RC.ext, "insert into public.comunicado_lecturas (comunicado_id) values ($1)", [COM_RC]);
  ok(Boolean(r.error), "recibe_comunicados: externo no puede insertar en comunicado_lecturas");

  // Admin lo vuelve a prender -> vuelve a ver y puede leer/confirmar.
  r = await usuario(RC.adm, "update public.perfiles set recibe_comunicados = true where id = $1 returning recibe_comunicados", [RC.emp]);
  ok(!r.error && r.rows[0]?.recibe_comunicados === true, "recibe_comunicados: admin puede volver a prenderlo");
  r = await usuario(RC.emp, "select id from public.comunicados where id = $1", [COM_RC]);
  ok(!r.error && r.rows.length === 1, "recibe_comunicados: al volver a true ve el comunicado");
  r = await usuario(RC.emp, "insert into public.comunicado_lecturas (comunicado_id) values ($1) returning comunicado_id", [COM_RC]);
  ok(!r.error && Number(r.rows[0]?.comunicado_id) === COM_RC, "recibe_comunicados: al volver a true puede confirmar lectura");

  await sinSesion();
} catch (e) {
  ok(false, "recibe_comunicados: la sección se cortó por un error inesperado: " + e.message);
}
await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");

// ---------------------------------------------------------------------
// Cartilla médica y Farmacias dentro de Prestadores (23/12/2026):
//   - publica_en_cartilla en public.prestadores (default true, editable + ABM)
//   - tablas cartilla_importaciones, cartilla_sedes, cartilla_abm con RLS
//   - RPC cartilla_reemplazar, cartilla_sede_crear, cartilla_sede_editar,
//     cartilla_sede_eliminar (solo con perfiles.edita_prestadores y tipo='interno')
// ---------------------------------------------------------------------
await hasta("20261223180000_cartilla_prestadores");
try {
  // 1) Permisos de esquema, RLS y security definer
  let r = await q(`
    select
      has_table_privilege('anon', 'public.cartilla_sedes', 'select') a1,
      has_table_privilege('anon', 'public.cartilla_importaciones', 'select') a2,
      has_table_privilege('anon', 'public.cartilla_abm', 'select') a3,
      has_function_privilege('anon', 'public.cartilla_reemplazar(text, jsonb)', 'execute') f1,
      has_function_privilege('anon', 'public.cartilla_sede_crear(jsonb)', 'execute') f2,
      has_function_privilege('anon', 'public.cartilla_sede_editar(bigint, jsonb)', 'execute') f3,
      has_function_privilege('anon', 'public.cartilla_sede_eliminar(bigint)', 'execute') f4,
      has_function_privilege('authenticated', 'public.cartilla_reemplazar(text, jsonb)', 'execute') g1,
      has_function_privilege('authenticated', 'public.cartilla_sede_crear(jsonb)', 'execute') g2,
      has_function_privilege('authenticated', 'public.cartilla_sede_editar(bigint, jsonb)', 'execute') g3,
      has_function_privilege('authenticated', 'public.cartilla_sede_eliminar(bigint)', 'execute') g4
  `);
  const p = r.rows[0];
  ok(
    !p.a1 && !p.a2 && !p.a3 && !p.f1 && !p.f2 && !p.f3 && !p.f4 && p.g1 && p.g2 && p.g3 && p.g4,
    "cartilla: anon sin select ni execute; authenticated con execute en las 4 RPC"
  );

  r = await q(`
    select prosecdef, proconfig::text c
    from pg_proc pr
    join pg_namespace n on n.oid = pr.pronamespace
    where n.nspname = 'public'
      and proname in ('cartilla_reemplazar', 'cartilla_sede_crear', 'cartilla_sede_editar', 'cartilla_sede_eliminar')
  `);
  ok(r.rows.length === 4 && r.rows.every((x) => x.prosecdef && /search_path=/.test(x.c) && x.c.includes('""')),
    "cartilla: las 4 RPC son security definer con search_path vacío");

  r = await q(`
    select count(*)::int n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('cartilla_sedes', 'cartilla_importaciones', 'cartilla_abm')
      and c.relrowsecurity = true
  `);
  ok(r.rows[0]?.n === 3, "cartilla: las 3 tablas tienen RLS activo");

  // 2) publica_en_cartilla en prestadores: default true, editable y registrado en ABM
  const idNoPub = (await usuario(U.kop, "select public.prestador_crear($1::jsonb) as id", [JSON.stringify({
    nombre: "Asociación Anestesia Ficticia",
    cuit: "30-99112233-4",
    cuit_digitos: "30991122334",
    publica_en_cartilla: false,
  })])).rows[0]?.id;
  const filaNoPub = (await q("select publica_en_cartilla from public.prestadores where id = $1", [idNoPub])).rows[0];
  ok(idNoPub > 0 && filaNoPub?.publica_en_cartilla === false, "prestador_crear: guarda publica_en_cartilla = false");

  const idPubDef = (await usuario(U.kop, "select public.prestador_crear($1::jsonb) as id", [JSON.stringify({
    nombre: "Sanatorio Vinculado Ficticio",
    cuit: "30-44556677-8",
    cuit_digitos: "30445566778",
  })])).rows[0]?.id;
  const filaPubDef = (await q("select publica_en_cartilla from public.prestadores where id = $1", [idPubDef])).rows[0];
  ok(idPubDef > 0 && filaPubDef?.publica_en_cartilla === true, "prestador_crear: publica_en_cartilla por defecto es true");

  r = await usuario(U.kop, "select public.prestador_editar($1::bigint, $2::jsonb)", [idPubDef, JSON.stringify({
    nombre: "Sanatorio Vinculado Ficticio",
    cuit: "30-44556677-8",
    cuit_digitos: "30445566778",
    publica_en_cartilla: false,
  })]);
  const abmPub = (await usuario(U.kadm, "select resumen from public.prestadores_abm where prestador_id = $1 and tipo = 'MODIFICACION' order by id desc limit 1", [idPubDef])).rows[0];
  ok(!r.error && abmPub?.resumen.includes("Publica en cartilla: Sí → No"), "prestador_editar: registra cambio de publica_en_cartilla en prestadores_abm");

  // 3) Permisos de escritura: ni admin sin edita_prestadores, ni lector con herramienta, ni interno sin herramienta, ni externo, ni inactivo
  const extUid = (await q("select id from public.perfiles where tipo = 'externo' and activo limit 1")).rows[0]?.id;
  const sinHerrUid = (await q(`
    select p.id from public.perfiles p
    where p.tipo = 'interno' and p.activo and p.rol = 'usuario' and not p.edita_prestadores
      and not exists (
        select 1 from public.perfil_herramientas ph
        join public.herramientas h on h.id = ph.herramienta_id
        where ph.perfil_id = p.id and h.slug = 'prestadores'
      )
    limit 1
  `)).rows[0]?.id;

  const sedeMedica1 = {
    tipo: "medica",
    prestador_id: idPubDef,
    razon_social: "SANATORIO VINCULADO FICTICIO",
    cuit: "30-44556677-8",
    cuit_digitos: "30445566778",
    cuit_origen: "individual",
    direccion: "Av. Ficticia 1234",
    zona: "CABA",
    localidad: "Caballito",
    provincia: "Ciudad Autónoma de Buenos Aires",
    telefono1: "011-4000-1000",
    planes_bienestar: "EC-RG",
    planes_pensando: "PS100-PS200",
    tiene_bienestar: true,
    tiene_pensando: true,
    red: "DIRECTA",
    servicios: [
      { rubro: "SANATORIOS Y CLINICAS", tipoServicio: "INTERNACION", especialidad: "CLINICA MEDICA" },
      { rubro: "SANATORIOS Y CLINICAS", tipoServicio: "INTERNACION", especialidad: "CLINICA MEDICA" }, // duplicado: debe dedupearse
      { rubro: "CONSULTORIOS EXTERNOS", tipoServicio: "AMBULATORIO", especialidad: "CARDIOLOGIA" },
    ],
  };
  const sedeFarmacia1 = {
    tipo: "farmacia",
    prestador_id: 99999999, // inexistente: debe quedar null sin romper FK
    razon_social: "FARMACIA FICTICIA DEL PARQUE",
    cuit: "30-88776655-2",
    cuit_digitos: "30887766552",
    cuit_origen: "red",
    direccion: "Calle Falsa 555 -CP: 1405",
    localidad: "Caballito",
    provincia: "Ciudad Autónoma de Buenos Aires",
    telefono1: "011-4000-2000",
    planes_bienestar: "TODOS",
    planes_pensando: "TODOS",
    tiene_bienestar: true,
    tiene_pensando: true,
    red: "FARMANEXUS",
  };

  for (const [quien, uid] of [
    ["admin sin edita_prestadores", U.kadm],
    ["lector con herramienta", U.kemp],
    ["interno sin herramienta", sinHerrUid],
    ["externo activo", extUid],
    ["inactivo con permiso", U.kinac],
  ]) {
    if (!uid) continue;
    ok(err(await usuario(uid, "select public.cartilla_reemplazar($1::text, $2::jsonb)", ["cartilla.xlsx", JSON.stringify([sedeMedica1])]), "no_autorizado"),
      `cartilla_reemplazar: ${quien} recibe no_autorizado`);
    ok(err(await usuario(uid, "select public.cartilla_sede_crear($1::jsonb)", [JSON.stringify(sedeMedica1)]), "no_autorizado"),
      `cartilla_sede_crear: ${quien} recibe no_autorizado`);
  }

  // Escritura directa bloqueada incluso para editor y admin
  ok(Boolean((await usuario(U.kop, "insert into public.cartilla_sedes (tipo, origen, razon_social) values ('medica', 'manual', 'Directo')")).error),
    "cartilla_sedes: editor no puede insertar directo (solo RPC)");
  ok(Boolean((await usuario(U.kadm, "insert into public.cartilla_importaciones (archivo_nombre, importado_por_nombre) values ('x.xlsx', 'Admin')")).error),
    "cartilla_importaciones: admin no puede insertar directo");
  ok(Boolean((await usuario(U.kop, "insert into public.cartilla_abm (ambito, tipo, razon_social, resumen, usuario_nombre) values ('medica', 'ALTA', 'X', 'X', 'X')")).error),
    "cartilla_abm: nadie puede insertar directo");

  // 4) Validaciones de entrada y reemplazo con editor autorizado (U.kop)
  ok(err(await usuario(U.kop, "select public.cartilla_reemplazar($1::text, $2::jsonb)", [" ", JSON.stringify([sedeMedica1])]), "archivo_invalido"),
    "cartilla_reemplazar rechaza archivo vacío");
  ok(err(await usuario(U.kop, "select public.cartilla_reemplazar($1::text, $2::jsonb)", ["c.xlsx", "[]"]), "sin_filas"),
    "cartilla_reemplazar rechaza arreglo vacío");
  ok(err(await usuario(U.kop, "select public.cartilla_reemplazar($1::text, $2::jsonb)", ["c.xlsx", JSON.stringify([{ ...sedeMedica1, tipo: "otro" }])]), "tipo_cartilla_invalido"),
    "cartilla_reemplazar rechaza tipo inválido");

  r = await usuario(U.kop, "select public.cartilla_reemplazar($1::text, $2::jsonb) as res", [
    "cartilla-dic-ficticia.xlsx",
    JSON.stringify([sedeMedica1, sedeFarmacia1]),
  ]);
  const resCart = r.rows[0]?.res;
  ok(
    !r.error && resCart?.cantidad_medica === 1 && resCart?.cantidad_farmacias === 1
      && resCart?.cuits_individual === 1 && resCart?.cuits_red === 1 && resCart?.sin_cuit === 0,
    "cartilla_reemplazar: carga 1 médica + 1 farmacia y calcula métricas verídicas en servidor"
  );

  const medGuardada = (await q("select id, prestador_id, jsonb_array_length(servicios)::int nserv from public.cartilla_sedes where tipo = 'medica' limit 1")).rows[0];
  const farmGuardada = (await q("select id, prestador_id from public.cartilla_sedes where tipo = 'farmacia' limit 1")).rows[0];
  ok(medGuardada?.prestador_id === idPubDef && medGuardada?.nserv === 2,
    "cartilla_reemplazar: conserva prestador_id válido y deduplica servicios (3 -> 2)");
  ok(farmGuardada?.prestador_id === null,
    "cartilla_reemplazar: prestador_id inexistente se pasa a null sin romper FK");

  // 5) RLS lectura: admin, editor y lector con herramienta ven las 2 sedes; interno sin herramienta, externo e inactivo ven 0
  for (const [quien, uid, esperado] of [
    ["admin", U.kadm, 2],
    ["editor", U.kop, 2],
    ["lector con herramienta", U.kemp, 2],
    ["interno sin herramienta", sinHerrUid, 0],
    ["externo activo", extUid, 0],
    ["inactivo con permiso", U.kinac, 0],
  ]) {
    if (!uid) continue;
    const cnt = (await usuario(uid, "select count(*)::int n from public.cartilla_sedes")).rows[0]?.n;
    const cntImp = (await usuario(uid, "select count(*)::int n from public.cartilla_importaciones")).rows[0]?.n;
    ok(cnt === esperado && cntImp === (esperado > 0 ? 1 : 0),
      `cartilla RLS: ${quien} ve ${esperado} sedes e importaciones acordes`);
  }

  // 6) Alta, edición, conservación en reimportación y baja + ABM
  r = await usuario(U.kop, "select public.cartilla_sede_crear($1::jsonb) as id", [JSON.stringify({
    tipo: "farmacia",
    razon_social: "FARMACIA MANUAL FICTICIA",
    cuit: "30-12121212-1",
    cuit_digitos: "30121212121",
    localidad: "Córdoba",
    provincia: "Córdoba",
    red: "DIRECTA",
    tiene_pensando: true,
    planes_pensando: "PS200",
  })]);
  const idFarmManual = r.rows[0]?.id;
  const abmAltaCart = (await usuario(U.kadm, "select ambito, tipo, razon_social from public.cartilla_abm where sede_id = $1", [idFarmManual])).rows[0];
  ok(!r.error && idFarmManual > 0 && abmAltaCart?.ambito === "farmacia" && abmAltaCart?.tipo === "ALTA",
    "cartilla_sede_crear: crea farmacia manual y registra ALTA en cartilla_abm");

  // Editar la sede médica importada -> marca editado_manualmente y registra MODIFICACION
  r = await usuario(U.kop, "select public.cartilla_sede_editar($1::bigint, $2::jsonb)", [medGuardada.id, JSON.stringify({
    razon_social: "SANATORIO VINCULADO FICTICIO",
    cuit: "30-44556677-8",
    cuit_digitos: "30445566778",
    direccion: "Av. Ficticia 1234",
    zona: "CABA",
    localidad: "Caballito",
    provincia: "Ciudad Autónoma de Buenos Aires",
    telefono1: "011-4000-9999",
    planes_bienestar: "EC-RG",
    planes_pensando: "PS100-PS200",
    tiene_bienestar: true,
    tiene_pensando: true,
    red: "DIRECTA",
    servicios: [
      { rubro: "SANATORIOS Y CLINICAS", tipoServicio: "INTERNACION", especialidad: "CLINICA MEDICA" },
      { rubro: "CONSULTORIOS EXTERNOS", tipoServicio: "AMBULATORIO", especialidad: "PEDIATRIA" },
    ],
  })]);
  const abmModCart = (await usuario(U.kadm, "select tipo, resumen from public.cartilla_abm where sede_id = $1 and tipo = 'MODIFICACION' order by id desc limit 1", [medGuardada.id])).rows[0];
  ok(!r.error && abmModCart?.tipo === "MODIFICACION" && abmModCart?.resumen.includes("Teléfono 1: 011-4000-1000 → 011-4000-9999") && abmModCart?.resumen.includes("Especialidades y servicios"),
    "cartilla_sede_editar: registra MODIFICACION con diff de teléfono y especialidades");

  // Reimportar SOLO tipo 'medica' -> conserva la sede médica editada manualmente Y NO borra las farmacias
  r = await usuario(U.kop, "select public.cartilla_reemplazar($1::text, $2::jsonb)", [
    "solo-medica.xlsx",
    JSON.stringify([{
      tipo: "medica",
      razon_social: "CLINICA NUEVA EXCEL FICTICIA",
      provincia: "Mendoza",
      servicios: [{ rubro: "CONSULTORIOS", tipoServicio: "AMBULATORIO", especialidad: "CLINICA MEDICA" }],
    }]),
  ]);
  const cntMedTras = (await q("select count(*)::int n from public.cartilla_sedes where tipo = 'medica'")).rows[0]?.n;
  const cntFarmTras = (await q("select count(*)::int n from public.cartilla_sedes where tipo = 'farmacia'")).rows[0]?.n;
  ok(!r.error && cntMedTras === 2 && cntFarmTras === 2,
    "cartilla_reemplazar: conserva editadas manualmente y al importar solo médica no borra farmacias");

  // Eliminar farmacia manual -> registra BAJA y borra fila
  ok(err(await usuario(U.kadm, "select public.cartilla_sede_eliminar($1::bigint)", [idFarmManual]), "no_autorizado"),
    "cartilla_sede_eliminar: admin sin edita_prestadores recibe no_autorizado");
  r = await usuario(U.kop, "select public.cartilla_sede_eliminar($1::bigint)", [idFarmManual]);
  const abmBajaCart = (await usuario(U.kadm, "select tipo, ambito, sede_id, razon_social from public.cartilla_abm where tipo = 'BAJA' order by id desc limit 1")).rows[0];
  ok(!r.error && abmBajaCart?.tipo === "BAJA" && abmBajaCart?.ambito === "farmacia" && abmBajaCart?.sede_id === null && abmBajaCart?.razon_social === "FARMACIA MANUAL FICTICIA",
    "cartilla_sede_eliminar: registra BAJA en cartilla_abm y borra la sede");
} catch (e) {
  ok(false, "cartilla_prestadores: la sección se cortó por un error inesperado: " + e.message);
}
await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");

// =====================================================================
// Permisos por horas: un rato de ausencia que un admin aprueba. Tablas
// propias, comprobantes en el mismo bucket "certificados", RPC del ciclo,
// horas aprobadas para Presencia, push acotado y timbre. Todo inventado.
// =====================================================================
await hasta("permisos_horas");
await sinSesion();
try {
  const P = {
    adm: "00000000-0000-0000-1b5b-000000000001", // admin
    adm2: "00000000-0000-0000-1b5b-000000000002", // otro admin
    emp: "00000000-0000-0000-1b5b-000000000003", // empleado dueño
    emp2: "00000000-0000-0000-1b5b-000000000004", // otro empleado
    inac: "00000000-0000-0000-1b5b-000000000005", // empleado inactivo
    ext: "00000000-0000-0000-1b5b-000000000006", // externo activo
    admInac: "00000000-0000-0000-1b5b-000000000007", // admin inactivo
    emp3: "00000000-0000-0000-1b5b-000000000008", // para bordes
  };
  const NADIE = "00000000-0000-0000-1b5b-0000000000ff";
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${P.adm}','per.admin@portal.interno','{"nombre":"Ada Admin Per"}'),
      ('${P.adm2}','per.admin2@portal.interno','{"nombre":"Abel Admin Per"}'),
      ('${P.emp}','per.emp@portal.interno','{"nombre":"Emma Empleada Per"}'),
      ('${P.emp2}','per.emp2@portal.interno','{"nombre":"Eloy Empleado Per"}'),
      ('${P.inac}','per.inac@portal.interno','{"nombre":"Irma Inactiva Per"}'),
      ('${P.ext}','per.ext@portal.interno','{"nombre":"Xavi Externo Per"}'),
      ('${P.admInac}','per.admin.inac@portal.interno','{"nombre":"Alda Admin Inactiva Per"}'),
      ('${P.emp3}','per.emp3@portal.interno','{"nombre":"Enzo Empleado Per"}');
    update public.perfiles set activo = true
     where id in ('${P.adm}','${P.adm2}','${P.emp}','${P.emp2}','${P.ext}','${P.emp3}');
    update public.perfiles set rol = 'admin' where id in ('${P.adm}','${P.adm2}','${P.admInac}');
    insert into public.externos (nombre) values ('Externa Permisos');
    update public.perfiles
       set tipo = 'externo', externo_id = (select id from public.externos where nombre = 'Externa Permisos')
     where id = '${P.ext}';
    delete from realtime.messages;
  `);

  const HAY = !!(await q("select to_regclass('public.permisos_horas') as t")).rows[0]?.t;
  const dia = async (n) =>
    (await q("select (((now() at time zone 'America/Argentina/Buenos_Aires')::date) + $1::int)::text as d", [n])).rows[0]?.d;
  const PEDIR = "select public.pedir_permiso_horas($1::uuid, $2::date, $3::time, $4::time, $5::text, $6::text, $7::jsonb) as id";
  const RESOLVER = "select public.resolver_permiso_horas($1::bigint, $2::text, $3::text)";
  const PEDIR_COMP = "select public.pedir_comprobante_permiso($1::bigint)";
  const AGREGAR = "select public.agregar_comprobante_permiso($1::bigint, $2::jsonb)";
  const CANCELAR = "select public.cancelar_permiso_horas($1::bigint, $2::text)";
  const DIAS = "select perfil_id, fecha::text as fecha, hora_desde::text as hora_desde, hora_hasta::text as hora_hasta from public.permisos_horas_dias($1::date, $2::date)";
  const SUSC = "select * from public.permiso_horas_suscripciones($1::bigint)";
  const AVISAR = "select public.avisar_inasistencia($1::uuid, $2::date, $3::date, $4::text, $5::text, $6::jsonb) as id";
  const SUBIR_CE = "insert into storage.objects (bucket_id, name, metadata) values ('certificados', $1, $2::jsonb) returning name";
  const VER_CE = "select name from storage.objects where bucket_id = 'certificados' and name = $1";
  const pedir = (uid, fecha, desde, hasta, { perfil = null, motivo = "tramite", com = null, arch = [] } = {}) =>
    usuario(uid, PEDIR, [perfil, fecha, desde, hasta, motivo, com, JSON.stringify(arch)]);
  const nuevo = async (uid, fecha, desde = "10:00", hasta = "12:00", opciones) =>
    Number((await pedir(uid, fecha, desde, hasta, opciones)).rows[0]?.id);
  const falta = (uid, d, h, arch = [], perfil = null) =>
    usuario(uid, AVISAR, [perfil, d, h, "enfermedad", null, JSON.stringify(arch)]);
  const fila = async (id) => (await q("select * from public.permisos_horas where id = $1", [id])).rows[0];
  const tipos = async (id) =>
    (await q("select tipo from public.permiso_horas_eventos where permiso_id = $1 order by id", [id])).rows.map((x) => x.tipo).join(",");
  const subirCe = async (uid, size = 2000) => {
    const nombre = `${uid}/${UA()}.pdf`;
    const res = await usuario(uid, SUBIR_CE, [nombre, meta("application/pdf", size)]);
    return res.error ? null : nombre;
  };
  const arch = (ruta, nombre = "comprobante.pdf") => ({ ruta, nombre, mime: "application/pdf" });
  const ve = async (uid, ruta) => (await usuario(uid, VER_CE, [ruta])).rows.length === 1;
  const cuantas = async (uid, tabla, columna, id) => {
    const res = await usuario(uid, `select count(*)::int as n from public.${tabla} where ${columna} = $1`, [id]);
    return res.error ? -1 : res.rows[0]?.n;
  };
  const denegado = (res) => /permission denied/.test(res?.error ?? "");
  const HOY = await dia(0);
  let r;

  // ---- 1) Estructura -------------------------------------------------
  const TABLAS = "('permisos_horas', 'permiso_horas_archivos', 'permiso_horas_eventos')";
  r = await q(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relname in ${TABLAS}`);
  ok(r.rows.length === 3 && r.rows.every((x) => x.relrowsecurity), "permisos por horas: las tres tablas existen con RLS activo");
  r = await q(`select count(*)::int total, count(*) filter (where cmd <> 'SELECT')::int escritura from pg_policies
                where schemaname = 'public' and tablename in ${TABLAS}`);
  ok(r.rows[0]?.total === 3 && r.rows[0]?.escritura === 0, "permisos por horas: las tres tablas solo tienen políticas de lectura");
  for (const tabla of ["permisos_horas", "permiso_horas_archivos", "permiso_horas_eventos"]) {
    r = await usuario(P.adm, `insert into public.${tabla} default values`);
    ok(denegado(r), `permisos por horas: ${tabla} no se escribe directo ni siendo admin`);
  }
  r = await q(`select string_agg(column_name, ',' order by ordinal_position) c from information_schema.columns
                where table_schema = 'public' and table_name = 'permisos_horas'`);
  ok(r.rows[0]?.c === "id,perfil_id,fecha,hora_desde,hora_hasta,motivo,comentario,estado,cargado_por,cargado_por_nombre,comprobante_pedido_en,resuelto_por,resuelto_por_nombre,resuelto_en,motivo_resolucion,creado_en,actualizado_en",
    "permisos_horas: las columnas de la spec");
  const FIRMAS = [
    "public.pedir_permiso_horas(uuid,date,time,time,text,text,jsonb)",
    "public.resolver_permiso_horas(bigint,text,text)",
    "public.pedir_comprobante_permiso(bigint)",
    "public.agregar_comprobante_permiso(bigint,jsonb)",
    "public.cancelar_permiso_horas(bigint,text)",
    "public.permisos_horas_dias(date,date)",
    "public.permiso_horas_suscripciones(bigint)",
  ];
  const permisos = [];
  for (const f of FIRMAS) {
    r = await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') u,
                        p.prosecdef, p.proconfig, obj_description(p.oid, 'pg_proc') as com
                   from pg_proc p where p.oid = '${f}'::regprocedure`);
    permisos.push(!r.error && r.rows[0]?.a === false && r.rows[0]?.u === true && r.rows[0]?.prosecdef === true && !!r.rows[0]?.com
      && (r.rows[0]?.proconfig ?? []).some((c) => c === 'search_path=""' || c === "search_path="));
  }
  ok(permisos.length === 7 && permisos.every(Boolean), "permisos por horas: las 7 RPC son security definer con search_path vacío y comentario, sin anon y con authenticated");
  r = await q("select pg_get_function_result('public.permisos_horas_dias(date,date)'::regprocedure) as t");
  ok(r.rows[0]?.t === "TABLE(perfil_id uuid, fecha date, hora_desde time without time zone, hora_hasta time without time zone)",
    "permisos_horas_dias solo devuelve persona, fecha y horas");
  r = await q("select prosrc from pg_proc where oid = 'public.pedir_permiso_horas(uuid,date,time,time,text,text,jsonb)'::regprocedure");
  ok(/pg_advisory_xact_lock\(hashtext\('inasistencias:'/.test(r.rows[0]?.prosrc ?? ""), "pedir_permiso_horas toma el mismo candado por persona que avisar_inasistencia");

  // ---- 2) Quién puede pedir -----------------------------------------
  const d1 = await dia(3);
  r = await pedir(P.emp, d1, "10:00", "12:00", { motivo: "turno_medico", com: "Control anual" });
  const A1 = Number(r.rows[0]?.id);
  ok(!r.error && A1 > 0, "pedir permiso: un empleado pide el suyo (p_perfil nulo)");
  let f = await fila(A1);
  ok(f?.perfil_id === P.emp && f?.estado === "pendiente" && f?.cargado_por === P.emp && f?.cargado_por_nombre === "Emma Empleada Per"
    && f?.hora_desde === "10:00:00" && f?.hora_hasta === "12:00:00" && f?.motivo === "turno_medico" && f?.comentario === "Control anual"
    && f?.comprobante_pedido_en === null && f?.resuelto_por === null && f?.resuelto_en === null,
  "pedir permiso: queda pendiente, con su dueño, horas, motivo y comentario");
  ok((await tipos(A1)) === "pedido", "pedir permiso: deja el evento 'pedido'");
  r = await pedir(P.emp2, d1, "10:00", "12:00", { perfil: P.emp2 });
  ok(!r.error && r.rows[0]?.id > 0, "pedir permiso: otra persona pide las mismas horas");
  r = await pedir(P.emp2, await dia(4), "10:00", "12:00", { perfil: P.emp });
  ok(A1 > 0 && err(r, "no_autorizado"), "pedir permiso: un empleado no pide por otro");
  for (const [quien, uid] of [["un externo", P.ext], ["un inactivo", P.inac], ["un admin inactivo", P.admInac]]) {
    r = await pedir(uid, d1, "10:00", "12:00");
    ok(A1 > 0 && err(r, "no_autorizado"), `pedir permiso: ${quien} no_autorizado`);
  }
  r = await como("anon", null, PEDIR, [null, d1, "10:00", "12:00", "tramite", null, "[]"]);
  ok(A1 > 0 && denegado(r), "pedir permiso: anon denegado");
  await sinSesion();
  r = await q(PEDIR, [null, d1, "10:00", "12:00", "tramite", null, "[]"]);
  ok(A1 > 0 && err(r, "no_autorizado"), "pedir permiso: sin sesión no_autorizado");
  r = await pedir(P.adm, await dia(5), "09:00", "10:00", { perfil: P.emp2 });
  const A2 = Number(r.rows[0]?.id);
  f = await fila(A2);
  ok(A2 > 0 && f?.perfil_id === P.emp2 && f?.cargado_por === P.adm && f?.cargado_por_nombre === "Ada Admin Per" && f?.estado === "pendiente",
    "pedir permiso: un admin carga por otro y queda quién lo cargó");
  for (const [quien, p] of [["inactiva", P.inac], ["externa", P.ext], ["inexistente", NADIE], ["admin inactivo", P.admInac]]) {
    r = await pedir(P.adm, d1, "10:00", "12:00", { perfil: p });
    ok(A2 > 0 && err(r, "persona_invalida"), `pedir permiso: un admin no carga por una persona ${quien} (persona_invalida)`);
  }

  // ---- 3) Fecha y horas ----------------------------------------------
  for (const [que, d] of [["nula", null], ["de hace 31 días", await dia(-31)], ["a 366 días", await dia(366)]]) {
    r = await pedir(P.emp3, d, "10:00", "12:00");
    ok(A1 > 0 && err(r, "fecha_invalida"), `pedir permiso: fecha ${que} da fecha_invalida`);
  }
  for (const [que, n] of [["de hace 30 días", -30], ["de hoy", 0], ["a 365 días", 365]]) {
    r = await pedir(P.emp3, await dia(n), "10:00", "12:00");
    ok(!r.error && r.rows[0]?.id > 0, `pedir permiso: fecha ${que} se acepta`);
  }
  const dh = await dia(40);
  for (const [que, desde, hasta] of [
    ["14 minutos", "10:00", "10:14"], ["hasta igual a desde", "10:00", "10:00"], ["hasta antes que desde", "12:00", "10:00"],
    ["desde nulo", null, "12:00"], ["hasta nulo", "10:00", null], ["desde con segundos", "10:00:30", "12:00"],
    ["hasta con fracción de segundo", "10:00", "12:00:00.5"],
  ]) {
    r = await pedir(P.emp3, dh, desde, hasta);
    ok(A1 > 0 && err(r, "horas_invalidas"), `pedir permiso: ${que} da horas_invalidas`);
  }
  r = await pedir(P.emp3, dh, "10:00", "10:15");
  ok(!r.error && r.rows[0]?.id > 0, "pedir permiso: 15 minutos justos se aceptan");
  const INSERTAR = `insert into public.permisos_horas (perfil_id, fecha, hora_desde, hora_hasta, motivo, comentario, estado, cargado_por, cargado_por_nombre)
                    values ($1, current_date, $2::time, $3::time, $4, null, $5, $1, 'x') returning id`;
  for (const [que, desde, hasta, motivo, estado] of [
    ["al menos 15 minutos", "10:00", "10:14", "tramite", "pendiente"],
    ["minutos enteros", "10:00:30", "12:00", "tramite", "pendiente"],
    ["comentario con 'otro'", "10:00", "12:00", "otro", "pendiente"],
    ["quién lo resolvió si está aprobado", "10:00", "12:00", "tramite", "aprobado"],
    ["un estado de la lista", "10:00", "12:00", "tramite", "avisada"],
  ]) {
    r = await q(INSERTAR, [P.emp3, desde, hasta, motivo, estado]);
    ok(A1 > 0 && /check/.test(r.error ?? ""), `permisos_horas: la tabla misma exige ${que}`);
  }

  // ---- 4) Motivo y comentario ----------------------------------------
  const MOTIVOS = ["enfermedad", "turno_medico", "familiar_enfermo", "examen", "tramite", "mudanza", "fallecimiento_familiar", "otro"];
  const aceptados = [];
  for (const [i, m] of MOTIVOS.entries()) {
    r = await pedir(P.emp3, await dia(50 + i), "10:00", "12:00", { motivo: m, com: "Detalle del motivo" });
    aceptados.push(!r.error && r.rows[0]?.id > 0);
  }
  ok(aceptados.length === 8 && aceptados.every(Boolean), "pedir permiso: acepta los 8 motivos de inasistencias");
  const dm = await dia(60);
  for (const m of ["vacaciones", "", null, "TRAMITE"]) {
    r = await pedir(P.emp3, dm, "10:00", "12:00", { motivo: m });
    ok(A1 > 0 && err(r, "motivo_invalido"), `pedir permiso: el motivo ${JSON.stringify(m)} da motivo_invalido`);
  }
  for (const com of [null, "  ", " ab "]) {
    r = await pedir(P.emp3, dm, "10:00", "12:00", { motivo: "otro", com });
    ok(A1 > 0 && err(r, "comentario_obligatorio"), `pedir permiso: 'otro' con comentario ${JSON.stringify(com)} da comentario_obligatorio`);
  }
  r = await pedir(P.emp3, dm, "10:00", "12:00", { com: "x".repeat(501) });
  ok(A1 > 0 && err(r, "comentario_largo"), "pedir permiso: 501 caracteres dan comentario_largo");
  r = await pedir(P.emp3, dm, "10:00", "12:00", { com: "x".repeat(500) });
  ok(!r.error && r.rows[0]?.id > 0, "pedir permiso: 500 caracteres se aceptan");

  // ---- 5) Choque con otro permiso ------------------------------------
  const ds = await dia(100);
  const S1 = await nuevo(P.emp3, ds, "10:00", "12:00");
  ok(S1 > 0, "choque: el primer permiso entra");
  for (const estado of ["pendiente", "aprobado"]) {
    if (estado === "aprobado") await usuario(P.adm, RESOLVER, [S1, "aprobado", null]);
    for (const [que, desde, hasta] of [
      ["mismo horario", "10:00", "12:00"], ["adentro", "10:30", "11:00"], ["lo cubre", "09:00", "13:00"],
      ["pisa el principio", "09:00", "10:15"], ["pisa el final", "11:45", "13:00"],
    ]) {
      r = await pedir(P.emp3, ds, desde, hasta);
      ok(S1 > 0 && err(r, "permiso_superpuesto"), `choque con un permiso ${estado}: ${que} da permiso_superpuesto`);
    }
  }
  r = await pedir(P.adm, ds, "11:00", "11:30", { perfil: P.emp3 });
  ok(S1 > 0 && err(r, "permiso_superpuesto"), "choque: un admin tampoco carga por encima");
  const S2 = await nuevo(P.emp3, ds, "08:00", "10:00");
  const S3 = await nuevo(P.emp3, ds, "12:00", "13:00");
  ok(S2 > 0 && S3 > 0, "choque: tocarse en el borde vale, antes y después");
  r = await pedir(P.emp3, await dia(101), "10:00", "12:00");
  ok(!r.error && r.rows[0]?.id > 0, "choque: el mismo horario otro día no choca");
  await usuario(P.adm, RESOLVER, [S1, "rechazado", "No corresponde"]);
  const S4 = await nuevo(P.emp3, ds, "10:00", "12:00");
  ok(S1 > 0 && S4 > 0, "choque: un rechazado no bloquea");
  await usuario(P.emp3, CANCELAR, [S4, null]);
  r = await pedir(P.emp3, ds, "10:00", "12:00");
  ok(S4 > 0 && !r.error && r.rows[0]?.id > 0, "choque: un cancelado no bloquea");

  // ---- 6) Choque con una falta ---------------------------------------
  const F1 = Number((await falta(P.emp, await dia(110), await dia(112))).rows[0]?.id);
  for (const estado of ["avisada", "justificada", "no_justificada"]) {
    if (estado !== "avisada") {
      await usuario(P.adm, "select public.resolver_inasistencia($1::bigint, $2::text, $3::text)", [F1, estado, "Motivo inventado"]);
    }
    r = await pedir(P.emp, await dia(111), "10:00", "12:00");
    ok(F1 > 0 && err(r, "dia_con_inasistencia"), `falta ${estado}: no se pide un permiso ese día (dia_con_inasistencia)`);
  }
  for (const n of [110, 112]) {
    r = await pedir(P.emp, await dia(n), "10:00", "12:00");
    ok(F1 > 0 && err(r, "dia_con_inasistencia"), `falta: el borde del rango (día ${n}) también bloquea`);
  }
  r = await pedir(P.adm, await dia(111), "10:00", "12:00", { perfil: P.emp });
  ok(F1 > 0 && err(r, "dia_con_inasistencia"), "falta: un admin tampoco carga un permiso ese día");
  r = await pedir(P.emp, await dia(113), "10:00", "12:00");
  ok(!r.error && r.rows[0]?.id > 0, "falta: el día siguiente sí se puede");
  await usuario(P.adm, "select public.cancelar_inasistencia($1::bigint, $2::text)", [F1, "Duplicada"]);
  r = await pedir(P.emp, await dia(111), "10:00", "12:00");
  ok(F1 > 0 && !r.error && r.rows[0]?.id > 0, "falta cancelada: no bloquea");
  r = await falta(P.emp, await dia(113), await dia(113));
  ok(HAY && !r.error && r.rows[0]?.id > 0, "una falta se puede avisar un día que ya tiene permiso (P8)");

  // ---- 7) Archivos ----------------------------------------------------
  const rutaPer = await subirCe(P.emp);
  ok(HAY && !!rutaPer && (await ve(P.emp, rutaPer)) && !(await ve(P.adm, rutaPer)), "archivos: sin registrar, lo lee quien lo subió y no un admin");
  r = await pedir(P.emp, await dia(120), "10:00", "12:00", { arch: [arch(rutaPer, "  turno\u0001/medico.pdf ")] });
  const C1 = Number(r.rows[0]?.id);
  ok(C1 > 0, "archivos: se pide un permiso con comprobante");
  r = await q("select ruta, nombre, mime, bytes, subido_por from public.permiso_horas_archivos where permiso_id = $1", [C1]);
  ok(r.rows.length === 1 && r.rows[0].ruta === rutaPer && r.rows[0].bytes === 2000 && r.rows[0].subido_por === P.emp && r.rows[0].nombre === "turnomedico.pdf",
    "archivos: guarda ruta, tamaño real, quién subió y el nombre limpio");
  ok((await tipos(C1)) === "pedido", "archivos: pedir con comprobante deja un solo evento 'pedido'");
  ok(C1 > 0 && (await ve(P.emp, rutaPer)), "archivos: el dueño lee el comprobante de su permiso");
  ok(C1 > 0 && (await ve(P.adm, rutaPer)), "archivos: un admin lee el comprobante de un permiso");
  for (const [quien, uid] of [["otro empleado", P.emp2], ["un externo", P.ext], ["un inactivo", P.inac], ["un admin inactivo", P.admInac]]) {
    ok(C1 > 0 && !(await ve(uid, rutaPer)), `archivos: ${quien} no lee el comprobante`);
  }
  r = await pedir(P.emp, await dia(121), "10:00", "12:00", { arch: [arch(rutaPer)] });
  ok(C1 > 0 && err(r, "archivo_usado"), "archivos: uno usado en un permiso no entra en otro");
  r = await falta(P.emp, await dia(121), await dia(121), [arch(rutaPer)]);
  ok(C1 > 0 && err(r, "archivo_usado"), "archivos: uno usado en un permiso no entra en una falta");
  const rutaFalta = await subirCe(P.emp);
  const F2 = Number((await falta(P.emp, await dia(122), await dia(122), [arch(rutaFalta)])).rows[0]?.id);
  r = await pedir(P.emp, await dia(123), "10:00", "12:00", { arch: [arch(rutaFalta)] });
  ok(F2 > 0 && err(r, "archivo_usado"), "archivos: uno usado en una falta no entra en un permiso");
  r = await falta(P.emp, await dia(123), await dia(123), [arch(rutaFalta)]);
  ok(HAY && F2 > 0 && err(r, "archivo_usado"), "archivos: el de una falta sigue sin entrar en otra falta");
  ok(HAY && F2 > 0 && (await ve(P.emp, rutaFalta)) && (await ve(P.adm, rutaFalta)) && !(await ve(P.emp2, rutaFalta)),
    "archivos: el de una falta lo siguen leyendo el dueño y los admins, y nadie más");
  const rutaAdm = await subirCe(P.adm);
  r = await pedir(P.adm, await dia(124), "10:00", "12:00", { perfil: P.emp2, arch: [arch(rutaAdm)] });
  const C2 = Number(r.rows[0]?.id);
  await sinSesion(); // nadie cambia sus propios permisos
  await q("update public.perfiles set rol = 'usuario' where id = $1", [P.adm]);
  ok(C2 > 0 && !(await ve(P.adm, rutaAdm)) && (await ve(P.emp2, rutaAdm)), "archivos: quien subió y ya no es admin deja de verlo; el dueño lo ve");
  await q("update public.perfiles set rol = 'admin' where id = $1", [P.adm]);
  const dn = await dia(125);
  r = await pedir(P.emp, dn, "10:00", "12:00", { arch: [arch(`${P.emp}/${UA()}.pdf`)] });
  ok(C1 > 0 && err(r, "archivo_no_encontrado"), "archivos: uno que no se subió da archivo_no_encontrado");
  r = await pedir(P.emp, dn, "10:00", "12:00", { arch: [arch(await subirCe(P.emp2))] });
  ok(C1 > 0 && err(r, "archivo_no_encontrado"), "archivos: uno de otra persona da archivo_no_encontrado");
  r = await pedir(P.emp, dn, "10:00", "12:00", { arch: [arch(await subirCe(P.emp, 4194305))] });
  ok(C1 > 0 && err(r, "archivo_grande"), "archivos: más de 4 MB da archivo_grande");
  r = await usuario(P.emp, PEDIR, [null, dn, "10:00", "12:00", "tramite", null, null]);
  ok(C1 > 0 && err(r, "archivos_invalidos"), "archivos: una lista nula da archivos_invalidos");
  r = await usuario(P.emp, PEDIR, [null, dn, "10:00", "12:00", "tramite", null, JSON.stringify({ ruta: "x" })]);
  ok(C1 > 0 && err(r, "archivos_invalidos"), "archivos: algo que no es una lista da archivos_invalidos");
  const seis = [];
  for (let i = 0; i < 6; i++) seis.push(arch(await subirCe(P.emp), `c${i}.pdf`));
  r = await pedir(P.emp, dn, "10:00", "12:00", { arch: seis });
  ok(C1 > 0 && err(r, "demasiados_archivos"), "archivos: 6 dan demasiados_archivos");
  r = await usuario(P.emp, AGREGAR, [C1, JSON.stringify(seis.slice(0, 5))]);
  ok(C1 > 0 && err(r, "demasiados_archivos"), "archivos: el tope de 5 es en total (1 que ya está más 5)");
  r = await usuario(P.emp, AGREGAR, [C1, JSON.stringify(seis.slice(0, 4))]);
  ok(C1 > 0 && !r.error, "archivos: con 4 más llega a 5");

  // ---- 8) Lectura de las tablas --------------------------------------
  for (const [tabla, col] of [["permisos_horas", "id"], ["permiso_horas_archivos", "permiso_id"], ["permiso_horas_eventos", "permiso_id"]]) {
    ok((await cuantas(P.emp, tabla, col, C1)) > 0, `${tabla}: el dueño lee lo suyo`);
    ok((await cuantas(P.adm2, tabla, col, C1)) > 0, `${tabla}: un admin lee lo ajeno`);
    for (const [quien, uid] of [["otro empleado", P.emp2], ["un externo", P.ext], ["un inactivo", P.inac], ["un admin inactivo", P.admInac]]) {
      ok((await cuantas(uid, tabla, col, C1)) === 0, `${tabla}: ${quien} no ve nada`);
    }
    r = await como("anon", null, `select * from public.${tabla}`);
    ok(denegado(r), `${tabla}: anon denegado`);
    await db.exec("set role authenticated; select set_config('request.jwt.claim.sub', '', false)");
    r = await q(`select count(*)::int n from public.${tabla}`);
    await db.exec("reset role");
    ok(r.rows[0]?.n === 0, `${tabla}: sin sesión no se ve nada`);
  }
  await q("update public.perfiles set activo = false where id = $1", [P.emp]);
  ok((await cuantas(P.emp, "permisos_horas", "id", C1)) === 0 && (await cuantas(P.emp, "permiso_horas_eventos", "permiso_id", C1)) === 0,
    "permisos por horas: el dueño que queda inactivo deja de ver los suyos");
  await q("update public.perfiles set activo = true where id = $1", [P.emp]);

  // ---- 9) Resolver ----------------------------------------------------
  const R1 = await nuevo(P.emp, await dia(130));
  for (const [quien, uid] of [["el dueño", P.emp], ["otro empleado", P.emp2], ["un externo", P.ext], ["un admin inactivo", P.admInac]]) {
    r = await usuario(uid, RESOLVER, [R1, "aprobado", null]);
    ok(R1 > 0 && err(r, "no_autorizado"), `resolver: ${quien} no_autorizado`);
  }
  r = await como("anon", null, RESOLVER, [R1, "aprobado", null]);
  ok(R1 > 0 && denegado(r), "resolver: anon denegado");
  for (const estado of ["pendiente", "cancelado", "justificada", null]) {
    r = await usuario(P.adm, RESOLVER, [R1, estado, "Motivo"]);
    ok(R1 > 0 && err(r, "estado_invalido"), `resolver: el estado ${JSON.stringify(estado)} da estado_invalido`);
  }
  r = await usuario(P.adm, RESOLVER, [R1, "aprobado", "x".repeat(501)]);
  ok(R1 > 0 && err(r, "motivo_largo"), "resolver: 501 caracteres dan motivo_largo");
  r = await usuario(P.adm, RESOLVER, [999999, "aprobado", null]);
  ok(err(r, "permiso_no_encontrado"), "resolver: un id inexistente da permiso_no_encontrado");
  for (const motivo of [null, "  "]) {
    r = await usuario(P.adm, RESOLVER, [R1, "rechazado", motivo]);
    ok(R1 > 0 && err(r, "motivo_obligatorio"), `resolver: rechazar con motivo ${JSON.stringify(motivo)} da motivo_obligatorio`);
  }
  r = await usuario(P.adm, RESOLVER, [R1, "aprobado", null]);
  f = await fila(R1);
  ok(!r.error && f?.estado === "aprobado" && f?.resuelto_por === P.adm && f?.resuelto_por_nombre === "Ada Admin Per" && f?.resuelto_en !== null
    && f?.motivo_resolucion === null, "resolver: aprobar sin motivo deja quién y cuándo");
  r = await usuario(P.adm, RESOLVER, [R1, "aprobado", "Otra vez"]);
  ok(R1 > 0 && err(r, "transicion_invalida"), "resolver: repetir la decisión da transicion_invalida");
  r = await usuario(P.adm2, RESOLVER, [R1, "rechazado", null]);
  ok(R1 > 0 && err(r, "motivo_obligatorio"), "resolver: cambiar aprobado a rechazado exige motivo");
  r = await usuario(P.adm2, RESOLVER, [R1, "rechazado", "Cambió la guardia"]);
  f = await fila(R1);
  ok(!r.error && f?.estado === "rechazado" && f?.resuelto_por === P.adm2 && f?.motivo_resolucion === "Cambió la guardia", "resolver: con motivo se cambia la decisión");
  r = await usuario(P.adm, RESOLVER, [R1, "aprobado", null]);
  ok(R1 > 0 && err(r, "motivo_obligatorio"), "resolver: cambiar rechazado a aprobado también exige motivo");
  ok((await tipos(R1)) === "pedido,aprobado,rechazado", "resolver: el historial guarda las dos decisiones");
  const Rprop = await nuevo(P.adm, await dia(131));
  r = await usuario(P.adm, RESOLVER, [Rprop, "aprobado", null]);
  ok(Rprop > 0 && err(r, "no_resolves_el_tuyo"), "resolver: un admin no resuelve el propio");
  r = await usuario(P.adm, PEDIR_COMP, [Rprop]);
  ok(Rprop > 0 && err(r, "no_resolves_el_tuyo"), "pedir comprobante: un admin no se lo pide a sí mismo");
  r = await usuario(P.adm2, RESOLVER, [Rprop, "aprobado", null]);
  ok(Rprop > 0 && !r.error, "resolver: otro admin sí lo resuelve");

  // Reaprobar un rechazado no puede pisar un permiso que entró mientras tanto.
  const rechazado = async (n) => {
    const id = await nuevo(P.emp3, await dia(n));
    await usuario(P.adm, RESOLVER, [id, "rechazado", "No corresponde"]);
    return id;
  };
  const reaprobar = (id) => usuario(P.adm, RESOLVER, [id, "aprobado", "Se revisó"]);
  for (const [estado, n] of [["aprobado", 160], ["pendiente", 161]]) {
    const viejo = await rechazado(n);
    const otro = await nuevo(P.emp3, await dia(n), "11:00", "13:00");
    if (estado === "aprobado") await usuario(P.adm, RESOLVER, [otro, "aprobado", null]);
    r = await reaprobar(viejo);
    ok(viejo > 0 && otro > 0 && err(r, "permiso_superpuesto") && (await fila(viejo))?.estado === "rechazado" && (await tipos(viejo)) === "pedido,rechazado",
      `resolver: no se reaprueba un rechazado que pisa un permiso ${estado} (permiso_superpuesto)`);
  }
  const RB = await rechazado(162);
  const RB1 = await nuevo(P.emp3, await dia(162), "08:00", "10:00");
  const RB2 = await nuevo(P.emp3, await dia(162), "12:00", "13:00");
  await usuario(P.adm, RESOLVER, [RB1, "aprobado", null]);
  r = await reaprobar(RB);
  ok(RB > 0 && RB1 > 0 && RB2 > 0 && !r.error && (await fila(RB))?.estado === "aprobado", "resolver: reaprobar un rechazado con otros que solo tocan el borde se puede");
  const RL = await rechazado(163);
  const RL1 = await nuevo(P.emp3, await dia(163));
  await usuario(P.emp3, CANCELAR, [RL1, null]);
  await rechazado(163);
  const RL2 = await nuevo(P.emp, await dia(163));
  r = await reaprobar(RL);
  ok(RL > 0 && RL1 > 0 && RL2 > 0 && !r.error, "resolver: sin choque (cancelados, rechazados y los de otra persona no cuentan) se reaprueba");
  const RF = await rechazado(164);
  const RF1 = Number((await falta(P.emp3, await dia(164), await dia(164))).rows[0]?.id);
  r = await reaprobar(RF);
  ok(RF > 0 && RF1 > 0 && !r.error, "resolver: una falta ese día no frena reaprobar (P8)");

  // ---- 10) Comprobante -------------------------------------------------
  const M1 = await nuevo(P.emp, await dia(132));
  for (const [quien, uid] of [["el dueño", P.emp], ["otro empleado", P.emp2], ["un externo", P.ext]]) {
    r = await usuario(uid, PEDIR_COMP, [M1]);
    ok(M1 > 0 && err(r, "no_autorizado"), `pedir comprobante: ${quien} no_autorizado`);
  }
  r = await usuario(P.adm, PEDIR_COMP, [999999]);
  ok(err(r, "permiso_no_encontrado"), "pedir comprobante: un id inexistente da permiso_no_encontrado");
  r = await usuario(P.adm, PEDIR_COMP, [M1]);
  ok(!r.error && (await fila(M1))?.comprobante_pedido_en != null && (await tipos(M1)) === "pedido,comprobante_pedido",
    "pedir comprobante: queda pedido y en el historial");
  const otra = arch(await subirCe(P.emp2));
  r = await usuario(P.emp2, AGREGAR, [M1, JSON.stringify([otra])]);
  const rNada = await usuario(P.emp2, AGREGAR, [999999, JSON.stringify([otra])]);
  ok(M1 > 0 && err(r, "permiso_no_encontrado") && r.error === rNada.error, "agregar comprobante: ajeno e inexistente dan el mismo permiso_no_encontrado");
  for (const [quien, uid] of [["un externo", P.ext], ["un inactivo", P.inac]]) {
    r = await usuario(uid, AGREGAR, [M1, "[]"]);
    ok(M1 > 0 && err(r, "no_autorizado"), `agregar comprobante: ${quien} no_autorizado`);
  }
  r = await usuario(P.emp, AGREGAR, [M1, "[]"]);
  ok(M1 > 0 && err(r, "archivos_invalidos"), "agregar comprobante: una lista vacía da archivos_invalidos");
  r = await usuario(P.emp, AGREGAR, [M1, JSON.stringify([arch(await subirCe(P.emp))])]);
  ok(!r.error && (await fila(M1))?.comprobante_pedido_en === null && (await tipos(M1)) === "pedido,comprobante_pedido,comprobante_agregado",
    "agregar comprobante: apaga el pedido y queda en el historial");
  await usuario(P.adm, RESOLVER, [M1, "rechazado", "No corresponde"]);
  r = await usuario(P.adm, AGREGAR, [M1, JSON.stringify([arch(await subirCe(P.adm))])]);
  ok(M1 > 0 && !r.error, "agregar comprobante: un admin suma uno a un rechazado");
  r = await usuario(P.adm, PEDIR_COMP, [M1]);
  ok(M1 > 0 && !r.error, "pedir comprobante: también sobre un rechazado");

  // ---- 11) Cancelar -----------------------------------------------------
  const K1 = await nuevo(P.emp, await dia(133));
  r = await usuario(P.emp2, CANCELAR, [K1, null]);
  const rK = await usuario(P.emp2, CANCELAR, [999999, null]);
  ok(K1 > 0 && err(r, "permiso_no_encontrado") && r.error === rK.error, "cancelar: ajeno e inexistente dan el mismo permiso_no_encontrado");
  for (const [quien, uid] of [["un externo", P.ext], ["un inactivo", P.inac]]) {
    r = await usuario(uid, CANCELAR, [K1, null]);
    ok(K1 > 0 && err(r, "no_autorizado"), `cancelar: ${quien} no_autorizado`);
  }
  r = await como("anon", null, CANCELAR, [K1, null]);
  ok(K1 > 0 && denegado(r), "cancelar: anon denegado");
  r = await usuario(P.emp, CANCELAR, [K1, "x".repeat(501)]);
  ok(K1 > 0 && err(r, "motivo_largo"), "cancelar: 501 caracteres dan motivo_largo");
  r = await usuario(P.emp, CANCELAR, [K1, null]);
  ok(!r.error && (await fila(K1))?.estado === "cancelado" && (await tipos(K1)) === "pedido,cancelado", "cancelar: el dueño cancela un pendiente sin motivo");
  r = await usuario(P.emp, CANCELAR, [K1, null]);
  ok(K1 > 0 && err(r, "transicion_invalida"), "cancelar: el dueño sobre un cancelado da transicion_invalida");
  r = await usuario(P.adm, CANCELAR, [K1, "Ya estaba"]);
  ok(K1 > 0 && err(r, "transicion_invalida"), "cancelar: un admin sobre un cancelado da transicion_invalida");
  r = await usuario(P.adm, RESOLVER, [K1, "aprobado", "Reviso"]);
  ok(K1 > 0 && err(r, "transicion_invalida"), "resolver: un cancelado da transicion_invalida");
  r = await usuario(P.adm, PEDIR_COMP, [K1]);
  ok(K1 > 0 && err(r, "transicion_invalida"), "pedir comprobante: sobre un cancelado da transicion_invalida");
  r = await usuario(P.emp, AGREGAR, [K1, JSON.stringify([arch(await subirCe(P.emp))])]);
  ok(K1 > 0 && err(r, "transicion_invalida"), "agregar comprobante: sobre un cancelado da transicion_invalida");
  const K2 = await nuevo(P.emp, await dia(-1));
  r = await usuario(P.emp, CANCELAR, [K2, null]);
  ok(K2 > 0 && !r.error, "cancelar: el dueño cancela un pendiente aunque ya haya pasado");
  const K3 = await nuevo(P.emp, await dia(5));
  await usuario(P.adm, RESOLVER, [K3, "aprobado", null]);
  r = await usuario(P.emp, CANCELAR, [K3, null]);
  ok(K3 > 0 && !r.error && (await fila(K3))?.estado === "cancelado", "cancelar: el dueño cancela un aprobado que todavía no empezó");
  const K4 = await nuevo(P.emp, await dia(-2));
  await usuario(P.adm, RESOLVER, [K4, "aprobado", null]);
  r = await usuario(P.emp, CANCELAR, [K4, null]);
  ok(K4 > 0 && err(r, "transicion_invalida") && (await fila(K4))?.estado === "aprobado", "cancelar: el dueño no cancela un aprobado ya empezado");
  for (const motivo of [null, "  "]) {
    r = await usuario(P.adm, CANCELAR, [K4, motivo]);
    ok(K4 > 0 && err(r, "motivo_obligatorio"), `cancelar: un admin con motivo ${JSON.stringify(motivo)} da motivo_obligatorio`);
  }
  r = await usuario(P.adm, CANCELAR, [K4, "Se cargó mal el horario"]);
  ok(!r.error && (await fila(K4))?.estado === "cancelado" && (await tipos(K4)) === "pedido,aprobado,cancelado", "cancelar: un admin cancela uno ya empezado, con motivo");
  r = await q("select motivo, autor_id, autor_nombre from public.permiso_horas_eventos where permiso_id = $1 and tipo = 'cancelado'", [K4]);
  ok(r.rows[0]?.motivo === "Se cargó mal el horario" && r.rows[0]?.autor_id === P.adm && r.rows[0]?.autor_nombre === "Ada Admin Per", "cancelar: el evento guarda motivo y autor");
  const K5 = await nuevo(P.emp, await dia(134));
  await usuario(P.adm, RESOLVER, [K5, "rechazado", "No corresponde"]);
  r = await usuario(P.emp, CANCELAR, [K5, null]);
  ok(K5 > 0 && err(r, "transicion_invalida"), "cancelar: el dueño no cancela un rechazado");
  const K6 = await nuevo(P.adm, await dia(-3));
  await usuario(P.adm2, RESOLVER, [K6, "aprobado", null]);
  r = await usuario(P.adm, CANCELAR, [K6, "Quiero sacarlo"]);
  ok(K6 > 0 && err(r, "transicion_invalida"), "cancelar: un admin sobre el propio ya empezado se trata como dueño");

  // Cerca de la hora actual, para que un error de huso horario (3 horas) se note.
  // Fecha y hora salen del mismo instante; si el tramo cruzara la medianoche, el
  // inicio se adelanta a las 23:44 y sigue del mismo lado de "ahora".
  const cercaDeAhora = async (minutos) =>
    (await q(`with t as (select date_trunc('minute', (now() at time zone 'America/Argentina/Buenos_Aires') + make_interval(mins => $1::int)) as i)
              select i::date::text as fecha, least(i::time, time '23:44')::text as desde,
                     (least(i::time, time '23:44') + interval '15 minutes')::text as hasta from t`, [minutos])).rows[0];
  for (const [minutos, empezo] of [[90, false], [-90, true]]) {
    const c = await cercaDeAhora(minutos);
    const id = await nuevo(P.emp2, c?.fecha, c?.desde, c?.hasta);
    await usuario(P.adm, RESOLVER, [id, "aprobado", null]);
    r = await usuario(P.emp2, CANCELAR, [id, null]);
    const estado = (await fila(id))?.estado;
    if (empezo) ok(id > 0 && err(r, "transicion_invalida") && estado === "aprobado", "cancelar: el dueño no cancela un aprobado que empezó hace 90 minutos (hora de Argentina)");
    else ok(id > 0 && !r.error && estado === "cancelado", "cancelar: el dueño cancela un aprobado que empieza en 90 minutos (hora de Argentina)");
  }

  // ---- 12) Días para Presencia ----------------------------------------
  await q("update public.permisos_horas set estado = 'cancelado'");
  const dd = await dia(300);
  const DPE = await nuevo(P.emp, dd);
  const DAP = await nuevo(P.emp, await dia(301), "09:00", "10:30", { com: "Comentario privado" });
  const DAP2 = await nuevo(P.emp2, await dia(302));
  const DRE = await nuevo(P.emp3, await dia(303));
  const DCA = await nuevo(P.emp3, await dia(304));
  for (const id of [DAP, DAP2, DCA]) await usuario(P.adm, RESOLVER, [id, "aprobado", null]);
  await usuario(P.adm, RESOLVER, [DRE, "rechazado", "Motivo privado"]);
  await usuario(P.adm, CANCELAR, [DCA, "Ya no"]);
  r = await usuario(P.adm, DIAS, [dd, await dia(310)]);
  ok(DPE > 0 && !r.error && r.rows.map((x) => x.perfil_id).join() === [P.emp, P.emp2].join(), "permisos_horas_dias: un admin ve a todos, solo los aprobados");
  ok(r.rows[0]?.fecha === (await dia(301)) && r.rows[0]?.hora_desde === "09:00:00" && r.rows[0]?.hora_hasta === "10:30:00", "permisos_horas_dias: fecha y horas del permiso");
  r = await usuario(P.adm, "select * from public.permisos_horas_dias($1::date, $2::date)", [dd, await dia(310)]);
  ok(r.rows.length > 0 && r.rows.every((x) => Object.keys(x).sort().join() === "fecha,hora_desde,hora_hasta,perfil_id"), "permisos_horas_dias: solo las columnas perfil_id, fecha, hora_desde y hora_hasta");
  r = await usuario(P.emp, DIAS, [dd, await dia(310)]);
  ok(!r.error && r.rows.length === 1 && r.rows[0].perfil_id === P.emp, "permisos_horas_dias: un empleado ve solo lo suyo");
  r = await usuario(P.adm, DIAS, [await dia(302), await dia(302)]);
  ok(!r.error && r.rows.length === 1 && r.rows[0].perfil_id === P.emp2, "permisos_horas_dias: los extremos del rango cuentan");
  for (const [que, d, h] of [["al revés", await dia(5), await dia(4)], ["con desde nulo", null, HOY], ["con hasta nulo", HOY, null]]) {
    r = await usuario(P.adm, DIAS, [d, h]);
    ok(err(r, "fecha_invalida"), `permisos_horas_dias: un rango ${que} da fecha_invalida`);
  }
  for (const [quien, uid] of [["un externo", P.ext], ["un inactivo", P.inac]]) {
    r = await usuario(uid, DIAS, [dd, await dia(310)]);
    ok(err(r, "no_autorizado"), `permisos_horas_dias: ${quien} no_autorizado`);
  }
  r = await como("anon", null, DIAS, [dd, await dia(310)]);
  ok(denegado(r), "permisos_horas_dias: anon denegado");
  r = await usuario(P.adm, "select * from public.inasistencias_dias($1::date, $2::date) where perfil_id = $3", [await dia(303), await dia(303), P.emp3]);
  ok(DRE > 0 && !r.error && r.rows.length === 0, "un permiso rechazado no aparece en inasistencias_dias");

  // ---- 13) Push acotado ------------------------------------------------
  await q("delete from public.push_suscripciones");
  for (const [uid, n] of [[P.adm, "adm"], [P.adm2, "adm2"], [P.emp, "emp"], [P.emp2, "emp2"], [P.admInac, "adminac"], [P.ext, "ext"]]) {
    await q("insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth) values ($1, $2, 'p256dh-de-prueba-1234', 'auth-de-prueba')",
      [uid, `https://push.ejemplo.test/per-${n}`]);
  }
  // Las secciones anteriores dejan admins activos: acá se miran solo los de esta.
  const fin = (res) => res.rows.map((x) => x.endpoint.split("/").pop()).filter((x) => x.startsWith("per-")).sort().join(",");
  const U1 = await nuevo(P.emp, await dia(140));
  r = await usuario(P.emp, SUSC, [U1]);
  ok(U1 > 0 && !r.error && fin(r) === "per-adm,per-adm2", "suscripciones de permiso: si pidió el dueño, las de los admins activos");
  ok(r.rows.length > 0 && r.rows.every((x) => Object.keys(x).sort().join() === "auth,endpoint,p256dh"), "suscripciones de permiso: solo endpoint, p256dh y auth");
  for (const [quien, uid, id] of [["un admin que no actuó", P.adm, U1], ["otro empleado", P.emp2, U1], ["un id inexistente", P.emp, 999999], ["un externo", P.ext, U1]]) {
    r = await usuario(uid, SUSC, [id]);
    ok(U1 > 0 && err(r, "no_autorizado"), `suscripciones de permiso: ${quien} no_autorizado`);
  }
  r = await como("anon", null, SUSC, [U1]);
  ok(denegado(r), "suscripciones de permiso: anon denegado");
  await usuario(P.adm, RESOLVER, [U1, "aprobado", null]);
  r = await usuario(P.adm, SUSC, [U1]);
  ok(!r.error && fin(r) === "per-emp", "suscripciones de permiso: si resolvió un admin, las del dueño");
  await q("alter table public.permiso_horas_eventos disable trigger user");
  await q("update public.permiso_horas_eventos set creado_en = now() - interval '11 minutes' where permiso_id = $1", [U1]);
  await q("alter table public.permiso_horas_eventos enable trigger user");
  r = await usuario(P.adm, SUSC, [U1]);
  ok(U1 > 0 && err(r, "no_autorizado"), "suscripciones de permiso: pasados 10 minutos, no_autorizado");
  await q("delete from public.push_suscripciones");

  // ---- 14) Timbre -------------------------------------------------------
  const tocados = async (id) => {
    const d = await avisos(`u:${P.emp}`);
    const a = await avisos("admins");
    await q("delete from realtime.messages");
    return d.length === 1 && a.length === 1 && [d[0], a[0]].every((x) => x.payload?.tipo === "inasistencia" && Number(x.payload?.id) === id
      && Object.keys(x.payload).sort().join() === "id,tipo");
  };
  await q("delete from realtime.messages");
  const T1 = await nuevo(P.emp, await dia(150), "10:00", "12:00", { motivo: "otro", com: "Texto privado" });
  ok(T1 > 0 && (await tocados(T1)), "timbre de permiso: pedir toca a u:<dueño> y a admins con solo {tipo, id}");
  await usuario(P.adm, RESOLVER, [T1, "aprobado", null]);
  ok(await tocados(T1), "timbre de permiso: resolver");
  await usuario(P.adm, PEDIR_COMP, [T1]);
  ok(await tocados(T1), "timbre de permiso: pedir comprobante");
  await usuario(P.emp, AGREGAR, [T1, JSON.stringify([arch(await subirCe(P.emp))])]);
  ok(await tocados(T1), "timbre de permiso: agregar comprobante");
  await usuario(P.adm, CANCELAR, [T1, "Motivo privado"]);
  ok(await tocados(T1), "timbre de permiso: cancelar");

  // ---- 15) Historial inmutable ------------------------------------------
  for (const [tabla, col] of [["permiso_horas_eventos", "tipo"], ["permiso_horas_archivos", "nombre"]]) {
    const n = (await q(`select count(*)::int n from public.${tabla}`)).rows[0]?.n;
    for (const [que, sql] of [["editan", `update public.${tabla} set ${col} = ${col}`], ["borran", `delete from public.${tabla}`], ["vacían", `truncate public.${tabla}`]]) {
      r = await q(sql);
      ok(n > 0 && /historial_no_se_modifica/.test(r.error ?? ""), `${tabla}: no se ${que} ni como superusuario`);
    }
  }

  // ---- 16) Campana -------------------------------------------------------
  r = await usuario(P.emp, "insert into public.avisos_leidos (clave) values ($1) returning clave", [`inasistencia:permiso-${T1}:resuelta`]);
  ok(T1 > 0 && !r.error, "avisos_leidos: la clave de un permiso pasa el control actual");
  await sinSesion();
} catch (e) {
  ok(false, "permisos por horas: la sección se cortó por un error inesperado: " + e.message);
}
await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");

// =====================================================================
// Avisos directos: avisos privados de una persona a otra (pueden llevar datos
// de salud). Los ven solo quien manda y quien recibe: ni un admin ve los
// ajenos. Tablas, bucket privado "avisos-directos", RPC de todo el ciclo,
// campana, listado, push acotado y timbre. Todo inventado.
// =====================================================================
await hasta("avisos_directos");
await sinSesion();
try {
  const P = (n) => `00000000-0000-0000-ad15-0000000000${String(n).padStart(2, "0")}`;
  const V = {
    azul: P(1), edu: P(2), // la pareja principal (quien manda es admin)
    otra: P(3), otro: P(4), // otra pareja
    adm: P(5), // admin ajeno
    emp: P(6), // empleado ajeno
    inac: P(7), // inactivo
    ext: P(8), // externo
    lis: P(9), lid: P(10), // pareja del listado
    pag: P(11), pad: P(12), // pareja de la paginación
  };
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${V.azul}','avd.azul@portal.interno','{"nombre":"Azul de prueba"}'),
      ('${V.edu}','avd.edu@portal.interno','{"nombre":"Eduardo de prueba"}'),
      ('${V.otra}','avd.otra@portal.interno','{"nombre":"Olga Otra Avd"}'),
      ('${V.otro}','avd.otro@portal.interno','{"nombre":"Omar Otro Avd"}'),
      ('${V.adm}','avd.admin@portal.interno','{"nombre":"Ariel Admin Avd"}'),
      ('${V.emp}','avd.emp@portal.interno','{"nombre":"Eva Empleada Avd"}'),
      ('${V.inac}','avd.inac@portal.interno','{"nombre":"Ines Inactiva Avd"}'),
      ('${V.ext}','avd.ext@portal.interno','{"nombre":"Ximena Externa Avd"}'),
      ('${V.lis}','avd.lis@portal.interno','{"nombre":"Lina Listado Avd"}'),
      ('${V.lid}','avd.lid@portal.interno','{"nombre":"Lalo Listado Avd"}'),
      ('${V.pag}','avd.pag@portal.interno','{"nombre":"Pia Paginas Avd"}'),
      ('${V.pad}','avd.pad@portal.interno','{"nombre":"Pedro Paginas Avd"}');
    update public.perfiles set activo = true
     where id in ('${V.azul}','${V.edu}','${V.otra}','${V.otro}','${V.adm}','${V.emp}','${V.ext}','${V.lis}','${V.lid}','${V.pag}','${V.pad}');
    update public.perfiles set rol = 'admin' where id in ('${V.azul}','${V.adm}');
    insert into public.externos (nombre) values ('Externa Avisos directos');
    update public.perfiles
       set tipo = 'externo', externo_id = (select id from public.externos where nombre = 'Externa Avisos directos')
     where id = '${V.ext}';
    delete from realtime.messages;
  `);
  // Los pares se cargan a mano al publicar: no hay pantalla ni RPC.
  for (const [de, a] of [[V.azul, V.edu], [V.azul, V.inac], [V.azul, V.ext], [V.otra, V.otro], [V.lis, V.lid], [V.pag, V.pad]]) {
    await q("insert into public.avisos_directos_pares (remitente_id, destinatario_id) values ($1, $2)", [de, a]);
  }

  const BUCKET = "avisos-directos";
  const CREAR_AD = "select public.crear_aviso_directo($1::uuid, $2::text, $3::text, $4::text, $5::boolean, $6::jsonb) as id";
  const CONFIRMAR = "select public.confirmar_visto_aviso_directo($1::bigint)";
  const DECIDIR = "select public.decidir_aviso_directo($1::bigint, $2::text, $3::text)";
  const RESPONDER_AD = "select public.responder_aviso_directo($1::bigint, $2::text, $3::jsonb)";
  const ANULAR = "select public.anular_aviso_directo($1::bigint, $2::text)";
  const LEIDO = "select public.marcar_leido_aviso_directo($1::bigint, $2::timestamptz)";
  const CONTAR = "select public.contar_avisos_directos() as n";
  const LISTAR = "select * from public.listar_avisos_directos($1::text, $2::text, $3::date, $4::date, $5::text, $6::integer)";
  const SUSC_AD = "select * from public.aviso_directo_suscripciones($1::bigint)";
  const DEST = "select id, nombre from public.avisos_directos_destinatarios()";
  const ACCESO = "select public.avisos_directos_acceso() as si";
  const SUBIR_AD = `insert into storage.objects (bucket_id, name, metadata) values ('${BUCKET}', $1, $2::jsonb) returning name`;
  const VER_AD = `select name from storage.objects where bucket_id = '${BUCKET}' and name = $1`;
  const TABLAS = ["avisos_directos", "avisos_directos_mensajes", "avisos_directos_archivos", "avisos_directos_eventos"];

  const denegado = (res) => /permission denied/.test(res?.error ?? "");
  const pausa = () => new Promise((listo) => setTimeout(listo, 5)); // que dos pasos no caigan en el mismo milisegundo
  const rutaAd = (uid, ext = "pdf") => `${uid}/${UA()}.${ext}`;
  const subirAd = async (uid, ext = "pdf", mime = "application/pdf", size = 2000) => {
    const nombre = rutaAd(uid, ext);
    const res = await usuario(uid, SUBIR_AD, [nombre, meta(mime, size)]);
    return res.error ? null : nombre;
  };
  const arch = (ruta, nombre = "documento.pdf", mime = "application/pdf") => ({ ruta, nombre, mime });
  const crear = (uid, para, extra = {}) => {
    const a = { tema: "general", titulo: "Aviso de prueba", detalle: "Detalle inventado", pide: false, archivos: [], ...extra };
    return usuario(uid, CREAR_AD, [para, a.tema, a.titulo, a.detalle, a.pide, JSON.stringify(a.archivos)]);
  };
  const nuevo = async (extra = {}, uid = V.azul, para = V.edu) => Number((await crear(uid, para, extra)).rows[0]?.id);
  const responder = (uid, id, texto, archivos = []) => usuario(uid, RESPONDER_AD, [id, texto, JSON.stringify(archivos)]);
  const fila = async (id) =>
    (await q(`select *, actualizado_en::text as actualizado_txt, visto_en::text as visto_txt,
                     novedad_remitente_en::text as nov_rem, novedad_destinatario_en::text as nov_des
                from public.avisos_directos where id = $1`, [id])).rows[0];
  const tipos = async (id) =>
    (await q("select tipo from public.avisos_directos_eventos where aviso_id = $1 order by id", [id])).rows.map((x) => x.tipo).join(",");
  const cuantos = async (tabla, id, col = "aviso_id") =>
    (await q(`select count(*)::int n from public.${tabla} where ${col} = $1`, [id])).rows[0]?.n;
  const contar = async (uid) => (await usuario(uid, CONTAR)).rows[0]?.n;
  const listar = (uid, f = {}) =>
    usuario(uid, LISTAR, [f.tema ?? null, f.estado ?? null, f.desde ?? null, f.hasta ?? null, f.texto ?? null, f.pagina ?? 1]);
  const limpiarTimbre = () => q("delete from realtime.messages");
  // Verdadero si el último paso tocó solo los timbres de las dos partes, con {tipo, id}.
  const timbreSoloDeLasPartes = async (id) => {
    const filas = (await q("select topic, event, payload, private from realtime.messages order by topic")).rows;
    return filas.map((x) => x.topic).join() === `u:${V.azul},u:${V.edu}`
      && filas.every((x) => x.event === "nuevo" && x.private === true && Object.keys(x.payload).sort().join() === "id,tipo"
        && x.payload.tipo === "aviso_directo" && Number(x.payload.id) === id);
  };
  let r;

  // ---- 1) Estructura -------------------------------------------------
  r = await q(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'avisos\\_directos%'`);
  ok(r.rows.length === 5 && r.rows.every((x) => x.relrowsecurity), "avisos directos: las cinco tablas existen con RLS activo");
  r = await q(`select tablename, cmd from pg_policies where schemaname = 'public' and tablename like 'avisos\\_directos%'`);
  ok(r.rows.length === 4 && r.rows.every((x) => x.cmd === "SELECT" && x.tablename !== "avisos_directos_pares"),
    "avisos directos: solo políticas de lectura, y ninguna en los pares");
  r = await q("select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1", [BUCKET]);
  ok(r.rows.length === 1 && r.rows[0].public === false && Number(r.rows[0].file_size_limit) === 4194304
    && [...r.rows[0].allowed_mime_types].sort().join() === "application/pdf,image/jpeg,image/png,image/webp",
  "bucket avisos-directos: privado, 4 MB, solo JPG, PNG, WebP y PDF");
  const FIRMAS = [
    "avisos_directos_destinatarios()",
    "avisos_directos_acceso()",
    "crear_aviso_directo(uuid,text,text,text,boolean,jsonb)",
    "confirmar_visto_aviso_directo(bigint)",
    "decidir_aviso_directo(bigint,text,text)",
    "responder_aviso_directo(bigint,text,jsonb)",
    "anular_aviso_directo(bigint,text)",
    "marcar_leido_aviso_directo(bigint,timestamp with time zone)",
    "contar_avisos_directos()",
    "listar_avisos_directos(text,text,date,date,text,integer)",
    "aviso_directo_suscripciones(bigint)",
  ];
  const permisos = [];
  for (const f of FIRMAS) {
    r = await q(`select has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') u,
                        p.prosecdef, p.proconfig, obj_description(p.oid, 'pg_proc') as comentario
                   from pg_proc p where p.oid = to_regprocedure('public.${f}')`);
    const x = r.rows[0];
    permisos.push(x?.a === false && x?.u === true && x?.prosecdef === !f.startsWith("listar_") && !!x?.comentario
      && (x?.proconfig ?? []).some((c) => c === 'search_path=""' || c === "search_path="));
  }
  ok(permisos.every(Boolean), "avisos directos: las 11 RPC con search_path vacío y comentario, sin anon; security definer salvo el listado (invoker)");
  r = await q(`select p.proname, has_function_privilege('authenticated', p.oid, 'execute') u,
                      has_function_privilege('anon', p.oid, 'execute') a
                 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'private' and p.proname ~ 'avisos?_directos?'`);
  const deUsuario = r.rows.filter((x) => x.u).map((x) => x.proname).sort().join();
  ok(r.rows.length > 4 && r.rows.every((x) => !x.a)
    && deUsuario === "aviso_directo_pendiente,puede_leer_ruta_aviso_directo,puede_subir_ruta_aviso_directo,puede_ver_aviso_directo",
  "avisos directos: de las ayudas privadas, authenticated ejecuta solo las de RLS y la del listado " + deUsuario);
  r = await q(`select pg_get_function_result(to_regprocedure('public.listar_avisos_directos(text,text,date,date,text,integer)')) as t`);
  ok(r.rows[0]?.t === "TABLE(id bigint, soy_remitente boolean, remitente_nombre text, destinatario_nombre text, tema text, titulo text, pide_decision boolean, estado text, visto_en timestamp with time zone, creado_en timestamp with time zone, pendiente boolean, total bigint)",
    "listar: devuelve las columnas acordadas y nunca el detalle");
  r = await q(`select p.proname, p.prosecdef, p.prosrc from pg_proc p where p.oid = to_regprocedure('private.tomar_aviso_directo(bigint)')`);
  ok(r.rows[0]?.prosecdef === true && /for update/.test(r.rows[0].prosrc), "avisos directos: la ayuda que toma el aviso es security definer y usa for update");
  r = await q(`select p.proname, p.prosrc from pg_proc p
                where p.proname in ('confirmar_visto_aviso_directo', 'decidir_aviso_directo', 'responder_aviso_directo',
                                    'anular_aviso_directo', 'marcar_leido_aviso_directo')`);
  ok(r.rows.length === 5 && r.rows.every((x) => /private\.tomar_aviso_directo\(p_id\)/.test(x.prosrc)),
    "avisos directos: las cinco RPC que cambian un aviso lo toman con esa ayuda");
  for (const tabla of TABLAS) {
    // tgtype 32 = TRUNCATE. Cada tabla con el suyo: con cascade alcanzaría el de otra.
    r = await q(`select count(*)::int n from pg_trigger g
                  where g.tgrelid = to_regclass('public.${tabla}') and not g.tgisinternal and g.tgenabled = 'O'
                    and (g.tgtype::int & 32) = 32
                    and g.tgfoid = to_regprocedure('private.avisos_directos_historial_inmutable()')`);
    ok(r.rows[0]?.n === 1, `${tabla}: tiene su propio disparador de vaciado`);
  }
  let sql = "";
  try {
    sql = fs.readFileSync(path.join(dir, "20261227120000_avisos_directos.sql"), "utf8");
  } catch { /* todavía no existe */ }
  ok(sql.length > 0 && !/es_admin|'admins'|avisos_leidos|permiso_eventos/.test(sql),
    "avisos directos: la migración no usa es_admin, ni el canal admins, ni toca avisos_leidos ni permiso_eventos");

  // ---- 2) Destinatarios, acceso y creación ---------------------------
  r = await usuario(V.azul, DEST);
  ok(r.rows.length === 1 && r.rows[0].id === V.edu && r.rows[0].nombre === "Eduardo de prueba",
    "destinatarios: solo su par activo e interno (no el inactivo ni el externo)");
  r = await usuario(V.edu, DEST);
  const hayDest = (await usuario(V.azul, DEST)).rows.length === 1;
  ok(hayDest && !r.error && r.rows.length === 0, "destinatarios: el par no vale en sentido contrario");
  ok((await usuario(V.azul, ACCESO)).rows[0]?.si === true && (await usuario(V.edu, ACCESO)).rows[0]?.si === true,
    "acceso: las dos partes de un par ven el módulo, aun sin avisos");
  const rutaAviso = await subirAd(V.azul);
  ok(!!rutaAviso, "storage: quien está en un par sube un PDF a su carpeta");

  await limpiarTimbre();
  r = await crear(V.azul, V.edu, {
    tema: "afiliado", titulo: "  Caso inventado Zzyzx  ", detalle: "\n Afiliado código 000 (inventado) \n", pide: true,
    archivos: [arch(rutaAviso, "pedido.pdf")],
  });
  const A = Number(r.rows[0]?.id);
  ok(!r.error && A > 0, "crear: con par, se crea " + (r.error ?? ""));
  ok(A > 0 && (await timbreSoloDeLasPartes(A)), "timbre al crear: {tipo, id} a las dos partes y a nadie más (nada a admins)");
  let f = await fila(A);
  ok(f?.remitente_id === V.azul && f?.destinatario_id === V.edu && f?.remitente_nombre === "Azul de prueba"
    && f?.destinatario_nombre === "Eduardo de prueba" && f?.tema === "afiliado" && f?.estado === "enviado" && f?.pide_decision === true
    && f?.titulo === "Caso inventado Zzyzx" && f?.detalle === "Afiliado código 000 (inventado)" && f?.visto_en === null
    && f?.decidido_en === null && f?.motivo === null && f?.nov_rem === null && f?.nov_des === null,
  "crear: queda enviado, sin ver, con los nombres guardados y el texto sin espacios de más");
  ok((await tipos(A)) === "creado", "crear: deja el evento 'creado'");
  r = await q("select mensaje_id, nombre, mime, bytes, subido_por from public.avisos_directos_archivos where aviso_id = $1", [A]);
  ok(r.rows.length === 1 && r.rows[0].mensaje_id === null && r.rows[0].nombre === "pedido.pdf" && r.rows[0].bytes === 2000
    && r.rows[0].subido_por === V.azul, "crear: registra el archivo del aviso (sin mensaje)");

  for (const [que, quien, para] of [
    ["sin par", V.azul, V.emp], ["en sentido contrario", V.edu, V.azul], ["a una persona inactiva", V.azul, V.inac],
    ["a un externo", V.azul, V.ext], ["a nadie", V.azul, null], ["a sí mismo", V.azul, V.azul], ["un admin ajeno", V.adm, V.edu],
  ]) {
    r = await crear(quien, para);
    ok(A > 0 && err(r, "destinatario_invalido"), `crear ${que}: destinatario_invalido`);
  }
  for (const [quien, uid] of [["inactiva", V.inac], ["externa", V.ext]]) {
    r = await crear(uid, V.edu);
    ok(A > 0 && err(r, "no_autorizado"), `crear: una persona ${quien} no_autorizado`);
  }
  r = await como("anon", null, CREAR_AD, [V.edu, "general", "Título", "Detalle", false, "[]"]);
  ok(denegado(r), "crear: anon denegado");
  await sinSesion();
  r = await q(CREAR_AD, [V.edu, "general", "Título", "Detalle", false, "[]"]);
  ok(A > 0 && err(r, "no_autorizado"), "crear: sin sesión no_autorizado");

  for (const tema of ["otro", "", null, "GENERAL"]) {
    r = await crear(V.azul, V.edu, { tema });
    ok(A > 0 && err(r, "tema_invalido"), `crear: tema ${JSON.stringify(tema)} da tema_invalido`);
  }
  for (const [que, titulo] of [["nulo", null], ["solo espacios", "  \n\t "], ["de 2", "  ab  "], ["de 121", "x".repeat(121)]]) {
    r = await crear(V.azul, V.edu, { titulo });
    ok(A > 0 && err(r, "titulo_invalido"), `crear: título ${que} da titulo_invalido`);
  }
  for (const [que, detalle] of [["nulo", null], ["vacío", ""], ["solo espacios", " \n\t "], ["de 4001", "x".repeat(4001)]]) {
    r = await crear(V.azul, V.edu, { detalle });
    ok(A > 0 && err(r, "detalle_invalido"), `crear: detalle ${que} da detalle_invalido`);
  }
  for (const [que, extra] of [["mínimos", { titulo: "abc", detalle: "x" }], ["máximos", { titulo: "x".repeat(120), detalle: "x".repeat(4000) }]]) {
    r = await crear(V.azul, V.edu, extra);
    ok(!r.error && r.rows[0]?.id > 0, `crear: los largos ${que} se aceptan`);
  }
  for (const tema of ["plata", "tarea_vencida"]) {
    r = await crear(V.azul, V.edu, { tema });
    ok(!r.error && r.rows[0]?.id > 0, `crear: el tema ${tema} se acepta`);
  }

  // ---- 3) Nadie más ve ni toca ---------------------------------------
  const B = await nuevo({ titulo: "Aviso de la otra pareja" }, V.otra, V.otro);
  ok(B > 0, "la otra pareja crea su propio aviso");
  ok((await responder(V.edu, A, "Respuesta inventada Plugh")).error === undefined && (await cuantos("avisos_directos_mensajes", A)) === 1,
    "responder: el destinatario contesta");
  for (const [quien, uid] of [["azul", V.azul], ["eduardo", V.edu]]) {
    const vistas = [];
    for (const tabla of TABLAS) {
      r = await usuario(uid, `select count(*)::int n from public.${tabla} where ${tabla === "avisos_directos" ? "id" : "aviso_id"} = $1`, [A]);
      vistas.push(r.rows[0]?.n > 0);
    }
    ok(vistas.every(Boolean), `lectura: ${quien} ve el aviso, sus mensajes, archivos y eventos`);
    ok((await usuario(uid, VER_AD, [rutaAviso])).rows.length === 1, `storage: ${quien} lee el archivo del aviso`);
  }
  const AJENOS = [
    ["un admin ajeno", V.adm, "aviso_no_encontrado"], ["un empleado", V.emp, "aviso_no_encontrado"],
    ["quien manda en la otra pareja", V.otra, "aviso_no_encontrado"], ["quien recibe en la otra pareja", V.otro, "aviso_no_encontrado"],
    ["un inactivo", V.inac, "no_autorizado"], ["un externo", V.ext, "no_autorizado"],
  ];
  const llamadas = (id) => [
    ["confirmar", CONFIRMAR, [id]], ["decidir", DECIDIR, [id, "aprobado", null]], ["responder", RESPONDER_AD, [id, "Intruso", "[]"]],
    ["anular", ANULAR, [id, "Intruso"]], ["marcar leído", LEIDO, [id, "2099-01-01"]], ["suscripciones", SUSC_AD, [id]],
  ];
  const antes = JSON.stringify(await fila(A));
  for (const [quien, uid, codigo] of AJENOS) {
    const vistas = [];
    for (const tabla of TABLAS) {
      r = await usuario(uid, `select count(*)::int n from public.${tabla} where ${tabla === "avisos_directos" ? "id" : "aviso_id"} = $1`, [A]);
      vistas.push(!r.error && r.rows[0]?.n === 0);
    }
    r = await usuario(uid, "select * from public.avisos_directos_pares");
    ok(A > 0 && vistas.every(Boolean) && denegado(r), `lectura: ${quien} no ve nada en las cinco tablas`);
    r = await usuario(uid, VER_AD, [rutaAviso]);
    ok(!!rutaAviso && !r.error && r.rows.length === 0, `storage: ${quien} no lee el archivo`);
    for (const [que, consulta, params] of llamadas(A)) {
      r = await usuario(uid, consulta, params);
      ok(A > 0 && err(r, codigo), `${que}: ${quien} recibe ${codigo}`);
    }
    r = await listar(uid);
    ok(A > 0 && (codigo === "no_autorizado" ? err(r, "no_autorizado") : !r.error && !r.rows.some((x) => Number(x.id) === A)),
      `listar: ${quien} nunca trae el aviso ajeno`);
  }
  for (const [quien, uid] of [["un admin ajeno", V.adm], ["un empleado", V.emp]]) {
    r = await usuario(uid, DEST);
    const sinDest = !r.error && r.rows.length === 0;
    ok(sinDest && (await contar(uid)) === 0 && (await usuario(uid, ACCESO)).rows[0]?.si === false,
      `${quien}: sin destinatarios, sin campana y sin menú`);
  }
  for (const [quien, uid] of [["un inactivo", V.inac], ["un externo", V.ext]]) {
    const d = await usuario(uid, DEST);
    const c = await usuario(uid, CONTAR);
    ok(err(d, "no_autorizado") && err(c, "no_autorizado") && (await usuario(uid, ACCESO)).rows[0]?.si === false,
      `${quien}: destinatarios y contar no_autorizado, y sin menú (aunque esté en un par)`);
  }
  for (const tabla of [...TABLAS, "avisos_directos_pares"]) {
    r = await como("anon", null, `select * from public.${tabla}`);
    ok(denegado(r), `lectura: anon no lee ${tabla}`);
  }
  r = await como("anon", null, VER_AD, [rutaAviso]);
  ok(!!rutaAviso && !r.error && r.rows.length === 0, "storage: anon no lee");
  for (const [que, consulta, params] of [
    ...llamadas(A), ["listar", LISTAR, [null, null, null, null, null, 1]], ["contar", CONTAR, []],
    ["destinatarios", DEST, []], ["acceso", ACCESO, []],
  ]) {
    r = await como("anon", null, consulta, params);
    ok(denegado(r), `${que}: anon denegado`);
  }
  for (const [que, consulta, params] of llamadas(999999)) {
    r = await usuario(V.azul, consulta, params);
    ok(A > 0 && err(r, "aviso_no_encontrado"), `${que}: un aviso inexistente da el mismo aviso_no_encontrado`);
  }
  ok(!!antes && antes !== undefined && A > 0 && JSON.stringify(await fila(A)) === antes, "los intentos ajenos no cambiaron nada del aviso");

  // ---- 4) Nadie escribe directo, nada se borra ------------------------
  for (const tabla of [...TABLAS, "avisos_directos_pares"]) {
    const ins = await usuario(V.adm, `insert into public.${tabla} default values`);
    const upd = await usuario(V.azul, `update public.${tabla} set creado_en = now()`);
    const del = await usuario(V.azul, `delete from public.${tabla}`);
    ok(denegado(ins) && denegado(upd) && denegado(del), `${tabla}: no se escribe directo, ni un admin ni las partes`);
  }
  r = await usuario(V.azul, "select * from public.avisos_directos_pares");
  ok(denegado(r), "pares: ni quien está en uno los lee directo");
  await sinSesion();
  for (const [col, valor] of [
    ["remitente_id", `'${V.adm}'`], ["remitente_nombre", "'x y z'"], ["destinatario_id", `'${V.adm}'`], ["destinatario_nombre", "'x y z'"],
    ["tema", "'plata'"], ["titulo", "'otro título'"], ["detalle", "'otro detalle'"], ["pide_decision", "false"], ["creado_en", "'2020-01-01'"],
  ]) {
    r = await q(`update public.avisos_directos set ${col} = ${valor} where id = $1`, [A]);
    ok(A > 0 && err(r, "historial_no_se_modifica"), `aviso: ${col} no se cambia, ni como superusuario`);
  }
  r = await q("delete from public.avisos_directos where id = $1", [A]);
  ok(A > 0 && err(r, "historial_no_se_modifica"), "aviso: no se borra, ni como superusuario");
  r = await q("truncate public.avisos_directos cascade");
  ok(err(r, "historial_no_se_modifica") && (await cuantos("avisos_directos", A, "id")) === 1, "aviso: no se vacía");
  for (const tabla of TABLAS.slice(1)) {
    const upd = await q(`update public.${tabla} set creado_en = now() where aviso_id = $1`, [A]);
    const del = await q(`delete from public.${tabla} where aviso_id = $1`, [A]);
    const tru = await q(`truncate public.${tabla} cascade`);
    ok([upd, del, tru].every((x) => err(x, "historial_no_se_modifica")) && (await cuantos(tabla, A)) > 0,
      `${tabla}: no se edita, borra ni vacía, ni como superusuario`);
  }

  // ---- 5) Visto y decisión -------------------------------------------
  const V1 = await nuevo();
  r = await usuario(V.azul, CONFIRMAR, [V1]);
  ok(V1 > 0 && err(r, "no_autorizado"), "confirmar: quien manda no confirma");
  r = await usuario(V.azul, DECIDIR, [A, "aprobado", null]);
  ok(A > 0 && err(r, "no_autorizado"), "decidir: quien manda no decide");
  r = await usuario(V.edu, ANULAR, [V1, "No corresponde"]);
  ok(V1 > 0 && err(r, "no_autorizado"), "anular: quien recibe no anula");
  await limpiarTimbre();
  r = await usuario(V.edu, CONFIRMAR, [V1]);
  f = await fila(V1);
  ok(!r.error && !!f?.visto_en && f?.estado === "enviado" && f?.nov_rem === null && f?.nov_des === null,
    "confirmar: marca visto y no crea novedad");
  ok(V1 > 0 && (await timbreSoloDeLasPartes(V1)), "timbre al confirmar: solo las dos partes");
  const vistoEn = f?.visto_txt;
  await pausa();
  r = await usuario(V.edu, CONFIRMAR, [V1]);
  ok(!!vistoEn && !r.error && (await fila(V1))?.visto_txt === vistoEn && (await tipos(V1)) === "creado,visto",
    "confirmar: repetirlo no hace nada (un solo evento 'visto')");
  r = await usuario(V.edu, DECIDIR, [V1, "aprobado", null]);
  ok(V1 > 0 && err(r, "transicion_invalida"), "decidir: un aviso que no pide decisión da transicion_invalida");

  const D1 = await nuevo({ pide: true });
  for (const d of ["anulado", "aprobar", "", null]) {
    r = await usuario(V.edu, DECIDIR, [D1, d, "Motivo"]);
    ok(D1 > 0 && err(r, "decision_invalida"), `decidir: ${JSON.stringify(d)} da decision_invalida`);
  }
  for (const motivo of [null, "", "  \n "]) {
    r = await usuario(V.edu, DECIDIR, [D1, "rechazado", motivo]);
    ok(D1 > 0 && err(r, "motivo_obligatorio"), `decidir: rechazar con motivo ${JSON.stringify(motivo)} da motivo_obligatorio`);
  }
  r = await usuario(V.edu, DECIDIR, [D1, "rechazado", "x".repeat(501)]);
  ok(D1 > 0 && err(r, "motivo_largo"), "decidir: 501 caracteres dan motivo_largo");
  ok((await fila(D1))?.estado === "enviado" && (await tipos(D1)) === "creado", "decidir: los rechazos no tocan el aviso");
  await limpiarTimbre();
  r = await usuario(V.edu, DECIDIR, [D1, "rechazado", "  Falta la cotización  "]);
  f = await fila(D1);
  ok(!r.error && f?.estado === "rechazado" && f?.motivo === "Falta la cotización" && !!f?.decidido_en && !!f?.visto_en
    && !!f?.nov_rem && f?.nov_des === null, "decidir: rechazar guarda motivo, marca visto y avisa a quien mandó");
  ok((await tipos(D1)) === "creado,visto,rechazado", "decidir: deja 'visto' y 'rechazado'");
  ok(D1 > 0 && (await timbreSoloDeLasPartes(D1)), "timbre al decidir: solo las dos partes");
  for (const d of ["aprobado", "rechazado"]) {
    r = await usuario(V.edu, DECIDIR, [D1, d, "Otra vez"]);
    ok(D1 > 0 && err(r, "transicion_invalida"), `decidir dos veces (${d}): transicion_invalida`);
  }
  r = await usuario(V.azul, ANULAR, [D1, "Tarde"]);
  ok(D1 > 0 && err(r, "transicion_invalida") && (await fila(D1))?.estado === "rechazado", "anular un aviso decidido: transicion_invalida (vale lo primero)");
  for (const [col, valor] of [["estado", "'aprobado'"], ["motivo", "'otro motivo'"], ["visto_en", "null"], ["decidido_en", "now()"]]) {
    r = await q(`update public.avisos_directos set ${col} = ${valor} where id = $1`, [D1]);
    ok(D1 > 0 && err(r, "historial_no_se_modifica"), `decisión definitiva: ${col} ya escrito no se cambia, ni como superusuario`);
  }
  const D2 = await nuevo({ pide: true });
  await usuario(V.edu, CONFIRMAR, [D2]);
  r = await usuario(V.edu, DECIDIR, [D2, "aprobado", "ignorado"]);
  f = await fila(D2);
  ok(!r.error && f?.estado === "aprobado" && f?.motivo === null && (await tipos(D2)) === "creado,visto,aprobado",
    "decidir: aprobar no lleva motivo y no repite el 'visto'");
  const insertarCrudo = (valores, para = V.edu) =>
    q(`insert into public.avisos_directos (remitente_id, remitente_nombre, destinatario_id, destinatario_nombre, tema, titulo, detalle,
         estado, pide_decision, visto_en, decidido_en, motivo)
       values ($1, 'x', $2, 'y', 'general', 'abc', 'x', ${valores})`, [V.azul, para]);
  for (const estado of ["aprobado", "rechazado"]) {
    for (const [que, resto] of [
      ["sin pide_decision", "false, now(), now()"], ["sin visto_en", "true, null, now()"], ["sin decidido_en", "true, now(), null"],
    ]) {
      r = await insertarCrudo(`'${estado}', ${resto}, 'Motivo'`);
      ok(err(r, "avisos_directos_decidido_coherente_check"), `la tabla misma rechaza un ${estado} ${que}`);
    }
  }
  for (const [estado, resto] of [["rechazado", "true, now(), now()"], ["anulado", "false, null, null"]]) {
    r = await insertarCrudo(`'${estado}', ${resto}, null`);
    ok(err(r, "avisos_directos_cierre_con_motivo_check"), `la tabla misma rechaza un ${estado} sin motivo`);
  }
  r = await insertarCrudo("'enviado', false, null, null, null", V.azul);
  ok(err(r, "avisos_directos_distintos_check"), "la tabla misma rechaza un aviso a sí mismo");
  const PAR = "insert into public.avisos_directos_pares (remitente_id, destinatario_id) values ($1, $2)";
  r = await q(PAR, [V.azul, V.edu]);
  ok(err(r, "avisos_directos_pares_pkey"), "pares: el mismo par no se carga dos veces (clave primaria doble)");
  r = await q(PAR, [V.azul, V.azul]);
  ok(err(r, "avisos_directos_pares_distintos_check"), "pares: nadie es par de sí mismo");
  r = await q(`insert into public.avisos_directos_archivos (aviso_id, ruta, mime, bytes, nombre, subido_por)
               values ($1, $2, 'application/pdf', 1, 'repetido.pdf', $3)`, [A, rutaAviso, V.azul]);
  ok(!!rutaAviso && err(r, "avisos_directos_archivos_ruta_key"), "archivos: la ruta es única");

  // ---- 6) Anular ------------------------------------------------------
  const N1 = await nuevo({ pide: true });
  for (const [motivo, codigo] of [[null, "motivo_obligatorio"], ["   ", "motivo_obligatorio"], ["x".repeat(501), "motivo_largo"]]) {
    r = await usuario(V.azul, ANULAR, [N1, motivo]);
    ok(N1 > 0 && err(r, codigo), `anular: motivo de ${motivo?.length ?? "nulo"} da ${codigo}`);
  }
  await limpiarTimbre();
  r = await usuario(V.azul, ANULAR, [N1, "  Me equivoqué  "]);
  f = await fila(N1);
  ok(!r.error && f?.estado === "anulado" && f?.motivo === "Me equivoqué" && f?.nov_des === null && f?.visto_en === null
    && (await tipos(N1)) === "creado,anulado", "anular uno sin ver: queda anulado y no crea novedad");
  ok(N1 > 0 && (await timbreSoloDeLasPartes(N1)), "timbre al anular: solo las dos partes");
  r = await usuario(V.edu, DECIDIR, [N1, "aprobado", null]);
  ok(N1 > 0 && err(r, "transicion_invalida"), "decidir uno anulado: transicion_invalida (vale lo primero)");
  r = await usuario(V.edu, CONFIRMAR, [N1]);
  ok(N1 > 0 && err(r, "transicion_invalida"), "confirmar uno anulado: transicion_invalida");
  r = await usuario(V.azul, ANULAR, [N1, "Otra vez"]);
  ok(N1 > 0 && err(r, "transicion_invalida"), "anular dos veces: transicion_invalida");
  for (const [quien, uid] of [["quien mandó", V.azul], ["quien recibe", V.edu]]) {
    r = await responder(uid, N1, "Tarde");
    ok(N1 > 0 && err(r, "transicion_invalida"), `responder uno anulado (${quien}): transicion_invalida`);
  }
  const N2 = await nuevo();
  await usuario(V.edu, CONFIRMAR, [N2]);
  await usuario(V.azul, ANULAR, [N2, "Ya no va"]);
  ok(N2 > 0 && !!(await fila(N2))?.nov_des, "anular uno ya visto: crea novedad en quien lo recibió");

  // ---- 7) Responder y marcar leído -----------------------------------
  const M1 = await nuevo({ pide: true });
  for (const [que, texto] of [["nulo", null], ["vacío", ""], ["solo espacios", "  \n "]]) {
    r = await responder(V.edu, M1, texto);
    ok(M1 > 0 && err(r, "respuesta_vacia"), `responder: texto ${que} sin archivo da respuesta_vacia`);
  }
  r = await responder(V.edu, M1, "x".repeat(2001));
  ok(M1 > 0 && err(r, "respuesta_larga"), "responder: 2001 caracteres dan respuesta_larga");
  ok((await fila(M1))?.visto_en === null && (await cuantos("avisos_directos_mensajes", M1)) === 0, "responder: los rechazos no marcan visto ni guardan nada");
  const abierto = (await fila(M1))?.actualizado_txt; // lo que Azul tiene en pantalla
  await pausa();
  await limpiarTimbre();
  r = await responder(V.edu, M1, "  " + "x".repeat(2000) + "  ");
  f = await fila(M1);
  ok(!r.error && !!f?.visto_en && !!f?.nov_rem && f?.nov_des === null && f?.estado === "enviado",
    "responder el destinatario: marca visto y deja novedad a quien mandó (2000 caracteres se aceptan)");
  ok(M1 > 0 && (await timbreSoloDeLasPartes(M1)), "timbre al responder: solo las dos partes");
  r = await responder(V.edu, M1, "Segunda");
  ok(!r.error && (await tipos(M1)) === "creado,visto" && (await cuantos("avisos_directos_mensajes", M1)) === 2,
    "responder dos veces: un solo evento 'visto' y las respuestas no dejan evento");
  r = await q("select autor_id, autor_nombre, texto from public.avisos_directos_mensajes where aviso_id = $1 order by id desc limit 1", [M1]);
  ok(r.rows[0]?.autor_id === V.edu && r.rows[0]?.autor_nombre === "Eduardo de prueba" && r.rows[0]?.texto === "Segunda", "responder: guarda autor, nombre y texto");

  r = await usuario(V.azul, LEIDO, [M1, abierto]);
  ok(!!abierto && !r.error && !!(await fila(M1))?.nov_rem, "marcar leído con una hora anterior a la respuesta: la novedad sigue prendida");
  r = await usuario(V.azul, LEIDO, [M1, null]);
  ok(M1 > 0 && !r.error && !!(await fila(M1))?.nov_rem, "marcar leído con hora nula: no hace nada");
  r = await usuario(V.edu, LEIDO, [M1, "2099-01-01"]);
  ok(M1 > 0 && !r.error && !!(await fila(M1))?.nov_rem, "marcar leído: la otra parte no apaga una novedad que no es suya");
  const novedad = (await fila(M1))?.nov_rem;
  r = await usuario(V.azul, LEIDO, [M1, novedad]);
  ok(!!novedad && !r.error && (await fila(M1))?.nov_rem === null, "marcar leído con la hora exacta de la novedad: se apaga");
  await responder(V.azul, M1, "Contesto yo");
  f = await fila(M1);
  ok(!!f?.nov_des && f?.nov_rem === null, "responder quien mandó: la novedad queda en quien recibe");
  await usuario(V.edu, LEIDO, [M1, f?.actualizado_txt]);
  ok(M1 > 0 && (await fila(M1))?.nov_des === null, "marcar leído: quien recibe apaga la suya");
  const M2 = await nuevo();
  await responder(V.azul, M2, "Agrego un dato");
  ok(M2 > 0 && (await fila(M2))?.visto_en === null, "responder quien mandó no marca visto");

  // ---- 8) Archivos ----------------------------------------------------
  const rutaEdu = await subirAd(V.edu);
  const rutaSinUsar = await subirAd(V.azul);
  ok(!!rutaEdu && !!rutaSinUsar, "storage: las dos partes suben a su carpeta");
  r = await usuario(V.azul, SUBIR_AD, [rutaAd(V.edu), meta("application/pdf")]);
  ok(!!rutaSinUsar && err(r, "row-level security"), "storage: no se sube a la carpeta de otra persona");
  r = await usuario(V.azul, SUBIR_AD, [`${V.azul}/cualquiera.pdf`, meta("application/pdf")]);
  ok(!!rutaSinUsar && err(r, "row-level security"), "storage: no se sube con otra forma de ruta");
  for (const [quien, uid] of [["un admin ajeno", V.adm], ["un empleado", V.emp], ["un inactivo", V.inac], ["un externo", V.ext]]) {
    r = await usuario(uid, SUBIR_AD, [rutaAd(uid), meta("application/pdf")]);
    ok(!!rutaSinUsar && err(r, "row-level security"), `storage: ${quien} no sube ni a su carpeta`);
  }
  ok((await usuario(V.azul, VER_AD, [rutaSinUsar])).rows.length === 1 && (await usuario(V.edu, VER_AD, [rutaSinUsar])).rows.length === 0
    && (await usuario(V.adm, VER_AD, [rutaSinUsar])).rows.length === 0, "storage: sin registrar, lo lee solo quien lo subió");
  await sinSesion();
  await q("update public.perfiles set activo = false where id = $1", [V.azul]);
  r = await usuario(V.azul, VER_AD, [rutaSinUsar]);
  const sinLeer = !r.error && r.rows.length === 0;
  await sinSesion();
  await q("update public.perfiles set activo = true where id = $1", [V.azul]);
  ok(!!rutaSinUsar && sinLeer && (await usuario(V.azul, VER_AD, [rutaSinUsar])).rows.length === 1,
    "storage: desactivado, quien subió deja de leer su archivo sin registrar");
  r = await usuario(V.azul, `update storage.objects set name = name where bucket_id = '${BUCKET}' returning name`);
  const rDel = await usuario(V.azul, `delete from storage.objects where bucket_id = '${BUCKET}' returning name`);
  ok(!!rutaSinUsar && r.rows.length === 0 && rDel.rows.length === 0 && (await usuario(V.azul, VER_AD, [rutaSinUsar])).rows.length === 1,
    "storage: un archivo subido no se pisa ni se borra");

  const png = await subirAd(V.azul, "png", "image/jpeg");
  const grande = await subirAd(V.azul, "pdf", "application/pdf", 4194305);
  const MALOS = [
    ["de otra persona", arch(rutaEdu), "archivo_no_encontrado"],
    ["que no se subió", arch(rutaAd(V.azul)), "archivo_no_encontrado"],
    ["ya usado", arch(rutaAviso), "archivo_usado"],
    ["de otro tipo que el subido", arch(png, "f.png", "image/png"), "archivos_invalidos"],
    ["de un tipo no admitido", arch(rutaAd(V.azul, "exe"), "x.exe", "application/x-msdownload"), "archivos_invalidos"],
    ["de más de 4 MB", arch(grande), "archivo_grande"],
    ["con una clave de más", { ...arch(rutaSinUsar), extra: 1 }, "archivos_invalidos"],
  ];
  const F1 = await nuevo();
  for (const [que, archivo, codigo] of MALOS) {
    r = await crear(V.azul, V.edu, { archivos: [archivo] });
    ok(!!rutaEdu && !!png && !!grande && err(r, codigo), `crear: un archivo ${que} da ${codigo}`);
    r = await responder(V.azul, F1, "Va", [archivo]);
    ok(F1 > 0 && !!grande && err(r, codigo), `responder: un archivo ${que} da ${codigo}`);
  }
  for (const lista of [{ ruta: rutaSinUsar }, null]) {
    const c = await usuario(V.azul, CREAR_AD, [V.edu, "general", "Título", "Detalle", false, lista && JSON.stringify(lista)]);
    const rr = await usuario(V.azul, RESPONDER_AD, [F1, "Va", lista && JSON.stringify(lista)]);
    ok(F1 > 0 && err(c, "archivos_invalidos") && err(rr, "archivos_invalidos"), `crear y responder: ${lista ? "algo que no es lista" : "nulo"} da archivos_invalidos`);
  }
  const seis = [];
  for (let i = 0; i < 6; i++) seis.push(arch(await subirAd(V.azul), `doc${i}.pdf`));
  r = await crear(V.azul, V.edu, { archivos: seis });
  ok(seis.every((x) => x.ruta) && err(r, "demasiados_archivos"), "crear: 6 archivos dan demasiados_archivos");
  r = await responder(V.azul, F1, "Dos", seis.slice(0, 2));
  ok(F1 > 0 && !!seis[0].ruta && err(r, "demasiados_archivos"), "responder: 2 archivos dan demasiados_archivos");
  r = await crear(V.azul, V.edu, { archivos: [seis[0], seis[0]] });
  ok(!!seis[0].ruta && err(r, "archivo_usado"), "crear: el mismo archivo dos veces da archivo_usado");
  ok((await cuantos("avisos_directos_mensajes", F1)) === 0 && F1 > 0, "los archivos rechazados no dejan respuestas a medias");
  const F5 = await nuevo({ archivos: seis.slice(0, 5) });
  ok(F5 > 0 && (await cuantos("avisos_directos_archivos", F5)) === 5, "crear: 5 archivos se aceptan");
  const justo = await subirAd(V.edu, "pdf", "application/pdf", 4194304);
  r = await responder(V.edu, F1, null, [arch(justo, " ../../nota\n.pdf ")]);
  ok(!r.error, "responder: solo un archivo, sin texto, y de 4 MB justos " + (r.error ?? ""));
  r = await q(`select a.nombre, m.texto, a.mensaje_id = m.id as ligado from public.avisos_directos_archivos a
                 join public.avisos_directos_mensajes m on m.id = a.mensaje_id where a.aviso_id = $1`, [F1]);
  ok(r.rows.length === 1 && r.rows[0].ligado === true && r.rows[0].texto === null && r.rows[0].nombre === "....nota.pdf",
    "responder: el archivo queda ligado al mensaje y con el nombre limpio");
  ok((await usuario(V.azul, VER_AD, [justo])).rows.length === 1 && (await usuario(V.adm, VER_AD, [justo])).rows.length === 0
    && !!justo, "storage: el archivo de la respuesta lo lee la otra parte y no un ajeno");

  // ---- 9) Sacar el par y desactivar ----------------------------------
  await sinSesion();
  await q("delete from public.avisos_directos_pares where remitente_id = $1 and destinatario_id = $2", [V.azul, V.edu]);
  r = await crear(V.azul, V.edu);
  ok(A > 0 && err(r, "destinatario_invalido"), "sin par: ya no se crea");
  ok((await usuario(V.azul, "select id from public.avisos_directos where id = $1", [A])).rows.length === 1
    && (await usuario(V.edu, "select id from public.avisos_directos where id = $1", [A])).rows.length === 1
    && (await usuario(V.azul, VER_AD, [rutaAviso])).rows.length === 1
    && (await usuario(V.azul, ACCESO)).rows[0]?.si === true && (await usuario(V.edu, ACCESO)).rows[0]?.si === true,
  "sacar el par no quita el histórico ni el menú");
  r = await responder(V.edu, A, "Sigo contestando sin par");
  ok(!r.error && !!(await subirAd(V.edu)), "sacar el par: se puede seguir respondiendo y subiendo en lo que ya existe");
  await q("insert into public.avisos_directos_pares (remitente_id, destinatario_id) values ($1, $2)", [V.azul, V.edu]);

  await q("update public.perfiles set activo = false where id = $1", [V.edu]);
  r = await usuario(V.edu, "select id from public.avisos_directos");
  ok(A > 0 && !r.error && r.rows.length === 0 && (await usuario(V.edu, VER_AD, [rutaAviso])).rows.length === 0
    && err(await usuario(V.edu, CONTAR), "no_autorizado") && err(await responder(V.edu, A, "Inactivo"), "no_autorizado"),
  "desactivar a una parte: esa persona pierde el acceso");
  ok((await usuario(V.azul, "select id from public.avisos_directos where id = $1", [A])).rows.length === 1
    && (await usuario(V.azul, VER_AD, [rutaAviso])).rows.length === 1
    && (await listar(V.azul, { texto: "Zzyzx" })).rows.length === 1, "desactivar a una parte: la otra conserva el histórico");
  r = await usuario(V.azul, DEST);
  ok(!r.error && r.rows.length === 0 && err(await crear(V.azul, V.edu), "destinatario_invalido"), "desactivada: ya no es destinataria");
  await sinSesion();
  await q("update public.perfiles set activo = true where id = $1", [V.edu]);

  // ---- 10) Campana y listado -----------------------------------------
  // Filas sembradas como superusuario, con fecha fija (nada se puede editar después).
  const sembrar = async (s, de = V.lis, a = V.lid) =>
    Number((await q(`insert into public.avisos_directos (remitente_id, remitente_nombre, destinatario_id, destinatario_nombre, tema, titulo,
                       detalle, pide_decision, estado, visto_en, decidido_en, motivo, novedad_remitente_en, novedad_destinatario_en, creado_en)
                     values ($1, 'Quien manda', $2, 'Quien recibe', $3, $4, $5, $6, $7,
                       case when $8::boolean then now() end, case when $7 in ('aprobado', 'rechazado') then now() end,
                       case when $7 in ('rechazado', 'anulado') then 'Motivo inventado' end,
                       case when $9::boolean then now() end, case when $10::boolean then now() end, $11::timestamptz)
                     returning id`, [de, a, s.tema ?? "general", s.titulo, s.detalle ?? "Detalle", !!s.pide, s.estado ?? "enviado",
      !!s.visto, !!s.novR, !!s.novD, s.creado])).rows[0]?.id);
  const SEMILLAS = [
    { titulo: "Listado uno" },
    { titulo: "Compra con 50% de anticipo", tema: "plata", visto: true },
    { titulo: "Listado tres", detalle: "Va el informe_final", visto: true, pide: true },
    { titulo: "Compra de 500 pesos", tema: "plata", pide: true },
    { titulo: "Listado cinco", detalle: "Va el informeXfinal", visto: true, pide: true, estado: "aprobado", novR: true },
    { titulo: "Listado seis", detalle: "Consultó Pérez", tema: "afiliado", visto: true, pide: true, estado: "rechazado" },
    { titulo: "Listado siete", estado: "anulado", novD: true },
    { titulo: "Listado ocho", estado: "anulado", visto: true, pide: true },
    { titulo: "Listado nueve", estado: "anulado", visto: true, novD: true, tema: "tarea_vencida" },
    { titulo: "Listado diez", visto: true, novD: true, novR: true },
  ];
  const L = [];
  for (let i = 0; i < SEMILLAS.length; i++) L.push(await sembrar({ ...SEMILLAS[i], creado: `2026-05-10T15:${10 + i}:00Z` }));
  // Qué filas trajo, por número de semilla (1 a 10).
  const numeros = (res) => res.rows.map((x) => L.indexOf(Number(x.id)) + 1).join();
  r = await listar(V.lid);
  ok(numeros(r) === "10,9,4,3,1,8,7,6,5,2", "listar (quien recibe): pendientes primero y después los más nuevos " + numeros(r));
  ok(r.rows.filter((x) => x.pendiente).length === 5 && r.rows.every((x) => x.soy_remitente === false && Number(x.total) === 10),
    "listar: marca los 5 pendientes (sin ver, sin decidir o con novedad; no el anulado sin ver), con el total");
  ok((await contar(V.lid)) === 5, "contar (quien recibe): los mismos 5");
  r = await listar(V.lis);
  ok(numeros(r) === "10,5,9,8,7,6,4,3,2,1" && r.rows.filter((x) => x.pendiente).length === 2 && r.rows.every((x) => x.soy_remitente === true),
    "listar (quien manda): pendientes solo los que tienen novedad " + numeros(r));
  ok((await contar(V.lis)) === 2, "contar (quien manda): los mismos 2");
  r = await listar(V.lis, { texto: "Compra con" });
  ok(r.rows[0]?.remitente_nombre === "Quien manda" && r.rows[0]?.destinatario_nombre === "Quien recibe" && r.rows[0]?.tema === "plata"
    && r.rows[0]?.titulo === "Compra con 50% de anticipo" && r.rows[0]?.estado === "enviado" && !!r.rows[0]?.visto_en
    && !!r.rows[0]?.creado_en && r.rows[0]?.pide_decision === false, "listar: cada fila trae sus datos");
  for (const [estado, esperado] of [["sin_ver", "4,1"], ["visto", "10,2"], ["espera_decision", "3"], ["aprobado", "5"],
    ["rechazado", "6"], ["anulado", "9,8,7"]]) {
    r = await listar(V.lid, { estado });
    ok(numeros(r) === esperado && Number(r.rows[0]?.total) === r.rows.length, `listar por estado ${estado}: ${numeros(r)}`);
  }
  for (const [tema, esperado] of [["plata", "4,2"], ["afiliado", "6"], ["tarea_vencida", "9"]]) {
    r = await listar(V.lid, { tema });
    ok(numeros(r) === esperado, `listar por tema ${tema}: ${numeros(r)}`);
  }
  for (const [que, texto, esperado] of [
    ["el título", "listado tres", "3"], ["el detalle, sin tildes", "perez", "6"], ["mayúsculas y tildes", "CONSULTO PÉREZ", "6"],
    ["% literal", "50%", "2"], ["un % solo", "%", "2"], ["_ literal", "informe_final", "3"], ["un _ solo", "_", "3"],
    ["una barra invertida", "\\", ""], ["solo espacios (sin filtro)", "   ", "10,9,4,3,1,8,7,6,5,2"],
    ["200 caracteres", "x".repeat(200), ""],
  ]) {
    r = await listar(V.lid, { texto });
    ok(L[0] > 0 && !r.error && numeros(r) === esperado, `buscar ${que}: ${numeros(r)}`);
  }
  await responder(V.lid, L[1], "Ojo con la clave Frobozz");
  r = await listar(V.lis, { texto: "frobozz" });
  ok(numeros(r) === "2", "listar encuentra por el texto de una respuesta");
  r = await listar(V.lid, { texto: "Zzyzx" });
  ok((await listar(V.edu, { texto: "Zzyzx" })).rows.length === 1 && !r.error && r.rows.length === 0,
    "listar: buscar nunca trae avisos ajenos");
  r = await listar(V.lid, { texto: "plugh" });
  ok((await listar(V.azul, { texto: "plugh" })).rows.length === 1 && !r.error && r.rows.length === 0,
    "listar: tampoco por una respuesta de un aviso ajeno");
  const nocturno = await sembrar({ titulo: "Aviso nocturno", creado: "2026-03-10T02:30:00Z" });
  const porDia = async (desde, hasta) => (await listar(V.lid, { desde, hasta })).rows.map((x) => Number(x.id)).join();
  ok(nocturno > 0 && (await porDia("2026-03-09", "2026-03-09")) === String(nocturno), "fechas: cuenta el día de Argentina (02:30 UTC es el día anterior)");
  ok(nocturno > 0 && (await porDia("2026-03-10", "2026-03-10")) === "", "fechas: no cuenta el día en UTC");
  ok(nocturno > 0 && (await porDia(null, "2026-03-09")) === String(nocturno)
    && (await porDia("2026-03-10", null)).split(",").length === 10, "fechas: desde y hasta valen por separado");
  for (const [que, filtros] of [
    ["texto de 201", { texto: "x".repeat(201) }], ["texto de 5000", { texto: "x".repeat(5000) }], ["página 0", { pagina: 0 }],
    ["tema desconocido", { tema: "otro" }], ["estado desconocido", { estado: "enviado" }],
    ["hasta antes que desde", { desde: "2026-05-02", hasta: "2026-05-01" }],
  ]) {
    r = await listar(V.lid, filtros);
    ok(err(r, "filtro_invalido"), `listar: ${que} da filtro_invalido`);
  }
  for (let i = 0; i < 25; i++) await sembrar({ titulo: `Página ${i}`, creado: `2026-04-01T12:${10 + i}:00Z` }, V.pag, V.pad);
  const p1 = await listar(V.pad, { pagina: 1 });
  const p2 = await listar(V.pad, { pagina: 2 });
  const p3 = await listar(V.pad, { pagina: 3 });
  ok(p1.rows.length === 20 && p2.rows.length === 5 && !p3.error && p3.rows.length === 0 && Number(p2.rows[0]?.total) === 25
    && new Set([...p1.rows, ...p2.rows].map((x) => x.id)).size === 25, "listar: páginas de 20, sin repetir, con el total");
  r = await listar(V.pad, { pagina: 2147483647 });
  ok(p1.rows.length === 20 && !r.error && r.rows.length === 0, "listar: una página enorme no rompe");
  r = await listar(V.pad, { pagina: null });
  ok(r.rows.length === 20, "listar: sin página es la primera");

  // ---- 11) buscador general ------------------------------------------
  const enGeneral = [];
  for (const [uid, texto] of [[V.azul, "Zzyzx"], [V.edu, "Zzyzx"], [V.azul, "Plugh"], [V.adm, "Zzyzx"]]) {
    r = await usuario(uid, "select * from public.buscar($1::text, 20)", [texto]);
    enGeneral.push(!r.error && r.rows.length === 0);
  }
  ok((await listar(V.azul, { texto: "Zzyzx" })).rows.length === 1 && enGeneral.every(Boolean), "buscar(): el buscador general no devuelve avisos directos");

  // ---- 12) Suscripciones push ----------------------------------------
  await sinSesion();
  await q("delete from public.push_suscripciones");
  for (const [uid, n] of [[V.azul, "avd-azul"], [V.edu, "avd-edu"], [V.adm, "avd-adm"]]) {
    await q("insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth, ultimo_uso_en) values ($1, $2, 'p256dh-de-prueba-1234', 'auth-de-prueba', '2020-01-01')",
      [uid, `https://push.ejemplo.test/${n}`]);
  }
  const extremos = async (uid, id) => {
    const res = await usuario(uid, SUSC_AD, [id]);
    return res.error ?? res.rows.map((x) => x.endpoint.split("/").pop()).join();
  };
  const S1 = await nuevo();
  r = await usuario(V.azul, SUSC_AD, [S1]);
  ok(S1 > 0 && r.rows.length === 1 && r.rows[0].endpoint.endsWith("avd-edu") && r.rows[0].p256dh === "p256dh-de-prueba-1234"
    && r.rows[0].auth === "auth-de-prueba", "suscripciones: quien acaba de crear recibe las de la otra parte");
  r = await q("select count(*)::int n from public.push_suscripciones where ultimo_uso_en > now() - interval '1 minute'");
  ok(r.rows[0]?.n === 1, "suscripciones: anota el último uso solo en las que devuelve");
  ok(S1 > 0 && /no_autorizado/.test(await extremos(V.edu, S1)), "suscripciones: quien no hizo nada todavía no_autorizado");
  // Un aviso viejo: todo lo hecho en él tiene más de 10 minutos.
  const viejo = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const S2 = await sembrar({ titulo: "Aviso viejo", visto: true, creado: viejo }, V.azul, V.edu);
  for (const [tipo, uid] of [["creado", V.azul], ["visto", V.edu]]) {
    await q("insert into public.avisos_directos_eventos (aviso_id, tipo, autor_id, autor_nombre, creado_en) values ($1, $2, $3, 'x', $4)", [S2, tipo, uid, viejo]);
  }
  await q("insert into public.avisos_directos_mensajes (aviso_id, autor_id, autor_nombre, texto, creado_en) values ($1, $2, 'x', 'Primera', $3)", [S2, V.azul, viejo]);
  ok(S2 > 0 && /no_autorizado/.test(await extremos(V.azul, S2)) && /no_autorizado/.test(await extremos(V.edu, S2)),
    "suscripciones: pasados los 10 minutos, no_autorizado");
  await responder(V.azul, S2, "Segunda");
  ok((await extremos(V.azul, S2)) === "avd-edu" && (await tipos(S2)) === "creado,visto",
    "suscripciones: después de una segunda respuesta (sin evento) salen las de la otra parte");
  ok(S2 > 0 && /no_autorizado/.test(await extremos(V.edu, S2)), "suscripciones: la respuesta de una parte no habilita a la otra");
  await responder(V.edu, S2, "Contesto");
  ok((await extremos(V.edu, S2)) === "avd-azul", "suscripciones: quien recibe, al responder, obtiene las de quien mandó");
  await sinSesion();
  await q("update public.perfiles set activo = false where id = $1", [V.edu]);
  ok((await extremos(V.azul, S2)) === "", "suscripciones: si la otra parte está inactiva, ninguna");
  await sinSesion();
  await q("update public.perfiles set activo = true where id = $1", [V.edu]);

  // ---- 13) El timbre nunca toca a los admins -------------------------
  r = await q(`select count(*) filter (where topic = 'admins')::int as admins, count(*)::int as n,
                      count(*) filter (where (select count(*) from jsonb_object_keys(payload)) <> 2)::int as de_mas
                 from realtime.messages where payload ->> 'tipo' = 'aviso_directo'`);
  ok(r.rows[0]?.n > 0 && r.rows[0]?.admins === 0 && r.rows[0]?.de_mas === 0, "timbre: ningún aviso directo toca admins ni lleva más que {tipo, id}");
  await sinSesion();
} catch (e) {
  ok(false, "avisos directos: la sección se cortó por un error inesperado: " + e.message);
}
await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");

// =====================================================================
// Aranceles y convenios (20261230120000_aranceles.sql)
// =====================================================================
await hasta("aranceles");
try {
  const q = (sql, params = []) => db.query(sql, params);
  const sinSesion = () => db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");
  await sinSesion();

  const AR = {
    adm: "a9000000-0000-0000-0000-000000000001",
    carolina: "a9000000-0000-0000-0000-000000000002",
    sinAcceso: "a9000000-0000-0000-0000-000000000003",
    inactivo: "a9000000-0000-0000-0000-000000000004",
  };
  await q(`insert into auth.users (id, email) values
    ($1, 'ar_adm@portal.interno'),
    ($2, 'ar_carolina@portal.interno'),
    ($3, 'ar_sin@portal.interno'),
    ($4, 'ar_inac@portal.interno')
    on conflict (id) do nothing`, [AR.adm, AR.carolina, AR.sinAcceso, AR.inactivo]);
  await q(`insert into public.perfiles (id, usuario, nombre, rol, activo, debe_cambiar_clave) values
    ($1, 'ar_adm', 'Admin AR', 'admin', true, false),
    ($2, 'ar_carolina', 'Carolina AR', 'usuario', true, false),
    ($3, 'ar_sin', 'Sin Acceso AR', 'usuario', true, false),
    ($4, 'ar_inac', 'Inactivo AR', 'usuario', false, false)
    on conflict (id) do update set rol = excluded.rol, activo = excluded.activo, debe_cambiar_clave = false`,
    [AR.adm, AR.carolina, AR.sinAcceso, AR.inactivo]);
  await q(`insert into public.perfil_herramientas (perfil_id, herramienta_id)
           select $1, h.id from public.herramientas h where h.slug = 'aranceles'
           on conflict do nothing`, [AR.carolina]);
  await q(`insert into public.perfil_herramientas (perfil_id, herramienta_id)
           select $1, h.id from public.herramientas h where h.slug = 'aranceles'
           on conflict do nothing`, [AR.inactivo]);

  // 1) Herramienta creada con para_todos = false
  let r = await q("select slug, para_todos, destino from public.herramientas where slug = 'aranceles'");
  ok(r.rows.length === 1 && r.rows[0].para_todos === false && r.rows[0].destino === "/herramientas/aranceles",
    "aranceles: herramienta creada privada en /herramientas/aranceles");

  // 2) anon y sinAcceso no pueden leer ni ejecutar
  r = await como("anon", null, "select * from public.arancel_convenios");
  ok(Boolean(r.error), "aranceles: anon bloqueado en arancel_convenios");
  r = await usuario(AR.sinAcceso, "select * from public.arancel_convenios");
  ok(!r.error && r.rows.length === 0, "aranceles: usuario sin herramienta no ve convenios");

  // 3) Solo admin inicia lote e importa convenios
  r = await usuario(AR.carolina, "select public.aranceles_iniciar_lote('test.json', '2026-12-28')");
  ok(Boolean(r.error) && /no_autorizado/.test(r.error), "aranceles: no-admin no puede iniciar lote");

  r = await usuario(AR.adm, "select public.aranceles_iniciar_lote('test.json', '2026-12-28', '{\"test\":true}'::jsonb, '[{\"nombre\":\"Pendiente\"}]'::jsonb, '[]'::jsonb, '[]'::jsonb) as id");
  const loteId = r.rows[0]?.id;
  ok(!r.error && loteId > 0, "aranceles: admin inicia lote");

  const conv1 = {
    nombre: "Clínica Prueba Norte",
    region: "AMBA",
    origen_drive_carpeta: "CLINICA PRUEBA NORTE",
    alertas: [],
    vigencias: [
      {
        periodo: "2026-06",
        archivo_origen: "junio26.xlsx",
        tipo_origen: "excel",
        es_arrastre_previo_sep: true,
        revision_manual: false,
        items: [
          { solapa: "Grilla", codigo: "420101", sin_codigo: false, descripcion: "Ecografía abdominal 100%_test", importe: 18500.5, valor_texto: null, unidad: "$" },
          { solapa: "Grilla", codigo: null, sin_codigo: true, descripcion: "Módulo guardia nocturna", importe: null, valor_texto: "SIN COBERTURA", unidad: null },
        ],
      },
      {
        periodo: "2026-11",
        archivo_origen: "nov26.xlsx",
        tipo_origen: "excel",
        es_arrastre_previo_sep: false,
        revision_manual: false,
        items: [
          { solapa: "Grilla", codigo: "420101", sin_codigo: false, descripcion: "Ecografía abdominal 100%_test", importe: 22385, valor_texto: null, unidad: "$" },
        ],
      },
    ],
  };

  r = await usuario(AR.carolina, "select public.aranceles_importar_convenio($1, $2::jsonb)", [loteId, JSON.stringify(conv1)]);
  ok(Boolean(r.error) && /no_autorizado/.test(r.error), "aranceles: no-admin no puede importar convenio");

  r = await usuario(AR.adm, "select public.aranceles_importar_convenio($1, $2::jsonb) as res", [loteId, JSON.stringify(conv1)]);
  const convId = r.rows[0]?.res?.convenio_id;
  ok(!r.error && convId > 0 && r.rows[0].res.vigencias === 2 && r.rows[0].res.items === 3,
    "aranceles: admin importa convenio con 2 vigencias y 3 ítems");

  r = await usuario(AR.carolina, "select public.aranceles_anexar_items($1, '2026-11-01', 'excel', '[]'::jsonb)", [convId]);
  ok(Boolean(r.error) && /no_autorizado/.test(r.error), "aranceles: no-admin no puede anexar ítems");

  r = await usuario(AR.adm, "select public.aranceles_anexar_items($1, '2026-11-01', 'excel', '[{\"solapa\":\"Extra\",\"codigo\":\"420102\",\"descripcion\":\"Consulta extra\",\"importe\":15000}]'::jsonb) as n", [convId]);
  ok(!r.error && r.rows[0].n === 1, "aranceles: admin anexa ítems por chunks");

  const rVigCount = await q("select cantidad_items from public.arancel_vigencias where convenio_id = $1 and periodo = '2026-11-01'", [convId]);
  ok(rVigCount.rows[0]?.cantidad_items === 2, "aranceles: anexar actualiza cantidad_items");

  // 4) Escritura directa bloqueada incluso para admin
  r = await usuario(AR.adm, "insert into public.arancel_convenios (nombre, nombre_norm, region) values ('X', 'x', 'AMBA')");
  ok(Boolean(r.error), "aranceles: admin no puede insertar directo en arancel_convenios");

  // 5) Visibilidad por RLS
  r = await usuario(AR.carolina, "select count(*)::int as n from public.arancel_items");
  ok(!r.error && r.rows[0].n === 4, "aranceles: Carolina (habilitada) lee los ítems");
  r = await usuario(AR.sinAcceso, "select count(*)::int as n from public.arancel_items");
  ok(!r.error && r.rows[0].n === 0, "aranceles: usuario sin acceso ve 0 ítems");
  r = await usuario(AR.inactivo, "select count(*)::int as n from public.arancel_items");
  ok(!r.error && r.rows[0].n === 0, "aranceles: usuario inactivo con herramienta ve 0 ítems");

  // 6) Buscador: vigencia por arrastre, sin tildes, escape %/_ y solo_sin_codigo
  r = await usuario(AR.carolina, "select public.aranceles_buscar($1, null, '2026-10-01', 'ecografia abdominal', false, 1, 50) as res", [convId]);
  ok(!r.error && r.rows[0].res.es_arrastre === true && r.rows[0].res.total === 1 && Number(r.rows[0].res.items[0].importe) === 18500.5 && r.rows[0].res.items[0].periodo === "2026-06",
    "aranceles_buscar: octubre resuelve junio por arrastre y busca sin tildes");

  r = await usuario(AR.carolina, "select public.aranceles_buscar($1, null, '2026-11-01', 'ecografia', false, 1, 50) as res", [convId]);
  ok(!r.error && r.rows[0].res.es_arrastre === false && Number(r.rows[0].res.items[0].importe) === 22385,
    "aranceles_buscar: noviembre usa vigencia exacta 2026-11");

  r = await usuario(AR.carolina, "select public.aranceles_buscar($1, null, '2026-10-01', null, true, 1, 50) as res", [convId]);
  ok(!r.error && r.rows[0].res.total === 1 && r.rows[0].res.items[0].valor_texto === "SIN COBERTURA",
    "aranceles_buscar: solo_sin_codigo filtra y conserva valor_texto");

  r = await usuario(AR.carolina, "select public.aranceles_buscar(null, 'AMBA', '2026-11-01', '100%', false, 1, 50) as res");
  ok(!r.error && r.rows[0].res.total === 1, "aranceles_buscar: escapa % en LIKE y permite búsqueda transversal");

  r = await usuario(AR.sinAcceso, "select public.aranceles_buscar(null, null, null, 'ecografia', false, 1, 50) as res");
  ok(!r.error && r.rows[0].res.total === 0, "aranceles_buscar: security invoker oculta datos a usuario sin acceso");

  await sinSesion();
} catch (e) {
  ok(false, "aranceles: la sección se cortó por un error inesperado: " + e.message);
}
await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");

// =====================================================================
// Avisos directos por secciones (tipo de aviso)
// =====================================================================
await sinSesion();
try {
  const P = (n) => `00000000-0000-0000-ad16-0000000000${String(n).padStart(2, "0")}`;
  // manda -> recibe; doble recibe de manda y le manda a recibe; pagina: 21 alertas.
  const V = { manda: P(1), recibe: P(2), doble: P(3), adm: P(4), ext: P(5), inac: P(6), pagina: P(7), pagDest: P(8) };
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${V.manda}','avs.manda@portal.interno','{"nombre":"Marta Manda Avs"}'),
      ('${V.recibe}','avs.recibe@portal.interno','{"nombre":"Raul Recibe Avs"}'),
      ('${V.doble}','avs.doble@portal.interno','{"nombre":"Delia Doble Avs"}'),
      ('${V.adm}','avs.admin@portal.interno','{"nombre":"Alma Admin Avs"}'),
      ('${V.ext}','avs.ext@portal.interno','{"nombre":"Ema Externa Avs"}'),
      ('${V.inac}','avs.inac@portal.interno','{"nombre":"Ivo Inactivo Avs"}'),
      ('${V.pagina}','avs.pagina@portal.interno','{"nombre":"Pola Pagina Avs"}'),
      ('${V.pagDest}','avs.pagdest@portal.interno','{"nombre":"Pablo Pagina Avs"}');
    update public.perfiles set activo = true
     where id in ('${V.manda}','${V.recibe}','${V.doble}','${V.adm}','${V.ext}','${V.pagina}','${V.pagDest}');
    update public.perfiles set rol = 'admin' where id = '${V.adm}';
    insert into public.externos (nombre) values ('Externa Secciones');
    update public.perfiles
       set tipo = 'externo', externo_id = (select id from public.externos where nombre = 'Externa Secciones')
     where id = '${V.ext}';
  `);
  for (const [de, a] of [[V.manda, V.recibe], [V.manda, V.doble], [V.doble, V.recibe], [V.pagina, V.pagDest]]) {
    await q("insert into public.avisos_directos_pares (remitente_id, destinatario_id) values ($1, $2)", [de, a]);
  }

  const DECIDIR = "select public.decidir_aviso_directo($1::bigint, $2::text, null)";
  const CONFIRMAR = "select public.confirmar_visto_aviso_directo($1::bigint)";
  // Como llama el código publicado antes de las secciones: por nombre y sin p_tipo.
  const CREAR_VIEJO = `select public.crear_aviso_directo(p_destinatario => $1::uuid, p_tema => 'general', p_titulo => $2::text,
    p_detalle => 'Detalle inventado', p_pide_decision => $3::boolean, p_archivos => '[]'::jsonb) as id`;
  const LISTAR_VIEJO = `select * from public.listar_avisos_directos(p_tema => null, p_estado => null, p_desde => null, p_hasta => null,
    p_texto => $1::text, p_pagina => 1)`;
  const viejo = async (de, a, titulo, pide) => Number((await usuario(de, CREAR_VIEJO, [a, titulo, pide])).rows[0]?.id);
  let r;

  // ---- 1) Los avisos ya enviados -------------------------------------
  const anteriorAvance = await viejo(V.manda, V.recibe, "Anterior sin pedir nada", false);
  const anteriorDecision = await viejo(V.manda, V.recibe, "Anterior que pide decidir", true);
  const anteriorDecidido = await viejo(V.manda, V.recibe, "Anterior ya aprobado", true);
  await usuario(V.recibe, DECIDIR, [anteriorDecidido, "aprobado"]);
  await sinSesion();
  // Todo lo que había, columna por columna, sin el tipo.
  const HUELLA = "select md5(string_agg((to_jsonb(a) - 'tipo')::text, '|' order by a.id)) h, count(*)::int n from public.avisos_directos a";
  const antes = (await q(HUELLA)).rows[0];

  await hasta("secciones_de_avisos");
  await sinSesion();

  const despues = (await q(HUELLA)).rows[0];
  ok(antes.n > 20 && despues.n === antes.n && despues.h === antes.h, "secciones: la migración no cambia ningún otro dato de los avisos ya enviados");
  r = await q("select count(*)::int n, count(*) filter (where (tipo = 'decision') = pide_decision and tipo in ('avance', 'decision'))::int bien from public.avisos_directos");
  ok(r.rows[0].n === antes.n && r.rows[0].bien === antes.n, "secciones: todos los anteriores quedan en decisión si la pedían, y si no en avance");
  const tipoDe = async (id) => (await q("select tipo, pide_decision, estado from public.avisos_directos where id = $1", [id])).rows[0];
  ok((await tipoDe(anteriorAvance)).tipo === "avance" && (await tipoDe(anteriorDecision)).tipo === "decision"
    && (await tipoDe(anteriorDecidido)).tipo === "decision" && (await tipoDe(anteriorDecidido)).estado === "aprobado",
  "secciones: un aviso sin pedido, uno que espera y uno ya aprobado, cada uno en su lugar");

  // ---- 2) Estructura y permisos --------------------------------------
  r = await q(`select p.proname, p.prosecdef, p.proconfig, obj_description(p.oid, 'pg_proc') as comentario,
                      has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') u
                 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where (n.nspname = 'public' and p.proname in ('crear_aviso_directo', 'listar_avisos_directos', 'resumen_avisos_directos'))
                   or (n.nspname = 'private' and p.proname = 'aviso_directo_en_espera')
                order by p.proname`);
  ok(r.rows.map((x) => x.proname).join() === "aviso_directo_en_espera,crear_aviso_directo,listar_avisos_directos,resumen_avisos_directos",
    "secciones: una sola versión de cada función");
  ok(r.rows.every((x) => !x.a && x.u && x.comentario && x.prosecdef === (x.proname === "crear_aviso_directo")
    && (x.proconfig ?? []).some((c) => c === 'search_path=""' || c === "search_path=")),
  "secciones: sin anon, con comentario y search_path vacío; solo crear es security definer");
  r = await q("select has_function_privilege('authenticated', 'private.aviso_directo_solo_avanza()', 'execute') u");
  ok(r.rows[0].u === false, "secciones: el control de lo que no cambia sigue sin poder llamarse desde el portal");

  // ---- 3) Crear ------------------------------------------------------
  const crear = (de, a, tipo, extra = {}) => usuario(de, `select public.crear_aviso_directo(p_destinatario => $1::uuid, p_tema => 'general',
    p_titulo => $2::text, p_detalle => 'Detalle inventado', p_pide_decision => $3::boolean, p_tipo => $4::text) as id`,
  [a, extra.titulo ?? "Aviso por secciones", extra.pide ?? false, tipo]);
  const nuevo = async (de, a, tipo, extra) => Number((await crear(de, a, tipo, extra)).rows[0]?.id);
  const igualA = async (id, tipo, pide) => {
    const f = await tipoDe(id);
    return f?.tipo === tipo && f?.pide_decision === pide;
  };
  ok(await igualA(await viejo(V.manda, V.recibe, "Pestaña vieja sin pedir", false), "avance", false)
    && await igualA(await viejo(V.manda, V.recibe, "Pestaña vieja que pide", true), "decision", true)
    && await igualA(await viejo(V.manda, V.recibe, "Pestaña vieja sin dato", null), "avance", false),
  "crear sin tipo (código anterior): sale de la casilla");
  const avance = await nuevo(V.manda, V.recibe, "avance");
  const alerta = await nuevo(V.manda, V.recibe, "alerta", { pide: true });
  const decision = await nuevo(V.manda, V.recibe, "decision", { titulo: "Decisión por secciones" });
  ok(await igualA(avance, "avance", false) && await igualA(alerta, "alerta", false) && await igualA(decision, "decision", true),
    "crear con tipo: manda el tipo, no la casilla");
  ok(/tipo_invalido/.test((await crear(V.manda, V.recibe, "urgente")).error ?? "") && /tipo_invalido/.test((await crear(V.manda, V.recibe, "")).error ?? ""),
    "crear: un tipo inventado o vacío da tipo_invalido");
  ok(/transicion_invalida/.test((await usuario(V.recibe, DECIDIR, [avance, "aprobado"])).error ?? "")
    && /transicion_invalida/.test((await usuario(V.recibe, DECIDIR, [alerta, "aprobado"])).error ?? ""),
  "decidir: un avance o una alerta no se puede aprobar, tampoco pidiéndoselo directo a la base");
  await sinSesion();
  let frenado = 0;
  for (const cambio of ["tipo = 'alerta'", "tipo = 'decision', pide_decision = true"]) {
    r = await q(`update public.avisos_directos set ${cambio} where id = $1`, [avance]);
    frenado += /historial_no_se_modifica/.test(r.error ?? "") ? 1 : 0;
  }
  ok(frenado === 2, "el tipo no se cambia después de enviado, ni desde el panel de la base");
  const aMano = async (tipo, pide) =>
    (await q(`insert into public.avisos_directos (remitente_id, remitente_nombre, destinatario_id, destinatario_nombre, tema, tipo, titulo, detalle, pide_decision)
              values ($1, 'x', $2, 'y', 'general', $3, 'A mano', 'x', $4)`, [V.manda, V.recibe, tipo, pide])).error ?? "";
  ok(/tipo_decision_check/.test(await aMano("alerta", true)) && /tipo_decision_check/.test(await aMano("decision", false))
    && /tipo_check/.test(await aMano("otro", false)) && /null value/.test(await aMano(null, false)),
  "la base no acepta un tipo inventado, vacío o que no coincide con la decisión");

  // ---- 4) Listar -----------------------------------------------------
  const listar = (uid, tipo = null, pagina = 1) =>
    usuario(uid, "select * from public.listar_avisos_directos(null, null, null, null, null, $1::integer, $2::text)", [pagina, tipo]);
  r = await usuario(V.manda, LISTAR_VIEJO, [null]);
  ok(!r.error && r.rows.length > 0 && Number(r.rows[0].total) === 9 && r.rows.every((x) => !("detalle" in x)),
    "listar sin tipo (código anterior): trae todo, sin el detalle");
  r = await listar(V.recibe, "decision");
  ok(r.rows.length === 4 && r.rows.every((x) => x.tipo === "decision" && x.pide_decision), "listar por tipo: solo esa sección");
  ok(/filtro_invalido/.test((await listar(V.recibe, "urgente")).error ?? ""), "listar: un tipo inventado da filtro_invalido");
  for (let i = 1; i <= 21; i++) await crear(V.pagina, V.pagDest, "alerta", { titulo: `Alerta ${i}` });
  await crear(V.pagina, V.pagDest, "avance");
  const p1 = await listar(V.pagina, "alerta", 1);
  const p2 = await listar(V.pagina, "alerta", 2);
  ok(p1.rows.length === 20 && p2.rows.length === 1 && [...p1.rows, ...p2.rows].every((x) => Number(x.total) === 21 && x.tipo === "alerta"),
    "listar por tipo con 21: 20 y 1, y el total es el de la sección");

  // ---- 5) En espera, respuestas y quien tiene los dos papeles ---------
  const deLista = async (uid, id) => (await listar(uid)).rows.find((x) => Number(x.id) === id);
  let f = await deLista(V.manda, decision);
  ok(f.en_espera && !f.pendiente && f.respuestas === 0, "quien mandó una decisión la tiene en espera");
  f = await deLista(V.recibe, decision);
  ok(!f.en_espera && f.pendiente, "quien la recibió la tiene por atender, no en espera");
  await usuario(V.recibe, "select public.responder_aviso_directo($1::bigint, 'Contesto', '[]'::jsonb)", [decision]);
  f = await deLista(V.manda, decision);
  ok(!f.en_espera && f.pendiente && f.respuestas === 1, "con una respuesta sin leer pasa de en espera a por atender");
  ok(!(await deLista(V.manda, avance)).en_espera, "un avance nunca está en espera");

  const leDecide = await nuevo(V.manda, V.doble, "decision");
  const leEspera = await nuevo(V.doble, V.recibe, "decision");
  const aAnular = await nuevo(V.doble, V.recibe, "decision");
  const visto = await nuevo(V.manda, V.doble, "avance");
  await usuario(V.doble, CONFIRMAR, [visto]);
  await usuario(V.doble, "select public.anular_aviso_directo($1::bigint, 'Me equivoqué')", [aAnular]);
  r = await listar(V.doble);
  ok(r.rows.map((x) => Number(x.id)).join() === [leDecide, leEspera, visto, aAnular].join(),
    "listar: por atender, en espera y después el resto por fecha " + r.rows.map((x) => x.id).join());
  const resumen = async (uid) => {
    const res = await usuario(uid, "select * from public.resumen_avisos_directos()");
    return res.error ?? res.rows.map((x) => [x.tipo, x.total, x.por_atender, x.por_decidir, x.en_espera].join(":")).join(" ");
  };
  ok((await resumen(V.doble)) === "avance:1:0:0:0 alerta:0:0:0:0 decision:3:1:1:1",
    "resumen de quien manda y recibe: cada aviso con su papel, y el anulado no espera nada");
  ok(!(await deLista(V.doble, aAnular)).en_espera, "un anulado no está en espera");

  // ---- 6) Resumen ----------------------------------------------------
  for (const uid of [V.manda, V.recibe, V.doble, V.pagDest]) {
    const suma = (await usuario(uid, "select coalesce(sum(por_atender), 0)::int n, sum(total)::int t from public.resumen_avisos_directos()")).rows[0];
    const campana = (await usuario(uid, "select public.contar_avisos_directos() n")).rows[0].n;
    ok(suma.n === campana && suma.t === Number((await listar(uid)).rows[0].total), `resumen: coincide con la campana (${campana}) y con el listado (${suma.t})`);
  }
  ok((await resumen(V.pagDest)) === "avance:1:1:0:0 alerta:21:21:0:0 decision:0:0:0:0", "resumen: cuenta todo, no solo la primera página");
  ok((await resumen(V.adm)) === "avance:0:0:0:0 alerta:0:0:0:0 decision:0:0:0:0" && (await listar(V.adm)).rows.length === 0,
    "un administrador ajeno ve todo en cero y ningún aviso");
  ok(/no_autorizado/.test(await resumen(V.inac)) && /no_autorizado/.test(await resumen(V.ext)), "resumen: inactivo y externo, no_autorizado");
  await sinSesion();
  await db.exec("set role anon");
  const anonimo = (await q("select * from public.resumen_avisos_directos()")).error ?? "";
  await db.exec("reset role");
  ok(/permission denied/.test(anonimo), "resumen: sin sesión, denegado");

  // ---- 7) Timbre -----------------------------------------------------
  await q("delete from realtime.messages");
  await crear(V.manda, V.recibe, "alerta");
  await sinSesion();
  r = await q("select payload from realtime.messages");
  ok(r.rows.length === 2 && r.rows.every((x) => Object.keys(x.payload).sort().join() === "id,tipo" && x.payload.tipo === "aviso_directo"),
    "timbre: no lleva la sección del aviso");
} catch (e) {
  ok(false, "avisos por secciones: la sección se cortó por un error inesperado: " + e.message);
}
await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");

// =====================================================================
// Coberturas especiales: el importador con varios ítems, cantidad_texto,
// cobertura_auditoria y pedidos anulados (migración 20261226120000)
// =====================================================================
if (archivos.some((f) => f.includes("20261226120000_coberturas_importar_items")) || (await q("select 1 from pg_trigger where tgname = 'cob_pedido_items_cantidad_texto'")).rows.length === 1) {
  await hasta("20261226120000_coberturas_importar_items");
  const IMP = "select public.cob_importar_pedidos($1::jsonb) as r";
  const item = (descripcion, extra = {}) => ({ descripcion, cantidad: 1, cantidad_autorizada: null, laboratorio: null, aplica_sur: false, ...extra });
  let n = 0;
  const pedido = (extra = {}) => ({
    importacion_clave: `imp:items_${String(++n).padStart(20, "0")}`,
    dni: "42000003",
    afiliado: null,
    circuito: "estandar", estado: "en_cotizacion", situacion_sss: null,
    fecha_recepcion: "2025-11-10", fecha_pedido_droguerias: null, fecha_presupuestos: null, fecha_autorizacion: null, fecha_dispensa: null,
    autorizado_por_texto: null, exige_marca: false, precio_guia: null, precio_mis_validaciones: null, monto_adjudicado: null,
    cotizacion_adjudicada_indice: null, motivo_eleccion: null, lugar_entrega: null, informado_coberturas: false, factura_recibida: false,
    observaciones: null,
    item: item("Alfa Items Inventada", { cantidad_texto: "X 30 Comp" }),
    cotizaciones: [],
    ...extra,
  });
  const ped = async (p) => (await q("select id, estado, motivo_anulacion, cobertura_auditoria, sur_estado, fecha_dispensa, drogueria_adjudicada_id, monto_adjudicado from public.cob_pedidos where importacion_clave = $1", [p.importacion_clave])).rows[0];
  const itemsDe = async (id) => (await q("select id, descripcion, cantidad::float c, cantidad_texto t from public.cob_pedido_items where pedido_id = $1 order by id", [id])).rows;

  const varios = pedido({
    cobertura_auditoria: "100 %",
    items_adicionales: [item("Beta Items Inventada", { cantidad: 2, cantidad_texto: null }), item("Gama Items Inventada", { aplica_sur: true })],
  });
  let r = await usuario(U.kop, IMP, [[varios]]);
  ok(!r.error && r.rows[0]?.r?.creados === 1 && r.rows[0]?.r?.con_problemas === 0, "importar ítems: crea un pedido con varios ítems " + (r.error ?? JSON.stringify(r.rows[0]?.r)));
  const pv = await ped(varios);
  const iv = await itemsDe(pv?.id);
  ok(iv.map((x) => `${x.descripcion};${x.c};${x.t}`).join("|") === "Alfa Items Inventada;1;X 30 Comp|Beta Items Inventada;2;null|Gama Items Inventada;1;null",
    "importar ítems: guarda cada ítem en orden con su cantidad_texto " + JSON.stringify(iv));
  ok(pv?.cobertura_auditoria === "100 %" && pv?.sur_estado === "pendiente", "importar ítems: guarda cobertura_auditoria y un ítem adicional con SUR deja el pedido pendiente");

  r = await usuario(U.kop, "select public.cob_bandeja_pedidos($1::text, '', '', '', 50, 0, false, false) as r", ["Alfa Items Inventada"]);
  ok(!r.error && r.rows[0]?.r?.filas?.[0]?.primer_item?.cantidad_texto === "X 30 Comp", "importar ítems: la bandeja devuelve cantidad_texto del primer ítem " + (r.error ?? ""));

  const anulado = pedido({ estado: "anulado", motivo_anulacion: "CERRADO SIN COMPRA" });
  r = await usuario(U.kop, IMP, [[anulado]]);
  const pa = await ped(anulado);
  ok(!r.error && pa?.estado === "anulado" && pa?.motivo_anulacion === "CERRADO SIN COMPRA" && pa?.drogueria_adjudicada_id === null && pa?.fecha_dispensa === null,
    "importar ítems: un anulado con motivo se importa sin adjudicada ni dispensa " + (r.error ?? JSON.stringify(r.rows[0]?.r)));

  // La forma exacta que manda el código ya publicado: sin ninguna clave nueva.
  const viejo = pedido({
    estado: "adjudicado", item: item("Theta Items Inventada"), monto_adjudicado: 7000, cotizacion_adjudicada_indice: 0,
    cotizaciones: [{ drogueria: "Rosfar", estado: "completa", tipo_oferta: "marca", importe: 7000, observaciones: null }],
  });
  r = await usuario(U.kop, IMP, [[viejo]]);
  const pvj = await ped(viejo);
  ok(!r.error && r.rows[0]?.r?.creados === 1 && pvj?.cobertura_auditoria === null && pvj?.drogueria_adjudicada_id !== null &&
    (await itemsDe(pvj?.id))[0]?.t === null, "importar ítems: un lote con la forma anterior se importa igual " + (r.error ?? JSON.stringify(r.rows[0]?.r)));
  r = await usuario(U.kop, "select cobertura_auditoria from public.cob_pedidos where id = $1", [pv?.id]);
  const rt = await usuario(U.kop, "select cantidad_texto from public.cob_pedido_items where pedido_id = $1 order by id", [pv?.id]);
  ok(!r.error && r.rows[0]?.cobertura_auditoria === "100 %" && !rt.error && rt.rows[0]?.cantidad_texto === "X 30 Comp",
    "importar ítems: quien gestiona coberturas lee las columnas nuevas " + (r.error ?? rt.error ?? ""));

  const largoItem = item("Delta Items Inventada", { cantidad_texto: "x".repeat(201) });
  const malos = [
    [pedido({ estado: "anulado" }), "estado_pedido_invalido"],
    [pedido({ motivo_anulacion: "sin estar anulado" }), "estado_pedido_invalido"],
    [pedido({ estado: "anulado", motivo_anulacion: "x", fecha_dispensa: "2025-11-20" }), "datos_invalidos"],
    [pedido({ estado: "anulado", motivo_anulacion: "x".repeat(501) }), "motivo_invalido"],
    [pedido({ items_adicionales: Array.from({ length: 30 }, () => item("Epsilon Inventada")) }), "datos_invalidos"],
    [pedido({ items_adicionales: {} }), "datos_invalidos"],
    [pedido({ items_adicionales: ["texto"] }), "items_requeridos"],
    [pedido({ items_adicionales: [item("Zeta Inventada", { extra: 1 })] }), "datos_invalidos"],
    [pedido({ items_adicionales: [largoItem] }), "cantidad_item_invalida"],
    [pedido({ item: item("Eta Inventada", { cantidad_texto: "dos\nlíneas" }) }), "cantidad_item_invalida"],
    [pedido({ cobertura_auditoria: "x".repeat(41) }), "datos_invalidos"],
  ];
  r = await usuario(U.kop, IMP, [malos.map(([p]) => p)]);
  const codigos = (r.rows[0]?.r?.problemas ?? []).map((p) => p.codigo);
  ok(!r.error && r.rows[0]?.r?.creados === 0 && codigos.join(",") === malos.map(([, c]) => c).join(","),
    "importar ítems: valida las claves nuevas en la base " + (r.error ?? codigos.join(",")));
  ok((await q("select count(*)::int n from public.cob_pedidos where importacion_clave = any($1::text[])", [malos.map(([p]) => p.importacion_clave)])).rows[0]?.n === 0,
    "importar ítems: un ítem inválido no deja el pedido a medias");

  await q("update public.cob_pedido_items set laboratorio = 'Lab Inventado' where id = $1", [iv[0]?.id]);
  const sinCambiar = (await itemsDe(pv?.id))[0]?.t;
  await q("update public.cob_pedido_items set cantidad = 5 where id = $1", [iv[0]?.id]);
  ok(sinCambiar === "X 30 Comp" && (await itemsDe(pv?.id))[0]?.t === null, "importar ítems: al cambiar la cantidad se limpia cantidad_texto");
  ok((await q("select has_function_privilege('authenticated', 'private.cob_limpiar_cantidad_texto()', 'execute') a")).rows[0]?.a === false,
    "importar ítems: la función del disparador no es ejecutable por authenticated");
  await sinSesion();
}

// =====================================================================
// Coberturas especiales: acuerdo con el médico (migración 20270101120000)
// =====================================================================
try {
  await hasta("20270101120000_coberturas_acuerdo_medico");
  await sinSesion();
  const RPC = "public.cob_acordar_con_medico(bigint, jsonb)";
  const ACORDAR = "select public.cob_acordar_con_medico($1::bigint, $2::jsonb) as id";
  const CREAR = "select public.cob_crear_pedido($1::jsonb) as r";
  const COTIZAR = "select public.cob_guardar_cotizacion($1::bigint, $2::jsonb) as id";
  const ADJUDICAR = "select public.cob_adjudicar($1::bigint, $2::jsonb) as id";
  const ESTADO = "select public.cob_cambiar_estado($1::bigint, $2::text, $3::text, $4::date) as id";
  const DISPENSAR = "select public.cob_registrar_dispensa($1::bigint, $2::date, $3::text, $4::text) as id";
  const BANDEJA = "select public.cob_bandeja_pedidos($1::text, '', '', '', 500, 0, false, false) as r";

  const hoy = (await q("select private.hoy_ar()::text d")).rows[0]?.d;
  const manana = (await q("select (private.hoy_ar() + 1)::text d")).rows[0]?.d;
  const afiliadoId = (await q("select id from public.cob_afiliados where dni = '43000001'")).rows[0]?.id;
  const [drogA, drogB] = (await q("select id, nombre from public.cob_droguerias order by id limit 2")).rows;

  const nuevoPedido = async (extra = {}) => (await usuario(U.kop, CREAR, [{
    afiliado_id: afiliadoId,
    items: [
      { descripcion: "Acordado Uno Inventado", cantidad: 1, aplica_sur: true },
      { descripcion: "Acordado Dos Inventado", cantidad: 2, aplica_sur: false },
    ],
    ...extra,
  }])).rows[0]?.r?.id;
  const cotizar = async (pedido, drogueria, datos) => (await usuario(U.kop, COTIZAR, [pedido, { drogueria_id: drogueria, ...datos }])).rows[0]?.id;
  const completa = (importe) => ({ estado: "completa", importe });
  const fila = async (id) => (await q(`select estado, acuerdo_medico, monto_adjudicado::text monto, motivo_eleccion motivo,
      drogueria_adjudicada_id drog, cotizacion_adjudicada_id cot, fecha_autorizacion::text fecha, autorizado_por_texto autorizado,
      actualizado_por from public.cob_pedidos where id = $1`, [id])).rows[0];
  const foto = async (id) => JSON.stringify((await q("select * from public.cob_cotizaciones where pedido_id = $1 order by id", [id])).rows);
  const datos = (extra = {}) => ({ monto: 45000.5, detalle: "Con la Dra. Inventada se acordó la marca económica", ...extra });
  const acordar = (pedido, d = datos(), uid = U.kop) => usuario(uid, ACORDAR, [pedido, d]);

  // -- permisos de la función
  let r = await q(`select has_function_privilege('anon', '${RPC}', 'execute') a, has_function_privilege('authenticated', '${RPC}', 'execute') b,
    has_function_privilege('service_role', '${RPC}', 'execute') s`);
  ok(r.rows[0]?.a === false && r.rows[0]?.b === true && r.rows[0]?.s === false, "acuerdo médico: EXECUTE solo para authenticated");
  r = await q(`select prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and proname = 'cob_acordar_con_medico'`);
  ok(r.rows[0]?.prosecdef === true && r.rows[0]?.c?.includes('search_path=\\"\\"'), "acuerdo médico: security definer con search_path vacío");

  const P = await nuevoPedido();
  await cotizar(P, drogA.id, completa(90000));
  await cotizar(P, drogB.id, { estado: "no_cotiza" });
  const cotsAntes = await foto(P);
  const item = (await q("select id, aplica_sur from public.cob_pedido_items where pedido_id = $1 order by id", [P])).rows;
  await q("update public.cob_pedido_items set cantidad_texto = 'X 30 Comp Inventado' where id = $1", [item[0]?.id]);

  for (const [quien, uid] of [["un empleado sin permiso", U.kemp], ["un inactivo con permiso", U.kinac]]) {
    ok(err(await acordar(P, datos(), uid), "no_autorizado"), `acuerdo médico: ${quien} no puede`);
  }
  ok(/permission denied/.test((await como("anon", null, ACORDAR, [P, datos()])).error ?? ""), "acuerdo médico: sin sesión no se puede llamar");

  ok(err(await acordar(999999999), "pedido_no_encontrado"), "acuerdo médico: pedido inexistente");
  ok(err(await acordar(P, datos({ cotizacion_id: 1 })), "datos_invalidos"), "acuerdo médico: clave desconocida");
  ok(err(await acordar(P, datos({ drogueria_id: drogA.id })), "datos_invalidos"), "acuerdo médico: no acepta droguería");

  for (const [que, monto] of [["faltante", undefined], ["nulo", null], ["0", 0], ["que redondea a 0", 0.004], ["negativo", -10], ["enorme", 10000000000], ["como texto", "100"]]) {
    ok(err(await acordar(P, datos({ monto })), "precio_invalido"), `acuerdo médico: monto ${que}`);
  }
  for (const [que, detalle, codigo] of [["faltante", undefined, "motivo_requerido"], ["en blanco", "   ", "motivo_requerido"],
    ["corto", "ab", "motivo_requerido"], ["largo", "x".repeat(501), "motivo_invalido"]]) {
    ok(err(await acordar(P, datos({ detalle })), codigo), `acuerdo médico: detalle ${que}`);
  }
  ok(err(await acordar(P, datos({ fecha_autorizacion: manana })), "fecha_futura"), "acuerdo médico: fecha futura");
  ok(err(await acordar(P, datos({ autorizado_por_texto: "x".repeat(121) })), "autorizado_por_invalido"), "acuerdo médico: autorizado por largo");
  ok(err(await acordar(P, datos({ montos_sur: [{ item_id: item[1]?.id, monto_sur: 100 }] })), "monto_sur_invalido"),
    "acuerdo médico: monto SUR en un ítem sin SUR");
  ok((await q("select estado from public.cob_pedidos where id = $1", [P])).rows[0]?.estado === "en_cotizacion",
    "acuerdo médico: los rechazos no cambian el pedido");

  // -- estados en los que no se puede
  const recibida = await nuevoPedido();
  ok(err(await acordar(recibida), "transicion_invalida"), "acuerdo médico: en recibida no");
  const normal = await nuevoPedido();
  const cotNormal = await cotizar(normal, drogA.id, completa(70000));
  await usuario(U.kop, ADJUDICAR, [normal, { cotizacion_id: cotNormal }]);
  ok(err(await acordar(normal), "transicion_invalida"), "acuerdo médico: en adjudicado no");
  const dispensado = await nuevoPedido();
  await usuario(U.kop, ADJUDICAR, [dispensado, { cotizacion_id: await cotizar(dispensado, drogA.id, completa(1000)) }]);
  await usuario(U.kop, DISPENSAR, [dispensado, hoy, null, null]);
  ok(err(await acordar(dispensado), "transicion_invalida"), "acuerdo médico: en dispensado no");
  const anulado = await nuevoPedido();
  await cotizar(anulado, drogA.id, completa(1000));
  await usuario(U.kop, ESTADO, [anulado, "anulado", "Anulado de prueba", null]);
  ok(err(await acordar(anulado), "transicion_invalida"), "acuerdo médico: en anulado no");
  const importado = (await q("select id from public.cob_pedidos where importado and estado in ('dispensado','anulado') order by id limit 1")).rows[0]?.id;
  ok(err(await acordar(importado), "pedido_solo_lectura"), "acuerdo médico: un importado cerrado es de solo lectura");

  const sinCot = await nuevoPedido();
  await usuario(U.kop, ESTADO, [sinCot, "en_cotizacion", null, null]);
  ok(err(await acordar(sinCot), "acuerdo_sin_cotizaciones"), "acuerdo médico: sin cotizaciones no");

  // -- camino feliz desde en_cotizacion
  r = await acordar(P, datos({ montos_sur: [{ item_id: item[0]?.id, monto_sur: 30000 }], autorizado_por_texto: "Auditoría Inventada" }));
  ok(!r.error && r.rows[0]?.id === P, "acuerdo médico: registra desde en_cotizacion " + (r.error ?? ""));
  let f = await fila(P);
  ok(f?.estado === "adjudicado" && f?.acuerdo_medico === true && f?.monto === "45000.50" && f?.drog === null && f?.cot === null,
    "acuerdo médico: queda adjudicado, con el importe y sin droguería ni cotización");
  ok(f?.motivo === datos().detalle && f?.fecha === hoy && f?.autorizado === "Auditoría Inventada" && f?.actualizado_por === U.kop,
    "acuerdo médico: guarda detalle, fecha de hoy, autorizante y quién actualizó");
  r = await q("select monto_sur::text m from public.cob_pedido_items where pedido_id = $1 order by id", [P]);
  ok(r.rows[0]?.m === "30000.00" && r.rows[1]?.m === null, "acuerdo médico: guarda los montos SUR");
  ok((await foto(P)) === cotsAntes, "acuerdo médico: las cotizaciones quedan intactas");
  r = await q("select estado_anterior a, estado_nuevo n, detalle, autor_id from public.cob_pedido_eventos where pedido_id = $1 and tipo = 'adjudicado'", [P]);
  ok(r.rows.length === 1 && r.rows[0].a === "en_cotizacion" && r.rows[0].n === "adjudicado" && r.rows[0].autor_id === U.kop
    && r.rows[0].detalle === "Acuerdo con el médico: " + datos().detalle, "acuerdo médico: anota el evento adjudicado");
  ok(err(await acordar(P), "transicion_invalida"), "acuerdo médico: no se registra dos veces");
  r = await usuario(U.kop, "select acuerdo_medico from public.cob_pedidos where id = $1", [P]);
  ok(!r.error && r.rows[0]?.acuerdo_medico === true, "acuerdo médico: quien gestiona coberturas lee la columna");
  r = await usuario(U.kemp, "select acuerdo_medico from public.cob_pedidos where id = $1", [P]);
  ok(!r.error && r.rows.length === 0, "acuerdo médico: sin permiso no se ve el pedido");
  ok((await q("select acuerdo_medico from public.cob_pedidos where id = $1", [normal])).rows[0]?.acuerdo_medico === false,
    "acuerdo médico: un pedido adjudicado normal queda en false");

  // -- desde en_autorizacion, solo con no_cotiza, sin montos SUR y con el detalle en el tope
  const soloNo = await nuevoPedido();
  await cotizar(soloNo, drogA.id, { estado: "no_cotiza" });
  await usuario(U.kop, ESTADO, [soloNo, "en_autorizacion", null, null]);
  const largo = "zzqxdetalle " + "y".repeat(488);
  r = await acordar(soloNo, { monto: 9999999999.99, detalle: largo, fecha_autorizacion: hoy });
  ok(!r.error && (await fila(soloNo))?.acuerdo_medico === true && (await fila(soloNo))?.motivo === largo,
    "acuerdo médico: desde en_autorizacion, con solo no_cotiza, el monto en el tope y 500 caracteres " + (r.error ?? ""));
  r = await q("select detalle from public.cob_pedido_eventos where pedido_id = $1 and tipo = 'adjudicado'", [soloNo]);
  ok(r.rows[0]?.detalle === ("Acuerdo con el médico: " + largo).slice(0, 500), "acuerdo médico: el detalle del evento se recorta a 500");
  ok((await q("select count(*)::int n from public.cob_pedido_items where pedido_id = $1 and monto_sur is not null", [soloNo])).rows[0]?.n === 0,
    "acuerdo médico: sin montos SUR cargados no se precarga ninguno");

  // -- el CHECK de coherencia
  const rechaza = async (id, set) => /cob_pedidos_acuerdo_medico_coherente/.test((await q(`update public.cob_pedidos set ${set} where id = ${Number(id)}`)).error ?? "");
  ok(await rechaza(normal, "acuerdo_medico = true"), "acuerdo médico: el CHECK rechaza acuerdo con droguería y cotización");
  ok(await rechaza(P, `drogueria_adjudicada_id = ${Number(drogA.id)}`), "acuerdo médico: el CHECK rechaza droguería en un acuerdo");
  ok(await rechaza(P, "cotizacion_adjudicada_id = (select id from public.cob_cotizaciones where pedido_id = cob_pedidos.id limit 1)"),
    "acuerdo médico: el CHECK rechaza cotización en un acuerdo");
  ok(await rechaza(P, "monto_adjudicado = null"), "acuerdo médico: el CHECK exige el importe");
  ok(await rechaza(P, "motivo_eleccion = null"), "acuerdo médico: el CHECK exige el detalle");

  // -- bandeja
  const bandeja = async (texto) => (await usuario(U.kop, BANDEJA, [texto])).rows[0]?.r?.filas ?? [];
  let filas = await bandeja("acuerdo con");
  const fp = filas.find((x) => x.id === P);
  ok(fp?.drogueria_adjudicada === "Acuerdo con el médico" && Number(fp?.monto_adjudicado) === 45000.5,
    "acuerdo médico: la bandeja muestra el acuerdo y el importe");
  ok(fp?.primer_item?.cantidad_texto === "X 30 Comp Inventado", "acuerdo médico: la bandeja conserva cantidad_texto");
  ok(filas.length === 2 && !filas.some((x) => x.id === normal), "acuerdo médico: buscar «acuerdo» trae solo los acordados");
  ok(!JSON.stringify(await bandeja("")).includes("zzqxdetalle") && !JSON.stringify(filas).includes("Dra. Inventada"),
    "acuerdo médico: la bandeja no trae el detalle");
  ok((await bandeja("zzqxdetalle")).length === 0, "acuerdo médico: el detalle no se puede buscar en la bandeja");
  ok((await bandeja("")).find((x) => x.id === normal)?.drogueria_adjudicada === drogA.nombre,
    "acuerdo médico: un pedido adjudicado normal sigue mostrando su droguería");

  // -- después sigue el circuito normal
  r = await usuario(U.kop, ESTADO, [P, "disponible", null, null]);
  ok(!r.error && (await fila(P))?.estado === "disponible", "acuerdo médico: pasa a disponible " + (r.error ?? ""));
  r = await usuario(U.kop, DISPENSAR, [P, hoy, null, null]);
  f = await fila(P);
  ok(!r.error && f?.estado === "dispensado" && f?.acuerdo_medico === true && f?.monto === "45000.50",
    "acuerdo médico: se dispensa y conserva el acuerdo " + (r.error ?? ""));
} catch (e) {
  ok(false, "acuerdo médico: la sección se cortó por un error inesperado: " + e.message);
}
await sinSesion();

// =====================================================================
// Coberturas especiales: repartir entre droguerías (migración 20270101140000)
// =====================================================================
try {
  const BANDEJA = "select public.cob_bandeja_pedidos($1::text, '', '', '', 500, 0, false, false) as r";
  const bandeja = async (texto) => (await usuario(U.kop, BANDEJA, [texto])).rows[0]?.r?.filas ?? [];
  // La bandeja completa antes de la migración: los pedidos normales y con acuerdo no tienen que cambiar.
  const bandejaAntes = await bandeja("");
  await sinSesion();
  await hasta("20270101140000_coberturas_repartir_droguerias");
  await sinSesion();
  const RPC = "public.cob_repartir_adjudicacion(bigint, jsonb)";
  const REPARTIR = "select public.cob_repartir_adjudicacion($1::bigint, $2::jsonb) as id";
  const CREAR = "select public.cob_crear_pedido($1::jsonb) as r";
  const COTIZAR = "select public.cob_guardar_cotizacion($1::bigint, $2::jsonb) as id";
  const ADJUDICAR = "select public.cob_adjudicar($1::bigint, $2::jsonb) as id";
  const ACORDAR = "select public.cob_acordar_con_medico($1::bigint, $2::jsonb) as id";
  const ESTADO = "select public.cob_cambiar_estado($1::bigint, $2::text, $3::text, $4::date) as id";
  const DISPENSAR = "select public.cob_registrar_dispensa($1::bigint, $2::date, $3::text, $4::text) as id";

  ok(bandejaAntes.length > 0 && JSON.stringify(await bandeja("")) === JSON.stringify(bandejaAntes),
    "repartir: la bandeja de los pedidos normales y con acuerdo queda igual que antes");

  const hoy = (await q("select private.hoy_ar()::text d")).rows[0]?.d;
  const manana = (await q("select (private.hoy_ar() + 1)::text d")).rows[0]?.d;
  const afiliadoId = (await q("select id from public.cob_afiliados where dni = '43000001'")).rows[0]?.id;
  const [drogA, drogB, drogC] = (await q("select id, nombre from public.cob_droguerias order by id limit 3")).rows;
  const nombres = async (...ds) => (await q("select string_agg(nombre, ' + ' order by nombre) n from public.cob_droguerias where id = any($1::bigint[])",
    [ds.map((d) => d.id)])).rows[0]?.n;

  const nuevoPedido = async (extra = {}) => {
    const id = (await usuario(U.kop, CREAR, [{
      afiliado_id: afiliadoId,
      items: [
        { descripcion: "Repartido Uno Inventado", cantidad: 1, aplica_sur: true },
        { descripcion: "Repartido Dos Inventado", cantidad: 2, aplica_sur: false },
      ],
      ...extra,
    }])).rows[0]?.r?.id;
    const [i1, i2] = (await q("select id from public.cob_pedido_items where pedido_id = $1 order by id", [id])).rows.map((x) => x.id);
    return { id, i1, i2 };
  };
  const cotizar = async (pedido, drogueria, datos) => (await usuario(U.kop, COTIZAR, [pedido, { drogueria_id: drogueria.id, ...datos }])).rows[0]?.id;
  // precios: [del ítem 1, del ítem 2]; null = sin precio para ese ítem.
  const oferta = (p, drogueria, [uno, dos], extra = {}) => {
    const desglose = [[p.i1, uno], [p.i2, dos]].filter(([, v]) => v !== null).map(([item_id, importe]) => ({ item_id, importe }));
    return cotizar(p.id, drogueria, { estado: "completa", importe: 1000, ...(desglose.length ? { desglose } : {}), ...extra });
  };
  // Pedido base: el ítem 1 es más barato en A (100) y el ítem 2 en B (140).
  const armar = async (extra = {}) => {
    const p = await nuevoPedido(extra);
    p.a = await oferta(p, drogA, [100, 200]);
    p.b = await oferta(p, drogB, [150, 140]);
    return p;
  };
  const reparto = (p, c1 = p.a, c2 = p.b) => [{ item_id: p.i1, cotizacion_id: c1 }, { item_id: p.i2, cotizacion_id: c2 }];
  const repartir = (p, extra = {}, uid = U.kop) => usuario(uid, REPARTIR, [p.id, { reparto: reparto(p), ...extra }]);
  const fila = async (id) => (await q(`select estado, adjudicacion_repartida rep, acuerdo_medico acuerdo, monto_adjudicado::text monto,
      motivo_eleccion motivo, drogueria_adjudicada_id drog, cotizacion_adjudicada_id cot, fecha_autorizacion::text fecha,
      autorizado_por_texto autorizado, actualizado_por from public.cob_pedidos where id = $1`, [id])).rows[0];
  const itemsDe = async (id) => (await q(`select cotizacion_adjudicada_id cot, importe_adjudicado::text imp, monto_sur::text sur
      from public.cob_pedido_items where pedido_id = $1 order by id`, [id])).rows;
  const resto = async (id) => JSON.stringify((await q(`select to_jsonb(i) - 'cotizacion_adjudicada_id' - 'importe_adjudicado' - 'monto_sur' j
      from public.cob_pedido_items i where pedido_id = $1 order by id`, [id])).rows);
  const foto = async (id) => JSON.stringify((await q("select * from public.cob_cotizaciones where pedido_id = $1 order by id", [id])).rows);

  // -- permisos de la función
  let r = await q(`select has_function_privilege('anon', '${RPC}', 'execute') a, has_function_privilege('authenticated', '${RPC}', 'execute') b,
    has_function_privilege('service_role', '${RPC}', 'execute') s`);
  ok(r.rows[0]?.a === false && r.rows[0]?.b === true && r.rows[0]?.s === false, "repartir: EXECUTE solo para authenticated");
  r = await q(`select prosecdef, proconfig::text c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and proname = 'cob_repartir_adjudicacion'`);
  ok(r.rows[0]?.prosecdef === true && r.rows[0]?.c?.includes('search_path=\\"\\"'), "repartir: security definer con search_path vacío");

  const P = await armar();
  const soloNo = await cotizar(P.id, drogC, { estado: "no_cotiza" });
  await q("update public.cob_pedido_items set cantidad_texto = 'X 30 Comp Repartido' where id = $1", [P.i1]);
  const cotsAntes = await foto(P.id);
  const restoAntes = await resto(P.id);

  for (const [quien, uid] of [["un empleado sin permiso", U.kemp], ["un inactivo con permiso", U.kinac]]) {
    ok(err(await repartir(P, {}, uid), "no_autorizado"), `repartir: ${quien} no puede`);
  }
  ok(/permission denied/.test((await como("anon", null, REPARTIR, [P.id, { reparto: reparto(P) }])).error ?? ""), "repartir: sin sesión no se puede llamar");
  ok(err(await repartir({ ...P, id: 999999999 }), "pedido_no_encontrado"), "repartir: pedido inexistente");
  ok(err(await repartir(P, { cotizacion_id: P.a }), "datos_invalidos"), "repartir: clave desconocida");
  ok(err(await repartir(P, { monto: 1 }), "datos_invalidos"), "repartir: no acepta un importe del cliente");

  // -- forma del reparto e ítems
  const ajeno = await armar();
  const [uno, dos] = reparto(P);
  for (const [que, valor] of [["faltante", undefined], ["nulo", null], ["que no es lista", {}], ["vacío", []],
    ["de 51 elementos", Array.from({ length: 51 }, () => uno)], ["con un elemento que no es objeto", [uno, "texto"]],
    ["con un importe colado en un elemento", [{ ...uno, importe: 1 }, dos]], ["sin un ítem", [uno]], ["con un ítem repetido", [uno, uno]],
    ["con un ítem repetido de más", [uno, dos, uno]], ["con un ítem ajeno", [uno, { item_id: ajeno.i2, cotizacion_id: P.b }]],
    ["con un ítem ajeno de más", [uno, dos, { item_id: ajeno.i1, cotizacion_id: P.a }]],
    ["con el ítem como texto", [uno, { item_id: String(P.i2), cotizacion_id: P.b }]]]) {
    ok(err(await repartir(P, { reparto: valor }), "desglose_invalido"), `repartir: reparto ${que}`);
  }

  // -- cotizaciones
  for (const [que, c2] of [["de otro pedido", ajeno.b], ["inexistente", 999999999], ["como texto", "1"], ["nula", null]]) {
    ok(err(await repartir(P, { reparto: reparto(P, P.a, c2) }), "cotizacion_no_encontrada"), `repartir: cotización ${que}`);
  }
  ok(err(await repartir(P, { reparto: reparto(P, P.a, soloNo) }), "cotizacion_no_adjudicable"), "repartir: una que no cotiza no sirve");

  const sinPrecio = await armar();
  const soloUno = await oferta(sinPrecio, drogC, [90, null]);
  ok(err(await repartir(sinPrecio, { reparto: reparto(sinPrecio, sinPrecio.a, soloUno) }), "cotizacion_no_adjudicable"),
    "repartir: cotización sin precio para ese ítem");
  const sinDesglose = await armar();
  const total = await oferta(sinDesglose, drogC, [null, null]);
  ok(err(await repartir(sinDesglose, { reparto: reparto(sinDesglose, sinDesglose.a, total) }), "cotizacion_no_adjudicable"),
    "repartir: cotización sin precios por medicamento");

  ok(err(await repartir(P, { reparto: reparto(P, P.a, P.a), motivo_eleccion: "Motivo inventado" }), "cotizacion_no_adjudicable"),
    "repartir: la misma cotización para todo no");
  const misma = await armar();
  const altA = await oferta(misma, drogA, [80, 70], { tipo_oferta: "alternativo" });
  ok(err(await repartir(misma, { reparto: reparto(misma, misma.a, altA), motivo_eleccion: "Motivo inventado" }), "cotizacion_no_adjudicable"),
    "repartir: marca y alternativo de la misma droguería son una sola droguería");

  const marca = await armar({ exige_marca: true });
  const altC = await oferta(marca, drogC, [10, 10], { tipo_oferta: "alternativo" });
  ok(err(await repartir(marca, { reparto: reparto(marca, marca.a, altC) }), "alternativo_no_permitido"), "repartir: alternativo con exige_marca no");
  r = await repartir(marca);
  ok(!r.error, "repartir: un alternativo más barato no exige motivo si el pedido exige marca " + (r.error ?? ""));
  const libre = await armar();
  const altLibre = await oferta(libre, drogC, [10, 10], { tipo_oferta: "alternativo" });
  r = await repartir(libre, { reparto: reparto(libre, libre.a, altLibre), motivo_eleccion: "Motivo inventado" });
  ok(!r.error && (await itemsDe(libre.id))[1]?.imp === "10.00", "repartir: alternativo sin exige_marca sí " + (r.error ?? ""));

  // -- motivo
  const cruzado = { reparto: reparto(P, P.b, P.a) };
  ok(err(await repartir(P, cruzado), "motivo_requerido"), "repartir: exige motivo si algún medicamento no va al más barato");
  ok(err(await repartir(P, { ...cruzado, motivo_eleccion: "ab" }), "motivo_requerido"), "repartir: motivo corto");
  ok(err(await repartir(P, { ...cruzado, motivo_eleccion: "x".repeat(501) }), "motivo_invalido"), "repartir: motivo largo");

  ok(err(await repartir(P, { fecha_autorizacion: manana }), "fecha_futura"), "repartir: fecha futura");
  ok(err(await repartir(P, { autorizado_por_texto: "x".repeat(121) }), "autorizado_por_invalido"), "repartir: autorizado por largo");
  ok(err(await repartir(P, { montos_sur: {} }), "monto_sur_invalido"), "repartir: montos SUR que no son lista");
  ok(err(await repartir(P, { montos_sur: [{ item_id: P.i2, monto_sur: 100 }] }), "monto_sur_invalido"), "repartir: monto SUR en un ítem sin SUR");
  ok((await fila(P.id))?.estado === "en_cotizacion" && (await itemsDe(P.id)).every((x) => x.cot === null && x.imp === null),
    "repartir: los rechazos no cambian nada");

  // -- camino feliz (precios más bajos, sin motivo)
  r = await repartir(P, { autorizado_por_texto: "Auditoría Inventada" });
  ok(!r.error && r.rows[0]?.id === P.id, "repartir: adjudica sin motivo yendo a los más baratos " + (r.error ?? ""));
  let f = await fila(P.id);
  ok(f?.estado === "adjudicado" && f?.rep === true && f?.acuerdo === false && f?.monto === "240.00" && f?.drog === null && f?.cot === null,
    "repartir: queda adjudicado, repartido, con la suma y sin droguería ni cotización única");
  ok(f?.motivo === null && f?.fecha === hoy && f?.autorizado === "Auditoría Inventada" && f?.actualizado_por === U.kop,
    "repartir: guarda fecha de hoy, autorizante y quién actualizó");
  let it = await itemsDe(P.id);
  ok(it[0]?.cot === P.a && it[0]?.imp === "100.00" && it[1]?.cot === P.b && it[1]?.imp === "140.00",
    "repartir: cada ítem guarda su cotización y su importe");
  ok(it[0]?.sur === "100.00" && it[1]?.sur === null, "repartir: precarga el monto SUR con el importe elegido");
  ok((await resto(P.id)) === restoAntes, "repartir: no toca cantidad_texto, el control ni el resto del ítem");
  r = await q(`select pg_get_triggerdef(oid) d from pg_trigger where tgrelid = 'public.cob_pedido_items'::regclass and not tgisinternal`);
  ok(r.rows.length > 0 && r.rows.every((x) => !/UPDATE ON|UPDATE OF [^ ]*(cotizacion_adjudicada_id|importe_adjudicado|monto_sur)/.test(x.d)),
    "repartir: ningún disparador de ítems salta con las columnas que se actualizan");
  ok((await foto(P.id)) === cotsAntes, "repartir: las cotizaciones quedan intactas");
  r = await q("select estado_anterior a, estado_nuevo n, detalle, autor_id from public.cob_pedido_eventos where pedido_id = $1 and tipo = 'adjudicado'", [P.id]);
  ok(r.rows.length === 1 && r.rows[0].a === "en_cotizacion" && r.rows[0].n === "adjudicado" && r.rows[0].autor_id === U.kop
    && r.rows[0].detalle === "Repartido: " + (await nombres(drogA, drogB)), "repartir: el evento nombra las droguerías y nada más");
  ok(err(await repartir(P), "transicion_invalida"), "repartir: no se reparte dos veces");
  ok(err(await usuario(U.kop, ADJUDICAR, [P.id, { cotizacion_id: P.a }]), "transicion_invalida"), "repartir: después no se adjudica a una sola");
  ok(err(await usuario(U.kop, ACORDAR, [P.id, { monto: 1, detalle: "Acuerdo inventado" }]), "transicion_invalida"), "repartir: no se combina con el acuerdo");
  r = await usuario(U.kop, "select cotizacion_adjudicada_id c, importe_adjudicado::text i from public.cob_pedido_items where pedido_id = $1 order by id", [P.id]);
  ok(!r.error && r.rows[0]?.i === "100.00", "repartir: quien gestiona coberturas lee las columnas nuevas " + (r.error ?? ""));
  r = await usuario(U.kemp, "select importe_adjudicado from public.cob_pedido_items where pedido_id = $1", [P.id]);
  ok(!r.error && r.rows.length === 0, "repartir: sin permiso no se ven los ítems");

  // -- con motivo, en_autorizacion, SUR manual, empate y parcial
  const conMotivo = await armar();
  await usuario(U.kop, ESTADO, [conMotivo.id, "en_autorizacion", null, null]);
  r = await repartir(conMotivo, { reparto: reparto(conMotivo, conMotivo.b, conMotivo.a), motivo_eleccion: "zzqxmotivo por plazo de entrega",
    montos_sur: [{ item_id: conMotivo.i1, monto_sur: 33 }] });
  f = await fila(conMotivo.id);
  ok(!r.error && f?.monto === "350.00" && f?.motivo === "zzqxmotivo por plazo de entrega", "repartir: con motivo, desde en_autorizacion " + (r.error ?? ""));
  ok((await itemsDe(conMotivo.id))[0]?.sur === "33.00", "repartir: respeta el monto SUR cargado a mano");
  r = await q("select detalle from public.cob_pedido_eventos where pedido_id = $1 and tipo = 'adjudicado'", [conMotivo.id]);
  ok(r.rows.length === 1 && !r.rows[0].detalle.includes("zzqxmotivo") && !r.rows[0].detalle.includes("Repartido Uno"), "repartir: el evento no lleva motivo ni medicamentos");

  const previo = await armar();
  await q("update public.cob_pedido_items set monto_sur = 7 where id = $1", [previo.i1]);
  r = await repartir(previo);
  ok(!r.error && (await itemsDe(previo.id))[0]?.sur === "7.00", "repartir: no pisa un monto SUR ya guardado " + (r.error ?? ""));
  const DOS_SUR = { items: [
    { descripcion: "Repartido Tres Inventado", cantidad: 1, aplica_sur: true },
    { descripcion: "Repartido Cuatro Inventado", cantidad: 1, aplica_sur: true },
  ] };
  const unSur = await armar(DOS_SUR);
  r = await repartir(unSur, { montos_sur: [{ item_id: unSur.i1, monto_sur: 33 }] });
  it = await itemsDe(unSur.id);
  ok(!r.error && it[0]?.sur === "33.00" && it[1]?.sur === "140.00", "repartir: corregir un monto SUR no deja sin precarga a los demás " + (r.error ?? ""));
  const surVacio = await armar(DOS_SUR);
  r = await repartir(surVacio, { montos_sur: [{ item_id: surVacio.i1, monto_sur: null }] });
  it = await itemsDe(surVacio.id);
  ok(!r.error && it[0]?.sur === null && it[1]?.sur === "140.00", "repartir: un monto SUR borrado a mano queda vacío " + (r.error ?? ""));
  const conDecimal = await armar();
  r = await usuario(U.kop, REPARTIR, [conDecimal.id,
    `{"reparto":[{"item_id":${conDecimal.i1}.0,"cotizacion_id":${conDecimal.a}},{"item_id":${conDecimal.i2}.0,"cotizacion_id":${conDecimal.b}}]}`]);
  ok(!r.error && (await fila(conDecimal.id))?.estado === "adjudicado", "repartir: un id escrito 5.0 no da un error crudo " + (r.error ?? ""));

  const empate = await armar();
  const igual = await oferta(empate, drogC, [100, 999]);
  r = await repartir(empate, { reparto: reparto(empate, igual, empate.b) });
  ok(!r.error && (await fila(empate.id))?.motivo === null, "repartir: con el mismo precio no exige motivo " + (r.error ?? ""));

  const parcial = await armar();
  const parc = await oferta(parcial, drogC, [50, null], { estado: "parcial" });
  ok(err(await repartir(parcial), "motivo_requerido"), "repartir: una parcial más barata cuenta para el motivo");
  r = await repartir(parcial, { reparto: reparto(parcial, parc, parcial.b) });
  ok(!r.error && (await fila(parcial.id))?.monto === "190.00", "repartir: una parcial se puede elegir " + (r.error ?? ""));

  const centavos = await nuevoPedido();
  centavos.a = await oferta(centavos, drogA, [0.1, 5]);
  centavos.b = await oferta(centavos, drogB, [5, 0.2]);
  r = await repartir(centavos);
  ok(!r.error && (await fila(centavos.id))?.monto === "0.30", "repartir: suma con centavos " + (r.error ?? ""));

  // -- tope de numeric(12, 2)
  const enorme = await nuevoPedido();
  enorme.a = await oferta(enorme, drogA, [9999999999.99, null]);
  enorme.b = await oferta(enorme, drogB, [null, 0.01]);
  r = await repartir(enorme);
  ok(err(r, "importe_invalido") && !/overflow/.test(r.error), "repartir: la suma que se pasa del tope da importe_invalido");
  ok((await fila(enorme.id))?.estado === "en_cotizacion" && (await itemsDe(enorme.id)).every((x) => x.cot === null && x.sur === null),
    "repartir: el rechazo por tope no deja nada a medias");

  // -- estados en los que no se puede
  const recibida = await nuevoPedido();
  ok(err(await repartir({ ...recibida, a: P.a, b: P.b }), "transicion_invalida"), "repartir: en recibida no");
  const normal = await armar();
  r = await usuario(U.kop, ADJUDICAR, [normal.id, { cotizacion_id: normal.a, motivo_eleccion: "Motivo inventado" }]);
  ok(!r.error && (await fila(normal.id))?.rep === false, "repartir: la adjudicación a una cotización sigue andando " + (r.error ?? ""));
  ok(err(await repartir(normal), "transicion_invalida"), "repartir: en adjudicado no");
  await usuario(U.kop, DISPENSAR, [normal.id, hoy, null, null]);
  ok(err(await repartir(normal), "transicion_invalida"), "repartir: en dispensado no");
  const anulado = await armar();
  await usuario(U.kop, ESTADO, [anulado.id, "anulado", "Anulado de prueba", null]);
  ok(err(await repartir(anulado), "transicion_invalida"), "repartir: en anulado no");
  const importado = (await q("select id from public.cob_pedidos where importado and estado in ('dispensado','anulado') order by id limit 1")).rows[0]?.id;
  ok(err(await repartir({ ...P, id: importado }), "pedido_solo_lectura"), "repartir: un importado cerrado es de solo lectura");
  const acordado = await armar();
  r = await usuario(U.kop, ACORDAR, [acordado.id, { monto: 1, detalle: "Acuerdo inventado" }]);
  ok(!r.error && (await fila(acordado.id))?.rep === false, "repartir: el acuerdo con el médico sigue andando " + (r.error ?? ""));
  ok(err(await repartir(acordado), "transicion_invalida"), "repartir: un pedido con acuerdo no se reparte");

  // -- CHECKs
  const rechazaPedido = async (set) => /cob_pedidos_repartida_coherente/.test((await q(`update public.cob_pedidos set ${set} where id = ${Number(P.id)}`)).error ?? "");
  ok(await rechazaPedido(`drogueria_adjudicada_id = ${Number(drogA.id)}`), "repartir: el CHECK rechaza droguería única");
  ok(await rechazaPedido(`cotizacion_adjudicada_id = ${Number(P.a)}`), "repartir: el CHECK rechaza cotización única");
  ok(await rechazaPedido("monto_adjudicado = null"), "repartir: el CHECK exige el importe");
  ok(await rechazaPedido("acuerdo_medico = true, motivo_eleccion = 'Inventado'"), "repartir: el CHECK no deja combinarlo con el acuerdo");
  const rechazaItem = async (set) => /cob_pedido_items_adjudicacion_coherente/.test((await q(`update public.cob_pedido_items set ${set} where id = ${Number(P.i1)}`)).error ?? "");
  ok(await rechazaItem("importe_adjudicado = null"), "repartir: el CHECK del ítem no deja cotización sin importe");
  ok(await rechazaItem("cotizacion_adjudicada_id = null"), "repartir: el CHECK del ítem no deja importe sin cotización");
  ok(await rechazaItem("importe_adjudicado = 0"), "repartir: el CHECK del ítem rechaza importe 0");
  r = await q(`delete from public.cob_cotizaciones where id = ${Number(P.a)}`);
  ok(/foreign key|violates/.test(r.error ?? ""), "repartir: no se puede borrar una cotización adjudicada a un ítem");
  r = await q(`select 1 from pg_indexes where tablename = 'cob_pedido_items' and indexdef like '%(cotizacion_adjudicada_id)%'`);
  ok(r.rows.length === 1, "repartir: la clave foránea del ítem tiene índice");

  // -- bandeja
  const ambas = await nombres(drogA, drogB);
  let filas = await bandeja("");
  const fp = filas.find((x) => x.id === P.id);
  ok(fp?.drogueria_adjudicada === ambas && Number(fp?.monto_adjudicado) === 240, "repartir: la bandeja muestra las droguerías unidas y el total");
  ok(fp?.primer_item?.cantidad_texto === "X 30 Comp Repartido", "repartir: la bandeja conserva cantidad_texto");
  for (const d of [drogA, drogB]) {
    ok((await bandeja(d.nombre)).some((x) => x.id === P.id), `repartir: la bandeja lo encuentra buscando la droguería ${d === drogA ? "primera" : "segunda"}`);
  }
  ok((await bandeja(ambas)).some((x) => x.id === P.id), "repartir: la búsqueda usa el mismo texto que se muestra");
  ok(filas.find((x) => x.id === normal.id)?.drogueria_adjudicada === drogA.nombre
    && filas.find((x) => x.id === acordado.id)?.drogueria_adjudicada === "Acuerdo con el médico"
    && filas.find((x) => x.id === recibida.id)?.drogueria_adjudicada === null,
    "repartir: los demás pedidos muestran lo de siempre");

  // -- después sigue el circuito normal
  r = await usuario(U.kop, ESTADO, [P.id, "disponible", null, null]);
  ok(!r.error && (await fila(P.id))?.estado === "disponible", "repartir: pasa a disponible " + (r.error ?? ""));
  r = await usuario(U.kop, DISPENSAR, [P.id, hoy, null, null]);
  f = await fila(P.id);
  ok(!r.error && f?.estado === "dispensado" && f?.rep === true && f?.monto === "240.00", "repartir: se dispensa y conserva el reparto " + (r.error ?? ""));
} catch (e) {
  ok(false, "repartir: la sección se cortó por un error inesperado: " + e.message);
}
await sinSesion();

// =====================================================================
// Vacaciones: días según antigüedad, pedidos, ajustes y saldo (spec
// docs/SPEC_VACACIONES.md). "Hoy" se fija en 2031 para que nada dependa del
// día en que se corre ni de feriados cargados por otras secciones; al final
// se restaura private.hoy_ar(). Todo inventado.
// =====================================================================
await hasta("vacaciones");
await sinSesion();
try {
  const V = Object.fromEntries(
    ["adm", "adm2", "emp", "emp2", "emp3", "per", "nuevo", "hor", "sin", "inac", "ext", "admInac", "fijo"].map(
      (k, i) => [k, `00000000-0000-0000-7ac0-0000000000${String(i + 1).padStart(2, "0")}`],
    ),
  );
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ${Object.entries(V).map(([k, id]) => `('${id}','vac.${k.toLowerCase()}@portal.interno','{"nombre":"Vac ${k}"}')`).join(",")};
    update public.perfiles set activo = true
     where id in (${Object.entries(V).filter(([k]) => k !== "inac" && k !== "admInac").map(([, id]) => `'${id}'`).join(",")});
    update public.perfiles set rol = 'admin' where id in ('${V.adm}','${V.adm2}','${V.admInac}');
    insert into public.externos (nombre) values ('Externa Vacaciones');
    update public.perfiles
       set tipo = 'externo', externo_id = (select id from public.externos where nombre = 'Externa Vacaciones')
     where id = '${V.ext}';
    delete from realtime.messages;
  `);

  const HOY_V = "2031-11-17";
  await fijarHoy(HOY_V);
  const mas = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const isodow = (iso) => new Date(iso + "T00:00:00Z").getUTCDay() || 7;
  const primero = (desde, dow) => (isodow(desde) === dow ? desde : primero(mas(desde, 1), dow));
  const contar = (desde, hasta, cuenta) => {
    let n = 0;
    for (let d = desde; d <= hasta; d = mas(d, 1)) if (cuenta(d)) n++;
    return n;
  };
  const lunAVie = (d) => isodow(d) <= 5;

  const PEDIR = "select public.pedir_vacaciones($1::uuid, $2::date, $3::date, $4::text) as id";
  const RESOLVER = "select public.resolver_vacaciones($1::bigint, $2::text, $3::text)";
  const CANCELAR = "select public.cancelar_vacaciones($1::bigint, $2::text)";
  const INGRESO = "select public.guardar_ingreso_vacaciones($1::uuid, $2::date)";
  const TRABAJADOS = "select public.guardar_dias_trabajados_vacaciones($1::uuid, $2::int, $3::int)";
  const AJUSTAR = "select public.ajustar_vacaciones($1::uuid, $2::int, $3::int, $4::text) as id";
  const RESUMEN = "select r.*, r.fecha_ingreso::text as ingreso from public.vacaciones_resumen($1::int, $2::uuid) r";
  const DIAS = "select perfil_id, desde::text as desde, hasta::text as hasta from public.vacaciones_dias($1::date, $2::date)";
  const SUSC = "select * from public.vacaciones_suscripciones($1::bigint)";
  const LEY = "select private.vacaciones_dias_ley($1::date, $2::int, $3::int) as n";
  const TABLAS = ["vacaciones_legajos", "vacaciones_periodos", "vacaciones_ajustes", "vacaciones_pedidos", "vacaciones_eventos"];
  const denegado = (res) => /permission denied/.test(res?.error ?? "");

  const pedir = (uid, desde, hasta, perfil = null, obs = null) => usuario(uid, PEDIR, [perfil, desde, hasta, obs]);
  const nuevoPedido = async (uid, desde, hasta, perfil = null) => Number((await pedir(uid, desde, hasta, perfil)).rows[0]?.id);
  const fila = async (id) =>
    (await q("select *, desde::text as d, hasta::text as h from public.vacaciones_pedidos where id = $1", [id])).rows[0];
  const tipos = async (id) =>
    (await q("select tipo from public.vacaciones_eventos where pedido_id = $1 order by id", [id])).rows.map((x) => x.tipo).join(",");
  const saldo = async (perfil, anio = 2031) => (await usuario(V.adm, RESUMEN, [anio, perfil])).rows[0];
  const numeros = (s) => [s?.corresponden, s?.ajustes, s?.aprobados, s?.pendientes, s?.disponible].join("/");
  // Todo lo que una RPC puede cambiar: sirve para comprobar que un rechazo no tocó nada.
  const foto = async () => {
    const partes = [];
    for (const t of TABLAS) partes.push((await q(`select coalesce(json_agg(x order by x::text), '[]')::text j from public.${t} x`)).rows[0]?.j);
    partes.push((await q("select count(*)::int n from realtime.messages")).rows[0]?.n);
    return JSON.stringify(partes);
  };
  const rechaza = async (nombre, uid, sql, params, codigo) => {
    const antes = await foto();
    const res = await usuario(uid, sql, params);
    ok(res.error === codigo && (await foto()) === antes, `${nombre} da ${codigo} y no cambia nada (${res.error ?? "sin error"})`);
  };
  const borrarPedidos = async () => {
    await db.exec("alter table public.vacaciones_eventos disable trigger user");
    await db.exec(`delete from public.vacaciones_eventos; delete from public.vacaciones_pedidos;`);
    await db.exec("alter table public.vacaciones_eventos enable trigger user");
  };
  const borrarPedidosSiExisten = () => borrarPedidos().catch(() => undefined);
  let r;

  // ---- 1) Estructura -------------------------------------------------
  r = await q(`select count(*)::int n from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relrowsecurity and c.relname = any($1)`, [TABLAS]);
  ok(r.rows[0]?.n === 5, "vacaciones: las 5 tablas existen con RLS activo");
  r = await q("select count(*)::int n, count(*) filter (where cmd <> 'SELECT')::int w from pg_policies where schemaname = 'public' and tablename = any($1)", [TABLAS]);
  ok(r.rows[0]?.n === 5 && r.rows[0]?.w === 0, "vacaciones: cada tabla tiene solo una política, de lectura");
  for (const t of TABLAS) {
    const escrituras = [
      await usuario(V.adm, `insert into public.${t} default values`),
      await usuario(V.adm, `update public.${t} set perfil_id = perfil_id`),
      await usuario(V.adm, `delete from public.${t}`),
    ];
    ok(escrituras.every(denegado), `vacaciones: ${t} no se escribe directo ni siendo admin`);
    ok(denegado(await como("anon", null, `select * from public.${t}`)), `vacaciones: anon no lee ${t}`);
  }
  const RPC = [
    "public.vacaciones_resumen(integer,uuid)",
    "public.pedir_vacaciones(uuid,date,date,text)",
    "public.resolver_vacaciones(bigint,text,text)",
    "public.cancelar_vacaciones(bigint,text)",
    "public.guardar_ingreso_vacaciones(uuid,date)",
    "public.guardar_dias_trabajados_vacaciones(uuid,integer,integer)",
    "public.ajustar_vacaciones(uuid,integer,integer,text)",
    "public.vacaciones_dias(date,date)",
    "public.vacaciones_suscripciones(bigint)",
  ];
  for (const f of RPC) {
    r = await q(`select has_function_privilege('anon', '${f}', 'execute') a, has_function_privilege('authenticated', '${f}', 'execute') u,
                        p.prosecdef, p.proconfig, obj_description(p.oid, 'pg_proc') c
                   from pg_proc p where p.oid = '${f}'::regprocedure`);
    const x = r.rows[0];
    ok(x?.a === false && x?.u === true && x?.prosecdef === true && (x?.proconfig ?? []).some((c) => /^search_path=("")?$/.test(c)) && !!x?.c,
      `vacaciones: ${f} es security definer, con search_path vacío y comentario, sin anon`);
  }
  r = await q(`select p.proname, has_function_privilege('authenticated', p.oid, 'execute') u, has_function_privilege('anon', p.oid, 'execute') a,
                      p.proconfig, obj_description(p.oid, 'pg_proc') c
                 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'private' and p.proname like 'vacaciones%'`);
  ok(r.rows.length >= 4 && r.rows.every((x) => !x.u && !x.a && !!x.c && (x.proconfig ?? []).some((c) => /^search_path=("")?$/.test(c))),
    "vacaciones: las funciones privadas no las ejecuta nadie con sesión, y tienen search_path vacío y comentario");
  // El candado por persona se toma antes de leer lo que se va a controlar.
  const LECTURAS = /for update|vacaciones_controlar_saldo|from public\.vacaciones_(legajos|periodos|ajustes)|v\.estado/;
  // La persona del candado es la dueña de los días, nunca quien llama.
  const DE_QUIEN = ["v_dueno", "v_dueno", "v_dueno", "p_perfil", "p_perfil", "p_perfil"];
  for (const [i, f] of RPC.slice(1, 7).entries()) {
    r = await q(`select prosrc from pg_proc where oid = '${f}'::regprocedure`);
    const src = r.rows[0]?.prosrc ?? "";
    const candado = src.indexOf(`private.vacaciones_candado(${DE_QUIEN[i]});`);
    const lectura = src.search(LECTURAS);
    ok(candado >= 0 && src.split("private.vacaciones_candado(").length === 2 && (lectura === -1 || candado < lectura),
      `vacaciones: ${f} toma el candado de ${DE_QUIEN[i]} antes de leer`);
  }
  r = await q("select prosrc from pg_proc where oid = 'private.vacaciones_candado(uuid)'::regprocedure");
  ok(/pg_advisory_xact_lock\(.*p_perfil/.test(r.rows[0]?.prosrc ?? ""), "vacaciones: el candado es un advisory lock de transacción por persona");

  // ---- 2) Año y días según la ley (funciones puras, fechas fijas) -----
  for (const [desde, anio] of [["2027-09-30", 2026], ["2027-10-01", 2027], ["2026-12-31", 2026], ["2027-01-01", 2026]]) {
    r = await q("select private.vacaciones_anio($1::date) as n", [desde]);
    ok(r.rows[0]?.n === anio, `vacaciones_anio: ${desde} es del período ${anio}`);
  }
  for (const [ingreso, trab, dias] of [
    ["2026-07-02", 39, 1], ["2026-07-01", 39, 14], ["2026-06-30", 39, 14], ["2026-08-31", 39, 1], ["2022-01-01", 39, 21], ["2021-12-31", 39, 21],
    ["2017-01-01", 39, 28], ["2016-12-31", 39, 28], ["2007-01-01", 39, 35], ["2006-12-31", 39, 35], ["2027-01-01", 39, 0], ["2027-06-15", 400, 0],
    ["2016-02-29", 39, 28], ["2026-07-02", 40, 2], ["2026-07-02", 19, 0], ["2026-12-31", 20, 1],
  ]) {
    r = await q(LEY, [ingreso, 2026, trab]);
    ok(r.rows[0]?.n === dias, `vacaciones_dias_ley 2026: ingreso ${ingreso} con ${trab} trabajados son ${dias} días (${r.rows[0]?.n})`);
  }

  r = await q(LEY, ["2020-01-01", null, 39]);
  ok(!r.error && r.rows[0]?.n === null, "vacaciones_dias_ley: sin año no hay días (nulo)");

  // ---- 3) Fecha de ingreso -------------------------------------------
  r = await usuario(V.adm, INGRESO, [V.emp, "2028-03-01"]);
  ok(!r.error, "ingreso: un admin lo carga " + (r.error ?? ""));
  for (const [k, f] of [["emp2", "2028-03-01"], ["emp3", "2020-01-01"], ["per", "2010-01-01"], ["nuevo", "2031-07-15"], ["hor", "2031-10-01"], ["adm", "2028-03-01"]]) {
    await usuario(k === "adm" ? V.adm2 : V.adm, INGRESO, [V[k], f]);
  }
  r = await q("select fecha_ingreso::text f, actualizado_por from public.vacaciones_legajos where perfil_id = $1", [V.emp]);
  ok(r.rows[0]?.f === "2028-03-01" && r.rows[0]?.actualizado_por === V.adm, "ingreso: queda la fecha y quién la cargó");
  const eventosIngreso = async (uid) =>
    (await q("select detalle, autor_id, autor_nombre, pedido_id from public.vacaciones_eventos where perfil_id = $1 and tipo = 'ingreso' order by id", [uid])).rows;
  let ev = await eventosIngreso(V.emp);
  ok(ev.length === 1 && ev[0].detalle === "sin cargar → 01/03/2028" && ev[0].autor_id === V.adm && ev[0].autor_nombre === "Vac adm" && ev[0].pedido_id === null,
    "ingreso: el historial dice antes → después, quién y sin pedido");
  await usuario(V.adm2, INGRESO, [V.emp, "2028-03-02"]);
  await usuario(V.adm2, INGRESO, [V.emp, "2028-03-02"]);
  ev = await eventosIngreso(V.emp);
  ok(ev.length === 2 && ev[1].detalle === "01/03/2028 → 02/03/2028", "ingreso: cambiarla deja el valor anterior, y guardar lo mismo no anota nada");
  for (const [que, f] of [["nula", null], ["de 1949", "1949-12-31"], ["a más de un año", "2032-11-18"]]) {
    await rechaza(`ingreso: una fecha ${que}`, V.adm, INGRESO, [V.sin, f], "fecha_invalida");
  }
  for (const f of ["1950-01-01", "2032-11-17"]) {
    r = await usuario(V.adm, INGRESO, [V.sin, f]);
    ok(!r.error, `ingreso: ${f} se acepta`);
  }
  await q("delete from public.vacaciones_legajos where perfil_id = $1", [V.sin]);

  // ---- 4) Ingreso, días trabajados y ajustes: quién puede ------------
  for (const [nombre, sql, args] of [
    ["ingreso", INGRESO, (p) => [p, "2025-05-05"]],
    ["días trabajados", TRABAJADOS, (p) => [p, 2031, 10]],
    ["ajuste", AJUSTAR, (p) => [p, 2031, 3, "Motivo inventado"]],
  ]) {
    for (const [quien, uid] of [["el dueño", V.emp], ["otro empleado", V.emp2], ["un inactivo", V.inac], ["un externo", V.ext], ["un admin inactivo", V.admInac]]) {
      await rechaza(`${nombre}: ${quien}`, uid, sql, args(V.emp), "no_autorizado");
    }
    await rechaza(`${nombre}: un admin sobre sí mismo`, V.adm, sql, args(V.adm), "no_resolves_lo_tuyo");
    for (const [quien, p] of [["inactiva", V.inac], ["externa", V.ext], ["inexistente", "00000000-0000-0000-7ac0-0000000000ff"], ["nula", null]]) {
      await rechaza(`${nombre}: sobre una persona ${quien}`, V.adm, sql, args(p), "persona_invalida");
    }
    ok(denegado(await como("anon", null, sql, args(V.emp))), `${nombre}: anon denegado`);
    await sinSesion();
    r = await q(sql, args(V.emp));
    ok(r.error === "no_autorizado", `${nombre}: sin sesión no_autorizado`);
  }
  for (const anio of [2025, 2033, null]) {
    await rechaza(`días trabajados: año ${anio}`, V.adm, TRABAJADOS, [V.emp, anio, 10], "anio_invalido");
    await rechaza(`ajuste: año ${anio}`, V.adm, AJUSTAR, [V.emp, anio, 1, "Motivo inventado"], "anio_invalido");
    await rechaza(`resumen: año ${anio}`, V.adm, RESUMEN, [anio, null], "anio_invalido");
  }
  for (const n of [-1, 367]) await rechaza(`días trabajados: ${n}`, V.adm, TRABAJADOS, [V.emp, 2031, n], "dias_invalidos");
  for (const n of [0, 61, -61, null]) await rechaza(`ajuste de ${n} días`, V.adm, AJUSTAR, [V.emp, 2031, n, "Motivo inventado"], "dias_invalidos");
  for (const m of [null, "", "  ", " ab "]) await rechaza(`ajuste con motivo ${JSON.stringify(m)}`, V.adm, AJUSTAR, [V.emp, 2031, 1, m], "motivo_obligatorio");
  await rechaza("ajuste con motivo de 501 caracteres", V.adm, AJUSTAR, [V.emp, 2031, 1, "x".repeat(501)], "motivo_largo");

  // ---- 5) Días trabajados --------------------------------------------
  const trabajados = async (p) => (await q("select private.vacaciones_dias_trabajados($1, 2031) as n", [p])).rows[0]?.n;
  const base = contar("2031-07-15", "2031-12-31", lunAVie);
  r = await q("select count(*)::int n from public.feriados where extract(year from fecha) = 2031");
  ok(r.rows[0]?.n === 0 && (await trabajados(V.nuevo)) === base, `trabajados: sin horario, de lunes a viernes desde el ingreso (${base})`);
  ok((await trabajados(V.per)) === contar("2031-01-01", "2031-12-31", lunAVie), "trabajados: con ingreso anterior, desde el 1/1");
  ok((await trabajados(V.sin)) === null, "trabajados: sin fecha de ingreso no hay cuenta");
  let esperado = base;
  const paso = async (nombre, delta, sql, params) => {
    const res = await q(sql, params);
    esperado += delta;
    const n = await trabajados(V.nuevo);
    ok(!res.error && n === esperado, `trabajados: ${nombre} (${delta >= 0 ? "+" : ""}${delta}) → ${n} ${res.error ?? ""}`);
  };
  const FERIADO = "insert into public.feriados (fecha) values ($1)";
  const EXC = "insert into public.horario_excepciones (perfil_id, fecha, tipo, entrada, salida) values ($1, $2, $3, $4, $5)";
  const INASIST = `insert into public.inasistencias (perfil_id, desde, hasta, motivo, estado, cargada_por, cargada_por_nombre, resuelta_por, resuelta_por_nombre, resuelta_en, motivo_resolucion)
    values ($1, $2, $3, 'tramite', $4::text, $1, 'Vac', case when $4::text in ('justificada','no_justificada') then $5::uuid end,
            case when $4::text in ('justificada','no_justificada') then 'Vac' end, case when $4::text in ('justificada','no_justificada') then now() end,
            case when $4::text = 'no_justificada' then 'Inventado' end)`;
  const ina = (desde, hasta, estado) => [V.nuevo, desde, hasta, estado, V.adm];
  const sabado = primero("2031-08-18", 6);
  const sabadoFeriado = primero("2031-09-01", 6);
  const feriadoConTrabaja = primero("2031-09-08", 3);
  await paso("un feriado no cuenta", -1, FERIADO, [primero("2031-08-04", 3)]);
  await paso("una excepción libre no cuenta", -1, EXC, [V.nuevo, primero("2031-08-11", 4), "libre", null, null]);
  await paso("una excepción feriado no cuenta", -1, EXC, [V.nuevo, primero("2031-08-11", 5), "feriado", null, null]);
  await paso("una excepción 'trabaja' en sábado cuenta", 1, EXC, [V.nuevo, sabado, "trabaja", "09:00", "13:00"]);
  await paso("un feriado en sábado no cambia", 0, FERIADO, [sabadoFeriado]);
  await paso("el feriado le gana a 'trabaja'", 0, EXC, [V.nuevo, sabadoFeriado, "trabaja", "09:00", "13:00"]);
  await q(EXC, [V.nuevo, feriadoConTrabaja, "trabaja", "09:00", "13:00"]);
  await paso("el feriado le gana a 'trabaja' también en día hábil", -1, FERIADO, [feriadoConTrabaja]);
  const justificada = primero("2031-09-15", 1);
  const injustificada = primero("2031-09-22", 1);
  await paso("una inasistencia justificada cuenta", 0, INASIST, ina(justificada, mas(justificada, 1), "justificada"));
  await paso("una inasistencia avisada cuenta", 0, INASIST, ina(primero("2031-10-06", 1), primero("2031-10-06", 1), "avisada"));
  await paso("una inasistencia no justificada no cuenta", -2, INASIST, ina(injustificada, mas(injustificada, 1), "no_justificada"));
  const finde = primero("2031-10-11", 6);
  await paso("una no justificada en fin de semana no resta", 0, INASIST, ina(finde, mas(finde, 1), "no_justificada"));
  // Horario de lunes, miércoles y viernes entre valid_from (inclusive) y valid_to (exclusive).
  const h = Number((await q("insert into public.horarios (nombre) values ('Vac tres días') returning id")).rows[0]?.id);
  await q("insert into public.horario_dias (horario_id, dia, entrada, salida) values ($1,1,'09:00','17:00'), ($1,3,'09:00','17:00'), ($1,5,'09:00','17:00')", [h]);
  const vf = primero("2031-10-14", 2);
  const vt = primero("2031-11-11", 2);
  await q("insert into public.horario_asignaciones (perfil_id, horario_id, valid_from, valid_to) values ($1, $2, $3, $4)", [V.hor, h, vf, vt]);
  const conHorario = contar("2031-10-01", "2031-12-31", (d) => (d >= vf && d < vt ? [1, 3, 5].includes(isodow(d)) : lunAVie(d)));
  ok((await trabajados(V.hor)) === conHorario, `trabajados: horario de 3 días dentro de su vigencia y lunes a viernes fuera (${conHorario})`);

  // Horario sin fecha de fin (lo normal) y excepciones dentro de él.
  await usuario(V.adm, INGRESO, [V.fijo, "2031-10-01"]);
  await q("insert into public.horario_asignaciones (perfil_id, horario_id, valid_from) values ($1, $2, $3)", [V.fijo, h, "2031-10-01"]);
  const sinFin = contar("2031-10-01", "2031-12-31", (d) => [1, 3, 5].includes(isodow(d)));
  ok((await trabajados(V.fijo)) === sinFin, `trabajados: un horario sin fecha de fin sigue vigente (${sinFin})`);
  r = await q(EXC, [V.fijo, primero("2031-10-13", 1), "libre", null, null]);
  ok(!r.error && (await trabajados(V.fijo)) === sinFin - 1, "trabajados: la excepción 'libre' le gana al horario");
  const conLibre = await trabajados(V.fijo);
  r = await q(EXC, [V.fijo, primero("2031-10-20", 2), "trabaja", "09:00", "13:00"]);
  ok(!r.error && (await trabajados(V.fijo)) === conLibre + 1, "trabajados: la excepción 'trabaja' le gana al horario");

  let s = await saldo(V.nuevo);
  ok(s?.trabajados === esperado && s?.corresponden === Math.floor(esperado / 20) && s?.disponible === s?.corresponden && s?.trabajados_a_mano === false,
    "saldo: con menos de 6 meses, 1 cada 20 trabajados, redondeado para abajo");
  for (const [n, dias] of [[39, 1], [40, 2], [0, 0], [366, 18]]) {
    r = await usuario(V.adm, TRABAJADOS, [V.nuevo, 2031, n]);
    s = await saldo(V.nuevo);
    ok(!r.error && s?.trabajados === n && s?.trabajados_a_mano === true && s?.corresponden === dias, `días trabajados a mano: ${n} pisa el cálculo y son ${dias} días`);
  }
  r = await usuario(V.adm2, TRABAJADOS, [V.nuevo, 2031, null]);
  s = await saldo(V.nuevo);
  ok(!r.error && s?.trabajados === esperado && s?.trabajados_a_mano === false, "días trabajados: con nulo vuelve al cálculo");
  r = await q("select detalle, autor_id from public.vacaciones_eventos where perfil_id = $1 and tipo = 'dias_trabajados' order by id", [V.nuevo]);
  ok(r.rows.length === 5 && r.rows[0].detalle === "cálculo → 39 (año 2031)" && r.rows[1].detalle === "39 → 40 (año 2031)"
    && r.rows[4].detalle === "366 → cálculo (año 2031)" && r.rows[4].autor_id === V.adm2,
  "días trabajados: el historial dice antes → después, el año y quién");
  // Lo cargado a mano es de cada año. Para ver el otro año hay que mover el ingreso.
  await usuario(V.adm, TRABAJADOS, [V.nuevo, 2031, 39]);
  await usuario(V.adm, TRABAJADOS, [V.nuevo, 2032, 100]);
  s = await saldo(V.nuevo, 2031);
  ok(s?.trabajados === 39 && s?.corresponden === 1, "días trabajados a mano: 2031 usa lo de 2031");
  r = await q("select detalle from public.vacaciones_eventos where perfil_id = $1 and tipo = 'dias_trabajados' order by id desc limit 1", [V.nuevo]);
  ok(r.rows[0]?.detalle === "cálculo → 100 (año 2032)", "días trabajados a mano: el valor anterior es el de ese año");
  await usuario(V.adm, INGRESO, [V.nuevo, "2032-07-15"]);
  s = await saldo(V.nuevo, 2032);
  ok(s?.trabajados === 100 && s?.corresponden === 5, "días trabajados a mano: 2032 usa lo de 2032");
  await usuario(V.adm, INGRESO, [V.nuevo, "2031-07-15"]);
  await usuario(V.adm, TRABAJADOS, [V.nuevo, 2031, null]);
  await usuario(V.adm, TRABAJADOS, [V.nuevo, 2032, null]);
  s = await saldo(V.emp);
  ok(s?.corresponden === 14 && s?.trabajados === null && s?.trabajados_a_mano === false && s?.ingreso === "2028-03-02",
    "saldo: con más de 6 meses no informa días trabajados");

  // ---- 6) vacaciones_resumen: quién ve qué ---------------------------
  const delResumen = (res) => new Set(res.rows.map((x) => x.perfil_id));
  r = await usuario(V.adm, RESUMEN, [2031, null]);
  let ids = delResumen(r);
  ok([V.adm, V.adm2, V.emp, V.sin].every((x) => ids.has(x)) && ![V.inac, V.ext, V.admInac].some((x) => ids.has(x)),
    "resumen: un admin ve a todos los internos activos, sin inactivos ni externos");
  ok(r.rows.length === (await q("select count(*)::int n from public.perfiles where activo and tipo = 'interno'")).rows[0]?.n, "resumen: una fila por persona");
  s = r.rows.find((x) => x.perfil_id === V.sin);
  ok(s?.ingreso === null && s?.corresponden === null && s?.disponible === null && s?.aprobados === 0 && s?.pendientes === 0,
    "resumen: sin fecha de ingreso, corresponden y disponible son nulos (nunca 0)");
  for (const p of [null, V.emp2, V.adm]) {
    r = await usuario(V.emp, RESUMEN, [2031, p]);
    ok(r.rows.length === 1 && r.rows[0].perfil_id === V.emp, `resumen: un empleado ve solo lo suyo pida ${p ?? "nada"}`);
  }
  r = await usuario(V.adm, RESUMEN, [2031, V.adm]);
  ok(r.rows.length === 1 && r.rows[0].perfil_id === V.adm, "resumen: un admin ve lo propio");
  for (const p of [V.inac, V.ext]) {
    r = await usuario(V.adm, RESUMEN, [2031, p]);
    ok(!r.error && r.rows.length === 0, "resumen: de una persona inactiva o externa no hay fila");
  }
  for (const [quien, uid] of [["un inactivo", V.inac], ["un externo", V.ext], ["un admin inactivo", V.admInac]]) {
    await rechaza(`resumen: ${quien}`, uid, RESUMEN, [2031, null], "no_autorizado");
  }
  ok(denegado(await como("anon", null, RESUMEN, [2031, null])), "resumen: anon denegado");

  // ---- 7) Pedir: quién, fechas y observaciones ------------------------
  const P1 = await nuevoPedido(V.emp, "2031-12-01", "2031-12-03");
  let f = await fila(P1);
  ok(f?.perfil_id === V.emp && f?.estado === "pendiente" && f?.anio === 2031 && f?.dias === 3 && f?.cargado_por === V.emp
    && f?.cargado_por_nombre === "Vac emp" && f?.resuelto_por === null && f?.resuelto_en === null && f?.observaciones === null,
  "pedir: lo propio queda pendiente, con sus días corridos");
  ok((await tipos(P1)) === "pedida", "pedir: deja el evento 'pedida'");
  r = await pedir(V.emp2, "2031-12-01", "2031-12-01", V.emp2, "  Con  observación \n ");
  f = await fila(Number(r.rows[0]?.id));
  ok(f?.estado === "pendiente" && f?.observaciones === "Con  observación", "pedir: indicar el propio perfil es un pedido común, con la observación recortada");
  for (const [quien, uid] of [["otro empleado", V.emp2], ["un inactivo", V.inac], ["un externo", V.ext], ["un admin inactivo", V.admInac]]) {
    await rechaza(`pedir por emp: ${quien}`, uid, PEDIR, [V.emp, "2031-12-10", "2031-12-11", null], "no_autorizado");
  }
  for (const [quien, uid] of [["un inactivo", V.inac], ["un externo", V.ext], ["un admin inactivo", V.admInac]]) {
    await rechaza(`pedir lo propio: ${quien}`, uid, PEDIR, [null, "2031-12-10", "2031-12-11", null], "no_autorizado");
  }
  ok(denegado(await como("anon", null, PEDIR, [null, "2031-12-10", "2031-12-11", null])), "pedir: anon denegado");
  await sinSesion();
  r = await q(PEDIR, [null, "2031-12-10", "2031-12-11", null]);
  ok(r.error === "no_autorizado", "pedir: sin sesión no_autorizado");
  for (const [quien, p] of [["inactiva", V.inac], ["externa", V.ext], ["inexistente", "00000000-0000-0000-7ac0-0000000000ff"], ["admin inactivo", V.admInac]]) {
    await rechaza(`cargar por una persona ${quien}`, V.adm, PEDIR, [p, "2031-12-10", "2031-12-11", null], "persona_invalida");
  }
  // Regla cambiada con OK del usuario (29/12): sin fecha de ingreso ya no se rechaza.
  r = await pedir(V.sin, "2031-12-10", "2031-12-11");
  ok(!r.error && (await fila(Number(r.rows[0]?.id)))?.estado === "pendiente", "pedir sin fecha de ingreso queda pendiente " + (r.error ?? ""));
  r = await pedir(V.adm, "2031-12-15", "2031-12-16", V.sin);
  ok(!r.error && (await fila(Number(r.rows[0]?.id)))?.estado === "aprobada", "cargar a alguien sin fecha de ingreso queda aprobada " + (r.error ?? ""));
  for (const [que, d, hh] of [
    ["desde nulo", null, "2031-12-11"], ["hasta nulo", "2031-12-10", null], ["hasta antes que desde", "2031-12-11", "2031-12-10"],
    ["desde ayer", "2031-11-16", "2031-11-16"], ["hasta a 366 días", mas(HOY_V, 365), mas(HOY_V, 366)],
  ]) {
    await rechaza(`pedir: ${que}`, V.emp, PEDIR, [null, d, hh, null], "fechas_invalidas");
  }
  await rechaza("pedir con 501 caracteres", V.emp, PEDIR, [null, "2031-12-10", "2031-12-11", "x".repeat(501)], "observaciones_largas");
  r = await pedir(V.emp, HOY_V, HOY_V, null, "x".repeat(500));
  ok(!r.error, "pedir: desde hoy y con 500 caracteres se acepta");
  r = await pedir(V.emp3, mas(HOY_V, 365), mas(HOY_V, 365));
  ok(!r.error, "pedir: hasta hoy + 365 se acepta");
  await borrarPedidosSiExisten();

  // ---- 8) Saldo ------------------------------------------------------
  r = await pedir(V.adm, "2031-10-01", "2031-10-10", V.emp);
  const C10 = Number(r.rows[0]?.id);
  f = await fila(C10);
  ok(f?.estado === "aprobada" && f?.cargado_por === V.adm && f?.resuelto_por === V.adm && f?.resuelto_por_nombre === "Vac adm" && !!f?.resuelto_en
    && f?.dias === 10 && (await tipos(C10)) === "cargada",
  "cargar por otro: queda aprobada, desde el 1/10 del período y con quién la cargó");
  ok(numeros(await saldo(V.emp)) === "14/0/10/0/4", "saldo: 14, 10 aprobados, 4 disponibles");
  await rechaza("con 14 y 10 aprobados, pedir 5", V.emp, PEDIR, [null, "2031-12-01", "2031-12-05", null], "saldo_insuficiente");
  await rechaza("con 14 y 10 aprobados, cargar 5", V.adm, PEDIR, [V.emp, "2031-12-01", "2031-12-05", null], "saldo_insuficiente");
  const P4 = await nuevoPedido(V.emp, "2031-12-01", "2031-12-04");
  ok(P4 > 0 && numeros(await saldo(V.emp)) === "14/0/10/4/4", "con 14 y 10 aprobados, pedir 4 anda y el pendiente no descuenta del disponible");
  await rechaza("con 4 pendientes, pedir 1 más", V.emp, PEDIR, [null, "2031-12-20", "2031-12-20", null], "saldo_insuficiente");
  await rechaza("con 4 pendientes, cargar 1 más", V.adm, PEDIR, [V.emp, "2031-12-20", "2031-12-20", null], "saldo_insuficiente");
  r = await usuario(V.adm, RESOLVER, [P4, "rechazada", "No se puede esos días"]);
  f = await fila(P4);
  ok(!r.error && f?.estado === "rechazada" && f?.resuelto_por === V.adm && f?.motivo_resolucion === "No se puede esos días"
    && (await tipos(P4)) === "pedida,rechazada" && numeros(await saldo(V.emp)) === "14/0/10/0/4",
  "resolver: rechazar anota quién y por qué, y los días vuelven");
  const P5 = await nuevoPedido(V.emp, "2031-12-01", "2031-12-04");
  r = await usuario(V.emp, CANCELAR, [P5, "Me arrepentí"]);
  f = await fila(P5);
  ok(!r.error && f?.estado === "cancelada" && f?.resuelto_por === null && f?.motivo_resolucion === null && (await tipos(P5)) === "pedida,cancelada"
    && numeros(await saldo(V.emp)) === "14/0/10/0/4",
  "cancelar: el dueño cancela un pendiente y los días vuelven");
  r = await q("select motivo, autor_id from public.vacaciones_eventos where pedido_id = $1 and tipo = 'cancelada'", [P5]);
  ok(r.rows[0]?.motivo === "Me arrepentí" && r.rows[0]?.autor_id === V.emp, "cancelar: el evento guarda motivo y autor");
  const P6 = await nuevoPedido(V.emp, "2031-12-01", "2031-12-04");
  r = await usuario(V.adm2, RESOLVER, [P6, "aprobada", null]);
  ok(!r.error && (await fila(P6))?.estado === "aprobada" && numeros(await saldo(V.emp)) === "14/0/14/0/0" && (await tipos(P6)) === "pedida,aprobada",
    "resolver: aprobar el que justo entra deja el saldo en 0");
  await rechaza("con saldo 0, pedir 1", V.emp, PEDIR, [null, "2031-12-20", "2031-12-20", null], "saldo_insuficiente");
  await rechaza("cancelar: el dueño, ya aprobado", V.emp, CANCELAR, [P6, "Ya no"], "transicion_invalida");
  await rechaza("cancelar: un admin sin motivo", V.adm, CANCELAR, [P6, "  "], "motivo_obligatorio");
  await rechaza("cancelar con 501 caracteres", V.adm, CANCELAR, [P6, "x".repeat(501)], "motivo_largo");
  r = await usuario(V.adm, CANCELAR, [P6, "Se cargó mal"]);
  f = await fila(P6);
  ok(!r.error && f?.estado === "cancelada" && f?.resuelto_por === V.adm && f?.motivo_resolucion === "Se cargó mal"
    && (await tipos(P6)) === "pedida,aprobada,cancelada" && numeros(await saldo(V.emp)) === "14/0/10/0/4",
  "cancelar: un admin cancela una aprobada con motivo y los días vuelven");

  // ---- 9) Ajustes, saldo negativo y aprobar sin saldo -----------------
  const Q1 = await nuevoPedido(V.emp2, "2031-12-01", "2031-12-05");
  const Q2 = await nuevoPedido(V.emp2, "2031-12-08", "2031-12-12");
  r = await usuario(V.adm, AJUSTAR, [V.emp2, 2031, -7, "  Tomó 7 días en octubre "]);
  const AJ = Number(r.rows[0]?.id);
  const aj = (await q("select * from public.vacaciones_ajustes where id = $1", [AJ])).rows[0];
  ok(aj?.dias === -7 && aj?.anio === 2031 && aj?.motivo === "Tomó 7 días en octubre" && aj?.autor_id === V.adm && aj?.autor_nombre === "Vac adm",
    "ajuste: queda con días, año, motivo recortado y autor");
  for (const n of [60, -60]) {
    r = await usuario(V.adm, AJUSTAR, [V.emp2, 2032, n, "Borde"]);
    ok(!r.error, `ajuste de ${n} días se acepta`);
  }
  await usuario(V.adm, AJUSTAR, [V.emp2, 2032, 3, "Sobrante inventado"]);
  ok(numeros(await saldo(V.emp2)) === "14/-7/0/10/7", "ajuste: baja el disponible de su año, sin lo de otro");
  ok(numeros(await saldo(V.emp2, 2032)) === "14/3/0/0/17", "ajuste: el otro año suma solo lo suyo");
  r = await usuario(V.adm, RESOLVER, [Q1, "aprobada", null]);
  ok(!r.error && numeros(await saldo(V.emp2)) === "14/-7/5/5/2", "resolver: el primero todavía entra");
  await rechaza("aprobar el segundo que ya no entra", V.adm, RESOLVER, [Q2, "aprobada", null], "saldo_insuficiente");
  await usuario(V.adm, AJUSTAR, [V.emp2, 2031, -20, "Corrección inventada"]);
  s = await saldo(V.emp2);
  ok(numeros(s) === "14/-27/5/5/-18" && (await fila(Q1))?.estado === "aprobada", "saldo negativo: se muestra y lo aprobado no se toca");
  r = await usuario(V.emp2, RESUMEN, [2031, null]);
  ok(!r.error && r.rows[0]?.disponible === -18, "saldo negativo: el dueño también lo ve sin error");
  r = await usuario(V.adm, RESOLVER, [Q2, "rechazada", null]);
  ok(!r.error && (await fila(Q2))?.motivo_resolucion === null, "resolver: con saldo negativo se puede rechazar, sin motivo");
  // Cambiar el ingreso con algo aprobado (queda sin días) tampoco toca lo aprobado.
  await usuario(V.adm, INGRESO, [V.emp2, "2032-01-01"]);
  ok((await saldo(V.emp2))?.disponible === -32 && (await fila(Q1))?.estado === "aprobada", "ingreso: cambiarlo deja el saldo negativo sin tocar lo aprobado");
  await usuario(V.adm, INGRESO, [V.emp2, "2028-03-01"]);
  await borrarPedidosSiExisten();

  // ---- 10) Superposición ----------------------------------------------
  const S1 = await nuevoPedido(V.emp3, "2031-12-10", "2031-12-15");
  for (const [que, d, hh] of [["igual", "2031-12-10", "2031-12-15"], ["que toca el primer día", "2031-12-05", "2031-12-10"],
    ["que toca el último día", "2031-12-15", "2031-12-18"], ["de adentro", "2031-12-12", "2031-12-12"], ["que lo envuelve", "2031-12-08", "2031-12-20"]]) {
    await rechaza(`superposición con un pendiente: ${que}`, V.emp3, PEDIR, [null, d, hh, null], "fechas_superpuestas");
  }
  await rechaza("superposición: cargar por otro encima de un pendiente", V.adm, PEDIR, [V.emp3, "2031-12-10", "2031-12-10", null], "fechas_superpuestas");
  await usuario(V.adm, RESOLVER, [S1, "aprobada", null]);
  await rechaza("superposición con una aprobada", V.emp3, PEDIR, [null, "2031-12-15", "2031-12-16", null], "fechas_superpuestas");
  ok((await nuevoPedido(V.emp3, "2031-12-16", "2031-12-16")) > 0, "superposición: el día siguiente se puede");
  ok((await nuevoPedido(V.emp, "2031-12-10", "2031-12-11")) > 0, "superposición: otra persona puede esas fechas");
  await usuario(V.adm, CANCELAR, [S1, "Libera las fechas"]);
  const S2 = await nuevoPedido(V.emp3, "2031-12-10", "2031-12-15");
  ok(S2 > 0, "superposición: una cancelada no bloquea");
  await usuario(V.adm, RESOLVER, [S2, "rechazada", null]);
  ok((await nuevoPedido(V.emp3, "2031-12-10", "2031-12-15")) > 0, "superposición: una rechazada no bloquea");
  await borrarPedidosSiExisten();

  // ---- 11) Resolver y cancelar: quién y en qué estado -----------------
  const R1 = await nuevoPedido(V.emp, "2031-12-01", "2031-12-02");
  for (const [quien, uid] of [["el dueño", V.emp], ["otro empleado", V.emp2], ["un inactivo", V.inac], ["un externo", V.ext], ["un admin inactivo", V.admInac]]) {
    await rechaza(`resolver: ${quien}`, uid, RESOLVER, [R1, "aprobada", null], "no_autorizado");
  }
  await rechaza("resolver: un empleado sobre un id inexistente", V.emp, RESOLVER, [999999, "aprobada", null], "no_autorizado");
  ok(denegado(await como("anon", null, RESOLVER, [R1, "aprobada", null])), "resolver: anon denegado");
  for (const e of ["pendiente", "cancelada", "", null, "APROBADA"]) {
    await rechaza(`resolver: estado ${JSON.stringify(e)}`, V.adm, RESOLVER, [R1, e, null], "estado_invalido");
  }
  await rechaza("resolver con 501 caracteres", V.adm, RESOLVER, [R1, "rechazada", "x".repeat(501)], "motivo_largo");
  await rechaza("resolver: id inexistente", V.adm, RESOLVER, [999999, "aprobada", null], "pedido_no_encontrado");
  for (const [quien, uid] of [["otro empleado", V.emp2]]) {
    await rechaza(`cancelar: ${quien} sobre uno ajeno`, uid, CANCELAR, [R1, "x"], "pedido_no_encontrado");
    await rechaza(`cancelar: ${quien} sobre uno inexistente`, uid, CANCELAR, [999999, "x"], "pedido_no_encontrado");
  }
  await rechaza("cancelar: un admin sobre uno inexistente", V.adm, CANCELAR, [999999, "x"], "pedido_no_encontrado");
  for (const [quien, uid] of [["un inactivo", V.inac], ["un externo", V.ext], ["un admin inactivo", V.admInac]]) {
    await rechaza(`cancelar: ${quien}`, uid, CANCELAR, [R1, "x"], "no_autorizado");
  }
  ok(denegado(await como("anon", null, CANCELAR, [R1, "x"])), "cancelar: anon denegado");
  await usuario(V.adm, RESOLVER, [R1, "aprobada", null]);
  await rechaza("resolver dos veces", V.adm2, RESOLVER, [R1, "aprobada", null], "transicion_invalida");
  await rechaza("rechazar una aprobada", V.adm2, RESOLVER, [R1, "rechazada", null], "transicion_invalida");
  await usuario(V.adm, CANCELAR, [R1, "Motivo"]);
  await rechaza("resolver una cancelada", V.adm, RESOLVER, [R1, "aprobada", null], "transicion_invalida");
  await rechaza("cancelar una cancelada", V.adm, CANCELAR, [R1, "Otra vez"], "transicion_invalida");
  const R2 = await nuevoPedido(V.emp, "2031-12-01", "2031-12-02");
  await usuario(V.adm, RESOLVER, [R2, "rechazada", null]);
  await rechaza("cancelar una rechazada", V.adm, CANCELAR, [R2, "Motivo"], "transicion_invalida");
  await rechaza("cancelar: el dueño una rechazada", V.emp, CANCELAR, [R2, null], "transicion_invalida");
  const R3 = await nuevoPedido(V.emp, "2031-12-05", "2031-12-05");
  r = await usuario(V.adm, CANCELAR, [R3, "Lo pidió por teléfono"]);
  ok(!r.error && (await fila(R3))?.estado === "cancelada", "cancelar: un admin cancela un pendiente ajeno con motivo");
  // Lo propio de un admin: pedido común, lo resuelve otro (V2 y V4).
  const M1 = await nuevoPedido(V.adm, "2031-12-01", "2031-12-02", V.adm);
  ok((await fila(M1))?.estado === "pendiente", "un admin que pide lo propio con su perfil queda pendiente");
  await rechaza("un admin aprueba lo propio", V.adm, RESOLVER, [M1, "aprobada", null], "no_resolves_lo_tuyo");
  await rechaza("un admin rechaza lo propio", V.adm, RESOLVER, [M1, "rechazada", null], "no_resolves_lo_tuyo");
  r = await usuario(V.adm2, RESOLVER, [M1, "aprobada", null]);
  ok(!r.error, "lo de un admin lo aprueba otro");
  await rechaza("un admin cancela lo propio ya aprobado", V.adm, CANCELAR, [M1, "Quiero sacarlo"], "transicion_invalida");
  const M2 = await nuevoPedido(V.adm, "2031-12-08", "2031-12-08");
  r = await usuario(V.adm, CANCELAR, [M2, null]);
  ok(!r.error && (await fila(M2))?.estado === "cancelada", "un admin cancela su propio pendiente como dueño, sin motivo");
  // Los checks de la tabla atan estado y columnas, también como superusuario.
  const R4 = await nuevoPedido(V.emp, "2031-12-20", "2031-12-20");
  for (const [que, set] of [
    ["aprobada sin quién", "estado = 'aprobada'"],
    ["pendiente con quién", `resuelto_por = '${V.adm}'`],
    ["resuelta por su dueño", `estado = 'aprobada', resuelto_por = '${V.emp}', resuelto_por_nombre = 'x', resuelto_en = now()`],
    ["cancelada por otro sin motivo", `estado = 'cancelada', resuelto_por = '${V.adm}', resuelto_por_nombre = 'x', resuelto_en = now()`],
    ["un estado desconocido", "estado = 'otro'"],
  ]) {
    r = await q(`update public.vacaciones_pedidos set ${set} where id = ${R4}`);
    ok(/violates check constraint/.test(r.error ?? ""), `pedidos: la tabla no admite ${que}`);
  }
  await borrarPedidosSiExisten();

  // ---- 12) Períodos y bordes del calendario ---------------------------
  const X1 = await nuevoPedido(V.emp3, "2032-09-28", "2032-10-03");
  const X2 = await nuevoPedido(V.emp3, "2031-12-28", "2032-01-03");
  ok((await fila(X1))?.anio === 2031 && (await fila(X2))?.anio === 2031, "un pedido que cruza el 30/9 o el 31/12 va entero al año en que empieza");
  ok((await saldo(V.emp3, 2031))?.pendientes === 13 && (await saldo(V.emp3, 2032))?.pendientes === 0, "y descuenta solo de ese año");
  const X3 = await nuevoPedido(V.emp3, "2032-10-04", "2032-10-04");
  ok((await fila(X3))?.anio === 2032 && (await saldo(V.emp3, 2032))?.pendientes === 1, "desde el 1/10 es del año nuevo");
  await borrarPedidosSiExisten();
  for (const [hoy, piso, anio] of [["2031-09-30", "2030-10-01", 2030], ["2031-10-01", "2031-10-01", 2031], ["2031-12-31", "2031-10-01", 2031], ["2032-01-01", "2031-10-01", 2031]]) {
    await fijarHoy(hoy);
    await rechaza(`hoy ${hoy}: cargar desde ${mas(piso, -1)}`, V.adm, PEDIR, [V.per, mas(piso, -1), piso, null], "fechas_invalidas");
    r = await pedir(V.adm, piso, piso, V.per);
    f = await fila(Number(r.rows[0]?.id));
    ok(f?.anio === anio && f?.estado === "aprobada", `hoy ${hoy}: se carga desde el ${piso}, al año ${anio}`);
    await rechaza(`hoy ${hoy}: el dueño pide ayer`, V.per, PEDIR, [null, mas(hoy, -1), mas(hoy, -1), null], "fechas_invalidas");
    await rechaza(`hoy ${hoy}: cargar hasta hoy + 366`, V.adm, PEDIR, [V.per, mas(hoy, 366), mas(hoy, 366), null], "fechas_invalidas");
    await borrarPedidosSiExisten();
  }
  // Aprobar con las fechas ya pasadas se puede (V3).
  await fijarHoy(HOY_V);
  const PAS = await nuevoPedido(V.emp, "2031-11-20", "2031-11-21");
  await fijarHoy("2031-12-15");
  r = await usuario(V.adm, RESOLVER, [PAS, "aprobada", null]);
  ok(!r.error && (await fila(PAS))?.estado === "aprobada", "aprobar un pedido cuyas fechas ya pasaron se permite");
  await fijarHoy(HOY_V);

  // ---- 13) Persona que deja de estar activa (V5) ----------------------
  const I1 = await nuevoPedido(V.emp3, "2031-12-01", "2031-12-01");
  const I2 = await nuevoPedido(V.emp3, "2031-12-03", "2031-12-03");
  await q("update public.perfiles set activo = false where id = $1", [V.emp3]);
  r = await usuario(V.adm, RESOLVER, [I1, "aprobada", null]);
  const rI = await usuario(V.adm, CANCELAR, [I2, "Se dio de baja"]);
  ok(!r.error && !rI.error, "un pedido ya hecho de alguien inactivo se puede resolver y cancelar");
  await q("update public.perfiles set activo = true where id = $1", [V.emp3]);
  await borrarPedidosSiExisten();

  // ---- 14) Lectura con RLS --------------------------------------------
  const L1 = await nuevoPedido(V.emp, "2031-12-01", "2031-12-02");
  await usuario(V.adm, TRABAJADOS, [V.emp, 2031, 100]);
  await usuario(V.adm, AJUSTAR, [V.emp, 2031, 1, "Día inventado"]);
  for (const t of TABLAS) {
    const n = async (uid, p) => {
      const res = await usuario(uid, `select count(*)::int n from public.${t} where perfil_id = $1`, [p]);
      return res.error ? -1 : res.rows[0].n;
    };
    const total = await n(V.adm, V.emp);
    ok(total > 0 && (await n(V.emp, V.emp)) === total, `${t}: el dueño y el admin ven lo suyo`);
    ok((await n(V.emp2, V.emp)) === 0, `${t}: otro empleado no ve lo ajeno`);
    ok((await n(V.inac, V.emp)) === 0 && (await n(V.ext, V.emp)) === 0 && (await n(V.admInac, V.emp)) === 0, `${t}: inactivo, externo y admin inactivo no ven nada`);
    await q("update public.perfiles set activo = false where id = $1", [V.emp]);
    ok((await n(V.emp, V.emp)) === 0, `${t}: el dueño inactivo deja de ver lo suyo`);
    await q("update public.perfiles set activo = true where id = $1", [V.emp]);
  }

  // ---- 15) vacaciones_dias --------------------------------------------
  await borrarPedidosSiExisten();
  const D1 = await nuevoPedido(V.adm, "2031-12-01", "2031-12-05", V.emp);
  await nuevoPedido(V.adm, "2031-12-03", "2031-12-08", V.per); // emp2 quedó sin saldo por los ajustes
  await nuevoPedido(V.emp3, "2031-12-01", "2031-12-02");
  const D4 = await nuevoPedido(V.emp3, "2031-12-03", "2031-12-03");
  await usuario(V.adm, RESOLVER, [D4, "rechazada", null]);
  r = await usuario(V.adm, DIAS, ["2031-12-01", "2031-12-31"]);
  ok(D1 > 0 && r.rows.length === 2 && r.rows.map((x) => x.perfil_id).sort().join() === [V.emp, V.per].sort().join(),
    "vacaciones_dias: un admin ve las aprobadas de todos (ni pendientes ni rechazadas)");
  ok(r.rows.length > 0 && r.rows.every((x) => Object.keys(x).sort().join() === "desde,hasta,perfil_id"), "vacaciones_dias: solo persona y fechas");
  r = await usuario(V.emp, DIAS, ["2031-12-01", "2031-12-31"]);
  ok(r.rows.length === 1 && r.rows[0].perfil_id === V.emp && r.rows[0].desde === "2031-12-01" && r.rows[0].hasta === "2031-12-05", "vacaciones_dias: un empleado, solo las suyas");
  r = await usuario(V.adm, DIAS, ["2031-12-05", "2031-12-05"]);
  ok(r.rows.length === 2, "vacaciones_dias: incluye lo que toca el rango");
  r = await usuario(V.adm, DIAS, ["2031-12-09", "2031-12-31"]);
  ok(!r.error && r.rows.length === 0, "vacaciones_dias: rango sin nada");
  await rechaza("vacaciones_dias: rango al revés", V.adm, DIAS, ["2031-12-05", "2031-12-04"], "fechas_invalidas");
  await rechaza("vacaciones_dias: rango nulo", V.adm, DIAS, [null, "2031-12-04"], "fechas_invalidas");
  for (const [quien, uid] of [["un inactivo", V.inac], ["un externo", V.ext], ["un admin inactivo", V.admInac]]) {
    await rechaza(`vacaciones_dias: ${quien}`, uid, DIAS, ["2031-12-01", "2031-12-31"], "no_autorizado");
  }
  ok(denegado(await como("anon", null, DIAS, ["2031-12-01", "2031-12-31"])), "vacaciones_dias: anon denegado");

  // ---- 16) Push acotado y timbre ---------------------------------------
  await borrarPedidosSiExisten();
  await q("delete from public.push_suscripciones");
  for (const k of ["adm", "adm2", "emp", "per", "admInac", "ext"]) {
    await q("insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth) values ($1, $2, 'p256dh-de-prueba-1234', 'auth-de-prueba')", [V[k], `https://push.ejemplo.test/vac-${k}`]);
  }
  const fin = (res) => res.rows.map((x) => x.endpoint.split("vac-").pop()).sort().join(",");
  const timbre = async () => {
    const res = await q("select topic, payload from realtime.messages order by topic");
    await q("delete from realtime.messages");
    return res.rows;
  };
  const suena = (msgs, dueno, id) =>
    msgs.map((m) => m.topic).join() === ["admins", `u:${dueno}`].join()
    && msgs.every((m) => m.payload.tipo === "vacaciones" && Number(m.payload.id) === id && Object.keys(m.payload).sort().join() === "id,tipo");
  await q("delete from realtime.messages");
  const T1 = Number((await pedir(V.emp, "2031-12-01", "2031-12-01", null, "Texto privado")).rows[0]?.id);
  ok(suena(await timbre(), V.emp, T1), "timbre: pedir toca a u:<dueño> y a admins con solo {tipo, id}");
  r = await usuario(V.emp, SUSC, [T1]);
  ok(fin(r) === "adm,adm2", "suscripciones: si pidió el dueño, las de los admins activos");
  ok(r.rows.length > 0 && r.rows.every((x) => Object.keys(x).sort().join() === "auth,endpoint,p256dh"), "suscripciones: solo endpoint, p256dh y auth");
  for (const [quien, uid] of [["un admin que no actuó", V.adm], ["otro empleado", V.emp2], ["un externo", V.ext], ["un inactivo", V.inac]]) {
    await rechaza(`suscripciones: ${quien}`, uid, SUSC, [T1], "no_autorizado");
  }
  await rechaza("suscripciones: id inexistente", V.emp, SUSC, [999999], "no_autorizado");
  ok(denegado(await como("anon", null, SUSC, [T1])), "suscripciones: anon denegado");
  await usuario(V.adm, RESOLVER, [T1, "aprobada", "Motivo privado"]);
  ok(suena(await timbre(), V.emp, T1), "timbre: resolver toca al dueño y a admins");
  ok(fin(await usuario(V.adm, SUSC, [T1])) === "emp", "suscripciones: si resolvió un admin, las del dueño");
  await usuario(V.adm, CANCELAR, [T1, "Motivo privado"]);
  ok(suena(await timbre(), V.emp, T1), "timbre: cancelar toca al dueño y a admins");
  const T2 = await nuevoPedido(V.adm, "2031-12-03", "2031-12-03", V.per);
  ok(suena(await timbre(), V.per, T2) && fin(await usuario(V.adm, SUSC, [T2])) === "per", "cargar por otro: toca y avisa al dueño");
  await db.exec("alter table public.vacaciones_eventos disable trigger user").catch(() => undefined);
  await q("update public.vacaciones_eventos set creado_en = now() - interval '11 minutes' where pedido_id = $1", [T2]);
  await db.exec("alter table public.vacaciones_eventos enable trigger user").catch(() => undefined);
  await rechaza("suscripciones: pasados 10 minutos", V.adm, SUSC, [T2], "no_autorizado");
  const T3 = await nuevoPedido(V.adm, "2031-12-05", "2031-12-05");
  ok(T3 > 0 && fin(await usuario(V.adm, SUSC, [T3])) === "adm2", "suscripciones: un admin que pide lo propio no se avisa a sí mismo");
  const T4 = await nuevoPedido(V.per, "2031-12-10", "2031-12-10");
  await q("update public.perfiles set activo = false where id = $1", [V.per]);
  await usuario(V.adm, RESOLVER, [T4, "aprobada", null]);
  r = await usuario(V.adm, SUSC, [T4]);
  ok((await fila(T4))?.estado === "aprobada" && !r.error && r.rows.length === 0, "suscripciones: un dueño inactivo no recibe");
  await q("update public.perfiles set activo = true where id = $1", [V.per]);
  await q("delete from public.push_suscripciones");

  // ---- 17) Historial inmutable y avisos_leidos -------------------------
  for (const [t, col] of [["vacaciones_ajustes", "motivo"], ["vacaciones_eventos", "detalle"]]) {
    const n = (await q(`select count(*)::int n from public.${t}`)).rows[0]?.n;
    for (const [que, sql] of [["editan", `update public.${t} set ${col} = 'cambiado'`], ["borran", `delete from public.${t}`], ["vacían", `truncate public.${t}`]]) {
      r = await q(sql);
      ok(n > 0 && r.error === "historial_no_se_modifica", `${t}: no se ${que} ni como superusuario`);
    }
  }
  const LEER = "insert into public.avisos_leidos (clave) values ($1) returning clave";
  for (const clave of ["tarea:2:tarde", "efemeride:2031-12-21", "cumple:2031-12-21:1", "cumple-propio:2031-12-21", "hora-extra:8:aprobada", "inasistencia:8:resuelta", "vacaciones:8:aprobada:2031-12-01T10:00:00Z"]) {
    r = await usuario(V.emp, LEER, [clave]);
    ok(!r.error && r.rows[0]?.clave === clave, `avisos_leidos: la clave ${clave} vale`);
  }
  for (const clave of ["vacaciones", "vacacion:1", "Vacaciones:1", "otra:1", "vacaciones:1\n2"]) {
    r = await usuario(V.emp, LEER, [clave]);
    ok(/avisos_leidos_clave_check/.test(r.error ?? ""), `avisos_leidos: no entra una clave ${JSON.stringify(clave)}`);
  }
  await sinSesion();
} catch (e) {
  ok(false, "vacaciones: la sección se cortó por un error inesperado: " + e.message);
} finally {
  await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");
  await db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$`);
}

// ===== Vacaciones: años justos y convenio 108/75 (20261231120000_vacaciones_convenio) =====
await hasta("vacaciones_convenio");
await sinSesion();
try {
  const C = Object.fromEntries(
    ["adm", "adm2", "emp", "otro", "nuevo", "falta", "inac"].map((k, i) => [k, `00000000-0000-0000-7ac1-0000000000${String(i + 1).padStart(2, "0")}`]),
  );
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ${Object.entries(C).map(([k, id]) => `('${id}','conv.${k}@portal.interno','{"nombre":"Conv ${k}"}')`).join(",")};
    update public.perfiles set activo = true
     where id in (${Object.entries(C).filter(([k]) => k !== "inac").map(([, id]) => `'${id}'`).join(",")});
    update public.perfiles set rol = 'admin' where id in ('${C.adm}','${C.adm2}');
  `);
  await fijarHoy("2031-11-17");
  const CONVENIO = "select public.guardar_convenio_vacaciones($1::uuid, $2::boolean)";
  const INGRESO = "select public.guardar_ingreso_vacaciones($1::uuid, $2::date)";
  const RESUMEN = "select * from public.vacaciones_resumen($1::int, $2::uuid)";
  const PEDIR = "select public.pedir_vacaciones($1::uuid, $2::date, $3::date, null) as id";
  const saldo = async (perfil, uid = C.adm) => (await usuario(uid, RESUMEN, [2031, perfil])).rows[0];
  const cuenta = (s) => [s?.convenio, s?.domingos, s?.corresponden, s?.disponible].join("/");
  const eventos = async (perfil) =>
    (await q("select detalle, autor_nombre from public.vacaciones_eventos where perfil_id = $1 and tipo = 'convenio' order by id", [perfil])).rows;
  let r;

  // Los años justos pasan al tramo siguiente; un día menos, no.
  for (const [ingreso, trab, dias] of [
    ["2026-07-02", 39, 1], ["2026-07-01", 39, 14], ["2022-01-02", 39, 14], ["2022-01-01", 39, 21], ["2021-12-31", 39, 21],
    ["2017-01-02", 39, 21], ["2017-01-01", 39, 28], ["2016-12-31", 39, 28], ["2007-01-02", 39, 28], ["2007-01-01", 39, 35],
    ["2006-12-31", 39, 35], ["2027-01-01", 39, 0], ["2026-07-02", 40, 2], ["2026-07-02", 19, 0],
  ]) {
    r = await q("select private.vacaciones_dias_ley($1::date, 2026, $2::int) as n", [ingreso, trab]);
    ok(r.rows[0]?.n === dias, `años justos: ingreso ${ingreso} con ${trab} trabajados son ${dias} días (${r.rows[0]?.n})`);
  }

  // Estructura
  r = await q(`select has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') u,
                      p.prosecdef, p.proconfig, obj_description(p.oid, 'pg_proc') c, n.nspname || '.' || p.proname f
                 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where p.proname in ('guardar_convenio_vacaciones', 'vacaciones_resumen', 'vacaciones_saldo', 'vacaciones_dias_ley')`);
  ok(r.rows.length === 4, "convenio: las 4 funciones existen una sola vez");
  for (const x of r.rows) {
    ok(!x.a && x.u === x.f.startsWith("public.") && (x.proconfig ?? []).some((c) => /^search_path=("")?$/.test(c)) && !!x.c,
      `convenio: ${x.f} tiene permisos justos, search_path vacío y comentario`);
  }

  // Sin fecha de ingreso no se marca; nadie arranca marcado.
  r = await usuario(C.adm, CONVENIO, [C.falta, true]);
  ok(r.error === "sin_fecha_ingreso", "convenio: sin fecha de ingreso no se puede marcar " + r.error);
  for (const [k, f] of [["emp", "2028-03-01"], ["otro", "2020-01-01"], ["nuevo", "2031-07-15"]]) await usuario(C.adm, INGRESO, [C[k], f]);
  ok(cuenta(await saldo(C.emp)) === "false/0/14/14", "convenio: nadie arranca marcado y no cambia nada");
  ok(cuenta(await saldo(C.falta)) === "false/0//", "convenio: sin fecha de ingreso sigue sin número");

  // Quién puede
  for (const [nombre, uid, perfil, valor, codigo] of [
    ["un empleado sobre sí mismo", C.emp, C.emp, true, "no_autorizado"],
    ["un empleado sobre otro", C.emp, C.otro, true, "no_autorizado"],
    ["un admin sobre sí mismo", C.adm, C.adm, true, "no_resolves_lo_tuyo"],
    ["un admin sobre alguien inactivo", C.adm, C.inac, true, "persona_invalida"],
    ["un valor vacío", C.adm, C.emp, null, "convenio_invalido"],
  ]) {
    r = await usuario(uid, CONVENIO, [perfil, valor]);
    ok(r.error === codigo, `convenio: ${nombre} da ${codigo} (${r.error ?? "sin error"})`);
  }
  ok(/permission denied/.test((await como("anon", null, CONVENIO, [C.emp, true])).error ?? ""), "convenio: anon no puede");
  ok(/permission denied/.test((await usuario(C.adm, "update public.vacaciones_legajos set convenio = true")).error ?? ""), "convenio: la marca no se escribe directo");
  ok((await eventos(C.emp)).length === 0, "convenio: los rechazos no dejan rastro");

  // Suma los domingos en cada tramo
  await usuario(C.adm, CONVENIO, [C.emp, true]);
  ok(cuenta(await saldo(C.emp)) === "true/2/16/16", "convenio: 14 pasan a 16");
  ok(cuenta(await saldo(C.emp, C.emp)) === "true/2/16/16", "convenio: la persona ve lo mismo");
  await usuario(C.adm, CONVENIO, [C.otro, true]);
  ok(cuenta(await saldo(C.otro)) === "true/4/32/32", "convenio: 28 pasan a 32");
  for (const [f, esperado] of [["2027-01-01", "true/3/24/24"], ["2022-01-01", "true/4/32/32"], ["2012-01-01", "true/5/40/40"], ["2031-07-01", "true/2/16/16"]]) {
    await usuario(C.adm, INGRESO, [C.otro, f]);
    ok(cuenta(await saldo(C.otro)) === esperado, `convenio: con ingreso ${f} da ${esperado} y cambiar la fecha no borra la marca (${cuenta(await saldo(C.otro))})`);
  }
  await usuario(C.adm, CONVENIO, [C.nuevo, true]);
  await usuario(C.adm, "select public.guardar_dias_trabajados_vacaciones($1::uuid, 2031, 120)", [C.nuevo]);
  ok(cuenta(await saldo(C.nuevo)) === "true/0/6/6", "convenio: con menos de 7 días no se suma ningún domingo");
  await usuario(C.adm, "select public.guardar_dias_trabajados_vacaciones($1::uuid, 2031, 140)", [C.nuevo]);
  ok(cuenta(await saldo(C.nuevo)) === "true/1/8/8", "convenio: 7 días pasan a 8");

  // El saldo que controla los pedidos ya los incluye
  r = await usuario(C.emp, PEDIR, [null, "2032-01-05", "2032-01-21"]);
  ok(r.error === "saldo_insuficiente", "convenio: 17 días con 16 no entran " + r.error);
  r = await usuario(C.emp, PEDIR, [null, "2032-01-05", "2032-01-20"]);
  const pedido = r.rows[0]?.id;
  ok(!r.error, "convenio: 16 días sí entran " + (r.error ?? ""));
  r = await usuario(C.adm, "select public.resolver_vacaciones($1::bigint, 'aprobada', null)", [pedido]);
  ok(!r.error && cuenta(await saldo(C.emp)) === "true/2/16/0", "convenio: se aprueban y el saldo queda en 0");

  // Sacar la marca no toca lo aprobado y se ve en negativo; repetir no anota.
  await usuario(C.adm2, CONVENIO, [C.emp, false]);
  await usuario(C.adm2, CONVENIO, [C.emp, false]);
  ok(cuenta(await saldo(C.emp)) === "false/0/14/-2", "convenio: sin la marca vuelve a 14 y el saldo queda en -2");
  ok(JSON.stringify(await eventos(C.emp)) === JSON.stringify([
    { detalle: "no → sí", autor_nombre: "Conv adm" }, { detalle: "sí → no", autor_nombre: "Conv adm2" },
  ]), "convenio: cada cambio queda con su autor, y repetir no suma otro");
  r = await q("select prosrc from pg_proc where oid = 'public.guardar_convenio_vacaciones(uuid,boolean)'::regprocedure");
  const src = r.rows[0]?.prosrc ?? "";
  ok(src.indexOf("private.vacaciones_candado(p_perfil);") > 0 && src.indexOf("private.vacaciones_candado(p_perfil);") < src.indexOf("from public.vacaciones_legajos"),
    "convenio: toma el candado de la persona antes de leer");
  await sinSesion();
} catch (e) {
  ok(false, "convenio: la sección se cortó por un error inesperado: " + e.message);
} finally {
  await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");
  await db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$`);
}

// =====================================================================
// Vacaciones sin fecha de ingreso (20270102120000): se puede pedir y conceder;
// no hay saldo que controlar hasta que se cargue la fecha. Todo inventado.
// =====================================================================
await hasta("vacaciones_sin_ingreso");
await sinSesion();
try {
  const S = Object.fromEntries(
    ["adm", "adm2", "emp", "otro", "con", "inac"].map((k, i) => [k, `00000000-0000-0000-7ac2-0000000000${String(i + 1).padStart(2, "0")}`]),
  );
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ${Object.entries(S).map(([k, id]) => `('${id}','sining.${k}@portal.interno','{"nombre":"Sin ${k}"}')`).join(",")};
    update public.perfiles set activo = true where id in (${Object.entries(S).filter(([k]) => k !== "inac").map(([, id]) => `'${id}'`).join(",")});
    update public.perfiles set rol = 'admin' where id in ('${S.adm}','${S.adm2}');
  `);
  await fijarHoy("2031-11-17");
  const PEDIR = "select public.pedir_vacaciones($1::uuid, $2::date, $3::date, null) as id";
  const RESOLVER = "select public.resolver_vacaciones($1::bigint, $2::text, null)";
  const INGRESO = "select public.guardar_ingreso_vacaciones($1::uuid, $2::date)";
  const RESUMEN = "select * from public.vacaciones_resumen(2031, $1::uuid)";
  const cuenta = async (p) => {
    const s = (await usuario(S.adm, RESUMEN, [p])).rows[0];
    return [s?.corresponden ?? "nulo", s?.aprobados, s?.pendientes, s?.disponible ?? "nulo"].join("/");
  };
  const estado = async (id) => (await q("select estado from public.vacaciones_pedidos where id = $1", [id])).rows[0]?.estado;
  let r;

  r = await usuario(S.emp, PEDIR, [null, "2031-12-01", "2031-12-10"]);
  const A = r.rows[0]?.id;
  ok(!r.error && (await estado(A)) === "pendiente", "sin ingreso: pide y queda pendiente " + (r.error ?? ""));
  ok((await cuenta(S.emp)) === "nulo/0/10/nulo", "sin ingreso: figura en trámite y el saldo sigue sin número, nunca 0");
  r = await usuario(S.emp, PEDIR, [null, "2031-12-10", "2031-12-12"]);
  ok(r.error === "fechas_superpuestas", "sin ingreso: dos pedidos no se pisan " + r.error);
  r = await usuario(S.emp, PEDIR, [null, "2031-11-16", "2031-11-20"]);
  ok(r.error === "fechas_invalidas", "sin ingreso: las fechas se controlan igual " + r.error);
  r = await usuario(S.otro, PEDIR, [S.emp, "2032-01-05", "2032-01-06"]);
  ok(r.error === "no_autorizado", "sin ingreso: un empleado no carga por otro " + r.error);
  r = await usuario(S.adm, PEDIR, [S.inac, "2032-01-05", "2032-01-06"]);
  ok(r.error === "persona_invalida", "sin ingreso: a alguien inactivo no se le carga " + r.error);
  r = await usuario(S.emp, RESOLVER, [A, "aprobada"]);
  ok(r.error === "no_autorizado" && (await estado(A)) === "pendiente", "sin ingreso: el empleado no se aprueba lo suyo " + r.error);
  r = await usuario(S.adm, RESOLVER, [A, "aprobada"]);
  ok(!r.error && (await estado(A)) === "aprobada" && (await cuenta(S.emp)) === "nulo/10/0/nulo", "sin ingreso: un admin aprueba " + (r.error ?? ""));
  r = await usuario(S.emp, PEDIR, [null, "2031-12-20", "2031-12-21"]);
  r = await usuario(S.adm, RESOLVER, [r.rows[0]?.id, "rechazada"]);
  ok(!r.error, "sin ingreso: un admin también puede rechazar " + (r.error ?? ""));
  r = await usuario(S.adm, PEDIR, [S.emp, "2031-10-06", "2031-10-12"]);
  ok(!r.error && (await estado(r.rows[0]?.id)) === "aprobada" && (await cuenta(S.emp)) === "nulo/17/0/nulo", "sin ingreso: un admin carga lo acordado y queda aprobado " + (r.error ?? ""));
  r = await usuario(S.emp, "select desde::text d from public.vacaciones_dias('2031-10-01', '2031-12-31')");
  ok(r.rows.length === 2, "sin ingreso: lo concedido se ve en Presencia");

  // Un admin sin fecha: su pedido lo resuelve otro.
  r = await usuario(S.adm2, PEDIR, [null, "2031-12-01", "2031-12-03"]);
  const DE_ADMIN = r.rows[0]?.id;
  r = await usuario(S.adm2, RESOLVER, [DE_ADMIN, "aprobada"]);
  ok(r.error === "no_resolves_lo_tuyo", "sin ingreso: un admin no se aprueba lo suyo " + r.error);

  // Al cargar la fecha, lo aprobado se descuenta solo y lo pendiente vuelve a controlar el saldo.
  r = await usuario(S.emp, PEDIR, [null, "2032-01-05", "2032-01-06"]);
  const B = r.rows[0]?.id;
  await usuario(S.adm, INGRESO, [S.emp, "2028-03-01"]);
  ok((await cuenta(S.emp)) === "14/17/2/-3", "al cargar el ingreso se descuenta lo concedido y queda pasado por 3 " + (await cuenta(S.emp)));
  r = await usuario(S.adm, RESOLVER, [B, "aprobada"]);
  ok(r.error === "saldo_insuficiente" && (await estado(B)) === "pendiente", "con el ingreso ya cargado, aprobar controla el saldo " + r.error);
  r = await usuario(S.adm, RESOLVER, [B, "rechazada"]);
  ok(!r.error, "y rechazarlo se puede");

  // Con fecha de ingreso nada cambia; el convenio la sigue pidiendo.
  await usuario(S.adm, INGRESO, [S.con, "2028-03-01"]);
  r = await usuario(S.con, PEDIR, [null, "2031-12-01", "2031-12-15"]);
  ok(r.error === "saldo_insuficiente", "con ingreso, 15 días con 14 no entran " + r.error);
  r = await usuario(S.con, PEDIR, [null, "2031-12-01", "2031-12-14"]);
  ok(!r.error, "con ingreso, 14 días con 14 entran " + (r.error ?? ""));
  r = await usuario(S.adm, "select public.guardar_convenio_vacaciones($1::uuid, true)", [S.otro]);
  ok(r.error === "sin_fecha_ingreso", "el convenio sigue pidiendo la fecha de ingreso " + r.error);

  r = await q(`select has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') u, p.prosecdef, p.proconfig, obj_description(p.oid, 'pg_proc') c
                 from pg_proc p where p.oid = 'private.vacaciones_controlar_saldo(uuid,integer,integer,boolean)'::regprocedure`);
  const x = r.rows[0];
  ok(!x?.a && !x?.u && x?.prosecdef && (x?.proconfig ?? []).some((c) => /^search_path=("")?$/.test(c)) && /sin fecha de ingreso/i.test(x?.c ?? ""),
    "sin ingreso: el control del saldo sigue privado, con search_path vacío, y su comentario dice la regla");
  await sinSesion();
} catch (e) {
  ok(false, "sin ingreso: la sección se cortó por un error inesperado: " + e.message);
} finally {
  await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");
  await db.exec(`create or replace function private.hoy_ar() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$`);
}

console.log(fallas === 0 ? `\n${pruebas} pruebas OK, 0 fallas` : `\n${pruebas - fallas} OK, ${fallas} FALLAS`);
process.exit(fallas ? 1 : 0);
