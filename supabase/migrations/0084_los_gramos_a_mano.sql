-- =====================================================================
--  0084 — Los gramos, a mano
--
--  La hoja del entrenador no guardaba gramos: guardaba CALORÍAS. Mandaba
--  `ajustar_calorias(cliente, calorias, motivo)` y el reparto lo hacía
--  esta base — la proteína se queda, la grasa mantiene su proporción, los
--  carbohidratos son el resto—. Por eso en pantalla solo había un número
--  y dos botones de cien.
--
--  Y eso cubre el caso de siempre, que es mover cien arriba o cien abajo.
--  Pero no cubre el de decir «a esta persona, 200 de carbohidratos y 80 de
--  grasa», que es justo lo que hace falta cuando los gramos los decide una
--  enfermedad y no una regla de tres.
--
--  ESTA FUNCIÓN NO REPARTE NADA. Recibe los tres números y los escribe.
--  Esa es toda la diferencia con `ajustar_calorias`, que se queda donde
--  está y se sigue usando: son dos formas de hacer lo mismo y ninguna
--  sobra.
--
--  TODO LO DEMÁS ES IGUAL, Y A PROPÓSITO:
--
--  · La misma puerta. `es_super_admin() or mi_rol() in (coach, org_admin)`
--    y luego `puede_ver`. Es `security definer`: sin la segunda, un
--    entrenador le cambiaría la comida a los clientes de otro.
--  · La misma fila en `ajustes_calorias`. Si los gramos a mano no
--    dejaran rastro, el cierre de los lunes no vería que alguien los
--    movió y se los volvería a mover al lunes siguiente — que es
--    exactamente lo que `calorias_movidas_a_mano` existe para impedir.
--    Lee esa tabla, no cómo se escribió la fila, así que el bloqueo de
--    siete días sale gratis.
--  · Los mismos límites de calorías, 800 a 6000, sobre la suma. Fuera de
--    ahí no es una decisión agresiva: es un dedo que resbaló.
--
--  LOS TOPES DE SALUD NO SE APLICAN AQUÍ, Y ES DELIBERADO. Viven en
--  `REGLAS_SALUD`, en JavaScript, porque es donde se calculan los macros
--  por primera vez. Quien teclea estos tres números es el entrenador, que
--  a veces tiene un motivo para pasarse del tope. La pantalla se lo dice
--  con el número delante —«esto deja los carbohidratos en 48% y su
--  diabetes 2 los acota al 40%»— y le deja guardar igual. Avisar no es
--  impedir, y quitarle la última palabra sobre sus propios clientes sería
--  peor que el riesgo que evita.
-- =====================================================================

create or replace function public.ajustar_macros(
  p_cliente uuid, p_prot int, p_carb int, p_grasa int,
  p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v         public.profiles%rowtype;
  v_cal_ant numeric;
  v_cal     numeric;
begin
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    raise exception 'No puedes cambiarle los macros a nadie';
  end if;

  if not public.puede_ver(p_cliente) then
    raise exception 'Esa persona no es cliente tuyo';
  end if;

  select * into v from public.profiles where id = p_cliente;
  if not found then raise exception 'No existe esa persona'; end if;

  -- Los topes de las columnas, dichos antes de chocar con ellos. Sin esto
  -- el `update` revienta contra `profiles_goal_carbs_g_check` y a quien
  -- pulso le sale un error de Postgres en crudo.
  if p_prot  is null or p_prot  < 0 or p_prot  > 600 then
    raise exception 'La proteina va de 0 a 600 g';
  end if;
  if p_carb  is null or p_carb  < 0 or p_carb  > 900 then
    raise exception 'Los carbohidratos van de 0 a 900 g';
  end if;
  if p_grasa is null or p_grasa < 0 or p_grasa > 400 then
    raise exception 'La grasa va de 0 a 400 g';
  end if;

  v_cal_ant := v.goal_protein_g * 4 + v.goal_carbs_g * 4 + v.goal_fat_g * 9;
  v_cal     := p_prot * 4 + p_carb * 4 + p_grasa * 9;

  if v_cal < 800 or v_cal > 6000 then
    raise exception 'Esos gramos dan % calorias, y tienen que ir de 800 a 6000',
      round(v_cal);
  end if;

  -- NO HACER NADA NO SE APUNTA. Guardar los mismos tres numeros deja una
  -- fila en el historial y, peor, arranca el bloqueo de siete dias: el
  -- cierre del lunes se quedaria sin ajustar por un boton que no cambio
  -- nada. Quien entra a mirar y sale por el boton grande no pide eso.
  if p_prot = v.goal_protein_g and p_carb = v.goal_carbs_g
     and p_grasa = v.goal_fat_g then
    return jsonb_build_object(
      'cal', round(v_cal_ant), 'p', v.goal_protein_g,
      'c', v.goal_carbs_g, 'g', v.goal_fat_g,
      'cal_antes', round(v_cal_ant), 'sin_cambio', true);
  end if;

  update public.profiles
     set goal_protein_g = p_prot, goal_carbs_g = p_carb, goal_fat_g = p_grasa
   where id = p_cliente;

  insert into public.ajustes_calorias (
    cliente_id, hecho_por,
    cal_antes, p_antes, c_antes, g_antes,
    cal_despues, p_despues, c_despues, g_despues, motivo)
  values (
    p_cliente, auth.uid(),
    round(v_cal_ant), v.goal_protein_g, v.goal_carbs_g, v.goal_fat_g,
    round(v_cal), p_prot, p_carb, p_grasa,
    nullif(btrim(coalesce(p_motivo, '')), ''));

  return jsonb_build_object(
    'cal', round(v_cal), 'p', p_prot, 'c', p_carb, 'g', p_grasa,
    'cal_antes', round(v_cal_ant));
end $$;

revoke execute on function public.ajustar_macros(uuid, int, int, int, text)
  from public, anon;
grant  execute on function public.ajustar_macros(uuid, int, int, int, text)
  to authenticated;

comment on function public.ajustar_macros(uuid, int, int, int, text) is
  'Le pone a un cliente los tres macros tal cual, sin repartir. Deja la '
  'misma fila en ajustes_calorias que ajustar_calorias, asi que el cierre '
  'de los lunes respeta igual los siete dias. Los topes de salud no se '
  'aplican aqui: avisa la pantalla y decide el entrenador.';
