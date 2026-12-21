// EL AVISO QUE NO PODÍA SALIR NUNCA.
//
// Un plan escrito SE CONGELA: se arma el lunes con las calorías de ese
// día y ahí se queda. Si el miércoles comes fuera y te pasas, el anillo
// del Diario se recoloca solo y el plan no. El sábado la pantalla del
// plan te sigue diciendo que te comas lo de antes.
//
// Para eso existe `avisoDeHoyContraElPlan`, que dice en vivo «hoy te
// tocan 1.650 cal y este plan trae 2.050». Su propio comentario explica
// por qué: «el plan no cambia, pero deja de mentir en silencio».
//
// NO PODÍA SALIR NUNCA. Necesita el `kcal` de cada comida del día, y
// `volcarPlan` los borraba al guardar —a propósito y con razón: el texto
// se reescribe y el número le sobreviviría, hablando de una comida que
// ya no es esa—. Comprobado en un plan real de la app: 28 comidas, cero
// con `kcal`. Escrito, desplegado, probado, y muerto.
//
// EL ARREGLO no es dejar de borrarlo, que traería de vuelta el número
// huérfano. Es guardar la cuenta ATADA A LA HUELLA DEL TEXTO del que
// salió: si el texto cambia —aquí, desde otro teléfono o a mano en la
// base— la huella deja de casar y el número se ignora solo.
//
// LO QUE SE PRUEBA AQUÍ, ejecutando las funciones de verdad:
//
//   · Que al guardar la cuenta viaje, y siempre con su huella.
//   · Que un texto reescrito INVALIDE la cuenta, por los tres caminos:
//     reescrito en el editor, cambiado por detrás, o un `kcal` suelto
//     sin huella.
//   · Que el aviso se calle si una sola comida del día no cuadra.
//   · Y que cuando todas cuadran, hable con el total bueno.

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

const { huellaTexto, kcalDe, comidaConCuenta } = new Function(`
  ${sacar('function huellaTexto(')}
  ${sacar('function kcalDe(')}
  ${sacar('function comidaConCuenta(')}
  return { huellaTexto, kcalDe, comidaConCuenta };
`)();

const COMIDA = {
  dia: 'Sábado', momento: 'Comida',
  texto: '160 g de pechuga de pollo a la plancha con 220 g de arroz cocido.',
  kcal: 620,
};

// ------------------------------------------------------------------
console.log('\nLa huella');
{
  const a = huellaTexto(COMIDA.texto);
  ok(typeof a === 'string' && a.length > 0, 'devuelve algo', 'huella = ' + a);
  ok(a === huellaTexto(COMIDA.texto), 'el mismo texto da la misma huella siempre',
     'si no, la cuenta se invalidaría sola al segundo vistazo y el aviso ' +
     'volvería a estar muerto');
  ok(a !== huellaTexto(COMIDA.texto + ' '),
     'y un solo espacio de más ya la cambia');
  ok(huellaTexto('180 g de pollo') !== huellaTexto('160 g de pollo'),
     'cambiar los gramos cambia la huella, que es el caso que importa');
  ok(huellaTexto('') === huellaTexto(''), 'el texto vacío no revienta');
  ok(/^[0-9a-z]+$/.test(a) && a.length <= 8,
     'y cabe en ocho caracteres: guardar el texto otra vez sería duplicar ' +
     'el plan en la base para comparar dos cadenas', 'huella = ' + a);
}

// ------------------------------------------------------------------
console.log('\nAl guardar, la cuenta va atada o no va');
{
  const g = comidaConCuenta(COMIDA);
  ok(g.kcal === 620, 'la cuenta viaja', JSON.stringify(g));
  ok(g.kcal_de === huellaTexto(COMIDA.texto), 'y su huella con ella');
  ok(g.texto === COMIDA.texto && g.dia === 'Sábado' && g.momento === 'Comida',
     'con el día, el momento y el texto intactos');

  const sin = comidaConCuenta({ dia: 'Lunes', momento: 'Cena', texto: 'Lo que sea' });
  ok(sin.kcal === undefined && sin.kcal_de === undefined,
     'una comida escrita a mano no inventa cuenta',
     'la IA es quien cuenta; un número puesto aquí sería inventado');

  const cero = comidaConCuenta({ ...COMIDA, kcal: 0 });
  ok(cero.kcal === undefined, 'y un cero no es una cuenta, es la falta de una');

  ok(!/kcal: c\.kcal \}/.test(sacar('function comidaConCuenta(')),
     'nunca se guarda un `kcal` sin su `kcal_de`',
     'un número huérfano es exactamente lo que esto viene a evitar');
}

