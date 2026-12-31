// Cambiar de día borraba lo que acababas de escribir.
//
// EL FALLO, QUE COSTÓ UN ENTRENO ENTERO el 19 de diciembre de 2026.
//
//   Dejó el remo en 12x15, 8x20, 8x20. Se fue a otro día, volvió, y la
//   pantalla decía otra vez 11x15 tres veces. Y no se quedó en la
//   pantalla: el siguiente toque guardó esos números viejos encima de los
//   nuevos en la base, que es donde se comprobó.
//
// POR QUÉ. Un `<input>` tiene DOS valores: el atributo `value="11"`, que
// es lo que venía en el HTML, y la propiedad `.value`, que es lo que hay
// ahora en la casilla. Teclear cambia la propiedad; el atributo se queda
// como estaba. Y el día se guarda en memoria con `exList.innerHTML`, que
// serializa ATRIBUTOS. O sea que el retrato nunca llevó lo tecleado.
//
// ESTA PRUEBA NO SE PUEDE ESCRIBIR CON UN DOM DE MENTIRA CUALQUIERA. Si
// el falso guarda `.value` y lo devuelve, el fallo no existe en la
// prueba. Así que el falso de aquí abajo hace lo que hace un navegador:
// `innerHTML` se arma desde los ATRIBUTOS, y teclear no los toca. Eso se
// comprobó en Chrome antes de escribirlo:
//
//     d.innerHTML = '<input value="11">';
//     d.querySelector('input').value = '12';
//     d.innerHTML   →   '<input value="11">'
//
// Lo que se ejecuta es `saveCurrentDay` y `loadDay` de app.js, tal cual.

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

// ---- UN INPUT COMO LOS DE VERDAD ----
// El atributo y la propiedad son dos cosas. `setAttribute` toca el
// atributo; escribir `.value` toca la propiedad y NADA MÁS.
function input(valorDelHtml) {
  return {
    _attr: String(valorDelHtml),
    value: String(valorDelHtml),
    setAttribute(k, v) { if (k === 'value') this._attr = String(v); },
    getAttribute(k) { return k === 'value' ? this._attr : null; },
    // Lo que acabaría en `innerHTML`: el ATRIBUTO.
    serializa() { return '<input class="set-input" value="' + this._attr + '">'; }
  };
}

// La lista de ejercicios: `innerHTML` se arma desde los atributos al
// leerla, y al escribirla se rehacen los inputs desde ese texto.
function lista(valores) {
  const self = {
    inputs: valores.map(input),
    get innerHTML() { return self.inputs.map((i) => i.serializa()).join(''); },
    set innerHTML(html) {
      self.inputs = (html.match(/value="([^"]*)"/g) || [])
        .map((m) => input(m.slice(7, -1)));
    },
    querySelectorAll(sel) {
      if (sel === '.quitando') return [];        // el modo de quitar series, apagado
      if (sel !== '.set-input') throw new Error('selector raro: ' + sel);
      return self.inputs;
    }
  };
  return self;
}

// El codigo de verdad.
function motor(exList, dayContent) {
  return new Function('exList', 'dayContent', 'activeTab', 'volcarRutina',
    'ponerReferencias', 'recalcAll', 'syncEmptyState', 'marcarTodasLasNotas',
    'reposarBorrado',
    sacar('function fijarLoEscrito(){') + '\n' +
    sacar('function saveCurrentDay(){') + '\n' +
    sacar('function loadDay(tab){') + '\n' +
    'return { guardar: saveCurrentDay, cargar: loadDay, fijar: fijarLoEscrito };'
  )(exList, dayContent, () => motor.pestana, () => {}, () => {}, () => {},
    () => {}, () => {}, () => {});
}

// ------------------------------------------------------------------
console.log('\nPrimero: el falso se porta como un navegador');
{
  const ex = lista(['11']);
  ex.inputs[0].value = '12';
  ok(ex.inputs[0].value === '12', 'la casilla dice doce');
  ok(/value="11"/.test(ex.innerHTML),
     'pero el html serializado sigue diciendo once',
     'si esto falla, el falso no reproduce el navegador y la prueba no vale nada');
}

