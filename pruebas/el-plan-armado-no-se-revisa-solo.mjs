// LA COMPROBACIÓN DEL EDITOR, CONTRA LO QUE SE LE PIDIÓ A LA IA.
//
//  El fallo, del 21-dic-2026: armar su propia semana a mitad de semana
//  compensa —la IA escribe para 1.700 porque es lo que le queda— pero el
//  editor comparaba contra las calorías de su PERFIL, 1.940. Resultado:
//
//      «Jueves suma 1.700 cal de 1.940 · se pasa del 5%, revísalo»
//
//  en rojo, sobre un plan escrito exactamente como se pidió. La app
//  mandaba a revisar lo único que estaba bien, y encima en la mitad de la
//  app que SÍ compensa: justo lo que se había arreglado.
//
//  No vale con cambiar `cal_objetivo` a la compensada. De esa columna vive
//  `planDesfasado`, que contesta OTRA pregunta —«¿le movió el cierre del
//  lunes las calorías desde que esto se escribió?»— y para eso el número
//  bueno es el del perfil. Dos preguntas, dos números: `planCalArmada`.
import { readFileSync } from 'fs';

const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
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

// `pintarSumaDelDia` DE VERDAD, con las cuatro comidas del jueves puestas.
// `perfil` son sus macros; `armada`, las calorías con las que se armó
// (null = plan traído de la base, no armado en esta sesión).
function correr({ perfil, armada, suma, comidas = 4, conCuenta = 4 }) {
  const trozo = Math.floor(suma / conCuenta);
  const kcal = {};
  for (let i = 0; i < conCuenta; i++) {
    kcal['Jueves|' + ['Desayuno','Comida','Cena','Snack'][i]] =
      i === conCuenta - 1 ? suma - trozo * (conCuenta - 1) : trozo;
  }
  return new Function('KCAL', `
    var caja = { hidden:false, className:'', textContent:'' };
    var document = { getElementById: function(){ return caja; } };
    function mil(n){ return String(Math.round(n)); }
    function clavePlan(dia, momento){ return (dia || '') + '|' + momento; }
    var planDia = 'Jueves';
    var planMetaCal = ${perfil === null ? 'null' : perfil};
    var planCalArmada = ${armada === null || armada === undefined ? 'null' : armada};
    var planKcal = KCAL;
    var planComidas = ${JSON.stringify(
      ['Desayuno','Comida','Cena','Snack'].slice(0, comidas)
        .map((m) => ({ dia: 'Jueves', momento: m, texto: 'algo de comer' })))};
    ${fn('function pintarSumaDelDia(')}
    pintarSumaDelDia();
    return caja;`)(kcal);
}

// ------------------------------------------------------------------
console.log('1. UN PLAN COMPENSADO NO SE MANDA A REVISAR');
{
  // EL FALLO, EXACTO. Perfil 1.940, armado compensado a 1.700, y la IA
  // clavó las 1.700 que se le pidieron.
  const r = correr({ perfil: 1940, armada: 1700, suma: 1700 });
  ok(!/revísalo/.test(r.textContent),
     'armado para 1.700 y escrito a 1.700: no dice «revísalo»',
     r.textContent);
  ok(!/\bfuera\b/.test(r.className),
     'ni se pinta en rojo', r.className);
  ok(/cuadra/.test(r.textContent), 'dice que cuadra', r.textContent);

  // Y SE EXPLICA DE DÓNDE SALE EL NÚMERO. «1.700 de 1.700» con un perfil
  // que dice 1.940 parece un fallo de la app si no se cuenta.
  ok(/queda de la semana/.test(r.textContent),
     'y dice que ese número es lo que le queda de la semana',
     r.textContent);
}

