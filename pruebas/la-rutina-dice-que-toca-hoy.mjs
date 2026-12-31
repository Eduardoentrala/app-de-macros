// La app sabia decir si subiste. No sabia decir CUANTO subir.
//
// Doble progresion: primero suben las repeticiones dentro de un rango, y
// solo al cerrar el rango arriba en TODAS las series sube el peso y las
// repeticiones vuelven abajo. Y si lleva tres semanas sin subir, lo que
// toca no es apretar: es una semana al 90%.
//
// El rango no se guarda en ningun sitio: se aprende de su propio
// historial. Cada vez que subio de peso, las reps de justo despues son su
// suelo y las de justo antes su techo.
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

// El techo se saca del fichero y no se escribe aqui: si alguien lo
// cambia a 20, estas pruebas tienen que enterarse.
const TOPE = (APP.match(/var TOPE_REPS = (\d+);/) || [])[1];
if (!TOPE) throw new Error('no encuentro TOPE_REPS en app.js');

const M = new Function(`
  var TOPE_REPS = ${TOPE};
  ${APP.match(/  function deSerie.*/)[0]}
  ${APP.slice(APP.indexOf('  var LIBRA = '), APP.indexOf('  function volumenDeSerie('))}
  ${fn('function repsQueCuestaElDisco(')}
  ${fn('function rangoDeTrabajo(')}
  ${fn('function seriesQueCuentan(')}
  ${fn('function comoTrabajo(')}
  ${fn('function cuantoSube(')}
  ${fn('function rangoAprendido(')}
  ${fn('function semanasSinSubir(')}
  ${fn('function fechaDe(')}
  ${fn('function bajoRespectoA(')}
  ${fn('function subioRespectoA(')}
  ${fn('function diasMalos(')}
  ${fn('function sinDiasMalos(')}
  ${fn('function caidaDe(')}
  ${fn('function arrancaPesado(')}
  ${fn('function queTocaHoy(')}
  return { queTocaHoy, comoTrabajo, cuantoSube, rangoAprendido, semanasSinSubir,
           diasMalos, sinDiasMalos, caidaDe, arrancaPesado,
           rangoDeTrabajo, repsQueCuestaElDisco, TOPE_REPS };`)();

// Un dia de entreno: n series iguales, todas marcadas.
const dia = (fecha, n, reps, peso, hecho = true) => ({
  fecha, series: Array.from({ length: n }, () => ({ reps, peso, hecho }))
});
// Lunes consecutivos desde el 2026-10-05.
const lunes = (i) => {
  const d = new Date(Date.UTC(2026, 9, 5) + i * 604800000);
  return d.toISOString().slice(0, 10);
};

// ---------------------------------------------------------------
console.log('\nComo leyo el dia');
ok(M.comoTrabajo([{reps:10,peso:60,hecho:true},{reps:8,peso:60,hecho:true}]).reps === 8,
   'se queda con la PEOR serie del peso de arriba, no con la media');
ok(M.comoTrabajo([{reps:10,peso:60,hecho:true},{reps:12,peso:40,hecho:true}]).peso === 60,
   'y con el peso de arriba');
ok(M.comoTrabajo([{reps:10,peso:60,hecho:true},{reps:3,peso:60,hecho:false}]).reps === 10,
   'una serie sin palomita es una intencion: no cuenta');
ok(M.comoTrabajo([{reps:10,peso:60,hecho:false},{reps:10,peso:60,hecho:false}]).reps === 10,
   'pero si NINGUNA esta marcada se cuentan todas',
   'mucha gente no usa las palomitas');
ok(M.comoTrabajo([]) === null, 'un dia vacio no dice nada');

