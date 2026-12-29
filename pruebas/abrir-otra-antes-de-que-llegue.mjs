// Se abre una cosa, se cierra y se abre otra antes de que conteste la red. Lo
// de la primera no puede acabar pintado en la segunda, y menos donde se borra.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x = '') => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : '  ' + x)); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error('no está ' + n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 4); };
const espera = () => new Promise((r) => setTimeout(r, 10));
const papel = () => { const el = {}; return (id) => el[id] || (el[id] = { innerHTML: '', textContent: '', _a: false, classList: { add() { el[id]._a = true; }, remove() { el[id]._a = false; }, contains() { return el[id]._a; } } }); };

{
  const nodo = papel(), pend = [];
  const a = new Function('document', 'pide', `
    var sesion = { user: { id: 'yo' } }, sesionesDelDia = [], diaDeLaHoja = '', sesionQuitarSheet = document.getElementById('hoja');
    function fmtFecha(d){ return String(d.getDate()); } function escapar(x){ return x; } function mil(x){ return x; } function traducirError(x){ return x; }
    function sbFetch(){ return pide(); }
    ${fn('pintarSesionesDelDia')} ${fn('abrirSesionesDe')}
    return { abrir: abrirSesionesDe, lista: function(){ return sesionesDelDia; } };`)(
    { getElementById: nodo }, () => new Promise((si, no) => pend.push({ si, no })));
  a.abrir('2027-03-01'); a.abrir('2027-03-08');
  pend[1].si([{ id: 'b', day_name: 'Pierna' }]); await espera();
  pend[0].si([{ id: 'a', day_name: 'Pecho' }]); await espera();
  ok(a.lista().map((s) => s.id).join() === 'b' && /Pierna/.test(nodo('sesionQuitarLista').innerHTML), 'las sesiones de otro día no se pintan donde se borra', JSON.stringify(a.lista()));
  a.abrir('2027-03-01'); a.abrir('2027-03-08'); pend[2].no(new Error('x')); await espera();
  ok(/Cargando/.test(nodo('sesionQuitarLista').innerHTML), 'ni su error');
}
{
  const nodo = papel(), pend = [];
  const a = new Function('document', 'pide', `
    var SEMANAS = [{ semana: 's1' }, { semana: 's2' }], SEMANA_VISTA = null;
    function semanaQueJuzga(f){ return f.semana; } function armarSemana(f, c){ return c; } function tarjetaDeSemana(f, m){ return f.semana + (m ? '+' : ''); }
    function crudosDeSemana(){ return pide(); }
    ${fn('abrirSemana')}
    return { abrir: abrirSemana, recargar: function(){ SEMANAS = SEMANAS.map(function(x){ return Object.assign({}, x); }); } };`)(
    { getElementById: nodo }, () => new Promise((si) => pend.push(si)));
  a.abrir(0); a.abrir(1); pend[1]({}); await espera(); pend[0]({}); await espera();
  ok(nodo('tarjetaSem').innerHTML === 's2+', 'la tarjeta es la de la semana abierta', nodo('tarjetaSem').innerHTML);
  a.abrir(0); a.recargar(); pend[2]({}); await espera();
  ok(nodo('tarjetaSem').innerHTML === 's1+', 'y se completa aunque la lista se recargue entre medias', nodo('tarjetaSem').innerHTML);
}
{
  let red = false, veces = 0;
  const a = new Function('red', 'cuenta', `
    var sesion = { user: { id: 'yo' } }, CACHE_SEMANA = {}, anclaSemana = new Date('2027-03-15T00:00:00');
    function sbFetch(){ cuenta(); return red() ? Promise.resolve([]) : Promise.reject(new Error('red')); }
    ${['isoDe', 'rangoDeSemana', 'crudosDeSemana'].map(fn).join('\n')} return crudosDeSemana;`)(() => red, () => { veces++; });
  await a('2027-03-01'); red = true;
  ok(Array.isArray((await a('2027-03-01')).comidas), 'una semana abierta sin señal se vuelve a pedir');
  const v = veces; await a('2027-03-01'); ok(veces === v, 'y ya traída, no se pide más');
}
process.exit(mal ? 1 : 0);
