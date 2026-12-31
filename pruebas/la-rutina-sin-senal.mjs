// La rutina en el gimnasio: sin señal, en su día, y sin duplicar nada.
//
// Vivía solo en el servidor. Abrir la app sin señal enseñaba la rutina VACÍA, y
// cambiar un peso sin señal se perdía con un «No se pudo guardar». Además abría
// siempre en el primer día, y el cierre de las dos horas guarda lo que hay en
// pantalla: tras cerrarse la app apuntaba el día 1 en vez del entrenado.
//
// Aquí corren las funciones de verdad. Las pestañas son objetos con sus
// ejercicios dentro, en vez de nodos; el servidor es una tabla en memoria.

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
const igual = (a, b, q) => ok(JSON.stringify(a) === JSON.stringify(b), q,
  'salió ' + JSON.stringify(a) + '\n         y era ' + JSON.stringify(b));

function sacar(nombre) {
  const i = APP.indexOf('  function ' + nombre + '(');
  if (i < 0) throw new Error('no encuentro: ' + nombre);
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('llaves sin cerrar en ' + nombre);
}
const espera = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const serie = (id, reps, peso) => ({ id, reps, peso, hecho: false });
const ej = (id, nombre, ...series) => ({ id, nombre, series });

const DE_VERDAD = ['guardarDia', 'avisarRutinaEspera', 'leerCopia', 'escribirCopia',
  'guardarCopiaRutina', 'soltarRutina', 'abrirRutinaGuardada', 'yaSeVe', 'juntarRutina',
  'subirRutina', 'subirPendientes', 'recordarDiaEntrenando', 'diaEntrenando', 'abrirDiaQueToca', 'ultimoHecho', 'siguienteDia',
  'pedirRutina', 'pedirTablasDeRutina', 'sbCargarRutina', 'mismaSesion', 'recordarSesion',
  'marcarDiaEntrenado', 'ultimasSeries'].map(sacar).join('\n');

