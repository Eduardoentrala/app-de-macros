// El consejo de "que toca hoy" corre en CADA pintado de la rutina y lee
// sesiones guardadas hace meses por versiones anteriores de la app:
// series sin reps, fechas que no parsean, `exercises` a medias.
//
// La rutina es la pantalla con la que se entrena. Un numero de mas en una
// tarjeta no puede dejar a nadie sin poder apuntar sus series en el
// gimnasio, asi que si algo revienta ahi se esconde el consejo y se sigue.
//
// Esto NO se prueba leyendo el codigo: se le meten datos rotos y se mira
// si la funcion termina.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no encuentro ' + cab);
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('sin cerrar ' + cab);
}

// Una tarjeta con lo justo, y una lista con una sola tarjeta dentro.
function montar(nombre) {
  const at = {};
  const el = (c) => {
    const a = {};
    return { className: c, hidden: false, textContent: '', title: '', innerHTML: '',
             value: '', setAttribute: (k, v) => { a[k] = String(v); },
             getAttribute: (k) => (k in a ? a[k] : null) };
  };
  const linea = el('ex-toca'), preg = el('ex-pregunta');
  const fila = (() => { const r = el(''), w = el('');
    return { querySelectorAll: (s) => (s === '.set-input' ? [r, w] : []) }; })();
  const card = {
    linea, preg, dataset: {},
    querySelector: (s) => (s === '.ex-toca' ? linea
                         : s === '.ex-pregunta' ? preg
                         : s === '.ex-name' ? { childNodes: [{ textContent: nombre }] }
                         : null),
    querySelectorAll: (s) => (s === '.sets-table tr' ? [fila] : []),
    setAttribute: (k, v) => { at[k] = String(v); },
    getAttribute: (k) => (k in at ? at[k] : null),
    removeAttribute: (k) => { delete at[k]; }
  };
  return card;
}

// `ponerReferencias` de verdad, con todo lo que toca, y los fallos
// apuntados en una lista para poder mirarlos.
// LA LLAVE DE VERDAD, sacada del fichero. El historial ya no se guarda
// bajo el nombre tal cual sino bajo su llave -sin mayusculas, acentos ni
// espacios-, y los casos de prueba se escriben con el nombre tal cual.
// Una copia escrita aqui se quedaria atras el dia que la llave cambie.
const LL = new Function(
  `${(APP.match(/  function llaveEjercicio\([^)]*\)[\s\S]*?\n  \}/) || [''])[0]}
   return llaveEjercicio;`)();

function correr(SERIES_DE, nombre, masNombres) {
  // Los casos se escriben por nombre; aqui se dejan donde la app mira.
  const porLlave = {};
  Object.keys(SERIES_DE || {}).forEach((k) => { porLlave[LL(k)] = SERIES_DE[k]; });
  SERIES_DE = porLlave;
  const cards = [nombre].concat(masNombres || []).map(montar);
  const card = cards[0];
  const fallos = [];
  const exList = { querySelectorAll: (s) => (s === '.exercise-card' ? cards : []) };
  new Function('exList', 'SERIES_DE', 'HISTORIAL', 'SEMANAS', 'HOY',
    'gastoEstimado', 'calDe', 'leerMetas', 'recalcAll', 'apuntarFallo', `
    var TOPE_REPS = ${(APP.match(/var TOPE_REPS = (\d+);/) || [])[1]};
    // llaveEjercicio vive fuera del trozo que se corta, y de ella cuelgan
    // ahora las lecturas del historial. Va DE VERDAD, sacada del fichero:
    // un doble que devolviera el nombre tal cual taparia justo lo que
    // esta funcion arregla. (Sin comillas invertidas en este comentario:
    // esto esta DENTRO de una plantilla y una sola la parte en dos.)
    ${(APP.match(/  function llaveEjercicio\([^)]*\)[\s\S]*?\n  \}/) || [''])[0]}

    ${fn('function repsQueCuestaElDisco(')}
    ${fn('function rangoDeTrabajo(')}
    ${fn('function seriesQueCuentan(')}
    ${fn('function comoTrabajo(')}
    ${fn('function cuantoSube(')}
    ${fn('function rangoAprendido(')}
    ${fn('function semanasSinSubir(')}
    ${fn('function fechaDe(')}
    ${fn('function bajoRespectoA(')}
    ${fn('function subioRespectoA(')}
    ${fn('function diasMalos(')}
    ${fn('function sinDiasMalos(')}
    ${fn('function caidaDe(')}
    ${fn('function arrancaPesado(')}
    ${fn('function semanaDeAguante(')}
    ${fn('function queTocaHoy(')}
    ${fn('function kg(')}
    ${APP.match(/  function deSerie.*/)[0]}
    ${APP.slice(APP.indexOf('  var LIBRA = '), APP.indexOf('  function volumenDeSerie('))}
    ${fn('function diasEn(')}
    ${fn('function ult2(')}
    ${fn('function serieX(')}
    ${fn('function pintarQueToca(')}
    ${fn('function esconderConsejo(')}
    ${fn('function ponerReferencias(')}
    return ponerReferencias;`)(
    exList, SERIES_DE, {}, [], new Date('2026-12-16T12:00:00'),
    () => ({ gasto: 2500 }), () => 2600, () => ({}), () => {},
    (d, e) => fallos.push(d))();
  return { card, cards, fallos };
}

