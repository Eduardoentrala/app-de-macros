// UN CERO QUE NO SE PUEDE MOVER ES PEOR QUE NO DECIR NADA.
//
//  La ficha de cada persona enseñaba «Cardio esta semana: 0 min de 90» y
//  «Cardio en el mes: 0 min». A todo el mundo. Para siempre.
//
//  Porque la app NO TIENE DÓNDE APUNTAR CARDIO. La tabla `cardio_logs`
//  existe desde la migración 0001 y nadie escribe nunca en ella, y
//  `cardio_goal_min` tampoco se pone en ningún sitio: ese «de 90» era el
//  valor por defecto de la columna.
//
//  Y un cero así no se lee como «la app no lo registra». Se lee como «esta
//  persona no hace nada de cardio». En la ficha que un entrenador mira
//  para decidir qué cambiarle a alguien, eso es peor que un hueco.
//
//  Ya se había quitado de «Mis Semanas» por esta misma razón. La ficha se
//  quedó atrás, y lo vio él mirando la de Ingrid.
//
//  ESTA PRUEBA ES UN GUARDIA: mientras no haya forma de apuntarlo, que no
//  vuelva a aparecer en una tercera pantalla.
import { readFileSync } from 'fs';

const APP  = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
// SIN LOS COMENTARIOS. Esta prueba busca la PALABRA «cardio» en el código,
// y el código explica largamente por qué se quitó el cardio: las tres
// primeras comprobaciones fallaron leyendo sus propias explicaciones.
const CODIGO = APP.split('\n')
  .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
  .join('\n');

let pasan = 0, fallan = 0;
const ok = (c, t, extra) => { if (c) { pasan++; console.log('  ok  ' + t); }
  else { fallan++; console.log('  FALLA  ' + t + (extra ? '\n         ' + extra : '')); } };

function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no está: ' + cab);
  let j = APP.indexOf('{', i), n = 0;
  for (let k = j; k < APP.length; k++) {
    if (APP[k] === '{') n++;
    else if (APP[k] === '}' && --n === 0) return APP.slice(i, k + 1);
  }
  throw new Error('sin cerrar: ' + cab);
}

console.log('1. SIGUE SIN HABER DÓNDE APUNTARLO');
{
  // Si esto falla, es BUENA noticia: alguien hizo la pantalla. Entonces
  // esta prueba sobra entera y el cardio vuelve a la ficha.
  ok(!/cardio_logs/.test(HTML), 'el index no tiene ningún campo de cardio');
  const escrituras = CODIGO.match(/cardio_logs[^\n]*/g) || [];
  ok(escrituras.length === 1 && /por:'user_id'/.test(escrituras[0]),
     'y en la app `cardio_logs` solo sale en la lista de tablas que se borran',
     escrituras.join(' | '));
  ok(!/\/rest\/v1\/cardio_logs/.test(CODIGO),
     'nadie le hace POST ni PATCH');
  ok(!/cardio_goal_min/.test(CODIGO) && !/cardio_goal_min/.test(HTML),
     'y la meta de cardio tampoco se pone desde la app');
}

console.log('\n2. ASÍ QUE NO SE PINTA EN NINGUNA PANTALLA');
{
  const filas = CODIGO.match(/filaFicha\('Cardio[^\n]*/g) || [];
  ok(filas.length === 0, 'la ficha ya no lleva renglones de cardio',
     filas.join(' | '));
  ok(!/meta_cardio/.test(CODIGO),
     'ni la meta que nadie puso', (CODIGO.match(/.{0,40}meta_cardio.{0,40}/g) || []).join(' | '));
  ok(!/Cardio esta semana/.test(CODIGO) && !/Cardio en el mes/.test(CODIGO),
     'ni sus etiquetas sueltas por ahí');
}

console.log('\n3. Y NO DECIDE NADA QUE NO PUEDA DECIDIR');
{
  // Estaba en el «o» de si se pinta la tarjeta de Entrenamiento. Sumaba
  // cero siempre, así que la tarjeta salía o no salía solo por la fuerza:
  // dejarlo era decir que decide algo que no decide.
  const linea = (APP.match(/var hayEntreno = [^\n;]*/) || [''])[0];
  ok(/\(e\.sesiones_30 \|\| 0\) > 0/.test(linea),
     'la tarjeta de Entrenamiento sale por las sesiones de fuerza', linea);
  ok(!/min_30/.test(linea),
     'y no por un cardio que siempre vale cero', linea);

  const ficha = fn('function pintarMetricas(').split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  ok(!/m\.cardio/.test(ficha),
     'y la variable del cardio ya no se saca: lo que nadie lee se acaba ' +
     'volviendo a pintar sin darse cuenta');
}

console.log('\n4. EL TEXTO DE LA TARJETA VACÍA YA NO LO PROMETE');
{
  ok(/Sin entrenamientos en el mes\./.test(CODIGO),
     'dice solo lo que la app sabe');
  ok(!/Sin entrenamientos ni cardio en el mes/.test(CODIGO),
     'y no nombra algo que no puede contar');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
