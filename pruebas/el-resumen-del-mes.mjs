// Las cuentas del mes, ejecutadas. Todas las cifras son inventadas.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, n, p = '') => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || !p ? '' : '\n         ' + p)); if (!c) mal++; };
const trozo = APP.slice(APP.indexOf('// -- mes ('), APP.indexOf('// -- fin mes --'));
const saca = (n) => { const i = APP.indexOf('  function ' + n + '('); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const vara = ['seriesQueCuentan', 'mejorSerie', 'llaveEjercicio', 'tendenciaDePeso'].map(saca).join('\n') + 'var DIAS_DE_TENDENCIA = 3;' + APP.match(/  function comparaSerie.*/)[0] + '\n' + APP.match(/  function deSerie.*/)[0] + '\n' + APP.slice(APP.indexOf('  var LIBRA = '), APP.indexOf('  function volumenDeSerie('));
const { cuentasDelMes } = new Function(vara + trozo + '; return { cuentasDelMes };')();
const f = (d, m = '03') => `2027-${m}-${String(d).padStart(2, '0')}`;
const dia = (d, P = 100, cal = 2000) => [{ entry_date: f(d), protein_g: P / 2, calories: cal / 2 }, { entry_date: f(d), protein_g: P / 2, calories: cal / 2 }];
const muchos = (n, P, cal) => Array.from({ length: n }, (_, i) => dia(i + 1, P, cal)).flat();
const ses = (iso, ...ej) => ({ session_date: iso, exercises: ej.map(([nombre, ...s]) => ({ nombre, series: s.map(([peso, reps, hecho = true]) => ({ peso, reps, hecho })) })) });
const gym = (n) => Array.from({ length: n }, (_, i) => ses(f(i * 2 + 1)));
const pesos = (a, b) => Object.fromEntries([1, 6, 11, 16, 21, 26, 31].map((d) => [f(d), a + (b - a) * (d - 1) / 30]));
const m = (x = {}) => cuentasDelMes({ comidas: muchos(28), sesiones: gym(13), pesos: pesos(70, 69), desde: f(1), hasta: f(31), hoy: '2027-05-01',
  antesDesde: f(1, '02'), suelo: 700, metaDe: () => ({ P: 100, cal: 2000 }), metaDias: 3, objetivo: 'bajar', ...x });

console.log('\nComida');
let r = m();
ok(r.dias === 28 && r.total === 31 && r.cal === 2000 && r.P === 100, 'suma por día y promedia', JSON.stringify(r));
r = m({ comidas: [...muchos(20), ...dia(25, 10, 300)] });
ok(r.dias === 20 && r.cal === 2000, 'un día a medias no cuenta');
r = m({ comidas: [...dia(1, 95), ...dia(2, 80)] });
ok(r.diasP === 1, 'la proteína se alcanza al 90 %');
r = m({ comidas: [...muchos(9), ...dia(10, 10, 900)], hasta: f(10), hoy: f(10) });
ok(r.dias === 9 && r.total === 9, 'el día de hoy, que no ha acabado, no entra');
r = m({ comidas: muchos(28), metaDe: (d) => ({ P: 100, cal: d <= f(14) ? 1800 : 2200 }) });
ok(r.metaCal === 2000, 'cada día contra la meta que tenía entonces');
ok(m({ comidas: [{ entry_date: f(3, '02'), protein_g: 9, calories: 2000 }] }).dias === 0, 'lo del mes de antes no se cuela');

console.log('\nPeso');
r = m(); ok(r.cambio === -1 && r.enDias === 30, 'la tendencia del mes, la misma de «Mi Peso»');
ok(m({ pesos: { [f(2)]: 70, [f(30)]: 60 } }).cambio === null, 'con dos pesajes no se dice nada');
ok(m({ hasta: f(12), pesos: { [f(1)]: 70, [f(2)]: 70, [f(11)]: 69, [f(12)]: 69 } }).cambio === null, 'ni con doce días');

console.log('\nGimnasio');
ok(m().gym === 13 && m().metaGym === 13, 'días, contra los que tocaban');
ok(m({ sesiones: [ses(f(1)), ses(f(1))] }).gym === 1, 'dos sesiones el mismo día son un día');
r = m({ sesiones: [
  ses(f(10, '02'), ['Press', [50, 8]], ['Remo', [40, 10]], ['Curl', [10, 10]], ['Viejo', [9, 9]]),
  ses(f(10), ['Press', [55, 6], [99, 9, false]], ['Remo', [40, 12]], ['Curl', [10, 8]], ['Nuevo', [80, 5]])] });
ok(r.comparables === 3 && r.subieron.map((e) => e.n).join() === 'Press,Remo', 'sube por peso o por repeticiones; lo nuevo no cuenta', JSON.stringify(r.subieron));
ok(r.subieron[0].b.peso === 55, 'y una serie sin hacer no es un récord');
ok(m({ sesiones: [ses(f(28, '02'), ['Press', [50, 8]]), ses(f(1), ['Press', [55, 8]])] }).subieron.length === 1, 'el último día de un mes y el primero del otro caen cada uno en el suyo');

r = m({ sesiones: [ses(f(10, '02'), ['Remo', [40, 10, false]]), ses(f(10), ['remo ', [42, 10, false]])] });
ok(r.subieron.length === 1 && r.subieron[0].n === 'remo', 'sin ninguna palomita cuentan todas, y el nombre se junta aunque cambie una mayúscula');

console.log('\nQué ajustar');
const c = (x) => m(x).consejos.join(' | ');
ok(c() === 'Vas bien. Sigue igual.', 'si va bien, lo dice', c());
ok(/Apunta más días/.test(c({ comidas: muchos(10, 20) })) && m({ comidas: muchos(10, 20) }).consejos.length === 1, 'sin apuntar no se juzga nada más');
ok(/unos 40 g/.test(c({ comidas: muchos(28, 60) })), 'cuánta proteína falta');
ok(/al gimnasio/.test(c({ sesiones: gym(5) })), 'si faltó al gimnasio');
ok(/Pésate/.test(c({ pesos: {} })), 'si no se pesa');
ok(/aunque cumpliste/.test(c({ pesos: pesos(70, 70) })), 'quiere bajar, cumplió y no bajó');
ok(/comiste más/.test(c({ pesos: pesos(70, 70), comidas: muchos(28, 100, 2400) })), 'quiere bajar y comió de más');
ok(/no fue hacia/.test(c({ objetivo: 'subir' })) && /Vas bien/.test(c({ objetivo: 'subir', pesos: pesos(70, 71) })), 'quien quiere subir se juzga al revés');
ok(/Vas bien/.test(c({ objetivo: 'mantener', pesos: pesos(70, 70.4) })), 'mantener aguanta medio kilo');
ok(m({ comidas: muchos(28, 60), sesiones: gym(2), pesos: {} }).consejos.length === 2, 'nunca más de dos');
ok(/acaba de empezar/.test(c({ hasta: f(4), hoy: f(4) })), 'en los primeros días no se juzga');
ok(m({ comidas: [], sesiones: [], pesos: {} }).vacio, 'un mes vacío lo es');
process.exit(mal ? 1 : 0);
