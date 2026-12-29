// Perfil: guardar no borra lo ajustado, no se mezclan cuentas, y lo que se
// ve es lo que de verdad quedó guardado.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (...p) => readFileSync(join(RAIZ, ...p), 'utf8').replace(/\r\n/g, '\n');
const APP = leer('docs', 'app.js');
const HTML = leer('docs', 'index.html');

let bien = 0, mal = 0;
const ok = (c, q, extra = '') => {
  if (c) { bien++; console.log('  ok  ' + q); }
  else { mal++; console.log('  FALLA  ' + q + (extra !== '' ? '\n         ' + extra : '')); }
};
function sacar(cabecera) {
  const i = APP.indexOf(cabecera);
  if (i < 0) throw new Error('no encuentro: ' + cabecera);
  let n = 0;
  for (let j = APP.indexOf('{', i); j < APP.length; j++) {
    if (APP[j] === '{') n++;
    else if (APP[j] === '}' && !--n) return APP.slice(i, j + 1);
  }
}
const cuerpo = (c) => { const t = sacar(c); return t.slice(t.indexOf('{', t.lastIndexOf('function(', t.indexOf('\n'))) + 1, -1); };
const tras = () => new Promise((r) => setTimeout(r, 5));

console.log('\nSalud solo recalcula si la condición mueve algún número');
{
  const i = APP.indexOf('var REGLAS_SALUD = {');
  const reglas = APP.slice(i, APP.indexOf('\n  };', i) + 5);
  const f = new Function(reglas + sacar('function cambiaElCalculo(') + ';return cambiaElCalculo;')();
  ok(!f([], []), 'abrir y guardar no recalcula');
  ok(!f(['diabetes_2', 'colesterol_alto'], ['colesterol_alto', 'diabetes_2']), 'el orden no es un cambio');
  for (const c of ['hipertension', 'celiaquia', 'hipotiroidismo'])
    ok(!f([], [c]), c + ' no mueve calorías');
  for (const c of ['enfermedad_renal', 'embarazo', 'diabetes_1', 'colesterol_alto'])
    ok(f([], [c]) && f([c], []), c + ' sí, al ponerla y al quitarla');
}

console.log('\nGuardar Salud, corriendo el botón de verdad');
{
  const correr = (cambia, faltan = [], dado = null) => {
    let mandado = null, aplicar = null; const dicho = [], cond = [];
    const el = { saludNota: { value: '  nota nueva ' }, regNotaSalud: { value: 'vieja' } };
    const g = { P: { value: 150 }, C: { value: 200 }, G: { value: 60 } };
    const hist = [];
    new Function('document', 'elegidasEn', 'cajaSalud', 'cajaCond', 'cambiaElCalculo',
      'condicionesElegidas', 'faltanParaCalcular', 'comoSiTuviera', 'calcularMacros',
      'CONSENTIMIENTO_SALUD', 'guardarPerfilY', 'marcarEn', 'apuntarCambioDeMeta', 'calDe',
      'metasVigentes', 'leerMetas', 'goalP', 'goalC', 'goalG', 'traerMetasHist', 'actualizarSemana',
      'pintarMetasPendientes', 'pintarSaludPerfil', 'cerrarSalud', 'toast', 'mil', 'enPalabras',
      cuerpo("document.getElementById('saludGuardar').addEventListener("))(
      { getElementById: (i) => el[i] }, () => ['diabetes_2'], 's', 'c', () => cambia,
      () => [], () => faltan, (_l, f) => f(), () => ({ P: 1, C: 2, G: 3, cal: 39 }), dado,
      (c, _b, l) => { mandado = c; aplicar = l; }, (_c, l) => cond.push(l), () => hist.push('cambio'),
      (m) => m.P * 4 + m.C * 4 + m.G * 9, null, () => ({ P: 150, C: 200, G: 60 }), g.P, g.C, g.G,
      () => hist.push('trae'), () => {}, () => {}, () => {}, () => {}, (_i, t) => dicho.push(t), String,
      (l) => l.join());
    return { mandado, aplicar, dicho, cond, el, g, hist };
  };
  let r = correr(false);
  ok(!('goal_protein_g' in r.mandado), 'sin cambio de cuenta, los macros no viajan');
  ok(r.mandado.nota_salud === 'nota nueva' && r.mandado.condiciones[0] === 'diabetes_2', 'la nota y la condición sí');
  ok(!isNaN(Date.parse(r.mandado.consentimiento_salud_en)), 'y con el consentimiento fechado');
  ok(r.cond.length === 0 && r.el.regNotaSalud.value === 'vieja' && !r.dicho.length, 'antes de que conteste no se aplica nada');
  r.aplicar();
  ok(r.el.regNotaSalud.value === 'nota nueva' && r.cond.length === 1 && r.g.P.value === 150, 'después sí, sin tocar los gramos');
  ok(/siguen igual/.test(r.dicho[0]), 'y lo dice');
  r = correr(true, [], '2026-01-01');
  ok(r.mandado.goal_protein_g === 1 && r.mandado.goal_carbs_g === 2 && r.mandado.goal_fat_g === 3, 'si cambia la cuenta, van los nuevos');
  ok(r.mandado.consentimiento_salud_en === '2026-01-01', 'el consentimiento ya dado conserva su fecha');
  r.aplicar();
  ok(r.g.P.value === 1 && r.hist.join() === 'cambio,trae', 'y se aplican y se apuntan');
  r = correr(true, ['sexo']);
  r.aplicar();
  ok(!('goal_protein_g' in r.mandado) && /falta sexo/.test(r.dicho[0]), 'sin sus datos no se inventa nada');
}

