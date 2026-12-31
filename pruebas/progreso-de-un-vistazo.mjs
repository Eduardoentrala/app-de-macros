// Lo de arriba de Progreso, la lista de ejercicios y su gráfica. Cifras inventadas.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, n, p = '') => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || !p ? '' : '\n         ' + p)); if (!c) mal++; };
const saca = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error('no está ' + n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const linea = (n) => APP.match(new RegExp('  function ' + n + '\\(.*'))[0];
const isoDe = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const monta = ({ hoy = '2027-03-20', series = {}, registro = {} } = {}) => {
  const HOY = new Date(hoy + 'T12:00:00'), el = {};
  const haceDias = (n) => { const d = new Date(HOY); d.setDate(d.getDate() - n); return d; };
  const document = { getElementById: (id) => el[id] || (el[id] = { classList: { add() {} } }) };
  const f = new Function('HOY', 'haceDias', 'isoDe', 'document', 'SERIES_DE', 'REGISTRO', 'dibujado', `
    var MESES_LARGO = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'], NOMBRE_DE = {};
    function escapar(t){ return String(t).replace(/</g, '&lt;'); } function calDe(r){ return r.cal; } function sueloDeDiaCreible(){ return 700; }
    function serieDePeso(){ return []; } function tendenciaDePeso(){ return { dif: -0.5, dias: 28 }; } function lapso(d){ return 'en ' + d + ' días'; }
    function svgDeSerie(p){ dibujado.push(p.map(function(x){ return x.v; })); return '<svg>'; }
    ${['seriesQueCuentan', 'mejorSerie', 'textoSerie', 'llaveEjercicio', 'mejorPorDia', 'abrirGrafica', 'mesQueToca'].map(saca).join('\n')}
    ${APP.slice(APP.indexOf('  var LIBRA = '), APP.indexOf('  function volumenDeSerie('))} ${['deSerie', 'cuantoSube'].map((n) => APP.slice(APP.indexOf('  function ' + n + '('), n === 'deSerie' ? APP.indexOf('\n', APP.indexOf('  function deSerie(')) : APP.indexOf('\n  }\n', APP.indexOf('  function cuantoSube(')) + 4)).join('\n')}
    ${linea('comparaSerie')}\n${linea('diaYMes')}
    ${APP.slice(APP.indexOf('// -- avance ('), APP.indexOf('// -- fin avance --'))}
    return { avanceDeEjercicios, diasApuntadosDelMes, pintarAvance, abrirGrafica };`);
  const dibujado = [];
  return { ...f(HOY, haceDias, isoDe, document, series, registro, dibujado), el, dibujado };
};
const d = (fecha, ...s) => ({ fecha, series: s.map(([peso, reps, hecho = true]) => ({ peso, reps, hecho })) });
const series = {
  press: [d('2027-02-01', [22, 10]), d('2027-03-10', [24, 8]), d('2027-03-15', [22, 12])],
  liga: [d('2027-02-10', [10, 12]), d('2027-03-12', [10, 15])],
  remo: [d('2027-02-10', [40, 10]), d('2027-03-01', [40, 10])],
  curl: [d('2027-02-10', [12, 10]), d('2027-03-02', [10, 10])],
  nuevo: [d('2027-03-18', [5, 5])], viejo: [d('2026-10-01', [9, 9])],
};

console.log('\nLa lista');
let m = monta({ series }); const l = m.avanceDeEjercicios(), de = (n) => l.find((e) => e.n === n);
ok(de('press').cambio > 0 && de('press').b.peso === 24, 'la mejor del mes, no la última');
ok(de('liga').cambio > 0, 'con liga se sube de repeticiones');
ok(de('remo').cambio === 0 && de('curl').cambio < 0, 'igual es igual y bajar es bajar');
ok(de('nuevo').cambio === null && de('viejo').cambio === null, 'sin nada contra qué comparar, no se juzga');
ok(l[0].n === 'nuevo' && l[l.length - 1].n === 'viejo', 'primero lo que se hizo hace menos');
m.pintarAvance();
ok(/^2<i> \/ 4</.test(m.el.avEjNum.innerHTML), 'el número de arriba sale de esa lista', m.el.avEjNum.innerHTML);
ok((m.el.avLista.innerHTML.match(/↑/g) || []).length === 2, 'y las flechas cuentan lo mismo');
ok(m.el.avPesoNum.innerHTML === '−0.5 kg', 'el peso, con su signo');
m = monta(); m.pintarAvance();
ok(m.el.avEjNum.innerHTML === '—' && /Cuando guardes/.test(m.el.avLista.innerHTML), 'sin sesiones no inventa un cero');

console.log('\nLos días apuntados');
const registro = { '2027-03-01': { cal: 2000 }, '2027-03-02': { cal: 300 }, '2027-03-20': { cal: 2000 }, '2027-02-27': { cal: 2000 } };
let r = monta({ registro }).diasApuntadosDelMes();
ok(r.dias === 1 && r.total === 19, 'ni los días a medias, ni hoy, ni otro mes', JSON.stringify(r));
r = monta({ registro, hoy: '2027-03-03' }).diasApuntadosDelMes();
ok(r.mes.getMonth() === 1 && r.total === 28 && r.dias === 1, 'los primeros días, el mes que acabó: el mismo que abre su resumen');

console.log('\nLa gráfica');
const g = (n) => { const x = monta({ series }); x.abrirGrafica(n); return x; };
m = g('Press');
ok(m.dibujado[0].join() === '22,24,22', 'un punto por día guardado, en kilos', JSON.stringify(m.dibujado));
ok(/^Subiste: 22 kg × 10 → 22 kg × 12 · 3 días desde el 1 feb/.test(m.el.grafResumen.textContent), 'y lo dice en series', m.el.grafResumen.textContent);
ok(g('Liga').dibujado[0].join() === '12,15', 'con liga, en repeticiones');
ok(!g('Nuevo').dibujado.length && /5 kg × 5/.test(g('Nuevo').el.grafChart.innerHTML), 'con un solo día no hay gráfica');
ok(!g('No existe').dibujado.length, 'ni con ninguno');
m = monta({ series: { a: [d('2027-03-01', [10, 5]), d('2027-03-02', [100, 5]), d('2027-03-02', [12, 5])] } }); m.abrirGrafica('a');
ok(m.dibujado[0].join() === '10,12', 'guardar dos veces el mismo día es un punto, el corregido');
m = monta({ series: { a: [d('2027-03-01', [10, 5]), d('2027-03-02', [12, 5, true], [50, 5, false])] } }); m.abrirGrafica('a');
ok(m.dibujado[0].join() === '10,12', 'una serie sin marcar junto a otra marcada no es un récord');
process.exit(mal ? 1 : 0);
