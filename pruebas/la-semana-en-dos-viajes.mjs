// «Ya van 3 o 4 fallos al armar el plan semanal».
//
// No era el modelo ni la red: era Supabase matando la función. En sus
// registros del 9 de diciembre, tres seguidas:
//
//     "execution_time_ms": "134106"
//     "response.headers.sb_error_code": "WORKER_RESOURCE_LIMIT"
//     POST /functions/v1/asistente → 546
//
// Pedir los siete días de una sentada tarda más de dos minutos —28 comidas
// que tienen que cuadrar con las mismas calorías cada día— y al trabajador
// lo cortan antes de terminar. Al teléfono le llegaba un 546 y un «error»
// sin nada que leer.
//
// Y CADA INTENTO LE GASTÓ UNA CONSULTA. El tope se cobra antes de hablar
// con el modelo, y a un trabajador que matan no le queda código corriendo
// para devolverla. Tres choques, tres consultas.
//
// Ahora la semana va en dos viajes: cuatro días y tres. Cada uno tarda
// menos de un minuto, y si el segundo se cae —o se va la señal, o se sale
// de la app— los cuatro primeros YA ESTÁN puestos en el editor.

import { readFileSync } from 'node:fs';
import { botonFalso, documentoFalso } from './_boton-falso.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const FUN = readFileSync(join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
function fn(cab, texto = APP) {
  const i = texto.indexOf(cab);
  if (i < 0) throw new Error('no encuentro ' + cab);
  let n = 0;
  for (let j = texto.indexOf('{', i); j < texto.length; j++) {
    if (texto[j] === '{') n++;
    else if (texto[j] === '}') { n--; if (!n) return texto.slice(i, j + 1); }
  }
  throw new Error('no cierra ' + cab);
}
const sinC = (s) => String(s || '').replace(/^[ \t]*\/\/.*$/gm, '');
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

// ------------------------------------------------------------------
// `volcarPlan`, ejecutado: es quien decide qué se sustituye.
// ------------------------------------------------------------------
function volcar(partida, r, dias, semana = true) {
  const campos = { peNombre: { value: '' }, peNota: { value: '' } };
  const estado = { comidas: partida.slice(), kcal: {}, pintado: 0 };

  const api = new Function(
    'document', 'planEditando', 'DIAS_SEMANA', 'estado', 'planDiaInicial',
    'var planComidas = estado.comidas;' +
    'var planKcal = estado.kcal;' +
    'var planDia = planDiaInicial;' +
    'function pintarEditorComidas(){ estado.pintado++; }' +
    'function clavePlan(d, m){ return d + "|" + m; }' +
    'function volcarDiaActual(){}' +
    sinC(fn('function juntarPorMomento(')) + ';' +
    // `diaCanonico` va de verdad: es quien traduce el «lunes» del modelo
    // al «Lunes» de la app. Sin ella, el filtro de días no reconoce la
    // comida como uno de los días pedidos y la borra.
    sinC(fn('function diaCanonico(')) + ';' +
    sinC(fn('function huellaTexto(')) + ';' +
    sinC(fn('function comidaConCuenta(')) + ';' +
    sinC(fn('function volcarPlan(r, quien, semana, dias){')) + ';' +
    'return function(r, semana, dias){' +
    '  var salio = volcarPlan(r, 1, semana, dias);' +
    '  estado.comidas = planComidas; estado.kcal = planKcal;' +
    '  return salio;' +
    '};'
  )(
    documentoFalso(campos),
    { userId: 1 }, DIAS, estado, 'Jueves'
  );

  const salio = api(r, semana, dias);
  return { comidas: estado.comidas, kcal: estado.kcal, salio, pintado: estado.pintado };
}

const comida = (dia, momento, texto, kcal) => ({ dia, momento, texto, kcal });

// ------------------------------------------------------------------
console.log('\nCada viaje escribe SUS días y no toca los demás');
{
  // El primer viaje ya dejó el lunes puesto. El segundo trae viernes.
  const antes = [comida('Lunes', 'Desayuno', 'avena', 400),
                 comida('Martes', 'Cena', 'pescado', 500)];
  const t = volcar(antes, {
    comidas: [comida('Viernes', 'Desayuno', 'huevos', 350),
              comida('Viernes', 'Cena', 'pollo', 600)]
  }, ['Viernes', 'Sábado', 'Domingo']);

  ok(t.comidas.some((c) => c.dia === 'Lunes' && c.texto === 'avena'),
     'el lunes del primer viaje sigue ahí',
     'si el segundo viaje sustituyera la semana entera, media se perdería');
  ok(t.comidas.filter((c) => c.dia === 'Viernes').length === 2,
     'y el viernes nuevo entra entero');
  ok(t.salio.length === 2 && t.salio.every((c) => c.dia === 'Viernes'),
     'y devuelve lo que escribió, para que el siguiente no lo repita',
     'salió: ' + JSON.stringify(t.salio));
  ok(t.pintado === 1, 'y repinta el editor');
}

