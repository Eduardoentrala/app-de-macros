// La lista del súper «de hoy al domingo»: al pasar un día pide menos, y se
// desmarcaba todo lo que ya estaba en el carrito.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q); };
const i = APP.indexOf('  function superHecha(');
const hecha = new Function(APP.slice(i, APP.indexOf('\n  }\n', i) + 4) + 'return superHecha;')();
const marca = { s: { g: 600 }, m: 2 };
ok(hecha(marca, { sumas: { g: 600 }, mudas: 2 }), 'lo mismo sigue marcado');
ok(hecha(marca, { sumas: { g: 400 }, mudas: 1 }), 'al día siguiente, que pide menos, también');
ok(!hecha(marca, { sumas: { g: 900 }, mudas: 2 }), 'si el plan ahora pide más, se desmarca');
ok(!hecha(marca, { sumas: { g: 600, taza: 1 }, mudas: 2 }), 'y si lo pide además en otra medida');
ok(!hecha(marca, { sumas: { g: 600 }, mudas: 3 }), 'y si sale en más comidas sin cantidad');
ok(!hecha(undefined, { sumas: {}, mudas: 0 }) && !hecha(1, { sumas: {}, mudas: 0 }), 'sin marca, o con una de las de antes, no está');
ok(/m\[k\] = \{ s: r\.sumas, m: r\.mudas \}/.test(APP) && /superHecha\(marcas\[k\], r\)/.test(APP), 'y la pantalla usa esta cuenta');
process.exit(mal ? 1 : 0);
