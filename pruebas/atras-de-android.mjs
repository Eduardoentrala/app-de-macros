// El botón «atrás» de Android cerraba la app desde cualquier pantalla.
// Se EJECUTA el trozo de verdad contra un historial de mentira.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const desde = APP.indexOf('  function hojasAbiertas(){');
const hasta = APP.indexOf('\n  })();\n', desde) + 8;
const TROZO = APP.slice(desde, hasta);

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
const espera = () => new Promise((r) => setTimeout(r, 5));

function montar(ua = 'Mozilla/5.0 (Linux; Android 14)') {
  const oye = {};
  const pila = [{ state: null }];
  let i = 0, salio = false;
  const history = {
    get state() { return pila[i].state; },
    pushState(st) { pila.length = i + 1; pila.push({ state: st }); i++; },
    go(n) { i += n; if (i < 0) { salio = true; i = 0; return; }
      setTimeout(() => oye.popstate && oye.popstate({ state: pila[i].state }), 0); },
  };
  const visor = { hidden: true };
  const m = { stack: ['diario'], hojas: [], visor, history, regresos: 0, errores: [] };
  m.hoja = (id, terca) => { const h = { id, click() { if (!terca) m.hojas = m.hojas.filter((x) => x !== h); } }; m.hojas.push(h); return h; };
  const pregunta = { id: 'preguntaSheet' };
  const document = {
    querySelectorAll: () => m.hojas,
    getElementById: (id) => id === 'visor' ? visor
      : id === 'visorCerrar' ? { click() { visor.hidden = true; } }
      : m.hojas.find((h) => h.id === id) || pregunta,
    addEventListener: (_, f) => { oye.click = f; },
  };
  const window = { history, addEventListener: (_, f) => { oye.popstate = f; } };
  new Function('document', 'window', 'history', 'navigator', 'stack', 'volverAHoyElApunte', 'regresar', TROZO)(
    document, window, history, { userAgent: ua }, m.stack, () => {}, () => { m.stack.pop(); m.regresos++; });
  m.toque = async () => { if (oye.click) oye.click(); await espera(); };
  m.atras = async () => { history.go(-1); await espera(); await espera(); };
  m.salio = () => salio;
  m.entradas = () => i;
  return m;
}

{
  const m = montar();
  m.stack.push('mealadd'); await m.toque();
  m.hoja('cantSheet'); await m.toque();
  await m.atras();
  ok(!m.hojas.length && m.stack.length === 2 && !m.salio(), 'el primero cierra la hoja y deja la pantalla');
  await m.atras();
  ok(m.stack.length === 1 && !m.salio(), 'el segundo regresa a la principal');
  await m.atras();
  ok(m.salio(), 'y desde la principal sí sale de la app');
}
{
  const m = montar();
  m.stack.push('mealadd', 'crearalimento'); await m.toque();
  m.stack.length = 1; await m.toque();          // volvió con los botones de la app
  m.stack.push('rutina'); await m.toque();
  await m.atras();
  ok(m.stack.length === 1 && m.regresos === 1 && m.entradas() === 0, 'las entradas que sobran se recogen',
     JSON.stringify([m.stack, m.regresos, m.entradas()]));
}
{
  const m = montar();
  m.visor.hidden = false; await m.toque(); await m.atras();
  ok(m.visor.hidden && !m.salio(), 'cierra la foto abierta en grande');
  m.stack.push('planedit'); m.hoja('preguntaSheet'); m.hoja('otra'); await m.toque(); await m.atras();
  ok(m.hojas.length === 1 && m.hojas[0].id === 'otra', 'la pregunta se cierra antes que lo que tiene debajo');
}
{
  const m = montar('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)');
  m.stack.push('mealadd'); await m.toque();
  ok(m.entradas() === 0, 'en el iPhone no se toca el historial');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
