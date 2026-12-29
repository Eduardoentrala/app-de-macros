// El plan decía qué comer y el diario no se enteraba.
//
// Las dos pantallas vivían separadas: «Tu plan» dice, palabra por
// palabra, lo que esa persona va a comer, y apuntarlo significaba
// teclearlo otra vez, comida a comida, todos los días.
//
// Y DE ESO DEPENDE TODO LO DEMÁS. El cierre del lunes solo ajusta con
// cuatro días apuntados y dos pesajes (`hayMaterial`, en la función), y
// el gasto medido —lo único que no sale de una fórmula de población—
// necesita tres semanas de cinco días. Quien no apunta se queda
// congelado en las calorías que le calcularon el día que se registró,
// por muchos meses que pase. Medido en la base: de todas las cuentas,
// solo dos tenían semanas guardadas.
//
// NO SE INVENTA NINGÚN NÚMERO. El texto del plan pasa por el mismo
// lector de comida que el chat. Las calorías que el modelo calculó al
// armar el plan NO se usan: no se guardan con el plan a propósito —el
// texto se puede reescribir y el número sobreviviría al texto—.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'pantallas.css'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

function fn(cabecera) {
  const i = APP.indexOf(cabecera);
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
// El banco: `apuntarComidaDelPlan` de verdad, con la base y el modelo
// de mentira alrededor.
// ------------------------------------------------------------------
function montar({ responde, falla = null, momentoPlan = 'Comida',
                  comidas = null, diaVisto = 'Lunes', hoy = 'Lunes' } = {}) {
    const guardados = [];
    const registro = { P: 0, C: 0, G: 0, A: 0 };
    const avisos = [];
    const almacen = {};
    const pedidos = [];

    const codigo =
      'var COMIDAS = { Desayuno: [], Comida: [], Cena: [] };\n' +
      'var HOY = new Date("2026-12-07T12:00:00");\n' +
      'var iaQuedanNum = null, MI_NIVEL_IA = null, DIA_APUNTE = null, DIA_LISTA = null;\n' +
      'function diaDeApunte(){ return DIA_APUNTE || HOY; }\n' + sinC(fn('function fijarDia(){')) + '\n' +
      sinC(fn('var PLANAP_KEY =') || "var PLANAP_KEY = 'macros.planapuntado';") +
      sinC(fn('function marcasDeApuntado(){')) + '\n' +
      sinC(fn('function claveApuntado(momento){')) + '\n' +
      sinC(fn('function yaApuntado(momento){')) + '\n' +
      sinC(fn('function marcarApuntado(')) + '\n' +
      sinC(fn('function olvidarApuntado(momento){')) + '\n' +
      sinC(fn('function botonDeApuntar(momento){')) + '\n' +
      // Lo de leer una sola vez y cambiar la comida se ejecuta en
      // `el-plan-no-pierde-nada`; aquí siempre se pregunta.
      'function lecturaDe(){ return null; } function guardarLectura(){} function conCambio(c){ return c; }' +
      sinC(fn('function huellaTexto(')) + '\n' +
      sinC(fn('function anotarDelPlan(')) + '\n' +
      sinC(fn('function zonaDelTelefono(){')) + '\n' +
      sinC(fn('function apuntarComidaDelPlan(momento, btn){')) + '\n' +
      'return { apuntar: apuntarComidaDelPlan, boton: botonDeApuntar,' +
      ' verAyer: function(){ DIA_APUNTE = new Date("2026-12-06T12:00:00"); DIA_LISTA = "2026-12-06"; },' +
      ' dia: function(){ return isoDe(diaDeApunte()); },' +
      ' ya: yaApuntado, comidas: function(){ return COMIDAS; } };';

    const api = new Function(
      'sesion', 'MI_PLAN', 'isoDe', 'localStorage', 'escapar', 'toast',
      'iaLlamar', 'macrosDeHoy', 'alimentosDeRespuesta', 'sbAgregarAlimento',
      'sumarAlRegistro', 'pintarFilasComidas', 'pintarComida', 'pintarMiPlan',
      'pintarQuedanIA', 'traducirError', 'diaDeHoy', 'Intl', 'Date',
      codigo
    )(
      { user: { id: 'mama' } },
      { diaVisto: diaVisto,
        // EL MARTES VA PRIMERO a propósito. Con el lunes delante, quitar
        // el filtro de día pasaba desapercibido: `[0]` daba el lunes de
        // todos modos y la prueba decía que todo iba bien.
        //
        // Y hay un SNACK, que es el momento que el Diario no enseña: sin
        // él, quitar el filtro de los momentos tampoco se notaba, porque
        // el plan no tenía ninguno y se salía por otra puerta.
        comidas: comidas || [
          { dia: 'Martes', momento: 'Comida',  texto: 'pescado' },
          { dia: 'Lunes', momento: 'Desayuno', texto: '60 g de avena con leche' },
          { dia: 'Lunes', momento: 'Comida',   texto: '180 g de pollo y 120 g de arroz' },
          { dia: 'Lunes', momento: 'Snack',    texto: 'una manzana' },
        ] },
      (d) => d.toISOString().slice(0, 10),
      { getItem: (k) => (k in almacen ? almacen[k] : null),
        setItem: (k, v) => { almacen[k] = String(v); } },
      (s) => String(s),
      (_, m) => avisos.push(m),
      (cuerpo) => { pedidos.push(cuerpo); return falla === 'ia'
        ? Promise.reject(new Error('sin señal'))
        : Promise.resolve(responde); },
      () => ({ meta_cal: 1900 }),
      // La de verdad no hace falta aquí: lo que se mide es el camino, y
      // su propia prueba vive en la del chat.
      (r) => ((r && r.alimentos) || []).map((x) => ({ ...x })),
      // EL SEGUNDO ARGUMENTO SE GUARDA. Es en qué comida del diario entra,
      // y era lo único que esta prueba no miraba: cambiarlo por 'Desayuno'
      // fijo pasaba entera, porque `COMIDAS[momento].push` —que sí se
      // comprobaba— es otra línea distinta. Lo que acaba en la base es
      // esta.
      (a, comida) => { if (falla === 'base' && guardados.length === 1)
                 return Promise.reject(new Error('se cayó'));
               guardados.push({ ...a, _en: comida, _dia: api.dia() });
               return Promise.resolve({ id: 'f' + guardados.length }); },
      (a) => { registro.P += a.P || 0; registro.C += a.C || 0;
               registro.G += a.G || 0; registro.A += a.A || 0; },
      () => {}, () => {}, () => {}, () => {},
      (m) => String(m),
      () => hoy,
      { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'America/Mexico_City' }) }) },
      Date
    );

    return { api, guardados, registro, avisos, pedidos, almacen };
}

