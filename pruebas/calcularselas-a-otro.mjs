// «Ya puse sus enfermedades, altura, peso y sexo, así como los días de gym,
// pero necesito que analice eso y me dé un aproximado de las calorías».
//
// La cuenta existía desde el primer día. Lo que no existía era poder
// correrla para OTRA persona: vivía dentro de `calcularMacros`, que lee los
// campos de la pantalla de registro y escribe en sus <span>. Así que para
// calcularle las calorías a alguien había que ser esa persona.
//
// Por eso las metas de sus padres eran números tecleados a mano teniendo en
// la base todo lo que hace falta para calcularlas.
//
// NO LA DECIDE LA IA, Y ES A PROPÓSITO. Es Mifflin-St Jeor por su factor de
// actividad, su objetivo y los topes de sus enfermedades. Una cuenta, no una
// opinión. Y la función del asistente lleva escrito que las calorías ya
// vienen calculadas y que no las recalcule: pedírselo sería estrenar la
// contradicción el mismo día.
//
// SE EJECUTA. Con los datos de su papá, que son los de la captura: 59 años,
// 174 cm, 78 kg, hombre, 4 días de gimnasio, diabetes 2 e hipertensión.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP  = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no encuentro ' + cab);
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('no cierra ' + cab);
}
const sinC = (s) => String(s || '').replace(/^[ \t]*\/\/.*$/gm, '');

// La fórmula entera, tal cual está en la app: nada de copiarla aquí.
const FORMULA =
  sinC(APP.slice(APP.indexOf('var NIVEL = ['), APP.indexOf('var NOMBRE_OBJ'))) +
  sinC(APP.slice(APP.indexOf('var REGLAS_SALUD = {'),
                 APP.indexOf('function ajustarPorSalud'))) +
  sinC(fn('function ajustarPorSalud(base, conds, opciones){')) + ';' +
  sinC(fn('function gastoEstimado(de){')) + ';' +
  sinC(fn('function macrosPara(base, objetivo, conds){')) + ';' +
  sinC(fn('function faltaParaProponer(m){')) + ';' +
  sinC(fn('function loQueLeSaldria(m, conds){')) + ';';

const motor = (medido) => new Function(
  'KCAL_POR_KG', 'document', 'reg', 'gastoMedidoDe',
  'var NOMBRE_OBJ = {bajar:"Bajar", mantener:"Mantener", subir:"Subir"};' +
  FORMULA +
  'return { sale: loQueLeSaldria, falta: faltaParaProponer, macros: macrosPara };'
)(7700, { getElementById: () => ({ value: 0 }) }, {}, () => medido || null);

// Su papá, como está en la base.
const PAPA = {
  cuerpo: { peso: 78, altura: 174, edad: 59, sexo: 'h' },
  dias_entreno: 4,
  objetivo: 'mantener',
  semanas: []
};
const SUYAS = ['diabetes_2', 'hipertension'];

// ------------------------------------------------------------------
console.log('\nLe calcula a otra persona con lo que tiene puesto');
{
  const r = motor().sale(PAPA, []);
  // 10·78 + 6,25·174 − 5·59 + 5 = 1.577,5 de basal. Por 1,55 de cuatro
  // días: 2.445. Es EXACTAMENTE lo que su pantalla ya enseñaba, puesto a
  // mano en su día.
  ok(r && r.cal === 2445,
     'a su papá le salen 2.445, que es lo que ya tenía a mano',
     'si este número no coincidiera con el que se tecleó, uno de los dos ' +
     'estaría mal.\n         Salió: ' + (r && r.cal));
  ok(r.P === 156, 'con la proteína a dos gramos por kilo', 'salió ' + r.P);
  ok(Math.abs(r.P * 4 + r.C * 4 + r.G * 9 - r.cal) <= 4,
     'y los tres gramos suman sus calorías',
     'salió ' + (r.P * 4 + r.C * 4 + r.G * 9) + ' contra ' + r.cal);
}