console.log('\nPrimero la base, después la pantalla');
{
  const montar = (respuesta) => {
    const dicho = [], fallos = [], perfil = { goal: 'mantener' };
    const quien = { user: { id: 'a' } };
    const boton = { disabled: false, textContent: 'Guardar', dataset: {} };
    const f = new Function('sesion', 'sbActualizarPerfil', 'MI_PERFIL', 'apuntarFallo', 'toast', 'traducirError',
      sacar('function ocupado(') + sacar('function guardarPerfilY(') + ';return guardarPerfilY;')(
      quien, respuesta, perfil, (d) => fallos.push(d), (_i, t) => dicho.push(t), String);
    return { f, dicho, fallos, perfil, boton, quien };
  };
  let suelta, aplicado = 0;
  let m = montar(() => new Promise((si) => { suelta = si; }));
  const p = m.f({ goal: 'bajar' }, m.boton, () => aplicado++);
  ok(m.boton.disabled && /Guardando/.test(m.boton.textContent) && !aplicado, 'mientras guarda, el botón lo dice y nada cambia');
  m.f({ goal: 'subir' }, m.boton, () => { aplicado += 10; });
  suelta(); await p;
  ok(aplicado === 1 && m.perfil.goal === 'bajar', 'al contestar se aplica, y un doble toque no cuenta');
  ok(!m.boton.disabled && m.boton.textContent === 'Guardar', 'y el botón vuelve');

  aplicado = 0;
  m = montar(() => Promise.reject(new Error('sin red')));
  await m.f({ goal: 'bajar' }, m.boton, () => aplicado++);
  ok(aplicado === 0 && m.perfil.goal === 'mantener', 'si falla no se queda nada puesto');
  ok(/sin red/.test(m.dicho[0]) && m.fallos.length === 1 && !m.boton.disabled, 'se dice, se apunta y se puede reintentar');

  m = montar(() => new Promise((si) => { suelta = si; }));
  const q = m.f({ goal: 'bajar' }, m.boton, () => aplicado++);
  m.quien.user = { id: 'b' }; suelta(); await q;
  ok(aplicado === 0 && m.perfil.goal === 'mantener', 'si entró otra persona, no se le aplica a ella');

  const obj = cuerpo("document.getElementById('objGuardar').addEventListener(");
  ok(/reg\.objetivo = tenia;[\s\S]*guardarPerfilY\([\s\S]*reg\.objetivo = quiere;/.test(obj),
     'el objetivo vuelve al que tenía hasta que la base diga que sí');
}

console.log('\nLo de una cuenta no pasa a la siguiente');
{
  const el = {};
  const doc = { getElementById: (i) => (el[i] = el[i] || { value: 'de la anterior', defaultValue: 'x', textContent: 'Ana', innerHTML: '' }) };
  const reg = { sexo: 'm', objetivo: 'bajar', dias: 5 }, quitado = [], marcas = [];
  let avatar = 'foto';
  const salida = new Function('document', 'reg', 'marcarUno', 'marcarEn', 'cajaCond', 'leerMetas', 'pintarAvatarGuardado',
    'localStorage', 'CLAVE_CAMBIOS', 'calcularMacros', 'revisarConsentimiento', 'pintarMetasDesde',
    'var CONSENTIMIENTO_SALUD="ayer", MI_PERFIL={id:1}, PERFIL_DE="a", METAS_HIST=[1], METAS_HIST_DE="a", metasVigentes=1;' +
    sacar('function limpiarCuentaAnterior(') +
    ';limpiarCuentaAnterior();return {CONSENTIMIENTO_SALUD,MI_PERFIL,PERFIL_DE,METAS_HIST};')(
    doc, reg, () => {}, (_c, l) => marcas.push(l), {}, () => ({}), (u) => { avatar = u; },
    { removeItem: (k) => quitado.push(k) }, 'cambios', () => {}, () => {}, () => {});
  ok(['regNotaSalud', 'regEdad', 'regAltura', 'regPeso', 'goalP'].every((i) => el[i].value === 'x'), 'nota, edad, altura, peso y metas se vacían');
  ok(['profNombre', 'profEmail', 'saludoNombre'].every((i) => el[i].textContent === ''), 'el nombre y el correo también');
  ok(avatar === null && marcas[0].length === 0 && salida.CONSENTIMIENTO_SALUD === null, 'y la foto, las condiciones y el permiso');
  ok(salida.MI_PERFIL === null && !salida.METAS_HIST.length && quitado[0] === 'cambios' && reg.sexo === 'h' && reg.dias === 3, 'y lo demás que se calcula con eso');

  const caja = {};
  new Function('avatarBox', 'url', sacar('function pintarAvatarGuardado(') + ';pintarAvatarGuardado(url);')(caja, null);
  ok(/i-persona/.test(caja.innerHTML), 'sin foto sale el muñeco, no la cara de otro');
  ok(/getElementById\('regNotaSalud'\)\.value = p\.nota_salud \|\| '';/.test(sacar('function volcarPerfilEnRegistro(')), 'y una nota vacía se pinta vacía');
  const salir = cuerpo("document.getElementById('cerrarSesion').addEventListener(");
  ok(/limpiarCuentaAnterior\(\);/.test(salir), 'se limpia al cerrar sesión');
  ok(/if\(PERFIL_DE && PERFIL_DE !== sesion\.user\.id\) limpiarCuentaAnterior\(\);\s*PERFIL_DE = sesion\.user\.id;/
     .test(sacar('function cargarDatos(')), 'y al entrar otra persona con la sesión caducada');
  ok(!/@gmail|>Eduardo</.test(HTML), 'la pantalla no trae puesto el nombre ni el correo de nadie');
}

console.log('\nDesde cuándo tienes esas calorías');
{
  const f = new Function('isoDe', 'calDe', sacar('function cambiosDeMetas(') + ';return cambiosDeMetas;')(
    (d) => d.toLocaleDateString('sv'), (m) => m.P * 4 + m.C * 4 + m.G * 9);
  const v = (dia, P, por = 'yo') => ({ user_id: 'yo', desde: new Date(2026, 4, dia, 12).toISOString(), proteina_g: P, carbos_g: 100, grasas_g: 50, cambiado_por: por });
  const r = f([v(20, 120), { ...v(20, 999), desde: new Date(2026, 4, 20, 9).toISOString() }, v(12, 110), v(8, 110, 'coach'), v(1, 90)]);
  ok(r.map((x) => x.P).join() === '120,110,90', 'un cambio por día y sin repetidos', r.map((x) => x.P).join());
  ok(r[1].dia.getDate() === 8 && r[1].otro && !r[0].otro, 'cuenta desde el primero que lo puso, y dice si fue otro');
  ok(r[0].cal === 120 * 4 + 400 + 450, 'con sus calorías');
  ok(f(null).length === 0 && f([{ desde: null }]).length === 0, 'sin historial, nada');

  const pinta = (hist, vig) => {
    const el = { metasDesdeBtn: {}, metasDesde: {}, metasAntes: {} };
    new Function('document', 'METAS_HIST', 'metasVigentes', 'fechaDeMeta', 'mil',
      sacar('function pintarMetasDesde(') + ';pintarMetasDesde();')({ getElementById: (i) => el[i] }, hist, vig, () => '20 may', String);
    return el;
  };
  let e = pinta(r, { P: 120, C: 100, G: 50 });
  ok(e.metasDesdeBtn.hidden === false && e.metasDesde.textContent === 'Desde el 20 may' && /antes 1290 cal/.test(e.metasAntes.innerHTML), 'la línea dice la fecha y lo de antes', e.metasAntes.innerHTML);
  const igual = [{ ...r[0] }, { ...r[1], cal: r[0].cal }];
  ok(/^cambió el reparto</.test(pinta(igual, { P: 120, C: 100, G: 50 }).metasAntes.innerHTML), 'con las mismas calorías no repite el número');
  ok(pinta(r, { P: 121, C: 100, G: 50 }).metasDesdeBtn.hidden && pinta([], { P: 1, C: 1, G: 1 }).metasDesdeBtn.hidden, 'y se calla si no corresponde a lo puesto');
  ok(/&user_id=eq\.' \+ de/.test(sacar('function traerMetasHist(')), 'solo pide las suyas');
}

console.log('\nCalorías por debajo de lo sano');
{
  const min = (faltan, suelo) => new Function('faltanParaCalcular', 'sueloDeAhora',
    sacar('function minimoDeMetas(') + ';return minimoDeMetas();')(() => faltan, () => suelo);
  ok(min([], 1500).cal === 1500 && min([], 1500).suyo, 'con sus datos, lo que gasta en reposo');
  ok(min(['sexo'], 1900).cal === 1200 && !min(['sexo'], 1900).suyo, 'sin ellos, el piso general');
  ok(min([], 1000).cal === 1200 && min([], null).cal === 1200, 'y nunca menos de 1.200');

  const abrir = (m) => {
    const el = {}, dicho = []; let abierto = false;
    new Function('document', 'leerMetas', 'mismasMetas', 'metasVigentes', 'metasPendientes', 'calDe', 'toast', 'mil',
      'minimoDeMetas', 'weekConfirm', sacar('function pedirConfirmacionMetas(') + ';pedirConfirmacionMetas();')(
      { getElementById: (i) => (el[i] = el[i] || {}) }, () => m, () => false, null, null,
      (x) => x.P * 4 + x.C * 4 + x.G * 9, (_i, t) => dicho.push(t), String, () => ({ cal: 1500, suyo: true }),
      { classList: { add: () => { abierto = true; } } });
    return { el, dicho, abierto };
  };
  let r = abrir({ P: 0, C: 0, G: 0 });
  ok(!r.abierto && r.dicho.length === 1, 'cero no se acepta');
  r = abrir({ P: 100, C: 100, G: 40 });
  ok(r.abierto && r.el.wcAviso.className === 'wc-warn' && /1500/.test(r.el.wcAviso.textContent) && /todos modos/.test(r.el.wcAccept.textContent), 'poco: avisa y deja');
  r = abrir({ P: 150, C: 200, G: 60 });
  ok(r.abierto && r.el.wcAviso.className === 'wc-safe' && r.el.wcAccept.textContent === 'Sí, guardar', 'normal: como siempre');
  ok(/getElementById\('metasCancelar'\)\.addEventListener\('click', cancelarMetas\)/.test(APP) && /id="metasCancelar"/.test(HTML), 'y hay Cancelar junto a Aceptar');
}

console.log('\nEl archivo de tus datos');
{
  const correr = async ({ movil = true, puede = true, si = true, falla = null }) => {
    const h = [];
    const como = await new Function('window', 'File', 'navigator', 'apuntarFallo', 'guardarArchivo', 'preguntar',
      sacar('function entregarArchivo(') + ';return entregarArchivo("a.json","{}");')(
      { matchMedia: () => ({ matches: movil }) }, class {},
      { canShare: () => puede, share: () => { h.push('menu'); return falla ? Promise.reject(falla) : Promise.resolve(); } },
      () => {}, () => h.push('baja'), () => { h.push('pregunta'); return Promise.resolve(si); });
    return h.join() + '|' + como;
  };
  ok(await correr({ movil: false }) === 'baja|Descargado', 'en la computadora baja como siempre');
  ok(await correr({ puede: false }) === 'baja|Descargado', 'y donde no se pueda compartir, también');
  ok(await correr({}) === 'pregunta,menu|Listo', 'en el teléfono abre el menú');
  ok(await correr({ si: false }) === 'pregunta|', 'cancelar no dice que se guardó');
  ok(await correr({ falla: { name: 'AbortError' } }) === 'pregunta,menu|', 'cerrar el menú tampoco');
  ok(await correr({ falla: { name: 'NotAllowedError' } }) === 'pregunta,menu,baja|Descargado', 'y si el menú falla, se descarga');
}

console.log('\nEliminar la cuenta no calla las fotos que se quedan');
{
  const correr = async (fotos) => {
    const el = { borrarFotosAviso: { hidden: true }, borrarCancelar: {} }, h = []; let toque;
    const boton = { disabled: false, textContent: 'Eliminar mi cuenta', addEventListener: (_e, f) => { toque = f; } };
    new Function('document', 'borrarConfirmar', 'borrarMisFotosDelBucket', 'sbRpc', 'localStorage', 'location', 'toast', 'traducirError',
      'var borrarSinFotos = false, borrandoCuenta = false;' + sacar("borrarConfirmar.addEventListener('click', function(){") + ');')(
      { getElementById: (i) => el[i] }, boton, () => Promise.resolve(fotos), (n) => { h.push(n); return Promise.resolve(); },
      { clear: () => h.push('limpia') }, { reload: () => h.push('recarga') }, (_i, t) => h.push(t), String);
    toque.call(boton); await tras();
    const uno = h.join(); const aviso = !el.borrarFotosAviso.hidden, dice = boton.textContent, libre = !boton.disabled;
    toque.call(boton); await tras();
    return { uno, aviso, dice, libre, dos: h.join() };
  };
  let r = await correr(false);
  ok(r.uno === '' && r.aviso && r.libre && /todos modos/.test(r.dice), 'si fallan las fotos se para y lo dice', r.uno);
  ok(r.dos === 'borrar_mi_cuenta,limpia,recarga', 'al segundo toque no atrapa a nadie', r.dos);
  r = await correr(true);
  ok(r.uno === 'borrar_mi_cuenta,limpia,recarga' && !r.aviso, 'y si van bien, de un toque');
  ok(!/No queda copia/.test(HTML + leer('docs', 'legal.md')), 'ya no promete que no queda copia');
}

console.log('\nCumpleaños, contraseña y foto');
{
  const cumple = async (valor, edad) => {
    let mandado; const el = { regEdad: { value: 30 } }, h = [];
    new Function('sbActualizarPerfil', 'edadDeNacimiento', 'isoDe', 'HOY', 'MI_PERFIL', 'document', 'calcularMacros',
      'actualizarSemana', 'pintarCumplePerfil', 'cerrarCumple', 'toast', 'revisarCumple', 'apuntarFallo', 'traducirError', 'v',
      sacar('function guardarCumple(') + ';guardarCumple(v);')(
      (c) => { mandado = c; return Promise.resolve(); }, () => edad, () => '', 0, {}, { getElementById: (i) => el[i] },
      () => h.push('cuenta'), () => {}, () => {}, () => {}, () => {}, () => {}, () => {}, String, valor);
    await tras();
    return { mandado, edad: el.regEdad.value, h };
  };
  let r = await cumple('1990-01-01', 36);
  ok(r.mandado.age === 36 && r.edad === 36 && r.h.length === 1, 'la edad nueva cuenta al momento');
  r = await cumple('2020-01-01', 6);
  ok(!('age' in r.mandado) && r.edad === 30, 'una edad que la base rechaza no viaja');
  r = await cumple(null, null);
  ok(r.mandado.nacimiento === null && r.edad === 30, 'y quitarla no borra la edad');

  const clave = async (si, falla) => {
    const el = { profClave: {} }, h = []; const b = { disabled: false };
    new Function('sesion', 'document', 'preguntar', 'sbRecuperar', 'toast', 'apuntarFallo', 'traducirError',
      cuerpo("document.getElementById('profClaveBtn').addEventListener(")).call(b,
      { user: { email: 'ana@ejemplo.test' } }, { getElementById: (i) => el[i] }, () => Promise.resolve(si),
      (c) => { h.push(c); return falla ? Promise.reject(new Error('x')) : Promise.resolve(); }, () => {}, () => {}, String);
    await tras();
    return h.join() + '|' + (el.profClave.innerHTML || '') + '|' + b.disabled;
  };
  ok(await clave(false) === '||false', 'sin confirmar no se manda ningún correo');
  ok(/^ana@ejemplo\.test\|Revisa tu correo.*false$/.test(await clave(true)), 'confirmado, va a su correo');
  ok(/Cambiar.*false$/.test(await clave(true, true)), 'y si falla se puede repetir');

  const g = cuerpo("document.getElementById('avaGuardar').addEventListener(");
  ok(/pintarAvatarGuardado\(MI_PERFIL && MI_PERFIL\.avatar_url\)/.test(g), 'una foto que no se guardó no se queda puesta');
}

{
  const correr = (perfil) => new Function('MI_PERFIL', 'leerMetas', 'calDe', 'gastoEstimado',
    sacar('function cuidarLaProteina(') + ';return cuidarLaProteina();')(perfil, () => ({}), () => 0,
    () => { throw new Error('no'); });
  ok(correr({ weight_kg: null }) === false, 'sin peso no se le sube la proteína');
  ok(/if\(MI_PERFIL && MI_PERFIL\.weight_kg == null\) return false;/.test(sacar('function cuidarLaProteina(')), 'con el peso de relleno');
}

console.log(`\n${bien} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
