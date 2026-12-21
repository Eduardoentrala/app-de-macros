// LA DEUDA DEL ALCOHOL SE MUEVE, NO SE PERDONA.
//
//  `metaDelDia` reparte el saldo de la semana entre los días que quedan y
//  luego le resta las calorías del alcohol ya bebido. Dos funciones hacen
//  ese trabajo y el ORDEN entre ellas es todo el asunto:
//
//    · `sinNegativos` mueve una deuda de un macro al otro. No cambia ni
//      una caloría; solo evita pedir «-10 g de grasa».
//    · `quitarCalorias` resta, y recorta con `Math.max(0, ...)` en cada
//      macro por su cuenta.
//
//  Corriendo el recorte primero, el cero llega antes y `sinNegativos` ya
//  no encuentra nada que mover: esas calorías desaparecen. Mientras el
//  alcohol fue siempre cero no se notaba, porque `quitarCalorias` se sale
//  sola cuando no hay nada que quitar.
//
//  LO QUE SE COMPRUEBA aquí es una sola promesa, la de toda esta máquina:
//  lo que queda de semana en carbo y grasa es el presupuesto de la semana
//  menos lo ya comido. La proteína va aparte a propósito —es un suelo
//  diario, no un presupuesto— y por eso no entra en la cuenta.
//
//  Todas las cifras son inventadas.
import { readFileSync } from 'node:fs';

const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');

function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no está: ' + cab);
  let j = APP.indexOf('{', i), n = 0;
  for (let k = j; k < APP.length; k++) {
    if (APP[k] === '{') n++;
    else if (APP[k] === '}' && --n === 0) return APP.slice(i, k + 1);
  }
  throw new Error('sin cerrar: ' + cab);
}

// El código de verdad, no una copia.
const CODIGO = [
  fn('function metaDelDia('),
  fn('function quitarCalorias('),
  fn('function sinNegativos('),
].join('\n');
const metaDelDia   = new Function(CODIGO + '; return metaDelDia;')();
const sinNegativos = new Function(CODIGO + '; return sinNegativos;')();

let bien = 0, mal = 0;
const ok = (c, t) => { if (c) { bien++; console.log('  PASA  ' + t); }
                       else { mal++; console.log('  FALLA ' + t); } };
const seccion = t => console.log('\n— ' + t + ' —');

const cal = m => m.C * 4 + m.G * 9;          // sin proteína, a propósito
const META = { P: 150, C: 200, G: 60 };

// Lo que debería quedar de aquí al domingo, en calorías de carbo y grasa.
function loQueDebeQuedar(meta, antes, diasCuenta) {
  return cal(meta) * diasCuenta - cal(antes) - (antes.A || 0) * 7;
}

// bien = la semana cuadra. Cuando el presupuesto se acaba del todo, los dos
// macros quedan en cero y el día se queda en pura proteína: eso NO es un
// escape, cae bajo el suelo y `acotarMeta` lo sube. Esa red es de siempre y
// se comprueba igual sin beber.
function cuadra(meta, antes, diasUsados, diasRestantes) {
  const diasCuenta = diasUsados + diasRestantes;
  const hoy  = metaDelDia(meta, antes, diasCuenta, diasRestantes);
  const debe = loQueDebeQuedar(meta, antes, diasCuenta);
  const hay  = cal(hoy) * diasRestantes;
  if (debe < 0) return hay === 0;            // el suelo, no una fuga
  return Math.abs(hay - debe) <= 2;          // 2 cal de redondeo
}

seccion('Sin beber: la máquina de siempre sigue cuadrando');
ok(cuadra(META, { P:0, C:0, G:0, A:0 }, 0, 7),         'semana en blanco');
ok(cuadra(META, { P:150, C:400, G:60, A:0 }, 1, 6),    'se pasó de carbos');
ok(cuadra(META, { P:150, C:900, G:60, A:0 }, 1, 6),    'se pasó mucho de carbos');
ok(cuadra(META, { P:150, C:120, G:30, A:0 }, 3, 4),    'comió de menos tres días');
ok(cuadra(META, { P:150, C:1500, G:60, A:0 }, 6, 1),   'carbo del día en negativo');
ok(cuadra(META, { P:150, C:1600, G:200, A:0 }, 6, 1),  'los dos en negativo');
// LA GRASA EN NEGATIVO PERO LA SEMANA TODAVIA VIVA. Mucha grasa y poco
// carbo: el reparto de grasa sale bajo cero y esos gramos tienen que
// pasarse al carbo a 9 por 4, no a 4 por 4. Sin este caso la conversion
// se puede romper sin que nadie se entere, porque los demas casos con
// grasa negativa caen todos en el suelo, y ahi los dos dan cero.
ok(cuadra(META, { P:150, C:100, G:500, A:0 }, 6, 1),   'mucha grasa, poco carbo');
ok(cuadra(META, { P:150, C:100, G:500, A:45 }, 6, 1),  'mucha grasa, poco carbo y bebiendo');
ok(cuadra(META, { P:150, C:200, G:900, A:0 }, 3, 4),   'grasa negativa a media semana');

seccion('Bebiendo: cada gramo de etanol son 7 calorías y se descuentan');
ok(cuadra(META, { P:150, C:200, G:60, A:13 }, 1, 6),   'una cerveza');
ok(cuadra(META, { P:150, C:200, G:60, A:60 }, 1, 6),   'una noche');
ok(cuadra(META, { P:150, C:200, G:60, A:120 }, 2, 5),  'un fin de semana');
ok(cuadra(META, { P:0, C:0, G:0, A:100 }, 1, 6),       'bebió y no comió');

