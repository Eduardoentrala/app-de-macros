-- =====================================================================
--  0091 - La IA se pausa sola a las tres semanas sin entrar
-- =====================================================================
--
--  SE PAUSA LA IA, NO LA CUENTA. Apuntar comida o peso no cuesta nada; lo
--  que se paga es el asistente. Quien vuelve encuentra todo lo suyo.
--
--  Y NO SE REACTIVA SOLA AL ENTRAR. Quien no entra ya gasta cero: si al
--  volver se encendiera sola, la pausa no serviria de nada. La persona lo
--  pide y el super admin la enciende.
--
--  EL CERROJO ES `ia_habilitada`, que la Edge Function ya comprueba en cada
--  peticion y que `bloquear_cambios_de_cuenta` ya impide tocar a los demas.
--  No hay una segunda puerta que mantener de acuerdo con la primera.

create table if not exists public.ia_pausas (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  visto_en   timestamptz not null default now(),
  pausada_en timestamptz,
  pidio_en   timestamptz,
  nunca      boolean not null default false
);
alter table public.ia_pausas enable row level security;
revoke all on public.ia_pausas from public, anon, authenticated;
grant select on public.ia_pausas to authenticated;
drop policy if exists ia_pausas_ver on public.ia_pausas;
create policy ia_pausas_ver on public.ia_pausas for select to authenticated
  using (user_id = auth.uid() or public.es_super_admin());
-- Se escribe solo por las funciones de abajo.


-- ---------------------------------------------------------------------
--  EL NIVEL TAMBIEN ES DINERO, y no estaba protegido.
--
--  `bloquear_cambios_de_cuenta` (0017) cuida `ia_habilitada`, pero
--  `nivel_ia` llego despues, en la 0025, y nadie lo anadio: cualquiera
--  podia escribirse `plus` en su propia fila. Va en un disparador aparte
--  para no rehacer aquella funcion.
-- ---------------------------------------------------------------------
create or replace function public.bloquear_nivel_ia()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.nivel_ia is distinct from old.nivel_ia
     and auth.uid() is not null and not public.es_super_admin() then
    raise exception 'Solo un super admin puede cambiar el nivel de IA';
  end if;
  return new;
end $$;
drop trigger if exists trg_bloquear_nivel_ia on public.profiles;
create trigger trg_bloquear_nivel_ia
  before update on public.profiles
  for each row execute function public.bloquear_nivel_ia();


-- ---------------------------------------------------------------------
--  Encenderla, por donde sea, quita la pausa
--
--  Hay dos sitios en el panel (el boton de la lista y el nivel de la
--  ficha). Aqui valen los dos sin que ninguno tenga que acordarse. Y
--  `visto_en` se pone a hoy: si no, la revision de esa noche la volveria a
--  pausar antes de que la persona se enterase.
--  Apagarla a mano tambien la quita: ya no esta en pausa, esta apagada.
-- ---------------------------------------------------------------------
create or replace function public.quitar_pausa_ia()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if (new.ia_habilitada and not old.ia_habilitada)
     or (new.nivel_ia = 'apagada' and old.nivel_ia <> 'apagada') then
    insert into public.ia_pausas (user_id) values (new.id)
    on conflict (user_id) do update
      set visto_en = now(), pausada_en = null, pidio_en = null;
  end if;
  return null;
end $$;
drop trigger if exists ztrg_quitar_pausa_ia on public.profiles;
create trigger ztrg_quitar_pausa_ia
  after update on public.profiles
  for each row execute function public.quitar_pausa_ia();


-- La app la llama al abrirse: apunta que vino y le dice si esta en pausa.
create or replace function public.mi_visita()
returns table (pausada boolean, pidio boolean)
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Sin sesion'; end if;
  return query
  insert into public.ia_pausas as p (user_id) values (auth.uid())
  on conflict (user_id) do update set visto_en = now()
  returning p.pausada_en is not null, p.pidio_en is not null;
end $$;

create or replace function public.ia_pedir_volver()
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  update public.ia_pausas set pidio_en = coalesce(pidio_en, now())
   where user_id = auth.uid() and pausada_en is not null;
  return found;
end $$;

create or replace function public.admin_ia_pausas()
returns table (user_id uuid, pausada_en timestamptz, pidio_en timestamptz, nunca boolean, visto_en timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede ver las pausas';
  end if;
  return query select p.user_id, p.pausada_en, p.pidio_en, p.nunca, p.visto_en from public.ia_pausas p;
end $$;

create or replace function public.admin_ia_nunca(p_usuario uuid, p_nunca boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede cambiar esto';
  end if;
  -- `visto_en` queda en el alta de la cuenta y no en hoy: marcar a alguien
  -- no es que haya entrado. Manda su sesion, que es mas reciente.
  insert into public.ia_pausas (user_id, visto_en, nunca)
  select u.id, u.created_at, p_nunca from auth.users u where u.id = p_usuario
  on conflict (user_id) do update set nunca = p_nunca;
  if not found then raise exception 'No existe esa persona'; end if;
end $$;


-- ---------------------------------------------------------------------
--  La revision diaria
--
--  «Entrar» es ABRIR la app, no apuntar algo. Se mira tambien la sesion
--  -se renueva cada hora de uso- para quien aun lleve la version de la app
--  que no llama a `mi_visita`.
-- ---------------------------------------------------------------------
create or replace function public.ia_pausar_inactivos(p_ahora timestamptz default now())
returns integer
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_ids uuid[];
begin
  select array_agg(p.id) into v_ids
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.ia_pausas x on x.user_id = p.id
   where p.ia_habilitada and p.nivel_ia <> 'apagada'
     and p.role <> 'super_admin'
     and not coalesce(x.nunca, false)
     and greatest(u.created_at, u.last_sign_in_at, x.visto_en,
           (select max(s.updated_at) from auth.sessions s where s.user_id = p.id)
         ) < p_ahora - interval '21 days';
  if v_ids is null then return 0; end if;

  insert into public.ia_pausas (user_id, visto_en, pausada_en)
  select u.id, u.created_at, p_ahora from auth.users u where u.id = any(v_ids)
  on conflict (user_id) do update set pausada_en = p_ahora, pidio_en = null;
  update public.profiles set ia_habilitada = false where id = any(v_ids);
  return cardinality(v_ids);
end $$;

revoke execute on function public.mi_visita() from public, anon;
revoke execute on function public.ia_pedir_volver() from public, anon;
revoke execute on function public.admin_ia_pausas() from public, anon;
revoke execute on function public.admin_ia_nunca(uuid, boolean) from public, anon;
grant execute on function public.mi_visita() to authenticated;
grant execute on function public.ia_pedir_volver() to authenticated;
grant execute on function public.admin_ia_pausas() to authenticated;
grant execute on function public.admin_ia_nunca(uuid, boolean) to authenticated;
-- Esta apaga a otros: solo el reloj.
revoke execute on function public.ia_pausar_inactivos(timestamptz) from public, anon, authenticated;
revoke execute on function public.bloquear_nivel_ia() from public, anon, authenticated;
revoke execute on function public.quitar_pausa_ia() from public, anon, authenticated;

-- De madrugada en Mexico. Aplicar esto NO pausa a nadie: primero se marca a
-- quien no se debe pausar nunca, y la primera revision ya lo respeta.
do $reloj$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('pausar-ia', '30 9 * * *', 'select public.ia_pausar_inactivos()');
  end if;
end $reloj$;
