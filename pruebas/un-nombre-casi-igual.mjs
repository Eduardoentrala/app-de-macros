// UN NOMBRE CASI IGUAL NO ES OTRO EJERCICIO
//
//  El historial va por nombre -y eso esta bien: sobrevive a reordenar la
//  rutina y a borrar y recrear un ejercicio-. Lo que no puede ir por
//  nombre tal cual es la COMPARACION, porque el nombre lo teclea una
//  persona.
//
//  Visto en datos de verdad el 19 de diciembre de 2026, corriendo las
//  funciones del fichero contra el historial real de la base: de 24
//  ejercicios suyos, DOS tenian el historial partido en dos.
//
//    · «Dominadas al fallo» y «Domindas al fallo»       -falta una a-  (4 y 17)
//    · «Laterales con mancuerna» y «...con mancuernas»  -sobra una s-  (6 y 14)
//
//  Partido el historial, se parte todo lo que cuelga: dos tarjetas, dos
//  graficas, y un consejo calculado sobre media historia.
//
//  HUBO UN TERCERO EN LA LISTA y no era suyo, era mio: «Peso muerto
//  femoralcon barra». Al traerme sus datos en trozos de 4000 caracteres
//  se perdio un espacio justo en la juntura. En la base solo hay un
//  nombre. Queda escrito porque la mitad invisible de este arreglo -la
//  llave- se justifico con ese caso, y no es verdad que lo hubiera: es
//  preventiva. Los casos de abajo la prueban igual, pero que nadie lea
//  que arreglo algo que estaba roto.
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');

let pasan = 0, fallan = 0;
const ok = (c, q, extra) => {
  if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); }
};

// La funcion DE VERDAD, sacada del fichero.
const trozo = (APP.match(/  function llaveEjercicio\([^)]*\)[\s\S]*?\n  \}/) || [''])[0];
const LL = new Function(trozo + '\nreturn llaveEjercicio;')();

console.log('\nLa llave junta lo que es el mismo ejercicio');
ok(typeof LL === 'function', 'la funcion esta en el fichero', 'no se encontro');

// EL CASO QUE LO MOTIVO, con sus nombres de verdad.
ok(LL('Peso muerto femoral con barra') === LL('Peso muerto femoralcon barra'),
   'un espacio de menos es el mismo ejercicio',
   LL('Peso muerto femoral con barra') + ' vs ' + LL('Peso muerto femoralcon barra'));

ok(LL('Press Banca') === LL('press banca'), 'y las mayusculas no importan');
ok(LL('Sentadilla búlgara') === LL('Sentadilla bulgara'), 'ni los acentos');
ok(LL('Remo a 45°') === LL('Remo a 45'), 'ni los signos');
ok(LL('  Curl  ') === LL('Curl'), 'ni los espacios de los lados');

// Y LO QUE NO PUEDE JUNTAR. Una letra de mas es otra palabra, y la llave
// no adivina: eso lo caza la pantalla de agregar, no esto.
ok(LL('Dominadas al fallo') !== LL('Domindas al fallo'),
   'pero un dedazo de verdad NO lo junta la llave',
   'si los juntara, juntaria tambien ejercicios distintos');
ok(LL('Press inclinado') !== LL('Press declinado'),
   'y dos ejercicios distintos siguen distintos');
ok(LL('Curl') !== LL('Curl martillo'), 'ni uno es el otro por empezar igual');

// NO SE QUEDA VACIA CON NADA RARO.
ok(LL(null) === '' && LL(undefined) === '' && LL('') === '',
   'sin nombre, llave vacia', JSON.stringify([LL(null), LL(undefined), LL('')]));
ok(LL(123) === '123', 'y un numero no la rompe', String(LL(123)));
ok(LL('°°°') === '', 'un nombre de puros signos da llave vacia', LL('°°°'));

// ------------------------------------------------------------------
console.log('\nY se usa en los dos lados, al escribir y al leer');

// Si se usara solo al leer, no encontraria nada; si solo al escribir,
// tampoco. Por eso se comprueban los dos extremos en el fichero.
// Y DE DONDE SALE LA LLAVE EN CADA SITIO QUE ESCRIBE. Sin esto, cambiar
// `var lv = llaveEjercicio(e.nombre)` por `var lv = e.nombre` pasaba
// entero: los accesos siguen diciendo `HISTORIAL[lv]` y las lineas de
// abajo los aprueban. Lo que hay que fijar es que `lv` SEA la llave.
ok(/var lv = llaveEjercicio\(e\.nombre\);/.test(APP),
   'al cargar las sesiones, la llave sale de llaveEjercicio()',
   'si no, se guarda bajo el nombre crudo y nadie lo encuentra');