const DOS = { alimentos: [
  { nombre: 'Pollo',  P: 40, C: 0,  G: 4, A: 0 },
  { nombre: 'Arroz',  P: 3,  C: 95, G: 1, A: 0 },
] };

// ------------------------------------------------------------------
console.log('\nCae en el día en que se tocó, aunque mientras se mire ayer');
{
  const t = montar({ responde: DOS });
  t.api.apuntar('Comida');
  t.api.verAyer();
  await new Promise((r) => setTimeout(r, 20));
  ok(t.guardados.length === 2 && t.guardados.every((g) => g._dia === '2026-12-07'),
     'los dos se guardan hoy', JSON.stringify(t.guardados.map((g) => g._dia)));
  ok(t.api.comidas().Comida.length === 0, 'y no aparecen en la lista de ayer');
  ok(t.api.dia() === '2026-12-06', 'y se sigue mirando ayer');
}

// ------------------------------------------------------------------
console.log('\nUn toque y la comida queda apuntada');
{
  const m = montar({ responde: DOS });
  m.api.apuntar('Comida', null);
  await new Promise((r) => setTimeout(r, 30));

  ok(m.guardados.length === 2, 'los alimentos que leyó el modelo se guardan',
     JSON.stringify(m.guardados.map((a) => a.nombre)));
  ok(m.api.comidas().Comida.length === 2,
     'y entran en la comida del día, no en otra',
     JSON.stringify(Object.keys(m.api.comidas()).map(
       (k) => k + ':' + m.api.comidas()[k].length)));
  // Y EN LA BASE TAMBIÉN. La lista de pantalla y la fila que se guarda
  // son dos líneas distintas: una puede decir «Comida» y la otra escribir
  // «Desayuno», y al recargar la comida aparecería en otro sitio.
  ok(m.guardados.every((a) => a._en === 'Comida'),
     'y se guardan en esa misma comida, no solo se pintan ahí',
     JSON.stringify(m.guardados.map((a) => a._en)));
  ok(m.registro.P === 43 && m.registro.C === 95 && m.registro.G === 5,
     'y suman en el registro del día',
     JSON.stringify(m.registro));
}