// ---------------------------------------------------------------
// UNA PALOMITA QUE FALTA NO BORRA UNA SERIE. Salio de un entreno de
// verdad: puentes, tres series a 50 -12, 11, 12- con las dos primeras
// marcadas y la tercera no. El consejo siguiente decia «2x12», o sea le
// proponia hacer una serie MENOS por haberse olvidado de tocar un cuadro.
// Y al siguiente, otra.
console.log('\nCuantas series son: las escritas, no las palomeadas');
{
  const puentes = [{reps:12,peso:50,hecho:true},
                   {reps:11,peso:50,hecho:true},
                   {reps:12,peso:50,hecho:false}];
  const r = M.comoTrabajo(puentes);
  ok(r.cuantas === 3, 'tres filas escritas son tres series aunque falte una palomita',
     'salieron ' + r.cuantas + ': ese numero va derecho al «NxReps» del consejo');
  ok(r.reps === 11, 'pero las repeticiones siguen siendo las que SI hizo',
     'el 12 sin marcar es una intencion; la peor serie marcada es 11');
  ok(r.peso === 50, 'y el peso tambien');

  ok(M.comoTrabajo([{reps:10,peso:60,hecho:true},
                    {reps:10,peso:60,hecho:false},
                    {reps:10,peso:60,hecho:false}]).cuantas === 3,
     'quien marca solo la primera no acaba en «1x10»',
     'es lo que hace mucha gente, y es la forma de que esto se note tarde');

  ok(M.comoTrabajo([{reps:10,peso:60,hecho:true},
                    {reps:12,peso:40,hecho:true}]).cuantas === 1,
     'y las series de otro peso siguen sin contar: son otra cosa');

  ok(M.comoTrabajo([{reps:10,peso:60,hecho:true},
                    {reps:0,peso:60,hecho:false}]).cuantas === 1,
     'una fila vacia no es una serie',
     'el «+ set» deja una fila en blanco y esa no se hace');
}

// ---------------------------------------------------------------
// EL TECHO DE REPETICIONES. Sin el, la app no mandaba poner disco NUNCA
// a quien no tuviera rango aprendido: el techo era «donde estas + 4» y
// huia con cada repeticion que subias.
//
// Doce sale de Schoenfeld et al., Sports 2021;9(2):32. No porque trece
// no haga musculo -ahi dicen lo contrario- sino porque hay un suelo de
// carga (~30% 1RM), porque las cargas ligeras se llevan peor y se
// abandonan, y porque la FUERZA si depende de la carga.
console.log('\nEl techo de repeticiones: a los doce, disco');
{
  ok(M.TOPE_REPS === 12, 'el techo son doce repeticiones');

  // El caso de verdad: los puentes de quien hizo la app. 50 kg desde el
  // 19 de noviembre, siempre a diez, y ninguna subida de peso con caida
  // de reps en todo el historial -o sea, sin rango que aprender-.
  const puentes = [dia('2026-11-19', 3, 10, 50), dia('2026-11-24', 3, 10, 50),
                   dia('2026-11-29', 3, 10, 50), dia('2026-12-03', 3, 10, 50),
                   dia('2026-12-09', 3, 11, 50), dia('2026-12-15', 3, 12, 50)];
  ok(M.rangoAprendido(puentes) === null,
     'esos puentes no tienen rango que aprender',
     'si lo tuvieran, esta prueba no estaria mirando el caso que falla');
  let p = M.queTocaHoy(puentes);
  ok(p && p.tipo === 'peso', 'al cerrar doce, le toca DISCO y no «haz trece»',
     JSON.stringify(p));
  ok(p && p.peso === 52.5, 'de 50 a 52,5', JSON.stringify(p));
  ok(p && p.reps === 10, 'y cae a diez, que es lo que cuesta el disco',
     'pedirle las mismas doce con mas peso es pedirle que falle');

  // Y que no se pase de doce por el camino.
  for (const n of [9, 10, 11]) {
    const subiendo = [dia('2026-11-19', 3, n - 1, 50), dia('2026-11-26', 3, n, 50)];
    const q = M.queTocaHoy(subiendo);
    ok(q && q.tipo === 'reps' && q.reps === n + 1,
       `a ${n} reps todavia sube de repeticion (${n + 1})`, JSON.stringify(q));
    ok(q.reps <= 12, 'y nunca propone mas de doce');
  }

  // Quien ya venia por encima del techo se vuelve a meter dentro.
  const alto = [dia('2026-11-19', 3, 16, 40), dia('2026-11-26', 3, 17, 40)];
  const a = M.queTocaHoy(alto);
  ok(a && a.tipo === 'peso' && a.peso === 42.5,
     'quien anda a 17 reps no sube a 18: pone disco', JSON.stringify(a));
  ok(a && a.reps <= 12 && a.reps >= 6,
     'y vuelve dentro del rango, no a 17 con mas peso', JSON.stringify(a));
}

// ---------------------------------------------------------------
console.log('\nSin lastre no hay techo: el disco no existe');
{
  // Dominadas, ligas, peso corporal. Media rutina es esto.
  const dominadas = [dia('2026-11-19', 3, 12, 0), dia('2026-11-26', 3, 13, 0)];
  const d = M.queTocaHoy(dominadas);
  ok(d && d.tipo === 'reps' && d.reps === 14,
     'a 13 dominadas le toca 14, no un techo que no puede pasar',
     'quien llega a doce dominadas se quedaba sin consejo para siempre');
}

