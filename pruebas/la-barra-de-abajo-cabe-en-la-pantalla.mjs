// A su mamá le faltaba la barra de abajo entera.
//
// Diario, Plan, Peso, Fotos, Perfil. No estaba. En un Samsung S21
// Ultra la pantalla terminaba después de «Cena» y ya. Y sin esa barra
// no hay forma de llegar a su plan: no es que el plan no estuviera
// —estaba, escrito y activo—, es que no tenía por dónde ir.
//
// LA DISPOSICIÓN NO ERA EL FALLO. Medida en un navegador de verdad a
// 384×854, la barra cae en 800-853 con la ventana en 854: dentro. Y
// con la letra del sistema a 19 y a 22 px —lo que hace «Tamaño de
// pantalla» en Samsung— sigue clavada abajo. El flex aguanta.
//
// LO QUE FALLABA ES EL ALTO QUE SE LE DA AL CONTENEDOR:
//
//     .phone{ position:fixed; inset:0; height:100%; }
//
// Un elemento `fixed` se mide contra el bloque contenedor inicial, y en
// Android ese bloque es la pantalla CON la barra del navegador
// retraída. Mientras la barra se ve, el contenedor llega más abajo de
// lo que se puede ver, y lo que cae al final —la barra de pestañas— se
// queda detrás de ella. En iPhone no pasaba porque Safari mide distinto.
//
// `dvh` es la unidad que sigue al alto VISIBLE: encoge cuando aparece la
// barra del navegador y crece cuando se va. El propio `base.css` ya lo
// usa y lo explica para el iPhone; al bloque del teléfono nunca le
// llegó.
//
// VA DESPUÉS DEL `100%`, no en su lugar: un navegador que no entienda
// `dvh` se queda con la línea de antes en vez de con un alto vacío.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODO = readFileSync(join(RAIZ, 'docs', 'estilos', 'modo-app.css'), 'utf8');
const VISTAS = readFileSync(join(RAIZ, 'docs', 'estilos', 'vistas.css'), 'utf8');
const DIARIO = readFileSync(join(RAIZ, 'docs', 'estilos', 'diario.css'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// El bloque del teléfono, que es donde vive la carcasa a pantalla completa.
const i = MODO.indexOf('@media (max-width:700px)');
const fin = MODO.indexOf('\n}', MODO.lastIndexOf('.phone-screen{'));
const TEL = i < 0 ? '' : MODO.slice(i, fin > 0 ? fin : undefined);

// ------------------------------------------------------------------
console.log('\nEl alto sigue a lo que de verdad se ve');
{
  ok(TEL.length > 200, 'se encuentra el bloque del teléfono', TEL.length + ' caracteres');

  // Las dos cajas que mandan: la ventana y la carcasa.
  for (const sel of ['html, body', '.phone']) {
    const j = TEL.indexOf(sel + '{');
    const regla = j < 0 ? '' : TEL.slice(j, TEL.indexOf('\n  }', j));
    ok(/height:\s*100dvh/.test(regla),
       '`' + sel + '` mide en `dvh`',
       'con `height:100%` sobre un `position:fixed`, en Android el contenedor ' +
       'llega\n         más abajo de lo que se ve y la barra de pestañas se ' +
       'queda detrás de la\n         barra del navegador. Regla: ' +
       regla.replace(/\s+/g, ' ').slice(0, 120));

    // Y el respaldo delante, para quien no entienda `dvh`.
    const pos100 = regla.indexOf('height:100%');
    const posDvh = regla.indexOf('height:100dvh');
    ok(pos100 >= 0 && pos100 < posDvh,
       'y deja el `100%` delante como respaldo',
       'sin él, un navegador viejo se queda sin alto ninguno');
  }
}

// ------------------------------------------------------------------
console.log('\nY la barra sigue siendo lo último que no encoge');
{
  // Esto es lo que la mantiene pegada abajo, y es lo que se midió bien
  // en el navegador. Si alguien lo cambia, el alto en `dvh` ya no basta.
  ok(/\.app-view\{[^}]*flex:1/.test(VISTAS) && /\.app-view\{[^}]*min-height:0/.test(VISTAS),
     'la vista ocupa lo que queda y puede encoger',
     'sin `min-height:0` una columna flex no baja de su contenido y empuja ' +
     'lo de abajo\n         fuera de la pantalla');
  ok(/\.scroll\{[^}]*flex:1/.test(VISTAS) && /\.scroll\{[^}]*overflow-y:auto/.test(VISTAS),
     'lo de en medio scrollea');
  ok(/\.bottom-tabs\{[^}]*flex:none/.test(DIARIO.replace(/\s*\/\*[\s\S]*?\*\//g, '')),
     'y la barra de pestañas no se encoge ni se estira',
     'con `flex:1` se repartiría el hueco y dejaría de ser una barra');
  ok(/padding-bottom:calc\(6px \+ var\(--sab\)\)/.test(DIARIO),
     'y deja libre la barra de gestos del teléfono');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
