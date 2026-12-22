// EL PLAN SE ESCRIBÍA DE MEMORIA.
//
//  El modelo sabe de sobra lo que lleva una pechuga, pero no sabía nada
//  de ESTE catálogo: ni los platillos mexicanos dados de alta a mano, ni
//  la despensa del entrenador, ni el peso de pieza de una concha.
//
//  Y la consecuencia no es de precisión sino de uso: si el plan dice
//  «175 g de bistec de res» y el catálogo tiene «Bistec de res
//  (cocido)», el botón «Me comí esto» apunta el número EXACTO. Si dice
//  algo que no está, apunta una aproximación. El plan y el diario dejan
//  de hablar el mismo idioma, y el cierre del lunes acaba juzgando una
//  cosa distinta de la que se escribió.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FUENTE = new URL('../supabase/functions/asistente/index.ts', import.meta.url);
const TS = readFileSync(FUENTE, 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra) => { if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); } };

function trozo(cab) {
  const i = TS.indexOf(cab);
  if (i < 0) throw new Error('no está: ' + cab);
  let j = TS.indexOf('{', TS.indexOf(')', i)), n = 0;
  for (let k = j; k < TS.length; k++) {
    if (TS[k] === '{') n++;
    else if (TS[k] === '}' && --n === 0) return TS.slice(i, k + 1);
  }
  throw new Error('sin cerrar: ' + cab);
}

// TypeScript no se ejecuta en node. Se transpila el trozo —no el fichero
// entero— y se corre el resultado: así esto PRUEBA la función en vez de
// leerla, que es lo único que vale.
function aJs(ts) {
  const d = mkdtempSync(join(tmpdir(), 'prueba-'));
  const f = join(d, 'x.ts');
  writeFileSync(f, ts);
  // El fichero ya acaba en .ts, así que esbuild deduce el cargador: el
  // `--loader` suelto solo vale leyendo de la entrada estándar.
  return execFileSync('npx', ['--yes', 'esbuild', f, '--format=esm'],
                      { encoding: 'utf8', shell: process.platform === 'win32' });
}

const FUN = aJs(trozo('async function comidasQueLaAppConoce(') +
                '\nexport { comidasQueLaAppConoce };');
const mod = await import('data:text/javascript;base64,' +
                         Buffer.from(FUN).toString('base64'));
const comidasQueLaAppConoce = mod.comidasQueLaAppConoce;

// Un `admin` de mentira que apunta a quién se le preguntó.
function baseFalsa(catalogo, despensa, { revienta = null } = {}) {
  const pedido = [];
  return {
    pedido,
    from(tabla) {
      const q = {
        _t: tabla, _filtros: {},
        select() { return q; },
        order() { return q; },
        limit() { return q; },
        eq(col, val) { q._filtros[col] = val; return q; },
        is(col, val) { q._filtros[col] = val; return q; },
        // `.in()` también, y apuntando QUÉ se pidió: es por donde se
        // dejan fuera los 222 genéricos que mataron el armado.
        in(col, vals) { q._filtros[col] = vals.slice(); return q; },
        // LAS DOS MANOS. `await` llama a then(cumple, falla); pasando
        // solo la primera, el rechazo se queda sin recoger y node tumba
        // el proceso entero en vez de dejar que el try/catch lo vea.
        then(cumple, falla) {
          pedido.push({ tabla, filtros: { ...q._filtros } });
          const p = revienta === tabla
            ? Promise.reject(new Error('cayó'))
            : Promise.resolve({
                data: tabla === 'alimentos_catalogo' ? catalogo : despensa,
              });
          return p.then(cumple, falla);
        },
      };
      return q;
    },
  };
}

const CAT = [
  { nombre: 'Bistec de res', categoria: 'carnes', estado: 'cocido',
    kcal: 250, proteina: 27, carbos: 0, grasas: 15, porcion: null, porcion_g: null },
  { nombre: 'Conchas Tía Rosa', categoria: 'panes', estado: 'unico',
    kcal: 386, proteina: 10.1, carbos: 52.1, grasas: 15.2,
    porcion: '1 concha', porcion_g: 65 },
];
const DESP = [
  { name: 'Atún en agua Dolores', unit: 'Gramos', base_qty: 100,
    protein_g: 23, carbs_g: 0, fat_g: 1 },
];

