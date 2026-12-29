// Al cambiar la contraseña desde el correo, «Tu contraseña ya está cambiada»
// salía en rojo, como un fallo. Y con el enlace vencido se leía «Tu sesión
// caducó»: aquí no hay ninguna sesión, y lo que hace falta es otro enlace.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x = '') => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : '  ' + x)); };

const i = APP.indexOf("  btnClave.addEventListener('click', function(){");
const trozo = APP.slice(i, APP.indexOf('\n  });', i) + 6);

async function cambiar(sbCambiarClave, sbEntrar) {
  const v = { rojo: null, normal: null, clave: null, pantalla: null };
  let tocar;
  new Function('btnClave', 'clavePass', 'clavePass2', 'claveToken', 'avisarClave', 'avisarLogin', 'decirLogin',
    'sbCambiarClave', 'sbEntrar', 'guardarSesion', 'goto_', 'cargarDatos', 'logCorreo', 'traducirError', 'ocupado',
    trozo.replace(/\bgoto\(/g, 'goto_('))(
    { addEventListener: (_, f) => { tocar = f; } }, { value: 'nueva123' }, { value: 'nueva123' }, 'pase',
    (t) => { v.clave = t; }, (t) => { v.rojo = t; }, (t) => { v.normal = t; },
    sbCambiarClave, sbEntrar, () => {}, (p) => { v.pantalla = p; }, () => {}, { value: '' }, (m) => 'T:' + m, () => {});
  tocar();
  await new Promise((r) => setTimeout(r, 10));
  return v;
}
const fallo = (m, status) => () => Promise.reject(Object.assign(new Error(m), { status }));

let v = await cambiar(() => Promise.resolve({ email: 'a@x.com' }), fallo('Failed to fetch'));
ok(/ya está cambiada/.test(v.normal) && !v.rojo, 'cambiada y sin poder entrar: se dice sin pintarlo de error', JSON.stringify(v));
v = await cambiar(() => Promise.resolve({}), fallo('x'));
ok(/ya está cambiada/.test(v.normal) && !v.rojo, 'y sin correo en la respuesta, igual', JSON.stringify(v));
v = await cambiar(fallo('invalid JWT: token is expired', 403), fallo('x'));
ok(/enlace ya no vale/.test(v.clave), 'con el enlace vencido se manda a pedir otro', JSON.stringify(v));
v = await cambiar(fallo('Failed to fetch', undefined), fallo('x'));
ok(v.clave === 'T:Failed to fetch', 'y sin señal no se le echa la culpa al enlace', JSON.stringify(v));
process.exit(mal ? 1 : 0);