// ---------------------------------------------------------------
console.log('\nLo que cuesta el disco, segun lo que ya mueve');
{
  const c = M.repsQueCuestaElDisco;
  ok(c(50, 2.5) === 2,  '2,5 sobre 50 kg (5%) cuesta unas 2 reps');
  ok(c(100, 5) === 2,   '5 sobre 100 (5%) tambien: lo que importa es el %');
  ok(c(8, 1) === 4,     'pero 1 kg sobre 8 es un 12%: cuesta 4');
  ok(c(20, 2.5) === 4,  'y 2,5 sobre 20 lo mismo');
  ok(c(0, 2.5) === 0,   'sin peso no cuesta nada: no hay disco');
  ok(c(50, 0) === 0,    'y sin paso tampoco');
  ok(c(3, 1) === 6,     'y no se dispara: 6 es el tope',
     'un 33% daria once reps y dejaria el suelo en negativo');
}

// ---------------------------------------------------------------
console.log('\nSu historial manda sobre la cuenta, pero no sobre el techo');
{
  // Rango aprendido de verdad: subio de 40 a 45 y las reps cayeron de 10 a 6.
  const suyo = [dia('2026-10-01', 3, 10, 40), dia('2026-10-08', 3, 6, 45),
                dia('2026-10-15', 3, 7, 45),  dia('2026-10-22', 3, 8, 45),
                dia('2026-10-29', 3, 9, 45),  dia('2026-11-05', 3, 10, 45)];
  const ap = M.rangoAprendido(suyo);
  ok(ap && ap.suelo === 6 && ap.techo === 10, 'aprende 6-10 de su propio historial',
     JSON.stringify(ap));
  const s = M.queTocaHoy(suyo);
  ok(s && s.tipo === 'peso' && s.reps === 6,
     'al cerrar SU techo de 10, cae a SU suelo de 6 y no a la cuenta de arriba',
     JSON.stringify(s));

  // Pero un historial que trabaja a 15-20 se recorta al techo.
  const largo = [dia('2026-10-01', 3, 20, 40), dia('2026-10-08', 3, 15, 45),
                 dia('2026-10-15', 3, 16, 45)];
  const rg = M.rangoDeTrabajo(largo, M.comoTrabajo(largo[2].series), 2.5);
  ok(rg.techo === 12, 'un techo aprendido de 20 se recorta a doce',
     JSON.stringify(rg));
  ok(rg.suelo < rg.techo, 'y el suelo se queda por debajo: un rango es un rango',
     JSON.stringify(rg));
}

console.log('\nCuanto se sube, por lo que ya mueve');
ok(M.cuantoSube(8) === 1,    'un lateral de 8 kg sube de kilo en kilo');
ok(M.cuantoSube(40) === 2.5, 'un press de 40 sube de 2,5 en 2,5');
ok(M.cuantoSube(60) === 2.5, 'y uno de 60 tambien: cinco kilos ahi son un 8%');
ok(M.cuantoSube(100) === 5,  'una sentadilla de 100 sube de 5 en 5');
ok(M.cuantoSube(0) === 0,    'sin lastre no hay peso que subir');

// ---------------------------------------------------------------
console.log('\nUna repeticion mas, que es el caso normal');
const subiendo = [dia(lunes(0), 4, 8, 60), dia(lunes(1), 4, 9, 60)];
let r = M.queTocaHoy(subiendo);
ok(r && r.tipo === 'reps', 'sin cerrar el rango, toca una repeticion mas', JSON.stringify(r));
ok(r.reps === 10 && r.peso === 60, 'diez al mismo peso', JSON.stringify(r));

console.log('\nCerrar el rango y subir peso');
// Subio de 55 a 60 cuando hacia 12, y al subir se quedo en 8: su rango es
// 8-12, y el historial lo dice solo.
const conRango = [
  dia(lunes(0), 4, 11, 55), dia(lunes(1), 4, 12, 55),
  dia(lunes(2), 4,  8, 60), dia(lunes(3), 4, 10, 60),
  dia(lunes(4), 4, 12, 60)
];
ok(JSON.stringify(M.rangoAprendido(conRango)) === JSON.stringify({suelo:8, techo:12}),
   'el rango 8-12 sale de su propio historial, sin que nadie lo teclee',
   JSON.stringify(M.rangoAprendido(conRango)));
