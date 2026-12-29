// Las notas de un ejercicio se escriben en el gimnasio, que es donde no hay
// señal. Todo lo demás esperaba en la cola; la nota se perdía.
// Y el gasto de 30 días que salía con el rótulo de 7.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x = '') => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : '  ' + x)); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); return APP.slice(i, APP.indexOf('\n  }\n', i) + 4); };
const espera = () => new Promise((r) => setTimeout(r, 10));

function montar() {
  const m = { red: 'no', enviados: [], avisos: [], servidor: [] };
  m.api = new Function('m', `
    var NOTAS = { Sentadilla: 'vieja' }, COLA = [], sesion = { user: { id: 'yo' } };
    var document = { getElementById: function(){ return { classList: { remove: function(){} } }; } };
    function toast(_, t){ m.avisos.push(t); } function traducirError(x){ return x; }
    function marcarTodasLasNotas(){} function guardarCopiaRutina(){ m.copia = Object.assign({}, NOTAS); }
    function sinConexion(e){ return e.message === 'red'; } function esperaMejorMomento(e){ return e.message === '503'; }
    function avisoDeEspera(){ return 'espera'; }
    function encolar(x){ x.dueno = 'yo'; COLA = COLA.filter(function(y){ return y.clave !== x.clave; }); COLA.push(x); }
    function quitarDeLaCola(c){ COLA = COLA.filter(function(y){ return y.clave !== c; }); }
    function sbFetch(r, op){
      if(!op) return Promise.resolve(m.servidor);
      if(m.red !== 'si') return Promise.reject(new Error(m.red === 'no' ? 'red' : m.red));
      m.enviados.push([op.method, r, op.body]); return Promise.resolve(); }
    ${['cargarNotas', 'notaEnEspera', 'guardarNota', 'borrarNota', 'aplicarNota'].map(fn).join('\n')}
    return { aplicar: aplicarNota, cargar: cargarNotas, notas: function(){ return NOTAS; }, cola: function(){ return COLA; } };`)(m);
  return m;
}
let m = montar();
m.api.aplicar('Sentadilla', 'banco en el 3'); await espera();
ok(m.api.cola().length === 1 && m.api.notas().Sentadilla === 'banco en el 3', 'sin señal, la nota se queda y espera');
ok(m.copia && m.copia.Sentadilla === 'banco en el 3', 'y va a la copia del teléfono');
m.servidor = [{ exercise_name: 'Sentadilla', body: 'vieja' }];
await m.api.cargar();
ok(m.api.notas().Sentadilla === 'banco en el 3', 'lo que trae el servidor no la pisa', m.api.notas().Sentadilla);
m.api.aplicar('Sentadilla', ''); await espera();
ok(m.api.cola().length === 1 && m.api.cola()[0].op.method === 'DELETE' && /exercise_name=eq\.Sentadilla/.test(m.api.cola()[0].ruta),
   'borrarla después deja en la cola solo el borrado', JSON.stringify(m.api.cola()));
await m.api.cargar();
ok(!('Sentadilla' in m.api.notas()), 'y no reaparece');
m.red = 'si'; m.api.aplicar('Sentadilla', 'otra'); await espera();
ok(m.enviados.length === 1 && m.api.cola().length === 0, 'con señal se manda, y la vieja ya no espera');
m = montar(); m.red = 'violates'; m.api.aplicar('Sentadilla', 'x'); await espera();
ok(m.api.cola().length === 0 && m.api.notas().Sentadilla === 'vieja', 'un no de verdad la devuelve a como estaba');

const g = new Function(`var gastoCargando = false, gastoDias = 30, GASTO = null, admVista = 'gasto', visto = [], listos = [];
  function pintarAdmin(){ visto.push(gastoDias + ':' + GASTO); }
  function sbRpc(_, a){ return new Promise(function(r){ listos.push(function(){ r('de ' + a.p_dias); }); }); }
  ${fn('cargarGasto')}
  return { cargar: cargarGasto, dias: function(d){ gastoDias = d; }, llega: function(){ listos.shift()(); }, visto: visto };`)();
g.cargar(); g.dias(7); g.cargar(); g.llega(); await espera(); g.llega(); await espera();
ok(g.visto.join() === '7:de 7', 'el gasto de 30 días no sale con el rótulo de 7', g.visto.join());
process.exit(mal ? 1 : 0);
