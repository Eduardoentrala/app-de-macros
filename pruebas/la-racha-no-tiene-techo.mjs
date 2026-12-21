// La racha se quedaba clavada en 61 días, y nadie lo habría visto nunca
// desde dentro de la app: el número sube, sube, y un día deja de subir.
//
// `calcularRacha` pasea hacia atrás por `REGISTRO`, y `REGISTRO` solo tiene
// lo que trajo `cargarDatos()`: los últimos 60 días. El comentario de
// `DIAS_ATRAS` decía «de sobra para la racha». No lo era. Con una racha
// perfecta de cinco meses lo correcto son 143 días y la app enseñaba 61.
//
// El arreglo no es cargar más diario —serían miles de filas en cada arranque
// para una cuenta que casi nadie necesita—. Es saber distinguir «ese día no
// comiste» de «ese día no se ha preguntado», y preguntar más atrás SOLO
// cuando la racha llega al borde.
//
// Aquí se ejecuta todo eso de verdad: el paseo, el estirado y la paginación.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra = '') => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// Las funciones de verdad, cortadas contando llaves.
function fn(firma) {
  const i = APP.indexOf(firma);
  if (i < 0) throw new Error('no está: ' + firma);
  let d = 0;
  for (let k = APP.indexOf('{', i); k < APP.length; k++) {
    if (APP[k] === '{') d++;
    else if (APP[k] === '}') { d--; if (!d) return APP.slice(i, k + 1); }
  }
  throw new Error('sin cerrar: ' + firma);
}

const FUENTE = [
  fn('  function hayApunte('),
  fn('  function paseoDeLaRacha('),
  fn('  function calcularRacha('),
  fn('  function estirarRacha('),
  fn('  function sbPaginado('),
].join('\n');

const isoDe = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
                     '-' + String(d.getDate()).padStart(2, '0');
const HOY = new Date(2026, 11, 21);                 // lunes 21 dic 2026
const dia = (n) => { const d = new Date(HOY); d.setDate(d.getDate() - n); return isoDe(d); };

// Monta el mundo con lo que se le diga y devuelve las funciones vivas.
function mundo({ registro = {}, respuestas = [], TOPE_FILAS_SB = 1000 } = {}) {
  const visto = { pedidos: [], pintados: 0 };
  const sbFetch = (ruta) => {
    visto.pedidos.push(ruta);
    const r = respuestas.shift();
    if (r instanceof Error) return Promise.reject(r);
    return Promise.resolve(r === undefined ? [] : r);
  };
  const caja = new Function('HOY', 'isoDe', 'REGISTRO', 'sesion', 'sbFetch', 'visto',
                            'BORDE', 'TOPE_FILAS_SB', `
    var DIAS_SUELTOS = {};
    var BORDE_DIARIO = BORDE;
    function pintarRacha(){ visto.pintados++; }
    ${FUENTE}
    return {
      racha: calcularRacha, paseo: paseoDeLaRacha, estirar: estirarRacha,
      paginar: sbPaginado,
      sueltos: function(){ return DIAS_SUELTOS; },
      borde: function(){ return BORDE_DIARIO; }
    };`);
  return { visto, api: caja(HOY, isoDe, registro, { user: { id: 'u1' } },
                            sbFetch, visto, dia(60), TOPE_FILAS_SB) };
}

// Un registro con los días `desde`..`hasta` atrás (0 = hoy), todos apuntados.
const seguidos = (desde, hasta) => {
  const R = {};
  for (let n = desde; n <= hasta; n++) R[dia(n)] = { P: 0, C: 0, G: 0, A: 0 };
  return R;
};

// ------------------------------------------------------------------
console.log('\nEl paseo dice cuántos días Y dónde se cortó');
{
  const { api } = mundo({ registro: seguidos(0, 4) });
  const p = api.paseo();
  ok(p.dias === 5, 'cinco días seguidos son cinco', 'dio ' + p.dias);
  ok(p.corte === dia(5), 'y el corte es el primer día sin apunte', 'dio ' + p.corte);
}
{
  // Sin nada hoy, se mide hasta ayer: empezar el día no te quita la racha.
  const { api } = mundo({ registro: seguidos(1, 5) });
  ok(api.racha() === 5, 'hoy todavía vacío no rompe nada', 'dio ' + api.racha());
}
{
  const { api } = mundo({ registro: {} });
  ok(api.racha() === 0, 'sin nada apuntado la racha es cero');
}

// ------------------------------------------------------------------
Promise.resolve().then(() => {
  console.log('\nUn corte DENTRO de la ventana no pregunta nada');
  const { api, visto } = mundo({ registro: seguidos(0, 10) });
  return api.estirar().then(() => {
    ok(visto.pedidos.length === 0, 'no se gasta ni una petición',
       'pidió: ' + JSON.stringify(visto.pedidos));
    ok(api.racha() === 11, 'y la racha es la que era', 'dio ' + api.racha());
  });
})

