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
  const filas = Array.from({ length: nSeries }, () => {
    const a = elem('set-input'), b = elem('set-input');
    return { querySelectorAll: (s) => (s === '.set-input' ? [a, b] : []), _reps: a, _peso: b };
  });
  const at = {};
  return {
    linea, filas,
    querySelector: (s) => (s === '.ex-toca' ? linea : null),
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
  ${fn('function seriesQueCuentan(')}
  ${fn('function comoTrabajo(')}
  ${fn('function cuantoSube(')}
  ${fn('function rangoAprendido(')}
  ${fn('function semanasSinSubir(')}
  ${fn('function fechaDe(')}
  ${fn('function semanaDeAguante(')}
  ${fn('function queTocaHoy(')}
  ${fn('function kg(')}
  ${fn('function pintarQueToca(')}
  ${fn('function aplicarQueToca(')}
  return { pintarQueToca, aplicarQueToca, kg };`)(
  SERIES_DE, SEMANAS, new Date('2026-12-16T12:00:00'),
  () => ({ gasto: GASTO }), () => META, () => ({}));

const dia = (fecha, n, reps, peso) => ({
  fecha, series: Array.from({ length: n }, () => ({ reps, peso, hecho: true }))
});
const lunes = (i) => new Date(Date.UTC(2026, 9, 5) + i * 604800000).toISOString().slice(0, 10);
const poner = (nombre, dias) => { SERIES_DE[nombre] = dias; };

// ---------------------------------------------------------------
console.log('\nLos kilos como los escribe la gente');
ok(ctx.kg(62.5) === '62,5 kg', 'coma decimal, no punto', ctx.kg(62.5));
ok(ctx.kg(60) === '60 kg', 'y un entero sin decimales de adorno', ctx.kg(60));
ok(ctx.kg(2.5) === '2,5 kg', 'dos y medio', ctx.kg(2.5));

// ---------------------------------------------------------------
console.log('\nSubir de peso');
poner('Press banca', [
  dia(lunes(0), 4, 11, 55), dia(lunes(1), 4, 12, 55),
  dia(lunes(2), 4,  8, 60), dia(lunes(3), 4, 12, 60)
]);
let c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca');
ok(c.linea.hidden === false, 'la linea se ve');
ok(/62,5 kg/.test(c.linea.textContent), 'y dice los 62,5 kg', c.linea.textContent);
ok(/8 reps/.test(c.linea.textContent), 'y las 8 reps del suelo de su rango', c.linea.textContent);
ok(c.linea.className === 'ex-toca', 'en gris, sin el ambar de la descarga', c.linea.className);
ok(Number(c.linea.getAttribute('data-peso')) === 62.5 &&
   Number(c.linea.getAttribute('data-reps')) === 8,
   'y se lleva los numeros consigo para cuando la toquen');

console.log('\nY tocarla rellena las series');
ctx.aplicarQueToca(c, c.linea);
ok(c.filas.every(f => Number(f._peso.value) === 62.5),
   'las cuatro series quedan a 62,5', c.filas.map(f => f._peso.value).join(', '));
ok(c.filas.every(f => Number(f._reps.value) === 8),
   'y a 8 repeticiones', c.filas.map(f => f._reps.value).join(', '));
ok(c.linea.hidden === true, 'y la linea se quita de en medio');
ok(c.getAttribute('data-tocado') === '1',
   'la tarjeta queda marcada, para que el porcentaje vuelva a comparar');

console.log('\nY ya no vuelve a salir ese dia');
const c2 = tarjeta(4);
c2.setAttribute('data-tocado', '1');
ctx.pintarQueToca(c2, 'Press banca');
ok(c2.linea.hidden === true,
   'lo que se escribio hoy manda sobre el consejo');

// ---------------------------------------------------------------
console.log('\nUna repeticion mas');
poner('Curl', [dia(lunes(0), 3, 9, 12), dia(lunes(1), 3, 10, 12)]);
c = tarjeta(3);
ctx.pintarQueToca(c, 'Curl');
ok(/11 reps/.test(c.linea.textContent), 'dice once repeticiones', c.linea.textContent);
ok(/12 kg/.test(c.linea.textContent), 'al mismo peso', c.linea.textContent);

console.log('\nSin lastre no se nombra un peso que no hay');
poner('Dominadas', [dia(lunes(0), 4, 8, 0), dia(lunes(1), 4, 9, 0)]);
c = tarjeta(4);
ctx.pintarQueToca(c, 'Dominadas');
ok(/10 reps/.test(c.linea.textContent), 'diez repeticiones', c.linea.textContent);
ok(!/kg/.test(c.linea.textContent), 'y ni una palabra de kilos', c.linea.textContent);

// ---------------------------------------------------------------
console.log('\nLa descarga se distingue de un vistazo');
poner('Sentadilla', [
  dia(lunes(0), 4, 10, 100), dia(lunes(1), 4, 10, 100),
  dia(lunes(2), 4, 10, 100), dia(lunes(3), 4, 10, 100)
]);
c = tarjeta(4);
ctx.pintarQueToca(c, 'Sentadilla');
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
ctx.pintarQueToca(c, 'Estreno');
ok(c.linea.hidden === true, 'un ejercicio sin historial no ensena nada');
c = tarjeta(3);
c.linea.hidden = false;
ctx.pintarQueToca(c, 'Uno que no existe');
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
ctx.pintarQueToca(c, 'Press banca');
ok(/^= /.test(c.linea.textContent), 'con energia baja no le pone el disco',
   c.linea.textContent);
ok(/60 kg/.test(c.linea.textContent) && !/62,5/.test(c.linea.textContent),
   'repite los 60 de la semana pasada', c.linea.textContent);
ok(/\bigual\b/.test(c.linea.className),
   'y no se pinta ni como subida ni como descarga', c.linea.className);
ok(/62,5 kg/.test(c.linea.title) && /energia baja/.test(c.linea.title),
   'pero dice lo que le tocaba y por que no', c.linea.title);

cierre({ sueno: 1 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca');
ok(/^= /.test(c.linea.textContent), 'dormir muy mal frena igual', c.linea.textContent);
ok(/dormiste mal/.test(c.linea.title), 'y lo dice', c.linea.title);

console.log('\nY una semana buena no frena nada');
cierre({ energia: 4, sueno: 5, hambre: 2 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca');
ok(/62,5 kg/.test(c.linea.textContent), 'con todo bien, disco',
   c.linea.textContent);

console.log('\nEl hambre sola solo frena a quien esta recortando');
cierre({ hambre: 5 });
META = 2600; GASTO = 2500;                 // comiendo por encima del gasto
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca');
ok(/62,5 kg/.test(c.linea.textContent),
   'hambre alta sin deficit no frena: es otra cosa', c.linea.textContent);
META = 2000; GASTO = 2500;                 // y ahora si, 500 por debajo
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca');
ok(/^= /.test(c.linea.textContent),
   'hambre alta EN deficit si frena', c.linea.textContent);
ok(/deficit/.test(c.linea.title), 'y lo dice', c.linea.title);
META = 2600; GASTO = 2500;

console.log('\nUn cierre viejo no habla de esta semana');
cierre({ semana: '2026-11-30', energia: 1 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Press banca');
ok(/62,5 kg/.test(c.linea.textContent),
   'una mala semana de hace dos semanas ya no frena nada', c.linea.textContent);
SEMANAS.length = 0;

console.log('\nY el freno NO se come la descarga');
// Tres semanas atorado Y una semana mala: lo que toca es bajar, no repetir.
poner('Sentadilla', [
  dia(lunes(0), 4, 10, 100), dia(lunes(1), 4, 10, 100),
  dia(lunes(2), 4, 10, 100), dia(lunes(3), 4, 10, 100)
]);
cierre({ energia: 1, sueno: 1 });
c = tarjeta(4);
ctx.pintarQueToca(c, 'Sentadilla');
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
ctx.pintarQueToca(c, 'Press banca');
ok(/62,5 kg/.test(c.linea.textContent),
   'quien nunca ha hecho un cierre progresa igual', c.linea.textContent);

console.log('\nY que siga enchufado donde importa');
ok(/pintarQueToca\(card, nombre\);/.test(APP),
   'ponerReferencias lo pinta: es lo que corre al abrir la app y al cargar');
ok(/\.ex-toca/.test(APP) && /closest\('\.ex-toca'\)/.test(APP),
   'y hay un manejador para el toque');
ok(/class="ex-toca" hidden/.test(APP),
   'la tarjeta nace con el hueco, oculto');
ok((APP.match(/class="ex-toca" hidden/g) || []).length === 2,
   'en los DOS sitios que construyen tarjeta, no solo en uno',
   'hay ' + (APP.match(/class="ex-toca" hidden/g) || []).length);

console.log('\nY el estilo');
ok(/\.ex-toca\{/.test(CSS), 'tiene estilo propio');
ok(/\.ex-toca\.baja\{/.test(CSS), 'y la descarga el suyo');
ok(/prefers-reduced-motion/.test(CSS.slice(CSS.indexOf('.ex-toca{'))),
   'y respeta a quien pidio menos movimiento');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
