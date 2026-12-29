// Dos confirmaciones a la vez compartían el botón: un «Sí» contestaba las dos.
import fs from 'node:fs';
const js = fs.readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
function ok(que, bien){ if(!bien) mal++; console.log((bien ? '  ok  ' : '  MAL ') + que); }
const i = js.indexOf('  var dejarPregunta = null;');
const trozo = js.slice(i, js.indexOf('\n  }\n', i) + 5);
const nodos = {};
const nodo = (id) => nodos[id] = nodos[id] || (() => {
  const o = new Set(), clases = new Set();
  return { offsetParent: {}, oyen: o, clases, tocar(){ [...o].forEach((f) => f({ target: this })); },
    addEventListener: (_, f) => o.add(f), removeEventListener: (_, f) => o.delete(f),
    classList: { add: (c) => clases.add(c), remove: (c) => clases.delete(c), toggle() {} } };
})();
const preguntar = new Function('document', 'toast', trozo + '; return preguntar;')({ getElementById: nodo }, () => {});

const r = {};
preguntar('una', '').then((x) => { r.una = x; });
preguntar('dos', '').then((x) => { r.dos = x; });
ok('se ve la segunda, abierta', nodo('preguntaTitulo').textContent === 'dos' && nodo('preguntaSheet').clases.has('open'));
nodo('preguntaSi').tocar();
await new Promise((s) => setTimeout(s, 5));
ok('el «Sí» es solo para la que se ve', r.dos === true && r.una === false);
ok('y la hoja se cierra', !nodo('preguntaSheet').clases.has('open') && nodo('preguntaSi').oyen.size === 0);
preguntar('tres', '').then((x) => { r.tres = x; });
nodo('preguntaNo').tocar();
await new Promise((s) => setTimeout(s, 5));
ok('una sola sigue igual', r.tres === false);
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
