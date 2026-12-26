// Ningún fallo se traga sin decidirlo a propósito.
//
// Había TRECE `catch(){}` vacíos en la app. Cada uno es un fallo que
// ocurre y del que nadie se entera nunca.
//
// No es teoría: uno de ellos era `guardarChequeo`. Si ese guardado
// fallaba, el lunes siguiente el cuestionario volvía a salir como si no
// se hubiera contestado — otra consulta de IA gastada y un segundo ajuste
// de calorías por el mismo periodo. Nadie lo habría relacionado jamás.
//
// Los peores eran los que decían "guardado" ANTES de que la base
// contestara: los macros nuevos y las calorías que acaba de decidir la
// IA. Se veían en pantalla, no estaban en la base, y al recargar volvían
// los viejos sin explicación.
//
// Callar puede estar bien —hay casos donde lo correcto es no molestar—,
// pero tiene que ser una DECISIÓN escrita, no un descuido. Esta prueba
// exige justamente eso: que cada silencio lleve su porqué al lado.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');

let ok = 0, mal = 0;
const check = (n, cond, extra = '') => {
  if (cond) { ok++; console.log(`  PASA  ${n}`); }
  else { mal++; console.log(`  FALLA ${n}${extra ? '\n        ' + extra : ''}`); }
};

const lineas = APP.split('\n');

console.log('\n— Cada silencio lleva su porqué —');
{
  const vacios = [];
  lineas.forEach((l, i) => {
    if (/\['catch'\]\(function\(\)\{\}\)/.test(l)) vacios.push(i + 1);
  });

  // Se mira en la MISMA línea (comentario al final) y en las seis de
  // alrededor: unos van antes de la llamada y otros justo después.
  const justificado = (n) => {
    const desde = Math.max(0, n - 7), hasta = Math.min(lineas.length, n + 4);
    // Con y sin tilde: el fuente mezcla las dos formas y una prueba no
    // puede fallar por un acento.
    return /en silencio|CALLA A PROP[OÓ]SITO|no molestar/i.test(lineas.slice(desde, hasta).join('\n'));
  };

  const sinJustificar = vacios.filter((n) => !justificado(n));
  check('no queda ningún silencio sin explicar', sinJustificar.length === 0,
    sinJustificar.length
      ? 'líneas ' + sinJustificar.join(', ') + ' se tragan un fallo y no dicen por qué'
      : '');

  // Y que no vuelvan a crecer sin querer. Trece era el número de partida.
  //
  // SUBIÓ A SIETE el 27 de octubre de 2026, y el séptimo es el guardado de
  // lo que el cierre aprende de cada persona. Se decidió callar porque lo
  // peor que pasa es que el lunes siguiente se decida con una nota de hace
  // dos semanas en vez de una de hace una: peor, no grave. Y la
  // alternativa era un aviso rojo encima del mensaje del cierre, justo
  // mientras la persona está leyendo sus calorías nuevas.
  //
  // SUBIÓ A NUEVE el 30 de octubre de 2026, y los dos nuevos son de la
  // misma familia: cosas que la app hace sola, que nadie pidió, y que no
  // tienen arreglo posible por parte de quien las sufre.
  //
  //   · El peso del perfil puesto al día desde la báscula. La pantalla y
  //     la cuenta ya están bien cuando esto corre; lo único que puede
  //     fallar es la copia al servidor, y se reintenta en la siguiente
  //     apertura sin que nadie tenga que hacer nada.
  //   · La fila de la semana guardada con la IA apagada. Nadie la pidió,
  //     nadie la está esperando y la semana sigue siendo esta hasta el
  //     lunes: hay seis días de reintentos por delante.
  //
  // SUBIÓ A DIEZ el 21 de diciembre de 2026, y el décimo es `estirarRacha`:
  // la consulta que pregunta por las fechas de más atrás cuando la racha
  // llega al borde de los sesenta días cargados. Es de la misma familia que
  // los dos de arriba. Nadie la pide, nadie la espera, y si no contesta lo
  // que se ve es la racha corta, que es lo que ya había antes de preguntar.
  // Avisar de esto sería estrenar un aviso para decir que un número que
  // nadie estaba mirando se quedó como estaba.
  //
  // El número se sube A MANO y con el motivo escrito a propósito: es lo que
  // obliga a que añadir un silencio sea una decisión y no un descuido.
  check('y son pocos y contados', vacios.length <= 10,
    `hay ${vacios.length}; cada uno nuevo es un fallo que nadie va a ver`);
}

