// Con la cuenta abierta en dos aparatos, el que se quedó atrás guardaba su
// rutina vieja al primer toque y borraba lo agregado en el otro. Al volver
// tras un rato, primero se trae la de ahora.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const i = APP.indexOf('  var RATO_FUERA = ');
const TROZO = APP.slice(i, APP.indexOf('\n  });\n', i) + 7);

let pasan = 0, fallan = 0;
const ok = (c, q) => { if (c) { pasan++; console.log('  ok  ' + q); } else { fallan++; console.log('  FALLA  ' + q); } };

function volver(minutos, { cargada = true, sesion = { user: {} }, otroDia = false } = {}) {
  let ahora = 1e12, oye;
  const hecho = [], document = { hidden: false, addEventListener: (_, f) => { oye = f; } };
  new Function('document', 'Date', 'RUTINA_CARGADA', 'sesion', 'elDiaCambio', 'sbCargarRutina', 'subirRutina', TROZO)(
    document, { now: () => ahora }, cargada, sesion, () => otroDia,
    () => hecho.push('traer'), () => hecho.push('subir'));
  document.hidden = true; oye(); ahora += minutos * 60000;
  document.hidden = false; oye();
  return hecho.join();
}

ok(volver(10) === 'traer', 'diez minutos fuera: se vuelve a traer');
ok(volver(2) === 'subir', 'un descanso corto no la repinta: solo sube lo pendiente');
ok(volver(10, { cargada: false }) === 'subir', 'sin haberla cargado sigue el camino de siempre');
ok(volver(10, { sesion: null }) === 'subir', 'sin sesión no se pide nada');
ok(volver(600, { otroDia: true }) === 'subir', 'si cambió el día, ya se recarga la app entera');

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