// `mundo` es lo que sobrevive a cerrar la app: el teléfono y el servidor.
function mundoNuevo() {
  return { red: true, telefono: {}, cola: [], subidas: [], avisos: [], lento: 0, rechaza: false,
    dias: [
      { id: 'D1', name: 'Empuje', cambiado: 1000, ejs: [ej('E1', 'Press', serie('S1', 10, 50))] },
      { id: 'D2', name: 'Tirón', cambiado: 1000, ejs: [ej('E2', 'Remo', serie('S2', 10, 40))] },
      { id: 'D3', name: 'Pierna', cambiado: 1000, ejs: [ej('E3', 'Sentadilla', serie('S3', 8, 80))] },
    ] };
}
function abrir(m, quien = 'u1') {
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const localStorage = {
    getItem: (k) => (k in m.telefono ? m.telefono[k] : null),
    setItem: (k, v) => { m.telefono[k] = String(v); },
  };
  const sbFetch = async (ruta) => {
    const m2 = { red: m.red, dias: copia(m.dias) };   // lo que había al preguntar
    await espera(m.lento);
    return contestar(m2, ruta);
  };
  const contestar = (m, ruta) => {
    if (!m.red) throw new TypeError('Failed to fetch');
    if (/routine_days/.test(ruta)) return m.dias.map((d) => ({ id: d.id, name: d.name, lugar: d.lugar || null, unidad: d.unidad || 'kg',
      updated_at: new Date(d.cambiado).toISOString() }));
    if (/routine_exercises/.test(ruta)) return m.dias.flatMap((d) => d.ejs.map((e, i) =>
      ({ id: e.id, routine_day_id: d.id, name: e.nombre, sort_order: i })));
    return m.dias.flatMap((d) => d.ejs.flatMap((e) => e.series.map((s, i) =>
      ({ id: s.id, routine_exercise_id: e.id, sort_order: i + 1, reps: s.reps,
         weight_kg: s.peso, done: s.hecho }))));
  };
  // Lo que hace `volcarDia` con la base, en pequeño. Lo de verdad está en
  // `rutina-guardado-doble`.
  const volcarDia = async (tab, foto) => {
    await espera(m.lento);
    if (!m.red) throw new TypeError('Failed to fetch');
    if (m.rechaza) throw new Error('permission denied');
    m.subidas.push(foto.nombre);
    let d = m.dias.find((x) => x.id === (tab.dataset.id || tab.dataset.nuevo));
    if (!d) { d = { id: tab.dataset.nuevo }; m.dias.push(d); }
    tab.dataset.id = d.id;
    tab.ejs.forEach((e) => { e.id = e.id || 'x' + e.nombre;
      e.series.forEach((s, i) => { s.id = s.id || e.id + i; }); });
    Object.assign(d, { name: foto.nombre, cambiado: Date.now(), ejs: copia(tab.ejs) });
  };
  return new Function('m', 'sesion', 'localStorage', 'sbFetch', 'volcarDia', 'copia', `
    var RUTINA_KEY = 'r', SESIONES_KEY = 's', CLAVE_DIA = 'd';
    var RUTINA_CARGADA = false, RUTINA_DE_COPIA = false, RUTINA_DE = null, RUTINA_VUELTA = 0;
    var rutinaEspera = false, rutinaAvisada = false, trayendoRutina = null;
    var colaRutina = Promise.resolve(), relojGuardado = null, tabPendiente = null;
    var NOTAS = {}, pendingNewTab = null, COLA = m.cola, FILAS_SESION = [];
    var DIA_ENTRENADO = {}, SERIES_DE = {}, sesionInicio = null;
    var yaAbrioDia = false, SESIONES_LISTAS = false, AJENA = new Error('ajena');
    ${APP.slice(APP.indexOf('  var LUGAR = '), APP.indexOf('  function pintarLugares('))}
    var exList = {}, dayContent = {}, rehechas = 0, cuenta = 0;
    var tabs = [{ dataset: {}, nombre: 'Día 1', ejs: [] }], activa = tabs[0];
    function activeTab(){ return activa; }
    function lasPestanas(){ return tabs; }
    function contenidoDe(t){ return t.ejs.length ? 'exercise-card' +
      (t.ejs.some(function(e){ return e.series.some(function(s){ return s.hecho; }); }) ? ' set-check done' : '') : ''; }
    function fotoDelDia(t){ return { nombre: t.nombre, raiz: exList }; }
    function diaEnDatos(t){ return copia({ id: t.dataset.id || null, nuevo: t.dataset.nuevo || null,
      sucio: Number(t.dataset.sucio) || 0, nombre: t.nombre, lugar: t.dataset.lugar || null, unidad: unidadDe(t), ejercicios: t.ejs }); }
    function abrirDia(t){ activa = t; LUGAR = t.dataset.lugar || ''; }
    function armarRutina(dias){
      rehechas++;
      var cual = activa.dataset.id || activa.dataset.nuevo;
      tabs = dias.map(function(d){ var o = {};
        if(d.id) o.id = d.id; if(d.nuevo) o.nuevo = d.nuevo; if(d.sucio) o.sucio = String(d.sucio);
        if(d.lugar) o.lugar = d.lugar; o.unidad = d.unidad || 'kg';
        return { dataset: o, nombre: d.nombre, ejs: copia(d.ejercicios) }; });
      abrirDia(diaEntrenando() || tabs.filter(function(t){
        return cual && (t.dataset.id === cual || t.dataset.nuevo === cual); })[0] || delLugar()[0] || tabs[0]);
    }
    function llenarSesiones(ss){
      SESIONES_LISTAS = true; FILAS_SESION = ss;
      ss.forEach(function(s){ marcarDiaEntrenado(s.routine_day_id, s.session_date); });
      abrirDiaQueToca();
    }
    function idNuevo(){ return 'propio' + (++cuenta); }
    function sinConexion(e){ return e && e.name === 'TypeError'; }
    function esperaMejorMomento(){ return false; }
    function traducirError(x){ return x; }
    function llaveEjercicio(n){ return n.toLowerCase(); }
    function toast(a, t){ m.avisos.push(t); }
    function apuntarFallo(){} function pintarPendientes(){} function pintarLugares(){}
    function cargarNotas(){} function ponerReferencias(){}
    ${DE_VERDAD}
    return {
      guardada: abrirRutinaGuardada, cargar: sbCargarRutina, guardar: guardarDia, subir: subirRutina,
      sesiones: llenarSesiones, recordar: recordarDiaEntrenando, toca: abrirDiaQueToca,
      recordarSesion: recordarSesion, ultimas: ultimasSeries, SERIES_DE: SERIES_DE,
      crono: function(v){ sesionInicio = v; }, eligio: function(){ yaAbrioDia = true; },
      sesionDe: function(id){ sesion.user = { id: id }; },
      activar: function(i){ activa = tabs[i]; }, activa: function(){ return activa.nombre; },
      tabs: function(){ return tabs; }, lugar: function(){ return LUGAR; },
      elige: function(k){ LUGAR = k; recordarLugar(); }, nombreLugar: nombreLugar, rehechas: function(){ return rehechas; },
      espera: function(){ return rutinaEspera; }, dormida: function(){ return colaRutina; },
      teclea: function(t){ tabPendiente = t; },
      nuevoDia: function(n, ejs){ var t = { dataset: {}, nombre: n, ejs: ejs }; tabs.push(t); return t; }
    };`)(m, { user: { id: quien } }, localStorage, sbFetch, volcarDia, copia);
}
const reps = (m, i) => m.dias[i].ejs[0].series[0].reps;
const nombres = (a) => a.tabs().map((t) => t.nombre);
const LUNES = [{ session_date: '2026-03-02', routine_day_id: 'D1' }];

