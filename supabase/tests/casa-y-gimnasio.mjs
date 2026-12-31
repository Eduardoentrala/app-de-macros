// Cada día de la rutina dice de qué lugar es y en qué unidad se escribe.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const AQUI = dirname(fileURLToPath(import.meta.url)), MIG = join(AQUI, '..', 'migrations');
const db = await PGlite.create();
await db.exec(readFileSync(join(AQUI, 'bootstrap.sql'), 'utf8'));
const migs = readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort();
const pon = async (f) => db.exec(readFileSync(join(MIG, f), 'utf8'));
let ok = 0, bad = 0;
const check = (n, c, x = '') => { if (c) { ok++; console.log('  PASA  ' + n); } else { bad++; console.log('  FALLA ' + n + (x !== '' ? ' — ' + x : '')); } };
const as = async (uid, sql) => {
  await db.exec(`select set_config('request.jwt.claim.sub','${uid}',false); set role authenticated`);
  try { return await db.query(sql); } catch (e) { return { error: e.message, rows: [] }; } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false)`); }
};
for (const f of migs.filter((f) => f < '0093')) await pon(f);
const [ANA, BETO] = [1, 2].map((n) => String(n).repeat(8) + '-1111-1111-1111-111111111111');
for (const u of [ANA, BETO]) await db.exec(`insert into auth.users(id,email) values ('${u}','${u}@x.com')`);
const D = 'aaaaaaaa-0000-4000-8000-000000000001', G = 'aaaaaaaa-0000-4000-8000-000000000002';
await as(ANA, `insert into public.routine_days(id,user_id,name,sort_order) values ('${D}','${ANA}','Empuje',0)`);
for (const f of migs.filter((f) => f >= '0093')) await pon(f);
await pon(migs.find((f) => f.startsWith('0093')));
let r = (await as(ANA, `select name, lugar, unidad from public.routine_days`)).rows;
check('lo que ya había sigue igual, en kilos y sin lugar', r.length === 1 && r[0].name === 'Empuje' && r[0].lugar === null && r[0].unidad === 'kg', JSON.stringify(r));
r = await as(ANA, `insert into public.routine_days(id,user_id,name,sort_order,lugar,unidad) values ('${G}','${ANA}','Empuje',1,'gimnasio','lb')`);
check('se crea uno del gimnasio en libras, con el mismo nombre', !r.error, r.error);
check('la app de antes, que no manda lugar, no se lo quita', !(await as(ANA, `update public.routine_days set name='Pecho' where id='${G}'`)).error
  && (await as(ANA, `select lugar, unidad from public.routine_days where id='${G}'`)).rows[0].lugar === 'gimnasio');
check('un lugar inventado no entra', !!(await as(ANA, `update public.routine_days set lugar='playa' where id='${G}'`)).error);
check('ni una unidad inventada', !!(await as(ANA, `update public.routine_days set unidad='onzas' where id='${G}'`)).error);
check('nadie más lo ve', (await as(BETO, `select 1 from public.routine_days`)).rows.length === 0);
await db.exec(`insert into public.workout_sessions(user_id,session_date,routine_day_id,day_name,exercises,total_volume) values ('${ANA}','2027-01-04','${D}','Empuje','[]',100)`);
await as(ANA, `delete from public.routine_days where id='${D}'`);
check('borrar un día no borra lo que se entrenó', (await as(ANA, `select 1 from public.workout_sessions`)).rows.length === 1);
console.log(`\npasan ${ok}, fallan ${bad}`);
process.exit(bad ? 1 : 0);
