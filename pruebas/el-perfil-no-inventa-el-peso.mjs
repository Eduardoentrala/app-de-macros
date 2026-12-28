// Sin peso en el perfil salía «84.0 kg», el número de relleno de la maqueta.
import { readFileSync } from 'node:fs';
const lee = (f) => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = lee('app.js');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
ok(/id="profPeso">—</.test(lee('index.html')), 'mientras carga no enseña un número');
ok(/p\.weight_kg != null \? Number\(p\.weight_kg\)\.toFixed\(1\) \+ ' kg' : 'Sin poner'/.test(APP), 'y sin peso dice «Sin poner»');
const pone = (kg, campo, perfil) => new Function('kg', 'campo', 'MI_PERFIL', `var g = null;
  var document = { getElementById: function(id){ return id === 'regPeso' ? campo : {}; } };
  function pesoDeLaSemana(){ return kg; } function sbActualizarPerfil(x){ g = x.weight_kg; return Promise.resolve(); } function apuntarFallo(){}
  ${fn('ponerPesoDeLaBascula')} ponerPesoDeLaBascula(); return g;`)(kg, { value: campo }, perfil);
ok(pone(84, '84', { weight_kg: null }) === 84, 'quien pesa justo 84 y no lo tenía, se guarda');
ok(pone(84, '84', { weight_kg: 84 }) === null, 'si ya estaba no se escribe otra vez');
ok(pone(70.2, '84', { weight_kg: 84 }) === 70.2, 'y si cambió, sí');
process.exit(mal ? 1 : 0);