// ------------------------------------------------------------------
console.log('\nY ahora el ida y vuelta de verdad');
{
  const sabado = { dataset: { day: 'd1' } };
  const lunes  = { dataset: { day: 'd2' } };
  const dayContent = { d1: '', d2: '<input class="set-input" value="5">' };
  const ex = lista(['11', '11', '11']);
  const m = motor(ex, dayContent);

  // Teclea lo del sabado.
  motor.pestana = sabado;
  ex.inputs[0].value = '12';
  ex.inputs[1].value = '8';
  ex.inputs[2].value = '8';

  // Se va al lunes.
  m.guardar();
  m.cargar(lunes);
  ok(ex.inputs[0].value === '5', 'en el lunes esta lo del lunes');

  // Y vuelve al sabado.
  motor.pestana = lunes;
  m.guardar();
  motor.pestana = sabado;
  m.cargar(sabado);

  ok(ex.inputs.map((i) => i.value).join(',') === '12,8,8',
     'al volver al sabado sigue lo que escribio',
     'salio ' + ex.inputs.map((i) => i.value).join(',') +
     ' — eso es el entreno perdido');
}

// ------------------------------------------------------------------
console.log('\nY lo guardado en memoria lleva los numeros nuevos');
{
  // Importa aparte: de ahi sale lo que se ESCRIBE en la base cuando el
  // siguiente toque dispara el guardado.
  const sabado = { dataset: { day: 'd1' } };
  const dayContent = {};
  const ex = lista(['11', '11']);
  const m = motor(ex, dayContent);
  motor.pestana = sabado;
  ex.inputs[0].value = '12';
  ex.inputs[1].value = '8';
  m.guardar();
  ok(dayContent.d1 === '<input class="set-input" value="12">' +
                       '<input class="set-input" value="8">',
     'el retrato del dia lleva los numeros nuevos y ninguno viejo',
     'guardo: ' + dayContent.d1);
}

// ------------------------------------------------------------------
console.log('\nY sin romper nada de lo de antes');
{
  const uno = { dataset: { day: 'd1' } };
  const dayContent = {};
  const ex = lista([]);
  const m = motor(ex, dayContent);
  motor.pestana = uno;
  m.guardar();
  ok(dayContent.d1 === '', 'un dia vacio se guarda vacio');

  // UN DIA SIN NADA GUARDADO SE CARGA VACIO, y no se queda con lo del
  // anterior. Es el dia recien creado: si lo de antes se colara, el
  // siguiente guardado le escribiria en la base los ejercicios del vecino.
  const dos = { dataset: { day: 'd2' } };
  const ex2 = lista(['11', '11']);
  const m2 = motor(ex2, { d1: '<input class="set-input" value="11">' });
  m2.cargar(dos);
  ok(ex2.inputs.length === 0, 'un dia sin nada guardado se carga vacio',
     'quedaron ' + ex2.inputs.length + ' casillas del dia de antes');

  // Sin pestana activa no se guarda en ningun sitio, pero tampoco revienta.
  motor.pestana = null;
  let reviento = false;
  try { m.guardar(); } catch (e) { reviento = true; }
  ok(!reviento, 'sin pestana activa no revienta',
     'saveCurrentDay corre tambien al cerrar la app');
}

// ------------------------------------------------------------------
console.log('\nY el arreglo esta donde serializa, no en el teclado');
{
  const g = sacar('function saveCurrentDay(){');
  ok(g.indexOf('fijarLoEscrito()') < g.indexOf('exList.innerHTML'),
     'se fija ANTES de retratar',
     'despues no sirve de nada: el retrato ya se llevo los viejos');
  ok(/setAttribute\('value'/.test(sacar('function fijarLoEscrito(){')),
     'y lo que hace es pasar la propiedad al atributo');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
