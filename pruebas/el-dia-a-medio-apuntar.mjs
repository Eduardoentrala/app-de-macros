// Un día a medio apuntar no es un día de ayuno, y la app los escribía igual.
//
// El reparto de la semana da por entero cualquier día que tenga registro.
// Se apunta el desayuno, se sale de casa, y la cena no se escribe: para la
// app ese día fueron 485 calorías. Lee un hueco que nadie dejó y se lo
// regala a los días que quedan.
//
// Medido en una cuenta real el 13-dic-2026, con meta de 1.900: miércoles
// 1.627, jueves 1.183, viernes 1.477, sábado 485 (solo desayuno) y domingo
// 588 (solo desayuno). El domingo la app pedía 4.728 calorías, y la media
// que le iba a mandar al cierre del lunes era 1.072 contra 1.900 de meta.
//
// La app no puede distinguirlo sola, así que pregunta. Lo que se prueba
// aquí es que la respuesta MUEVE LOS NÚMEROS, en los dos sitios que los
// usan: el reparto del día y el cierre de la semana.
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
  if (i < 0) throw new Error('no encuentro ' + cab);
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('sin cerrar ' + cab);
}
function trozo(re) {
  const m = APP.match(re);
  if (!m) throw new Error('no encuentro ' + re);
  return m[0];
}

// ---- Un mundo de mentira con el código de verdad dentro ----
//
// Lo único fingido es lo que no se está probando: el almacén del teléfono,
// el DOM, y los dos colaboradores del cierre que no tienen que ver con
// esto (`leerMetas` y `cambiosDeMetaEn`). Todo lo demás sale de app.js.
function mundo({ REGISTRO = {}, PESOS = {}, meta = { P:170, C:179, G:56 },
                 hoy = '2026-12-13', ancla = '2026-12-07', guardado = {},
                 quien = 'cuenta-de-ella', cierre = false } = {}) {
  const elementos = {};
  const crear = () => ({ textContent: '', hidden: true, dataset: {} });
  for (const id of ['diaMedias', 'dmTitulo', 'dmDetalle']) elementos[id] = crear();
  // El bloque negro del cierre: visible (hidden:false) cuando hay una
  // semana esperando a que la contesten.
  elementos.chequeoPend = { ...crear(), hidden: !cierre };

  const api = new Function('guardado', 'elementos', 'REGISTRO', 'PESOS', 'META', 'HOY', 'ANCLA', 'sesion', `
    var localStorage = {
      getItem: function(k){ return Object.prototype.hasOwnProperty.call(guardado, k) ? guardado[k] : null; },
      setItem: function(k, v){ guardado[k] = String(v); },
      removeItem: function(k){ delete guardado[k]; }
    };
    var document = { getElementById: function(id){ return elementos[id] || null; } };
    var DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
    var anclaSemana = ANCLA;
    ${fn('function mil(')}
    function leerMetas(){ return META; }
    function cambiosDeMetaEn(){ return []; }
    ${fn('function isoDe(')}
    var iso = isoDe;
    ${fn('function calDe(')}
    ${fn('function quitarCalorias(')}
    ${fn('function sueloDelDia(')}
    ${fn('function acotarMeta(')}
    ${fn('function metaDelDia(')}
    ${trozo(/var CLAVE_MEDIAS = '[^']+';/)}
    ${trozo(/var MEDIAS = null;/)}
    ${fn('function duenoDeLasMedias(')}
    ${fn('function todasLasMedias(')}
    ${fn('function respuestasMedias(')}
    ${fn('function responderMedias(')}
    ${fn('function diaIncompleto(')}
    ${fn('function diaSospechoso(')}
    ${fn('function diasPrevios(')}
    ${fn('function cierrePendiente(')}
    ${fn('function pintarDiaAMedias(')}
    ${fn('function datosDeLaSemana(')}
    return { respuestasMedias: respuestasMedias, responderMedias: responderMedias,
             diaIncompleto: diaIncompleto, diaSospechoso: diaSospechoso,
             diasPrevios: diasPrevios, pintarDiaAMedias: pintarDiaAMedias,
             datosDeLaSemana: datosDeLaSemana, metaDelDia: metaDelDia,
             acotarMeta: acotarMeta, sueloDelDia: sueloDelDia, calDe: calDe,
             CLAVE: CLAVE_MEDIAS };`
  )(guardado, elementos, REGISTRO, PESOS, meta,
    new Date(hoy + 'T12:00:00'), new Date(ancla + 'T12:00:00'),
    quien ? { user: { id: quien } } : null);

  return { ...api, elementos, guardado, REGISTRO, meta };
}

