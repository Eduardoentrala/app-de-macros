// Guardar la sesión dos veces no puede duplicar el volumen.
//
// `workout_sessions` no tiene nada que impida dos filas con la misma fecha,
// y «Guardar sesión» hacía un POST plano cada vez que se pulsaba. Los reps y
// los pesos NO se borran al guardar —solo se apagan las palomitas—, así que
// el segundo toque leía exactamente lo mismo y mandaba una fila idéntica.
//
// Contar las VECES ya está arreglado: se cuentan días. Pero el VOLUMEN suma
// todas las filas, y eso está bien —quien entrena dos veces de verdad hizo
// el doble de trabajo—. Con una fila duplicada por un doble toque, el
// volumen de ese día salía por dos, y de ahí sale la regla más cara del
// cierre: «peso plano y volumen SUBIENDO → está funcionando, no le toques
// nada». Un volumen inflado le dice a la IA que progresaste cuando no.
//
// LA CLAVE ESTÁ EN LA PROPIA FILA. Lleva `routine_day_id`: entrenar dos
// veces de verdad en un día son dos DÍAS DE RUTINA distintos —empuje por la
// mañana, tirón por la tarde—, y eso sigue siendo dos filas. Guardar el
// MISMO día de rutina dos veces en la misma fecha es el accidente, y esa
// segunda vez tiene que actualizar la primera, no añadirse.
//
// No hace falta tocar la base ni borrar nada de lo que ya hay: se mira si la
// fila existe y se actualiza. Y un candado mientras la petición está en el
// aire, porque dos toques seguidos no dan tiempo a que la primera conteste.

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

// El guardado entero: el candado, el manejador que engancha el botón y la
// función que hace el trabajo.
//
// EL TRABAJO SALIÓ DEL MANEJADOR. Antes estaba todo dentro del
// `addEventListener` y bastaba con extraer eso. Ahora el manejador es un
// envoltorio de tres líneas —try/catch, para que un tropiezo no deje el
// candado cerrado para siempre; ver candado-de-la-sesion— y la lógica vive
// en `guardarSesionAhora`. Se extraen los tres trozos porque los tres son
// parte de lo mismo: sin el candado no se puede evaluar, y sin el envoltorio
// no hay botón que pulsar.
function manejador() {
  const decl = APP.indexOf('  var guardandoSesion = false;');
  if (decl < 0) throw new Error('no encuentro el candado `guardandoSesion`');
  const cab = '  function guardarSesionAhora(opciones){';
  const i = APP.indexOf(cab, decl);
  if (i < 0) throw new Error('no encuentro `guardarSesionAhora`');
  let n = 0, j = APP.indexOf('{', i);
  for (; j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(decl, j + 1); }
  }
  throw new Error('llaves sin cerrar');
}