// ------------------------------------------------------------------
console.log('\nY se ignora sola en cuanto el texto cambia');
{
  const g = comidaConCuenta(COMIDA);
  ok(kcalDe(g) === 620, 'tal cual se guardó, la cuenta vale');

  ok(kcalDe({ ...g, texto: g.texto + ' Y una tortilla.' }) === null,
     'si alguien le añade comida al texto, la cuenta deja de valer',
     'este es el caso de verdad: se reescribe el plan y el número viejo ' +
     'se quedaría hablando de una comida que ya no es esa');

  ok(kcalDe({ ...g, texto: '90 g de pechuga con 100 g de arroz.' }) === null,
     'y si lo reescribe entero, tampoco');

  ok(kcalDe({ dia: 'Lunes', momento: 'Cena', texto: 'Algo', kcal: 900 }) === null,
     'un `kcal` sin huella no se cree',
     'así los planes guardados ANTES de esto no empiezan a mentir de golpe');

  ok(kcalDe({ ...g, kcal_de: 'xxxxxx' }) === null, 'ni una huella que no casa');
  ok(kcalDe({ ...g, kcal: 0 }) === null, 'ni un cero');
  ok(kcalDe({ dia: 'Lunes', momento: 'Cena', texto: 'Algo' }) === null,
     'ni una comida sin cuenta ninguna');
  ok(kcalDe(null) === null, 'ni la nada');
}

// ------------------------------------------------------------------
console.log('\nEl aviso: todas o ninguna');
{
  const dia = [
    comidaConCuenta({ dia: 'Sábado', momento: 'Desayuno', texto: 'Huevos con frijol.', kcal: 450 }),
    comidaConCuenta({ dia: 'Sábado', momento: 'Comida', texto: 'Pollo con arroz.', kcal: 700 }),
    comidaConCuenta({ dia: 'Sábado', momento: 'Cena', texto: 'Atún con tostadas.', kcal: 500 }),
    comidaConCuenta({ dia: 'Sábado', momento: 'Snack', texto: 'Yogur con plátano.', kcal: 300 }),
  ];
  const todas = (l) => l.map(kcalDe);
  ok(todas(dia).every((n) => n !== null), 'un día recién armado cuadra entero');
  ok(todas(dia).reduce((a, b) => a + b, 0) === 1950, 'y suma 1.950');

  const roto = dia.slice();
  roto[2] = { ...roto[2], texto: 'Atún con tostadas y aguacate.' };
  ok(todas(roto).some((n) => n === null),
     'con una sola comida reescrita, el día deja de tener total fiable',
     'medio total es peor que ninguno: sumar las que haya daría un total ' +
     'corto y el aviso saldría al revés, «te sobran 600», por no saber ' +
     'cuánto pesa una comida');
}

// ------------------------------------------------------------------
// Y AQUÍ SE EJECUTA EL AVISO ENTERO, no sus piezas sueltas. Comprobarlo
// a trozos dejó pasar una mutación: cambiar el «si alguna no cuadra,
// cállate» por «si TODAS fallan, cállate» hacía que un día con una sola
// comida contada se diera por bueno, y el total saldría corto.
function montarAviso({ metas, comp }) {
  return new Function(`
    var METAS = ${JSON.stringify(metas)};
    var COMP  = ${JSON.stringify(comp)};
    function leerMetas(){ return METAS; }
    function metaCompensada(){ return { meta: COMP }; }
    function mil(n){ return String(n); }
    ${sacar('function calDe(')}
    ${sacar('function huellaTexto(')}
    ${sacar('function kcalDe(')}
    ${sacar('function avisoDeHoyContraElPlan(')}
    return avisoDeHoyContraElPlan;
  `)();
}

