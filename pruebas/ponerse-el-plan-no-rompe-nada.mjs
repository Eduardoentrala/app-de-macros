// PONERSE UN PLAN NO PUEDE ROMPER NADA.
//
//  Lo pidió con estas palabras: «en cuanto me pase al plan yo o Ingrid no
//  se debe romper nada de mi avance ni nada de la app ni nada en absoluto».
//
//  Un plan es TEXTO: 28 frases con lo que toca comer. No es una meta, no
//  es un ajuste y no es un historial. Pero vive en la misma pantalla que
//  las metas y tiene un botón que escribe en el diario, así que la
//  pregunta es legítima y merece quedar clavada aquí y no en una promesa.
//
//  Lo que se prueba, por orden de gravedad:
//   1. El plan NO cambia las metas de nadie. Su `cal_objetivo` solo sirve
//      para avisar de que se quedó viejo.
//   2. Apuntar una comida AÑADE al diario, como escribirla a mano. No
//      borra, no pisa y no toca el perfil.
//   3. La marca de «ya apuntado» es de un día y de una persona, así que
//      cambiar de cuenta no arrastra las marcas de la otra.
import { readFileSync } from 'fs';

const APP = readFileSync(new URL('../docs/app.js', import.meta.url), 'utf8');
let pasan = 0, fallan = 0;
const ok = (c, t, extra) => { if (c) { pasan++; console.log('  ok  ' + t); }
  else { fallan++; console.log('  FALLA  ' + t + (extra ? '\n         ' + extra : '')); } };

// Saca una función entera contando llaves desde su cabecera.
function fn(cab) {
  const i = APP.indexOf(cab);
  if (i < 0) throw new Error('no está: ' + cab);
  let j = APP.indexOf('{', i), n = 0;
  for (let k = j; k < APP.length; k++) {
    if (APP[k] === '{') n++;
    else if (APP[k] === '}' && --n === 0) return APP.slice(i, k + 1);
  }
  throw new Error('sin cerrar: ' + cab);
}

console.log('1. EL PLAN NO MUEVE LAS METAS DE NADIE');

// `planDesfasado` es lo ÚNICO del plan que mira calorías. Se ejecuta.
const ctx = new Function(`${fn('function planDesfasado(')}
  return { planDesfasado: planDesfasado };`)();

ok(ctx.planDesfasado({ cal_objetivo: 2047 }, 2047) === null,
   'con la meta igual que el perfil no dice nada');
ok(ctx.planDesfasado({ cal_objetivo: 2032 }, 2032) === null,
   'y a Ingrid tampoco');
ok(ctx.planDesfasado({ cal_objetivo: 2000 }, 2090) === null,
   'un 4,5% de diferencia sigue cuadrando: no es ruido');
const viejo = ctx.planDesfasado({ cal_objetivo: 1900 }, 1530);
ok(viejo && viejo.antes === 1900 && viejo.ahora === 1530,
   'y cuando sí se quedó viejo lo dice con los dos números',
   JSON.stringify(viejo));
ok(ctx.planDesfasado({ cal_objetivo: null }, 2047) === null,
   'un plan sin meta guardada no inventa una diferencia');

// Y DEVUELVE, NO ESCRIBE. Si algún día alguien mete aquí un
// `escribirMetas` creyendo que «ya que lo sabemos, lo arreglamos», el
// plan empezaría a mandar sobre el perfil y esta prueba se cae.
const desf = fn('function planDesfasado(');
ok(!/escribirMetas|sbActualizarPerfil|aplicarCaloriasNuevas/.test(desf),
   'y no escribe nada: solo mira y devuelve');

console.log('\n2. APUNTAR UNA COMIDA SOLO SUMA AL DIARIO');

const ap = fn('function apuntarComidaDelPlan(');