r = M.queTocaHoy(conRango);
ok(r && r.tipo === 'peso', 'cerrado el rango arriba, toca peso', JSON.stringify(r));
ok(r.peso === 62.5, 'de 60 a 62,5', 'dice ' + (r && r.peso));
ok(r.reps === 8, 'y las repeticiones vuelven al suelo de SU rango', 'dice ' + (r && r.reps));

console.log('\nUna serie que se quedo corta no cierra el rango');
const corta = conRango.slice(0, 4).concat([{
  fecha: lunes(4),
  series: [{reps:12,peso:60,hecho:true},{reps:12,peso:60,hecho:true},
           {reps:12,peso:60,hecho:true},{reps:10,peso:60,hecho:true}]
}]);
r = M.queTocaHoy(corta);
ok(r && r.tipo === 'reps' && r.peso === 60,
   'tres series a 12 y una a 10 no es subir de peso', JSON.stringify(r));

// ---------------------------------------------------------------
console.log('\nLa descarga a las tres semanas');
const atorado = [
  dia(lunes(0), 4, 10, 80), dia(lunes(1), 4, 10, 80),
  dia(lunes(2), 4, 10, 80), dia(lunes(3), 4, 10, 80)
];
ok(M.semanasSinSubir(atorado) === 3, 'tres semanas sin mover el peso',
   'cuenta ' + M.semanasSinSubir(atorado));
r = M.queTocaHoy(atorado);
ok(r && r.tipo === 'descarga', 'y lo que toca no es apretar', JSON.stringify(r));
ok(r.peso === 70, 'una semana a 70, que es el 90% redondeado al disco',
   'dice ' + (r && r.peso));
ok(r.peso < 80, 'siempre por debajo de lo que movia');

console.log('\nY la descarga NO se mete donde no la llaman');
const dosSemanas = atorado.slice(0, 3);
ok(M.semanasSinSubir(dosSemanas) === 2, 'dos semanas atorado todavia no son tres');
r = M.queTocaHoy(dosSemanas);
ok(r && r.tipo !== 'descarga', 'a las dos semanas no hay descarga', JSON.stringify(r));

// Tres sesiones en una misma semana no son tres semanas.
const tresEnUnaSemana = [
  { ...dia('2026-10-05', 4, 10, 80) }, { ...dia('2026-10-07', 4, 10, 80) },
  { ...dia('2026-10-09', 4, 10, 80) }
];
ok(M.semanasSinSubir(tresEnUnaSemana) === 0,
   'quien entrena pecho tres veces en siete dias no lleva tres semanas atorado',
   'cuenta ' + M.semanasSinSubir(tresEnUnaSemana));
ok(M.queTocaHoy(tresEnUnaSemana).tipo !== 'descarga', 'y no se le descarga nada');

console.log('\nDespues de subir, el contador vuelve a cero');
const subioYa = atorado.concat([dia(lunes(4), 4, 8, 85)]);
ok(M.semanasSinSubir(subioYa) === 0, 'acaba de subir: cero semanas atorado',
   'cuenta ' + M.semanasSinSubir(subioYa));

// ---------------------------------------------------------------
console.log('\nPeso corporal');
const dominadas = [dia(lunes(0), 4, 8, 0), dia(lunes(1), 4, 10, 0)];
r = M.queTocaHoy(dominadas);
ok(r && r.tipo === 'reps', 'sin lastre el consejo es de repeticiones', JSON.stringify(r));
ok(r.peso === 0, 'y nunca de peso');
// Ni descarga: no hay peso que bajar.
const domAtoradas = [dia(lunes(0),4,10,0), dia(lunes(1),4,10,0),
                     dia(lunes(2),4,10,0), dia(lunes(3),4,10,0)];
ok(M.queTocaHoy(domAtoradas).tipo !== 'descarga',
   'y a las dominadas atoradas no se les descarga un peso que no tienen',
   JSON.stringify(M.queTocaHoy(domAtoradas)));

// Y en el techo del rango sigue habiendo consejo: no hay disco al que
// pasar, asi que lo unico que queda es otra repeticion. Sin esto, quien
// llegaba a 12 dominadas se quedaba mudo para siempre.
const domEnTecho = [
  dia(lunes(0), 4, 8, 0), dia(lunes(1), 4, 10, 0), dia(lunes(2), 4, 12, 0)
];
r = M.queTocaHoy(domEnTecho);
ok(r && r.tipo === 'reps' && r.reps === 13,
   'una dominada sin rango aprendido sigue pidiendo una mas',
   JSON.stringify(r));

