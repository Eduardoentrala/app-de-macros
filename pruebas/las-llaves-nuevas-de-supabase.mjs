// Supabase retira `anon` y `service_role` a principios de 2027. Las funciones
// leen las nuevas; la vieja solo queda de respaldo. Se ejecuta el código real.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

let bien = 0, mal = 0;
const ok = (c, q) => { c ? bien++ : mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q); };

for (const f of ['asistente', 'avisar', 'borrar-cuenta']) {
  const T = readFileSync(new URL(`../supabase/functions/${f}/index.ts`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const i = T.indexOf('function llaveDe(');
  const js = stripTypeScriptTypes(T.slice(i, T.indexOf('\n}\n', i) + 3));
  const con = (env) => new Function('Deno', js + "return llaveDe('N', 'V');")({ env: { get: (k) => env[k] } });
  ok(con({ N: '{"otra":"x","default":"nueva"}', V: 'vieja' }) === 'nueva', f + ': gana la nueva');
  ok(con({ V: 'vieja' }) === 'vieja' && con({ N: '{}', V: 'vieja' }) === 'vieja', f + ': sin ella, la de siempre');
  const resto = T.split('\n').filter((l) => !/^\s*(\/\/|const LLAVE_)/.test(l)).join('\n');
  ok(!/SUPABASE_(SERVICE_ROLE|ANON)_KEY/.test(resto), f + ': nadie lee la vieja por su cuenta');
}
console.log(`\n${bien} pasan, ${mal} fallan`);
process.exit(mal ? 1 : 0);
