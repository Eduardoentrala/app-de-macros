// Fallar la contraseña varias veces hace que Supabase pida esperar unos
// minutos. La app decía «Llegaste a tu tope de consultas por hoy. Vuelve mañana».
import fs from 'node:fs';
const js = fs.readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
function ok(que, bien){ if(!bien) mal++; console.log((bien ? '  ok  ' : '  MAL ') + que); }
const i = js.indexOf('  function traducirError(msg){');
const traducir = new Function(js.slice(i, js.indexOf('\n  }\n', i) + 5) + '; return traducirError;')();

const freno = traducir('Request rate limit reached');
ok('no manda a mañana', !/mañana|consultas/.test(freno));
ok('pide esperar unos minutos', /minutos/.test(freno));
ok('el tope del asistente sigue diciendo mañana', /mañana/.test(traducir('Error 429')));
ok('pedir dos correos seguidos sigue igual', /un minuto/.test(traducir('email rate limit exceeded')));
ok('la contraseña mala sigue igual', /incorrectos/.test(traducir('Invalid login credentials')));
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
