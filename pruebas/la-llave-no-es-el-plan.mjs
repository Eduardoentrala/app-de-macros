// «Desde mi panel la IA de mi papá está en on, y en su celular dice normal».
//
// Las dos cosas eran verdad, y ese era el problema: son DOS cosas con el
// mismo nombre. Las seis llaves —foto, chat, cierre del lunes…— se tocan en
// la pantalla de IA de su ficha. El plan —Sin IA, Normal, Plus— vive en la
// ficha de Admin, en otra pantalla, y manda PRIMERO.
//
// Así que el panel enseñaba «Cierre del lunes: encendido» de alguien en
// Normal, donde la función contesta «esto es parte de IA Plus» y el bloque
// del lunes ni se pinta. Su papá llevaba semanas así: la llave en verde,
// ningún cierre, y nadie podía saber por qué sin leer el código.
//
// La llave no sobra —el día que suba a Plus manda ella—. Lo que faltaba era
// que la pantalla dijera cuál de las dos manda ahora.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP  = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8');
const FUN  = readFileSync(join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) return null;
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  return null;
}
const sinC = (s) => String(s || '').replace(/^[ \t]*\/\/.*$/gm, '');

// ------------------------------------------------------------------
// La pantalla de las seis llaves, ejecutada con un DOM de mentira.
// ------------------------------------------------------------------
function pintar(nivel, llaves) {
  const els = {
    kiPlan:    { hidden: null, className: '', textContent: '' },
    kiLlaves:  { innerHTML: '' },
    kiResumen: { textContent: '' },
    kiAtajos:  { querySelectorAll: () => [] }
  };
  const fuente =
    sinC(APP.slice(APP.indexOf('var LLAVES_IA = ['),
                   APP.indexOf('function abrirLlavesIa'))) +
    sinC(fn('function atajoActual(l){')) + ';' +
    sinC(fn('function llaveMuerta(k){')) + ';' +
    sinC(fn('function pintarPlanDeLlaves(){')) + ';' +
    sinC(fn('function pintarLlaves(){')) + ';' +
    'return { llaves: pintarLlaves, plan: pintarPlanDeLlaves, muerta: llaveMuerta };';

  const api = new Function(
    'document', 'LLAVES_DE', 'escapar', 'NOMBRE_NIVEL', fuente
  )(
    { getElementById: (id) => els[id] },
    { id: 1, nombre: 'Eduardo', nivel: nivel, llaves: llaves || {} },
    (t) => String(t),
    { apagada: 'sin IA', normal: 'IA normal', plus: 'IA Plus' }
  );
  api.llaves();
  return { els, api };
}

const TODO = { foto: true, chat: true, semanal: true,
               plan_dia: true, plan_semana: true, analisis: true };

// ------------------------------------------------------------------
console.log('\nLa pantalla dice qué plan tiene, no solo sus llaves');
{
  const n = pintar('normal', TODO);
  ok(n.els.kiPlan.hidden === false, 'con el plan leído, la línea sale');
  ok(/normal/i.test(n.els.kiPlan.textContent),
     'y dice cuál es', n.els.kiPlan.textContent);
  ok(/Admin/.test(n.els.kiPlan.textContent),
     'y dónde se cambia, que es otra pantalla',
     'sin esto queda un dato que no se puede usar: ' + n.els.kiPlan.textContent);

  const p = pintar('plus', TODO);
  ok(/Plus/.test(p.els.kiPlan.textContent) && p.els.kiPlan.hidden === false,
     'y en Plus también lo dice');
  ok(!/ojo/.test(p.els.kiPlan.className),
     'pero sin pintarlo de aviso, que ahí no hay nada que advertir',
     'un recuadro de color donde no hace falta enseña a ignorar los ' +
     'recuadros de color');
  ok(/ojo/.test(pintar('normal', TODO).els.kiPlan.className),
     'y en Normal sí, porque ahí hay una llave que no cuenta');
}

// ------------------------------------------------------------------
console.log('\nY sin saber su plan no se inventa nada');
{
  const sin = pintar(null, TODO);
  ok(sin.els.kiPlan.hidden === true,
     'si no se pudo leer, la línea no sale',
     'la pantalla se queda como estaba siempre: las seis llaves y nada más');
  ok(!/muerta/.test(sin.els.kiLlaves.innerHTML),
     'y ninguna llave se marca a ciegas',
     'marcar sin saber sería peor que no marcar: aquí se viene a apagar ' +
     'gasto');
}

// ------------------------------------------------------------------
console.log('\nLa llave que su plan no incluye se marca EN la llave');
{
  const n = pintar('normal', TODO);
  ok(n.api.muerta('semanal') === true,
     'en Normal, el cierre del lunes no cuenta',
     'la función contesta 403 a la acción "semana" sin ser Plus');
  ok(n.api.muerta('foto') === false && n.api.muerta('chat') === false,
     'pero la foto y el chat sí');
  ok(/muerta/.test(n.els.kiLlaves.innerHTML),
     'y la fila lo lleva escrito',
     'una línea de aviso arriba se lee y se olvida tres renglones más ' +
     'abajo,\n         que es donde está el interruptor');
  ok(/no lo incluye/.test(n.els.kiLlaves.innerHTML),
     'con palabras, no solo con color',
     'el color no se lee en voz alta ni se ve con el sol encima');

  const p = pintar('plus', TODO);
  ok(p.api.muerta('semanal') === false,
     'y en Plus mandan las seis');
  ok(!/muerta/.test(p.els.kiLlaves.innerHTML),
     'así que no se marca ninguna');

  const a = pintar('apagada', TODO);
  ok(a.api.muerta('foto') === true && a.api.muerta('semanal') === true,
     'y sin IA no se usa ninguna, estén como estén',
     'el nivel «apagada» corta antes que cualquier llave');
}

