// En México «2,047» son dos mil: con coma decimal, «0,5 kg» y «2,133 cal» en la
// misma app usan el mismo signo para dos cosas. Los decimales van con punto.
import { readFileSync } from 'node:fs';
const lee = (f) => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + x)); };
const app = lee('app.js').replace(/^\s*\/\/.*$/gm, '');
const html = lee('index.html').replace(/<!--[\s\S]*?-->/g, '');
ok(!/replace\((?:'\.'|\/\\\.\/g?), ?','\)/.test(app), 'ningún número se pinta con coma decimal');
const r = /[0-9],[0-9]{1,2} ?(?:kg|g|cm|L)\b/;
ok(!r.test(app), 'ni hay textos con ella en app.js', (app.match(r) || [])[0]);
ok(!r.test(html), 'ni en index.html', (html.match(r) || [])[0]);
process.exit(mal ? 1 : 0);
