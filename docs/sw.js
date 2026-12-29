// Para que la app ABRA sin señal.
//
//  POR QUÉ EXISTE ESTO
//
//  La app parecía instalable —etiquetas de Apple, pantalla completa, icono
//  en el escritorio— pero por dentro no había nada: cada apertura se bajaba
//  los 390 KB del JavaScript otra vez. Con señal mala no llegaban y salía
//  una pantalla en blanco; sin señal, ni eso.
//
//  Pasó de verdad: en Celaya la app no abría.
//
//  Y duele donde más se usa: se apunta comida en restaurantes, en el
//  gimnasio, viajando. Justo donde la señal es peor.
//
//  QUÉ ARREGLA Y QUÉ NO
//
//  Arregla que la app ABRA siempre, y que cargue al instante en vez de
//  bajarse todo cada vez. NO hace que se pueda apuntar sin red: la comida,
//  el peso y la IA viven en Supabase y eso sigue necesitando conexión.
//  Guardar apuntes sin señal y sincronizarlos luego es otra cosa, bastante
//  más grande, y no viene incluida aquí.
//
//  LA TRAMPA QUE HAY QUE EVITAR
//
//  Un service worker mal hecho sirve una versión vieja PARA SIEMPRE, y eso
//  es peor que no tener ninguno: se arregla un fallo, se despliega, y en el
//  teléfono sigue roto sin forma de enterarse.
//
//  Aquí no puede pasar, y no por cuidado sino por cómo está montada la app:
//  el JavaScript y las hojas se piden con `?v=SELLO` en la dirección. Cada
//  versión es una dirección DISTINTA, así que servir de la caché nunca
//  devuelve una versión vieja: devuelve exactamente la que se pidió.
//
//  El único archivo con dirección fija es el index. Ese va a la red primero
//  y solo cae en la caché si no hay señal, que es justo lo que se quiere.

const CACHE = 'macros-esqueleto';

// Cuánto se espera a la red antes de abrir con lo guardado.
//
// El caso de "sin señal" ya estaba resuelto: el navegador sabe que no hay red
// y el fetch falla al instante, así que el .catch() saca lo guardado y la app
// abre. El que faltaba es el de EN MEDIO -datos móviles flojos-, donde la red
// ni contesta ni falla: se queda esperando. Ahí no hay .catch() que valga
// porque todavía no ha fallado nada, y la app se quedaba en blanco los treinta
// y pico segundos que el navegador tarde en rendirse. Para quien la abre, eso
// es "no abre".
//
// Dos segundos y medio: si la red contesta, manda ella. Si tarda más, se abre
// con lo guardado, que es la misma app, y la petición que iba en camino sigue
// y deja el index nuevo en la caché para la próxima vez. Y si el sello cambió,
// el propio index se recarga solo en cuanto llegue version.txt.
const ESPERA_RED = 2500;

// Lo guardado para una navegación. `ignoreSearch` porque al publicar una
// versión nueva el index se recarga con `?v=nuevo` en la dirección: esa
// dirección exacta no está guardada, y sin esto el respaldo caía en el
// './index.html' del día que se instaló la app, que puede ser de hace meses.
function indexGuardado(req) {
  return caches.match(req, { ignoreSearch: true })
    .then((c) => c || caches.match('./index.html'));
}

// Lo mínimo para que la pantalla exista. El JavaScript y las hojas NO se
// listan aquí: sus direcciones llevan el sello, que este archivo no conoce.
// Se guardan solas la primera vez que se piden.
const MINIMO = ['./', './index.html'];

self.addEventListener('install', (e) => {
  // skipWaiting: sin esto, un service worker nuevo se queda esperando a que
  // se cierren todas las pestañas. En una app instalada eso puede no pasar
  // en semanas.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(MINIMO))
      .catch(() => {})        // sin red en la primera visita no se instala nada, y ya
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ns) => Promise.all(ns.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      // Y DE PASO, EL INDEX GUARDADO SE PONE AL DIA. SOLO.
      //
      // Lo de abajo lo puede pedir la pagina, pero eso no sirve cuando la
      // pagina que esta corriendo ES la vieja: el arreglo vive en el index
      // y en este archivo, justo los dos que tiene guardados.
      //
      // Este archivo si se actualiza por su cuenta -el navegador lo
      // vuelve a pedir al navegar-, asi que es el unico sitio desde el
      // que se puede romper el circulo. Cuando el service worker nuevo
      // arranca, se trae el index nuevo y lo deja guardado: la siguiente
      // apertura ya es la buena, sin que nadie tenga que borrar nada.
      //
      // Y NO SE BORRA EL VIEJO PRIMERO. Si se borrara y la red fallara,
      // la app se quedaria sin nada que abrir sin señal, que es
      // exactamente lo que este archivo existe para evitar. Se pisa solo
      // si llega uno bueno.
      .then(() => refrescarIndex())
      .then(() => self.clients.claim())
  );
});

