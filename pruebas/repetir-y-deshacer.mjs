// El Diario: repetir una comida, deshacer un «Quitar», lo que queda del día,
// y que cambiar de día no mezcle nada. Se EJECUTA. Cifras inventadas.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, n, p = '') => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || !p ? '' : '\n         ' + p)); if (!c) mal++; };
const saca = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error('no está ' + n); const l = APP.slice(i, APP.indexOf('\n', i)); return /\}\s*(\/\/.*)?$/.test(l) ? l + '\n' : APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const i0 = APP.indexOf("document.getElementById('mealList').addEventListener('click', function(e){\n    if(e.target.closest('#btnRepetir')");
const CLIC = APP.slice(i0, APP.indexOf('\n  });\n', i0) + 6);
const espera = () => new Promise((s) => setTimeout(s, 5));
const fila = (id, entry_date, meal, food_name, x = {}) => ({ id, entry_date, meal, food_name, unit: 'Gramos', quantity: 100, protein_g: 10, carbs_g: 20, fat_g: 5, alcohol_g: 0, ...x });

const monta = ({ filas = [], falla = {} } = {}) => {
  const r = { base: filas.map((f) => ({ ...f })), avisos: [] }, el = {}, manos = {};
  const nodo = (id) => el[id] || (el[id] = { style: {}, textContent: '', innerHTML: '', _c: new Set(),
    classList: { add: (c) => nodo(id)._c.add(c), remove: (c) => nodo(id)._c.delete(c) }, addEventListener: (_, f) => { manos[id] = f; } });
  const app = new Function('document', 'r', 'falla', `
    var MESES = ['ene','feb','mar'], HOY = new Date('2027-03-10T00:00:00'), DIA_APUNTE = null, DIA_LISTA = null, comidaActual = 'Desayuno';
    var sesion = { user: { id: 'u' } }, REGISTRO = {}, FILAS_DIARIO = [], DIAS_SUELTOS = {}, n = 0, confirmarCantidad;
    var COMIDAS = { Desayuno: [], Comida: [], Cena: [], Snack: [] };
    function escapar(t){ return String(t); } function ajustarApuntado(){} function pintarFilasComidas(){} function pintarSelectorDia(){}
    function toast(_, t){ r.avisos.push(t); } function traducirError(m){ return m; } function sinConexion(e){ return !!e && e.message === 'red'; } function esperaMejorMomento(){ return false; } function actualizarSemana(){} function volverA(){}
    function actualizarMetas(){} function pintarRacha(){} function desencolar(){ return false; } function quitarDeLaCola(){} function idNuevo(){ return 'n' + (++n); }
    var COLA = [], DIARIO_LLEGO = true, vezDelDia = 0;
    function lineaComida(){ return ''; } function abrirCantidad(){} function soltarDelPlan(){ return null; }
    function sbFetch(ruta, op){
      op = op || {}; var id = (/id=eq\\.(\\w+)$/.exec(ruta) || [])[1];
      return new Promise(function(si, no){ setTimeout(function(){
        if(falla[op.method || 'GET']) return no(new Error(falla.red ? 'red' : 'no'));
        if(op.method === 'POST'){ var f = JSON.parse(op.body); r.base.push(f); return si([f]); }
        if(op.method === 'DELETE'){ r.base = r.base.filter(function(f){ return f.id !== id; }); return si(null); }
        var d = /entry_date=eq\\.([\\d-]+)/.exec(ruta)[1]; si(r.base.filter(function(f){ return f.entry_date === d; }));
      }, 1); });
    }
    ${['isoDe', 'mil', 'un', 'calAlim', 'baseDeUnidad', 'prepararAlimento', 'aplicarCantidad', 'cantidadDeLaFila', 'fmtFecha', 'diaDeApunte', 'apuntandoEnHoy', 'pintarComida', 'fijarDia', 'borradosEnCola', 'sinRepetir', 'filasEnCola', 'cargarComidasDelDia', 'agregarAlimento', 'sumarAlRegistro', 'sbAgregarAlimento', 'quitarFila', 'sbQuitarAlimento', 'llenarDiario'].map(saca).join('\n')}
    ${APP.slice(APP.indexOf('// -- repetir ('), APP.indexOf('// -- fin repetir --'))}
    ${CLIC}
    return { COLA: COLA, llego: function(x){ DIARIO_LLEGO = x; }, COMIDAS: function(){ return COMIDAS; }, REG: function(){ return REGISTRO; }, llenarDiario, pintarComida, repetirComida, deshacerQuitar, textoDeLoQueQueda, cerrarDeshacer,
      comida: function(c){ comidaActual = c; cerrarDeshacer(); pintarComida(); },
      dia: function(d){ DIA_APUNTE = d ? new Date(d + 'T00:00:00') : null; return cargarComidasDelDia(diaDeApunte()); },
      agregar: function(a){ agregarAlimento(a, { calla: true }); } };`)({ getElementById: nodo }, r, falla);
  app.llenarDiario(r.base.slice());
  app.pintarComida();
  const toca = (que, v) => manos.mealList({ target: { closest: (s) => (s === que ? { dataset: { quitar: v } } : null) } });
  return { app, r, el, quitar: (n) => toca('[data-quitar]', n), falla };
};
const nombres = (l) => l.map((a) => a.n).join();

