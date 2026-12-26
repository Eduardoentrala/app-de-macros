// De una copia al SQL que la mete en un proyecto NUEVO y vacío.
//
//   node restaurar.mjs <carpeta de la copia> <archivo.sql>
//
//  1. Proyecto nuevo en Supabase y `supabase/instalar.sql`.
//  2. Crear las cuentas con SU MISMO id (la lista está en la copia, dentro de
//     datos.json.gz, en `auth.users`). La API de administración lo acepta.
//     Las contraseñas no se pueden copiar: cada quien pone una nueva.
//  3. Aplicar el SQL que sale de aquí.
//  4. Subir la carpeta `fotos/progress-photos` a su cubo, con sus rutas.
//
// El SQL vacía las tablas antes de llenarlas —la instalación ya trae el
// catálogo—, así que se niega a correr donde haya un diario apuntado.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const [carpeta, salida] = process.argv.slice(2);
if (!carpeta || !salida) { console.error('Uso: node restaurar.mjs <copia> <archivo.sql>'); process.exit(1); }
const gz = readFileSync(join(carpeta, 'datos.json.gz'));
const man = JSON.parse(readFileSync(join(carpeta, 'manifiesto.json'), 'utf8'));
if (createHash('sha256').update(gz).digest('hex') !== man.datos_sha256) {
  console.error('Esta copia está dañada: no coincide con su huella. Usa otra.'); process.exit(1);
}
const datos = JSON.parse(gunzipSync(gz));
const nombres = Object.keys(datos).filter((n) => n !== 'auth.users');
for (const n of nombres) if (!/^[a-z_][a-z0-9_]*$/.test(n)) throw new Error('Nombre de tabla raro: ' + n);

let sql = `begin;
do $g$ begin
  if exists (select 1 from public.diary_entries) then
    raise exception 'Aquí ya hay datos. Esto solo se aplica en un proyecto vacío.';
  end if;
end $g$;
-- Sin disparadores: si no, cada fila se auditaría y se sellaría como nueva.
set local session_replication_role = replica;
create function pg_temp.meter(t text, d jsonb) returns void language plpgsql as $f$
declare cols text; r record;
begin
  -- El servidor enseña alguna vista como si fuera tabla (mis_clientes).
  -- No guarda nada propio: sale sola de las otras.
  if (select relkind from pg_class where oid = ('public.' || t)::regclass) <> 'r' then return; end if;
  -- Las columnas calculadas las vuelve a calcular la base.
  select string_agg(quote_ident(attname), ',') into cols from pg_attribute
   where attrelid = ('public.' || t)::regclass and attnum > 0
     and not attisdropped and attgenerated = '';
  execute format('insert into public.%I (%s) overriding system value
    select %s from jsonb_populate_recordset(null::public.%I, $1)', t, cols, cols, t) using d;
  -- Y los contadores siguen donde iban.
  for r in select attname from pg_attribute
            where attrelid = ('public.' || t)::regclass and attidentity <> '' loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce(max(%I), 1), max(%I) is not null) from public.%I',
      'public.' || t, r.attname, r.attname, r.attname, t);
  end loop;
end $f$;
do $t$ begin
  execute (select 'truncate ' || string_agg(format('public.%I', relname), ', ') || ' cascade'
    from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
     and relname in (${nombres.map((n) => `'${n}'`).join(', ')}));
end $t$;
`;
for (const n of nombres) {
  for (let i = 0; i < datos[n].length; i += 500) {
    const j = JSON.stringify(datos[n].slice(i, i + 500));
    let marca = 'd'; while (j.includes('$' + marca + '$')) marca += 'd';
    sql += `select pg_temp.meter('${n}', $${marca}$${j}$${marca}$);\n`;
  }
}
writeFileSync(salida, sql + 'commit;\n');
console.log(`${nombres.length} tablas en ${salida}`);