console.log('1. LAS DOS LISTAS LLEGAN');
{
  const b = baseFalsa(CAT, DESP);
  const texto = await comidasQueLaAppConoce(b, 'el-entrenador');

  ok(/Bistec de res \(cocido\)/.test(texto),
     'el catálogo entra, con el estado pegado al nombre', texto);
  // APRETADO: «nombre kcal/P/C/G» y, si hay pieza, «·porción peso».
  //  Las palabras «kcal P C G por 100 g» se repetían 163 veces y no
  //  enseñaban nada: el orden lo dice la leyenda, una vez, arriba.
  //  De 12.600 caracteres a ~7.600, con los mismos 163 alimentos.
  ok(/250\/27\/0\/15/.test(texto),
     'con sus macros, en el orden kcal/P/C/G', texto);
  ok(/·1 concha 65g/.test(texto),
     'y con el peso de la pieza donde lo hay: es lo que no sabía');
  // SIN DECIMALES, y no es solo por sitio. La concha de verdad está
  //  guardada como 386.0 / 10.1 / 52.1 / 15.2. Nadie pesa una décima
  //  de gramo de proteína en una cocina, y arrastrarla por un plan
  //  entero da una falsa sensación de exactitud. Además son dos
  //  caracteres por número, cuatro números, 163 alimentos.
  ok(/Conchas Tía Rosa 386\/10\/52\/15/.test(texto),
     'y los decimales redondeados, que nadie los pesa',
     'la concha viene como 386.0/10.1/52.1/15.2: ' +
     (texto.split('\n').find((l) => /Concha/.test(l)) || '(no sale)'));
  ok(!/\d\.\d/.test(texto),
     'y no se cuela ni un decimal en todo el bloque',
     (texto.match(/\S*\d\.\d\S*/) || [''])[0]);
  ok(!/Bistec de res \(cocido\).*·/.test(texto.split('\n').find(l => /Bistec/.test(l))),
     'y sin inventarse una porción donde no la hay');
  ok(/Atún en agua Dolores 23\/0\/1 por 100 Gramos/.test(texto),
     'y la despensa, en su propia unidad');
  // Y LA LEYENDA, UNA VEZ. Sin ella «386/10/52/15» son cuatro números
  // sueltos: el ahorro saldría caro si el modelo los lee al revés.
  ok(/kcal\/proteína\/carbos\/grasas POR 100 g/.test(texto),
     'con la leyenda que dice qué es cada número');
  ok(/lleva «·» detrás, eso es lo que pesa una pieza/.test(texto),
     'y qué significa el punto');
  ok(/Aquí NO hay kcal/.test(texto),
     'y que la despensa no trae kcal, que es otro orden');
  // Y QUE DE VERDAD OCUPE MENOS, que es para lo que se hizo.
  ok(texto.length < 1400,
     'y el bloque entero ocupa menos que antes',
     'con 4 alimentos y 2 de despensa salían ~700; si esto crece, el ' +
     'apretado no está apretando: ' + texto.length);
  ok(/CARNES:/.test(texto) && /PANES:/.test(texto),
     'repartido por categorías, que son 385 y hay que poder encontrarlas');
}

console.log('\n2. LA DESPENSA ES DE QUIEN ESCRIBE, NO DE QUIEN RECIBE');
{
  // Esto es lo fino. El plan se escribe PARA su papá, pero la despensa
  // que sabe qué hay en esa casa es la del entrenador: la armó él. Si
  // esto se pidiera para `deQuien`, al escribirle a su papá saldría la
  // despensa de su papá, que está vacía.
  const b = baseFalsa(CAT, DESP);
  await comidasQueLaAppConoce(b, 'el-entrenador');

  const desp = b.pedido.find((p) => p.tabla === 'saved_foods');
  ok(desp && desp.filtros.user_id === 'el-entrenador',
     'la despensa se pide por el que PIDE el plan',
     JSON.stringify(b.pedido));

  const cat = b.pedido.find((p) => p.tabla === 'alimentos_catalogo');
  ok(cat && cat.filtros.activo === true,
     'y del catálogo solo lo activo: lo dado de baja está dado de baja',
     JSON.stringify(cat));
  ok(cat && cat.filtros.user_id === undefined,
     'el catálogo NO se filtra por usuario: es común');
  ok(cat && Array.isArray(cat.filtros.categoria) &&
     cat.filtros.categoria.join(',') === 'otros,panes',
     'y solo trae lo que el modelo no puede saber',
     JSON.stringify(cat && cat.filtros.categoria));
}

