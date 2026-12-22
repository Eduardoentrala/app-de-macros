// El archivo de «descargar mis datos» se llevaba las fichas de las fotos y no
// las fotos.
//
// POR QUÉ IMPORTA. El respaldo devolvía todo MENOS lo único que no se puede
// volver a escribir. Un apunte de comida se reapunta; una foto de hace ocho
// meses no se vuelve a tomar. Y el «aparte» donde se guardaban es el mismo
// proyecto del que te estás respaldando: un respaldo que depende de que siga
// existiendo aquello de lo que te respaldas no es un respaldo.
//
// EL TOPE. Las imágenes van en base64, que ocupa un tercio más, y el archivo
// se construye entero en memoria antes de bajarlo. Cuatro fotos por semana
// durante dos años son más de cuatrocientas, y eso en un teléfono revienta a
// mitad: te quedas sin respaldo Y sin aviso, que es peor que no llevarlas.
//
// Así que entra lo que quepa, EMPEZANDO POR LAS MÁS NUEVAS, y lo que se queda
// fuera se dice dentro del propio archivo con su semana y su pose.
//
// SE EJECUTA EL CÓDIGO DE VERDAD. `bajarImagenes` se saca de app.js y se corre
// con un `sbFirmar` y un `fetch` de mentira. Comprobar el texto del fichero no
// prueba que el reparto funcione: lo que se quiere saber es a cuáles les toca
// quedarse fuera cuando no caben.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (cond, n, extra = '') => {
  if (cond) { pasan++; console.log('  ok  ' + n); }
  else { fallan++; console.log('  MAL ' + n + (extra ? '\n      ' + extra : '')); }
};

