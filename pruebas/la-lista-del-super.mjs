// La lista del súper, ejecutada de verdad. Lo que más importa es lo que hace
// que falte comida: tirar algo del plan sin decirlo, o comprar de menos.
// Los textos y las cantidades son inventados.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let bien = 0, mal = 0;
const ok = (c, n, p = '') => { if (c) { bien++; console.log('  ok  ' + n); } else { mal++; console.log('  FALLA  ' + n + (p ? '\n         ' + p : '')); } };
const trozo = APP.slice(APP.indexOf('// -- super ('), APP.indexOf('// -- fin super --'));
const { superDeTexto, listaDelSuper, SUPER } = new Function(trozo + '; return { superDeTexto: superDeTexto, listaDelSuper: listaDelSuper, SUPER: SUPER };')();
const D = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const lee = (t) => superDeTexto(t).map((x) => x.n + (x.cant === null ? '' : ' ' + x.cant + x.uni)).join(' | ');
const es = (t, r, n) => ok(lee(t) === r, n || t.slice(0, 60), 'sale: ' + lee(t));

console.log('\nLeer una comida');
es('Revoltillo de 66 g de clara de huevo (2 claras) y 1 huevo entero con 150 g de frijoles de olla y café con 200 ml de leche descremada.',
   'Clara de huevo 66g | Huevo 1 | Frijol 150g | Café | Leche descremada 200ml', 'gramos, piezas y mililitros');
es('Pollo en caldo de lentejas (300 g ya cocidas) con chayote', 'Pechuga de pollo | Lentejas 300g | Chayote', 'los gramos entre paréntesis cuentan si es donde se dicen');
es('70 g de pollo deshebrado en caldo de lentejas (300 g ya cocidas)', 'Pechuga de pollo 70g | Lentejas 300g', 'aunque antes haya otra cosa con gramos');
es('10 g de aceite (2 cucharaditas)', 'Aceite 10g', 'y no se cuentan dos veces si repiten');
es('Filete de tilapia de 200 g a la sartén', 'Tilapia 200g', 'la cantidad detrás del nombre');
es('Huevos con nopales: 2 huevos enteros', 'Nopales | Huevo 2', 'el título no es otro huevo');
es('Caldo de pollo con 90 g de pechuga', 'Pechuga de pollo 90g', 'ni otro pollo');
es('Una taza y media de arroz blanco, media taza de frijoles y dos tortillas', 'Arroz 240g | Frijol 85g | Tortillas de maíz 2', 'medidas de casa, y la media');
es('Atún con un chorrito de aceite y un toque de cebolla', 'Atún | Aceite | Cebolla', '«un chorrito» no es una pieza');
es('12 g de chocolate amargo 70% y carne de res molida 95/5', 'Chocolate amargo 12g | Carne molida de res', 'ni un 70% ni un 95/5 son cantidades');
es('Pescado con pico de gallo', 'Pescado | Jitomate | Cebolla | Cilantro', 'el pico de gallo se compra por partes');
es('80 g de Tempeh ahumado con arroz', 'Tempeh ahumado 80g | Arroz', 'lo que no conoce entra con sus palabras');
es('150 G DE PLATANO', 'Plátano 150g', 'sin acentos y en mayúsculas');
ok(superDeTexto('').length === 0 && superDeTexto(null).length === 0, 'vacío no rompe');

console.log('\nLa lista');
const f = (l, n) => l.filas.find((r) => r.n === n) || {};
const sem = [
  { dia: 'Lunes', texto: '150 g de arroz cocido y 120 g de nopales' },
  { dia: 'Jueves', texto: '150 g de arroz cocido con nopales' },
  { dia: 'Domingo', texto: '150 g de pollo con nopales y 90 g de aguacate' }];
let l = listaDelSuper(sem, 0, D);
ok(f(l, 'Arroz').cuanto === '100 g' && /300 g ya cocinado/.test(f(l, 'Arroz').nota), 'suma, y el arroz se compra en seco', JSON.stringify(f(l, 'Arroz')));
ok(f(l, 'Pechuga de pollo').cuanto === '200 g', 'la carne, en crudo', f(l, 'Pechuga de pollo').cuanto);
ok(f(l, 'Aguacate').cuanto === '130 g', 'el aguacate, con hueso', f(l, 'Aguacate').cuanto);
ok(f(l, 'Nopales').cuanto === '120 g' && /otras 2 veces sin decir/.test(f(l, 'Nopales').nota), 'si unos días no dice cuánto, se avisa', f(l, 'Nopales').nota);
ok(l.dias === 3 && l.de === 7, 'y sabe cuántos días tiene escritos');
l = listaDelSuper(sem, 3, D);
ok(f(l, 'Arroz').cuanto === '50 g' && l.dias === 2 && l.de === 4, 'desde el jueves no compra lo del lunes', f(l, 'Arroz').cuanto);
l = listaDelSuper([{ texto: '2 huevos y 200 g de yogur griego natural' }], 0, D);
ok(f(l, 'Huevo').cuanto === '14 piezas' && f(l, 'Yogur griego').cuanto === '1.4 kg', 'el plan de un día se come los siete', JSON.stringify(l.filas));
ok(f(listaDelSuper([{ texto: '2 huevos' }], 5, D), 'Huevo').cuanto === '4 piezas', 'o los que queden');
l = listaDelSuper([{ dia: 'Lunes', texto: 'Lo que sobró de ayer' }], 0, D);
ok(l.filas.length === 0 && l.sinLeer[0] === 'Lo que sobró de ayer', 'lo que no entiende lo enseña, no lo calla');
ok(f(listaDelSuper([{ texto: '101 g de avena' }], 6, D), 'Avena').cuanto === '110 g', 'redondea hacia arriba');
ok(f(listaDelSuper([{ texto: '1 lata de atún' }, { texto: '2 latas de atún y 50 g de atún' }], 6, D), 'Atún').cuanto === '50 g + 3 latas', 'y lo que no se puede sumar va por separado');
const orden = l = listaDelSuper([{ texto: 'arroz, leche, manzana, pollo, orégano' }], 0, D);
ok(orden.filas.map((r) => r.pasillo).join() === '0,1,2,3,4', 'por pasillos');

console.log('\nCada alimento de la lista se reconoce a sí mismo');
const no = SUPER.filter((a) => !['Moras', 'Semillas', 'Verduras variadas', 'Fruta de temporada', 'Muslo o pierna de pollo', 'Cerdo'].includes(a.n))
  .filter((a) => !superDeTexto('100 g de ' + a.n.toLowerCase()).some((x) => x.n === a.n)).map((a) => a.n);
ok(no.length === 0, SUPER.length + ' alimentos', 'no se leen: ' + no.join(', '));

console.log('\n' + bien + ' bien · ' + mal + ' mal');
process.exit(mal ? 1 : 0);
