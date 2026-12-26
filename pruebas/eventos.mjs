// Apartar calorias para un evento, ejercitado de verdad.
//
// Si esto se equivoca no se nota: sale un numero de calorias algo mas bajo
// tres dias seguidos y nadie sospecha. Por eso se prueba el reparto entero
// y no solo que "devuelva algo".
//
// Se extrae la funcion REAL de app.js. Copiarla aqui seria probar la copia.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');

let ok = 0, mal = 0;
const check = (n, cond, extra = '') => {
  if (cond) { ok++; console.log(`  PASA  ${n}`); }
  else { mal++; console.log(`  FALLA ${n}${extra ? '\n        ' + extra : ''}`); }
};

const desde = APP.indexOf('function apartarParaEvento(');
const hasta = APP.indexOf('// ---- Registro:', desde);
if (desde < 0 || hasta < 0) {
  console.log('  FALLA  no se encontro apartarParaEvento en app.js');
  console.log('\n0 pasan · 1 fallan');
  process.exit(1);
}
const ctx = vm.createContext({
  // La misma cuenta que usa la app: 4/4/9.
  calDe: (m) => m.P * 4 + m.C * 4 + m.G * 9
});
vm.runInContext(APP.slice(desde, hasta), ctx);
const { apartarParaEvento } = ctx;
const cal = (m) => m.P * 4 + m.C * 4 + m.G * 9;

// Una persona normal: 2.400 cal, P160 C247 G60 (lo que da la formula a 80 kg).
const META = { P: 160, C: 247, G: 60 };
const PISO = 1400;

console.log('\n— Sin evento no se toca nada —');
{
  for (const r of [0, -100, null, undefined]) {
    const a = apartarParaEvento(META, 4, r, PISO);
    check(`reserva ${r}: los macros quedan igual`,
      a.P === META.P && a.C === META.C && a.G === META.G, JSON.stringify(a));
  }
}

console.log('\n— La proteina no se toca nunca —');
{
  for (const reserva of [200, 800, 1500, 3000]) {
    const a = apartarParaEvento(META, 4, reserva, PISO);
    check(`con ${reserva} cal apartadas la proteina sigue en ${META.P}`,
      a.P === META.P, `salio ${a.P}`);
  }
}

console.log('\n— Lo apartado sale de donde se dijo —');
{
  const a = apartarParaEvento(META, 4, 800, PISO);
  check('se aparta lo pedido', Math.abs(a.apartado - 800) < 1, `apartado ${a.apartado}`);
  check('no queda nada fuera', a.sinSitio === 0, `sinSitio ${a.sinSitio}`);
  // 800 entre 4 dias son 200 cal menos al dia.
  const bajada = cal(META) - cal(a);
  check('la meta diaria baja 200 cal', Math.abs(bajada - 200) < 1, `bajo ${Math.round(bajada)}`);
  check('bajan carbo y grasa', a.C < META.C && a.G < META.G,
    `C ${META.C}->${a.C.toFixed(1)} G ${META.G}->${a.G.toFixed(1)}`);
}

console.log('\n— El reparto respeta el peso de cada macro —');
{
  // Carbo aporta 988 cal y grasa 540: el carbo debe llevar ~65% del recorte.
  const a = apartarParaEvento(META, 4, 800, PISO);
  const recorteC = (META.C - a.C) * 4;
  const recorteG = (META.G - a.G) * 9;
  const cuota = recorteC / (recorteC + recorteG);
  const esperada = (META.C * 4) / (META.C * 4 + META.G * 9);
  check('el carbo lleva su parte proporcional', Math.abs(cuota - esperada) < 0.01,
    `llevo ${(cuota * 100).toFixed(1)}%, tocaba ${(esperada * 100).toFixed(1)}%`);
}

