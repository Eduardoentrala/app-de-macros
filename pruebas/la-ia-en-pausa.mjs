// En pausa, la app no llama a la IA y ofrece pedir que la activen.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, n) => { console.log((c ? '  ok  ' : '  FALLA  ') + n); if (!c) mal++; };
const saca = (ini) => { const i = APP.indexOf('  function ' + ini); if (i < 0) throw new Error('no está ' + ini); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const monta = (pausa, nivel = 'plus') => {
  const llamadas = [];
  const nodo = () => ({ hidden: false, innerHTML: '', textContent: '' });
  const nodos = {};
  const doc = { getElementById: (i) => (nodos[i] = nodos[i] || nodo()), querySelector: (i) => (nodos[i] = nodos[i] || nodo()) };
  const f = new Function('document', 'llamadas', 'MI_PAUSA', 'MI_NIVEL_IA', `
    var MIS_LLAVES = null, IA_ENCENDIDA = true, IA_MSGS = [], IA_ATAJOS = [], iaChat = document.getElementById('iaChat');
    function llaveDe(){ return 'chat'; } function guardarChat(){} function pintarBotonHablar(){} function escapar(x){ return x; }
    function sbFetch(u){ llamadas.push(u); return Promise.resolve({}); }
    function iaEnPausa(){ return !!(MI_PAUSA && MI_PAUSA.pausada); }
    ${saca('iaLlamar(')} ${saca('aplicarLlavesIa(')} ${saca('pintarChat(')} function atajoSirve(){ return true; } ${saca('cierreApagado(')} ${saca('pintarChequeoPendiente(')}
    return { iaLlamar, aplicarLlavesIa, pintarChat, cierreApagado, pintarChequeoPendiente };`)(doc, llamadas, pausa, nivel);
  return { f, llamadas, nodos };
};
let m = monta({ pausada: true, pidio: false });
let err = ''; await m.f.iaLlamar({ accion: 'chat' }).catch((e) => { err = e.message; });
ok(!m.llamadas.length && /en pausa/.test(err), 'en pausa no se llama a la IA y se dice por qué');
m.f.pintarChat();
ok(/iaPedirVolver/.test(m.nodos.iaChat.innerHTML) && m.nodos['.ia-barra'].hidden, 'sale el botón de pedirlo y no la caja de escribir');
m.f.aplicarLlavesIa(); ok(m.nodos.iaBtn.hidden === false, 'y se puede llegar a él');
m.f.pintarChequeoPendiente(true); ok(m.nodos.chequeoPend.hidden, 'no se ofrece el cierre del lunes, que no va a contestar');
ok(m.f.cierreApagado(), 'pero su semana se guarda igual');
ok(!monta({ pausada: true }, 'normal').f.cierreApagado(), 'a quien nunca tuvo cierre, no');
m = monta({ pausada: true, pidio: true }); m.f.pintarChat();
ok(!/iaPedirVolver/.test(m.nodos.iaChat.innerHTML) && /Ya lo pediste/.test(m.nodos.iaChat.innerHTML), 'pedido, no se pide dos veces');
for (const p of [null, { pausada: false, pidio: false }]) {
  m = monta(p); await m.f.iaLlamar({ accion: 'chat' }); m.f.pintarChat();
  ok(m.llamadas.length === 1 && !m.nodos['.ia-barra'].hidden, p ? 'sin pausa todo sigue igual' : 'y si no se pudo preguntar, también');
}
process.exit(mal ? 1 : 0);
