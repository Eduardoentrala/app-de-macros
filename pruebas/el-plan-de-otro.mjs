// El plan que arma la IA podía caer en el editor de otra persona.
//
// `generarPlan()` pide el plan y, cuando llega, lo vuelca en los campos del
// editor: nombre, nota y las comidas. Pero NO comprobaba que a esas alturas
// se siguiera editando a la misma persona.
//
// Armar un plan con IA tarda; la ventana es de segundos, no de milisegundos.
// En ese rato se puede volver atrás y abrir el plan de otra persona, y
// entonces:
//
//   se pide el plan de Ana  →  se abre el editor de Beto  →  llega el de Ana
//   y se escribe encima del de Beto
//
// Y lo que lo vuelve caro es el paso siguiente: `peGuardar` lee
// `planEditando.userId` en el momento del clic, o sea BETO. Guardar ahí
// escribe el plan de Ana en la ficha de Beto, con su nombre y sus comidas.
// Nadie se entera: la pantalla dice «Plan guardado».
//
// La app ya se defiende de esto en el mismo fichero: `abrirEditorPlan()`
// hace `if(!planEditando || planEditando.userId !== cliente.id) return;`
// cuando vuelve de pedir el plan guardado. Aquí faltaba.

import { readFileSync } from 'node:fs';
import { botonFalso, documentoFalso } from './_boton-falso.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