// ---- Un navegador de mentira, con lo justo ----
function montar({ filasQueYaHay = [], fallaLaConsulta = false,
                  fallaLaEscritura = false } = {}) {
  const peticiones = [];
  const pendientes = [];

  const sbFetch = (ruta, op) => {
    const esConsulta = /select=id/.test(ruta);
    peticiones.push({ ruta, metodo: (op && op.method) || 'GET',
                      cuerpo: op && op.body ? JSON.parse(op.body) : null });
    let resolver, rechazar;
    const p = new Promise((r, j) => { resolver = r; rechazar = j; });
    pendientes.push(() => {
      if (esConsulta && fallaLaConsulta) return rechazar(new Error('sin red'));
      if (!esConsulta && fallaLaEscritura) return rechazar(new Error('sin red'));
      resolver(esConsulta ? filasQueYaHay : null);
    });
    return p;
  };

  // Una tarjeta de ejercicio con una serie de 10×50.
  const serie = { querySelectorAll: (s) => (s === '.set-input'
    ? [{ value: '10' }, { value: '50' }] : []), querySelector: () => null };
  const tarjeta = {
    dataset: {},
    _attrs: {},
    querySelector: (s) => (s === '.ex-name'
      ? { childNodes: [{ textContent: 'Press banca' }] } : null),
    querySelectorAll: (s) => (s === '.sets-table tr' ? [serie] : []),
    getAttribute(k) { return this._attrs[k] ?? null; },
    setAttribute(k, v) { this._attrs[k] = v; },
    removeAttribute(k) { delete this._attrs[k]; },
  };
  // `querySelector` además de `querySelectorAll`: desde que existe la
  // pregunta de «¿seguro que quieres guardar ya?», el manejador le pide a la
  // lista si hay alguna serie marcada o algún peso tocado. Aquí se contesta
  // que sí a lo tocado —esta prueba va de dos toques seguidos, no de si hubo
  // entrenamiento—, así que no sale ninguna hoja y el camino es el de
  // siempre. La pregunta tiene su propia prueba.
  const exList = {
    querySelectorAll: (s) => (s === '.exercise-card' ? [tarjeta] : []),
    querySelector: (s) => (s === '.exercise-card[data-tocado]' ? tarjeta : null),
  };

  const ctx = {
    exList,
    SESIONES: {}, HISTORIAL: {}, SERIES_DE: {},
    sesion: { user: { id: 'u1' } },
    HOY: new Date('2026-08-25T12:00:00'),
    iso: (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
                '-' + String(d.getDate()).padStart(2, '0'),
    deSerie: (v) => Math.min(1000, Math.max(0, Number(v) || 0)), volumenDeSerie: (reps, peso) => reps * peso,
    pesoDe: (c) => Math.min(1000, Math.max(0, Number(c.value) || 0)), volumenDe: (l) => l.reduce((t, s) => t + (s.peso > 0 ? s.reps * s.peso : s.reps), 0), unidadDe: () => 'kg',
    activeTab: () => ({ dataset: { id: 'dia-empuje' }, textContent: 'Empuje' }),
    saveCurrentDay: () => {},
    pintarEjercicio: () => {},
    recalcAll: () => {},
    programarGuardado: () => {},
    toast: (id, t) => ctx.avisos.push(t),
    mil: (n) => String(n),
    traducirError: (m) => m,
    avisos: [],
    // Sin señal la sesión se encola en vez de deshacerse. Aquí interesa el
    // camino con red, así que estas dicen «hay red» y `encolar` solo deja
    // constancia: si alguna vez se llama en estas pruebas, es que el camino
    // bueno dejó de serlo.
    // La sesion guarda cuanto duro, y eso sale del cronometro. Aqui no hay:
    // null significa «sin cronometro», que es lo que pasa si se guarda sin
    // haber marcado ninguna serie.
    sesionInicio: null,
    // El día al que va la sesión. Por defecto hoy, que es lo que hacía
    // siempre antes de que se pudiera elegir: esta prueba va de dos toques
    // seguidos, no del día. `volverAHoyLaSesion` lo devuelve a hoy al
    // guardar, y aquí no hay nada que devolver.
    diaDeLaSesion: () => ctx.HOY,
    volverAHoyLaSesion: () => {},
    // La marca de dia hecho: guardar pone verde su pestana. Aqui no hay
    // pestanas, y lo que esta prueba mira es cuantas filas salen.
    marcarDiaEntrenado: () => {},
    pintarDiasHechos: () => {},
    recordarSesion: () => {},
    // Tambien fuera del trozo que se corta. Sin esto el fallo que sale no
    // es el de verdad: el nombre nuevo revienta DENTRO del `.then`, corre
    // el deshacer, y lo que se ve es el error de OTRA cosa.
    apuntarFallo: () => {},
    // La llave del historial. Aqui va un doble porque esta prueba cuenta
    // filas, no mira el historial; el que lo mira es `chequeo`.
    llaveEjercicio: (n) => String(n || ''),
    // Y el mapa de «con que nombre se escribio», que vive al lado.
    recordarNombre: () => {},
    // Lo que pide el selector de día, que vive en el mismo trozo que se
    // corta y se evalúa al registrarse los manejadores. No es parte de lo
    // que esta prueba mira; es el precio de cortar por bloques y no por
    // funciones sueltas.
    isoDe: (d) => ctx.iso(d),
    fmtFecha: () => 'x',
    anclaSemana: new Date('2026-08-25T12:00:00'),
    // Desde el 21-dic-2026 el selector pregunta por aquí hasta dónde deja
    // ir hacia atrás. Quién decide eso lo prueba `dia-fuera-de-rango`; aquí
    // es el mismo precio de cortar por bloques que las tres líneas de
    // arriba, así que devuelve el ancla y se acabó.
    topeDeApunte: () => ctx.anclaSemana,
    sinConexion: () => false,
    esperaMejorMomento: () => false,
    pararCrono: () => {}, cerrarDescanso: () => {},
    encolar: (x) => ctx.encolados.push(x),
    encolados: [],
    sbFetch, peticiones,
    soltar: () => { const f = pendientes.shift(); if (f) f(); },
    soltarTodo: () => { while (pendientes.length) pendientes.shift()(); },
  };
  return ctx;
}

// Se registra el manejador con un `document` que devuelve el botón, y se
// devuelve la función que estaba escuchando el clic.
function pulsar(ctx) {
  let escucha = null;
  const document = {
    getElementById: (id) => ({
      addEventListener: (_ev, fn) => { escucha = fn; },
      set textContent(v) {}, set disabled(v) { ctx.deshabilitado = v; },
      // `classList` y los campos de fecha: el selector de día de la sesión
      // se pinta al registrarse los manejadores, y sin esto revienta antes
      // de llegar a lo que esta prueba mira.
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      set max(v) {}, set min(v) {}, set value(v) {}, focus() {},
    }),
  };
  // El manejador se registra al evaluarse: el `document` de mentira se
  // queda con la función que le pasan a `addEventListener`, y esa es la que
  // se devuelve para poder «pulsar» el botón.
  const nombres = Object.keys(ctx);
  new Function('document', ...nombres, manejador())(document, ...nombres.map((k) => ctx[k]));
  if (!escucha) throw new Error('el manejador no se registró');
  return escucha;
}

// ------------------------------------------------------------------
console.log('\nDos toques seguidos mandan una sola escritura');
{
  const ctx = montar();
  const clic = pulsar(ctx);
  clic();                       // primer toque: sale la consulta
  clic();                       // segundo, con la primera aún en el aire
  // EXACTAMENTE UNA, no «dos o menos». Sin candado salen dos consultas —una
  // por toque—, y las dos contestan «no hay» y crean su fila. Con el umbral
  // en «≤ 2» la comprobación pasaba con el candado quitado; lo enseñó una
  // mutación.
  ok(ctx.peticiones.length === 1,
     'el segundo toque no dispara nada',
     'salieron ' + ctx.peticiones.length + ' peticiones: ' +
     ctx.peticiones.map((p) => p.metodo + ' ' + p.ruta.slice(0, 45)).join(' | '));
  ok(ctx.peticiones[0] && ctx.peticiones[0].metodo === 'GET',
     'y la única que sale es la de preguntar si ya hay una');
}

console.log('\nSin sesión previa de hoy, se crea una fila');
{
  const ctx = montar({ filasQueYaHay: [] });
  const clic = pulsar(ctx);
  clic();
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));
  const post = ctx.peticiones.find((p) => p.metodo === 'POST');
  ok(!!post, 'sale un alta',
     'peticiones: ' + ctx.peticiones.map((p) => p.metodo).join(','));
  ok(post && post.cuerpo && post.cuerpo.total_volume === 500,
     'con el volumen de la sesión', JSON.stringify(post && post.cuerpo));
  ok(post && post.cuerpo.routine_day_id === 'dia-empuje',
     'y con el día de rutina, que es lo que la hace única');
}