console.log('\nCasa y gimnasio: solo toca un día del lugar elegido');
{
  const m = mundoNuevo();
  m.dias.push(
    { id: 'G1', name: 'Empuje', lugar: 'gimnasio', unidad: 'lb', cambiado: 1000, ejs: [ej('E4', 'Press', serie('S4', 10, 60))] },
    { id: 'G2', name: 'Tirón', lugar: 'gimnasio', unidad: 'lb', cambiado: 1000, ejs: [ej('E5', 'Remo', serie('S5', 10, 40))] });
  const hechas = [{ session_date: '2026-03-02', routine_day_id: 'D3' }, { session_date: '2026-03-04', routine_day_id: 'G1' }];
  let a = abrir(m); a.guardada(); await a.cargar(); a.sesiones(hechas);
  igual([a.lugar(), a.activa(), a.tabs().length], ['gimnasio', 'Tirón', 5], 'sin haber elegido, el lugar de lo último que entrenaste');
  igual([a.nombreLugar(''), a.nombreLugar('gimnasio')], ['Casa', 'Gimnasio'], 'y la rutina de siempre se llama lo contrario de la otra');
  a.elige('');
  a = abrir(m); m.red = false; a.guardada(); a.sesiones(hechas);
  igual([a.lugar(), a.activa()], ['', 'Empuje'], 'eligiendo casa, sigue la vuelta de casa');
  igual(a.tabs().map((t) => t.dataset.unidad), ['kg', 'kg', 'kg', 'lb', 'lb'], 'y sin señal cada día conserva su unidad');
  const g = a.tabs()[3]; g.ejs[0].series[0].reps = 12; await a.guardar(g);
  m.red = true; a.subir(); await espera(60);
  igual([a.tabs()[3].dataset.lugar, reps(m, 3)], ['gimnasio', 12], 'lo cambiado sin señal sube y sigue en su lugar');
}

console.log('\nCon señal se guarda una copia, y sin señal se abre con ella');
{
  const m = mundoNuevo();
  let a = abrir(m);
  a.guardada();
  const p = a.cargar();
  ok(p && typeof p.then === 'function', 'la carga devuelve su promesa',
     'sin ella revienta cargarDatos y no llegan ni los entrenamientos ni las fotos');
  await p;
  m.red = false;
  a = abrir(m); a.guardada();
  igual(nombres(a), ['Empuje', 'Tirón', 'Pierna'], 'la rutina entera, sin pedir nada');
  await a.cargar();
  igual(nombres(a), ['Empuje', 'Tirón', 'Pierna'], 'y que falle la carga no la quita');
  ok(!m.avisos.length, 'ni avisa de nada: no hay nada sin subir', m.avisos.join());
}

