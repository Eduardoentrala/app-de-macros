// El Diario tiene que verse de un vistazo: desde «Hola, Eduardo» hasta
// «Snack», sin deslizar, en su iPhone y en cualquier Android.
//
// Antes estaba apretado A MANO contra un teléfono concreto —el comentario
// decía «el anillo encogió a 112 px»—. Dejó de caber en cuanto creció el
// contenido, y en un Android pequeño no había cabido nunca.
//
// Ahora cada hueco se mide con `cqh` contra el alto real del `.scroll`, y
// lo que sobra se lo queda la tarjeta del anillo.
//
// LO QUE SE PRUEBA AQUÍ son las cuatro cosas que, si se tocan, rompen
// esto EN SILENCIO —la pantalla sigue pintándose, solo que mal—:
//
//   1. El contenedor. Sin `container-type:size` los `cqh` valen 0 y
//      TODOS los clamp se van a su suelo: la pantalla sale diminuta.
//   2. Que nada pueda encoger. `.meals-wrap` lleva `overflow:hidden`
//      por las esquinas, así que si el flex le quita alto, Cena y Snack
//      se cortan DENTRO y no sale barra: no hay forma de llegar a ellas.
//      Este fallo estuvo escrito y medido como «cabe».
//   3. Que el SVG del anillo siga a su envoltorio. Lleva `width="132"`
//      en el atributo; sin `width:100%` el anillo no encoge y se sale.
//   4. Que ningún techo haya crecido. En una pantalla grande esto tiene
//      que verse igual que antes, no más grande.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const bruto = readFileSync(join(RAIZ, 'docs', 'estilos', 'diario.css'), 'utf8')
  .replace(/\r\n/g, '\n');