console.log('\n3. SI LA BASE FALLA, EL PLAN SE ESCRIBE IGUAL');
{
  // Quedarse sin plan por no poder leer una lista de APOYO es peor que
  // un plan escrito de memoria, que es lo que se hacía hasta hoy.
  const b = baseFalsa(CAT, DESP, { revienta: 'alimentos_catalogo' });
  let texto = null, reventó = false;
  try { texto = await comidasQueLaAppConoce(b, 'x'); } catch { reventó = true; }
  ok(!reventó, 'no revienta');
  ok(texto === '', 'y devuelve vacío, que es seguir sin ella', JSON.stringify(texto));
}

console.log('\n4. LISTAS VACÍAS NO ESCRIBEN ENCABEZADOS HUECOS');
{
  const texto = await comidasQueLaAppConoce(baseFalsa([], []), 'x');
  ok(texto === '', 'sin nada que decir, no dice nada', JSON.stringify(texto));

  const soloCat = await comidasQueLaAppConoce(baseFalsa(CAT, []), 'x');
  ok(/LO QUE LA APP TIENE DADO DE ALTA/.test(soloCat) &&
     !/DESPENSA/.test(soloCat),
     'y con catálogo pero sin despensa, solo el catálogo');
}

console.log('\n5. VA AL PLAN, NO A LA COPIA');
{
  // Copiar un plan a otra persona no elige comida: reescala cantidades.
  // Mandar ahí 18.000 caracteres de catálogo cuesta lo mismo y no sirve.
  const i = TS.indexOf("if (accion === 'plan')");
  const resto = TS.slice(i);
  const copia = resto.indexOf('CÓMO SE COPIA');
  const escribe = resto.indexOf('El resto de su semana YA ESTÁ ESCRITO');
  const usos = [...resto.matchAll(/loQueHay \+/g)].map((m) => m.index);

  ok(usos.length === 1, 'se manda una sola vez', 'veces: ' + usos.length);
  ok(usos[0] > copia, 'y no en la rama de copiar');
  ok(Math.abs(usos[0] - escribe) < 400,
     'sino en la que escribe el plan de verdad');
}

console.log('\n6. LA FIBRA');
{
  // La app no lleva la cuenta de la fibra —no hay columna ni en el
  // catálogo ni en el diario—, así que no se puede cuadrar como los
  // otros tres. Lo que sí se puede es escribir los planes con ella.
  //
  // Y hace falta decirlo porque las demás reglas empujan en contra:
  // cuadrar proteína alta y calorías justas lleva derecho a pollo,
  // claras y arroz, que no tienen nada.
  const i = TS.indexOf("if (accion === 'plan')");
  const p = TS.slice(i, TS.indexOf('finalMessage', i))
              .split('\n').filter((l) => l.trim().indexOf('//') !== 0).join('\n')
              .replace(/`\s*\+\s*`/g, '').replace(/\s+/g, ' ');

  ok(/entre 25 y 30 g/.test(p), 'dice cuánta: 25 a 30 g al día');
  ok(/al menos DOS frutas enteras/.test(p), 'y de dónde: dos frutas enteras');
  ok(/no en jugo: el jugo pierde la fibra y deja el azúcar/.test(p),
     'entera y no en jugo, que es la trampa que parece sana');
  ok(/frijoles y lentejas/.test(p) && /avena/.test(p) && /chía/.test(p),
     'con la lista de lo que más tiene');
  ok(/verdura en la comida y en la cena/.test(p), 'y verdura en los dos platos');
}

