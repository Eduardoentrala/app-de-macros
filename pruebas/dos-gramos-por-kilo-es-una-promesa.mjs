// `macrosPara` pone `peso * 2` al darse de alta y nadie lo vuelve a mirar.
// El peso sí se actualiza solo —la báscula lo mete en el perfil cada
// semana— y con él se mueven el basal y el suelo de calorías; la proteína
// se quedaba en el número de aquel día.
//
// El caso real que lo destapó: 147 g con 82 kg. 1,79 g/kg, con 2
// prometidos. `repartirSinTocarProteina` paró la hemorragia pero no
// devolvió lo perdido: conservar no es reparar.
//
// Esto ejecuta `cuidarLaProteina` de verdad, con campos de mentira pero
// funciones reales.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + String(extra) : '')); }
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

// Un campo de formulario con lo justo para que `leerMetas` lo lea.
const campo = (v) => ({ value: String(v) });

function correr({ P, C, G, peso, conds = [], haySesion = true, topeProt = null,
                 sinGasto = false }) {
  const goalP = campo(P), goalC = campo(C), goalG = campo(G);
  const guardado = [];
  const fallos = [];
  let pintado = 0;

  const correrlo = new Function(
    'goalP','goalC','goalG','gastoEstimado','condicionesElegidas',
    'ajustarPorSalud','sesion','sbActualizarPerfil','actualizarMetas',
    'apuntarFallo','num', `
    var metasVigentes = null, MI_PERFIL = null;
    ${fn('function leerMetas(')}
    ${fn('function escribirMetas(')}
    ${fn('function calDe(')}
    ${fn('function repartirSinTocarProteina(')}
    ${fn('function conTopesDeColumna(')}
    ${fn('function cuidarLaProteina(')}
    return function(){ return { movio: cuidarLaProteina(), metas: leerMetas() }; };`)(
    goalP, goalC, goalG,
    () => (sinGasto ? null : { peso, gasto: 2500, tmb: 1800 }),
    () => conds,
    // El de verdad es largo y tiene su propia prueba; aquí solo hace falta
    // la mitad que importa: el tope renal.
    (base) => ({ P: topeProt === null ? base.P : Math.min(base.P, Math.round(base.peso * topeProt)),
                 C: base.C, G: base.G }),
    haySesion ? { user: { id: 'x' } } : null,
    (payload) => { guardado.push(payload); return { catch: () => {} }; },
    () => { pintado++; },
    (d) => fallos.push(d),
    (el, tope) => Math.max(0, Math.min(tope, Math.round(Number(el.value) || 0)))
  );
  const r = correrlo();
  return { ...r, guardado, fallos, pintado };
}

console.log('\nEl caso real: 147 g con 82 kg');
let r = correr({ P: 147, C: 216, G: 66, peso: 82 });
ok(r.movio === true, 'se mueve: 1,79 g/kg no son 2');
ok(r.metas.P === 164, 'sube a 164 g, que son los 2 g/kg de sus 82 kg',
   'dice ' + r.metas.P);

// LO QUE NO PUEDE PASAR: que subir la proteína suba las calorías. El
// déficit es la decisión del cierre; esto solo reparte lo que ya había.
const antes = 147 * 4 + 216 * 4 + 66 * 9;
const ahora = r.metas.P * 4 + r.metas.C * 4 + r.metas.G * 9;
ok(Math.abs(ahora - antes) <= 3,
   'y las calorías no se mueven: ' + antes + ' -> ' + ahora);
ok(r.metas.C < 216 && r.metas.G < 66,
   'los gramos salen de carbo Y de grasa, no de uno solo',
   JSON.stringify(r.metas));
ok(r.guardado.length === 1 &&
   r.guardado[0].goal_protein_g === 164 &&
   r.guardado[0].goal_carbs_g === r.metas.C &&
   r.guardado[0].goal_fat_g === r.metas.G,
   'y se guarda en el perfil lo mismo que enseña la pantalla',
   JSON.stringify(r.guardado));
ok(r.pintado === 1, 'y la pantalla se repinta una vez');

console.log('\nEs un SUELO: lo que ya está bien no se toca');
r = correr({ P: 164, C: 206, G: 63, peso: 82 });
ok(r.movio === false, 'justo en el suelo, no se mueve');
ok(r.guardado.length === 0, 'y no se escribe nada: ni una llamada de red');

r = correr({ P: 200, C: 180, G: 55, peso: 82 });
ok(r.movio === false, 'y por encima tampoco: un entrenador puede pedir más');
ok(r.metas.P === 200, 'sus 200 g siguen ahí', r.metas.P);

