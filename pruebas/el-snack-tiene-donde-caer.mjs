// EL SNACK LLEVABA DESDE SIEMPRE SIN SITIO DONDE CAER.
//
//  `diary_entries` acepta 'Snack' desde la migración 0001. La IA escribe
//  uno en el plan CASI TODOS LOS DÍAS: siete de las veintiocho comidas de
//  cada plan, los cuatro. Pero el Diario solo tenía tres filas.
//
//  Así que esa comida no se podía apuntar de un toque. La tarjeta del plan
//  lo decía con todas sus letras —«este lo apuntas tú en el Diario»— y en
//  el Diario no había dónde. Doscientas noventa calorías al día que o se
//  metían a mano en otra fila o no se apuntaban; y de lo apuntado comen el
//  cierre del lunes, la adherencia y lo que ve el entrenador.
//
//  No se perdió nada por el camino: había CERO apuntes de 'Snack' en la
//  base, así que nadie llegó a escribir en un sitio invisible. Lo que se
//  perdía era la comida entera.
//
//  Y DE PASO, LOS PESOS. El Diario solo sabe seis unidades: Gramos, Pieza,
//  Servicio, Taza, Cucharada y Onzas. «6 claras» no es ninguna. Y
//  «cucharadita» es peor que no estar, porque se parece a una que sí
//  existe: dos cucharadas de aceite son 27 g y dos cucharaditas 9 g.
import { readFileSync } from 'node:fs';

const APP  = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const FUN  = readFileSync(
  new URL('../supabase/functions/asistente/index.ts', import.meta.url), 'utf8');
const SQL  = readFileSync(
  new URL('../supabase/migrations/0001_esquema_base.sql', import.meta.url), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra) => { if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); } };

// EL TEXTO QUE LE LLEGA AL MODELO, NO EL CÓDIGO QUE LO ESCRIBE.
//
//  El prompt va partido en trozos pegados con `` ` + ` ``, y el corte cae a
//  mitad de frase: «9 g de aceite ` + `(2 cucharaditas)». Buscar la frase
//  entera en el código no la encuentra nunca —y una prueba que no encuentra
//  nada aprueba cualquier cosa—. Así que primero se quitan las junturas, y
//  lo que queda es la cadena que el modelo lee.
function texto() {
  const i = FUN.indexOf("if (accion === 'plan')");
  return FUN.slice(i, FUN.indexOf('finalMessage', i))
            // LOS COMENTARIOS FUERA, Y ESTO NO ES COSMÉTICO.
            //  Cada regla del prompt lleva encima un comentario que
            //  explica por qué está, y el comentario repite su título.
            //  Buscando en el fichero crudo, estas comprobaciones
            //  encontraban el COMENTARIO y daban por buena una regla que
            //  podía no existir. Un comprobador que aprueba la
            //  explicación de la regla en vez de la regla no comprueba
            //  nada, igual que uno que no encuentra nada.
            .split('\n').filter(function(l){ return l.trim().indexOf('//') !== 0; })
            .join('\n')
            .replace(/`\s*\+\s*`/g, '')
            .replace(/\s+/g, ' ');
}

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

console.log('1. LAS CUATRO COMIDAS, EN LOS CUATRO SITIOS QUE TIENEN QUE COINCIDIR');
{
  // Si uno solo de estos cuatro se queda en tres, el snack vuelve a caerse
  // por un hueco distinto. Por eso se comprueban juntos.
  ok(/check \(meal in \('Desayuno','Comida','Cena','Snack'\)\)/.test(SQL),
     'la base lo acepta (y lo aceptaba desde la 0001)');

  const comidas = APP.slice(APP.indexOf('var COMIDAS = {'),
                            APP.indexOf('\n', APP.indexOf('var COMIDAS = {')));
  ok(/Snack: \[\]/.test(comidas), 'la lista de comidas del Diario lo incluye',
     comidas);

  ok(/data-meal="Snack"/.test(HTML), 'el Diario tiene su fila');
  ok(/data-cal="Snack"/.test(HTML),  'y la fila enseña sus calorías');

  // El orden importa: el snack va detrás de la cena, como en el plan.
  const iCena  = HTML.indexOf('data-meal="Cena"');
  const iSnack = HTML.indexOf('data-meal="Snack"');
  ok(iSnack > iCena, 'y va después de la cena, como en el plan');

  // Las cuatro que pinta el plan y las cuatro del Diario son las mismas.
  const MOM = APP.slice(APP.indexOf('var MOMENTOS = ['),
                        APP.indexOf('];', APP.indexOf('var MOMENTOS = [')));
  for (const m of ['Desayuno', 'Comida', 'Cena', 'Snack'])
    ok(MOM.includes(`'${m}'`) && HTML.includes(`data-meal="${m}"`),
       `«${m}» está en el plan y en el Diario`);
}

