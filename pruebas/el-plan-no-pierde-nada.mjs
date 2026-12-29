// El Plan: no perder un plan sin guardar, pedir solo los días que faltaron,
// que la marca de «Apuntado hoy» se suelte, leer cada comida una sola vez y
// cambiarla por la de otro día. Se EJECUTA. Datos inventados.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, n, p = '') => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || p === '' ? '' : '\n         ' + (typeof p === 'string' ? p : JSON.stringify(p)))); if (!c) mal++; };
const saca = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error('no está ' + n); const l = APP.slice(i, APP.indexOf('\n', i)); return /\}\s*(\/\/.*)?$/.test(l) ? l + '\n' : APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const entre = (a, b) => { const i = APP.indexOf(a), j = APP.indexOf(b, i); if (i < 0 || j < 0) throw new Error('no está ' + a); return APP.slice(i, j); };
const espera = (ms = 10) => new Promise((s) => setTimeout(s, ms));
const DIAS = "var DIAS_SEMANA = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];";
const papel = () => { const el = {}; const nodo = (id) => el[id] || (el[id] = { value: '', textContent: '', innerHTML: '', style: {}, dataset: {}, _c: new Set(), manos: {},
  classList: { add: (c) => nodo(id)._c.add(c), remove: (c) => nodo(id)._c.delete(c) }, addEventListener: (_, f) => { nodo(id).manos = f; } }); return { el, nodo }; };

// ---------------------------------------------------------------- hoy
const COMIDAS_PLAN = [
  { dia: 'Lunes', momento: 'Cena', texto: 'Pescado con arroz' }, { dia: 'Lunes', momento: 'Snack', texto: 'Manzana' },
  { dia: 'Martes', momento: 'Cena', texto: 'Tacos de pollo' }, { dia: 'Jueves', momento: 'Cena', texto: 'Tacos de pollo' },
  { dia: 'Viernes', momento: 'Cena', texto: 'Sopa' }, { dia: 'Martes', momento: 'Snack', texto: 'Manzana' }];
const hoy = (disco = {}, fecha = '2027-03-08', plan = COMIDAS_PLAN) => {
  const { nodo } = papel(), r = { ia: 0, textos: [], base: [], avisos: [], disco };
  const app = new Function('document', 'r', 'localStorage', `${DIAS}
    var HOY = new Date('${fecha}T00:00:00'), sesion = { user: { id: 'u' } }, MI_PLAN = { diaVisto: 'Lunes', comidas: ${JSON.stringify(plan)} };
    var COMIDAS = { Desayuno: [], Comida: [], Cena: [], Snack: [] }, iaQuedanNum, MI_NIVEL_IA, n = Object.keys(r.disco).length * 100;
    var DIA_APUNTE = null, DIA_LISTA = null; function diaDeApunte(){ return DIA_APUNTE || HOY; }
    function escapar(t){ return String(t); } function toast(_, t){ r.avisos.push(t); } function traducirError(m){ return m; }
    function pintarMiPlan(){} function pintarComida(){} function pintarFilasComidas(){} function pintarQuedanIA(){} function sumarAlRegistro(){} function macrosDeHoy(){} function zonaDelTelefono(){} function diaDeHoy(){ return 'Lunes'; }
    function iaLlamar(c){ r.ia++; r.textos.push(c.mensajes[0].texto); return Promise.resolve({ alimentos: [{ nombre: 'A', cantidad: 50, proteina: 10, carbos: 1, grasas: 2, alcohol: 3 }, { nombre: 'B', cantidad: 1, unidad: 'Pieza', proteina: 5 }] }); }
    function sbAgregarAlimento(a, m){ var f = { id: 'f' + (++n) }; r.base.push([m, a.n, a.cant, a.P, a.A]); return Promise.resolve(f); }
    ${['isoDe', 'huellaTexto', 'baseDeUnidad', 'prepararAlimento', 'alimentosDeRespuesta'].map(saca).join('\n')}
    ${entre("  var PLANAP_KEY =", '  // El servidor corre en UTC.')}
    return { COMIDAS, MI_PLAN, apuntar: function(m){ apuntarComidaDelPlan(m, null); }, ya: yaApuntado, soltarDelPlan, anotarDelPlan, conCambio, botonDeCambiar, abrirCambiar, elegirCambio, comidaOriginal, opcionesDeCambio };`)(
    { getElementById: nodo }, r, { getItem: (k) => disco[k] ?? null, setItem: (k, v) => { disco[k] = v; }, removeItem: (k) => { delete disco[k]; } });
  return { app, r, nodo };
};

