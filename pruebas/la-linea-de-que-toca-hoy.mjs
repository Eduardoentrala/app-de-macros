// El motor que decide que toca hoy se prueba en `la-rutina-dice-que-toca-hoy`.
// Esto prueba lo OTRO, que es donde se rompen estas cosas: que lo que decide
// llegue a la tarjeta, con el texto bien, y que tocarlo rellene las series.
//
// Una version anterior de una pantalla parecida pintaba perfecto y no se
// repintaba nunca al abrir la app, asi que el consejo no aparecia el unico
// dia en que importaba. Eso no lo caza mirar el codigo.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'pantallas.css'), 'utf8');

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

// ---- Una tarjeta de mentira, con lo justo que toca el codigo de verdad ----
const elem = (clase) => {
  const at = {};
  return {
    className: clase, hidden: false, textContent: '', title: '', value: '',
    setAttribute: (k, v) => { at[k] = String(v); },
    getAttribute: (k) => (k in at ? at[k] : null),
    _at: at
  };
};
function tarjeta(nSeries) {
  const linea = elem('ex-toca');
  const preg = elem('ex-pregunta');
  preg.hidden = true;
  preg.innerHTML = '';
  // `nSeries` puede ser un numero -todas iguales- o una lista de
  // [reps, peso] por fila, para los ejercicios de peso mezclado.
  const def = Array.isArray(nSeries)
    ? nSeries : Array.from({ length: nSeries }, () => [null, null]);
  const filas = def.map(([reps, peso]) => {
    const a = elem('set-input'), b = elem('set-input');
    if (reps != null) a.value = String(reps);
    if (peso != null) b.value = String(peso);
    return { querySelectorAll: (s) => (s === '.set-input' ? [a, b] : []), _reps: a, _peso: b };
  });
  const at = {};
  return {
    linea, filas, preg, dataset: {},
    querySelector: (s) => (s === '.ex-toca' ? linea
                         : s === '.ex-pregunta' ? preg : null),
    querySelectorAll: (s) => (s === '.sets-table tr' ? filas : []),
    setAttribute: (k, v) => { at[k] = String(v); },
    getAttribute: (k) => (k in at ? at[k] : null)
  };
}

const SERIES_DE = {};
const SEMANAS = [];            // se le mete una fila cuando toca probarlo
let GASTO = 2500, META = 2600; // sin deficit por defecto
const ctx = new Function('SERIES_DE', 'SEMANAS', 'HOY', 'gastoEstimado',
                         'calDe', 'leerMetas', `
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
  ${fn('function ult2(')}
  ${fn('function semanaDeAguante(')}
  ${fn('function queTocaHoy(')}
  ${fn('function kg(')}
  ${APP.match(/  function deSerie.*/)[0]}
  ${APP.slice(APP.indexOf('  var LIBRA = '), APP.indexOf('  function volumenDeSerie('))}
  ${fn('function diasEn(')}
  ${fn('function serieX(')}
    ${fn('function pintarQueToca(')}
  ${fn('function aplicarQueToca(')}
  return { pintarQueToca, aplicarQueToca, kg, llaveEjercicio };`)(
  SERIES_DE, SEMANAS, new Date('2026-12-16T12:00:00'),
  () => ({ gasto: GASTO }), () => META, () => ({}));

const dia = (fecha, n, reps, peso) => ({
  fecha, series: Array.from({ length: n }, () => ({ reps, peso, hecho: true }))
});
const lunes = (i) => new Date(Date.UTC(2026, 9, 5) + i * 604800000).toISOString().slice(0, 10);
// POR LA LLAVE, Y LA DE VERDAD. El historial ya no se guarda bajo el
// nombre tal cual sino bajo su llave -sin mayusculas, acentos ni
// espacios-, asi que los casos de prueba tienen que dejarlo donde la app
// lo va a buscar. Se usa la que exporta el montaje, sacada del fichero:
// una copia escrita aqui se quedaria atras el dia que la llave cambie.
const LL = ctx.llaveEjercicio;
const poner = (nombre, dias) => { SERIES_DE[LL(nombre)] = dias; };