// ------------------------------------------------------------------
console.log('\nY lo que ya estaba en esos días se va');
{
  const antes = [comida('Viernes', 'Desayuno', 'lo viejo', 100)];
  const t = volcar(antes, { comidas: [comida('Viernes', 'Desayuno', 'lo nuevo', 350)] },
                   ['Viernes']);
  ok(t.comidas.filter((c) => c.dia === 'Viernes').length === 1 &&
     t.comidas[0].texto === 'lo nuevo',
     'rearmar un día lo sustituye, no lo acumula',
     'salió: ' + JSON.stringify(t.comidas));
}

// ------------------------------------------------------------------
console.log('\nY un día que el modelo escriba de más se descarta');
{
  // Se le pide viernes y contesta viernes Y lunes. Sin filtrar, el lunes
  // que ya estaba bien se sustituiría por uno que nadie pidió.
  const antes = [comida('Lunes', 'Desayuno', 'el bueno', 400)];
  const t = volcar(antes, {
    comidas: [comida('Viernes', 'Cena', 'ok', 500),
              comida('Lunes', 'Desayuno', 'colado', 999)]
  }, ['Viernes']);

  ok(t.comidas.some((c) => c.dia === 'Lunes' && c.texto === 'el bueno'),
     'el lunes de antes se queda',
     'se filtra por lo PEDIDO y no por lo que vino: ' +
     JSON.stringify(t.comidas));
  ok(!t.comidas.some((c) => c.texto === 'colado'), 'y el colado no entra');
  ok(t.kcal['Lunes|Desayuno'] === undefined,
     'ni sus calorías',
     'salió: ' + JSON.stringify(t.kcal));
}

// ------------------------------------------------------------------
console.log('\nY una semana de un solo viaje sigue sustituyéndolo todo');
{
  const antes = [comida('Lunes', 'Cena', 'vieja', 100),
                 comida('Domingo', 'Cena', 'vieja', 100)];
  const t = volcar(antes, { comidas: [comida('Martes', 'Cena', 'nueva', 500)] }, null);
  ok(t.comidas.length === 1 && t.comidas[0].texto === 'nueva',
     'sin días pedidos, se pidió la semana entera y eso es lo que llega',
     'es lo que hace copiar un plan: ' + JSON.stringify(t.comidas));
}

// ------------------------------------------------------------------
console.log('\nY un día suelto escribe en el día que se está mirando');
{
  // La respuesta de un día viene SIN `dia`. Tiene que caer en el jueves,
  // que es el que está abierto, y no en el lunes.
  const antes = [comida('Lunes', 'Cena', 'no tocar', 100)];
  const t = volcar(antes, { comidas: [{ momento: 'Cena', texto: 'del jueves', kcal: 500 }] },
                   null, false);
  ok(t.comidas.some((c) => c.dia === 'Jueves' && c.texto === 'del jueves'),
     'cae en el jueves', JSON.stringify(t.comidas));
  ok(t.comidas.some((c) => c.texto === 'no tocar'),
     'y el lunes no se entera');
}

