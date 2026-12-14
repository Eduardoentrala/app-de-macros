// UN DÍA DE 265 CALORÍAS NO ES UN DÍA DE COMER.
//
//  El cierre mide el gasto con la media de lo apuntado y divide entre los
//  días apuntados. Eso está bien: a quien apuntó cuatro días no le inventa
//  un ayuno. Pero deja la otra mitad abierta —un día apuntado A MEDIAS
//  cuenta como un día entero de comer poco— y la media se va al suelo.
//
//  No es teórico. En doce semanas suyas, TRES salen torcidas unos 250 cal
//  cada una. Y la app, viendo una media de 1.700 y un peso que no baja,
//  concluye que su gasto son 1.700 y le recorta la meta.
//
//  Lo que se prueba:
//   1. El listón es medio basal, y sale del basal de cada quien.
//   2. Un día imposible no entra en la media NI en la cuenta de días.
//   3. Un día BAJO pero posible se queda: la raya está donde está.
//   4. Sin basal creíble no se descarta nada.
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

// El suelo, ejecutando la función de verdad con basales distintos.
const suelo = (tmb, perfil) => new Function(`
  function gastoEstimado(){ return ${tmb === null ? 'null'
    : '{ tmb: ' + tmb + ', ' + JSON.stringify(perfil || { peso: 81.5, alt: 170, edad: 29 }).slice(1)}; }
  ${fn('function sueloDeDiaCreible(')}
  return sueloDeDiaCreible();`)();

console.log('1. EL LISTÓN SALE DEL BASAL DE CADA QUIEN');
ok(suelo(1738) === 869, 'él, basal 1738 -> 869', String(suelo(1738)));
ok(suelo(1313) === 656.5, 'Ingrid, basal 1313 -> 656,5', String(suelo(1313)));
ok(suelo(1233) === 616.5, 'su mamá, basal 1233 -> 616,5', String(suelo(1233)));
ok(suelo(1583) === 791.5, 'su papá, basal 1583 -> 791,5', String(suelo(1583)));

console.log('\n4. Y SIN BASAL CREÍBLE NO SE DESCARTA NADA');
ok(suelo(null) === 0, 'sin perfil, el suelo es 0: no se tira ningún día');
ok(suelo(0) === 0, 'un basal de cero tampoco sirve de listón');
ok(suelo(700) === 0, 'ni uno imposible de bajo: por debajo de 800 no se usa');
ok(suelo(801) === 400.5, 'justo por encima de 800 ya vale', String(suelo(801)));

// Y NO BASTA CON QUE EL NÚMERO PAREZCA BUENO. `gastoEstimado` no valida
// cuando lee de la pantalla, y sin la EDAD la fórmula pierde su único
// término negativo: el basal sale MÁS ALTO. Para él, 1.882 en vez de
// 1.738, que es un número perfectamente creíble y perfectamente falso —y
// subiría el listón a 941, tirándole días de verdad entre 869 y 941.
ok(suelo(1882, { peso: 81.5, alt: 170, edad: 0 }) === 0,
   'sin la edad no se descarta nada, aunque el basal parezca bueno',
   String(suelo(1882, { peso: 81.5, alt: 170, edad: 0 })));
ok(suelo(1738, { peso: 0, alt: 170, edad: 29 }) === 0, 'sin el peso tampoco');
ok(suelo(1738, { peso: 81.5, alt: 0, edad: 29 }) === 0, 'ni sin la altura');
ok(suelo(1738, { peso: 81.5, alt: 170, edad: 29 }) === 869,
   'con los tres puestos, el listón sale', String(suelo(1738)));

console.log('\n2 y 3. LA SEMANA, CON SUS DÍAS DE VERDAD');

