// El lector de códigos de barras de la app, ejecutado de verdad contra
// códigos dibujados: borrosos, con ruido, torcidos, boca abajo y a la sombra.
// Lo peor no es no leer: es leer OTRO producto. Eso se cuenta aparte.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let bien = 0, mal = 0;
const ok = (c, n, p = '') => { if (c) { bien++; console.log('  ok  ' + n); } else { mal++; console.log('  FALLA  ' + n + (p ? '\n         ' + p : '')); } };
const trozo = APP.slice(APP.indexOf('// -- lector ('), APP.indexOf('// -- fin lector --'));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const { codigoValido, codigoDeImagen, productoDelCatalogo } = new Function('normalizarBusqueda',
  trozo + '; return { codigoValido: codigoValido, codigoDeImagen: codigoDeImagen, productoDelCatalogo: productoDelCatalogo };')(norm);

// Azar con semilla: si falla, falla siempre igual.
let sem = 7; const azar = () => { sem = (sem * 1664525 + 1013904223) >>> 0; return sem / 4294967296; };
const conDigito = (c) => { for (let d = 0; d < 10; d++) if (codigoValido(c + d)) return c + d; };

// La tabla del estándar en bits, escrita aparte de la que usa la app.
const IZQ = '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ');
const neg = (b) => [...b].map((x) => (x === '1' ? '0' : '1')).join(''), rev = (b) => [...b].reverse().join('');
const PAR = 'LLLLLL LLGLGG LLGGLG LLGGGL LGLLGG LGGLLG LGGGLL LGLGLG LGLGGL LGGLGL'.split(' ');
function barras(c) {
  if (c.length === 8) return '101' + [...c.slice(0, 4)].map((d) => IZQ[d]).join('') + '01010' + [...c.slice(4)].map((d) => neg(IZQ[d])).join('') + '101';
  return '101' + [...c.slice(1, 7)].map((d, i) => (PAR[c[0]][i] === 'L' ? IZQ[d] : rev(neg(IZQ[d])))).join('') + '01010' + [...c.slice(7)].map((d) => neg(IZQ[d])).join('') + '101';
}
function foto(c, { an = 640, al = 360, mod = 4, giro = 0, borroso = 0, ruido = 0, sombra = 0, contraste = 1 } = {}) {
  const b = barras(c), g = new Float64Array(an * al), S = 3, cs = Math.cos(giro), sn = Math.sin(giro);
  for (let y = 0; y < al; y++) for (let x = 0; x < an; x++) {
    let v = 0;
    for (let s = 0; s < S; s++) {
      const dx = x + (s + 0.5) / S - an / 2, dy = y - al / 2;
      const u = dx * cs + dy * sn, w = -dx * sn + dy * cs, k = Math.floor(u / mod + b.length / 2);
      v += Math.abs(w) < al * 0.33 && b[k] === '1' ? 128 - 98 * contraste : 128 + 98 * contraste;
    }
    g[y * an + x] = v / S * (1 - sombra * (x / an));
  }
  const px = new Uint8ClampedArray(an * al * 4), r = Math.round(borroso);
  for (let y = 0; y < al; y++) for (let x = 0; x < an; x++) {
    let s = 0, n = 0;
    for (let k = -r; k <= r; k++) if (x + k >= 0 && x + k < an) { s += g[y * an + x + k]; n++; }
    const v = s / n + (azar() - 0.5) * ruido, o = (y * an + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
  }
  return codigoDeImagen(px, an, al);
}

console.log('\nEl número');
ok(codigoValido('7501055300075') === '7501055300075', 'uno bueno pasa');
ok(codigoValido('7501055300076') === '' && codigoValido('7501055300057') === '', 'con una cifra mal o dos cambiadas, no');
ok(codigoValido('036000291452') === '0036000291452', 'el de Estados Unidos se pasa a trece');
ok(codigoValido('9638 5074') === '96385074' && codigoValido('') === '' && codigoValido('00000000') === '', 'corto, vacío y ceros');

console.log('\nLa cámara');
const lote = Array.from({ length: 30 }, (_, i) => conDigito(String(i % 10) + String(Math.floor(azar() * 1e11)).padStart(11, '0')));
let otros = 0;
const prueba = (n, op, minimo) => {
  const r = lote.map((c) => [c, foto(c, op)]);
  otros += r.filter(([c, l]) => l && l !== c).length;
  const v = r.filter(([c, l]) => l === c).length;
  ok(v >= minimo, `${n}: ${v} de ${lote.length}`);
};
prueba('limpio', {}, 30);
prueba('de lejos', { mod: 2.3 }, 30);
prueba('borroso', { mod: 4, borroso: 2 }, 29);
prueba('con ruido', { ruido: 60 }, 29);
prueba('torcido', { giro: 0.12 }, 30);
prueba('boca abajo', { giro: Math.PI }, 30);
prueba('de lado', { an: 460, al: 640, giro: Math.PI / 2 }, 30);
prueba('medio a la sombra y con poco contraste', { sombra: 0.6, contraste: 0.6 }, 29);
prueba('todo junto', { mod: 3.6, borroso: 1, ruido: 40, giro: 0.08, sombra: 0.4 }, 27);
ok(foto('96385074', { mod: 5 }) === '96385074', 'y el corto, de ocho cifras');
for (let k = 0; k < 60; k++) foto(lote[k % 30], { mod: 1.2 + azar() * 1.5, borroso: 1 + azar() * 3, ruido: 120 }) || 0;
for (const c of lote) { const l = foto(c, { mod: 2 + azar() * 1.5, borroso: 1 + (azar() * 3 | 0), ruido: 110 }); if (l && l !== c) otros++; }
ok(otros === 0, 'nunca lee el de OTRO producto', otros + ' veces');
let fantasmas = 0;
for (let k = 0; k < 40; k++) {
  const an = 400, al = 240, px = new Uint8ClampedArray(an * al * 4), tira = [];
  for (let x = 0, v = 0; x < an;) { const t = 1 + (azar() * 14 | 0); for (let i = 0; i < t && x < an; i++, x++) tira.push(v); v = v ? 0 : 255; }
  for (let i = 0; i < an * al; i++) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = k % 2 ? tira[i % an] : azar() * 255;
  if (codigoDeImagen(px, an, al)) fantasmas++;
}
ok(fantasmas === 0, 'ni ve códigos donde solo hay rayas', fantasmas + ' veces');

console.log('\nLo que contesta el catálogo');
const base = { product_name: 'Galletas', brands: 'Marca, Otra', serving_quantity: '30',
  nutriments: { proteins_100g: 6.04, carbohydrates_100g: 60, fat_100g: 20, 'energy-kcal_100g': 445 } };
let p = productoDelCatalogo(base);
ok(p.n === 'Galletas Marca' && p.P === 6 && p.C === 60 && p.G === 20 && p.cant === 30 && p.avisos.length === 1, 'uno completo', JSON.stringify(p));
p = productoDelCatalogo({ ...base, nutriments: { proteins_100g: 6, carbohydrates_100g: 60 } });
ok(!p.completo && p.P === null && p.G === null, 'si falta un macro no se rellena con cero', JSON.stringify(p));
ok(['', null].every((v) => !productoDelCatalogo({ ...base, nutriments: { ...base.nutriments, fat_100g: v } }).completo), 'ni si viene vacío');
p = productoDelCatalogo({ ...base, nutriments: { ...base.nutriments, fat_100g: 0 } });
ok(p.completo && p.G === 0 && /445 cal/.test(p.avisos[1] || ''), 'un cero de verdad se respeta, y si las calorías no cuadran se dice', JSON.stringify(p));
p = productoDelCatalogo({ ...base, nutriments: { ...base.nutriments, carbohydrates_100g: 90 } });
ok(!p.completo, 'más de cien gramos en cien gramos no se cree');
p = productoDelCatalogo({ product_name: 'Cerveza', nutriments: { proteins_100g: 0.4, carbohydrates_100g: 3.5, fat_100g: 0, 'energy-kcal_100g': 43, alcohol_100g: 4.5 } });
ok(/alcohol/.test(p.avisos.join(' ')), 'el alcohol se avisa: el formulario no lo cuenta');
ok(productoDelCatalogo(null).completo === false && productoDelCatalogo({ serving_quantity: 'x' }).cant === 100, 'y vacío no rompe');

console.log('\nLa hoja');
{
  // Dentro de una vista, con esa vista apagada mide 0×0: se abre y no se ve.
  // Pasó: se escribió en Perfil y se abre desde la comida.
  const H = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const pila = []; let dentro = null;
  for (const m of H.matchAll(/<(\/?)div\b([^>]*)>/g)) {
    if (m[1]) { pila.pop(); continue; }
    if (/id="escanerSheet"/.test(m[2])) dentro = pila.find((x) => /class="app-view/.test(x)) || '';
    pila.push(m[2]);
  }
  ok(dentro === '', 'no vive dentro de ninguna pantalla', String(dentro));
}

console.log('\n' + bien + ' bien · ' + mal + ' mal');
process.exit(mal ? 1 : 0);
