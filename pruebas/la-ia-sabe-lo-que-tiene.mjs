// La app sabía que era diabético. La IA, no.
//
// `condiciones` y `nota_salud` viven en la base desde hace meses y mandan
// en las cuentas: `ajustarPorSalud` le pone topes a los macros. Pero no
// salían de la app. En toda la función del servidor la salud aparecía una
// sola vez, en una línea que le dice al modelo que los diagnósticos
// «vienen aparte y no son cosa tuya». Venían aparte a ninguna parte.
//
// Medido en una cuenta de verdad: un hombre con diabetes 2 e
// hipertensión.
//
//   P157 C245 G93 = 2.445 cal  ->  carbohidratos al 40,1%
//   REGLAS_SALUD.diabetes_2.topeCarbPct = 0.40
//
// Los gramos YA llevaban el tope. Y su plan le ponía de desayuno 70 g de
// avena, un plátano y leche: respeta el 40% del día y mete el golpe de
// carbohidrato de una sentada, que en diabetes 2 es justo lo que importa.
// De la sal, nada.
//
// LO QUE SE ARREGLA NO ES EL NÚMERO, ES LO QUE SE LE DICE AL MODELO. Y se
// le dice la regla que las cuentas YA aplicaron, no una que él razone: si
// razonara, el texto del plan y los números de la pantalla podrían decir
// cosas distintas y no habría forma de saber cuál está mal.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const FN  = readFileSync(join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8')
              .replace(/\r\n/g, '\n');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// El bloque de algo, contando llaves. Nada de ventanas de N caracteres.
function bloque(texto, cabecera, abre = '{', cierra = '}') {
  const i = texto.indexOf(cabecera);
  if (i < 0) return null;
  let n = 0;
  for (let j = texto.indexOf(abre, i); j < texto.length; j++) {
    if (texto[j] === abre) n++;
    else if (texto[j] === cierra) { n--; if (!n) return texto.slice(i, j + 1); }
  }
  return null;
}
const sinC = (s) => String(s || '').replace(/^[ \t]*\/\/.*$/gm, '');

// ------------------------------------------------------------------
// El ayudante del servidor, ejecutado.
// ------------------------------------------------------------------
const fuente =
  sinC(bloque(FN, 'const SALUD: Record<string, string> = {')) + '\n' +
  sinC(bloque(FN, 'function textoDeSalud(')) + '\n' +
  'return { SALUD: SALUD, texto: textoDeSalud };';
const srv = new Function(fuente.replace(/: Record<string, string>/g, '')
                                .replace(/: unknown/g, '')
                                .replace(/\(t\): t is string =>/g, '(t) =>')
                                .replace(/: string/g, ''))();