// ------------------------------------------------------------------
// `generarPlan`, ejecutado entero con la red de mentira: es la única forma
// de ver cuántos viajes hace, qué lleva cada uno, y qué pasa cuando el
// segundo se cae.
// ------------------------------------------------------------------
function armar(contesta) {
  const btn = botonFalso('Armar la semana');
  const campos = { peGenerarSemana: btn, peGenerar: btn,
                   peNombre: { value: '' }, peNota: { value: '' } };
  const visto = { viajes: [], toasts: [], fallos: [], comidas: [], rotulos: [] };

  const correr = new Function(
    'document', 'planEditando', 'sesion', 'DIAS_SEMANA', 'visto', 'contesta',
    'var planComidas = [];' +
    'var planKcal = {};' +
    'var planDia = null;' +
    'function pintarEditorComidas(){ visto.comidas = planComidas.slice(); }' +
    'function clavePlan(d, m){ return d + "|" + m; }' +
    'function volcarDiaActual(){}' +
    'function toast(d, t){ visto.toasts.push(t); }' +
    'function traducirError(m){ return "Traducido: " + m; }' +
    'function apuntarFallo(d, e){ visto.fallos.push(d + " / " + e.message + (e.detalle ? " " + e.detalle : "")); }' +
    'function sbFetch(){ return Promise.resolve([{ goal_protein_g: 150,' +
    '  goal_carbs_g: 200, goal_fat_g: 60 }]); }' +
    'function iaLlamar(c){ visto.viajes.push(c);' +
    '  visto.rotulos.push(document.getElementById("peGenerarSemana").textContent);' +
    '  return contesta(c, visto.viajes.length); }' +
    sinC(fn('function juntarPorMomento(')) + ';' +
    // `diaCanonico` va de verdad: es quien traduce el «lunes» del modelo
    // al «Lunes» de la app. Sin ella, el filtro de días no reconoce la
    // comida como uno de los días pedidos y la borra.
    sinC(fn('function diaCanonico(')) + ';' +
    sinC(fn('function huellaTexto(')) + ';' +
    sinC(fn('function comidaConCuenta(')) + ';' +
    sinC(fn('function volcarPlan(r, quien, semana, dias){')) + ';' +
    sinC(fn('function textoDeBoton(')) + ';' +
    'function pintarBotonArmar(){}' +
    sinC(fn('function generarPlan(semana){')) + ';' +
    'return function(){ return generarPlan(true); };'
  )(
    documentoFalso(campos),
    { userId: 7, nombre: 'Papá' }, { user: { id: 1 } }, DIAS, visto, contesta
  );

  return Promise.resolve(correr()).then(() => ({ ...visto, btn }));
}

const pruebas = [];
const losDiasQueSePiden = (c) => ({
  comidas: c.dias.map((d) => comida(d, 'Cena', 'cena de ' + d, 600))
});

// Y DE DOS EN DOS, QUE ERAN CUATRO. Lo de arriba se escribió cuando
// cada viaje tardaba menos de un minuto. Desde que el plan se escribe
// con el catálogo de la app delante, UN SOLO DÍA tarda 67 segundos
// —medido el 15 de diciembre— y cuatro no caben en los 150 que da
// Supabase. Ya se murió una vez así: arrancó a las 09:51:03 y la
// mataron a las 09:53:33.
console.log('\nLa semana se pide a trozos, no de una sentada');
pruebas.push(
  armar((c) => Promise.resolve(losDiasQueSePiden(c))).then((v) => {
    ok(v.viajes.length === 4,
       'cuatro viajes, no uno para todo',
       'los siete días de una sentada son 134 segundos, y al trabajador lo ' +
       'matan a los\n         dos minutos y pico. Hizo ' + v.viajes.length);
    ok(v.viajes.every((x) => x.dias.length <= 2),
       'de dos días como mucho cada uno',
       JSON.stringify(v.viajes.map((x) => x.dias)));
    ok(v.viajes.reduce((a, x) => a.concat(x.dias), []).join() === DIAS.join(),
       'y entre todos sale la semana entera, en orden');
    ok(!v.viajes[0].ya && v.viajes[1].ya && v.viajes[1].ya.length === 2 &&
       v.viajes[3].ya && v.viajes[3].ya.length === 6,
       'y a cada uno se le dice lo que pusieron los de antes',
       'sin eso, cada trozo es el plan más razonable por su cuenta y juntos ' +
       'son\n         pollo a la plancha cuatro veces: ' +
       JSON.stringify(v.viajes.map((x) => (x.ya || []).length)));
    ok(v.comidas.length === 7,
       'y acaban los siete días puestos',
       JSON.stringify(v.comidas.map((x) => x.dia)));
    ok(v.fallos.length === 0 && /Semana lista/.test(v.toasts.join()),
       'y se avisa de que está');
    ok(v.rotulos.join(' | ') === [1,2,3,4]
         .map((n) => 'Armando… ' + n + ' de 4').join(' | '),
       'y mientras tanto el botón dice por dónde va',
       'son dos minutos mirando un botón: sin el 1 de 2 no se sabe si sigue ' +
       'vivo. Salió: ' + v.rotulos.join(' | '));
    ok(v.btn.disabled === false && v.btn.textContent === 'Armar la semana',
       'y el botón vuelve a su sitio',
       'salió: ' + v.btn.textContent);
  })
);

console.log('\nY si el segundo viaje se cae, lo del primero se queda');
pruebas.push(
  armar((c, n) => n === 1
    ? Promise.resolve(losDiasQueSePiden(c))
    : Promise.reject(new Error('Failed to fetch'))).then((v) => {
    ok(v.comidas.length === 2,
       'lo del primer viaje sigue en el editor',
       'dos minutos de espera no se pueden perder enteros: ' +
       JSON.stringify(v.comidas.map((x) => x.dia)));
    ok(/vuelve a pulsar/.test(v.toasts.join()),
       'y se le dice que vuelva a pulsar para el resto',
       'salió: ' + v.toasts.join(' | '));
    ok(!/Traducido: Traducido/.test(v.toasts.join()),
       'sin traducir dos veces lo que ya estaba traducido',
       'salió: ' + v.toasts.join(' | '));
    ok(v.btn.disabled === false,
       'y el botón se suelta aunque haya fallado',
       'si no, se queda en «Armando la semana…» para siempre');
  })
);

