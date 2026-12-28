// Borrar o corregir un apunte mientras se está subiendo: el cambio va detrás.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const correr = async (durante) => {
  const base = {};
  const m = new Function('base', `
    var sesion = { user: { id: 'yo' } }, COLA = [], COLA_TOPE = 200, ULTIMO_DUENO = null, EN_VUELO = null, colaVaciando = false;
    var navigator = { onLine: true };
    function colaGuardar(){ return 0; } function pintarPendientes(){} function avisarSubidos(){} function toast(){} function apuntarFallo(){}
    function sbFetch(r, op){ var cuerpo = op.body && JSON.parse(op.body); return new Promise(function(f){ setTimeout(function(){
      var id = (r.match(/id=eq\\.(\\w+)/) || [])[1];
      if(op.method === 'POST') base[cuerpo.id] = cuerpo; else if(op.method === 'DELETE') delete base[id];
      else if(base[id]) for(var k in cuerpo) base[id][k] = cuerpo[k];
      f([]); }, 10); }); }
    ${['sinConexion', 'esperaMejorMomento', 'encolar', 'detrasDelQueVa', 'desencolar', 'retocarEnCola', 'vaciarCola'].map(fn).join('\n')}
    ['a', 'b'].forEach(function(id){ encolar({ ruta: '/rest/v1/diary_entries', fila: id, tipo: 'comida', op: { method: 'POST', body: JSON.stringify({ id: id, quantity: 100 }) } }); });
    return { subir: vaciarCola, borrar: desencolar, corregir: retocarEnCola, quedan: function(){ return COLA.length; } };`)(base);
  const p = m.subir(); durante(m); await p;
  return { base, quedan: m.quedan() };
};
let r = await correr((m) => ok(m.borrar('a') === true, 'borrar el que va subiendo lo atiende la cola'));
ok(!r.base.a && r.base.b && r.quedan === 0, 'y no reaparece', r);
r = await correr((m) => m.corregir('a', { quantity: 50 }));
ok(r.base.a.quantity === 50 && r.quedan === 0, 'corregirlo guarda la cantidad nueva', r);
r = await correr((m) => { m.borrar('b'); });
ok(!r.base.b && r.base.a, 'el que aún no salía se cancela, sin mandar nada', r);
r = await correr((m) => { m.corregir('b', { quantity: 7 }); });
ok(r.base.b.quantity === 7, 'o sube ya corregido', r);
process.exit(mal ? 1 : 0);
