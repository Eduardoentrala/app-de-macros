// Dos funciones con el mismo nombre en app.js: la segunda pisa a la primera
// sin un solo error. El resumen del mes estuvo a punto de reemplazar así a
// `metaDelDia`, la que reparte las calorías de la semana. Las pruebas que
// sacan una función por su nombre no lo ven: encuentran la buena.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8');
const veces = {};
for (const [, n] of APP.matchAll(/^ {2}function (\w+)\s*\(/gm)) veces[n] = (veces[n] || 0) + 1;
const nombres = Object.keys(veces), dobles = nombres.filter((n) => veces[n] > 1);
const bien = nombres.length > 500 && !dobles.length;
console.log((bien ? '  ok  ' : '  FALLA  ') + `${nombres.length} funciones, ninguna repetida` + (dobles.length ? ': ' + dobles.join(', ') : ''));
process.exit(bien ? 0 : 1);