console.log('\nLo cambiado sin señal aguanta cerrar la app y sube solo');
{
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  m.red = false;
  a = abrir(m); a.guardada();
  a.tabs()[1].ejs[0].series[0].reps = 12;
  await a.guardar(a.tabs()[1]);
  await a.guardar(a.tabs()[1]);
  igual(m.avisos.length, 1, 'se avisa una vez, no en cada cambio');
  a = abrir(m); a.guardada();
  ok(a.tabs()[1].ejs[0].series[0].reps === 12 && a.espera(), 'al reabrir sigue ahí, y pendiente');
  m.red = true;
  a.subir(); await espera(60);
  ok(reps(m, 1) === 12, 'y al volver la señal está en la base');
  igual(m.subidas, ['Tirón'], 'solo sube ese día, y una vez');
  ok(!a.espera() && !a.tabs()[1].dataset.sucio, 'y ya no queda nada pendiente');
}
{
  // Abierta con señal y perdida a media sesión.
  const m = mundoNuevo();
  const a = abrir(m); await a.cargar();
  m.red = false; a.tabs()[0].ejs[0].series[0].reps = 7;
  await a.guardar(a.tabs()[0]);
  a.tabs()[2].ejs[0].series[0].reps = 6;
  await a.guardar(a.tabs()[2]);
  m.red = true; a.subir(); await espera(60);
  igual([reps(m, 0), reps(m, 2)], [7, 6], 'si la señal se va a medias, suben los dos días');
}

console.log('\nVarios días nuevos sin señal suben todos');
{
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  m.red = false;
  for (const n of ['Brazos', 'Core', 'Cardio']) await a.guardar(a.nuevoDia(n, [ej(null, 'De ' + n, serie(null, 12, 15))]));
  a = abrir(m); a.guardada();
  m.red = true; a.subir(); await espera(80); await a.cargar();
  igual(m.dias.map((d) => d.name), ['Empuje', 'Tirón', 'Pierna', 'Brazos', 'Core', 'Cardio'], 'los tres, no solo el último');
  igual(nombres(a).slice(3), ['Brazos', 'Core', 'Cardio'], 'y se ven los tres');
}

console.log('\nUn día nuevo sin señal no se duplica');
{
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  m.red = false;
  await a.guardar(a.nuevoDia('Brazos', [ej(null, 'Curl', serie(null, 12, 15))]));
  a = abrir(m); a.guardada();
  m.red = true; a.subir(); await espera(60); await a.cargar();
  igual(m.dias.map((d) => d.name), ['Empuje', 'Tirón', 'Pierna', 'Brazos'], 'sube una vez');
  ok(m.dias[3].id === 'propio1', 'con el id que ya tenía en el teléfono');
  igual(nombres(a), ['Empuje', 'Tirón', 'Pierna', 'Brazos'], 'y se ve una vez');
}
{
  // Subió, pero la respuesta se perdió: aquí sigue sin id y allá ya existe.
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  m.red = false;
  await a.guardar(a.nuevoDia('Brazos', [ej(null, 'Curl', serie(null, 12, 15))]));
  const propio = a.tabs()[3].dataset.nuevo;
  await a.guardar(a.tabs()[3]);
  ok(a.tabs()[3].dataset.nuevo === propio, 'otro cambio no le renueva el id');
  m.dias.push({ id: 'propio1', name: 'Brazos', cambiado: Date.now(), ejs: [] });
  a = abrir(m); a.guardada(); m.red = true; a.subir(); await espera(60);
  igual(m.dias.length, 4, 'si el día ya había llegado, no se crea otro');
  igual(m.dias[3].ejs.length, 1, 'y se completa con sus ejercicios');
}

console.log('\nDos teléfonos: gana lo más nuevo, día por día');
{
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  m.red = false; a.tabs()[0].ejs[0].series[0].reps = 7; await a.guardar(a.tabs()[0]);
  m.dias[1].ejs[0].series[0].reps = 99;                      // en el otro teléfono
  m.red = true; a = abrir(m); a.guardada(); await a.cargar(); await espera(40);
  igual([reps(m, 0), reps(m, 1)], [7, 99], 'cada quien cambió un día: quedan los dos');

  m.red = false; a.tabs()[0].ejs[0].series[0].reps = 5; await a.guardar(a.tabs()[0]);
  m.dias[0].ejs[0].series[0].reps = 20; m.dias[0].cambiado = Date.now() + 5 * 60e3;
  m.red = true; a.subir(); await espera(60);
  igual([reps(m, 0), a.tabs()[0].ejs[0].series[0].reps], [20, 20],
        'el mismo día: gana el cambio posterior');

  m.red = false; await a.guardar(a.tabs()[2]);
  m.dias.pop(); m.red = true; a.subir(); await espera(60);
  igual(m.dias.length, 2, 'un día borrado desde otro sitio no resucita');
}
{
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  m.red = false; a.tabs()[0].ejs[0].series[0].reps = 7; await a.guardar(a.tabs()[0]);
  m.dias[0].ejs = [ej('E9', 'Press', serie('S9', 10, 50))];  // allá se rehízo
  a = abrir(m); a.guardada();
  const visto = m.subidas.length; m.red = true;
  a.subir(); await espera(60);
  ok(m.subidas.length === visto + 1 && m.dias[0].ejs[0].id !== 'E1',
     'un ejercicio que allá ya no existe se crea: actualizarlo no tocaría nada');
}

