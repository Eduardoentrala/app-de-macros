// LA IA TIENE QUE PODER APUNTAR EL ALCOHOL.
//
//  El fallo, del 21-dic-2026: el esquema con el que el modelo contesta
//  tenía cuatro campos de macros y el alcohol NO era uno de ellos. O sea
//  que por construcción no podía decirlo nunca.
//
//  La idea era que lo pusiera el afinado con el catálogo, que sí lo lee
//  (`a.alcohol = mejor.alcohol * k`). Pero el afinado solo entra si
//  `buscar_catalogo` encuentra algo, y encuentra con el nombre corto:
//
//      «cerveza»               -> Cerveza (lata), A=3,9   ✔
//      «cerveza clara 355 ml»  -> NADA
//      «una cerveza»           -> NADA
//
//  Y el nombre largo es justo el que escribe el modelo. Al revisar
//  apuntes ya guardados, TODOS los de bebida alcohólica tenían el
//  campo en cero y las calorías del etanol metidas en el
//  carbohidrato: una cerveza de lata entraba como unos 34 g de carbos.
//
//  Dos daños, los dos silenciosos:
//    · en un diabético, el carbohidrato es EL número que se vigila;
//    · la semana compensa el alcohol aparte (`quitarCalorias` con
//      `antes.A`), así que en cero esa máquina no se enciende nunca.
//
//  Y además: la lista de alimentos que se le enseña al modelo sale de las
//  categorías 'otros' y 'panes'. Las cervezas buenas están en 'bebidas',
//  o sea FUERA; la única que entraba era una fila vieja de 'otros' con el
//  etanol metido en los carbos. Se le estaba enseñando el error como si
//  fuera la tabla.
import { readFileSync } from 'fs';

const SRV = readFileSync(new URL('../supabase/functions/asistente/index.ts',
                                 import.meta.url), 'utf8');
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
let pasan = 0, fallan = 0;
const ok = (c, t, extra) => { if (c) { pasan++; console.log('  ok  ' + t); }
  else { fallan++; console.log('  FALLA  ' + t + (extra ? '\n         ' + extra : '')); } };

// ------------------------------------------------------------------
console.log('1. EL MODELO PUEDE DECIRLO');
{
  // El bloque del esquema de `alimentos`, acotado para no leer otro.
  const i = SRV.indexOf("unidad:   { type: 'string', enum: ['Gramos'");
  const trozo = SRV.slice(i, i + 2600);

  ok(/alcohol:\s*\{\s*type:\s*'number'\s*\}/.test(trozo),
     'el esquema tiene un campo `alcohol`',
     'sin campo, el modelo no puede decirlo aunque quiera');

  const req = /required:\s*\[([^\]]*)\]/.exec(trozo);
  ok(req && /'alcohol'/.test(req[1]),
     'y es OBLIGATORIO, no opcional',
     'opcional es «lo omito», y omitido es cero: justo lo que estaba mal.\n' +
     '         Salió: ' + (req ? req[1].replace(/\s+/g, ' ') : '(no hay required)'));

  // Los tres de siempre siguen ahí: esto añade, no sustituye.
  ok(req && /'proteina'/.test(req[1]) && /'carbos'/.test(req[1]) &&
     /'grasas'/.test(req[1]),
     'y los tres macros de siempre siguen siendo obligatorios');
}