// ------------------------------------------------------------------
console.log('\nY su enfermedad entra en la cuenta, no después');
{
  const sano   = motor().sale(PAPA, []);
  const suyo   = motor().sale(PAPA, SUYAS);

  ok(suyo.cal === sano.cal,
     'la diabetes no le cambia las calorías',
     'es la corrección que ya hacía la app: lo que cambia es el reparto, ' +
     'no el total');
  const pct = suyo.C * 4 / suyo.cal;
  ok(pct <= 0.41,
     'pero los carbohidratos se le acotan al 40%',
     'salieron ' + Math.round(pct * 100) + '%, y sin acotar serían ' +
     Math.round(sano.C * 4 / sano.cal * 100) + '%');
  ok(suyo.G > sano.G,
     'y lo que se le quita de carbo se le da en grasa',
     'recortar a secas le quitaría calorías sin decir por qué: ' +
     sano.G + ' → ' + suyo.G);
}

// ------------------------------------------------------------------
console.log('\nY el objetivo manda, como en el alta');
{
  const bajar = motor().sale(Object.assign({}, PAPA, { objetivo: 'bajar' }), SUYAS);
  const mant  = motor().sale(PAPA, SUYAS);
  ok(bajar.cal < mant.cal, 'con «bajar» salen menos calorías');
  ok(bajar.cal >= 1578,
     'pero nunca por debajo de su basal',
     'por debajo del basal ya no se pierde grasa, se pierde músculo: ' +
     'salió ' + bajar.cal);

  // Y UNO DONDE EL SUELO MUERDE DE VERDAD. Con su papá no se nota —el −20%
  // se queda en 1.956, muy por encima de su basal— así que quitar el suelo
  // no cambiaría nada y la prueba no se enteraría.
  //
  // Una persona menuda y sedentaria sí lo cruza: 71 kg, 160 cm, 55 años,
  // mujer, cero días. Basal 1.274 y gasto 1.529; el −20% pide 1.223, que es
  // por debajo de lo que gasta tumbada.
  const menuda = { cuerpo: { peso: 71, altura: 160, edad: 55, sexo: 'm' },
                   dias_entreno: 0, objetivo: 'bajar', semanas: [] };
  const r = motor().sale(menuda, []);
  ok(r.cal === 1274,
     'y en una persona menuda el suelo del basal sí muerde',
     'el −20% pedía 1.223 y su basal es 1.274: salió ' + r.cal);
}

// ------------------------------------------------------------------
console.log('\nY si ya se le midió el gasto, manda lo medido');
{
  // La fórmula dice 2.445. Si sus semanas dicen 2.100, la fórmula sobra:
  // es la misma regla que `gastoParaDecidir` usa para uno mismo.
  const con = motor({ estado: 'ok', gasto: 2100 }).sale(PAPA, []);
  ok(con.cal === 2100 && con.medido === true,
     'con cuatro semanas medidas, se usa lo medido',
     'salió ' + con.cal);

  const flojo = motor({ estado: 'pocas', gasto: 2100 }).sale(PAPA, []);
  ok(flojo.cal === 2445 && flojo.medido === false,
     'y con una medición que no vale, la fórmula',
     'dos semanas sueltas no son una medición: salió ' + flojo.cal);
}

// ------------------------------------------------------------------
console.log('\nY lo que falta se dice, no se rellena');
{
  const falta = motor().falta;
  ok(falta(PAPA).length === 0, 'con todo puesto no falta nada');

  const sinSexo = JSON.parse(JSON.stringify(PAPA));
  sinSexo.cuerpo.sexo = null;
  ok(falta(sinSexo).indexOf('sexo') >= 0 && motor().sale(sinSexo, []) === null,
     'sin sexo no se calcula',
     'Mifflin cambia 166 calorías entre hombre y mujer: adivinarlo es ' +
     'inventar');

  const sinDias = Object.assign({}, PAPA, { dias_entreno: null });
  ok(falta(sinDias).indexOf('días de gimnasio') >= 0,
     'sin los días de gimnasio tampoco',
     'el factor va de 1,2 a 1,9: son cientos de calorías');

  const sinObj = Object.assign({}, PAPA, { objetivo: '' });
  ok(falta(sinObj).indexOf('objetivo') >= 0,
     'y sin objetivo, que decide el 20% de diferencia');

  const vacio = { cuerpo: {}, semanas: [] };
  ok(falta(vacio).length === 6,
     'y de una ficha vacía se dicen las seis cosas',
     'salieron: ' + JSON.stringify(falta(vacio)));
}