console.log('\nY si ya hay una de hoy para ese mismo día, se actualiza');
{
  const ctx = montar({ filasQueYaHay: [{ id: 'fila-1' }] });
  const clic = pulsar(ctx);
  clic();
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));

  const post = ctx.peticiones.find((p) => p.metodo === 'POST');
  const patch = ctx.peticiones.find((p) => p.metodo === 'PATCH');
  ok(!post, 'no se crea una segunda fila',
     'se duplicaría el volumen del día, y de ahí sale «volumen SUBIENDO → ' +
     'está funcionando, no le toques nada»');
  ok(!!patch, 'se actualiza la que ya estaba',
     'peticiones: ' + ctx.peticiones.map((p) => p.metodo).join(','));
  ok(patch && /fila-1/.test(patch.ruta), 'la de hoy, por su id',
     patch && patch.ruta);
  ok(patch && patch.cuerpo && patch.cuerpo.total_volume === 500,
     'con lo que hay en pantalla, que es el total del día');
}

console.log('\nLa consulta busca por fecha Y por día de rutina');
{
  const ctx = montar();
  const clic = pulsar(ctx);
  clic();
  const q = ctx.peticiones[0];
  ok(q && /session_date=eq\.2026-08-25/.test(q.ruta), 'por la fecha de hoy',
     q && q.ruta);
  ok(q && /routine_day_id=eq\.dia-empuje/.test(q.ruta), 'y por el día de rutina',
     'sin esto, entrenar empuje por la mañana y tirón por la tarde se ' +
     'machacarían el uno al otro: ' + (q && q.ruta));
  ok(q && /user_id=eq\.u1/.test(q.ruta), 'y solo lo suyo');
}

