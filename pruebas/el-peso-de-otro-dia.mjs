// PESO: apuntar un día olvidado, corregir la cintura, y que «Reiniciar» no deje
// restos. Se ejecuta el trozo entero de Peso contra una base de mentira.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
let bien = 0, mal = 0;
const ok = (c, q, extra = '') => {
  if (c) { bien++; console.log('  ok  ' + q); }
  else { mal++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
const saca = (n) => {
  const i = APP.indexOf('  function ' + n + '(');
  if (i < 0) throw new Error('no encuentro ' + n);
  return APP.slice(i, APP.indexOf('\n  }\n', i) + 4);
};
const trozo = (a, b) => { const i = APP.indexOf(a), j = APP.indexOf(b, i); if (i < 0 || j < 0) throw new Error(a); return APP.slice(i, j); };
const espera = () => new Promise((r) => setTimeout(r, 5));

const HOY = new Date(2027, 2, 20);
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

function monta({ pesos = {}, cinturas = [], cola = [], red = 'bien' } = {}) {
  const el = {}, avisos = [], pedidas = [];
  const dame = (id) => el[id] || (el[id] = {
    id, value: '', textContent: '', innerHTML: '', hidden: false, style: {}, dataset: {}, oye: {}, clases: new Set(),
    classList: { add(c) { el[id].clases.add(c); }, remove(c) { el[id].clases.delete(c); }, toggle(c, s) { s ? el[id].clases.add(c) : el[id].clases.delete(c); } },
    addEventListener(t, f) { this.oye[t] = f; }, focus() { this.foco = true; }, select() {}, querySelectorAll: () => [],
  });
  const sbFetch = (ruta, op) => {
    pedidas.push([ruta, (op && op.method) || 'GET', op && op.body && JSON.parse(op.body)]);
    return red === 'bien' ? Promise.resolve([]) : Promise.reject(new Error(red));
  };
  const f = new Function('document', 'HOY', 'isoDe', 'toast', 'sbFetch', 'inicial', `
    var MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
    var sesion = { user: { id: 'yo' } }, COLA = inicial.cola, perfil = 0;
    function haceDias(n){ var d = new Date(HOY); d.setDate(d.getDate() - n); return d; }
    function fmtFecha(d){ return d.getDate() + ' ' + MESES[d.getMonth()]; }
    function diaYMes(d){ return fmtFecha(d); }
    function sinConexion(e){ return e.message === 'sin red'; }
    function traducirError(m){ return m; } function apuntarFallo(){} function colaGuardar(){} function pintarPendientes(){}
    function encolar(x){ x.dueno = 'yo'; COLA = COLA.filter(function(y){ return y.clave !== x.clave; }); COLA.push(x); }
    ${trozo('  var PESOS = {};', '  function ponerPesoDeLaBascula(){')}
    function ponerPesoDeLaBascula(){ perfil++; }
    ${trozo("  var RANGO = '14';", '  // ---- Flechas para recorrer pesta')}
    ${['pesosEnCola', 'quitarDeLaCola', 'sbBorrarPeso', 'sbGuardarPeso', 'sbQuitarCintura'].map(saca).join('\n')}
    PESOS = inicial.pesos; CINTURAS = inicial.cinturas; pintarPeso(); pintarCintura(); elegirDiaPeso(null);
    return { PESOS: PESOS, cinturas: function(){ return CINTURAS; }, cola: function(){ return COLA; },
             volverAHoyElPeso: volverAHoyElPeso, promedioHasta: promedioHasta, svgDeSerie: svgDeSerie,
             tendenciaDePeso: tendenciaDePeso, ritmoDePeso: ritmoDePeso };`);
  const m = f({ getElementById: dame }, HOY, iso, (_, t) => avisos.push(t), sbFetch, { pesos, cinturas, cola });
  const toca = (id) => dame(id).oye.click.call(dame(id), { target: dame(id) });
  const dia = (k) => { dame('pesoDia').value = k; dame('pesoDia').oye.change.call(dame('pesoDia')); };
  const corregir = (fecha) => dame('cinturaFilas').oye.click({ target: { closest: () => ({ dataset: { corregirCintura: fecha } }) } });
  return { ...m, el: dame, avisos, pedidas, toca, dia, corregir, abierta: (id) => dame(id).clases.has('open') };
}
const AYER = '2027-03-19';

console.log('\nEl peso de otro día');
{
  const m = monta({ pesos: { '2027-03-18': 70, '2027-03-20': 70.4 } });
  ok(m.el('pesoInput').value === 70.4 && /^Hoy/.test(m.el('pesoFecha').textContent), 'se abre en hoy');
  m.dia(AYER);
  ok(m.el('pesoInput').value === '' && m.el('pesoDiaBtn').clases.has('otro-dia'), 'ayer sale vacío y marcado');
  ok(m.el('cinturaBloque').hidden, 'y la cintura no se pide en otro día');
  m.el('pesoInput').value = '70.2'; m.toca('saveWeightBtn'); await espera();
  const p = m.pedidas.find((x) => x[1] === 'POST');
  ok(p && p[2].log_date === AYER && p[2].weight_kg === 70.2, 'se guarda en ayer', JSON.stringify(p));
  ok(m.PESOS['2027-03-20'] === 70.4, 'sin tocar el de hoy');
  ok(/19 mar/.test(m.avisos[0]), 'y el aviso dice el día', m.avisos[0]);
  ok(m.el('pesoInput').value === 70.4 && !m.el('pesoDiaBtn').clases.has('otro-dia'), 'al guardar vuelve a hoy');
  m.dia('2027-03-18');
  ok(m.el('pesoInput').value === 70, 'uno ya apuntado se enseña para corregirlo');
  m.volverAHoyElPeso();
  ok(m.el('pesoInput').value === 70.4, 'al cambiar de pantalla vuelve a hoy');
  m.dia('2027-03-13');
  ok(/7 días/.test(m.avisos.at(-1)) && !m.el('pesoDiaBtn').clases.has('otro-dia'), 'hace siete ya no');
  m.dia('2027-03-21');
  ok(!m.el('pesoDiaBtn').clases.has('otro-dia'), 'ni mañana');
  m.dia('2027-03-14');
  ok(m.el('pesoDiaBtn').clases.has('otro-dia'), 'el séptimo sí');
}
{
  const m = monta({ pesos: { '2027-03-17': 70, '2027-03-20': 90 } });
  m.dia(AYER); m.el('pesoInput').value = '90'; m.toca('saveWeightBtn');
  ok(m.abierta('pesoRaroSheet') && /17 mar/.test(m.el('pesoRaroTexto').textContent),
     'se compara con lo que había antes de ese día', m.el('pesoRaroTexto').textContent);
  m.toca('pesoRaroOk');
  ok(m.PESOS[AYER] === 90, 'y el sí lo guarda en ese día');
  m.dia(AYER); m.el('pesoInput').value = '70'; m.toca('saveWeightBtn');
  ok(!m.abierta('pesoRaroSheet') && m.PESOS[AYER] === 70, 'corregir uno malo no se compara con el malo');
}
{
  const m = monta({ pesos: { '2027-03-17': 70 }, red: 'sin red' });
  m.dia(AYER); m.el('pesoInput').value = '70'; m.toca('saveWeightBtn'); await espera();
  ok(m.cola()[0].clave === 'peso:' + AYER, 'sin señal espera con su fecha');
}

console.log('\nLa cintura');
const conCintura = (x = {}) => monta({ pesos: { '2027-03-01': 70, '2027-03-16': 69 },
  cinturas: [{ fecha: '2027-03-01', cm: 90 }, { fecha: '2027-03-16', cm: 58 }], ...x });
{
  const m = conCintura();
  m.corregir('2027-03-16');
  ok(m.abierta('cinturaSheet') && m.el('cinturaSheetInput').value === 58, 'se abre con lo que hay');
  m.el('cinturaSheetInput').value = '20'; m.toca('cinturaSheetOk');
  ok(m.cinturas()[1].cm === 58 && m.abierta('cinturaSheet'), 'fuera de rango no entra');
  m.el('cinturaSheetInput').value = '89'; m.toca('cinturaSheetOk'); await espera();
  const p = m.pedidas.find((x) => x[1] === 'POST');
  ok(m.cinturas()[1].cm === 89 && p[2].cintura_cm === 89 && p[2].weight_kg === 69, 'se corrige y el peso se queda');
  m.corregir('2027-03-16'); m.el('cinturaSheetInput').value = '60'; m.toca('cinturaSheetOk');
  ok(m.abierta('pesoRaroSheet') && m.cinturas()[1].cm === 89, 'si no cuadra, pregunta antes');
  m.toca('pesoRaroNo');
  ok(m.abierta('cinturaSheet') && m.el('cinturaSheetInput').value === 60, '«Lo corrijo» vuelve a abrirla');
}
{
  const m = conCintura({ cola: [{ clave: 'peso:2027-03-16', tipo: 'peso', dueno: 'yo', op: { body: '{"log_date":"2027-03-16","weight_kg":69,"cintura_cm":58}' } }] });
  m.corregir('2027-03-16'); m.toca('cinturaSheetQuitar'); await espera();
  const p = m.pedidas.find((x) => x[1] === 'PATCH');
  ok(p && p[2].cintura_cm === null && /log_date=eq\.2027-03-16/.test(p[0]) && /user_id=eq\.yo/.test(p[0]), 'quitarla solo vacía la cintura de ese día');
  ok(m.cinturas().length === 1 && m.PESOS['2027-03-16'] === 69, 'el peso sigue');
  ok(m.cola()[0].op.body === '{"log_date":"2027-03-16","weight_kg":69}', 'y lo que esperaba señal sube sin ella');
  const n = conCintura({ red: 'sin red' });
  n.corregir('2027-03-16'); n.toca('cinturaSheetQuitar'); await espera();
  ok(n.cinturas().length === 2 && /[Ss]in señal/.test(n.avisos.at(-1)), 'sin señal vuelve y se dice');
}
{
  const m = monta({ pesos: { '2027-03-01': 70 }, cinturas: [{ fecha: '2027-03-01', cm: 90 }] });
  m.el('pesoInput').value = '70'; m.el('cinturaInput').value = '58'; m.toca('saveWeightBtn');
  ok(m.abierta('pesoRaroSheet') && /90 cm/.test(m.el('pesoRaroTexto').textContent) && m.PESOS['2027-03-20'] === undefined,
     'al apuntarla también se pregunta', m.el('pesoRaroTexto').textContent);
  m.toca('pesoRaroNo');
  ok(m.el('cinturaInput').foco && !m.el('pesoInput').foco, 'y «Lo corrijo» va al campo de la cintura');
  m.toca('saveWeightBtn'); m.toca('pesoRaroOk');
  ok(m.cinturas()[1].cm === 58, 'el sí la guarda');
  const k = monta({ pesos: { '2027-03-01': 70 }, cinturas: [{ fecha: '2027-03-01', cm: 90 }] });
  k.el('pesoInput').value = '70'; k.el('cinturaInput').value = '80'; k.toca('saveWeightBtn');
  ok(k.abierta('pesoRaroSheet'), 'diez centímetros en tres semanas también');
  const n = monta({ pesos: { '2027-03-01': 70 }, cinturas: [{ fecha: '2027-03-01', cm: 90 }] });
  n.el('pesoInput').value = '70'; n.el('cinturaInput').value = '87'; n.toca('saveWeightBtn');
  ok(!n.abierta('pesoRaroSheet') && n.cinturas()[1].cm === 87, 'una normal no pregunta');
}

console.log('\nReiniciar');
{
  const cola = () => [{ clave: 'peso:2027-03-20', tipo: 'peso', dueno: 'yo', op: { body: '{"log_date":"2027-03-20","weight_kg":70}' } }, { tipo: 'comida', fila: 'x', dueno: 'yo' }];
  const m = conCintura({ cola: cola() }); m.dia(AYER); m.toca('pesoReinicioOk');
  ok(m.cinturas().length === 0 && m.el('cinturaIr').hidden && !m.el('cinturaBloque').hidden, 'la cintura también se va y se vuelve a pedir');
  await espera();
  ok(m.cola().length === 1 && m.cola()[0].tipo === 'comida', 'lo que esperaba señal ya no reaparece, y la comida sigue');
  const n = conCintura({ cola: cola(), red: 'sin red' }); n.toca('pesoReinicioOk'); await espera();
  ok(n.cinturas().length === 2 && Object.keys(n.PESOS).length === 2 && n.cola().length === 2, 'si falla vuelve todo');
  ok(/[Ss]in señal/.test(n.avisos.at(-1)), 'y dice que falta señal');
  const h = HTML.slice(HTML.indexOf('id="pesoReinicioSheet"'));
  ok(/cintura/.test(h.slice(0, h.indexOf('pesoReinicioOk'))), 'el aviso lo dice antes');
}

console.log('\nLa gráfica');
{
  const pesos = {};
  for (let i = 0; i < 20; i++) pesos[iso(new Date(2027, 2, 1 + i))] = 80 - i * 0.1 + (i === 19 ? 2 : 0);
  const m = monta({ pesos });
  const media = (80 * 7 - (13 + 14 + 15 + 16 + 17 + 18 + 19) * 0.1 + 2) / 7;
  ok(Math.abs(m.promedioHasta(HOY) - media) < 1e-9, 'la línea es el promedio de siete días');
  const svg = m.el('pesoChart').innerHTML;
  ok((svg.match(/<circle/g) || []).length === 14 && /opacity/.test(svg) && !/leyenda/.test(svg) && !m.el('pesoLeyenda').hidden, 'con los pesajes en puntos suaves y su explicación');
  const altos = (s) => /points="([^"]*)"/.exec(s)[1].split(' ').map((p) => p.split(',')[1]);
  ok(new Set(altos(m.svgDeSerie([{ d: new Date(2027, 2, 1), v: 70, m: 71 }, { d: HOY, v: 72, m: 71 }], () => ''))).size === 1, 'la línea sigue al promedio, no a los puntos');
  ok(!/opacity/.test(m.svgDeSerie([{ d: HOY, v: 1 }, { d: HOY, v: 2 }], () => '')), 'las otras gráficas no cambian');
  ok(/unos 0\.\d kg por semana/.test(m.el('pesoResumen').textContent), 'y se dice el ritmo', m.el('pesoResumen').textContent);
  const r = (n, paso) => { const p = []; for (let i = 0; i < n; i++) p.push({ d: new Date(2027, 2, 1 + i), w: 80 + i * paso }); return m.ritmoDePeso(m.tendenciaDePeso(p), n); };
  ok(r(14, -0.1) === 'En promedio, bajas unos 0.7 kg por semana.', 'bajar', r(14, -0.1));
  ok(/subes/.test(r(14, 0.1)) && /se mantiene/.test(r(14, 0)), 'subir y mantenerse');
  ok(r(6, -0.5) === '' && m.ritmoDePeso({ dias: 12, semana: -1 }, 3) === '', 'con pocos días o pesajes, callado');
}
console.log('\n' + bien + ' bien, ' + mal + ' mal');
process.exit(mal ? 1 : 0);
