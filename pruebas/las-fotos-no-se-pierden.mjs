// Las fotos: que no se pierdan, no cambien de semana y no parezcan borradas.
//
// Una ✕ rozada borraba sin preguntar; una que no subía desaparecía de la
// pantalla; y si fallaban los enlaces salía «0 / 4», como si no hubiera fotos.
//
// Corre el bloque de verdad, con un DOM y un servidor de mentira.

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
const igual = (a, b, q) => ok(JSON.stringify(a) === JSON.stringify(b), q,
  'salió ' + JSON.stringify(a) + '\n         y era ' + JSON.stringify(b));
function sacar(nombre) {
  const i = APP.indexOf('  function ' + nombre + '(');
  if (i < 0) throw new Error('no encuentro: ' + nombre);
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
  }
  throw new Error('llaves sin cerrar en ' + nombre);
}
const entre = (a, b) => {
  const i = APP.indexOf(a), j = APP.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('no encuentro el bloque ' + a);
  return APP.slice(i, j);
};
const BLOQUE = entre('  // --- Traerlas ---', "  document.getElementById('irComparar')");
const RESTO = ['sbFirmar', 'lunesDe', 'numSemana', 'claveSemana', 'lunesDeClave', 'mesDeHoy',
  'revisarAnalisisDeFotos', 'semanasConFotos', 'semanasDePose', 'pesoDeEsaSemana',
  'llenarSelectores', 'pintarComparacion', 'aplicarZoom', 'zoomHasta',
  'faltanFotosDeLaSemana'].map(sacar).join('\n');
const espera = (ms = 5) => new Promise((r) => setTimeout(r, ms));

const HOY_ES = new Date(2026, 2, 18);                         // miércoles, semana 12
const poses = (n) => Object.fromEntries(['frente', 'espalda', 'izq', 'der'].slice(0, n)
  .map((p) => [p, 'vieja-' + p]));

