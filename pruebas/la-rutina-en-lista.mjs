// La rutina en lista: un ejercicio abierto a la vez y lo demás en un renglón.
// Se ejecutan las funciones de verdad sobre tarjetas de mentira.
import { readFileSync } from 'node:fs';
const leer = (r) => readFileSync(new URL('../docs/' + r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = leer('app.js'), HTML = leer('index.html');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c || x === undefined ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n);
  const l = APP.slice(i, APP.indexOf('\n', i)); return l.trim().endsWith('}') ? l : APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };

console.log('\nEl renglón cerrado');
const res = new Function('var LIBRA = 0.45359237;\n' + ['enUnidad', 'resumenSeries'].map(fn).join('\n') + '\nreturn resumenSeries;')();
const s = (reps, peso) => ({ reps, peso });
ok(res([s(10, 20), s(10, 20), s(10, 20)], 'kg') === '3 × 10 · 20 kg', 'series iguales');
ok(res([s(12, 20), s(8, 25)], 'kg') === '2 × 8–12 · 20–25 kg', 'distintas, el rango', res([s(12, 20), s(8, 25)], 'kg'));
ok(res([s(10, 20.41)], 'lb') === '1 × 10 · 45 lb', 'en libras', res([s(10, 20.41)], 'lb'));
ok(res([s(15, 0), s(15, 0)], 'kg') === '2 × 15', 'sin peso no dice 0 kg');
ok(res([], 'kg') === '', 'y sin series, nada');

console.log('\nCuál se abre');
const tarjeta = (total, hechas) => { const c = new Set(); return {
  classList: { toggle: (k, v) => (v ? c.add(k) : c.delete(k)), remove: (k) => c.delete(k) },
  abierta: () => c.has('abierta'),
  querySelectorAll: (q) => Array(q.includes('.done') ? hechas : total).fill({}) }; };
const cual = (...t) => { const cs = t.map(([a, b]) => tarjeta(a, b));
  new Function('exList', fn('abrirTarjeta') + fn('abrirLaQueToca') + 'abrirLaQueToca();')({ querySelectorAll: () => cs });
  return cs.map((c, i) => (c.abierta() ? i : '')).join(''); };
ok(cual([3, 0], [3, 0]) === '0', 'sin nada marcado, el primero');
ok(cual([3, 3], [3, 0], [3, 0]) === '1', 'acabado uno, el siguiente');
ok(cual([3, 1], [3, 1], [3, 0]) === '1', 'quien marca solo la primera serie no vuelve al principio');
ok(cual([3, 3], [3, 3]) === '1', 'todo hecho, se queda en el último');
ok(cual() === '', 'y un día vacío no revienta');

console.log('\nAbrir o mirar no cambia la rutina');
const oye = APP.slice(APP.indexOf("var mas = e.target.closest('.ex-mas')"), APP.indexOf("exList.addEventListener('input', function(e){\n    var card"));
ok(/stopImmediatePropagation\(\);\s*yaEligioDia\(\);/.test(oye), 'no llega al oyente que guarda',
  'marcaría el día como cambiado y le ganaría a lo hecho en otro aparato');
ok(APP.indexOf("var mas = e.target.closest('.ex-mas')") < APP.indexOf("exList.addEventListener('click', programarGuardado)"), 'porque está puesto antes');

console.log('\nCada renglón del menú tiene su botón en la tarjeta');
const hoja = HTML.slice(HTML.indexOf('id="exSheet"'), HTML.indexOf('id="diaSheet"'));
const pide = [...hoja.matchAll(/data-hace="(\w+)"/g)].map((m) => m[1]).filter((x) => x !== 'series');
const hay = (APP.match(/\[('grafica'[^\]]*)\]\.map/) || ['', ''])[1];
ok(pide.length === 6 && pide.every((p) => hay.includes("'" + p + "'") && APP.includes("act.dataset.act === '" + p + "'")), 'los seis', { pide, hay });

console.log(mal ? '\n' + mal + ' MAL' : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