console.log('\nY el fallo queda apuntado');
pruebas.push(
  armar(() => Promise.reject(new Error('Failed to fetch'))).then((v) => {
    ok(v.fallos.length === 1 && /^plan_semana/.test(v.fallos[0]),
       'en `errores`, con su nombre',
       'ESTE fallo pasó tres veces y no dejó UNA línea: hubo que ir a los ' +
       'registros\n         de Supabase a buscarlo a mano. Salió: ' +
       JSON.stringify(v.fallos));
    ok(v.comidas.length === 0 && /Traducido/.test(v.toasts.join()),
       'y al que mira le queda el aviso de siempre');

    // Y CON QUÉ VIAJE Y CUÁNTO TARDÓ, que es lo que faltaba.
    //  «Failed to fetch» a secas no distingue dos averías que no se
    //  arreglan igual: morir cerca de los 150 segundos es el reloj de
    //  Supabase —y la cura es trocear más—; morir a los 27 es que el
    //  trabajador se cae por otra cosa, y ahí trocear solo multiplica
    //  los intentos y el gasto. El 15 de diciembre pasaron las dos y
    //  hubo que juntar relojes a mano en el panel.
    ok(/\[viaje 1 de \d+/.test(v.fallos[0]),
       'diciendo QUÉ viaje se cayó',
       'sin eso no se sabe si murió el primero o el último: ' +
       JSON.stringify(v.fallos));
    ok(/, \d+ s, /.test(v.fallos[0]),
       'y CUÁNTOS SEGUNDOS aguantó',
       'es lo que separa el reloj de Supabase de un trabajador que se ' +
       'cae: ' + JSON.stringify(v.fallos));
    ok(/, 2 días\]/.test(v.fallos[0]),
       'y cuántos días le pidió, que es lo que se puede bajar',
       JSON.stringify(v.fallos));
    // Y QUE NO SE LE ESCAPE A LA PANTALLA. A quien le falló no le
    // importa «viaje 2 de 3»: eso es para el registro.
    ok(!/viaje \d+ de/.test(v.toasts.join()),
       'pero al que mira no se le enseña el número de viaje',
       JSON.stringify(v.toasts));
  })
);

// ------------------------------------------------------------------
console.log('\nY la función hace menos trabajo por viaje');
{
  const plan = FUN.slice(FUN.indexOf('const semana = cuerpo.semana === true'));
  const trozo = plan.slice(0, plan.indexOf('const r = await flujo.finalMessage()'));

  ok(/const pedidos = Array\.isArray\(cuerpo\.dias\)/.test(trozo),
     'acepta qué días escribir');
  ok(/\.filter\(\(d\) => \(DIAS as readonly string\[\]\)\.includes\(d\)\)/.test(trozo),
     'y solo los siete de verdad',
     'lo manda el cliente: sin filtrar, «dias: [\'<script>\']» entra en el ' +
     'prompt');
  ok(/const cuantos = dias\.length \|\| 7;/.test(trozo),
     'y sin `dias` sigue siendo la semana entera',
     'una app sin actualizar tiene que seguir funcionando igual, no peor');
  ok(/Math\.min\(24000, Math\.max\(8000, cuantos \* 3500\)\)/.test(trozo),
     'el tope de tokens va con los días que lleve',
     'pedir 24.000 para tres días es pagar el tiempo de un tope que no se ' +
     'usa');
  // PERO CON SUELO, Y ESTO COSTÓ DOS ARMADOS ENTEROS.
  //
  //  Al pasar la semana a UN día por viaje, `cuantos * 3500` dejó cada
  //  viaje en 3.500 tokens, cuando «Armar un día» suelto —que es el
  //  MISMO trabajo— usa 8.000. Menos de la mitad para la misma tarea.
  //
  //  Y revienta porque `max_tokens` no es el tope del texto sino el de
  //  todo lo que sale, pensamiento incluido. El primer viaje pasaba; el
  //  segundo lleva además lo que escribió el primero, piensa más, y se
  //  comía el tope antes de cerrar el JSON. «El asistente no pudo
  //  responder», a los 55 segundos, dos veces seguidas.
  //
  //  Un día no puede tener MENOS presupuesto por venir dentro de una
  //  semana que pedido suelto.
  {
    const tope = (n) => Math.min(24000, Math.max(8000, n * 3500));
    ok(tope(1) === 8000, 'un día dentro de la semana tiene lo que el día suelto',
       'con ' + tope(1) + ' se queda corto: el día suelto usa 8000');
    ok(tope(2) === 8000, 'y dos días tampoco bajan de ahí', String(tope(2)));
    ok(tope(4) === 14000 && tope(7) === 24000,
       'y a partir de ahí sube con los días, hasta el tope de siete',
       tope(4) + ' / ' + tope(7));
    ok(!/Math\.min\(24000, cuantos \* 3500\)/.test(trozo),
       'y ya no queda la cuenta sin suelo');
  }
  ok(/effort: semana && cuantos > 4 \? 'high' : 'medium'/.test(trozo),
     'y el esfuerzo alto se guarda para cuando son más de cuatro',
     'es lo que convierte un minuto en dos y medio, que es justo lo que mata ' +
     'al trabajador');
  ok(/El resto de su semana YA ESTÁ ESCRITO/.test(trozo),
     'y se le dice lo que ya hay para que no lo repita');
  ok(/Esos días y ninguno más/.test(trozo),
     'y que escriba esos días y ninguno más');
}