// Trae el index de la red, saltandose la cache, y lo guarda si es de
// verdad el nuestro. Sin reloj: quien llama ya ha decidido que quiere la
// version nueva, no una respuesta rapida.
function refrescarIndex() {
  return fetch('./index.html', { cache: 'reload' })
    .then((r) => {
      // Las dos guardas de siempre: un 404 de un despliegue a medias, o
      // la pantalla de acceso del wifi de un cafe, se quedarian como LO
      // QUE SE ABRE SIN SEÑAL.
      let suyo = false;
      try { suyo = new URL(r.url || './index.html', self.location.href).origin === self.location.origin; }
      catch (err) { suyo = false; }
      if (!r || !r.ok || !suyo) return false;
      return caches.open(CACHE).then((c) => c.put('./index.html', r.clone())).then(() => true);
    })
    .catch(() => false);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // FUERA DE AQUÍ TODO LO QUE NO SEA LA APP.
  // Supabase es otro dominio, así que se cae solo por esta condición: sus
  // respuestas nunca se guardan. Guardar la comida de alguien en la caché
  // del navegador sería enseñarle datos viejos como si fueran de ahora.
  if (url.origin !== self.location.origin) return;

  // `version.txt` SIEMPRE a la red. Es la señal que dispara la
  // actualización: servirlo de la caché sería decirle a la app que ya está
  // al día para siempre.
  if (url.pathname.endsWith('version.txt')) return;

  // Los iconos y el manifest, TAMBIÉN a la red, y por la misma razón.
  //
  // Sus direcciones no llevan `?v=SELLO` —el manifest lo lee el sistema
  // operativo y el apple-touch-icon lo lee iOS del HTML, y ninguno de los
  // dos pasa por el mecanismo del sello—. Sin sello en la dirección,
  // guardarlos aquí los dejaría fijos PARA SIEMPRE: se rediseña el icono,
  // se publica, y en el teléfono sigue el viejo sin forma de enterarse.
  // Es la misma trampa que este archivo evita para el JavaScript, solo que
  // por la puerta de atrás.
  //
  // No guardarlos no cuesta nada: el sistema se queda con el icono al
  // instalar la app, y el de la pestaña del navegador no hace falta sin
  // señal. Son cuatro archivos que se piden una vez y ya.
  if (url.pathname.includes('/iconos/') || url.pathname.endsWith('manifest.json')) return;

  // El index: red primero. Así, en cuanto hay señal, llega el sello nuevo y
  // el propio index se encarga de recargar con la versión nueva.
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html')) {
    e.respondWith(new Promise((responder) => {
      // Aquí hay una carrera a propósito, y no hace falta guardarla: a una
      // promesa la resuelve la primera llamada y las demás no hacen nada. Si
      // la red llega después de que se abriera con lo guardado, lo suyo se
      // queda en la caché para la próxima y ya.
      const contestar = (r) => { if (r) responder(r); };

      // El reloj no cancela la petición: la deja seguir. Si la red acaba
      // llegando, lo que traiga se guarda igual y la próxima apertura ya es
      // la buena.
      const reloj = setTimeout(() => { indexGuardado(req).then(contestar); }, ESPERA_RED);

      fetch(req)
        .then((r) => {
          clearTimeout(reloj);
          // SE GUARDA SOLO SI ES LA APP DE VERDAD.
          //
          // Esto guardaba la respuesta FUERA LO QUE FUERA, mientras que la
          // rama de abajo —el JavaScript y las hojas— sí mira `r.ok` y lo
          // tiene explicado: «guardar un 404 lo convertiría en permanente».
          // Aquí valía igual y más, porque el index es lo que sostiene la
          // app sin señal. Un despliegue a medias devolviendo 404, o el
          // servidor de mal día, y ese error pasaba a ser LO QUE SE ABRE
          // SIN SEÑAL —justo lo que este fichero existe para evitar—.
          //
          // Y el otro caso, que no lo pilla ningún `r.ok`: el wifi de un
          // hotel o de un café que te devuelve SU página de acceso con un
          // 200 limpio. Como redirige a su propio dominio, `r.url` ya no
          // es el nuestro, y eso sí se puede mirar. Sin esto, la app
          // guardaba la pantalla de «conéctese aquí» y la enseñaba luego
          // como si fuera ella.
          let suyo = false;
          try { suyo = new URL(r.url || req.url).origin === self.location.origin; }
          catch (err) { suyo = false; }

          if (r && r.ok && suyo) {
            const copia = r.clone();
            caches.open(CACHE).then((c) => c.put(req, copia)).catch(() => {});
          }
          // Servidor caído, o el 404 de unos segundos al publicar: vale más la app de ayer que
          // la página de error de GitHub.
          if (r && r.status >= 400) {
            indexGuardado(req).then((c) => contestar(c || r), () => contestar(r));
            return;
          }
          contestar(r);
        })
        .catch(() => {
          clearTimeout(reloj);
          // Si tampoco hay nada guardado -primera visita sin señal- se
          // contesta el error de red, que es lo que habría pasado de todas
          // formas. Callar aquí dejaría la promesa sin resolver para siempre.
          indexGuardado(req).then((c) => contestar(c || Response.error()));
        });
    }));
    return;
  }

  // El resto de lo nuestro -JavaScript, hojas- de la caché primero. Su
  // dirección lleva el sello, así que lo guardado SIEMPRE corresponde a lo
  // que se está pidiendo. Si no está, se baja y se guarda.
  e.respondWith(
    caches.match(req).then((guardado) => {
      if (guardado) return guardado;
      return fetch(req).then((r) => {
        // Solo se guarda lo que salió bien. Guardar un 404 lo convertiría en
        // permanente.
        if (r && r.ok) {
          const copia = r.clone();
          caches.open(CACHE).then((c) => c.put(req, copia)).catch(() => {});
        }
        return r;
      });
    })
  );
});

