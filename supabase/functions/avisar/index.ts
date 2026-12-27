// =====================================================================
//  AVISAR — los avisos que suenan en el teléfono
//
//  La despierta `pg_cron` cada hora (0090). A QUIÉN y POR QUÉ lo decide
//  `push_por_enviar()` en la base; esto solo cifra y manda. Sin IA y sin
//  coste.
//
//  Dos puertas: el reloj, que trae el secreto de `push_llaves`, y una
//  persona con sesión, que solo puede pedir la llave pública o mandarse una
//  prueba a su propio teléfono.
//
//  «Verify JWT» va APAGADO en el panel: el reloj no trae sesión. Quién llama
//  se comprueba aquí dentro.
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

// El sello de esta copia, puesto por herramientas/sellar-funciones.mjs.
const SELLO = 'bd84161058';

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status, headers: { ...CORS, 'Content-Type': 'application/json' },
  });

// SIN DATOS DE NADIE: esto sale en la pantalla bloqueada.
const TEXTOS: Record<string, { titulo: string; texto: string }> = {
  pesaje:  { titulo: '¿Te pesas hoy?', texto: 'Hace una semana del último. En ayunas es cuando mejor compara.' },
  cierre:  { titulo: 'Ya puedes cerrar tu semana', texto: 'Son unas preguntas cortas y queda lista la que empieza.' },
  ausente: { titulo: 'Cuando quieras, seguimos', texto: 'Apunta lo de hoy y ya. Lo de atrás no hace falta.' },
  prueba:  { titulo: 'Funciona', texto: 'Así te van a llegar los avisos.' },
};

// ---- CIFRADO (lo prueba pruebas/los-avisos-se-cifran.mjs) ----
//
//  El estándar de los avisos web: RFC 8291 para el contenido y RFC 8292 para
//  la firma. Con lo que ya trae el sistema y sin librería: la prueba usa el
//  ejemplo oficial del RFC, byte a byte.
const aB64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const bytes = (s: string) => new TextEncoder().encode(s);
const junta = (...p: Uint8Array[]) => {
  const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0; for (const x of p) { r.set(x, i); i += x.length; }
  return r;
};
const CURVA = { name: 'ECDH', namedCurve: 'P-256' };

async function hkdf(sal: Uint8Array, clave: Uint8Array, info: Uint8Array, largo: number) {
  const k = await crypto.subtle.importKey('raw', clave as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: sal as BufferSource, info: info as BufferSource }, k, largo * 8));
}

// `par` y `sal` solo los pone la prueba. En uso real son nuevos cada vez, y
// tienen que serlo: repetirlos dejaría descifrar.
async function cifrar(texto: string, p256dh: string, auth: string, par?: CryptoKeyPair, sal?: Uint8Array) {
  const suya = deB64(p256dh);
  par ??= await crypto.subtle.generateKey(CURVA, true, ['deriveBits']) as CryptoKeyPair;
  sal ??= crypto.getRandomValues(new Uint8Array(16));
  const mia = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const comun = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'ECDH', public: await crypto.subtle.importKey('raw', suya as BufferSource, CURVA, false, []),
  }, par.privateKey, 256));
  const ikm = await hkdf(deB64(auth), comun, junta(bytes('WebPush: info\0'), suya, mia), 32);
  const cek = await hkdf(sal, ikm, bytes('Content-Encoding: aes128gcm\0'), 16);
  const iv = await hkdf(sal, ikm, bytes('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, k,
    junta(bytes(texto), new Uint8Array([2])) as BufferSource));
  return junta(sal, new Uint8Array([0, 0, 16, 0, mia.length]), mia, c);
}

async function firmar(endpoint: string, publica: string, privada: JsonWebKey, ahora = Date.now()) {
  const k = await crypto.subtle.importKey('jwk', privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const cuerpo = aB64(bytes(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + aB64(bytes(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(ahora / 1000) + 12 * 3600,      // el tope son 24 h
    sub: 'https://eduardoentrala.github.io/app-de-macros/',
  })));
  const f = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, bytes(cuerpo)));
  return `vapid t=${cuerpo}.${aB64(f)}, k=${publica}`;
}
// ---- FIN CIFRADO ----

type Admin = ReturnType<typeof createClient>;
type Llaves = { publica: string; privada: JsonWebKey; secreto: string };
type Sub = { sub_id: number; tipo: string; endpoint: string; p256dh: string; auth: string };