console.log('\n2. Y EL BOTÓN DE «ME COMÍ ESTO» LE SALE SOLO');
{
  // El botón no se añadió a mano para el snack: lo decide `COMIDAS`. Esto
  // ejecuta la función de verdad con las cuatro comidas y sin ellas.
  const hacer = (comidas, apuntado) => new Function('COMIDAS', 'yaApuntado', 'escapar', `
    ${fn('function botonDeApuntar(')}
    return botonDeApuntar('Snack');`)(comidas, () => apuntado, (x) => x);

  const con = hacer({ Desayuno: [], Comida: [], Cena: [], Snack: [] }, false);
  ok(/Me comí esto/.test(con), 'con su fila, el snack trae botón', con);
  ok(/data-apunta="Snack"/.test(con), 'y el botón sabe a qué comida apunta');

  const ya = hacer({ Snack: [] }, true);
  ok(/Apuntado hoy/.test(ya), 'y si ya se apuntó hoy, lo dice en vez del botón');

  // El aviso gris sigue existiendo, pero ya no habla de snacks: es la red
  // para un momento que esta versión no conozca.
  const sin = hacer({ Desayuno: [] }, false);
  ok(/lo apuntas tú en el Diario/.test(sin),
     'un momento desconocido sigue avisando en vez de dar un botón que no escribe');
  ok(!/fila de snack/.test(APP),
     'pero el aviso ya no dice que no hay fila de snack, porque la hay');
}

console.log('\n3. EL CHAT TAMBIÉN OFRECE LAS CUATRO');
{
  // Si la cámara reconoce una manzana a media tarde y el chat solo ofrece
  // tres sitios, acaba apuntada en la cena.
  ok(/\['Desayuno','Comida','Cena','Snack'\]/.test(APP),
     'el chat deja elegir «Snack» al apuntar lo que reconoce la cámara');
}

console.log('\n4. LAS CANTIDADES: LO QUE SE CUENTA Y LO QUE SE VIERTE');
{
  // Las seis unidades que el Diario sabe pesar. «Clara» no está, y
  // «cucharadita» se parece demasiado a «Cucharada», que sí.
  ok(/check \(unit in \('Gramos','Pieza','Servicio','Taza','Cucharada','Onzas'\)\)/.test(SQL),
     'las unidades del Diario son seis, y «clara» no es una');

  const prompt = texto();

  ok(/CANTIDADES/.test(prompt), 'a la IA se le dice cómo escribir una cantidad');
  ok(/Lo que se cuenta va por pieza/.test(prompt),
     'lo que se cuenta —huevos, tortillas— va por pieza');
  ok(/en GRAMOS con la medida de siempre entre paréntesis/.test(prompt),
     'y lo que se vierte, en gramos con la medida de siempre detrás');

  // LOS TRES EJEMPLOS, porque una regla sin ejemplo la cumple cada modelo
  // a su manera. Son los tres casos: el que se vierte y se cuenta por
  // piezas, el que se vierte y se mide en cucharadas, y el que ya estaba
  // bien escrito y sirve de molde.
  ok(/198 g de clara de huevo \(6 claras\)/.test(prompt), 'con el ejemplo de la clara');
  ok(/9 g de aceite \(2 cucharaditas\)/.test(prompt),     'el del aceite');
  ok(/70 g de pan integral tostado \(2 rebanadas\)/.test(prompt),
     'y el del pan, que es de donde salió la idea');

  ok(/Nunca «6 claras» ni «2 cucharaditas de aceite» a secas/.test(prompt),
     'y se le dice qué NO vale, con las dos formas exactas que escribía');
}

console.log('\n5. Y EL YOGUR, QUE ERA UN TERCIO DE TODAS LAS COMIDAS');
{
  // Treinta y siete de ciento dieciséis, casi todas desayunos de 300 g.
  // Llena, es barato en calorías y cumple la proteína, así que el modelo
  // tiraba de él cuando le apretaba el número.
  const prompt = texto();

  ok(/EL YOGUR, POCO Y EN EL SNACK/.test(prompt), 'el yogur queda para el snack');
  ok(/nada de 300 g de yogur de desayuno/.test(prompt),
     'y se le prohíbe por su nombre el desayuno que estaba escribiendo');

  // LA REGLA SOLA NO BASTA: si se le quita el yogur y no se le dice de
  // dónde sacar la proteína, la saca de donde sea. Por eso la alternativa
  // va en la misma frase.
  //
  //  Y SE BUSCA EN ESA FRASE, no en todo el prompt. «huevo» y «pollo»
  //  salen también en la regla de las cantidades, así que buscarlos
  //  sueltos daba por buena una versión que había borrado la lista entera.
  //  Lo comprobó una mutación que cambió «sácala de huevo, pollo,
  //  pescado…» por «sácala de donde puedas» y pasó la prueba.
  const iY = prompt.indexOf('Si te falta proteína');
  ok(iY > 0, 'y se le dice de dónde sacar la proteína en su lugar');
  const frase = prompt.slice(iY, prompt.indexOf('.', iY) + 1);
  for (const alt of ['huevo', 'pollo', 'pescado', 'carne magra', 'atún',
                     'frijoles', 'lentejas'])
    ok(frase.includes(alt), `con «${alt}» entre las alternativas`, frase);
  ok(/antes que de más yogur/.test(frase),
     'y se cierra diciendo que eso va ANTES que más yogur');
}

