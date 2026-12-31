// El tache de un ejercicio borraba la tarjeta sin preguntar.
//
//     if(act.dataset.act === 'quitar'){
//       card.remove(); syncEmptyState(); toast('toastRutina', 'Ejercicio quitado'); return;
//     }
//
// Un toque y fuera. El tache vive pegado al de notas y al de subir, y
// esto se usa en el gimnasio con el teléfono en una mano. Rehacerlo es
// volver a escribir el nombre y todas las series.
//
// LO QUE SE PRUEBA AQUÍ, ejecutando el manejador de verdad:
//
//   · Que al pulsarlo la tarjeta NO se vaya hasta contestar.
//   · Que la pregunta diga QUÉ ejercicio, no «este ejercicio».
//   · Que decir que no la deje exactamente como estaba.
//   · Que decir que sí la quite Y VUELVA A PROGRAMAR EL GUARDADO. Esto
//     último es la parte que se escapa: el `click` ya programó uno al
//     pulsar el tache, pero ese guarda la pantalla con la tarjeta aún
//     dentro. Si contestar lleva más de 900 ms, ese guardado ya salió y
//     sin uno nuevo la tarjeta vuelve al recargar.
//   · Y que la promesa del texto sea verdad: se le dice a la persona que
//     el historial no se pierde, así que `guardarDia` NO puede escribir
//     en `workout_sessions`. Si algún día lo hace, esta prueba cae.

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

const CAB = "document.getElementById('exerciseList').addEventListener('click', function(e){";

// ------------------------------------------------------------------
// El manejador de verdad, con un DOM de mentira alrededor.
// ------------------------------------------------------------------
function montar(respuesta) {
  const diario = { preguntas: [], avisos: [], quitadas: 0, guardados: 0, vacios: 0 };
  let manejador = null;

  const doc = {
    getElementById(id) {
      if (id !== 'exerciseList') return null;
      return { addEventListener(ev, fn) { if (ev === 'click') manejador = fn; } };
    }
  };

  const preguntar = (titulo, texto, textoSi) => {
    diario.preguntas.push({ titulo, texto, textoSi });
    // Una promesa de verdad: así se prueba también que el borrado espera.
    return Promise.resolve(respuesta);
  };

  const fn = new Function(
    'document', 'preguntar', 'toast', 'syncEmptyState', 'programarGuardado',
    'recalcCard', 'abrirNotas', 'abrirGrafica', 'openNameSheet',
    'renombrarEjercicio', 'arrancarCrono', 'aplicarQueToca', 'exList',
    sacar(CAB) + ');'
  );
  fn(
    doc, preguntar,
    (_c, m) => diario.avisos.push(m),
    () => diario.vacios++,
    () => diario.guardados++,
    () => {}, () => {}, () => {}, () => {}, () => {}, () => {}, () => {},
    { addEventListener() {} }
  );

  if (!manejador) throw new Error('el manejador no se registró');

  const card = {
    quitada: false,
    remove() { this.quitada = true; diario.quitadas++; },
    querySelector(sel) {
      if (sel === '.ex-name') return { childNodes: [{ textContent: ' Curl con mancuerna ' }] };
      return null;
    }
  };
  const act = { dataset: { act: 'quitar' }, closest: (s) => (s === '.exercise-card' ? card : null) };
  const target = { closest: (s) => (s === '[data-act]' ? act : null), classList: { contains: () => false } };

  return { manejador, diario, card, pulsar: () => manejador({ target }) };
}

// ------------------------------------------------------------------
console.log('\nAl pulsar el tache no se borra nada todavía');
{
  const { diario, card, pulsar } = montar(true);
  pulsar();
  ok(card.quitada === false, 'la tarjeta sigue ahí nada más pulsar',
     'si se va antes de contestar, la pregunta no sirve de nada');
  ok(diario.quitadas === 0, 'y nadie llamó a remove()');
  ok(diario.preguntas.length === 1, 'se hizo exactamente una pregunta');
}

// ------------------------------------------------------------------
console.log('\nLa pregunta dice qué ejercicio y qué se pierde');
{
  const { diario, pulsar } = montar(false);
  pulsar();
  const p = diario.preguntas[0];
  ok(/Curl con mancuerna/.test(p.titulo), 'el título nombra el ejercicio',
     'con «este ejercicio» no se sabe cuál se iba a borrar: ' + p.titulo);
  ok(!/\s{2,}|^\s|\s$/.test(p.titulo.replace('¿Quitar ', '').replace('?', '')),
     'y el nombre va recortado, sin los espacios del HTML');
  ok(/historial/i.test(p.texto) && /gr[áa]fica/i.test(p.texto),
     'el texto promete que el historial y la gráfica se quedan');
  ok(/mismo nombre/i.test(p.texto),
     'y avisa de que hay que volver a agregarlo CON EL MISMO NOMBRE',
     'con otro nombre el historial se queda huérfano, que es justo el fallo de ayer');
  ok(p.textoSi === 'Quitar',
     'el botón que confirma dice lo que hace, no «Sí»', 'dice: ' + p.textoSi);
}

