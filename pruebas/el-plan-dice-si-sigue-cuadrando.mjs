// EL PLAN ESCRITO SE CONGELA, Y LA PANTALLA NO TIENE POR QUÉ.
//
//  Al armar la semana con la IA, las calorías son las que cerraban la
//  semana EN ESE MOMENTO. Y ahí se quedan: el plan es texto. Si al día
//  siguiente se apunta la cena que faltaba, el anillo del Diario se
//  recoloca solo y el plan no.
//
//  Al armarlo ya se pregunta por los huecos —`huecosDeLaSemana`—, pero eso
//  solo tapa lo que se sabía al pulsar el botón. Esto tapa el resto: la
//  pantalla del plan dice EN VIVO si lo escrito sigue cuadrando.
//
//  Lo importante es cuándo SE CALLA. Sumar las calorías de un plan al que
//  le faltan daría un total corto, y de ahí saldría el aviso al revés
//  —«te sobran 600 calorías»— por no saber cuánto pesa una comida. Un
//  aviso al revés en una app de comida es peor que ningún aviso.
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

// Sus metas: 2.047 cal. `metaCompensada` se dobla para poder mover lo que
// toca hoy sin montar media app; todo lo demás va de verdad.
const correr = (delDia, esHoy, tocaHoy, metas) => new Function('delDia', 'esHoy', `
  function mil(n){ return String(n); }
  function calDe(m){ return m.P*4 + m.C*4 + m.G*9; }
  function leerMetas(){ return ${JSON.stringify(metas === undefined ? {P:163,C:207,G:63} : metas)}; }
  function metaCompensada(P, C, G){
    ${tocaHoy === null ? 'throw new Error("sin semana");' : ''}
    // Como acotarMeta: la proteina no se toca y el resto se escala para
    // que el total salga clavado. Escalar los tres daba 1.877 por 1.797.
    // (Sin acentos ni comillas invertidas: esto va dentro de una plantilla.)
    var r = (${tocaHoy} - P*4) / (C*4 + G*9);
    return { meta: { P: P, C: C*r, G: G*r } };
  }
  ${fn('function huellaTexto(')}
  ${fn('function kcalDe(')}
  ${fn('function avisoDeHoyContraElPlan(')}
  return avisoDeHoyContraElPlan(delDia, esHoy);`)(delDia, esHoy);

// LAS COMIDAS SE ARMAN CON `comidaConCuenta`, LA DE VERDAD, y no a mano.
//
//  Esta prueba estuvo en verde mientras el aviso estaba MUERTO. Montaba
//  las comidas a mano con su `kcal` puesto, y asi el aviso salia aqui
//  perfecto; en la app no salia nunca, porque `volcarPlan` borraba esas
//  kcal al guardar y ningun plan las tenia. Verde contra un dato que no
//  existe en la realidad.
//
//  Desde el 21-dic la cuenta se guarda atada a la huella de su texto, y
//  estas comidas se construyen con la MISMA funcion que las guarda. Si
//  alguien vuelve a romper esa cadena, estas pruebas caen con ella.
const { huellaTexto, comidaConCuenta } = new Function(`
  ${fn('function huellaTexto(')}
  ${fn('function comidaConCuenta(')}
  return { huellaTexto, comidaConCuenta };`)();

const dia = (kcals) => kcals.map((k, i) => comidaConCuenta({
  dia: 'Lunes',
  momento: ['Desayuno','Comida','Snack','Cena'][i],
  texto: ['Huevos con frijol', 'Pollo con arroz', 'Yogur', 'Atun con tostadas'][i],
  kcal: k,
}));

console.log('1. CUANDO EL PLAN TRAE DE MÁS, LO DICE');
{
  // Plan de 2.047 y hoy le tocan 1.797: cenó pizza y viene compensando.
  const h = correr(dia([550, 720, 260, 517]), true, 1797);
  ok(/Hoy te tocan 1797 cal y este plan trae 2047/.test(h),
     'dice los dos números, el que toca y el que trae', h.slice(0, 90));
  ok(/250 de más/.test(h), 'y cuánto sobra', h);
  ok(/class="plan-desfase sobra"/.test(h), 'y se pinta en ámbar: hay que quitar');
  ok(/la proteína no/.test(h),
     'y dice de dónde quitarlo: del carbohidrato, no de la proteína');
}

console.log('\n2. Y CUANDO TRAE DE MENOS, TAMBIÉN');
{
  const h = correr(dia([400, 500, 200, 400]), true, 2047);   // 1.500 contra 2.047
  ok(/547 de menos/.test(h), 'dice cuánto falta', h.slice(0, 120));
  // La CLASE, no la palabra: el texto también lleva «por debajo» y buscar
  // trozos sueltos confunde lo que se pinta con lo que se dice.
  ok(/class="plan-desfase"/.test(h) && !/plan-desfase sobra/.test(h),
     'y en verde: comer más no es un problema que arreglar', h.slice(0, 60));
  ok(/puedes comer un poco más de lo que pone/.test(h),
     'y lo dice como permiso, no como regaño');
}