console.log('\n6. Y LA COHERENCIA, QUE ES DE LA QUE CUELGAN LAS DEMÁS');
{
  //  Un plan no es una suma que cuadra: es comida que alguien va a
  //  cocinar. El modelo sabe acertar el número —2.047 clavadas— y por eso
  //  mismo acaba escribiendo montones de ingredientes que suman bien y no
  //  son un plato.
  //
  //  Se ve en la grasa, que es la que más se usa para ajustar: «95 g de
  //  pollo deshebrado en caldo de lentejas con zanahoria y chayote, y
  //  14 g de aceite». El caldo está bien; esos 14 g de aceite no están EN
  //  nada. Nadie le echa aceite a un caldo de lentejas.
  const prompt = texto();

  ok(/COHERENCIA/.test(prompt), 'se le pide coherencia por su nombre');
  ok(/Esto es lo primero, por encima de cuadrar el número/.test(prompt),
     'y se le dice que va POR ENCIMA de cuadrar el número, que es lo que hace bien');
  ok(/un PLATO que alguien se sirve, no una lista de ingredientes que suma bien/
       .test(prompt),
     'un plato que alguien se sirve, no una lista que suma');

  ok(/LA GRASA TIENE QUE IR EN ALGO/.test(prompt),
     'y la grasa tiene que ir EN algo');
  ok(/NUNCA «y 14 g de aceite» al final, suelto/.test(prompt),
     'con el caso exacto que escribió, para que no haya duda de qué es «suelto»');

  // LAS DOS SALIDAS, y las dos son comida. Sin ellas la regla es un «no»
  // y el modelo tiene que inventarse el «entonces qué».
  ok(/o añades lo que la lleva —una ensalada— o la cambias por aguacate/
       .test(prompt),
     'y las dos salidas: la ensalada que lleva el aceite, o el aguacate');

  ok(/cámbiala aunque cuadre/.test(prompt),
     'y si se lee rara, se cambia aunque cuadre');
}

console.log('\nEL YOGUR, UNA VEZ AL DÍA, Y EL SNACK QUE APETECE');
{
  const p = texto();

  // LA REGLA DE ANTES NO BASTABA, Y ESO ES LO QUE ESTO FIJA.
  //  Decía «poco y en el snack», y salía yogur en el desayuno Y en el
  //  snack del mismo día —290 g y 180 g el martes—. Cada uno, mirado
  //  solo, cumplía. Lo que faltaba era el total.
  const limite = p.slice(p.indexOf('UNA VEZ AL DÍA COMO MUCHO'));
  ok(/UNA VEZ AL DÍA COMO MUCHO, en total/.test(p),
     'el yogur va una vez al día, contando el día entero');
  ok(/Si ya hay yogur en el snack, no lo pongas también en el desayuno/
       .test(limite.slice(0, 220)),
     'y lo dice con el caso que pasó, no en abstracto');

  // Y EL SNACK PUEDE APETECER. Un plan que solo sabe a yogur y almendras
  // se abandona a la tercera semana, y un plan abandonado no adelgaza.
  const gusto = p.slice(p.indexOf('EL SNACK NO TIENE QUE SER SANO'),
                        p.indexOf('EL SNACK NO TIENE QUE SER SANO') + 420);
  ok(/Dos o tres veces por semana/.test(gusto),
     'el snack puede apetecer, dos o tres veces por semana', gusto.slice(0, 160));
  ok(/pan de dulce/.test(gusto) && /galletas/.test(gusto) &&
     /chocolate amargo/.test(gusto),
     'y dice con qué: pan de dulce, galletas, chocolate amargo');

  // PERO EN GRAMOS, QUE ES LA MITAD DEL ARREGLO. Sin gramos no se puede
  // apuntar ni cuadrar, y «unas galletas» son cuatro raciones.
  ok(/EN GRAMOS y lo descuentas del día/.test(gusto),
     'en gramos y descontado del día');
  ok(/Nunca «un paquete de galletas»/.test(gusto),
     'nunca el paquete: eso no es una cantidad', gusto);
  ok(/«2 galletas \(24 g\)»/.test(gusto) && /«una concha de 70 g»/.test(gusto),
     'y lo enseña escrito, que es como se copia');

  // Las dos reglas tienen que convivir: que el snack pueda ser un gusto
  // no deshace el tope de la proteína en polvo ni el de la coherencia.
  ok(/NUNCA MÁS DE 60 g DE POLVO AL DÍA/.test(p) && /COHERENCIA/.test(p),
     'y no se llevaron por delante el tope del polvo ni la coherencia');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