// ------------------------------------------------------------------
console.log('\n2. PERO SIGUE AVISANDO CUANDO LA IA SE PASA DE VERDAD');
{
  // Se le pidieron 1.700 y escribió 2.100: eso SÍ hay que revisarlo. Ojo
  // al detalle: 2.100 está a menos del 5% de las 1.940 del perfil, así que
  // comparando contra el perfil este fallo pasaba desapercibido. Comparar
  // contra lo pedido no solo quita un falso aviso: añade uno de verdad.
  const r = correr({ perfil: 1940, armada: 1700, suma: 2100 });
  ok(/revísalo/.test(r.textContent),
     'armado para 1.700 y escrito a 2.100: manda a revisarlo',
     r.textContent);
  ok(/fuera/.test(r.className), 'y en rojo', r.className);

  const corto = correr({ perfil: 1940, armada: 1700, suma: 1200 });
  ok(/revísalo/.test(corto.textContent),
     'y también si se queda muy corto', corto.textContent);

  // Dentro del 5% de lo pedido, callado.
  const justo = correr({ perfil: 1940, armada: 1700, suma: 1770 });
  ok(/cuadra/.test(justo.textContent),
     'un 4% de diferencia entra en el margen del prompt', justo.textContent);

  // EL QUE SEPARA DIVIDIR POR UNO O POR OTRO. 1.790 sobre lo pedido es un
  // 5,3% —fuera—; sobre el perfil de 1.940 es un 4,6% —dentro—. Sin este
  // caso, medir el margen contra el perfil da el mismo veredicto en todos
  // los demas y el fallo pasa.
  const filo = correr({ perfil: 1940, armada: 1700, suma: 1790 });
  ok(/revísalo/.test(filo.textContent),
     'el margen se mide sobre lo PEDIDO: 1.790 de 1.700 es un 5,3% y se revisa',
     filo.textContent);
}

// ------------------------------------------------------------------
console.log('\n3. SIN COMPENSAR, TODO SIGUE COMO ESTABA');
{
  // Lunes: armar la semana entera no compensa nada, lo armado == el perfil.
  const r = correr({ perfil: 1940, armada: 1940, suma: 1940 });
  ok(/cuadra/.test(r.textContent) && !/queda de la semana/.test(r.textContent),
     'armado sin compensar: cuadra y no habla de la semana',
     r.textContent);

  // Un plan traído de la base, no armado aquí: no se sabe con qué se
  // escribió, así que se compara con el perfil, como siempre.
  const base = correr({ perfil: 1940, armada: null, suma: 1940 });
  ok(/cuadra/.test(base.textContent),
     'un plan de la base se compara contra el perfil', base.textContent);
  const viejo = correr({ perfil: 1940, armada: null, suma: 1700 });
  ok(/revísalo/.test(viejo.textContent),
     'y ahí 1.700 contra 1.940 sí se revisa: es lo único que se sabe',
     viejo.textContent);
}

// ------------------------------------------------------------------
console.log('\n4. LO QUE NO DEBE CAMBIAR');
{
  // Sin macros no hay con qué comparar, armado o no.
  const nada = correr({ perfil: null, armada: null, suma: 1940 });
  ok(nada.hidden === true, 'sin macros, la fila se esconde');

  // Pero si se armó en esta sesión, SÍ hay con qué comparar aunque el
  // perfil no se haya leído todavía.
  const soloArmada = correr({ perfil: null, armada: 1700, suma: 1700 });
  ok(soloArmada.hidden === false && /cuadra/.test(soloArmada.textContent),
     'con lo armado basta, aunque no haya perfil', soloArmada.textContent);

  // Comidas escritas a mano: ni se compara, se dice cuántas no se cuentan.
  const aMano = correr({ perfil: 1940, armada: 1700, suma: 1275, conCuenta: 3 });
  ok(/no se cuenta/.test(aMano.textContent) && !/revísalo/.test(aMano.textContent),
     'con una comida escrita a mano no se compara: se avisa',
     aMano.textContent);
}

// ------------------------------------------------------------------
console.log('\n5. Y `cal_objetivo` SIGUE SIENDO LA DEL PERFIL');
{
  // La trampa en la que casi caigo: guardar ahí la compensada haría que
  // `planDesfasado` leyera 1.700 contra un perfil de 1.940 y gritara
  // «desfasado» en un plan recién escrito.
  // Lo escriben dos sitios: el editor y «Ajustar porciones». Los dos, la del perfil.
  const cuerpo = APP.slice(APP.indexOf('cal_objetivo: planMetaCal'));
  ok((APP.match(/cal_objetivo:/g) || []).length === 2 && /cal_objetivo: a\.meta \}/.test(APP) &&
     /meta = Math\.round\(calDe\(metasVigentes\)\);\n    boton/.test(APP.replace(/\r/g, '')),
     '«Ajustar porciones» también apunta la del perfil');
  ok(/cal_objetivo:\s*planMetaCal\s*\|\|\s*null/.test(cuerpo.slice(0, 80)),
     'la columna guarda la de perfil, no la compensada',
     cuerpo.slice(0, 60));

  const desf = new Function(`${fn('function planDesfasado(')}
    return planDesfasado({ cal_objetivo: 1940 }, 1940);`)();
  ok(desf === null,
     'así un plan compensado recién escrito no sale como desfasado');
}

