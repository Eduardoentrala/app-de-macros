// Una hoja más alta que la pantalla se salía por arriba, sin forma de llegar.
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../docs/estilos/pantallas.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const hoja = (css.match(/\n\.sheet\{([^}]*)\}/) || [])[1] || '';
let mal = 0;
const ok = (c, q) => { if (!c) mal++; console.log((c ? '  ok  ' : '  FALLA  ') + q); };
ok(/max-height:\d+%/.test(hoja) && /overflow-y:auto/.test(hoja), 'toda hoja tiene tope y se desliza por dentro');
ok(/\.sheet > \*\{flex-shrink:0;\}/.test(css), 'y lo de dentro no se aplasta para caber');
process.exit(mal ? 1 : 0);