// Sin comentarios: aquí se explica el porqué citando las reglas, y una
// llave o un `vh` dentro de una explicación no es la regla.
const CSS = bruto.replace(/\/\*[\s\S]*?\*\//g, '');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// El bloque nuevo: desde que se declara el contenedor hasta el final.
const i = CSS.indexOf('.app-view[data-view="diario"] > .scroll{');
const BLOQUE = i < 0 ? '' : CSS.slice(i);

// ------------------------------------------------------------------
console.log('\n1. El hueco se mide contra el sitio que de verdad hay');
{
  ok(/container-type:\s*size/.test(BLOQUE),
     'el `.scroll` del Diario es un contenedor de tamaño',
     'sin esto, cada `cqh` vale 0 y todos los clamp caen a su suelo: la ' +
     'pantalla se pinta entera pero diminuta, y no falla nada');
  const usos = (BLOQUE.match(/cqh/g) || []).length;
  ok(usos >= 18, 'y las medidas van en `cqh` (' + usos + ' de ellas)');
  ok(!/\b\d*\.?\d+vh\b/.test(BLOQUE),
     'ninguna va en `vh`',
     'la app vive instalada -100dvh menos la isla- y en un marco fijo de ' +
     'escritorio; `vh` solo acierta en una de las dos, `cqh` en las dos');
  const ap = BLOQUE.match(/--apriete:\s*([\d.]+)/g) || [];
  ok(ap.length === 1, 'y hay UN solo `--apriete`, no veintiún números sueltos',
     'encontrados: ' + JSON.stringify(ap));
  ok(/calc\([\d.]+cqh \* var\(--apriete\)\)/.test(BLOQUE),
     'que multiplica a todos los coeficientes');
}

// ------------------------------------------------------------------
console.log('\n2. Nada puede encoger, porque encoger ESCONDE comidas');
{
  ok(/\.meals-wrap\{[^}]*overflow:hidden/.test(CSS),
     'la caja de las comidas recorta lo que se sale (por las esquinas)',
     'si esto cambiara, lo de abajo deja de ser necesario — y de ser verdad');
  ok(/\.app-view\[data-view="diario"\] > \.scroll > \*\{flex-shrink:0;\}/.test(BLOQUE),
     'los bloques de la pantalla no encogen');
  ok(/#pane-hoy > \*\{flex-shrink:0;\}/.test(BLOQUE),
     'ni los de dentro de Hoy',
     'sin esto, Cena y Snack se cortan dentro de su caja y NO sale barra ' +
     'de desplazamiento: quedan fuera de alcance');
  ok(/#pane-hoy \.ring-card\{flex:1 0 auto;/.test(BLOQUE),
     'y la del anillo es la única que crece, nunca encoge',
     'el `0` del medio es el flex-shrink: con un 1 vuelve el recorte');
  ok(/#pane-hoy \.ring-card\{[^}]*justify-content:center/.test(BLOQUE),
     'centrando lo suyo, para que el sobrante no se amontone al final');
}

// ------------------------------------------------------------------
console.log('\n3. El anillo encoge de verdad');
{
  ok(/#pane-hoy \.ring-wrap svg\{width:100%;height:100%;\}/.test(BLOQUE),
     'el SVG sigue el tamaño de su envoltorio',
     'lleva width="132" en el atributo, que manda sobre el envoltorio');
  // ANCHO Y ALTO IDÉNTICOS, y comprobados por separado. Es un círculo:
  // si solo se cambia uno, sale un óvalo. Y mirar «¿hay algún 132 por
  // ahí?» no vale, porque el otro lo tapa.
  const aro = BLOQUE.match(/#pane-hoy \.ring-wrap\{([^}]*)\}/);
  const an = aro && aro[1].match(/width:\s*([^;]+);/);
  const al = aro && aro[1].match(/height:\s*([^;]+);/);
  ok(!!(an && al) && an[1].trim() === al[1].trim(),
     'el anillo mide lo mismo de ancho que de alto',
     'es un círculo: tocando solo uno sale un óvalo. Ancho ' +
     (an ? an[1].trim() : '(falta)') + ', alto ' + (al ? al[1].trim() : '(falta)'));
  ok(!!an && /,\s*132px\s*\)$/.test(an[1].trim()),
     'y su techo sigue siendo 132', an ? an[1].trim() : '(falta)');
  ok(/<svg width="132" height="132" viewBox="0 0 132 132">/.test(HTML),
     'y conserva su viewBox, que es lo que le deja escalar');
  ok(/pathLength="100"/.test(HTML),
     'y su `pathLength="100"`, para que el trazo siga en porcentaje',
     'sin él habría que recalcular 2πr en el JavaScript al cambiar el tamaño');
}

// ------------------------------------------------------------------
console.log('\n4. En una pantalla grande se ve igual que antes');
{
  // techo de cada clamp -> el valor fijo que había antes de todo esto
  const antes = {
    132: 'el anillo', 30: 'el número del anillo', 22: 'el saludo',
    14: 'el alto de la cabecera', 13: 'el alto de cada comida',
    20: 'el margen bajo las comidas', 16: 'el relleno de la tarjeta',
  };
  const techos = [...BLOQUE.matchAll(/clamp\(\s*(\d+)px\s*,[^,]+,\s*(\d+)px\s*\)/g)]
    .map((m) => ({ suelo: Number(m[1]), techo: Number(m[2]) }));
  ok(techos.length >= 18, 'todas las medidas llevan clamp (' + techos.length + ')');
  ok(techos.every((c) => c.suelo < c.techo),
     'y en todas el suelo es menor que el techo',
     'al revés, clamp devuelve siempre el suelo y la medida se queda clavada');
  for (const [v, que] of Object.entries(antes)) {
    ok(techos.some((c) => c.techo === Number(v)),
       que + ' sigue teniendo ' + v + ' de techo',
       'si ese número cambia es que la pantalla creció o encogió para todos');
  }
}

// El relleno de esta fila es «Npx 0», y ese 0 le quitó los lados al botón del
// asistente: su texto salía pegado al borde (27-dic).
ok(/\.tabrow button:not\(\.ia-btn\)\{/.test(BLOQUE) && !/\.tabrow button\{/.test(BLOQUE),
   'el botón del asistente conserva su relleno');

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