console.log('\n«Apuntado hoy» sabe qué puso');
let m = hoy(); m.app.apuntar('Cena'); await espera();
let ids = m.app.COMIDAS.Cena.map((a) => a.id);
ok(m.app.ya('Cena') && ids.length === 2, 'se apunta y se marca');
ok(m.app.soltarDelPlan('otro') === null && m.app.ya('Cena'), 'quitar algo que no era del plan no la suelta');
m.app.soltarDelPlan(ids[0]); ok(m.app.ya('Cena'), 'quitar uno de dos, tampoco');
ok(m.app.soltarDelPlan(ids[1]) === 'Cena' && !m.app.ya('Cena'), 'al quitar el último se puede volver a apuntar');
m.app.anotarDelPlan('Cena', 'z', ''); ok(m.app.ya('Cena'), 'y al deshacer vuelve la marca');

console.log('\nLa IA lee cada comida una vez');
m = hoy(); m.app.apuntar('Cena'); await espera();
let otro = hoy(m.r.disco, '2027-03-15'); otro.app.apuntar('Cena'); await espera();
ok(m.r.ia === 1 && otro.r.ia === 0, 'la semana siguiente ya no pregunta');
ok(JSON.stringify(otro.r.base) === JSON.stringify(m.r.base) && otro.r.base[0][4] === 3, 'y apunta lo mismo, alcohol incluido', otro.r.base);
let cambiado = hoy(m.r.disco, '2027-03-16', [{ dia: 'Lunes', momento: 'Cena', texto: 'Pescado con arroz.' }]); cambiado.app.apuntar('Cena'); await espera();
ok(cambiado.r.ia === 1, 'si el texto cambió, vuelve a preguntar');
otro = hoy(m.r.disco, '2027-03-22'); otro.app.apuntar('Cena'); await espera();
otro.app.COMIDAS.Cena.forEach((a) => otro.app.soltarDelPlan(a.id)); otro.app.apuntar('Cena'); await espera();
ok(otro.r.ia === 1, 'y si lo quitó entero, la vuelve a leer: pudo estar mal leída', otro.r.ia);

console.log('\nCambiar la comida de hoy');
m = hoy(); const cena = m.app.comidaOriginal('Cena', 'Lunes');
ok(m.app.opcionesDeCambio(cena).map((o) => o.de + ':' + o.texto).join('|') === 'Del martes:Tacos de pollo|Del viernes:Sopa', 'ofrece las otras cenas, sin repetir', m.app.opcionesDeCambio(cena));
ok(/Cambiar/.test(m.app.botonDeCambiar(cena)) && !m.app.botonDeCambiar(m.app.comidaOriginal('Snack', 'Lunes')), 'el botón solo sale si hay otra distinta');
m.app.abrirCambiar('Cena'); m.app.elegirCambio(1);
ok(m.app.conCambio(cena).texto === 'Sopa' && m.app.conCambio(cena).dia === 'Lunes' && cena.texto === 'Pescado con arroz', 'cambia lo de hoy sin tocar el plan');
ok(m.app.opcionesDeCambio(cena)[0].de === 'La que tocaba', 'y se puede volver a la que tocaba');
ok(hoy(m.r.disco, '2027-03-15').app.conCambio(cena).texto === 'Pescado con arroz', 'otro día ya no vale');
ok(hoy(m.r.disco, '2027-03-08', COMIDAS_PLAN.filter((c) => c.texto !== 'Sopa')).app.conCambio(cena).texto === 'Pescado con arroz', 'ni si esa comida ya no está en el plan');
m.app.apuntar('Cena'); await espera();
ok(/Sopa/.test(m.r.textos[0]), 'y se apunta la elegida', m.r.textos);
ok(!m.app.botonDeCambiar(cena), 'ya apuntada no se cambia');
m = hoy(); m.app.abrirCambiar('Cena'); m.app.elegirCambio(1); m.app.abrirCambiar('Cena'); m.app.elegirCambio(0);
ok(m.app.conCambio(cena) === cena, 'volver a la original la deja como estaba');

