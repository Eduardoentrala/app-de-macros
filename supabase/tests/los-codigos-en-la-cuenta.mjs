// Qué producto es cada código: el tuyo, el de tu grupo, y nada de quién fue.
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
const [ANA, BETO, OTRO] = [1, 2, 3].map((n) => String(n).repeat(8) + '-1111-1111-1111-111111111111');
for (const u of [ANA, BETO, OTRO]) await db.exec(`insert into auth.users(id,email) values ('${u}','${u}@x.com')`);
const org = (await db.query(`insert into public.organizations(nombre, slug) values ('Otra','otra') returning id`)).rows[0].id;
await db.exec(`update public.profiles set org_id='${org}' where id='${OTRO}'`);
const C = '7501000000001', pon = (u, n, p = 5, a = 0, c = C, un = 'Gramos') => as(u, `select public.codigo_guardar('${c}','${n}','${un}',${p},10,2,${a})`);
const busca = async (u, c = C) => (await as(u, `select * from public.codigo_buscar('${c}')`)).rows[0];

check('se guarda', !(await pon(ANA, 'Yogur de prueba')).error);
let r = await busca(ANA);
check('y vuelve como suyo', r?.nombre === 'Yogur de prueba' && r.mio === true && Number(r.protein_g) === 5);
r = await busca(BETO);
check('otro de su grupo lo encuentra, y sabe que no es suyo', r?.nombre === 'Yogur de prueba' && r.mio === false);
check('sin decir quién fue', !JSON.stringify(r).includes(ANA));
check('ni por la tabla', (await as(BETO, 'select * from public.codigos_barras')).rows.length === 0);
check('el de otra organización no', !(await busca(OTRO)));
await pon(BETO, 'Corregido', 9);
check('el suyo manda sobre el del grupo', (await busca(ANA)).nombre === 'Yogur de prueba' && (await busca(BETO)).nombre === 'Corregido');
await pon(ANA, 'Yogur nuevo', 6);
check('guardar otra vez lo cambia, no lo repite', (await busca(ANA)).nombre === 'Yogur nuevo' && (await as(ANA, 'select * from public.codigos_barras')).rows.length === 1);
await pon(ANA, 'Cerveza de prueba', 1, 14, '7501000000002');
check('lo que lleva alcohol no se pasa a otros', !(await busca(BETO, '7501000000002')) && Number((await busca(ANA, '7501000000002')).alcohol_g) === 14);
check('un código que no es código, no', !!(await pon(ANA, 'x', 1, 0, 'abc')).error);
check('ni una unidad inventada', !!(await pon(ANA, 'x', 1, 0, '7501000000003', 'Kilos')).error);
check('ni macros imposibles', !!(await pon(ANA, 'x', -1)).error);
check('nadie escribe la tabla a mano', !!(await as(BETO, `insert into public.codigos_barras(user_id,codigo,nombre,unidad) values ('${ANA}','7501000000009','x','Gramos')`)).error);
check('ni se cambia de organización', !!(await as(OTRO, `update public.profiles set org_id=(select org_id from public.profiles where id='${ANA}') where id='${OTRO}'`)).error);
check('sigue en la suya', (await db.query(`select org_id from public.profiles where id='${OTRO}'`)).rows[0].org_id === org);
console.log(`\n${ok} pasan · ${bad} fallan`);
process.exit(bad ? 1 : 0);