console.log('\n3. PERO SE CALLA CUANDO NO SABE, QUE ES LO QUE IMPORTA');
{
  // UNA sola comida sin kcal y se calla. Esto es el corazón de la prueba:
  // sumar tres de cuatro daría «te sobran 500» cuando no sobra nada.
  // SE ANULA LA COMIDA GRANDE a propósito. Con la pequeña, la suma
  // truncada caía dentro del 5% y la prueba pasaba aunque el código
  // sumara mal: una mutación lo enseñó. Sin la comida del mediodía, sumar
  // lo que queda daría 1.327 contra 1.797 y saldría «te faltan 470» —el
  // aviso exactamente al revés, por no saber cuánto pesa un plato—.
  const falta = dia([550, 720, 260, 517]);
  falta[1].kcal = null;
  ok(correr(falta, true, 1797) === '',
     'con una comida sin calorías, ni una palabra',
     'dijo: ' + correr(falta, true, 1797).slice(0, 90));

  const faltaChica = dia([550, 720, 260, 517]);
  faltaChica[2].kcal = null;
  ok(correr(faltaChica, true, 1797) === '',
     'y da igual que la que falte sea la pequeña',
     'dijo: ' + correr(faltaChica, true, 1797).slice(0, 90));

  // El cero va en la comida del mediodía por lo mismo: en el snack, lo que
  // queda sumaba casi lo que tocaba y el fallo se escondía detrás del 5%.
  const cero = dia([550, 0, 260, 517]);
  ok(correr(cero, true, 1797) === '',
     'y un cero tampoco cuenta como dato: nadie come una comida de 0 cal',
     'dijo: ' + correr(cero, true, 1797).slice(0, 90));

  const viejo = [{ dia: 'Lunes', momento: 'Comida', texto: 'pollo y arroz' }];
  ok(correr(viejo, true, 1797) === '',
     'un plan de los de antes, sin calorías, no dice nada');
}

console.log('\n4. Y SOLO HABLA DEL DÍA DE HOY');
{
  ok(correr(dia([550, 720, 260, 517]), false, 1797) === '',
     'al plan del sábado no hay nada que compararle');
  ok(correr([], true, 1797) === '', 'y un día sin comidas tampoco');
}

console.log('\n5. NI MOLESTA POR UNA DIFERENCIA QUE NO IMPORTA');
{
  // El mismo 5% que se le exige a la IA al armar y que usa `planDesfasado`.
  ok(correr(dia([520, 680, 250, 500]), true, 2000) === '',
     'una diferencia del 2,5% se calla: avisar sería ruido');
  const justo = correr(dia([560, 730, 270, 540]), true, 1900);   // 2.100 vs 1.900
  ok(/de más/.test(justo), 'pero un 10% sí se dice', justo.slice(0, 80) || '(nada)');
}

console.log('\n6. Y SI NO HAY CON QUÉ COMPARAR, NO REVIENTA');
{
  ok(correr(dia([550, 720, 260, 517]), true, null) === '',
     'si la meta del día no se puede calcular, se calla en vez de romperse');
  ok(correr(dia([550, 720, 260, 517]), true, 1797, null) === '',
     'y sin metas en el perfil, igual');
}

console.log('\n7. Y ESTÁ ENCHUFADO DONDE SE VE');
{
  const pm = fn('function pintarMiPlan(');
  ok(/avisoDeHoyContraElPlan\(delDia, esHoy\)/.test(pm),
     'la pantalla del plan lo pinta');
  // Entre las pestañas y los platos: lo que dice cambia cómo se leen los
  // platos de debajo, así que va ANTES de ellos.
  ok(/tabs \+\s*\n?\s*\(\(como && !como\.sirve \? '' : avisoDeHoyContraElPlan\(delDia, esHoy\)\) \|\| avisoDelPlan\(como\)\) \+ platos/.test(pm.replace(/\r/g, '')),
     'y va entre las pestañas y los platos, no al final',
     pm.slice(pm.indexOf('cont.innerHTML'), pm.indexOf('cont.innerHTML') + 140));

  const CSS = readFileSync(new URL('../docs/estilos/pantallas.css', import.meta.url), 'utf8');
  ok(/\.plan-desfase\{/.test(CSS), 'y tiene estilo, no sale como texto suelto');
  ok(/\.plan-desfase\.sobra\{/.test(CSS), 'con su variante de ámbar para cuando sobra');
}

console.log('5. Y SI ALGUIEN REESCRIBE UNA COMIDA, SE CALLA');
{
  // El caso que mato a este aviso durante semanas, ahora por escrito: una
  // comida cuya cuenta ya no es la de su texto no cuenta, y sin las cuatro
  // no hay total. Medio total diria «te faltan 500» por no saber cuanto
  // pesa una de las cuatro.
  const bueno = dia([550, 720, 260, 517]);
  ok(/Hoy te tocan 1797/.test(correr(bueno, true, 1797)),
     'con las cuatro cuentas buenas, habla');

  const tocado = bueno.slice();
  tocado[1] = { ...tocado[1], texto: tocado[1].texto + ' y una tortilla' };
  ok(correr(tocado, true, 1797) === '',
     'reescribe una comida y se calla',
     'la huella deja de casar: la cuenta vieja hablaba de un plato que ya ' +
     'no es ese');

  const viejo = bueno.map(({ kcal_de, ...resto }) => resto);
  ok(correr(viejo, true, 1797) === '',
     'y un plan guardado ANTES de esto, sin huellas, tampoco habla',
     'no se le inventa un total a un plan que nunca guardo sus cuentas');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