ok(/var lvG = llaveEjercicio\(nombre\);/.test(APP),
   'y al guardar una sesion, tambien');
ok(/var lvD = llaveEjercicio\(d\.nombre\);/.test(APP),
   'y al deshacerla');

const escribe = [
  /\(HISTORIAL\[lv\] = HISTORIAL\[lv\] \|\| \[\]\)/,
  /\(SERIES_DE\[lv\] = SERIES_DE\[lv\] \|\| \[\]\)/,
  /HISTORIAL\[lvG\]\.push\(vol\)/,
  /\(SERIES_DE\[lvG\] = SERIES_DE\[lvG\] \|\| \[\]\)/
];
const lee = [
  /SERIES_DE\[llaveEjercicio\(nombre\)\] \|\| \[\]/,
  /ult2\(SERIES_DE\[llaveEjercicio\(nombre\)\], malos\)/,
  /var hist = HISTORIAL\[llaveEjercicio\(nombre\)\];/,
  /var hist = \(HISTORIAL\[llaveEjercicio\(nombre\)\] \|\| \[\]\)\.slice\(\);/
];
escribe.forEach((re, i) => ok(re.test(APP), 'se escribe por la llave (' + (i+1) + ' de 4)',
                              String(re)));
lee.forEach((re, i) => ok(re.test(APP), 'y se lee por la llave (' + (i+1) + ' de 4)',
                          String(re)));

// Y QUE NO QUEDE NINGUNO POR NOMBRE CRUDO. Esta es la que de verdad
// obliga: las de arriba aprueban los sitios que ya conozco, esta caza el
// que alguien escriba manana.
// SIN LOS COMENTARIOS. Buscar en el fichero crudo aprueba —o suspende—
// la EXPLICACION y no la regla: el comentario de `renombrarEjercicio`
// nombra «HISTORIAL[nombre]» al contar de donde cuelga el nombre, y eso
// hacia fallar esta comprobacion sin que hubiera ni un acceso malo.
const SINC = APP.replace(/^\s*\/\/.*$/gm, '');
const crudos = (SINC.match(/(?:HISTORIAL|SERIES_DE)\[(?!lv|lvG|lvD|lvV|lvN|k\]|llaveEjercicio)[^\]]+\]/g) || [])
  .filter((x) => !/\[(viejo|nuevo)\]/.test(x));
ok(crudos.length === 0,
   'y no queda ningun acceso por el nombre crudo',
   'quedan: ' + crudos.join(', ') + '\n         Si es un sitio nuevo, pasalo por llaveEjercicio().');

// ------------------------------------------------------------------
console.log('\nY renombrar a un nombre que da la misma llave no borra nada');

// CON LLAVE, «viejo» Y «nuevo» PUEDEN SER LA MISMA, y entonces el
// traspaso se duplicaria a si mismo y se borraria entero: arreglar
// «femoralcon» a «femoral con» dejaria el historial en NADA. Y es justo
// el cambio que mas se va a hacer, porque es el que esta llave invita a
// hacer.
{
  const i = APP.indexOf('function renombrarEjercicio(');
  const d = APP.slice(i);
  const fn = d.slice(0, d.indexOf('\n  }') + 4);
  ok(/var lvV = llaveEjercicio\(viejo\), lvN = llaveEjercicio\(nuevo\);/.test(fn),
     'se calculan las dos llaves');
  ok(/if\(lvV !== lvN && HISTORIAL\[lvV\]\)/.test(fn),
     'y no se traspasa el historial si son la misma',
     'sin esto se concatena consigo mismo y luego se borra entero');
  ok(/if\(lvV !== lvN && SERIES_DE\[lvV\]\)/.test(fn),
     'ni las series');

  // La prueba de que importa: con las dos llaves iguales, el traspaso
  // escrito a la vieja usanza deja el historial vacio. Se ejecuta.
  const malo = (H, viejo, nuevo) => {
    const lv = LL(viejo), ln = LL(nuevo);
    if (H[lv]) { H[ln] = (H[ln] || []).concat(H[lv]); delete H[lv]; }
    return H;
  };
  const H = {}; H[LL('Peso muerto femoralcon barra')] = [100, 200, 300];
  malo(H, 'Peso muerto femoralcon barra', 'Peso muerto femoral con barra');
  ok(Object.keys(H).length === 0,
     'comprobado: sin la guardia, renombrar asi lo deja en NADA',
     JSON.stringify(H) + ' — si esto deja algo, la guardia ya no hace falta');
}

