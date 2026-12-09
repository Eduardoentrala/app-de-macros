// La hoja del entrenador no guardaba gramos: guardaba calorías.
//
// Mandaba `ajustar_calorias(cliente, calorias, motivo)` y el reparto lo
// hacía la base: la proteína se queda, la grasa mantiene su proporción,
// los carbohidratos son el resto. Por eso en pantalla había un número y
// dos botones de cien, y por eso no se podía decir «a esta persona, 200
// de carbos y 80 de grasa».
//
// Que es justo lo que hace falta cuando los gramos los decide una
// enfermedad y no una regla de tres.
//
// Y LOS TOPES DE SALUD AVISAN, NO IMPIDEN. Viven en `REGLAS_SALUD`, que
// es donde se calculan los macros la primera vez. Quien teclea aquí es
// el entrenador, que a veces tiene un motivo para pasarse; decirle «no
// puedes» sería quitarle la última palabra sobre sus propios clientes.
// Enterarse por accidente, tampoco.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP  = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8');
const SQL  = readFileSync(join(RAIZ, 'supabase', 'migrations',
                               '0084_los_gramos_a_mano.sql'), 'utf8');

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
// El aviso de los topes, ejecutado con las condiciones de verdad.
// ------------------------------------------------------------------
const hacer = (metricas) => new Function('REGLAS_SALUD', 'METRICAS',
  sinC(APP.slice(APP.indexOf('var REGLAS_SALUD = {'), APP.indexOf('function ajustarPorSalud'))) +
  sinC(fn('function topesPasados(conds, m){')) +
  '; return topesPasados;'
)(undefined, metricas);

// Se le pasa `REGLAS_SALUD` como undefined a propósito: la fuente de
// arriba ya la declara, y así la tabla que se prueba es la de la app.
const avisar = (conds, P, C, G, peso) => {
  const cal = P * 4 + C * 4 + G * 9;
  return hacer({ peso: peso })(conds, { P, C, G, cal });
};

console.log('\nAvisa cuando los gramos se pasan de su tope');
{
  // Su papá: diabetes 2 (carbos al 40%) e hipertensión.
  const suyo = avisar(['diabetes_2', 'hipertension'], 157, 245, 93, 78);
  ok(suyo.length === 0,
     'sus gramos de hoy no avisan de nada',
     'son 40,1% de carbohidratos, que es su propio tope redondeado: avisar ' +
     'del número\n         que la app calculó enseña a ignorar el aviso. ' +
     'Salió: ' + JSON.stringify(suyo));

  // Y si se teclean 320 de carbohidratos: 157·4 + 320·4 + 93·9 = 2.745,
  // de las que 1.280 son carbohidrato. El 47%.
  const pasado = avisar(['diabetes_2', 'hipertension'], 157, 320, 93, 78);
  ok(pasado.length === 1, 'pasarse sí avisa', JSON.stringify(pasado));
  ok(/47%/.test(pasado[0]), 'y dice en cuánto queda', pasado[0]);
  ok(/40%/.test(pasado[0]), 'y contra qué tope', pasado[0]);
}

console.log('\nY la hipertensión no avisa de nada, que no acota macros');
{
  const t = avisar(['hipertension'], 157, 400, 93, 78);
  ok(t.length === 0, 'por mucho carbohidrato que se le ponga',
     'su regla es la sal, no los gramos. Avisar aquí sería inventarse un ' +
     'tope que la\n         app no aplica. Salió: ' + JSON.stringify(t));
}

console.log('\nY el tope del riñón se mide por kilo, no por porcentaje');
{
  // 0,8 g/kg sobre 78 kg son 62 g. 157 es más del doble.
  const t = avisar(['enfermedad_renal'], 157, 245, 93, 78);
  ok(t.length === 1, 'se avisa', JSON.stringify(t));
  ok(/2,0 g de proteína por kilo/.test(t[0]), 'con los gramos por kilo', t[0]);
  ok(/0,8/.test(t[0]), 'y el tope que tiene', t[0]);

  // Sin peso no se puede calcular, y un aviso inventado es peor que
  // ninguno.
  ok(avisar(['enfermedad_renal'], 157, 245, 93, 0).length === 0,
     'y sin su peso no se inventa el aviso',
     'g/kg sin kg no es un número');
}

console.log('\nY el más estrecho manda cuando hay varias');
{
  // diabetes_1 acota al 45% y diabetes_2 al 40%. Juntas, 40.
  const t = avisar(['diabetes_1', 'diabetes_2'], 150, 290, 90, 78);
  ok(t.length === 1 && /40%/.test(t[0]),
     'se avisa contra el tope más bajo', JSON.stringify(t));
}

