// El código escaneado se guarda en la cuenta y sigue a su ficha.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, n, p = '') => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || !p ? '' : '\n         ' + p)); if (!c) mal++; };
const saca = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error('no está ' + n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const C = '7501000000001';
const monta = ({ tel = {}, fichas = [], base = null, falla = false } = {}) => {
  const g = { 'macros.codigos': JSON.stringify(tel) }, r = { rpc: [], hizo: [] };
  const f = new Function('localStorage', 'fichas', 'r', 'base', 'falla', `
    var CODIGOS_KEY = 'macros.codigos', codigoPendiente = '', escVez = 0, sesion = { user: { id: 'u' } }, escNota = {};
    function guardadoIgual(n, u){ return fichas.filter(function(a){ return a.n === n && (a.u||'Gramos') === (u||'Gramos'); })[0] || null; }
    function sbRpc(n, p){ r.rpc.push([n, p]); return falla ? Promise.reject(new Error('red')) : Promise.resolve(n === 'codigo_buscar' ? (base ? [base] : []) : null); }
    function sinConexion(){ return true; } function apuntarFallo(){} function apagarCamara(){ escVez++; } function cerrarEscaner(){ apagarCamara(); }
    function baseDeUnidad(u){ return u === 'Gramos' ? 100 : 1; }
    function elegirAlimento(a){ r.hizo.push(['directo', a.n, a.A]); } function abrirConProducto(c, p){ r.hizo.push(['revisar', p]); } function buscarEnCatalogo(c){ r.hizo.push(['catalogo', c]); }
    ${['codigosGuardados', 'recordarCodigo', 'guardarCodigos', 'subirCodigos', 'seguirCodigo', 'codigoEnLaCuenta', 'buscarCodigo'].map(saca).join('\n')}
    return { recordar: function(c, a){ codigoPendiente = c; recordarCodigo(a); }, subirCodigos, seguirCodigo, buscarCodigo };`)(
    { getItem: (k) => g[k], setItem: (k, v) => { g[k] = v; } }, fichas, r, base, falla);
  return { f, r, tel: () => JSON.parse(g['macros.codigos']) };
};
const espera = () => new Promise((s) => setTimeout(s, 5));
const yog = { n: 'Yogur', u: 'Gramos', P: 10, C: 8, G: 2, A: 0 };

let m = monta({ fichas: [yog] }); m.f.recordar(C, yog); await espera();
ok(m.r.rpc[0][0] === 'codigo_guardar' && m.r.rpc[0][1].p_p === 10, 'sube los macros de la etiqueta', JSON.stringify(m.r.rpc));
ok(m.tel()[C].s === 1, 'y apunta que ya está arriba');
await m.f.subirCodigos(); ok(m.r.rpc.length === 1, 'no lo sube dos veces');
m = monta({ fichas: [yog], falla: true }); m.f.recordar(C, yog); await espera();
ok(m.tel()[C] && !m.tel()[C].s, 'sin señal se queda pendiente');
m = monta({ fichas: [yog], tel: { [C]: { n: 'Yogur', u: 'Gramos' } } }); await m.f.subirCodigos();
ok(m.r.rpc.length === 1, 'lo que ya tenía el teléfono sube solo');
m = monta({ fichas: [{ ...yog, n: 'Yogur natural' }], tel: { [C]: { n: 'Yogur', u: 'Gramos', s: 1 } } });
m.f.seguirCodigo({ n: 'Yogur', u: 'Gramos' }, { n: 'Yogur natural', u: 'Gramos' }); await espera();
ok(m.tel()[C].n === 'Yogur natural' && m.r.rpc.length === 1, 'renombrar la ficha no la separa de su código');

m = monta({ fichas: [yog], tel: { [C]: { n: 'Yogur', u: 'Gramos', s: 1 } } }); m.f.buscarCodigo(C); await espera();
ok(m.r.hizo[0][0] === 'directo' && !m.r.rpc.length, 'el tuyo sale sin preguntar a nadie');
const fila = { nombre: 'Yogur', unidad: 'Gramos', protein_g: '10', carbs_g: '8', fat_g: '2' };
m = monta({ fichas: [yog], base: { ...fila, mio: true } }); m.f.buscarCodigo(C); await espera();
ok(m.r.hizo[0][0] === 'directo' && m.tel()[C], 'en un teléfono nuevo, también');
m = monta({ base: { ...fila, alcohol_g: '14', mio: true } }); m.f.buscarCodigo(C); await espera();
ok(m.r.hizo[0][0] === 'directo' && m.r.hizo[0][2] === 14, 'el tuyo conserva su alcohol aunque borraras la ficha');
m = monta({ base: { ...fila, mio: false } }); m.f.buscarCodigo(C); await espera();
ok(m.r.hizo[0][0] === 'revisar' && m.r.hizo[0][1].P === 10 && /grupo/.test(m.r.hizo[0][1].avisos[0]), 'el de otro se revisa, no se apunta solo');
m = monta({ fichas: [yog], base: { ...fila, mio: false } }); m.f.buscarCodigo(C); await espera();
ok(m.r.hizo[0][0] === 'revisar', 'aunque tú tengas uno que se llame igual');
m = monta(); m.f.buscarCodigo(C); await espera(); ok(m.r.hizo[0][0] === 'catalogo', 'si nadie lo tiene, al catálogo');
m = monta({ falla: true }); m.f.buscarCodigo(C); await espera(); ok(m.r.hizo[0][0] === 'catalogo', 'y si la cuenta no contesta, también');

// La ficha nueva y lo apuntado no pueden ser el mismo objeto.
const alta = APP.slice(APP.indexOf('LA FICHA Y LO APUNTADO SON DOS COSAS'), APP.indexOf('// Apuntar lo que se acaba de escribir y dejar'));
ok(/MIS_ALIMENTOS\.unshift\(ficha\)/.test(alta) && /apuntarYLimpiar\(a\)/.test(alta) && /sbGuardarAlimento\(ficha\)/.test(alta) && !/\ba\.id = /.test(alta),
   'guardar 150 g de algo nuevo no ensucia su ficha');
process.exit(mal ? 1 : 0);
