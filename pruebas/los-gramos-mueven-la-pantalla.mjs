// Tecleó 150 de proteína y la pantalla se quedó a medias.
//
// Abajo, donde salen los tres gramos, decía «Son 1.820 calorías al día»;
// arriba seguía todo en 1.900: el número grande, la tira de «pasaría a
// comer» y hasta la frase «es lo que ya come». La misma pantalla contaba
// dos cosas distintas a la vez.
//
// Y EL BOTÓN DE GUARDAR ERA PEOR. Lo apagaba `pintarCaloriasNuevas`
// comparando el número GRANDE con el que ya come, y ese número no se movía
// al teclear gramos: 1.900 contra 1.900, botón apagado. O sea que la forma
// nueva de ajustar —la que existe para poder decir «a esta persona, 200 de
// carbos», que es lo que hace falta con una diabetes— no se podía guardar
// si no se tocaba también el número de arriba.
//
// Esta prueba EJECUTA `pintarGramos` con un DOM de mentira. Mirar cómo
// está escrita no habría servido: la línea que faltaba no era una línea
// mal puesta, era una línea que no estaba.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP  = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) return null;
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  return null;
}
const sinC = (s) => String(s || '').replace(/^[ \t]*\/\/.*$/gm, '');

// ------------------------------------------------------------------
// La pantalla de mentira: cuatro campos, una caja y un botón.
// ------------------------------------------------------------------
function pantalla(opciones) {
  const o = opciones || {};
  const els = {
    acCal:       { value: o.cal != null ? o.cal : 1900 },
    acP:         { value: o.P },
    acC:         { value: o.C },
    acG:         { value: o.G },
    acGramosCal: { textContent: '' },
    acGramosOjo: { hidden: true, textContent: '' },
    acDespues:   { innerHTML: '' },
    acGuardar:   { disabled: null }
  };

  const fuente =
    sinC(fn('function pintarGramos(){')) + ';' +
    sinC(fn('function pintarDespues(r, igual, nota){')) + ';' +
    sinC(fn('function noSePuede(txt){')) + ';' +
    'return pintarGramos;';

  const pintar = new Function(
    'document', 'CAL_DE', 'CAL_CONDS', 'MODO_GRAMOS', 'mil', 'escapar',
    'topesPasados', 'tiraDeMetas', fuente
  )(
    { getElementById: (id) => els[id] },
    // Lo que come su mamá hoy, que es el caso de la captura.
    { id: 1, P: 170, C: 179, G: 56, cal: 1900 },
    o.conds || [],
    o.modo !== false,
    (n) => String(n),
    (t) => String(t),
    () => [],                       // los topes de salud tienen su prueba
    () => '<TIRA>'                  // si alguien la vuelve a meter, se ve
  );

  pintar();
  return els;
}

// ------------------------------------------------------------------
console.log('\nEl número grande sigue a los gramos');
{
  const p = pantalla({ P: 150, C: 179, G: 56 });
  ok(Number(p.acCal.value) === 1820,
     'teclear 150 de proteína mueve el 1.900 a 1.820',
     '150·4 + 179·4 + 56·9 = 1.820. Se quedó en: ' + p.acCal.value);
  ok(/1820/.test(p.acGramosCal.textContent),
     'y la línea de abajo dice lo mismo que el número grande',
     'dos sitios con la misma suma no pueden discrepar: ' +
     p.acGramosCal.textContent);
}

// ------------------------------------------------------------------
console.log('\nY se puede guardar, que era lo que no se podía');
{
  const p = pantalla({ P: 150, C: 179, G: 56 });
  ok(p.acGuardar.disabled === false,
     'con un gramo movido, el botón se enciende',
     'ESTE es el fallo que se vio: el botón miraba el número grande, que no ' +
     'se movía,\n         así que teclear solo gramos no se podía guardar');
  ok(/150/.test(p.acDespues.innerHTML) && /170/.test(p.acDespues.innerHTML),
     'y se dice qué se mueve, de cuánto a cuánto',
     'Salió: ' + p.acDespues.innerHTML);
  ok(/80/.test(p.acDespues.innerHTML),
     'y cuántas calorías son de diferencia',
     '1.900 − 1.820 = 80. Salió: ' + p.acDespues.innerHTML);
}