function montar({ base = {}, inicio = 1 } = {}) {
  const m = { base, red: true, firma: true, log: [], avisos: [], relojes: [], ahora: 1e12,
    lentoCarga: 0, lentoSube: 0, fondo: {}, ia: [], telefono: {} };
  const els = {};
  const el = (id) => els[id] || (els[id] = {
    id, hidden: true, disabled: false, innerHTML: '', textContent: '', value: '', oye: {},
    clientWidth: 300, clientHeight: 400, style: {}, attrs: {},
    classList: { s: new Set(), add(x) { this.s.add(x); }, remove(x) { this.s.delete(x); },
                 contains(x) { return this.s.has(x); } },
    addEventListener(t, f) { (this.oye[t] = this.oye[t] || []).push(f); },
    removeAttribute(a) { delete this.attrs[a]; }, click() { m.log.push('CLICK ' + id); },
  });
  // Un <select> de verdad: al reescribirlo se queda en la primera opción.
  for (const id of ['cmpA', 'cmpB']) {
    const s = el(id); let html = '', v = '';
    s.opciones = () => [...html.matchAll(/value="([^"]+)"/g)].map((x) => x[1]);
    Object.defineProperty(s, 'innerHTML', { get: () => html, set: (h) => { html = h; v = s.opciones()[0] || ''; } });
    Object.defineProperty(s, 'value', { get: () => v, set: (x) => { v = s.opciones().includes(x) ? x : ''; } });
  }
  const document = { hidden: false, oye: {}, getElementById: el,
    querySelector: (q) => (/comparar/.test(q) && m.comparando ? {} : null),
    addEventListener(t, f) { (this.oye[t] = this.oye[t] || []).push(f); } };
  const window = { addEventListener(t, f) { (m.fondo[t] = m.fondo[t] || []).push(f); } };
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const api = {
    sbStorage: async () => { m.log.push('FIRMA');
      return { ok: m.firma, status: 500, json: async () => [] }; },
    sbSubirFoto: async (c, p, f) => {
      const red = m.red; await espera(m.lentoSube);
      if (!red) throw new TypeError('Failed to fetch');
      m.log.push('SUBE ' + c + ' ' + p); (m.base[c] = m.base[c] || {})[p] = f.src;
    },
    sbBorrarFoto: async (c, p) => {
      m.log.push('BORRA ' + c + ' ' + p); await espera(1);
      if (!m.red) throw new TypeError('Failed to fetch');
      delete m.base[c][p];
    },
    iaLlamar: async () => { m.ia.push(1); return m.respuesta; },
  };
  const a = new Function('m', 'document', 'window', 'api', 'setTimeout', 'clearTimeout', 'Date', 'copia', 'HOY', 'localStorage', `
    var FOTOS = {}, FOTOS_LISTAS = false, FOTOS_DE = null, FOTOS_FALLO = false, FOTOS_CUANDO = 0;
    var FOTOS_VUELTA = 0, trayendoFotos = null, FOTO_QUITADA = null, huecoEnCurso = null;
    var POSES = [{k:'frente',t:'Frente'},{k:'espalda',t:'Espalda'},{k:'izq',t:'Izq'},{k:'der',t:'Der'}];
    var sesion = { user: { id: 'u1' } }, inicioSemana = ${inicio}, BUCKET = 'b', SB_URL = '';
    var sbStorage = api.sbStorage, sbSubirFoto = api.sbSubirFoto, sbBorrarFoto = api.sbBorrarFoto, iaLlamar = api.iaLlamar;
    var FOTOS_IA_LISTO = true, MI_NIVEL_IA = 'plus', PERMISO_FOTOS = true, ANALISIS_INTENTADO = false,
        CLAVE_ANALISIS = 'an', ANALISIS = null, PESOS = {}, CINTURAS = [], cmpPose = 'frente', cmpModo = 'lado';
    var visor = document.getElementById('visor'), visorImg = document.getElementById('visorImg');
    var zoom = 1, panX = 0, panY = 0;
    function isoDe(d){ return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function claveDeMisFotos(){ return claveSemana(HOY); }
    function sbCargarFotos(){
      var foto = copia(m.base), red = m.red;
      return espera(m.lentoCarga).then(function(){
        if(!red) throw new TypeError('Failed to fetch');
        return sbFirmar(['x']);
      }).then(function(){
        Object.keys(foto).forEach(function(k){ Object.keys(foto[k]).forEach(function(p){ foto[k][p] = { src: foto[k][p] }; }); });
        return foto;
      });
    }
    function espera(ms){ return new Promise(function(r){ m.setTimeout(r, ms); }); }
    function comprimir(f, listo){ m.comprime = function(){ listo({ src: f.nombre }); }; }
    function sinConexion(e){ return e.name === 'TypeError'; }
    function traducirError(x){ return x; } function apuntarFallo(){} function escapar(x){ return x; }
    function toast(a, t){ m.avisos.push(t); }
    function semanaDelPrograma(){ return 1; } function rangoSemana(){ return ''; } function etiquetaClave(k){ return k; }
    function pedirPermisoFotos(){} function pintarAnalisis(){} function activarSlider(){}
    function ponerEnVisor(){} function abrirVisor(c, p, x){ m.log.push('VISOR ' + p + ' ' + x); }
    ${RESTO}
    var semanaFoto = lunesDe(HOY);
    ${BLOQUE}
    return { FOTOS: FOTOS, PESOS: PESOS, traer: traerFotos, quitar: quitarFoto, deshacer: deshacerFoto,
      confirmar: confirmarQuitar, poner: ponerFoto, enviar: enviarFoto, refrescar: refrescarFotos, vaciar: vaciarFotos,
      cuantas: cuantasFotos, guia: fotoGuia, faltan: faltanFotosDeLaSemana, zoomHasta: zoomHasta,
      zoom: function(){ return [zoom, Math.round(panX), Math.round(panY)]; },
      analizar: function(){ ANALISIS_INTENTADO = false; revisarAnalisisDeFotos(); },
      comparar: function(p){ cmpPose = p || cmpPose; llenarSelectores(); pintarComparacion(); },
      peso: pesoDeEsaSemana, cuenta: function(id){ sesion.user = { id: id }; } };`)(
    m, document, window, api,
    (f, ms) => { m.relojes.push({ f, ms }); return m.relojes.length; },
    (n) => { if (n) m.relojes[n - 1] = null; },
    class extends Date { static now() { return m.ahora; } constructor(...x) { super(...(x.length ? x : [m.ahora])); } },
    copia, HOY_ES, { getItem: (k) => m.telefono[k] ?? null, setItem: (k, v) => { m.telefono[k] = v; } });
  m.setTimeout = setTimeout;
  const toca = (attr, val, solo) => el('fotoGrid').oye.click.forEach((f) => f({ target: { closest: (q) =>
    (q === attr ? { dataset: solo || { pose: val, quitarFoto: val, reintentarFoto: val } } : null) } }));
  return { ...a, m, el, document, slot: (p) => toca('.foto-slot', p), toca,
    elegir: (nombre) => el('fotoInput').oye.change.forEach((f) => f.call({ files: [{ nombre }], value: '' })),
    evento: (t) => m.fondo[t].forEach((f) => f()),
    relojazo: () => m.relojes.splice(0).forEach((r) => r && r.f()),
    grid: () => el('fotoGrid').innerHTML };
}
const S = '2026-W12', ANT = '2026-W11';