// Y el caso que de verdad lo prueba: con lastre aprendio un rango 8-12, se
// quita el cinturon y llega a 12 a peso corporal. Ahi el techo existe y no
// hay disco al que pasar. Sin el caso del peso corporal esto devolvia null
// y la tarjeta se quedaba muda.
const seQuitaElLastre = [
  dia(lunes(0), 4,  8, 5), dia(lunes(1), 4, 12, 5),
  dia(lunes(2), 4,  8, 10), dia(lunes(3), 4, 12, 0)
];
ok(JSON.stringify(M.rangoAprendido(seQuitaElLastre)) === JSON.stringify({suelo:8, techo:12}),
   'con lastre aprendio su rango 8-12',
   JSON.stringify(M.rangoAprendido(seQuitaElLastre)));
r = M.queTocaHoy(seQuitaElLastre);
ok(r && r.tipo === 'reps' && r.reps === 13,
   'y sin lastre, en el techo de ese rango, sigue pidiendo una mas',
   JSON.stringify(r));

console.log('\nCuando no hay nada que decir, no se dice nada');
ok(M.queTocaHoy([]) === null, 'sin historial, sin consejo');
ok(M.queTocaHoy(null) === null, 'sin nada, sin consejo');
ok(M.queTocaHoy([{fecha:lunes(0), series:[]}]) === null, 'un dia vacio no da consejo');
ok(M.queTocaHoy([{fecha:lunes(0), series:[{reps:0,peso:0,hecho:true}]}]) === null,
   'ni un dia con ceros');

console.log('\nUn estreno: la primera vez que hace el ejercicio');
r = M.queTocaHoy([dia(lunes(0), 4, 10, 50)]);
ok(r && r.tipo === 'reps' && r.reps === 11,
   'sin con que comparar se usa la forma de siempre: una repeticion mas',
   JSON.stringify(r));

console.log('\nPasarse del techo es la senal mas clara de que toca peso');
// Su rango es 8-12 y hizo 14. Hubo aqui un guardia que en ese caso rehacia
// el rango y le respondia "haz 15": lo contrario de lo que toca.
r = M.queTocaHoy(conRango.slice(0, 4).concat([dia(lunes(4), 4, 14, 60)]));
ok(r && r.tipo === 'peso', 'catorce donde el techo son doce: toca peso',
   JSON.stringify(r));
ok(r.peso === 62.5 && r.reps === 8, 'y vuelve al suelo de su rango',
   JSON.stringify(r));

console.log('\nVolver con menos peso no deja el rango roto');
// Estuvo en 12 a 60 y vuelve con 8 a 40: el rango viejo no lo describe.
const vuelta = conRango.concat([dia(lunes(5), 4, 8, 40)]);
r = M.queTocaHoy(vuelta);
ok(r && r.tipo === 'reps' && r.peso === 40,
   'se le sigue el paso donde esta, no donde estaba', JSON.stringify(r));

// ---------------------------------------------------------------
console.log('\nLa forma de las series: arrancar demasiado pesado');
// Series desiguales: 12, 10, 8, 6 al mismo peso.
const desplome = (fecha, reps, peso) => ({
  fecha, series: reps.map((r) => ({ reps: r, peso, hecho: true }))
});
ok(M.caidaDe(desplome('x', [12, 10, 8, 6], 60).series) === 6,
   'la caida es de la primera serie a la ultima',
   String(M.caidaDe(desplome('x', [12, 10, 8, 6], 60).series)));
ok(M.caidaDe(desplome('x', [12, 12, 12, 12], 60).series) === 0,
   'cuatro series iguales no caen nada');
ok(M.caidaDe(desplome('x', [12, 10], 60).series) === 0,
   'con dos series no hay caida que medir: seria la diferencia y ya');

const pesado = [
  desplome(lunes(0), [12, 10, 8, 6], 60),
  desplome(lunes(1), [12, 10, 9, 7], 60),
  desplome(lunes(2), [11, 10, 8, 7], 60)
];
ok(M.arrancaPesado(pesado) === true, 'tres sesiones desplomandose es un patron');
ok(M.arrancaPesado(pesado.slice(0, 2)) === false,
   'dos no: un mal dia le pasa a cualquiera');