// ------------------------------------------------------------------
console.log('\nDecir que no lo deja todo como estaba');
{
  const { diario, card, pulsar } = montar(false);
  pulsar();
  await Promise.resolve(); await Promise.resolve();
  ok(card.quitada === false, 'la tarjeta sigue ahí');
  ok(diario.guardados === 0, 'no se programa ningún guardado');
  ok(diario.avisos.length === 0, 'y no se dice que se quitó nada',
     'un aviso de «quitado» tras decir que no es peor que no preguntar');
  ok(diario.vacios === 0, 'ni se recalcula la pantalla vacía');
}

// ------------------------------------------------------------------
console.log('\nDecir que sí lo quita y DEJA EL GUARDADO PROGRAMADO');
{
  const { diario, card, pulsar } = montar(true);
  pulsar();
  await Promise.resolve(); await Promise.resolve();
  ok(card.quitada === true, 'la tarjeta se va');
  ok(diario.vacios === 1, 'se vuelve a mirar si el día quedó vacío');
  ok(diario.guardados === 1, 'y SE PROGRAMA UN GUARDADO NUEVO',
     'sin esto la tarjeta vuelve al recargar: el guardado que disparó el ' +
     'clic salió con la tarjeta aún dentro');
  ok(diario.avisos.length === 1 && /Curl con mancuerna/.test(diario.avisos[0]),
     'y el aviso nombra el que se fue', 'dice: ' + diario.avisos[0]);
}

// ------------------------------------------------------------------
console.log('\nY la promesa del texto es verdad en el código');
{
  // `guardarDia` solo encola; quien escribe de verdad es `volcarDia`. Se
  // miran las dos, porque la promesa del texto depende de toda la cadena.
  const guardar = sacar('function guardarDia(tab){');
  const vuelca = sacar('function volcarDia(tab, foto){');
  ok(!/workout_sessions/.test(guardar + vuelca),
     'ni `guardarDia` ni `volcarDia` tocan `workout_sessions`',
     'si lo tocaran, el texto estaría mintiendo: quitar la tarjeta borraría historial');
  ok(/routine_exercises/.test(vuelca),
     '`volcarDia` sí escribe la rutina, que es lo que la pregunta dice que se va',
     'si dejara de hacerlo, quitar la tarjeta no se guardaría');
  ok(!/HISTORIAL|SERIES_DE/.test(guardar + vuelca),
     'ni vacían el historial que ya está cargado en memoria');
}

// ------------------------------------------------------------------
console.log('\nY no queda ningún borrado de tarjeta sin preguntar');
{
  const sinComentarios = APP.replace(/^\s*\/\/.*$/gm, '');
  // Lo que se busca es el borrado ENCADENADO -`card.remove(); syncEmpty...`-,
  // que es como estaba escrito el fallo. Un `card.remove();` solo en su
  // línea es el de dentro del `.then`, y ese ya preguntó.
  const crudos = sinComentarios.match(/^\s*card\.remove\(\);[ \t]*\S.*$/gm) || [];
  ok(crudos.length === 0,
     'no queda ningún borrado encadenado en la misma línea',
     'quedan: ' + JSON.stringify(crudos));
  ok(/preguntar\('¿Quitar '/.test(sinComentarios),
     'y el camino de quitar pasa por `preguntar`',
     'buscado en el fichero sin comentarios: un comentario no es la regla');
}

// ------------------------------------------------------------------
// LA TARJETA DE «CANCELAR» TIENE FONDO. Lleva las dos clases
// -`accion-btn` y `accion-cancelar`- y las dos pesan igual, así que
// decide el ORDEN en el fichero. Con `.accion-btn{background:none}`
// debajo, la tarjeta se quedaba transparente y el texto azul flotaba
// sobre el fondo oscuro sin nada que lo recogiera. Leyendo el CSS la
// regla parecía correcta; solo se vio mirando la app.
console.log('\nY la hoja se ve como una hoja de iOS');
{
  // SIN COMENTARIOS. Uno de ellos cita `.accion-btn{background:none}`, y
  // esa llave de cierre parte cualquier búsqueda de «dentro de la regla».
  // Es la misma trampa que ya costó un rato en otra prueba: lo que se
  // mide es la regla, nunca su explicación.
  const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'pantallas.css'), 'utf8')
    .replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const iBtn = CSS.indexOf('.accion-btn{');
  const iCan = CSS.lastIndexOf('.accion-cancelar{');
  ok(iBtn >= 0 && iCan > iBtn,
     'la regla de «Cancelar» va DESPUÉS de la de los botones',
     'si no, `background:none` le quita el fondo y la tarjeta desaparece');
  ok(/\.accion-cancelar\{[^}]*background:var\(--accion-bg\)/s.test(CSS.slice(iCan)),
     'y se repite su fondo ahí, para ganar el orden');
  ok(/\.hoja-accion\.rojo [^{]*\.accion-btn[^{]*\{color:var\(--red\)/.test(CSS),
     'la acción destructiva es roja');
  ok(!/\.accion-cancelar[^{]*\{[^}]*color:var\(--red\)/s.test(CSS),
     'y «Cancelar» nunca lo es',
     'cancelar no rompe nada: pintarlo de alarma lo confunde con lo que sí');
  ok(/env\(safe-area-inset/.test(CSS) === false,
     'y usa `var(--sab)`, no `env()` a mano, como el resto de la app');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