console.log('\nSin saber qué hay no se dice que no hay');
{
  const a = montar({ base: { [S]: poses(2) } });
  a.m.firma = false;
  ok(await a.traer() === false && /No pude traer tus fotos/.test(a.grid()) && !/foto-slot/.test(a.grid()),
     'si fallan los enlaces se dice, sin huecos vacíos que rellenar');
  a.m.firma = true; a.toca('[data-traer-fotos]'); await espera(20);
  ok(a.el('fotoCuenta').textContent === '2 / 4', 'y «Reintentar» las trae');
  a.m.red = false; a.m.ahora += 2 * 3600e3; a.refrescar(); await espera(20);
  ok(a.cuantas(S) === 2 && /foto-slot/.test(a.grid()), 'si luego falla un refresco, se quedan las que había');
}

console.log('\nLos enlaces caducan a la hora');
{
  const a = montar({ base: { [S]: poses(1) } }); await a.traer();
  const veces = () => a.m.log.filter((x) => x === 'FIRMA').length;
  a.m.ahora += 30 * 60e3; a.refrescar(); await espera(20);
  igual(veces(), 1, 'a la media hora no se piden otra vez');
  a.m.ahora += 25 * 60e3; a.document.oye.visibilitychange.forEach((f) => f()); await espera(20);
  igual(veces(), 2, 'a los 55 minutos, al volver a la app, sí');
  a.m.ahora += 2 * 60e3; a.el('fotoGrid').oye.error.forEach((f) => f()); await espera(20);
  igual(veces(), 3, 'y si una sale rota, también');
  a.m.ahora += 5e3; a.el('fotoGrid').oye.error.forEach((f) => f()); await espera(20);
  igual(veces(), 3, 'pero sin insistir en bucle');
}

console.log('\nLa que no sube se queda');
{
  const a = montar({ base: { [S]: poses(1) } }); await a.traer();
  a.m.red = false;
  await a.poner(S, 'espalda', { src: 'nueva' });
  ok(/No se subió/.test(a.grid()) && /data-reintentar-foto="espalda"/.test(a.grid()), 'con su «Reintentar»');
  igual([a.cuantas(S), a.faltan()], [1, true], 'y no cuenta como guardada');
  a.m.red = true; a.toca('[data-reintentar-foto]', 'espalda'); await espera(20);
  igual([a.m.base[S].espalda, a.cuantas(S)], ['nueva', 2], 'reintentar la guarda');
  ok(!/No se subió|Subiendo/.test(a.grid()), 'y se quita el aviso');

  a.m.red = false; await a.poner(S, 'frente', { src: 'mala1' }); await a.poner(S, 'frente', { src: 'mala2' });
  a.quitar(S, 'frente');
  ok(a.FOTOS[S].frente.src === 'vieja-frente', 'descartarla devuelve la guardada, no la otra que falló');
  a.confirmar(); await espera(10);
  ok(!a.m.log.some((x) => /BORRA/.test(x)), 'sin borrar nada en el servidor');

  await a.poner(S, 'izq', { src: 'pendiente' });
  a.m.red = true; await a.traer();
  ok(a.FOTOS[S].izq && a.FOTOS[S].izq.src === 'pendiente', 'traer las del servidor no se la lleva');
  a.evento('online'); await espera(20);
  ok(a.m.base[S].izq === 'pendiente', 'y al volver la señal sube sola');
}
{
  const a = montar({ base: { [S]: {} } }); await a.traer();
  a.m.lentoSube = 30;
  const p = a.poner(S, 'frente', { src: 'x' }); a.enviar(S, 'frente');
  a.quitar(S, 'frente');
  ok(a.FOTOS[S].frente && /Subiendo…/.test(a.grid()), 'mientras sube no se puede quitar');
  await p; await espera(50);
  igual(a.m.log.filter((x) => /SUBE/.test(x)).length, 1, 'ni se manda dos veces');
}

