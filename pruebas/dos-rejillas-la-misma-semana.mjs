// La misma semana entraba DOS VECES en la medición del gasto.
//
// El día en que arranca la semana se movió —de martes a lunes— y eso
// partió en dos la identidad de una semana:
//
//   · lo GUARDADO en `chequeos_semanales` conserva la rejilla de entonces,
//     porque es una foto tomada aquel día;
//   · lo RECALCULADO por `resumenDeSemanas` sale con la rejilla de ahora.
//
// `serieParaMedir` pisaba lo guardado con lo recalculado... comparando las
// claves al carácter. Con las rejillas separadas un día, las claves nunca
// coinciden y los mismos siete días entran dos veces, con números distintos
// cada uno porque los cortan por sitios distintos.
//
// Lo caro no es solo que la recta se tuerza. Es que la pantalla presume de
// las semanas que cree tener —«mido tu gasto con veintiuna semanas
// completas»— y de ese número sale cuánto se permite mover las calorías:
// con doce ya son 200 por semana, con ocho 150. El duplicado regala
// confianza que no existe.
//
// Las cifras de aquí son inventadas a propósito: este repositorio es
// público. Lo que se comprueba es la forma del fallo, no el caso de nadie.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

function fn(firma) {
  const i = APP.indexOf(firma);
  if (i < 0) throw new Error('no está: ' + firma);
  let d = 0;
  for (let k = APP.indexOf('{', i); k < APP.length; k++) {
    if (APP[k] === '{') d++;
    else if (APP[k] === '}') { d--; if (!d) return APP.slice(i, k + 1); }
  }
  throw new Error('sin cerrar: ' + firma);
}
const GM = APP.slice(APP.indexOf('  var GM = {'), APP.indexOf('};', APP.indexOf('  var GM = {')) + 2);

// El mundo mínimo para correr `serieParaMedir` DE VERDAD: lo único de
// mentira es de dónde salen las dos listas.
const caja = new Function('SEMANAS', 'RESUMEN', `
  ${GM}
  function isoDe(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  ${fn('  function semanaQueJuzga(')}
  ${fn('  function semanasQueCuentan(')}
  ${fn('  function mismaCasilla(')}
  ${fn('  function enOrdenParaLaRecta(')}
  ${fn('  function posicionesEnSemanas(')}
  function resumenDeSemanas(){ return RESUMEN; }
  ${fn('  function serieParaMedir(')}
  return {
    serie: serieParaMedir,
    casillas: posicionesEnSemanas,
    misma: mismaCasilla,
    recta: enOrdenParaLaRecta,
    cuentan: semanasQueCuentan
  };`);

// Una fila guardada describe la semana ANTERIOR a su clave, así que para
// hablar de la semana X se guarda con X+7. Eso lo hace `semanaQueJuzga` y
// aquí se respeta, que si no la prueba mediría otra cosa.
const mas7 = (iso) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + 7);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
         '-' + String(d.getDate()).padStart(2, '0');
};
const guardada = (semana, dias, cal, peso) =>
  ({ semana: mas7(semana), dias_apuntados: dias, dias_con_peso: 3,
     media_cal: cal, peso_medio: peso });
const fresca = (semana, dias, cal, peso) =>
  ({ semana, dias_apuntados: dias, dias_con_peso: 3, media_cal: cal, peso_medio: peso });

// ------------------------------------------------------------------
console.log('\nLa misma casilla es la misma casilla');
{
  const { misma } = caja([], []);
  ok(misma('2026-11-02', '2026-11-03') === true, 'un día de diferencia: la misma');
  ok(misma('2026-11-02', '2026-11-05') === true, 'tres días: todavía la misma');
  ok(misma('2026-11-02', '2026-11-06') === false, 'cuatro: ya son dos',
     'cuatro días es lo que `posicionesEnSemanas` ya redondea al siguiente');
  ok(misma('2026-11-02', '2026-11-09') === false, 'y siete, desde luego que no');
  // LAS DOS DIRECCIONES, y no por simetría: sin el valor absoluto, un par
  // al revés da una resta negativa, y toda resta negativa es menor que
  // cuatro días. O sea que CUALQUIER pareja en orden inverso se tomaría por
  // la misma semana, y la recta se quedaría con un punto.
  ok(misma('2026-11-02', '2026-10-30') === true, 'cerca, y da igual el orden');
  ok(misma('2026-11-09', '2026-11-02') === false, 'y lejos también da igual el orden',
     'sin valor absoluto, al revés toda resta sale negativa y pasa por «la misma»');
  ok(misma('2026-11-09', '2026-10-01') === false, 'un mes atrás no es la misma semana');
  ok(misma('cualquier cosa', '2026-11-02') === false,
     'sin fecha legible no se descarta nada',
     'perder una semana de verdad es peor que contar una de más');
}

// ------------------------------------------------------------------
console.log('\nDos rejillas, una sola semana');
{
  // Martes guardados y lunes recalculados, solapados uno a uno.
  const SEM = [
    guardada('2026-10-27', 7, 2000, 85.0),
    guardada('2026-11-03', 7, 2000, 84.8),
    guardada('2026-11-10', 7, 2000, 84.6),
  ];
  const RES = [
    fresca('2026-10-26', 6, 2400, 85.1),
    fresca('2026-11-02', 6, 2400, 84.9),
    fresca('2026-11-09', 6, 2400, 84.7),
  ];
  const { serie, casillas } = caja(SEM, RES);
  const s = serie();
  ok(s.length === 3, 'tres semanas de calendario son tres entradas, no seis',
     'dio ' + s.length + ': ' + s.map((x) => x.semana).join(', '));

  const c = casillas(s);
  ok(new Set(c).size === c.length, 'y ninguna casilla de la recta lleva dos puntos',
     JSON.stringify(c));

  ok(s.every((x) => x.media_cal === 2400),
     'gana la recalculada, que sale del diario de ahora',
     'la guardada es una foto de la rejilla de entonces: ' +
     JSON.stringify(s.map((x) => x.media_cal)));
  ok(s.map((x) => x.semana).join(',') === '2026-10-26,2026-11-02,2026-11-09',
     'y las claves son las de la rejilla de hoy');
}

