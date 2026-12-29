// +30 con el descanso ya terminado volvía a contar, pero el letrero seguía
// diciendo «¡Descanso terminado! A la siguiente serie».
import fs from 'node:fs';
const js = fs.readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
function ok(que, bien){ if(!bien) mal++; console.log((bien ? '  ok  ' : '  MAL ') + que); }
const fn = (cab) => { const i = js.indexOf(cab); return js.slice(i, js.indexOf('\n  }\n', i) + 5); };
const i = js.indexOf("document.getElementById('restPlus')");
const mas = js.slice(i, js.indexOf('\n  });\n', i) + 6);
const clases = () => ({ add() {}, remove() {} });
let tocar;
const v = new Function('document', 'setInterval', 'clearInterval', `
  var finRest, total = 0, remaining = 0, paused, ticking = null;
  var restBar = { classList: arguments[3]() }, restPause = {}, restWho = {}, restTime = {};
  function paintRest(){} function guardarDescanso(){} function olvidarDescanso(){} function tono(){}
  function bipFinal(){} function bipAviso(){} function bipCuenta(){} function vibrar(){}
  function segundosQueFaltan(){ return remaining; }
  ${fn('  function stopTick()').split('\n')[0]}
  ${js.slice(js.indexOf("  var restQuien = '';"), js.indexOf('\n  }\n', js.indexOf('  function startRest(')) + 5)}
  ${fn('  function terminarRest(){')}
  ${mas}
  return { startRest: startRest, terminar: function(){ remaining = 0; terminarRest(); },
           letrero: function(){ return restWho.textContent; }, quedan: function(){ return remaining; } };`)(
  { getElementById: () => ({ addEventListener: (_, f) => { tocar = f; } }) }, () => 1, () => {}, clases);
v.startRest(90, 'Descanso · Sentadilla, set 2');
v.terminar();
ok('al terminar lo dice', /terminado/.test(v.letrero()));
tocar();
ok('+30 vuelve a contar 30', v.quedan() === 30);
ok('y el letrero vuelve a decir de qué serie es', v.letrero() === 'Descanso · Sentadilla, set 2');
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