// ------------------------------------------------------------------
console.log('\nY la pantalla de agregar lo dice ANTES de crearlo');

// LAS FUNCIONES DE VERDAD, las tres. La llave junta lo que es el mismo;
// `letrasDeDiferencia` y `ejercicioParecido` cazan el dedazo, que la
// llave no puede y no debe.
{
  const sacar = (cab) => {
    const i = APP.indexOf(cab);
    if (i < 0) return '';
    const d = APP.slice(i);
    return d.slice(0, d.indexOf('\n  }') + 4);
  };
  const M = new Function(`
    var NOMBRE_DE = {};
    ${trozo}
    ${sacar('  function recordarNombre(')}
    ${sacar('  function letrasDeDiferencia(')}
    ${sacar('  function ejercicioParecido(')}
    return { NOMBRE_DE, recordarNombre, letrasDeDiferencia, ejercicioParecido };`)();

  // Sus tres pares de verdad, tal cual estan en la base.
  ['Dominadas al fallo', 'Laterales con mancuerna',
   'Peso muerto femoral con barra', 'Curl', 'Remo'].forEach(M.recordarNombre);

  // 1) MISMA LLAVE: es el mismo, y se puede adoptar sin preguntar.
  const mismo = M.ejercicioParecido('Peso muerto femoralcon barra');
  ok(mismo && mismo.mismo === true && mismo.nombre === 'Peso muerto femoral con barra',
     'un espacio de menos: dice que ES el mismo', JSON.stringify(mismo));

  // 2) DEDAZO: se parece, pero no se adopta solo. Solo se avisa.
  const parecido = M.ejercicioParecido('Domindas al fallo');
  ok(parecido && parecido.mismo === false && parecido.nombre === 'Dominadas al fallo',
     'una letra de menos: avisa, pero no lo da por hecho', JSON.stringify(parecido));

  const conS = M.ejercicioParecido('Laterales con mancuernas');
  ok(conS && conS.nombre === 'Laterales con mancuerna',
     'y la «s» de mas tambien se avisa', JSON.stringify(conS));

  // 3) LO QUE NO DEBE AVISAR. Aqui esta el riesgo del arreglo: si avisa
  //    de todo, deja de significar nada y la gente le dice que no sin
  //    leerlo —y entonces no sirve ni para lo que si importa—.
  ok(M.ejercicioParecido('Press inclinado') === null,
     'un ejercicio nuevo de verdad no dispara nada');
  ok(M.ejercicioParecido('Remo T') === null,
     'y «Remo T» no es «Remo»: el liston sube con el largo',
     JSON.stringify(M.ejercicioParecido('Remo T')));
  ok(M.ejercicioParecido('Curl martillo') === null,
     'ni «Curl martillo» es «Curl»',
     JSON.stringify(M.ejercicioParecido('Curl martillo')));
  ok(M.ejercicioParecido('') === null, 'y sin nombre no se avisa');

  // 3.a) EL LISTON SE TOCA, no se roza. Hasta aqui ningun caso caia JUSTO
  //      en el liston, asi que cambiar `<=` por `<` pasaba entero: con
  //      dos letras de diferencia y el liston en dos, dejaba de avisar y
  //      nadie se enteraba. Estos dos lo fijan por los dos lados.
  {
    const MB = new Function(`
      var NOMBRE_DE = {};
      ${trozo}
      ${sacar('  function recordarNombre(')}
      ${sacar('  function letrasDeDiferencia(')}
      ${sacar('  function ejercicioParecido(')}
      return { recordarNombre, ejercicioParecido, letrasDeDiferencia };`)();
    MB.recordarNombre('Peso muerto romano');
    ok(MB.letrasDeDiferencia('pesomuertorumanos', 'pesomuertoromano') === 2,
       'dos letras de diferencia son dos');
    const justo = MB.ejercicioParecido('Peso muerto rumanos');
    ok(justo && justo.nombre === 'Peso muerto romano',
       'justo en el liston SI avisa', JSON.stringify(justo));
    // Y una mas alla, no. Si avisara de todo dejaria de significar nada.
    ok(MB.ejercicioParecido('Peso muerto rumanoso') === null,
       'y una letra mas alla ya no', JSON.stringify(MB.ejercicioParecido('Peso muerto rumanoso')));
  }

  // 3.b) EL MAS CERCANO, no el ultimo que se mire. Con dos candidatos a
  //      distinta distancia hay que ofrecer el de una letra, no el de dos:
  //      sin esto, el orden de las llaves decidia cual sale.
  {
    const M2 = new Function(`
      var NOMBRE_DE = {};
      ${trozo}
      ${sacar('  function recordarNombre(')}
      ${sacar('  function letrasDeDiferencia(')}
      ${sacar('  function ejercicioParecido(')}
      return { recordarNombre, ejercicioParecido };`)();
    // «Sentadilla frontal» esta a 1 de «Sentadilla fronta1»... mejor con
    // letras: a «Sentadilla bulgara» le faltan 1 y 2 letras respectivamente.
    M2.recordarNombre('Sentadilla bulgar');    // a 1 letra
    M2.recordarNombre('Sentadilla bulga');     // a 2 letras
    const q = M2.ejercicioParecido('Sentadilla bulgara');
    ok(q && q.nombre === 'Sentadilla bulgar',
       'con dos parecidos, ofrece el mas cercano', JSON.stringify(q));

    // Y al reves, para que no pase por el orden en que se metieron.
    const M3 = new Function(`
      var NOMBRE_DE = {};
      ${trozo}
      ${sacar('  function recordarNombre(')}
      ${sacar('  function letrasDeDiferencia(')}
      ${sacar('  function ejercicioParecido(')}
      return { recordarNombre, ejercicioParecido };`)();
    M3.recordarNombre('Sentadilla bulga');     // a 2 letras, primero
    M3.recordarNombre('Sentadilla bulgar');    // a 1 letra, despues
    const q2 = M3.ejercicioParecido('Sentadilla bulgara');
    ok(q2 && q2.nombre === 'Sentadilla bulgar',
       'y da igual en que orden se metieran', JSON.stringify(q2));
  }

  // 3.c) LA ULTIMA FORMA GANA. Las sesiones se cargan de la mas vieja a
  //      la mas nueva, asi que la ultima recordada es la que esta AHORA
  //      en su tarjeta: es la que tiene sentido ofrecerle. Quedarse con
  //      la primera le propondria una que lleva meses sin usar.
  {
    const M4 = new Function(`
      var NOMBRE_DE = {};
      ${trozo}
      ${sacar('  function recordarNombre(')}
      ${sacar('  function letrasDeDiferencia(')}
      ${sacar('  function ejercicioParecido(')}
      return { recordarNombre, ejercicioParecido };`)();
    M4.recordarNombre('press banca');          // como lo escribia antes
    M4.recordarNombre('Press Banca');          // como lo escribe ahora
    const q3 = M4.ejercicioParecido('Press  Banca');
    ok(q3 && q3.mismo === true && q3.nombre === 'Press Banca',
       'y se ofrece la forma mas reciente, no la primera', JSON.stringify(q3));
  }

  // 4) LAS LETRAS, sueltas.
  ok(M.letrasDeDiferencia('abc', 'abc') === 0, 'cero letras entre dos iguales');
  ok(M.letrasDeDiferencia('dominadas', 'domindas') === 1, 'una letra de menos es una');
  ok(M.letrasDeDiferencia('', 'abc') === 3, 'y contra vacio, el largo del otro');
  ok(M.letrasDeDiferencia('gato', 'pato') === 1, 'una letra cambiada es una');

  // 5) EL ADOPTAR, en el fichero: lo que de verdad junta los historiales.
  ok(/var p = ejercicioParecido\(nombre\);\s*\n\s*if\(p && p\.mismo\) nombre = p\.nombre;/.test(APP),
     'al agregar, misma llave adopta el nombre que ya usaba',
     'sin esto quedan dos tarjetas que en la pantalla se leen igual');
  ok(!/if\(p\) nombre = p\.nombre;/.test(APP),
     'y un parecido que NO es el mismo no se adopta solo',
     'eso renombraria un ejercicio nuevo sin permiso');

  // 6) Y QUE EL AVISO SE REVISE MIENTRAS ESCRIBE, no al guardar.
  ok(/exNameInput\.addEventListener\('input', revisarParecido\);/.test(APP),
     'el aviso se revisa al teclear');
  ok(/exParecidoUsar\.addEventListener\('click'/.test(APP),
     'y hay un boton para tomar el nombre que ya existe');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
if (fallan) process.exit(1);
