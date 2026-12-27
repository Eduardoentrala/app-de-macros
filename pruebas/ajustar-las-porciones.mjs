// El plan no se rearma porque el cierre moviera las calorías: se quedan los
// platos y cambian los gramos, sin IA. Aquí se ejecuta el código de verdad
// con comidas y números INVENTADOS.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let bien = 0, mal = 0;
const ok = (c, q, x) => { c ? bien++ : mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c || x === undefined ? '' : '\n        ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const bloque = APP.slice(APP.indexOf('  // -- porciones ('), APP.indexOf('  // -- fin porciones --'));
const A = new Function(fn('superPlano') + fn('huellaTexto') + fn('kcalDe') + fn('comidaConCuenta') + fn('planDesfasado') + bloque +
  'return { porcionesDe, moverPorciones, planConOtrasPorciones, comoSigueElPlan, comidaConCuenta, kcalDe };')();
const mover = (t, d) => A.moverPorciones([].concat(t), d, 60);
const uno = (t, d) => mover(t, d).comidas[0].texto;

console.log('Los textos');
ok(uno('150 g de bistec con 200 g de arroz cocido, brócoli y 9 g de aceite (2 cucharaditas).', -65) ===
  '150 g de bistec con 150 g de arroz cocido, brócoli y 9 g de aceite (2 cucharaditas).', 'baja el arroz y nada más');
ok(uno('Huevo con 60 g de pan integral (2 rebanadas) y café', -52) === 'Huevo con 40 g de pan integral y café',
  'quita el «(2 rebanadas)», que ya no es verdad', uno('Huevo con 60 g de pan integral (2 rebanadas) y café', -52));
ok(uno('Caldo de pollo y 3 tortillas de maíz.', -62) === 'Caldo de pollo y 2 tortillas de maíz.', 'tortillas de una en una');
ok(uno('Sopa y 2 tortillas de maíz.', -62) === 'Sopa y 1 tortilla de maíz.', 'dos menos una es «1 tortilla»');
ok(uno('Sopa y una tortilla.', 62) === 'Sopa y 2 tortillas.', 'y una más una, «2 tortillas»');
ok(uno('Sopa y 2 tortillas calientes', -62) === 'Sopa y 2 tortillas calientes', 'con adjetivo detrás no rompe la concordancia');
ok(uno('Enchiladas (3 tortillas de maíz) con 90 g de pollo', -62) === 'Enchiladas (2 tortillas de maíz) con 90 g de pollo', 'dentro de un paréntesis');
for (const t of ['200 g de arroz con leche', '80 g de papas fritas', '60 g de pan dulce', '1 tortilla de huevo', 'arroz al gusto',
  '120 g de pechuga y 2 huevos', '250 ml de leche', '1/2 tortilla', '1,200 g de arroz', '2-3 tortillas'])
  ok(uno(t, -80) === t && uno(t, 80) === t, 'no toca «' + t + '»', [uno(t, -80), uno(t, 80)]);
ok(A.porcionesDe('60 g de arroz crudo')[0].cal > 3 && A.porcionesDe('60 g de arroz cocido')[0].cal < 1.5, 'en crudo trae más por gramo');
ok(uno('200 g de arroz y 70 g de aguacate', -40).includes('70 g de aguacate'), 'el aguacate no se toca si basta con el arroz');
ok(!uno('80 g de arroz y 100 g de aguacate', -130).includes('100 g de aguacate'), 'y sí cuando no basta');

console.log('Los límites');
{
  const r = mover('100 g de arroz', -500);
  ok(r.comidas[0].texto === '50 g de arroz' && r.hecho === -65, 'nunca menos de la mitad, y dice lo que de verdad quitó', r);
  ok(mover('100 g de arroz', 900).comidas[0].texto === '160 g de arroz', 'ni más del 60% encima');
}

console.log('El plan entero');
const DIAS = ['Lunes', 'Martes', 'Miércoles'];
const plan = (cal, conCuenta, kc = [500, 700, 600]) => ({ cal_objetivo: cal, updated_at: '2030-01-02T10:00:00Z', comidas: DIAS.flatMap((d) => [
  ['Desayuno', '2 huevos con 60 g de avena y 100 g de plátano'], ['Comida', '150 g de pollo con 200 g de arroz'], ['Cena', '120 g de atún con 4 tostadas']]
  .map(([momento, texto], i) => A.comidaConCuenta({ dia: d, momento, texto, kcal: conCuenta ? kc[i] : null }))) });
for (const cuenta of [true, false]) for (const meta of [1600, 1700, 1950, 2000]) {
  const p = plan(1800, cuenta), antes = JSON.stringify(p), n = A.planConOtrasPorciones(p, meta);
  ok(JSON.stringify(p) === antes, `${meta}: no toca el plan que recibe`);
  ok(!n.cortos.length && n.comidas.length === 9 && n.cambios.length > 0, `${meta}: todos los días llegan`, n.cortos);
  ok(n.comidas.every((c, i) => /2 huevos|150 g de pollo|120 g de atún/.test(c.texto) && c.dia === p.comidas[i].dia && c.momento === p.comidas[i].momento), `${meta}: proteína, día y momento iguales`);
  if (cuenta) {
    const s = n.comidas.slice(0, 3).reduce((t, c) => t + A.kcalDe(c), 0);
    ok(Math.abs(s - meta) / meta <= 0.05, `${meta}: la cuenta nueva vale y cuadra`, s);
  } else ok(n.comidas.every((c) => c.kcal === undefined), `${meta}: sin cuenta no se inventa una`);
  const otra = A.planConOtrasPorciones({ ...p, comidas: n.comidas, cal_objetivo: meta }, meta);
  ok(!otra.cambios.length || cuenta, `${meta}: aplicarlo dos veces no lo mueve dos veces`);
}
ok(A.planConOtrasPorciones(plan(1800, true), 1000).cortos.length === 3, 'si no llega, lo dice día por día');
ok(A.planConOtrasPorciones(plan(null, false), 1500).cortos.every((c) => c.quedan === null), 'sin saber cuánto trae, no lo toca');

console.log('¿Sigue sirviendo?');
const LUNES = new Date('2030-01-07T00:00:00Z'), VIEJO = new Date('2030-01-01T00:00:00Z');
const como = (p, m, d = LUNES) => A.comoSigueElPlan(p, m, d);
ok(como(plan(1800, true), 1800).sirve === true, 'mismas calorías: sirve');
ok(como(plan(1800, true), 1880).sirve === true, 'menos del 5%: sirve');
ok(como(plan(1800, true), 1600).porque === 'metas', 'cambiaron las metas: no');
{ let p = plan(2000, false); ok(como(p, 1910).sirve && !como(p, 1820).sirve, 'dos bajadas chicas se suman'); }
{ const p = plan(1800, true, [400, 500, 400]);
  ok(como(p, 1800).porque === 'compensado', 'armado compensando la semana pasada: ya no');
  ok(como(p, 1800, VIEJO).sirve, 'pero esa misma semana está bien así');
  ok(como({ ...p, updated_at: undefined }, 1800).sirve, 'y sin fecha no se acusa a nadie'); }
ok(como(plan(null, false), 1800) === null, 'sin nada con qué comparar, callado');
ok(como(null, 1800) === null, 'sin plan, callado');

console.log('Y el guardado');
ok(/updated_at=eq\./.test(fn('aplicarAjuste')) && /f\.length/.test(fn('aplicarAjuste')), 'no pisa un plan que cambió mientras tanto');
ok(/sbPlanDe\(yo\)/.test(fn('abrirAjustar')), 'propone sobre el del servidor, no sobre la copia');
ok(!/iaLlamar/.test(bloque + fn('abrirAjustar') + fn('aplicarAjuste')), 'y no gasta IA');
console.log(`\n${bien} pasan, ${mal} fallan`);
process.exit(mal ? 1 : 0);
