// Un dedazo en una serie o en un alimento no puede llegar al historial.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n); const l = APP.slice(i, APP.indexOf('\n', i)); return l.trim().endsWith('}') ? l : APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const s = new Function(fn('deSerie') + '; return deSerie;')();
ok(s('99999') === 1000 && s('-5') === 0 && s('') === 0 && s('72.5') === 72.5 && s('x') === 0, 'una serie va de 0 a 1.000, como en la base');
const k = new Function('var LIBRA = 0.45359237;' + fn('deSerie') + fn('aKilos') + '; return aKilos;')();
ok(k('99999') === 1000 && k('-5', 'lb') === 0 && k('99999', 'lb') === 453.59 && k('45', 'lb') === 20.41, 'y en libras también, ya en kilos', [k('99999', 'lb'), k('45', 'lb')]);
for (const n of ['guardarSesionAhora', 'recalcCard', 'leerEjerciciosDe'])
  ok(/deSerie\(\w+\[0\]/.test(fn(n)) && /pesoDe\(\w+\[1\]/.test(fn(n)), n + ' acota repeticiones y peso');
const m = new Function('mil', fn('macrosImposibles') + '; return macrosImposibles;')(String);
ok(m(25, 60, 10, 'Gramos') === '' && m(0, 100, 0, 'Gramos') === '' && m(0, 0, 100, 'Gramos') === '', 'azúcar y aceite, que son 100 de 100, pasan');
ok(m(250, 0, 0, 'Gramos') && m(40, 40, 40, 'Gramos'), 'más de 100 g en 100 g, no');
ok(m(60, 80, 40, 'Servicio') === '' && m(0, 99999, 0, 'Pieza') && m(-5, 0, 0, 'Pieza'), 'un servicio puede pasar de 100; ni negativos ni disparates');
const g = APP.slice(APP.indexOf("getElementById('nfSave').addEventListener"));
ok(g.indexOf('macrosImposibles(') < g.indexOf('if(alimentoGuardadoEditando)'), 'se mira antes de guardar, al crear y al editar');
const cat = APP.slice(APP.indexOf('var pero = macrosImposibles(cuerpo.proteina'));
ok(cat.length < APP.length && cat.indexOf('alimentos_catalogo?id=eq.') < 400, 'y el catálogo, que lo ven todos, igual');
process.exit(mal ? 1 : 0);