// ------------------------------------------------------------------
console.log('\nY lo que se le manda es el texto del plan, no otra cosa');
{
  const m = montar({ responde: DOS });
  m.api.apuntar('Comida', null);
  await new Promise((r) => setTimeout(r, 30));

  const p = m.pedidos[0] || {};
  ok(p.accion === 'chat', 'va por el mismo lector de comida que el chat',
     'no se inventa una acción nueva: el que lee «180 g de pollo» ya existe');
  ok(/180 g de pollo/.test(JSON.stringify(p.mensajes || [])),
     'con el texto de ESA comida', JSON.stringify(p.mensajes));
  ok(!/pescado/.test(JSON.stringify(p.mensajes || [])),
     'y no el de otro día',
     'el plan es semanal: mandar la comida del martes un lunes apunta algo ' +
     'que no se\n         comió');
  ok(p.macros && p.macros.meta_cal === 1900,
     'y con lo que ya lleva hoy, que es lo que usa el lector para afinar');
}

// ------------------------------------------------------------------
console.log('\nY no se apunta dos veces');
{
  const m = montar({ responde: DOS });
  m.api.apuntar('Comida', null);
  // SIN ESPERAR: entre la pulsación y la respuesta hay treinta segundos de
  // modelo, y ese es justo el rato en que se vuelve a tocar.
  m.api.apuntar('Comida', null);
  await new Promise((r) => setTimeout(r, 30));

  ok(m.pedidos.length === 1, 'dos toques seguidos no son dos consultas',
     'salieron ' + m.pedidos.length + '. Cada una se paga y descuenta del día');
  ok(m.guardados.length === 2, 'ni la comida apuntada dos veces',
     JSON.stringify(m.guardados.map((a) => a.nombre)));

  // Y después, el botón ya no está: en su sitio queda dicho que ya se hizo.
  ok(!/data-apunta/.test(m.api.boton('Comida')),
     'y luego ya no hay botón que tocar');
  ok(/Apuntado/.test(m.api.boton('Comida')),
     'sino que queda dicho que ya se apuntó', m.api.boton('Comida'));
  ok(/data-apunta/.test(m.api.boton('Cena')),
     'pero la cena sigue pudiéndose apuntar',
     'la marca es por comida, no por día entero');
}

