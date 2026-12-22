-- =====================================================================
--  0089 - Sin pesarse no se esta estancado
-- =====================================================================
--
--  `motivo_de_aviso` comparaba el ultimo peso con el ultimo de hace catorce
--  dias o mas. A quien llevaba mas de dos semanas sin subirse a la bascula
--  le salia LA MISMA FILA en los dos lados: diferencia cero, "estancado".
--  Bastaba un solo peso apuntado en toda la vida.
--
--  O sea que la app le decia que su peso no se movia a alguien de quien no
--  sabia el peso. Y como "estancado" va antes que "racha", le tapaba la
--  felicitacion a quien si estaba apuntando la comida todos los dias.
--
--  Tampoco habia limite por atras: un peso de hace tres meses contaba como
--  "hace dos semanas".
--
--  Ahora el nuevo tiene que ser de los ultimos siete dias y el viejo de hace
--  catorce a veintiuno. Veintiuno es la misma ventana que mira
--  `numerosDelAviso` en la funcion asistente, que es quien escribe el texto:
--  asi la base no decide con un peso que el modelo no ve.
--
--  Lo demas es la version de la 0038, sin tocar. Misma firma, asi que los
--  permisos se conservan.

create or replace function public.motivo_de_aviso(p_usuario uuid, p_hoy date default null)
returns public.motivo_aviso
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_hoy            date := public.dia_de_la_persona(p_hoy);
  v_ultimo_diario  date;
  v_dias_con_datos int;
  v_dias_seguidos  int;
  v_objetivo       text;
  v_peso_viejo     numeric;
  v_peso_nuevo     numeric;
begin
  if not public.puede_ver(p_usuario) then
    return null;
  end if;

  select max(entry_date), count(distinct entry_date)
    into v_ultimo_diario, v_dias_con_datos
    from public.diary_entries where user_id = p_usuario;

  -- Sin historial no hay nada que decir. A alguien que acaba de entrar no
  -- se le echa de menos: se le deja empezar.
  if v_dias_con_datos < 3 then
    return null;
  end if;

  -- 1. AUSENTE. Lo primero, porque es lo unico que puede hacer que
  --    alguien vuelva. Tres dias: dos es un fin de semana.
  if v_ultimo_diario < v_hoy - 3 then
    return 'ausente';
  end if;

  -- 2. ESTANCADO. Quiere bajar, lleva dos semanas y el peso no se mueve.
  --    Hacen falta DOS pesos: uno de esta semana y otro de hace dos o tres.
  --    Sin esos dos no se sabe si se movio, y no se dice nada.
  select goal into v_objetivo from public.profiles where id = p_usuario;
  if v_objetivo = 'bajar' then
    select weight_kg into v_peso_nuevo
      from public.weight_logs
     where user_id = p_usuario
       and log_date > v_hoy - 7 and log_date <= v_hoy
     order by log_date desc limit 1;
    select weight_kg into v_peso_viejo
      from public.weight_logs
     where user_id = p_usuario
       and log_date between v_hoy - 21 and v_hoy - 14
     order by log_date desc limit 1;
    if v_peso_viejo is not null and v_peso_nuevo is not null
       and abs(v_peso_nuevo - v_peso_viejo) < 0.3 then
      return 'estancado';
    end if;
  end if;

  -- 3. RACHA. Siete dias seguidos apuntando.
  select count(*) into v_dias_seguidos
    from generate_series(v_hoy - 6, v_hoy, '1 day') d
   where exists (select 1 from public.diary_entries e
                  where e.user_id = p_usuario and e.entry_date = d::date);
  if v_dias_seguidos = 7 then
    return 'racha';
  end if;

  -- 4. SEMANA BUENA. Cinco de los ultimos siete dias apuntados.
  if v_dias_seguidos >= 5 then
    return 'semana_buena';
  end if;

  return null;
end $$;
