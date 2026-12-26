-- =====================================================================
--  0090 - Avisos en el telefono
-- =====================================================================
--
--  Los avisos solo se veian con la app abierta: el de «llevas dias sin
--  apuntar» no le llegaba justo a quien dejo de abrirla.
--
--  QUIEN HACE QUE. Cada hora `pg_cron` despierta a la funcion `avisar`.
--  Ella pregunta aqui A QUIEN le toca -eso lo decide SQL, gratis y siempre
--  igual- y manda. No pasa por la IA y no cuesta nada.
--
--  POCOS A PROPOSITO: tres motivos, uno al dia como mucho, cada uno con su
--  interruptor, y ninguno insiste. Una app que acosa se silencia para
--  siempre.
--
--  EL TEXTO NO LLEVA DATOS: sale en la pantalla bloqueada, donde lo lee
--  cualquiera. Ni pesos, ni calorias, ni nombres.

-- Un telefono, una fila. Los interruptores van por telefono: es donde suena.
create table if not exists public.push_suscripciones (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,
  -- SOLO LOS SERVICIOS DE AVISOS CONOCIDOS. El servidor le hace una peticion
  -- a esta direccion: si valiera cualquiera, se le podria mandar a donde
  -- fuera.
  endpoint  text not null unique check (length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'),
  p256dh    text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth      text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  pesaje    boolean not null default true,
  cierre    boolean not null default true,
  ausente   boolean not null default true,
  creado_en timestamptz not null default now()
);
create index if not exists push_de_quien on public.push_suscripciones (user_id);

create table if not exists public.push_enviados (
  user_id   uuid not null references auth.users(id) on delete cascade,
  dia       date not null,
  tipo      text not null check (tipo in ('pesaje', 'cierre', 'ausente')),
  -- La clave ES el tope: uno al dia por persona.
  primary key (user_id, dia)
);

-- Una fila. Las llaves con que se firman los avisos las crea la funcion la
-- primera vez; el secreto es lo que demuestra que quien la despierta es el
-- reloj y no cualquiera con la direccion.
create table if not exists public.push_llaves (
  id       smallint primary key default 1 check (id = 1),
  publica  text,
  privada  jsonb,
  secreto  text not null default
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.push_llaves (id) values (1) on conflict do nothing;

-- Nadie las lee desde la app: se entra por las funciones de abajo.
alter table public.push_suscripciones enable row level security;
alter table public.push_enviados      enable row level security;
alter table public.push_llaves        enable row level security;
revoke all on public.push_suscripciones, public.push_enviados, public.push_llaves
  from public, anon, authenticated;
grant all on public.push_suscripciones, public.push_enviados, public.push_llaves
  to service_role;


-- Guardar este telefono, o cambiar sus interruptores. Si lo tenia otra
-- persona -mismo aparato, otra cuenta- pasa a ser de quien entra: sus avisos
-- no pueden sonarle a otro.
create or replace function public.push_guardar(
  p_endpoint text, p_p256dh text, p_auth text,
  p_pesaje boolean, p_cierre boolean, p_ausente boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Hace falta una sesión'; end if;
  insert into public.push_suscripciones as s
    (user_id, endpoint, p256dh, auth, pesaje, cierre, ausente)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth,
          coalesce(p_pesaje, true), coalesce(p_cierre, true), coalesce(p_ausente, true))
  on conflict (endpoint) do update
     set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         pesaje = excluded.pesaje, cierre = excluded.cierre, ausente = excluded.ausente;
  -- Diez aparatos por persona sobran; lo demas son restos.
  delete from public.push_suscripciones
   where user_id = auth.uid()
     and id not in (select id from public.push_suscripciones
                     where user_id = auth.uid() order by id desc limit 10);
end $$;

create or replace function public.push_quitar(p_endpoint text)
returns void
language sql security definer set search_path = public, pg_temp
as $$
  delete from public.push_suscripciones
   where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Lo que hay puesto en ESTE telefono, para pintar los interruptores.
create or replace function public.push_ver(p_endpoint text)
returns table (pesaje boolean, cierre boolean, ausente boolean)
language sql stable security definer set search_path = public, pg_temp
as $$
  select s.pesaje, s.cierre, s.ausente from public.push_suscripciones s
   where s.endpoint = p_endpoint and s.user_id = auth.uid();
$$;


-- ---------------------------------------------------------------------
--  A quien le toca ahora
--
--  Lo devuelve Y LO APUNTA en el mismo paso: si el reloj sonara dos veces a
--  la vez, solo una se lleva cada aviso.
-- ---------------------------------------------------------------------
create or replace function public.push_por_enviar(p_ahora timestamptz default now())
returns table (sub_id bigint, tipo text, endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_local timestamp := p_ahora at time zone 'America/Mexico_City';
  v_hoy   date := v_local::date;
  v_hora  int  := extract(hour from v_local);
begin
  -- El interruptor del panel los calla todos.
  if not public.flag('notificaciones') then return; end if;

  return query
  with gente as (
    select p.id, p.nivel_ia,
           bool_or(s.pesaje) pesaje, bool_or(s.cierre) cierre, bool_or(s.ausente) ausente
      from public.profiles p
      join public.push_suscripciones s on s.user_id = p.id
     where coalesce(p.activo, true) and p.archivado_en is null
     group by p.id
  ), datos as (
    select g.*,
      (select max(entry_date) from public.diary_entries d
        where d.user_id = g.id and d.entry_date <= v_hoy) ultimo,
      (select count(distinct entry_date) from public.diary_entries d
        where d.user_id = g.id) dias,
      (select max(log_date) from public.weight_logs w
        where w.user_id = g.id and w.log_date <= v_hoy) peso
    from gente g
  ), toca as (
    select d.id, case
      -- Los lunes por la manana, a quien tiene cierre y no lo ha hecho.
      -- Las mismas condiciones con que la app ensena el bloque.
      when d.cierre and extract(isodow from v_hoy) = 1 and v_hora between 9 and 11
       and d.nivel_ia = 'plus' and d.ultimo >= v_hoy - 7
       and coalesce((select i.semanal from public.ia_permisos i where i.user_id = d.id), true)
       and not exists (select 1 from public.chequeos_semanales c
                        where c.user_id = d.id and not c.auto and c.semana >= v_hoy)
        then 'cierre'
      -- Una semana sin pesarse, a quien se pesaba y sigue usando la app.
      when d.pesaje and v_hora between 7 and 9
       and d.peso <= v_hoy - 7 and d.ultimo >= v_hoy - 3
        then 'pesaje'
      -- La misma ausencia que `motivo_de_aviso`. A las tres semanas se deja
      -- de insistir: esa persona ya decidio.
      when d.ausente and v_hora between 18 and 20
       and d.dias >= 3 and d.ultimo < v_hoy - 3 and d.ultimo >= v_hoy - 21
        then 'ausente'
      end tipo
    from datos d
  ), apuntados as (
    insert into public.push_enviados (user_id, dia, tipo)
    select t.id, v_hoy, t.tipo from toca t
     where t.tipo is not null
       and not exists (select 1 from public.push_enviados e
                        where e.user_id = t.id and e.tipo = t.tipo and e.dia > v_hoy - 7)
    on conflict do nothing
    returning user_id, tipo
  )
  select s.id, a.tipo, s.endpoint, s.p256dh, s.auth
    from apuntados a
    join public.push_suscripciones s on s.user_id = a.user_id
   where case a.tipo when 'pesaje' then s.pesaje when 'cierre' then s.cierre else s.ausente end;
end $$;

revoke execute on function public.push_guardar(text,text,text,boolean,boolean,boolean) from public, anon;
revoke execute on function public.push_quitar(text) from public, anon;
revoke execute on function public.push_ver(text) from public, anon;
grant execute on function public.push_guardar(text,text,text,boolean,boolean,boolean) to authenticated;
grant execute on function public.push_quitar(text) to authenticated;
grant execute on function public.push_ver(text) to authenticated;
-- Esta dice a donde suena el telefono de cada quien. Solo el servidor.
revoke execute on function public.push_por_enviar(timestamptz) from public, anon, authenticated;
grant execute on function public.push_por_enviar(timestamptz) to service_role;

-- El interruptor del panel ya enciende algo.
update public.feature_flags set listo = true, activo = true where clave = 'notificaciones';


-- ---------------------------------------------------------------------
--  El reloj: en punto, cada hora. Solo donde existe (Supabase); en las
--  pruebas no hay `pg_cron` y esto se salta.
-- ---------------------------------------------------------------------
do $reloj$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    -- El secreto se lee al sonar, no se copia dentro de la tarea.
    perform cron.schedule('avisar', '0 * * * *', $tarea$
      select net.http_post(
        url := 'https://jeeoxcsbkcthpwtkimdt.supabase.co/functions/v1/avisar',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-reloj', (select secreto from public.push_llaves where id = 1)),
        body := '{"accion":"reloj"}'::jsonb, timeout_milliseconds := 30000)
    $tarea$);
  end if;
end $reloj$;