console.log('\n— Lo que decide calorías nunca calla —');
{
  // Estas dos son las que costaban de verdad: la pantalla enseñaba unos
  // números y la base guardaba otros.
  // La función entera, contando llaves. ANTES ERA UNA VENTANA DE 1600
  // CARACTERES y se rompió sola: la función creció a 1942 y el `.catch` que
  // esta comprobación busca quedó en el 1777, fuera del recorte. La prueba
  // se puso roja sin que el aviso hubiera desaparecido de ningún sitio.
  //
  // Un número de caracteres no es una frontera: la de verdad es la llave que
  // cierra.
  const cuerpoDe = (cabecera) => {
    const i = APP.indexOf(cabecera);
    if (i < 0) throw new Error('no encuentro: ' + cabecera);
    let n = 0, j = APP.indexOf('{', i);
    for (; j < APP.length; j++) {
      if (APP[j] === '{') n++;
      else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
    }
    throw new Error('llaves sin cerrar en ' + cabecera);
  };

  const ap = cuerpoDe('function aplicarCaloriasNuevas(');
  check('las calorías de la IA avisan si no se guardan',
    /Tus calorías nuevas no se guardaron/.test(ap),
    'sin esto, el domingo siguiente el entrenador decide sobre una meta que nunca existió');

  const wc = cuerpoDe("getElementById('wcAccept').addEventListener('click', function()");
  const gp = cuerpoDe('function guardarPerfilY(');
  check('los macros a mano también', /guardarPerfilY\(/.test(wc) && /No se pudo guardar/.test(gp));
  // Y el "guardado" se dice DESPUÉS de que la base conteste, no antes.
  check('el aviso de éxito va después de la respuesta',
    /return sbActualizarPerfil\(campos\)\.then\(function\(\)\{[\s\S]*?listo\(\);\s*\}, function\(e\)/.test(gp) &&
    wc.indexOf('this, function(){') > 0 &&
    wc.indexOf('this, function(){') < wc.indexOf("'Macros guardados'"),
    'decir «guardado» antes de que conteste la base es prometer algo que no ha pasado');
}

console.log('\n— Lo que se carga avisa si no llega —');
{
  // Calladas, la app se ve vacía: parece que no hay rutina, ni
  // entrenamientos, ni fotos. Y quien lo cree los vuelve a meter.
  check('la rutina', /No pude cargar tu rutina/.test(APP));
  check('los entrenamientos', /No pude cargar tus entrenamientos/.test(APP),
    'sin ellos el cierre del domingo decide sin saber lo que entrenaste');
  check('las fotos', /No pude traer tus fotos/.test(APP));
}

console.log('\n— Lo que ya se dio por hecho en pantalla —');
{
  // Estos dicen "listo" antes de que la base conteste. Si falla, hay que
  // desdecirse.
  check('el evento cancelado', /Sigue apuntado, inténtalo otra vez/.test(APP),
    'la app decía «quitado» y el evento seguía repartiendo la semana');
  check('el nombre del día de rutina', /No se pudo guardar el día/.test(APP));
  // El peor: en el panel, un plan que no carga y se guarda encima BORRA el
  // que esa persona sí tenía.
  check('el plan de un cliente en el panel',
    /No guardes o lo sobrescribes/.test(APP),
    'callarlo convierte un fallo de red en perdida de datos de otra persona');
}

console.log(`\n${ok} pasan · ${mal} fallan`);
process.exit(mal ? 1 : 0);