// ------------------------------------------------------------------
console.log('\nY la salud no se cuela dos veces');
{
  // Estaba puesta dos veces en la rama de copiar y ninguna en la otra.
  const n = (FUN.match(/^\s*suSalud \+$/gm) || []).length;
  ok(n === 2,
     'una vez en cada rama del prompt del plan',
     'salieron ' + n + ': copiar un plan y armarlo son dos textos distintos ' +
     'y las dos\n         necesitan saber lo que tiene');
}

// ------------------------------------------------------------------
// ------------------------------------------------------------------
// Qué día abre el editor. Se ejecuta el trozo de `pintarEditorComidas` que
// lo decide: lo demás necesita medio editor montado.
// ------------------------------------------------------------------
function diaQueAbre(comidas, hoy) {
  const cuerpo = sinC(fn('function pintarEditorComidas(){'));
  const trozo = cuerpo.slice(cuerpo.indexOf('if(!planDia)'), cuerpo.indexOf('var tabs'));
  if (!/planDia/.test(trozo)) throw new Error('no encuentro quién elige el día');
  return new Function('DIAS_SEMANA', 'planComidas', 'diaDeHoy',
    'var planDia = null;' + trozo + 'return planDia;')(DIAS, comidas, () => hoy);
}

console.log('\nY el editor abre en el día de hoy');
{
  const semana = DIAS.map((d) => comida(d, 'Cena', 'cena de ' + d, 600));

  ok(diaQueAbre(semana, 'Miércoles') === 'Miércoles',
     'con la semana escrita, en hoy',
     'un miércoles, abrir en lunes son dos toques para llegar a lo que se ' +
     'viene a ver;\n         y corrigiendo la comida de hoy, se lee el lunes ' +
     'y se da por bueno');

  ok(diaQueAbre([comida('Lunes', 'Cena', 'lo único que hay', 600)], 'Miércoles')
       === 'Lunes',
     'pero si hoy está vacío, al primer día que tenga comida',
     'un plan de un día suele estar escrito en lunes: abriendo en miércoles ' +
     'se ve\n         un día en blanco y parece que no hay plan. Pasó con el ' +
     'de papá');

  ok(diaQueAbre([], 'Miércoles') === 'Miércoles',
     'y con el plan vacío, en hoy, que es donde se va a escribir');

  ok(diaQueAbre([comida('Lunes', 'Cena', '', 0),
                 comida('Viernes', 'Cena', 'esta sí', 600)], 'Miércoles')
       === 'Viernes',
     'una casilla vacía no cuenta como día escrito',
     'si contara, abriría en un lunes tan en blanco como el miércoles');

  // Y que `diaDeHoy` siga diciendo lo que esta pantalla espera.
  // `NOMBRE_DIA` sale de app.js, no se copia aquí: una copia probaría la
  // copia. Si alguien le cambia el orden —y empieza en Domingo, que es lo
  // que devuelve `getDay()`— esta prueba tiene que enterarse.
  const hoy = new Function(
    APP.match(/var NOMBRE_DIA = \[[^\]]*\];/)[0] + '\n' +
    sinC(fn('function diaDeHoy(){')) + '; return diaDeHoy;')();
  ok(DIAS.indexOf(hoy()) >= 0,
     'y lo que devuelve `diaDeHoy` es uno de los siete que pinta el editor',
     'salió: ' + hoy());
}// ------------------------------------------------------------------
// Y copiar un plan a otra persona, que va por el mismo camino largo.
//
//  Reescribir las cantidades de 28 comidas tarda lo mismo que escribirlas,
//  así que el 9 de diciembre, con la semana ya partida y esto no, salió
//  «No se pudo copiar: El asistente tardó demasiado».
// ------------------------------------------------------------------
function copiar(fuente, contesta) {
  const btn = botonFalso('Copiar a otra persona');
  const campos = {
    peCopiar: btn, peNota: { value: 'sin pescado' }, peNombre: { value: '' },
    peMetas: { innerHTML: '' }
  };
  const visto = { viajes: [], toasts: [], fallos: [], comidas: [],
                  preparado: 0, rotulos: [] };

  const correr = new Function(
    'document', 'planEditando', 'sesion', 'DIAS_SEMANA', 'visto', 'contesta', 'fuente',
    'var planComidas = [];' +
    'var planKcal = {};' +
    'var planDia = null;' +
    'function leerEditorPlan(){ return fuente; }' +
    'function pintarEditorComidas(){ visto.comidas = planComidas.slice(); }' +
    'function prepararEditorPlan(){ visto.preparado++; }' +
    'function clavePlan(d, m){ return d + "|" + m; }' +
    'function volcarDiaActual(){}' +
    'function escapar(t){ return t; }' +
    'function toast(d, t){ visto.toasts.push(t); }' +
    'function traducirError(m){ return "Traducido: " + m; }' +
    'function apuntarFallo(d, e){ visto.fallos.push(d + " / " + e.message + (e.detalle ? " " + e.detalle : "")); }' +
    'function sbMetricas(){ return Promise.resolve({ meta_p: 150, meta_c: 200, meta_g: 60 }); }' +
    'function iaLlamar(c){ visto.viajes.push(c);' +
    ' c.otraPersona = function(){ planEditando = { userId: 99 }; planComidas = []; visto.comidas = []; };' +
    '  visto.rotulos.push(document.getElementById("peCopiar").textContent);' +
    '  return contesta(c, visto.viajes.length); }' +
    sinC(fn('function juntarPorMomento(')) + ';' +
    // Igual que el volcado: la copia traduce el día del modelo con
    // `diaCanonico` antes de colocarlo.
    sinC(fn('function diaCanonico(')) + ';' +
    sinC(fn('function textoDeBoton(')) + ';' +
    sinC(fn('function huellaTexto(')) + ';' +
    sinC(fn('function comidaConCuenta(')) + ';' +
    sinC(fn('function copiarPlanA(destino){')) + ';' +
    'return function(){ return copiarPlanA({ id: 9, nombre: "Mamá" }); };'
  )(
    documentoFalso(campos),
    { userId: 7, nombre: 'Papá' }, { user: { id: 1 } }, DIAS, visto, contesta, fuente
  );

  return Promise.resolve(correr()).then(() => ({ ...visto, btn }));
}

