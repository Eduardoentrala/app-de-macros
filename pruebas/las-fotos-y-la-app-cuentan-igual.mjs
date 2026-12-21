// Los dos números de «cuánto se guardan las fotos» tienen que ser el mismo.
//
// EL FALLO. 0011 creó `limpiar_fotos_viejas(p_meses int default 6)` y escribió
// que la app «ya deja de MOSTRAR lo que pasa de seis meses». Era verdad
// entonces. Después la app pasó a enseñar veinticuatro —`MESES_FOTOS` en
// `claveLimiteFotos()`— y nadie tocó el SQL.
//
// Quedaron dos números para la misma regla, en dos ficheros que no se miran,
// y ninguna prueba que los comparara. La función está dormida, así que no
// llegó a hacer daño; el día que alguien la ejecute borraría fotos que la app
// sigue enseñando, y esas no vuelven: el archivado de 0007 guarda la FICHA,
// no el archivo del bucket, y esta función abre a propósito la compuerta del
// borrado definitivo.
//
// POR QUÉ ESTA PRUEBA Y NO UN COMENTARIO. Un comentario en los dos sitios ya
// existía —0011 decía lo que hacía la app— y se quedó obsoleto sin que nadie
// se enterara. Lo que no se puede quedar obsoleto en silencio es esto.
//
// NO COMPRUEBA QUE EL NÚMERO SEA 24. Comprueba que sean EL MISMO. Bajar los
// dos a seis el día que haya volumen es una decisión legítima; bajar uno
// solo, no.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');
const DIR = join(RAIZ, 'supabase', 'migrations');

let pasan = 0, fallan = 0;
// El orden es `(condición, nombre, pista)`, como en el resto de las pruebas
// del proyecto. Escribirlo al revés no da error: un nombre es una cadena, y
// una cadena no vacía siempre es verdadera, así que las ocho comprobaciones
// pasaban sin mirar nada. Pasó aquí mismo antes de este comentario.
const ok = (cond, n, extra = '') => {
  if (cond) { pasan++; console.log('  ok  ' + n); }
  else { fallan++; console.log('  MAL ' + n + (extra ? '\n      ' + extra : '')); }
};

console.log('— Los dos números de las fotos —');

// ---- El de la app ----
const mApp = APP.match(/var MESES_FOTOS\s*=\s*(\d+)/);
ok(!!mApp, 'la app declara MESES_FOTOS',
   'si se renombró, esta prueba deja de vigilar nada: actualízala');
const mesesApp = mApp ? Number(mApp[1]) : null;

// Y que ese número sea el que de verdad se usa para recortar la consulta.
// Sin esto, alguien podría dejar la constante y pedir otra cosa.
ok(/d\.setMonth\(d\.getMonth\(\)\s*-\s*MESES_FOTOS\)/.test(APP),
   'y lo usa para calcular desde dónde pide');
ok(/week_key=gte\.'\s*\+\s*claveLimiteFotos\(\)/.test(APP),
   'y ese límite es el que viaja en la consulta de fotos');

// ---- El del SQL ----
//
// Se busca en TODAS las migraciones y se queda con la última que redefine la
// función, que es la que manda: `create or replace` sobrescribe. Buscar solo
// en 0011 daría por bueno cualquier cambio posterior.
const ficheros = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
let ultima = null, dondeSQL = null;
for (const f of ficheros) {
  const txt = readFileSync(join(DIR, f), 'utf8');
  const re = /create\s+or\s+replace\s+function\s+public\.limpiar_fotos_viejas\s*\(\s*p_meses\s+int\s+default\s+(\d+)\s*\)/gi;
  let m, ultimaDelFichero = null;
  while ((m = re.exec(txt)) !== null) ultimaDelFichero = m[1];
  if (ultimaDelFichero !== null) { ultima = Number(ultimaDelFichero); dondeSQL = f; }
}

ok(ultima !== null, 'alguna migración define limpiar_fotos_viejas con su plazo',
   'no encontré ningún `create or replace function public.limpiar_fotos_viejas(p_meses int default N)`');

// ---- Y son el mismo ----
ok(mesesApp !== null && ultima !== null && mesesApp === ultima,
   'y es el mismo plazo que enseña la app',
   'la app enseña ' + mesesApp + ' meses y ' + dondeSQL + ' borra a los ' + ultima +
   '.\n      Los dos números son la misma regla: o se cambian juntos, o la limpieza' +
   '\n      se lleva fotos que la pantalla sigue mostrando, y esas no se recuperan.');

// ---- Y la limpieza sigue siendo solo del super admin ----
//
// Va aquí porque es la misma función y el mismo riesgo: si alguien la
// redefine para cambiar el plazo y se deja la guardia, cualquier persona
// autenticada podría vaciarle las fotos a otra.
if (dondeSQL) {
  const txt = readFileSync(join(DIR, dondeSQL), 'utf8');
  ok(/es_super_admin\(\)/.test(txt),
     'y solo el super admin puede llamarla');
  ok(/revoke\s+execute\s+on\s+function\s+public\.limpiar_fotos_viejas/i.test(txt),
     'y el permiso suelto está retirado');
  // La compuerta del borrado definitivo se abre y SE VUELVE A CERRAR. Si se
  // quedara abierta, el siguiente DELETE de esa misma transacción -en
  // cualquier tabla archivable- borraría de verdad en vez de archivar.
  const abre = (txt.match(/borrado_definitivo',\s*'on'/g) || []).length;
  const cierra = (txt.match(/borrado_definitivo',\s*'off'/g) || []).length;
  ok(abre > 0 && abre === cierra,
     'y la compuerta del borrado definitivo se cierra tantas veces como se abre',
     'abre ' + abre + ', cierra ' + cierra);
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
