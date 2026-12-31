// Mi Rutina en tarjetas limpias: nombre, consejo y series; lo demás en «•••».
import { readFileSync } from 'node:fs';
const leer = (r) => readFileSync(new URL('../docs/' + r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = leer('app.js'), HTML = leer('index.html');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c || x === undefined ? '' : ' :: ' + JSON.stringify(x))); };
console.log('\nMirar el menú no cambia la rutina');
const oye = APP.slice(APP.indexOf("var mas = e.target.closest('.ex-mas')"), APP.indexOf("exList.addEventListener('input', function(e){\n    var card"));
ok(/stopImmediatePropagation\(\);\s*yaEligioDia\(\);/.test(oye), 'no llega al oyente que guarda',
  'marcaría el día como cambiado y le ganaría a lo hecho en otro aparato');
ok(APP.indexOf("var mas = e.target.closest('.ex-mas')") < APP.indexOf("exList.addEventListener('click', programarGuardado)"), 'porque está puesto antes');

console.log('\nCada renglón del menú tiene su botón en la tarjeta');
const hoja = HTML.slice(HTML.indexOf('id="exSheet"'), HTML.indexOf('id="diaSheet"'));
const pide = [...hoja.matchAll(/data-hace="(\w+)"/g)].map((m) => m[1]).filter((x) => x !== 'series');
const hay = (APP.match(/\[('grafica'[^\]]*)\]\.map/) || ['', ''])[1];
ok(pide.length === 6 && pide.every((p) => hay.includes("'" + p + "'") && APP.includes("act.dataset.act === '" + p + "'")), 'los seis', { pide, hay });

console.log('\nLas series, siempre a la vista');
const CSS = leer('estilos/pantallas.css');
ok(!/exercise-card\.abierta|abrirTarjeta|ex-flecha|ex-resumen|ex-hecho/.test(APP + CSS), 'no queda nada de la lista que se abría y cerraba');
ok(/querySelectorAll\('\.quitando'\)/.test(APP), 'y el modo de quitar series se apaga al cambiar de día');

console.log(mal ? '\n' + mal + ' MAL' : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