// ------------------------------------------------------------------
console.log('\nLas dos tablas de salud no se pueden separar');
{
  // La de la app es la que calcula los gramos. La del servidor es la que
  // se los explica al modelo. Si una crece y la otra no, el plan se
  // escribe sin saber un tope que los números sí están aplicando —y no
  // da error en ninguna parte: simplemente sale un plan que no cuadra.
  const tablaApp = bloque(APP, 'var REGLAS_SALUD = {');
  ok(!!tablaApp, 'la tabla de la app existe');

  const clavesApp = (sinC(tablaApp).match(/^\s{4}([a-z_0-9]+):\s*\{/gm) || [])
    .map((l) => l.trim().replace(/:.*$/, ''));
  const clavesSrv = Object.keys(srv.SALUD);

  ok(clavesApp.length >= 11, 'y tiene las condiciones dentro',
     clavesApp.length + ': ' + clavesApp.join(', '));

  const faltanEnSrv = clavesApp.filter((k) => clavesSrv.indexOf(k) < 0);
  ok(faltanEnSrv.length === 0,
     'todas las de la app están en el servidor',
     'sin decir: ' + faltanEnSrv.join(', ') +
     '\n         los gramos aplicarían un tope que el modelo no sabe que existe');

  const sobranEnSrv = clavesSrv.filter((k) => clavesApp.indexOf(k) < 0);
  ok(sobranEnSrv.length === 0,
     'y ninguna de más en el servidor',
     'de más: ' + sobranEnSrv.join(', ') +
     '\n         se le contaría al modelo una condición que la app no sabe marcar');

  // Y LOS NÚMEROS. Que la clave exista en los dos sitios no sirve si el
  // servidor dice «45%» donde la app aplica 40: el plan diría una cosa y
  // la pantalla otra, y las dos con cara de verdad.
  const topes = {};
  for (const m of sinC(tablaApp).matchAll(
         // El final de la tabla cuenta: `bloque` corta en la llave que
         // cierra, sin el `;`, así que pedir `};` dejaba fuera la última
         // entrada —`lactancia` y sus +450— sin que nada lo dijera.
         /^\s{4}([a-z_0-9]+):\s*\{([\s\S]*?)(?=^\s{4}[a-z_0-9]+:\s*\{|\n\s*\}\s*$)/gm)) {
    const carb  = /topeCarbPct:\s*([0-9.]+)/.exec(m[2]);
    const grasa = /topeGrasaPct:\s*([0-9.]+)/.exec(m[2]);
    const prot  = /topeProtGkg:\s*([0-9.]+)/.exec(m[2]);
    const extra = /extraCal:\s*([0-9]+)/.exec(m[2]);
    topes[m[1]] = {
      carb:  carb  ? Math.round(Number(carb[1])  * 100) : null,
      grasa: grasa ? Math.round(Number(grasa[1]) * 100) : null,
      prot:  prot  ? Number(prot[1]) : null,
      extra: extra ? Number(extra[1]) : null,
    };
  }
  ok(Object.keys(topes).length >= 11, 'se leen los topes de la app',
     JSON.stringify(topes));

  const malos = [];
  for (const k of Object.keys(topes)) {
    const dice = srv.SALUD[k] || '';
    const t = topes[k];
    if (t.carb  !== null && dice.indexOf(t.carb + '%')  < 0) malos.push(k + ' carb ' + t.carb);
    if (t.grasa !== null && dice.indexOf(t.grasa + '%') < 0) malos.push(k + ' grasa ' + t.grasa);
    if (t.prot  !== null && dice.indexOf(String(t.prot).replace('.', ',')) < 0)
      malos.push(k + ' prot ' + t.prot);
    if (t.extra !== null && dice.indexOf('+' + t.extra) < 0) malos.push(k + ' extra ' + t.extra);
  }
  ok(malos.length === 0,
     'y cada tope se dice con el MISMO número que se aplica',
     'no cuadran: ' + malos.join(' · ') +
     '\n         el modelo escribiría un plan contra un tope distinto del que ' +
     'tienen los gramos');
}

// ------------------------------------------------------------------
console.log('\nY lo que se le dice está en su sitio');
{
  const d2 = srv.texto(['diabetes_2'], null);
  ok(/40%/.test(d2), 'el tope que ya se aplicó se nombra',
     'sin el número, el modelo se inventa el suyo');
  ok(/REPÁRTELOS|reparte|repartid/i.test(d2),
     'y lo que el número NO puede decir: que se reparta',
     'el mismo total de una sentada sube más la glucosa que en tres. Eso no ' +
     'cabe en\n         un porcentaje diario, solo en el texto');

  const hta = srv.texto(['hipertension'], null);
  ok(/NO CAMBIAN/.test(hta),
     'de la hipertensión se dice que NO mueve las calorías',
     'es la pregunta que se hizo en voz alta: «supongo que las calorías ' +
     'varían».\n         No varían, y decírselo al modelo evita que las mueva él');
  ok(/sal/i.test(hta) && /5 g/.test(hta), 'y lo que sí importa: la sal');

  const renal = srv.texto(['enfermedad_renal'], null);
  ok(/0,8 g/.test(renal), 'el tope renal se dice con su número');
  ok(/nunca sugieras subirla|no.*subirla/i.test(renal),
     'y que no se sugiera subir la proteína',
     'es el único tope de la tabla que no se negocia: 2 g/kg en un riñón ' +
     'tocado hace daño');
}

// ------------------------------------------------------------------
console.log('\nY hay una raya que no se cruza');
{
  const t = srv.texto(['diabetes_2', 'hipertension'], null);
  ok(/no eres su médico/i.test(t), 'se le dice que no es el médico');
  ok(/medicamentos|dosis/i.test(t), 'ni habla de medicinas ni de dosis',
     'un «ya vas bien, baja la metformina» es el peor fallo posible de esta ' +
     'app');
  ok(/análisis/i.test(t), 'ni interpreta análisis');
  ok(/controlado/i.test(t), 'ni dice que algo «ya está controlado»',
     'suena inofensivo y es exactamente lo que hace que alguien deje de ir ' +
     'al doctor');
  ok(/no los recalcules/i.test(t),
     'y que los números ya vienen hechos, que no los rehaga',
     'los topes los aplicó la app; si el modelo los recalcula, la pantalla y ' +
     'el plan\n         dicen cosas distintas');
  ok(/QUÉ comida escribes, no CUÁNTA/.test(t),
     'dicho en una frase que no se puede malinterpretar');
}

// ------------------------------------------------------------------
console.log('\nY sin nada que decir, no se dice nada');
{
  ok(srv.texto([], null) === '', 'sin condiciones ni nota, vacío',
     'un encabezado vacío el modelo lo lee como «no tiene nada», que no es ' +
     'lo mismo\n         que «no se sabe»');
  ok(srv.texto(null, null) === '', 'y con nulos, igual',
     'la columna admite nulo y una cuenta vieja lo tiene');
  ok(srv.texto(['inventada_que_no_existe'], null) === '',
     'y una condición que no está en la tabla no deja encabezado suelto');

  const soloNota = srv.texto([], '  Toma metformina por la mañana.  ');
  ok(/metformina/.test(soloNota), 'pero la nota del entrenador sola sí sale',
     'se escribe a mano justo para lo que las casillas no cubren');
  ok(/no eres su médico/i.test(soloNota),
     'y la raya va también cuando solo hay nota',
     'es cuando más falta hace: ahí es donde aparece el nombre de una ' +
     'pastilla');
}

// ------------------------------------------------------------------
console.log('\nY se junta bien cuando hay varias');
{
  const t = srv.texto(['diabetes_2', 'hipertension', 'colesterol_alto'], 'Sin sal añadida.');
  ok((t.match(/^- /gm) || []).length === 3, 'las tres salen',
     JSON.stringify((t.match(/^- /gm) || []).length));
  ok(/Sin sal añadida/.test(t), 'y la nota del entrenador detrás');
  ok(t.indexOf('no eres su médico') < t.indexOf('- '),
     'con la raya ANTES de la lista',
     'detrás se lee como una coletilla; delante manda sobre lo que sigue');
}

// ------------------------------------------------------------------
console.log('\nY llega a las tres acciones');
{
  const LIMPIO = sinC(FN);

  const plan = bloque(LIMPIO, "if (accion === 'plan') {");
  ok(/condiciones, nota_salud/.test(plan), 'el plan las lee de la BASE',
     'del cuerpo de la petición las manda quien sea');
  ok((plan.match(/^\s*suSalud \+$/gm) || []).length === 2,
     'y entran en las DOS ramas del plan',
     'hay una para escribir de cero y otra para copiar el de otra persona; ' +
     'la segunda\n         es justo la que se usó con sus papás');

  const chat = bloque(LIMPIO, "if (accion === 'chat') {");
  ok(/textoDeSalud\(/.test(chat), 'el chat también',
     'es donde pregunta «¿me puedo comer esto?»: a un diabético le CABE un ' +
     'refresco\n         en los carbohidratos del día, y eso no lo hace buena idea');

  const semana = bloque(LIMPIO, "if (accion === 'semana') {");
  ok(/textoDeSalud\(/.test(semana), 'y el cierre de los lunes',
     'decide a cuántas calorías se queda la semana que viene');

  // Y de la base, no del cuerpo: en las tres.
  for (const [n, b] of [['plan', plan], ['chat', chat], ['semana', semana]]) {
    ok(!/cuerpo\.(condiciones|nota_salud)/.test(b),
       'y ' + n + ' no se fía de lo que venga en la petición',
       'cualquiera puede mandar «no tengo nada» y quedarse sin topes');
  }
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exitCode = fallan ? 1 : 0;
