// Copia completa de la base y de las fotos, a una carpeta de esta computadora.
//
//   node respaldo.mjs <carpeta de destino>     (la clave llega en MACROS_CLAVE)
//
// Lo normal es no llamarlo a mano: lo hace `respaldo.ps1`, que saca la clave
// cifrada. LA CLAVE NO SE ESCRIBE AQUÍ NI EN NINGÚN SITIO DEL REPO: se salta
// todas las políticas y este repositorio es público.
//
// El plan gratuito de Supabase no guarda copias. Y un respaldo incompleto que
// se cree completo es peor que no tenerlo, así que aquí todo se cuenta contra
// lo que dice el servidor, y a la primera diferencia NO hay copia: se escribe
// en una carpeta provisional y solo cambia de nombre si cuadra entera.
//
// Nunca borra copias viejas ni fotos: si algo se pierde en la base y tarda
// meses en notarse, la copia que lo tenía sigue ahí.
import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, dirname, resolve, sep } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const URL_BASE = (process.env.MACROS_URL || 'https://jeeoxcsbkcthpwtkimdt.supabase.co').replace(/\/$/, '');
const CLAVE = (process.env.MACROS_CLAVE || '').trim();
const DESTINO = process.argv[2] && resolve(process.argv[2]);
const PASO = 1000;            // PostgREST corta en mil y no avisa
const huella = (b) => createHash('sha256').update(b).digest('hex');

async function pedir(ruta, opciones = {}) {
  const cabeceras = { apikey: CLAVE, ...(opciones.headers || {}) };
  // Las claves nuevas (sb_secret_…) van solo en `apikey`; las viejas son un
  // JWT y hacen falta también aquí.
  if (CLAVE.startsWith('eyJ')) cabeceras.Authorization = 'Bearer ' + CLAVE;
  let ultimo;
  for (let intento = 0; intento < 3; intento++) {
    if (intento) await new Promise((r) => setTimeout(r, 1500 * intento));
    let r;
    try {
      r = await fetch(URL_BASE + ruta, { ...opciones, headers: cabeceras, signal: AbortSignal.timeout(60000) });
    } catch (e) { ultimo = new Error('No hay conexión con Supabase (' + (e.cause?.code || e.name) + ')'); continue; }
    if (r.ok) return r;
    ultimo = new Error(r.status === 401 || r.status === 403
      ? 'Supabase no acepta la clave (' + r.status + '). ¿Se borró o se pegó otra?'
      : ruta.split('?')[0] + ' respondió ' + r.status);
    if (r.status < 500 && r.status !== 429) break;
  }
  throw ultimo;
}

// Las tablas las dice el servidor, no una lista de aquí: el día que haya una
// nueva entra sola. Las vistas se saltan: no guardan nada propio, y ésta repite a
// quien tenga dos entrenadores. Hay que nombrarlas porque el servidor las
// enseña igual que a una tabla, con clave y todo; la prueba vigila la lista.
const VISTAS = ['mis_clientes'];
async function tablas() {
  const doc = await (await pedir('/rest/v1/', { headers: { Accept: 'application/openapi+json' } })).json();
  const salen = [];
  for (const [nombre, def] of Object.entries(doc.definitions || {})) {
    const pk = Object.entries(def.properties || {})
      .filter(([, c]) => /<pk\/>/.test(c.description || '')).map(([c]) => c);
    if (VISTAS.includes(nombre)) continue;
    if (!pk.length) throw new Error(nombre + ': no se sabe cuál es su clave');
    salen.push({ nombre, pk });
  }
  if (!salen.length) throw new Error('El servidor no enseñó ninguna tabla');
  return salen.sort((a, b) => (a.nombre < b.nombre ? -1 : 1));
}

async function bajarTabla({ nombre, pk }) {
  // Si alguien apunta algo a media lectura, las cuentas bailan: se repite.
  for (let intento = 0; intento < 3; intento++) {
    const filas = []; let total = null;
    do {
      const r = await pedir(`/rest/v1/${nombre}?select=*&order=${pk.map((c) => c + '.asc').join(',')}` +
        `&limit=${PASO}&offset=${filas.length}`, { headers: { Prefer: 'count=exact' } });
      const cuantas = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
      if (!cuantas) throw new Error(nombre + ': el servidor no dijo cuántas filas hay');
      total = Number(cuantas[1]);
      const lote = await r.json();
      if (!lote.length) break;
      filas.push(...lote);
    } while (filas.length < total);
    const distintas = new Set(filas.map((f) => JSON.stringify(pk.map((c) => f[c])))).size;
    if (filas.length === total && distintas === total) return filas;
  }
  throw new Error(nombre + ': las filas no cuadran con las que dice tener el servidor');
}