// `datosDeLaSemana` entera es media app —metas, pesos, fotos—. Lo que se
// quiere probar es el acumulado, así que se reproduce ESE bucle sacándolo
// del fichero: el `if` es literalmente el del código.
const trozo = fn('function datosDeLaSemana(');
// El corte tiene que llegar al FINAL del for: el comentario de los pesajes
// vive dentro del bucle, y cortar ahí dejaba un `for` sin cerrar.
const fin = trozo.indexOf('pesados++;') + 'pesados++;'.length;
const bucle = trozo.slice(trozo.indexOf('var dias = 0, suma = 0, sP'), fin) + '\n    }';
ok(/if\(r && calDe\(r\) >= suelo\)\{/.test(bucle),
   'el bucle de la semana filtra por el suelo', bucle.slice(0, 260));

const semana = (dias, tmb) => new Function(`
  var REGISTRO = ${JSON.stringify(dias)};
  var PESOS = {};
  var desde = new Date('2026-12-07T12:00:00');
  var hasta = new Date('2026-12-14T12:00:00');
  function isoDe(d){ return d.toISOString().slice(0, 10); }
  function calDe(r){ return r.P*4 + r.C*4 + r.G*9; }
  function gastoEstimado(){ return { tmb: ${tmb}, peso: 81.5, alt: 170, edad: 29 }; }
  ${fn('function sueloDeDiaCreible(')}
  ${bucle}
  return { dias: dias, media: dias ? Math.round(suma / dias) : 0 };`)();

// SU SEMANA DEL 7 DE DICIEMBRE, la de verdad. El domingo apuntó 695.
const real = {
  '2026-12-07': { P:232, C:384, G:146 },   // 3782
  '2026-12-08': { P:161, C:185, G:81  },   // 2115
  '2026-12-09': { P:117, C:117, G:36  },   // 1260
  '2026-12-10': { P:147, C:257, G:90  },   // 2426
  '2026-12-11': { P:175, C:246, G:51  },   // 2143
  '2026-12-12': { P:202, C:196, G:114 },   // 2618
  '2026-12-13': { P:68,  C:75,  G:14  }    // 698  <- a medias
};
const con = semana(real, 1738);
ok(con.dias === 6, 'el domingo a medias no cuenta como día', JSON.stringify(con));
ok(Math.abs(con.media - 2390) <= 3,
   'y su media sube de 2.147 a 2.390: los 243 que le faltaban',
   JSON.stringify(con));

// Sin el filtro —basal no creíble— sale el número viejo, torcido.
const sin = semana(real, 0);
ok(sin.dias === 7 && Math.abs(sin.media - 2149) <= 3,
   'sin basal creíble sale el número de antes, con los 7 días',
   JSON.stringify(sin));

// LA RAYA ESTÁ DONDE ESTÁ: un día bajo pero posible NO se descarta.
const floja = {
  '2026-12-07': { P:60,  C:84,  G:53  },   // 1053  bajo, no imposible
  '2026-12-08': { P:144, C:129, G:63  },   // 1659
  '2026-12-09': { P:101, C:97,  G:64  },   // 1368
  '2026-12-10': { P:59,  C:173, G:49  },   // 1369
  '2026-12-11': { P:163, C:215, G:56  },   // 2016
  '2026-12-12': { P:150, C:214, G:83  }    // 2203
};
const f = semana(floja, 1738);
ok(f.dias === 6,
   'una semana de apuntar flojo se queda ENTERA: 1.053 es poco, no imposible',
   JSON.stringify(f));

// Y a quien de verdad come poco no se le tira el día. Su mamá, basal 1233:
// un día de 900 calorías es un día bajo suyo y tiene que contar.
const mama = semana({ '2026-12-07': { P:70, C:90, G:30 } }, 1233);  // 910
ok(mama.dias === 1 && mama.media === 910,
   'a su mamá, con basal 1233, un día de 910 le cuenta entero',
   JSON.stringify(mama));

// Pero uno de 500 no: eso no es comer poco, es no haber apuntado.
const nada = semana({ '2026-12-07': { P:30, C:50, G:15 } }, 1233);  // 455
ok(nada.dias === 0, 'y uno de 455 no', JSON.stringify(nada));

console.log('\n5. EL RESUMEN DE SEMANAS USA EL MISMO LISTÓN');
const res = fn('function resumenDeSemanas(');
ok(/var suelo = sueloDeDiaCreible\(\);/.test(res),
   'lo calcula una vez por llamada, no una por día');
ok(/if\(r && calDe\(r\) >= suelo\)\{ dias\+\+; suma \+= calDe\(r\); \}/.test(res),
   'y filtra igual que la semana que cierra');
ok(res.indexOf('var suelo = sueloDeDiaCreible();') < res.indexOf('for(var d = new Date(ini)'),
   'y antes del bucle, que si no sería undefined');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
