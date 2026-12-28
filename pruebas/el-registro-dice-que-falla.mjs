// En iPhone sin señal salía «Load failed»; y con la altura en metros, un botón apagado sin explicación.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const t = new Function(fn('traducirError') + ' return traducirError;')();
for (const m of ['Load failed', 'Failed to fetch', 'The network connection was lost.', 'The Internet connection appears to be offline.', 'NetworkError when attempting to fetch resource.'])
  ok(/^Sin conexión/.test(t(m)), m, t(m));
ok(t('No pude armar tu plan.') === 'No pude armar tu plan.', 'lo que ya viene en español pasa igual');
for (const m of ['new row for relation "x" violates check constraint "x_check"', 'new row violates row-level security policy for table "x"', 'JWT expired',
  'invalid input syntax for type numeric', "Could not find the table in the schema cache", "Cannot read properties of null (reading 'x')", 'numeric field overflow'])
  ok(t(m) !== m && /^(Hay un dato|Tu |Algo falló)/.test(t(m)), 'en español: ' + m.slice(0, 45), t(m));
const d = (edad, alt, peso) => new Function('c', 'var document = { getElementById: function(id){ return c[id]; } };' + fn('datoFueraDeRango') + ' return datoFueraDeRango();')({
  regEdad: { value: edad, min: '14', max: '99' }, regAltura: { value: alt, min: '120', max: '230' }, regPeso: { value: peso, min: '30', max: '300' } });
ok(d('31', '165', '62') === '', 'todo bien: nada que decir');
ok(/altura: va en centímetros, de 120 a 230/.test(d('31', '1.65', '62')), 'la altura en metros se explica', d('31', '1.65', '62'));
ok(d('31', '', '62') === '', 'un campo a medio escribir no regaña');
process.exit(mal ? 1 : 0);