const semanaEntera = DIAS.map((d) => comida(d, 'Cena', 'cena de ' + d, 600));
const loQueLlegue = (c) => ({
  comidas: c.copiar.map((x) => comida(x.dia, x.momento, x.texto + ' (menos)', 500))
});

console.log('\nCopiar una semana también va en dos viajes');
pruebas.push(
  copiar(semanaEntera, (c) => Promise.resolve(loQueLlegue(c))).then((v) => {
    ok(v.viajes.length === 2,
       'dos viajes',
       'de una sentada son los mismos dos minutos que armarla. Hizo ' +
       v.viajes.length);
    ok(v.viajes[0].copiar.length === 4 && v.viajes[1].copiar.length === 3,
       'y a cada uno solo le manda sus comidas',
       JSON.stringify(v.viajes.map((x) => x.copiar.length)));
    ok(v.viajes.every((x) => x.copiar.every((c) => x.dias.indexOf(c.dia) >= 0)),
       'y los días que le pide son los de esas comidas');
    ok(v.preparado === 1,
       'la ficha del destino se prepara UNA vez',
       '`prepararEditorPlan` vacía el editor: en el segundo viaje borraría ' +
       'lo que\n         acaba de traer el primero');
    ok(v.comidas.length === 7,
       'y acaban los siete días copiados',
       JSON.stringify(v.comidas.map((x) => x.dia)));
    ok(v.rotulos.join(' | ') === 'Copiando… 1 de 2 | Copiando… 2 de 2',
       'y el botón va diciendo por dónde va',
       'salió: ' + v.rotulos.join(' | '));
    ok(/Copiado de Papá/.test(v.toasts.join()), 'y se avisa al terminar');
  })
);

