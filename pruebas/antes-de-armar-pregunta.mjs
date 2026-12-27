// ARMAR COSTABA DINERO Y NO PREGUNTABA NADA.
//
//  Pulsar «Armar la semana» son unos siete pesos y un plan entero de una
//  sentada. Las cuatro cosas que más lo cambian —si toma proteína en
//  polvo, cuánto tiempo hay para cocinar, qué días come fuera y qué no
//  quiere esta vez— no se podían decir en ningún sitio: había que
//  acordarse de escribirlas en la Nota, cada vez y con las palabras
//  justas.
//
//  Ahora el botón abre una HOJA, y de la hoja sale a la IA.
//
//  LAS RESPUESTAS VIVEN EN LA NOTA, que es lo que ya viajaba en `gustos`.
//  No en una columna nueva: la Nota se lee, se corrige a mano y la ve el
//  entrenador. Una segunda copia en la base sería un segundo sitio donde
//  pueden no coincidir.
//
//  Y LO ESCRITO A MANO NO SE PIERDE. Es lo único que esto puede romper de
//  verdad: la Nota lleva lo que el entrenador escribió, y volcar la hoja
//  encima lo borraría sin que nadie se entere hasta semanas después.
import { readFileSync } from 'node:fs';

const APP  = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra) => { if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); } };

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

const ETIQ = APP.slice(APP.indexOf('var ETIQUETAS = {'),
                       APP.indexOf('};', APP.indexOf('var ETIQUETAS = {')) + 2);
const DIAS = "var DIAS_SEMANA = ['Lunes','Martes','Miércoles','Jueves'," +
             "'Viernes','Sábado','Domingo'];";

// Las cuatro funciones de verdad, con un campo de Nota de mentira.
function banco(notaInicial = '', evitar = '') {
  const campo = { value: notaInicial };
  const ev = { value: evitar };
  const doc = { getElementById: (id) =>
    id === 'peNota' ? campo : id === 'armarEvitar' ? ev : null };
  return new Function('document', 'ARMAR', `
    ${DIAS}
    ${ETIQ}
    ${fn('function notaSuelta(')}
    ${fn('function valorEn(')}
    ${fn('function volcarHojaArmar(')}
    // pintarHojaArmar toca el DOM y aqui no hay: se calla, que lo suyo
    // lo comprueba el apartado 4. (Sin acentos graves: esto va DENTRO de
    // una plantilla, y uno solo la cierra antes de tiempo.)
    function pintarHojaArmar(){}
    ${fn('function llenarHojaArmar(')}
    return { volcar: volcarHojaArmar, llenar: llenarHojaArmar,
             nota: function(){ return document.getElementById('peNota').value; },
             evitar: function(){ return document.getElementById('armarEvitar').value; } };`
  )(doc, arguments[2] || { prote: null, cocina: null, fuera: [], semana: false });
}

console.log('1. LA HOJA SE ABRE EN VEZ DE GASTAR EL DINERO');
{
  ok(/data-view="armar"/.test(HTML), 'la hoja existe');
  ok(/abrirHojaArmar\(false\)/.test(APP) && /abrirHojaArmar\(true\)/.test(APP),
     'y los dos botones de armar la abren');

  // Lo que NO puede pasar: que un botón siga llamando a la IA derecho.
  const pegar = APP.slice(APP.indexOf("getElementById('peGenerar')"),
                          APP.indexOf("getElementById('peGenerar')") + 420);
  ok(!/generarPlan\(false\)/.test(pegar) && !/generarPlan\(true\)/.test(pegar),
     'y ninguno llama ya a la IA sin pasar por ella', pegar.slice(0, 200));

  ok(/id="armarIr"/.test(HTML), 'y la hoja tiene su botón de armar');
  const ir = APP.slice(APP.indexOf("getElementById('armarIr')"),
                       APP.indexOf("getElementById('armarIr')") + 600);
  ok(ir.indexOf('volcarHojaArmar()') < ir.indexOf('generarPlan('),
     'que vuelca la Nota ANTES de armar: al revés iría la de antes');
}

console.log('\n2. LO ESCRITO A MANO NO SE PIERDE');
{
  // Esto es lo único que esto puede romper de verdad.
  const mano = 'Tomar agua entre comidas.\nSi da hambre, una fruta.';
  const b = banco(mano, 'nada de pescado',
                  { prote: 1, cocina: 'poco', fuera: ['Sábado'], semana: true });
  const salida = b.volcar();

  ok(salida.includes('Tomar agua entre comidas.'), 'la nota del entrenador sigue ahí');
  ok(salida.includes('Si da hambre, una fruta.'), 'entera, no la primera línea');
  ok(/Proteína en polvo: 1 medida al día \(30 g\)/.test(salida),
     'y arriba, lo que se respondió', salida);
  ok(/Cocina: poco tiempo/.test(salida), 'con el tiempo de cocina');
  ok(/Come fuera: Sábado/.test(salida), 'los días de comer fuera');
  ok(/Evitar: nada de pescado/.test(salida), 'y lo que no se quiere');

  // VOLCAR DOS VECES NO DUPLICA. Entrar, salir y volver a entrar es lo
  // más normal del mundo, y sin esto la Nota crece sola hasta que no cabe.
  const b2 = banco(salida, 'nada de pescado',
                   { prote: 1, cocina: 'poco', fuera: ['Sábado'], semana: true });
  const otra = b2.volcar();
  ok((otra.match(/Proteína en polvo:/g) || []).length === 1,
     'y volcar dos veces no deja dos líneas', otra);
  ok((otra.match(/Tomar agua/g) || []).length === 1,
     'ni duplica lo escrito a mano');
}

