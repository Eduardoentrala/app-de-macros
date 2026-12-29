// Estas columnas son enteras en la base: con decimales, Postgres rechaza la
// fila completa, no solo ese dato. Se redondea antes de mandar.
import fs from 'node:fs';
const js = fs.readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
let mal = 0;
function ok(que, bien){ if(!bien) mal++; console.log((bien ? '  ok  ' : '  MAL ') + que); }

function correr(expr, valor){
  const document = { getElementById: () => ({ value: valor }) };
  return new Function('document', 'customSecs', 'DESCANSO_MIN', 'DESCANSO_MAX', 'return ' + expr)
    (document, { value: valor }, 5, 900);
}
const casos = [
  ['edad del registro', /^\s*age:\s*(.*regEdad.*),\r?$/m, null],
  ['gramos de la porción', /^\s*porcion_g:\s*(.*catPorcionG.*),\r?$/m, null],
  ['gramos de la pieza', /^\s*var piezaG = (.*);\r?$/m, 0],
  ['descanso entre series', /^\s*var v = (.*customSecs.*);\r?$/m, 180],
];
for(const [que, re, vacio] of casos){
  const m = js.match(re);
  ok(que + ': existe', !!m);
  if(!m) continue;
  ok(que + ': 30.4 se manda como 30', correr(m[1], '30.4') === 30);
  ok(que + ': 30 sigue siendo 30', correr(m[1], '30') === 30);
  ok(que + ': vacío', correr(m[1], '') === vacio);
}
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