console.log('\nY sigue al peso, que es lo que lo hace listo y no fijo');
ok(correr({ P: 147, C: 216, G: 66, peso: 78 }).metas.P === 156,
   'con 78 kg el suelo son 156, no los 164 de antes');
ok(correr({ P: 160, C: 216, G: 66, peso: 78 }).movio === false,
   'y al adelgazar, 160 g ya está por encima de su suelo nuevo');

console.log('\nLos topes que mandan por encima de los 2 g/kg');
// El riñón. `ajustarPorSalud` es quien sabe de esto, y manda.
r = correr({ P: 80, C: 216, G: 66, peso: 82, conds: ['renal'], topeProt: 1.2 });
ok(r.metas.P === Math.round(82 * 1.2),
   'con tope renal sube hasta 1,2 g/kg y ni un gramo más, no a los 2',
   'dice ' + r.metas.P);

// Y POR ENCIMA DEL TOPE NO LO BAJA, que es lo que lo hace un suelo y no
// una cifra. Quien está en 110 con el riñón tocado tiene un problema, pero
// no es esta función la que lo arregla: bajarle la proteína aquí, callando,
// sería tomar sola una decisión médica. De eso va `ajustarPorSalud`, que
// corre al darse de alta y en cada cierre, y que además lo avisa.
r = correr({ P: 110, C: 216, G: 66, peso: 82, conds: ['renal'], topeProt: 1.2 });
ok(r.movio === false && r.metas.P === 110,
   'y por encima del tope renal no toca nada: un suelo nunca baja',
   JSON.stringify(r.metas));

// La mitad de las calorías. Sin sitio para la grasa se cambia un problema
// por otro: es la misma regla que ya tenía `repartirSinTocarProteina`.
r = correr({ P: 60, C: 100, G: 30, peso: 120 });
const calPoco = 60 * 4 + 100 * 4 + 30 * 9;
ok(r.movio === true && r.metas.P * 4 <= calPoco / 2,
   'con 120 kg y pocas calorías, el tope de la mitad corta antes que los 2 g/kg',
   r.metas.P + ' g de ' + calPoco + ' cal');
ok(r.metas.P < 240,
   'o sea: no le pone los 240 g que dirían sus kilos',
   'dice ' + r.metas.P);

console.log('\nY cuando no hay con qué, no inventa');
ok(correr({ P: 147, C: 216, G: 66, peso: 0 }).movio === false,
   'sin peso no hay suelo que calcular');
// Y con el perfil a medias `gastoEstimado` devuelve null, no un cero.
// Esto corre en CADA apertura de la app: sin el guardia reventaria y
// dejaria un fallo apuntado cada vez, a quien aun no ha acabado de
// registrarse.
{
  const r0 = correr({ P: 147, C: 216, G: 66, peso: 82, sinGasto: true });
  ok(r0.movio === false && r0.fallos.length === 0 && r0.guardado.length === 0,
     'y con el perfil a medias no revienta ni apunta fallos',
     JSON.stringify(r0.fallos));
}
ok(correr({ P: 0, C: 0, G: 0, peso: 82 }).movio === false,
   'sin calorías tampoco');
r = correr({ P: 147, C: 216, G: 66, peso: 82, haySesion: false });
ok(r.movio === true && r.guardado.length === 0,
   'sin sesión se arregla la pantalla pero no se llama a la base');

console.log('\nY corre donde tiene que correr');
// El orden importa de verdad: el suelo es `peso * 2` y el peso que vale
// es el que acaba de traer la bascula. Al reves se calcularia sobre el
// cuerpo de la semana pasada.
const arranque = APP.slice(APP.indexOf('PESO_CINTURA_LISTOS = true;'));
const iPeso = arranque.indexOf('ponerPesoDeLaBascula();');
const iProt = arranque.indexOf('cuidarLaProteina()');
const iCint = arranque.indexOf('pintarCintura();');
ok(iPeso > -1 && iProt > iPeso && iCint > iProt,
   'al abrir la app, DESPUES del peso de la bascula y no antes',
   'peso ' + iPeso + ', proteina ' + iProt + ', cintura ' + iCint);
ok(/aplicarCaloriasNuevas\(r\.cal_nueva\);[\s\S]{0,400}cuidarLaProteina\(\)/.test(APP),
   'y en el cierre, despues de que se decidan las calorias');
ok(/if\(r\.ajusto && r\.cal_nueva\) aplicarCaloriasNuevas[\s\S]{0,400}\n\s*try\{ cuidarLaProteina/.test(APP),
   'y fuera de ese `if`: tambien la semana que no se ajusta nada');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