// ------------------------------------------------------------------
console.log('\nY el interruptor se deja tocar igual');
{
  const n = pintar('normal', TODO);
  // La llave marcada sigue siendo un botón: el día que suba de plan manda
  // ella, así que dejarla preparada es parte del trabajo.
  const filas = n.els.kiLlaves.innerHTML.split('flag-row');
  const suya = filas.find((f) => /data-llave="semanal"/.test(f));
  ok(!!suya && !/disabled/.test(suya),
     'la llave que no cuenta todavía se puede dejar puesta',
     'lo que se apaga es la promesa, no el interruptor');
}

// ------------------------------------------------------------------
console.log('\nY lo que dice la pantalla es lo que corta el servidor');
{
  // La lista no se inventa: `semanal` manda sobre dos acciones y las DOS
  // son de Plus. Si mañana una deja de serlo, esto se entera.
  const soloPlus = sinC(APP.slice(APP.indexOf('var SOLO_PLUS = {')));
  ok(/var SOLO_PLUS = \{ semanal: true \};/.test(soloPlus.slice(0, 120)),
     'la llave marcada es `semanal`, y solo esa',
     'las demás funcionan en Normal: marcarlas sería mentir al revés');

  const cierre = FUN.slice(FUN.indexOf("accion === 'semana'"));
  ok(/if \(!esPlus\)/.test(cierre.slice(0, 400)),
     'y el cierre del lunes sigue siendo de Plus en el servidor',
     'es de donde sale la lista: si deja de serlo, SOLO_PLUS sobra');
  const fotos = FUN.slice(FUN.indexOf("accion === 'fotos'"));
  ok(/if \(!esPlus\)/.test(fotos.slice(0, 400)),
     'y comparar fotos también',
     'las dos viven bajo la misma llave');
}

// ------------------------------------------------------------------
console.log('\nY el plan se pide al abrir la pantalla');
{
  // Sin esto todo lo de arriba es decoración: la línea sabría pintarse y
  // nadie le habría dado nunca un plan que pintar.
  const pedidas = [];
  const els = {};
  ['kiTitulo', 'kiResumen', 'kiLlaves', 'kiPlan'].forEach((id) => {
    els[id] = { textContent: '', innerHTML: '', hidden: true, className: '' };
  });

  const abrir = new Function(
    'document', 'sbFetch', 'sbRpc', 'goto', 'pedidas',
    'var LLAVES_DE = null;' +
    'function pintarLlaves(){}' +
    'function pintarPlanDeLlaves(){}' +
    sinC(fn('function abrirLlavesIa(c){')) + ';' +
    'return function(c){ abrirLlavesIa(c); return LLAVES_DE; };'
  )(
    { getElementById: (id) => els[id] },
    (url) => { pedidas.push(url); return Promise.resolve([{ nivel_ia: 'normal' }]); },
    () => Promise.resolve({ foto: true }),
    () => {},
    pedidas
  );

  const estado = abrir({ id: 'abc', nombre: 'Eduardo' });
  const url = pedidas.find((u) => /nivel_ia/.test(u));
  ok(!!url, 'se pide su plan a la base',
     'pedidas: ' + JSON.stringify(pedidas));
  ok(!!url && url.indexOf('id=eq.abc') > 0,
     'y el de la persona que se abrió, no el de cualquiera', String(url));
  ok(estado && estado.nivel === null,
     'y hasta que conteste, el plan es «no se sabe»',
     'un hueco se lee como «no se sabe»; dejar el del anterior sería peor ' +
     'que no decir nada');

  await Promise.resolve();
  await Promise.resolve();
  ok(estado && estado.nivel === 'normal',
     'y cuando contesta, queda guardado',
     'salió: ' + JSON.stringify(estado && estado.nivel));
}

// ------------------------------------------------------------------
console.log('\nY la pantalla tiene dónde ponerlo');
{
  ok(/id="kiPlan"/.test(HTML), 'el hueco de la línea existe');
  ok(/<p class="ki-plan" id="kiPlan" hidden>/.test(HTML),
     'y nace escondido, que al abrir todavía no se sabe el plan');

  const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'pantallas.css'), 'utf8');
  ok(/\.ki-plan\{/.test(CSS), 'con su estilo');
  ok(/\.ki-plan\.ojo\{[^}]*--amber/.test(CSS.replace(/\s+/g, ' ')) ||
     /\.ki-plan\.ojo\{ background:var\(--amber-soft\)/.test(CSS.replace(/\n/g, '')),
     'ámbar y no rojo',
     'no está mal puesto: hay que saberlo');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal\n');
process.exit(fallan ? 1 : 0);