console.log('\n6. Y EL CAMINO DE ARMAR LO APUNTA DE VERDAD');
{
  // LOS TRES SITIOS QUE LO ESCRIBEN, EJECUTADOS. Las pruebas de arriba
  // montan `pintarSumaDelDia` a mano, asi que ninguna pasa por el codigo
  // que RELLENA `planCalArmada`. Sin esto, quitar cualquiera de las tres
  // asignaciones deja las pruebas en verde y el fallo vuelve entero.
  const trozo = (desde, hasta) => {
    const i = APP.indexOf(desde);
    if (i < 0) throw new Error('no esta: ' + desde);
    const j = APP.indexOf(hasta, i);
    if (j < 0) throw new Error('sin fin: ' + hasta);
    return APP.slice(i, j);
  };

  // --- al compensar su propia semana ---
  const compensar = new Function('metaCompensada', `
    var planCalArmada = 'sin tocar';
    var DIAS_SEMANA = ['Lunes','Martes','Miercoles','Jueves','Viernes','Sabado','Domingo'];
    var sesion = { user: { id: 'yo' } };
    var quien = 'yo';
    var cal = 1940;
    var p = { goal_protein_g: 150, goal_carbs_g: 200, goal_fat_g: 60 };
    var base = { calorias: cal, proteina: p.goal_protein_g,
                 carbos: p.goal_carbs_g, grasas: p.goal_fat_g };
    function calDe(m){ return m.P*4 + m.C*4 + m.G*9; }
    function diasQueQuedan(){ return ['Jueves','Viernes','Sabado','Domingo']; }
    ${trozo('var aArmar = DIAS_SEMANA.slice();', '// ---- LA SEMANA, EN DOS VIAJES ----')}
    return { armada: planCalArmada, base: base.calorias,
             dias: aArmar.length, compensa: !!compensa };`);

  const comp = compensar(() => ({ meta: { P: 150, C: 150, G: 45 } }));   // 1.605
  ok(comp.compensa && comp.base === 1605,
     'compensando, a la IA se le piden las 1.605 que quedan',
     JSON.stringify(comp));
  ok(comp.armada === comp.base,
     'y se apunta ESO, no las 1.940 del perfil',
     'apuntó ' + comp.armada + ' y pidió ' + comp.base);
  ok(comp.dias === 4, 'y solo los cuatro dias que quedan', String(comp.dias));

  // Si la compensada coincide con el perfil no hay nada que compensar, y lo
  // apuntado de antes —la de perfil— sigue valiendo.
  const igual = compensar(() => ({ meta: { P: 150, C: 200, G: 60 } }));   // 1.940
  ok(!igual.compensa, 'si coincide con el perfil, no se toca nada');

  // --- el ramal de un solo dia, que se va por un `return` ---
  const unDia = APP.indexOf('planCalArmada = base.calorias;');
  const elReturn = APP.indexOf('if(!semana) return iaLlamar(base)');
  ok(unDia > 0 && elReturn > unDia && elReturn - unDia < 400,
     'el ramal de un solo dia tambien lo apunta: se escribe ANTES del `return`',
     'apunte en ' + unDia + ', `return` en ' + elReturn);

  // --- y se olvida al abrir el plan de otra persona ---
  const olvidar = new Function(`
    var planCalArmada = 1605;        // lo que quedo de armar el suyo
    var planMetaCal = 1940;
    var cliente = { metas: { P: 143, C: 145, G: 42 } };
    ${trozo('planMetaCal = cliente.metas', '// Las cuentas son de un plan concreto')}
    return { armada: planCalArmada, meta: planMetaCal };`)();
  ok(olvidar.armada === null,
     'abrir el plan de otra persona olvida con que se armo el anterior',
     'quedo ' + olvidar.armada + ': su plan se compararia contra las ' +
     'calorias\n         compensadas de otro');
  ok(olvidar.meta === 1530,
     'y toma las calorias de ESA persona', String(olvidar.meta));
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
