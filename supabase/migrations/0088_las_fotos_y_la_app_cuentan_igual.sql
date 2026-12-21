-- =====================================================================
--  LA APP ENSEÑA 24 MESES DE FOTOS Y LA LIMPIEZA CORTABA A LOS 6
--
--  0011 creó `limpiar_fotos_viejas(p_meses int default 6)` y lo explicó
--  bien: las fotos son lo que más pesa y el dato más sensible que guarda
--  la app, y seis meses cubren de sobra un proceso de cambio físico.
--
--  Aquella migración añadió, como consuelo, que la app «ya deja de
--  MOSTRAR lo que pasa de seis meses». Eso dejó de ser verdad: hoy
--  `claveLimiteFotos()` pide veinticuatro meses.
--
--  Así que quedaron dos números distintos para la misma regla, en dos
--  sitios que no se miran. La función está dormida -nadie la ha llamado
--  nunca, ni hay `pg_cron` programado-, y por eso no ha hecho daño. Pero
--  el día que alguien la ejecute borrará fotos que la app sigue
--  enseñando, y las fotos no se recuperan: el archivado de 0007 guarda
--  la FICHA, no el archivo del bucket, y esta función abre la compuerta
--  del borrado definitivo.
--
--  Un borrado silencioso de algo irrecuperable, disparado por un número
--  que nadie recordaba que existía por duplicado.
--
--  SE IGUALA A LA APP Y NO AL REVÉS. Lo que se enseña es la promesa que
--  la persona ve; la limpieza es un detalle de intendencia. Y la razón
--  de coste de 0011 sigue valiendo: cuando haya volumen, lo que se baja
--  es el número de LOS DOS SITIOS a la vez, no uno solo.
--
--  Para que no vuelva a separarse hay una prueba -pruebas/las-fotos-y-la-
--  app-cuentan-igual.mjs- que lee los dos números y falla si no coinciden.
--
--  Depende de 0011.
-- =====================================================================

create or replace function public.limpiar_fotos_viejas(p_meses int default 24)
returns table (borradas int, rutas text[])
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_limite date := (current_date - (p_meses || ' months')::interval)::date;
  v_rutas text[];
  v_n int;
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede limpiar fotos';
  end if;

  select array_agg(storage_path) into v_rutas
    from public.progress_photos
   where public.lunes_de_clave(week_key) < v_limite;

  perform set_config('app.borrado_definitivo', 'on', true);
  delete from public.progress_photos
   where public.lunes_de_clave(week_key) < v_limite;
  get diagnostics v_n = row_count;
  perform set_config('app.borrado_definitivo', 'off', true);

  return query select v_n, coalesce(v_rutas, array[]::text[]);
end $$;

comment on function public.limpiar_fotos_viejas(int) is
  'Borra las fotos de mas de p_meses (24 por defecto, lo mismo que ensena la app). Solo super admin.';

-- `from public, anon` y no solo `public`: un revoke a public NO alcanza a
-- anon, que tiene su propia concesion. 0011 lo escribio sin anon -como
-- toda migracion anterior a la 0035- y aqui lo cazo pruebas/permisos-anon.
-- La guarda de es_super_admin() ya lo paraba, pero un permiso de mas no se
-- deja puesto por tener otra cosa que lo tape.
revoke execute on function public.limpiar_fotos_viejas(int) from public, anon;
grant  execute on function public.limpiar_fotos_viejas(int) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Que el valor por defecto es 24:
--   select pg_get_function_arguments(oid) from pg_proc
--    where proname = 'limpiar_fotos_viejas';
--
-- Que no borraria nada tuyo hoy (debe dar 0 mientras no pases de 2 anos):
--   select count(*) from public.progress_photos
--    where public.lunes_de_clave(week_key) < (current_date - interval '24 months')::date;
