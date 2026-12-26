// La app rellenaba los huecos con valores por defecto, y no se notaba.
//
// `var reg = {sexo:'h', objetivo:'mantener', dias:3};` — esos valores
// arrancan la variable y nada los marca como «sin poner». Quien nunca
// dijo su sexo es un hombre para la fórmula. Quien nunca dijo cuántos
// días entrena, planea tres.
//
// Medido en dos cuentas de verdad, las dos creadas desde la hoja del
// entrenador y no por el registro, que es por donde se rellena todo
// esto:
//
//   sin sexo, sin edad, sin altura, 71 kg  → la fórmula da 1.108 cal
//                                            (su meta real: 1.900)
//   sin sexo, sin días, 59 años, 174, 78   → da 2.445
//                                            (su meta real: 2.236)
//
// A la primera la calcula como un hombre de 0 años y 0 cm. El suelo de
// 1.200 recoge el disparate y lo deja en una cifra con pinta de normal,
// setecientas por debajo de la suya. Y eso no se quedaba en pantalla:
// «Objetivo» y «Salud» GUARDAN lo que calculan.
//
// Aquí no se arregla la fórmula —con esos datos no hay fórmula que
// valga—. Se arregla que la app finja saber.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) return null;
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  return null;
}
const sinC = (s) => String(s || '').replace(/^[ \t]*\/\/.*$/gm, '');

// ------------------------------------------------------------------
// Los ayudantes, ejecutados contra perfiles de verdad.
// ------------------------------------------------------------------
const hacer = (perfil) => new Function('MI_PERFIL',
  sinC(fn('function datosQueFaltan(){')) + '\n' +
  sinC(fn('function faltanParaCalcular(){')) + '\n' +
  sinC(fn('function enPalabras(lista){')) + '\n' +
  'return { faltan: datosQueFaltan, calcular: faltanParaCalcular, palabras: enPalabras };'
)(perfil);

const MAMA  = { full_name: 'Leticia Quiroz Anaya', sexo: null, height_cm: null,
                nacimiento: null, age: null, dias_entreno: null };
const PAPA  = { full_name: 'Eduardo', sexo: null, height_cm: 174,
                nacimiento: null, age: 59, dias_entreno: null };
const ENTERO= { full_name: 'Eduardo', sexo: 'h', height_cm: 170,
                nacimiento: '1997-11-05', age: 29, dias_entreno: 4 };

console.log('\nSe sabe qué falta, mirando el perfil y no `reg`');
{
  ok(hacer(ENTERO).faltan().length === 0,
     'a quien lo tiene todo no le falta nada',
     JSON.stringify(hacer(ENTERO).faltan()));

  const m = hacer(MAMA).faltan();
  ok(m.indexOf('sexo') >= 0, 'sin sexo se nota',
     '`reg.sexo` vale «h» de salida: en la fórmula una mujer sin sexo puesto ' +
     'suma\n         +5 en vez de −161, que son 166 cal de diferencia');
  ok(m.indexOf('altura') >= 0 && m.indexOf('fecha de nacimiento') >= 0,
     'y sin altura ni edad, también', JSON.stringify(m));
  ok(m.indexOf('días de gimnasio') >= 0,
     'y sin días de gimnasio',
     '`reg.dias` vale 3 de salida, y 3 es el factor «actividad moderada»: ' +
     '×1,55 sobre\n         el metabolismo basal de quien a lo mejor no pisa ' +
     'un gimnasio');
  ok(m.indexOf('nombre') < 0, 'pero el nombre lo tiene y no sale');

  const p = hacer(PAPA).faltan();
  ok(p.indexOf('altura') < 0 && p.indexOf('fecha de nacimiento') < 0,
     'y de quien tiene edad y altura no se piden',
     JSON.stringify(p));
  ok(p.length === 2, 'solo lo que de verdad le falta', JSON.stringify(p));

  // La edad vale por cualquiera de las dos vías: hay cuentas viejas con
  // `age` a pelo y sin fecha de nacimiento.
  ok(hacer({ ...PAPA, age: 59, nacimiento: null }).faltan()
       .indexOf('fecha de nacimiento') < 0,
     'y una cuenta vieja con la edad a secas vale igual',
     'pedirle la fecha a quien ya dio su edad es pedir dos veces el mismo dato');
}

