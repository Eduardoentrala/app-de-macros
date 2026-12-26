// La fecha de nacimiento no se ponía porque era un rollo ponerla.
//
// Era un `<input type="date">`. En el teléfono, la rueda abre en el año de
// HOY y hay que girarla hacia atrás una vez por cada año vivido: cincuenta
// y siete veces para alguien de 57. Resultado medido en la base de esta
// casa: de diez cuentas, CERO tenían fecha de nacimiento.
//
// Y eso no es un adorno. Sin fecha, la edad se teclea a mano — y una edad
// tecleada no envejece: se queda en la del día que alguien la escribió, y
// con ella se calculan las calorías para siempre.
//
// Ahora: el año se escribe (cuatro dígitos) y el día y el mes se eligen.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'cuenta.css'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// Saca una función de app.js contando llaves, que es como lo hacen las demás.
function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) return null;
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  return null;
}

// ------------------------------------------------------------------
console.log('\nLa pantalla ya no pide girar una rueda');
{
  ok(!/id="cumpleFecha"/.test(HTML),
     'se fue el `type="date"` del cumpleaños',
     'mientras siga ahí, el año se gira de uno en uno');
  ok(/id="cumpleDia"/.test(HTML) && /id="cumpleMes"/.test(HTML) &&
     /id="cumpleAnio"/.test(HTML), 'y están el día, el mes y el año');
  const anio = /<input id="cumpleAnio"[^>]*>/.exec(HTML);
  ok(anio && /inputmode="numeric"/.test(anio[0]),
     'el año se escribe con el teclado de números',
     'cuatro dígitos son cuatro toques; girar 57 años son 57');
  ok(/\.fecha-partes\{/.test(CSS), 'y tiene estilo propio, no hereda uno ajeno');
}

// ------------------------------------------------------------------
console.log('\nY la fecha se arma igual que la daba el campo de antes');
{
  const caja = new Function('document', 'MESES_LARGO', 'MI_PERFIL', 'toast', `
    var campos = {};
    ${fn('function diasDelMes(')}
    ${fn('function rehacerDiasCumple(')}
    ${fn('function prepararCumple(')}
    ${fn('function ponerCumple(')}
    ${fn('function leerCumple(')}
    return { poner: ponerCumple, leer: leerCumple, dias: diasDelMes,
             rehacer: rehacerDiasCumple };`);

  // Un DOM de mentira con lo justo: tres campos y sus opciones.
  const hacerDoc = () => {
    const el = (id) => ({
      id, value: '', options: [], innerHTML: '',
      set _html(v) {},
      addEventListener() {},
    });
    const campos = { cumpleDia: el('cumpleDia'), cumpleMes: el('cumpleMes'),
                     cumpleAnio: el('cumpleAnio') };
    // `innerHTML` de verdad: al escribirlo se cuentan las opciones, que es
    // lo que la prueba mira para saber cuántos días se ofrecen.
    ['cumpleDia', 'cumpleMes'].forEach((k) => {
      let html = '';
      Object.defineProperty(campos[k], 'innerHTML', {
        get: () => html,
        set: (v) => {
          html = v;
          campos[k].options = (v.match(/<option/g) || []);
        },
      });
    });
    return { getElementById: (id) => campos[id] || null, campos };
  };

  const MESES_LARGO = ['enero','febrero','marzo','abril','mayo','junio','julio',
                       'agosto','septiembre','octubre','noviembre','diciembre'];

  // --- Se abre con la fecha que ya tenía ---
  let doc = hacerDoc();
  let c = caja(doc, MESES_LARGO, null, () => {});
  c.poner('1969-03-14');
  ok(doc.campos.cumpleAnio.value === '1969' &&
     doc.campos.cumpleMes.value === '3' && doc.campos.cumpleDia.value === '14',
     'abrir con una fecha puesta la reparte en los tres campos',
     JSON.stringify([doc.campos.cumpleAnio.value, doc.campos.cumpleMes.value,
                     doc.campos.cumpleDia.value]));
  ok(c.leer() === '1969-03-14', 'y vuelve a salir idéntica', 'salió ' + c.leer());

  // --- Y se abre vacía sin inventar nada ---
  doc = hacerDoc(); c = caja(doc, MESES_LARGO, null, () => {});
  c.poner('');
  ok(c.leer() === '', 'sin fecha no se inventa ninguna', 'salió ' + c.leer());

  // --- Los meses, con su nombre entero y en mayúscula ---
  ok(/>Septiembre</.test(doc.campos.cumpleMes.innerHTML),
     'los meses salen con su nombre entero',
     '«sep» en una lista desplegada es ahorrar donde sobra sitio');
  ok(doc.campos.cumpleMes.options.length === 13,
     'los doce y el hueco de «Mes»', doc.campos.cumpleMes.options.length + ' opciones');

  // --- EL 31 DE FEBRERO NO SE PUEDE NI ELEGIR ---
  doc = hacerDoc(); c = caja(doc, MESES_LARGO, null, () => {});
  c.poner('1969-01-31');
  ok(doc.campos.cumpleDia.options.length === 32, 'enero ofrece 31 días',
     (doc.campos.cumpleDia.options.length - 1) + '');
  doc.campos.cumpleMes.value = '2';
  c.rehacer();
  ok(doc.campos.cumpleDia.options.length === 29, 'y febrero de 1969 solo 28',
     (doc.campos.cumpleDia.options.length - 1) + '');
  ok(doc.campos.cumpleDia.value === '28',
     'el 31 elegido en enero se cae al 28, no se queda en un día que no existe',
     'quedó en ' + doc.campos.cumpleDia.value);

  // --- Y el 29 de febrero, solo si toca ---
  ok(c.dias(2, 1968) === 29, '1968 fue bisiesto');
  ok(c.dias(2, 1969) === 28, 'y 1969 no');
  ok(c.dias(2, 1900) === 28, 'ni 1900, que es el siglo que no lo fue');
  ok(c.dias(2, 2000) === 29, 'pero 2000 sí');
}

// ------------------------------------------------------------------
console.log('\nY la pantalla ya no dice que esto no sirve para nada');
{
  const i = HTML.indexOf('¿Cuándo es tu cumpleaños?');
  const hoja = HTML.slice(i, i + 900);
  ok(!/No se usa para calcular nada/.test(hoja),
     'se fue el «no se usa para calcular nada»',
     'de esta fecha sale la edad, y la edad entra en la fórmula de las ' +
     'calorías:\n         decía lo contrario de lo que hace');
  ok(/edad/.test(hoja) && /calor/.test(hoja),
     'y ahora dice para qué sirve de verdad');
}

// ------------------------------------------------------------------
console.log('\nY una fecha a medias se dice, no se calla');
{
  const guardar = APP.slice(APP.indexOf("getElementById('cumpleGuardar')"));
  const hasta = guardar.slice(0, guardar.indexOf('\n  });'));
  ok(/leerCumple\(\)/.test(hasta), 'el guardado lee los tres campos');
  ok(/Falta el día, el mes o el año/.test(hasta),
     'y con uno vacío lo dice en vez de no hacer nada',
     'antes era un `return` mudo: el botón no respondía y nadie sabía por qué');
  ok(/anio < 1900/.test(hasta) && /v >= hoyISO/.test(hasta),
     'y se siguen rechazando el futuro y el siglo XIX');
}

// ------------------------------------------------------------------
console.log('\nY si la felicitación se cae, se puede volver a pedir');
{
  // `revisarCumple` DE VERDAD, sacada de app.js. La marca que evita
  // pedirla cuatro veces vive fuera de la función, así que se inyecta y
  // se lee de vuelta con dos funciones.
  const cab = '  function revisarCumple(){';
  const d = APP.slice(APP.indexOf(cab));
  const cuerpo = d.slice(0, d.indexOf('\n  }') + 4);

  const montar = (quePasa) => {
    const apuntados = [];
    const pedidas = [];
    const api = new Function(
      'sesion', 'MI_PERFIL', 'iaLlamar', 'mostrarCumple', 'apuntarFallo',
      'function iaEnPausa(){ return false; } var CUMPLE_PEDIDO = false;\n' + cuerpo +
      '\nreturn { revisar: revisarCumple, marca: function(){ return CUMPLE_PEDIDO; } };'
    )(
      { user: { id: 'u1' } },
      { nacimiento: '1990-12-19' },
      (c) => { pedidas.push(c); return quePasa(); },
      () => {},
      (d, e) => apuntados.push(d)
    );
    return { api, apuntados, pedidas };
  };

  // 1) Cuando va bien, no se pide dos veces. Esto es lo que la marca
  //    está ahí para impedir y no se puede romper al arreglar lo otro.
  {
    const m = montar(() => Promise.resolve({ estado: 'ok', anio: 2026, mensaje: 'felicidades' }));
    m.api.revisar();
    m.api.revisar();
    await new Promise((r) => setTimeout(r, 30));
    m.api.revisar();
    ok(m.pedidas.length === 1,
       'cuando llega bien, se pide UNA vez', 'se pidió ' + m.pedidas.length);
  }

  // 2) Cuando se cae, se puede volver a pedir. Era el fallo: la marca se
  //    quedaba puesta y en toda la sesión no se volvía a intentar. Con la
  //    ventana de cuatro días, unos cuantos cortes de red seguidos dejan
  //    a alguien sin su felicitación —y del año que viene no se entera
  //    nadie, porque esto es callado a propósito—.
  {
    const m = montar(() => Promise.reject(new Error('Load failed')));
    m.api.revisar();
    await new Promise((r) => setTimeout(r, 30));
    ok(m.apuntados.length === 1 && m.apuntados[0] === 'cumple',
       'el corte de red queda apuntado', JSON.stringify(m.apuntados));
    ok(m.api.marca() === false,
       'y la marca se suelta, para poder volver a intentarlo',
       'sigue puesta: en toda la sesión ya no se pide');
    m.api.revisar();
    ok(m.pedidas.length === 2,
       'así que el siguiente intento SÍ pide', 'se pidió ' + m.pedidas.length);
  }

  // 3) Y si vuelve a caerse, se sigue pudiendo. Sin esto, soltar la marca
  //    una sola vez pasaría por bueno.
  {
    const m = montar(() => Promise.reject(new Error('Load failed')));
    m.api.revisar();
    await new Promise((r) => setTimeout(r, 30));
    m.api.revisar();
    await new Promise((r) => setTimeout(r, 30));
    m.api.revisar();
    ok(m.pedidas.length === 3,
       'y dos caídas seguidas tampoco lo cierran', 'se pidió ' + m.pedidas.length);
  }
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
