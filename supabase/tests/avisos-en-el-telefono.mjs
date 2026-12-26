// A quién le suena el teléfono, y sobre todo a quién NO.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const AQUI = dirname(fileURLToPath(import.meta.url)), MIG = join(AQUI, '..', 'migrations');
const db = await PGlite.create();
await db.exec(readFileSync(join(AQUI, 'bootstrap.sql'), 'utf8'));
for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(MIG, f), 'utf8'));
let ok = 0, bad = 0;
const check = (n, c, x = '') => { if (c) { ok++; console.log('  PASA  ' + n); } else { bad++; console.log('  FALLA ' + n + (x !== '' ? ' — ' + x : '')); } };
const as = async (uid, sql) => {
  await db.exec(`select set_config('request.jwt.claim.sub','${uid}',false); set role authenticated`);
  try { return await db.query(sql); } catch (e) { return { error: e.message, rows: [] }; } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false)`); }
};
const U = { ana: '11111111-1111-1111-1111-111111111111', beto: '22222222-2222-2222-2222-222222222222' };
for (const [k, id] of Object.entries(U)) await db.exec(`insert into auth.users(id,email) values ('${id}','${k}@x.com')`);
await db.exec(`update public.profiles set nivel_ia='plus'`);
const FCM = 'https://fcm.googleapis.com/fcm/send/', K = 'B' + 'A'.repeat(86), A = 'a'.repeat(22);
const pon = (u, e, p = true, c = true, a = true) => as(u, `select public.push_guardar('${e}','${K}','${A}',${p},${c},${a})`);

// Lunes 4 de enero de 2027 en México (UTC-6, sin horario de verano).
const LUNES = '2027-01-04';
const a = (dia, hora) => `'${dia}T${String(hora).padStart(2, '0')}:05:00-06:00'::timestamptz`;
const sale = async (dia, hora) => (await db.query(`select tipo from public.push_por_enviar(${a(dia, hora)})`)).rows.map((r) => r.tipo).join();
const limpia = () => db.exec('delete from public.push_enviados; delete from public.diary_entries; delete from public.weight_logs; delete from public.chequeos_semanales');
const comio = (...ds) => db.exec(ds.map((d) => `insert into public.diary_entries(user_id,entry_date,meal,food_name,unit,quantity,protein_g,carbs_g,fat_g) values ('${U.ana}','${d}','Comida','Pollo','Gramos',100,10,0,1);`).join(''));
const peso = (d) => db.exec(`insert into public.weight_logs(user_id,log_date,weight_kg) values ('${U.ana}','${d}',70)`);

console.log('— Guardar el teléfono —');
check('se guarda', !(await pon(U.ana, FCM + 'uno')).error);
check('una dirección que no es de un servicio de avisos, no', !!(await pon(U.ana, 'https://malo.example/x')).error);
check('ni una que solo lo parece', !!(await pon(U.ana, 'https://fcm.googleapis.com.malo.example/x')).error);
check('nadie lee la tabla desde la app', !!(await as(U.ana, 'select * from public.push_suscripciones')).error);
check('ni las llaves', !!(await as(U.ana, 'select * from public.push_llaves')).error);
check('ni pregunta a quién le toca', !!(await as(U.ana, 'select * from public.push_por_enviar()')).error);
await as(U.beto, `select public.push_quitar('${FCM}uno')`);
check('otro no puede quitarlo', (await as(U.ana, `select * from public.push_ver('${FCM}uno')`)).rows.length === 1);
await pon(U.beto, FCM + 'uno');
check('si en ese teléfono entra otra cuenta, deja de ser de la primera',
  (await as(U.ana, `select * from public.push_ver('${FCM}uno')`)).rows.length === 0 &&
  (await as(U.beto, `select * from public.push_ver('${FCM}uno')`)).rows.length === 1);
await pon(U.ana, FCM + 'uno');

console.log('\n— El cierre del lunes —');
await limpia(); await comio('2027-01-02', '2027-01-03'); await peso('2027-01-03');
check('de madrugada no suena', await sale(LUNES, 3) === '');
check('a las nueve, sí', await sale(LUNES, 9) === 'cierre');
check('y no se repite a las diez', await sale(LUNES, 10) === '');
await limpia(); await comio('2027-01-03');
check('el martes no', await sale('2027-01-05', 9) === '');
await db.exec(`insert into public.chequeos_semanales(user_id,semana) values ('${U.ana}','${LUNES}')`);
check('a quien ya cerró, tampoco', await sale(LUNES, 9) === '');
await db.exec('update public.chequeos_semanales set auto = true');
check('la fila que se guarda sola no cuenta como cerrada', await sale(LUNES, 9) === 'cierre');
await limpia(); await comio('2027-01-03'); await db.exec(`update public.profiles set nivel_ia='normal' where id='${U.ana}'`);
check('ni a quien no tiene cierre', await sale(LUNES, 9) === '');
await db.exec(`update public.profiles set nivel_ia='plus' where id='${U.ana}'`);

console.log('\n— El pesaje —');
await limpia(); await comio('2027-01-06'); await peso('2026-12-30');
check('a la semana justa', await sale('2027-01-06', 8) === 'pesaje');
check('al día siguiente no insiste', await sale('2027-01-07', 8) === '');
await limpia(); await comio('2027-01-06'); await peso('2026-12-31');
check('a los seis días todavía no', await sale('2027-01-06', 8) === '');
await limpia(); await comio('2027-01-06');
check('a quien nunca se pesó no se le pide', await sale('2027-01-06', 8) === '');

console.log('\n— El que se fue —');
await limpia(); await comio('2027-01-03', '2027-01-04', '2027-01-05');
check('a los tres días no', await sale('2027-01-08', 19) === '');
check('a los cuatro, sí', await sale('2027-01-09', 19) === 'ausente');
check('no vuelve a sonar esa semana', await sale('2027-01-12', 19) === '');
check('y a las tres semanas se le deja en paz', await sale('2027-01-27', 19) === '');

console.log('\n— Los interruptores mandan —');
await limpia(); await comio('2027-01-03', '2027-01-04', '2027-01-05'); await pon(U.ana, FCM + 'uno', true, true, false);
check('apagado, no suena', await sale('2027-01-09', 19) === '');
await pon(U.ana, FCM + 'dos');
await db.exec('delete from public.push_enviados');
check('con dos teléfonos suena solo en el que lo tiene',
  (await db.query(`select endpoint from public.push_por_enviar(${a('2027-01-09', 19)})`)).rows.map((r) => r.endpoint).join() === FCM + 'dos');
await db.exec(`delete from public.push_enviados; update public.feature_flags set activo=false where clave='notificaciones'`);
check('el del panel los calla todos', await sale('2027-01-09', 19) === '');
await db.exec(`update public.feature_flags set activo=true where clave='notificaciones'; update public.profiles set activo=false where id='${U.ana}'`);
check('y a una cuenta apagada no se le manda nada', await sale('2027-01-09', 19) === '');

console.log(`\n${ok} pasan · ${bad} fallan`);
process.exit(bad ? 1 : 0);