console.log('\nQuitar tiene marcha atrás');
{
  const a = montar({ base: { [S]: poses(2) } }); await a.traer();
  a.toca('[data-quitar-foto]', 'frente');
  ok(a.cuantas(S) === 1 && a.el('fotoDeshacer').classList.contains('show'), 'se quita y sale «Deshacer»');
  ok(!a.m.log.some((x) => /BORRA/.test(x)), 'el servidor todavía no sabe nada');
  await a.traer();
  igual(a.cuantas(S), 1, 'una carga en medio no la hace reaparecer');
  a.el('fotoDeshacerBtn').oye.click[0]();
  a.relojazo(); await espera(10);
  ok(a.cuantas(S) === 2 && a.m.base[S].frente, 'deshacer la devuelve, y ya no se borra');

  a.quitar(S, 'frente'); a.relojazo(); await espera(10);
  ok(!a.m.base[S].frente && !a.el('fotoDeshacer').classList.contains('show'), 'si nadie deshace, se borra');
  a.quitar(S, 'espalda'); a.document.hidden = true;
  a.document.oye.visibilitychange.forEach((f) => f()); await espera(10);
  ok(!a.m.base[S].espalda, 'y salir de la app lo confirma');
}
{
  const a = montar({ base: { [S]: poses(2) } }); await a.traer();
  a.quitar(S, 'frente'); a.quitar(S, 'espalda'); await espera(10);
  ok(!a.m.base[S].frente && a.m.base[S].espalda, 'quitar otra confirma la primera');
  await a.poner(S, 'espalda', { src: 'nueva' }); a.relojazo(); await espera(10);
  ok(a.m.base[S].espalda === 'nueva', 'poner otra en el hueco recién vaciado no la borra después');

  a.m.red = false; a.quitar(S, 'espalda'); a.confirmar(); await espera(10);
  ok(a.cuantas(S) === 1 && /No se pudo borrar/.test(a.m.avisos.join()), 'si el borrado falla, vuelve y se dice');
}

{
  const a = montar({ base: { [S]: poses(4) } }); await a.traer();
  a.quitar(S, 'frente'); const viejo = a.m.relojes[0].f; const era = a.m.relojes.length;
  a.deshacer(); a.quitar(S, 'espalda');
  ok(a.m.relojes[era - 1] === null && typeof viejo === 'function',
     'deshacer para el reloj: si no, acortaría el plazo de la siguiente');
  a.deshacer();
  ok(!a.faltan(), 'con las cuatro no falta ninguna');
  a.m.red = false; await a.poner(S, 'der', { src: 'x' });
  ok(a.faltan(), 'y si una no subió, el recordatorio sigue');
}

