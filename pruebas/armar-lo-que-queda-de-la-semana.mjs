// ARMAR LO QUE QUEDA DE LA SEMANA, CON LAS CALORÍAS QUE CIERRAN LA SEMANA.
//
//  El fallo que esto arregla: la app compensaba EL NÚMERO y no LA COMIDA.
//  El anillo del Diario decía «hoy te tocan 1.797» y el plan, en la pestaña
//  de al lado, seguía diciendo «160 g de pollo, 220 g de arroz» —que son
//  2.047—. Las dos mitades de la app contradiciéndose. Quien seguía el
//  plan no compensaba nada, y quien hacía caso al número tenía que
//  traducirlo a comida él solo.
//
//  Y de paso armaba SIEMPRE los siete días. A mitad de semana eso es pagar
//  por reescribir el lunes y el martes, que ya te comiste.
//
//  Tres cosas se prueban aquí:
//    1. que la cuenta vive en UN solo sitio y las dos mitades la leen,
//    2. que solo se arman los días que quedan, y por fecha —no contando
//       posiciones desde el lunes, que el ancla no siempre es lunes—,
//    3. que no se compensa sobre un diario con huecos sin avisar antes.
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

// ------------------------------------------------------------------
console.log('1. LOS DÍAS QUE QUEDAN SALEN DE LA FECHA, NO DE CONTAR');
{
  const hacer = (ancla, hoy) => new Function(`
    var anclaSemana = new Date('${ancla}T00:00:00');
    var HOY = new Date('${hoy}T00:00:00');
    var DIAS_SEMANA = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
    var NOMBRE_DIA = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
    ${fn('function diasQueQuedan(')}
    return diasQueQuedan();`)();

  const lunes = hacer('2026-12-14', '2026-12-14');
  ok(lunes.length === 7 && lunes[0] === 'Lunes' && lunes[6] === 'Domingo',
     'en lunes son los siete, o sea lo de siempre', lunes.join(', '));

  const mi = hacer('2026-12-14', '2026-12-16');
  ok(mi.length === 5 && mi[0] === 'Miércoles' && mi[4] === 'Domingo',
     'un miércoles son cinco, de Miércoles a Domingo', mi.join(', '));

  const dom = hacer('2026-12-14', '2026-12-20');
  ok(dom.length === 1 && dom[0] === 'Domingo', 'el domingo queda uno', dom.join(', '));

  // EL QUE IMPORTA. Con el ancla en miércoles, contar posiciones desde
  // DIAS_SEMANA[0] daría 'Lunes' para el primer día y el plan se
  // escribiría entero en los días equivocados.
  const raro = hacer('2026-12-16', '2026-12-18');
  ok(raro[0] === 'Viernes',
     'con el ancla en miércoles, el viernes se llama Viernes', raro.join(', '));
  ok(raro.length === 5, 'y quedan cinco, hasta el martes siguiente', raro.join(', '));

  // Y LA RED. Si el ancla se quedó atrás —la semana no se ha cerrado
  // todavía, que pasa cuando no se abre la app en días— `out` sale VACÍO y
  // sin red no se armaría ningún día: el botón daría la vuelta entera sin
  // escribir nada y sin decir por qué. Mejor los siete.
  const vieja = hacer('2026-12-07', '2026-12-20');
  ok(vieja.length === 7, 'con el ancla atrasada se arman los siete, no cero',
     vieja.length + ' días');
}

// ------------------------------------------------------------------
console.log('\n2. LOS HUECOS DE LA SEMANA, CON SU SEMANA DE VERDAD');
{
  // 7-dic: el martes se quedó en 265 cal. Medio basal suyo son 869.
  const hacer = (reg, suelo) => new Function(`
    var anclaSemana = new Date('2026-12-07T00:00:00');
    var HOY = new Date('2026-12-11T00:00:00');
    var NOMBRE_DIA = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
    var REGISTRO = ${JSON.stringify(reg)};
    function iso(d){ return d.toISOString().slice(0,10); }
    function calDe(m){ return m.P*4 + m.C*4 + m.G*9; }
    function sueloDeDiaCreible(){ return ${suelo}; }
    ${fn('function huecosDeLaSemana(')}
    return huecosDeLaSemana();`)();

  const suya = {
    '2026-12-07': { P:170, C:220, G:70 },
    '2026-12-08': { P:20,  C:30,  G:7  },   // 265 cal: el día a medio apuntar
    '2026-12-09': { P:160, C:210, G:65 },
    '2026-12-10': { P:175, C:230, G:72 },
  };
  const h = hacer(suya, 869);
  ok(h.length === 1 && h[0] === 'Martes',
     'caza el martes de 265 cal y nada más', h.join(', ') || '(ninguno)');

  const falta = Object.assign({}, suya); delete falta['2026-12-09'];
  const h2 = hacer(falta, 869);
  ok(h2.length === 2 && h2.indexOf('Miércoles') >= 0,
     'un día SIN APUNTAR también es un hueco', h2.join(', '));

  const limpia = Object.assign({}, suya, { '2026-12-08': { P:150, C:200, G:60 } });
  ok(hacer(limpia, 869).length === 0,
     'y una semana apuntada entera no tiene huecos');

  // Sin datos personales no hay basal, y sin basal no hay listón: ahí solo
  // cuentan los días que faltan del todo. Inventar un listón descartaría
  // días buenos de quien no ha puesto su edad.
  const h3 = hacer(suya, 0);
  ok(h3.length === 0, 'sin basal no se juzga a nadie por lo bajo', h3.join(', '));

  // PERO UN DÍA QUE NO ESTÁ SIGUE SIENDO UN HUECO, haya basal o no. No es
  // un juicio sobre si comió poco: es que no hay NADA con lo que repartir.
  const h4 = hacer(falta, 0);
  ok(h4.length === 1 && h4[0] === 'Miércoles',
     'y aun sin basal, el día que falta del todo sí se canta', h4.join(', ') || '(ninguno)');
}

