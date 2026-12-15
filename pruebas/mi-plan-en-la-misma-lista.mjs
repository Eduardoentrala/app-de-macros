// EL PLAN DE UNO MISMO, EN LA MISMA LISTA QUE LOS DEMÁS.
//
//  La pantalla de Plan estaba partida en dos: arriba «Tu plan», con los
//  platos de hoy, y abajo «Planes que escribes», con los de los demás. Para
//  escribir el propio había que ir por otro lado.
//
//  Dos caminos para lo mismo es uno que se olvida. Ahora el propio sale el
//  primero de la lista, con la misma pinta y una etiqueta tenue.
//
//  LA ETIQUETA NO ES ADORNO. En esta casa hay DOS EDUARDOS —él y su papá—,
//  y abrir el plan propio creyendo que es el del papá es reescribírselo a
//  la persona equivocada.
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

// UN DOM DE MENTIRA, PERO QUE DE VERDAD MUEVE NODOS. Sin esto, quitarle a
// `pintarPlanClientes` la llamada que recoloca el bloque no lo nota nadie:
// el doble de antes se tragaba `appendChild` sin hacer nada.
const nodo = (id) => ({ id, hijos: [],
  appendChild(h){ if (h.padre) h.padre.hijos = h.padre.hijos.filter(x => x !== h);
                  h.padre = this; this.hijos.push(h); },
  insertBefore(h){ if (h.padre) h.padre.hijos = h.padre.hijos.filter(x => x !== h);
                   h.padre = this; this.hijos.unshift(h); },
  get firstChild(){ return this.hijos[0] || null; },
  contains(h){ return this.hijos.indexOf(h) >= 0; } });

// Pinta la lista de verdad y devuelve el HTML más las filas que quedaron.
function pintar({ sesion, clientes, rol = 'coach', nombre = 'Eduardo Entrala',
                  tienePlan = true } = {}) {
  let html = '', oculto = null, cuenta = '';
  // Los tres nodos que se mueven, colgados como en el index: el bloque
  // empieza DENTRO de su propia pantalla, que es donde lo pone el HTML.
  // El bloque de «qué como hoy» cuelga de la pestaña y NO se mueve de ahí.
  // Se deja colgado para poder comprobar justo eso: que pintar la lista no
  // se lo lleva a ningún sitio.
  const bloque = nodo('planMio'), pestana = nodo('pestanaPlan');
  pestana.appendChild(bloque);
  const doc = { querySelector: () => null, getElementById: (id) => {
    if (id === 'planMio') return bloque;
    return {
      get textContent(){ return id === 'profNombre' ? nombre : ''; },
      set textContent(v){ if (id === 'planCuenta') cuenta = v; },
      set innerHTML(v){ if (id === 'planClientes') html = v; },
      set hidden(v){ if (id === 'planCoach') oculto = v; },
    };
  }};
  const filas = new Function('document', 'sesion', 'PLAN_CLIENTES', 'ROL', `
    ${fn('function escapar(')}
    ${fn('function iniciales(')}
    ${fn('function textoLlaves(')}
    function tengoPlan(){ return ${tienePlan}; }
    var PLAN_FILAS = [];
    ${fn('function pintarPlanClientes(')}
    pintarPlanClientes();
    return PLAN_FILAS;`)(doc, sesion, clientes, rol);
  return { html, filas, oculto, cuenta, bloqueEn: bloque.padre && bloque.padre.id };
}

const YO = { user: { id: 'yo-uuid', email: 'yo@ejemplo.com' } };
const OTROS = [
  { id: 'papa', nombre: 'Eduardo', correo: 'papa@ejemplo.com', tienePlan: true, iaApagadas: 0 },
  { id: 'mama', nombre: 'Leticia Quiroz Anaya', correo: 'mama@ejemplo.com', tienePlan: true, iaApagadas: 2 },
];

console.log('1. EL PROPIO SALE, Y SALE EL PRIMERO');
{
  const r = pintar({ sesion: YO, clientes: OTROS });
  ok(r.filas.length === 3, 'tres renglones: el suyo y los dos de siempre',
     r.filas.length + ' renglones');
  ok(r.filas[0].mio === true && r.filas[0].id === 'yo-uuid',
     'el suyo va primero, no perdido entre los otros',
     JSON.stringify(r.filas[0]));
  ok(r.filas[1].id === 'papa' && r.filas[2].id === 'mama',
     'y los demás conservan su orden');
  ok(/Eduardo Entrala/.test(r.html), 'con su nombre, el del perfil');
  ok(/yo@ejemplo\.com/.test(r.html), 'y su correo, como los demás');
}

