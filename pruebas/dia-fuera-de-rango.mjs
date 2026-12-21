// La fecha de apunte tiene un rango, y hasta ahora solo lo decía.
//
// El selector pone `min` y `max` en el input: de lunes de esta semana a hoy.
// Pero eso solo manda en el calendario que abre el teléfono. En el ordenador
// la fecha se teclea, y `change` salta igual con lo que se haya escrito.
//
// Lo que se colaba por ahí:
//
// - Un día FUTURO. Comida que no se ha comido, contando ya en el total de la
//   semana que lee el cierre.
// - Un día de una semana ANTERIOR. Es justo lo que el comentario del
//   selector dice que no se puede hacer: son semanas que la app ya dio por
//   cerradas y sobre las que quiza ya ajusto calorias, y cambiarlas ahora
//   descuadra ese ajuste sin que nadie se entere.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// ---- El manejador de verdad, con un input de mentira ----
const i = APP.indexOf("    var inp = document.getElementById('mealFecha');");
const j = APP.indexOf("    inp.addEventListener('change', function(){", i);
const k = APP.indexOf('\n    });', j);
const CUERPO = APP.slice(APP.indexOf('{', j + 40) + 1, k);

const HOY = new Date(2026, 7, 22);                       // sábado 22 ago
const anclaSemana = new Date(2026, 7, 17);               // lunes 17 ago
const isoDe = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
                     '-' + String(d.getDate()).padStart(2, '0');

// Volver a hoy también es la de verdad, no un remedo: es la que decide si
// hay que rehacer la lista, y un remedo aquí solo comprobaría lo que yo creo
// que hace.
const VOLVER = (() => {
  const i = APP.indexOf('  function volverAHoyElApunte(){');
  return APP.slice(i, APP.indexOf('\n  }', i) + 4);
})();

// El tope lo decide `topeDeApunte()`, y va LA DE VERDAD, no un remedo: es
// la función que hace que el domingo olvidado se pueda reparar el lunes, y
// un remedo aquí solo comprobaría lo que yo creo que hace.
const TOPE = (() => {
  const i = APP.indexOf('  function topeDeApunte(){');
  return APP.slice(i, APP.indexOf('\n  }', i) + 4);
})();

// `desde` es el día en que se estaba antes de tocar la fecha.
// `previaAbierta` es si la semana pasada todavía no tiene fila de cierre.
const probar = (escrito, desde, previaAbierta) => {
  const visto = { cargado: [], avisos: [], repintado: 0 };
  const caja = new Function('valor', 'desde', 'HOY', 'anclaSemana', 'isoDe', 'visto', 'previaAbierta', `
    var DIA_APUNTE = desde || null;
    var SEMANA_PREVIA_ABIERTA = !!previaAbierta;
    var self = { value: valor };
    var MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
    function fmtFecha(d){ return d.getDate() + ' ' + MESES[d.getMonth()]; }
    function pintarSelectorDia(){ visto.repintado++; }
    function cargarComidasDelDia(d){ visto.cargado.push(isoDe(d)); }
    function diaDeApunte(){ return DIA_APUNTE || HOY; }
    function toast(donde, txt){ visto.avisos.push(txt); }
    ${TOPE}
    ${VOLVER}
    (function(){${CUERPO}}).call(self);
    return DIA_APUNTE;`);
  visto.dia = caja(escrito, desde || null, HOY, anclaSemana, isoDe, visto, previaAbierta);
  return visto;
};

// ------------------------------------------------------------------
console.log('\nLo de dentro del rango sigue igual');
{
  const r = probar('2026-08-19');                        // miércoles de esta semana
  ok(r.dia !== null && isoDe(r.dia) === '2026-08-19', 'se cambia al miércoles');
  ok(r.cargado[0] === '2026-08-19', 'y se pide la comida de ese día');
  ok(r.avisos.length === 0, 'sin avisos: es una fecha buena');

  const hoy = probar('2026-08-22');
  ok(hoy.dia === null, 'hoy se guarda como null, no como fecha');
  // Que quede en null no basta para saber que se aceptó: rechazarlo también
  // lo deja en null. Lo que separa un caso del otro es que se cargue el día
  // y que no salte el aviso.
  ok(hoy.cargado[0] === '2026-08-22' && hoy.avisos.length === 0,
     'y hoy se acepta: se carga y sin aviso',
     'cargado ' + JSON.stringify(hoy.cargado) + ', avisos ' + JSON.stringify(hoy.avisos));

  const lunes = probar('2026-08-17');
  ok(lunes.dia !== null && isoDe(lunes.dia) === '2026-08-17',
     'el lunes, que es el borde de abajo, entra');

  // Borrar la fecha estando en otro día: hay que volver a hoy Y rehacer la
  // lista, que todavía tiene la del miércoles.
  const vacio = probar('', new Date(2026, 7, 19));
  ok(vacio.dia === null, 'borrar la fecha vuelve a hoy');
  ok(vacio.cargado[0] === isoDe(HOY), 'y se rehace la lista con la de hoy',
     'cargado: ' + JSON.stringify(vacio.cargado));
}