// La página manda su sello al arrancar y aquí se tira lo de versiones
// viejas. Sin esto la caché crece sin fin: cada despliegue añade un
// app.js?v=nuevo y el anterior se queda para siempre ocupando sitio.
self.addEventListener('message', (e) => {
  const d = e.data || {};

  // REFRESCAR EL INDEX A PETICION DE LA PAGINA, SIN RELOJ.
  //
  // El index va a red primero, pero con un reloj de 2,5 s: con mala señal
  // gana la copia guardada, que puede ser de hace semanas. Eso solo era
  // molesto hasta que se vio lo que de verdad hace.
  //
  // La pagina se abre con el index viejo (sello A). Pide `version.txt`,
  // que siempre va a la red, y ve que hay sello B. Se recarga con
  // `?v=B`... y el service worker vuelve a servir el index guardado,
  // porque el reloj vuelve a ganar. Y como la pagina ya apunto en
  // `sessionStorage` que miro esta version, NO VUELVE A MIRAR: se queda
  // con la app vieja hasta que se cierre del todo.
  //
  // Se vio con el tequila: la tarjeta decia 101 kcal -eso viene del
  // servidor- y la hoja de la cantidad decia 0, que es codigo viejo. Los
  // datos nuevos y el programa viejo, a la vez y sin avisar.
  //
  // Aqui no hay reloj: esto se pide cuando ya se sabe que hay version
  // nueva, y lo que importa es traerla entera, no contestar rapido. La
  // pagina espera lo justo y recarga igual si esto tarda.
  if (d.tipo === 'refrescar-index') {
    const responder = (ok) => {
      if (e.source && e.source.postMessage) {
        try { e.source.postMessage({ tipo: 'index-refrescado', ok: !!ok }); } catch (err) {}
      }
    };
    // La misma funcion que usa `activate`, no una copia: dos versiones de
    // «traete el index» acaban con una arreglada y la otra no.
    refrescarIndex().then(responder);
    return;
  }

  if (d.tipo !== 'limpiar' || !d.sello) return;
  caches.open(CACHE).then((c) => c.keys().then((claves) => {
    claves.forEach((req) => {
      const ruta = new URL(req.url).pathname;
      // Restos de una versión anterior de este archivo, que SÍ guardaba los
      // iconos y el manifest. Ahora no se guardan -está explicado arriba-,
      // pero lo que se guardó entonces no se borra solo: no lleva sello, así
      // que la regla de abajo no lo toca y se quedaría ahí para siempre.
      if (ruta.includes('/iconos/') || ruta.endsWith('manifest.json')) {
        c.delete(req);
        return;
      }
      const v = new URL(req.url).searchParams.get('v');
      // Solo se borra lo que TIENE sello y es de otra versión. Lo que no
      // lleva sello -el index- no se toca nunca: es lo que sostiene la app
      // sin señal.
      if (v && v !== d.sello) c.delete(req);
    });
  })).catch(() => {});
});

// ---- AVISOS EN EL TELÉFONO ----
//
//  Llegan con la app cerrada. SIEMPRE se enseña algo: en iPhone, un aviso
//  que llega y no se enseña hace que el sistema retire el permiso.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json() || {}; } catch (err) { d = {}; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Macros', {
    body: d.texto || 'Abre la app para verlo.',
    icon: 'iconos/icono-192.png',
    // Uno nuevo del mismo motivo pisa al viejo en vez de amontonarse.
    tag: 'macros-' + (d.tipo || 'aviso')
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((vs) => {
    // Si la app ya está abierta se trae delante, sin recargarla: podría
    // haber algo a medio escribir.
    const abierta = vs.find((v) => v.url.startsWith(self.registration.scope));
    return abierta ? abierta.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
