// El aviso promete pedirse otra vez cuando cambia. Que se cumpla.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, n) => { console.log((c ? '  ok  ' : '  FALLA  ') + n); if (!c) mal++; };
const saca = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error('no está ' + n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const V = APP.match(/var VERSION_LEGAL = '([^']+)'/)[1];
const monta = ({ perfil, luego = null, otra = false, falla = false }) => {
  const nodos = {}, pedidas = [], guardado = { 'macros.legal-luego': luego };
  const nodo = (i) => (nodos[i] = nodos[i] || { hidden: true, textContent: '', abierta: false,
    classList: { add() { nodos[i].abierta = true; }, remove() { nodos[i].abierta = false; } } });
  const doc = { getElementById: nodo, querySelectorAll: () => [],
    querySelector: (s) => (s === '.sheet-backdrop.open' ? otra : s === '#legalSheet.open' ? nodo('legalSheet').abierta : false) };
  const f = new Function('document', 'MI_PERFIL', 'localStorage', 'sbFetch', `
    var VERSION_LEGAL = '${V}', NOVEDADES_LEGAL = 'n', LEGAL_LUEGO = 'macros.legal-luego', HOY = 1, sesion = { user: { id: 'u' } };
    function isoDe(){ return '2027-01-05'; } function back(){} function apuntarFallo(){} function traducirError(x){ return x; }
    ${['faltaLegal', 'revisarLegal', 'cerrarLegalSheet', 'aceptarLegal', 'legalLuego'].map(saca).join('\n')}
    return { revisarLegal, aceptarLegal, legalLuego };`)(doc, perfil,
    { getItem: (k) => guardado[k], setItem: (k, v) => { guardado[k] = v; } },
    (u, o) => { pedidas.push(JSON.parse(o.body)); return falla ? Promise.reject(new Error('sin red')) : Promise.resolve(); });
  f.revisarLegal();
  return { f, nodos, pedidas, guardado, abierta: () => nodo('legalSheet').abierta };
};
ok(monta({ perfil: { consentimiento_version: null } }).abierta(), 'a quien nunca lo aceptó se le pide');
ok(monta({ perfil: { consentimiento_version: String(V - 1) } }).abierta(), 'a quien aceptó el anterior, también');
ok(!monta({ perfil: { consentimiento_version: V } }).abierta(), 'a quien aceptó este, no');
ok(!monta({ perfil: { consentimiento_version: String(+V + 1) } }).abierta(), 'ni a quien aceptó uno más nuevo desde otro teléfono');
ok(!monta({ perfil: null }).abierta(), 'sin perfil no se inventa nada');
ok(!monta({ perfil: {}, luego: '2027-01-05' }).abierta(), '«Ahora no» vale por hoy');
ok(monta({ perfil: {}, luego: '2027-01-04' }).abierta(), 'y mañana se vuelve a pedir');
ok(!monta({ perfil: {}, otra: true }).abierta(), 'no se pone encima de otra hoja');
let m = monta({ perfil: {} }); await m.f.aceptarLegal();
ok(m.pedidas[0].consentimiento_version === V && m.pedidas[0].consentimiento_en && !m.abierta(), 'aceptar guarda versión y fecha, y cierra');
ok(!('consentimiento_salud_en' in m.pedidas[0]), 'y no toca el permiso de salud, que es otro');
m.f.revisarLegal(); ok(!m.abierta(), 'ya no vuelve a salir');
m = monta({ perfil: {}, falla: true }); await m.f.aceptarLegal(); 
ok(m.abierta() && /No se pudo/.test(m.nodos.legalTexto.textContent), 'si no se guardó, se dice y sigue pendiente');
m = monta({ perfil: {} }); m.f.legalLuego(); ok(!m.abierta() && !m.pedidas.length, '«Ahora no» no acepta nada');
process.exit(mal ? 1 : 0);
