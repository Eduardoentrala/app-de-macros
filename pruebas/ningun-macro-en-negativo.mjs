// «Grasas 0/-10g». Visto en su pantalla el 20 de diciembre de 2026.
//
// `metaDelDia` reparte el saldo de la semana entre carbo y grasa POR
// SEPARADO, cada uno con su propia resta:
//
//     C: (meta.C * diasCuenta - antes.C) / n,
//     G: (meta.G * diasCuenta - antes.G) / n
//
// Pasarse mucho de UNO solo mete a ese en negativo mientras el otro sigue
// alto. Y el acotado no lo caza, porque mira las CALORÍAS TOTALES: con
// 164 P, 292 C y -10 G salen 1.734, por encima del suelo (1.347). Para
// `acotarMeta` la cuenta cuadra. Solo está rota por dentro.
//
// No era solo feo: esa misma cuenta la leen el plan de comidas y la IA
// que lo escribe. Se le pedía un menú con menos diez gramos de grasa.
//
// LO QUE SE PRUEBA AQUÍ, ejecutando `metaDelDia` y `sinNegativos` de
// verdad, sacadas del fichero:
//
//   · Que no salga nunca un gramaje negativo, pase lo que pase.
//   · Que la deuda se MUEVA al otro macro y no se perdone: las calorías
//     del día tienen que salir exactamente las mismas. Perdonarla sería
//     regalar comida y la semana dejaría de cuadrar, que es lo único que
//     hace toda esa función.
//   · Que la proteína no se toque, ni para pagar la deuda de otro.
//   · Y que con su caso real -el de la captura- salga lo que debe.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