// ---------------------------------------------------------------
console.log('\nLos kilos como los escribe la gente');
ok(ctx.kg(62.5) === '62.5 kg', 'punto decimal, como en México', ctx.kg(62.5));
ok(ctx.kg(60) === '60 kg', 'y un entero sin decimales de adorno', ctx.kg(60));
ok(ctx.kg(2.5) === '2.5 kg', 'dos y medio', ctx.kg(2.5));

// ---------------------------------------------------------------
console.log('\nAntes del disco, la unica cosa que los datos no saben');
poner('Press banca', [
  dia(lunes(0), 4, 11, 55), dia(lunes(1), 4, 12, 55),
  dia(lunes(2), 4,  8, 60), dia(lunes(3), 4, 12, 60)
]);
let c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(c.preg.hidden === false, 'cuando toca disco, pregunta');
ok(c.linea.hidden === true, 'y la linea afirmativa no sale: o una o la otra');
ok(/quedaron reps/.test(c.preg.innerHTML), 'pregunta si le quedaron',
   c.preg.innerHTML);
ok(/data-q="si"/.test(c.preg.innerHTML) && /data-q="no"/.test(c.preg.innerHTML),
   'con las dos respuestas');
ok(Number(c.preg.getAttribute('data-si-peso')) === 62.5 &&
   Number(c.preg.getAttribute('data-si-reps')) === 8,
   'y los dos caminos ya resueltos: "si" es el disco',
   c.preg.getAttribute('data-si-peso') + ' / ' + c.preg.getAttribute('data-si-reps'));
ok(Number(c.preg.getAttribute('data-no-peso')) === 60 &&
   Number(c.preg.getAttribute('data-no-reps')) === 12,
   '"al limite" es repetir lo de la semana pasada',
   c.preg.getAttribute('data-no-peso') + ' / ' + c.preg.getAttribute('data-no-reps'));

console.log('\nContestar ES cumplirlo: no hay un segundo toque');
// La hoja de respuesta, igual que la arma el manejador.
const responder = (c, si) => ctx.aplicarQueToca(c, {
  getAttribute: (k) => c.preg.getAttribute(
    k === 'data-peso' ? (si ? 'data-si-peso' : 'data-no-peso')
                      : (si ? 'data-si-reps' : 'data-no-reps')),
  set hidden(v) { c.preg.hidden = v; }
});

responder(c, true);
ok(c.filas.every(f => Number(f._peso.value) === 62.5),
   '"si" deja las cuatro series a 62,5', c.filas.map(f => f._peso.value).join(', '));
ok(c.filas.every(f => Number(f._reps.value) === 8),
   'y a 8 repeticiones', c.filas.map(f => f._reps.value).join(', '));
ok(c.preg.hidden === true, 'y la pregunta se va');
ok(c.getAttribute('data-tocado') === '1',
   'la tarjeta queda marcada, para que el porcentaje vuelva a comparar');

const c3 = tarjeta(4);
ctx.pintarQueToca(c3, 'Press banca', null);
responder(c3, false);
ok(c3.filas.every(f => Number(f._peso.value) === 60),
   '"al limite" repite los 60, sin disco', c3.filas.map(f => f._peso.value).join(', '));
ok(c3.filas.every(f => Number(f._reps.value) === 12),
   'con las mismas 12 repeticiones', c3.filas.map(f => f._reps.value).join(', '));

console.log('\nY ya no vuelve a salir ese dia');
const c2 = tarjeta(4);
c2.setAttribute('data-tocado', '1');
ctx.pintarQueToca(c2, 'Press banca', null);
ok(c2.linea.hidden === true,
   'lo que se escribio hoy manda sobre el consejo');

// ---------------------------------------------------------------
console.log('\nUna repeticion mas');
poner('Curl', [dia(lunes(0), 3, 9, 12), dia(lunes(1), 3, 10, 12)]);
c = tarjeta(3);
ctx.pintarQueToca(c, 'Curl', null);
// EN LAS TRES, Y QUE SE VEA. «11 reps» no decía en cuántas series, y lo
// preguntó quien hizo la app mirando su propia pantalla. Siempre fueron
// todas: `comoTrabajo` mide la peor serie y tocar la línea rellena todas
// las filas. Ahora se dice en la notación del gimnasio.
ok(/3\u00d711/.test(c.linea.textContent),
   'dice 3\u00d711: once repeticiones en las TRES series', c.linea.textContent);
