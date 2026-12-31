// La regla, para que esto no vuelva nunca.
//
// El 19 de diciembre de 2026 se perdió un entreno porque el retrato de un
// día —`exList.innerHTML`— no se lleva lo tecleado: un `<input>` guarda
// en el ATRIBUTO lo que venía escrito en el HTML y en la PROPIEDAD lo que
// hay ahora en la casilla, y `innerHTML` serializa atributos.
//
// El arreglo de aquel día tapa EL SITIO. Esta prueba tapa LA CLASE de
// fallo, que es lo que pidió quien lo sufrió: «chécalo en todos los
// demás para que no fallen, y también en nuevas rutinas que añada».
//
// Tres reglas, y las tres fallan a propósito cuando alguien añade algo
// nuevo sin pensar en esto:
//
//   1. Todo lo que se RETRATA pasa antes por `fijarLoEscrito()`.
//   2. Toda casilla de la rutina lleva `set-input`, que es lo que
//      `fijarLoEscrito` busca. Una casilla con otra clase se queda fuera
//      y vuelve el fallo, solo que en un ejercicio nuevo.
//   3. `fijarLoEscrito` mira TODA la lista y no una tarjeta: así los
//      ejercicios y las series que se añadan después entran solos.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const L = APP.split('\n');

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

// ------------------------------------------------------------------
// 1. QUIÉN RETRATA DOM VIVO
//
//  Se busca cada vez que se LEE un `.innerHTML` -usarlo como valor, no
//  asignarlo-. Los comentarios no cuentan: ahí está el ejemplo que
//  explica el fallo.
console.log('\nQuien retrata DOM vivo, y por que se le deja');

