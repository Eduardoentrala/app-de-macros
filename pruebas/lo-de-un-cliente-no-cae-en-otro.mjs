// El resumen que la IA escribe de un cliente se guardaba en la ficha que
// estuviera abierta AL LLEGAR. Pedirlo de Ana y abrir a Beto mientras piensa
// le dejaba a Beto el resumen y los números de Ana.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x = '') => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : '  ' + x)); };
const oyente = (id) => { const i = APP.indexOf("  document.getElementById('" + id + "').addEventListener('click'"); return APP.slice(i, APP.indexOf('\n  });', i) + 6); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function analizar(cambia) {
  const v = { guardado: null, pintado: 0, tocar: null };
  const api = new Function('v', `
    var fichaDe = { id: 'ana', nombre: 'Ana' }, METRICAS = { de: 'ana' }, sesion = { user: { id: 'coach' } };
    var document = { getElementById: function(){ return { addEventListener: function(_, f){ v.tocar = f; } }; } };
    function textoDeBoton(){} function toast(){} function traducirError(m){ return m; }
    function metricasParaLaIa(m){ return m; }
    function pintarAnalisisCliente(){ v.pintado++; }
    function iaLlamar(c){ v.pedido = c; return new Promise(function(r){ setTimeout(function(){ r({ mensaje: 'va bien' }); }, 10); }); }
    function sbFetch(u, o){ v.guardado = JSON.parse(o.body); return Promise.resolve(); }
    ${oyente('fcAnalizar')}
    return { abrir: function(q){ fichaDe = q ? { id: q, nombre: q } : null; METRICAS = { de: q }; } };`)(v);
  v.tocar.call({ textContent: 'Analizar' });
  if (cambia !== undefined) api.abrir(cambia);
  await espera(40);
  return v;
}
let v = await analizar();
ok(v.guardado.cliente_id === 'ana' && v.pintado === 1, 'sin moverse, se guarda y se enseña');
v = await analizar('beto');
ok(v.guardado.cliente_id === 'ana', 'con la ficha de otro abierta, sigue siendo de Ana', JSON.stringify(v.guardado));
ok(v.guardado.datos.de === 'ana', 'y con los números de Ana');
ok(v.pintado === 0, 'y no se enseña en la ficha del otro');

// Quitar el plan: se pregunta, y si dice que no, no se toca.
async function quitar(dice) {
  const w = { borrado: 0, preguntado: 0, tocar: null, atras: 0 };
  new Function('w', 'dice', `
    var planEditando = { cargado: true, nombre: 'Ana', plan: { id: 7 } };
    var document = { getElementById: function(){ return { addEventListener: function(_, f){ w.tocar = f; } }; } };
    function toast(){} function back(){} function salirDe(){ w.atras++; } function cargarPlan(){} function traducirError(m){ return m; }
    function preguntar(){ w.preguntado++; return Promise.resolve(dice); }
    function sbFetch(){ w.borrado++; return Promise.resolve(); }
    ${oyente('peQuitar')}`)(w, dice);
  w.tocar(); await espera(10);
  return w;
}
let w = await quitar(false);
ok(w.preguntado === 1 && w.borrado === 0, 'quitar un plan pregunta, y con «no» se queda', JSON.stringify(w));
w = await quitar(true);
ok(w.borrado === 1 && w.atras === 1, 'y con «sí» se quita y se sale');

// Regresar tras guardar, solo si sigue ahí.
const i = APP.indexOf('  function salirDe(');
const salir = new Function('stack', 'back', APP.slice(i, APP.indexOf('\n', i)) + ' return salirDe;');
let n = 0;
salir(['plan', 'planedit'], () => n++)('planedit'); ok(n === 1, 'sigue en la pantalla: regresa');
salir(['diario'], () => n++)('planedit'); ok(n === 1, 'ya se fue: no se le mueve');
process.exit(mal ? 1 : 0);