async function usuarios() {
  const salen = [];
  for (let pagina = 1; ; pagina++) {
    const r = await (await pedir(`/auth/v1/admin/users?page=${pagina}&per_page=200`)).json();
    salen.push(...(r.users || []));
    if ((r.users || []).length < 200) return salen;
  }
}

async function archivos(cubo, carpeta = '') {
  const salen = [];
  for (let desde = 0; ; desde += PASO) {
    const lote = await (await pedir('/storage/v1/object/list/' + cubo, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: carpeta, limit: PASO, offset: desde, sortBy: { column: 'name', order: 'asc' } }),
    })).json();
    for (const x of lote) {
      const ruta = carpeta ? carpeta + '/' + x.name : x.name;
      if (x.id) salen.push({ cubo, ruta, bytes: Number(x.metadata?.size) });
      else salen.push(...await archivos(cubo, ruta));   // sin id = es una carpeta
    }
    if (lote.length < PASO) return salen;
  }
}

async function main() {
  if (!DESTINO) throw new Error('Falta la carpeta de destino');
  if (!CLAVE) throw new Error('Falta la clave');
  mkdirSync(DESTINO, { recursive: true });

  // Primero lo que SOLO contesta la clave buena. Con la publicable las
  // tablas no dan error: salen vacías, y la copia saldría «bien» sin nada.
  const cuentas = await usuarios();
  if (!cuentas.length) throw new Error('No sale ninguna cuenta: esa clave no lo ve todo');

  const sello = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const final = join(DESTINO, sello), prov = final + '.a-medias';
  mkdirSync(prov);
  try {
    const manifiesto = { hecho_en: new Date().toISOString(), proyecto: URL_BASE, tablas: {}, fotos: [] };
    const datos = { 'auth.users': cuentas };
    for (const t of await tablas()) datos[t.nombre] = await bajarTabla(t);
    if (!datos.profiles?.length) throw new Error('Los perfiles salen vacíos: esa clave no lo ve todo');
    for (const [n, f] of Object.entries(datos)) manifiesto.tablas[n] = f.length;

    // Las fotos van en una carpeta común: una ruta no cambia de contenido,
    // así que solo se bajan las que no estén. La huella se guarda en cada
    // copia, y la que ya estaba se vuelve a leer: un archivo estropeado en
    // el disco se nota ahora y no el día que haga falta.
    const raiz = join(DESTINO, 'fotos');
    let nuevas = 0;
    for (const cubo of await (await pedir('/storage/v1/bucket')).json()) {
      for (const a of await archivos(cubo.id)) {
        const local = resolve(raiz, a.cubo, ...a.ruta.split('/'));
        if (!local.startsWith(raiz + sep)) throw new Error('Ruta de foto rara: ' + a.ruta);
        let b = existsSync(local) && statSync(local).size === a.bytes ? readFileSync(local) : null;
        if (!b) {
          b = Buffer.from(await (await pedir('/storage/v1/object/' + a.cubo + '/' +
            a.ruta.split('/').map(encodeURIComponent).join('/'))).arrayBuffer());
          if (b.length !== a.bytes) throw new Error('Una foto llegó incompleta: ' + a.ruta);
          mkdirSync(dirname(local), { recursive: true });
          writeFileSync(local + '.tmp', b); renameSync(local + '.tmp', local);
          nuevas++;
        }
        manifiesto.fotos.push({ ...a, sha256: huella(b) });
      }
    }

    const gz = gzipSync(JSON.stringify(datos));
    manifiesto.datos_sha256 = huella(gz);
    writeFileSync(join(prov, 'datos.json.gz'), gz);
    writeFileSync(join(prov, 'manifiesto.json'), JSON.stringify(manifiesto, null, 1));

    // Se abre lo que quedó en el disco, que es lo que habrá que leer.
    const leido = JSON.parse(gunzipSync(readFileSync(join(prov, 'datos.json.gz'))));
    for (const [n, c] of Object.entries(manifiesto.tablas))
      if (leido[n]?.length !== c) throw new Error('La copia no se lee bien: ' + n);
    renameSync(prov, final);

    const filas = Object.values(manifiesto.tablas).reduce((s, n) => s + n, 0);
    console.log(`Copia hecha: ${filas} registros de ${Object.keys(manifiesto.tablas).length} tablas y ` +
      `${manifiesto.fotos.length} fotos (${nuevas} nuevas). ${final}`);
  } catch (e) { rmSync(prov, { recursive: true, force: true }); throw e; }
}

main().catch((e) => { console.log(e.message); process.exitCode = 1; });