// ------------------------------------------------------------------
console.log('\nEl futuro no');
{
  const r = probar('2026-08-25');
  ok(r.dia === null, 'no se cambia de día',
     'quedó en ' + (r.dia && isoDe(r.dia)) + ': se apuntaría comida que no se ha comido');
  ok(r.cargado.length === 0, 'y no se va a buscar la comida de un día que no ha llegado');
  ok(r.avisos.length === 1, 'se dice por qué', 'avisos: ' + JSON.stringify(r.avisos));
  ok(r.repintado > 0, 'y el selector vuelve a lo que había');
}

// ------------------------------------------------------------------
console.log('\nY una semana ya CERRADA tampoco');
{
  const r = probar('2026-08-14');                        // viernes de la semana pasada
  ok(r.dia === null, 'no se cambia de día',
     'quedó en ' + (r.dia && isoDe(r.dia)) +
     ': esa semana ya contó para el cierre y quiza ya movió calorías');
  ok(r.cargado.length === 0, 'no se carga');
  ok(r.avisos.length === 1, 'y se dice');
}

// ------------------------------------------------------------------
// EL DOMINGO OLVIDADO. Añadido el 21 de diciembre de 2026.
//
//  Se contaron cinco meses de uso real: diecisiete días sin apuntar, de los
//  cuales ONCE caen en domingo o lunes. El domingo es el último día de la
//  semana, así que cuando uno cae en la cuenta el lunes por la mañana ya
//  pertenece a la semana anterior y el selector lo rechazaba. El único día
//  que se olvida sin remedio era el que más se olvida.
//
//  Lo que se protege no es «la semana pasada»: es una semana CERRADA, con
//  sus números ya congelados. Mientras no exista la fila del cierre no hay
//  nada que proteger, y es justo el lunes por la mañana.
console.log('\nPero la semana pasada SIN cerrar sí se puede reparar');
{
  const dom = probar('2026-08-16', null, true);          // domingo de la semana pasada
  ok(dom.dia !== null && isoDe(dom.dia) === '2026-08-16',
     'el domingo olvidado entra',
     'quedó en ' + (dom.dia && isoDe(dom.dia)));
  ok(dom.cargado[0] === '2026-08-16', 'y se pide su comida');
  ok(dom.avisos.length === 0, 'sin aviso: es una fecha buena');

  const lun = probar('2026-08-10', null, true);          // lunes de la semana pasada
  ok(lun.dia !== null && isoDe(lun.dia) === '2026-08-10',
     'y el lunes de esa semana también, que es el borde nuevo');

  // Y NI UN DÍA MÁS. Dos semanas atrás es una semana cerrada seguro.
  const lejos = probar('2026-08-09', null, true);        // domingo de hace dos semanas
  ok(lejos.dia === null, 'un día de hace dos semanas sigue fuera',
     'quedó en ' + (lejos.dia && isoDe(lejos.dia)) +
     ': abrir el tope no puede abrirlo del todo');
  ok(lejos.cargado.length === 0, 'no se carga');
  ok(lejos.avisos.length === 1, 'y se dice');

  // Y con la semana pasada YA cerrada, el domingo vuelve a estar fuera: es
  // el mismo día, el mismo código, y lo único que cambia es la fila.
  const cerrada = probar('2026-08-16', null, false);
  ok(cerrada.dia === null, 'cerrada la semana, ese mismo domingo vuelve a estar fuera',
     'si entrara, retocarlo descuadraría el ajuste que ya se hizo con sus números');
  ok(cerrada.avisos.length === 1, 'y se dice');
}

// ------------------------------------------------------------------
// El aviso tiene que decir la verdad, y la verdad se mueve: con la semana
// previa abierta el tope es otro. Un «esta semana» fijo mentiría la mitad
// de las veces, y sobre el único punto que la persona necesita saber.
console.log('\nY el aviso dice hasta dónde llega el rango de verdad');
{
  const cerrada = probar('2026-08-09', null, false);
  const abierta = probar('2026-08-02', null, true);
  ok(cerrada.avisos[0] !== abierta.avisos[0],
     'el aviso cambia con el tope',
     'los dos dicen «' + cerrada.avisos[0] + '»');
  ok(/17 ago/.test(cerrada.avisos[0]), 'con la previa cerrada nombra el lunes 17',
     'dijo: ' + cerrada.avisos[0]);
  ok(/10 ago/.test(abierta.avisos[0]), 'y con la previa abierta, el lunes 10',
     'dijo: ' + abierta.avisos[0]);
}

// ------------------------------------------------------------------
console.log('\nY el rango es el mismo que enseña el selector');
{
  const sel = APP.slice(APP.indexOf('  function pintarSelectorDia(){'),
                        APP.indexOf('  function cargarComidasDelDia'));
  ok(/inp\.max = isoDe\(HOY\);/.test(sel), 'el selector enseña hasta hoy');
  ok(/inp\.min = isoDe\(topeDeApunte\(\)\);/.test(sel), 'y desde donde diga el tope');
  const man = APP.slice(j, k);
  ok(/isoDe\(HOY\)/.test(man) && /isoDe\(topeDeApunte\(\)\)/.test(man),
     'y el manejador comprueba ESOS mismos dos, no otros dos escritos aparte');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
