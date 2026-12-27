// LA RESTA QUE NADIE HACÍA.
//
// La app mide el gasto real de cada quien y lo enseña en Perfil como «Tu
// gasto real». Y sabe qué objetivo tiene puesto. Lo que no hacía era
// restar una cosa de la otra.
//
// Y esa resta se abre sola, sin que nadie toque nada: las metas se ponen
// una vez, el gasto medido se afina semana a semana con lo apuntado, y
// los dos números se separan en silencio. Quien lo mira ve su objetivo y
// unas calorías, y no tiene forma de saber que ya no van juntos: la
// pantalla le sigue prometiendo un ritmo de kilos por semana que esas
// metas dejaron de dar.
//
// LOS NÚMEROS DE AQUÍ SON INVENTADOS. Este repositorio es público, así
// que la persona de la prueba no es nadie: pesa 80 kilos redondos y
// gasta 2.500 porque con esos sale limpia la cuenta, no porque sea de
// alguien.
//
// LO QUE SE PRUEBA, ejecutando `desvioDeMetas` de verdad:
//
//   · Que la resta salga bien, y que el ritmo que enseña salga del gasto
//     y no del desvío.
//   · Que EL SUELO DEL METABOLISMO BASAL mande sobre el factor del
//     objetivo. Escribir la cuenta a mano aquí daría el factor pelado y
//     el aviso prometería un número que la app nunca pondría; por eso
//     reusa `macrosPara`, la misma que corre el registro.
//   · Que cuente las ENFERMEDADES DECLARADAS, por lo mismo.
//   · Que SE CALLE sin medición. Comparar contra la fórmula es comparar
//     contra la estimación de población que esta app ya decidió no
//     creerse.
//   · Que SE CALLE por debajo de 100, que es el paso más pequeño que el
//     propio afinado se permite mover en una semana — pero que no use
//     ese límite como excusa para callarse siempre.
//   · Que avise en los dos sentidos, y con los tres objetivos.
//   · Y que no le toque los gramos a nadie.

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