console.log('\nSi a media copia se abre el plan de otra persona, ahí no cae nada');
pruebas.push(
  copiar(semanaEntera, (c, n) => {
    if (n === 2) c.otraPersona();
    return Promise.resolve(loQueLlegue(c));
  }).then((v) => {
    ok(v.comidas.length === 0, 'el editor de la otra persona queda como estaba',
       JSON.stringify(v.comidas));
    ok(v.toasts.length === 0, 'y no se anuncia una copia que no se terminó', v.toasts.join());
    ok(v.btn.disabled === false, 'y el botón vuelve');
  })
);

console.log('\nY un día que el modelo cuele de más se descarta');
pruebas.push(
  copiar(semanaEntera, (c, n) => Promise.resolve({
    comidas: loQueLlegue(c).comidas.concat(
      n === 2 ? [comida('Lunes', 'Cena', 'colada', 999)] : [])
  })).then((v) => {
    ok(v.comidas.filter((x) => x.dia === 'Lunes').length === 1,
       'el lunes del primer viaje no se duplica',
       'se filtra por lo PEDIDO: ' + JSON.stringify(v.comidas.map((x) => x.dia)));
    ok(!v.comidas.some((x) => x.texto === 'colada'), 'y la colada no entra');
  })
);

console.log('\nPero un plan corto se copia de una vez');
pruebas.push(
  copiar(DIAS.slice(0, 3).map((d) => comida(d, 'Cena', 'cena de ' + d, 600)),
         (c) => Promise.resolve(loQueLlegue(c))).then((v) => {
    ok(v.viajes.length === 1,
       'un viaje para tres días',
       'partirlo sería gastar dos consultas de las quince por nada. Hizo ' +
       v.viajes.length);
    ok(v.comidas.length === 3, 'y se copian los tres');
    ok(v.rotulos.join() === 'Copiando…',
       'y el botón no cuenta viajes que no hace',
       '«1 de 1» es ruido. Salió: ' + v.rotulos.join(' | '));
    ok(v.btn.textContent === 'Copiar a otra persona',
       'y al terminar vuelve a su sitio',
       'salió: ' + v.btn.textContent);
  })
);

console.log('\nY si se cae a mitad, se dice qué días faltaron');
pruebas.push(
  copiar(semanaEntera, (c, n) => n === 1
    ? Promise.resolve(loQueLlegue(c))
    : Promise.reject(new Error('Failed to fetch'))).then((v) => {
    ok(v.comidas.length === 4,
       'los cuatro primeros se quedan puestos',
       JSON.stringify(v.comidas.map((x) => x.dia)));
    ok(/Viernes, Sábado, Domingo/.test(v.toasts.join()),
       'y el aviso nombra los que faltaron',
       'salió: ' + v.toasts.join(' | '));
    ok(!/vuelve a pulsar/.test(v.toasts.join()),
       'y NO le manda a volver a pulsar «Copiar»',
       'el editor ya es el del destino: volvería a copiarse a sí mismo.\n' +
       '         Salió: ' + v.toasts.join(' | '));
    ok(v.fallos.length === 1 && /^copiar_plan/.test(v.fallos[0]),
       'y el fallo queda apuntado',
       JSON.stringify(v.fallos));
    ok(v.btn.disabled === false, 'y el botón se suelta');
  })
);

