// Cuándo sale el chequeo semanal.
//
// Es una regla que no se ve fallar: si se rompe, o le sale a alguien todos
// los días —y deja de contestarlo— o no le sale nunca y esa semana nadie le
// ajusta nada. Ninguna de las dos cosas da error en pantalla.
//
// La regla, entera:
//   · Sale al empezar su semana.
//   · Deja de salir cuando lo CONTESTAN, no cuando se les enseña.
//   · Quien manda es la base, no el navegador: contestado en el teléfono
//     no vuelve a salir en la tablet.
//   · Y no insiste el mismo día si lo cerraron.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = readFileSync(join(RAIZ, 'docs', 'app.js'), 'utf8');
const HTML = readFileSync(join(RAIZ, 'docs', 'index.html'), 'utf8');

let ok = 0, mal = 0;
const check = (n, cond, extra = '') => {
  if (cond) { ok++; console.log(`  PASA  ${n}`); }
  else { mal++; console.log(`  FALLA ${n}${extra ? '\n        ' + extra : ''}`); }
};

const ini = APP.indexOf('function revisarChequeoPendiente(');
const fin = APP.indexOf('\n  // Tocar el bloque abre las preguntas', ini);
const fn = ini >= 0 ? APP.slice(ini, fin > ini ? fin : ini + 2000) : '';

console.log('\n— Ya no vive en Perfil —');
{
  check('no hay fila "Mi semana" en Perfil', !HTML.includes('profSemanaBtn'));
  check('ni codigo que la busque', !APP.includes('profSemanaBtn'),
    'un getElementById a algo que no existe revienta el arranque');
  // Sigue existiendo la hoja: lo que se quito es el acceso manual.
  check('pero la hoja sigue ahi', HTML.includes('id="chequeoSheet"'));
}

console.log('\n— Lo decide la base, no el navegador —');
{
  check('la funcion existe', fn.length > 0);
  check('consulta chequeos_semanales', fn.includes('/rest/v1/chequeos_semanales'));
  check('filtrando por esta persona', fn.includes('user_id=eq.'));
  // Por RANGO y no por el día exacto. El día de inicio de semana se movió a
  // lunes para todos, y quien la tenía en martes guardó su chequeo con el
  // martes: preguntando por el lunes exacto no aparece, y se le reabriría el
  // cuestionario de una semana que ya contestó -otra consulta de IA, y un
  // segundo ajuste de calorías por el mismo periodo-.
  check('y por esta semana, entera',
    fn.includes('semana=gte.') && fn.includes('semana=lt.'),
    'con «semana=eq.» un cambio del día de inicio reabre chequeos ya contestados');
  check('lo unico que lo apaga es que exista la fila',
    /pintarChequeoPendiente\(!\(filas && filas\.length\)\)/.test(fn),
    'esta es la linea que hace que deje de salir al contestarlo');
}