console.log('\n— El suelo no se cruza, y se dice —');
{
  // 4 dias con 1.000 cal de margen cada uno: caben 4.000 y no mas.
  const margen = (cal(META) - PISO) * 4;
  const a = apartarParaEvento(META, 4, margen + 1200, PISO);
  check('no aparta mas de lo que cabe', a.apartado <= margen + 1,
    `aparto ${Math.round(a.apartado)} con margen de ${Math.round(margen)}`);
  check('avisa de lo que se quedo fuera', a.sinSitio > 1000,
    `sinSitio ${Math.round(a.sinSitio)}`);
  check('y la meta no baja del suelo', cal(a) >= PISO - 1,
    `quedo en ${Math.round(cal(a))} con suelo ${PISO}`);
}

console.log('\n— Cuantos menos dias, mas duro cada uno —');
{
  const uno    = apartarParaEvento(META, 1, 600, PISO);
  const seis   = apartarParaEvento(META, 6, 600, PISO);
  check('con 1 dia se recortan las 600 de golpe',
    Math.abs((cal(META) - cal(uno)) - 600) < 1, `bajo ${Math.round(cal(META) - cal(uno))}`);
  check('con 6 dias se recortan 100 al dia',
    Math.abs((cal(META) - cal(seis)) - 100) < 1, `bajo ${Math.round(cal(META) - cal(seis))}`);
  check('avisar tarde duele mas', cal(uno) < cal(seis));
}

console.log('\n— Las cuentas cuadran —');
{
  // Lo que baja la meta diaria por los dias que quedan tiene que ser
  // exactamente lo apartado. Si no, la semana no suma y el anillo miente.
  let peor = 0, quien = null;
  for (const dias of [1, 2, 3, 4, 5, 6, 7]) {
    for (const reserva of [150, 400, 900, 1800, 3500]) {
      const a = apartarParaEvento(META, dias, reserva, PISO);
      const bajada = (cal(META) - cal(a)) * dias;
      const desvio = Math.abs(bajada - a.apartado);
      if (desvio > peor) { peor = desvio; quien = `${dias} dias, ${reserva} cal`; }
    }
  }
  check('lo apartado = lo que baja la semana, en los 35 casos', peor < 1,
    `peor desvio ${peor.toFixed(2)} cal en ${quien}`);
}

console.log('\n— Sin margen no inventa —');
{
  // Alguien que ya esta en el suelo no tiene de donde sacar.
  const justo = { P: 160, C: 100, G: 30 };     // 1.310 cal
  const a = apartarParaEvento(justo, 3, 500, 1400);
  check('no aparta nada', a.apartado === 0, `aparto ${a.apartado}`);
  check('lo dice entero', Math.abs(a.sinSitio - 500) < 1, `sinSitio ${a.sinSitio}`);
  check('y deja los macros intactos',
    a.P === justo.P && a.C === justo.C && a.G === justo.G, JSON.stringify(a));
}