console.log('\n2. Y SE DISTINGUE SIN GRITAR');
{
  const r = pintar({ sesion: YO, clientes: OTROS });
  ok(/<span class="cli-mio">mío<\/span>/.test(r.html),
     'lleva la etiqueta «mío» pegada al nombre', r.html.slice(0, 160));
  ok((r.html.match(/cli-mio/g) || []).length === 1,
     'y SOLO el suyo: una etiqueta en cada fila no distinguiría nada',
     (r.html.match(/cli-mio/g) || []).length + ' etiquetas');
  ok(/class="plan-cliente plan-cliente-mio"/.test(r.html),
     'y la fila se puede distinguir desde el estilo');

  const CSS = readFileSync(new URL('../docs/estilos/pantallas.css', import.meta.url), 'utf8');
  ok(/\.plan-cliente b \.cli-mio\{/.test(CSS), 'la etiqueta tiene estilo propio');
  ok(/display:inline/.test(CSS.slice(CSS.indexOf('.plan-cliente b .cli-mio{'),
                                     CSS.indexOf('.plan-cliente b .cli-mio{') + 260)),
     'y va EN LÍNEA: los `span` de esa fila son bloque y caería bajo el nombre');
  ok(/--ink-faint/.test(CSS.slice(CSS.indexOf('.plan-cliente b .cli-mio{'),
                                  CSS.indexOf('.plan-cliente b .cli-mio{') + 260)),
     'en el gris más tenue: es una marca, no un aviso');
}

console.log('\n3. LA PASTILLA DE IA NO SALE EN EL PROPIO');
{
  // Sus llaves se tocan en Perfil. Dos sitios para lo mismo es uno que se
  // queda atrás.
  const r = pintar({ sesion: YO, clientes: OTROS });
  ok((r.html.match(/data-plan-ia/g) || []).length === 2,
     'dos pastillas para dos personas, ninguna para él',
     (r.html.match(/data-plan-ia/g) || []).length + ' pastillas');
  const suya = r.html.slice(0, r.html.indexOf('data-plan-cli="1"'));
  ok(!/pill-ia/.test(suya), 'y en su renglón no hay ni rastro de ella');
}

console.log('\n4. LOS ÍNDICES APUNTAN A LA LISTA QUE SE PINTA');
{
  // EL FALLO QUE ESTO EVITA: los manejadores leían `PLAN_CLIENTES`. Al
  // meter el propio delante, tocar el primer renglón habría abierto la
  // ficha de su papá —y la pastilla de IA, las llaves de su papá—.
  const q = fn('function quien(e)');
  ok(/PLAN_FILAS\[Number\(f\.dataset\.planCli\)\]/.test(q),
     'tocar un renglón lee de la lista pintada', q);
  ok(/var ci = PLAN_FILAS\[\+pIa\.getAttribute\('data-plan-ia'\)\]/.test(APP),
     'y la pastilla de IA también');
  const pc = fn('function pintarPlanClientes(');
  ok(/PLAN_FILAS\.map\(function\(c, i\)/.test(pc),
     'y es la misma lista que se pinta: un solo índice para todo');
}

console.log('\n5. Y DEL PROPIO NO TE PUEDES DAR DE BAJA');
{
  // No estás inscrito a ti mismo: el menú ofrecería algo que la base
  // rechazaría.
  const emp = fn('function empezar(e)');
  ok(/if\(c\.mio\) return;/.test(emp),
     'la pulsación larga se corta en el renglón propio', emp);
}

console.log('\n6. SIN SESIÓN NO SE INVENTA UN RENGLÓN');
{
  const r = pintar({ sesion: null, clientes: OTROS });
  ok(r.filas.length === 2 && !r.html.includes('cli-mio'),
     'sin sesión, la lista es la de siempre', r.filas.length + ' renglones');

  const vacia = pintar({ sesion: YO, clientes: [] });
  ok(vacia.filas.length === 1 && /cli-mio/.test(vacia.html),
     'y sin clientes, su plan solo ya es lista suficiente',
     vacia.filas.length + ' renglones');

  const sinPlan = pintar({ sesion: YO, clientes: [], tienePlan: false });
  ok(/sin plan todavía/.test(sinPlan.html),
     'y si todavía no tiene plan, lo dice igual que a los demás',
     sinPlan.html.slice(0, 200));
}

console.log('\n7. Y QUIEN NO ESCRIBE PLANES NO VE NADA DE ESTO');
{
  const r = pintar({ sesion: YO, clientes: [], rol: 'user' });
  ok(r.oculto === true, 'a quien no es entrenador se le esconde la sección');
  ok(r.html === '', 'y no se le pinta ni su propio renglón');

  // PERO SU PLAN NO PUEDE DESAPARECER, Y AHORA NO PUEDE NI QUERIENDO.
  //
  //  Estuvo un día mudándose: el bloque saltaba a una pantalla propia si
  //  eras entrenador y volvía a la pestaña si no. Sus papás dependían de
  //  que esa vuelta se hiciera, y una pestaña de Plan en blanco es la peor
  //  forma de romper algo, porque no parece roto: parece que no hay plan.
  //
  //  Ya no se mueve de la pestaña para nadie. Esto comprueba que pintar la
  //  lista —entera, no una función suelta— no se lo lleva.
  ok(r.bloqueEn === 'pestanaPlan',
     'y su plan sigue en la pestaña, que es lo único que le queda',
     'acabó en: ' + r.bloqueEn);

  const coach = pintar({ sesion: YO, clientes: OTROS });
  ok(coach.bloqueEn === 'pestanaPlan',
     'y al entrenador también: arriba come y abajo escribe, no es lo mismo',
     'acabó en: ' + coach.bloqueEn);
}


// ------------------------------------------------------------------
console.log('\n8. Y TU RENGLÓN ABRE TU FICHA, COMO EL DE TODOS');
{
  //  Estuvo un día abriendo una pantalla propia, de solo leer. El
  //  argumento era que de uno mismo «ya lo dicen el Diario y Peso». No lo
  //  dicen: de ahí no sale tu adherencia, ni tu volumen del mes, ni el
  //  aviso de que tu plan se escribió para otras calorías — y sobre todo,
  //  de ahí no se escribe un plan.
  //
  //  Él lo dijo mirándolo: «no me aparecen todas las estadísticas que veo
  //  con mi papá mamá o ingrid y aparte no me permite escribir mi plan».
  const HTML = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');

  ok(!/data-view="miplan"/.test(HTML),
     'la pantalla recortada ya no existe');
  ok(!/planMioHueco/.test(HTML) && !/planMioHueco/.test(APP),
     'ni el hueco que hacía falta para devolverle el bloque');
  ok(!/colocarMiPlan/.test(APP),
     'ni la función que lo mudaba de sitio');
  ok(/<div id="planMio"><\/div>/.test(HTML),
     'el bloque de «qué como hoy» vive en la pestaña, para todos');

  // Y no hay DOS: un segundo `planMio` en el HTML dejaría el de abajo sin
  // pintar nunca y nadie lo notaría, porque el de arriba sí se pinta.
  ok((HTML.match(/id="planMio"/g) || []).length === 1,
     'y solo hay uno: dos cajas con el mismo id es una que no se pinta jamás');

  // EL RENGLÓN. Sin desvíos: una sola rama para todos.
  // El trozo tiene que ser EL DEL CLIC, y acotarlo cuesta: `var c =
  // quien(e)` lo empiezan también la pulsación larga, y
  // `caja.addEventListener('click'` sale antes en otra pantalla —375.000
  // letras antes—. `salioLarga` solo existe aquí.
  const iClic = APP.indexOf('if(salioLarga){');
  const clic = APP.slice(iClic, APP.indexOf('});', APP.indexOf('abrirFichaCliente(c)', iClic)));
  ok(/if\(c\) abrirFichaCliente\(c\);/.test(clic),
     'tocar un renglón abre su ficha');
  ok(!/c\.mio/.test(clic),
     'y el tuyo no se desvía a ningún otro sitio');
  ok(!/goto\('miplan'/.test(APP),
     'ni queda nadie mandando a la pantalla que ya no existe');

  // LO QUE SE GANA, QUE ES EL MOTIVO. La ficha tiene las tres cosas que
  // pedía, y si alguna se cae de ahí esto deja de pasar.
  ok(/id="fcEditarPlan"/.test(HTML), 'y en la ficha está «Escribir su plan»');
  ok(/id="fcMetricas"/.test(HTML),   'y sus números');
  ok(/id="fcAnalizar"/.test(HTML),   'y «Analizar cómo va»');

  // Y DE AHÍ SALE LO QUE PIDIÓ: rearmar lo que queda de la semana con lo
  // de ayer ya descontado. El botón solo cuenta los días que faltan en el
  // plan de uno mismo, así que esto solo le sirve si su renglón llega a
  // la ficha — que es lo que se acaba de arreglar.
  const armar = fn('function pintarBotonArmar(');
  ok(/planEditando\.userId === sesion\.user\.id/.test(armar),
     'y el botón de armar cuenta los días que quedan en el plan propio');
  ok(/diasQueQuedan\(\)/.test(armar),
     'que es lo que él pidió: rearmar lo que resta de la semana');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