// ------------------------------------------------------------------
.then(() => {
  console.log('\nPero si llega al borde, pregunta más atrás');
  // Apuntado TODOS los días de la ventana (0..60) y treinta más por detrás.
  const atras = [];
  for (let n = 61; n <= 90; n++) atras.push({ entry_date: dia(n) });
  const { api, visto } = mundo({ registro: seguidos(0, 60), respuestas: [atras, []] });

  ok(api.racha() === 61, 'antes de preguntar enseña 61: el techo de siempre',
     'dio ' + api.racha());

  return api.estirar().then(() => {
    ok(visto.pedidos.length >= 1, 'se pregunta');
    ok(/select=entry_date&/.test(visto.pedidos[0]),
       'y se piden SOLO las fechas, no el diario entero',
       'pidió: ' + visto.pedidos[0]);
    ok(/order=entry_date\.desc/.test(visto.pedidos[0]),
       'de la más nueva a la más vieja, que es como se pasea');
    ok(/entry_date=lt\.' \+ hasta|entry_date=lt\./.test(visto.pedidos[0]),
       'y por debajo del borde, no desde el principio');
    ok(api.racha() === 91, 'y ahora la racha es la de verdad: 91',
       'dio ' + api.racha());
    ok(api.borde() === dia(90), 'el borde bajó hasta el día más viejo que llegó',
       'dio ' + api.borde());
    ok(visto.pintados >= 1, 'y se repinta, que si no el número no se mueve');
  });
})

// ------------------------------------------------------------------
.then(() => {
  // Aquí el tope de página baja a 30 para no montar listas de mil fechas.
  // Lo que importa es la REGLA, no el número: una página llena significa
  // «puede que haya más», y solo entonces se vuelve a preguntar.
  console.log('\nY sigue preguntando mientras la página venga LLENA');
  const v1 = [], v2 = [];
  for (let n = 61; n <= 90; n++) v1.push({ entry_date: dia(n) });   // 30: llena
  for (let n = 91; n <= 120; n++) v2.push({ entry_date: dia(n) });  // 30: llena
  const { api, visto } = mundo({ registro: seguidos(0, 60), respuestas: [v1, v2, []],
                                 TOPE_FILAS_SB: 30 });
  return api.estirar().then(() => {
    ok(visto.pedidos.length === 3, 'tres vueltas: dos con fruto y una que cierra',
       'fueron ' + visto.pedidos.length);
    ok(api.racha() === 121, 'y la racha llega a 121', 'dio ' + api.racha());
    ok(/limit=30/.test(visto.pedidos[0]), 'y el límite que pide es el mismo que compara',
       'si fueran dos números distintos, el día que uno cambie el otro se queda');
  });
})

// ------------------------------------------------------------------
.then(() => {
  // La otra mitad de la misma regla, y la que costaba una petición por
  // persona en cada arranque: media página significa que ya llegó TODO lo
  // que hay por debajo del borde. Preguntar otra vez solo sirve para que el
  // servidor repita lo mismo.
  console.log('\nPero media página significa que ya está todo');
  const v = [];
  for (let n = 61; n <= 80; n++) v.push({ entry_date: dia(n) });   // 20 de 30
  const { api, visto } = mundo({ registro: seguidos(0, 60), respuestas: [v, v, v],
                                 TOPE_FILAS_SB: 30 });
  return api.estirar().then(() => {
    ok(visto.pedidos.length === 1, 'una sola vuelta', 'fueron ' + visto.pedidos.length);
    ok(api.racha() === 81, 'y la racha es la de verdad igual', 'dio ' + api.racha());
  });
})