// NUEVE Y DIEZ, Y NO ONCE Y DOCE COMO ESTABA.
//
//  Esta prueba va de que la rutina no se caiga con datos rotos, no del
//  techo de repeticiones. El fixture se sentaba justo EN el techo -doce-,
//  y al llegar ahi el consejo deja de ser una linea y pasa a ser la
//  pregunta «¿te quedaron reps?», que es lo que hay antes de mandar un
//  disco. O sea que la linea quedaba oculta y la prueba se lo tomaba como
//  un fallo del arranque. Lo que mira esta prueba hay que mirarlo por
//  debajo del techo; el techo tiene su propia prueba.
const sano = {
  'Press': [
    { fecha: '2026-11-23', series: [{ reps: 9,  peso: 55, hecho: true }] },
    { fecha: '2026-11-30', series: [{ reps: 10, peso: 55, hecho: true }] }
  ]
};

console.log('\nCon datos sanos, consejo');
let r = correr(sano, 'Press');
ok(r.fallos.length === 0, 'sin fallos', JSON.stringify(r.fallos));
ok(r.card.linea.hidden === false, 'y el consejo se ve', r.card.linea.textContent);

console.log('\nY con cada forma de dato roto, la rutina sigue en pie');
const rotos = {
  'series a null':         [{ fecha: '2026-11-30', series: null }],
  'sin el campo series':   [{ fecha: '2026-11-30' }],
  'series que no es lista':[{ fecha: '2026-11-30', series: 'cuatro por doce' }],
  'una serie a null':      [{ fecha: '2026-11-30', series: [null, { reps: 10, peso: 50 }] }],
  'reps de texto':         [{ fecha: '2026-11-30', series: [{ reps: 'diez', peso: 'mucho' }] }],
  'sin fecha':             [{ series: [{ reps: 10, peso: 50, hecho: true }] }],
  'fecha que no parsea':   [{ fecha: 'el martes', series: [{ reps: 10, peso: 50, hecho: true }] }],
  'una entrada a null':    [null, { fecha: '2026-11-30', series: [{ reps: 10, peso: 50 }] }],
  'la lista entera a null':null,
  'la lista no es lista':  { pues: 'no' },
  'numeros imposibles':    [{ fecha: '2026-11-30', series: [{ reps: Infinity, peso: -5 }] }],
  'NaN':                   [{ fecha: '2026-11-30', series: [{ reps: NaN, peso: NaN }] }]
};

Object.keys(rotos).forEach((caso) => {
  let vivo = true, car = null;
  try { car = correr({ 'Press': rotos[caso] }, 'Press').card; }
  catch (e) { vivo = false; }
  ok(vivo, 'aguanta: ' + caso);
  // Y si aguantó, la tarjeta no se queda con un consejo a medias.
  if (vivo && car) {
    const texto = String(car.linea.textContent);
    ok(!/NaN|undefined|null|Infinity/.test(texto) &&
       !/NaN|undefined|Infinity/.test(String(car.preg.innerHTML)),
       '   y no enseña basura: "' + texto + '"');
  }
});

