// LA MISMA SEMANA, GUARDADA DOS VECES.
//
//  `guardarSemanaSinCierre` escribe una foto de la semana para quien tiene
//  la IA apagada: guarda los números y no pregunta nada. Antes de escribir
//  mira si ya hay algo de esa semana... PREGUNTANDO POR EL DÍA EXACTO.
//
//  Y el día de inicio se movió. Quien tenía la semana empezando en martes
//  pasó a tenerla en lunes, y su fila de esta semana está guardada con el
//  martes. Preguntando por el lunes exacto no aparece, así que se le
//  escribía una SEGUNDA fila para los mismos siete días.
//
//  El `on_conflict=user_id,semana` no lo evita: son dos fechas distintas,
//  o sea dos semanas distintas para la base.
//
//  Y eso se ve: «Mis Semanas» enseñaba la semana dos veces, con números
//  distintos cada una porque la cortan por sitios distintos.
//
//  Lo raro es que esto YA ESTABA RESUELTO al lado, en
//  `revisarChequeoPendiente`, con el porqué escrito entero. Las dos
//  funciones hacen la misma pregunta —«¿ya hay algo de esta semana?»—; una
//  se arregló y la otra se quedó atrás.
import { readFileSync } from 'fs';

const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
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
const sinComentarios = (s) => s.split('\n')
  .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

const GUARDA  = sinComentarios(fn('function guardarSemanaSinCierre('));
const REVISA  = sinComentarios(fn('function revisarChequeoPendiente('));

console.log('1. LAS DOS PREGUNTAN POR EL RANGO, NO POR EL DÍA');
{
  for (const [q, nombre] of [[GUARDA, 'guardarSemanaSinCierre'],
                             [REVISA, 'revisarChequeoPendiente']]) {
    ok(/semana=gte\.' \+ semana/.test(q),
       nombre + ' busca desde el principio de la semana');
    ok(/semana=lt\.' \+ isoDe\(finSemana\)/.test(q),
       '  ...y hasta el final, siete días después');
    ok(!/semana=eq\./.test(q),
       '  ...y no por el día exacto, que es lo que fallaba',
       (q.match(/semana=eq[^\n]*/) || [''])[0]);
  }
}

console.log('\n2. Y LAS DOS CALCULAN ESOS SIETE DÍAS IGUAL');
{
  // Si una contara ocho días o seis, volveríamos a tener dos verdades.
  const cuenta = (q) => (q.match(/finSemana\.setDate\(finSemana\.getDate\(\) \+ (\d+)\)/) || [])[1];
  ok(cuenta(GUARDA) === '7', 'guardarSemanaSinCierre cuenta siete días',
     'cuenta ' + cuenta(GUARDA));
  ok(cuenta(REVISA) === '7', 'revisarChequeoPendiente también',
     'cuenta ' + cuenta(REVISA));
  ok(/var semana = isoDe\(anclaSemana\)/.test(GUARDA) &&
     /var semana = isoDe\(anclaSemana\)/.test(REVISA),
     'y las dos arrancan del mismo ancla');
}

console.log('\n3. LO QUE HACE CUANDO YA HAY ALGO: NADA');
{
  ok(/if\(filas && filas\.length\) return;/.test(GUARDA),
     'si encuentra una fila de esta semana, no escribe');
  // El orden importa: si escribiera antes de mirar, mirar no serviría.
  ok(GUARDA.indexOf('filas.length') < GUARDA.indexOf("method: 'POST'"),
     'y mira ANTES de escribir, no después');
}

console.log('\n4. LO QUE ESCRIBE SIGUE SIENDO UNA FOTO, NO UNA RESPUESTA');
{
  ok(/ajusto: false/.test(GUARDA),
     'la fila no dice que se haya ajustado nada: nadie contestó nada');
  ok(/auto: true/.test(GUARDA),
     'y se marca como automática, para distinguirla de un cierre de verdad');
  ok(/semana: semana/.test(GUARDA),
     'y se guarda con el ancla de hoy, que es el lunes para todos');
}

console.log('\n5. Y SOLO PASA SI EL CIERRE ESTÁ APAGADO');
{
  ok(/if\(!sesion \|\| !sesion\.user \|\| !cierreApagado\(\)\) return;/.test(GUARDA),
     'a quien tiene cierre no se le escribe esta foto: ya tiene la suya');
  const apagado = sinComentarios(fn('function cierreApagado('));
  ok(/MI_NIVEL_IA === 'apagada'/.test(apagado),
     'y «apagado» es la IA apagada...');
  ok(/MIS_LLAVES\.semanal === false/.test(apagado),
     '...o el cierre semanal quitado a mano');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