// ------------------------------------------------------------------
.then(() => {
  console.log('\nY para cuando debe parar');
  // 1) Encuentra el hueco de verdad y no pregunta más.
  const v = [];
  for (let n = 61; n <= 70; n++) v.push({ entry_date: dia(n) });   // y el 71 falta
  const a = mundo({ registro: seguidos(0, 60), respuestas: [v, v, v, v, v, v, v],
                   TOPE_FILAS_SB: 10 });   // 10 de 10: página LLENA
  return a.api.estirar().then(() => {
    // Página llena quiere decir «puede que haya más», así que vuelve a
    // preguntar una vez. La segunda respuesta no baja el borde y ahí se
    // acaba. Dos, y ni una más por muchas respuestas que quedaran.
    ok(a.visto.pedidos.length === 2, 'dos vueltas, no siete',
       'fueron ' + a.visto.pedidos.length);
    ok(a.api.racha() === 71, 'y la racha para en el hueco', 'dio ' + a.api.racha());

    // 2) Sin nada más atrás, tampoco insiste.
    const b = mundo({ registro: seguidos(0, 60), respuestas: [[], [], []] });
    return b.api.estirar().then(() => {
      ok(b.visto.pedidos.length === 1, 'si no hay nada más atrás, una y basta',
         'fueron ' + b.visto.pedidos.length);
      ok(b.api.racha() === 61, 'y se queda en lo que hay');

      // 3) Una respuesta que no mueve el borde no puede volverse un bucle.
      //    Esta es la que daría vueltas para siempre si faltara la guarda:
      //    el servidor contesta algo, pero nada por debajo del borde.
      const mismo = [{ entry_date: dia(60) }, { entry_date: dia(59) }];
      const c = mundo({ registro: seguidos(0, 60), TOPE_FILAS_SB: 2,
                        respuestas: [mismo, mismo, mismo, mismo, mismo, mismo, mismo, mismo] });
      return c.api.estirar().then(() => {
        ok(c.visto.pedidos.length === 1, 'una respuesta que no baja el borde corta el bucle',
           'fueron ' + c.visto.pedidos.length + ': sin la guarda esto no para nunca');

        // 4) Y aunque el borde bajara siempre, hay tope de vueltas.
        const infinito = [];
        for (let i = 0; i < 20; i++) {
          const pag = [];
          for (let n = 61 + i * 30; n <= 90 + i * 30; n++) pag.push({ entry_date: dia(n) });
          infinito.push(pag);
        }
        const d = mundo({ registro: seguidos(0, 60), respuestas: infinito,
                          TOPE_FILAS_SB: 30 });   // todas llenas: siempre hay más
        return d.api.estirar().then(() => {
          ok(d.visto.pedidos.length <= 6, 'nunca más de seis vueltas',
             'fueron ' + d.visto.pedidos.length);
        });
      });
    });
  });
})

// ------------------------------------------------------------------
.then(() => {
  console.log('\nUn fallo de red deja la racha como estaba, sin reventar');
  const { api } = mundo({ registro: seguidos(0, 60),
                          respuestas: [new Error('sin señal')] });
  return api.estirar().then(() => {
    ok(api.racha() === 61, 'se ve la racha corta, que es lo que ya había',
       'dio ' + api.racha());
  }, () => ok(false, 'no se propaga el fallo', 'la promesa salió rechazada'));
})

// ------------------------------------------------------------------
// LA OTRA MITAD: la base corta en mil filas y no lo dice. El diario se pide
// de más viejo a más nuevo, así que lo que se caería al llegar al tope son
// los días MÁS RECIENTES: la racha a cero y el día de hoy en blanco.
.then(() => {
  console.log('\nY el diario se pide por páginas');
  const pag = (n, cuantas) => Array.from({ length: cuantas }, (_, i) => ({ id: n + '-' + i }));
  const { api, visto } = mundo({ respuestas: [pag('a', 1000), pag('b', 1000), pag('c', 7)] });
  return api.paginar('/rest/v1/diary_entries?select=id').then((todas) => {
    ok(todas.length === 2007, 'las tres páginas llegan enteras', 'llegaron ' + todas.length);
    ok(visto.pedidos.length === 3, 'y en tres peticiones, no más',
       'fueron ' + visto.pedidos.length);
    ok(/offset=0/.test(visto.pedidos[0]) && /offset=1000/.test(visto.pedidos[1]) &&
       /offset=2000/.test(visto.pedidos[2]), 'cada una desde donde acabó la anterior',
       JSON.stringify(visto.pedidos));
    ok(todas[0].id === 'a-0' && todas[2006].id === 'c-6', 'y en orden, sin mezclarse');
  });
})
.then(() => {
  // La página justa: exactamente mil obliga a preguntar otra vez, porque
  // mil es indistinguible de «hay más». Menos de mil, no.
  const pag = (c) => Array.from({ length: c }, (_, i) => ({ id: i }));
  const a = mundo({ respuestas: [pag(999), pag(5)] });
  return a.api.paginar('/x?select=id').then((t) => {
    ok(t.length === 999 && a.visto.pedidos.length === 1,
       'con 999 no se pide una página de más', 'fueron ' + a.visto.pedidos.length);
    const b = mundo({ respuestas: [pag(1000), []] });
    return b.api.paginar('/x?select=id').then((t2) => {
      ok(t2.length === 1000 && b.visto.pedidos.length === 2,
         'con 1000 clavadas sí se vuelve a preguntar',
         'fueron ' + b.visto.pedidos.length + ': mil es indistinguible de «hay más»');
    });
  });
})
.then(() => {
  console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
  process.exit(fallan ? 1 : 0);
});