// Las calorías de la mamá, repartidas en macros con la forma de su meta.
const META = { P:170, C:179, G:56 };                        // 1.900
const base = 170 * 4 + 179 * 4 + 56 * 9;
const dia = cal => ({ P: META.P * cal / base, C: META.C * cal / base,
                      G: META.G * cal / base, A: 0 });
const SEMANA = {
  '2026-12-09': dia(1627),   // miércoles, tres comidas
  '2026-12-10': dia(1183),   // jueves, dos comidas
  '2026-12-11': dia(1477),   // viernes, tres comidas
  '2026-12-12': dia(485),    // sábado, SOLO desayuno
  '2026-12-13': dia(588),    // domingo (hoy), solo desayuno por ahora
};

// ------------------------------------------------------------------
console.log('\nLa respuesta se guarda, y solo «falto» salta el día');
{
  const m = mundo();
  ok(m.diaIncompleto('2026-12-12') === false, 'sin contestar, el día cuenta');
  m.responderMedias('2026-12-12', 'solo');
  ok(m.diaIncompleto('2026-12-12') === false, '«fue todo» deja el día contando');
  m.responderMedias('2026-12-12', 'falto');
  ok(m.diaIncompleto('2026-12-12') === true, '«me faltó apuntar» lo saca');
  ok(String(m.guardado[m.CLAVE]).indexOf('2026-12-12') >= 0,
     'y queda escrito en el teléfono');

  const otro = mundo({ guardado: m.guardado });
  ok(otro.diaIncompleto('2026-12-12') === true,
     'y sigue ahí al volver a abrir la app');
}

// ------------------------------------------------------------------
console.log('\nLas respuestas viejas se tiran');
{
  const m = mundo({ quien: 'ella', guardado: { 'macros.diasAMedias':
    JSON.stringify({ ella: { '2026-06-01': 'falto', '2026-12-12': 'falto' } }) } });
  m.responderMedias('2026-12-11', 'solo');
  const r = JSON.parse(m.guardado[m.CLAVE]).ella;
  ok(r['2026-06-01'] === undefined, 'la de hace seis meses se borra');
  ok(r['2026-12-12'] === 'falto', 'la de esta semana se queda');

  // Y lo que dejó la primera versión -fechas sueltas en la raíz, sin
  // cuenta- se TIRA del almacén. Que no se herede ya lo impide el
  // aislamiento por cuenta; lo que esto comprueba es que además se va, en
  // vez de quedarse ahí para siempre: la poda de los 60 días solo entra
  // dentro del mapa de cada uno y nunca pasaría por la raíz.
  const telefonoViejo = { 'macros.diasAMedias':
    JSON.stringify({ '2026-12-12': 'falto', ella: { '2026-12-11': 'falto' } }) };
  const v = mundo({ quien: 'ella', guardado: telefonoViejo });
  v.responderMedias('2026-12-09', 'solo');
  const quedo = JSON.parse(telefonoViejo['macros.diasAMedias']);
  ok(quedo['2026-12-12'] === undefined,
     'la fecha suelta de la versión plana se borra del teléfono',
     JSON.stringify(quedo));
  ok(quedo.ella['2026-12-11'] === 'falto',
     'y lo que sí tiene dueño sigue ahí');
}