// ------------------------------------------------------------------
console.log('\nLo pone en la pantalla; pulsar sigue siendo suyo');

// El botón, EJECUTADO. Mirar su código no basta: «escribe el porqué» se
// cumple igual escribiendo una cadena vacía.
function pulsar(m, conds, lee) {
  const els = {};
  ['acP', 'acC', 'acG', 'acMotivo'].forEach((id) => { els[id] = { value: '?' }; });
  els.acGramos = { open: false };
  const dichos = [];

  const api = new Function(
    'KCAL_POR_KG', 'document', 'reg', 'gastoMedidoDe', 'METRICAS', 'CAL_DE',
    'CAL_CONDS', 'toast', 'mil', 'nombreCond', 'recortarTexto', 'dichos', 'lee',
    'var NOMBRE_OBJ = {bajar:"Bajar peso", mantener:"Mantener peso"};' +
    'var MODO_GRAMOS = false;' +
    'function pintarGramos(){ dichos.push("pintado"); }' +
    'function enPalabras(l){ return l.join(" y "); }' +
    FORMULA +
    sinC(fn('function porQueEsaCuenta(m, r, conds){')) + ';' +
    'function sbFetch(){ return lee(); }' + sinC(fn('function leerCondiciones(')) + ';' +
    sinC(fn('function proponerCalorias(){')) + ';' +
    'return { pulsa: proponerCalorias, modo: function(){ return MODO_GRAMOS; } };'
  )(
    7700, { getElementById: (id) => els[id] }, {}, () => null,
    m, { id: 1 }, conds,
    (donde, txt) => dichos.push(txt),
    (n) => String(n),
    (c) => ({ diabetes_2: 'Diabetes tipo 2', hipertension: 'Hipertensión' })[c] || c,
    (t, tope) => (t.length <= tope ? t : t.slice(0, tope - 1) + '…'),
    dichos, lee
  );
  api.pulsa();
  return { els, dichos, modo: api.modo() };
}

{
  const t = pulsar(PAPA, SUYAS);
  const r = motor().sale(PAPA, SUYAS);

  ok(Number(t.els.acP.value) === r.P && Number(t.els.acC.value) === r.C &&
     Number(t.els.acG.value) === r.G,
     'deja los tres gramos puestos',
     'salió ' + JSON.stringify([t.els.acP.value, t.els.acC.value, t.els.acG.value]) +
     ' y la cuenta da ' + JSON.stringify([r.P, r.C, r.G]));
  ok(t.modo === true,
     'y manda POR GRAMOS, no por calorías',
     'la cuenta ya trae el tope de su diabetes dentro; guardar por calorías ' +
     'haría que\n         la base lo repartiera otra vez y lo borrara');
  ok(t.els.acGramos.open === true,
     'y los abre, que es lo que se acaba de calcular',
     'plegados parecería que el botón no hizo nada');
  ok(/59 años/.test(t.els.acMotivo.value) && t.els.acMotivo.value.length > 40,
     'y escribe el porqué de verdad, no una casilla vacía',
     'salió: ' + JSON.stringify(t.els.acMotivo.value));
  ok(t.dichos.indexOf('pintado') >= 0,
     'y repinta, que si no el botón de guardar sigue apagado');

  const p = sinC(fn('function proponerCalorias(){'));
  ok(!/sbRpc|sbFetch|ajustar_/.test(p),
     'y no guarda nada: el botón grande sigue siendo de quien decide',
     'proponer y aplicar no pueden ser el mismo toque');
}