// ------------------------------------------------------------------
console.log('\n2b. Y EL GUARDIA SE EJECUTA, NO SE LEE');
{
  // `arrancar` es la puerta: con huecos pregunta, sin huecos tira directo.
  // Se saca de app.js y se corre con dobles, que es la única forma de que
  // una prueba note si alguien quita el `if`.
  const correr = (huecos, responde) => {
    const pasos = [];
    return new Function('huecos', 'responde', 'pasos', `
      var siguiente = function(){ pasos.push('armo'); return Promise.resolve(); };
      var preguntar = function(t1, t2){
        pasos.push('pregunto');
        pasos.push(t1);
        return Promise.resolve(responde);
      };
      ${fn('var arrancar = function(')}
      return arrancar().then(function(r){ return { pasos: pasos, r: r }; });`)(huecos, responde, pasos);
  };

  const a = await correr([], true);
  ok(a.pasos.join() === 'armo', 'sin huecos arma sin preguntar', a.pasos.join());

  const b = await correr(['Martes'], true);
  ok(b.pasos[0] === 'pregunto', 'CON huecos pregunta antes', b.pasos.join());
  ok(b.pasos[1] === 'El Martes está sin apuntar',
     'y dice qué día, por su nombre', b.pasos[1]);
  ok(b.pasos.indexOf('armo') > 0, 'y si dice que sí, arma', b.pasos.join());

  const c = await correr(['Martes', 'Jueves'], false);
  ok(c.pasos[1] === 'Hay 2 días sin apuntar', 'con dos, los cuenta', c.pasos[1]);
  ok(c.pasos.indexOf('armo') < 0, 'y si dice que no, NO ARMA', c.pasos.join());
  ok(c.r === 'cancelado', 'y lo dice para que no salga el toast de listo', String(c.r));
}

