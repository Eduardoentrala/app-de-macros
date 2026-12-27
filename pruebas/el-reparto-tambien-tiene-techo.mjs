// El suelo llevaba meses puesto. El techo no existía.
//
// El reparto de la semana baja la meta de hoy cuando alguien se pasó, y la
// sube cuando se quedó corto. Por abajo estaba acotado —«compensar está
// bien; castigar no»— pero por arriba no había nada.
//
// Y el caso de arriba se da MUCHO más, porque no hace falta una Navidad
// para provocarlo: basta con apuntar a medias. Un día en el que no se
// apuntó la cena se lee como un día en el que no se cenó, y el crédito se
// devuelve entero.
//
// Medido en una cuenta real el 12-dic-2026: 2.402 de meta, tres días
// apuntados a medias (1.665, 592 y 491) y la app pedía 4.629 cal con 454 g
// de carbos para hoy. A un hombre de 59 años con diabetes tipo 2.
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

// El reparto de verdad, sacado de app.js. `acotarMeta` incluida: la
// primera versión de esta prueba recalculaba el suelo y el techo por su
// cuenta, y entonces se podía aflojar el suelo en la app sin que ninguna
// prueba se enterara. Por eso el acotado vive ahora en su propia función.
const { calDe, metaDelDia, acotarMeta, sueloDelDia } = new Function(`
  ${fn('function calDe(')}
  ${fn('function quitarCalorias(')}
  ${fn('function sueloDelDia(')}
  ${fn('function acotarMeta(')}
  ${fn('function sinNegativos(')}
  ${fn('function metaDelDia(')}
  return { calDe, metaDelDia, acotarMeta, sueloDelDia };`)();

function metaDeHoy(META, dias, restantes, evento) {
  const antes = dias.reduce((a, d) => ({ P:a.P+d.P, C:a.C+d.C, G:a.G+d.G, A:0 }),
                            {P:0,C:0,G:0,A:0});
  const crudo = metaDelDia(META, antes, dias.length + restantes, restantes);
  // El suelo de la app, ejecutado: no una copia de la fórmula.
  const pisoDia = sueloDelDia(META.P, META.C, META.G);
  const r = acotarMeta(crudo, META.P, META.C, META.G, pisoDia, evento);
  return { cal: Math.round(calDe(r.meta)), P: Math.round(r.meta.P),
           C: Math.round(r.meta.C), G: Math.round(r.meta.G), toco: r.toco };
}

// ------------------------------------------------------------------
console.log('\nEl caso real que lo destapó');
{
  const META = { P:157, C:241, G:90 };                 // 2402, su papá
  const r = metaDeHoy(META, [
    { P:123, C:181, G:50 },   // miércoles, 1665
    { P:41,  C:65,  G:19 },   // jueves, 592  -> día a medias
    { P:29,  C:51,  G:19 },   // viernes, 491 -> día a medias
  ], 2);
  ok(r.toco === 'techo', 'con tres días apuntados a medias, se toca el techo',
     'tocó: ' + r.toco);
  ok(r.cal <= 2763, 'y la meta de hoy no pasa de 2.763 (1.15 x 2.402)',
     'pedía ' + r.cal + ' cal');
  ok(r.cal > calDe(META), 'pero sigue siendo MÁS que su meta normal: compensa',
     r.cal + ' vs ' + calDe(META));
  // El techo acota las CALORÍAS, y como la proteína se deja plana, todo lo
  // que sube cae en carbos y grasa: suben algo más que ese 15%.
  // Sigue siendo muy distinto de los 454 de antes, y el freno fino de los
  // carbos de un diabético vive en su plan -85 g por comida-, no aquí.
  ok(r.C <= 292, 'y los carbos quedan acotados', 'pedía ' + r.C + ' g');
  ok(r.C < 454, 'muy por debajo de los 454 que pedía sin techo',
     'pedía ' + r.C + ' g');
  ok(r.P === META.P, 'la proteína no se infla: de más no aporta y es la cara',
     'pedía ' + r.P + ' g');
}

console.log('\nEl día del evento no se le quita lo que apartó');
{
  const META = { P:150, C:200, G:60 }, corto = Array(5).fill({ P:150, C:150, G:50 });
  const base = calDe(META), sin = metaDeHoy(META, corto, 1), con = metaDeHoy(META, corto, 1, true);
  ok(sin.cal <= base * 1.15 + 5, 'un día normal, 15% como mucho', sin.cal);
  ok(con.cal > sin.cal && con.cal <= base * 1.35 + 5, 'con evento, hasta 35%', con.cal);
}

