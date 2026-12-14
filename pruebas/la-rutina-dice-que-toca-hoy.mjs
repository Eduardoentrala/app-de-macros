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

const M = new Function(`
  ${fn('function seriesQueCuentan(')}
  ${fn('function comoTrabajo(')}
  ${fn('function cuantoSube(')}
  ${fn('function rangoAprendido(')}
  ${fn('function semanasSinSubir(')}
  ${fn('function fechaDe(')}
  ${fn('function queTocaHoy(')}
  return { queTocaHoy, comoTrabajo, cuantoSube, rangoAprendido, semanasSinSubir };`)();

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

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