// ------------------------------------------------------------------
console.log('\nPero una semana de verdad no se pierde');
{
  // La guardada del 20 cae SEIS días antes de la primera recalculada: se
  // pisan un día, como cualquier costura, pero son dos semanas distintas y
  // de la del 20 no hay nada recalculado que la sustituya.
  const SEM = [
    guardada('2026-10-13', 7, 2000, 85.3),
    guardada('2026-10-20', 7, 2000, 85.2),
    guardada('2026-10-27', 7, 2000, 85.0),
  ];
  const RES = [fresca('2026-10-26', 6, 2400, 85.1)];
  const { serie } = caja(SEM, RES);
  const s = serie();
  ok(s.length === 3, 'se quedan las dos viejas y la nueva',
     'dio ' + s.length + ': ' + s.map((x) => x.semana).join(', '));
  ok(s.some((x) => x.semana === '2026-10-20'),
     'la del 20 sobrevive: nadie la recalculó',
     'borrarla tiraría seis días de historia para arreglar un solape de uno');
  ok(!s.some((x) => x.semana === '2026-10-27'), 'y la del 27 sí la pisa la del 26');
}

// ------------------------------------------------------------------
console.log('\nY sin solapes no se toca nada');
{
  const SEM = [
    guardada('2026-10-19', 7, 2000, 85.3),
    guardada('2026-10-26', 7, 2000, 85.1),
  ];
  const RES = [fresca('2026-11-02', 6, 2400, 84.9), fresca('2026-11-09', 6, 2400, 84.7)];
  const { serie } = caja(SEM, RES);
  const s = serie();
  ok(s.length === 4, 'cuatro semanas seguidas son cuatro', 'dio ' + s.length);
  ok(s.map((x) => x.semana).join(',') ===
     '2026-10-19,2026-10-26,2026-11-02,2026-11-09', 'y en orden');
}

// ------------------------------------------------------------------
// EL ÚLTIMO FRENO. La ficha de un cliente mide con lo guardado y ya: ahí no
// hay nada recalculado que pise. Si sus filas vienen duplicadas de la base
// —y vienen, porque hubo una época en que se escribían dos por semana—, la
// recta las contaría las dos.
console.log('\nY lo que llegue ya duplicado de la base también se limpia');
{
  const { recta, cuentan } = caja([], []);
  const por = cuentan([
    guardada('2026-11-02', 5, 2000, 85.0),
    guardada('2026-11-03', 7, 2100, 84.9),   // la misma semana, mejor medida
    guardada('2026-11-10', 7, 2050, 84.7),
  ]);
  ok(Object.keys(por).length === 3, 'de la base llegan tres');
  const s = recta(por);
  ok(s.length === 2, 'y a la recta van dos', 'dio ' + s.length);
  ok(s[0].dias_apuntados === 7 && s[0].media_cal === 2100,
     'se queda la que midió más días',
     'de dos fotos del mismo periodo, la de siete días sabe más que la de cinco');

  // Y SE COMPARA CONTRA LA ÚLTIMA QUE SE GUARDÓ, no contra la primera de
  // la lista. Con las claves en orden, mirar la primera deja pasar
  // cualquier duplicado que llegue después de la segunda semana: la de
  // noviembre no se parece a la de septiembre, así que «no se pisan» y
  // entra. Hacen falta cuatro para que se note.
  const por2 = cuentan([
    guardada('2026-11-02', 7, 2000, 85.0),
    guardada('2026-11-09', 7, 2000, 84.9),
    guardada('2026-11-16', 5, 2000, 84.8),
    guardada('2026-11-17', 7, 2100, 84.8),   // duplicado de la anterior
  ]);
  const s2 = recta(por2);
  ok(s2.length === 3, 'cuatro filas con un duplicado al final dan tres semanas',
     'dio ' + s2.length + ': ' + s2.map((x) => x.semana).join(', '));
  ok(s2[2].semana === '2026-11-17' && s2[2].dias_apuntados === 7,
     'y la que se queda del par es la de siete días');
}

// ------------------------------------------------------------------
// Y el número del que presume la pantalla sale de aquí mismo.
console.log('\nEl número de semanas que se enseña es el de verdad');
{
  const SEM = [], RES = [];
  // Doce semanas reales, cada una duplicada en las dos rejillas.
  for (let i = 0; i < 12; i++) {
    const d = new Date(2026, 8, 7 + i * 7);          // lunes
    const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
                '-' + String(d.getDate()).padStart(2, '0');
    const e = new Date(d); e.setDate(e.getDate() + 1);   // el martes de al lado
    const isoMar = e.getFullYear() + '-' + String(e.getMonth() + 1).padStart(2, '0') +
                   '-' + String(e.getDate()).padStart(2, '0');
    SEM.push(guardada(isoMar, 7, 2000, 85 - i * 0.1));
    RES.push(fresca(iso, 6, 2400, 85 - i * 0.1));
  }
  const { serie } = caja(SEM, RES);
  ok(serie().length === 12, 'doce semanas son doce, no veinticuatro',
     'dio ' + serie().length + ': de este número sale cuánto se mueven las calorías');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
