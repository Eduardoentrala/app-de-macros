// Lo que pasa cuando el aviso ya llegó al teléfono, y al salir de la cuenta.
// Se ejecuta el sw.js de verdad y la función de verdad de la app.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SW = readFileSync(join(RAIZ, 'docs', 'sw.js'), 'utf8');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let bien = 0, mal = 0;
const ok = (c, n, p = '') => { if (c) { bien++; console.log('  ok  ' + n); } else { mal++; console.log('  FALLA  ' + n + (p ? '\n         ' + p : '')); } };

const oye = {}, vistos = [], abiertas = [];
let ventanas = [];
const self = {
  addEventListener: (t, f) => { oye[t] = f; }, location: { href: 'https://x.test/app/sw.js', origin: 'https://x.test' },
  registration: { scope: 'https://x.test/app/', showNotification: async (t, o) => { vistos.push({ t, ...o }); } },
  clients: { matchAll: async () => ventanas, openWindow: async (u) => { abiertas.push(u); }, claim() {} }, skipWaiting() {},
};
new Function('self', 'caches', 'fetch', SW)(self, {}, () => Promise.reject(new Error('sin red')));
const suena = async (tipo, ev) => { let p; oye[tipo]({ ...ev, waitUntil: (x) => { p = x; } }); await p; };

console.log('\nLlega un aviso');
await suena('push', { data: { json: () => ({ titulo: 'Hola', texto: 'Qué tal', tipo: 'pesaje' }) } });
ok(vistos[0]?.t === 'Hola' && vistos[0].body === 'Qué tal', 'se enseña con su texto');
await suena('push', { data: null });
await suena('push', { data: { json: () => { throw new Error('roto'); } } });
ok(vistos.length === 3 && vistos.every((v) => v.t && v.body), 'y uno vacío o roto también enseña algo',
   'el iPhone retira el permiso si llega un aviso y no se ve nada');

console.log('\nSe toca');
let cerrado = 0, delante = 0;
const n = { notification: { close: () => cerrado++ } };
await suena('notificationclick', n);
ok(cerrado === 1 && abiertas[0] === 'https://x.test/app/', 'con la app cerrada, la abre');
ventanas = [{ url: 'https://x.test/app/?v=1', focus: async () => delante++ }];
await suena('notificationclick', n);
ok(delante === 1 && abiertas.length === 1, 'con la app abierta, la trae delante sin recargar');

console.log('\nAl salir de la cuenta');
const i = APP.indexOf('  function quitarAvisos(){'); const j = APP.indexOf('\n  }\n', i) + 4;
let suelto = 0;
const quitar = new Function('avisosSuscripcion', 'sbRpc', 'pintarAvisos', 'apuntarFallo',
  'var AVISOS = {};' + APP.slice(i, j) + '; return quitarAvisos;')(
  async () => ({ endpoint: 'e', unsubscribe: async () => { suelto++; return true; } }),
  () => Promise.reject(new Error('sin señal')), () => {}, () => {});
await quitar();
ok(suelto === 1, 'el teléfono se calla aunque la base no conteste');
const salir = APP.slice(APP.indexOf("getElementById('cerrarSesion')"));
ok(/quitarAvisos\(\)\['catch'\]\(function\(e\)\{ apuntarFallo\('avisos', e\); \}\)\.then\(sbSalir\)/.test(salir.slice(0, 600)),
   'y eso va antes de cerrar la sesión, y nunca la impide');

console.log('\n' + bien + ' bien · ' + mal + ' mal');
process.exit(mal ? 1 : 0);
