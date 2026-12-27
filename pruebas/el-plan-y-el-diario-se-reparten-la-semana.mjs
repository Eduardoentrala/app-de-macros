// EL PLAN Y EL DIARIO SE REPARTEN LA SEMANA.
//
//  La pregunta que lo motiva, del 21-dic-2026: «apunto tres días en el
//  Diario y los otros cuatro los armo en el plan; ¿cómo calcula lo que
//  falta?». La respuesta está repartida entre DOS funciones que nadie
//  había comprobado juntas:
//
//    · `metaCompensada` divide el saldo de la semana entre `diasRestantes`,
//       que saca de `sumaSemana().dia` —una RESTA DE FECHAS—;
//    · `diasQueQuedan` decide qué días se le mandan a la IA, recorriendo
//       el calendario día a día desde HOY.
//
//  Dos cuentas distintas de «cuántos días quedan», en dos sitios, y el
//  armado del plan USA LAS DOS A LA VEZ: reparte entre N y escribe M.
//  Si alguna vez no coinciden, el plan escribe comida para más días —o
//  menos— de los que la división supuso, y la semana no cierra. Nada lo
//  vigilaba.
//
//  Aquí se prueban cuatro cosas, ejecutando el código de verdad:
//    1. N == M, en los 49 cruces de día e inicio de semana,
//    2. que si te comes lo armado Y LO APUNTAS, la semana cierra clavada,
//    3. que un día sin apuntar ni suma ni resta —el caso de mezclar—,
//    4. que cuando el suelo o el techo muerden, la semana NO cierra, y eso
//       se dice en voz alta en vez de escribirse como si cerrara.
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

// EL ARNÉS. Monta las dos mitades CON EL MISMO calendario y el mismo
// diario, que es la única forma de cazar que discrepen.
//
//  `reservaDeHoy` se deja en 0 a propósito: los eventos tienen su propia
//  prueba y aquí estorban. `REGISTRO` entra por fuera.
function montar({ ancla, hoy, registro = {}, metas, inicio = 1 }) {
  return new Function('REGISTRO_IN', `
    var REGISTRO = REGISTRO_IN;
    var anclaSemana = new Date('${ancla}T00:00:00');
    var HOY = new Date('${hoy}T00:00:00');
    var inicioSemana = ${inicio};
    var DIAS_SEMANA = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
    var NOMBRE_DIA = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
    function iso(d){ return d.toISOString().slice(0,10); }
    function fmtFecha(d){ return iso(d); }
    function reservaDeHoy(){ return 0; } var EVENTOS = {};
    function isoDe(d){ return iso(d); }
    function apartarParaEvento(m){ return m; }
    ${fn('function calDe(')}
    ${fn('function quitarCalorias(')}
    ${fn('function sueloDelDia(')}
    ${fn('function acotarMeta(')}
    ${fn('function sinNegativos(')}
    ${fn('function metaDelDia(')}
    ${fn('function sumaDesde(')}
    ${fn('function sumaSemana(')}
    ${fn('function diasQueQuedan(')}
    ${fn('function ultimoDia(')}
    ${fn('function metaCompensada(')}
    var P = ${metas.P}, C = ${metas.C}, G = ${metas.G};
    var comp = metaCompensada(P, C, G);
    return {
      quedan: diasQueQuedan(),
      diasRestantes: comp.diasRestantes,
      meta: comp.meta,
      cal: Math.round(calDe(comp.meta)),
      pisoTocado: comp.pisoTocado,
      techoTocado: comp.techoTocado,
      dia: sumaSemana().dia,
      ancla: iso(ultimoDia(inicioSemana))
    };`)(registro);
}

const DIA = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const METAS = { P: 150, C: 200, G: 60 };          // 1.940 cal, persona inventada
const CAL = METAS.P*4 + METAS.C*4 + METAS.G*9;

// ------------------------------------------------------------------
console.log('1. ENTRE CUÁNTOS DIVIDE Y CUÁNTOS ESCRIBE: EL MISMO NÚMERO');
{
  // Los 49 cruces: cada inicio de semana por cada día en el que estés.
  // 2026-12-13 es domingo, así que del 13 al 19 hay un día de cada.
  let malos = [];
  for (let inicio = 0; inicio < 7; inicio++) {
    for (let off = 0; off < 7; off++) {
      const hoy = new Date(Date.UTC(2026, 11, 13 + off));
      const iso = hoy.toISOString().slice(0, 10);
      // El ancla, como la calcula la app: el último `inicio` antes de hoy.
      const retro = (hoy.getUTCDay() - inicio + 7) % 7;
      const a = new Date(Date.UTC(2026, 11, 13 + off - retro));
      const r = montar({ ancla: a.toISOString().slice(0,10), hoy: iso,
                         metas: METAS, inicio });
      if (r.quedan.length !== r.diasRestantes) {
        malos.push(`inicio=${DIA[inicio]} hoy=${DIA[hoy.getUTCDay()]}: ` +
                   `reparte entre ${r.diasRestantes} y escribe ${r.quedan.length}`);
      }
    }
  }
  ok(malos.length === 0,
     'reparte entre tantos días como escribe, en los 49 cruces',
     malos.slice(0, 6).join('\n         '));

  // Y que el primero sea HOY: armar a partir de mañana perdería el día.
  const jue = montar({ ancla: '2026-12-14', hoy: '2026-12-17', metas: METAS });
  ok(jue.quedan.length === 4 && jue.quedan[0] === 'Jueves' &&
     jue.quedan[3] === 'Domingo' && jue.diasRestantes === 4,
     'un jueves: cuatro días, de Jueves a Domingo, y reparte entre cuatro',
     jue.quedan.join(', ') + ' · reparte entre ' + jue.diasRestantes);
}