console.log('\nCambiar de día');
let m = monta({ filas: [fila('a', '2027-03-10', 'Snack', 'Manzana'), fila('b', '2027-03-09', 'Snack', 'Nueces')] });
await m.app.dia('2027-03-09');
ok(nombres(m.app.COMIDAS().Snack) === 'Nueces', 'el snack de hoy no sale en ayer', nombres(m.app.COMIDAS().Snack));
await m.app.dia(null);
ok(nombres(m.app.COMIDAS().Snack) === 'Manzana', 'ni repetido al volver');
m.app.llenarDiario(m.r.base); ok(m.app.COMIDAS().Snack.length === 1, 'ni al cargar dos veces');
{
  const p = [m.app.dia('2027-03-09'), m.app.dia(null), m.app.dia('2027-03-09')]; await Promise.all(p);
  ok(nombres(m.app.COMIDAS().Snack) === 'Nueces', 'ir, volver y volver a ir deprisa no lo repite', nombres(m.app.COMIDAS().Snack));
  // Sin señal: lo que ya se había traído, y lo que espera en la cola.
  m.falla.GET = m.falla.red = true; const antes = m.r.avisos.length;
  await m.app.dia(null);
  ok(nombres(m.app.COMIDAS().Snack) === 'Manzana' && m.r.avisos.length === antes, 'sin señal, volver a hoy no vacía la lista', nombres(m.app.COMIDAS().Snack));
  m.app.llego(false);
  m.app.COLA.push({ tipo: 'comida', dueno: 'u', op: { method: 'POST', body: JSON.stringify(fila('q', '2027-03-09', 'Snack', 'Cacahuates')) } });
  await m.app.dia('2027-03-09');
  ok(nombres(m.app.COMIDAS().Snack) === 'Cacahuates' && m.r.avisos.length === antes + 1, 'si nunca llegó el diario se ve lo de la cola, y se avisa', nombres(m.app.COMIDAS().Snack));
  m.falla.GET = false;
  await m.app.dia('2027-03-09');
  ok(nombres(m.app.COMIDAS().Snack) === 'Nueces,Cacahuates', 'con señal, lo del servidor y lo de la cola', nombres(m.app.COMIDAS().Snack));
  m.r.base.push(fila('q', '2027-03-09', 'Snack', 'Cacahuates'));
  m.app.COLA.push({ tipo: 'comida', dueno: 'u', ruta: '/rest/v1/diary_entries?id=eq.b', op: { method: 'DELETE' } });
  await m.app.dia('2027-03-09');
  ok(nombres(m.app.COMIDAS().Snack) === 'Cacahuates', 'lo que subió y sigue en la cola sale una vez, y lo borrado sin señal no reaparece', nombres(m.app.COMIDAS().Snack));
  m.app.COLA.push({ tipo: 'comida', dueno: 'u', clave: 'cant:q', op: { method: 'PATCH', body: JSON.stringify({ quantity: 250, protein_g: 25 }) } });
  await m.app.dia('2027-03-09');
  ok(m.app.COMIDAS().Snack.length === 1 && m.app.COMIDAS().Snack[0].cant === 250, 'una cantidad cambiada sin señal se ve ya cambiada', JSON.stringify(m.app.COMIDAS().Snack));
  m.app.COLA.pop();
  m.app.llenarDiario(m.r.base.concat([fila('q', '2027-03-09', 'Snack', 'Cacahuates')]));
  ok(Math.round(m.app.REG()['2027-03-09'].P) === Math.round(Number(fila('q', '', '', '').protein_g)), 'ni cuenta dos veces al abrir la app', JSON.stringify(m.app.REG()['2027-03-09']));
}

