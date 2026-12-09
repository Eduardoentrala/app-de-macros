// Se contaban los pesajes de cada semana y se tiraban al guardar.
//
// `datosDeLaSemana()` los cuenta bien —`if(PESOS[k] != null) pesados++`—
// y hasta se los manda al modelo, que recibe ese objeto entero. Pero lo
// que se ESCRIBE en la fila no es ese objeto: pasa antes por
// `fotoDeLaSemana()`, que arma una lista cerrada de campos. Y
// `dias_con_peso` no estaba en la lista. Se calculaba, viajaba, y se
// perdía justo en la línea que guarda.
//
// MEDIDO EN LA BASE: 27 filas de `chequeos_semanales`, `dias_apuntados`
// en 20 de ellas y `dias_con_peso` en CERO. La columna existe desde la
// 0056 y nunca la escribió nadie.
//
// LO QUE SE CAE CON ELLA es media regla de `semanasQueCuentan`:
//
//     var pesajes = f.dias_con_peso == null ? null : Number(f.dias_con_peso);
//     if(pesajes !== null && pesajes < GM.PESAJES) return;
//
// El `!== null` está para no castigar a las filas viejas, de antes de la
// columna. Pero el dato era null SIEMPRE, así que la regla no se aplicó
// nunca a nadie: una semana con cinco días apuntados y UN pesaje entraba
// entera en la recta que decide las calorías. Y un pesaje suelto no es
// una media —el agua y la sal lo mueven un kilo— que es exactamente lo
// que el comentario de la 0056 dice con sus palabras.
//
// Y NO SE ARREGLABA SOLO. El comentario de `semanasQueCuentan` prometía
// que «el hueco se cierra solo según se guarden semanas nuevas». No era
// que faltara la columna: es que nadie la escribía.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const SQL = readFileSync(
  join(RAIZ, 'supabase', 'migrations', '0056_lo_que_el_cierre_aprende.sql'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

function sacar(cabecera) {
  const i = APP.indexOf(cabecera);
  if (i < 0) throw new Error('no está ' + cabecera);
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('llaves sin cerrar en ' + cabecera);
}

const isoDe = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
                     '-' + String(d.getDate()).padStart(2, '0');

const foto = (d, sem, ent, cinturas = []) => new Function(
  'anclaSemana', 'isoDe', 'CINTURAS', 'Date',
  sacar('function fotoDeLaSemana(d, sem, ent){') + '; return fotoDeLaSemana;')(
    new Date('2026-08-25T12:00:00'), isoDe, cinturas, Date)(d, sem, ent);

const SEM = [
  { semana: '2026-08-11', peso_medio: 82.4 },
  { semana: '2026-08-18', peso_medio: 82.0 },
];

// ------------------------------------------------------------------
console.log('\nLo que se cuenta llega a la fila');
{
  // Ejecutado, no leído: el fallo era justamente que el campo existía en
  // un objeto y no en el otro, y los dos se llaman igual de bien.
  const f = foto({ dias_apuntados: 6, dias_con_peso: 3, media_cal: 2100,
                   media_p: 170, media_c: 200, media_g: 60,
                   meta_p: 170, meta_c: 200, meta_g: 60 }, SEM, null);

  ok(f.dias_con_peso === 3,
     'los pesajes de la semana van en lo que se guarda',
     'salió ' + JSON.stringify(f.dias_con_peso) + '. Se cuentan en ' +
     '`datosDeLaSemana` y se\n         pierden aquí: la columna lleva vacía ' +
     'desde que existe, y con ella la\n         regla de los dos pesajes');

  // CERO ES UN DATO, no un hueco. «No se pesó ni una vez» es justo la
  // semana que no debe medir, y pasarlo por `oCero` lo volvería null,
  // que es como decir «no se sabe» y deja pasar la semana entera.
  const sinPesar = foto({ dias_apuntados: 6, dias_con_peso: 0, media_cal: 2100 },
                        SEM, null);
  ok(sinPesar.dias_con_peso === 0,
     'y un cero se guarda como cero, no como hueco',
     'salió ' + JSON.stringify(sinPesar.dias_con_peso) + '. Un null se lee ' +
     'como «fila vieja,\n         no la juzgues» y deja entrar en la medición ' +
     'una semana sin un solo pesaje');

  // Y un hueco de verdad sigue siendo un hueco.
  const vacio = foto({ dias_apuntados: 6, media_cal: 2100 }, SEM, null);
  ok(vacio.dias_con_peso === null,
     'y lo que no viene sigue siendo un hueco');
}

// ------------------------------------------------------------------
console.log('\nY cabe en su columna');
{
  // Leído de la propia migración, no copiado: si allí se cambia el rango,
  // esta prueba se entera.
  const m = SQL.match(
    /dias_con_peso smallint\s*\n\s*check \(dias_con_peso is null or dias_con_peso between (\d+) and (\d+)\)/);
  ok(!!m, 'se encuentra el rango en la 0056',
     'sin esto la prueba compara contra un número inventado');
  const [min, max] = m ? [Number(m[1]), Number(m[2])] : [0, 7];
  ok(min === 0 && max === 7, 'y es 0 a 7', JSON.stringify([min, max]));

  // Postgres rechaza LA FILA ENTERA por un `check`: un valor imposible
  // aquí no pierde el dato del pesaje, pierde el cierre completo.
  for (const v of [8, 99, -1]) {
    const f = foto({ dias_apuntados: 6, dias_con_peso: v, media_cal: 2100 }, SEM, null);
    ok(f.dias_con_peso === null,
       'un ' + v + ' imposible se queda fuera en vez de tumbar la fila',
       'salió ' + JSON.stringify(f.dias_con_peso));
  }
}

// ------------------------------------------------------------------
console.log('\nY entonces la regla de los dos pesajes empieza a valer');
{
  const LIMPIO = APP.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  const cuentan = (() => {
    const i = LIMPIO.indexOf('function semanasQueCuentan(');
    let n = 0;
    for (let j = LIMPIO.indexOf('{', i); j < LIMPIO.length; j++) {
      if (LIMPIO[j] === '{') n++;
      else if (LIMPIO[j] === '}') { n--; if (!n) return LIMPIO.slice(i, j + 1); }
    }
  })();

  const correr = new Function('GM', 'semanaQueJuzga',
    cuentan + '; return semanasQueCuentan;')(
      { DIAS: 5, PESAJES: 2 }, (f) => f.semana);

  const base = { semana: '2026-08-18', dias_apuntados: 6, media_cal: 2100,
                 peso_medio: 82 };

  ok(Object.keys(correr([{ ...base, dias_con_peso: 3 }])).length === 1,
     'con tres pesajes, la semana mide');
  ok(Object.keys(correr([{ ...base, dias_con_peso: 1 }])).length === 0,
     'con uno solo, no mide',
     'un «peso medio» de un pesaje es un peso suelto con otro nombre, y el ' +
     'agua de un\n         día lo mueve un kilo. Esa semana entraba entera en ' +
     'la recta que decide\n         sus calorías');
  ok(Object.keys(correr([{ ...base, dias_con_peso: 0 }])).length === 0,
     'y sin pesarse tampoco');

  // Las filas de antes de la columna siguen entrando: son las viejas, las
  // que menos pesan en la cuenta ponderada, y tirarlas sería perder
  // historial de verdad por un dato que entonces no se guardaba.
  ok(Object.keys(correr([base])).length === 1,
     'y una fila vieja, sin el dato, sigue contando',
     'la columna es de la 0056: castigarlas borraría meses de historial');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exitCode = fallan ? 1 : 0;