// Asignar (`x.innerHTML = ...`) es seguro: no LEE nada. Leerlo -usarlo
// como valor, o el `+=`, que lee y vuelve a escribir- es lo peligroso.
// Y ojo con el salto de linea: `area.innerHTML =` con el valor en el
// renglon de abajo es una asignacion, y la primera version de esta
// prueba la contaba como lectura. Tres falsos de tres.
const retratos = [];
L.forEach((linea, i) => {
  if (/^\s*\/\//.test(linea)) return;                  // comentario entero
  const limpia = linea.replace(/\/\/.*$/, '');
  let p = -1;
  while ((p = limpia.indexOf('.innerHTML', p + 1)) >= 0) {
    const antes = limpia.slice(0, p).match(/([A-Za-z_$][\w$]*)$/);
    const resto = limpia.slice(p + 10);
    if (/^\s*=(?!=)/.test(resto)) continue;             // `= algo`, o `=` y salto
    retratos.push({ n: i + 1, quien: antes ? antes[1] : '?', linea: limpia.trim() });
  }
});

// LO PERMITIDO, POR EL RENGLON ENTERO Y NO POR EL NOMBRE DE LA VARIABLE.
// Media app tiene una variable llamada `caja`; permitir «caja» seria
// dejar pasar cualquier cosa que se llame asi. Cada sitio se apunta tal
// cual se escribe, con su razon al lado.
const PERMITIDOS = new Map([
  // El retrato del dia. Lleva `fijarLoEscrito()` delante -se comprueba
  // mas abajo-, y eso es lo unico que lo hace seguro.
  ['if(t) dayContent[t.dataset.day] = exList.innerHTML;',
   'el retrato del dia, con fijarLoEscrito() delante'],
  // Los tres de la rutina. Los dos primeros son nodos SUELTOS, hechos de un
  // retrato que ya pasó por fijarLoEscrito(): ahí nadie teclea.
  ['dayContent[k] = caja.innerHTML;', 'cambiar el nombre en un día que no se ve'],
  ['dayContent[tab.dataset.day] = foto.raiz.innerHTML;',
   'los ids nuevos en un día que no se ve; va detrás de foto.raiz !== exList'],
  ["return tab === activeTab() ? exList.innerHTML : (dayContent[tab.dataset.day] || '');",
   'contenidoDe: solo se le miran las clases, no se guarda'],
  // La tira de macros del editor de planes: la escribe `tiraDeMetas()` y
  // no tiene una sola casilla. El `+=` solo le cuelga un aviso detras.
  ['caja.innerHTML += \'<div class="plan-suma fuera">Este plan se escribió \' +',
   'peMetas: tira de macros generada, sin casillas'],
  ['tira.innerHTML += \'<div class="plan-suma fuera">Copiado de \' +',
   'peMetas: lo mismo, desde el otro sitio que le cuelga el aviso']
]);

retratos.forEach((r) => {
  ok(PERMITIDOS.has(r.linea),
     'linea ' + r.n + ': `' + r.quien + '` \u2014 ' +
     (PERMITIDOS.get(r.linea) || 'SIN PERMISO'),
     'NUEVO SITIO QUE RETRATA DOM: ' + r.linea + '\n' +
     '         Si ese elemento contiene casillas, lo tecleado NO viaja en el\n' +
     '         innerHTML y se pierde. Pasale `fijarLoEscrito()` delante, o\n' +
     '         si de verdad no tiene casillas, apuntalo en PERMITIDOS con su razon.');
});

ok(PERMITIDOS.size === retratos.length,
   'y no sobra ningun permiso (' + PERMITIDOS.size + ' permisos, ' +
   retratos.length + ' sitios)',
   'un permiso que ya no corresponde a nada tapa el siguiente sitio que se\n' +
   '         escriba igual. Si se quito un retrato, se quita su permiso.');

ok(retratos.some((r) => r.quien === 'exList'),
   'y el del dia sigue ahi: la prueba mira algo',
   'si nadie retrata nada, estas comprobaciones no prueban nada');

// ------------------------------------------------------------------
console.log('\nY el del dia se fija ANTES de retratar');
{
  const g = sacar('function saveCurrentDay(){');
  const iFijar = g.indexOf('fijarLoEscrito()');
  const iFoto  = g.indexOf('exList.innerHTML');
  ok(iFijar >= 0, 'saveCurrentDay llama a fijarLoEscrito()');
  ok(iFijar >= 0 && iFijar < iFoto, 'y lo hace antes de retratar',
     'despues no sirve de nada: el retrato ya se llevo los viejos');
}

// ------------------------------------------------------------------
// 2. TODA CASILLA DE LA RUTINA LLEVA `set-input`
//
//  `fijarLoEscrito` busca por esa clase. Una casilla nueva con otra
//  clase -o sin clase- se queda fuera y el fallo vuelve, solo que en el
//  ejercicio que se acabe de añadir, que es justo lo que pidio mirar.
console.log('\nToda casilla de la rutina lleva la clase que el arreglo busca');
{
  // El HTML de la rutina se reconoce por lo que lo rodea.
  const SENAS = ['set-check', 'sets-table', 'exercise-card', 'add-set', 'rm-set'];
  let miradas = 0;
  L.forEach((linea, i) => {
    if (linea.indexOf('<input') < 0) return;
    if (/^\s*\/\//.test(linea)) return;                   // comentario
    const cerca = L.slice(Math.max(0, i - 8), i + 9).join('\n');
    if (!SENAS.some((s) => cerca.indexOf(s) >= 0)) return; // no es de la rutina
    miradas++;
    ok(/class="set-input"/.test(linea),
       'linea ' + (i + 1) + ': la casilla lleva set-input',
       'CASILLA DE LA RUTINA SIN `set-input`: ' + linea.trim().slice(0, 90) + '\n' +
       '         `fijarLoEscrito()` busca por esa clase. Sin ella, lo que se\n' +
       '         teclee en esa casilla se pierde al cambiar de dia.');
  });
  ok(miradas >= 1, 'y se miraron las casillas de verdad (' + miradas + ')',
     'si el reconocimiento deja de encontrarlas, esta regla no vigila nada');
}

// ------------------------------------------------------------------
console.log('\nY la lista de ejercicios no trae casillas desde el HTML');
{
  // Si el index.html metiera una casilla dentro de #exerciseList, no
  // pasaria por los constructores de arriba y nadie la habria mirado.
  const i = HTML.indexOf('id="exerciseList"');
  ok(i >= 0, 'el contenedor existe');
  const trozo = HTML.slice(i, i + 400);
  ok(trozo.indexOf('<input') < 0, 'y nace vacio: todas las casillas las pone app.js',
     'una casilla escrita a mano en el HTML se salta las reglas de arriba');
}

// ------------------------------------------------------------------
// 3. SE FIJA TODA LA LISTA, NO UNA TARJETA
console.log('\nSe fija la lista entera: los ejercicios nuevos entran solos');
{
  const f = sacar('function fijarLoEscrito(){');
  ok(/exList\.querySelectorAll\('\.set-input'\)/.test(f),
     'busca en exList, que es el dia entero',
     'si buscara en una tarjeta, un ejercicio recien añadido se quedaria fuera');
  ok(/setAttribute\('value'/.test(f), 'y pasa la propiedad al atributo');
  ok(!/querySelector\('/.test(f.replace(/querySelectorAll/g, '')),
     'y no se queda con la primera que encuentre',
     'querySelector devuelve una; hacen falta todas');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