console.log('\nY sin condiciones no hay aviso que dar');
{
  ok(avisar([], 170, 400, 56, 71).length === 0, 'sin condiciones, nada');
  ok(avisar(null, 170, 400, 56, 71).length === 0, 'con nulo tampoco',
     'la columna admite nulo');
  ok(avisar(['inventada'], 170, 400, 56, 71).length === 0,
     'y una condición que no está en la tabla no avisa de nada');
}

// ------------------------------------------------------------------
console.log('\nY el botón sabe cuál de los dos mandos se tocó');
{
  const guardar = sinC(APP.slice(APP.indexOf("getElementById('acGuardar')")));
  const hasta = guardar.indexOf('sbMetricas');
  const trozo = guardar.slice(0, hasta);

  ok(/MODO_GRAMOS/.test(trozo), 'el guardar mira cuál mandó');
  ok(/ajustar_macros/.test(trozo) && /ajustar_calorias/.test(trozo),
     'y hay dos caminos, no uno',
     'uno escribe los tres números tal cual y el otro reparte; son dos ' +
     'formas de decir\n         lo mismo y ninguna sobra');
  ok(/p_prot: P, p_carb: C,/.test(trozo.replace(/\s+/g, ' ')) ||
     /p_prot: P/.test(trozo),
     'el de gramos manda los tres');

  // Tocar las calorías vuelve a poner los gramos: si no, lo plegado
  // escondería unos números viejos que se guardarían al abrirlo.
  const sinc = sinC(APP.slice(APP.indexOf("getElementById('acCal').addEventListener('input', function(){")));
  ok(/repartir\(CAL_DE/.test(sinc.slice(0, 600)),
     'y tocar las calorías rehace los tres gramos',
     'si no, se guardarían unos gramos viejos que la pantalla ya no enseña');
  ok(/MODO_GRAMOS = false/.test(sinc.slice(0, 600)),
     'y devuelve el mando a las calorías');

  const mov = sinC(fn('function mover(n){'));
  ok(/MODO_GRAMOS = false/.test(mov),
     'y los botones de cien, también',
     'pulsar −100 después de teclear gramos tiene que mandar sobre ellos');
}

// ------------------------------------------------------------------
console.log('\nY la pantalla tiene dónde');
{
  ok(/id="acP"/.test(HTML) && /id="acC"/.test(HTML) && /id="acG"/.test(HTML),
     'los tres campos existen');
  ok(/id="acGramosOjo"/.test(HTML), 'y el sitio del aviso');
  ok(/<details class="cal-gramos"/.test(HTML),
     'plegados, que teclear los tres es lo raro',
     'abierto siempre empuja el botón de guardar fuera de la pantalla');
  ok(/max="600"/.test(HTML) && /max="900"/.test(HTML) && /max="400"/.test(HTML),
     'con los topes de las columnas de la base');
}

// ------------------------------------------------------------------
console.log('\nY la función de la base hace lo mismo que la de antes');
{
  ok(/es_super_admin\(\) or public\.mi_rol\(\) in \('coach', 'org_admin'\)/.test(SQL),
     'la misma puerta de rol');
  ok(/puede_ver\(p_cliente\)/.test(SQL),
     'y la misma de cliente',
     'es `security definer`: sin esto un entrenador le cambia la comida a ' +
     'los clientes\n         de otro');
  ok(/insert into public\.ajustes_calorias/.test(SQL),
     'deja la misma fila en el historial',
     'sin rastro, el cierre del lunes no vería que alguien los movió y se ' +
     'los volvería\n         a mover: es lo que `calorias_movidas_a_mano` existe para impedir');
  ok(/p_prot, p_carb, p_grasa/.test(SQL.replace(/\s+/g, ' ')),
     'y guarda los gramos que se le dan');
  ok(!/v_rat|v_resto|v_gcal/.test(SQL),
     'sin repartir nada, que es toda la diferencia',
     'si repartiera, teclear los tres números no serviría de nada');
  ok(/if v_cal < 800 or v_cal > 6000/.test(SQL),
     'con el mismo rango de calorías sobre la suma');
  ok(/p_prot = v\.goal_protein_g and p_carb = v\.goal_carbs_g/.test(SQL.replace(/\s+/g, ' ')),
     'y guardar lo mismo no apunta nada',
     'dejaría una fila en el historial y, peor, arrancaría el bloqueo de ' +
     'siete días:\n         el cierre del lunes se quedaría sin ajustar por ' +
     'un botón que no cambió nada');
  ok(/revoke execute on function public\.ajustar_macros/.test(SQL) &&
     /grant {2}execute on function public\.ajustar_macros/.test(SQL),
     'y los permisos se cierran y se abren a mano');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exitCode = fallan ? 1 : 0;
