// La sesión caduca con apuntes esperando señal: tienen que seguir ahí al volver a entrar.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q, x) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q + (c ? '' : ' :: ' + JSON.stringify(x))); };
const fn = (n) => { const i = APP.indexOf('  function ' + n + '('); if (i < 0) throw new Error(n); return APP.slice(i, APP.indexOf('\n  }\n', i) + 5); };
const correr = async (falla) => {
  const m = new Function('falla', `
    var sesion = { user: { id: 'yo' } }, COLA = [1,2,3].map(function(n){ return { dueno: 'yo', ruta: '/x' + n, op: {} }; });
    var navigator = { onLine: true }, enviados = 0, aviso = null, subidas = [];
    function colaGuardar(){ return 0; } function pintarPendientes(){} function avisarSubidos(a, b){ aviso = [a, b]; }
    function sbFetch(r){ enviados++; return falla(r, function(s){ sesion = s; }, sesion).then(function(){ subidas.push(r); }); }
    var colaVaciando = false;
    ${fn('sinConexion')} ${fn('esperaMejorMomento')} ${fn('vaciarCola')}
    return { vaciarCola: vaciarCola, ver: function(){ return { quedan: COLA.length, enviados: enviados, aviso: aviso, subidas: subidas }; }, entrar: function(u){ sesion = { user: { id: u } }; } };`)(falla);
  await m.vaciarCola();
  return m;
};
const con = (s) => { const e = new Error('Error ' + s); e.status = s; return e; };
let sirve = false;
const caduca = (r, poner, ses) => {
  if (sirve) return Promise.resolve();
  if (ses) { poner(null); return Promise.reject(Object.assign(new Error('Sesión caducada'), { status: 401 })); }
  return Promise.reject(con(401));
};
let m = await correr(caduca), v = m.ver();
ok(v.quedan === 3 && !v.aviso, 'caduca la sesión: los tres apuntes se quedan', v);
ok(v.enviados === 1, 'y no se manda nada más sin sesión', v);
sirve = true; m.entrar('otra'); await m.vaciarCola();
ok(m.ver().quedan === 3, 'si entra otra persona, no se suben a su cuenta', m.ver());
m.entrar('yo'); await m.vaciarCola();
ok(m.ver().quedan === 0 && m.ver().subidas.join() === '/x1,/x2,/x3', 'al volver a entrar suben, y en orden', m.ver());
v = (await correr(() => Promise.reject(con(401)))).ver();
ok(v.quedan === 3, 'un 401 suelto tampoco los tira', v);
v = (await correr((r) => (r === '/x2' ? Promise.reject(con(400)) : Promise.resolve()))).ver();
ok(v.quedan === 0 && v.aviso.join() === '2,1', 'un dato inválido sí se tira y se avisa, para no atascar', v);
// Y lo que se apunta con el servidor caído un rato, también espera.
for (const n of ['sbQuitarAlimento', 'sbGuardarPeso'])
  ok(/sinConexion\(e\) (\|\||&& !)|!sinConexion\(e\) && !esperaMejorMomento/.test(fn(n)) && /esperaMejorMomento\(e\)/.test(fn(n)), n + ' espera con un 503');
const alta = APP.slice(APP.indexOf('FILAS_DIARIO.push(fila);'), APP.indexOf('function quitarFila(id)'));
ok(/esperaMejorMomento\(e\)/.test(alta), 'y la comida apuntada');
ok(/fin\.status = 401;/.test(APP) && /\|\| ULTIMO_DUENO;/.test(fn('encolar')), 'lo guardado al caducar la sesión sigue teniendo dueño');
process.exit(mal ? 1 : 0);