async function llaves(admin: Admin): Promise<Llaves> {
  const leer = async () => {
    const { data, error } = await admin.from('push_llaves').select('publica, privada, secreto').eq('id', 1).single();
    if (error || !data) throw new Error('No se pudieron leer las llaves');
    return data as unknown as Llaves;
  };
  const hay = await leer();
  if (hay.publica) return hay;
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  // Solo si siguen vacías: si dos llegan a la vez gana una, y por eso se
  // vuelve a leer. Cambiarlas después dejaría mudos todos los teléfonos.
  await admin.from('push_llaves').update({
    publica: aB64(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey))),
    privada: await crypto.subtle.exportKey('jwk', par.privateKey),
  }).eq('id', 1).is('publica', null);
  return await leer();
}

async function mandar(admin: Admin, ll: Llaves, s: Sub): Promise<boolean> {
  const t = TEXTOS[s.tipo];
  try {
    const r = await fetch(s.endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: await firmar(s.endpoint, ll.publica, ll.privada),
        'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
        // Si el teléfono está apagado, que no suene tres días después.
        TTL: '21600', Urgency: 'normal', Topic: s.tipo,
      },
      body: await cifrar(JSON.stringify({ ...t, tipo: s.tipo }), s.p256dh, s.auth),
    });
    // Ese teléfono ya no existe: quitó la app o el permiso.
    if (r.status === 404 || r.status === 410)
      await admin.from('push_suscripciones').delete().eq('id', s.sub_id);
    // Sin la dirección en el registro: identifica un teléfono.
    if (!r.ok) console.error('aviso no entregado', s.tipo, r.status);
    return r.ok;
  } catch (e) { console.error('aviso no enviado', s.tipo, (e as Error).name); return false; }
}

// LAS LLAVES NUEVAS DE SUPABASE. Las de siempre (anon y service_role) se
// retiran a principios de 2027. Las nuevas llegan juntas en un JSON, por
// nombre; si un día faltara, se usa la vieja mientras exista.
function llaveDe(nuevas: string, vieja: string): string {
  const todas = Deno.env.get(nuevas);
  return (todas && JSON.parse(todas).default) || Deno.env.get(vieja) || '';
}
const LLAVE_SERVICIO = llaveDe('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method === 'GET') return json({ sello: SELLO, llaves: LLAVE_SERVICIO.startsWith('sb_secret_') ? 'nuevas' : 'viejas' });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);

  let cuerpo: Record<string, unknown>;
  try { cuerpo = await req.json(); } catch { return json({ error: 'Petición mal formada.' }, 400); }

  const reloj = req.headers.get('x-reloj') ?? '';
  const sesion = req.headers.get('Authorization') ?? '';
  if (!reloj && !sesion.startsWith('Bearer ')) return json({ error: 'Falta tu sesión.' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, LLAVE_SERVICIO,
    { auth: { persistSession: false } });

  try {
    if (cuerpo.accion === 'reloj') {
      const ll = await llaves(admin);
      if (!reloj || reloj !== ll.secreto) return json({ error: 'No autorizado.' }, 401);
      const { data, error } = await admin.rpc('push_por_enviar');
      if (error) throw new Error(error.message);
      const fueron = await Promise.all(((data ?? []) as Sub[]).map((s) => mandar(admin, ll, s)));
      return json({ tocaban: fueron.length, enviados: fueron.filter(Boolean).length });
    }

    const { data: quien } = await admin.auth.getUser(sesion.slice(7));
    if (!quien?.user) return json({ error: 'Tu sesión caducó.' }, 401);
    const ll = await llaves(admin);
    if (cuerpo.accion === 'llave') return json({ publica: ll.publica });
    if (cuerpo.accion === 'prueba') {
      // Solo al teléfono que lo pide, y solo si es suyo.
      const { data: s } = await admin.from('push_suscripciones').select('id, endpoint, p256dh, auth')
        .eq('user_id', quien.user.id).eq('endpoint', String(cuerpo.endpoint ?? '')).maybeSingle();
      if (!s) return json({ error: 'Este teléfono no tiene los avisos puestos.' }, 404);
      const va = await mandar(admin, ll, { ...(s as unknown as Sub), sub_id: (s as { id: number }).id, tipo: 'prueba' });
      return va ? json({ ok: true }) : json({ error: 'El aviso no salió.' }, 502);
    }
    return json({ error: 'Acción desconocida.' }, 400);
  } catch (e) {
    console.error('avisar', (e as Error).message);
    return json({ error: 'Los avisos fallaron en el servidor.' }, 500);
  }
});
