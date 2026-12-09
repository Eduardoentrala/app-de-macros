// «NaN undefined» en la ficha de un cliente.
//
// En la tarjeta «Ajustes de calorías» de la ficha, las dos filas de su
// mamá salían así:
//
//     NaN undefined        2,001 ↓ 1,900
//     Eduardo
//
// La fecha. La lista junta dos orígenes y lo dice en su propio
// comentario:
//
//     «Los del cierre traen el día de la semana ('2026-08-18') y los de
//      mano UNA HORA ENTERA»
//
// y los dos pasan por el mismo formateador:
//
//     function diaCorto(iso){
//       return iso ? fmtFecha(new Date(iso + 'T12:00:00')) : 'nunca';
//     }
//
// A un día suelto hay que ponerle la hora o el navegador lo lee en UTC
// y en México sale el día de antes. Pero a un timestamp completo
// —`2026-12-09T00:53:12.84+00`— pegarle `T12:00:00` detrás lo convierte
// en una fecha inválida, y `fmtFecha` hace `d.getDate() + ' ' +
// MESES[d.getMonth()]` sobre ella: `NaN` y `undefined`.
//
// No es un adorno: esa columna es la única que dice CUÁNDO se le movió
// la comida a alguien. Sin ella, dos ajustes seguidos no se distinguen
// y el entrenador no sabe si el de arriba es de ayer o de agosto.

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

const LIMPIO = APP.replace(/^\s*\/\/.*$/gm, '');
function fn(cabecera) {
  const i = LIMPIO.indexOf(cabecera);
  if (i < 0) return null;
  let n = 0;
  for (let j = LIMPIO.indexOf('{', i); j < LIMPIO.length; j++) {
    if (LIMPIO[j] === '{') n++;
    else if (LIMPIO[j] === '}') { n--; if (!n) return LIMPIO.slice(i, j + 1); }
  }
  return null;
}

const MESES = (/var MESES = (\[[^\]]*\])/.exec(LIMPIO) || [])[1];
const piezas = [MESES ? 'var MESES = ' + MESES + ';' : null,
                fn('function fmtFecha('), fn('function diaCorto(')];
if (piezas.some((p) => !p)) {
  console.log('\n  FALLA  no encuentro `diaCorto`, `fmtFecha` o los meses en app.js');
  console.log('\n0 bien, 1 mal');
  process.exit(1);
}
const diaCorto = new Function(piezas.join('\n') + '; return diaCorto;')();

// ------------------------------------------------------------------
console.log('\nLos dos formatos que de verdad llegan');
{
  // El del cierre: un día a secas, como lo guarda `chequeos_semanales`.
  ok(diaCorto('2026-08-18') === '18 ago', 'un día suelto sale «18 ago»',
     'salió «' + diaCorto('2026-08-18') + '»');

  // El de mano: `ajustes_calorias.creado_en`, un timestamptz entero. Tal
  // cual lo devuelve PostgREST.
  const conHora = diaCorto('2026-12-09T00:53:12.84+00:00');
  ok(!/NaN|undefined/.test(conHora),
     'y una hora entera no sale «NaN undefined»', 'salió «' + conHora + '»');
  ok(/dic/.test(conHora), 'sino el día que es', 'salió «' + conHora + '»');

  // Y el formato corto de Postgres, sin los dos puntos en la zona.
  const corto = diaCorto('2026-11-16T17:53:40.123456+00');
  ok(!/NaN|undefined/.test(corto),
     'y el formato de Postgres sin dos puntos en la zona tampoco',
     'salió «' + corto + '»');
}

// ------------------------------------------------------------------
console.log('\nY un día suelto no se corre al día de antes');
{
  // POR ESTO EXISTÍA EL 'T12:00:00'. Sin hora, el navegador lee
  // '2026-01-01' como medianoche UTC, y en México eso es el 31 de
  // diciembre. El arreglo no puede llevarse esa parte por delante.
  ok(diaCorto('2026-01-01') === '1 ene',
     'el 1 de enero sigue siendo el 1 de enero',
     'salió «' + diaCorto('2026-01-01') + '». Sin la hora del mediodía, en ' +
     'México\n         saldría «31 dic»');
  ok(diaCorto('2026-03-01') === '1 mar', 'y el 1 de marzo también',
     'salió «' + diaCorto('2026-03-01') + '»');
}

// ------------------------------------------------------------------
console.log('\nY lo que no es una fecha se dice, no se pinta roto');
{
  for (const v of [null, undefined, '', 0]) {
    ok(diaCorto(v) === 'nunca', 'con ' + JSON.stringify(v) + ' sale «nunca»',
       'salió «' + diaCorto(v) + '»');
  }
  const basura = diaCorto('lo que sea');
  ok(!/NaN|undefined/.test(basura),
     'y con una cadena cualquiera tampoco sale «NaN undefined»',
     'salió «' + basura + '»');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
