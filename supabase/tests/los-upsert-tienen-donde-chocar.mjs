// Que cada `on_conflict` de la app tenga en la base una clave que lo sostenga.
//
// `on_conflict=user_id,fecha` sobre un índice único PARCIAL (con `where`) no
// vale: Postgres contesta 42P10 y no guarda NADA. Le pasaba a los eventos
// desde el primer día, y el fallo se callaba.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIG = join(AQUI, '..', 'migrations');
const leer = (...x) => readFileSync(join(AQUI, '..', ...x), 'utf8');
const APP = leer('..', 'docs', 'app.js');

const db = await PGlite.create();
await db.exec(readFileSync(join(AQUI, 'bootstrap.sql'), 'utf8'));
for (const f of readdirSync(MIG).filter(f => f.endsWith('.sql')).sort())
  await db.exec(readFileSync(join(MIG, f), 'utf8'));

let ok = 0, bad = 0;
const check = (q, si, extra = '') => {
  if (si) { ok++; console.log('  PASA  ' + q); }
  else { bad++; console.log('  FALLA ' + q + (extra ? '\n        ' + extra : '')); }
};
const choca = async (tabla, cols) => {
  try {
    await db.query(`explain insert into public.${tabla} (${cols}) select ${cols} from public.${tabla} on conflict (${cols}) do nothing`);
    return '';
  } catch (e) { return e.message; }
};

const pares = [...new Map([...APP.matchAll(/\/rest\/v1\/(\w+)\?on_conflict=([\w,]+)/g)]
  .map(m => [m[1] + m[2], m])).values()];
check('se encuentran los upsert de la app', pares.length >= 3, 'solo ' + pares.length);
for (const [, tabla, cols] of pares) {
  const e = await choca(tabla, cols);
  check(`${tabla} (${cols})`, !e, e);
}

// La prueba sabe ver el fallo: los eventos siguen con su índice parcial, y
// por eso se buscan antes de guardar en vez de confiar en el choque.
check('un índice parcial no sostiene un upsert', /no unique or exclusion/.test(await choca('eventos', 'user_id,fecha')));
check('los eventos se buscan antes', /buscar: '\/rest\/v1\/eventos\?select=id/.test(APP) && !/eventos\?on_conflict/.test(APP));

console.log(`\n${ok} pasan · ${bad} fallan`);
process.exit(bad ? 1 : 0);