// ------------------------------------------------------------------
console.log('\nLa respuesta es de la CUENTA, no del teléfono');
{
  // Salir de la app NO la recarga, y la limpieza del cierre de sesión
  // tampoco corre cuando la sesión caduca sola. Si estas respuestas
  // fueran del aparato, la siguiente persona que entrara en el mismo
  // teléfono se encontraría días fuera de su cuenta SIN VER LA TARJETA
  // -el día ya constaría contestado- y con las calorías cambiadas sin
  // nada en pantalla que lo explicara.
  const telefono = {};
  const ella = mundo({ guardado: telefono, quien: 'mama' });
  ella.responderMedias('2026-12-12', 'falto');
  ok(ella.diaIncompleto('2026-12-12') === true, 'ella contesta y a ella le vale');

  const el = mundo({ guardado: telefono, quien: 'papa' });
  ok(el.diaIncompleto('2026-12-12') === false,
     'y al que entra después en el mismo teléfono no le afecta');
  ok(el.diaSospechoso('2026-12-12', dia(485), META.P, META.C, META.G) === true,
     'a él sí se le pregunta: es su día, no el de ella');

  // Y contestar él no le pisa la respuesta a ella.
  el.responderMedias('2026-12-12', 'solo');
  const ella2 = mundo({ guardado: telefono, quien: 'mama' });
  ok(ella2.diaIncompleto('2026-12-12') === true,
     'y la respuesta de ella sigue en pie');
}

// ------------------------------------------------------------------
console.log('\nQué día se considera a medias');
{
  const m = mundo();
  const suelo = m.sueloDelDia(META.P, META.C, META.G);
  ok(Math.round(suelo) === 1235, 'el suelo de 1.900 son 1.235 cal',
     'salió ' + Math.round(suelo));
  ok(m.diaSospechoso('2026-12-12', dia(485), META.P, META.C, META.G) === true,
     'un día de 485 se pregunta');
  ok(m.diaSospechoso('2026-12-09', dia(1627), META.P, META.C, META.G) === false,
     'uno de 1.627 no');
  ok(m.diaSospechoso('2026-12-12', null, META.P, META.C, META.G) === false,
     'un día sin registro no se pregunta: ya se salta solo');

  // El umbral ES el suelo, no un número copiado al lado que luego discrepa.
  ok(m.diaSospechoso('2026-12-12', dia(suelo - 1), META.P, META.C, META.G) === true,
     'justo por debajo del suelo, se pregunta');
  ok(m.diaSospechoso('2026-12-12', dia(suelo + 1), META.P, META.C, META.G) === false,
     'justo por encima, no');

  // Con una meta pequeña el suelo es el mínimo de 1.200 y no el 65%.
  // Si alguien quita ese mínimo, este caso se cae.
  const chico = { P:100, C:100, G:20 };                     // 980 cal
  ok(m.sueloDelDia(chico.P, chico.C, chico.G) === 1200,
     'con meta de 980, el suelo sigue siendo 1.200');
  ok(m.diaSospechoso('2026-12-12', dia(1100), chico.P, chico.C, chico.G) === true,
     'y un día de 1.100 se pregunta aunque la meta sea de 980');
}

// ------------------------------------------------------------------
console.log('\nNo se pregunta dos veces por el mismo día');
{
  const m = mundo();
  m.responderMedias('2026-12-12', 'solo');
  ok(m.diaSospechoso('2026-12-12', dia(485), META.P, META.C, META.G) === false,
     'contestado que sí, no vuelve a salir');
  m.responderMedias('2026-12-12', 'falto');
  ok(m.diaSospechoso('2026-12-12', dia(485), META.P, META.C, META.G) === false,
     'contestado que no, tampoco');
}

