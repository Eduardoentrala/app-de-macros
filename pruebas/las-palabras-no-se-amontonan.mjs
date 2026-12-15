// UNA NOTA LARGA NO PUEDE EMPUJAR A LA ETIQUETA HASTA BORRARLA.
//
//  En la ficha de su papá —dos sesiones de fuerza, su primer mes— salía
//  esto:
//
//      Volu590 kg·rep  sin periodo anterior con que comparar
//      del
//      mes
//
//  El valor encima de la etiqueta, y la etiqueta cayendo una palabra por
//  renglón. No era un texto feo: era que la fila no podía con él.
//
//  `.va` tenía `white-space:nowrap` y `flex:none`, o sea «yo no me encojo
//  ni me parto». Con una nota de treinta y siete letras, el lado derecho se
//  quedaba con todo el ancho y a `.et` —que sí se encogía, hasta cero— no
//  le quedaba nada.
//
//  Se arregla por los dos lados: el texto se dice en dos palabras, y la
//  fila aguanta CUALQUIER texto, que es lo que de verdad protege. Esta
//  prueba vigila lo segundo, porque lo primero se puede volver a alargar
//  cualquier día.
import { readFileSync } from 'fs';

const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../docs/estilos/pantallas.css', import.meta.url), 'utf8');
let pasan = 0, fallan = 0;
const ok = (c, t, extra) => { if (c) { pasan++; console.log('  ok  ' + t); }
  else { fallan++; console.log('  FALLA  ' + t + (extra ? '\n         ' + extra : '')); } };

function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no está: ' + cab);
  let j = APP.indexOf('{', i), n = 0;
  for (let k = j; k < APP.length; k++) {
    if (APP[k] === '{') n++;
    else if (APP[k] === '}' && --n === 0) return APP.slice(i, k + 1);
  }
  throw new Error('sin cerrar: ' + cab);
}
// El bloque de una regla de CSS, por su selector.
const regla = (sel) => {
  const i = CSS.indexOf(sel + '{');
  return i < 0 ? '' : CSS.slice(i, CSS.indexOf('}', i) + 1);
};

const api = new Function(`${fn('function escapar(')}
  ${fn('function filaFicha(')}
  ${fn('function comparado(')}
  return { filaFicha, comparado };`)();

console.log('1. EL NÚMERO NO SE PARTE, LA NOTA SÍ');
{
  const h = api.filaFicha('Volumen del mes', '590 kg·rep', 'primer periodo');
  ok(/<span class="num">590 kg·rep<\/span>/.test(h),
     'el valor va en su propio `num`, que es lo único que no se parte', h);
  ok(/<small>primer periodo<\/small>/.test(h),
     'y la nota va aparte, libre de pasar de renglón');

  ok(/white-space:nowrap/.test(regla('.fc-fila .va .num')),
     '`num` es lo que lleva el `nowrap`: «590 kg·rep» no se corta en dos');
  ok(!/white-space:nowrap/.test(regla('.fc-fila .va')),
     'y la fila entera YA NO lo lleva, que era el fallo',
     regla('.fc-fila .va'));
}

console.log('\n2. Y NINGUNO DE LOS DOS LADOS SE QUEDA SIN SITIO');
{
  const va = regla('.fc-fila .va'), et = regla('.fc-fila .et');
  ok(/flex:0 1 auto/.test(va), 'el valor se encoge si hace falta', va);
  ok(!/flex:none/.test(va), 'y ya no es intocable', va);
  ok(/min-width:40%/.test(et),
     'y la etiqueta tiene un suelo de ancho: nunca baja de ahí', et);
  ok(!/min-width:0;}/.test(et),
     'ya no se la deja encoger hasta desaparecer', et);
}

console.log('\n3. EL TEXTO QUE LO DESTAPÓ YA NO ES UN PÁRRAFO');
{
  ok(api.comparado(590, 0) === 'primer periodo',
     'sin nada con que comparar, se dice en dos palabras',
     JSON.stringify(api.comparado(590, 0)));
  ok(api.comparado(590, 0).length <= 16,
     'y cabe al lado de un número sin empujar nada',
     api.comparado(590, 0).length + ' letras');
  ok(api.comparado(0, 0) === '',
     'y sin datos no se dice nada: un «primer periodo» sin número es ruido');

  // Lo que ya funcionaba sigue igual.
  ok(api.comparado(590, 1550) === 'bajó 62%', 'una bajada se sigue diciendo igual');
  ok(api.comparado(1550, 590) === 'subió 163%', 'y una subida también');
  ok(api.comparado(100, 100) === 'se mantuvo', 'y quedarse igual, también');
}

console.log('\n4. AGUANTA UN TEXTO ABSURDO, QUE ES LO QUE IMPORTA');
{
  // Acortar la frase arregló ESTE caso. Que la fila aguante cualquier
  // texto es lo que arregla los que todavía no existen.
  const largo = 'sin periodo anterior con que comparar porque es su primer mes';
  const h = api.filaFicha('Volumen de la semana', '590 kg·rep', largo);
  ok(/<span class="et">Volumen de la semana<\/span>/.test(h),
     'la etiqueta sale entera, sin cortes', h.slice(0, 80));
  ok(h.indexOf('<span class="et">') < h.indexOf('<span class="va'),
     'y sigue yendo delante del valor');
  ok(/<span class="num">590 kg·rep<\/span>/.test(h),
     'y el número sigue sin partirse por mucho texto que venga detrás');
}

console.log('\n5. Y LAS FILAS DE SIEMPRE NO SE MOVIERON');
{
  ok(/<span class="num">2<\/span> <small>de 3<\/small>/
     .test(api.filaFicha('Fuerza esta semana', '2', 'de 3')),
     '«2 de 3» se pinta igual que siempre');
  ok(/<span class="va vacio"><span class="num">—<\/span><\/span>/
     .test(api.filaFicha('Volumen de la semana', null)),
     'y lo que no hay sigue siendo un guion en gris',
     api.filaFicha('Volumen de la semana', null));
  ok(/&lt;img/.test(api.filaFicha('<img src=x>', '<img src=x>', '<img src=x>')),
     'y todo sigue escapándose: la etiqueta, el valor y la nota');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
