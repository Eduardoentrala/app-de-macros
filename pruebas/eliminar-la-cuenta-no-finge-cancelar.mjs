// «Cancelar» a media eliminación cerraba la hoja y la cuenta se borraba igual.
// Y el peso de la semana anterior contaba el primer día de la actual.
import fs from 'node:fs';
const js = fs.readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
function ok(que, bien){ if(!bien) mal++; console.log((bien ? '  ok  ' : '  MAL ') + que); }

const a = js.indexOf('  var borrandoCuenta = false;');
const b = js.indexOf("  borrarConfirmar.addEventListener('click'");
const trozo = js.slice(a, js.indexOf('\n  });\n', b) + 6);
async function correr(fotos, rpc){
  const v = { abierta: true, avisos: [], recargo: 0 }, oyen = {}, nodos = {};
  const nodo = (id) => nodos[id] = nodos[id] || { disabled: false, hidden: true, value: 'ELIMINAR', textContent: '',
    addEventListener: (t, f) => { oyen[id + ':' + t] = f; },
    classList: { remove: () => { v.abierta = false; }, add: () => { v.abierta = true; } } };
  new Function('document', 'borrarSheet', 'borrarConfirma', 'borrarConfirmar', 'toast', 'sesion', 'borrarMisFotosDelBucket',
    'sbRpc', 'localStorage', 'location', 'traducirError', 'var borrarSinFotos = false;\n' + trozo)(
    { getElementById: nodo }, nodo('hoja'), nodo('campo'), nodo('ok'), (_, t) => v.avisos.push(t), { user: {} },
    fotos, rpc, { clear() {} }, { reload() { v.recargo++; } }, String);
  v.cancelar = () => oyen['borrarCancelar:click']();
  v.confirmar = () => oyen['ok:click'].call(nodo('ok'));
  v.nodo = nodo;
  return v;
}
const espera = () => new Promise((r) => setTimeout(r, 5));
let soltar;
let v = await correr(() => Promise.resolve(true), () => new Promise((si) => { soltar = si; }));
v.confirmar(); await espera(); v.cancelar();
ok('a media eliminación no se cierra', v.abierta && /no se puede parar/.test(v.avisos[0]));
ok('y Cancelar queda apagado', v.nodo('borrarCancelar').disabled === true);
soltar(); await espera();
ok('al terminar se recarga', v.recargo === 1);
v = await correr(() => Promise.resolve(true), () => Promise.reject(new Error('x')));
v.confirmar(); await espera(); v.cancelar();
ok('si falla, se puede cancelar', !v.abierta && v.nodo('borrarCancelar').disabled === false);
v = await correr(() => Promise.resolve(false), () => Promise.resolve());
v.confirmar(); await espera(); v.cancelar();
ok('si no se quitaron las fotos, también se puede cancelar', !v.abierta && v.recargo === 0);

const m = js.indexOf('    var mediaPesoDe = function(');
const media = new Function('PESOS', js.slice(m, js.indexOf('\n    };\n', m) + 7) + 'return mediaPesoDe;')(
  { '2026-01-05': 80, '2026-01-06': 80, '2026-01-12': 90, '2026-01-18': 92 });
ok('la semana cuenta su último día', media('2026-01-12', '2026-01-18') === 91);
ok('la anterior no cuenta el primer día de esta', media('2026-01-05', '2026-01-12', '2026-01-12') === 80);
ok('y así se pide', js.includes('mediaPesoDe(crudos.desdeAntes, crudos.desde, crudos.desde)'));
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