{
  // Con la copia en pantalla y señal: el primer toque, antes de cargar nada.
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  m.dias[0].ejs[0].series[0].reps = 20; m.dias[0].cambiado = Date.now() + 5 * 60e3;
  a = abrir(m); a.guardada();
  await a.guardar(a.tabs()[0]); await espera(40);
  ok(reps(m, 0) === 20, 'sobre la copia no se sube sin haber mirado lo del servidor');
}
{
  // Se guarda mientras viene una carga que salió antes: trae lo viejo.
  const m = mundoNuevo();
  const a = abrir(m); await a.cargar();
  m.lento = 120;
  const p = a.cargar(); await espera(5);
  a.tabs()[0].ejs[0].series[0].reps = 13; m.lento = 0;
  await a.guardar(a.tabs()[0]); await p; await espera(60);
  ok(a.tabs()[0].ejs[0].series[0].reps === 13, 'una carga vieja no deshace lo recién guardado',
     'se quedó en ' + a.tabs()[0].ejs[0].series[0].reps);
}

console.log('\nLa pantalla no se rehace sin motivo, ni se pierde lo que se teclea');
{
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar();
  a = abrir(m); a.guardada();
  const antes = a.rehechas();
  m.lento = 15;
  const p = a.cargar();
  a.tabs()[0].ejs[0].series[0].reps = 11; a.teclea(a.tabs()[0]);
  await p; await espera(60);
  ok(a.rehechas() === antes, 'si el servidor trae lo mismo no se redibuja',
     'redibujar cierra el teclado a media serie');
  ok(reps(m, 0) === 11, 'y lo tecleado mientras cargaba se sube');
  ok(a.cargar() === a.cargar(), 'dos cargas a la vez son una');
  await espera(60);
}

console.log('\nUn «no» del servidor no se reintenta para siempre');
{
  const m = mundoNuevo();
  const a = abrir(m); await a.cargar();
  m.rechaza = true; let dijo = '';
  await a.guardar(a.tabs()[0]).catch((e) => { dijo = e.message; });
  ok(/denied/.test(dijo) && !a.espera() && !a.tabs()[0].dataset.sucio, 'se dice, y no queda pendiente');
}

console.log('\nUn día borrado sin señal no vuelve');
{
  const m = mundoNuevo();
  const a = abrir(m); m.cola.push({ clave: 'dia:D2' });
  await a.cargar();
  igual(nombres(a), ['Empuje', 'Pierna'], 'aunque el servidor aún lo traiga');
}

console.log('\nCada persona con lo suyo');
{
  const m = mundoNuevo();
  let a = abrir(m); a.guardada(); await a.cargar();
  m.red = false; a.tabs()[0].ejs[0].series[0].reps = 7; await a.guardar(a.tabs()[0]);
  const suyos = m.dias; m.dias = []; m.red = true;
  a.sesionDe('u2'); a.guardada();                 // sin recargar la app
  igual(nombres(a), ['Día 1'], 'otra cuenta no ve la rutina de la primera');
  await a.cargar(); await espera(30);
  igual([m.dias.length, m.subidas.length], [0, 0], 'ni sube sus cambios');
  m.dias = suyos; a = abrir(m); a.guardada(); await a.cargar(); await espera(40);
  ok(reps(m, 0) === 7, 'y los de la primera siguen esperándola');

  const b = abrir(m); m.lento = 15;
  const p = b.cargar(); b.sesionDe('u2'); await p;
  igual(nombres(b), ['Día 1'], 'una carga que llega tarde no se pinta en otra cuenta');
}

