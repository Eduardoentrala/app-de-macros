// Cerrar la hoja del cierre mientras revisa y volver a abrirla dejaba el botón
// vivo: dos consultas gastadas y las calorías ajustadas dos veces.
import fs from 'node:fs';
const js = fs.readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
function ok(que, bien){ if(!bien) mal++; console.log((bien ? '  ok  ' : '  MAL ') + que); }
const i = js.indexOf('  function abrirChequeo(){');
const abrir = js.slice(i, js.indexOf('\n  }\n', i) + 5);
function correr(revisando){
  const nodos = {};
  const nodo = (id) => nodos[id] = nodos[id] || { hidden: false, textContent: 'Revisando…', disabled: true, dataset: { modo: 'x' } };
  const clases = new Set();
  const hoja = { classList: { add: (c) => clases.add(c) }, querySelectorAll: () => [] };
  new Function('document', 'chequeoSheet', 'chqRevisando', abrir + '; abrirChequeo();')({ getElementById: nodo }, hoja, revisando);
  return { abierta: clases.has('open'), boton: nodo('chqEnviar') };
}
let v = correr(true);
ok('a media revisión: la hoja se abre', v.abierta);
ok('a media revisión: el botón sigue apagado', v.boton.disabled === true);
v = correr(false);
ok('sin revisión en marcha: el botón queda listo', v.abierta && v.boton.disabled === false && !v.boton.dataset.modo);
const e = js.indexOf("document.getElementById('chqEnviar').addEventListener('click'");
const enviar = js.slice(e, js.indexOf('\n  });\n', e));
ok('se marca al empezar', enviar.indexOf('chqRevisando = true') < enviar.indexOf('iaLlamar('));
ok('se suelta al acabar bien y al fallar', enviar.split('chqRevisando = false').length === 3);
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