{
  // Se borra algo de hoy, se pasa a ayer y el borrado falla.
  const x = monta({ filas: [fila('a', '2027-03-10', 'Desayuno', 'Pan'), fila('b', '2027-03-09', 'Desayuno', 'Avena')], falla: { DELETE: true } });
  const hoyP = x.app.REG()['2027-03-10'].P, ayerP = x.app.REG()['2027-03-09'].P;
  x.quitar(0); await x.app.dia('2027-03-09'); await espera(); await espera();
  ok(nombres(x.app.COMIDAS().Desayuno) === 'Avena', 'un borrado que falla no mete lo de hoy en ayer', nombres(x.app.COMIDAS().Desayuno));
  ok(x.app.REG()['2027-03-10'].P === hoyP && x.app.REG()['2027-03-09'].P === ayerP, 'y los números vuelven a su día', JSON.stringify(x.app.REG()));
}

console.log('\nEl alcohol');
m = monta({ filas: [fila('c', '2027-03-10', 'Desayuno', 'Cerveza', { alcohol_g: 14 })] });
ok(m.app.COMIDAS().Desayuno[0].A === 14, 'sigue en la fila al volver a abrir');
m.quitar(0); await espera();
ok(!m.app.REG()['2027-03-10'], 'y al quitarla no se queda en el anillo');

console.log('\nRepetir');
const ayer = [fila('d', '2027-03-08', 'Desayuno', 'Viejo'), fila('e', '2027-03-09', 'Desayuno', 'Avena'), fila('f', '2027-03-09', 'Desayuno', 'Licor', { alcohol_g: 10, quantity: 50 })];
m = monta({ filas: ayer });
ok(/Lo de ayer · 400 cal/.test(m.el.mealList.innerHTML) && /Avena, Licor/.test(m.el.mealList.innerHTML), 'ofrece lo de ayer con sus calorías', m.el.mealList.innerHTML);
m.app.repetirComida(); await espera();
let l = m.app.COMIDAS().Desayuno;
ok(nombres(l) === 'Avena,Licor' && l[1].cant === 50 && l[1].A === 10, 'con sus cantidades y su alcohol');
ok(m.r.base.filter((x) => x.entry_date === '2027-03-10').length === 2, 'y se guarda en hoy');
m.app.repetirComida(); ok(m.app.COMIDAS().Desayuno.length === 2, 'un segundo toque no lo apunta dos veces');
m.app.comida('Cena'); ok(!/repetir/.test(m.el.mealList.innerHTML), 'sin historia de esa comida no ofrece nada');
m = monta({ filas: ayer });
await m.app.dia('2027-03-09'); m.quitar(0); m.quitar(0); await espera(); await m.app.dia(null);
ok(/Lo del 8 mar/.test(m.el.mealList.innerHTML), 'lo que ya se borró no se ofrece', m.el.mealList.innerHTML);
m = monta({ filas: ayer, falla: { GET: true } });
await m.app.dia('2027-03-09'); ok(!/repetir/.test(m.el.mealList.innerHTML), 'si no pudo leer el día, no lo da por vacío');

m = monta({ filas: [fila('z', '2027-03-10', 'Desayuno', 'Futuro')] });
await m.app.dia('2027-03-08'); ok(!/repetir/.test(m.el.mealList.innerHTML), 'mirando un día pasado no ofrece lo de después');