ok(!/reps/.test(c.linea.textContent),
   'y ya no dice «reps» a secas, que era lo ambiguo', c.linea.textContent);
ok(/12 kg/.test(c.linea.textContent), 'al mismo peso', c.linea.textContent);

console.log('\nSin lastre no se nombra un peso que no hay');
poner('Dominadas', [dia(lunes(0), 4, 8, 0), dia(lunes(1), 4, 9, 0)]);
c = tarjeta(4);
ctx.pintarQueToca(c, 'Dominadas', null);
ok(/4\u00d710/.test(c.linea.textContent),
   'cuatro series de diez, porque cuatro son las que hace', c.linea.textContent);
ok(!/kg/.test(c.linea.textContent), 'y ni una palabra de kilos', c.linea.textContent);

// CON UNA SOLA SERIE NO SE ESCRIBE «1×10», que no lo dice nadie.
poner('Plancha', [dia(lunes(0), 1, 9, 0), dia(lunes(1), 1, 10, 0)]);
c = tarjeta(1);
ctx.pintarQueToca(c, 'Plancha', null);
ok(/11 reps/.test(c.linea.textContent) && !/\u00d7/.test(c.linea.textContent),
   'con una sola serie se dice «11 reps» y no «1\u00d711»', c.linea.textContent);

// ---------------------------------------------------------------
console.log('\nArrancar demasiado pesado se ve en la tarjeta');
// Tres semanas perdiendo seis reps de la primera serie a la ultima.
SERIES_DE[LL('Press inclinado')] = [0, 1, 2].map((i) => ({
  fecha: lunes(i),
  series: [12, 10, 8, 6].map((n) => ({ reps: n, peso: 60, hecho: true }))
}));
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press inclinado', null);
ok(c.preg.hidden === true, 'aqui no se pregunta nada: no toca disco');
ok(/^\u2193 /.test(c.linea.textContent),
   'la flecha va hacia ABAJO, que es lo que dice', c.linea.textContent);
ok(/57\.5 kg/.test(c.linea.textContent), 'un paso menos', c.linea.textContent);
ok(/\bbaja\b/.test(c.linea.className),
   'y no se pinta como una subida', c.linea.className);
ok(/perdiendo 6 reps/.test(c.linea.title),
   'el porque esta a un toque largo', c.linea.title);

console.log('\nY una tarjeta que ya pregunto no se queda preguntando');
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(c.preg.hidden === false, 'primero pregunta');
ctx.pintarQueToca(c, 'Curl', null);
ok(c.preg.hidden === true, 'y al repintar otro ejercicio, se va');
ok(c.linea.hidden === false, 'y vuelve la linea', c.linea.textContent);

console.log('\nLa descarga se distingue de un vistazo');
poner('Sentadilla', [
  dia(lunes(0), 4, 10, 100), dia(lunes(1), 4, 10, 100),
  dia(lunes(2), 4, 10, 100), dia(lunes(3), 4, 10, 100)
]);
c = tarjeta(4);
ctx.pintarQueToca(c, 'Sentadilla', null);
ok(/descarga/.test(c.linea.textContent), 'lo dice con esa palabra', c.linea.textContent);
ok(/90 kg/.test(c.linea.textContent), 'y el peso de la semana', c.linea.textContent);
ok(/\bbaja\b/.test(c.linea.className),
   'y va en otro color: dice lo contrario que las demas', c.linea.className);
ok(/3 semanas sin subir/.test(c.linea.title),
   'el porque esta a un toque largo', c.linea.title);

console.log('\nCuando no hay consejo no hay linea');
poner('Estreno', []);
c = tarjeta(3);
c.linea.hidden = false;
ctx.pintarQueToca(c, 'Estreno', null);
ok(c.linea.hidden === true, 'un ejercicio sin historial no ensena nada');
c = tarjeta(3);
c.linea.hidden = false;
ctx.pintarQueToca(c, 'Uno que no existe', null);
ok(c.linea.hidden === true, 'y uno que no esta en el historial, tampoco');

