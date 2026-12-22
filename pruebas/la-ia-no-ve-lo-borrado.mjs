// La IA veía lo que la persona ya había borrado.
//
// En esta base un DELETE no borra: archiva, y una política de lectura
// esconde lo archivado. Pero la función de IA lee con la clave de servicio,
// que se salta las políticas. La comparación mensual podía usar una foto
// quitada o reemplazada, y el plan seguía viendo alimentos borrados.
//
// La lista de tablas que archivan se saca de las migraciones: el día que
// haya otra, esta prueba la vigila sin tocarla.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (...p) => readFileSync(join(RAIZ, ...p), 'utf8').replace(/\r\n/g, '\n');
const FN = leer('supabase', 'functions', 'asistente', 'index.ts').replace(/^\s*\/\/.*$/gm, '');

let bien = 0, mal = 0;
const ok = (cond, nombre, pista = '') => {
  if (cond) { bien++; console.log('  ok  ' + nombre); }
  else { mal++; console.log('  FALLA  ' + nombre + (pista ? '\n         ' + pista : '')); }
};

const MIG = join(RAIZ, 'supabase', 'migrations');
const archivan = new Set();
for (const f of readdirSync(MIG).filter((x) => x.endsWith('.sql'))) {
  const sql = leer('supabase', 'migrations', f).replace(/^\s*--.*$/gm, '');
  for (const m of sql.matchAll(/archivables text\[\] := array\[([^\]]*)\]/g))
    for (const t of m[1].matchAll(/'(\w+)'/g)) archivan.add(t[1]);
  for (const m of sql.matchAll(/before delete on public\.(\w+)\s+for each row execute function public\.archivar_en_vez_de_borrar/g))
    archivan.add(m[1]);
}
// Un perfil archivado es una cuenta cerrada, y eso se decide en la puerta de
// entrada, no en cada lectura de la ficha.
archivan.delete('profiles');

console.log('\nQué tablas archivan en vez de borrar');
ok(archivan.has('progress_photos') && archivan.has('saved_foods') && archivan.has('planes'),
   'se encuentran en las migraciones: ' + [...archivan].join(', '));

console.log('\nY la función no lee lo archivado de ninguna');
let vistas = 0;
for (const m of FN.matchAll(/\.from\('(\w+)'\)/g)) {
  if (!archivan.has(m[1])) continue;
  vistas++;
  // La cadena de llamadas entera, contando paréntesis: acaba donde ya no
  // sigue otro `.algo(`.
  let i = m.index + m[0].length;
  for (;;) {
    const sigue = /^\s*\.\w+\(/.exec(FN.slice(i));
    if (!sigue) break;
    let n = 1; i += sigue[0].length;
    for (; n && i < FN.length; i++) { if (FN[i] === '(') n++; else if (FN[i] === ')') n--; }
  }
  const cadena = FN.slice(m.index, i);
  ok(/\.is\('archivado_en', null\)/.test(cadena), m[1] + ' descarta lo borrado',
     'entra con la clave de servicio, que se salta la política que lo esconde');
}
ok(vistas >= 2, 'y se miraron las lecturas que hay (' + vistas + ')',
   'si salen menos, la búsqueda no está viendo lo que cree');

console.log('\n' + bien + ' bien · ' + mal + ' mal');
process.exit(mal ? 1 : 0);
