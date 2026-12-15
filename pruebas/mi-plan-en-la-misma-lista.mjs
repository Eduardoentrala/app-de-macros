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
  const bloque = nodo('planMio'), hueco = nodo('planMioHueco'), suya = nodo('scroll');
  suya.appendChild(bloque);
  const doc = { querySelector: () => suya, getElementById: (id) => {
    if (id === 'planMio') return bloque;
    if (id === 'planMioHueco') return hueco;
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
    // Va de verdad: es parte de lo que hace esta función. Con el doble de
    // document de abajo no mueve nada, y eso ya es lo que debe pasar.
    ${fn('function colocarMiPlan(')}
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

  // PERO SU PLAN NO PUEDE DESAPARECER. Sin lista y sin bloque, la pestaña
  // de Plan de sus papás se queda EN BLANCO: la peor forma de romper algo,
  // porque no parece roto, parece que no tienen plan.
  //
  //  Y esto se comprueba pintando la lista ENTERA, no llamando a
  //  `colocarMiPlan` por su cuenta: lo que se puede perder es la llamada,
  //  y una llamada que no se hace no la ve una prueba que la hace ella.
  ok(r.bloqueEn === 'planMioHueco',
     'y su plan se le devuelve a la pestaña, que es lo único que le queda',
     'acabó en: ' + r.bloqueEn);

  const coach = pintar({ sesion: YO, clientes: OTROS });
  ok(coach.bloqueEn === 'scroll',
     'mientras que a quien sí escribe planes se le queda en su pantalla',
     'acabó en: ' + coach.bloqueEn);
}


// ------------------------------------------------------------------
console.log('\n8. Y «TU PLAN» YA NO VA PEGADO ARRIBA DE LA LISTA');
{
  // Se pidió quitarlo de ahí: tu plan tenía una pinta distinta a la de
  // todos los demás. Ahora se abre tocando tu renglón, como el de tu papá.
  //
  //  PERO QUIEN NO ESCRIBE PLANES NO TIENE LISTA. A sus papás y a Ingrid
  //  la pestaña de Plan se les quedaría EN BLANCO —la peor forma de romper
  //  algo, porque no parece roto—. A ellos el bloque se les devuelve a la
  //  pestaña. Es el MISMO nodo movido, no una copia.
  const HTML = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  ok(/<div class="app-view" data-view="miplan">/.test(HTML),
     'tu plan tiene su propia pantalla');
  ok(/data-view="miplan"[\s\S]{0,400}<div id="planMio"><\/div>/.test(HTML),
     'y el bloque vive dentro de ella');
  ok(/<div id="planMioHueco"><\/div>/.test(HTML),
     'con un hueco reservado en la pestaña para quien no escribe planes');
  ok(/data-view="miplan"[\s\S]{0,200}data-back/.test(HTML),
     'y con su botón de regresar: se llega apilada, no es una pestaña');

  // El nodo se mueve de verdad. Un DOM de mentira, pero con las cuatro
  // operaciones que la función usa.
  const nodo = (id) => ({ id, hijos: [],
    appendChild(h){ if (h.padre) h.padre.hijos = h.padre.hijos.filter(x => x !== h);
                    h.padre = this; this.hijos.push(h); },
    insertBefore(h){ if (h.padre) h.padre.hijos = h.padre.hijos.filter(x => x !== h);
                     h.padre = this; this.hijos.unshift(h); },
    get firstChild(){ return this.hijos[0] || null; },
    contains(h){ return this.hijos.indexOf(h) >= 0; } });

  const mover = (puedeEscribir, empiezaEnLaPestana) => {
    const bloque = nodo('planMio'), hueco = nodo('planMioHueco'), suya = nodo('scroll');
    (empiezaEnLaPestana ? hueco : suya).appendChild(bloque);
    new Function('document', `${fn('function colocarMiPlan(')}
      colocarMiPlan(${puedeEscribir});`)({
      getElementById: (id) => id === 'planMio' ? bloque : id === 'planMioHueco' ? hueco : null,
      querySelector: () => suya,
    });
    return bloque.padre.id;
  };

  ok(mover(false, false) === 'planMioHueco',
     'a quien no escribe planes, el bloque se le trae a la pestaña',
     'acabó en: ' + mover(false, false));
  ok(mover(true, true) === 'scroll',
     'y a quien sí, se le lleva a su propia pantalla', 'acabó en: ' + mover(true, true));
  ok(mover(true, false) === 'scroll', 'si ya está donde toca, se queda');
  ok(mover(false, true) === 'planMioHueco', 'y al revés también');

  // Y tocar tu renglón abre TU PLAN, no tu ficha de cliente: la ficha es
  // «cómo va esa persona», que de uno mismo ya lo dicen Diario y Peso.
  ok(/if\(c && c\.mio\) return goto\('miplan', true\);/.test(APP),
     'tocar tu renglón abre tu plan');
  const clic = APP.slice(APP.indexOf("if(c && c.mio) return goto('miplan', true);"));
  ok(clic.indexOf('abrirFichaCliente(c)') > 0 &&
     clic.indexOf('abrirFichaCliente(c)') < 220,
     'y el de los demás sigue abriendo su ficha, justo debajo');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
