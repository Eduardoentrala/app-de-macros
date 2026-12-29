// Un solo dato roto en la cola o en la despensa del teléfono paraba el arranque
// a la mitad, y recargar no lo curaba: el dato seguía ahí.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x = '') => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : '  ' + x)); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); return APP.slice(i, APP.indexOf('\n  }', i) + 4); };

function abrir(cola, despensa) {
  return new Function('cola', 'despensa', `
    var COLA_KEY = 'c', DESPENSA_KEY = 'd', COLA = [], MIS_ALIMENTOS = [], RECETAS = [], sesion = { user: { id: 'yo' } };
    var localStorage = { getItem: function(k){ return k === 'c' ? cola : despensa; } };
    ${fn('soloObjetos')} ${fn('colaCargar')} ${fn('cargarDespensa')}
    colaCargar(); cargarDespensa();
    return { cola: COLA, alim: MIS_ALIMENTOS, rec: RECETAS };`)(cola, despensa);
}
for (const c of ['{mal', 'null', '[null]', '"x"', '3', '{}'])
  ok(abrir(c, 'null').cola.length === 0, 'cola estropeada: ' + c);
ok(abrir('[null,{"clave":"a"},4]', 'null').cola.length === 1, 'y de lo que hay, lo bueno se queda');
for (const l of ['null', '[null]', '"x"', '{}'])
  ok(abrir('[]', '{"dueno":"yo","alimentos":' + l + ',"recetas":' + l + '}').alim.length === 0, 'despensa estropeada: ' + l);
const d = abrir('[]', '{"dueno":"yo","alimentos":[null,{"n":"Avena"}],"recetas":[{"n":"Sopa"}]}');
ok(d.alim.length === 1 && d.rec.length === 1, 'y lo bueno se queda', JSON.stringify(d));
process.exit(mal ? 1 : 0);