ok(M.arrancaPesado([
     desplome(lunes(0), [12, 10, 8, 6], 60),
     desplome(lunes(1), [12, 12, 12, 11], 60),
     desplome(lunes(2), [12, 10, 8, 7], 60)
   ]) === false,
   'ni dos con una buena en medio');
// Y SON LAS TRES ULTIMAS, no las dos ultimas: empezar a desplomarse hace
// dos semanas todavia no es el patron de alguien que arranca pesado.
ok(M.arrancaPesado([
     desplome(lunes(0), [12, 12, 12, 12], 60),
     desplome(lunes(1), [12, 10, 8, 7], 60),
     desplome(lunes(2), [12, 10, 8, 6], 60)
   ]) === false,
   'con la tercera hacia atras limpia, todavia no');

// LA CAIDA SE MIDE ENTRE SERIES DEL MISMO PESO, y hacen falta tres de
// ese peso. Aqui hay cuatro series pero solo dos a 60: la diferencia
// entre dos series no es una caida, es una diferencia.
const dosArriba = (fecha) => ({ fecha, series: [
  { reps: 14, peso: 60, hecho: true }, { reps: 9, peso: 60, hecho: true },
  { reps: 12, peso: 50, hecho: true }, { reps: 12, peso: 50, hecho: true }
]});
ok(M.caidaDe(dosArriba('x').series) === 0,
   'dos series al peso de arriba no dan caida',
   String(M.caidaDe(dosArriba('x').series)));
ok(M.arrancaPesado([dosArriba(lunes(0)), dosArriba(lunes(1)), dosArriba(lunes(2))]) === false,
   'ni tres semanas de lo mismo');

r = M.queTocaHoy(pesado);
ok(r && r.tipo === 'pesado', 'y el consejo es BAJAR, no aguantar', JSON.stringify(r));
ok(r.peso === 57.5, 'un paso menos: 57,5', 'dice ' + (r && r.peso));
ok(r.reps === 11, 'sosteniendo lo de la primera serie', 'dice ' + (r && r.reps));

const parejo = [
  desplome(lunes(0), [10, 10, 10, 10], 60),
  desplome(lunes(1), [11, 11, 11, 11], 60),
  desplome(lunes(2), [12, 12, 11, 11], 60)
];
ok(M.queTocaHoy(parejo).tipo !== 'pesado',
   'a quien le aguantan las series no se le baja nada',
   JSON.stringify(M.queTocaHoy(parejo)));

// ---------------------------------------------------------------
console.log('\nUn mal dia no son cinco ejercicios atorados');
const TODO = {
  'Press':      [dia(lunes(0), 4, 10, 60), dia(lunes(1), 4,  8, 60)],
  'Remo':       [dia(lunes(0), 4, 10, 50), dia(lunes(1), 4,  7, 50)],
  'Sentadilla': [dia(lunes(0), 4, 10, 90), dia(lunes(1), 4,  6, 90)],
  'Curl':       [dia(lunes(0), 3, 10, 12), dia(lunes(1), 3, 12, 12)]
};
let malos = M.diasMalos(TODO);
ok(malos[lunes(1)] === true, 'tres de cuatro cayeron: fue un mal dia',
   JSON.stringify(malos));
ok(!malos[lunes(0)], 'y el primero no, que no tenia con que compararse');

console.log('\nY se quita de en medio solo donde estorba');
ok(M.sinDiasMalos(TODO['Press'], malos).length === 1,
   'al press se le borra ese dia: no estaba atorado, fue el dia');
ok(M.sinDiasMalos(TODO['Curl'], malos).length === 2,
   'pero el curl SUBIO ese dia y se lo queda: se lo gano',
   String(M.sinDiasMalos(TODO['Curl'], malos).length));

console.log('\nCon pocos ejercicios, "la mayoria" es ruido');
ok(!M.diasMalos({
     'Press': [dia(lunes(0), 4, 10, 60), dia(lunes(1), 4, 8, 60)],
     'Remo':  [dia(lunes(0), 4, 10, 50), dia(lunes(1), 4, 7, 50)]
   })[lunes(1)],
   'dos ejercicios caidos no hacen un mal dia');