// ------------------------------------------------------------------
console.log('\n3. LA CUENTA ESTÁ EN UN SOLO SITIO Y LAS DOS MITADES LA LEEN');
{
  ok(/function metaCompensada\(P, C, G\)\{/.test(APP.replace(/\r/g, '')),
     '`metaCompensada` existe y recibe los tres macros');

  const am = fn('function actualizarMetas(');
  ok(/metaCompensada\(P, C, G\)/.test(am),
     'el Diario la usa en vez de llevar su copia');
  ok(!/var diasCuenta = diasUsados \+ diasRestantes/.test(am),
     'y ya no tiene la cuenta dentro', 'sigue ahí dentro');

  const gp = fn('function generarPlan(');
  ok(/metaCompensada\(p\.goal_protein_g/.test(gp),
     'y el plan la usa también: una cuenta, dos lectores');
  ok(/base\.proteina = Math\.round\(mc\.meta\.P\)/.test(gp),
     'y le manda a la IA los macros compensados');
  ok(/aArmar = diasQueQuedan\(\)/.test(gp),
     'y arma solo los días que quedan');
  // Y que los viajes salgan de ESA lista. Elegir los días y luego partir
  // `DIAS_SEMANA` de todas formas dejaría la elección de adorno.
  ok(/trozos\.push\(aArmar\.slice\(ti, ti \+ 2\)\)/.test(gp),
     'y los viajes se parten de esa lista, no de los siete fijos');
  // DE DOS. Siete de una sentada murieron a los 150 s y dos por viaje
  // a los 120, pero eso se midió con el catálogo escrito largo. Ahora
  // ocupa un 45% menos —9.128 caracteres a 4.992, mismos 163
  // alimentos— y además cada viaje gasta UNA de las 15 consultas del
  // día: de uno en uno, una semana se come 6 o 7.
  ok(!/ti \+ 4\)/.test(gp), 'y de dos en dos, que cuatro no caben');
  ok(!/DIAS_SEMANA\.slice\(0, 4\)/.test(gp),
     'y ya no queda el reparto fijo de cuatro y tres');
  ok(/quien === sesion\.user\.id/.test(gp),
     'SOLO en el plan de uno mismo: el diario cargado es el del que entró');
  ok(/huecos = compensa \? huecosDeLaSemana\(\) : \[\]/.test(gp),
     'y antes de gastar, mira si hay huecos');
  ok(/'cancelado'/.test(gp) && /si \? siguiente\(\) : 'cancelado'/.test(gp),
     'y si dice que no, no arma nada');
}

// ------------------------------------------------------------------
console.log('\n4. EL OBJETIVO GUARDADO SIGUE SIENDO LA META BASE');
{
  // Si se guardara la compensada, `planDesfasado` compararía 1.797 contra
  // 2.047 —un 12%— y avisaría TODOS LOS DÍAS de que el plan está viejo.
  // Cuando no lo está: está compensado a propósito.
  ok(/cal_objetivo: planMetaCal \|\| null/.test(APP),
     'se guarda `planMetaCal`, que sale del perfil');
  const gp = fn('function generarPlan(');
  ok(!/planMetaCal\s*=/.test(gp),
     'y armar el plan no lo toca', 'generarPlan le asigna algo');
}

// ------------------------------------------------------------------
console.log('\n5. Y EL ICONO DEL BOTÓN YA NO SE BORRA');
{
  // `textContent = x` reemplaza TODOS los hijos, <svg> incluido. El botón
  // es `<button><svg/>Armar la semana</button>`, así que armar una vez se
  // llevaba la chispa por delante hasta recargar.
  const gp = fn('function generarPlan(');
  ok(!/btn\.textContent =/.test(gp),
     'generarPlan ya no pisa el contenido del botón',
     (gp.match(/btn\.textContent =.*/g) || []).join(' | '));
  ok((gp.match(/textoDeBoton\(btn/g) || []).length === 3,
     'los tres sitios usan el nodo de texto',
     'hay ' + (gp.match(/textoDeBoton\(btn/g) || []).length);
}

ok(/if\(!huecos\.length\) return siguiente\(\);/.test(APP.replace(/\r/g, '')),
   'y la puerta sigue siendo un `if`, no un paso de largo');


// ------------------------------------------------------------------
console.log('\n6. Y NINGÚN BOTÓN CON ICONO SE LO DEJA BORRAR');
{
  // El fallo del <svg> no era solo del botón de armar. Se buscaron todos
  // los `<button id="x"><svg>` del index y se miró cuál recibía
  // `textContent = algo`. Salieron cuatro: los dos de armar, el de copiar
  // un plan y el de analizar una foto.
  //
  //  Esta prueba es la que impide que vuelva a pasar con el quinto. No
  //  comprueba los cuatro de memoria: LEE EL INDEX, saca los botones que
  //  empiezan por <svg> y exige que a ninguno se le escriba el texto a lo
  //  bruto. Un botón nuevo con icono entra solo en la lista.
  const HTML = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const conIcono = [...HTML.matchAll(/<button[^>]*id="([a-zA-Z0-9_]+)"[^>]*>\s*<svg/g)]
    .map((m) => m[1]);
  ok(conIcono.length >= 4, 'se encuentran los botones con icono en el index',
     conIcono.join(', '));

  // Por id directo.
  const porId = conIcono.filter((id) =>
    new RegExp("getElementById\\('" + id + "'\\)\\.textContent\\s*=").test(APP));
  ok(porId.length === 0, 'a ninguno se le escribe `textContent` por su id',
     porId.join(', '));

  // Y por variable: los sitios donde se guarda el botón en una variable y
  // luego se le pisa el texto. Se mira la función entera de cada uno.
  const sospechas = [];
  for (const id of conIcono) {
    const re = new RegExp("(?:var|const|let)\\s+(\\w+)\\s*=\\s*(?:document\\.)?getElementById\\('" + id + "'\\)", 'g');
    for (const m of APP.matchAll(re)) {
      const trozo = APP.slice(m.index, m.index + 3000);
      if (new RegExp("\\b" + m[1] + "\\.textContent\\s*=").test(trozo))
        sospechas.push(id + ' (' + m[1] + ')');
    }
  }
  ok(sospechas.length === 0,
     'ni guardándolo en una variable y pisándolo después',
     sospechas.join(', '));

  // Y EL CASO QUE SE ESCAPÓ A LAS DOS DE ARRIBA. `fcAnalizar` coge su
  // botón con `var btn = this` dentro del manejador, no con un
  // `getElementById`, así que un barrido por variables declaradas no lo
  // veía. Lo cazó una mutación, no el ojo.
  //
  //  Así que esto mira LA ZONA de cada botón con icono: desde donde se le
  //  nombra, unas líneas de código, buscando cualquier `.textContent =`
  //  sobre `btn`, `b` o `this`. Más amplio de la cuenta a propósito: es un
  //  guardia, y prefiere molestar a dejar pasar.
  const crudas = [];
  for (const id of conIcono) {
    for (const m of APP.matchAll(new RegExp("'" + id + "'", 'g'))) {
      const zona = APP.slice(m.index, m.index + 2500);
      const mal = zona.match(/\b(?:btn|b|this)\.textContent\s*=/);
      if (mal) crudas.push(id + ': ' + mal[0]);
    }
  }
  ok(crudas.length === 0,
     'ni cogiéndolo con `this` dentro del manejador',
     crudas.join(' | '));
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