// ESTE ES EL FALLO QUE SE ARREGLÓ. Beber Y pasarse a la vez, que es como
// pasa de verdad: el carbo del día sale negativo ANTES de restar el
// alcohol, y ahí el recorte se comía la deuda.
seccion('Bebiendo Y pasándose, que es como pasa de verdad');
ok(cuadra(META, { P:150, C:420, G:110, A:40 }, 1, 6),  'cerveza y pizza');
ok(cuadra(META, { P:150, C:900, G:60, A:60 }, 1, 6),   'pasado de carbos y bebiendo');
ok(cuadra(META, { P:150, C:1500, G:60, A:50 }, 6, 1),  'carbo negativo + alcohol');
ok(cuadra(META, { P:150, C:1600, G:200, A:80 }, 6, 1), 'los dos negativos + alcohol');
ok(cuadra(META, { P:150, C:300, G:80, A:50 }, 6, 1),   'último día de la semana');

seccion('Beber no puede salir más barato que no beber');
// Dos semanas idénticas salvo el alcohol: la que bebió tiene que quedarse
// con MENOS presupuesto, exactamente 7 cal por gramo menos.
for (const [nom, antesC, antesG, dU, dR] of [
  ['semana limpia',      200,  60, 1, 6],
  ['pasado de carbos',   420, 110, 1, 6],
  ['carbo en negativo', 1500,  60, 6, 1],
]) {
  const base = { P:150, C:antesC, G:antesG, A:0 };
  const bebe = { P:150, C:antesC, G:antesG, A:40 };
  const dC = dU + dR;
  const qSin = cal(metaDelDia(META, base, dC, dR)) * dR;
  const qCon = cal(metaDelDia(META, bebe, dC, dR)) * dR;
  ok(Math.abs((qSin - qCon) - 40 * 7) <= 2,
     nom + ': beber 40 g cuesta ' + Math.round(qSin - qCon) + ' cal (deben ser 280)');
}

seccion('Y el orden es el que es');
// Saneado primero, los dos macros del reparto son >= 0, así que la
// proporción con la que se reparte la resta no puede darse vuelta.
{
  const saneado = sinNegativos({ P:150, C:-100, G:360 });
  ok(saneado.C >= 0 && saneado.G >= 0, 'sinNegativos no deja ningún macro bajo cero');
  ok(Math.abs(cal(saneado) - cal({ C:-100, G:360 })) <= 0.01,
     'y mover la deuda no cambia ni una caloría');
}
{
  // El alcohol nunca puede SUBIR una meta.
  const sin = metaDelDia(META, { P:150, C:1500, G:60, A:0 },  7, 1);
  const con = metaDelDia(META, { P:150, C:1500, G:60, A:50 }, 7, 1);
  ok(con.C <= sin.C + 0.01 && con.G <= sin.G + 0.01,
     'con el carbo en negativo, el alcohol no le sube la meta');
}
{
  // El texto, para que no se vuelva a invertir sin querer.
  const cuerpo = fn('function metaDelDia(');
  const iSaneo = cuerpo.indexOf('sinNegativos({');
  const iResta = cuerpo.indexOf('quitarCalorias(');
  ok(iSaneo > -1 && iResta > -1 && iSaneo < iResta,
     'el saneo se escribe antes que la resta');
  ok(!/quitarCalorias\(\{/.test(cuerpo),
     'y a quitarCalorias ya no se le pasa el reparto en crudo');
}

seccion('La proteína no se toca, y es la única que no');
// Tres sitios de la app la protegen con esas palabras. Este es el que
// corre TODOS los días, y la cuenta de arriba la deja fuera a propósito
// -es un suelo diario, no un presupuesto que se mueva entre días-, así
// que sin esta sección un recorte de proteína pasaría sin que nadie lo
// viera.
{
  let iguales = 0, casos = 0, peor = null;
  for (const aC of [0, 100, 400, 900, 1600])
    for (const aG of [0, 60, 200, 500, 900])
      for (const aA of [0, 13, 60, 150, 400])
        for (const dR of [1, 2, 4, 7]) {
          const m = metaDelDia(META, { P:150, C:aC, G:aG, A:aA }, (7 - dR) + dR, dR);
          casos++;
          if (m.P === META.P) iguales++;
          else if (peor === null) peor = m.P;
        }
  ok(iguales === casos,
     'sale intacta en ' + casos + ' combinaciones' +
     (peor === null ? '' : ' (una dio ' + peor + ')'));
}
{
  // Ni siquiera cuando el alcohol se come todo el presupuesto y a carbo y
  // grasa no les queda nada de donde sacar.
  const m = metaDelDia(META, { P:150, C:1900, G:800, A:400 }, 7, 1);
  ok(m.P === META.P, 'ni con el presupuesto de la semana agotado');
  ok(m.C === 0 && m.G === 0, 'y ese día se queda en pura proteína, que es el suelo');
}

seccion('El contrato: de aquí nunca sale un macro en negativo');
// Lo lee el anillo del Diario y la IA que escribe el plan. Un «-10 g de
// grasa» en la pantalla ya pasó una vez.
{
  let peor = 0, casos = 0;
  for (const aC of [0, 100, 400, 900, 1600])
    for (const aG of [0, 60, 200, 500, 900])
      for (const aA of [0, 13, 60, 150, 400])
        for (const dR of [1, 2, 4, 7]) {
          const m = metaDelDia(META, { P:150, C:aC, G:aG, A:aA }, (7 - dR) + dR, dR);
          peor = Math.min(peor, m.P, m.C, m.G);
          casos++;
        }
  ok(peor >= 0, 'ni uno bajo cero en ' + casos + ' combinaciones (el peor: ' + peor + ')');
}

console.log('\n' + bien + ' pasan · ' + mal + ' fallan');
if (mal) process.exit(1);