console.log('\n— No salta una ventana: se queda un bloque —');
{
  // ESTO ES LO QUE FALLÓ DOS VECES. La hoja saltaba sola al abrir la app.
  // Quien entraba a apuntar el desayuno se la encontraba en la cara, la
  // cerraba por reflejo, y se quedaba sin calorías nuevas TODA LA SEMANA.
  //
  // Se intentó parchear con marcas de "ya te la enseñé" -primero en
  // localStorage, luego en sessionStorage- y cada intento repetía el mismo
  // error de fondo: la app decidía por su cuenta que ya estaba visto.
  //
  // Una ventana se cierra por reflejo. Un bloque espera.
  check('no hay hoja que salte sola', !/setTimeout\(abrirChequeo/.test(APP),
    'una hoja que salta al abrir se cierra sin leerla, y ahi se pierde la semana');
  check('ni marcas de «ya te la enseñe»',
    !/CLAVE_CHEQUEO/.test(APP),
    'cualquier marca puesta antes de contestar acaba enterrando el chequeo');

  check('hay un bloque en el Diario', /id="chequeoPend"/.test(HTML));
  // Nace oculto: sin saber si está contestado, enseñarlo seria mentir a
  // quien ya lo llenó.
  check('nace oculto', /id="chequeoPend" hidden/.test(HTML));
  // SIN BOTÓN DE CERRAR, y no por descuido.
  const bloque = HTML.slice(HTML.indexOf('id="chequeoPend"'),
                            HTML.indexOf('</button>', HTML.indexOf('id="chequeoPend"')));
  check('no se puede cerrar', !/cerrar|aria-label="Cerrar|×/i.test(bloque),
    'si se puede quitar sin contestar, volvemos al fallo de siempre');
  // Botón y no div: se alcanza con teclado y un lector de pantalla lo
  // anuncia como pulsable.
  check('es un boton de verdad', /<button class="chq-pend"/.test(HTML));
  // POR DELEGACIÓN, no enganchado al elemento.
  //
  // Estaba enganchado directo y a Eduardo no le funcionaba: «hace la
  // animación de tocar el botón pero no hace nada». Esa frase lo dice todo:
  // la animación es CSS y sale sola; lo que faltaba era el JavaScript.
  //
  // No se reprodujo -en el navegador de pruebas funcionaba, el elemento
  // existe cuando se pide el script, y nada reescribe esa zona-. Cuando no
  // se encuentra la causa se quita la clase entera de fallo: con delegación
  // da igual cuándo corra el script, si el elemento se reemplaza, o el
  // orden. El toque se escucha en `document`, que existe siempre.
  check('tocarlo abre las preguntas',
    /document\.addEventListener\('click', function\(e\)\{[\s\S]{0,200}closest\('#chequeoPend'\)[\s\S]{0,200}abrirChequeo\(\)/.test(APP),
    'enganchado al elemento, cualquier cosa que lo reemplace deja el boton muerto');
  // Y si abrirChequeo reventara, el sintoma en pantalla seria EXACTAMENTE
  // el mismo -animacion si, nada despues- y volveriamos a estar a ciegas.
  check('y si algo revienta, se ve', /No pude abrir las preguntas/.test(APP),
    'otro silencio con el mismo sintoma nos dejaria igual que al principio');

  // Cerrar la hoja NO cuenta como contestarla: el bloque sigue ahi.
  const cerrar = APP.slice(APP.indexOf("getElementById('chqCerrar').addEventListener"),
                           APP.indexOf("getElementById('chqCerrar').addEventListener") + 200);
  check('cerrar la hoja no apaga el bloque', !/pintarChequeoPendiente/.test(cerrar),
    'cerrar sin contestar no es haber contestado');

  // Si la consulta falla no se enseña: avisar de algo ya contestado lleva a
  // gastar otra consulta de IA y a un segundo ajuste por el mismo periodo.
  // Como el bloque es fijo y no una ventana de una sola oportunidad, se
  // vuelve a mirar en cuanto se abra la app otra vez.
  check('si la consulta falla, no se inventa nada',
    /\['catch'\]\(function\(\)\{[\s\S]{0,400}pintarChequeoPendiente\(false\);/.test(fn));
}

console.log('\n— Contestarlo es lo que la entierra —');
{
  // guardarChequeo escribe la fila que la consulta de arriba mira. Si
  // dejara de escribirla, el cuestionario volveria cada dia para siempre.
  const g = APP.slice(APP.indexOf('function guardarChequeo('),
                      APP.indexOf('function macrosDeHoy('));
  check('guardarChequeo escribe en chequeos_semanales',
    g.includes('/rest/v1/chequeos_semanales'));
  check('con la semana como clave', /semana: isoDe\(anclaSemana\)/.test(g));
  check('y se guarda tanto si ajusto como si no', /ajusto: !!r\.ajusto/.test(g),
    'que no se ajustara tambien es una respuesta, y tiene que enterrar la hoja');
  check('se llama al recibir la respuesta',
    (APP.match(/guardarChequeo\(/g) || []).length >= 2);
}

console.log('\n— No salta encima de nadie —');
{
  // Antes esto pedía un `setTimeout` antes de abrir la hoja: se daba por
  // hecho que la hoja iba a saltar y solo se discutía cuándo. Ya no salta
  // ninguna, así que el retraso sobra —el bloque no interrumpe a nadie— y
  // pedirlo obligaría a devolver la ventana que causó el problema.
  check('nada se abre solo al entrar', !/setTimeout\(abrirChequeo/.test(APP));
  check('y solo se mira con sesion', /if\(!sesion \|\| !sesion\.user\) return/.test(fn));
}

console.log('\n— El trabajo sin lastre también cuenta —');
{
  // `reps × peso` dejaba en CERO todo lo hecho con el peso del cuerpo: diez
  // dominadas al fallo valían lo mismo que no haber ido. Y de paso hundía la
  // base contra la que se compara, así que cualquier cambio se convertía en
  // un porcentaje absurdo: un "+157%" donde la app de referencia enseñaba
  // "+25%", con las mismas series.
  const i = APP.indexOf('function volumenDeSerie(');
  check('hay una sola regla para todos los sitios', i > 0);
  check('sin peso, cada repetición cuenta 1',
    /return peso > 0 \? reps \* peso : reps;/.test(APP.slice(i, i + 200)));

  // Los tres sitios donde se cuenta volumen usan la misma función: si uno
  // se quedara con la vieja, la tarjeta y lo guardado dirían cosas distintas.
  check('la usan la tarjeta y el guardado',
    (APP.match(/volumenDeSerie\(/g) || []).length >= 3);
  check('no queda ningún «reps * peso» suelto', !/vol \+= reps \* peso/.test(APP));

  // LO QUE EVITA UN SALTO FALSO: las sesiones guardadas traen el volumen
  // calculado con la formula vieja. Compararlo contra el de hoy daria una
  // mejora enorme la primera semana solo por el cambio de cuenta.
  const j = APP.indexOf('(s.exercises || []).forEach(');
  const hist = APP.slice(j, j + 1400);
  check('el historial se recalcula con la regla de ahora',
    /e\.series\.reduce\(function\(t, x\)\{[\s\S]{0,120}volumenDeSerie\(Number\(x\.reps\)/.test(hist));
  // Hubo sesiones antes de guardar las series: esas se quedan con lo que hay.
  check('y si una sesión vieja no trae series, usa lo que haya',
    /: Number\(e\.volumen\) \|\| 0;/.test(hist));
}

console.log('\n— El porcentaje se mueve mientras entrenas —');
{
  // Antes solo se pintaba lo decidido al guardar. El motivo era bueno -a
  // media rutina el número diría "-70%" y asusta-, pero aquí las series se
  // cargan con los números de la sesión anterior: el volumen arranca igual
  // que la última vez y solo se mueve cuando la persona cambia algo, que es
  // justo cuando quiere saber si va mejor o peor.
  const i = APP.indexOf('function recalcCard(');
  const trozo = i > 0 ? APP.slice(i, i + 2600) : '';
  check('se calcula en vivo', /pintarPorcentaje\(badge, Math\.round\(\(vol - prev\) \/ prev \* 100\)\)/.test(trozo));

  // Sale al tocar algo y se va al guardar. Son tres situaciones distintas y
  // las tres importan:
  //   abrir la rutina   → nada (las series traen los números de la última
  //                       vez: diría "igual al anterior" sin haber hecho ya)
  //   cambiar algo      → el porcentaje, en vivo
  //   guardar la sesión → se va; el número que importa es el de la próxima
  check('sin tocar nada no se enseña',
    /if\(!card\.hasAttribute\('data-tocado'\)\)\{[\s\S]{0,80}badge\.textContent = ''; return;/.test(trozo),
    'al reabrir la rutina saldría "igual al anterior" en todas las tarjetas');
  check('tocar una serie lo enciende',
    /card\.setAttribute\('data-tocado', '1'\);\s*\n\s*recalcCard\(card\);/.test(APP));
  check('y guardar la sesión lo apaga',
    /c\.removeAttribute\('data-tocado'\);/.test(APP));
  // Y se repinta después de guardar, que es lo que apaga los porcentajes en
  // pantalla.
  //
  // SE MIRA LA FUNCIÓN ENTERA, contando llaves. Antes se cortaba una
  // ventana de 4000 caracteres desde el manejador del botón, y el día que
  // la función creció —el cierre automático de las dos horas— el `recalcAll`
  // se quedó fuera de la ventana y esto salió rojo sin que nada se hubiera
  // roto. Es el mismo fallo que ya se pagó en `cierre-semana`.
  const g = (() => {
    const i = APP.indexOf('function guardarSesionAhora(opciones){');
    if (i < 0) return '';
    let n = 0, j = APP.indexOf('{', i);
    for (; j < APP.length; j++) {
      if (APP[j] === '{') n++;
      else if (APP[j] === '}') { n--; if (!n) return APP.slice(i, j + 1); }
    }
    return '';
  })();
  check('se encuentra el guardado de sesión', g.length > 500, `${g.length} caracteres`);
  check('se repinta después de guardar, para que se apague de verdad',
    /removeAttribute\('data-tocado'\)[\s\S]*recalcAll\(\);/.test(g));

  // Ya no queda el veredicto que sobrevivía al guardado.
  check('no queda el porcentaje que se quedaba pegado',
    !/data-veredicto/.test(APP) && !/function pintarVeredicto/.test(APP));

  // ---- Y CONTRA QUÉ SE COMPARA ----
  // Esto es lo que hacía que no apareciera NUNCA: `data-prev-vol` se ponía
  // en un solo sitio, al guardar, sobre el elemento vivo. Al cerrar la app
  // la rutina se reconstruye desde la base y ese atributo no se reponía, así
  // que recalcCard salía por "no hay sesión anterior" y no enseñaba nada.
  const iRef = APP.indexOf('function ponerReferencias(');
  const ref = iRef > 0 ? APP.slice(iRef, iRef + 1700) : '';
  check('la referencia se repone al cargar', iRef > 0);
  // POR LA LLAVE, no por el nombre tal cual: tres ejercicios suyos tenian
  // el historial partido en dos por un espacio o una letra de mas.
  check('sale del historial de sesiones',
    /var hist = HISTORIAL\[llaveEjercicio\(nombre\)\];/.test(ref));
  check('y es el volumen de la última', /hist\[hist\.length - 1\]/.test(ref));
  // Por nombre y no por id de fila: así sobrevive a reordenar la rutina, y
  // si borras un ejercicio y lo recreas sigue comparando contra lo que
  // levantabas antes, que es lo que la persona espera.
  check('se empareja por nombre', /el\.childNodes\[0\]\.textContent\.trim\(\)/.test(ref));
  check('sin historial, sin referencia', /card\.removeAttribute\('data-prev-vol'\)/.test(ref));

  // Los tres momentos en que las tarjetas se rehacen.
  check('al cambiar de día', /if\(typeof ponerReferencias === 'function'\) ponerReferencias\(\)/.test(APP));
  // DENTRO de `sbCargarRutina`, y sin exigir el punto y coma: la cadena
  // sigue después con la bandera de «cargó» y con su catch, así que
  // atarse al `;` era atarse a que esa fuera la última línea.
  const cargaRutina = APP.slice(APP.indexOf('function sbCargarRutina()'),
                                APP.indexOf('// ---- Gráfica de progreso por ejercicio ----'));
  check('al terminar de cargar la rutina',
        /\.then\(ponerReferencias\)/.test(cargaRutina));
  // Y LA CARGA TIENE CATCH. Sin él, un bache de red dejaba el «Día 1»
  // de arranque en pantalla como si fuera su rutina, y el primer
  // guardado lo insertaba duplicado en la base.
  check('y si la carga falla, se dice y se marca que no cargó',
        /\['catch'\]/.test(cargaRutina) &&
        /RUTINA_CARGADA = false/.test(cargaRutina));
  // Las dos cargas van en paralelo: hace falta que las DOS llamen, porque
  // no se sabe cuál termina antes y hacen falta las tarjetas Y el historial.
  check('y al llegar el historial de sesiones',
    /pintarEjercicio\(\);[\s\S]{0,200}ponerReferencias\(\);/.test(APP));

  // Volumen cero es una tarjeta a medio llenar, no un retroceso del 100%.
  check('no grita -100% con la tarjeta a medio llenar',
    /if\(vol <= 0\)\{ badge\.className = 'ex-delta'; badge\.textContent = ''; return; \}/.test(trozo));
  // Sin sesión anterior no hay con qué comparar.
  check('sin sesión anterior no inventa nada',
    /if\(prev === null \|\| !isFinite\(prev\) \|\| prev <= 0\)/.test(trozo));

  // Un solo sitio decide cómo se ve: separados, uno diría "+3%" y el otro
  // "3% más" sin que nadie lo notara.
  check('los dos caminos pintan igual', /function pintarPorcentaje\(badge, pct\)/.test(APP));
  check('subir y bajar se ven distinto',
    /'ex-delta show up'/.test(APP) && /'ex-delta show down'/.test(APP) && /'ex-delta show same'/.test(APP));
}

console.log('\n— El reloj también marca la serie —');
{
  // Poner el descanso ES haber terminado la serie: nadie descansa antes de
  // hacerla. Eran dos toques -la palomita y el reloj- para decir una sola
  // cosa, y el segundo se olvidaba.
  const i = APP.indexOf("var clock = e.target.closest('.clock-btn');");
  // La ventana creció de 1200 a 2000 el 21-dic-2026: el bloque se llevó un
  // comentario nuevo y lo que esta prueba mira se salió por abajo. No es
  // que se comprobara otra cosa; es que dejaba de verla.
  const trozo = i > 0 ? APP.slice(i, i + 2000) : '';
  check('el reloj existe y se atiende', i > 0);
  check('marca la palomita de SU fila',
    /var palomita = row \? row\.querySelector\('\.set-check'\) : null;/.test(trozo));
  check('poniéndola en verde', /palomita\.classList\.add\('done'\);/.test(trozo));
  // Alternar sería deshacer la serie al reiniciar el descanso. Volver a
  // darle al reloj es querer descansar otra vez, no borrar lo hecho.
  check('la añade, no la alterna', !/palomita\.classList\.toggle/.test(trozo));
  check('y arranca el descanso igual', /startRest\(restSeconds,/.test(trozo));
  // Marcar antes de arrancar: si startRest tardara o fallara, la serie ya
  // quedó marcada, que es lo que la persona vino a hacer.
  check('marca antes de arrancar el cronómetro',
    trozo.indexOf("classList.add('done')") < trozo.indexOf('startRest('));

  // Y que se guarde. No hace falta pedirlo aquí: hay un oyente de clic en
  // toda la lista que programa el guardado pase lo que pase.
  check('el clic programa el guardado solo',
    /exList\.addEventListener\('click', programarGuardado\);/.test(APP));

  // La palomita por su cuenta sigue alternando: tocarla es corregirse.
  const j = APP.indexOf("var chk = e.target.closest('.set-check');");
  // Se mira que ALTERNE, no la linea entera: el cuerpo crecio al arrancar
  // ahi el cronometro de la sesion, y fijar el texto exacto convierte
  // cualquier añadido en un falso rojo. Lo que no puede cambiar es el
  // `toggle`: con un `add`, tocarla dos veces no la apaga.
  check('tocar la palomita sigue alternando',
    /chk\.classList\.toggle\('done'\)/.test(APP.slice(j, j + 400)) &&
    !/chk\.classList\.add\('done'\)/.test(APP.slice(j, j + 400)));
}

console.log('\n— Y no se toca el de al lado sin querer —');
{
  // El fallo reportado: "toco el cuadro y se activa el cronómetro". No era
  // lógica -el código sale antes de llegar al reloj- sino tamaño: palomita
  // de 26 px, reloj de 33 y × de 20, separados 8. Una yema mide unos 50.
  const CSS = readFileSync(join(RAIZ, 'docs', 'estilos', 'pantallas.css'), 'utf8');

  check('los tres tienen blanco táctil ampliado',
    /\.set-check::after\{[\s\S]{0,90}position:absolute/.test(CSS) &&
    /\.clock-btn::after\{[\s\S]{0,90}position:absolute/.test(CSS) &&
    /\.rm-set::after\s*\{[\s\S]{0,90}position:absolute/.test(CSS));

  // Cada uno crece ALEJÁNDOSE del vecino: la palomita a la izquierda y el
  // reloj a la derecha. Si crecieran hacia dentro se solaparían, y "gana el
  // que esté encima" es igual de aleatorio que el problema original.
  check('la palomita crece hacia la izquierda',
    /\.set-check::after\{[^}]*inset:-11px -4px -11px -14px/.test(CSS));
  check('y el reloj hacia la derecha',
    /\.clock-btn::after\{[^}]*inset:-11px -10px -11px -4px/.test(CSS));

  // El hueco no puede engordar mucho: la fila tiene 375 px y cada píxel se
  // lo quita a los campos de reps y peso. Con hueco de 20 se quedaron en 35
  // px, y ahí no entra "102.5".
  const hueco = (CSS.match(/\.set-row-actions\{display:flex;gap:(\d+)px/) || [])[1];
  check('el hueco entre botones no se come los campos',
    hueco && Number(hueco) <= 12, `gap: ${hueco}px`);

  // Y que solo el reloj arranque el cronómetro. Es la mitad de la queja:
  // que la palomita NO lo dispare.
  //
  // SE MIRA QUIÉN LLAMA, no cuántas veces. Antes esto contaba las
  // apariciones de `startRest(` y exigía tres o menos, y eso se puso rojo
  // al hacer que el descanso sobreviviera a cerrar la app -que añade dos
  // llamadas que no arrancan nada, lo recuperan-. Un número no distingue
  // una llamada buena de una mala, que es justo lo que hay que vigilar.
  // De cada llamada se busca el marcador de su sitio MAS CERCANO hacia
  // atras. Una ventana de caracteres no vale: en `recuperarDescanso` hay
  // dos llamadas y la segunda queda lejisimos de la cabecera.
  const MARCAS = [
    ["var clock = e.target.closest('.clock-btn');", 'el reloj de la serie'],
    ["document.getElementById('restPlus')", 'el boton de +30 s'],
    ['function recuperarDescanso(){', 'recuperar el descanso guardado'],
  ];
  const sitios = [];
  for (const m of APP.matchAll(/startRest\(/g)) {
    if (APP.slice(m.index - 9, m.index) === 'function ') continue;   // la definicion
    let mejor = -1, quien = '??? ' + APP.slice(m.index - 90, m.index).replace(/\s+/g, ' ');
    for (const [marca, nombre] of MARCAS) {
      const i = APP.lastIndexOf(marca, m.index);
      if (i > mejor) { mejor = i; quien = nombre; }
    }
    sitios.push(quien);
  }
  const PERMITIDOS = MARCAS.map((m) => m[1]);
  check('solo arrancan el descanso los sitios de siempre',
    sitios.length > 0 && sitios.every((s) => PERMITIDOS.includes(s)),
    'llaman: ' + sitios.join(' | ') + '. Si hay uno nuevo, mira que no sea ' +
    'la palomita: tocar el cuadro de la serie no puede arrancar el descanso');
  const i = APP.indexOf("var chk = e.target.closest('.set-check');");
  // El `return` tiene que estar DENTRO del if de la palomita y ANTES de
  // que empiece el del reloj. Se mide por posicion y no por una linea
  // literal, que es lo que se rompio al meter el cronometro.
  const finChk = APP.indexOf("var clock = e.target.closest('.clock-btn');", i);
  check('el camino de la palomita corta antes del reloj',
    finChk > i && /return;/.test(APP.slice(i, finChk)),
    'sin ese return, tocar la palomita seguiría al reloj');
}

console.log('\n— Las palomitas se apagan al guardar la sesión —');
{
  // Marcan "esta serie ya la hice HOY", no "este ejercicio lleva palomita
  // para siempre". Si sobreviven, la próxima sesión empieza con todo dado
  // por hecho y dejan de significar nada.
  const i = APP.indexOf("getElementById('saveSessionBtn').addEventListener");
  // La ventana se mide a ojo sobre una funcion larga, asi que crece con
  // ella: al meterle el guardado de las series se quedo corta y las tres
  // comprobaciones de orden de abajo fallaron sin que nada estuviera mal.
  const f = APP.slice(i, i + 6400);
  check('se quitan al guardar', /querySelectorAll\('\.set-check\.done'\)[\s\S]{0,120}classList\.remove\('done'\)/.test(f));

  // El orden importa en los dos sentidos.
  const leer = f.indexOf(".set-check.done')");        // dentro de `detalle`
  const limpiar = f.indexOf("querySelectorAll('.set-check.done')");
  const guardar = f.indexOf('saveCurrentDay()');
  check('después de leer cuáles estaban marcadas', leer < limpiar,
    'limpiar antes perdería el dato que se guarda en el historial');
  check('y antes de persistir la plantilla', limpiar < guardar,
    'saveCurrentDay es quien las guarda: limpiar después no serviría de nada');

  // Y la otra mitad, que faltaba: quitar la clase por código NO dispara
  // ningún evento, así que `volcarRutina` no tenía nada pendiente y salía
  // sin guardar. La pantalla quedaba limpia y la base seguía con las
  // palomitas puestas; al reabrir la app volvían todas.
  check('se avisa de que hay algo que subir a la base',
    /programarGuardado\(\);\s*\n\s*saveCurrentDay\(\)/.test(f),
    'sin esto se limpian en pantalla pero no en el servidor');
  const avisar = f.indexOf('programarGuardado()');
  check('el aviso va después de limpiar', limpiar < avisar);
}

console.log('\n— Las barras siguen a su cifra —');
{
  // Cada modo pinta en su sentido: "consumido" se llena, "restantes" se
  // vacía. Una barra que se llena mientras el número de al lado baja es lo
  // que de verdad se contradice.
  const i = APP.indexOf('var llevado = meta > 0');
  const t = APP.slice(i, i + 220);
  check('se calcula lo llevado', /var llevado = meta > 0/.test(t));
  check('y en "restantes" se invierte', /var pct = restando \? 100 - llevado : llevado/.test(t),
    'sin esto las dos vistas pintan igual y una de las dos miente');
}

console.log('\n— El entreno entra en el ajuste semanal —');
{
  check('se piden las sesiones', /function datosDeEntreno\(/.test(APP));
  // Cuatro semanas y alineadas al día en que empieza SU semana. Antes eran
  // 13 días a secas, que solo cuadra si la revisión cae el mismo día de la
  // semana y no cuadra nunca para quien no empieza en lunes.
  check('de cuatro semanas, alineadas a su semana',
    /iniTendencia\.setDate\(iniTendencia\.getDate\(\) - 28\)/.test(APP));
  // Que la fecha de corte reparta entre las dos semanas, sin clavar la forma
  // de escribirlo: el reparto pasó a una variable intermedia cuando hubo que
  // contar además los DÍAS distintos, y esta comprobación se puso roja sin
  // que el reparto hubiera cambiado en nada. Lo que hace de verdad se
  // ejecuta en entrenos-del-mismo-dia.
  check('separadas por semana',
    /session_date >= corte/.test(APP) && /estaSemana : anterior/.test(APP));
  // Llega dentro del Promise.all que trae entreno, historial y cinturas a
  // la vez. Antes era `entreno: entreno`, cuando era la única consulta.
  check('y se mandan al asistente', /entreno: extra\[0\]/.test(APP));
  // Si falla la consulta, el ajuste sigue: quedarse sin ajuste por no poder
  // leer el gimnasio seria peor que ajustar sin ese dato.
  check('si falla, no bloquea el ajuste', /\['catch'\]\(function\(\)\{ return null; \}\)/.test(APP));

  const FN = readFileSync(
    join(RAIZ, 'supabase', 'functions', 'asistente', 'index.ts'), 'utf8');
  check('la función lo recibe', /cuerpo\.entreno/.test(FN));
  check('y solo lo menciona si llega', /const entreno = e[\s\S]{0,40}\?/.test(FN));
  // Lo que de verdad se quiere que aprenda: peso plano NO significa lo
  // mismo segun lo que pase en el gimnasio.
  check('sabe que subir volumen con peso plano es bueno',
    /volumen SUBIENDO[\s\S]{0,120}NO le toques nada/.test(FN));
  check('y que sin entrenar no faltan calorías',
    /le falta[\s\S]{0,30}est[ií]mulo/.test(FN));
}

console.log(`\n${ok} pasan · ${mal} fallan`);
process.exit(mal ? 1 : 0);