// ---------------------------------------------------------------
// ---------------------------------------------------------------
console.log('\nUna semana mala no es semana de subir peso');
// El cierre del lunes 14, contestado "energia baja". Hoy es miercoles 16.
const cierre = (campos) => {
  SEMANAS.length = 0;
  SEMANAS.push(Object.assign({ semana: '2026-12-14', hambre: 3, energia: 3, sueno: 3 }, campos));
};
poner('Press banca', [
  dia(lunes(0), 4, 11, 55), dia(lunes(1), 4, 12, 55),
  dia(lunes(2), 4,  8, 60), dia(lunes(3), 4, 12, 60)
]);

cierre({ energia: 2 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(/^= /.test(c.linea.textContent), 'con energia baja no le pone el disco',
   c.linea.textContent);
ok(/60 kg/.test(c.linea.textContent) && !/62,5/.test(c.linea.textContent),
   'repite los 60 de la semana pasada', c.linea.textContent);
ok(/\bigual\b/.test(c.linea.className),
   'y no se pinta ni como subida ni como descarga', c.linea.className);
ok(/62\.5 kg/.test(c.linea.title) && /energia baja/.test(c.linea.title),
   'pero dice lo que le tocaba y por que no', c.linea.title);

cierre({ sueno: 1 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(/^= /.test(c.linea.textContent), 'dormir muy mal frena igual', c.linea.textContent);
ok(/dormiste mal/.test(c.linea.title), 'y lo dice', c.linea.title);

console.log('\nY una semana buena no frena nada');
cierre({ energia: 4, sueno: 5, hambre: 2 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(c.preg.hidden === false, 'con todo bien, pasa a la pregunta del disco');

console.log('\nEl hambre sola solo frena a quien esta recortando');
cierre({ hambre: 5 });
META = 2600; GASTO = 2500;                 // comiendo por encima del gasto
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(c.preg.hidden === false,
   'hambre alta sin deficit no frena: es otra cosa');
META = 2000; GASTO = 2500;                 // y ahora si, 500 por debajo
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(/^= /.test(c.linea.textContent),
   'hambre alta EN deficit si frena', c.linea.textContent);
ok(/deficit/.test(c.linea.title), 'y lo dice', c.linea.title);
META = 2600; GASTO = 2500;

console.log('\nUn cierre viejo no habla de esta semana');
cierre({ semana: '2026-11-30', energia: 1 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(c.preg.hidden === false,
   'una mala semana de hace dos semanas ya no frena nada');
SEMANAS.length = 0;

console.log('\nY el freno NO se come la descarga');
// Tres semanas atorado Y una semana mala: lo que toca es bajar, no repetir.
poner('Sentadilla', [
  dia(lunes(0), 4, 10, 100), dia(lunes(1), 4, 10, 100),
  dia(lunes(2), 4, 10, 100), dia(lunes(3), 4, 10, 100)
]);
cierre({ energia: 1, sueno: 1 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Sentadilla', null);
ok(/descarga/.test(c.linea.textContent),
   'tres semanas atorado manda sobre el freno de la semana',
   c.linea.textContent);
SEMANAS.length = 0;

console.log('\nY sin cierres no frena nada');
poner('Press banca', [
  dia(lunes(0), 4, 11, 55), dia(lunes(1), 4, 12, 55),
  dia(lunes(2), 4,  8, 60), dia(lunes(3), 4, 12, 60)
]);
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca', null);
ok(c.preg.hidden === false,
   'quien nunca ha hecho un cierre progresa igual');

console.log('\nY que siga enchufado donde importa');
ok(/pintarQueToca\(card, nombre, malos\);/.test(APP),
   'ponerReferencias lo pinta: es lo que corre al abrir la app y al cargar');
// UNA vez por pasada y no una por tarjeta: `diasMalos` mira todo el
// historial, asi que llamarlo dentro del bucle seria el mismo calculo
// repetido una vez por ejercicio. Va dentro de un try —ver
// `el-consejo-nunca-tumba-la-rutina`— pero sigue estando fuera del bucle.
ok(/malos = diasMalos\(SERIES_DE\)/.test(APP),
   'los malos dias se calculan con todo el historial');
// Dentro de `ponerReferencias` y no en todo app.js: ese `forEach` sobre
// las tarjetas sale cinco veces en el fichero, y la primera esta muy por
// encima de esto. Medir con indexOf a lo bruto comparaba con otra.
const PR = fn('function ponerReferencias(');
ok(PR.indexOf('diasMalos(SERIES_DE)') > -1 &&
   PR.indexOf('diasMalos(SERIES_DE)') < PR.indexOf('.forEach('),
   'y UNA vez por pasada, antes del bucle de tarjetas');
ok((PR.match(/diasMalos\(/g) || []).length === 1,
   'una sola llamada, no una por ejercicio');
ok(/class="ex-pregunta" hidden/.test(APP) &&
   (APP.match(/class="ex-pregunta" hidden/g) || []).length === 1,
   'la pregunta nace con hueco en la única plantilla de tarjeta',
   'hay ' + (APP.match(/class="ex-pregunta" hidden/g) || []).length);
ok(/closest\('\.ex-pregunta button'\)/.test(APP),
   'y hay un manejador para contestarla');
ok(/\.ex-toca/.test(APP) && /closest\('\.ex-toca'\)/.test(APP),
   'y hay un manejador para el toque');
ok(/class="ex-toca" hidden/.test(APP),
   'la tarjeta nace con el hueco, oculto');
ok((APP.match(/class="ex-toca" hidden/g) || []).length === 1,
   'y solo hay una plantilla: con dos, a una se le olvidaban cosas',
   'hay ' + (APP.match(/class="ex-toca" hidden/g) || []).length);

console.log('\nY el estilo');
ok(/\.ex-toca\{/.test(CSS), 'tiene estilo propio');
ok(/\.ex-toca\.baja\{/.test(CSS), 'y la descarga el suyo');
ok(/\.ex-pregunta\{/.test(CSS), 'la pregunta tiene el suyo');
ok(/prefers-reduced-motion/.test(CSS.slice(CSS.indexOf('.ex-toca{'))),
   'y respeta a quien pidio menos movimiento');

console.log('\nSOLO LAS SERIES DE LAS QUE HABLA');
// LAS DOMINADAS REALES DE ESTE SENOR: dos al peso del cuerpo y dos con
// diez kilos de lastre. El consejo sale de las dos con lastre —
// `comoTrabajo` mira el peso tope— y rellenar las cuatro le pondria peso
// a las de peso corporal, que es cambiarle el ejercicio.
//
// Lo vio el en el gimnasio, a mitad de serie, y lo dijo exacto: «imagino
// que solo bajo al que tiene kilos y las otras dos las mantengo igual».
{
  const seis = (f) => ({ fecha: f, series: [
    { reps: 12, peso: 0,  hecho: true }, { reps: 15, peso: 0,  hecho: true },
    { reps: 6,  peso: 10, hecho: true }, { reps: 6,  peso: 10, hecho: true }] });
  poner('Dominadas', ['2026-08-27','2026-10-15','2026-11-12','2026-12-02','2026-12-08'].map(seis));
  c = tarjeta([[12, 0], [15, 0], [6, 10], [6, 10]]);
  ctx.pintarQueToca(c, 'Dominadas', null);
  ok(/descarga/.test(c.linea.textContent),
     'cinco sesiones clavadas: le toca descarga', c.linea.textContent);
  ok(c.linea.getAttribute('data-desde') === '10',
     'y la linea sabe que habla de las series de 10 kg',
     c.linea.getAttribute('data-desde'));

  ctx.aplicarQueToca(c, c.linea);
  const tras = c.filas.map((f) => f._reps.value + 'x' + f._peso.value);
  ok(tras[0] === '12x0' && tras[1] === '15x0',
     'las dos de peso corporal se quedan como estaban: ' + tras.slice(0, 2).join(', '));
  ok(tras[2] === tras[3] && /x9$/.test(tras[2]),
     'y solo las dos con lastre bajan a 9 kg: ' + tras.slice(2).join(', '));
}

// Y LA PREGUNTA IGUAL, que es el otro camino por el que se rellenan
// series. Contestar es cumplirlo, asi que si contestar le pone peso a las
// series de peso corporal el fallo es el mismo por otra puerta.
{
  const mix = (f, reps, peso) => ({ fecha: f, series: [
    { reps: 14, peso: 0, hecho: true },
    { reps: reps, peso: peso, hecho: true },
    { reps: reps, peso: peso, hecho: true }] });
  // Sube de 50 a 60 y ahi aprende el rango (8 abajo, 12 arriba); al
  // cerrarlo arriba toca disco, y entonces pregunta.
  poner('Remo mixto', [mix(lunes(0), 12, 50), mix(lunes(1), 8, 60),
                       mix(lunes(2), 10, 60), mix(lunes(3), 12, 60)]);
  c = tarjeta([[14, 0], [12, 60], [12, 60]]);
  ctx.pintarQueToca(c, 'Remo mixto', null);
  ok(c.preg.hidden === false, 'cerro el rango: pregunta', c.linea.textContent);
  ok(c.preg.getAttribute('data-desde') === '60',
     'y la pregunta sabe de que peso habla', c.preg.getAttribute('data-desde'));

  // Se contesta «si» por el mismo camino que el manejador de la app.
  const si = {
    getAttribute: (k) => (k === 'data-desde' ? c.preg.getAttribute('data-desde')
                        : k === 'data-peso' ? c.preg.getAttribute('data-si-peso')
                        : c.preg.getAttribute('data-si-reps')),
    set hidden(v) { c.preg.hidden = v; }
  };
  ctx.aplicarQueToca(c, si);
  ok(Number(c.filas[0]._peso.value) === 0 && Number(c.filas[0]._reps.value) === 14,
     'la serie de peso corporal no se entera de la pregunta',
     c.filas[0]._reps.value + 'x' + c.filas[0]._peso.value);
  ok(Number(c.filas[1]._peso.value) === 62.5 && Number(c.filas[2]._peso.value) === 62.5,
     'y las dos de 60 suben a 62,5',
     c.filas.map((f) => f._reps.value + 'x' + f._peso.value).join(', '));

  // Esto de arriba ejecuta `aplicarQueToca`, pero el objeto con cara de
  // boton lo construye el manejador del click, que vive dentro de un
  // addEventListener y no se puede sacar a trozos. Asi que ese eslabon se
  // mira en el texto: es la unica linea del fichero que no se ejecuta aqui.
  ok(/if\(k === 'data-desde'\) return pre\.getAttribute\('data-desde'\);/.test(APP),
     'y el manejador del click le pasa el peso a la pregunta');
}

// Y con peso uniforme se rellena todo, que es lo de siempre.
{
  poner('Curl', [dia(lunes(0), 3, 9, 12), dia(lunes(1), 3, 10, 12)]);
  c = tarjeta([[10, 12], [10, 12], [10, 12]]);
  ctx.pintarQueToca(c, 'Curl', null);
  ctx.aplicarQueToca(c, c.linea);
  // Con `==` y no `===`: la app escribe numeros en `.value`, no texto.
  ok(c.filas.every((f) => Number(f._reps.value) === 11 && Number(f._peso.value) === 12),
     'las tres filas se rellenan igual cuando todas van al mismo peso',
     c.filas.map((f) => f._reps.value + 'x' + f._peso.value).join(', '));
}

// Y si los pesos ya no cuadran —alguien los toco despues de pintar— se
// rellenan todas, que es mejor que no hacer nada cuando acaban de tocar
// la linea a proposito.
{
  poner('Remo', [dia(lunes(0), 3, 9, 20), dia(lunes(1), 3, 10, 20)]);
  c = tarjeta([[10, 20], [10, 20], [10, 20]]);
  ctx.pintarQueToca(c, 'Remo', null);
  c.filas.forEach((f) => { f._peso.value = '33'; });   // los cambio a mano
  ctx.aplicarQueToca(c, c.linea);
  ok(c.filas.every((f) => Number(f._reps.value) === 11 && Number(f._peso.value) === 20),
     'sin ninguna fila en ese peso se rellenan todas',
     c.filas.map((f) => f._reps.value + 'x' + f._peso.value).join(', '));
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