function sacar(cabecera) {
  const i = APP.indexOf(cabecera);
  if (i < 0) throw new Error('no encuentro: ' + cabecera);
  let n = 0, j = APP.indexOf('{', i);
  for (; j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('llaves sin cerrar en ' + cabecera);
}

// El tope se lee del fichero y no se copia: si alguien lo sube o lo baja, las
// cuentas de esta prueba se mueven con él en vez de quedarse mintiendo.
const mTope = APP.match(/var TOPE_FOTOS_EXPORT\s*=\s*([0-9*\s]+);/);
if (!mTope) throw new Error('no encuentro TOPE_FOTOS_EXPORT');
const TOPE = Function('return ' + mTope[1])();

// ---------------------------------------------------------------------
//  El banco de pruebas
// ---------------------------------------------------------------------
function montar({ fichas, firmaFalla = false, fallan: queFallan = [] }) {
  const pedidos = [];
  const ctx = {
    TOPE_FOTOS_EXPORT: TOPE,
    apuntarFallo() {},
    sbFirmar(rutas) {
      if (firmaFalla) return Promise.reject(new Error('sin red'));
      const m = {};
      rutas.forEach(r => { m[r] = 'https://ejemplo/' + r; });
      return Promise.resolve(m);
    },
    fetch(url) {
      pedidos.push(url);
      const ruta = url.replace('https://ejemplo/', '');
      // CON SU `blob()` AUNQUE FALLE. Sin él, quitar del código el
      // `if(!r.ok) throw` no cambiaba nada en esta prueba: reventaba igual
      // al llamar a un `blob` que no existía, y el escape se tapaba solo.
      // Un servidor de verdad contesta 500 con cuerpo, y ese cuerpo se
      // guardaría como si fuera la foto.
      if (queFallan.includes(ruta))
        return Promise.resolve({ ok: false, status: 500, blob: () => Promise.resolve({ ruta: 'ERROR-500' }) });
      return Promise.resolve({ ok: true, blob: () => Promise.resolve({ ruta }) });
    },
    FileReader: class {
      readAsDataURL(blob) { this.result = 'data:image/jpeg;base64,XX' + blob.ruta; this.onload(); }
    },
    Promise
  };
  const fn = new Function(...Object.keys(ctx),
    sacar('function aBase64(blob){') + '\n' +
    sacar('function bajarImagenes(d, avisar){') + '\n' +
    'return bajarImagenes;')(...Object.values(ctx));
  const d = { tablas: { progress_photos: fichas } };
  return { fn, d, pedidos };
}

const foto = (semana, pose, bytes, ruta) =>
  ({ week_key: semana, pose, bytes, storage_path: ruta || (semana + '/' + pose), width: 810, height: 1080 });

// ---------------------------------------------------------------------
console.log('— Cuando caben todas —');
{
  const { fn, d } = montar({ fichas: [foto('2026-W32', 'frente', 150000), foto('2026-W33', 'frente', 150000)] });
  await fn(d);
  ok(d.fotos.incluidas === 2, 'van las dos', 'incluidas ' + d.fotos.incluidas);
  ok(d.fotos.fuera.length === 0, 'y no se queda ninguna fuera');
  ok(/No falta ninguna/.test(d.fotos.nota), 'y el archivo lo dice', d.fotos.nota);
  ok(String(d.fotos.imagenes[0].datos).startsWith('data:image/'),
     'y la imagen va como data URL, no como enlace',
     'un enlace firmado caduca en una hora: dentro de un respaldo no sirve de nada');
}

console.log('\n— Las más nuevas primero —');
{
  // Importa el orden, no solo el número: si el tope corta, lo que se tira
  // tiene que ser lo más viejo. Se dan desordenadas a propósito.
  const { fn, d } = montar({
    fichas: [foto('2026-W32', 'frente', 10), foto('2026-W44', 'frente', 10), foto('2026-W36', 'frente', 10)]
  });
  await fn(d);
  ok(d.fotos.imagenes.map(x => x.semana).join(',') === '2026-W44,2026-W36,2026-W32',
     'se bajan de la más nueva a la más vieja',
     d.fotos.imagenes.map(x => x.semana).join(','));
}

console.log('\n— Cuando no caben —');
{
  // Tres de medio tope cada una: entran dos y sobra una, la más vieja.
  const media = Math.ceil(TOPE / 2);
  const { fn, d, pedidos } = montar({
    fichas: [foto('2026-W40', 'frente', media), foto('2026-W41', 'frente', media), foto('2026-W42', 'frente', media)]
  });
  await fn(d);
  ok(d.fotos.incluidas === 2, 'entran las que caben', 'incluidas ' + d.fotos.incluidas);
  ok(d.fotos.fuera.length === 1 && d.fotos.fuera[0].semana === '2026-W40',
     'y la que sobra es la más vieja', JSON.stringify(d.fotos.fuera));
  ok(/no cabía en el tope/.test(d.fotos.fuera[0].por_que),
     'con el motivo escrito en el archivo', d.fotos.fuera[0].por_que);
  // Sin el `|| /1/` que tenía antes: un «1» casa con casi cualquier texto,
  // así que esa comprobación aprobaba cualquier nota.
  ok(/2 de 3 imágenes/.test(d.fotos.nota) && /fotos\.fuera/.test(d.fotos.nota),
     'y la nota dice cuántas van y dónde mirar las que no', d.fotos.nota);
  // Y NO SE PIDE LA QUE NO CABE. Se elige antes de firmar: una URL firmada es
  // un enlace a algo privado, y pedir los de las que no se van a usar es
  // trabajo de más y superficie de más.
  ok(pedidos.length === 2, 'y a la que no cabe ni se le pide el enlace',
     'se pidieron ' + pedidos.length);
}

console.log('\n— Cuando una falla —');
{
  const { fn, d } = montar({
    fichas: [foto('2026-W44', 'frente', 10), foto('2026-W43', 'frente', 10), foto('2026-W42', 'frente', 10)],
    fallan: ['2026-W43/frente']
  });
  await fn(d);
  ok(d.fotos.incluidas === 2, 'las otras dos siguen bajando', 'incluidas ' + d.fotos.incluidas);
  ok(d.fotos.fuera.length === 1 && /no se pudo bajar/.test(d.fotos.fuera[0].por_que),
     'y la que falló se dice cuál fue y por qué',
     'un hueco silencioso en un respaldo de fotos no se nota hasta que la buscas');
}

console.log('\n— Cuando no hay red para firmar —');
{
  const { fn, d } = montar({ fichas: [foto('2026-W44', 'frente', 10)], firmaFalla: true });
  await fn(d);
  ok(d.fotos.incluidas === 0, 'no se inventa ninguna');
  ok(d.fotos.fuera.length === 1, 'se listan todas como ausentes');
  ok(!!d.fotos.nota, 'y el archivo sigue teniendo su nota',
     'el resto del respaldo ya estaba hecho: no se pierde por las fotos');
}

console.log('\n— Sin fotos —');
{
  const { fn, d } = montar({ fichas: [] });
  await fn(d);
  ok(d.fotos.incluidas === 0 && /No hay fotos/.test(d.fotos.nota),
     'lo dice y no revienta', d.fotos.nota);
}

// ---------------------------------------------------------------------
console.log('\n— Y el archivo ya no promete lo que no cumple —');
{
  // Decía que las imágenes se guardan aparte. Ya no es verdad.
  ok(!/im\u00e1genes de progreso no van dentro/.test(APP),
     'no queda el texto de que las imágenes van aparte');
  // Y decía que lo archivado se elimina solo a los seis meses. Eso no existe:
  // no hay purga de `archivado_en` en ninguna migración. El aviso legal tenía
  // la misma frase y se corrigió en octubre de 2026; esta copia se quedó.
  const exp = sacar('function exportarMisDatos(avisar){');
  ok(!/elimina de verdad a los seis/.test(exp),
     'ni el de que lo borrado se elimina a los seis meses',
     'no hay ninguna migración que purgue archivado_en: era una promesa sin mecanismo');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
