// Las pestañas de los días se ponen verdes cuando ya los hiciste.
//
// LO QUE PEDÍA LA PANTALLA. La tira de días -«Martes», «Miércoles»,
// «Jueves»…- se ve igual el lunes por la mañana que el domingo por la
// noche. Para saber cuál te falta hay que entrar en cada uno y mirar si
// hay palomitas, y las palomitas se apagan al guardar. O sea: no hay forma.
//
// La marca sale de `workout_sessions.routine_day_id`, que se guardaba
// desde siempre y no leía nadie.
//
// LAS TRES COSAS QUE SE PUEDEN ROMPER AQUÍ, y por las que existe esta
// prueba:
//
//   1. QUE SE VACÍE AL CORTE Y NO ANTES. La semana de cada quien empieza
//      donde dice su perfil. Lo de la semana pasada no cuenta; lo del
//      domingo por la noche, el domingo, sí.
//   2. QUE NO SE PIERDA AL CERRAR LA APP. No se guarda ninguna marca: se
//      recalcula de la base en cada arranque, que es la única forma de que
//      no haya dos verdades.
//   3. QUE NO SE COMA LA PESTAÑA ACTIVA. Saber dónde estás parado importa
//      más que saber si ese día ya cayó.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'pantallas.css'), 'utf8');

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

// Una pestaña de mentira con lo justo que toca el código de verdad.
function tab(id) {
  const clases = new Set();
  return {
    dataset: id == null ? {} : { id },
    classList: {
      add: (c) => clases.add(c),
      remove: (c) => clases.delete(c),
      contains: (c) => clases.has(c)
    },
    verde: () => clases.has('hecho')
  };
}

// El código real, con sus dependencias puestas por fuera. `isoDe` también
// es el de la app: si cambia la forma de escribir una fecha, la
// comparación del corte cambia con ella y esta prueba tiene que enterarse.
function motor(tabs, ancla) {
  const dayTabs = { querySelectorAll: (sel) => {
    if (sel !== '.day-tab:not(.add)') throw new Error('selector raro: ' + sel);
    return tabs;
  } };
  return new Function('dayTabs', 'anclaSemana',
    sacar('function isoDe(d){') + '\n' +
    sacar('function marcarDiaEntrenado(diaId, fecha){') + '\n' +
    sacar('function pintarDiasHechos(){') + '\n' +
    'var DIA_ENTRENADO = {};\n' +
    'return { marcar: marcarDiaEntrenado, pintar: pintarDiasHechos,' +
    '         mapa: function(){ return DIA_ENTRENADO; } };'
  )(dayTabs, ancla);
}

const LUNES = new Date(2026, 11, 14);   // 14-dic-2026, lunes

// ------------------------------------------------------------------
console.log('\nSe pone verde el día que ya hiciste');
{
  const a = tab('empuje'), b = tab('tiron'), c = tab('pierna');
  const m = motor([a, b, c], LUNES);
  m.marcar('empuje', '2026-12-15');
  m.pintar();
  ok(a.verde(), 'el día entrenado el martes queda marcado');
  ok(!b.verde() && !c.verde(), 'y los que no se han hecho, no');
}

// ------------------------------------------------------------------
console.log('\nEl lunes se vacía solo');
{
  const a = tab('empuje');
  // Entrenó el domingo 13, que es la semana PASADA.
  const viejo = motor([a], LUNES);
  viejo.marcar('empuje', '2026-12-13');
  viejo.pintar();
  ok(!a.verde(), 'lo del domingo anterior no cuenta el lunes',
     'si contara, la tira entera amanecería verde cada lunes y no diría nada');

  const b = tab('empuje');
  const borde = motor([b], LUNES);
  borde.marcar('empuje', '2026-12-14');
  borde.pintar();
  ok(b.verde(), 'y el propio lunes sí: el corte incluye su día');

  const c = tab('empuje');
  const domingo = motor([c], LUNES);
  domingo.marcar('empuje', '2026-12-20');
  domingo.pintar();
  ok(c.verde(), 'el domingo por la noche sigue siendo esta semana');
}

// ------------------------------------------------------------------
console.log('\nEl corte es el del perfil, no el lunes de todos');
{
  // Quien empieza la semana en domingo: su ancla es el 13.
  const a = tab('empuje');
  const m = motor([a], new Date(2026, 11, 13));
  m.marcar('empuje', '2026-12-13');
  m.pintar();
  ok(a.verde(), 'quien empieza en domingo ve su domingo marcado',
     'con el ancla congelada en lunes, su primer día de semana saldría apagado');
}

