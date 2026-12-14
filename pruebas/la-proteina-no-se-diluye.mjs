// El cierre de los lunes le quitaba proteina a quien le bajaba calorias.
//
// `aplicarCaloriasNuevas` escalaba los tres macros por el mismo factor:
//
//     var f = nuevas / antes;
//     var P = Math.round(m.P * f), C = ..., G = ...;
//
// Asi que cada recorte del lunes recortaba la proteina en la misma
// proporcion. Y el prompt del propio cierre le dice a la IA, literalmente,
// "no aprietes nunca con la proteina corta, que eso es adelgazar perdiendo
// musculo": la IA obedecia y el codigo se la quitaba despues.
//
// Medido en una cuenta real el 14-dic-2026: de 2.253 a 2.046 calorias en
// tres meses dejaron 162 g de proteina en 147 -de 2,00 g/kg a 1,79- mientras
// la persona ganaba un kilo. Los otros tres perfiles de la misma base
// seguian en 2,00 g/kg clavado, por la unica razon de que a ellos la IA no
// les habia ajustado nada todavia.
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

// El reparto de verdad, sacado de app.js y ejecutado. No una copia.
const { repartir } = new Function(`
  ${fn('function repartirSinTocarProteina(')}
  return { repartir: repartirSinTocarProteina };`)();

const cal = (m) => m.P * 4 + m.C * 4 + m.G * 9;

// ---------------------------------------------------------------
console.log('\nLo que paso de verdad: tres meses de cierres');
// Sus macros al registrarse: 81 kg, 2 g/kg, 2.253 cal.
const INICIO = { P: 162, C: 260, G: 63 };
ok(Math.abs(cal(INICIO) - 2253) <= 12,
   'el punto de partida son sus 2.253 cal', 'son ' + cal(INICIO));

// La cadena real de la tabla `chequeos_semanales`, en orden.
const CIERRES = [2100, 2000, 1850, 1950, 2047, 2046];
let viejo = { ...INICIO }, nuevo = { ...INICIO };
for (const c of CIERRES) {
  // Lo que hacia antes: los tres por el mismo factor.
  const f = c / cal(viejo);
  viejo = { P: Math.round(viejo.P * f), C: Math.round(viejo.C * f), G: Math.round(viejo.G * f) };
  // Lo que hace ahora.
  nuevo = repartir(nuevo, c);
}

ok(viejo.P <= 150,
   'ANTES: seis cierres le dejaban la proteina por debajo de 150 g',
   'quedaba en ' + viejo.P + ' g');
ok(nuevo.P === INICIO.P,
   'AHORA: los mismos seis cierres no le tocan un gramo de proteina',
   'quedo en ' + nuevo.P + ' g, esperaba ' + INICIO.P);

// 82 kg es lo que pesaba el 14-dic-2026.
const PESO = 82;
ok(viejo.P / PESO < 1.85,
   'ANTES: acababa por debajo de 1,85 g/kg sin que nadie lo decidiera',
   (viejo.P / PESO).toFixed(2) + ' g/kg');
ok(nuevo.P / PESO >= 1.95,
   'AHORA: se queda en 2 g/kg', (nuevo.P / PESO).toFixed(2) + ' g/kg');

ok(Math.abs(cal(nuevo) - 2046) <= 10,
   'y las calorias siguen siendo las que pidio el cierre',
   'son ' + cal(nuevo));

// ---------------------------------------------------------------
console.log('\nUn recorte suelto');
const M = { P: 147, C: 216, G: 66 };
const baja = repartir(M, 1900);
ok(baja.P === 147, 'bajar de 2.046 a 1.900 no toca la proteina', 'P = ' + baja.P);
ok(baja.C < M.C && baja.G < M.G, 'el recorte sale de carbo y grasa, de los dos',
   'C ' + M.C + '->' + baja.C + ', G ' + M.G + '->' + baja.G);
ok(Math.abs(cal(baja) - 1900) <= 8, 'y la meta cuadra con lo pedido', 'son ' + cal(baja));