// ------------------------------------------------------------------
console.log('\nY si falla, no se cierra la puerta hasta mañana');
{
  const m = montar({ responde: DOS, falla: 'ia' });
  m.api.apuntar('Comida', null);
  await new Promise((r) => setTimeout(r, 30));

  ok(m.guardados.length === 0, 'sin red no se apunta nada');
  ok(!m.api.ya('Comida'),
     'y la marca se quita, que si no quedaba bloqueado hasta mañana',
     'la marca se pone ANTES de llamar para que dos toques no sean dos ' +
     'consultas;\n         si un tropiezo de red la dejara puesta, esa comida ' +
     'ya no se podría apuntar');
  ok(/data-apunta/.test(m.api.boton('Comida')), 'y el botón vuelve');
  ok(m.avisos.some((a) => /No se pudo apuntar/.test(a)),
     'y se dice en voz alta', JSON.stringify(m.avisos));
}

// ------------------------------------------------------------------
console.log('\nY si el modelo no lee nada, se dice y se puede reintentar');
{
  // Contesta bien, pero sin alimentos: no entendió la comida, o se quedó
  // charlando. Sin esto se marcaba como apuntada, no se guardaba nada, y
  // el aviso decía «0 alimentos apuntados en comida». Esa comida quedaba
  // cerrada hasta mañana sin que nadie supiera por qué.
  const m = montar({ responde: { respuesta: '¿A qué hora te la comiste?', alimentos: [] } });
  m.api.apuntar('Comida', null);
  await new Promise((r) => setTimeout(r, 30));

  ok(m.guardados.length === 0, 'no se guarda nada');
  ok(!m.api.ya('Comida'), 'y se puede volver a intentar',
     'quedaría cerrada hasta mañana por una respuesta que no entendió la comida');
  ok(m.avisos.some((a) => /No se pudo apuntar/.test(a)),
     'y se dice que no se pudo, en vez de «0 apuntados»',
     JSON.stringify(m.avisos));
}

// ------------------------------------------------------------------
console.log('\nPero lo que YA entró no se vuelve a apuntar');
{
  // El segundo alimento revienta con el primero ya en el servidor.
  const m = montar({ responde: DOS, falla: 'base' });
  m.api.apuntar('Comida', null);
  await new Promise((r) => setTimeout(r, 30));

  ok(m.guardados.length === 1, 'el primero se quedó guardado');
  ok(m.api.ya('Comida'),
     'y la marca SE QUEDA, aunque haya fallado a medias',
     'quitarla dejaría volver a tocar, y el primero entraría otra vez: el id ' +
     'se\n         genera en cada llamada, así que no choca, duplica');
  ok(m.avisos.some((a) => /No se pudo apuntar/.test(a)),
     'y se dice que no se pudo');
}

// ------------------------------------------------------------------
console.log('\nY el snack se dice, no se apunta a escondidas');
{
  const m = montar({ responde: DOS });
  const b = m.api.boton('Snack');
  ok(!/data-apunta/.test(b), 'el snack no lleva botón',
     'el Diario no tiene fila de snack: al cargar el día se descarta ' +
     '(`if(!COMIDAS[f.meal]) return;`).\n         Apuntar ahí deja una comida ' +
     'que suma hoy, desaparece al recargar y no se puede borrar');
  ok(/Diario/.test(b), 'y se dice dónde apuntarlo', b);

  // Y POR SI ALGUIEN LLEGA POR OTRO CAMINO. El plan de prueba SÍ tiene un
  // snack escrito: sin él, esto pasaba aunque se quitara el filtro,
  // porque se salía por la puerta de «esa comida no tiene nada escrito».
  m.api.apuntar('Snack', null);
  ok(m.pedidos.length === 0, 'y llamarlo a mano tampoco hace nada',
     'el plan tiene un snack escrito: si sale una consulta, el filtro no está');
  ok(m.guardados.length === 0, 'ni se guarda nada donde no se puede borrar');
}