function sacar(cabecera) {
  const i = APP.indexOf(cabecera);
  if (i < 0) throw new Error('no encuentro: ' + cabecera);
  let n = 0, j = APP.indexOf('{', i);
  for (; j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('llaves sin cerrar en ' + cabecera);
}

// `planEditando` y `planComidas` se REASIGNAN desde fuera de la función, así
// que se declaran dentro del trozo que se evalúa y se devuelven miradores.
function montar() {
  const campos = {
    peNombre: { value: 'Plan de Beto' },
    peNota:   { value: 'sin cacahuate' },
    peGenerar:       botonFalso('Que lo arme la IA'),
    peGenerarSemana: botonFalso('Armar la semana'),
  };
  const ctx = {
    campos,
    avisos: [],
    perfiles: { ana: { goal_protein_g: 170, goal_carbs_g: 240, goal_fat_g: 75 },
                beto: { goal_protein_g: 150, goal_carbs_g: 200, goal_fat_g: 60 } },
    llamadas: [],
    document: documentoFalso(campos),
    toast: (id, t) => ctx.avisos.push(t),
    traducirError: (m) => m,
    ponerDiaALosViejos: () => {},
    pintarEditorComidas: () => { ctx.pintados = (ctx.pintados || 0) + 1; },
    sesion: { user: { id: 'coach' } },
  };
  return ctx;
}

// Devuelve { generar, verEditando, verComidas, cambiarA }
function preparar(ctx, { tardaLaIA = 0 } = {}) {
  // `planDia`, `planKcal` y los días hacen falta desde que «Armar un día»
  // escribe en el día que se está mirando en vez de mandarlo todo al lunes,
  // y desde que la IA devuelve lo que suma cada comida.
  const fuente =
    'var planEditando = __editando;\n' +
    'var planComidas = __comidas;\n' +
    'var planDia = __dia;\n' +
    'var planKcal = {};\n' +
    "var DIAS_SEMANA = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];\n" +
    'function clavePlan(d, m){ return d + "|" + m; }\n' +
    'function volcarDiaActual(){}\n' +
    // LAS DOS, y no solo `generarPlan`: desde que la semana se arma en
    // dos viajes, el volcado al editor vive aparte en `volcarPlan` y se
    // llama una vez por viaje. Sacando solo la primera, la prueba
    // ejercitaba una llamada a una función que no existe.
    sacar('function diaCanonico(') + '\n' +
    // LAS DOS DE LA NOTA. `volcarPlan` dejó de ser independiente el día
    // que las respuestas de la hoja de armar empezaron a vivir en la
    // Nota: ahora, al pisarla con la que devuelve la IA, tiene que
    // conservar las líneas etiquetadas. Sin traerlas aquí, volcarPlan
    // reventaba a media función —y lo que reventó no fue la nota, fue
    // el reparto de las comidas, que va después. Un fallo de verdad
    // asomando por donde nadie lo esperaba.
    APP.slice(APP.indexOf('  var ETIQUETAS = {'),
              APP.indexOf('};', APP.indexOf('  var ETIQUETAS = {')) + 2) + '\n' +
    sacar('function notaSuelta(') + '\n' +
    sacar('function huellaTexto(') + '\n' +
    sacar('function comidaConCuenta(') + '\n' +
    sacar('function volcarPlan(') + '\n' +
    // `textoDeBoton` va de verdad: es quien le cambia el rótulo al botón
    // sin llevarse el <svg> por delante. Con un doble no se probaría nada.
    sacar('function textoDeBoton(') + '\n' +
    'function pintarBotonArmar(){}\n' +
    sacar('function generarPlan(semana){') + '\n' +
    'return {\n' +
    '  generar: function(s){ return generarPlan(s); },\n' +
    '  verComidas: function(){ return planComidas; },\n' +
    '  verKcal: function(){ return planKcal; },\n' +
    '  cambiarA: function(e){ planEditando = e; },\n' +
    '  cambiarDia: function(d){ planDia = d; },\n' +
    '};';

  const sbFetch = (ruta) => {
    const quien = /id=eq\.(\w+)/.exec(ruta);
    return Promise.resolve([ctx.perfiles[quien && quien[1]] || null].filter(Boolean));
  };
  const iaLlamar = (cuerpo) => {
    ctx.llamadas.push(cuerpo);
    // EL NOMBRE QUE DEVUELVE, CON EL DIA DENTRO CUANDO LE PIDEN UN TROZO.
    //  Antes devolvia 'Plan de ' + nombre, que es EXACTAMENTE lo que
    //  construye la app, asi que ninguna prueba podia distinguir quien lo
    //  habia puesto: una mutacion que tomara el de la IA pasaba sin que
    //  nadie se enterara. La IA de verdad devuelve «Plan de martes para
    //  Eduardo»; el falso ahora tambien.
    const losDias = (cuerpo.dias || []).join(' y ');
    const r = { nombre: losDias ? 'Plan de ' + losDias + ' para ' + cuerpo.nombre
                                : 'Plan QUE DEVUELVE LA IA de ' + cuerpo.nombre,
                nota: 'nota de ' + cuerpo.nombre,
                comidas: [{ dia: 'lunes', momento: 'desayuno', texto: 'de ' + cuerpo.nombre }] };
    return new Promise((res) => setTimeout(() => res(r), tardaLaIA));
  };

  // `juntarPorMomento` y `clavePlan` van DE VERDAD, sacadas de app.js:
  // son las que deciden qué cuenta como el mismo hueco, y un doble haría
  // que esta prueba midiera otra cosa.
  const trozoDe = (cab) => {
    const d = APP.slice(APP.indexOf(cab));
    return d.slice(0, d.indexOf('\n  }') + 4);
  };
  const ayudas = new Function(
    trozoDe('  function clavePlan(') + '\n' + trozoDe('  function juntarPorMomento(') +
    '; return { clavePlan: clavePlan, juntarPorMomento: juntarPorMomento };')();

  return new Function('__editando', '__comidas', '__dia', 'document', 'sesion',
    'sbFetch', 'iaLlamar', 'toast', 'traducirError', 'ponerDiaALosViejos',
    'pintarEditorComidas', 'juntarPorMomento', 'clavePlan',
    // Nuevo: el plan que se cae deja rastro en vez de perderse.
    'apuntarFallo', fuente)(
      { userId: 'ana', nombre: 'Ana', plan: null },
      (ctx.comidasYa || []).slice(), ctx.dia || 'Lunes',
      ctx.document, ctx.sesion,
      sbFetch, iaLlamar, ctx.toast, ctx.traducirError,
      ctx.ponerDiaALosViejos, ctx.pintarEditorComidas,
      ayudas.juntarPorMomento, ayudas.clavePlan, () => {});
}

const esperar = (ms = 40) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------
console.log('\nEl plan cae en el editor de quien se pidió');
{
  const ctx = montar();
  const api = preparar(ctx);
  api.generar(false);
  await esperar();

  ok(api.verComidas().length === 1 && /de Ana/.test(api.verComidas()[0].texto),
     'sus comidas se vuelcan', JSON.stringify(api.verComidas()));
  // EL NOMBRE NO, SI YA HABÍA UNO. Rearmar un día no es motivo para
  // renombrarle el plan ni para pisar la nota del entrenador.
  ok(ctx.campos.peNombre.value === 'Plan de Beto',
     'y armando UN DÍA no se le renombra el plan',
     'quedó: ' + ctx.campos.peNombre.value);
  ok(ctx.campos.peNota.value === 'sin cacahuate', 'ni se pisa su nota',
     'quedó: ' + ctx.campos.peNota.value);
  ok(ctx.llamadas[0] && ctx.llamadas[0].cliente === 'ana', 'y se pidió para Ana');
  ok(ctx.llamadas[0] && ctx.llamadas[0].calorias === 2315,
     'con sus calorías, sacadas de sus macros',
     'salió ' + (ctx.llamadas[0] || {}).calorias);
}

// ------------------------------------------------------------------
console.log('\n«Armar un día» escribe en el día que estás mirando');
{
  // EL FALLO: la respuesta de un día viene SIN `dia`, y lo que no trae día
  // se mandaba al lunes. Estando en el jueves, el plan salía escrito en el
  // lunes —encima de lo que hubiera— y el jueves se quedaba vacío.
  const ctx = montar();
  ctx.dia = 'Jueves';
  ctx.comidasYa = [
    { dia: 'Lunes',  momento: 'Desayuno', texto: 'lo del lunes' },
    { dia: 'Martes', momento: 'Comida',   texto: 'lo del martes' },
    { dia: 'Jueves', momento: 'Cena',     texto: 'lo viejo del jueves' },
  ];
  const api = preparar(ctx);
  api.generar(false);
  await esperar();

  const c = api.verComidas();
  ok(c.some((x) => x.dia === 'Jueves' && /de Ana/.test(x.texto)),
     'lo armado cae en el jueves', JSON.stringify(c));
  ok(!c.some((x) => x.dia === 'Lunes' && /de Ana/.test(x.texto)),
     'y no en el lunes', JSON.stringify(c));

  // Y NO SE LLEVA LA SEMANA POR DELANTE. `planComidas` se sustituía entera,
  // así que armar un día borraba los otros seis sin decir nada.
  ok(c.some((x) => x.dia === 'Lunes' && x.texto === 'lo del lunes'),
     'el lunes que ya estaba escrito sigue ahí', JSON.stringify(c));
  ok(c.some((x) => x.dia === 'Martes' && x.texto === 'lo del martes'),
     'y el martes también');
  ok(!c.some((x) => x.texto === 'lo viejo del jueves'),
     'pero lo que había ESE día se sustituye',
     'armar el jueves es rehacer el jueves: ' + JSON.stringify(c));
}

console.log('\nY armar la semana sí sustituye los siete días');
{
  const ctx = montar();
  ctx.dia = 'Jueves';
  ctx.comidasYa = [{ dia: 'Lunes', momento: 'Desayuno', texto: 'lo del lunes' }];
  const api = preparar(ctx);
  api.generar(true);
  await esperar();

  const c = api.verComidas();
  ok(!c.some((x) => x.texto === 'lo del lunes'),
     'lo de antes se va', 'es lo que se le pidió: ' + JSON.stringify(c));
  // EL DÍA, EN LA FORMA DE LA APP Y NO EN LA DEL MODELO. Aquí se esperaba
  // el «lunes» en minúscula tal cual venía, y eso ERA el fallo: el editor
  // pregunta por «Lunes», así que esa comida no se veía en ninguna parte.
  // Desde que la semana va en dos viajes era peor todavía: el filtro de
  // días no la reconocía y la borraba. `diaCanonico` la traduce al entrar.
  ok(c.length === 1 && c[0].dia === 'Lunes',
     'y queda lo que armó, con el día escrito como lo escribe la app',
     JSON.stringify(c));
  // AQUI SE ESPERABA «Plan de Ana», que es el nombre que devuelve la IA,
  // Y ESO ERA EL FALLO.
  //
  //  La semana va en viajes de dos días, y cada viaje devuelve su propio
  //  nombre: «Plan de martes para Eduardo», «Plan del miércoles…». Con la
  //  regla vieja ganaba el último viaje y el plan de una persona acababa
  //  llamándose como un día suelto. Pasó el 15 de diciembre y hubo que
  //  devolverle el nombre a mano por SQL.
  //
  //  El nombre del plan es de la PERSONA. Un trozo no lo toca; y si
  //  estaba vacío, lo pone la app con el nombre de quien tiene el plan
  //  delante —que aquí es Beto, no Ana—.
  ok(ctx.campos.peNombre.value === 'Plan de Beto',
     'y el plan se llama como su dueño, no como lo que devolvió un viaje',
     ctx.campos.peNombre.value);

  // SE REUTILIZA `ctx` A PROPOSITO, y los tres bloques de abajo lo dicen
  // de una vez: el `document` del montaje cierra sobre `ctx.campos`, asi
  // que un `{ ...ctx, campos: {...} }` deja los campos nuevos
  // DESCONECTADOS -nadie escribe en ellos- y la comprobacion pasa sola.
  // Escrito asi la primera vez, y pasaba sin probar nada.
  //
  // Y SE ESPERA DE VERDAD ENTRE BLOQUE Y BLOQUE. Armar la semana son
  // varios viajes; con una espera corta, un viaje del bloque anterior
  // aterriza DENTRO del siguiente y le escribe el nombre encima. Pasó, y
  // el fallo apuntaba al sitio equivocado. El dia suelto va primero,
  // que es un viaje solo y no deja cola.

  // ARMAR UN DIA SUELTO NO ES UN VIAJE: ahi si vale el nombre de la IA
  // cuando el plan no tiene ninguno. Es lo que hacia antes de esto y hay
  // que dejarlo igual; si no, quitarle el `semana` a la guardia pasaria
  // desapercibido.
  // Y SE VACIA LA COLA DEL BLOQUE DE ARRIBA ANTES DE EMPEZAR: ese armo
  // la semana y solo esperó lo de siempre, asi que sus ultimos viajes
  // caian aqui dentro. El fallo apuntaba a este bloque y no era suyo.
  await esperar(600);

  {
    ctx.campos.peNombre.value = '';
    preparar(ctx).generar(false);
    await esperar(300);
    ok(ctx.campos.peNombre.value === 'Plan QUE DEVUELVE LA IA de Ana',
       'armar un d\u00eda suelto en un plan sin nombre s\u00ed toma el de la IA',
       ctx.campos.peNombre.value);
  }

  // UN PLAN SIN NOMBRE: LO PONE LA APP, no el viaje.
  {
    ctx.campos.peNombre.value = '';
    preparar(ctx).generar(true);
    await esperar(600);
    ok(ctx.campos.peNombre.value === 'Plan de Ana',
       'un plan sin nombre lo nombra la app, con el due\u00f1o',
       ctx.campos.peNombre.value);
    ok(!/lunes|martes|mi\u00e9rcoles|jueves|viernes/i.test(ctx.campos.peNombre.value),
       'y nunca con un d\u00eda dentro',
       'un viaje devuelve \u00abPlan de lunes y martes para Ana\u00bb: ' +
       ctx.campos.peNombre.value);
  }

  // Y REARMAR LA SEMANA NO LE PISA EL NOMBRE QUE YA TENIA. Es el caso de
  // verdad: el plan existe, se le arma la semana otra vez, y el nombre
  // que le puso el entrenador tiene que seguir ahi.
  {
    ctx.campos.peNombre.value = 'El plan bueno de Ana';
    preparar(ctx).generar(true);
    await esperar(600);
    ok(ctx.campos.peNombre.value === 'El plan bueno de Ana',
       'y rearmar la semana no le pisa el nombre que ya ten\u00eda',
       ctx.campos.peNombre.value);
  }

}

console.log('\nY si te vas a otra persona mientras llega, NO se escribe encima');
{
  const ctx = montar();
  const api = preparar(ctx, { tardaLaIA: 30 });
  api.generar(false);
  // El entrenador se va y abre el plan de Beto antes de que conteste la IA.
  api.cambiarA({ userId: 'beto', nombre: 'Beto', plan: null });
  ctx.campos.peNombre.value = 'Plan de Beto';
  ctx.campos.peNota.value = 'sin cacahuate';
  await esperar(80);

  ok(ctx.campos.peNombre.value === 'Plan de Beto',
     'el nombre de Beto se queda',
     'quedó «' + ctx.campos.peNombre.value + '»: y al guardar, `peGuardar` ' +
     'usa `planEditando.userId` —Beto— así que el plan de Ana se escribiría ' +
     'en la ficha de Beto, con su nombre y sus comidas, diciendo «Plan ' +
     'guardado»');
  ok(ctx.campos.peNota.value === 'sin cacahuate', 'y su nota también');
  ok(api.verComidas().length === 0, 'y sus comidas no se sustituyen',
     JSON.stringify(api.verComidas()));

  // Y LA PETICIÓN NO SE MEZCLA. Esto salió al escribir la prueba: el perfil
  // se pide con el id del momento del clic, pero `cliente` y `nombre` se
  // leían DESPUÉS, ya dentro del `then`. Cambiar de persona en medio mandaba
  // los macros de Ana con el nombre de Beto y —peor— con las llaves de IA
  // de Beto, que es lo que decide si esa consulta se puede hacer y a quién
  // se le cobra.
  const c = ctx.llamadas[0];
  ok(c && c.cliente === 'ana', 'se pidió para Ana, que es a quien se le dio',
     'salió para «' + (c || {}).cliente + '»');
  ok(c && c.nombre === 'Ana', 'y con su nombre',
     'salió «' + (c || {}).nombre + '»: el nombre y las calorías tienen que ' +
     'ser de la misma persona');
  ok(c && c.calorias === 2315, 'y con SUS calorías, no las de la otra',
     'salió ' + (c || {}).calorias + ' (Ana 2315, Beto 1940)');
}

console.log('\nY armar UN DÍA cae en el día que se pidió, no en el que se mira al llegar');
{
  const ctx = montar();
  ctx.dia = 'Jueves';
  const api = preparar(ctx, { tardaLaIA: 20 });
  api.generar(false);
  api.generar(false);                    // dos toques: uno solo se cobra
  api.cambiarDia('Viernes');
  await esperar(80);
  ok(api.verComidas().length === 1 && api.verComidas()[0].dia === 'Jueves',
     'se miró el viernes mientras tanto y lo del jueves sigue en el jueves',
     JSON.stringify(api.verComidas()));
  ok(ctx.llamadas.length === 1, 'y el segundo toque no gasta otra consulta');
}

console.log('\nY si se cierra el editor del todo, tampoco');
{
  const ctx = montar();
  const api = preparar(ctx, { tardaLaIA: 30 });
  api.generar(false);
  api.cambiarA(null);                    // se sale de la pantalla
  ctx.campos.peNombre.value = '(vacío)';
  await esperar(80);
  ok(ctx.campos.peNombre.value === '(vacío)', 'no se escribe en un editor cerrado',
     'quedó: ' + ctx.campos.peNombre.value);
}

console.log('\nY el botón se restaura pase lo que pase');
{
  const ctx = montar();
  const api = preparar(ctx, { tardaLaIA: 20 });
  api.generar(false);
  ok(ctx.campos.peGenerar.disabled === true, 'se apaga mientras piensa');
  api.cambiarA({ userId: 'beto', nombre: 'Beto', plan: null });
  await esperar(60);
  ok(ctx.campos.peGenerar.disabled === false, 'y se enciende aunque se cambie de persona',
     'si no, el botón se queda muerto y hay que recargar');
  ok(ctx.campos.peGenerar.textContent === 'Que lo arme la IA',
     'con su texto de siempre');
}

console.log('\nY sin macros calculados se dice, no se pide un plan a ciegas');
{
  const ctx = montar();
  ctx.perfiles.ana = null;
  const api = preparar(ctx);
  api.generar(false);
  await esperar();
  ok(ctx.llamadas.length === 0, 'no se llama a la IA',
     'un plan sin sus calorías no cuadra con nada de lo que la app le pide');
  ok(/macros/i.test(ctx.avisos.join(' ')), 'y se explica por qué',
     JSON.stringify(ctx.avisos));
  ok(ctx.campos.peGenerar.disabled === false, 'y el botón vuelve');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