console.log('\nY un mal dia no manda a una descarga que no toca');
const conMalDia = {
  'Peso muerto': [dia(lunes(0), 4, 10, 80), dia(lunes(1), 4, 11, 80),
                  dia(lunes(2), 4, 12, 80), dia(lunes(3), 4,  6, 80)],
  'Press':       [dia(lunes(2), 4, 10, 60), dia(lunes(3), 4,  6, 60)],
  'Remo':        [dia(lunes(2), 4, 10, 50), dia(lunes(3), 4,  5, 50)],
  'Curl':        [dia(lunes(2), 3, 10, 12), dia(lunes(3), 3,  5, 12)]
};
malos = M.diasMalos(conMalDia);
ok(malos[lunes(3)] === true, 'ese lunes fue malo');
const limpio = M.sinDiasMalos(conMalDia['Peso muerto'], malos);
ok(limpio.length === 3, 'al peso muerto se le quita');
// SIN LIMPIAR, el consejo sale del dia malo en vez de salir de lo que
// venia haciendo: le pide SIETE repeticiones a quien lleva tres semanas
// subiendo hasta doce. No es una descarga -subir de reps cuenta como
// subir, asi que no lleva tres semanas atorado-, pero es mandarlo cinco
// repeticiones hacia atras por una tarde mala.
r = M.queTocaHoy(conMalDia['Peso muerto']);
ok(r && r.tipo === 'reps' && r.reps === 7,
   'sin limpiar, le pide 7 reps a quien venia haciendo 12',
   JSON.stringify(r));
ok(r.peso === 80,
   'y ni siquiera baja el peso: el dano es ir hacia atras en reps',
   'dice ' + (r && r.peso));

// Y limpiando, lo que de verdad le toca.
//
//  AQUI DECIA «13 reps a 80 kg», y eso ERA el fallo. Este venia de 10, 11
//  y 12 repeticiones subiendo solo: con el rango viejo -«donde estas y
//  cuatro mas arriba»- el techo huia con el, y el consejo iba a seguir
//  siendo 13, 14, 15... sin mandarle poner un disco nunca. Doce es el
//  techo; al llegar, disco.
r = M.queTocaHoy(limpio);
ok(r && r.tipo === 'peso' && r.peso === 85 && r.reps === 10,
   'limpio, cerro sus doce a 80: le toca disco, 85 por 10',
   JSON.stringify(r));

console.log('\nY nunca se queda sin nada que mirar');
ok(M.sinDiasMalos([dia(lunes(0), 4, 10, 60)], { [lunes(0)]: true }).length === 1,
   'si todo lo que hay es un mal dia, se usa igual: mudo es peor');
ok(M.sinDiasMalos([], {}).length === 0, 'y sin nada, nada');
ok(M.sinDiasMalos(TODO['Press'], null).length === 2, 'sin malos, no toca nada');

console.log('\nSUBIR NO ES SOLO PONER DISCO');
// MEDIA RUTINA SUYA NO LLEVA DISCOS: ligas, dominadas, mancuernas que se
// acaban. Ahi se progresa de repeticiones y el peso no se mueve jamas.
// Contando solo el peso, esos ejercicios acumulaban semanas sin subir
// desde el primer dia y acababan en descarga permanente, justo despues
// de una subida. Se vio con el historial de verdad: 13 de 32 pedian
// descarga a la vez. Ninguna prueba lo cazaba porque todas subian peso.

// El face pull real: liga a 140, cuatro meses sin tocarla, y de 12 a 15
// repeticiones hace tres semanas.
const liga = ['2026-08-06','2026-09-11','2026-10-15','2026-11-07','2026-11-20']
  .map(f => dia(f, 3, 12, 140))
  .concat(['2026-11-26','2026-12-02','2026-12-08'].map(f => dia(f, 3, 15, 140)));

ok(M.semanasSinSubir(liga) < 3,
   'subir de 12 a 15 reps cuenta como subir',
   'dice ' + M.semanasSinSubir(liga) + ' semanas');
r = M.queTocaHoy(liga);
ok(r && r.tipo !== 'descarga',
   'y por tanto no le manda una descarga recien subido',
   JSON.stringify(r));

// Pero atorado DE VERDAD -ni peso ni reps en cuatro meses- sigue siendo
// atorado. El arreglo afina la descarga, no la apaga.
// CON 10 REPETICIONES Y NO 12, que es el detalle que importa: 12 es el
// techo, y quien cierra el rango arriba NO esta atorado -espera disco, y
// eso se prueba abajo-. Este estaba escrito con 12 por casualidad, asi
// que comprobaba la descarga en el unico sitio donde ya no toca.
const plano = ['2026-08-04','2026-09-10','2026-10-11','2026-11-10','2026-12-09']
  .map(f => dia(f, 3, 10, 60));
