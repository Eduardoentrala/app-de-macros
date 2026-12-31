// En casa hay kilos y en el gimnasio libras, y el historial es uno solo: todo se
// guarda en kilos y la libra existe solo en la tarjeta. Cifras inventadas.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n);
  const l = APP.slice(i, APP.indexOf('\n', i)); return l.trim().endsWith('}') ? l : APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const NOMBRES = ['celdasSerie', 'deSerie', 'aKilos', 'enUnidad', 'pesoDe', 'vieneDeLibras', 'pesoReal', 'mismoPeso', 'comparaSerie', 'bajoRespectoA', 'conDiscosDe', 'mejorSerie', 'diasMalos', 'juntarRutina', 'volumenEn', 'volumenDe', 'volumenDeAntes', 'volumenDeSerie', 'progresionDeFuerza', 'aplicarQueToca', 'textoSerie', 'kg', 'escapar', 'htmlSerie', 'htmlEjercicio', 'diasEn',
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
r = m.queTocaHoy(m.diasEn([{ fecha: '2027-01-04', series: [1, 2, 3].map(() => ({ peso: 20.41, reps: 12, hecho: true })) }], 'kg'), null, 'kg');
ok(r.tipo === 'peso' && r.peso === 22.5, 'y de las 45 lb del gimnasio, en casa a 22.5 kg y no a 22.9', r);
r = m.queTocaHoy(m.diasEn([{ fecha: '2027-01-04', series: [1, 2, 3].map(() => ({ peso: 20.41, reps: 8, hecho: true })) }], 'kg'), null, 'kg');
ok(r.tipo === 'reps' && r.peso === 20, 'ni pide 20.41 kg', r);
ok(m.textoSerie({ peso: 20.41, reps: 8 }, 'lb') === '45 lb × 8' && m.textoSerie({ peso: 20, reps: 8 }) === '20 kg × 8', 'la gráfica también');
console.log('\nCambiar de lugar no es subir ni bajar');
const cambia = [];
for (let kg = 1; kg <= 200; kg += 0.25) if (m.pesoReal(kg, 'kg') !== kg) cambia.push(kg);
for (let lb = 1; lb <= 400; lb += 0.5) { const k = m.aKilos(lb, 'lb'); if (m.vieneDeLibras(k) && m.pesoReal(k, 'lb') !== lb) cambia.push(lb + ' lb'); }
ok(!cambia.length, 'lo escrito en su unidad no se redondea', cambia.slice(0, 6));
ok([20, 22.5, 25, 60].map((k) => m.pesoReal(k, 'lb')).join() === '45,50,55,130' && m.pesoReal(0, 'lb') === 0 && m.pesoReal(0.5, 'lb') > 0, 'los de casa, en discos de libras', [20, 22.5, 25, 60].map((k) => m.pesoReal(k, 'lb')));
ok([45, 50, 135].map((l) => m.pesoReal(m.aKilos(l, 'lb'), 'kg')).join() === '20,22.5,60', 'y al revés');
const S1 = (peso, reps) => ({ peso, reps });
ok(m.comparaSerie(S1(22.5, 10), S1(22.68, 10)) === 0 && m.comparaSerie(S1(22.68, 10), S1(22.5, 12)) > 0, '22.5 kg y 50 lb empatan, y desempatan las reps');
ok(m.comparaSerie(S1(60, 10), S1(60.5, 10)) > 0 && m.comparaSerie(S1(22.68, 10), S1(24.95, 10)) > 0, 'pero medio kilo más en kilos sí es subir, y 55 lb sobre 50 también');
const volver = Object.fromEntries('abcd'.split('').map((n) => [n, [{ fecha: '2027-01-04', series: [{ ...S1(22.68, 10), hecho: true }] }, { fecha: '2027-01-11', series: [{ ...S1(22.5, 10), hecho: true }] }]]));
ok(!Object.keys(m.diasMalos(volver)).length, 'el primer día de vuelta en casa no es un mal día');
ok(m.conDiscosDe([S1(20, 10)], 'lb')[0].peso === 20.41 && m.conDiscosDe([S1(20, 10)], 'kg')[0].peso === 20, 'la copia del gimnasio sale en 45 lb, y en kilos igual que en casa');
const viejo = m.juntarRutina([{ id: 'G', lugar: 'gimnasio', unidad: 'lb', cambiado: '2027-01-01', ejercicios: [] }], [{ id: 'G', sucio: Date.now(), nombre: 'x', ejercicios: [] }]);
ok(viejo[0].lugar === 'gimnasio' && viejo[0].unidad === 'lb', 'una copia vieja del teléfono no saca el día del gimnasio');
console.log('\nEl volumen y el progreso, entre casa y gimnasio');
const tres = (peso, reps = 10) => [1, 2, 3].map(() => ({ peso, reps, hecho: true }));
ok(m.volumenDe(tres(0), 'lb') === 30, '30 dominadas son 30 también en libras', m.volumenDe(tres(0), 'lb'));
ok(m.volumenDe(m.diasEn([{ fecha: 'x', series: tres(40) }], 'lb')[0].series) === 2700 && m.volumenDe(tres(40.82), 'lb') === 2700, '40 kg de casa y 90 lb dan el mismo volumen: 2,700 y 2,700');
ok(m.volumenDeAntes(tres(40), [40.82, 40.82, 40.82], 'lb') === 2700, 'de casa al gimnasio, el «antes» sale en sus discos');
ok(m.volumenDeAntes(tres(20), [20, 20, 20], 'lb') === 1320 && m.volumenDe(tres(20), 'lb') === 1320, 'y una casa puesta en libras compara 44 con 44');
ok(m.volumenDeAntes(tres(22.68), [22.5], 'kg') === 675 && m.volumenDeAntes([null, { reps: 5, peso: 22.5 }], [], 'kg') === 112.5, 'de vuelta en casa, 50 lb son 22.5 kg');
const sesion = (f, peso) => ({ session_date: f, exercises: [{ nombre: 'Press', series: tres(peso) }] });
const semana = (a, b) => m.progresionDeFuerza([sesion('2027-01-05', a), sesion('2027-01-12', b)], '2027-01-11', '2027-01-17', '2027-01-04');
ok(semana(22.5, 22.68).iguales === 1 && semana(22.68, 22.5).iguales === 1, 'la semana de cambiar de lugar sale igual', [semana(22.5, 22.68), semana(22.68, 22.5)]);
ok(semana(22.5, 25).subieron === 1 && semana(22.68, 24.95).subieron === 1 && semana(25, 22.5).bajaron === 1, 'y subir o bajar de verdad se sigue viendo');
{
  const fila = (reps, peso) => { const i = [{ value: reps, dataset: {} }, { value: peso, dataset: {} }]; return { i, querySelectorAll: () => i }; };
  const filas = [fila(12, 0), fila(6, 10), fila(6, 10)];
  const at = { 'data-peso': 13, 'data-reps': 6, 'data-desde': 12.5 };
  m.aplicarQueToca({ dataset: { unidad: 'kg' }, querySelectorAll: () => filas, setAttribute() {} }, { getAttribute: (k) => at[k] });
  ok(filas.map((f) => f.i[1].value).join() === '0,13,13', 'el consejo del otro lugar no le pone lastre a la serie sin peso', filas.map((f) => f.i[1].value));
}

console.log('\nEl interruptor');
{
  const trozo = APP.slice(APP.indexOf('  var LUGAR = '), APP.indexOf('  function recordarLugar('));
  const con = (...l) => new Function('l', 'function lasPestanas(){ return l.map(function(k){ return { dataset: { lugar: k } }; }); }' + trozo + 'return [claveDe("casa"), claveDe("gimnasio"), nombreLugar("")];')(l);
  const casos = [[[''], ['', null, 'Casa']], [['', 'gimnasio'], ['', 'gimnasio', 'Casa']], [['', 'casa'], ['casa', '', 'Gimnasio']],
    [['gimnasio'], [null, 'gimnasio', 'Casa']], [['', 'casa', 'gimnasio'], ['casa', 'gimnasio', 'La de antes']]];
  casos.forEach(([l, v]) => ok(JSON.stringify(con(...l)) === JSON.stringify(v), 'con [' + l.map((x) => x || 'la de siempre').join(', ') + '] cada lado abre la suya', con(...l)));
}

console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