console.log('\nSe abre en el día que toca');
{
  const m = mundoNuevo();
  let a = abrir(m); a.sesiones(LUNES); await a.cargar();
  ok(a.activa() === 'Tirón', 'el siguiente al último hecho', a.activa());
  a = abrir(m); await a.cargar(); a.sesiones(LUNES);
  ok(a.activa() === 'Tirón', 'llegue antes la rutina o los entrenamientos', a.activa());
  a = abrir(m); await a.cargar();
  a.sesiones([{ session_date: '2026-03-04', routine_day_id: 'D3' }].concat(LUNES));
  ok(a.activa() === 'Empuje', 'y después del último se vuelve al primero', a.activa());
  a = abrir(m); await a.cargar(); a.activar(2); a.eligio(); a.sesiones(LUNES);
  ok(a.activa() === 'Pierna', 'si ya se tocó otro día, no se le mueve', a.activa());
  a = abrir(m); await a.cargar(); a.sesiones([]);
  ok(a.activa() === 'Empuje', 'sin entrenamientos, el primero');
  m.dias[1].ejs = []; a = abrir(m); await a.cargar(); a.sesiones(LUNES);
  ok(a.activa() === 'Pierna', 'un día sin ejercicios se salta', a.activa());
}
{
  const m = mundoNuevo();
  let a = abrir(m); await a.cargar(); a.activar(2); a.crono(1); a.recordar();
  a = abrir(m); a.crono(1); a.sesiones(LUNES); a.guardada();
  ok(a.activa() === 'Pierna', 'a media sesión se abre en el que se está entrenando', a.activa());
  a = abrir(m); a.sesiones(LUNES); a.guardada();
  ok(a.activa() === 'Tirón', 'sin sesión en marcha, el apunte viejo no cuenta', a.activa());
  delete m.telefono.d; m.dias[2].ejs[0].series[0].hecho = true;
  a = abrir(m); a.crono(1); await a.cargar();
  ok(a.activa() === 'Pierna', 'y sin apunte, el que tenga palomitas', a.activa());
}

console.log('\nEl cierre de las dos horas guarda el día entrenado');
{
  const f = sacar('cerrarSesionSola');
  ok(/var suyo = diaEntrenando\(\);/.test(f) &&
     f.indexOf('diaEntrenando()') < f.indexOf('pararCrono();') &&
     f.indexOf('abrirDia(suyo)') < f.indexOf('guardarSesionAhora('),
     'se pone en pantalla antes de guardar, y se pregunta antes de parar el cronómetro',
     'pararCrono borra cuál era');
}

console.log('\nUna sesión guardada queda en el teléfono, una vez');
{
  const m = mundoNuevo(); const a = abrir(m);
  a.recordarSesion({ session_date: '2026-03-02', routine_day_id: 'D1', total_volume: 1 });
  a.recordarSesion({ session_date: '2026-03-02', routine_day_id: 'D1', total_volume: 2 });
  a.recordarSesion({ session_date: '2026-03-02', routine_day_id: 'D2', total_volume: 3 });
  igual(JSON.parse(m.telefono['s.u1']).filas.map((f) => f.total_volume), [2, 3],
        'repetir el mismo día la cambia; otro día es otra');
}

console.log('\nUn ejercicio agregado llega completo');
{
  const a = abrir(mundoNuevo());
  a.SERIES_DE.curl = [{ fecha: '2026-03-09', series: [{ reps: 12, peso: 15, hecho: true }] },
                      { fecha: '2026-03-02', series: [{ reps: 8, peso: 10 }] }];
  igual(a.ultimas('Curl'), [{ reps: 12, peso: 15, hecho: false }],
        'con lo de la última vez por fecha, y sin palomitas');
  igual(a.ultimas('Otro'), [], 'uno que nunca hizo no inventa nada');
  const f = sacar('alAgregarEjercicios');
  ok(/ponerReferencias\(\)/.test(f) && /marcarTodasLasNotas\(\)/.test(f), 'con su consejo y su nota');
  ok(/programarGuardado\(\)/.test(f), 'y se guarda sin tener que tocar nada más');
  ok((APP.match(/^    alAgregarEjercicios\(\);/gm) || []).length === 2,
     'escrito a mano o desde la biblioteca');
}

console.log('\nCorregir un nombre llega a los días que no se ven');
{
  const f = sacar('renombrarEjercicio');
  ok(/Object\.keys\(dayContent\)/.test(f) && /dayContent\[k\] = caja\.innerHTML/.test(f),
     'también en los otros días',
     'se quedaban con el viejo, y al tocarlos lo volvían a guardar');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