{
  // Y con un hueco, no calcula: lo dice.
  const sinSexo = JSON.parse(JSON.stringify(PAPA));
  sinSexo.cuerpo.sexo = null;
  const t = pulsar(sinSexo, []);
  ok(t.els.acP.value === '?' && t.els.acMotivo.value === '?',
     'sin un dato no toca nada de la pantalla',
     'calcular con ceros daría un basal ridículo y con cara de número bueno');
  ok(t.dichos.some((d) => /sexo/.test(String(d))),
     'y dice QUÉ falta, no «no se puede»',
     'salió: ' + JSON.stringify(t.dichos));
  ok(t.dichos.some((d) => /Perfil/.test(String(d))),
     'y dónde se pone', JSON.stringify(t.dichos));
}

// ------------------------------------------------------------------
console.log('\nSin saber sus enfermedades no calcula');
{
  const mal = pulsar(PAPA, null, () => Promise.reject(new Error('red')));
  await new Promise((r) => setTimeout(r, 10));
  ok(mal.els.acP.value === '?' && mal.dichos.some((d) => /No pude leer sus condiciones/.test(String(d))),
     'si no se pudieron leer, no pone gramos y lo dice', JSON.stringify([mal.els.acP.value, mal.dichos]));
  const nada = pulsar(PAPA, null, () => Promise.resolve([]));
  await new Promise((r) => setTimeout(r, 10));
  ok(nada.els.acP.value === '?', 'una respuesta vacía tampoco es «no tiene ninguna»');
  const bien = pulsar(PAPA, null, () => Promise.resolve([{ condiciones: SUYAS }]));
  await new Promise((r) => setTimeout(r, 10));
  const r = motor().sale(PAPA, SUYAS);
  ok(Number(bien.els.acC.value) === r.C && Number(bien.els.acP.value) === r.P,
     'y si llegan, calcula con sus topes', JSON.stringify([bien.els.acP.value, bien.els.acC.value]));
}

// ------------------------------------------------------------------
console.log('\nY el porqué se lee');
{
  const texto = new Function(
    'mil', 'NOMBRE_OBJ', 'nombreCond', 'recortarTexto',
    sinC(fn('function porQueEsaCuenta(m, r, conds){')) + '; return porQueEsaCuenta;'
  )(
    (n) => String(n),
    { mantener: 'Mantener peso' },
    (c) => ({ diabetes_2: 'Diabetes tipo 2', hipertension: 'Hipertensión' })[c] || c,
    (t, tope) => (t.length <= tope ? t : t.slice(0, tope - 1) + '…')
  );
  const r = motor().sale(PAPA, SUYAS);
  const t = texto(PAPA, r, SUYAS);

  ok(/59/.test(t) && /174/.test(t) && /78/.test(t) && /4 días/.test(t),
     'dice con qué datos se calculó',
     'ella lo ve en su historial: «cálculo automático» no le dice nada. ' +
     'Salió: ' + t);
  ok(/Diabetes tipo 2/.test(t) && /Hipertensi/.test(t),
     'y que sus enfermedades entraron en la cuenta', t);
  ok(t.length <= 200,
     'y cabe en la casilla, que acepta 200',
     'son ' + t.length);

  const sinNada = texto(PAPA, motor().sale(PAPA, []), []);
  ok(!/topes/.test(sinNada),
     'sin enfermedades no se habla de topes', sinNada);
}

// ------------------------------------------------------------------
console.log('\nY la pantalla tiene el botón');
{
  ok(/id="acCuenta"/.test(HTML), 'está puesto');
  ok(/maxlength="200"/.test(HTML),
     'y la casilla del porqué sigue aceptando 200',
     'si cambia, `porQueEsaCuenta` tiene que cambiar con ella');
  const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'pantallas.css'), 'utf8');
  ok(/\.cal-cuenta\{/.test(CSS), 'con su estilo');
  ok(/btn-ghost-text/.test(HTML.slice(HTML.indexOf('id="acCuenta"') - 120,
                                      HTML.indexOf('id="acCuenta"') + 20)),
     'y es un botón de texto, no uno grande',
     'lo grande es guardar; esto solo propone');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal\n');
process.exit(fallan ? 1 : 0);