// ------------------------------------------------------------------
console.log('\nEl reparto del día deja fuera lo que se dijo que estaba a medias');
{
  const m = mundo({ REGISTRO: { ...SEMANA } });
  const antes = m.diasPrevios(new Date('2026-12-07T12:00:00'),
                              new Date('2026-12-13T12:00:00'));
  ok(antes.diasUsados === 4, 'cuatro días antes de hoy con registro',
     'salió ' + antes.diasUsados);
  ok(Math.round(m.calDe(antes.antes)) === 4772, 'y suman 4.772 cal',
     'salió ' + Math.round(m.calDe(antes.antes)));

  m.responderMedias('2026-12-12', 'falto');
  const sin = m.diasPrevios(new Date('2026-12-07T12:00:00'),
                            new Date('2026-12-13T12:00:00'));
  ok(sin.diasUsados === 3, 'dicho que el sábado faltó, quedan tres días',
     'salió ' + sin.diasUsados);
  ok(Math.round(m.calDe(sin.antes)) === 4287, 'y 4.287 cal',
     'salió ' + Math.round(m.calDe(sin.antes)));

  // Y «fue todo» lo devuelve, que es la mitad que importa: la pregunta no
  // puede ser una forma disimulada de borrar días.
  const m2 = mundo({ REGISTRO: { ...SEMANA } });
  m2.responderMedias('2026-12-12', 'solo');
  const con = m2.diasPrevios(new Date('2026-12-07T12:00:00'),
                             new Date('2026-12-13T12:00:00'));
  ok(con.diasUsados === 4 && Math.round(m2.calDe(con.antes)) === 4772,
     'contestado «fue todo», el día sigue contando entero');

  // Un día sin registro nunca contó: eso no ha cambiado.
  const m3 = mundo({ REGISTRO: { '2026-12-09': dia(1627) } });
  const uno = m3.diasPrevios(new Date('2026-12-07T12:00:00'),
                             new Date('2026-12-13T12:00:00'));
  ok(uno.diasUsados === 1, 'los días en blanco siguen sin contar');
}

// ------------------------------------------------------------------
console.log('\nEl cierre del lunes tampoco se los traga');
{
  const m = mundo({ REGISTRO: { ...SEMANA }, hoy: '2026-12-14', ancla: '2026-12-14' });
  const f = m.datosDeLaSemana(true);           // la semana que se cierra
  ok(f.dias_apuntados === 5, 'cinco días apuntados', 'salió ' + f.dias_apuntados);
  ok(f.media_cal === 1072, 'y una media de 1.072 cal contra 1.900 de meta',
     'salió ' + f.media_cal);

  const m2 = mundo({ REGISTRO: { ...SEMANA }, hoy: '2026-12-14', ancla: '2026-12-14' });
  m2.responderMedias('2026-12-12', 'falto');
  m2.responderMedias('2026-12-13', 'falto');
  const g = m2.datosDeLaSemana(true);
  ok(g.dias_apuntados === 3, 'dichos los dos desayunos sueltos, quedan tres días',
     'salió ' + g.dias_apuntados);
  ok(g.media_cal === 1429, 'y la media sube a 1.429, que es la verdad',
     'salió ' + g.media_cal);
  // Y tres días es menos de los cuatro que pide `hayMaterial`: sin datos
  // buenos, el lunes no mueve calorías. Que es lo que tiene que pasar.
  ok(g.dias_apuntados < 4, 'con tres días, el lunes ya no puede ajustar nada');
}

