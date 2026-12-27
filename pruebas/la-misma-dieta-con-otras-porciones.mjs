// Que dos personas coman lo mismo en la misma mesa, cada una con su
// cantidad.
//
// Su papá come 2.236 y su mamá 1.900. Escribir el plan dos veces es
// escribir dos menús distintos sin querer: la cena de uno acaba siendo
// pescado y la del otro pollo, y entonces hay que cocinar dos veces.
//
// Así que el plan se escribe UNA vez y se copia. Lo que cambia en la
// copia son las cantidades, nada más:
//
//     Lety (1900)   Desayuno: 2 huevos, 1 pan integral, café
//     Eduardo (2236) Desayuno: 3 huevos, 2 panes integrales, café
//
// LAS CANTIDADES VIVEN DENTRO DEL TEXTO, así que no se pueden escalar
// con una multiplicación: «150 g de pollo» se reescribe a «180 g», y
// «2 huevos» a «3» — no a «2,4 huevos». Por eso la copia la hace el
// modelo y no una cuenta.
//
// LO QUE ESTA PRUEBA DEFIENDE, que es donde esto se rompe:
//
//  1. Que se manden los macros DE QUIEN RECIBE, no los de quien los
//     tiene escritos. Con los del origen, la «copia» sale idéntica y
//     nadie se da cuenta hasta que la báscula no se mueve.
//  2. Que se le diga al modelo que NO cambie el menú. Sin esa regla
//     escribe otro plan con las calorías pedidas, que es justo lo que
//     se quiere evitar: la gracia es comer lo mismo.
//  3. Que el editor quede apuntando a la persona que RECIBE antes de
//     guardar. Si se queda en la de origen, guardar le pisa su propio
//     plan con las porciones del otro.
//  4. Y que abrir el editor de otra persona no apile otra pantalla
//     encima: se sale una vez, no dos.

