// El aviso tiene que llegar cifrado como manda el estándar, o el teléfono lo
// tira en silencio. Se ejecuta el código de verdad contra el ejemplo oficial
// del RFC 8291 (apéndice A), byte a byte, y se verifica la firma.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const FN = readFileSync(join(RAIZ, 'supabase', 'functions', 'avisar', 'index.ts'), 'utf8');
let bien = 0, mal = 0;
const ok = (c, n, p = '') => { if (c) { bien++; console.log('  ok  ' + n); } else { mal++; console.log('  FALLA  ' + n + (p ? '\n         ' + p : '')); } };

const trozo = FN.slice(FN.indexOf('// ---- CIFRADO'), FN.indexOf('// ---- FIN CIFRADO'));
const dir = mkdtempSync(join(tmpdir(), 'cifra-'));
try {
  writeFileSync(join(dir, 'c.mts'), trozo + '\nexport { cifrar, firmar, aB64, deB64 };');
  const { cifrar, firmar, aB64, deB64 } = await import(pathToFileURL(join(dir, 'c.mts')).href);
  const E = {
    suya: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg', sal: 'DGv6ra1nlYgDCS1FRnbzlw',
    mia: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    sale: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  };
  const P = deB64(E.mia), jwk = { kty: 'EC', crv: 'P-256', x: aB64(P.slice(1, 33)), y: aB64(P.slice(33)) };
  const c = { name: 'ECDH', namedCurve: 'P-256' };
  const par = { publicKey: await crypto.subtle.importKey('jwk', jwk, c, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: E.d }, c, true, ['deriveBits']) };
  const r = aB64(await cifrar('When I grow up, I want to be a watermelon', E.suya, E.auth, par, deB64(E.sal)));
  ok(r === E.sale, 'el ejemplo oficial sale idéntico', r);
  const [a, b] = [await cifrar('hola', E.suya, E.auth), await cifrar('hola', E.suya, E.auth)];
  ok(aB64(a) !== aB64(b), 'y en uso real nunca sale dos veces igual');

  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const f = await firmar('https://web.push.apple.com/abc', 'PUB', await crypto.subtle.exportKey('jwk', k.privateKey), 1e12);
  const [, h, p, s] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=PUB$/.exec(f) || [];
  ok(!!h && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k.publicKey, deB64(s), Buffer.from(h + '.' + p)), 'la firma es válida');
  const d = JSON.parse(Buffer.from(deB64(p)));
  ok(d.aud === 'https://web.push.apple.com' && d.exp - 1e9 <= 86400 && /^https:/.test(d.sub),
     'va dirigida a ese servicio, caduca y no lleva el correo de nadie', JSON.stringify(d));
} finally { rmSync(dir, { recursive: true, force: true }); }

console.log('\n' + bien + ' bien · ' + mal + ' mal');
process.exit(mal ? 1 : 0);