console.log('\nY un ejercicio roto no se lleva al de al lado');
// EL CASO QUE DE VERDAD IMPORTA. Si el historial de un ejercicio esta
// podrido, los OTROS cuatro de esa rutina tienen que seguir dando su
// consejo. Un try/catch que envolviera el bucle entero dejaria muda la
// pantalla al completo por un solo dato malo.
[null, { pues: 'no' }, 'texto', [null], [{ series: 'no' }], 42].forEach((basura, i) => {
  const { cards, fallos } = correr(
    { 'Roto': basura, 'Press': sano['Press'] }, 'Roto', ['Press']);
  // 11 porque la ultima vez hizo 10 y el techo son 12: le toca una
  // repeticion mas. El numero importa -no vale con que
  // "salga algo"-, porque lo que se comprueba es que el vecino roto no le
  // cambio el consejo, no solo que no lo borro.
  // «13 reps» y no «1\u00d713»: el press sano de aqui arriba tiene UNA serie
  // por sesion, y con una sola no se escribe el multiplicador.
  ok(cards[1].linea.hidden === false &&
     /11 reps/.test(cards[1].linea.textContent),
     'con el vecino roto (' + i + '), el press sigue aconsejando',
     'dice "' + cards[1].linea.textContent + '", fallos: ' + JSON.stringify(fallos));
});

// Y los casos recuperables SIGUEN dando consejo, no se esconden por si
// acaso: esconderlo todo al primer dato raro seria pasarse de prudente.
[['una serie a null',   [{ fecha: '2026-11-30', series: [null, { reps: 10, peso: 50 }] }]],
 ['sin fecha',          [{ series: [{ reps: 10, peso: 50, hecho: true }] }]],
 ['fecha que no parsea',[{ fecha: 'el martes', series: [{ reps: 10, peso: 50, hecho: true }] }]]
].forEach(([caso, datos]) => {
  const { card, fallos } = correr({ 'Press': datos }, 'Press');
  ok(card.linea.hidden === false && /reps/.test(card.linea.textContent),
     'se recupera y aconseja igual: ' + caso,
     'dice "' + card.linea.textContent + '", fallos: ' + JSON.stringify(fallos));
  ok(fallos.length === 0, '   y sin apuntar ningun fallo: no reviento nada',
     JSON.stringify(fallos));
});

console.log('\nY un ejercicio podrido no borra el mal dia de los demas');
// `diasMalos` lee TODO el historial de una pasada, asi que una entrada
// podrida ahi no afecta a una tarjeta: las afecta a todas. Sin el guardia
// por ejercicio, el calculo entero se cae, `malos` queda vacio y el mal
// dia deja de filtrarse — que es justo el fallo que esto venia a arreglar.
const d = (i, reps, peso) => ({
  fecha: ['2026-10-05','2026-10-12','2026-10-19','2026-10-26'][i],
  series: [1,2,3,4].map(() => ({ reps, peso, hecho: true }))
});
const conBasura = {
  // Por debajo del techo, por lo mismo que el fixture `sano`.
  'Peso muerto': [d(0,8,80), d(1,9,80), d(2,10,80), d(3,6,80)],
  'Press':       [d(2,10,60), d(3,6,60)],
  'Remo':        [d(2,10,50), d(3,5,50)],
  'Curl':        [d(2,10,12), d(3,5,12)],
  'Roto':        null
};
const conBasuraR = correr(conBasura, 'Peso muerto');
ok(!/descarga/.test(conBasuraR.card.linea.textContent),
   'el mal dia se sigue detectando pese al ejercicio podrido',
   'dice "' + conBasuraR.card.linea.textContent + '"');
ok(/4\u00d711/.test(conBasuraR.card.linea.textContent),
   'y el peso muerto sigue en sus 80, pidiendo una mas',
   'dice "' + conBasuraR.card.linea.textContent + '"');

ok(/catch\(e\)\{ esconderConsejo\(card\); apuntarFallo/.test(APP),
   'el try va dentro del bucle, una por tarjeta');
ok(/try\{ malos = diasMalos\(SERIES_DE\) \|\| \{\}; \}/.test(APP),
   'y los malos dias tambien van protegidos: se leen de TODO el historial');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