console.log('\n3. Y AL VOLVER, LA HOJA SE ACUERDA');
{
  // Si cada semana hay que volver a contestar lo mismo, la hoja es un
  // peaje y se contesta de cualquier manera.
  const nota = 'Proteína en polvo: 2 medidas al día (60 g)\n' +
               'Cocina: hay tiempo y gusta cocinar\n' +
               'Come fuera: Sábado, Domingo (algo pedible esos días)\n' +
               'Evitar: ya no más avena\n\nLo de siempre con el café.';
  const A = { prote: null, cocina: null, fuera: [], semana: false };
  const b = banco(nota, '', A);
  b.llenar();

  ok(A.prote === 2,            'se acuerda de las dos medidas', String(A.prote));
  ok(A.cocina === 'mucho',     'y de que hay tiempo de cocinar', String(A.cocina));
  ok(A.fuera.join(',') === 'Sábado,Domingo', 'y de los días de comer fuera',
     A.fuera.join(','));
  ok(b.evitar() === 'ya no más avena', 'y de lo que no se quiere', b.evitar());

  // «No» es una respuesta, no la falta de respuesta. Si volviera como
  // null, la hoja se abriría sin nada marcado y parecería sin contestar.
  const B = { prote: null, cocina: null, fuera: [], semana: false };
  banco('Proteína en polvo: no', '', B).llenar();
  ok(B.prote === 0, '«no» vuelve como «no», no como sin contestar', String(B.prote));

  // Una nota en blanco no inventa respuestas.
  const C = { prote: null, cocina: null, fuera: [], semana: false };
  banco('', '', C).llenar();
  ok(C.prote === null && C.cocina === null && !C.fuera.length,
     'y una nota vacía deja la hoja sin contestar');

  // Un día que no existe no se cuela: la Nota se puede editar a mano.
  const D = { prote: null, cocina: null, fuera: [], semana: false };
  banco('Come fuera: Sábado, Lunesito, Domingo', '', D).llenar();
  ok(D.fuera.join(',') === 'Sábado,Domingo',
     'y un día inventado a mano se descarta', D.fuera.join(','));
}

console.log('\n4. EL TOPE DE LA PROTEÍNA EN POLVO, EN LA HOJA Y EN LA IA');
{
  const FUN = readFileSync(
    new URL('../supabase/functions/asistente/index.ts', import.meta.url), 'utf8');
  const i = FUN.indexOf("if (accion === 'plan')");
  const prompt = FUN.slice(i, FUN.indexOf('finalMessage', i))
                    .replace(/`\s*\+\s*`/g, '').replace(/\s+/g, ' ');

  ok(/NUNCA MÁS DE 60 g DE POLVO AL DÍA/.test(prompt),
     'la IA tiene el tope de 60 g al día');
  ok(/dos medidas de 30 g/.test(prompt), 'dicho también en medidas');
  ok(/120 kcal, 25 g de proteína, 2 g de carbohidratos y 1 g de grasa/.test(prompt),
     'y los números del aislado, para no inventárselos');
  ok(/Úsala SOLO si te lo piden/.test(prompt),
     'y solo si se pide: un plan con polvo para quien no lo toma no se sigue');

  // Y LA HOJA NO OFRECE PASARSE. Tres opciones, y la última es el tope.
  const opts = (HTML.match(/data-prote="(\d)"/g) || []).map(s => +s.match(/\d/)[0]);
  ok(opts.join(',') === '0,1,2', 'la hoja ofrece no, una o dos medidas', opts.join(','));
  ok(/60 g, que es el tope/.test(HTML), 'y dice en pantalla que dos es el tope');

  // La hoja y la IA tienen que decir el MISMO número. Si la hoja ofreciera
  // tres medidas, el plan saldría contra su propia regla.
  ok(Math.max(...opts) * 30 === 60, 'y lo que más ofrece la hoja son los 60 g del tope');
}