console.log('\nY sin día de rutina se busca la fila sin día, no cualquiera');
{
  const ctx = montar();
  ctx.activeTab = () => null;
  const clic = pulsar(ctx);
  clic();
  const q = ctx.peticiones[0];
  ok(q && /routine_day_id=is\.null/.test(q.ruta),
     'se pide la que tampoco tiene día',
     'con `eq.null` PostgREST no casa nada y siempre crearía fila nueva: ' +
     (q && q.ruta));
}

console.log('\nSi la consulta falla, se APLAZA: ni se pierde ni se duplica');
{
  // Aqui se insertaba a ciegas, con este razonamiento: preguntar «¿ya hay
  // una?» es una mejora y no puede ser el motivo de perder el
  // entrenamiento, asi que peor un volumen duplicado que una sesion sin
  // registrar. Lo segundo es verdad; la eleccion era falsa. Hay una
  // tercera salida —aplazarlo— y la cola ya sabe buscarse antes de
  // insertar, asi que no hace falta elegir.
  //
  // Y duplicar no era un empate: la pantalla se ve igual con una fila que
  // con dos, pero el cierre del lunes cuenta filas y suma volumenes. Ese
  // dia salia como dos sesiones, con el volumen contado dos veces y la
  // duracion media torcida.
  //
  // La primera version de esta comprobacion solo miraba que la consulta
  // SALIERA —nunca la hacia fallar— y pasaba en verde con el `catch`
  // quitado. Lo enseño una mutacion.
  const ctx = montar({ fallaLaConsulta: true });
  const clic = pulsar(ctx);
  clic();
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));

  const q = ctx.peticiones[0];
  ok(q && /limit=1/.test(q.ruta), 'la consulta pide una sola fila',
     'traerse el historial entero para saber si hay una es caro y lento');
  const escrituras = ctx.peticiones.filter((p) => p.metodo !== 'GET');
  ok(escrituras.length === 0, 'y si falla, NO se escribe nada',
     'salio ' + JSON.stringify(escrituras.map((e) => e.metodo)) + ': con la ' +
     'consulta caida no se sabe si ya hay fila, y un POST a ciegas deja dos');
  ok(ctx.encolados.length === 1, 'se encola, que es lo que no pierde nada',
     'encolados: ' + ctx.encolados.length);
  ok(ctx.encolados[0] && ctx.encolados[0].buscar,
     'y lleva COMO buscarse, para preguntarlo cuando el servidor conteste',
     'sin `buscar` la cola inserta a ciegas y volvemos al principio');
}

console.log('\nY si el guardado falla, se puede reintentar');
{
  // El candado tiene que soltarse también por la rama del error. Si no,
  // quien pierde la conexión no puede volver a darle sin recargar la app, y
  // encima acaba de leer «no se pudo guardar».
  const ctx = montar({ fallaLaEscritura: true });
  const clic = pulsar(ctx);
  clic();
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));

  ok(ctx.avisos.some((a) => /no se pudo guardar/i.test(a)), 'se avisa del fallo',
     'avisos: ' + JSON.stringify(ctx.avisos));
  // Y CON RED, NO SE ENCOLA. Lo que encola es el «no hay señal»; un rechazo
  // del servidor con red es un no de verdad, y guardarlo para reintentarlo
  // luego lo volveria a rechazar cada vez, atascando la cola.
  ok(ctx.encolados.length === 0, 'y no se encola: esto fue un no, no un «ahora no»',
     'encolado: ' + JSON.stringify(ctx.encolados));
  const antes = ctx.peticiones.length;
  clic();
  ok(ctx.peticiones.length > antes, 'y se puede volver a intentar',
     'el candado se quedó puesto: habría que recargar la app para reintentar');
}

console.log('\nY el candado se suelta, pase lo que pase');
{
  const ctx = montar({ filasQueYaHay: [] });
  const clic = pulsar(ctx);
  clic();
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));
  ctx.soltarTodo();
  await new Promise((r) => setTimeout(r, 10));
  const antes = ctx.peticiones.length;
  clic();                       // otro toque después de terminar
  ok(ctx.peticiones.length > antes, 'un toque posterior sí vuelve a guardar',
     'si el candado no se suelta, no se puede volver a guardar hasta ' +
     'recargar la app');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
