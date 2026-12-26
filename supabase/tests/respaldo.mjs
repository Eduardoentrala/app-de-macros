// La copia de seguridad, probada como hay que probarla: RESTAURÁNDOLA.
//
// Una base llena, un servidor que contesta como Supabase, el respaldo de
// verdad contra él, y lo que salga se mete en otra base recién instalada.
// Tienen que quedar iguales, fila por fila. Datos inventados.
import { PGlite } from '@electric-sql/pglite';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIG = join(AQUI, '..', 'migrations');
const HER = join(AQUI, '..', '..', 'herramientas', 'respaldo');
let ok = 0, bad = 0;
const check = (n, c, extra = '') => {
  if (c) { ok++; console.log('  PASA  ' + n); } else { bad++; console.log('  FALLA ' + n + (extra ? ' — ' + extra : '')); }
};
const nueva = async () => {
  const db = await PGlite.create();
  await db.exec(readFileSync(join(AQUI, 'bootstrap.sql'), 'utf8'));
  for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort())
    await db.exec(readFileSync(join(MIG, f), 'utf8'));
  return db;
};
const [A, B] = await Promise.all([nueva(), nueva()]);

const U = '11111111-1111-1111-1111-111111111111';
await A.exec(`insert into auth.users(id,email) values ('${U}','ana@x.com');
  update public.profiles set goal='bajar', full_name='Ana $d$ O''Ñu "x"' where id='${U}';
  insert into public.diary_entries(user_id,entry_date,meal,food_name,unit,quantity,protein_g,carbs_g,fat_g)
    select '${U}', current_date - (g % 300), 'Comida', 'Plato '||g, 'Gramos', 100, 10.5, 20, 5 from generate_series(1,2300) g;
  insert into public.weight_logs(user_id,log_date,weight_kg) values ('${U}', current_date, 70.25);
  insert into public.saved_foods(user_id,name,unit,base_qty,protein_g,carbs_g,fat_g) values ('${U}','Avena','Gramos',100,10,60,7),('${U}','Error','Gramos',100,1,1,1);
  delete from public.saved_foods where name='Error';
  insert into public.avisos_coach(user_id,motivo,texto) select '${U}', 'racha', 'Aviso '||g from generate_series(1,7) g;`);

