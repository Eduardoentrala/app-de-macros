// «NO HAY MATERIAL» SIN DECIR POR QUÉ, Y HAY TRES PORQUÉS.
//
//  El cierre del lunes solo mueve las calorías si hay con qué:
//
//      hayMaterial = diasApuntados >= 4 && pesos.length >= 2 && pesoReciente
//
//  Tres condiciones, tres formas de fallar. Al modelo se le decía «¿Hay
//  material?: NO» y se le explicaba SOLO una: la báscula vieja. Las otras
//  dos salían como un «NO» pelado.
//
//  Y el comentario de ahí mismo dice, con todas sus letras, que sin el
//  motivo «el modelo se inventaba el motivo». Lo sabían. Cubrieron uno.
//
//  EL QUE FALTABA ES EL QUE MÁS PESA. Quien se pesó hace nueve días pasa
//  `pesoReciente` pero puede tener UN solo pesaje, y con uno no hay hacia
//  dónde: una tendencia necesita dos puntos. Es el motivo más fácil de
//  arreglar para la persona —súbete a la báscula— y era justo el que no se
//  le decía.
//
//  Su papá está en ese caso para el lunes 21-dic-2026: un pesaje en cinco
//  semanas, el último del día 11. Aunque apunte los cuatro días, no habría
//  ajuste, y el mensaje no le diría que le falta pesarse.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FUN = readFileSync(
  join(AQUI, '..', 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra) => { if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); } };

// ---- La regla real, sacada de la función y EJECUTADA ----
const iSem = FUN.indexOf("if (accion === 'semana')");
const SEMANA = FUN.slice(iSem, FUN.indexOf("    if (accion === '", iSem + 10));

// Desde donde se calcula el corte de la bascula hasta que se cierra el
// ultimo `if`. Contando llaves, que recortar por el primer `}` corta a
// mitad de bloque.
const i0 = SEMANA.indexOf('const diasSinPesarse =');
const iUlt = SEMANA.indexOf('if (!pesoReciente) {');
if (i0 < 0 || iUlt < 0) { console.log('  FALLA  no encuentro la regla'); process.exit(1); }
let n_ = 0, iFin = -1;
for (let k = SEMANA.indexOf('{', iUlt); k < SEMANA.length; k++) {
  if (SEMANA[k] === '{') n_++;
  else if (SEMANA[k] === '}' && --n_ === 0) { iFin = k + 1; break; }
}
const TROZO = SEMANA.slice(i0, iFin);

// TypeScript suelto: se le quita la anotación y corre tal cual.
const JS = TROZO.replace(/: string\[\]/g, '');
const correr = (diasApuntados, pesos, diasSinPesarse) =>
  new Function('diasApuntados', 'pesos', 'd',
    JS.replace('Number(d.dias_sin_pesarse ?? 0)', 'Number(d ?? 0)') +
    '; return { hayMaterial, porQueNo };')(diasApuntados, pesos, diasSinPesarse);

const pesaje = (n) => Array.from({ length: n }, (_, i) => ({ fecha: '2026-12-0' + (i + 1), kg: 78 }));

console.log('1. EL CASO DE SU PAPÁ: UN SOLO PESAJE');
{
  // Apuntó los cuatro días y se pesó hace nueve. Pasa los dos filtros que
  // se le explicaban, y falla el que no.
  const r = correr(4, pesaje(1), 9);
  ok(r.hayMaterial === false, 'no hay material, aunque apuntó bien y se pesó hace poco');
  ok(r.porQueNo.length === 1, 'y hay exactamente un motivo que contar',
     JSON.stringify(r.porQueNo));
  ok(/UN pesaje/.test(r.porQueNo[0]),
     'y es el del pesaje único, que antes no se decía', r.porQueNo[0]);
  ok(/dos puntos/.test(r.porQueNo[0]),
     'dicho de forma que se entienda: una tendencia necesita dos puntos');
}

console.log('\n2. SIN NI UN PESAJE SE DICE DISTINTO');
{
  // «Solo tienes uno» a quien no tiene ninguno es mentira, y además pide
  // algo distinto: no es «vuelve a pesarte», es «pésate».
  const r = correr(5, pesaje(0), 0);
  ok(/ni un pesaje/.test(r.porQueNo[0]), 'se dice que no tiene ninguno',
     r.porQueNo[0]);
  ok(!/UN pesaje/.test(r.porQueNo[0]), 'y no que tiene uno');
}

console.log('\n3. POCOS DÍAS APUNTADOS TAMBIÉN SE EXPLICA');
{
  const r = correr(2, pesaje(5), 1);
  ok(r.hayMaterial === false, 'con dos días no hay material');
  ok(/apuntó la comida 2 días/.test(r.porQueNo[0]),
     'y se dice cuántos apuntó', r.porQueNo[0]);
  ok(/menos de cuatro/.test(r.porQueNo[0]), 'y cuántos hacen falta');

  // El singular, que es donde se ven las prisas.
  const uno = correr(1, pesaje(5), 1);
  ok(/1 día de los siete/.test(uno.porQueNo[0]), 'un día es «día», no «días»',
     uno.porQueNo[0]);
}

console.log('\n4. VAN TODOS LOS MOTIVOS, NO EL PRIMERO');
{
  // A quien le falten las dos cosas y solo se le pida una, la semana que
  // viene vuelve a quedarse sin cierre y sin saber por qué.
  const r = correr(1, pesaje(0), 40);
  ok(r.porQueNo.length === 3, 'si fallan las tres, se cuentan las tres',
     JSON.stringify(r.porQueNo));
  const r2 = correr(2, pesaje(1), 2);
  ok(r2.porQueNo.length === 2, 'y si fallan dos, las dos',
     JSON.stringify(r2.porQueNo));
}

console.log('\n5. Y CUANDO SÍ HAY MATERIAL, NO SE DICE NADA');
{
  const r = correr(5, pesaje(3), 2);
  ok(r.hayMaterial === true, 'cinco días, tres pesajes y báscula reciente: hay material');
  ok(r.porQueNo.length === 0, 'y ni un motivo que contar',
     JSON.stringify(r.porQueNo));

  // Los bordes exactos de cada corte.
  ok(correr(4, pesaje(2), 10).hayMaterial === true,
     'cuatro días, dos pesajes y diez días justos: entra');
  ok(correr(3, pesaje(2), 10).hayMaterial === false, 'con tres días, no');
  ok(correr(4, pesaje(1), 10).hayMaterial === false, 'con un pesaje, no');
  ok(correr(4, pesaje(2), 11).hayMaterial === false, 'con once días sin pesarse, no');
}

console.log('\n6. EL TEXTO QUE LE LLEGA AL MODELO LOS USA TODOS');
{
  ok(/porQueNo\.join\(/.test(SEMANA),
     'el aviso se arma juntando los motivos, no cogiendo uno');
  ok(/!hayMaterial && porQueNo\.length/.test(SEMANA),
     'y sale siempre que falte algo, no solo si la báscula está vieja');
  ok(!/!hayMaterial && !pesoReciente && diasApuntados >= 4/.test(SEMANA),
     'la condición vieja, que dejaba fuera dos de los tres casos, ya no está');

  // El tono es lo que hace que esto no se lea como una regañina.
  ok(/sin regañar/.test(SEMANA), 'se le sigue pidiendo con calma');
  ok(/no le toques las calorías/.test(SEMANA),
     'y se le sigue prohibiendo al modelo mover el número');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
