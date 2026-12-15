// REHACER UNA FUNCIÓN COPIANDO «LA ANTERIOR» LE QUITA LO QUE LE AÑADIERON.
//
//  En Postgres una función se cambia con `create or replace`, que la
//  reescribe ENTERA. Para tocarle una línea hay que copiar su cuerpo de la
//  migración anterior y pegarlo con el cambio dentro.
//
//  Eso funciona mientras «la anterior» sea de verdad la última. El 14 de
//  diciembre se le metió a `plan_metricas` el suelo del día creíble
//  copiando su cuerpo de la 0078. Pero la última no era la 0078: en medio
//  estaba la 0079 «el plan sabe para cuánto se escribió», que le había
//  añadido una línea —`'cal_objetivo', pl.cal_objetivo`—.
//
//  NADIE BORRÓ NADA. La función se reescribió desde una copia que no tenía
//  esa línea, y en Postgres eso es borrarla. La columna siguió llenándose a
//  cada plan; lo que se perdió fue el único sitio que la leía para la
//  ficha, y con él el aviso de «su plan se quedó viejo».
//
//  Y SALIÓ CON DOS ARCHIVOS 0079. El número repetido es la señal de que la
//  segunda se escribió sin ver la primera. Esta prueba busca las dos cosas:
//  que no haya números repetidos, y que la última versión de una función
//  reescrita se quede con todo lo que le fueron metiendo por el camino.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations');
const FICHEROS = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();

let pasan = 0, fallan = 0;
const ok = (c, q, extra) => { if (c) { pasan++; console.log('  ok  ' + q); }
  else { fallan++; console.log('  FALLA  ' + q + (extra ? '\n         ' + extra : '')); } };

const leer = (f) => readFileSync(join(DIR, f), 'utf8');

console.log('1. DOS MIGRACIONES NO LLEVAN EL MISMO NÚMERO');
{
  // Es la señal barata del fallo caro: dos personas (o la misma dos días
  // seguidos) escribiendo «la siguiente» sin mirar cuál era.
  const porNumero = {};
  for (const f of FICHEROS) {
    const n = f.slice(0, 4);
    (porNumero[n] = porNumero[n] || []).push(f);
  }
  const repes = Object.keys(porNumero).filter(n => porNumero[n].length > 1);
  ok(repes.length === 0, 'cada migración tiene su número',
     repes.map(n => n + ': ' + porNumero[n].join(' + ')).join('\n         '));
}

console.log('\n2. Y LA ÚLTIMA VERSIÓN DE CADA FUNCIÓN NO PIERDE NADA POR EL CAMINO');
{
  // Para cada función que se reescribe más de una vez, se mira si la
  // ÚLTIMA se dejó fuera algo que ya tenía una anterior. No vale comparar
  // el cuerpo entero —cambiar una función es justo cambiarlo—; lo que se
  // compara son las CLAVES que mete en el jsonb que devuelve, que es su
  // contrato con la app y lo único que se pierde en silencio.
  const versiones = {};
  for (const f of FICHEROS) {
    const txt = leer(f);
    const re = /create or replace function public\.(\w+)\(/g;
    let m;
    while ((m = re.exec(txt))) {
      const nombre = m[1];
      // El cuerpo: de aquí hasta el siguiente `create or replace` o el final.
      const sig = txt.indexOf('create or replace function', m.index + 30);
      const cuerpo = txt.slice(m.index, sig < 0 ? txt.length : sig);
      const claves = new Set();
      const rc = /'([a-z_0-9]+)',\s*(?:pl\.|v_|p\.|d\.|jsonb|coalesce|case|\()/g;
      let c;
      while ((c = rc.exec(cuerpo))) claves.add(c[1]);
      (versiones[nombre] = versiones[nombre] || []).push({ f, claves });
    }
  }

  const rehechas = Object.keys(versiones).filter(n => versiones[n].length > 1);
  ok(rehechas.length > 0, 'hay funciones rehechas que comprobar (' +
     rehechas.length + ')');

  const perdidas = [];
  for (const nombre of rehechas) {
    const v = versiones[nombre];
    const ultima = v[v.length - 1];
    const antes = new Set();
    for (let i = 0; i < v.length - 1; i++) for (const k of v[i].claves) antes.add(k);
    for (const k of antes) {
      if (ultima.claves.has(k)) continue;

      // QUITAR UNA CLAVE A PROPÓSITO ES LEGÍTIMO, y pasa: la 0077 se llevó
      // `hace_7` y `hace_30` porque eran dos días sueltos que no valían.
      //
      //  Lo que distingue las dos cosas no es el resultado —en los dos
      //  casos la clave deja de estar— sino si alguien lo pensó. Quien la
      //  quita a propósito la NOMBRA en el archivo: «`hace_7` y `hace_30`
      //  se van». Quien la pierde copiando no la escribe en ningún sitio,
      //  porque no sabe que existe.
      //
      //  Así que se mira el primer archivo donde desaparece: si menciona
      //  la clave, fue una decisión; si no la menciona, se cayó.
      const desde = v.findIndex(x => x.claves.has(k));
      const quita = v.slice(desde + 1).find(x => !x.claves.has(k));
      if (quita && leer(quita.f).includes(k)) continue;

      const quien = v.filter(x => x.claves.has(k)).pop();
      perdidas.push(nombre + ' perdió «' + k + '» sin decirlo en ningún sitio ' +
                    '(la metió ' + quien.f + '; desapareció en ' +
                    (quita ? quita.f : '?') + ')');
    }
  }
  ok(perdidas.length === 0,
     'ninguna versión última se dejó fuera una clave que ya devolvía',
     perdidas.join('\n         '));
}

console.log('\n3. Y LO DE ESTA VEZ, POR SU NOMBRE');
{
  // El caso concreto, escrito aparte: si la comprobación general de arriba
  // se volviera laxa por un cambio en su regex, esto seguiría cazándolo.
  const ultima = FICHEROS.filter(f => /create or replace function public\.plan_metricas\(/
                                        .test(leer(f))).pop();
  const txt = leer(ultima);
  ok(/'cal_objetivo',\s*pl\.cal_objetivo/.test(txt),
     'la última `plan_metricas` devuelve para cuántas calorías se escribió el plan',
     'la última es ' + ultima);
  ok(/v_suelo/.test(txt),
     'y también el suelo del día creíble: las dos cosas, no una');

  // La columna existe, que es lo que hacía que esto no reventara: se
  // llenaba y nadie la leía.
  const col = FICHEROS.some(f => /add column if not exists cal_objetivo/.test(leer(f)));
  ok(col, 'y la columna que la guarda sigue estando');
}

console.log('\n' + pasan + ' pasan · ' + fallan + ' fallan');
process.exit(fallan ? 1 : 0);