// ------------------------------------------------------------------
console.log('\nY el suelo sigue donde estaba');
{
  const META = { P:147, C:216, G:66 };                 // 2046
  const r = metaDeHoy(META, [
    { P:232, C:384, G:146 },  // 4076, el día de la comilona
    { P:161, C:185, G:81  },
    { P:117, C:117, G:36  },
    { P:147, C:257, G:90  },
    { P:175, C:246, G:51  },
  ], 2);
  // ESTA SEMANA YA NO TOCA EL SUELO, y es correcto que no lo toque.
  //
  //  Comió 832 g de proteína en cinco días —166 al día contra una meta de
  //  147—, y esa proteína de más NO SE RECUPERA: no se guarda para los
  //  días que quedan. Antes el reparto se la descontaba igual que al
  //  carbohidrato y el día salía en 1.301, por debajo del suelo. Ahora la
  //  proteína se queda en su meta y solo carbo y grasa llevan el saldo, así
  //  que salen 1.495 y el suelo no hace falta.
  //
  //  Sí, eso deja la semana unas 390 calorías por encima de lo que daría el
  //  reparto puro. Es el precio correcto: lo que no se puede devolver, no
  //  se devuelve.
  ok(r.toco === null, 'con la proteína fuera del reparto ya no toca el suelo',
     'tocó: ' + r.toco);
  ok(r.cal === 1495, 'y el día sale en 1.495, no en 1.301', 'dio ' + r.cal);
  ok(r.P === META.P, 'con la proteína entera, que es lo que no se compensa');
}

// ------------------------------------------------------------------
console.log('\nY el suelo sigue ahí para quien se pasa de CARBO Y GRASA');
{
  // Lo mismo pero donde sí se puede recortar: cinco días cumpliendo la
  // proteína y reventando el carbohidrato y la grasa. Ahí el reparto se
  // queda sin sitio de verdad y el suelo tiene que aparecer.
  const META = { P:147, C:216, G:66 };                 // 2046
  const r = metaDeHoy(META, [
    { P:147, C:300, G:95 },
    { P:147, C:290, G:90 },
    { P:147, C:280, G:85 },
    { P:147, C:270, G:90 },
    { P:147, C:260, G:80 },
  ], 2);
  ok(r.toco === 'suelo', 'pasándose de carbo y grasa sí se toca el suelo',
     'tocó: ' + r.toco);
  ok(r.cal === 1330, 'y queda clavado en 1.330 (0.65 x 2.046)', 'dio ' + r.cal);
  ok(r.P === META.P, 'y ahí también la proteína entera');
}

// ------------------------------------------------------------------
console.log('\nY con una meta pequeña manda el mínimo absoluto, no el 65%');
{
  // 1.600 de meta: el 65% son 1.040, por debajo de las 1.200. Ahí el
  // porcentaje deja de mandar, porque por debajo de 1.200 no se cubren
  // micronutrientes por mucho que la fórmula de alguien sea pequeña.
  const META = { P:120, C:140, G:60 };                 // 1.580
  const r = metaDeHoy(META, [
    { P:200, C:300, G:120 }, { P:190, C:290, G:115 }, { P:180, C:280, G:110 },
  ], 2);
  ok(r.toco === 'suelo', 'pasándose con una meta pequeña, se toca el suelo',
     'tocó: ' + r.toco);
  ok(r.cal === 1200, 'y el suelo son 1.200, no 1.027',
     'dio ' + r.cal + ' — el 65% de 1.580 sería 1.027, y ahí no se come bien');
}

// ------------------------------------------------------------------
console.log('\nUna semana normal no toca ni lo uno ni lo otro');
{
  const META = { P:157, C:241, G:90 };
  const r = metaDeHoy(META, [
    { P:157, C:241, G:90 }, { P:150, C:250, G:88 }, { P:165, C:230, G:92 },
  ], 2);
  ok(r.toco === null, 'tres días en su meta: ni suelo ni techo', 'tocó: ' + r.toco);
  ok(Math.abs(r.cal - 2402) < 60, 'y hoy le toca prácticamente su meta', 'dio ' + r.cal);
}

// ------------------------------------------------------------------
console.log('\nY está escrito en la app, no solo aquí');
{
  ok(/var techoDia = base \* \(hayEvento \? 1\.35 : 1\.15\);/.test(APP),
     'el techo existe en app.js');
  ok(/acotarMeta\(metaHoy, P, C, G, pisoDia,\s*!!\(EVENTOS\[isoDe\(HOY\)\]/.test(APP),
     'y sabe si hoy hay evento');
  // `metaCompensada` lo devuelve y `actualizarMetas` lo lee: la cuenta se
  // sacó a su propia función cuando el plan de comidas pasó a necesitarla.
  ok(/techoTocado: acotada\.toco === 'techo'/.test(APP),
     'el reparto dice si tocó el techo');
  ok(/var techoTocado = comp\.techoTocado;/.test(APP),
     'y la pantalla se entera de que se tocó');
  const i = APP.indexOf("if(techoTocado){");
  ok(i > 0 && /Esta semana llevas menos de tu meta/.test(APP.slice(i, i + 500)),
     'con un aviso que lo explica en vez de dejar un número raro');
  ok(/apúntalo y esto se recoloca solo/.test(APP),
     'y que dice QUÉ hacer: casi siempre es que no se apuntó, no que no se comió');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
