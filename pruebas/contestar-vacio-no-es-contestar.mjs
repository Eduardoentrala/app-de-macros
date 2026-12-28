// Una respuesta vacía pintaba una burbuja en blanco, o cerraba la semana sin decir nada.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let mal = 0;
const ok = (c, q) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q); };
const cond = (t) => { const i = APP.indexOf(t), a = APP.lastIndexOf('if(', i); return new Function('r', 'return ' + APP.slice(a + 2, i).replace(/throw new Error\($/, '').trim() + ';'); };
const chat = cond("'No me llegó la respuesta"), sem = cond("'No pude revisar tu semana");
ok(chat(null) && chat({}) && chat({ respuesta: '  ' }), 'chat vacío: es un fallo');
ok(!chat({ respuesta: 'Hola' }) && !chat({ respuesta: '', alimentos: [{}] }), 'con texto, o solo con comida, vale');
ok(sem(null) && sem({ mensaje: '' }) && !sem({ mensaje: 'Vas bien' }), 'el cierre sin mensaje no cuenta');
ok(APP.indexOf("'No pude revisar tu semana") < APP.indexOf('guardarChequeo(r, laFoto)'), 'y se mira antes de guardarlo');
process.exit(mal ? 1 : 0);