console.log('\nEl aviso, ejecutado');
{
  const DIA = [
    comidaConCuenta({ dia: 'Sábado', momento: 'Desayuno', texto: 'Huevos con frijol.', kcal: 450 }),
    comidaConCuenta({ dia: 'Sábado', momento: 'Comida', texto: 'Pollo con arroz.', kcal: 700 }),
    comidaConCuenta({ dia: 'Sábado', momento: 'Cena', texto: 'Atún con tostadas.', kcal: 500 }),
    comidaConCuenta({ dia: 'Sábado', momento: 'Snack', texto: 'Yogur con plátano.', kcal: 300 }),
  ];
  // El plan trae 1.950. Hoy, compensando lo de entre semana, le tocan
  // 1.650: 164 P, 150 C y 50 G salen 1.706... se ponen los macros que
  // den justo el número, que es lo que mira el aviso.
  const comp1650 = { P: 100, C: 162, G: 44 };     // 400 + 648 + 396 = 1.444
  const aviso = montarAviso({ metas: { P: 164, C: 206, G: 63 }, comp: comp1650 });

  const txt = aviso(DIA, true);
  ok(txt !== '', 'con el plan desfasado, habla', 'devolvió vacío');
  ok(txt.indexOf('1950') >= 0, 'y dice lo que trae el plan: 1.950', txt);
  ok(txt.indexOf('1444') >= 0, 'y lo que toca hoy: 1.444', txt);
  ok(txt.indexOf('sobra') >= 0, 'marcado como que sobra');
  ok(/la proteína no/.test(txt), 'y lo que se deja es carbohidrato, no proteína');

  ok(aviso(DIA, false) === '', 'en un día que no es hoy, no se compara nada');
  ok(aviso([], true) === '', 'y sin comidas, tampoco');

  // UNA SOLA COMIDA REESCRITA y el día entero se calla.
  const roto = DIA.slice();
  roto[2] = { ...roto[2], texto: 'Atún con tostadas y aguacate.' };
  ok(aviso(roto, true) === '',
     'con una comida reescrita se calla, aunque las otras tres cuadren');

  // Y EL CASO QUE DE VERDAD LO PRUEBA. Arriba, saltarse la comida rota
  // daba 1.450 contra 1.444 y el aviso se callaba IGUAL, por cuadrar: la
  // prueba pasaba con el fallo dentro. Aquí lo que toca son justo las
  // 1.950 del plan entero, así que saltarse una comida deja 1.450 contra
  // 1.950 y el aviso soltaría un «te faltan 500» que nadie ha medido.
  const comp1950 = montarAviso({ metas: { P: 164, C: 206, G: 63 },
                                 comp: { P: 150, C: 225, G: 50 } });
  ok(comp1950(DIA, true) === '', 'con el plan entero y 1.950, cuadra y se calla');
  ok(comp1950(roto, true) === '',
     'y con una comida reescrita SIGUE callándose, en vez de inventarse ' +
     'que le faltan 500',
     'medio total es peor que ninguno: diría «te faltan 500» solo porque ' +
     'no sabe cuánto pesa una de las cuatro comidas');

  // Y CUANDO CUADRA, SE CALLA.
  const justo = montarAviso({ metas: { P: 164, C: 206, G: 63 },
                              comp: { P: 120, C: 220, G: 65 } });  // 1.945
  ok(justo(DIA, true) === '',
     'si el plan y lo que toca se parecen, no dice nada: avisar sería ruido');
}

// ------------------------------------------------------------------
console.log('\nY está cableado donde tiene que estar');
{
  const sinCom = APP.replace(/^\s*\/\/.*$/gm, '');
  const aviso = sacar('function avisoDeHoyContraElPlan(');
  ok(/delDia\.map\(kcalDe\)/.test(aviso),
     'el aviso lee las cuentas con `kcalDe`, no con `c.kcal` a pelo',
     'leerlas a pelo es volver a creerse un número huérfano');
  ok(!/Number\(c\.kcal\)/.test(aviso), 'y ya no queda ningún `c.kcal` suelto ahí');

  ok((sinCom.match(/juntadas\.map\(comidaConCuenta\)/g) || []).length === 2,
     'los DOS caminos que escriben comidas armadas guardan la cuenta',
     'armar para uno mismo y copiarle el plan a otra persona: si solo uno ' +
     'la guardara, el aviso saldría a medias según por dónde se armó');
  // `return {...}` y no solo `{...}`: la propia `comidaConCuenta` arma ese
  // objeto con `var m =` antes de colgarle la cuenta, y buscarlo a secas
  // se encuentra a sí misma. La primera versión de esta prueba lo hizo.
  ok(!/return \{ dia: c\.dia, momento: c\.momento, texto: c\.texto \};/.test(sinCom),
     'y no queda ningún sitio que tire la cuenta al guardar',
     'era un `.map` que devolvía la comida pelada: por ahí se perdían ' +
     'todas las cuentas antes de llegar a la base');

  const volcar = sacar('function volcarDiaActual(');
  ok(/delete planComidas\[i\]\.kcal_de;/.test(volcar),
     'reescribir una comida en el editor se lleva su cuenta',
     'la huella ya la invalidaría al leerla, pero dejarla guardada es ' +
     'dejar basura en la base');
  ok(/planComidas\[i\]\.texto !== txt/.test(volcar),
     'y solo si el texto CAMBIÓ de verdad',
     'sin esa comparación, abrir y cerrar el editor sin tocar nada le ' +
     'borraría la cuenta a todo el plan');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
