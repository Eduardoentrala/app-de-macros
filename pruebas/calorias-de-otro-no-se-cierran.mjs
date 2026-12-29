// Guardar las calorías de una persona tarda; mientras, se puede abrir la de
// otra. La respuesta de la primera cerraba la pantalla de la segunda.
import fs from 'node:fs';
const js = fs.readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
function ok(que, bien){ if(!bien) mal++; console.log((bien ? '  ok  ' : '  MAL ') + que); }
const i = js.indexOf("  document.getElementById('acGuardar').addEventListener('click'");
const trozo = js.slice(i, js.indexOf('\n  });\n', i) + 6);

async function correr(cambiaDePersona, falla){
  const v = { salio: 0, avisos: [], boton: { disabled: false, textContent: 'Guardar' } };
  const campos = { acP: '100', acC: '200', acG: '60', acCal: '1800', acMotivo: '' };
  let tocar, soltar;
  const document = { getElementById: (id) => id === 'acGuardar'
    ? { addEventListener: (_, f) => { tocar = f; } } : { value: campos[id] } };
  const espera = new Promise((si, no) => { soltar = () => falla ? no(new Error('x')) : si({ cal: 1800 }); });
  const poner = new Function('document', 'sbRpc', 'salirDe', 'toast', 'sbMetricas', 'mil', 'traducirError', 'pintarMetricas',
    "var MODO_GRAMOS = false, METRICAS, fichaDe = null, CAL_DE = { id: 'a', nombre: 'Ana' };\n" + trozo +
    '\nreturn function(x){ CAL_DE = x; };')(
    document, () => espera, () => { v.salio++; }, (_, t) => v.avisos.push(t), () => Promise.resolve({}), String, String, () => {});
  tocar.call(v.boton);
  if(cambiaDePersona){ poner({ id: 'b', nombre: 'Beto' }); v.boton.disabled = true; }
  soltar();
  await new Promise((r) => setTimeout(r, 5));
  return v;
}
let v = await correr(false, false);
ok('normal: sale y avisa', v.salio === 1 && v.avisos[0] === 'Ahora come 1800 calorías');
v = await correr(true, false);
ok('con otra persona abierta: no la cierra', v.salio === 0);
ok('y dice de quién era', /^Ana /.test(v.avisos[0]));
v = await correr(false, true);
ok('si falla, se puede volver a intentar', v.boton.disabled === false && v.boton.textContent === 'Guardar');
v = await correr(true, true);
ok('si falla con otra abierta, no le toca el botón', v.boton.disabled === true && /Ana/.test(v.avisos[0]));
console.log(mal ? `\n${mal} MAL` : '\nTODO BIEN');
process.exit(mal ? 1 : 0);
