// Caduca la sesión de una persona y entra otra: nada de la primera puede quedar.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const correr = (pasos) => new Function('pasos', `
  var sesion = null, ULTIMO_DUENO = null, SESION_KEY = 'x', hizo = [];
  var localStorage = { setItem: function(){}, removeItem: function(){} }, location = { reload: function(){ hizo.push('recarga'); } };
  function soltarFallosEnEspera(){} function cargarDatos(){ hizo.push('datos'); return Promise.resolve(); }
  ${fn('guardarSesion')} ${fn('cargarLoSuyo')}
  pasos.forEach(function(p){ guardarSesion(p && { user: { id: p } }); });
  cargarLoSuyo(); return hizo.join();`)(pasos);
ok(correr(['ana']) === 'datos', 'la primera vez carga sin recargar', correr(['ana']));
ok(correr(['ana', null, 'ana']) === 'datos', 'la misma persona vuelve sin recargar', correr(['ana', null, 'ana']));
ok(correr(['ana', null, 'beto']) === 'recarga', 'otra persona: la app empieza de cero', correr(['ana', null, 'beto']));
ok(/return cargarLoSuyo\(\);/.test(fn('entrar')), 'el formulario de entrar pasa por ahí');
ok((APP.match(/primerPesaje\(\)\.then\(function\(\)\{ return cargarLoSuyo\(\); \}\)/g) || []).length === 2, 'y el registro, cuando ya guardó lo suyo');
process.exit(mal ? 1 : 0);