// ------------------------------------------------------------------
console.log('\nY solo el día de hoy lleva botón');
{
  // `pintarMiPlan` DE VERDAD. Leer el código y comprobar que la palabra
  // `esHoy` aparece no prueba nada: la variable puede seguir calculándose
  // y no usarse, que es justo la mutación que antes pasaba entera.
  const pintar = (comidas, diaVisto, hoy) => {
    const cont = { innerHTML: '' };
    const campos = { planMio: cont, planSub: { textContent: '' } };
    new Function(
      'MI_PLAN', 'document', 'tengoPlan', 'tiraDeMetas', 'leerMetas', 'MOMENTOS',
      'iconoMomento', 'escapar', 'DIAS_SEMANA', 'diaDeHoy', 'botonDeApuntar',
      sinC(fn('function ordenMomento(k){')) +
      // `avisoDeHoyContraElPlan` va de verdad y no como doble: es parte de
      // lo que pinta esta pantalla. Con `leerMetas` devolviendo null se
      // calla sola —que es el caso de quien no tiene metas en el perfil—,
      // así que no estorba a lo que esta prueba mira. Lo suyo se prueba en
      // `el-plan-dice-si-sigue-cuadrando`.
      sinC(fn('function huellaTexto(')) + ';' +
      sinC(fn('function kcalDe(')) + ';' +
      sinC(fn('function avisoDeHoyContraElPlan(')) + ';' +
      'function estadoDeMiPlan(){ return null; } function avisoDelPlan(){ return ""; }' +
      'function conCambio(c){ return c; } function botonDeCambiar(){ return ""; }' +
      sinC(fn('function pintarMiPlan(sinRed){')) + '; pintarMiPlan(false);'
    )(
      { nombre: 'Plan', nota: null, comidas: comidas, diaVisto: diaVisto },
      { getElementById: (id) => campos[id] || null },
      () => true, () => '', () => ({}),
      [{ k: 'Desayuno' }, { k: 'Comida' }, { k: 'Cena' }, { k: 'Snack' }],
      () => '', (s) => String(s),
      ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'],
      () => hoy,
      (mo) => '<button data-apunta="' + mo + '">Me comí esto</button>'
    );
    return cont.innerHTML;
  };

  const semana = [
    { dia: 'Lunes',  momento: 'Comida', texto: 'pollo' },
    { dia: 'Martes', momento: 'Comida', texto: 'pescado' },
  ];

  ok(/data-apunta/.test(pintar(semana, 'Lunes', 'Lunes')),
     'mirando hoy, el botón está');
  ok(!/data-apunta/.test(pintar(semana, 'Martes', 'Lunes')),
     'y mirando otro día que el plan SÍ escribió, no',
     'el diario se escribe sobre HOY: apuntar el lunes lo del martes lo deja ' +
     'en el\n         sitio equivocado sin decirlo');

  // Un plan de un día no trae `dia`: es el de hoy por definición, y sin
  // esto se quedaría sin botón para siempre.
  ok(/data-apunta/.test(pintar([{ momento: 'Comida', texto: 'pollo' }], null, 'Lunes')),
     'y un plan sin días lleva botón igual',
     'los planes de un día no traen `dia`; comparar su día con hoy nunca ' +
     'cuadra y se\n         quedarían sin apuntar nunca');

  // UN PLAN SEMANAL QUE NO ESCRIBIÓ HOY. La pantalla abre sola en el primer
  // día con comida, y el aviso del día vacío dice «come como los demás
  // días»: negarle el botón es decirle que coma eso y no dejarle apuntarlo.
  //
  // Medido en las dos cuentas para las que se hizo esto —sus planes son
  // semanales con solo el lunes escrito—: el botón no les salía seis días
  // de cada siete.
  ok(/data-apunta/.test(pintar(semana, null, 'Jueves')),
     'y si el plan no escribió nada para hoy, también',
     'un plan de lunes y martes mirado un jueves: la pantalla le abre en ' +
     'lunes sola');
  ok(/data-apunta/.test(pintar(
       [{ dia: 'Lunes', momento: 'Comida', texto: 'pollo' }], 'Lunes', 'Domingo')),
     'incluso el único día escrito, visto un domingo',
     'es el caso de su mamá y su papá, hoy mismo');

  // Y la protección sigue entera donde importa: si el plan SÍ tiene hoy,
  // mirar otro día no da botón, aunque sea el primero de la lista.
  ok(!/data-apunta/.test(pintar(semana, 'Lunes', 'Martes')),
     'pero con hoy escrito, los otros días siguen sin botón',
     'es la regla que evita apuntar el lunes lo del martes; relajarla del ' +
     'todo\n         convertiría cada pestaña en un botón de apuntar');
}