console.log('\nY el nombre no entra en lo que la fórmula necesita');
{
  const sinNombre = hacer({ ...ENTERO, full_name: null });
  ok(sinNombre.faltan().indexOf('nombre') >= 0, 'falta, y se dice');
  ok(sinNombre.calcular().length === 0,
     'pero no impide calcular',
     'hace falta para hablarle, no para la fórmula: bloquear por el nombre ' +
     'sería\n         negarle sus calorías a quien solo no quiso decir cómo se llama');
}

console.log('\nY se dice de corrido, no como una lista de la compra');
{
  const p = hacer(ENTERO).palabras;
  ok(p(['sexo']) === 'sexo', 'uno, tal cual');
  ok(p(['sexo', 'altura']) === 'sexo y altura', 'dos, con «y»', p(['sexo','altura']));
  ok(p(['sexo', 'altura', 'días de gimnasio']) === 'sexo, altura y días de gimnasio',
     'tres, con comas y una «y»', p(['sexo','altura','días de gimnasio']));
}

// ------------------------------------------------------------------
// Las dos pantallas que GUARDAN, ejecutadas de verdad.
//
// Comprobar que la guardia APARECE no basta: dejarla llamando y cambiar
// su condición por `false` pasaba entera. Y eso es exactamente el fallo
// de vuelta, con la prueba en verde.
// ------------------------------------------------------------------
function cuerpoDe(ancla) {
  const i = APP.indexOf(ancla);
  const ini = APP.indexOf('{', APP.indexOf('function()', i));
  let n = 0;
  for (let j = ini; j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(ini + 1, j); }
  }
}

function pantalla(cual, perfil, metas) {
  const guardado = [], avisos = [];
  const campos = {
    goalP: { value: String(metas.P) }, goalC: { value: String(metas.C) },
    goalG: { value: String(metas.G) },
    profObjetivo: { innerHTML: '' }, regNotaSalud: { value: '' },
    saludNota: { value: '' },
  };
  const reg = { sexo: 'h', objetivo: 'mantener', dias: 3 };
  // El que REGISTRA EL CLIC, no la primera mención del botón: «saludGuardar»
  // sale dos veces, y la otra es un `var btn = ...` sesenta líneas antes.
  const cuerpo = cuerpoDe(cual === 'objetivo'
    ? "getElementById('objGuardar').addEventListener('click'"
    : "getElementById('saludGuardar').addEventListener('click'");

  new Function(
    'MI_PERFIL', 'reg', 'objElegido', 'document', 'toast', 'cerrarObjetivo',
    'cerrarSalud', 'calcularMacros', 'apuntarCambioDeMeta', 'calDe',
    'leerMetas', 'metasVigentes', 'goalP', 'goalC', 'goalG', 'NOMBRE_OBJ',
    'actualizarSemana', 'actualizarMetas', 'mil', 'sbActualizarPerfil',
    'traducirError', 'marcarEn', 'elegidasEn', 'cajaCond', 'cajaSalud',
    'condicionesElegidas', 'CONSENTIMIENTO_SALUD', 'pintarSaludPerfil',
    'guardarPerfilY', 'comoSiTuviera', 'traerMetasHist', 'pintarMetasPendientes',
    'cambiaElCalculo',
    sinC(fn('function datosQueFaltan(){')) + '\n' +
    sinC(fn('function faltanParaCalcular(){')) + '\n' +
    sinC(fn('function enPalabras(lista){')) + '\n' +
    sinC(cuerpo)
  )(
    perfil, reg, 'bajar',
    { getElementById: (id) => campos[id] || { value: '', innerHTML: '' } },
    (_, t) => avisos.push(t), () => {}, () => {},
    // Lo que daría la fórmula si nadie la parase: para la mamá, 1.200.
    () => ({ cal: 1200, P: 90, C: 120, G: 33 }),
    () => {}, (g) => (g.P * 4 + g.C * 4 + g.G * 9),
    () => metas, metas, campos.goalP, campos.goalC, campos.goalG,
    { bajar: 'Bajar de peso', mantener: 'Mantener' },
    () => {}, () => {}, (n) => String(n),
    (c) => { guardado.push(c); return Promise.resolve(); },
    (e) => String(e), () => {}, () => ['diabetes_2'], {}, {}, () => [], null, () => {},
    // Guarda y aplica al momento: aquí se mira QUÉ se manda y qué queda.
    (c, _boton, listo) => { guardado.push(c); listo(); },
    (_lista, f) => f(), () => {}, () => {}, () => true
  );
  return { guardado, avisos, campos, reg };
}

