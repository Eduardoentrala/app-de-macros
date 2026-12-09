// El que escribe los planes era el único que no sabía nada de nadie.
//
// `memoria_ia` existe desde la migración 0029. Es un texto libre donde el
// asistente apunta lo que va aprendiendo de cada persona: que no come
// pescado, que no cocina, que le cae mal la leche, que quiere cosas
// sencillas. Lo leen el chat, el cierre de la semana y la ficha del
// cliente. TODAS las acciones menos una.
//
// La que escribe el plan de comidas no lo leía. Recibía unas calorías,
// tres macros y un nombre, y escribía a ciegas. O sea: se le podía
// contar veinte veces al asistente que alguien no cocina, y el plan
// seguía poniendo lo mismo. La única forma de que lo supiera era que el
// entrenador lo escribiera A MANO en la nota, cada vez y acordándose.
//
// Y ES DE QUIEN RECIBE EL PLAN, NO DE QUIEN LO PIDE. El plan lo arma el
// entrenador sobre otra persona: leer la memoria de `userId` sería leer
// la del entrenador y escribirle a su cliente un plan con los gustos de
// otro. Eso es lo que comprueba la mitad de este fichero.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const FUENTE = readFileSync(
  join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8');

// Sin comentarios: lo que se comprueba es el código, y los comentarios de
// este fichero hablan justo de las palabras que se buscan.
const LIMPIO = FUENTE.replace(/\/\*[\s\S]*?\*\//g, '')
                     .replace(/^[ \t]*\/\/.*$/gm, '');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// El bloque de la acción `plan`, de su `if` hasta el de la siguiente.
const desde = LIMPIO.indexOf("if (accion === 'plan') {");
const hasta = LIMPIO.indexOf("if (accion === 'cliente') {", desde);
const PLAN = desde < 0 ? '' : LIMPIO.slice(desde, hasta > 0 ? hasta : undefined);

// ------------------------------------------------------------------
console.log('\nSe encuentra la acción que escribe los planes');
{
  ok(PLAN.length > 2000, 'el bloque del plan está donde se espera',
     PLAN.length + ' caracteres');
}

// ------------------------------------------------------------------
console.log('\nLee lo que se sabe de la persona');
{
  // `memoria_ia` DENTRO del select, no el select entero. Lo que se mide
  // es que la columna se lea de `profiles`; con quién la comparta el
  // viaje irá cambiando —ya entraron `condiciones` y `nota_salud`— y
  // fijar la cadena exacta convierte cada columna nueva en un rojo falso.
  ok(/from\('profiles'\)[\s\S]{0,60}select\('[^']*\bmemoria_ia\b[^']*'\)/.test(PLAN),
     'el plan lee `memoria_ia` de `profiles`',
     'sin esto el plan es la única acción que escribe a ciegas: da igual lo ' +
     'que el\n         asistente haya aprendido de esa persona');

  ok(/maybeSingle\(\)/.test(PLAN),
     'y con `maybeSingle`, que una persona sin notas no es un error');

  ok(/memoria_ia\s*\?\?\s*''/.test(PLAN),
     'y una ficha sin notas no revienta el plan',
     'con `.memoria_ia` a secas, un `undefined` acabaría escrito dentro del prompt');
}

// ------------------------------------------------------------------
console.log('\nY son las de QUIEN RECIBE el plan');
{
  // Esta es la que de verdad importa. `userId` es quien pide —el
  // entrenador— y `cuerpo.cliente` es a quien se le escribe.
  const linea = (PLAN.match(/const deQuien = [^;]+;/) || [''])[0];
  ok(/cuerpo\.cliente/.test(linea),
     'se mira a `cuerpo.cliente`, no a quien manda la petición',
     'con `userId` el entrenador le escribiría a su cliente un plan con los ' +
     'gustos\n         del entrenador. Salió: ' + JSON.stringify(linea));
  ok(/\|\|\s*userId/.test(linea),
     'y si nadie dice de quién, es de quien pide',
     'alguien armándose el plan a sí mismo no manda `cliente`');

  // Se ejecuta de verdad: el orden de ese `||` es lo que decide a quién
  // se le leen las notas, y es exactamente lo que una mutación invierte.
  const deQuien = new Function('cuerpo', 'userId',
    'return ' + linea.replace(/^const deQuien = /, '').replace(/;$/, '') + ';');
  ok(deQuien({ cliente: 'mama' }, 'entrenador') === 'mama',
     'con un cliente delante, gana el cliente',
     'salió ' + JSON.stringify(deQuien({ cliente: 'mama' }, 'entrenador')));
  ok(deQuien({}, 'yo') === 'yo', 'y sin cliente, gana quien pide');
  ok(deQuien({ cliente: '   ' }, 'yo') === 'yo',
     'y un cliente en blanco no deja la consulta sin id',
     'un `eq(\'id\', \'\')` no devuelve fila y la persona se queda sin sus notas ' +
     'y sin\n         saberlo');

  // Y la autorización no se inventa aquí: para `plan`, `mandaSobre` ya
  // comprobó arriba que quien pide manda sobre ese cliente. Si eso se
  // cayera, esta lectura se convertiría en «dame las notas de cualquiera».
  ok(/accion === 'plan'[\s\S]{0,400}mandaSobre\(/.test(LIMPIO) ||
     /mandaSobre\(admin, userId, pedido\)/.test(LIMPIO),
     'y quien pide ya tuvo que demostrar que manda sobre esa persona',
     'sin `mandaSobre`, mandar el id de cualquiera devolvería sus notas dentro ' +
     'de un plan');
}

// ------------------------------------------------------------------
console.log('\nY acaban DENTRO de lo que se le pide al modelo');
{
  const linea = (PLAN.match(/const loQueSeSabe = [\s\S]*?;\n/) || [''])[0];
  ok(linea.length > 40, 'se arma la frase que se le mete al prompt');

  // Ejecutada, no leída: que la variable exista no dice que diga nada.
  const armar = new Function('sabido', 'nombre',
    'return ' + linea.replace(/^const loQueSeSabe = /, '').replace(/;\s*$/, '') + ';');
  const conNotas = armar('No cocina. Quiere comida sencilla.', 'Leticia');
  ok(/No cocina/.test(conNotas) && /Leticia/.test(conNotas),
     'con notas, van las notas y de quién son',
     JSON.stringify(conNotas));
  ok(/mediciones/i.test(conNotas),
     'y se dice que son notas, no números',
     'sin eso el modelo puede tomarse «pesa 70» de una nota como una medición ' +
     'de hoy');
  ok(armar('', 'Leticia') === '',
     'y sin notas no se le cuela un hueco vacío en el prompt',
     JSON.stringify(armar('', 'Leticia')));

  // LAS DOS RAMAS. El plan se pide por dos caminos -armarlo desde cero y
  // copiárselo a otra persona- y cada uno escribe su propio mensaje. La
  // primera versión de esto solo llegó a uno de los dos.
  const usos = (PLAN.match(/^\s*loQueSeSabe \+$/gm) || []).length;
  ok(usos === 2, 'y se mete en los DOS mensajes: el de copiar y el de armar',
     'aparece ' + usos + ' vez/veces. Copiar un plan y armarlo desde cero son ' +
     'dos\n         mensajes distintos, y lo que se sabe de la persona vale ' +
     'para los dos');

  // Y en el sitio: detrás de los gustos que escribe el entrenador a mano,
  // porque lo que escribe a mano manda sobre lo que recordó el modelo.
  ok(/\(gustos \? `Ten en cuenta[^\n]*\n\s*loQueSeSabe \+/.test(PLAN),
     'detrás de la nota escrita a mano, que es la que manda',
     'si fuera delante, una nota del entrenador quedaría enterrada bajo las ' +
     'notas\n         viejas del asistente');
}

// ------------------------------------------------------------------
console.log('\nY no se paga en tokens más de la cuenta');
{
  ok(/memoria_ia[\s\S]{0,120}slice\(0, 1200\)/.test(PLAN),
     'las notas entran recortadas a 1.200, como en el resto de la app',
     'es el mismo tope que pone la migración 0029 en la columna; sin él, una ' +
     'fila\n         vieja o tocada a mano se paga entera en cada plan');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