// ------------------------------------------------------------------
console.log('\nY el mapeo de los alimentos es UNO, no dos');
{
  // Esta es la que evita repetir el fallo del alcohol: el mapeo vivía
  // dentro del chat, y la segunda puerta se escribió copiándolo.
  const una = fn('function alimentosDeRespuesta(r){');
  ok(!!una, 'existe una sola función que convierte la respuesta en alimentos');
  ok(/A: Number\(x\.alcohol\)/.test(una || ''),
     'y lleva el alcohol dentro',
     'un caballito de tequila son 0 de proteína, 0 de carbohidrato, 0 de ' +
     'grasa y 14 g\n         de alcohol: sin esta línea se apunta un cero ' +
     'perfectamente calculado');

  const envio = sinC(fn('function enviarIA(textoForzado){')) || '';
  ok(/alimentosDeRespuesta\(/.test(envio),
     'el chat la usa');
  ok(!/x\.proteina/.test(envio),
     'y ya no lleva su propia copia',
     'dos copias se separan: es exactamente como se perdió el alcohol la ' +
     'primera vez');
  const plan = sinC(fn('function apuntarComidaDelPlan(momento, btn){')) || '';
  ok(/alimentosDeRespuesta\(/.test(plan), 'y el botón del plan, la misma');
}

// ------------------------------------------------------------------
console.log('\nY la marca no crece para siempre en el teléfono');
{
  const m = montar({ responde: DOS });
  m.almacen['macros.planapuntado'] = JSON.stringify({
    dueno: 'mama', hechas: { '2020-01-01|Comida': 1, '2020-01-02|Cena': 1 },
  });
  // Una que SÍ está escrita en el plan: si no, sale antes de marcar —y
  // hace bien, quemar la marca por una comida vacía la dejaría bloqueada
  // hasta mañana sin haber apuntado nada—.
  m.api.apuntar('Comida', null);
  const g = JSON.parse(m.almacen['macros.planapuntado']);
  ok(Object.keys(g.hechas).every((k) => k.indexOf('2020') !== 0),
     'las marcas de otros días se borran al escribir',
     JSON.stringify(Object.keys(g.hechas)));
  ok(Object.keys(g.hechas).length === 1, 'y queda solo la de hoy',
     JSON.stringify(Object.keys(g.hechas)));
}

// ------------------------------------------------------------------
console.log('\nY la marca es de quien está dentro');
{
  const m = montar({ responde: DOS });
  m.almacen['macros.planapuntado'] = JSON.stringify({
    dueno: 'otro', hechas: { '2026-12-07|Comida': 1 },
  });
  ok(!m.api.ya('Comida'),
     'lo que apuntó otra persona en este teléfono no cuenta',
     'dos cuentas en el mismo móvil —el entrenador y su cliente— y una se ' +
     'quedaría sin\n         poder apuntar porque la otra ya lo hizo');
}

// ------------------------------------------------------------------
console.log('\nY el botón se ve');
{
  ok(/\.plan-apunta\{/.test(CSS), 'tiene su estilo');
  ok(/\.plan-apunta-ya\s*,\s*\.plan-apunta-no\{/.test(CSS.replace(/\n/g, '')) ||
     /\.plan-apunta-ya,\.plan-apunta-no\{/.test(CSS),
     'y el «ya está» y el «aquí no» también',
     'sin estilo salen como texto suelto debajo de la comida');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exitCode = fallan ? 1 : 0;
