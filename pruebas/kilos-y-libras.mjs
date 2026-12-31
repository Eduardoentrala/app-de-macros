// En casa hay kilos y en el gimnasio libras, y el historial es uno solo: todo se
// guarda en kilos y la libra existe solo en la tarjeta. Cifras inventadas.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n);
  const l = APP.slice(i, APP.indexOf('\n', i)); return l.trim().endsWith('}') ? l : APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const NOMBRES = ['deSerie', 'aKilos', 'enUnidad', 'pesoDe', 'volumenEn', 'textoSerie', 'kg', 'escapar', 'htmlSerie', 'htmlEjercicio', 'diasEn',
  'seriesQueCuentan', 'comoTrabajo', 'cuantoSube', 'repsQueCuestaElDisco', 'rangoDeTrabajo', 'rangoAprendido', 'semanasSinSubir',
  'fechaDe', 'subioRespectoA', 'caidaDe', 'arrancaPesado', 'queTocaHoy'];
const m = new Function('var LIBRA = 0.45359237, TOPE_REPS = 12;\n' + NOMBRES.map(fn).join('\n') + '\nreturn {' + NOMBRES.join(',') + '};')();

console.log('\nIr y volver no mueve el número');
const rotos = [];
for (let lb = 0; lb <= 1000; lb += 0.25) if (m.enUnidad(m.aKilos(lb, 'lb'), 'lb') !== lb) rotos.push(lb);
ok(!rotos.length, 'cualquier peso en libras, de cuarto en cuarto', rotos.slice(0, 5));
ok(m.aKilos('22.5', 'kg') === 22.5 && m.enUnidad(22.5, 'kg') === 22.5 && m.enUnidad(22.5) === 22.5, 'y en kilos no se toca nada');
ok(m.volumenEn(m.aKilos(45, 'lb') * 10, 'lb') === 450, '45 lb × 10 son 450');

const casilla = (kg, value) => ({ dataset: { kg: String(kg) }, value: String(value) });
const mueve = [];
for (let kg = 0; kg <= 200; kg += 0.5) if (m.pesoDe(casilla(kg, m.enUnidad(kg, 'lb')), 'lb') !== kg) mueve.push(kg);
ok(!mueve.length, 'un peso de casa visto en libras y sin tocar vuelve igual', mueve.slice(0, 5));
ok(m.pesoDe(casilla(20, 45), 'lb') === 20.41 && m.pesoDe(casilla(20, 0), 'lb') === 0, 'y si se cambia, manda lo escrito');

console.log('\nLa tarjeta');
const ej = { nombre: 'Press', series: [{ id: 's', reps: 10, peso: 20.41, hecho: false }] };
ok(/data-unidad="lb"/.test(m.htmlEjercicio(ej, 'lb')) && /value="45"/.test(m.htmlEjercicio(ej, 'lb')) && />lb<\/th>/.test(m.htmlEjercicio(ej, 'lb')), 'en libras dice lb y enseña 45');
ok(/data-unidad="kg"/.test(m.htmlEjercicio(ej)) && /value="20.41"/.test(m.htmlEjercicio(ej)), 'sin decir nada, kilos');
ok(!/\.map\(htmlEjercicio\)/.test(APP), 'nadie le pasa el índice como unidad');

console.log('\nEl consejo, en discos que existen');
const dia = (fecha, lb, reps) => ({ fecha, series: [1, 2, 3].map(() => ({ peso: m.aKilos(lb, 'lb'), reps, hecho: true })) });
const toca = (...d) => m.queTocaHoy(m.diasEn(d, 'lb'), null, 'lb');
let r = toca(dia('2027-01-04', 95, 12), dia('2027-01-11', 100, 12));
ok(r.tipo === 'peso' && r.peso === 105 && r.desde === 100, 'de 100 lb a 105, no a 105.8', r);
ok(m.kg(r.peso, 'lb') === '105 lb' && m.kg(20) === '20 kg', 'y lo dice en libras');
r = m.queTocaHoy(m.diasEn([{ fecha: '2027-01-04', series: [1, 2, 3].map(() => ({ peso: 20, reps: 12, hecho: true })) }], 'lb'), null, 'lb');
ok(r.peso === 50, 'viniendo de 20 kg de casa, a 50', r);
r = m.queTocaHoy([{ fecha: '2027-01-04', series: [1, 2, 3].map(() => ({ peso: 20, reps: 12, hecho: true })) }], null, 'kg');
ok(r.peso === 22.5, 'y en kilos sigue como siempre', r);
r = m.queTocaHoy([{ fecha: '2027-01-04', series: [1, 2, 3].map(() => ({ peso: 20.41, reps: 12, hecho: true })) }], null, 'kg');
ok(r.tipo === 'peso' && r.peso === 22.5, 'y de las 45 lb del gimnasio, en casa a 22.5 kg y no a 22.9', r);
r = m.queTocaHoy([{ fecha: '2027-01-04', series: [1, 2, 3].map(() => ({ peso: 20.41, reps: 8, hecho: true })) }], null, 'kg');
ok(r.tipo === 'reps' && r.peso === 20, 'ni pide 20.41 kg', r);
ok(m.textoSerie({ peso: 20.41, reps: 8 }, 'lb') === '45 lb × 8' && m.textoSerie({ peso: 20, reps: 8 }) === '20 kg × 8', 'la gráfica también');
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