// ------------------------------------------------------------------
console.log('\nSe queda la última, no la primera');
{
  const a = tab('pierna');
  const m = motor([a], LUNES);
  m.marcar('pierna', '2026-12-07');   // la semana pasada
  m.marcar('pierna', '2026-12-16');   // y esta
  ok(m.mapa()['pierna'] === '2026-12-16', 'guarda la fecha más nueva');
  m.pintar();
  ok(a.verde(), 'y por eso sale marcado');

  // Y al revés: llegar en desorden no debe dejar la vieja.
  const b = tab('pierna');
  const n = motor([b], LUNES);
  n.marcar('pierna', '2026-12-16');
  n.marcar('pierna', '2026-12-07');
  ok(n.mapa()['pierna'] === '2026-12-16', 'aunque lleguen al revés');
}

// ------------------------------------------------------------------
console.log('\nLa marca se quita, no solo se pone');
{
  const a = tab('empuje');
  const m = motor([a], LUNES);
  m.marcar('empuje', '2026-12-15');
  m.pintar();
  ok(a.verde(), 'puesta');
  // Quitar la sesión vacía el mapa y repinta: es lo que hace la app, que
  // rehace `DIA_ENTRENADO` entero en cada `sbCargarSesiones`.
  delete m.mapa()['empuje'];
  m.pintar();
  ok(!a.verde(), 'y quitada cuando se borra la sesión',
     'una marca que solo sabe añadirse se queda hasta el lunes aunque borres el entreno');
}

// ------------------------------------------------------------------
console.log('\nUn día recién creado no tiene id, y no se marca');
{
  const a = tab(null);
  const m = motor([a], LUNES);
  m.marcar(null, '2026-12-15');
  m.marcar('empuje', null);
  m.pintar();
  ok(!a.verde(), 'sin id no hay sesión suya que encontrar');
  ok(Object.keys(m.mapa()).length === 0, 'y no se guarda basura en el mapa');
}

// ------------------------------------------------------------------
console.log('\nLo que la app tiene que hacer para que esto funcione');
{
  ok(/routine_day_id/.test(
       APP.slice(APP.indexOf("workout_sessions?select=session_date,exercises"),
                 APP.indexOf("workout_sessions?select=session_date,exercises") + 200)),
     'la carga de sesiones pide `routine_day_id`',
     'sin esa columna el mapa se queda vacío y ninguna pestaña se pone verde nunca');

  // El relleno se separó de la petición: también lo usa la copia del teléfono.
  ok(/llenarSesiones\(/.test(sacar('function sbCargarSesiones(){')),
     'la carga pasa por el que rellena');
  const carga = sacar('function llenarSesiones(ss){');
  ok(/delete DIA_ENTRENADO\[k\]/.test(carga),
     'y vacía el mapa antes de rellenarlo',
     'si no, quitar una sesión no quita su marca: la carga solo añade');
  ok(/marcarDiaEntrenado\(s\.routine_day_id, s\.session_date\)/.test(carga),
     'y marca cada sesión que trae');
  ok(/pintarDiasHechos\(\)/.test(carga), 'y repinta al acabar');

  ok(/pintarDiasHechos\(\)/.test(sacar('function armarRutina(dias){')),
     'y la carga de la rutina repinta también',
     'las dos van en paralelo: las pestañas las trae una y las fechas la otra');

  // AL GUARDAR, sin esperar a recargar. Y también sin señal, que es donde
  // más se entrena.
  const guardado = APP.slice(APP.indexOf('var diaId = (tab && tab.dataset.id)'));
  const hasta = guardado.slice(0, guardado.indexOf('function ', 2000) + 1);
  ok((hasta.match(/marcarDiaEntrenado\(diaId, fecha\)/g) || []).length >= 2,
     'guardar la sesión marca el día, con señal y sin ella',
     'con una sola, quien guarda en el gimnasio sin cobertura no ve el verde');
}

// ------------------------------------------------------------------
console.log('\nEl verde no tapa dónde estás parado');
{
  ok(/\.day-tab\.hecho\{[^}]*--green-soft/.test(CSS),
     'el día hecho se rellena de verde claro');
  ok(/\.day-tab\.active\.hecho\{[^}]*var\(--ink\)/.test(CSS),
     'pero la pestaña activa sigue siendo la negra',
     'si el verde gana, la tira pierde lo único que dice en qué día estás');
  ok(/\.day-tab\.active\.hecho::after\{[^}]*--green/.test(CSS),
     'y ahí la marca es un punto verde',
     'sin él, el día en el que estás parado no sabe decirte si ya lo hiciste');
  ok(/--green-soft:#e4f6ec/.test(readFileSync(join(RAIZ,'docs','estilos','base.css'),'utf8')),
     'con el verde claro que ya existe, no uno nuevo');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