import { readFileSync } from 'node:fs';
import { botonFalso } from './_boton-falso.mjs';
import { stripTypeScriptTypes } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8');
const FN = readFileSync(join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

const LIMPIO = APP.replace(/^\s*\/\/.*$/gm, '');
const FN_LIMPIO = FN.replace(/^\s*\/\/.*$/gm, '');
function fn(cabecera, texto) {
  const L = texto || LIMPIO;
  const i = L.indexOf(cabecera);
  if (i < 0) return null;
  let n = 0;
  for (let j = L.indexOf('{', i); j < L.length; j++) {
    if (L[j] === '{') n++;
    else if (L[j] === '}') { n--; if (!n) return L.slice(i, j + 1); }
  }
  return null;
}

// La huella de un texto, de la funcion de verdad: la usan dos bloques
// distintos de este fichero, asi que vive aqui y no dentro de uno.
const huella = new Function(fn('function huellaTexto(') + '; return huellaTexto;')();

// ------------------------------------------------------------------
console.log('\nEl botón está donde se escribe el plan');
{
  ok(/id="peCopiar"/.test(HTML), 'hay un botón para copiar a otra persona',
     'va en el editor del plan, al lado de «Armar la semana»');
  ok(/peCopiar/.test(LIMPIO), 'y la app lo escucha');
  ok(/id="copiarSheet"/.test(HTML) && /id="copiarLista"/.test(HTML),
     'y hay una hoja para elegir a quién cuando hay varios');
}

// ------------------------------------------------------------------
console.log('\nY solo se ofrece cuando hay a quién');
{
  const partes = [fn('function otrosClientes('), fn('function pintarBotonCopiar(')];
  if (partes.some((p) => !p)) {
    ok(false, 'existen `otrosClientes` y `pintarBotonCopiar`');
  } else {
    const correr = (lista, yo) => {
      let oculto = null;
      new Function('PLAN_CLIENTES', 'planEditando', 'document',
        partes.join('\n') + '; return { otros: otrosClientes, pinta: pintarBotonCopiar };'
      )(lista, { userId: yo },
        { getElementById: () => ({ set hidden(v) { oculto = v; } }) }).pinta();
      return oculto;
    };
    const dos = [{ id: 'mama', nombre: 'Leticia' }, { id: 'papa', nombre: 'Eduardo' }];

    ok(correr(dos, 'mama') === false,
       'con otra persona inscrita, el botón se ve');
    ok(correr([{ id: 'mama', nombre: 'Leticia' }], 'mama') === true,
       'y con uno solo —el que estás editando— se esconde',
       'un botón que al tocarlo dice «no tienes a nadie» es un botón que sobra');
    ok(correr([], null) === true, 'y sin clientes también');

    // NO A SÍ MISMO. Copiarse el plan encima con «sus» porciones es
    // rearmarlo por el camino largo, y pagando una consulta.
    const soloYo = new Function('PLAN_CLIENTES', 'planEditando',
      fn('function otrosClientes(') + '; return otrosClientes;'
    )(dos, { userId: 'mama' })();
    ok(soloYo.length === 1 && soloYo[0].id === 'papa',
       'y uno no se sale a sí mismo en la lista',
       JSON.stringify(soloYo.map((c) => c.id)));
  }
}

// ------------------------------------------------------------------
console.log('\nY abrirlo desde fuera sí navega');
{
  const abrir = fn('function abrirEditorPlan(');
  ok(abrir && /goto\('planedit', true\)/.test(abrir),
     '`abrirEditorPlan` lleva a la pantalla del editor',
     'si se queda solo en preparar, tocar «Escribir su plan» en la ficha de ' +
     'alguien\n         no abre nada y parece que el botón está muerto');
}

// ------------------------------------------------------------------
console.log('\nY se mandan los macros de QUIEN RECIBE');
{
  // `diaCanonico` va pegada delante: `copiarPlanA` la usa para traducir
  // el día que escribe el modelo al que entiende el editor.
  // Y `textoDeBoton`, que es quien le cambia el rótulo al botón de copiar
  // sin llevarse su <svg> por delante.
  const copiar = fn('function diaCanonico(') + '\n' +
                 fn('function textoDeBoton(') + '\n' +
                 fn('function copiarPlanA(');
  if (!copiar) {
    ok(false, 'existe `copiarPlanA`',
       'sin ella no hay copia: el plan se escribe dos veces a mano');
  } else {
    // El cuerpo que se le manda al asistente, ejecutado con dos personas
    // de verdad: los números de su mamá y los de su papá.
    const pedidos = [];
    const correr = new Function(
      'planEditando', 'leerEditorPlan', 'sbMetricas', 'iaLlamar', 'toast',
      'traducirError', 'prepararEditorPlan', 'juntarPorMomento', 'clavePlan',
      'document', 'sesion', 'pintarEditorComidas',
      // Las dos que pide desde que la copia va en dos viajes: con qué
      // días cuenta, y dónde apunta si se cae a medias.
      'DIAS_SEMANA', 'apuntarFallo',
      copiar + '; return copiarPlanA;');

    const comidasDeLety = [
      { dia: 'Lunes', momento: 'Desayuno', texto: '2 huevos, 1 pan integral, café' },
      { dia: 'Lunes', momento: 'Comida', texto: '150 g de pollo, 1 taza de arroz' },
    ];
    correr(
      { userId: 'lety', nombre: 'Leticia', cargado: true },
      () => comidasDeLety,
      // Los de su papá: 2.236 cal.
      () => Promise.resolve({ meta_p: 156, meta_c: 250, meta_g: 68 }),
      (cuerpo) => { pedidos.push(cuerpo); return new Promise(() => {}); },
      () => {}, (e) => String(e), () => {}, (x) => x, (d, m) => d + '|' + m,
      // El doble del botón imita al DOM —con <svg> e hijos de verdad—:
      // `textoDeBoton` le toca el nodo de texto, no el `textContent`.
      { getElementById: () => Object.assign(botonFalso(''), { value: '' }),
        createTextNode: (v) => ({ nodeType: 3, nodeValue: String(v) }) },
      { user: { id: 'yo' } }, () => {},
      ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'], () => {},
    )({ id: 'papa', nombre: 'Eduardo' });

    // Los macros del destino se piden a la red, así que la llamada al
    // asistente va un tic después. Sin esperar, aquí no hay nada todavía.
    await new Promise((r) => setTimeout(r, 30));

    const p = pedidos[0];
    ok(p, 'se llama al asistente', 'no se mandó nada');
    ok(p && p.accion === 'plan', 'con la acción del plan', JSON.stringify(p && p.accion));
    ok(p && p.calorias === 2236,
       'y con las calorías de quien RECIBE, no las de quien lo tiene escrito',
       'mandó ' + (p && p.calorias) + '. Con las del origen (1900) la copia sale ' +
       'idéntica\n         y nadie se entera hasta que la báscula no se mueve');
    ok(p && p.proteina === 156 && p.carbos === 250 && p.grasas === 68,
       'con sus tres macros', JSON.stringify(p && { P: p.proteina, C: p.carbos, G: p.grasas }));
    ok(p && Array.isArray(p.copiar) && p.copiar.length === 2,
       'y las comidas que hay que copiar', JSON.stringify(p && p.copiar));
    ok(p && p.copiar && /pan integral/.test(JSON.stringify(p.copiar)),
       'con su texto entero, que es donde viven las cantidades');
    ok(p && p.cliente === 'papa', 'y dirigido a quien recibe', JSON.stringify(p && p.cliente));
  }
}

// ------------------------------------------------------------------
// La función de verdad, corriendo, con la respuesta del modelo que se le
// pase. Devuelve lo que quedó en memoria y lo que quedó en los campos.
//
// ESTE ES EL AGUJERO QUE DEJÓ PASAR EL FALLO. La comprobación de arriba
// mira lo que se MANDA y deja la respuesta sin resolver, así que nunca
// ejercitó la mitad de la función que coloca las comidas. Se copió un
// plan de verdad, el editor cambió a la otra persona… y las comidas
// llegaron vacías.
async function copiaDeVerdad(respuesta, deOrigen, notaEnPantalla) {
  // `diaCanonico` va pegada delante: `copiarPlanA` la usa para traducir
  // el día que escribe el modelo al que entiende el editor.
  // Y `textoDeBoton`, que es quien le cambia el rótulo al botón de copiar
  // sin llevarse su <svg> por delante.
  const copiar = fn('function diaCanonico(') + '\n' +
                 fn('function textoDeBoton(') + '\n' +
                 fn('function huellaTexto(') + '\n' +
                 fn('function comidaConCuenta(') + '\n' +
                 fn('function copiarPlanA(');
  const correr = new Function(
    'planEditando', 'leerEditorPlan', 'sbMetricas', 'iaLlamar', 'toast',
    'traducirError', 'prepararEditorPlan', 'juntarPorMomento', 'clavePlan',
    'document', 'sesion', 'pintarEditorComidas', 'escapar', 'DIAS_SEMANA',
    'apuntarFallo',
    'var planComidas = [], planKcal = {}, planDia = null;\n' +
    copiar + ';\n' +
    'return { copiar: copiarPlanA, ver: function(){ return ' +
    '{ comidas: planComidas, kcal: planKcal, dia: planDia }; } };');

  const campos = {};
  // Los campos imitan al DOM: `textoDeBoton` le toca el nodo de texto al
  // botón y no su `textContent`, para no llevarse el <svg> por delante.
  const caja = (id) => (campos[id] = campos[id] ||
    Object.assign(botonFalso(''), { value: '', innerHTML: '' }));
  // La nota del plan de ORIGEN, que es la que estaba en pantalla cuando
  // se pulsó «copiar».
  if (notaEnPantalla) caja('peNota').value = notaEnPantalla;
  const pedido = {};
  const estado = correr(
    { userId: 'mama', nombre: 'Leticia', cargado: true },
    () => (deOrigen ||
           [{ dia: 'Lunes', momento: 'Desayuno', texto: 'avena y 2 huevos' }]),
    () => Promise.resolve({ meta_p: 156, meta_c: 250, meta_g: 68 }),
    (cuerpo) => { Object.assign(pedido, cuerpo); return Promise.resolve(respuesta); },
    () => {}, (e) => String(e),
    // El doble hace lo que hace el de verdad: vaciar antes de llenar, y
    // dejar el día en blanco como lo deja `prepararEditorPlan`.
    () => {},
    (x) => x, (d, m) => (d || '') + '|' + m,
    { getElementById: caja,
      createTextNode: (v) => ({ nodeType: 3, nodeValue: String(v) }) },
    { user: { id: 'yo' } }, () => {}, (t) => t,
    ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'], () => {});
  estado.copiar({ id: 'papa', nombre: 'Eduardo', correo: 'papa@ejemplo.com' });
  await new Promise((r) => setTimeout(r, 40));
  return { v: estado.ver(), campos, pedido };
}

// ------------------------------------------------------------------
console.log('\nY lo que VUELVE acaba en el editor');
{
  const { v, campos } = await copiaDeVerdad({
    nombre: 'Plan de Eduardo',
    comidas: [
      { dia: 'Lunes', momento: 'Desayuno', texto: 'avena y 3 huevos', kcal: 640 },
      // Sin día: tiene que caer en el lunes, no perderse.
      { momento: 'Cena', texto: '180 g de pescado', kcal: 520 },
    ],
  });

  ok(v.comidas.length === 2, 'las comidas de la respuesta acaban en el plan',
     'esto es lo que se veía vacío en pantalla: ' + JSON.stringify(v.comidas));
  ok(v.comidas.some((c) => /3 huevos/.test(c.texto || '')),
     'con el texto reescrito, no el de origen',
     JSON.stringify(v.comidas.map((c) => c.texto)));
  ok(v.comidas.every((c) => c.dia === 'Lunes'),
     'y una comida sin día cae en el lunes en vez de perderse',
     JSON.stringify(v.comidas.map((c) => c.dia)));
  // ESTA REGLA CAMBIÓ EL 21-DIC. Decía «la cuenta no viaja pegada a la
  // comida», y el motivo era que el texto se reescribe y el número le
  // sobreviviría. Pero borrarla dejaba `avisoDeHoyContraElPlan` sin
  // poder salir nunca: pedía la cuenta de las cuatro comidas del día y
  // no había ninguna en ningún plan guardado.
  //
  // Ahora viaja ATADA A LA HUELLA DE SU TEXTO, así que un texto
  // reescrito la invalida sola. Y aquí importa el doble: al copiarle el
  // plan a otra persona, las cantidades cambian, o sea que el texto
  // cambia, o sea que la cuenta tiene que ser la SUYA y no la de aquel
  // de quien se copió.
  ok(v.comidas.every((c) => c.kcal != null && c.kcal_de != null),
     'la cuenta viaja pegada a la comida, y siempre con su huella',
     JSON.stringify(v.comidas));
  ok(v.comidas.every((c) => c.kcal_de === huella(c.texto)),
     'y la huella es la del texto REESCRITO, el suyo, no la del original',
     'si casara con el texto de origen, la cuenta que se le enseñaría a ' +
     'esta persona sería la ración de la otra');
  ok(v.kcal['Lunes|Desayuno'] === 640 && v.kcal['Lunes|Cena'] === 520,
     'sino en su tabla aparte', JSON.stringify(v.kcal));
  ok(campos.peNombre && campos.peNombre.value === 'Plan de Eduardo',
     'y el nombre del plan queda puesto', JSON.stringify(campos.peNombre));

  // Y SE DICE EN PANTALLA QUE AÚN NO ESTÁ GUARDADO. «Copiar» suena a
  // hecho; el aviso de abajo se va solo y la primera vez nadie lo vio.
  ok(campos.peMetas && /Guardar plan/.test(campos.peMetas.innerHTML),
     'y en la pantalla queda dicho que falta guardar',
     'salió: ' + JSON.stringify(campos.peMetas && campos.peMetas.innerHTML));

  ok(v.dia === 'Lunes', 'y el editor se queda en el día que tiene la comida');
}

// ------------------------------------------------------------------
console.log('\nY el editor no se abre en un día vacío');
{
  // COPIAR VA POR EL CAMINO DE SEMANA COMPLETA —el esquema de semana es
  // el único que lleva el día dentro—, así que el modelo coloca las
  // comidas en los días que quiere. Si no pone ninguna en lunes, el
  // editor abría en un lunes en blanco con el plan entero esperando dos
  // pestañas más allá, y lo que se ve es «la copia no funcionó».
  const { v } = await copiaDeVerdad({
    nombre: 'Plan de Eduardo',
    comidas: [
      { dia: 'Miércoles', momento: 'Comida', texto: '200 g de pollo', kcal: 700 },
      { dia: 'Jueves', momento: 'Cena', texto: '180 g de pescado', kcal: 520 },
    ],
  });

  ok(v.comidas.length === 2, 'las comidas llegan aunque no sean del lunes',
     JSON.stringify(v.comidas));
  ok(v.dia === 'Miércoles',
     'y el editor abre en el primer día que tiene comida',
     'abrió en ' + JSON.stringify(v.dia) + '. En lunes no hay nada escrito: ' +
     'la pantalla\n         sale vacía y parece que la copia se perdió');
}

// ------------------------------------------------------------------
console.log('\nY la nota del plan viaja con la copia');
{
  // DONDE VIVE «ES QUE NO COCINA». La nota del plan es lo único que el
  // entrenador escribe a mano sobre cómo tiene que ser la comida, y es
  // lo que se le manda al modelo como `gustos`. Copiar se la dejaba
  // atrás: el plan de origen salía sencillo y la copia salía elaborada,
  // partiendo de las mismas comidas.
  const { pedido } = await copiaDeVerdad(
    { nombre: 'Plan de Eduardo',
      comidas: [{ dia: 'Lunes', momento: 'Cena', texto: 'pescado', kcal: 500 }] },
    null,
    '  Comida sencilla, nada elaborado.  ');

  ok(/Comida sencilla/.test(pedido.gustos || ''),
     'lo que el entrenador escribió a mano llega a la copia',
     'salió: ' + JSON.stringify(pedido.gustos));
  ok((pedido.gustos || '').trim() === (pedido.gustos || ''),
     'y sin los espacios de alrededor');

  // Y SE LEE ANTES DE VACIAR EL CAMPO. `prepararEditorPlan` pone
  // `peNota.value = ''` para la persona que recibe; leerla después de
  // eso mandaría siempre la cadena vacía y nadie lo notaría, porque un
  // plan sin nota también sale bien.
  const f = fn('function copiarPlanA(');
  const iNota = f.indexOf('peNota');
  const iPreparar = f.indexOf('prepararEditorPlan(');
  ok(iNota > 0 && iPreparar > 0 && iNota < iPreparar,
     'leída antes de que se vacíe el editor para la otra persona',
     'peNota en ' + iNota + ', prepararEditorPlan en ' + iPreparar);
}

// ------------------------------------------------------------------
console.log('\nY si no vuelve nada, no se pisa a nadie');
{
  // Una respuesta sin comidas no puede dejar el editor de la otra
  // persona en blanco y listo para guardar encima de su plan.
  let reventó = false;
  try {
    const { v } = await copiaDeVerdad({ nombre: 'Plan de Eduardo', comidas: [] });
    ok(v.comidas.length === 0, 'sin comidas no se escribe nada en el plan',
       JSON.stringify(v.comidas));
  } catch (e) { reventó = true; }
  ok(!reventó, 'y no se cae por el camino');

  const f = fn('function copiarPlanA(');
  ok(/No devolvió comidas/.test(f || ''),
     'y se dice en voz alta en vez de callarlo');
}

// ------------------------------------------------------------------
console.log('\nY se sabe a QUIÉN se le copia');
{
  const manejador = LIMPIO.slice(LIMPIO.indexOf('function elegirYCopiar('));
  const hasta = manejador.slice(0, manejador.indexOf('\n  }\n'));
  ok(/otros\[0\]\.correo/.test(hasta),
     'con una sola persona, la pregunta lleva su correo',
     'en esta casa hay dos Eduardo: el nombre solo no dice a quién');
  ok(/Guardar plan/.test(hasta),
     'y avisa de que después hay que guardar');
}

// ------------------------------------------------------------------
console.log('\nY el plan que se carga nunca es uno archivado');
{
  const f = fn('function sbPlanDe(');
  ok(f && /archivado_en=is\.null/.test(f),
     '`sbPlanDe` deja fuera los archivados',
     'un plan archivado conserva `activo=true`, y a quien puede verlos esta ' +
     'consulta le\n         devolvía el del cajón: el editor creía que esa ' +
     'persona ya tiene plan y al\n         guardar hacía PATCH sobre la fila ' +
     'archivada en vez de crear la nueva');
}

// ------------------------------------------------------------------
console.log('\nY el editor pasa a ser el de quien recibe');
{
  ok(fn('function prepararEditorPlan('),
     'el editor se puede preparar sin navegar',
     'copiando ya estamos dentro: volver a navegar apila otra pantalla y ' +
     'hay que salir dos veces');
  const abrir = fn('function abrirEditorPlan(');
  ok(abrir && /prepararEditorPlan\(/.test(abrir),
     'y abrirlo desde fuera usa lo mismo',
     'dos copias de esta preparación se separan en cuanto alguien toque una');

  // `diaCanonico` va pegada delante: `copiarPlanA` la usa para traducir
  // el día que escribe el modelo al que entiende el editor.
  // Y `textoDeBoton`, que es quien le cambia el rótulo al botón de copiar
  // sin llevarse su <svg> por delante.
  const copiar = fn('function diaCanonico(') + '\n' +
                 fn('function textoDeBoton(') + '\n' +
                 fn('function huellaTexto(') + '\n' +
                 fn('function comidaConCuenta(') + '\n' +
                 fn('function copiarPlanA(');
  ok(copiar && /prepararEditorPlan\(/.test(copiar),
     'y al copiar se apunta a la persona que recibe ANTES de guardar',
     'si el editor se queda en la de origen, «Guardar» le pisa su propio plan ' +
     'con\n         las porciones del otro');
  ok(copiar && !/goto\(/.test(copiar),
     'y no se apila otra pantalla encima');
}

// ------------------------------------------------------------------
console.log('\nY al modelo se le dice que NO cambie el menú');
{
  // El `if (accion === 'plan') {` del cuerpo, no el de la tabla de llaves
  // que hay cuatrocientas líneas antes y solo elige el nombre del permiso.
  const i = FN_LIMPIO.indexOf("if (accion === 'plan') {");
  const bloque = i < 0 ? '' : FN_LIMPIO.slice(i, FN_LIMPIO.indexOf("if (accion === 'cliente')", i));
  ok(bloque.length > 500, 'se encuentra el bloque del plan en la función',
     bloque.length + ' caracteres');
  // EJECUTADO, no leído. Lo que importa es el mensaje que sale hacia el
  // modelo, y eso solo se ve corriéndolo: un `cuerpo.copiar` escrito en
  // una línea muerta pasaría cualquier comprobación de texto.
  // ASÍNCRONO, y no es un detalle del banco de pruebas: antes de hablar
  // con el modelo, el bloque va a la base a leer lo que se sabe de esa
  // persona. Leer `visto` sin esperar devolvía null siempre.
  const pedido = async (cuerpo, memoria) => {
    let visto = null;
    const ia = { messages: { stream: (p) => { visto = p; return {
      finalMessage: () => Promise.resolve({}) }; } } };
    // La base, de mentira: devuelve las notas que se le pidan y apunta a
    // quién se las pidieron, que es lo que de verdad hay que comprobar.
    const pedidoA = {};
    const admin = { from: (t) => ({ select: () => ({
      eq: (col, v) => { pedidoA[t] = v; return {
        maybeSingle: () => Promise.resolve({ data: { memoria_ia: memoria || null } }),
      }; },
    }) }) };
    // Envuelto antes de quitarle los tipos: el bloque tiene `return` de
    // primer nivel y `await`, y suelto no es un módulo válido.
    const js = stripTypeScriptTypes(
      ['momentosPedidos', 'soloEsosMomentos', 'textoDeMomentos'].map((n) => {
        const a = FN_LIMPIO.indexOf('function ' + n);
        return FN_LIMPIO.slice(a, FN_LIMPIO.indexOf('\n}', a) + 2);
      }).join('\n') +
      "\nconst DIAS = ['Lunes'];\nasync function corre(){\n" + bloque + '\n}', { mode: 'strip' });
    const esq = { properties: { comidas: { items: { properties: { momento: {
      enum: ['Desayuno', 'Comida', 'Cena', 'Snack'] } } } } } };
    await new Function('ia', 'cuerpo', 'perfil', 'MODELO', 'SISTEMA_PLAN', 'comoHablarle',
      'ESQUEMA_PLAN', 'ESQUEMA_PLAN_DIA', 'json', 'leerJson', 'quedan', 'unaLinea',
      // `textoDeSalud` tambien: el plan le dice al modelo lo que esa
      // persona tiene, y su propia prueba es `la-ia-sabe-lo-que-tiene`.
      // Aqui basta con que exista para que el bloque corra.
      // Y `comidasQueLaAppConoce`, que desde hoy le pone delante al
      // modelo el catálogo y la despensa. Aquí va vacía A PROPÓSITO:
      // esto prueba la rama de COPIAR un plan a otra persona, que no
      // elige comida sino que reescala cantidades, y donde esa lista ni
      // se usa. Lo que esa función hace de verdad lo prueba
      // `la-ia-ve-lo-que-la-app-conoce`, ejecutándola.
      'accion', 'admin', 'userId', 'textoDeSalud', 'comidasQueLaAppConoce',
      js + '; return corre();')(
      ia, cuerpo, null, 'm', 'SIS', () => '', esq, esq,
      () => ({}), () => ({}), 5,
      (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n),
      'plan', admin, 'el-entrenador', () => '', async () => '');
    return { texto: visto && visto.messages[0].content, leidasDe: pedidoA.profiles,
      momentos: visto && visto.output_config.format.schema.properties.comidas.items.properties.momento.enum.join() };
  };

  // CUÁNTAS VECES QUIERE COMER llega al modelo, y al copiar no estorba.
  {
    const base = { calorias: 2000, proteina: 150, carbos: 180, grasas: 70, nombre: 'Ana', gustos: 'Comidas al día: 2 (comida y cena)' };
    const dos = await pedido({ ...base, semana: true, dias: ['Lunes'] });
    ok(/COME 2 VECES AL DÍA/.test(dos.texto) && dos.momentos === 'Comida,Cena',
       'pidiendo dos comidas, el modelo solo puede escribir esas dos', dos.momentos);
    const uno = await pedido({ ...base, semana: false });
    ok(uno.momentos === 'Comida,Cena', 'también al armar un solo día', uno.momentos);
    const nada = await pedido({ ...base, gustos: '', semana: false });
    ok(/Añade un snack solo si hace falta/.test(nada.texto) && /Snack/.test(nada.momentos), 'y sin pedirlo, como siempre');
    const copia = await pedido({ ...base, copiar: [{ dia: 'Lunes', momento: 'Desayuno', texto: 'Avena' }] });
    ok(/Desayuno/.test(copia.momentos), 'copiando mandan las comidas del plan copiado', copia.momentos);
  }

  const COMIDAS = [
    { dia: 'Lunes', momento: 'Desayuno', texto: '2 huevos, 1 pan integral, café' },
    { dia: 'Lunes', momento: 'Cena', texto: '150 g de pescado, ensalada' },
  ];
  const { texto: copia, leidasDe } = await pedido(
    { calorias: 2236, proteina: 156, carbos: 250, grasas: 68,
      nombre: 'Eduardo', cliente: 'el-papa', copiar: COMIDAS },
    'No cocina. Le cuesta masticar la carne dura.');

  ok(copia && /2 huevos, 1 pan integral, caf/.test(copia),
     'el mensaje lleva las comidas tal cual',
     'sin ellas el modelo no tiene qué copiar: ' + String(copia).slice(0, 160));
  ok(copia && /150 g de pescado/.test(copia) && /Cena/.test(copia),
     'las dos, con su día y su momento');
  ok(copia && /2236/.test(copia) && /156/.test(copia) && /250/.test(copia) && /68/.test(copia),
     'y los macros de quien recibe');
  ok(copia && /MISMOS ALIMENTOS/i.test(copia),
     'se le pide que sean los mismos alimentos',
     'es la única regla que hace que esto sirva: comer lo mismo en la misma mesa');
  ok(copia && /solo las cantidades|cambian son las\s*cantidades|únic[oa] que cambia/i.test(copia),
     'y que lo único que cambie sean las cantidades');
  ok(copia && /no bajes su\s*proteína|proteína por debajo/i.test(copia),
     'y que a quien come menos no se le recorte la proteína',
     'es lo primero que un modelo quita para bajar calorías, y es lo último ' +
     'que\n         debería quitar');

  // Y LO QUE SE SABE DE ÉL VIAJA CON LA COPIA. Esto es lo que hace que
  // «hazle la comida sencilla» se diga UNA vez y valga siempre, en vez de
  // tener que escribirlo a mano cada vez que se le arma o se le copia un
  // plan. El plan era la única acción de toda la app que no lo leía.
  ok(copia && /No cocina/.test(copia),
     'y lo que el asistente sabe de esa persona también va en la copia',
     'salió: ' + String(copia).slice(-400));
  ok(leidasDe === 'el-papa',
     'leído de la ficha de QUIEN RECIBE, no de la del entrenador',
     'se leyó la de ' + JSON.stringify(leidasDe) + '. Con la del entrenador, su ' +
     'cliente\n         comería según los gustos de otro');

  // Y SIN `copiar`, el plan de siempre no cambia ni una coma.
  const { texto: normal } = await pedido(
    { calorias: 1900, proteina: 170, carbos: 179, grasas: 56,
      nombre: 'Leticia', semana: true });
  ok(normal && /Arma un plan de UNA SEMANA COMPLETA/.test(normal),
     'y armar un plan desde cero sigue igual',
     'esto es un añadido, no un reemplazo: ' + String(normal).slice(0, 120));
  ok(normal && !/MISMOS ALIMENTOS/i.test(normal),
     'sin las reglas de la copia pegadas detrás');

  // Y sin notas, el mensaje no lleva un encabezado vacío colgando.
  const { texto: pelado } = await pedido(
    { calorias: 1900, proteina: 170, carbos: 179, grasas: 56, nombre: 'Leticia' });
  ok(pelado && !/Lo que ya se sabe/.test(pelado),
     'y quien no tiene notas no paga tokens por un hueco',
     String(pelado).slice(-200));
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exitCode = fallan ? 1 : 0;