console.log('\n— Y todo eso esta enchufado a la app —');
{
  // La aritmetica perfecta no sirve de nada si nadie la llama. Ese error ya
  // se cometio una vez: una funcion correcta que ninguna pantalla invocaba.
  const llamadas = (APP.match(/apartarParaEvento\(/g) || []).length;
  check('apartarParaEvento se usa fuera de su definicion', llamadas >= 2,
    `aparece ${llamadas} vez/veces: solo la definicion`);

  check('el reparto entra en el balance diario',
    /metaHoy\s*=\s*\{\s*P:\s*conEvento\.P/.test(APP),
    'la meta de hoy no recoge lo apartado');

  // El dia del evento NO se recorta: es el que se esta protegiendo. Sin
  // esto, la persona llega a la boda con la meta ya rebajada.
  // Y SOLO POR EL SUYO. Era `hoyEsEvento ? 0 : reservaDeLaSemana()`, que
  // apaga la reserva entera: con dos eventos en la semana, el dia del
  // primero dejaba de ahorrar para el segundo. Lo mide entero
  // `dos-eventos-en-la-misma-semana`; aqui basta con que la cuenta sea
  // una resta y no un apagon.
  check('el dia del evento no se recorta a si mismo',
    /reservaDeLaSemana\(\)\s*-\s*suyo/.test(APP));

  check('el evento se guarda en la base', APP.includes("'/rest/v1/eventos"));
  check('y con upsert, para no sumar dos veces el mismo dia',
    /buscar: '\/rest\/v1\/eventos\?select=id/.test(APP));

  // Nada se guarda mientras el asistente siga preguntando.
  const g = APP.slice(APP.indexOf('function guardarEventoSiEstaCompleto('),
                      APP.indexOf('function reservaDeLaSemana('));
  check('no guarda si todavia falta algo por preguntar',
    /ev\.falta\)\s*&&\s*ev\.falta\.length\)\s*return/.test(g));
  check('ni un evento del pasado', /ev\.fecha < isoDe\(HOY\)\)\s*return/.test(g));
  check('la reserva viene acotada a lo que admite la base',
    /Math\.min\(4000/.test(g), 'la columna tiene check entre 0 y 4000');
  check('se llama al recibir la respuesta del chat',
    (APP.match(/guardarEventoSiEstaCompleto\(/g) || []).length >= 2);
}

console.log('\n— La tira del Diario —');
{
  // pintarEventos toca el DOM, asi que se le da uno de mentira: lo que se
  // prueba es QUE decide enseñar y como lo escribe, no el navegador.
  const ini = APP.indexOf('function pintarEventos(');
  const fin = APP.indexOf('\n  // Delegado en el contenedor', ini);
  const caja = { hidden: null, innerHTML: '' };
  const hoy = new Date('2026-08-05T12:00:00');
  const lunes = new Date('2026-08-03T12:00:00');
  const isoDe = (d) => d.toISOString().slice(0, 10);

  // `escapar` va de verdad, sacado de app.js: el título de un evento lo
  // devuelve el modelo a partir del chat, así que se pinta escapado. Un
  // doble que devolviera el texto tal cual haría pasar esta prueba mientras
  // el título entra crudo, que es justo lo que había que impedir.
  const iEsc = APP.indexOf('  function escapar(t){');
  const escapar = new Function(
    'return ' + APP.slice(iEsc, APP.indexOf('\n  }', iEsc) + 4).trim())();

  const ctx2 = vm.createContext({
    document: { getElementById: (id) => (id === 'eventosTira' ? caja : null) },
    EVENTOS: {}, HOY: hoy, anclaSemana: lunes, isoDe, Date, escapar,
    DIAS: ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'],
    mil: (n) => String(n)
  });
  vm.runInContext(APP.slice(ini, fin), ctx2);

  ctx2.pintarEventos();
  check('sin eventos, la tira se esconde', caja.hidden === true);

  // Boda el sabado 8, y una cena el 20 que cae fuera de esta semana.
  ctx2.EVENTOS['2026-08-08'] = { titulo: 'Boda de Ana', calorias: 1500 };
  ctx2.EVENTOS['2026-08-20'] = { titulo: 'Cena lejana', calorias: 800 };
  ctx2.pintarEventos();
  check('con uno de esta semana, se enseña', caja.hidden === false);
  check('sale el evento de esta semana', caja.innerHTML.includes('Boda de Ana'));
  check('y NO el de la semana que viene', !caja.innerHTML.includes('Cena lejana'),
    'cada semana reparte lo suyo');
  check('dice que dia es', caja.innerHTML.includes('sábado'), caja.innerHTML);
  check('y cuanto se aparto', caja.innerHTML.includes('1500 cal apartadas'));
  check('la equis lleva la fecha para poder quitarlo',
    caja.innerHTML.includes('data-quitar="2026-08-08"'));

  // Un evento de ayer no reparte nada: lo que ya paso, paso.
  ctx2.EVENTOS = { '2026-08-04': { titulo: 'Ayer', calorias: 900 } };
  ctx2.pintarEventos();
  check('un evento pasado no sale', caja.hidden === true, caja.innerHTML);

  // Hoy si, y con su palabra en vez del dia de la semana.
  ctx2.EVENTOS = { '2026-08-05': { titulo: 'Comida de hoy', calorias: 600 } };
  ctx2.pintarEventos();
  check('el de hoy dice "hoy", no "miércoles"',
    caja.innerHTML.includes('hoy ·') && !caja.innerHTML.includes('miércoles'),
    caja.innerHTML);
}

console.log('\n— El estado se declara antes de usarse —');
{
  // Este fallo tumbó la app entera en produccion y no lo vio ninguna prueba.
  // `var` iza la declaracion pero NO la asignacion: EVENTOS estaba declarado
  // mil lineas por debajo del balance diario, asi que al arrancar valia
  // undefined y EVENTOS[...] reventaba el IIFE completo. No fallaba una
  // pantalla: no arrancaba ninguna.
  const declara = APP.indexOf('var EVENTOS = {}');
  check('EVENTOS se declara una sola vez',
    (APP.match(/var EVENTOS = \{\}/g) || []).length === 1);

  // Todos los sitios donde se lee o escribe, sin contar la propia
  // declaracion, tienen que ir despues de ella EN ORDEN DE EJECUCION. Como
  // aqui no hay orden de ejecucion, se usa el criterio duro: que se declare
  // antes que el balance diario, que es lo que corre al arrancar.
  const balance = APP.indexOf('var reserva = reservaDeHoy();');
  check('se declara antes del balance diario', declara >= 0 && declara < balance,
    `declaracion en ${declara}, balance en ${balance}`);

  // Y la regla general, para que el proximo no se cuele: TODO el estado en
  // mayusculas que la funcion del balance toca tiene que estar declarado
  // antes que ella. No vale con mirar EVENTOS: el fallo es del patron, no
  // de esa variable.
  //
  // El balance corre al arrancar, asi que ahi `var` de mas abajo vale
  // undefined. Otras variables pueden declararse despues sin problema
  // porque solo se usan cuando alguien pulsa algo, y para entonces ya
  // corrio todo el archivo.
  const iniFn = APP.lastIndexOf('\n  function ', balance);
  const finFn = APP.indexOf('\n  function ', balance);
  const cuerpo = APP.slice(iniFn, finFn);

  const declaradas = new Map();
  for (const m of APP.matchAll(/\n  var ([A-Z][A-Z_0-9]{2,}) =/g))
    if (!declaradas.has(m[1])) declaradas.set(m[1], m.index);

  const tarde = [];
  for (const [nombre, donde] of declaradas)
    if (donde > balance && new RegExp(`\\b${nombre}\\b`).test(cuerpo))
      tarde.push(`${nombre} (declarada en ${donde}, usada en el balance)`);

  check('nada que use el balance se declara despues de el', tarde.length === 0,
    tarde.join(' · '));
  check('la comprobacion mira algo de verdad', declaradas.size >= 4,
    `solo encontro ${declaradas.size} variables de estado`);
}

console.log('\n— Y la Edge Function lo manda —');
{
  const FN = readFileSync(join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8');
  check('el esquema del chat lleva evento', /evento: \{ anyOf:/.test(FN));
  check('con la lista de lo que falta por preguntar', FN.includes("enum: ['calorias', 'bebidas', 'prioridad']"));
  // Prometer algo que la app va a negar despues es peor que no ofrecerlo.
  // Se comprueba la intencion y no el renglon exacto: ese `esPlus ? ... :`
  // va creciendo segun se añaden cosas de Plus, y fijar el texto literal
  // hace que la prueba falle por escribir mas codigo correcto.
  check('las reglas de eventos solo se mandan a Plus',
    /esPlus \?[^:]*SISTEMA_EVENTOS[^:]*: ''/.test(FN));
  check('y el evento se borra en la salida si no es Plus',
    /if \(!esPlus\)[^\n]*salida\.evento = null/.test(FN));
  check('el ajuste semanal exige Plus', /if \(!esPlus\) \{[\s\S]{0,200}IA Plus/.test(FN));
  // Que no ajusta cuando no hay datos lo decide el codigo, no el modelo.
  check('sin material no se ajusta, y lo decide el codigo',
    /if \(!hayMaterial\) \{ salida\.ajusto = false/.test(FN));
  check('el corte es 4 dias apuntados y 2 pesos',
    /diasApuntados >= 4 && pesos\.length >= 2/.test(FN));
  check('se le dice al modelo que dia es hoy', FN.includes('HOY es'));
}

console.log(`\n${ok} pasan · ${mal} fallan`);
process.exit(mal ? 1 : 0);