// Lo que cada uno aporta manda el reparto: el carbo pone mas calorias que
// la grasa aqui, asi que de ahi tiene que salir mas.
const quitadoC = (M.C - baja.C) * 4, quitadoG = (M.G - baja.G) * 9;
ok(quitadoC > quitadoG,
   'se le quita mas al carbo, que es el que mas calorias pone',
   'carbo ' + Math.round(quitadoC) + ' cal, grasa ' + Math.round(quitadoG) + ' cal');

console.log('\nUna subida');
const sube = repartir(M, 2300);
ok(sube.P === 147, 'subir calorias tampoco toca la proteina', 'P = ' + sube.P);
ok(sube.C > M.C && sube.G > M.G, 'lo que entra va a carbo y grasa');
ok(Math.abs(cal(sube) - 2300) <= 8, 'y cuadra', 'son ' + cal(sube));

console.log('\nSin cambio');
const igual = repartir(M, cal(M));
ok(igual.P === M.P && Math.abs(igual.C - M.C) <= 1 && Math.abs(igual.G - M.G) <= 1,
   'pedir las mismas calorias deja la meta como estaba',
   JSON.stringify(igual));

// ---------------------------------------------------------------
console.log('\nLa proteina que alguien puso a mano');
// Su mama: 170 g a 71 kg -2,39 g/kg-, escritos a proposito y no por la
// formula. Si el arreglo recalculara desde el peso se los borraria.
const MAMA = { P: 170, C: 179, G: 56 };
const mamaBaja = repartir(MAMA, 1700);
ok(mamaBaja.P === 170,
   'un plan escrito a mano conserva sus gramos, no vuelve a 2 g/kg',
   'P = ' + mamaBaja.P + ', la formula daria 142');

// ---------------------------------------------------------------
console.log('\nEl tope de la mitad: el unico caso en que la proteina cede');
// Con 400 g de proteina y 1.400 calorias no cabe nada mas: 1.600 cal solo
// de proteina. Dejar a alguien sin grasa por protegerla seria peor.
const absurdo = repartir({ P: 400, C: 100, G: 40 }, 1400);
ok(absurdo.P < 400, 'con la proteina comiendose la meta, cede', 'P = ' + absurdo.P);
ok(absurdo.P * 4 <= 1400 / 2 + 4,
   'y se queda como mucho en la mitad de las calorias',
   absurdo.P * 4 + ' cal de ' + 1400);
ok(absurdo.G > 0, 'para que quede grasa', 'G = ' + absurdo.G);
ok(Math.abs(cal(absurdo) - 1400) <= 10, 'y la meta sigue cuadrando', 'son ' + cal(absurdo));

// Y el tope NO se mete donde no le llaman.
const normal = repartir({ P: 147, C: 216, G: 66 }, 2046);
ok(normal.P === 147, 'en una meta normal el tope no toca nada', 'P = ' + normal.P);

// ---------------------------------------------------------------
console.log('\nLos bordes');
ok(repartir({ P: 150, C: 200, G: 60 }, 0).P === 150,
   'calorias cero no borra la meta');
ok(repartir({ P: 150, C: 200, G: 60 }, -50).P === 150,
   'calorias negativas tampoco');
const sinNada = repartir({ P: 150, C: 0, G: 0 }, 1800);
ok(sinNada.C > 0 && Math.abs(cal(sinNada) - 1800) <= 8,
   'sin carbo ni grasa de los que partir, el resto va a carbos y cuadra',
   JSON.stringify(sinNada) + ' = ' + cal(sinNada) + ' cal');
const vacio = repartir({}, 1800);
ok(Number.isFinite(vacio.P) && Number.isFinite(vacio.C) && Number.isFinite(vacio.G),
   'una meta vacia no devuelve NaN', JSON.stringify(vacio));

// ---------------------------------------------------------------
console.log('\nY que siga enchufado donde importa');
ok(/var rep = repartirSinTocarProteina\(m, nuevas\);/.test(APP),
   'el cierre de los lunes usa el reparto nuevo');
ok(!/var f = nuevas \/ antes;/.test(APP),
   'y ya no escala los tres macros por el mismo factor');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