ok(M.semanasSinSubir(plano) >= 3,
   'y el que no mueve NI peso NI reps sigue contando como atorado',
   'dice ' + M.semanasSinSubir(plano) + ' semanas');
ok(M.queTocaHoy(plano).tipo === 'descarga', 'ese si se lleva su descarga');

// ------------------------------------------------------------------
console.log('\nPero atorado EN EL TECHO no es atorado: es que falta el disco');

// LA OTRA MITAD DEL FALLO DEL TECHO.
//
//  La descarga va ANTES que «toca peso», asi que ganaba ella y la otra
//  regla no llegaba a ejecutarse nunca. Antes de que `TOPE_REPS`
//  existiera eso no se notaba, porque el rango era `ult.reps + 4` y
//  «toca peso» no se cumplia jamas: para un atorado la descarga era lo
//  unico que habia.
//
//  Visto en datos de verdad el 19 de diciembre de 2026, corriendo
//  `queTocaHoy` contra el historial real: SEIS sesiones de 3x12 con 12
//  kg -el techo es 12, o sea cerrando el rango arriba cada vez- y el
//  consejo era «baja a 11». Llevaba seis semanas pidiendo la mancuerna
//  siguiente.
{
  const enTecho = ['2026-11-12','2026-11-20','2026-11-26','2026-12-02','2026-12-08','2026-12-14']
    .map(f => dia(f, 3, 12, 12));
  ok(M.semanasSinSubir(enTecho) >= 3,
     'lleva mas de tres semanas sin mover nada',
     'dice ' + M.semanasSinSubir(enTecho) + ' semanas');
  const r2 = M.queTocaHoy(enTecho);
  ok(r2 && r2.tipo === 'peso',
     'y aun asi no se le descarga: se le manda poner disco',
     JSON.stringify(r2));
  ok(r2 && r2.peso === 13,
     'con el disco que toca, no bajando', JSON.stringify(r2));
  ok(r2 && r2.peso > 12,
     'y desde luego nunca por debajo de lo que ya mueve', JSON.stringify(r2));

  // Y PASADO EL TECHO, igual: hacer 15 donde el techo son 12 es la señal
  // mas fuerte que hay de que falta peso.
  const pasado = ['2026-11-12','2026-11-20','2026-11-26','2026-12-02','2026-12-08','2026-12-14']
    .map(f => dia(f, 3, 15, 12));
  const r3 = M.queTocaHoy(pasado);
  ok(r3 && r3.tipo === 'peso',
     'y pasado el techo tampoco se descarga', JSON.stringify(r3));

  // CON LIGAS NO HAY DISCO SIGUIENTE, asi que el techo no exime de nada.
  // Lo que pasa es que la descarga tampoco se alcanza, porque el paso es
  // cero: lo que toca es otra repeticion.
  const conLiga = ['2026-11-12','2026-11-20','2026-11-26','2026-12-02','2026-12-08','2026-12-14']
    .map(f => dia(f, 3, 12, 0));
  const r4 = M.queTocaHoy(conLiga);
  ok(r4 && r4.tipo === 'reps' && r4.reps === 13,
     'y con ligas, donde no hay disco, se sube de repeticiones',
     JSON.stringify(r4));
}

// Bajar de reps al mismo peso no es subir, aunque cambie el numero.
const atras = [dia('2026-10-11', 3, 12, 60), dia('2026-11-10', 3, 10, 60),
               dia('2026-12-09', 3, 10, 60)];
ok(M.semanasSinSubir(atras) >= 3,
   'bajar de reps no reinicia la cuenta',
   'dice ' + M.semanasSinSubir(atras) + ' semanas');

// Y mas reps a MENOS peso tampoco: es otro ejercicio, mas facil. El
// cambio va en la ULTIMA sesion a proposito: contarlo como subida
// reiniciaria la cuenta a una semana, y la diferencia se ve en el numero.
// Con un >= 3 a secas no se veia, porque las dos lecturas pasaban.
const menos = [dia('2026-08-04', 3, 10, 60), dia('2026-09-10', 3, 10, 60),
               dia('2026-10-11', 3, 10, 60), dia('2026-12-02', 3, 12, 50),
               dia('2026-12-09', 3, 12, 50)];
ok(M.semanasSinSubir(menos) >= 10,
   'mas reps con menos peso no cuenta como subir: la cuenta no se reinicia',
   'dice ' + M.semanasSinSubir(menos) + ' semanas, y sin el peso serian 1');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