// ------------------------------------------------------------------
console.log('\n2. Y SABE CUÁNDO PONERLO');
{
  const i = SRV.indexOf('const SISTEMA_APUNTAR_REGLAS');
  const reglas = SRV.slice(i, SRV.indexOf('`;', i));

  // La regla entera, no la palabra suelta: «alcohol» aparece también en
  // el nombre del campo, y con eso una regla borrada seguía pasando.
  //
  // AHORA SON DOS VIÑETAS, y por eso se capturan las dos. El 21-dic-2026
  // la de una sola decía «de un destilado, el alcohol son TODAS las
  // calorías» justo antes de la lista que nombra la cerveza, y el modelo
  // lo generalizó: contestó una cerveza con 13 g de alcohol y CERO
  // carbos. Son unas 45 calorías de menos por cerveza. La regla se partió
  // en dos —el alcohol va aparte, y el alcohol no sustituye a los
  // carbos— y esta captura tuvo que crecer con ella.
  const trozos = reglas.match(/^-\s*EL ALCOHOL[\s\S]*?(?=\n- [A-ZÁÉÍÓÚ]|\n\n)/gm) || [];
  const regla = trozos.join('\n');
  ok(regla.length > 200,
     'las reglas de apuntar explican el alcohol, y no de pasada',
     'encontré ' + regla.length + ' caracteres de regla');
  ok(/no se apunta como carbohidrato|nunca en carbos|NO se apunta como carbo/i.test(regla),
     'y le prohíben meterlo en los carbos, que es lo que hacía');
  ex(regla, /cerveza/i, 'y le da una referencia de cerveza');
  ex(regla, /caballito|destilado/i, 'y de destilado, donde el alcohol es TODO');
  ok(/\b0\b/.test(regla) && /casi siempre|normalmente|la mayor/i.test(regla),
     'y le dice que casi siempre es 0, para que no lo invente en un taco');
}
function ex(txt, re, t) { ok(re.test(txt), t); }

// ------------------------------------------------------------------
console.log('\n3. Y LO VE EN LA TABLA QUE SE LE ENSEÑA');
{
  const sel = /\.select\('nombre, categoria, estado, kcal[^']*'\)/.exec(SRV);
  ok(sel && /alcohol/.test(sel[0]),
     'la lista de alimentos que se le manda incluye la columna',
     'sin esto, la única cerveza que ve es la fila mala de «otros».\n' +
     '         Salió: ' + (sel ? sel[0] : '(no encuentro el select)'));

  // Y se PINTA, que es distinto de seleccionarse.
  const i = SRV.indexOf('const linea = (r: Record<string, unknown>)');
  const linea = SRV.slice(i, SRV.indexOf('};', i));
  ok(/alcohol/.test(linea),
     'y se escribe en la línea de cada alimento',
     'seleccionar una columna que luego no se imprime no sirve de nada');
  // LA LÍNEA DEL ALCOHOL, no cualquiera: la de `est` también lleva un
  // ternario y daba por buena una versión que pintaba «A0» 163 veces.
  const lineaAlc = (/^.*alcohol.*$/m.exec(linea) || [''])[0];
  ok(/\?[^:]*:\s*''/.test(lineaAlc),
     'solo cuando lo lleva: un «A0» en 163 filas es ruido y quita sitio',
     'salió: ' + lineaAlc.trim());

  // La leyenda tiene que explicar la letra nueva, o es un jeroglífico.
  const leyenda = SRV.slice(SRV.indexOf('LO QUE LA APP TIENE DADO DE ALTA'),
                            SRV.indexOf('LO QUE LA APP TIENE DADO DE ALTA') + 900);
  ok(/alcohol/i.test(leyenda),
     'y la leyenda dice qué es esa letra');
}

// ------------------------------------------------------------------
console.log('\n4. LA APP YA LO RECOGÍA: NO SE TOCA');
{
  const i = APP.indexOf('function alimentosDeRespuesta(');
  const fn = APP.slice(i, APP.indexOf('\n  }', i));
  ok(/A:\s*Number\(x\.alcohol\)\s*\|\|\s*0/.test(fn),
     'el mapeo de la respuesta ya leía `x.alcohol`',
     'esta mitad llevaba tiempo lista esperando un dato que nunca llegaba');

  // Y la cuenta de calorías lo cobra a 7, no a 4.
  const cal = APP.slice(APP.indexOf('function calDe('),
                        APP.indexOf('function calDe(') + 300);
  ok(/\*\s*7/.test(cal),
     'y `calDe` lo cobra a 7 kcal por gramo',
     'si entrara como carbo se cobraría a 4: una cerveza, 40 cal menos');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