// ------------------------------------------------------------------
console.log('\nY sin mover nada, no hay nada que guardar');
{
  const p = pantalla({ P: 170, C: 179, G: 56 });
  ok(p.acGuardar.disabled === true,
     'los mismos tres gramos dejan el botón apagado');
  ok(/ya come/.test(p.acDespues.innerHTML),
     'y lo dice con palabras', p.acDespues.innerHTML);
}

// ------------------------------------------------------------------
console.log('\nMismas calorías no es mismo plato');
{
  // 9 g menos de carbo y 4 más de grasa: 1.900 las dos veces. Es el
  // cambio que hace falta con una diabetes, y el que un `cal === cal`
  // habría dado por «no has tocado nada».
  const p = pantalla({ P: 170, C: 170, G: 60 });
  ok(Number(p.acCal.value) === 1900, 'la suma no se mueve');
  ok(p.acGuardar.disabled === false,
     'y aun así se puede guardar',
     'repartir las mismas calorías distinto es el cambio que pide una ' +
     'enfermedad');
  ok(/repartidas distinto/.test(p.acDespues.innerHTML),
     'y se dice que es un reparto, no una subida', p.acDespues.innerHTML);
}

// ------------------------------------------------------------------
console.log('\nLo que la base va a rechazar se dice antes de pulsar');
{
  const bajo = pantalla({ P: 50, C: 50, G: 20 });   // 580
  ok(bajo.acGuardar.disabled === true, 'por debajo de 800 no se deja pulsar');
  ok(/800/.test(bajo.acDespues.innerHTML) && /6000/.test(bajo.acDespues.innerHTML),
     'y se dice entre qué dos números tiene que ir', bajo.acDespues.innerHTML);

  const alto = pantalla({ P: 700, C: 179, G: 56 });
  ok(alto.acGuardar.disabled === true,
     'y 700 g de proteína tampoco',
     'la columna acepta 600; dejar pulsar es cambiar una frase por un error ' +
     'de Postgres');
  ok(/600/.test(alto.acDespues.innerHTML), 'diciendo cuál es el tope',
     alto.acDespues.innerHTML);
}

// ------------------------------------------------------------------
console.log('\nY con el número grande al mando, esto no se mete');
{
  const p = pantalla({ P: 150, C: 179, G: 56, cal: 1900, modo: false });
  ok(Number(p.acCal.value) === 1900,
     'no le toca el número a quien lo está tecleando',
     'si lo tocara, escribir 2.100 se volvería contra uno a media cifra');
  ok(p.acGuardar.disabled === null,
     'ni decide por el otro camino quién puede guardar',
     'ese lo decide pintarCaloriasNuevas, que es quien mira ese número');
  ok(/1820/.test(p.acGramosCal.textContent),
     'pero la línea de los gramos sigue diciendo su suma',
     'es lo único que esta función hacía antes, y sigue haciéndolo');
}

// ------------------------------------------------------------------
console.log('\nY no se repite lo que ya está en pantalla');
{
  const p = pantalla({ P: 150, C: 179, G: 56 });
  ok(!/<TIRA>/.test(p.acDespues.innerHTML),
     'la caja de abajo no vuelve a pintar las cuatro casillas de arriba',
     'había dos tiras iguales, «Come ahora» y «Pasaría a comer», con los ' +
     'mismos rótulos:\n         para ver qué cambiaba había que comparar ' +
     'ocho números a ojo');
  // El rótulo, no la palabra: el comentario que cuenta por qué se quitó la
  // nombra, y tiene que poder seguir nombrándola.
  ok(!/section-label">Pasar/.test(HTML),
     'y el rótulo tampoco está ya en la pantalla',
     'la tira se fue y su título se quedaba solo encima del hueco');
  ok(/id="acDespues"/.test(HTML),
     'pero el hueco sigue, que ahí va lo que cambia');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal\n');
process.exit(fallan ? 1 : 0);