// ------------------------------------------------------------------
console.log('\nLa pregunta que se ve en pantalla');
{
  const m = mundo({ REGISTRO: { ...SEMANA } });
  m.pintarDiaAMedias(META.P, META.C, META.G);
  const caja = m.elementos.diaMedias;
  ok(caja.hidden === false, 'la tarjeta se enciende');
  // El jueves de 1.183 TAMBIÉN está por debajo del suelo de 1.235, y es
  // más antiguo que el sábado. Así que se pregunta por el jueves primero.
  // La primera versión de esta prueba esperaba el sábado porque yo había
  // mirado solo los desayunos sueltos; el código tenía razón y la prueba
  // no. Aquel jueves fueron desayuno y comida, sin cena: otro día a medias.
  ok(caja.dataset.dia === '2026-12-10', 'y apunta al jueves, el más viejo',
     'apuntó a ' + caja.dataset.dia);
  ok(m.elementos.dmTitulo.textContent.indexOf('jueves 10') >= 0,
     'lo dice por su nombre Y con el día del mes',
     m.elementos.dmTitulo.textContent);
  ok(m.elementos.dmTitulo.textContent.indexOf('1,183') >= 0 ||
     m.elementos.dmTitulo.textContent.indexOf('1.183') >= 0,
     'y con las calorías que sí hay apuntadas',
     m.elementos.dmTitulo.textContent);

  // Hoy no se pregunta: el día está a medias porque todavía no ha acabado.
  const m2 = mundo({ REGISTRO: { '2026-12-13': dia(588) } });
  m2.pintarDiaAMedias(META.P, META.C, META.G);
  ok(m2.elementos.diaMedias.hidden === true, 'por hoy no pregunta nada');

  // Contestado, se apaga.
  // Contestados LOS DOS días de esa semana, se apaga. Contestado solo uno,
  // sigue preguntando por el otro: es lo que debe hacer.
  const m3 = mundo({ REGISTRO: { ...SEMANA } });
  m3.responderMedias('2026-12-10', 'solo');
  m3.pintarDiaAMedias(META.P, META.C, META.G);
  ok(m3.elementos.diaMedias.hidden === false &&
     m3.elementos.diaMedias.dataset.dia === '2026-12-12',
     'contestado el jueves, pasa al sábado');
  m3.responderMedias('2026-12-12', 'solo');
  m3.pintarDiaAMedias(META.P, META.C, META.G);
  ok(m3.elementos.diaMedias.hidden === true, 'contestados los dos, se apaga');

  // Con dos días a medias pregunta por el más viejo, de uno en uno.
  const m4 = mundo({ REGISTRO: { '2026-12-10': dia(600), '2026-12-12': dia(485) } });
  m4.pintarDiaAMedias(META.P, META.C, META.G);
  ok(m4.elementos.diaMedias.dataset.dia === '2026-12-10',
     'con dos, pregunta primero por el más antiguo',
     'preguntó por ' + m4.elementos.diaMedias.dataset.dia);

  // Una semana normal no molesta a nadie.
  const m5 = mundo({ REGISTRO: {
    '2026-12-09': dia(1850), '2026-12-10': dia(1920), '2026-12-11': dia(1880) } });
  m5.pintarDiaAMedias(META.P, META.C, META.G);
  ok(m5.elementos.diaMedias.hidden === true,
     'con la semana bien apuntada, no sale la pregunta');
}

// ------------------------------------------------------------------
console.log('\nEl día del cierre pregunta por la semana que se juzga');
{
  // El lunes por la mañana el ancla ES el lunes, así que mirando solo la
  // semana en curso el bucle no da ni una vuelta y no se pregunta nada.
  // Y los días a medias están todos en la semana de atrás, que es justo
  // la que se va a juzgar: la pregunta llegaba un día tarde para lo único
  // que de verdad mueve las calorías.
  const lunes = { REGISTRO: { ...SEMANA }, hoy: '2026-12-14', ancla: '2026-12-14' };

  const sinCierre = mundo({ ...lunes, cierre: false });
  sinCierre.pintarDiaAMedias(META.P, META.C, META.G);
  ok(sinCierre.elementos.diaMedias.hidden === true,
     'sin cierre esperando, el lunes no se pregunta por la semana vieja');

  const conCierre = mundo({ ...lunes, cierre: true });
  conCierre.pintarDiaAMedias(META.P, META.C, META.G);
  ok(conCierre.elementos.diaMedias.hidden === false,
     'con el cierre esperando, SÍ se pregunta');
  ok(conCierre.elementos.diaMedias.dataset.dia === '2026-12-10',
     'y por el jueves, que es el más antiguo de esa semana',
     'preguntó por ' + conCierre.elementos.diaMedias.dataset.dia);

  // Y NI UN DÍA MÁS ATRÁS. El domingo 6 cae en la semana de antes, que ya
  // se juzgó en su cierre; preguntar por él no cambiaría ningún número
  // -el cierre solo lee los siete días de su semana- y sería una pregunta
  // para nada sobre algo que la persona ya no recuerda.
  const unoDeMas = mundo({ hoy: '2026-12-14', ancla: '2026-12-14', cierre: true,
    REGISTRO: { '2026-12-06': dia(400), '2026-12-09': dia(1850) } });
  unoDeMas.pintarDiaAMedias(META.P, META.C, META.G);
  ok(unoDeMas.elementos.diaMedias.hidden === true,
     'y no se pregunta por un día de la semana anterior, ya juzgada',
     'preguntó por ' + unoDeMas.elementos.diaMedias.dataset.dia);

  // Y contestar ahí cambia lo que se le manda a la IA, que es el objeto
  // de todo esto.
  const antes = conCierre.datosDeLaSemana(true);
  conCierre.responderMedias('2026-12-10', 'falto');
  conCierre.responderMedias('2026-12-12', 'falto');
  conCierre.responderMedias('2026-12-13', 'falto');
  const despues = conCierre.datosDeLaSemana(true);
  ok(antes.dias_apuntados === 5 && despues.dias_apuntados === 2,
     'contestada, el cierre pasa de cinco días a dos',
     antes.dias_apuntados + ' -> ' + despues.dias_apuntados);
  ok(despues.media_cal === 1552,
     'y la media deja de ser 1.072 para ser 1.552',
     'salió ' + despues.media_cal);
}