// ---------------------------------------------------------------- editor
const editor = ({ contesta, quedan = ['Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] } = {}) => {
  const { nodo } = papel(), r = { viajes: [], preguntas: [], responde: true, avisos: [] };
  nodo('peGenerarSemana').textContent = 'Armar';
  const app = new Function('document', 'r', 'contesta', `${DIAS} var MOMENTOS = [{k:'Desayuno'},{k:'Comida'},{k:'Cena'},{k:'Snack'}];
    var stack = ['plan', 'planedit'], sesion = { user: { id: 'u' } }, planEditando = { userId: 'u', nombre: 'Yo' }, planComidas = [], planKcal = {}, planDia = 'Miércoles', planCalArmada;
    function show(){} function animarVista(){} function volcarDiaActual(){} function pintarEditorComidas(){} function toast(_, t){ r.avisos.push(t); } function traducirError(m){ return m; } function apuntarFallo(){}
    function preguntar(t){ r.preguntas.push(t); return Promise.resolve(r.responde); } function textoDeBoton(b, t){ b.textContent = t; } function huecosDeLaSemana(){ return []; }
    function diasQueQuedan(){ return ${JSON.stringify(quedan)}; } function calDe(m){ return m.P*4 + m.C*4 + m.G*9; } function metaCompensada(P, C, G){ return { meta: { P: P, C: C, G: G } }; }
    function sbFetch(){ return Promise.resolve([{ goal_protein_g: 100, goal_carbs_g: 200, goal_fat_g: 50 }]); }
    function iaLlamar(c){ r.viajes.push(c); return contesta(c, r.viajes.length); }
    ${entre('  var ETIQUETAS = {', '};')}};
    ${['back', 'ordenMomento', 'leerEditorPlan', 'clavePlan', 'juntarPorMomento', 'diaCanonico', 'huellaTexto', 'comidaConCuenta', 'notaSuelta', 'volcarPlan', 'firmaPlan', 'planSinGuardar', 'diasPorArmar', 'pintarBotonArmar', 'generarPlan'].map(saca).join('\n')}
    ${entre('  var preguntandoSalir = false;', '  // Vuelve a una pantalla que ya está en la pila')}
    return { generar: function(){ return generarPlan(true); }, regresar, planSinGuardar, stack, cargar: function(l){ planComidas = l; planEditando.base = firmaPlan(); },
      comidas: function(){ return planComidas; }, poner: function(c){ planComidas.push(c); }, ficha: function(){ return planEditando; } };`)({ getElementById: nodo }, r, contesta);
  return { app, r, nodo };
};
const bien = (c) => Promise.resolve({ comidas: c.dias.map((d) => ({ dia: d, momento: 'Cena', texto: 'cena de ' + d, kcal: 500 })) });

console.log('\nSi se corta, pide solo lo que faltó');
let falla = true;
m = editor({ contesta: (c, n) => (falla && n === 2 ? Promise.reject(new Error('x')) : bien(c)) });
await m.app.generar();
ok(m.nodo('peGenerarSemana').textContent === 'Armar los 3 días que faltan', 'el botón dice cuántos faltan', m.nodo('peGenerarSemana').textContent);
ok(m.app.ficha().armando === false, 'y el editor sabe que ya no está armando');
falla = false; m.app.comidas()[0].texto = 'la corregí a mano'; m.r.viajes.length = 0;
await m.app.generar();
ok(m.r.viajes.map((v) => v.dias.join()).join('|') === 'Viernes,Sábado|Domingo', 'no vuelve a pagar los que ya estaban', m.r.viajes.map((v) => v.dias));
ok(m.r.viajes[0].ya.length === 2, 'y le dice a la IA cuáles ya puso');
ok(m.app.comidas().length === 5 && m.app.comidas()[0].texto === 'la corregí a mano', 'lo corregido a mano sigue', m.app.comidas());
ok(/Armar los 5 días que quedan/.test(m.nodo('peGenerarSemana').textContent), 'y al acabar vuelve a ofrecer los que quedan', m.nodo('peGenerarSemana').textContent);
m.r.viajes.length = 0; await m.app.generar(); ok(m.r.viajes.length === 3, 'armar otra vez a propósito arma todo');
falla = true; let veces = 0;
m = editor({ contesta: (c) => (++veces === 2 || veces === 3 ? Promise.reject(new Error('x')) : bien(c)) });
await m.app.generar(); await m.app.generar(); m.r.viajes.length = 0; await m.app.generar();
ok(m.r.viajes[0].dias.join() === 'Viernes,Sábado', 'fallar dos veces seguidas no olvida lo que falta', m.r.viajes[0].dias);

console.log('\nNo se pierde un plan sin guardar');
m = editor({ contesta: bien }); m.app.cargar([{ dia: 'Lunes', momento: 'Cena', texto: 'x' }]);
m.app.regresar(); ok(!m.r.preguntas.length && m.app.stack.length === 1, 'sin cambios se sale sin preguntar');
m = editor({ contesta: bien }); m.app.cargar([]); await m.app.generar(); m.r.responde = false;
m.app.regresar(); m.app.regresar(); await espera();
ok(m.r.preguntas.length === 1 && m.app.stack.length === 2, 'recién armado pregunta, una vez, y cancelar se queda', m.r.preguntas);
m.r.responde = true; m.app.regresar(); await espera(); ok(m.app.stack.length === 1, 'y si dice que sí, sale');
m = editor({ contesta: bien }); m.app.cargar([]); m.nodo('peNota').value = 'algo'; ok(m.app.planSinGuardar(), 'la nota también cuenta');
m = editor({ contesta: bien }); ok(!m.app.planSinGuardar(), 'vacío y sin cargar no molesta'); m.app.poner({ dia: 'Lunes', momento: 'Cena', texto: 'x' }); ok(m.app.planSinGuardar(), 'escrito antes de cargar sí');
m = editor({ contesta: (c) => espera(20).then(() => bien(c)) }); m.app.cargar([]); const p = m.app.generar(); await espera(5);
ok(m.app.planSinGuardar(), 'mientras arma, también avisa'); m.app.regresar(); await p; ok(m.r.viajes.length === 1 && !/lista/.test(m.r.avisos.join()), 'y si se sale, no paga los viajes que faltaban', m.r.viajes.length);
process.exit(mal ? 1 : 0);