// El único camino que tiene hacia la base es el mismo que usa escribir un
// alimento a mano. Todo lo demás es pintar.
ok(/sbAgregarAlimento\(a, momento\)/.test(ap),
   'añade por la misma puerta que escribir un alimento a mano');
ok(!/method: *'DELETE'|method:'DELETE'/.test(ap),
   'NO BORRA NADA: ni una línea de DELETE');
ok(!/escribirMetas|sbActualizarPerfil|aplicarCaloriasNuevas/.test(ap),
   'NO TOCA LAS METAS ni el perfil');
ok(!/guardarChequeo|cerrarSemana|sbGuardarSesion/.test(ap),
   'no toca el cierre del lunes ni las sesiones del gimnasio');
ok(/COMIDAS\[momento\]\.push\(a\)/.test(ap),
   'y lo que hace con lo de antes es ponerse detrás, no en su lugar');

// Lo que ya estaba escrito a mano NO se mira siquiera: la lista que
// apunta sale de la respuesta del modelo, no del diario.
ok(!/COMIDAS\[momento\] *=/.test(ap),
   'nunca reasigna la comida del día entera');

console.log('\n3. LA MARCA DE «YA APUNTADO» ES DE UN DÍA Y DE UNA PERSONA');

// Se ejecuta con un localStorage de mentira y dos personas distintas.
// Las CUATRO funciones salen de app.js. La primera versión de esto
// llevaba un `marcasDeApuntado` escrito a mano aquí, y una mutación lo
// destapó: probaba mi copia, no la app. Un doble de lo que se quiere
// probar prueba el doble.
const marcas = new Function(`
  var HOY = new Date('2026-12-14T12:00:00');
  var PLANAP_KEY = 'planap';
  var sesion = { user: { id: 'yo' } };
  var guardado = {};
  var localStorage = {
    getItem: function(k){ return guardado[k] === undefined ? null : guardado[k]; },
    setItem: function(k, v){ guardado[k] = v; }
  };
  function isoDe(d){ return d.toISOString().slice(0, 10); }
  ${fn('function marcasDeApuntado(')}
  ${fn('function claveApuntado(')}
  ${fn('function yaApuntado(')}
  ${fn('function marcarApuntado(')}
  ${fn('function olvidarApuntado(')}
  return {
    ya: yaApuntado, marcar: marcarApuntado, olvidar: olvidarApuntado,
    otraPersona: function(id){ sesion.user.id = id; },
    otroDia: function(s){ HOY = new Date(s + 'T12:00:00'); },
    crudo: function(){ return guardado[PLANAP_KEY]; }
  };`)();

ok(marcas.ya('Comida') === false, 'de entrada no hay nada apuntado');
marcas.marcar('Comida');
ok(marcas.ya('Comida') === true, 'se marca lo que se apunta');
ok(marcas.ya('Cena') === false, 'y solo eso: la cena sigue libre');

marcas.otroDia('2026-12-15');
ok(marcas.ya('Comida') === false,
   'mañana vuelve a estar libre: la marca es de un día');

marcas.otroDia('2026-12-14');
marcas.otraPersona('ingrid');
ok(marcas.ya('Comida') === false,
   'Y LAS MARCAS NO SE CRUZAN: lo que él apuntó no le sale apuntado a ella');

// Si no entró nada, se puede reintentar: un tropiezo de red no cierra la
// puerta hasta mañana.
marcas.otraPersona('yo');
marcas.marcar('Cena');
marcas.olvidar('Cena');
ok(marcas.ya('Cena') === false, 'tras un fallo se puede volver a intentar');

// Y la marca vieja se tira sola, que si no crece para siempre.
marcas.otroDia('2026-12-20');
marcas.marcar('Desayuno');
const guardadas = Object.keys(JSON.parse(marcas.crudo()).hechas);
ok(guardadas.every((k) => k.indexOf('2026-12-20|') === 0),
   'y solo se guardan las de hoy: esto no crece en un teléfono',
   guardadas.join(', '));

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
