// Un lunes con boda el jueves, el Diario decía «Te pasaste en días anteriores»:
// el recorte era lo apartado para la boda. Se ejecuta la cuenta de verdad.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const cuenta = (reserva, usados, comido) => new Function('reserva', 'usados', 'comido', `
  var HOY = new Date(2027, 0, 4 + usados), EVENTOS = {}, anclaSemana = new Date(2027, 0, 4), inicioSemana = 1, REGISTRO = {};
  function isoDe(d){ return d.toISOString().slice(0, 10); } var iso = isoDe, fmtFecha = isoDe, DIAS_SEMANA = [], NOMBRE_DIA = [];
  function reservaDeHoy(){ return reserva; }
  for(var i = 0; i < usados; i++) REGISTRO[isoDe(new Date(2027, 0, 4 + i))] = comido;
  ${['calDe', 'quitarCalorias', 'apartarParaEvento', 'sueloDelDia', 'acotarMeta', 'sinNegativos', 'metaDelDia', 'sumaDesde', 'sumaSemana', 'diasQueQuedan', 'ultimoDia', 'metaCompensada'].map(fn).join('\n')}
  var m = metaCompensada(130, 190, 60); m.cal = calDe(m.meta); return m;`)(reserva, usados, comido);
const base = 4 * 130 + 4 * 190 + 9 * 60;

let r = cuenta(500, 0);
ok(r.cal < base - 5 && r.sePaso === false, 'lunes con evento: baja, y no es por pasarse', r);
r = cuenta(0, 2, { P: 160, C: 300, G: 100 });
ok(r.cal < base && r.sePaso === true, 'comió de más: ahí sí se pasó', r);
r = cuenta(500, 2, { P: 130, C: 190, G: 60 });
ok(r.sePaso === false, 'cumplió y hay evento: tampoco se pasó', r);
const n = APP.slice(APP.indexOf('// Nota que explica por qué la meta de hoy cambió'));
ok(n.indexOf('else if(!sePaso)') > 0 && n.indexOf('else if(!sePaso)') < n.indexOf("'Te pasaste en días anteriores"), 'y la nota lo mira antes de decirlo');
ok(/: diaYMes\(p\.d\);/.test(fn('pintarPeso')), 'la gráfica de peso dice «4 dic» y no «12-04»');
process.exit(mal ? 1 : 0);