console.log('\n5. ARMAR LA SEMANA NO BORRA LO QUE ACABAS DE CONTESTAR');
{
  // Armar la semana pisa la nota entera con la que devuelve la IA. Eso
  // estaba bien cuando la nota era solo prosa; desde que las cuatro
  // respuestas viven ahí, pisarla las borra —y la hoja se abriría en
  // blanco la vez siguiente, preguntando otra vez lo que acabas de
  // contestar—.
  const i = APP.indexOf('if(r.nota && (semana ||');
  let j = APP.indexOf('{', i), n = 0, bloque = '';
  for (let k = j; k < APP.length; k++) {
    if (APP[k] === '{') n++;
    else if (APP[k] === '}' && --n === 0) { bloque = APP.slice(i, k + 1); break; }
  }

  const campo = { value: 'Proteína en polvo: 2 medidas al día (60 g)\n' +
                         'Come fuera: Domingo (algo pedible esos días)\n\n' +
                         'Lo de siempre con el café.' };
  const doc = { getElementById: () => campo };
  new Function('document', 'r', 'semana', `
    ${ETIQ}
    ${fn('function notaSuelta(')}
    var campoNota = document.getElementById('peNota');
    ${bloque}`
  )(doc, { nota: 'Plan de volumen con cinco comidas.' }, true);

  ok(/Proteína en polvo: 2 medidas al día \(60 g\)/.test(campo.value),
     'la proteína en polvo sigue contestada', campo.value);
  ok(/Come fuera: Domingo/.test(campo.value), 'y los días de comer fuera');
  ok(campo.value.includes('Plan de volumen con cinco comidas.'),
     'y la nota nueva de la IA entra igual');
  ok(!campo.value.includes('Lo de siempre con el café.'),
     'reemplazando la prosa vieja, que es lo que esto sí debe pisar');
}

console.log('\n6. CUÁNTAS VECES QUIERE COMER');
{
  const { stripTypeScriptTypes } = await import('node:module');
  const FUN = readFileSync(
    new URL('../supabase/functions/asistente/index.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const suya = (n) => { const i = FUN.indexOf('function ' + n); return FUN.slice(i, FUN.indexOf('\n}\n', i) + 3); };
  const s = new Function(stripTypeScriptTypes(
    ['momentosPedidos', 'soloEsosMomentos', 'textoDeMomentos'].map(suya).join('\n')) +
    'return { momentosPedidos, soloEsosMomentos, textoDeMomentos };')();

  const opts = (HTML.match(/data-comidas="(\d)"/g) || []).map((x) => +x.match(/\d/)[0]);
  ok(opts.join() === '2,3,4', 'la hoja ofrece dos, tres o cuatro', opts.join());

  // DE PUNTA A PUNTA: lo que escribe la hoja lo entiende la función, y al
  // volver a abrirla sigue marcado.
  const espero = { 2: 'Comida,Cena', 3: 'Desayuno,Comida,Cena', 4: 'Desayuno,Comida,Cena,Snack' };
  for (const n of opts) {
    const nota = banco('Sin cebolla.', '', { comidas: n, prote: 0, cocina: null, fuera: [] }).volcar();
    ok(String(s.momentosPedidos(nota)) === espero[n], n + ' veces → ' + espero[n], nota);
    const A = {}; banco(nota, '', A).llenar();
    ok(A.comidas === n, '   y la hoja se acuerda', String(A.comidas));
    ok(nota.includes('Sin cebolla.'), '   sin perder lo escrito a mano');
  }
  ok(s.momentosPedidos('Comidas al día: 1').length === 2 && s.momentosPedidos('Comidas al día: 6').length === 4,
     'a mano, nunca menos de dos ni más de las que caben');
  ok(s.momentosPedidos('') === null && /snack solo si hace falta/.test(s.textoDeMomentos(null)),
     'sin contestar, todo sigue como antes');

  const ESQ = { properties: { comidas: { items: { properties: { momento: { enum: ['Desayuno', 'Comida', 'Cena', 'Snack'] } } } } } };
  const enumDe = (e) => e.properties.comidas.items.properties.momento.enum.join();
  ok(enumDe(s.soloEsosMomentos(ESQ, ['Comida', 'Cena'])) === 'Comida,Cena' && enumDe(ESQ).includes('Snack'),
     'la IA no puede escribir otro momento, y el esquema de los demás queda intacto');
  ok(/NO HAY SNACK/.test(s.textoDeMomentos(['Comida', 'Cena'])) &&
     !/NO HAY SNACK/.test(s.textoDeMomentos(espero[4].split(','))), 'y se le dice cuándo no hay snack');

  // La Nota más larga que puede salir de la hoja tiene que llegar entera.
  const larga = banco('', 'x'.repeat(140), { comidas: 3, prote: 2, cocina: 'poco',
    fuera: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] }).volcar();
  const tope = +/cuerpo\.gustos \|\| ''\)\.trim\(\)\.slice\(0, (\d+)\)/.exec(FUN)[1];
  ok(larga.length <= tope, 'y la Nota más larga de la hoja cabe', larga.length + ' de ' + tope);
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