const TAB = (await A.query(`select c.relname t, c.relkind::text k,
  (select json_agg(a.attname) from pg_index i join pg_attribute a on a.attrelid=c.oid and a.attnum=any(i.indkey)
    where i.indrelid=c.oid and i.indisprimary) pk
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','v')`)).rows;
const FOTOS = { [`${U}/2026-W50/frente 1.webp`]: Buffer.from('foto uno'), [`${U}/2026-W51/lado.webp`]: Buffer.from('foto dos!') };
let trampa = '';      // qué se rompe en cada prueba
let bajadas = 0;
const srv = createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'), da = (o, h = {}) => { s.writeHead(200, h); s.end(Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
  let cuerpo = ''; for await (const c of q) cuerpo += c;
  if (q.headers.apikey !== 'sb_secret_de_mentira') { s.writeHead(401); return s.end(); }
  if (u.pathname === '/auth/v1/admin/users') return da({ users: (await A.query('select id,email from auth.users')).rows });
  // A la vista también le pone clave, como hace el de verdad.
  if (u.pathname === '/rest/v1/') return da({ definitions: Object.fromEntries(TAB.map((t) => [t.t,
    { properties: Object.fromEntries((t.pk || ['id']).map((c) => [c, { description: 'Note: <pk/>' }])) }])) });
  if (u.pathname.startsWith('/rest/v1/')) {
    const t = u.pathname.split('/').pop(), g = (k) => u.searchParams.get(k);
        const n = (await A.query(`select count(*)::int n from public.${t}`)).rows[0].n;
    // El texto lo arma Postgres, como PostgREST: así las fechas no pasan por JS.
    const f = (await A.query(`select coalesce(json_agg(x), '[]')::text j from (select * from public.${t}
      order by ${g('order').replace(/\.asc/g, '')} limit ${Math.min(1000, +g('limit'))} offset ${+g('offset')}) x`)).rows[0].j;
    const lote = trampa === 'faltan' && t === 'diary_entries' && +g('offset') >= 1000 ? '[]' : f;
    return da(Buffer.from(lote), { 'content-range': `0-0/${n}` });
  }
  if (u.pathname === '/storage/v1/bucket') return da([{ id: 'progress-photos' }]);
  if (u.pathname === '/storage/v1/object/list/progress-photos') {
    const p = JSON.parse(cuerpo).prefix, pre = p ? p + '/' : '', hay = new Map();
    for (const [r, b] of Object.entries(FOTOS)) if (r.startsWith(pre)) {
      const [x, ...resto] = r.slice(pre.length).split('/');
      hay.set(x, resto.length ? { name: x, id: null } : { name: x, id: 'i', metadata: { size: b.length } });
    }
    return da([...hay.values()]);
  }
  const f = FOTOS[decodeURIComponent(u.pathname.replace('/storage/v1/object/progress-photos/', ''))];
  if (f) { bajadas++; return da(trampa === 'foto corta' ? f.subarray(1) : f); }
  s.writeHead(404); s.end();
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const correr = (guion, args, clave = 'sb_secret_de_mentira') => new Promise((r) => {
  const p = spawn(process.execPath, [join(HER, guion), ...args],
    { env: { ...process.env, MACROS_URL: 'http://127.0.0.1:' + srv.address().port, MACROS_CLAVE: clave } });
  let t = ''; p.stdout.on('data', (d) => (t += d)); p.stderr.on('data', (d) => (t += d));
  p.on('close', (c) => r({ c, t }));
});
const DIR = mkdtempSync(join(tmpdir(), 'respaldo-'));
const copias = (d) => (existsSync(d) ? readdirSync(d).filter((x) => x !== 'fotos') : []);
try {
  console.log('— Se copia —');
  const d1 = join(DIR, 'a');
  const r1 = await correr('respaldo.mjs', [d1]);
  check('la copia sale', r1.c === 0, r1.t);
  check('y queda una, sin restos', copias(d1).length === 1 && !/a-medias/.test(copias(d1)[0]), copias(d1).join());
  const copia = join(d1, copias(d1)[0]);
  const man = JSON.parse(readFileSync(join(copia, 'manifiesto.json'), 'utf8'));
  const reales = TAB.filter((t) => t.k === 'r').map((t) => t.t);
  check('están todas las tablas que crean las migraciones', reales.every((t) => t in man.tablas),
    reales.filter((t) => !(t in man.tablas)).join());
  check('y ninguna vista', TAB.every((t) => t.k === 'r' || !(t.t in man.tablas)),
    TAB.filter((t) => t.k !== 'r').map((t) => t.t).join());
  check('pasa de las mil filas en que corta el servidor', man.tablas.diary_entries === 2300);
  check('lleva también lo borrado, que el exportador de la app no lleva', man.tablas.saved_foods === 2);
  check('las fotos son idénticas', Object.entries(FOTOS).every(([r, b]) =>
    readFileSync(join(d1, 'fotos', 'progress-photos', ...r.split('/'))).equals(b)));

  console.log('\n— Y SE RESTAURA —');
  const sql = join(DIR, 'r.sql');
  const r2 = await correr('restaurar.mjs', [copia, sql]);
  check('sale el SQL', r2.c === 0, r2.t);
  let err = null; try { await B.exec(readFileSync(sql, 'utf8')); } catch (e) { err = e.message; }
  check('y aplica en una base recién instalada', err === null, err || '');
  // Se compara como jsonb, y lo decide Postgres: dentro de `auditoria` hay
  // números guardados como 10.50 que vuelven como 10.5. Mismo valor, otro
  // texto. Cualquier diferencia de verdad la sigue viendo.
  const todo = (t) => `select coalesce(jsonb_agg(to_jsonb(x) order by ${TAB.find((y) => y.t === t).pk.join()}), '[]') j from public.${t} x`;
  const distintas = [];
  for (const t of reales) {
    const a = (await A.query(`select (${todo(t)})::text j`)).rows[0].j;
    if (!(await B.query(`select (${todo(t)}) = $1::text::jsonb v`, [a])).rows[0].v) distintas.push(t);
  }
  check(`las ${reales.length} tablas quedan iguales, fila por fila`, !distintas.length, distintas.join());
  let otra = null; try { await B.exec(readFileSync(sql, 'utf8')); } catch (e) { otra = e.message; }
  await B.exec('rollback');
  check('donde ya hay datos se niega', /ya hay datos/.test(otra || ''), otra || 'pasó por encima');
  // En una tabla que la instalación deja vacía: en el catálogo el contador ya
  // viene puesto y esto pasaría sin haber hecho nada.
  const id = (await B.query(`select nextval(pg_get_serial_sequence('public.avisos_coach','id'))
    = (select max(id) + 1 from public.avisos_coach) v`)).rows[0].v;
  check('y los contadores siguen después del último', id === true, String(id));

  console.log('\n— La siguiente semana —');
  const antes = bajadas; await new Promise((r) => setTimeout(r, 1100));
  const r3 = await correr('respaldo.mjs', [d1]);
  check('se suma otra copia sin tocar la anterior', r3.c === 0 && copias(d1).length === 2, r3.t);
  check('y no vuelve a bajar las fotos que ya tiene', bajadas === antes);

  console.log('\n— Si algo no cuadra, NO hay copia —');
  for (const [que, tr, clave] of [['faltan filas', 'faltan'], ['una foto llega cortada', 'foto corta'], ['la clave no vale', '', 'otra']]) {
    trampa = tr; const d = join(DIR, 'x' + que.length);
    const r = await correr('respaldo.mjs', [d], clave);
    check(que + ': falla y no deja nada', r.c === 1 && copias(d).length === 0, r.t);
  }
  const gz = join(copia, 'datos.json.gz'), b = readFileSync(gz); b[b.length >> 1] ^= 1; writeFileSync(gz, b);
  check('y una copia estropeada no se restaura', (await correr('restaurar.mjs', [copia, sql])).c === 1);
} finally { rmSync(DIR, { recursive: true, force: true }); srv.close(); }
console.log(`\n${ok} pasan · ${bad} fallan`);
process.exit(bad ? 1 : 0);