console.log('\n7. SOLO LO QUE EL MODELO NO PUEDE SABER');
{
  // ESTO NO ES UNA OPTIMIZACIÓN. Mandándole los 385 se murió: el 15 de
  // diciembre arrancó a las 09:51:03 y la mataron a las 09:53:33 —ciento
  // cincuenta segundos clavados, el límite exacto— sin devolver nada, y
  // al teléfono le llegó «Failed to fetch».
  //
  // Y no fue el tamaño: fueron los 222 alimentos genéricos. Pollo,
  // espinaca, arroz. El modelo se los sabe, así que ponérselos delante
  // no le enseña nada y le da 385 cosas que casar antes de escribir la
  // primera comida.
  const f = trozo('async function comidasQueLaAppConoce(');
  ok(/\.in\('categoria', \['otros', 'panes'\]\)/.test(f),
     'solo los platillos a mano y los productos de marca', f.slice(0, 200));
  ok(!/limit\(600\)/.test(f), 'y no los 385 que lo mataron');

  // Y UN TOPE DURO. Lo que pasó se paga en el armado entero y no avisa.
  const b = baseFalsa(
    Array.from({ length: 500 }, (_, i) => ({
      nombre: 'Platillo numero ' + i + ' con nombre largo de verdad',
      categoria: 'otros', estado: 'unico', kcal: 200, proteina: 10,
      carbos: 20, grasas: 8, porcion: '1 plato', porcion_g: 250,
    })), []);
  const largo = await comidasQueLaAppConoce(b, 'x');
  ok(largo.length <= 14200,
     'con trescientos platillos más, la lista se corta en vez de matar el armado',
     'salieron ' + largo.length + ' caracteres');
  ok(/se corta aquí para no quedarnos sin tiempo/.test(largo),
     'y se dice que se cortó, en vez de fingir que es todo');
}

console.log('\n8. LA HOJA NO ES UNA SUGERENCIA');
{
  // EL 15 DE DICIEMBRE NO LA OBEDECIÓ, Y CON RAZÓN.
  //  La nota decía «Proteína en polvo: 1 medida al día» y de los seis
  //  días que armó, en CERO la puso. No desobedeció: llegaba precedida
  //  de «Ten en cuenta:», que es un consejo, y la regla del polvo decía
  //  «úsala SOLO si te lo piden», que es un permiso. Nadie le dijo nunca
  //  que fuera obligatoria.
  //
  //  Y eso vacía la hoja entera: contestar cuatro preguntas antes de
  //  gastar siete pesos no sirve de nada si las respuestas son opcionales.
  const i = TS.indexOf("if (accion === 'plan')");
  const bruto = TS.slice(i, TS.indexOf('finalMessage', i));
  const p = bruto.split('\n').filter((l) => l.trim().indexOf('//') !== 0)
                 .join('\n').replace(/`\s*\+\s*`/g, '').replace(/\s+/g, ' ');

  // SOLO EN LA RAMA QUE ESCRIBE. La otra es la de COPIAR un plan a otra
  // persona: ahí las comidas ya están decididas y solo se reescalan las
  // cantidades, así que la nota no manda nada y sigue como estaba.
  const escribe = bruto.slice(bruto.indexOf('El resto de su semana YA ESTÁ') - 2500);
  ok(!/Ten en cuenta: \$\{gustos\}/.test(escribe),
     'la nota ya no llega como un consejo donde se escribe la comida',
     (escribe.match(/Ten en cuenta[^\n]*/) || [''])[0]);
  ok(/LO QUE TE PIDEN PARA ESTE PLAN, y no es opcional/.test(p),
     'sino como lo que se pide, y no opcional');
  ok(/se cumplen TODOS LOS DÍAS que escribas/.test(p),
     'todos los días, no el primero que le cuadre');
  ok(/«Proteína en polvo:».*«Cocina:».*«Come fuera:».*«Evitar:»/.test(p),
     'y se le dicen las cuatro etiquetas, que es como las reconoce');

  // Y EL POLVO, OBLIGATORIO CUANDO SE PIDE. «Solo si te lo piden» es un
  // permiso; hacía falta la otra mitad.
  ok(/si TE LA PIDEN, va TODOS LOS DÍAS y en la cantidad que digan/.test(p),
     'el polvo va todos los días cuando se pide');
  ok(/los siete días llevan sus 30 g de polvo/.test(p),
     'con el ejemplo, que es como se copia');

  // Y EL YOGUR, CONTADO. El miércoles salió con yogur en el desayuno
  // —305 g, de plato— y otra vez en el snack.
  ok(/CUÉNTALOS antes de dar el día por bueno/.test(p),
     'los yogures se cuentan antes de dar el día por bueno');
  ok(/nunca 300 g de yogur como plato de desayuno/.test(p),
     'y el caso que pasó, dicho con su número');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
