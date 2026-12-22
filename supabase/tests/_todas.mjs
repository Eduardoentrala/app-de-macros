// Corre TODAS las pruebas de esta carpeta, sin lista que mantener.
//
// `npm test` encadenaba nueve ficheros a mano y había 41. El 21-dic-2026,
// al correr las otras 32, dos llevaban semanas rojas sin que nadie lo
// supiera — y una era la que compara el reparto de calorías de la pantalla
// con el de la base. Un fichero nuevo entra solo; los que empiezan por `_`
// no son pruebas.
//
// De cuatro en cuatro: cada una levanta su propio Postgres.
import { readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const TOPE_MS = 200000;
// `generar` escribe instalar.sql, así que va sola y al final.
const cola = readdirSync(AQUI)
  .filter((f) => f.endsWith('.mjs') && !f.startsWith('_') && f !== 'generar.mjs').sort();
const total = cola.length + 1;
const rojas = [];

const correr = (f) => new Promise((listo) => {
  let sale = '';
  const p = spawn(process.execPath, [f], { cwd: AQUI, timeout: TOPE_MS });
  p.stdout.on('data', (d) => { sale += d; });
  p.stderr.on('data', (d) => { sale += d; });
  p.on('close', (codigo) => {
    // Las dos señales: hay pruebas viejas que podrían decir FALLA y salir con 0.
    const mal = codigo !== 0 || /^\s*FALLA\b/m.test(sale);
    if (mal) { rojas.push(f); console.log(`\n===== ${f} (salió con ${codigo}) =====\n${sale.trim()}\n`); }
    else console.log(`  PASA  ${f}`);
    listo();
  });
});

await Promise.all([1, 2, 3, 4].map(async () => { while (cola.length) await correr(cola.shift()); }));
await correr('generar.mjs');

console.log(`\n${total} ficheros · ${rojas.length} con fallos${rojas.length ? ': ' + rojas.join(', ') : ''}`);
process.exit(rojas.length ? 1 : 0);