function sacar(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no encuentro: ' + cab);
  let n = 0, j = APP.indexOf('{', i);
  for (; j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('llaves sin cerrar en ' + cab);
}

// Se monta `desvioDeMetas` con sus piezas de verdad y con las cuatro
// cosas que lee del mundo —el perfil, el gasto, las condiciones y las
// metas— puestas desde fuera. Así la prueba cambia los datos sin tocar
// la pantalla, que es lo único que no se puede montar aquí.
function montar({ gasto, medido, tmb, peso, objetivo, conds, metas,
                  aprendido = null }) {
  return new Function(`
    var MI_PERFIL = { aprendido_cierre: ${JSON.stringify(aprendido)} };
    var reg = { objetivo: ${JSON.stringify(objetivo)}, dias: 4, sexo: 'h' };
    var metasVigentes = ${JSON.stringify(metas)};
    function leerMetas(){ return metasVigentes; }
    function gastoParaDecidir(){
      return { tmb: ${tmb}, nivel: {f:1.55,t:'x'}, peso: ${peso}, alt: 175,
               edad: 40, gasto: ${gasto}, medido: ${medido} };
    }
    function condicionesElegidas(){ return ${JSON.stringify(conds || [])}; }
    ${/var KCAL_POR_KG = \d+;/.exec(APP)[0]}
    ${sacar('function calDe(')}
    ${sacar('var AJUSTE = {')}
    ${sacar('var REGLAS_SALUD = {')}
    ${sacar('function ajustarPorSalud(')}
    ${sacar('function macrosPara(')}
    ${sacar('function desvioDeMetas(')}
    return desvioDeMetas;
  `)();
}

// EL ARNÉS NO PUEDE MENTIR CON UN SILENCIO.
//
//  `desvioDeMetas` se traga sus excepciones a propósito: no va a
//  reventarle el Perfil a nadie por un aviso. Pero eso significa que una
//  pieza que falte AQUÍ sale como `null`, que es exactamente lo mismo
//  que «no hay desvío». La primera versión de esta prueba se dejó fuera
//  `KCAL_POR_KG` y dio por buenas diez comprobaciones que ni siquiera
//  llegaron a ejecutarse.
function montarOReventar(args, q) {
  const d = montar(args)();
  if (d === null) throw new Error(
    'el arnés está roto, no el código: ' + q + ' tenía que dar un desvío y ' +
    'dio null. Falta una pieza en `montar` y `desvioDeMetas` se la tragó.');
  return d;
}

//  gasto medido .................... 2.500
//  objetivo «bajar» ................ 2.500 × 0,80 = 2.000
//  su t.m.b. (1.700) no llega ...... manda el 2.000
//  metas puestas (160·260·70) ...... 2.310
//                                    -----
//                                      310 de más
const UNO = {
  gasto: 2500, medido: true, tmb: 1700, peso: 80,
  objetivo: 'bajar', conds: [], metas: { P: 160, C: 260, G: 70 },
};
const r2 = (n) => Math.round(n * 100) / 100;

// ------------------------------------------------------------------
console.log('\nLa resta, y los dos ritmos');
{
  const d = montarOReventar(UNO, 'el caso base');
  ok(d.tiene === 2310, 'lee bien lo que hay puesto: 2.310', 'tiene = ' + d.tiene);
  ok(d.pide === 2000, 'y lo que pide el objetivo: 2.000', 'pide = ' + d.pide);
  ok(d.dif === 310, 'la diferencia son 310 calorías al día', 'dif = ' + d.dif);
  ok(r2(d.ritmoAhora) === -0.17, 'con las puestas baja ~0,17 kg por semana',
     'ritmoAhora = ' + r2(d.ritmoAhora));
  ok(r2(d.ritmoPide) === -0.45, 'y con las que pide, ~0,45',
     'ritmoPide = ' + r2(d.ritmoPide));
  ok(r2(d.ritmoAhora) === r2((d.tiene - 2500) * 7 / 7700),
     'el ritmo sale del GASTO, no del desvío',
     'medirlo contra lo que pide daría el ritmo de la diferencia, que no ' +
     'es el ritmo al que nadie baja');
}

// ------------------------------------------------------------------
console.log('\nEl suelo del metabolismo basal manda');
{
  // Mismo objetivo, pero con un gasto al que el 0,80 le deja por debajo
  // de su basal: 2.000 × 0,80 = 1.600, y su t.m.b. es 1.700.
  const d = montarOReventar({ ...UNO, gasto: 2000 }, 'con el suelo por medio');
  ok(d.pide === 1700,
     'pide 1.700, que es su basal, y NO los 1.600 del factor',
     'pide = ' + d.pide + ' — si saliera 1.600, la cuenta estaría escrita a ' +
     'mano aquí en vez de salir de `macrosPara`, y el aviso prometería un ' +
     'número que la app nunca pondría');
}

// ------------------------------------------------------------------
console.log('\nY cuenta con las enfermedades declaradas');
{
  // Un aviso que comparara contra la cuenta SIN enfermedades le diría a
  // quien las tiene puestas un objetivo que la app nunca le pondría.
  // Se usa lactancia porque es la que más mueve —borra el déficit entero
  // y suma 450— y por tanto la que deja ver la diferencia sin discutir
  // decimales.
  const sin = montarOReventar(UNO, 'sin condiciones');
  const con = montarOReventar({ ...UNO, conds: ['lactancia'] }, 'con lactancia');
  ok(con.pide !== sin.pide,
     'con una enfermedad declarada, lo que pide el objetivo cambia',
     'sin: ' + sin.pide + ' · con: ' + con.pide +
     ' — si salen iguales, el aviso compara contra una persona distinta ' +
     'de la que lo está leyendo');
  ok(con.pide >= 2500,
     'la lactancia borra el déficit: pide el gasto entero o más, no 2.000',
     'pide = ' + con.pide);
  ok(con.dif < 0, 'y entonces las 2.310 pasan de sobrar a faltar',
     'dif = ' + con.dif);
}

// ------------------------------------------------------------------
console.log('\nSe calla cuando no debe hablar');
{
  ok(montar({ ...UNO, medido: false })() === null,
     'SIN MEDICIÓN no dice nada',
     'comparar contra la fórmula es comparar contra la estimación de ' +
     'población que esta misma app decidió no creerse');

  // Los dos límites se miden contra lo que PIDE (2.000), no contra lo
  // que hay puesto. La primera versión de esto los midió contra lo
  // puesto y pedía callarse con 300 calorías de desvío.
  const conCal = (cal) => ({ P: 160, C: Math.round((cal - 160 * 4 - 70 * 9) / 4), G: 70 });

  const d = montar({ ...UNO, metas: conCal(2000 + 97) })();
  ok(d === null, 'POR DEBAJO DE 100 se calla: es el paso más pequeño que el ' +
     'afinado se permite mover en una semana', d ? 'avisó con dif = ' + d.dif : '');

  const d2 = montar({ ...UNO, metas: conCal(2000 + 5) })();
  ok(d2 === null, 'y desde luego con cinco calorías de diferencia tampoco',
     d2 ? 'avisó con dif = ' + d2.dif : '');

  const d3 = montar({ ...UNO, metas: conCal(2000 + 180) })();
  ok(d3 !== null, 'pero con 180 de desvío sí habla: el límite no es una ' +
     'excusa para callarse siempre',
     'si esto no avisa, el umbral se ha ido por encima de lo que el propio ' +
     'afinado puede mover en una semana y el aviso deja de servir');

  // Y EL LÍMITE SON CALORÍAS FIJAS, no un porcentaje. A quien gasta
  // mucho, un 5% serían doscientas y pico, y el aviso se le apagaría
  // justo donde el afinado sí puede moverle las cosas: el tope de lo que
  // se mueve en una semana son 200 calorias para todo el mundo, coma lo
  // que coma, así que el umbral tiene que estar en esa misma escala.
  const grande = montarOReventar(
    { gasto: 4000, medido: true, tmb: 1900, peso: 110, objetivo: 'mantener',
      conds: [], metas: { P: 200, C: 605, G: 100 } },
    'alguien que gasta 4.000');
  ok(grande.dif === 120,
     'con 120 de desvío sobre 4.120 puestas, habla igual',
     'dif = ' + grande.dif + ' — con un umbral del 5% esto se callaría, ' +
     'porque 120 no llega a 206');

  ok(montar({ ...UNO, objetivo: 'loquesea' })() === null,
     'con un objetivo que no existe, no inventa nada');
}

// ------------------------------------------------------------------
console.log('\nAvisa en los dos sentidos y con los tres objetivos');
{
  const bajo = montarOReventar({ ...UNO, metas: { P: 160, C: 80, G: 40 } },
                               'comer muy por debajo');
  ok(bajo.dif < 0, 'si come MUY por debajo, también avisa',
     'un aviso que solo mira hacia arriba deja pasar justo al que se está ' +
     'quedando corto, que es el que peor acaba');

  const mant = montarOReventar({ ...UNO, objetivo: 'mantener' }, 'mantener');
  ok(mant.dif < 0, 'con «mantener», 2.310 se queda corto de 2.500',
     'dif = ' + mant.dif);

  const sub = montarOReventar({ ...UNO, objetivo: 'subir' }, 'subir');
  ok(sub.dif < 0, 'y con «subir» se queda más corto todavía', 'dif = ' + sub.dif);
  ok(sub.dif < mant.dif, 'subir pide más que mantener, y mantener más que bajar');
}

// ------------------------------------------------------------------
console.log('\nNo le toca los gramos a nadie');
{
  const metas = { P: 160, C: 260, G: 70 };
  const copia = JSON.stringify(metas);
  montar({ ...UNO, metas })();
  ok(JSON.stringify(metas) === copia,
     'después de avisar, las metas siguen exactamente igual',
     'mover los gramos es de la persona o del cierre, no de este aviso');

  const cuerpo = sacar('function desvioDeMetas(') + sacar('function pintarDesvioMetas(');
  ok(!/goalP\.value|goalC\.value|goalG\.value|escribirMetas\(/.test(cuerpo),
     'y el código del aviso no escribe en ningún campo de metas',
     'buscado en las dos funciones enteras');

  const sinCom = APP.replace(/^\s*\/\/.*$/gm, '');
  ok(/pintarDesvioMetas\(\);/.test(sinCom),
     'el aviso se pinta desde `pintarGastoReal`, que es quien repinta esa tarjeta',
     'los dos sitios que confirman metas llaman a `actualizarSemana()`, y esa ' +
     'llama a `pintarGastoReal()`: por eso un solo sitio basta');
}

// ------------------------------------------------------------------
console.log('\nY la pantalla tiene dónde enseñarlo');
{
  const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8');
  ['desvioBox', 'desvioTit', 'desvioCal', 'desvioNota'].forEach((id) => {
    ok(HTML.includes('id="' + id + '"'), 'existe #' + id);
  });
  ok(/id="desvioBox"[^>]*hidden/.test(HTML),
     'y nace escondido: sin medición no se enseña hueco ninguno');
}

console.log('EL CIERRE DE LOS LUNES MANDA SOBRE ESTE AVISO');
{
  // POR QUE SE CALLA. Este aviso compara contra una FORMULA: gasto por
  // 0,80 si quiere bajar. El cierre no usa formula, usa la historia de esa
  // persona, y la deja escrita en `aprendido_cierre`.
  //
  // En el primero que lo tuvo delante, lo aprendido decia que bajar por
  // escalones ya se habia probado, NO movio el peso y subio el hambre, y
  // que subir si funciono. O sea que el cierre ya habia probado justo lo
  // que este aviso recomienda. Seguir avisando no es informar: es empujar
  // a deshacer una decision tomada con mas datos, cada vez que abre el
  // Perfil.
  const d = montarOReventar(UNO, 'sin cierre que le lleve el numero');
  ok(d && d.dif > 0,
     'a quien puso sus macros a mano y ningun lunes le ha ajustado, se le avisa',
     JSON.stringify(d));

  const llevado = montar({ ...UNO,
    aprendido: 'Objetivo: bajar. Bajar por escalones NO movio peso y subio ' +
               'hambre; no repetir. Subir si funciono.' })();
  ok(llevado === null,
     'pero si el cierre ya le lleva el numero, este aviso se calla',
     JSON.stringify(llevado));

  // Y no basta con que exista la columna: vacia es «el cierre no ha
  // aprendido nada todavia», no «el cierre manda».
  ok(montar({ ...UNO, aprendido: '' })() !== null,
     'una columna vacia no cuenta como cierre al mando');
  ok(montar({ ...UNO, aprendido: null })() !== null,
     'ni una columna nula');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