const SUS_METAS = { P: 170, C: 179, G: 56 };   // los 1.900 de verdad

console.log('\nLa pantalla de Objetivo NO guarda nada sin los datos');
{
  const r = pantalla('objetivo', MAMA, SUS_METAS);
  ok(r.guardado.length === 0, 'no se guarda',
     'un toque habría reescrito sus gramos con los 1.200 de la fórmula');
  ok(r.campos.goalP.value === '170',
     'y los gramos de pantalla siguen siendo los suyos',
     'quedaron en ' + r.campos.goalP.value);
  ok(r.reg.objetivo === 'mantener', 'ni el objetivo se cambia por dentro',
     'la pantalla diría una cosa y la base otra');
  ok(r.avisos.some((a) => /falta/i.test(a)), 'y se dice qué falta',
     JSON.stringify(r.avisos));
  ok(r.avisos.some((a) => /Perfil/.test(a)), 'y dónde se arregla',
     '«falta el sexo» sin decir dónde es una pared, no un aviso');
}

console.log('\nPero a quien SÍ los tiene no se le estorba');
{
  const r = pantalla('objetivo', ENTERO, SUS_METAS);
  ok(r.guardado.length === 1, 'se guarda como siempre',
     JSON.stringify(r.guardado));
  ok((r.guardado[0] || {}).goal === 'bajar', 'con el objetivo nuevo',
     JSON.stringify(r.guardado[0]));
  ok(r.campos.goalP.value === 90, 'y los gramos recalculados',
     String(r.campos.goalP.value));
}

console.log('\nY la de Salud guarda lo elegido SIN tocar las calorías');
{
  const r = pantalla('salud', MAMA, SUS_METAS);
  ok(r.guardado.length === 1, 'lo que eligió sí se guarda',
     'decir que eres diabético no puede costarte quedarte sin condiciones ' +
     'apuntadas');
  const g = r.guardado[0] || {};
  ok(!('goal_protein_g' in g) && !('goal_carbs_g' in g) && !('goal_fat_g' in g),
     'y los gramos ni viajan: se quedan los suyos',
     JSON.stringify([g.goal_protein_g, g.goal_carbs_g, g.goal_fat_g]));
  ok(r.campos.goalP.value === '170', 'ni cambian en pantalla');
  ok(r.avisos.some((a) => /Perfil/.test(a)),
     'y se dice por qué no se ajustaron', JSON.stringify(r.avisos));
}

console.log('\nY a quien los tiene, Salud sí le recalcula');
{
  const g = pantalla('salud', ENTERO, SUS_METAS).guardado[0] || {};
  ok(g.goal_protein_g === 90, 'con la fórmula, como siempre',
     JSON.stringify([g.goal_protein_g, g.goal_carbs_g, g.goal_fat_g]));
}

// ------------------------------------------------------------------
console.log('\nY a la IA no se le dice un número que nadie escribió');
{
  // SOBRE EL CÓDIGO SIN COMENTARIOS, y buscando la línea que asigna. Hay
  // un comentario mil líneas antes que también dice «dias_previstos:», y
  // anclar en él medía otro trozo entero del fichero.
  const LIMPIO = sinC(APP);
  const i = LIMPIO.indexOf('dias_previstos:');
  const linea = LIMPIO.slice(i, LIMPIO.indexOf('volumen:', i));
  ok(/MI_PERFIL/.test(linea), 'los días salen del perfil', linea.trim());
  ok(!/reg\.dias/.test(linea),
     'y no de `reg`, que vale 3 de salida',
     'el servidor lo lee como un plan: «entrenó 0 de 3 que planea» es ' +
     'dejarse tres,\n         y de ahí sale «le falta estímulo, no ' +
     'calorías» para quien nunca dijo nada');
  ok(/: null/.test(linea),
     'y si no hay dato va nulo, que es lo que el servidor sabe callar',
     linea.trim());
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exitCode = fallan ? 1 : 0;