// ------------------------------------------------------------------
console.log('\nY quien enciende el bloque del cierre repinta el Diario');
{
  // El bloque del cierre lo enciende una consulta que responde tarde. Al
  // abrir la app el lunes, el Diario ya se pintó con el bloque escondido
  // -o sea, sin mirar la semana que se va a juzgar- y nadie lo volvía a
  // pintar: la tarjeta no salía hasta apuntar la primera comida del día,
  // que es después de la hora a la que uno toca el bloque negro.
  const pintados = [];
  const bloque = { hidden: true };
  const api = new Function('elementos', 'pintados', 'MIS_LLAVES', `
    var document = { getElementById: function(id){ return elementos[id] || null; } };
    function actualizarMetas(){ pintados.push(elementos.chequeoPend.hidden); }
    ${fn('function pintarChequeoPendiente(')}
    return { pintarChequeoPendiente: pintarChequeoPendiente };`
  )({ chequeoPend: bloque }, pintados, null);

  api.pintarChequeoPendiente(true);
  ok(pintados.length === 1, 'encender el bloque repinta el Diario',
     'repintó ' + pintados.length + ' veces');
  ok(pintados[0] === false,
     'y lo repinta DESPUÉS de encenderlo, no antes',
     'el bloque estaba hidden=' + pintados[0] + ' al repintar');

  api.pintarChequeoPendiente(false);
  ok(pintados.length === 2 && pintados[1] === true,
     'y al apagarlo también, para que la tarjeta deje de mirar atrás');

  // Con la IA semanal apagada no hay bloque, pero el repintado tiene que
  // seguir ocurriendo: si no, la tarjeta se quedaría como estuviera.
  const api2 = new Function('elementos', 'pintados', 'MIS_LLAVES', `
    var document = { getElementById: function(id){ return elementos[id] || null; } };
    function actualizarMetas(){ pintados.push(elementos.chequeoPend.hidden); }
    ${fn('function pintarChequeoPendiente(')}
    return { pintarChequeoPendiente: pintarChequeoPendiente };`
  )({ chequeoPend: { hidden: false } }, pintados, { semanal: false });
  api2.pintarChequeoPendiente(true);
  ok(pintados.length === 3 && pintados[2] === true,
     'con la IA semanal apagada, el bloque se esconde y se repinta igual');
}

// ------------------------------------------------------------------
console.log('\nY el techo sigue puesto por si nadie contesta');
{
  const m = mundo({ REGISTRO: { ...SEMANA } });
  const previos = m.diasPrevios(new Date('2026-12-07T12:00:00'),
                                new Date('2026-12-13T12:00:00'));
  const cruda = m.metaDelDia(META, previos.antes, previos.diasUsados + 1, 1);
  ok(Math.round(m.calDe(cruda)) === 4728, 'sin techo el domingo pedía 4.728 cal',
     'salió ' + Math.round(m.calDe(cruda)));
  const r = m.acotarMeta(cruda, META.P, META.C, META.G,
                         m.sueloDelDia(META.P, META.C, META.G));
  ok(r.toco === 'techo' && Math.round(m.calDe(r.meta)) === 2565,
     'y el techo lo deja en 2.565',
     'salió ' + Math.round(m.calDe(r.meta)) + ' / ' + r.toco);
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