function sacar(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no encuentro: ' + cab);
  let n = 0, j = APP.indexOf('{', i);
  for (; j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('llaves sin cerrar en ' + cab);
}

const ctx = new Function(
  sacar('function metaDelDia(meta, antes, diasCuenta, diasRestantes){') + '\n' +
  sacar('function sinNegativos(m){') + '\n' +
  sacar('function quitarCalorias(meta, cal){') + '\n' +
  'return { metaDelDia, sinNegativos, quitarCalorias };'
)();
const { metaDelDia, sinNegativos } = ctx;
const cal = (m) => m.P * 4 + m.C * 4 + m.G * 9;
const r1 = (n) => Math.round(n * 10) / 10;

// ------------------------------------------------------------------
console.log('\nSu caso, el de la captura del 20 de diciembre');
{
  // Metas base suyas y una semana en la que se pasó de grasa y se quedó
  // corto de carbo. Los números de `antes` salen de que la cuenta dé
  // justo lo que enseñaba la pantalla.
  const meta = { P: 164, C: 262, G: 41 };
  const dias = 7, quedan = 1;
  // Para que (262*7 - antes.C)/1 = 292  ->  antes.C = 1542
  // Para que ( 41*7 - antes.G)/1 = -10  ->  antes.G = 297
  const antes = { P: 0, C: 262 * 7 - 292, G: 41 * 7 + 10, A: 0 };

  const crudo = {
    P: meta.P,
    C: (meta.C * dias - antes.C) / quedan,
    G: (meta.G * dias - antes.G) / quedan,
  };
  ok(r1(crudo.C) === 292 && r1(crudo.G) === -10,
     'la cuenta cruda da los 292 C y los -10 G que se veían',
     JSON.stringify(crudo));

  const m = metaDelDia(meta, antes, dias, quedan);
  ok(m.G === 0, 'arreglado, la grasa queda en 0 y no en -10', 'G = ' + m.G);
  ok(r1(m.C) === 269.5, 'y el carbo baja a 269,5 para pagar esa deuda',
     'C = ' + r1(m.C));
  ok(r1(cal(m)) === r1(cal(crudo)),
     'las calorías del día son EXACTAMENTE las mismas',
     'antes ' + r1(cal(crudo)) + ', ahora ' + r1(cal(m)) +
     ' — si suben, se le está regalando comida y la semana deja de cuadrar');
  ok(m.P === 164, 'y la proteína no se toca para pagar la deuda de otro');
}

// ------------------------------------------------------------------
console.log('\nAl revés, y con los dos en negativo');
{
  const a = sinNegativos({ P: 100, C: -20, G: 50 });
  ok(a.C === 0, 'si el que se va abajo es el carbo, queda en 0');
  ok(r1(a.G) === r1(50 + (-20 * 4) / 9), 'y lo paga la grasa',
     'G = ' + r1(a.G));
  ok(r1(cal(a)) === r1(100 * 4 + -20 * 4 + 50 * 9), 'con las mismas calorías');

  const b = sinNegativos({ P: 100, C: -30, G: -5 });
  ok(b.C === 0 && b.G === 0,
     'y si los dos están en negativo, el día se queda en pura proteína',
     JSON.stringify(b) + ' — eso cae bajo el suelo y `acotarMeta` lo sube');
  ok(b.P === 100, 'la proteína sigue entera incluso ahí');
}

// ------------------------------------------------------------------
console.log('\nY un día normal no se toca');
{
  const sano = { P: 164, C: 262, G: 41 };
  const igual = sinNegativos(sano);
  ok(igual.P === 164 && igual.C === 262 && igual.G === 41,
     'sin nada en negativo, devuelve lo mismo',
     'si tocara un día normal, estaría cambiando metas que estaban bien');
}

// ------------------------------------------------------------------
console.log('\nNunca, con ninguna combinación');
{
  let negativos = 0, caloriasPerdidas = 0, movidas = 0, aCero = 0, total = 0;
  const meta = { P: 164, C: 262, G: 41 };
  for (let cc = 0; cc <= 2400; cc += 60) {
    for (let gg = 0; gg <= 500; gg += 25) {
      for (const quedan of [1, 2, 4, 7]) {
        total++;
        const m = metaDelDia(meta, { P: 0, C: cc, G: gg, A: 0 }, 7, quedan);
        if (m.P < 0 || m.C < 0 || m.G < 0) negativos++;
        const crudo = {
          P: meta.P,
          C: (meta.C * 7 - cc) / quedan,
          G: (meta.G * 7 - gg) / quedan,
        };
        if (crudo.C >= 0 && crudo.G >= 0) continue;
        movidas++;
        // La deuda se conserva MIENTRAS QUEPA. Si no cabe, los dos acaban
        // en cero y el dia se queda en pura proteina: ahi SI se pierden
        // calorias, a proposito, y lo recoge el suelo de `acotarMeta`.
        // Esta distincion no la tenia yo clara al escribir la prueba y la
        // dio por rota: 360 casos que eran justo ese, no un fallo.
        if (m.C === 0 && m.G === 0) { aCero++; continue; }
        if (Math.abs(cal(m) - cal(crudo)) > 0.01) caloriasPerdidas++;
      }
    }
  }
  ok(negativos === 0,
     'ni un gramaje negativo en ' + total + ' combinaciones',
     negativos + ' negativos');
  ok(caloriasPerdidas === 0,
     'y en las ' + (movidas - aCero) + ' que movieron deuda y cabía, ' +
     'las calorías salen clavadas',
     caloriasPerdidas + ' perdieron calorías');
  ok(aCero > 0,
     'las otras ' + aCero + ' se quedan en pura proteína, que es lo previsto',
     'ahí la deuda no cabe en ningún macro y el suelo del día es quien sube ' +
     'la meta; si este número fuera 0, el barrido no estaría llegando al caso');
}

console.log('\nY la regla está puesta donde se usa');
{
  const sinCom = APP.replace(/^\s*\/\/.*$/gm, '');
  ok(/return sinNegativos\(quitarCalorias\(/.test(sinCom),
     '`metaDelDia` pasa su resultado por `sinNegativos`',
     'buscado sin comentarios: la explicación no es la regla');
  ok(/function metaCompensada/.test(APP) && /metaDelDia\(/.test(sinCom),
     'y `metaCompensada` -la que leen el anillo, el plan y la IA- va por ahí');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan\n');
process.exit(fallan ? 1 : 0);
