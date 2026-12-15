// LA MISMA CIFRA, CONTADA DE DOS MANERAS, EN LA MISMA LISTA.
//
//  «Mis Semanas» mezcla dos clases de semana: las CERRADAS, que traen sus
//  medias ya calculadas por el cierre del lunes, y las VIEJAS, que se
//  reconstruyen del diario con `mediasDeApuntes` porque su fila no las
//  trae.
//
//  Y las dos contaban distinto. El cierre TIRA LOS DÍAS POR DEBAJO DE
//  MEDIO BASAL —`datosDeLaSemana`, el `calDe(r) >= suelo`— porque un día en
//  que solo se apuntó el desayuno no es un día de 420 calorías: es un día
//  que no se apuntó. `mediasDeApuntes` se quedaba con cualquier día que
//  tuviera un apunte suelto.
//
//  Y DECÍA QUE HACÍA LO CONTRARIO. Su comentario rezaba «con la misma regla
//  que el cierre». Ahí es donde se esconden estos: no en el código que
//  falla, sino en el comentario que jura que no.
//
//  Medido con una semana de cinco días completos y dos a medias: 602 cal
//  al día de diferencia, y la proteína en 128 g en vez de 168. Esa semana
//  se leía como «no llega a la proteína» cuando llegaba de sobra.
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
// La función de verdad, con el suelo que se le quiera dar.
const conSuelo = (suelo) => new Function('sueloDeDiaCreible',
  fn('function mediasDeApuntes(') + '; return mediasDeApuntes;')(() => suelo);

const dia = (d, cal, P, C, G) => ({ entry_date: d, calories: cal,
                                    protein_g: P, carbs_g: C, fat_g: G });
// Cinco días completos y dos en que solo se apuntó el desayuno.
const SEMANA = [
  dia('2026-11-02', 2510, 168, 250, 78), dia('2026-11-03', 2480, 170, 245, 76),
  dia('2026-11-04', 2530, 165, 255, 79), dia('2026-11-05', 2460, 172, 240, 75),
  dia('2026-11-06', 2550, 166, 258, 80),
  dia('2026-11-07',  420,  28,  45, 12), dia('2026-11-08',  380,  24,  40, 11),
];
const SUELO = 1331;   // medio basal suyo

console.log('1. LOS DÍAS A MEDIAS NO CUENTAN');
{
  const r = conSuelo(SUELO)(SEMANA, '2026-11-02', '2026-11-08');
  ok(r.dias === 5, 'cinco días, no siete', 'dio ' + r.dias);
  ok(r.cal === 2506, 'y la media es la de los días de verdad: 2.506',
     'dio ' + r.cal);
  ok(r.P === 168, 'la proteína, 168 g y no 128', 'dio ' + r.P);

  // El número exacto importa: con los dos medios días dentro salían 1.904,
  // que es 602 menos. Esa es la diferencia entre «va bien» y «se está
  // quedando corto», y nadie podía verla porque los dos números se llaman
  // igual.
  const malo = conSuelo(0)(SEMANA, '2026-11-02', '2026-11-08');
  ok(malo.cal === 1904 && r.cal - malo.cal === 602,
     'y sin filtro habrían sido 1.904: 602 cal al día de diferencia',
     'sin filtro: ' + malo.cal);
}

console.log('\n2. ES EXACTAMENTE EL MISMO SUELO QUE USA EL CIERRE');
{
  const medias = fn('function mediasDeApuntes(');
  const cierre = fn('function datosDeLaSemana(');
  ok(/var suelo = sueloDeDiaCreible\(\);/.test(medias),
     'la reconstrucción pide el suelo a `sueloDeDiaCreible`');
  ok(/var suelo = sueloDeDiaCreible\(\);/.test(cierre),
     'y el cierre, al mismo sitio');
  ok(/>= suelo/.test(medias) && /calDe\(r\) >= suelo/.test(cierre),
     'y las dos comparan igual: el día entra si llega al suelo');

  // Un suelo inventado aquí —1200, 1000, lo que sea— volvería a ser dos
  // verdades, aunque las dos filtraran.
  ok(!/>= *\d/.test(medias),
     'sin números a mano: el suelo sale del basal de cada persona',
     (medias.match(/>= *\d+/g) || []).join(' | '));
}

console.log('\n3. SIN PERFIL NO SE TIRA NADA, QUE ES LO QUE HACE EL CIERRE');
{
  const r = conSuelo(0)(SEMANA, '2026-11-02', '2026-11-08');
  ok(r.dias === 7, 'con suelo 0 entran los siete días', 'dio ' + r.dias);

  const suelo = fn('function sueloDeDiaCreible(');
  ok(/return 0;/.test(suelo),
     'y `sueloDeDiaCreible` devuelve 0 cuando falta peso, altura o edad');
  ok(/tmb > 800 \? tmb \/ 2 : 0/.test(suelo),
     'y también si el basal sale absurdo: medio basal de nada no es un suelo');
}

console.log('\n4. Y SI NO QUEDA NINGÚN DÍA, NO SE INVENTA UNA MEDIA');
{
  // Esto es lo que protege de dividir entre cero. Una semana entera de
  // desayunos sueltos no es una semana de 400 calorías: es ninguna semana.
  const nada = conSuelo(SUELO)([SEMANA[5], SEMANA[6]], '2026-11-07', '2026-11-08');
  ok(nada === null, 'una semana entera a medias devuelve `null`, no un cero',
     JSON.stringify(nada));

  ok(conSuelo(SUELO)([], '2026-11-02', '2026-11-08') === null,
     'y sin apuntes, igual');
  ok(conSuelo(SUELO)(null, '2026-11-02', '2026-11-08') === null,
     'y sin lista siquiera, también');
}

console.log('\n5. LO QUE SE RELLENA ES SOLO LO QUE FALTA');
{
  // Lo guardado es lo que la IA vio cuando cerró esa semana. Recalcularlo
  // ahora cambiaría el pasado: la cifra que se le enseñó entonces dejaría
  // de cuadrar con la que se le enseña hoy.
  const armar = fn('function armarSemana(');
  const rellenos = (armar.match(/if\(m\.\w+ == null\) m\.\w+ = med\.\w+;/g) || []);
  ok(rellenos.length === 5,
     'cinco cosas se rellenan, y las cinco solo si faltan', rellenos.join(' '));
  ok(rellenos.every((l) => /== null/.test(l)),
     'ninguna pisa un dato guardado');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
