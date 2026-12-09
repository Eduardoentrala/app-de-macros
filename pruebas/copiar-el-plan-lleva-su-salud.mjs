// Copiar el plan de una persona a otra: la misma comida, otras
// cantidades, y la enfermedad DE QUIEN LO RECIBE.
//
// Es el caso de verdad que hay hoy en esta base: la semana la tiene
// hecha la madre —1.900 cal, sin condiciones— y se copia al padre
// —2.445 cal, diabetes 2 e hipertensión—. Comen en la misma mesa, así
// que tiene que salir el mismo menú; pero sus gramos son otros y su
// diabetes también.
//
// LAS TRES COSAS SON LA MISMA PETICIÓN Y SE PUEDEN SEPARAR POR SEPARADO:
//
//   1. el menú, que viene del plan de origen
//   2. los gramos, que vienen de quien recibe
//   3. lo que tiene, que viene de quien recibe
//
// La tercera no existía: `condiciones` nunca salía de la app. La
// primera y la segunda tienen su propia prueba en
// `la-misma-dieta-con-otras-porciones`. Esta vigila que la tercera sea
// de quien recibe y no de quien presta —que es el fallo fácil, porque
// quien PIDE la copia es el entrenador y quien la RECIBE es otro—.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const FN = readFileSync(join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8')
             .replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
function bloque(texto, cabecera) {
  const i = texto.indexOf(cabecera);
  if (i < 0) return null;
  let n = 0;
  for (let j = texto.indexOf('{', i); j < texto.length; j++) {
    if (texto[j] === '{') n++;
    else if (texto[j] === '}') { n--; if (!n) return texto.slice(i, j + 1); }
  }
  return null;
}
const sinC = (s) => String(s || '').replace(/^[ \t]*\/\/.*$/gm, '');

const PLAN = sinC(bloque(FN, "if (accion === 'plan') {"));

// ------------------------------------------------------------------
console.log('\nLa salud sale de QUIEN RECIBE el plan, no de quien lo pide');
{
  // `deQuien` es la pieza. Quien pide la copia es el entrenador —su id es
  // `userId`— y quien la recibe va en `cuerpo.cliente`. Leer la salud de
  // `userId` le pondría al padre las condiciones del entrenador, o
  // ninguna.
  ok(/const deQuien = String\(cuerpo\.cliente \|\| ''\)\.trim\(\) \|\| userId;/.test(PLAN),
     'se decide de quién es el plan antes de leer nada',
     'sin esto no hay forma de distinguir a quien pide de quien recibe');

  const lectura = /\.from\('profiles'\)[\s\S]{0,160}?\.eq\('id', ([a-zA-Z_]+)\)/.exec(PLAN);
  ok(lectura && lectura[1] === 'deQuien',
     'y la ficha se lee con ESE id',
     'se lee con «' + (lectura ? lectura[1] : 'nada') + '»');

  ok(/select\('[^']*\bcondiciones\b[^']*'\)/.test(PLAN),
     'y la lectura trae sus condiciones',
     (/\.select\('([^']*)'\)/.exec(PLAN) || [, '(ninguna)'])[1]);
  ok(/select\('[^']*\bnota_salud\b[^']*'\)/.test(PLAN),
     'y la nota de salud que escribió el entrenador');

  ok(/const suSalud = textoDeSalud\(fichaPlan\?\.condiciones, fichaPlan\?\.nota_salud\)/
       .test(PLAN.replace(/\s+/g, ' ')),
     'que se convierten en texto para el modelo');
}

// ------------------------------------------------------------------
console.log('\nY entra en la rama de COPIAR, no solo en la de escribir');
{
  // Son dos prompts distintos. El de copiar es el que se usó con sus
  // papás, y es el que se queda fuera si solo se mira «el plan ya lo
  // lleva».
  const ramas = (PLAN.match(/^\s*suSalud \+$/gm) || []).length;
  ok(ramas === 2, 'está en las dos ramas del plan',
     'sale en ' + ramas + '. Una escribe de cero y la otra copia: la de ' +
     'copiar es\n         exactamente la que se usa al pasar el plan de una ' +
     'persona a otra');

  // Y en la de copiar, detrás de las cantidades: primero qué come y
  // cuánto, luego por qué eso y no otra cosa.
  const copia = PLAN.slice(PLAN.indexOf('CÓMO SE COPIA') - 2000,
                           PLAN.indexOf('CÓMO SE COPIA'));
  ok(/suSalud/.test(copia), 'y en la de copiar va antes de las instrucciones',
     'detrás de «cómo se copia» se lee como una nota al pie');
  ok(copia.indexOf('g de proteína') < copia.indexOf('suSalud'),
     'y detrás de sus gramos',
     'los gramos son la orden; la salud explica qué comida los llena');
}

// ------------------------------------------------------------------
console.log('\nY las cantidades siguen siendo las de quien recibe');
{
  // Esto ya estaba y tiene su prueba, pero si se rompiera aquí el plan
  // copiado saldría con los gramos de la madre y la diabetes del padre:
  // lo peor de los dos.
  ok(/cuerpo\.proteina/.test(PLAN) && /cuerpo\.carbos/.test(PLAN) &&
     /cuerpo\.grasas/.test(PLAN),
     'los tres macros se mandan en la petición',
     'son los de quien recibe, calculados ya por la app');
  ok(/cuerpo\.calorias/.test(PLAN), 'y las calorías');
}

// ------------------------------------------------------------------
console.log('\nY nada de esto se cree lo que diga la petición');
{
  ok(!/cuerpo\.(condiciones|nota_salud)/.test(PLAN),
     'la salud NO se lee del cuerpo de la petición',
     'quien pide la copia manda el cuerpo: podría decir «no tiene nada» y ' +
     'quedarse sin\n         ningún tope dicho');
  ok(/mandaSobre|puede_ver/.test(FN),
     'y que pueda mandar sobre esa persona se comprueba aparte',
     'leer la ficha de otro con solo poner su id sería peor que el fallo ' +
     'que esto arregla');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exitCode = fallan ? 1 : 0;
