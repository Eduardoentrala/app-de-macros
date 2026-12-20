// LA PROTEÍNA NO SE COMPENSA, Y ES LA ÚNICA QUE NO.
//
//  La app reparte el saldo de la semana entre los días que quedan: lo que
//  te pasaste el martes se descuenta del miércoles. Para el carbohidrato y
//  la grasa eso es correcto —son un presupuesto, y la grasa del cuerpo no
//  distingue el día—. Para la proteína no.
//
//  La proteína NO SE GUARDA. Comer 195 gramos hoy no deja treinta y dos en
//  el banco para mañana, y comer 50 ayer no se arregla hoy comiendo el
//  doble: el músculo se sostiene cada día o no se sostiene.
//
//  Y el resto de la app ya lo creía. `quitarCalorias` dice con esas
//  palabras «la proteína no se recorta nunca: es lo que se protege».
//  `acotarMeta` se la devuelve entera cuando el reparto toca el suelo. Y
//  `cuidarLaProteina` garantiza dos gramos por kilo. TRES SITIOS LA
//  PROTEGÍAN Y `metaDelDia` SE LA GASTABA —y es el que corre todos los
//  días—.
//
//  Se encontró contestando una pregunta suya: «si ceno pizza, lo recupero
//  los otros días». Sí, y mientras lo recuperaba la app le bajaba la
//  proteína a 1,72 g/kg justo en los días de comer menos.
import { readFileSync } from 'fs';

const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
let pasan = 0, fallan = 0;
const ok = (c, t, extra) => { if (c) { pasan++; console.log('  ok  ' + t); }
  else { fallan++; console.log('  FALLA  ' + t + (extra ? '\n         ' + extra : '')); } };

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

const ctx = new Function(`
  function calDe(m){ return m.P*4 + m.C*4 + m.G*9; }
  ${fn('function quitarCalorias(')}
  ${fn('function sueloDelDia(')}
  ${fn('function acotarMeta(')}
  ${fn('function sinNegativos(')}
  ${fn('function metaDelDia(')}
  return { metaDelDia, acotarMeta, sueloDelDia, calDe };`)();

// Sus metas de verdad: 2,00 g/kg a 81,5 kg.
const META = { P:163, C:207, G:63 };
const NORMAL = { P:163, C:207, G:63, A:0 };          // 2047
const PIZZA  = { P:195, C:300, G:105, A:0 };         // 2925

const suma = (ds) => ds.reduce((a, d) =>
  ({ P:a.P+d.P, C:a.C+d.C, G:a.G+d.G, A:0 }), {P:0,C:0,G:0,A:0});

// Un día, como lo calcula la app: reparto y luego acotado.
function dia(comidos, quedan) {
  const m = ctx.metaDelDia(META, suma(comidos), comidos.length + quedan, quedan);
  const a = ctx.acotarMeta(m, META.P, META.C, META.G,
                           ctx.sueloDelDia(META.P, META.C, META.G));
  return { cal: Math.round(ctx.calDe(a.meta)), P: Math.round(a.meta.P),
           C: Math.round(a.meta.C), G: Math.round(a.meta.G), toco: a.toco };
}

console.log('1. LA PIZZA DEL MARTES: SE RECUPERA, PERO NO CON PROTEÍNA');
const tras = [5, 4, 3, 2].map((q) => dia([NORMAL, PIZZA], q));
ok(tras.every((d) => d.P === 163),
   'los cuatro días de recuperar piden sus 163 g enteros',
   tras.map((d) => d.P).join(', '));
ok(tras.every((d) => d.cal < 2047),
   'y aun así las calorías bajan: la pizza SÍ se recupera',
   tras.map((d) => d.cal).join(', '));
ok(tras[0].cal > tras[3].cal,
   'cuantos menos días quedan, más apretado el día', JSON.stringify(tras.map(d=>d.cal)));
ok(tras[0].C < META.C && tras[0].G < META.G,
   'el recorte sale de carbo y grasa, que es de donde se puede',
   'C' + tras[0].C + ' G' + tras[0].G);

console.log('\n2. Y TAMPOCO SE COMPENSA HACIA ARRIBA');
// Quien comió POCA proteína ayer no tiene que comer el doble hoy: eso no
// recupera nada y solo desplaza comida de verdad.
const flojo = { P:60, C:84, G:53, A:0 };             // 1053
const d2 = dia([flojo], 6);
ok(d2.P === 163, 'tras un día de 60 g, hoy pide 163, no 180', String(d2.P));
ok(d2.cal > 2047, 'pero las calorías sí suben: eso sí se recupera', String(d2.cal));

console.log('\n3. UNA SEMANA SIN SORPRESAS NO SE MUEVE');
const limpia = dia([NORMAL, NORMAL, NORMAL], 4);
ok(limpia.cal === 2047 && limpia.P === 163,
   'comiendo su meta tres días, el cuarto pide su meta', JSON.stringify(limpia));

console.log('\n4. NI EL SUELO NI EL TECHO LE TOCAN LA PROTEÍNA');
const bestial = dia([{P:232,C:384,G:146,A:0},{P:200,C:350,G:140,A:0}], 2);
ok(bestial.toco === 'suelo', 'una comilona de verdad toca el suelo', bestial.toco);
ok(bestial.P === 163, 'y en el suelo la proteína sigue entera', String(bestial.P));

console.log('\n5. Y LA REGLA ESTÁ DONDE TIENE QUE ESTAR');
const md = fn('function metaDelDia(');
ok(/P: meta\.P,/.test(md), 'metaDelDia deja la proteína en su meta');
ok(!/meta\.P \* diasCuenta/.test(md),
   'y ya no la reparte entre los días', md.slice(md.indexOf('return quitarCalorias')));
ok(/C: \(meta\.C \* diasCuenta - antes\.C\) \/ n/.test(md),
   'pero el carbohidrato SÍ se sigue repartiendo');
ok(/G: \(meta\.G \* diasCuenta - antes\.G\) \/ n/.test(md),
   'y la grasa también');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