// ------------------------------------------------------------------
console.log('\nY el día lo escribe la app, no el modelo');
{
  // EL MODELO NO ESCRIBE LOS DÍAS SIEMPRE IGUAL. Devuelve «lunes» en
  // minúscula, «Miercoles» sin acento o «MARTES» entero en mayúsculas,
  // según el día y según lo larga que sea la petición.
  //
  // Daba igual mientras el día era decoración. Dejó de darlo cuando se
  // volvió una LLAVE: con ella se compara contra los días pedidos, con
  // ella se arma `planKcal` y por ella busca el editor qué pintar.
  //
  // Lo que pasaba antes de `diaCanonico`, por orden de gravedad:
  //   - armando un día suelto, la comida se guardaba bajo «lunes» y el
  //     editor, que pregunta por «Lunes», no la enseñaba NUNCA;
  //   - armando la semana en dos viajes, el filtro de «solo estos días»
  //     no la reconocía y la BORRABA. Consulta pagada, comida escrita,
  //     y desaparece sin un aviso.
  const t = volcar([], {
    comidas: [comida('lunes', 'Desayuno', 'avena', 400),
              comida('MARTES', 'Comida', 'pollo', 600),
              comida('Miercoles', 'Cena', 'pescado', 500)]
  }, ['Lunes', 'Martes', 'Miércoles', 'Jueves']);

  ok(t.comidas.length === 3,
     'las tres sobreviven aunque el modelo escriba el día a su manera',
     JSON.stringify(t.comidas));
  ok(t.comidas.every((c) => DIAS.indexOf(c.dia) >= 0),
     'y quedan con el día escrito como lo escribe la app',
     JSON.stringify(t.comidas.map((c) => c.dia)));
  ok(t.kcal['Miércoles|Cena'] === 500,
     'la cuenta también entra con el acento puesto',
     'sin esto, el editor pinta el miércoles sin calorías: ' +
     JSON.stringify(Object.keys(t.kcal)));

  // Y LO QUE NO ES UN DÍA NO SE TIRA: cae en un día DE ESTE VIAJE, no en
  // el lunes de siempre. Un lunes forzado mientras se arma el trozo de
  // viernes a domingo lo borraría el filtro acto seguido.
  const u = volcar([], {
    comidas: [comida(null, 'Cena', 'lo que sea', 300),
              comida('martes', 'Comida', 'no es de este viaje', 400)]
  }, ['Viernes', 'Sábado', 'Domingo']);
  ok(u.comidas.some((c) => c.texto === 'lo que sea' && c.dia === 'Viernes'),
     'una comida sin día cae en el primer día del viaje, no en lunes',
     JSON.stringify(u.comidas));
}

// EL CRONÓMETRO TIENE QUE SER DE VERDAD. Comprobar solo que sale «un
//  número y una s» deja pasar un reloj que miente: la mutación le metió
//  99 segundos de ventaja y la prueba siguió en verde. Y un cronómetro
//  que miente es PEOR que no tenerlo, porque el número se cree.
console.log('\nY los segundos son los que tardó, no un número cualquiera');
pruebas.push(
  armar(() => new Promise((_, falla) =>
    setTimeout(() => falla(new Error('Failed to fetch')), 1200))
  ).then((v) => {
    const m = /, (\d+) s,/.exec(v.fallos[0] || '');
    ok(!!m, 'el fallo trae segundos', JSON.stringify(v.fallos));
    ok(m && Number(m[1]) >= 1 && Number(m[1]) <= 5,
       'y son los que de verdad pasó esperando',
       'el viaje tardó 1,2 s: eso es 1 segundo, no 0 ni 99. Salió: ' +
       (m ? m[1] : '(nada)'));
  })
);

await Promise.all(pruebas);

// ——— Y QUE EL DETALLE LLEGUE A LA BASE, no solo al objeto ———
//
//  Lo cazó una mutación: arriba el banco lee `e.detalle` por su cuenta,
//  así que aprobaba el dato SIN PASAR por el `apuntarFallo` de verdad.
//  Se podía borrar la línea que lo copia al mensaje y la prueba seguía
//  en verde. Un dato que se escribe en un objeto y nunca sale de él es
//  justo el fallo que estamos intentando dejar de tener.
console.log('\nY el detalle llega a `errores`, no se queda en el objeto');
{
  const i = APP.indexOf('function apuntarFallo(');
  let n = 0, j = APP.indexOf('{', i);
  do { if (APP[j] === '{') n++; else if (APP[j] === '}') n--; j++; } while (n > 0);
  const cuerpo = APP.slice(i, j);

  const mandado = [];
  const fab = new Function('sesion', 'FALLOS_DICHOS', 'sbRpc', 'window',
    cuerpo + '; return apuntarFallo;');
  const apuntar = fab({ user: { id: 'u1' } }, {},
    (nombre, args) => { mandado.push(args); return Promise.resolve(); },
    { SELLO_APP: 'abc123' });

  const e = new Error('Failed to fetch');
  e.detalle = '[viaje 2 de 3, 27 s, 2 días]';
  apuntar('plan_semana', e);

  ok(mandado.length === 1, 'se manda a la base', JSON.stringify(mandado));
  ok(mandado[0] && /Failed to fetch/.test(mandado[0].p_que),
     'con el error que fue', JSON.stringify(mandado[0]));
  ok(mandado[0] && /viaje 2 de 3, 27 s/.test(mandado[0].p_que),
     'Y CON EL DETALLE DENTRO',
     'si no, el detalle se escribe en el objeto y muere ahí: ' +
     JSON.stringify(mandado[0]));
  const limpio = new Error('otra cosa');
  apuntar('plan_dia', limpio);
  ok(mandado.length === 2 && !/undefined/.test(mandado[1].p_que),
     'y un error sin detalle no ensucia el registro',
     JSON.stringify(mandado[1]));
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal\n');
process.exit(fallan ? 1 : 0);
