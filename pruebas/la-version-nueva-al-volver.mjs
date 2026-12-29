// Al volver a la app también se busca versión nueva, sin quitarle a nadie lo
// que tenga entre manos. Se ejecuta el código de verdad de los dos archivos.
import { readFileSync } from 'node:fs';
const lee = (f) => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = lee('app.js'), HTML = lee('index.html');
let bien = 0, mal = 0;
const ok = (c, q, x) => { c ? bien++ : mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c || x === undefined ? '' : ' :: ' + JSON.stringify(x))); };
const i = APP.indexOf('  var seFue = 0,'), codigo = APP.slice(i, APP.indexOf('  // Y SI CAMBIA MIENTRAS', i));
const h = HTML.indexOf('    window.mirarVersion = function('), mirar = HTML.slice(h, HTML.indexOf('    window.mirarVersion();', h));
const espera = () => new Promise((r) => setTimeout(r, 5));

function montar(cambios = {}) {
  const s = { ahora: 1e6, vista: 'diario', hoja: false, foco: 'BODY', texto: '', oidos: {}, recargas: [], pedidas: 0, sello: 'nuevo', alma: {},
    iaOcupado: false, fotos: [], guardando: false, ticking: false, rastro: false, cola: 0, rutina: false, sesion: {}, dia: false, sw: null, ...cambios };
  const document = { hidden: false, get activeElement() { return { tagName: s.foco }; },
    querySelector: (q) => q === '.app-view.active' ? { dataset: { view: s.vista } } : (s.hoja ? {} : null),
    addEventListener: (ev, f) => (s.oidos[ev] = s.oidos[ev] || []).push(f) };
  const window = {};
  new Function('window', 'fetch', 'SELLO', 'sessionStorage', 'location', 'navigator', 'setTimeout', mirar)(window,
    () => { s.pedidas++; return Promise.resolve({ ok: true, text: () => Promise.resolve(s.sello) }); }, 'viejo',
    { getItem: (k) => s.alma[k] ?? null, setItem: (k, v) => { s.alma[k] = v; }, removeItem: (k) => { delete s.alma[k]; } },
    { pathname: '/', hash: '', replace: (u) => s.recargas.push(u) }, { serviceWorker: s.sw }, (f) => { s.luego = f; });
  new Function('s', 'document', 'window', 'Date', `var sesion = s.sesion, FOTOS = s.subidas || {}, iaOcupado = s.iaOcupado, iaTexto = { value: s.texto }, IA_FOTOS = s.fotos,
    guardandoSesion = s.guardando, ticking = s.ticking, rutinaEspera = s.rutina;
    function hayRastroDeEntreno(){ return s.rastro; } function hayPendientes(){ return s.cola; } function elDiaCambio(){ return s.dia; }
    ${codigo}`)(s, document, window, { now: () => s.ahora });
  s.ir = async (ms) => { document.hidden = true; s.oidos.visibilitychange.forEach((f) => f()); s.ahora += ms; document.hidden = false; s.oidos.visibilitychange.forEach((f) => f()); await espera(); };
  s.tocar = () => s.oidos.pointerdown.forEach((f) => f());
  return s;
}

let a = montar(); await a.ir(120000);
ok(a.recargas.length === 1 && a.recargas[0] === '/?v=nuevo', 'vuelve a los dos minutos: se actualiza', a.recargas);
a = montar({ vista: 'plan' }); await a.ir(120000); ok(a.recargas.length === 1, 'también desde Plan');
a = montar({ sello: 'viejo' }); await a.ir(120000); ok(a.pedidas === 1 && !a.recargas.length, 'sin versión nueva no hace nada');
a = montar(); await a.ir(5000); ok(!a.pedidas, 'salir un momento no cuenta');
a = montar({ dia: true }); await a.ir(120000); ok(!a.pedidas, 'si cambió el día ya recarga lo otro');
for (const [q, c] of Object.entries({ 'en la rutina': { vista: 'rutina' }, 'en el Asistente': { vista: 'asistente' }, 'en Perfil': { vista: 'perfil' }, 'con una hoja abierta': { hoja: true },
  'escribiendo': { foco: 'INPUT' }, 'con un mensaje a medias': { texto: 'hola' }, 'con una foto lista': { fotos: [1] }, 'con una foto de progreso sin subir': { subidas: { w: { frente: { fallo: true } } } }, 'esperando al Asistente': { iaOcupado: true },
  'guardando el entreno': { guardando: true }, 'en un descanso': { ticking: true }, 'entrenando': { rastro: true }, 'con apuntes sin subir': { cola: 1 },
  'con la rutina sin subir': { rutina: true }, 'sin haber entrado': { sesion: null } })) {
  const b = montar(c); await b.ir(120000);
  ok(!b.recargas.length && !b.alma['macros.recargado'], q + ' no se recarga, y queda para la próxima');
}
{
  const b = montar({ sw: { controller: { postMessage() {} }, addEventListener() {}, removeEventListener() {} } });
  await b.ir(120000); b.tocar(); b.luego();
  ok(!b.recargas.length && !b.alma['macros.recargado'], 'si toca algo mientras se prepara, se deja');
  await b.ir(120000); b.luego();
  ok(b.recargas.length === 1, 'y a la siguiente vuelta sí se actualiza');
}
ok(/window\.mirarVersion\(\);/.test(HTML), 'y al abrir se sigue mirando siempre');
console.log(`\n${bien} pasan, ${mal} fallan`);
process.exit(mal ? 1 : 0);
