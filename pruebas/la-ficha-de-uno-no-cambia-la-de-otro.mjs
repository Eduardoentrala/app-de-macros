// En el panel se abre la ficha de Ana, se toca algo y se pasa a la de Beto
// antes de que conteste la red. Lo de Ana no puede pintarse en la de Beto.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x = '') => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : '  ' + x)); };
const espera = () => new Promise((r) => setTimeout(r, 10));
const i = APP.indexOf('  function abrirFichaUsuario(');
const codigo = APP.slice(i, APP.indexOf('  function cargarPanelCoach(', i));

function montar() {
  const els = {}, m = { pend: [], abierta: false, avisos: [] };
  const botones = (campo, vals) => vals.map((v) => ({ dataset: { [campo]: v }, on: false,
    classList: { toggle(_, x) { this.d.on = !!x; } } })).map((b) => { b.classList.d = b; b.closest = () => b; return b; });
  const grupos = { '#usrRoles button': botones('rol', ['cliente', 'coach', 'org_admin']),
    '#usrNivelIA button': botones('nivel', ['apagada', 'normal', 'plus']), '#usrNunca button': botones('nunca', ['0', '1']) };
  const el = (id) => els[id] = els[id] || { innerHTML: '', textContent: '', oye: {},
    addEventListener(ev, f) { this.oye[ev] = f; }, querySelectorAll() { return grupos['#' + id + ' button'] || []; } };
  const pide = () => new Promise((si, no) => m.pend.push({ si, no }));
  m.api = new Function('m', 'document', 'pide', 'usrSheet', 'prompt', `
    var usrActual = null, NOMBRE_OBJ = {}, NOMBRE_ROL = {}, USUARIOS = m.usuarios = [
      { id: 'a', n: 'Ana', c: '', r: 'cliente', nivel: 'normal' }, { id: 'b', n: 'Beto', c: '', r: 'cliente', nivel: 'normal' }];
    function sbFetch(){ return pide(); } function sbRpc(){ return pide(); } function pintarAdmin(){}
    function haceCuanto(){ return ''; } function traducirError(x){ return x; } function toast(_, t){ m.avisos.push(t); }
    ${codigo}
    return { abrir: function(n){ abrirFichaUsuario(USUARIOS[n]); }, quien: function(){ return usrActual && usrActual.n; } };`)(
    m, { getElementById: el, querySelectorAll: (q) => grupos[q] || [] }, pide,
    { classList: { add() { m.abierta = true; }, remove() { m.abierta = false; } }, addEventListener() {} }, () => 'Ana');
  m.el = el;
  m.toca = (id, n) => el(id).oye.click.call(el(id), { target: grupos['#' + id + ' button'][n] });
  m.puesto = (id) => grupos['#' + id + ' button'].filter((b) => b.on).map((b) => Object.values(b.dataset)[0]).join();
  return m;
}

let m = montar(); m.api.abrir(0); const deAna = m.pend.splice(0); m.api.abrir(1);
deAna.forEach((p) => p.no(new Error('se cayó'))); await espera();
ok(/Cargando/.test(m.el('usrCuerpo').innerHTML), 'el error al cargar a Ana no sale en la ficha de Beto', m.el('usrCuerpo').innerHTML);

for (const [id, n, de] of [['usrNivelIA', 2, 'nivel'], ['usrRoles', 1, 'rol']]) {
  m = montar(); m.api.abrir(0); m.pend.length = 0; m.toca(id, n); const p = m.pend.pop();
  m.usuarios[1][de === 'rol' ? 'r' : 'nivel'] = de === 'rol' ? 'org_admin' : 'apagada';
  m.api.abrir(1); const antes = m.puesto(id);
  p.no(new Error('no')); await espera();
  ok(m.puesto(id) === antes && antes === (de === 'rol' ? 'org_admin' : 'apagada'), 'si falla el ' + de + ' de Ana, los botones de Beto no se mueven', antes + ' -> ' + m.puesto(id));
  m = montar(); m.api.abrir(0); m.pend.length = 0; const era = m.puesto(id); m.toca(id, n); m.pend.pop().no(new Error('no')); await espera();
  ok(m.puesto(id) === era, 'y en la suya sí vuelve a como estaba');
}

m = montar(); m.api.abrir(0); m.pend.length = 0;
m.el('usrBorrarBtn').oye.click.call(m.el('usrBorrarBtn')); const borrar = m.pend.pop();
m.api.abrir(1); borrar.si({}); await espera();
ok(m.abierta && m.api.quien() === 'Beto', 'al acabar de borrar a Ana no se cierra la de Beto');
ok(m.usuarios.map((u) => u.n).join() === 'Beto', 'y Ana ya no está en la lista');
process.exit(mal ? 1 : 0);
