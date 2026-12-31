// Repaso de lo subido el 26-dic: lo que esperaba en la cola pisaba lo que se
// guardó después, y cuatro descuidos más. Todo se ejecuta con el código real.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
let bien = 0, mal = 0;
const ok = (c, q, extra = '') => {
  if (c) { bien++; console.log('  ok  ' + q); }
  else { mal++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};
const saca = (n) => {
  const i = APP.indexOf('  function ' + n + '(');
  if (i < 0) throw new Error('no encuentro ' + n);
  return APP.slice(i, APP.indexOf('\n  }\n', i) + 4);
};
const trozo = (a, b) => {
  const i = APP.indexOf(a), j = APP.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('no encuentro ' + a);
  return APP.slice(i, j + b.length);
};
const espera = () => new Promise((r) => setTimeout(r, 15));

const COMUN = `
  var sesion = { user: { id: 'yo' } }, COLA = [], HOY = new Date(2027, 2, 20);
  function isoDe(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function sinConexion(e){ return e.message === 'sin red'; } function esperaMejorMomento(){ return false; } function avisoDeEspera(){ return 'Sin señal: se subirá cuando vuelva'; }
  function traducirError(m){ return m; } function apuntarFallo(){} function colaGuardar(){} function pintarPendientes(){}
  function toast(_, t){ avisos.push(t); }
  function encolar(x){ x.dueno = 'yo'; COLA = COLA.filter(function(y){ return y.clave !== x.clave; }); COLA.push(x); }
  ${saca('quitarDeLaCola')}`;

console.log('\n— Sin señal, y luego otra vez ya con señal —');
{
  let red = false;
  const sbFetch = () => red ? Promise.resolve([]) : Promise.reject(new Error('sin red'));
  const GUARDADO = trozo("    var APLAZAR = new Error('no se pudo preguntar si ya había fila');",
    "toast('toastRutina', 'No se pudo guardar: ' + traducirError(e.message));\n    });");
  const m = new Function('avisos', 'sbFetch', COMUN + `
    ${saca('sbGuardarPeso')}
    var EVENTOS = {}; function actualizarSemana(){}
    ${saca('guardarEventoSiEstaCompleto')}
    var guardandoSesion, habiaSesion = false, SESIONES = {}, HISTORIAL = {}, SERIES_DE = {};
    function pararCrono(){} function volverAHoyLaSesion(){} function recordarSesion(){} function marcarDiaEntrenado(){}
    function pintarDiasHechos(){} function mil(n){ return n; }
    var tab = null; function volumenDe(l){ return l.reduce(function(t, s){ return t + s.reps * (s.peso || 1); }, 0); } function unidadDe(){ return 'kg'; }
    function sesionDe(total){
      var fecha = '2027-03-20', diaId = 'd1', opciones = null, detalle = [], palomitasAntes = [], refsAntes = [];
      var busca = 'busca', fila = { user_id: 'yo', session_date: fecha, routine_day_id: diaId, total_volume: total };
      ${GUARDADO}
    }
    return { peso: sbGuardarPeso, evento: guardarEventoSiEstaCompleto, sesion: sesionDe, cola: function(){ return COLA; } };`)([], sbFetch);
  const casos = [
    ['el peso', () => m.peso('2027-03-20', 80), () => m.peso('2027-03-20', 79)],
    ['el evento', () => m.evento({ fecha: '2027-03-25', titulo: 'Boda', calorias: 900 }), () => m.evento({ fecha: '2027-03-25', titulo: 'Boda', calorias: 700 })],
    ['el entrenamiento', () => m.sesion(100), () => m.sesion(200)],
  ];
  for (const [que, uno, dos] of casos) {
    red = false; uno(); await espera();
    const esperaba = m.cola().length;
    red = true; dos(); await espera();
    ok(esperaba === 1 && m.cola().length === 0, que + ': lo viejo ya no espera para pisar lo nuevo',
      'esperaba ' + esperaba + ', quedan ' + m.cola().length);
    m.cola().length = 0;
  }
}

console.log('\n— La propuesta que entró a medias y siguió en otra comida —');
{
  let falla = false;
  const m = new Function('avisos', 'poner', COMUN + `
    var IA_MSGS = [], COMIDAS = { Desayuno: [], Comida: [], Cena: [] }, n = 0, quitados = [];
    function sbAgregarAlimento(a){ return poner(a) ? Promise.resolve({ id: 'f' + (++n) }) : Promise.reject(new Error('500')); }
    function sbQuitarAlimento(id){ quitados.push(id); return Promise.resolve(); }
    function sumarAlRegistro(){} function pintarChat(){} function pintarFilasComidas(){} function pintarComida(){}
    function soltarDelPlan(){} var DIA_APUNTE = null, DIA_LISTA = null; function diaDeApunte(){ return HOY; } function apuntandoEnHoy(){ return true; }
    ${['fijarDia', 'apuntarPropuesta', 'sePuedeDeshacer', 'deshacerPropuesta'].map(saca).join('\n')}
    return { msgs: IA_MSGS, COMIDAS: COMIDAS, apuntar: apuntarPropuesta, deshacer: deshacerPropuesta };`)(
    [], (a) => !(falla && a.n === 'frijoles'));
  m.msgs.push({ rol: 'el', alimentos: [{ n: 'arroz' }, { n: 'frijoles' }] });
  falla = true; m.apuntar(0, 'Comida'); await espera();
  falla = false; m.apuntar(0, 'Cena'); await espera();
  ok(m.COMIDAS.Comida.length === 1 && m.COMIDAS.Cena.length === 1, 'cada mitad quedó en su comida');
  await m.deshacer(0);
  ok(m.COMIDAS.Comida.length === 0 && m.COMIDAS.Cena.length === 0, 'Deshacer quita las dos mitades',
    'quedan ' + m.COMIDAS.Comida.length + ' y ' + m.COMIDAS.Cena.length);
  m.apuntar(0, 'Cena'); await espera();
  ok(m.COMIDAS.Comida.length + m.COMIDAS.Cena.length === 2, 'y al volver a apuntarla no hay nada repetido');
}

console.log('\n— «Me comí esto» sin señal, con un café ya apuntado —');
{
  let red = false;
  const caja = {};
  const m = new Function('avisos', 'localStorage', 'hayRed', COMUN + `
    var PLANAP_KEY = 'p', COMIDAS = { Desayuno: [{ n: 'café' }] }, iaQuedanNum, MI_NIVEL_IA, n = 0;
    var MI_PLAN = { comidas: [{ momento: 'Desayuno', texto: 'Avena' }] };
    var DIA_APUNTE = null, DIA_LISTA = null; function diaDeApunte(){ return HOY; }
    function diaDeHoy(){ return 'Lunes'; } function conCambio(c){ return c; } function lecturaDe(){ return null; }
    function guardarLectura(){} function macrosDeHoy(){} function zonaDelTelefono(){} function pintarQuedanIA(){}
    function iaLlamar(){ return hayRed() ? Promise.resolve({}) : Promise.reject(new Error('sin red')); }
    function alimentosDeRespuesta(){ return [{ n: 'avena' }]; }
    function sbAgregarAlimento(){ return Promise.resolve({ id: 'f' + (++n) }); }
    function sumarAlRegistro(){} function pintarFilasComidas(){} function pintarComida(){} function pintarMiPlan(){}
    ${['huellaTexto', 'marcasDeApuntado', 'claveApuntado', 'yaApuntado', 'marcarApuntado', 'anotarDelPlan',
       'olvidarApuntado', 'fijarDia', 'apuntarComidaDelPlan'].map(saca).join('\n')}
    return { apuntar: apuntarComidaDelPlan, ya: yaApuntado };`)(
    [], { getItem: (k) => caja[k] ?? null, setItem: (k, v) => { caja[k] = v; } }, () => red);
  m.apuntar('Desayuno'); await espera();
  ok(!m.ya('Desayuno'), 'si no entró nada, el botón sigue ahí');
  red = true; m.apuntar('Desayuno'); await espera();
  ok(m.ya('Desayuno'), 'y cuando entra, queda marcado');
}

console.log('\n— Arrastrar una foto ampliada desde el borde —');
{
  const oye = {}, visor = { hidden: false };
  let vueltas = 0;
  const pantalla = { addEventListener: (t, f) => { oye[t] = f; }, getBoundingClientRect: () => ({ left: 0 }) };
  new Function('document', 'stack', 'regresar', trozo('  (function volverArrastrando(){', '\n  })();'))(
    { getElementById: (id) => (id === 'visor' ? visor : pantalla) }, ['a', 'b'], () => vueltas++);
  const arrastra = () => {
    oye.touchstart({ touches: [{ clientX: 5, clientY: 300 }] });
    oye.touchend({ changedTouches: [{ clientX: 200, clientY: 300 }] });
  };
  arrastra();
  ok(vueltas === 0, 'con la foto abierta no cambia la pantalla de detrás');
  visor.hidden = true; arrastra();
  ok(vueltas === 1, 'y sin ella, el gesto sigue volviendo atrás');
}

console.log('\n— Guardar el plan —');
{
  const oye = {}, pedidas = [], avisos = [];
  let suelta;
  const boton = { disabled: false, addEventListener: (_, f) => { oye.click = f; } };
  const campo = { value: 'x' };
  const ficha = { userId: 'yo', plan: null, cargado: true, armando: true };
  new Function('avisos', 'document', 'sbFetch', 'planEditando', COMUN + `
    var planMetaCal = 0; function leerEditorPlan(){ return [{ texto: 'Avena' }]; } function back(){} function cargarPlan(){}
    ${trozo("  document.getElementById('peGuardar').addEventListener('click', function(){", '\n  });')}`)(
    avisos, { getElementById: (id) => (id === 'peGuardar' ? boton : campo) },
    (r, o) => { pedidas.push(o.method); return new Promise((si) => { suelta = si; }); }, ficha);
  const toca = () => { if (!boton.disabled) oye.click.call(boton); };
  toca();
  ok(pedidas.length === 0 && avisos.length === 1, 'mientras se arma no se guarda a medias, y se dice');
  ficha.armando = false; toca(); toca();
  ok(pedidas.length === 1, 'dos toques seguidos no crean dos planes', 'peticiones: ' + pedidas.length);
  suelta(); await espera();
  ok(!boton.disabled, 'y el botón vuelve');
}

console.log(`\n${bien} pasan, ${mal} fallan`);
process.exit(mal ? 1 : 0);