// ------------------------------------------------------------------
console.log('\n2. SI TE COMES LO ARMADO Y LO APUNTAS, LA SEMANA CIERRA');
{
  // Tres días apuntados pasándose 300 cal cada uno, y se arma el jueves.
  const pasado = { P: 150, C: 230, G: 72 };    // 2.168 → +228 al día
  const reg = {
    '2026-12-14': pasado, '2026-12-15': pasado, '2026-12-16': pasado,
  };
  const r = montar({ ancla: '2026-12-14', hoy: '2026-12-17',
                     registro: reg, metas: METAS });

  ok(r.cal < CAL, 'pasarse baja el número del plan que se va a armar',
     r.cal + ' vs ' + CAL);

  // LA CUENTA ENTERA. 3 apuntados + 4 que quedan = 7 que cuentan.
  // Comerse `meta` los cuatro días que quedan tiene que dejar la semana
  // clavada en meta×7.
  const comido = ['P','C','G'].map(k => pasado[k] * 3);
  const total = { P: comido[0] + r.meta.P * 4,
                  C: comido[1] + r.meta.C * 4,
                  G: comido[2] + r.meta.G * 4 };
  const calTotal = total.P*4 + total.C*4 + total.G*9;
  ok(Math.abs(calTotal - CAL * 7) < 1,
     'y comerse esos cuatro días cierra la semana clavada en la meta',
     'la semana acabaría en ' + Math.round(calTotal) + ', esperaba ' + CAL * 7);

  // La proteína NO se compensa: es un suelo, no un presupuesto.
  ok(Math.round(r.meta.P) === METAS.P,
     'la proteína del plan no baja por haberse pasado de carbos',
     'salió ' + Math.round(r.meta.P));
}

// ------------------------------------------------------------------
console.log('\n3. UN DÍA SIN APUNTAR NI SUMA NI RESTA');
{
  // EL CASO DE MEZCLAR, EXACTO: comió del plan lunes y martes y no tocó
  // «Me comí esto»; miércoles sí lo apuntó. Esos dos días en blanco no
  // pueden leerse como ahorro ni como exceso.
  const r = montar({ ancla: '2026-12-14', hoy: '2026-12-17',
                     registro: { '2026-12-16': { P:150, C:200, G:60 } },
                     metas: METAS });
  ok(Math.abs(r.cal - CAL) < 2,
     'un día apuntado justo en la meta deja el plan en la meta',
     r.cal + ' vs ' + CAL);

  // Y sin NADA apuntado, no hay nada que compensar: la meta base.
  const limpio = montar({ ancla: '2026-12-14', hoy: '2026-12-17',
                          metas: METAS });
  ok(limpio.cal === CAL,
     'y con la semana entera en blanco, el plan sale a la meta base',
     limpio.cal + ' vs ' + CAL);

  // El que de verdad mata: pasarse UN día y tener el resto en blanco no
  // puede SUBIR la meta. Es el fallo que ya cazó el comentario del código.
  const paso = montar({ ancla: '2026-12-14', hoy: '2026-12-17',
                        registro: { '2026-12-16': { P:150, C:300, G:100 } },
                        metas: METAS });
  ok(paso.cal < CAL,
     'pasarse un día con los demás en blanco BAJA la meta, no la sube',
     paso.cal + ' vs ' + CAL);
}

// ------------------------------------------------------------------
console.log('\n4. CUANDO NO CABE EN LA SEMANA, SE DICE');
{
  // Una Navidad: tres días a 1,5 veces la meta. El saldo no cabe en los
  // cuatro que quedan sin bajar del suelo, así que el suelo muerde.
  const fiesta = { P: 225, C: 300, G: 90 };
  const r = montar({ ancla: '2026-12-14', hoy: '2026-12-20',
                     registro: {
                       '2026-12-14': fiesta, '2026-12-15': fiesta,
                       '2026-12-16': fiesta, '2026-12-17': fiesta,
                       '2026-12-18': fiesta, '2026-12-19': fiesta },
                     metas: METAS });
  ok(r.pisoTocado,
     'tras seis días pasándose, el domingo avisa de que tocó el suelo');
  ok(r.cal >= Math.min(1200, CAL),
     'y no escribe un plan por debajo del mínimo',
     r.cal + ' cal');
  ok(r.cal > 0, 'ni un plan de calorías negativas', r.cal + ' cal');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
