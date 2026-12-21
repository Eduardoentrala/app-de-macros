// EL AFINADO NO PUEDE FIRMAR UNA CIFRA DE OTRA COSA.
//
//  `afinarConCatalogo` cambia la estimación del modelo por el dato de la
//  tabla y lo marca `seguridad: 'alta'` con el nombre del catálogo. Eso le
//  quita a la tarjeta el «aprox» que avisa. Así que cuando lo que entra no
//  se puede convertir con honestidad, NO se afina: se deja la estimación,
//  que al menos viene marcada como tal.
//
//  EL CASO QUE LO DESTAPÓ: el modelo elige la unidad de una lista que no
//  tiene mililitros. Al pedirle una cerveza de 355 ml contestó «355 Onzas»
//  —tres veces en la misma respuesta, el 21-dic-2026—. Onzas por 28,35 son
//  10.064 gramos, y la fila buena de la cerveza es por 100 g.
//
//  Todas las cifras de bebida que se usan aquí salen del catálogo público.
import { readFileSync } from 'node:fs';

const FN = readFileSync(new URL('../supabase/functions/asistente/index.ts', import.meta.url), 'utf8');

let bien = 0, mal = 0;
const ok = (c, t) => { if (c) { bien++; console.log('  PASA  ' + t); }
                       else { mal++; console.log('  FALLA ' + t); } };
const seccion = t => console.log('\n— ' + t + ' —');

// LA CUENTA DE VERDAD, sacada del fichero y ejecutada. Se corta desde
// `const cant` hasta el cálculo de `k` para no arrastrar el resto del
// bucle, que necesita la base de datos.
function trozo(desde, hasta) {
  const i = FN.indexOf(desde);
  if (i < 0) throw new Error('no está: ' + desde);
  const j = FN.indexOf(hasta, i);
  if (j < 0) throw new Error('no está: ' + hasta);
  return FN.slice(i, j + hasta.length);
}

const CUENTA = trozo('const pz = Number(mejor.pieza_g) || 0;', 'k = gramos / 100;');

// Devuelve el factor, o null si el afinado se planta (el `continue`).
function factor({ cant, unidad, filaUnidad = 'Gramos', pieza_g = 0 }) {
  let salida = null;
  const cuerpo = `
    const a = { unidad: ${JSON.stringify(unidad)} };
    const cant = ${cant};
    const mejor = { unidad: ${JSON.stringify(filaUnidad)}, pieza_g: ${pieza_g} };
    let k = null;
    for (let _una = 0; _una < 1; _una++) {
      ${CUENTA}
    }
    return k;`;
  salida = new Function(cuerpo)();
  return salida;
}

seccion('Lo normal sigue funcionando');
ok(factor({ cant: 150, unidad: 'Gramos' }) === 1.5,            '150 gramos -> x1,5');
ok(factor({ cant: 80,  unidad: 'Gramos' }) === 0.8,            '80 gramos -> x0,8');
ok(Math.abs(factor({ cant: 4, unidad: 'Onzas' }) - 1.134) < 1e-9,
   'cuatro onzas de verdad -> x1,134');
ok(factor({ cant: 2, unidad: 'Pieza', filaUnidad: 'Pieza', pieza_g: 60 }) === 1.2,
   'dos piezas de 60 g -> x1,2');

seccion('Y lo que no se puede convertir no se afina');
ok(factor({ cant: 2, unidad: 'Taza', filaUnidad: 'Pieza', pieza_g: 60 }) === null,
   'tazas contra una fila de piezas: se planta');
ok(factor({ cant: 2, unidad: 'Pieza', filaUnidad: 'Pieza', pieza_g: 0 }) === null,
   'piezas sin peso de pieza: se planta');

// EL FRENO. Lo que de verdad se vino a arreglar.
seccion('Tres kilos es el tope, y es de sobra');
ok(factor({ cant: 355, unidad: 'Onzas' }) === null,
   'los 355 «onzas» de la cerveza (10 kg): se planta');
ok(factor({ cant: 150, unidad: 'Onzas' }) === null,
   'los 150 «onzas» del vino (4,3 kg): se planta');
ok(factor({ cant: 4000, unidad: 'Gramos' }) === null,
   'cuatro kilos en gramos: se planta igual');
ok(factor({ cant: 2900, unidad: 'Gramos' }) === 29,
   'dos kilos novecientos sí pasa: el tope no estorba a la comida');
ok(factor({ cant: 45, unidad: 'Onzas' }) !== null,
   'cuarenta y cinco onzas (1,3 kg) sí pasa: puede ser de verdad');

seccion('El freno va DESPUÉS de tener los gramos, no antes');
// Si se pusiera antes del `if (!gramos)`, una unidad inconvertible
// devolvería 0 gramos y 0 no pasa de 3000: se colaría con k = 0, o sea
// todos los macros a cero y marcados como dato de tabla.
{
  const i0 = CUENTA.indexOf('if (!gramos) continue;');
  const i1 = CUENTA.indexOf('if (gramos > 3000) continue;');
  ok(i0 > -1 && i1 > -1 && i0 < i1, 'primero se comprueba que haya gramos');
  ok(factor({ cant: 2, unidad: 'Servicio', filaUnidad: 'Gramos' }) === null,
     'y una unidad sin conversión no se cuela con factor cero');
}

seccion('Y al modelo se le dice en qué unidad van los líquidos');
{
  const regla = (FN.match(/^- LOS L\u00cdQUIDOS VAN EN GRAMOS[\s\S]*?(?=\n- |\n\n)/m) || [''])[0];
  ok(regla.length > 200,       'la regla está escrita y no es una línea suelta');
  ok(/355 Gramos/.test(regla), 'con el ejemplo de la cerveza en gramos');
  ok(/28/.test(regla),         'y diciendo por cuánto se multiplica el error');
  // Y que la tabla de orientación ya no lleve «ml», que es lo que lo causó.
  const tabla = (FN.match(/Orientaci\u00f3n, por bebida entera:[\s\S]*?calor\u00edas de verdad\./) || [''])[0];
  ok(tabla.length > 100,   'la tabla de bebidas sigue ahí');
  ok(!/\bml\b/.test(tabla), 'y ya no dice «ml» en ninguna fila');
}

console.log('\n' + bien + ' pasan · ' + mal + ' fallan');
if (mal) process.exit(1);