console.log('\nDeshacer');
const hoy = ['Uno', 'Dos', 'Tres'].map((n, i) => fila('h' + i, '2027-03-10', 'Desayuno', n));
m = monta({ filas: hoy }); m.quitar(1);
ok(m.el.deshacer._c.has('show') && /Quitaste Dos/.test(m.el.deshacerTxt.textContent), 'lo ofrece por su nombre');
await m.app.deshacerQuitar(); await espera();
ok(nombres(m.app.COMIDAS().Desayuno) === 'Uno,Dos,Tres', 'vuelve a su sitio');
ok(m.r.base.length === 3 && Math.round(m.app.REG()['2027-03-10'].P) === 30, 'una sola vez, en la base y en el anillo');
m = monta({ filas: hoy, falla: { DELETE: true } }); m.quitar(1); await m.app.deshacerQuitar(); await espera();
ok(nombres(m.app.COMIDAS().Desayuno) === 'Uno,Dos,Tres', 'si el borrado falló no sale dos veces', nombres(m.app.COMIDAS().Desayuno));
m = monta({ filas: hoy }); m.quitar(0); m.app.comida('Cena');
ok(!m.el.deshacer._c.has('show'), 'en otra comida ya no se ofrece'); await m.app.deshacerQuitar(); await espera();
ok(!m.app.COMIDAS().Cena.length, 'ni se cuela en ella');
m = monta({ filas: hoy }); m.quitar(0); { const p = m.app.deshacerQuitar(); m.app.comida('Cena'); await p; await espera(); }
ok(!m.app.COMIDAS().Cena.length, 'ni aunque se cambie de comida a media espera');
m = monta(); m.app.agregar({ n: 'Rápido', u: 'Gramos', cant: 100, P: 1, C: 1, G: 1 }); m.quitar(0); await espera(); await espera();
ok(!m.r.base.length, 'quitarlo antes de que termine de subir también lo borra');
m = monta({ falla: { POST: true }, filas: hoy }); m.app.agregar({ n: 'Falla', u: 'Gramos', cant: 100, P: 9, C: 0, G: 0 }); m.quitar(3); await espera(); await espera();
ok(Math.round(m.app.REG()['2027-03-10'].P) === 30, 'y si no llegó a subir, no se resta dos veces');

console.log('\nLo que queda');
const t = m.app.textoDeLoQueQueda, meta = { P: 100, C: 200, G: 50 };
ok(t(meta, { P: 40, C: 100, G: 20, A: 0 }, { P: 10, C: 0, G: 0, A: 0 }) === 'Después de esto te quedan 870 cal y 50 g de proteína.', 'resta lo de hoy y lo nuevo', t(meta, { P: 40, C: 100, G: 20, A: 0 }, { P: 10, C: 0, G: 0, A: 0 }));
ok(/quedan 870 cal/.test(t(meta, { P: 50, C: 100, G: 20 }, { P: 10, C: 0, G: 0 }, { P: 10, C: 0, G: 0 })), 'al corregir algo no lo cuenta dos veces');
ok(/te pasas 200 cal y te faltan 60 g/.test(t(meta, { P: 40, C: 300, G: 50 }, { P: 0, C: 10, G: 0 })), 'si se pasa, lo dice', t(meta, { P: 40, C: 300, G: 50 }, { P: 0, C: 10, G: 0 }));
ok(/Ya llegaste a tu proteína/.test(t(meta, { P: 100, C: 0, G: 0 }, { P: 5, C: 0, G: 0 })), 'y si ya llegó a la proteína, también');
ok(/quedan 1,?580/.test(t(meta, null, { P: 0, C: 0, G: 0, A: 10 })), 'el alcohol cuenta, y un día sin nada no rompe', t(meta, null, { P: 0, C: 0, G: 0, A: 10 }));
ok(t({ P: 0, C: 0, G: 0 }, null, { P: 1, C: 1, G: 1 }) === '', 'sin metas se calla');
process.exit(mal ? 1 : 0);