console.log('\nCada foto en su semana');
{
  const a = montar({ base: {} }); await a.traer();
  ok(a.el('fotoNext').disabled, 'no se puede pasar a una semana que no ha llegado');
  a.el('fotoNext').oye.click[0]();
  a.slot('frente'); a.elegir('de-hoy');
  a.el('fotoPrev').oye.click[0]();                             // mientras se comprime
  a.m.comprime(); await espera(10);
  ok(a.m.base[S] && a.m.base[S].frente === 'de-hoy' && !a.m.base[ANT],
     'va a la que se tocó, no a la que se esté viendo', JSON.stringify(a.m.base));
  ok(!a.el('fotoNext').disabled, 'y desde una pasada sí se avanza');
}
{
  const a = montar({ base: { [S]: poses(1) } }); await a.traer();
  a.slot('frente');
  ok(a.m.log.includes('VISOR frente true') && !a.m.log.some((x) => /CLICK/.test(x)), 'tocar una foto la abre, no la reemplaza');
  a.slot('espalda');
  ok(a.m.log.includes('CLICK fotoInput'), 'y tocar un hueco abre la cámara');
}
{
  const a = montar({ base: { '2026-W08': { frente: 'w8' }, [ANT]: { frente: 'w11', izq: 'i11' }, '2026-W13': { frente: 'w13' } } });
  await a.traer();
  igual([a.guia(S, 'frente'), a.guia(S, 'der')], ['w11', ''], 'la guía es la última anterior de esa pose');
  ok(/foto-guia" src="w11"/.test(a.grid()), 'y se ve en el hueco vacío');
}

console.log('\nLo que llega tarde no pisa lo de ahora, ni lo de otra persona');
{
  const a = montar({ base: { [S]: poses(1) } }); await a.traer();
  a.m.lentoCarga = 40;
  const p = a.traer(); await espera(5);
  await a.poner(S, 'der', { src: 'nueva' }); a.m.lentoCarga = 0; await p;
  igual(a.cuantas(S), 2, 'una carga que salió antes de subir no la hace desaparecer');

  a.m.lentoCarga = 20;
  const q = a.traer(); a.vaciar(); a.cuenta('u2');
  ok(await q === false && !Object.keys(a.FOTOS).length, 'al cambiar de cuenta no queda ninguna');
}

console.log('\nLa comparación del mes no se da por hecha antes de tiempo');
{
  const a = montar({ base: { [ANT]: poses(4), '2026-W10': poses(4) } }); await a.traer();
  a.m.respuesta = { estado: 'demasiado_pronto' };
  a.analizar(); await espera(); a.analizar(); await espera();
  igual(a.m.ia.length, 1, 'si aún no toca, no se insiste con las mismas fotos');
  for (const p of Object.keys(poses(4))) await a.poner(S, p, { src: 'n' });
  a.m.respuesta = { estado: 'ok' };
  a.analizar(); await espera();
  igual(a.m.ia.length, 2, 'pero con una serie nueva se vuelve a preguntar');
  await a.poner('2026-W09', 'frente', { src: 'n' });
  a.analizar(); await espera();
  igual(a.m.ia.length, 2, 'y ya hecha, no más este mes');
}

console.log('\nComparar');
{
  const a = montar({ base: { '2026-W08': poses(4), '2026-W10': { espalda: 'e10' }, [S]: poses(1) } });
  await a.traer();
  a.comparar('frente');
  igual(a.el('cmpA').opciones(), ['2026-W08', S], 'solo se ofrecen las semanas con esa pose');
  a.PESOS['2026-02-16'] = 80; a.PESOS['2026-02-18'] = 81; a.PESOS['2026-02-23'] = 99;
  a.comparar();
  ok(/80\.5 kg/.test(a.el('cmpArea').innerHTML) && !/99/.test(a.el('cmpArea').innerHTML),
     'con el promedio de su semana debajo', a.el('cmpArea').innerHTML);
  a.comparar('espalda');
  a.el('cmpA').value = '2026-W10'; a.el('cmpB').value = '2026-W08'; a.comparar();
  igual([a.el('cmpA').value, a.el('cmpB').value], ['2026-W08', '2026-W10'], 'elegidas al revés, se ponen en orden');
  a.comparar('der');
  ok(/Sube la foto de <b>der<\/b>/.test(a.el('cmpArea').innerHTML), 'y si de una pose solo hay una, se dice cuál falta');
  const j = montar({ inicio: 4 });
  j.PESOS['2026-03-16'] = 60; j.PESOS['2026-03-19'] = 70; j.PESOS['2026-03-25'] = 72;
  ok(j.peso(S) === '71 kg', 'quien empieza en jueves cuenta de jueves a miércoles', j.peso(S));
}

console.log('\nEl zoom');
{
  const a = montar();
  a.zoomHasta(2, 50, 0); igual(a.zoom(), [2, -50, 0], 'se acerca sobre los dedos');
  a.zoomHasta(9, 5000, 0); igual(a.zoom(), [5, -600, 0], 'con tope, y sin perder la foto de vista');
  a.zoomHasta(0.2); igual(a.zoom().map(Math.abs), [1, 0, 0], 'y al alejar vuelve al centro');
}

console.log('\n' + pasan + ' bien, ' + fallan + ' mal');
process.exit(fallan ? 1 : 0);
