// A quién se le pausa la IA, a quién no, y quién la puede volver a encender.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const AQUI = dirname(fileURLToPath(import.meta.url)), MIG = join(AQUI, '..', 'migrations');
const db = await PGlite.create();
await db.exec(readFileSync(join(AQUI, 'bootstrap.sql'), 'utf8'));
for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(MIG, f), 'utf8'));
let ok = 0, bad = 0;
const check = (n, c, x = '') => { if (c) { ok++; console.log('  PASA  ' + n); } else { bad++; console.log('  FALLA ' + n + (x !== '' ? ' — ' + x : '')); } };
const as = async (uid, sql) => {
  await db.exec(`select set_config('request.jwt.claim.sub','${uid}',false); set role authenticated`);
  try { return await db.query(sql); } catch (e) { return { error: e.message, rows: [] }; } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false)`); }
};
const id = (n) => String(n).repeat(8) + '-1111-1111-1111-111111111111';
const [JEFE, ANA, BETO, CARO, DANI, EVA] = [1, 2, 3, 4, 5, 6].map(id);
for (const u of [JEFE, ANA, BETO, CARO, DANI, EVA])
  await db.exec(`insert into auth.users(id,email,created_at) values ('${u}','${u}@x.com', now() - interval '90 days')`);
await db.exec(`update public.profiles set role='super_admin' where id='${JEFE}'; update public.profiles set nivel_ia='plus' where id='${ANA}'`);
const ia = async (u) => (await db.query(`select ia_habilitada i, nivel_ia n from public.profiles where id='${u}'`)).rows[0];
const revisa = async (mas = 0) => (await db.query(`select public.ia_pausar_inactivos(now() + interval '${mas} days') n`)).rows[0].n;
const fila = async (u) => (await db.query(`select * from public.ia_pausas where user_id='${u}'`)).rows[0] || {};

console.log('— A quién —');
await as(BETO, 'select * from public.mi_visita()');
await db.exec(`insert into auth.sessions(user_id,updated_at) values ('${CARO}', now() - interval '20 days')`);
await db.exec(`update auth.users set last_sign_in_at = now() - interval '20 days' where id='${EVA}'`);
await as(JEFE, `select public.admin_ia_nunca('${DANI}', true)`);
check('solo a quien lleva tres semanas', await revisa() === 1);
check('se le apaga la IA y conserva su nivel', (await ia(ANA)).i === false && (await ia(ANA)).n === 'plus');
check('a quien abrió la app, no', (await ia(BETO)).i === true);
check('ni a quien usó una versión vieja hace 20 días', (await ia(CARO)).i === true);
check('ni a quien inició sesión hace 20 días', (await ia(EVA)).i === true);
check('ni al marcado como nunca', (await ia(DANI)).i === true);
check('ni al super admin', (await ia(JEFE)).i === true);
check('repetir no pausa dos veces', await revisa() === 0);

console.log('\n— Volver —');
let r = await as(ANA, 'select * from public.mi_visita()');
check('al abrir se entera de que está en pausa', r.rows[0]?.pausada === true && r.rows[0]?.pidio === false, r.error);
check('y abrir NO la enciende', (await ia(ANA)).i === false);
check('no puede encendérsela', !!(await as(ANA, `update public.profiles set ia_habilitada=true where id='${ANA}'`)).error);
check('ni por el nivel', !!(await as(ANA, `update public.profiles set nivel_ia='normal' where id='${ANA}'`)).error);
check('ni tocando la tabla', !!(await as(ANA, `update public.ia_pausas set pausada_en=null`)).error);
check('ni marcándose como nunca', !!(await as(ANA, `select public.admin_ia_nunca('${ANA}', true)`)).error);
await as(ANA, 'select public.ia_pedir_volver()');
check('pedirlo queda apuntado', !!(await fila(ANA)).pidio_en);
await as(BETO, 'select public.ia_pedir_volver()');
check('quien no está en pausa no pide nada', !(await fila(BETO)).pidio_en);
r = await as(JEFE, 'select * from public.admin_ia_pausas()');
check('el panel lo ve', r.rows.some((x) => x.user_id === ANA && x.pidio_en));
await as(JEFE, `select public.admin_ia('${ANA}', true)`);
check('reactivar la enciende con su nivel', (await ia(ANA)).i === true && (await ia(ANA)).n === 'plus');
check('y borra la pausa', !(await fila(ANA)).pausada_en && !(await fila(ANA)).pidio_en);
check('esa noche no se vuelve a pausar', await revisa() === 0);
check('a los 20 días tampoco', (await revisa(20), (await ia(ANA)).i) === true);
await revisa(22);
check('a los 22 sin entrar, otra vez', (await ia(ANA)).i === false);
await as(JEFE, `select public.admin_nivel_ia('${ANA}', 'normal')`);
check('cambiarle el nivel también la reactiva', (await ia(ANA)).i === true && !(await fila(ANA)).pausada_en);
await revisa(22); await as(JEFE, `select public.admin_nivel_ia('${ANA}', 'apagada')`);
check('apagada a mano deja de estar en pausa', (await ia(ANA)).i === false && !(await fila(ANA)).pausada_en);
await revisa(60);
check('y a quien ya la tenía apagada no se le pausa', !(await fila(ANA)).pausada_en);

// Reactivar a quien todavia no ha vuelto: el reloj cuenta desde hoy.
await db.exec(`update public.ia_pausas set visto_en = now() - interval '40 days' where user_id='${EVA}';
               update auth.users set last_sign_in_at = null where id='${EVA}'`);
await as(JEFE, `select public.admin_ia('${EVA}', true)`); await revisa();
check('reactivar a quien no ha vuelto le da otras tres semanas', (await ia(EVA)).i === true);

console.log('\n— El nivel es dinero —');
await as(JEFE, `select public.admin_ia('${BETO}', true)`);
check('nadie se sube solo a Plus', !!(await as(BETO, `update public.profiles set nivel_ia='plus' where id='${BETO}'`)).error);
check('pero sí edita lo suyo', !(await as(BETO, `update public.profiles set weight_kg=70 where id='${BETO}'`)).error);
check('nadie lanza la revisión desde la app', !!(await as(BETO, 'select public.ia_pausar_inactivos()')).error);
check('ni ve la lista del panel', !!(await as(BETO, 'select * from public.admin_ia_pausas()')).error);
check('ni las pausas de otros', (await as(BETO, 'select * from public.ia_pausas')).rows.every((x) => x.user_id === BETO));

console.log(`\n${ok} pasan · ${bad} fallan`);
process.exit(bad ? 1 : 0);
