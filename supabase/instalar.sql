-- =====================================================================
--  INSTALACIÓN COMPLETA — pega este archivo entero en el editor SQL
--  de Supabase y pulsa Run. Una sola vez.
--
--  Son las 93 migraciones de supabase/migrations/ unidas en orden.
--  Se ejecutan como una sola transacción: si algo fallara, no queda nada
--  a medias — se deshace todo y la base se queda como estaba.
--
--  Generado automáticamente. NO lo edites: edita los archivos de
--  migrations/ y vuelve a generarlo con  npm run generar
--
--  Después de que termine, crea tu super admin:
--    1. Regístrate en la app con tu correo, como usuario normal.
--    2. Vuelve aquí y ejecuta:
--         select public.nombrar_super_admin('tu-correo@ejemplo.com');
-- =====================================================================


-- ============================ 0001_esquema_base.sql ============================

-- =====================================================================
--  ESQUEMA BASE — las tablas sobre las que se apoya todo lo demás
--
--  Es la primera migración: crea el modelo de datos que 0002 (roles y
--  RLS), 0003 (panel de super admin) y 0004 (multi-organización) dan por
--  hecho. Aquí NO hay seguridad todavía: ni RLS, ni roles, ni org_id.
--  Eso llega en las siguientes y es a propósito — cada archivo hace una
--  sola cosa y se puede leer entero de una sentada.
--
--  Dos reglas que hay que respetar al tocar este archivo:
--
--    1. Toda tabla de datos personales lleva `user_id uuid not null`.
--       0002 genera sus políticas en bucle sobre esa columna y 0004 le
--       cuelga el trigger que rellena `org_id`. Sin `user_id` una tabla
--       se queda fuera de las dos cosas: sin políticas y sin inquilino.
--
--    2. Si añades una tabla nueva, añádela también a las listas de
--       0002 (sección 7) y 0004 (secciones 5 y 6). Una tabla que no
--       esté en esas listas queda SIN RLS, o sea, legible por cualquiera
--       con la clave anónima. Por eso aquí no hay tablas sueltas de
--       apoyo: lo que sería una tabla hija pequeña (los ingredientes de
--       una receta, el desglose de una sesión) va como jsonb dentro de
--       su tabla padre, que sí está protegida.
--
--  Los nombres en inglés (profiles, user_id, entry_date, bytes…) no son
--  un descuido: son los que 0002-0004 ya escriben. Cambiar uno rompe las
--  tres migraciones siguientes. Los comentarios y lo nuevo van en
--  español, como el resto del proyecto.
-- =====================================================================

-- No hace falta `create extension pgcrypto`: gen_random_uuid() es parte
-- del núcleo de PostgreSQL desde la versión 13, y Supabase corre la 15 o
-- superior. Pedir la extensión aquí, además, la instalaría en el esquema
-- `public`, que no es donde Supabase guarda las suyas.


-- ---------------------------------------------------------------------
-- 1. Perfiles
--    Una fila por usuario, con el mismo id que auth.users. El correo NO
--    se copia aquí: vive en auth.users y se lee con un join cuando hace
--    falta (0003 lo hace así). Duplicarlo solo crea dos verdades.
--
--    Las columnas full_name, avatar_url, weight_kg, height_cm, age, goal
--    y created_at las consume la vista `mis_clientes` de 0002: los
--    nombres son fijos.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  avatar_url  text,

  -- Datos físicos. Nullable a propósito: alguien se registra antes de
  -- saber su peso y la app no debe obligarle a inventárselo.
  weight_kg   numeric(5,1) check (weight_kg  is null or weight_kg  between 20 and 400),
  height_cm   numeric(5,1) check (height_cm  is null or height_cm  between 80 and 260),
  age         int          check (age        is null or age        between 10 and 120),
  goal        text not null default 'mantener'
              check (goal in ('bajar', 'mantener', 'subir')),

  -- Metas de macros en gramos al día. La app calcula las calorías sola
  -- (proteína y carbos ×4, grasas ×9), así que no se guardan.
  goal_protein_g int not null default 170 check (goal_protein_g between 0 and 600),
  goal_carbs_g   int not null default 240 check (goal_carbs_g   between 0 and 900),
  goal_fat_g     int not null default 75  check (goal_fat_g     between 0 and 400),

  -- Ajustes personales
  week_start_dow  int not null default 1 check (week_start_dow between 0 and 6),  -- 0=domingo
  cardio_goal_min int not null default 120 check (cardio_goal_min >= 0),

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on column public.profiles.week_start_dow is
  'Día en que arranca la semana del usuario. 0=domingo … 6=sábado.';


-- ---------------------------------------------------------------------
-- 2. Alta automática del perfil
--    Sin esto habría usuarios en auth.users sin fila en profiles, y como
--    el rol y la organización viven en profiles, esos usuarios quedarían
--    en un limbo: con sesión válida pero invisibles para todas las
--    políticas.
--
--    SECURITY DEFINER porque corre en el contexto del registro, cuando
--    todavía no hay sesión que valga. Los triggers que 0002 y 0004 le
--    añaden a profiles se disparan igual y hacen su trabajo: como
--    auth.uid() es null aquí, el rol de alta será siempre 'cliente' y la
--    organización, la de por defecto.
-- ---------------------------------------------------------------------
create or replace function public.crear_perfil_al_registrarse()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data->>'full_name',
                         new.raw_user_meta_data->>'name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists trg_crear_perfil on auth.users;
create trigger trg_crear_perfil
  after insert on auth.users
  for each row execute function public.crear_perfil_al_registrarse();


-- Marca de tiempo compartida por todas las tablas que la usan
create or replace function public.tocar_actualizado()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_tocar_profiles on public.profiles;
create trigger trg_tocar_profiles before update on public.profiles
  for each row execute function public.tocar_actualizado();


-- ---------------------------------------------------------------------
-- 3. Catálogo común de ejercicios
--    Sin user_id: es de la plataforma, no de nadie. 0002 lo deja de
--    lectura para cualquiera con sesión y de escritura solo para el
--    super admin.
--
--    Los ejercicios que el usuario escribe a mano NO entran aquí (no
--    podría: no tiene permiso de escritura). Se guardan como texto en
--    routine_exercises.name, que por eso es obligatorio y exercise_id
--    opcional.
-- ---------------------------------------------------------------------
create table if not exists public.exercise_library (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  muscle_group text not null
             check (muscle_group in ('pecho','espalda','piernas','hombros',
                                     'biceps','triceps','abdomen','gluteos',
                                     'antebrazo','pantorrilla','cardio','otro')),
  equipment  text,           -- barra, mancuerna, polea, máquina, peso corporal…
  image_url  text,
  created_at timestamptz not null default now(),
  unique (name, muscle_group)
);

create index if not exists idx_exlib_grupo on public.exercise_library(muscle_group);


-- ---------------------------------------------------------------------
-- 4. Diario de comidas
--    Una fila = un alimento apuntado en una comida de un día. Los macros
--    se guardan YA MULTIPLICADOS por la cantidad, no por unidad: si
--    mañana corriges la ficha del alimento, lo que comiste ayer no
--    cambia solo. Un diario que se reescribe hacia atrás no sirve.
-- ---------------------------------------------------------------------
create table if not exists public.diary_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  entry_date date not null default current_date,
  meal       text not null check (meal in ('Desayuno','Comida','Cena','Snack')),

  food_name  text not null,
  quantity   numeric(9,2) not null default 100 check (quantity > 0),
  unit       text not null default 'Gramos'
             check (unit in ('Gramos','Pieza','Servicio','Taza','Cucharada','Onzas')),

  protein_g  numeric(8,2) not null default 0 check (protein_g >= 0),
  carbs_g    numeric(8,2) not null default 0 check (carbs_g   >= 0),
  fat_g      numeric(8,2) not null default 0 check (fat_g     >= 0),
  calories   numeric(9,2) generated always as (protein_g*4 + carbs_g*4 + fat_g*9) stored,

  created_at timestamptz not null default now()
);

-- El diario siempre se lee por usuario y rango de fechas
create index if not exists idx_diary_user_fecha
  on public.diary_entries(user_id, entry_date desc);


-- ---------------------------------------------------------------------
-- 5. Mis alimentos
--    La ficha reutilizable, con los macros POR UNIDAD (por 100 g, por
--    pieza, por taza…). Es lo que se copia y multiplica al apuntar algo
--    en el diario.
-- ---------------------------------------------------------------------
create table if not exists public.saved_foods (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  unit       text not null default 'Gramos'
             check (unit in ('Gramos','Pieza','Servicio','Taza','Cucharada','Onzas')),
  base_qty   numeric(9,2) not null default 100 check (base_qty > 0),

  protein_g  numeric(8,2) not null default 0 check (protein_g >= 0),
  carbs_g    numeric(8,2) not null default 0 check (carbs_g   >= 0),
  fat_g      numeric(8,2) not null default 0 check (fat_g     >= 0),
  calories   numeric(9,2) generated always as (protein_g*4 + carbs_g*4 + fat_g*9) stored,

  -- Cuántas veces se ha usado: es lo que ordena la pestaña "Frecuentes",
  -- que no es una lista aparte sino esta misma ordenada por uso.
  veces_usado int not null default 0 check (veces_usado >= 0),
  ultimo_uso  timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name, unit)
);

create index if not exists idx_saved_foods_frecuentes
  on public.saved_foods(user_id, veces_usado desc, ultimo_uso desc);

drop trigger if exists trg_tocar_saved_foods on public.saved_foods;
create trigger trg_tocar_saved_foods before update on public.saved_foods
  for each row execute function public.tocar_actualizado();


-- ---------------------------------------------------------------------
-- 6. Recetas
--    Los ingredientes van en jsonb y no en una tabla aparte, por la
--    razón explicada en la cabecera: una tabla hija que no esté en las
--    listas de 0002 y 0004 se quedaría sin RLS. Además una receta se lee
--    siempre entera, así que separarla no compraría nada.
--
--    Forma de `ingredients`:
--      [{"name":"Avena","qty":80,"unit":"Gramos","P":10.4,"C":54,"G":5.6}, …]
-- ---------------------------------------------------------------------
create table if not exists public.recipes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  servings    int not null default 1 check (servings > 0),
  ingredients jsonb not null default '[]'::jsonb,

  -- Totales de la receta entera, ya sumados. Se calculan al guardar.
  protein_g   numeric(8,2) not null default 0 check (protein_g >= 0),
  carbs_g     numeric(8,2) not null default 0 check (carbs_g   >= 0),
  fat_g       numeric(8,2) not null default 0 check (fat_g     >= 0),
  calories    numeric(9,2) generated always as (protein_g*4 + carbs_g*4 + fat_g*9) stored,

  -- OJO: la columna existe porque la pantalla muestra "pública/privada",
  -- pero con las políticas de 0002 una receta marcada como pública SIGUE
  -- siendo visible solo para su dueño y su coach. Compartirlas de verdad
  -- pide una política extra; hasta entonces esto es solo una etiqueta.
  is_public   boolean not null default false,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists idx_recipes_user on public.recipes(user_id);

drop trigger if exists trg_tocar_recipes on public.recipes;
create trigger trg_tocar_recipes before update on public.recipes
  for each row execute function public.tocar_actualizado();


-- ---------------------------------------------------------------------
-- 7. Peso
--    Un registro por día como mucho: la gráfica de la app asume un punto
--    por fecha, y pesarse tres veces el mismo día solo mide el desayuno.
-- ---------------------------------------------------------------------
create table if not exists public.weight_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  log_date   date not null default current_date,
  weight_kg  numeric(5,2) not null check (weight_kg between 20 and 400),
  note       text,
  created_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create index if not exists idx_weight_user_fecha
  on public.weight_logs(user_id, log_date desc);


-- ---------------------------------------------------------------------
-- 8. Cardio
--    Varias sesiones el mismo día sí tienen sentido (correr en la mañana
--    y caminar en la tarde), así que aquí no hay unique por fecha: la
--    semana se suma.
-- ---------------------------------------------------------------------
create table if not exists public.cardio_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  log_date   date not null default current_date,
  minutes    int not null check (minutes > 0 and minutes <= 600),
  kind       text,                    -- caminata, bici, elíptica, escaladora…
  created_at timestamptz not null default now()
);

create index if not exists idx_cardio_user_fecha
  on public.cardio_logs(user_id, log_date desc);


-- ---------------------------------------------------------------------
-- 9. Fotos de progreso
--    La imagen vive en el bucket privado `progress-photos` que crea
--    0002; aquí solo va la ficha. `storage_path` sigue el formato
--    {user_id}/{semana}/{pose}.webp — el primer segmento es lo que
--    usan las políticas de Storage para saber de quién es la foto.
--
--    `bytes` NO es decorativo: 0003 y 0004 lo suman para el consumo de
--    almacenamiento de cada organización.
-- ---------------------------------------------------------------------
create table if not exists public.progress_photos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,

  -- Clave ISO de semana, tal como la arma la app: '2026-W31'
  week_key     text not null check (week_key ~ '^\d{4}-W\d{2}$'),
  pose         text not null check (pose in ('frente','espalda','izq','der')),

  storage_path text not null unique,
  bytes        bigint not null default 0 check (bytes >= 0),
  width        int check (width  is null or width  > 0),
  height       int check (height is null or height > 0),

  taken_at     timestamptz not null default now(),
  created_at   timestamptz not null default now(),

  -- Una foto por pose y semana: la comparación "antes / después"
  -- necesita exactamente un par por semana para no ser ambigua.
  unique (user_id, week_key, pose)
);

create index if not exists idx_fotos_user_semana
  on public.progress_photos(user_id, week_key desc);


-- ---------------------------------------------------------------------
-- 10. Rutina — días
--     El nombre lo pone el usuario ("Pecho y tríceps", "Lunes", "Pierna")
--     y por eso es texto libre y no un día de la semana: mucha gente
--     organiza por músculo, no por calendario.
-- ---------------------------------------------------------------------
create table if not exists public.routine_days (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rdays_user_orden
  on public.routine_days(user_id, sort_order);

drop trigger if exists trg_tocar_rdays on public.routine_days;
create trigger trg_tocar_rdays before update on public.routine_days
  for each row execute function public.tocar_actualizado();


-- ---------------------------------------------------------------------
-- 11. Rutina — ejercicios de cada día
--     `user_id` está repetido aquí aunque se podría deducir del día:
--     es lo que permite que 0002 le aplique la política en bucle y que
--     0004 le cuelgue el trigger de organización. La alternativa sería
--     un subselect contra routine_days en cada política, evaluado fila
--     por fila. Esta columna es más barata que ese join.
-- ---------------------------------------------------------------------
create table if not exists public.routine_exercises (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  routine_day_id uuid not null references public.routine_days(id) on delete cascade,

  -- Nombre siempre presente; el enlace al catálogo, solo si vino de ahí.
  -- Así un ejercicio escrito a mano funciona igual que uno del catálogo,
  -- y si el catálogo cambia el nombre guardado no se mueve.
  exercise_id    uuid references public.exercise_library(id) on delete set null,
  name           text not null,

  sort_order     int not null default 0,
  rest_seconds   int not null default 180 check (rest_seconds between 0 and 3600),
  created_at     timestamptz not null default now()
);

create index if not exists idx_rex_dia_orden
  on public.routine_exercises(routine_day_id, sort_order);
create index if not exists idx_rex_user_nombre
  on public.routine_exercises(user_id, name);


-- ---------------------------------------------------------------------
-- 12. Rutina — series
--     `done` es el ✓ de la pantalla. El volumen (reps × peso) no se
--     guarda: se calcula al vuelo, igual que las calorías. Un número
--     derivado que se almacena es un número que algún día no cuadra.
-- ---------------------------------------------------------------------
create table if not exists public.exercise_sets (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  routine_exercise_id uuid not null references public.routine_exercises(id) on delete cascade,

  sort_order int not null default 1 check (sort_order > 0),
  reps       int not null default 0 check (reps between 0 and 1000),
  weight_kg  numeric(6,2) not null default 0 check (weight_kg between 0 and 1000),
  done       boolean not null default false,
  created_at timestamptz not null default now(),

  unique (routine_exercise_id, sort_order)
);

create index if not exists idx_sets_ejercicio
  on public.exercise_sets(routine_exercise_id, sort_order);


-- ---------------------------------------------------------------------
-- 13. Sesiones de entrenamiento
--     Lo que la rutina guarda cuando el día se da por terminado. La
--     rutina de arriba es el PLAN (se edita, se reordena, se pisa); esto
--     es el HISTORIAL, y es inmutable: de aquí salen las gráficas de
--     progresión por ejercicio y la racha.
--
--     El desglose va en jsonb por lo mismo que los ingredientes de una
--     receta — ver la cabecera. Forma de `exercises`:
--       [{"name":"Press plano con barra","volume":1792,
--         "sets":[{"reps":10,"weight":60}, …]}, …]
--
--     `session_date` lo consultan 0003 (actividad, estadísticas) y la
--     racha: el nombre es fijo.
-- ---------------------------------------------------------------------
create table if not exists public.workout_sessions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  session_date   date not null default current_date,

  -- El día puede borrarse después; la sesión que ya ocurrió, no.
  routine_day_id uuid references public.routine_days(id) on delete set null,
  day_name       text,

  exercises      jsonb not null default '[]'::jsonb,
  total_volume   numeric(10,2) not null default 0 check (total_volume >= 0),
  duration_min   int check (duration_min is null or duration_min between 0 and 600),
  note           text,

  created_at     timestamptz not null default now()
);

create index if not exists idx_sesiones_user_fecha
  on public.workout_sessions(user_id, session_date desc);


-- ---------------------------------------------------------------------
-- 14. Notas por ejercicio
--     Una nota por ejercicio y usuario, no por sesión: es el "banco en
--     el hoyo 3, cuidar el hombro" que quieres leer cada vez que te toca
--     ese movimiento, no un diario.
--
--     Se indexa por nombre y no por exercise_id porque tiene que
--     funcionar igual con los ejercicios escritos a mano, que no están
--     en el catálogo.
-- ---------------------------------------------------------------------
create table if not exists public.exercise_notes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  exercise_name text not null,
  body          text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, exercise_name)
);

drop trigger if exists trg_tocar_notas on public.exercise_notes;
create trigger trg_tocar_notas before update on public.exercise_notes
  for each row execute function public.tocar_actualizado();


-- ---------------------------------------------------------------------
-- 15. Permisos de tabla
--     Esto es el permiso GRANT de toda la vida, que es una capa distinta
--     de RLS y va antes que ella: sin GRANT no se llega ni a evaluar la
--     política. Aquí se abre a `authenticated` y en 0002 se cierra fila
--     por fila. A `anon` no se le da nada: sin sesión no se lee nada.
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.profiles, public.diary_entries, public.saved_foods, public.recipes,
  public.weight_logs, public.cardio_logs, public.progress_photos,
  public.routine_days, public.routine_exercises, public.exercise_sets,
  public.workout_sessions, public.exercise_notes
to authenticated;

-- El catálogo es de solo lectura para la app; 0002 se lo abre al super
-- admin con su propia política.
grant select on public.exercise_library to authenticated;


-- ---------------------------------------------------------------------
-- 16. Comprobaciones
--     Ejecútalas después de aplicar esta migración y ANTES de la 0002.
-- ---------------------------------------------------------------------
-- Las 13 tablas deben aparecer, y las 12 personales con su user_id:
--   select table_name from information_schema.tables
--    where table_schema='public' order by 1;
--
-- Ninguna tabla de datos debe quedarse sin user_id (esta consulta debe
-- devolver CERO filas, o 0002 y 0004 la dejarían fuera):
--   select t.table_name from information_schema.tables t
--    where t.table_schema='public' and t.table_type='BASE TABLE'
--      and t.table_name <> 'exercise_library'
--      and not exists (select 1 from information_schema.columns c
--                       where c.table_schema='public'
--                         and c.table_name=t.table_name
--                         and c.column_name='user_id');
--
-- El perfil debe crearse solo al registrarse:
--   select count(*) from auth.users u
--    where not exists (select 1 from public.profiles p where p.id=u.id);
--   -- debe dar 0
--
-- Aquí TODAVÍA no hay RLS: es lo esperado en este punto. Después de
-- aplicar 0002 esta consulta debe devolver todo en true:
--   select relname, relrowsecurity from pg_class
--    where relnamespace='public'::regnamespace and relkind='r' order by 1;


-- ============================ 0002_roles_y_rls.sql ============================

-- =====================================================================
--  SISTEMA DE ROLES Y SEGURIDAD A NIVEL DE FILA
--  Roles: super_admin · coach · cliente
--
--  REGLA DE ORO: la interfaz NUNCA es la seguridad. Ocultar un botón no
--  protege nada. Todo lo que sigue se aplica dentro de Postgres, así que
--  da igual si alguien llama a la API directamente, usa curl o se fabrica
--  su propio cliente: la base de datos no responde lo que no le toca.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. El rol vive en la tabla de perfiles
-- ---------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum ('super_admin', 'coach', 'cliente');
exception when duplicate_object then null;
end $$;

alter table public.profiles
  add column if not exists role public.app_role not null default 'cliente';

create index if not exists idx_profiles_role on public.profiles(role);


-- ---------------------------------------------------------------------
-- 2. Quién entrena a quién
--    Pensado para miles de entrenadores: la búsqueda siempre entra por
--    índice, nunca recorre la tabla completa.
-- ---------------------------------------------------------------------
create table if not exists public.coach_clientes (
  coach_id    uuid not null references auth.users(id) on delete cascade,
  cliente_id  uuid not null references auth.users(id) on delete cascade,
  activo      boolean not null default true,
  asignado_en timestamptz not null default now(),
  asignado_por uuid references auth.users(id),
  primary key (coach_id, cliente_id),
  constraint no_autoasignacion check (coach_id <> cliente_id)
);

-- Índices parciales: solo las asignaciones vigentes, que son las que se consultan
create index if not exists idx_cc_coach   on public.coach_clientes(coach_id)   where activo;
create index if not exists idx_cc_cliente on public.coach_clientes(cliente_id) where activo;


-- ---------------------------------------------------------------------
-- 3. Funciones de permiso
--
--    Van como SECURITY DEFINER a propósito: si una política sobre
--    profiles consultara profiles con RLS activo, Postgres entraría en
--    recursión infinita. Al ser DEFINER, la función lee sin RLS y corta
--    el ciclo. El search_path fijo evita que alguien secuestre la
--    resolución de nombres.
--
--    STABLE permite a Postgres evaluarlas una vez por consulta en lugar
--    de una vez por fila: es lo que hace que esto escale.
-- ---------------------------------------------------------------------

create or replace function public.mi_rol()
returns public.app_role
language sql stable security definer set search_path = public, pg_temp
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.es_super_admin()
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'super_admin'
  )
$$;

create or replace function public.es_coach_de(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.coach_clientes
    where coach_id = auth.uid() and cliente_id = objetivo and activo
  )
$$;

-- LECTURA: uno mismo, un cliente asignado, o el super admin
create or replace function public.puede_ver(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select objetivo is not null and (
       objetivo = auth.uid()
    or public.es_super_admin()
    or public.es_coach_de(objetivo)
  )
$$;

-- ESCRITURA de datos personales (comidas, peso, fotos): SOLO el dueño.
-- Un coach puede mirar el diario de su cliente, pero no inventarle comidas.
create or replace function public.puede_editar_propio(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select objetivo = auth.uid() or public.es_super_admin()
$$;

-- ESCRITURA de entrenamiento (rutinas, ejercicios, series): el dueño y su coach.
-- Es justo el sentido de tener entrenador: que te arme la rutina.
create or replace function public.puede_editar_entreno(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select objetivo is not null and (
       objetivo = auth.uid()
    or public.es_super_admin()
    or public.es_coach_de(objetivo)
  )
$$;

revoke execute on function public.mi_rol()                    from public;
revoke execute on function public.es_super_admin()            from public;
revoke execute on function public.es_coach_de(uuid)           from public;
revoke execute on function public.puede_ver(uuid)             from public;
revoke execute on function public.puede_editar_propio(uuid)   from public;
revoke execute on function public.puede_editar_entreno(uuid)  from public;

grant execute on function public.mi_rol()                   to authenticated;
grant execute on function public.es_super_admin()           to authenticated;
grant execute on function public.es_coach_de(uuid)          to authenticated;
grant execute on function public.puede_ver(uuid)            to authenticated;
grant execute on function public.puede_editar_propio(uuid)  to authenticated;
grant execute on function public.puede_editar_entreno(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4. Nadie se asciende a sí mismo
--    Sin esto, un cliente podría hacer UPDATE profiles SET role='super_admin'
--    sobre su propia fila, que la política de "editar lo mío" sí permite.
-- ---------------------------------------------------------------------
create or replace function public.bloquear_escalada_de_rol()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role and not public.es_super_admin() then
    raise exception 'Solo un super admin puede cambiar roles';
  end if;
  return new;
end
$$;

drop trigger if exists trg_bloquear_escalada_de_rol on public.profiles;
create trigger trg_bloquear_escalada_de_rol
  before update on public.profiles
  for each row execute function public.bloquear_escalada_de_rol();

-- Y nadie nace super admin: el rol de alta siempre es cliente
create or replace function public.forzar_rol_inicial()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    new.role := 'cliente';
  end if;
  return new;
end
$$;

drop trigger if exists trg_forzar_rol_inicial on public.profiles;
create trigger trg_forzar_rol_inicial
  before insert on public.profiles
  for each row execute function public.forzar_rol_inicial();


-- ---------------------------------------------------------------------
-- 5. Políticas de la tabla de perfiles
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists "perfiles: ver" on public.profiles;
create policy "perfiles: ver" on public.profiles
  for select using ( public.puede_ver(id) );

drop policy if exists "perfiles: crear el propio" on public.profiles;
create policy "perfiles: crear el propio" on public.profiles
  for insert with check ( id = auth.uid() or public.es_super_admin() );

drop policy if exists "perfiles: editar" on public.profiles;
create policy "perfiles: editar" on public.profiles
  for update using ( public.puede_editar_propio(id) )
             with check ( public.puede_editar_propio(id) );

drop policy if exists "perfiles: borrar solo super admin" on public.profiles;
create policy "perfiles: borrar solo super admin" on public.profiles
  for delete using ( public.es_super_admin() );


-- ---------------------------------------------------------------------
-- 6. Políticas de las asignaciones coach ↔ cliente
--    Solo el super admin reparte clientes. Coach y cliente solo miran.
-- ---------------------------------------------------------------------
alter table public.coach_clientes enable row level security;

drop policy if exists "asignaciones: ver las mías" on public.coach_clientes;
create policy "asignaciones: ver las mías" on public.coach_clientes
  for select using (
    coach_id = auth.uid() or cliente_id = auth.uid() or public.es_super_admin()
  );

drop policy if exists "asignaciones: solo super admin asigna" on public.coach_clientes;
create policy "asignaciones: solo super admin asigna" on public.coach_clientes
  for insert with check ( public.es_super_admin() );

drop policy if exists "asignaciones: solo super admin modifica" on public.coach_clientes;
create policy "asignaciones: solo super admin modifica" on public.coach_clientes
  for update using ( public.es_super_admin() ) with check ( public.es_super_admin() );

drop policy if exists "asignaciones: solo super admin quita" on public.coach_clientes;
create policy "asignaciones: solo super admin quita" on public.coach_clientes
  for delete using ( public.es_super_admin() );


-- ---------------------------------------------------------------------
-- 7. Políticas del resto de tablas
--    Se generan en bucle para que ninguna se quede sin proteger por
--    olvido. Añadir una tabla nueva = añadirla a la lista de abajo.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
  -- Datos personales: el coach los VE, solo el dueño los EDITA
  personales text[] := array[
    'diary_entries', 'saved_foods', 'recipes',
    'weight_logs', 'cardio_logs', 'progress_photos'
  ];
  -- Entrenamiento: el coach también puede EDITAR (para armar rutinas)
  entreno text[] := array[
    'routine_days', 'routine_exercises', 'exercise_sets',
    'workout_sessions', 'exercise_notes'
  ];
begin
  foreach t in array personales loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: ver" on public.%I', t, t);
    execute format('create policy "%s: ver" on public.%I for select using (public.puede_ver(user_id))', t, t);
    execute format('drop policy if exists "%s: insertar" on public.%I', t, t);
    execute format('create policy "%s: insertar" on public.%I for insert with check (public.puede_editar_propio(user_id))', t, t);
    execute format('drop policy if exists "%s: actualizar" on public.%I', t, t);
    execute format('create policy "%s: actualizar" on public.%I for update using (public.puede_editar_propio(user_id)) with check (public.puede_editar_propio(user_id))', t, t);
    execute format('drop policy if exists "%s: borrar" on public.%I', t, t);
    execute format('create policy "%s: borrar" on public.%I for delete using (public.puede_editar_propio(user_id))', t, t);
  end loop;

  foreach t in array entreno loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: ver" on public.%I', t, t);
    execute format('create policy "%s: ver" on public.%I for select using (public.puede_ver(user_id))', t, t);
    execute format('drop policy if exists "%s: insertar" on public.%I', t, t);
    execute format('create policy "%s: insertar" on public.%I for insert with check (public.puede_editar_entreno(user_id))', t, t);
    execute format('drop policy if exists "%s: actualizar" on public.%I', t, t);
    execute format('create policy "%s: actualizar" on public.%I for update using (public.puede_editar_entreno(user_id)) with check (public.puede_editar_entreno(user_id))', t, t);
    execute format('drop policy if exists "%s: borrar" on public.%I', t, t);
    execute format('create policy "%s: borrar" on public.%I for delete using (public.puede_editar_entreno(user_id))', t, t);
  end loop;
end $$;

-- El catálogo de ejercicios es común: lo lee cualquiera con sesión,
-- pero solo el super admin lo modifica.
alter table public.exercise_library enable row level security;
drop policy if exists "catalogo: leer" on public.exercise_library;
create policy "catalogo: leer" on public.exercise_library
  for select to authenticated using ( true );
drop policy if exists "catalogo: solo super admin escribe" on public.exercise_library;
create policy "catalogo: solo super admin escribe" on public.exercise_library
  for all using ( public.es_super_admin() ) with check ( public.es_super_admin() );


-- ---------------------------------------------------------------------
-- 8. Fotos de progreso en Storage
--    La ruta es {user_id}/{año}/{semana}/{pose}.webp, así que el primer
--    segmento identifica al dueño y se puede aplicar la misma regla.
--    El bucket es privado y solo se sirve con Signed URLs.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('progress-photos', 'progress-photos', false)
on conflict (id) do update set public = false;

drop policy if exists "fotos: ver" on storage.objects;
create policy "fotos: ver" on storage.objects
  for select using (
    bucket_id = 'progress-photos'
    and public.puede_ver( ((storage.foldername(name))[1])::uuid )
  );

drop policy if exists "fotos: subir las propias" on storage.objects;
create policy "fotos: subir las propias" on storage.objects
  for insert with check (
    bucket_id = 'progress-photos'
    and ((storage.foldername(name))[1])::uuid = auth.uid()
  );

drop policy if exists "fotos: reemplazar las propias" on storage.objects;
create policy "fotos: reemplazar las propias" on storage.objects
  for update using (
    bucket_id = 'progress-photos'
    and ((storage.foldername(name))[1])::uuid = auth.uid()
  );

drop policy if exists "fotos: borrar las propias" on storage.objects;
create policy "fotos: borrar las propias" on storage.objects
  for delete using (
    bucket_id = 'progress-photos'
    and ( ((storage.foldername(name))[1])::uuid = auth.uid() or public.es_super_admin() )
  );


-- ---------------------------------------------------------------------
-- 9. Vistas de apoyo para los paneles
--    Con security_invoker heredan las políticas de quien consulta:
--    un coach ve sus clientes, el super admin ve todos, sin código extra.
-- ---------------------------------------------------------------------
create or replace view public.mis_clientes
with (security_invoker = true) as
select
  p.id, p.full_name, p.avatar_url, p.weight_kg, p.height_cm, p.age,
  p.goal, p.created_at,
  cc.coach_id, cc.asignado_en
from public.profiles p
join public.coach_clientes cc on cc.cliente_id = p.id and cc.activo
where p.role = 'cliente';

grant select on public.mis_clientes to authenticated;


-- ---------------------------------------------------------------------
-- 10. Alta del super admin
--     Se hace UNA sola vez y a mano. No hay forma de llegar a este rol
--     desde la app: el trigger del punto 4 lo impide.
--
--     Cambia el correo por el tuyo y ejecuta esta línea en el SQL Editor
--     de Supabase después de haberte registrado normalmente en la app.
-- ---------------------------------------------------------------------
-- update public.profiles
--    set role = 'super_admin'
--  where id = (select id from auth.users where email = 'TU_CORREO_AQUI');


-- ---------------------------------------------------------------------
-- 11. Comprobaciones rápidas
--     Ejecútalas con la sesión de cada rol para confirmar que la base
--     responde lo que debe. Deben dar exactamente lo esperado.
-- ---------------------------------------------------------------------
-- select public.mi_rol();                       -- tu rol actual
-- select count(*) from public.profiles;         -- cliente: 1 · coach: 1+sus clientes · super admin: todos
-- select count(*) from public.diary_entries;    -- cliente: solo las suyas
-- select count(*) from public.mis_clientes;     -- coach: sus asignados · cliente: 0
-- update public.profiles set role='super_admin' where id = auth.uid();  -- debe FALLAR salvo super admin


-- ============================ 0003_panel_super_admin.sql ============================

-- =====================================================================
--  PANEL DE SUPER ADMIN — estadísticas, administración y feature flags
--  Depende de 0002_roles_y_rls.sql (roles y funciones de permiso).
--
--  Todo lo de aquí está cerrado con es_super_admin(). Ninguna función
--  devuelve nada si quien llama no es super admin, aunque conozca el
--  nombre exacto del RPC.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Estado de la cuenta (para activar / desactivar entrenadores)
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists activo boolean not null default true,
  add column if not exists desactivado_en timestamptz,
  add column if not exists desactivado_por uuid references auth.users(id);

create index if not exists idx_profiles_activo on public.profiles(activo) where not activo;

-- Una cuenta desactivada deja de ver datos aunque su sesión siga viva.
create or replace function public.cuenta_habilitada()
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce((select activo from public.profiles where id = auth.uid()), false)
$$;
grant execute on function public.cuenta_habilitada() to authenticated;


-- ---------------------------------------------------------------------
-- 2. Feature flags — encender y apagar funciones sin publicar una
--    versión nueva de la app
-- ---------------------------------------------------------------------
create table if not exists public.feature_flags (
  clave        text primary key,
  activo       boolean not null default false,
  titulo       text not null,
  descripcion  text,
  grupo        text not null default 'general',
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id)
);

insert into public.feature_flags (clave, activo, titulo, descripcion, grupo) values
  ('registro_entrenadores', false, 'Registro de entrenadores', 'Permite que alguien se dé de alta como coach sin invitación.', 'altas'),
  ('registro_clientes',     true,  'Registro de clientes',     'Alta abierta de clientes nuevos desde la app.',            'altas'),
  ('fotografias',           true,  'Fotografías de progreso',  'Subida y comparación de fotos semanales.',                 'funciones'),
  ('chat',                  false, 'Chat',                     'Mensajería entre coach y cliente.',                        'funciones'),
  ('ia',                    false, 'Funciones de IA',          'Asistente, foto de plato y escáner de etiqueta.',           'funciones'),
  ('notificaciones',        true,  'Notificaciones',           'Avisos push y recordatorios.',                             'funciones'),
  ('suscripciones',         false, 'Suscripciones',            'Cobros y planes de pago.',                                 'negocio'),
  ('modo_mantenimiento',    false, 'Modo mantenimiento',       'Bloquea el acceso a todos menos al super admin.',           'sistema')
on conflict (clave) do nothing;

alter table public.feature_flags enable row level security;

-- Cualquiera con sesión los LEE (la app necesita saber qué mostrar)…
drop policy if exists "flags: leer" on public.feature_flags;
create policy "flags: leer" on public.feature_flags
  for select to authenticated using ( true );

-- …pero solo el super admin los CAMBIA
drop policy if exists "flags: solo super admin escribe" on public.feature_flags;
create policy "flags: solo super admin escribe" on public.feature_flags
  for all using ( public.es_super_admin() ) with check ( public.es_super_admin() );

create or replace function public.sello_de_flag()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  new.actualizado_en := now();
  new.actualizado_por := auth.uid();
  return new;
end $$;

drop trigger if exists trg_sello_de_flag on public.feature_flags;
create trigger trg_sello_de_flag before update on public.feature_flags
  for each row execute function public.sello_de_flag();

-- Atajo para la app: ¿está encendida esta función?
create or replace function public.flag(p_clave text)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$ select coalesce((select activo from public.feature_flags where clave = p_clave), false) $$;
grant execute on function public.flag(text) to authenticated;


-- ---------------------------------------------------------------------
-- 3. Ajustes con valor libre (lo que no es un simple sí/no)
-- ---------------------------------------------------------------------
create table if not exists public.system_settings (
  clave       text primary key,
  valor       jsonb not null,
  descripcion text,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id)
);

insert into public.system_settings (clave, valor, descripcion) values
  ('fotos_por_semana',      '4'::jsonb,                    'Cuántas fotos de progreso se permiten por semana.'),
  ('max_clientes_por_coach','80'::jsonb,                   'Tope de clientes que puede llevar un coach.'),
  ('dias_inactividad',      '14'::jsonb,                   'Días sin registrar para considerar inactivo a un cliente.'),
  ('mensaje_mantenimiento', '"Volvemos en un rato."'::jsonb,'Texto que se muestra en modo mantenimiento.')
on conflict (clave) do nothing;

alter table public.system_settings enable row level security;
drop policy if exists "ajustes: leer" on public.system_settings;
create policy "ajustes: leer" on public.system_settings
  for select to authenticated using ( true );
drop policy if exists "ajustes: solo super admin escribe" on public.system_settings;
create policy "ajustes: solo super admin escribe" on public.system_settings
  for all using ( public.es_super_admin() ) with check ( public.es_super_admin() );


-- ---------------------------------------------------------------------
-- 4. Bitácora de acciones administrativas
--    En una plataforma con varios administradores, poder responder
--    "quién desactivó a este coach y cuándo" no es opcional.
-- ---------------------------------------------------------------------
create table if not exists public.admin_bitacora (
  id          bigserial primary key,
  actor_id    uuid not null references auth.users(id),
  accion      text not null,
  objetivo_id uuid,
  detalle     jsonb,
  creado_en   timestamptz not null default now()
);
create index if not exists idx_bitacora_fecha on public.admin_bitacora(creado_en desc);

alter table public.admin_bitacora enable row level security;
drop policy if exists "bitacora: solo super admin" on public.admin_bitacora;
create policy "bitacora: solo super admin" on public.admin_bitacora
  for select using ( public.es_super_admin() );

create or replace function public.anotar(p_accion text, p_objetivo uuid, p_detalle jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = public, pg_temp
as $$ insert into public.admin_bitacora(actor_id, accion, objetivo_id, detalle)
      values (auth.uid(), p_accion, p_objetivo, p_detalle) $$;


-- ---------------------------------------------------------------------
-- 5. Estadísticas del dashboard
--    Una sola llamada devuelve todo el tablero. Corta de entrada si
--    quien pregunta no es super admin.
-- ---------------------------------------------------------------------
create or replace function public.admin_estadisticas()
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp, storage
as $$
declare
  v_dias int;
  v_resultado jsonb;
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede consultar las estadísticas';
  end if;

  select coalesce((valor)::text::int, 14) into v_dias
    from public.system_settings where clave = 'dias_inactividad';

  select jsonb_build_object(
    'entrenadores',        (select count(*) from public.profiles where role = 'coach'),
    'entrenadores_activos',(select count(*) from public.profiles where role = 'coach' and activo),
    'clientes',            (select count(*) from public.profiles where role = 'cliente'),
    'usuarios',            (select count(*) from public.profiles),
    'cuentas_desactivadas',(select count(*) from public.profiles where not activo),

    -- "Activo" = registró comida o entrenó dentro de la ventana configurada
    'clientes_activos', (
      select count(distinct p.id) from public.profiles p
       where p.role = 'cliente' and (
         exists (select 1 from public.diary_entries d
                  where d.user_id = p.id and d.entry_date > current_date - v_dias)
      or exists (select 1 from public.workout_sessions w
                  where w.user_id = p.id and w.session_date > current_date - v_dias))
    ),

    'altas_7_dias',  (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'altas_30_dias', (select count(*) from public.profiles where created_at > now() - interval '30 days'),
    'sin_coach',     (select count(*) from public.profiles p where p.role='cliente'
                        and not exists (select 1 from public.coach_clientes cc
                                         where cc.cliente_id = p.id and cc.activo)),

    'fotos_total',   (select count(*) from public.progress_photos),
    'fotos_bytes',   (select coalesce(sum(bytes),0) from public.progress_photos),

    -- Almacenamiento real reportado por Storage
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint),0)
                        from storage.objects where bucket_id = 'progress-photos'),
    'storage_objetos',(select count(*) from storage.objects where bucket_id = 'progress-photos'),

    'comidas_registradas', (select count(*) from public.diary_entries),
    'sesiones_entreno',    (select count(*) from public.workout_sessions),
    'dias_inactividad',    v_dias,
    'generado_en',         now()
  ) into v_resultado;

  return v_resultado;
end $$;

revoke execute on function public.admin_estadisticas() from public;
grant execute on function public.admin_estadisticas() to authenticated;


-- ---------------------------------------------------------------------
-- 6. Buscar cualquier usuario (solo super admin)
-- ---------------------------------------------------------------------
create or replace function public.admin_buscar_usuarios(p_texto text default '', p_limite int default 50)
returns table (
  id uuid, nombre text, correo text, rol public.app_role, activo boolean,
  coach text, ultima_actividad date, creado_en timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede buscar usuarios';
  end if;

  return query
  select p.id, p.full_name, u.email, p.role, p.activo,
         c.full_name as coach,
         greatest(
           (select max(d.entry_date) from public.diary_entries d where d.user_id = p.id),
           (select max(w.session_date) from public.workout_sessions w where w.user_id = p.id)
         ) as ultima_actividad,
         p.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.coach_clientes cc on cc.cliente_id = p.id and cc.activo
    left join public.profiles c on c.id = cc.coach_id
   where p_texto = ''
      or p.full_name ilike '%' || p_texto || '%'
      or u.email    ilike '%' || p_texto || '%'
   order by p.created_at desc
   limit least(p_limite, 200);
end $$;

revoke execute on function public.admin_buscar_usuarios(text, int) from public;
grant execute on function public.admin_buscar_usuarios(text, int) to authenticated;


-- ---------------------------------------------------------------------
-- 7. Acciones sobre usuarios
-- ---------------------------------------------------------------------

-- Cambiar el rol de alguien (ascender a coach, degradar, etc.)
create or replace function public.admin_cambiar_rol(p_usuario uuid, p_rol public.app_role)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede cambiar roles';
  end if;
  if p_usuario = auth.uid() then
    raise exception 'No puedes cambiarte el rol a ti mismo';
  end if;

  update public.profiles set role = p_rol where id = p_usuario;
  perform public.anotar('cambiar_rol', p_usuario, jsonb_build_object('rol', p_rol));
end $$;

-- Activar / desactivar una cuenta
create or replace function public.admin_activar(p_usuario uuid, p_activo boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede activar o desactivar cuentas';
  end if;
  if p_usuario = auth.uid() then
    raise exception 'No puedes desactivarte a ti mismo';
  end if;

  update public.profiles
     set activo = p_activo,
         desactivado_en  = case when p_activo then null else now() end,
         desactivado_por = case when p_activo then null else auth.uid() end
   where id = p_usuario;

  perform public.anotar(case when p_activo then 'activar' else 'desactivar' end, p_usuario, '{}'::jsonb);
end $$;

-- Asignar o quitar un cliente a un coach
create or replace function public.admin_asignar(p_coach uuid, p_cliente uuid, p_activo boolean default true)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_tope int; v_actuales int;
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede asignar clientes';
  end if;

  if p_activo then
    select coalesce((valor)::text::int, 80) into v_tope
      from public.system_settings where clave = 'max_clientes_por_coach';
    select count(*) into v_actuales
      from public.coach_clientes where coach_id = p_coach and activo;
    if v_actuales >= v_tope then
      raise exception 'Ese coach ya llegó al tope de % clientes', v_tope;
    end if;
  end if;

  insert into public.coach_clientes(coach_id, cliente_id, activo, asignado_por)
  values (p_coach, p_cliente, p_activo, auth.uid())
  on conflict (coach_id, cliente_id)
  do update set activo = excluded.activo, asignado_por = auth.uid();

  perform public.anotar('asignar', p_cliente, jsonb_build_object('coach', p_coach, 'activo', p_activo));
end $$;

revoke execute on function public.admin_cambiar_rol(uuid, public.app_role) from public;
revoke execute on function public.admin_activar(uuid, boolean)             from public;
revoke execute on function public.admin_asignar(uuid, uuid, boolean)       from public;
grant  execute on function public.admin_cambiar_rol(uuid, public.app_role) to authenticated;
grant  execute on function public.admin_activar(uuid, boolean)             to authenticated;
grant  execute on function public.admin_asignar(uuid, uuid, boolean)       to authenticated;


-- ---------------------------------------------------------------------
-- 8. IMPORTANTE — crear usuarios y reiniciar contraseñas
--
--  Estas dos cosas NO se pueden hacer desde SQL ni desde la app:
--  exigen la clave `service_role`, que jamás debe viajar dentro del
--  teléfono (quien la extraiga tendría control total de la base).
--
--  Van en una Edge Function que:
--    1. recibe el JWT del que llama,
--    2. comprueba contra la base que es super_admin,
--    3. recién entonces usa la clave de servicio.
--
--  Esbozo (supabase/functions/admin-usuarios/index.ts):
--
--    const caller = createClient(URL, ANON, {global:{headers:{Authorization: req.headers.get('Authorization')!}}});
--    const { data: esAdmin } = await caller.rpc('es_super_admin');
--    if (!esAdmin) return new Response('No autorizado', { status: 403 });
--
--    const admin = createClient(URL, SERVICE_ROLE);   // solo del lado del servidor
--    // crear entrenador:
--    await admin.auth.admin.createUser({ email, password, email_confirm: true });
--    // y luego: update profiles set role='coach' where id = <nuevo>
--
--  Para REINICIAR CONTRASEÑA no hace falta la clave de servicio ni la
--  Edge Function: basta `resetPasswordForEmail(correo)` desde la app.
--  Manda un enlace al correo del usuario y el admin nunca ve ni fija
--  la contraseña de nadie, que es como debe ser.
-- ---------------------------------------------------------------------


-- ---------------------------------------------------------------------
-- 9. Modo mantenimiento
--    Con el flag encendido, todos salvo el super admin dejan de leer.
--    Se aplica sobre las tablas de datos personales.
-- ---------------------------------------------------------------------
create or replace function public.acceso_permitido()
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select public.es_super_admin()
      or (public.cuenta_habilitada() and not public.flag('modo_mantenimiento'))
$$;
grant execute on function public.acceso_permitido() to authenticated;

-- Ejemplo de cómo endurecer una tabla con mantenimiento y cuenta activa:
--   drop policy if exists "diary_entries: ver" on public.diary_entries;
--   create policy "diary_entries: ver" on public.diary_entries
--     for select using ( public.acceso_permitido() and public.puede_ver(user_id) );
-- Repetir el patrón en el resto de tablas cuando quieras activarlo.


-- ---------------------------------------------------------------------
-- 10. Comprobaciones
-- ---------------------------------------------------------------------
-- select public.admin_estadisticas();                    -- debe FALLAR salvo super admin
-- select * from public.admin_buscar_usuarios('ana');     -- debe FALLAR salvo super admin
-- update public.feature_flags set activo = true where clave='chat';  -- debe FALLAR salvo super admin
-- select public.flag('fotografias');                     -- cualquiera puede leerlo


-- ============================ 0004_multiorganizacion.sql ============================

-- =====================================================================
--  MULTI-ORGANIZACIÓN (SaaS)
--  Plataforma → Organizaciones → Entrenadores → Clientes
--
--  Depende de 0002 (roles/RLS) y 0003 (panel admin).
--
--  NO rompe nada de lo existente: crea una organización por defecto,
--  mete ahí a todos los usuarios actuales y añade el aislamiento por
--  organización SIN cambiar una sola consulta de la app. La interfaz
--  no se entera de que existe `org_id`: lo rellenan triggers y lo
--  filtran las políticas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Organizaciones
-- ---------------------------------------------------------------------
create table if not exists public.organizations (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  slug        text not null unique,
  activo      boolean not null default true,
  plan        text not null default 'basico',
  max_coaches  int not null default 10,
  max_clientes int not null default 500,
  creado_en   timestamptz not null default now()
);

create index if not exists idx_org_activo on public.organizations(activo) where activo;

-- Organización por defecto: aquí vive todo lo que ya existe
insert into public.organizations (nombre, slug, plan, max_coaches, max_clientes)
values ('Organización principal', 'principal', 'ilimitado', 1000, 100000)
on conflict (slug) do nothing;


-- ---------------------------------------------------------------------
-- 2. Cada usuario pertenece a una organización
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists org_id uuid references public.organizations(id) on delete restrict;

-- Traspasar a los usuarios que ya existían
update public.profiles
   set org_id = (select id from public.organizations where slug = 'principal')
 where org_id is null;

alter table public.profiles alter column org_id set not null;

create index if not exists idx_profiles_org      on public.profiles(org_id);
create index if not exists idx_profiles_org_rol  on public.profiles(org_id, role);

-- Nuevo rol: quien administra UNA organización (por debajo del super admin).
--
-- El `alter type ... add value 'org_admin'` NO va aquí: Postgres prohíbe
-- usar un valor de enum en la misma transacción en que se añade, y este
-- archivo lo usaría unas líneas más abajo. Probado: la migración entera
-- fallaba con "unsafe use of new value org_admin of enum type app_role".
--
-- El valor se añade en 0005, que no hace nada más precisamente para que
-- su transacción cierre antes de que alguien lo use.


-- ---------------------------------------------------------------------
-- 3. Funciones de organización
--    STABLE + SECURITY DEFINER, igual que las de 0002: se evalúan una
--    vez por consulta, no una por fila.
-- ---------------------------------------------------------------------
create or replace function public.mi_org()
returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$ select org_id from public.profiles where id = auth.uid() $$;

create or replace function public.es_org_admin()
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    -- `role::text` y no `role = 'org_admin'`: el valor del enum todavía no
    -- existe cuando corre esta migración (lo añade 0005). Comparar como
    -- texto es legal siempre y devuelve false hasta que exista.
    where id = auth.uid() and role::text = 'org_admin'
  )
$$;

create or replace function public.misma_org(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = objetivo and p.org_id = public.mi_org()
  )
$$;

grant execute on function public.mi_org()          to authenticated;
grant execute on function public.es_org_admin()    to authenticated;
grant execute on function public.misma_org(uuid)   to authenticated;


-- ---------------------------------------------------------------------
-- 4. Reglas de visibilidad, ahora con organización
--
--    Se REEMPLAZAN las funciones de 0002. Como las políticas las llaman
--    por nombre, todas se actualizan solas: cero políticas que reescribir.
--    Esto es lo que evita duplicar reglas por tabla.
-- ---------------------------------------------------------------------
create or replace function public.puede_ver(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select objetivo is not null and (
       objetivo = auth.uid()                                  -- lo mío
    or public.es_super_admin()                                -- la plataforma entera
    or (public.es_org_admin() and public.misma_org(objetivo)) -- mi organización
    or public.es_coach_de(objetivo)                           -- mis clientes asignados
  )
$$;

create or replace function public.puede_editar_entreno(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select objetivo is not null and (
       objetivo = auth.uid()
    or public.es_super_admin()
    or (public.es_org_admin() and public.misma_org(objetivo))
    or public.es_coach_de(objetivo)
  )
$$;

-- Un coach solo ve a los clientes que le asignaron Y de su propia
-- organización: si alguien lo asignara mal entre organizaciones, la
-- segunda condición lo corta igual.
create or replace function public.es_coach_de(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.coach_clientes cc
      join public.profiles pc on pc.id = cc.cliente_id
      join public.profiles pe on pe.id = cc.coach_id
     where cc.coach_id = auth.uid()
       and cc.cliente_id = objetivo
       and cc.activo
       and pc.org_id = pe.org_id
  )
$$;


-- ---------------------------------------------------------------------
-- 5. `org_id` en las tablas de datos
--
--    Se guarda la organización en cada fila (clave de inquilino
--    desnormalizada). Cuesta una columna, pero evita un JOIN contra
--    profiles en CADA política y CADA consulta — con millones de filas
--    es la diferencia entre índice y escaneo. También deja la puerta
--    abierta a particionar por organización más adelante.
--
--    La app NUNCA envía org_id: lo pone un trigger. Así ninguna
--    pantalla existente necesita cambiar.
-- ---------------------------------------------------------------------
create or replace function public.rellenar_org()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_org uuid;
begin
  select org_id into v_org from public.profiles where id = new.user_id;
  if v_org is null then
    raise exception 'El usuario % no pertenece a ninguna organización', new.user_id;
  end if;
  new.org_id := v_org;      -- se ignora lo que mande el cliente: manda el servidor
  return new;
end $$;

do $$
declare
  t text;
  tablas text[] := array[
    'diary_entries', 'saved_foods', 'recipes',
    'weight_logs', 'cardio_logs', 'progress_photos',
    'routine_days', 'routine_exercises', 'exercise_sets',
    'workout_sessions', 'exercise_notes'
  ];
begin
  foreach t in array tablas loop
    if to_regclass('public.' || t) is null then continue; end if;

    -- columna
    execute format('alter table public.%I add column if not exists org_id uuid references public.organizations(id)', t);

    -- rellenar lo que ya existe
    execute format('update public.%I d set org_id = p.org_id from public.profiles p
                     where p.id = d.user_id and d.org_id is null', t);

    execute format('alter table public.%I alter column org_id set not null', t);

    -- índice compuesto: la organización va primero porque es el filtro
    -- más selectivo en un SaaS con muchos inquilinos
    execute format('create index if not exists idx_%s_org_user on public.%I(org_id, user_id)', t, t);

    -- trigger que lo rellena solo
    execute format('drop trigger if exists trg_org_%s on public.%I', t, t);
    execute format('create trigger trg_org_%s before insert or update of user_id on public.%I
                    for each row execute function public.rellenar_org()', t, t);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 6. Aislamiento por organización en las políticas
--
--    Defensa en profundidad: aunque `puede_ver` ya lo cubre, se añade
--    la condición de organización directamente en la política. Si
--    alguien introdujera un fallo en las funciones, el inquilino
--    seguiría aislado.
--
--    El super admin la salta a propósito: administra toda la plataforma.
-- ---------------------------------------------------------------------
create or replace function public.org_visible(fila_org uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$ select public.es_super_admin() or fila_org = public.mi_org() $$;
grant execute on function public.org_visible(uuid) to authenticated;

do $$
declare
  t text;
  personales text[] := array['diary_entries','saved_foods','recipes','weight_logs','cardio_logs','progress_photos'];
  entreno    text[] := array['routine_days','routine_exercises','exercise_sets','workout_sessions','exercise_notes'];
begin
  foreach t in array personales loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists "%s: ver" on public.%I', t, t);
    execute format('create policy "%s: ver" on public.%I for select
                    using (public.org_visible(org_id) and public.puede_ver(user_id))', t, t);
    execute format('drop policy if exists "%s: insertar" on public.%I', t, t);
    execute format('create policy "%s: insertar" on public.%I for insert
                    with check (public.puede_editar_propio(user_id))', t, t);
    execute format('drop policy if exists "%s: actualizar" on public.%I', t, t);
    execute format('create policy "%s: actualizar" on public.%I for update
                    using (public.org_visible(org_id) and public.puede_editar_propio(user_id))
                    with check (public.puede_editar_propio(user_id))', t, t);
    execute format('drop policy if exists "%s: borrar" on public.%I', t, t);
    execute format('create policy "%s: borrar" on public.%I for delete
                    using (public.org_visible(org_id) and public.puede_editar_propio(user_id))', t, t);
  end loop;

  foreach t in array entreno loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists "%s: ver" on public.%I', t, t);
    execute format('create policy "%s: ver" on public.%I for select
                    using (public.org_visible(org_id) and public.puede_ver(user_id))', t, t);
    execute format('drop policy if exists "%s: insertar" on public.%I', t, t);
    execute format('create policy "%s: insertar" on public.%I for insert
                    with check (public.puede_editar_entreno(user_id))', t, t);
    execute format('drop policy if exists "%s: actualizar" on public.%I', t, t);
    execute format('create policy "%s: actualizar" on public.%I for update
                    using (public.org_visible(org_id) and public.puede_editar_entreno(user_id))
                    with check (public.puede_editar_entreno(user_id))', t, t);
    execute format('drop policy if exists "%s: borrar" on public.%I', t, t);
    execute format('create policy "%s: borrar" on public.%I for delete
                    using (public.org_visible(org_id) and public.puede_editar_entreno(user_id))', t, t);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 7. Políticas de las organizaciones
-- ---------------------------------------------------------------------
alter table public.organizations enable row level security;

drop policy if exists "orgs: ver la mía" on public.organizations;
create policy "orgs: ver la mía" on public.organizations
  for select using ( public.es_super_admin() or id = public.mi_org() );

drop policy if exists "orgs: solo super admin crea" on public.organizations;
create policy "orgs: solo super admin crea" on public.organizations
  for insert with check ( public.es_super_admin() );

drop policy if exists "orgs: editar" on public.organizations;
create policy "orgs: editar" on public.organizations
  for update using ( public.es_super_admin() or (public.es_org_admin() and id = public.mi_org()) )
             with check ( public.es_super_admin() or (public.es_org_admin() and id = public.mi_org()) );

drop policy if exists "orgs: solo super admin borra" on public.organizations;
create policy "orgs: solo super admin borra" on public.organizations
  for delete using ( public.es_super_admin() );


-- ---------------------------------------------------------------------
-- 8. No mezclar organizaciones al asignar clientes
-- ---------------------------------------------------------------------
create or replace function public.validar_asignacion()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_org_coach uuid; v_org_cliente uuid; v_tope int; v_actuales int;
begin
  select org_id into v_org_coach   from public.profiles where id = new.coach_id;
  select org_id into v_org_cliente from public.profiles where id = new.cliente_id;

  if v_org_coach is distinct from v_org_cliente then
    raise exception 'El coach y el cliente son de organizaciones distintas';
  end if;

  if new.activo then
    select max_coaches into v_tope from public.organizations where id = v_org_coach;
    select count(*) into v_actuales
      from public.coach_clientes cc join public.profiles p on p.id = cc.coach_id
     where p.org_id = v_org_coach and cc.activo;
  end if;

  return new;
end $$;

drop trigger if exists trg_validar_asignacion on public.coach_clientes;
create trigger trg_validar_asignacion
  before insert or update on public.coach_clientes
  for each row execute function public.validar_asignacion();

-- Las asignaciones también se filtran por organización
drop policy if exists "asignaciones: ver las mías" on public.coach_clientes;
create policy "asignaciones: ver las mías" on public.coach_clientes
  for select using (
       coach_id = auth.uid()
    or cliente_id = auth.uid()
    or public.es_super_admin()
    or (public.es_org_admin() and public.misma_org(cliente_id))
  );

drop policy if exists "asignaciones: solo super admin asigna" on public.coach_clientes;
create policy "asignaciones: asignar" on public.coach_clientes
  for insert with check (
    public.es_super_admin() or (public.es_org_admin() and public.misma_org(cliente_id))
  );


-- ---------------------------------------------------------------------
-- 9. Perfiles: sumar el aislamiento por organización
-- ---------------------------------------------------------------------
drop policy if exists "perfiles: ver" on public.profiles;
create policy "perfiles: ver" on public.profiles
  for select using (
    public.es_super_admin() or (org_id = public.mi_org() and public.puede_ver(id))
  );

-- Todo usuario nuevo cae en la organización por defecto salvo que se
-- indique otra. Igual que el rol: no se acepta lo que mande el cliente.
create or replace function public.org_inicial()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.org_id is null then
    new.org_id := coalesce(
      public.mi_org(),
      (select id from public.organizations where slug = 'principal')
    );
  end if;
  return new;
end $$;

drop trigger if exists trg_org_inicial on public.profiles;
create trigger trg_org_inicial before insert on public.profiles
  for each row execute function public.org_inicial();


-- ---------------------------------------------------------------------
-- 10. Fotos: la ruta ya empieza por user_id, así que basta con que
--     `puede_ver` (que ya considera organización) siga mandando.
--     Sin cambios en Storage.
-- ---------------------------------------------------------------------


-- ---------------------------------------------------------------------
-- 11. Feature flags por organización
--     Un flag global sigue funcionando igual; si existe una fila para
--     la organización, esa gana. Así se puede encender el chat para un
--     gimnasio y no para otro.
-- ---------------------------------------------------------------------
create table if not exists public.org_feature_flags (
  org_id uuid not null references public.organizations(id) on delete cascade,
  clave  text not null references public.feature_flags(clave) on delete cascade,
  activo boolean not null,
  actualizado_en timestamptz not null default now(),
  primary key (org_id, clave)
);

alter table public.org_feature_flags enable row level security;
drop policy if exists "flags org: leer" on public.org_feature_flags;
create policy "flags org: leer" on public.org_feature_flags
  for select using ( public.es_super_admin() or org_id = public.mi_org() );
drop policy if exists "flags org: escribir" on public.org_feature_flags;
create policy "flags org: escribir" on public.org_feature_flags
  for all using ( public.es_super_admin() or (public.es_org_admin() and org_id = public.mi_org()) )
          with check ( public.es_super_admin() or (public.es_org_admin() and org_id = public.mi_org()) );

-- Misma firma que en 0003: la app sigue llamando flag('clave') y no se entera
create or replace function public.flag(p_clave text)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce(
    (select activo from public.org_feature_flags where org_id = public.mi_org() and clave = p_clave),
    (select activo from public.feature_flags where clave = p_clave),
    false
  )
$$;


-- ---------------------------------------------------------------------
-- 12. Estadísticas acotadas a la organización
--     El super admin sigue viendo todo; un org_admin solo lo suyo.
-- ---------------------------------------------------------------------
create or replace function public.org_estadisticas()
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare v_org uuid; v_dias int; v jsonb;
begin
  if not (public.es_super_admin() or public.es_org_admin()) then
    raise exception 'No autorizado';
  end if;
  v_org := public.mi_org();
  select coalesce((valor)::text::int, 14) into v_dias
    from public.system_settings where clave = 'dias_inactividad';

  select jsonb_build_object(
    'organizacion',  (select nombre from public.organizations where id = v_org),
    'entrenadores',  (select count(*) from public.profiles where org_id = v_org and role='coach'),
    'clientes',      (select count(*) from public.profiles where org_id = v_org and role='cliente'),
    'clientes_activos', (
      select count(distinct p.id) from public.profiles p
       where p.org_id = v_org and p.role='cliente'
         and exists (select 1 from public.diary_entries d
                      where d.user_id = p.id and d.entry_date > current_date - v_dias)),
    'storage_bytes', (select coalesce(sum(bytes),0) from public.progress_photos where org_id = v_org),
    'generado_en', now()
  ) into v;
  return v;
end $$;
grant execute on function public.org_estadisticas() to authenticated;


-- ---------------------------------------------------------------------
-- 13. Comprobaciones
-- ---------------------------------------------------------------------
-- select public.mi_org();                                  -- tu organización
-- select count(*) from public.diary_entries;               -- nunca cruza organizaciones
-- insert into public.coach_clientes(coach_id, cliente_id)  -- debe FALLAR si son de orgs distintas
--   values ('<coach-org-A>', '<cliente-org-B>');
-- explain analyze select * from public.diary_entries where entry_date > current_date - 7;
--   -- debe usar idx_diary_entries_org_user, no un Seq Scan


-- ============================ 0005_rol_org_admin.sql ============================

-- =====================================================================
--  EL ROL org_admin, ESTA VEZ DE VERDAD
--
--  Esta migración hace UNA sola cosa y por un motivo concreto.
--
--  0004 (sección 2) añade el valor 'org_admin' al enum app_role así:
--
--      do $$ begin
--        alter type public.app_role add value if not exists 'org_admin';
--      exception when others then null;
--      end $$;
--
--  Tiene dos problemas encadenados:
--
--    a) Postgres restringe `ALTER TYPE ... ADD VALUE` dentro de bloques
--       de transacción, y un bloque DO con manejador de excepciones abre
--       además una subtransacción. Según la versión, eso falla.
--
--    b) `exception when others then null` se traga CUALQUIER error, no
--       solo el de "ya existe". Si (a) ocurre, la migración termina en
--       verde y el valor nunca se añade. Nadie puede ser org_admin jamás,
--       `es_org_admin()` siempre devuelve false, y todo lo que cuelga de
--       ese rol queda muerto — en silencio, que es lo peor.
--
--  Aquí va suelto, sin DO y sin manejador: si falla, falla a la vista.
--  Y va en su propio archivo porque el valor nuevo de un enum no se
--  puede USAR en la misma transacción en que se añade. Al estar solo,
--  esta migración cierra su transacción antes de que la 0006 lo use.
--
--  `if not exists` la hace idempotente: si 0004 sí consiguió añadirlo,
--  esto no hace nada y no molesta.
-- =====================================================================

alter type public.app_role add value if not exists 'org_admin';


-- ---------------------------------------------------------------------
--  Comprobación
--  Después de aplicar esto, la lista debe traer los cuatro roles:
--  super_admin, coach, cliente, org_admin.
-- ---------------------------------------------------------------------
-- select unnest(enum_range(null::public.app_role));


-- ============================ 0006_cupos_y_acceso.sql ============================

-- =====================================================================
--  CUPOS DE ORGANIZACIÓN, CUENTAS DESACTIVADAS Y PERMISOS DEL org_admin
--
--  Cierra tres agujeros que quedaron abiertos en 0003 y 0004. No crea
--  tablas ni cambia columnas: solo reemplaza funciones y tres políticas.
--  La interfaz no se entera de nada.
--
--  Depende de 0005 (el valor 'org_admin' del enum ya confirmado).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Los cupos de la organización, aplicados de verdad
--
--    `organizations.max_coaches` y `max_clientes` existen desde 0004
--    pero no los miraba nadie: `validar_asignacion()` los leía en dos
--    variables y terminaba el `if` sin compararlas. Eran decorativos.
--
--    El sitio correcto para vigilarlos es `profiles`, que es donde un
--    usuario entra en una organización o cambia de rol — no en la tabla
--    de asignaciones, que es otra cosa.
-- ---------------------------------------------------------------------
create or replace function public.validar_cupo_org()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_tope     int;
  v_actuales int;
begin
  -- Un UPDATE que no toca ni la organización ni el rol no puede alterar
  -- ningún cupo: salir cuanto antes y no pagar dos COUNT por nada.
  if tg_op = 'UPDATE'
     and new.org_id is not distinct from old.org_id
     and new.role   is not distinct from old.role then
    return new;
  end if;

  -- El super admin es de la plataforma, no ocupa plaza en ninguna
  -- organización. El org_admin tampoco: administra, no entrena.
  if new.role = 'coach' then
    select max_coaches into v_tope
      from public.organizations where id = new.org_id;

    select count(*) into v_actuales
      from public.profiles
     where org_id = new.org_id and role = 'coach' and id <> new.id;

    if v_tope is not null and v_actuales >= v_tope then
      raise exception 'La organización ya llegó a su tope de % entrenadores', v_tope;
    end if;

  elsif new.role = 'cliente' then
    select max_clientes into v_tope
      from public.organizations where id = new.org_id;

    select count(*) into v_actuales
      from public.profiles
     where org_id = new.org_id and role = 'cliente' and id <> new.id;

    if v_tope is not null and v_actuales >= v_tope then
      raise exception 'La organización ya llegó a su tope de % clientes', v_tope;
    end if;
  end if;

  return new;
end $$;

-- OJO CON EL NOMBRE: cuando varios triggers comparten tabla y momento,
-- Postgres los ejecuta en orden alfabético. Este tiene que correr
-- DESPUÉS de los dos que rellenan los datos que aquí se comprueban:
--
--   trg_forzar_rol_inicial  (0002) → fija new.role
--   trg_org_inicial         (0004) → fija new.org_id
--   trg_validar_cupo_org    (aquí) → los valida
--
-- f < o < v, así que el orden sale solo. Si algún día lo renombras,
-- respeta esa letra o dejará de ver los valores definitivos.
drop trigger if exists trg_validar_cupo_org on public.profiles;
create trigger trg_validar_cupo_org
  before insert or update on public.profiles
  for each row execute function public.validar_cupo_org();


-- ---------------------------------------------------------------------
-- 2. La validación de asignaciones, sin el código muerto
--
--    Se conserva lo que ya hacía bien (no mezclar organizaciones) y se
--    completa lo que dejaba a medias. El tope por coach vive en
--    `system_settings.max_clientes_por_coach` desde 0003.
--
--    Antes esto solo se comprobaba dentro del RPC `admin_asignar()`. Un
--    org_admin que inserte directo en la tabla se lo saltaba entero;
--    ahora el trigger lo vigila venga por donde venga.
-- ---------------------------------------------------------------------
create or replace function public.validar_asignacion()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_org_coach   uuid;
  v_org_cliente uuid;
  v_tope        int;
  v_actuales    int;
begin
  select org_id into v_org_coach   from public.profiles where id = new.coach_id;
  select org_id into v_org_cliente from public.profiles where id = new.cliente_id;

  if v_org_coach is null or v_org_cliente is null then
    raise exception 'El coach o el cliente no tienen perfil con organización';
  end if;

  if v_org_coach is distinct from v_org_cliente then
    raise exception 'El coach y el cliente son de organizaciones distintas';
  end if;

  if new.activo then
    select coalesce((valor)::text::int, 80) into v_tope
      from public.system_settings where clave = 'max_clientes_por_coach';

    -- Cuenta los CLIENTES de ese coach. La versión anterior contaba
    -- filas de toda la organización, que no es lo que mide el ajuste.
    -- Se excluye la fila propia para que un upsert que solo reactiva
    -- una asignación existente no se cuente dos veces.
    select count(*) into v_actuales
      from public.coach_clientes
     where coach_id = new.coach_id
       and activo
       and cliente_id <> new.cliente_id;

    if v_actuales >= v_tope then
      raise exception 'Ese coach ya llegó al tope de % clientes', v_tope;
    end if;
  end if;

  return new;
end $$;


-- ---------------------------------------------------------------------
-- 3. Una cuenta desactivada deja de ver datos — ahora sí
--
--    0003 define `acceso_permitido()` (cuenta activa + no estar en modo
--    mantenimiento) y lo deja escrito como "ejemplo, repetir el patrón
--    cuando quieras activarlo". Nunca se activó: hoy un coach
--    desactivado sigue leyendo el diario de sus clientes.
--
--    En vez de reescribir las políticas de las once tablas — que sería
--    repetir la misma condición once veces y dejar la puerta abierta a
--    olvidar una — se mete la comprobación DENTRO de las tres funciones
--    que ya llaman todas las políticas. Es el mismo truco que usa 0004
--    en su sección 4: cambias la función y todas las políticas se
--    actualizan solas, sin tocar ninguna.
-- ---------------------------------------------------------------------
create or replace function public.puede_ver(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select public.acceso_permitido() and objetivo is not null and (
       objetivo = auth.uid()
    or public.es_super_admin()
    or (public.es_org_admin() and public.misma_org(objetivo))
    or public.es_coach_de(objetivo)
  )
$$;

create or replace function public.puede_editar_propio(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select public.acceso_permitido() and (
       objetivo = auth.uid()
    or public.es_super_admin()
  )
$$;

create or replace function public.puede_editar_entreno(objetivo uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select public.acceso_permitido() and objetivo is not null and (
       objetivo = auth.uid()
    or public.es_super_admin()
    or (public.es_org_admin() and public.misma_org(objetivo))
    or public.es_coach_de(objetivo)
  )
$$;


-- ---------------------------------------------------------------------
-- 4. …pero tu propia ficha la lees siempre
--
--    Consecuencia del punto anterior: si `puede_ver` empieza a exigir
--    cuenta activa, un usuario desactivado tampoco puede leer su PROPIO
--    perfil, y la app no tendría con qué explicarle lo que pasa. Se
--    quedaría en blanco, que parece un error en vez de una decisión.
--
--    Con esta excepción la app puede leer su fila, ver `activo = false`
--    y mostrar "tu cuenta está desactivada". Sus datos (diario, rutina,
--    fotos) siguen cerrados: eso lo gobiernan las otras políticas.
-- ---------------------------------------------------------------------
drop policy if exists "perfiles: ver" on public.profiles;
create policy "perfiles: ver" on public.profiles
  for select using (
       id = auth.uid()                                    -- siempre, aunque esté desactivado
    or public.es_super_admin()
    or (org_id = public.mi_org() and public.puede_ver(id))
  );


-- ---------------------------------------------------------------------
-- 5. El org_admin ya puede deshacer lo que hace
--
--    0004 le abrió el INSERT de asignaciones, pero el UPDATE y el DELETE
--    seguían siendo solo de super admin (venían de 0002). Resultado: un
--    org_admin podía asignarle un cliente a un coach y después no tenía
--    forma de quitárselo. Media función no es una función.
-- ---------------------------------------------------------------------
drop policy if exists "asignaciones: solo super admin modifica" on public.coach_clientes;
create policy "asignaciones: modificar" on public.coach_clientes
  for update using (
    public.es_super_admin() or (public.es_org_admin() and public.misma_org(cliente_id))
  ) with check (
    public.es_super_admin() or (public.es_org_admin() and public.misma_org(cliente_id))
  );

drop policy if exists "asignaciones: solo super admin quita" on public.coach_clientes;
create policy "asignaciones: quitar" on public.coach_clientes
  for delete using (
    public.es_super_admin() or (public.es_org_admin() and public.misma_org(cliente_id))
  );


-- ---------------------------------------------------------------------
-- 6. Comprobaciones
-- ---------------------------------------------------------------------
-- Los cuatro roles deben estar disponibles:
--   select unnest(enum_range(null::public.app_role));
--
-- El cupo debe saltar. Con una organización de max_clientes = 2:
--   update public.organizations set max_clientes = 2 where slug = 'principal';
--   -- el tercer cliente que entre debe FALLAR con "tope de 2 clientes"
--
-- Cuenta desactivada (ejecutar con la sesión de ese usuario):
--   update public.profiles set activo = false where id = '<un-coach>';
--   select count(*) from public.diary_entries;   -- debe dar 0
--   select activo from public.profiles where id = auth.uid();  -- debe dar false
--
-- Modo mantenimiento (con sesión de cualquiera que no sea super admin):
--   update public.feature_flags set activo = true where clave='modo_mantenimiento';
--   select count(*) from public.diary_entries;   -- debe dar 0
--   -- el super admin debe seguir viéndolo todo
--
-- Asignación entre organizaciones distintas: debe FALLAR
--   insert into public.coach_clientes(coach_id, cliente_id)
--     values ('<coach-org-A>', '<cliente-org-B>');


-- ============================ 0007_archivado_y_estados.sql ============================

-- =====================================================================
--  ELIMINACIÓN LÓGICA (ARCHIVAR) Y ESTADO DEL CLIENTE
--
--  Nada importante se borra: se marca como archivado y se puede
--  recuperar. La app NO cambia una sola llamada — sigue llamando a
--  DELETE y un trigger lo convierte en archivado.
--
--  Depende de 0006.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Columnas de archivado
--
--    Qué se archiva y qué no, y por qué:
--
--      SÍ  profiles           clientes
--      SÍ  recipes            dietas
--      SÍ  saved_foods        fichas de alimentos
--      SÍ  routine_days       rutinas
--      SÍ  routine_exercises  ejercicios de la rutina
--      SÍ  exercise_sets      series
--      SÍ  progress_photos    fotos
--
--      NO  diary_entries      un alimento mal apuntado se borra y ya.
--                             Si se archivaran, el diario se llenaría de
--                             basura invisible y crecería sin freno. Su
--                             historial queda igualmente en la auditoría
--                             de 0008, que es donde importa para el
--                             "yo no comí eso".
--      NO  weight_logs / cardio_logs / workout_sessions
--                             son historial, no se editan ni se borran
--                             en el uso normal.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
  archivables text[] := array[
    'profiles', 'recipes', 'saved_foods',
    'routine_days', 'routine_exercises', 'exercise_sets',
    'progress_photos'
  ];
begin
  foreach t in array archivables loop
    if to_regclass('public.' || t) is null then continue; end if;

    execute format('alter table public.%I
                      add column if not exists archivado_en  timestamptz,
                      add column if not exists archivado_por uuid references auth.users(id)', t);

    -- Índice PARCIAL: solo indexa lo archivado, que es la minoría. Las
    -- consultas normales (archivado_en is null) no pagan nada por él.
    execute format('create index if not exists idx_%s_archivado
                      on public.%I(archivado_en) where archivado_en is not null', t, t);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 2. DELETE se convierte en archivado
--
--    Un trigger BEFORE DELETE que devuelve NULL cancela el borrado. Así
--    la app puede seguir mandando DELETE tal como está hoy y no se
--    pierde nada. Cero cambios en el código de la interfaz.
--
--    LA COMPUERTA: hay un caso en que el borrado tiene que pasar de
--    verdad. Las tablas cuelgan de auth.users con ON DELETE CASCADE, y
--    también unas de otras (exercise_sets → routine_exercises →
--    routine_days). Si al borrar de verdad un usuario este trigger
--    cancelara el borrado en cascada de sus hijos, quedarían filas
--    huérfanas y Postgres abortaría la operación entera.
--
--    Por eso existe `app.borrado_definitivo`. Mientras valga 'on', los
--    DELETE pasan sin tocarse. Lo enciende `borrar_usuario_definitivo()`
--    (sección 5), que es la única puerta legítima al borrado real.
-- ---------------------------------------------------------------------
create or replace function public.archivar_en_vez_de_borrar()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  -- Borrado real autorizado: dejar pasar
  if coalesce(current_setting('app.borrado_definitivo', true), 'off') = 'on' then
    return old;
  end if;

  -- Ya estaba archivado: no rehacer la marca ni volver a auditarlo
  if old.archivado_en is not null then
    return null;
  end if;

  execute format(
    'update public.%I set archivado_en = now(), archivado_por = auth.uid() where id = $1',
    tg_table_name
  ) using old.id;

  return null;   -- cancela el DELETE
end $$;

do $$
declare
  t text;
  archivables text[] := array[
    'profiles', 'recipes', 'saved_foods',
    'routine_days', 'routine_exercises', 'exercise_sets',
    'progress_photos'
  ];
begin
  foreach t in array archivables loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists trg_archivar_%s on public.%I', t, t);
    execute format('create trigger trg_archivar_%s before delete on public.%I
                    for each row execute function public.archivar_en_vez_de_borrar()', t, t);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 3. Lo archivado no se ve (salvo que lo pidas)
--
--    Sin esto la app SE ROMPERÍA: el usuario borra un día de su rutina,
--    el trigger lo archiva, y al siguiente SELECT el día reaparece.
--
--    `ver_archivados()` lee un ajuste de sesión. La app no lo enciende
--    nunca, así que se comporta igual que antes. Una futura pantalla de
--    "papelera" hará `set_config('app.ver_archivados','on',true)` antes
--    de consultar y verá lo archivado para poder restaurarlo.
-- ---------------------------------------------------------------------
create or replace function public.ver_archivados()
returns boolean
language sql stable
as $$ select coalesce(current_setting('app.ver_archivados', true), 'off') = 'on' $$;
grant execute on function public.ver_archivados() to authenticated;

-- Se regeneran SOLO las políticas de lectura de las tablas archivables,
-- añadiendo la condición. El resto (insertar, actualizar, borrar) queda
-- intacto: se sigue pudiendo actualizar una fila archivada, que es
-- justo lo que hace falta para restaurarla.
do $$
declare
  t text;
  personales text[] := array['saved_foods','recipes','progress_photos'];
  entreno    text[] := array['routine_days','routine_exercises','exercise_sets'];
begin
  foreach t in array personales loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists "%s: ver" on public.%I', t, t);
    execute format('create policy "%s: ver" on public.%I for select
                    using ((archivado_en is null or public.ver_archivados())
                           and public.org_visible(org_id)
                           and public.puede_ver(user_id))', t, t);
  end loop;

  foreach t in array entreno loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists "%s: ver" on public.%I', t, t);
    execute format('create policy "%s: ver" on public.%I for select
                    using ((archivado_en is null or public.ver_archivados())
                           and public.org_visible(org_id)
                           and public.puede_ver(user_id))', t, t);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 3 bis. Las restricciones de unicidad tienen que ignorar lo archivado
--
--    Sin esto el archivado ROMPE la app de una forma nada evidente:
--    archivas el alimento "Avena", lo vuelves a crear, y la base lo
--    rechaza por duplicado — contra una fila que el usuario ya no ve.
--    Un error imposible de entender desde la pantalla.
--
--    La solución es que la unicidad valga solo entre lo NO archivado.
--    Como las restricciones vienen de `unique (...)` en 0001, hay que
--    quitarlas y ponerlas como índices únicos parciales.
-- ---------------------------------------------------------------------
alter table public.saved_foods      drop constraint if exists saved_foods_user_id_name_unit_key;
alter table public.recipes          drop constraint if exists recipes_user_id_name_key;
alter table public.progress_photos  drop constraint if exists progress_photos_user_id_week_key_pose_key;
alter table public.progress_photos  drop constraint if exists progress_photos_storage_path_key;
alter table public.exercise_sets    drop constraint if exists exercise_sets_routine_exercise_id_sort_order_key;

create unique index if not exists uq_saved_foods_vivo
  on public.saved_foods(user_id, name, unit)            where archivado_en is null;
create unique index if not exists uq_recipes_vivo
  on public.recipes(user_id, name)                      where archivado_en is null;
create unique index if not exists uq_fotos_vivo
  on public.progress_photos(user_id, week_key, pose)    where archivado_en is null;
create unique index if not exists uq_sets_vivo
  on public.exercise_sets(routine_exercise_id, sort_order) where archivado_en is null;

-- `storage_path` es la excepción: tiene que ser único SIEMPRE, archivado
-- o no. Son rutas de archivos reales en el bucket y dos filas apuntando
-- a la misma foto sería una bomba de relojería al borrar una de ellas.
create unique index if not exists uq_fotos_ruta
  on public.progress_photos(storage_path);


-- ---------------------------------------------------------------------
-- 4. Restaurar
-- ---------------------------------------------------------------------
create or replace function public.restaurar(p_tabla text, p_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_permitidas text[] := array[
  'profiles','recipes','saved_foods',
  'routine_days','routine_exercises','exercise_sets','progress_photos'];
begin
  -- Lista blanca: p_tabla llega desde fuera y se interpola en SQL.
  -- Sin esta comprobación sería una inyección de manual.
  if not (p_tabla = any(v_permitidas)) then
    raise exception 'Tabla no restaurable: %', p_tabla;
  end if;

  execute format('update public.%I set archivado_en = null, archivado_por = null
                   where id = $1', p_tabla) using p_id;
end $$;
grant execute on function public.restaurar(text, uuid) to authenticated;
-- Nota: la función NO se salta el RLS pese a ser SECURITY DEFINER,
-- porque el UPDATE se sigue evaluando contra las políticas de la tabla.
-- Solo puede restaurar quien ya tenía permiso de editar esa fila.


-- ---------------------------------------------------------------------
-- 5. Borrado definitivo — la única puerta al DELETE real
--
--    Hace falta por dos motivos: para poder dar de baja a alguien de
--    verdad, y para cumplir con el derecho a la eliminación de datos
--    (punto 10 de la lista: el usuario pide que borres lo suyo).
--
--    Solo el super admin. Y queda anotado en la bitácora ANTES de
--    borrar, porque después ya no habría a quién apuntar.
-- ---------------------------------------------------------------------
create or replace function public.borrar_usuario_definitivo(p_usuario uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede borrar datos definitivamente';
  end if;
  if p_usuario = auth.uid() then
    raise exception 'No puedes borrarte a ti mismo';
  end if;

  perform public.anotar('borrado_definitivo', p_usuario,
                        jsonb_build_object('cuando', now()));

  -- Abre la compuerta solo para esta transacción (el `true` final la
  -- hace local: al terminar vuelve sola a 'off').
  perform set_config('app.borrado_definitivo', 'on', true);

  delete from public.profiles where id = p_usuario;

  perform set_config('app.borrado_definitivo', 'off', true);
end $$;

revoke execute on function public.borrar_usuario_definitivo(uuid) from public;
grant  execute on function public.borrar_usuario_definitivo(uuid) to authenticated;

-- IMPORTANTE: esto borra el PERFIL y todo lo que cuelga de él, pero no
-- la cuenta de auth.users ni las fotos del bucket. Las dos cosas exigen
-- la clave `service_role` y van en la Edge Function descrita en 0003,
-- sección 8. Sin ese paso la cuenta seguiría pudiendo iniciar sesión.


-- ---------------------------------------------------------------------
-- 6. Estado del cliente
--
--    NO sustituye a `profiles.activo` (0003). Son dos cosas distintas y
--    las dos hacen falta:
--
--      activo  → ¿puede entrar? Lo usa `cuenta_habilitada()` y por tanto
--                todo el RLS. Es el interruptor duro.
--      estado  → ¿en qué punto del programa está? Es información de
--                negocio, para filtrar y para el panel del entrenador.
--
--    Para que no se contradigan, un trigger apaga `activo` cuando el
--    estado pasa a suspendido o archivado. Al revés no: reactivar es
--    una decisión explícita, no un efecto secundario.
-- ---------------------------------------------------------------------
do $$ begin
  create type public.estado_cliente as enum
    ('activo', 'pausado', 'finalizo', 'suspendido', 'archivado');
exception when duplicate_object then null;
end $$;

alter table public.profiles
  add column if not exists estado public.estado_cliente not null default 'activo',
  add column if not exists estado_desde timestamptz not null default now(),
  add column if not exists estado_nota text;

-- Filtrar "los clientes activos de mi organización" es LA consulta del
-- panel del entrenador: se le da su índice.
create index if not exists idx_profiles_org_estado
  on public.profiles(org_id, estado) where role = 'cliente';

create or replace function public.sincronizar_estado()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.estado is distinct from old.estado then
    new.estado_desde := now();

    if new.estado in ('suspendido', 'archivado') then
      new.activo := false;
      new.desactivado_en  := now();
      new.desactivado_por := auth.uid();
    end if;
  end if;
  return new;
end $$;

-- Igual que en 0006: el orden entre triggers del mismo momento es
-- alfabético. Este debe correr antes que trg_validar_cupo_org (s < v)
-- para que el cupo vea el estado ya definitivo.
drop trigger if exists trg_sincronizar_estado on public.profiles;
create trigger trg_sincronizar_estado
  before update on public.profiles
  for each row execute function public.sincronizar_estado();


-- ---------------------------------------------------------------------
-- 7. Consentimientos (parte de datos del punto 10)
--
--    Se guardan fotos del cuerpo, peso y medidas. Hay que poder
--    demostrar QUÉ aceptó cada usuario y CUÁNDO. Una fila por
--    consentimiento y versión: si cambias el aviso de privacidad, el
--    consentimiento viejo no se pisa, se añade uno nuevo.
--
--    Nunca se borra ni se edita: es una prueba, no un ajuste.
-- ---------------------------------------------------------------------
create table if not exists public.consentimientos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  tipo        text not null check (tipo in
                ('aviso_privacidad', 'terminos', 'fotos_corporales', 'datos_salud')),
  version     text not null,              -- '2026-07-31' o 'v1.2'
  aceptado    boolean not null,
  aceptado_en timestamptz not null default now(),
  ip          inet
);

create index if not exists idx_consent_user on public.consentimientos(user_id, tipo, aceptado_en desc);

alter table public.consentimientos enable row level security;

drop policy if exists "consentimientos: ver" on public.consentimientos;
create policy "consentimientos: ver" on public.consentimientos
  for select using ( public.puede_ver(user_id) );

-- Solo el propio usuario acepta, y solo por sí mismo
drop policy if exists "consentimientos: aceptar" on public.consentimientos;
create policy "consentimientos: aceptar" on public.consentimientos
  for insert with check ( user_id = auth.uid() );

-- Sin políticas de UPDATE ni DELETE: la tabla es inmutable desde la API.

grant select, insert on public.consentimientos to authenticated;

create or replace function public.acepto(p_tipo text, p_version text)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce((
    select aceptado from public.consentimientos
     where user_id = auth.uid() and tipo = p_tipo and version = p_version
     order by aceptado_en desc limit 1
  ), false)
$$;
grant execute on function public.acepto(text, text) to authenticated;


-- ---------------------------------------------------------------------
-- 8. Comprobaciones
-- ---------------------------------------------------------------------
-- Borrar archiva, no borra:
--   delete from public.routine_days where id = '<un-dia>';
--   select count(*) from public.routine_days where id = '<un-dia>';        -- 0 (oculto)
--   set_config('app.ver_archivados','on',true);
--   select archivado_en from public.routine_days where id = '<un-dia>';    -- con fecha
--
-- Restaurar:
--   select public.restaurar('routine_days', '<un-dia>');
--
-- La lista blanca corta lo que no toca:
--   select public.restaurar('auth.users', gen_random_uuid());   -- debe FALLAR
--
-- El estado apaga el acceso:
--   update public.profiles set estado='suspendido' where id='<cliente>';
--   select activo from public.profiles where id='<cliente>';    -- false


-- ============================ 0008_auditoria_y_versiones.sql ============================

-- =====================================================================
--  HISTORIAL DE CAMBIOS Y VERSIONADO DE METAS
--
--  Responde a la pregunta "yo no tenía esas calorías": quién cambió qué,
--  cuándo, valor anterior y valor nuevo.
--
--  Depende de 0007.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. La bitácora de datos
--
--    Una sola tabla genérica en vez de una tabla histórica por cada
--    entidad. Con `datos_antes` y `datos_despues` en jsonb se reconstruye
--    cualquier versión anterior de cualquier fila, sin escribir código
--    nuevo cada vez que se añade una tabla.
--
--    Es DISTINTA de `admin_bitacora` (0003), que anota acciones
--    administrativas (activar, asignar, cambiar rol). Esta anota cambios
--    de DATOS. No se mezclan porque se consultan por motivos distintos y
--    crecen a ritmos muy distintos.
-- ---------------------------------------------------------------------
create table if not exists public.auditoria (
  id            bigserial primary key,
  tabla         text not null,
  fila_id       text not null,
  operacion     text not null check (operacion in ('UPDATE', 'DELETE')),

  actor_id      uuid,        -- quién lo hizo (null si fue un proceso del sistema)
  user_id       uuid,        -- de quién son los datos
  org_id        uuid,

  datos_antes   jsonb,
  datos_despues jsonb,
  campos        text[],      -- solo los que cambiaron: para leerlo de un vistazo

  creado_en     timestamptz not null default now()
);

-- BRIN en lugar de B-tree: la tabla solo crece por el final y se
-- consulta por rangos de fecha. Un BRIN ocupa unos pocos kilobytes
-- donde un B-tree ocuparía cientos de megas.
create index if not exists idx_auditoria_fecha
  on public.auditoria using brin (creado_en);

create index if not exists idx_auditoria_fila
  on public.auditoria(tabla, fila_id, creado_en desc);

create index if not exists idx_auditoria_user
  on public.auditoria(user_id, creado_en desc);


-- ---------------------------------------------------------------------
-- 2. El trigger genérico
--
--    Se extraen user_id y org_id del jsonb en lugar de por nombre de
--    columna: así la misma función vale para todas las tablas. En
--    `profiles` la clave del dueño es `id`, no `user_id`, y por eso hay
--    un coalesce.
-- ---------------------------------------------------------------------
create or replace function public.registrar_auditoria()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  j_antes   jsonb := to_jsonb(old);
  j_despues jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_campos  text[];
begin
  if tg_op = 'UPDATE' then
    -- Solo los campos que de verdad cambiaron
    select array_agg(clave order by clave) into v_campos
      from jsonb_object_keys(j_antes) as clave
     where j_antes -> clave is distinct from j_despues -> clave;

    -- Un UPDATE que no cambió nada no merece una fila de historial
    if v_campos is null or cardinality(v_campos) = 0 then
      return new;
    end if;

    -- Tampoco si lo único que cambió es la marca de tiempo
    if v_campos = array['updated_at'] then
      return new;
    end if;
  end if;

  insert into public.auditoria (
    tabla, fila_id, operacion, actor_id, user_id, org_id,
    datos_antes, datos_despues, campos
  ) values (
    tg_table_name,
    coalesce(j_antes ->> 'id', j_antes ->> 'cliente_id', '?'),
    tg_op,
    auth.uid(),
    coalesce((j_antes ->> 'user_id')::uuid, (j_antes ->> 'id')::uuid),
    (j_antes ->> 'org_id')::uuid,
    j_antes,
    j_despues,
    v_campos
  );

  return case when tg_op = 'DELETE' then old else new end;
end $$;


-- ---------------------------------------------------------------------
-- 3. Dónde se aplica
--
--    Solo UPDATE y DELETE, a propósito. Auditar los INSERT duplicaría
--    el diario entero: cada alimento apuntado generaría una fila de
--    historial con una copia del alimento. Y no aporta — un INSERT no
--    tiene "valor anterior", que es justo lo que se quiere probar.
--
--    Si algún día hace falta, es añadir `insert or` a la línea del
--    trigger y nada más.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
  auditadas text[] := array[
    'profiles',            -- metas de macros, rol, estado
    'diary_entries',       -- "yo no comí eso"
    'saved_foods', 'recipes',
    'weight_logs', 'cardio_logs', 'progress_photos',
    'routine_days', 'routine_exercises', 'exercise_sets',
    'workout_sessions', 'exercise_notes',
    'coach_clientes'       -- quién dejó de llevar a quién
  ];
begin
  foreach t in array auditadas loop
    if to_regclass('public.' || t) is null then continue; end if;

    -- El nombre empieza por 'z' para que corra DESPUÉS de los demás
    -- triggers de la tabla (el orden es alfabético) y grabe los valores
    -- ya definitivos, no los intermedios.
    execute format('drop trigger if exists ztrg_auditoria_%s on public.%I', t, t);
    execute format('create trigger ztrg_auditoria_%s
                    after update or delete on public.%I
                    for each row execute function public.registrar_auditoria()', t, t);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 4. Quién puede leer el historial
--
--    Se lee con las mismas reglas que los datos: tú el tuyo, el coach el
--    de sus clientes, el org_admin el de su organización.
--
--    No hay políticas de INSERT, UPDATE ni DELETE. La tabla es de solo
--    lectura desde la API: solo escribe el trigger, que es SECURITY
--    DEFINER y se salta el RLS. Un historial que se puede editar no
--    sirve de prueba de nada.
-- ---------------------------------------------------------------------
alter table public.auditoria enable row level security;

drop policy if exists "auditoria: ver" on public.auditoria;
create policy "auditoria: ver" on public.auditoria
  for select using ( public.puede_ver(user_id) );

grant select on public.auditoria to authenticated;


-- ---------------------------------------------------------------------
-- 5. Versionado de las metas de macros
--
--    El caso concreto del "yo no tenía esas calorías". Se podría sacar
--    de `auditoria`, pero la pregunta real es "¿qué macros tenía este
--    cliente el 3 de julio?", y responder eso reconstruyendo jsonb es
--    incómodo y lento. Una tabla propia lo vuelve una consulta directa.
--
--    Cada cambio AÑADE una versión. Nunca se pisa ninguna.
-- ---------------------------------------------------------------------
create table if not exists public.metas_macros_versiones (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  org_id      uuid,

  proteina_g  int not null,
  carbos_g    int not null,
  grasas_g    int not null,
  calorias    int generated always as (proteina_g*4 + carbos_g*4 + grasas_g*9) stored,

  -- Desde cuándo rige esta versión. La vigente es la de `hasta is null`.
  desde       timestamptz not null default now(),
  hasta       timestamptz,

  cambiado_por uuid,          -- el coach que la cambió, o el propio cliente
  nota        text
);

create index if not exists idx_metas_user_desde
  on public.metas_macros_versiones(user_id, desde desc);

-- Una sola versión vigente por usuario, garantizado por la base y no
-- por la confianza en que el código lo haga bien.
create unique index if not exists idx_metas_vigente
  on public.metas_macros_versiones(user_id) where hasta is null;


create or replace function public.versionar_metas()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
     and new.goal_protein_g is not distinct from old.goal_protein_g
     and new.goal_carbs_g   is not distinct from old.goal_carbs_g
     and new.goal_fat_g     is not distinct from old.goal_fat_g then
    return new;
  end if;

  -- Cerrar la versión anterior
  update public.metas_macros_versiones
     set hasta = now()
   where user_id = new.id and hasta is null;

  -- Abrir la nueva
  insert into public.metas_macros_versiones
         (user_id, org_id, proteina_g, carbos_g, grasas_g, cambiado_por)
  values (new.id, new.org_id, new.goal_protein_g, new.goal_carbs_g,
          new.goal_fat_g, auth.uid());

  return new;
end $$;

drop trigger if exists ztrg_versionar_metas on public.profiles;
create trigger ztrg_versionar_metas
  after insert or update of goal_protein_g, goal_carbs_g, goal_fat_g
  on public.profiles
  for each row execute function public.versionar_metas();


alter table public.metas_macros_versiones enable row level security;

drop policy if exists "metas: ver" on public.metas_macros_versiones;
create policy "metas: ver" on public.metas_macros_versiones
  for select using ( public.puede_ver(user_id) );

grant select on public.metas_macros_versiones to authenticated;


-- Qué macros regían para este cliente en una fecha dada
create or replace function public.metas_en(p_usuario uuid, p_fecha timestamptz)
returns table (proteina_g int, carbos_g int, grasas_g int, calorias int)
language sql stable security definer set search_path = public, pg_temp
as $$
  select v.proteina_g, v.carbos_g, v.grasas_g, v.calorias
    from public.metas_macros_versiones v
   where v.user_id = p_usuario
     and public.puede_ver(p_usuario)          -- respeta el RLS aunque sea DEFINER
     and v.desde <= p_fecha
     and (v.hasta is null or v.hasta > p_fecha)
   limit 1
$$;
grant execute on function public.metas_en(uuid, timestamptz) to authenticated;


-- ---------------------------------------------------------------------
-- 6. Reconstruir cualquier fila tal como estaba
--
--    Sirve para rutinas y dietas sin necesidad de una tabla histórica
--    por entidad: el jsonb de `auditoria` ya tiene el estado completo.
-- ---------------------------------------------------------------------
create or replace function public.version_en(p_tabla text, p_fila text, p_fecha timestamptz)
returns jsonb
language sql stable security definer set search_path = public, pg_temp
as $$
  select a.datos_antes
    from public.auditoria a
   where a.tabla = p_tabla
     and a.fila_id = p_fila
     and a.creado_en > p_fecha
     and public.puede_ver(a.user_id)
   order by a.creado_en asc
   limit 1
$$;
grant execute on function public.version_en(text, text, timestamptz) to authenticated;


-- ---------------------------------------------------------------------
-- 7. Comprobaciones
-- ---------------------------------------------------------------------
-- Cambiar unas metas debe dejar rastro en los DOS sitios:
--   update public.profiles set goal_protein_g = 200 where id = auth.uid();
--   select campos, datos_antes->>'goal_protein_g', datos_despues->>'goal_protein_g'
--     from public.auditoria where tabla='profiles' order by creado_en desc limit 1;
--   select * from public.metas_macros_versiones where user_id = auth.uid() order by desde desc;
--
-- Una sola versión vigente (debe dar exactamente 1):
--   select count(*) from public.metas_macros_versiones
--    where user_id = auth.uid() and hasta is null;
--
-- Qué macros tenía el 3 de julio:
--   select * from public.metas_en(auth.uid(), '2026-07-03'::timestamptz);
--
-- El historial no se puede tocar (las tres deben FALLAR):
--   insert into public.auditoria(tabla,fila_id,operacion) values ('x','y','UPDATE');
--   update public.auditoria set campos = '{}';
--   delete from public.auditoria;


-- ============================ 0009_arranque_super_admin.sql ============================

-- =====================================================================
--  EL PROBLEMA DEL HUEVO Y LA GALLINA: crear el primer super admin
--
--  0002 (sección 10) te dice que ejecutes esto en el editor SQL:
--
--    update public.profiles set role='super_admin'
--     where id = (select id from auth.users where email='...');
--
--  No funciona. Probado contra PostgreSQL: falla con
--  "Solo un super admin puede cambiar roles".
--
--  El motivo: `trg_bloquear_escalada_de_rol` (0002, sección 4) rechaza
--  cualquier cambio de rol si quien lo pide no es super admin. En el
--  editor SQL no hay sesión de usuario, así que `auth.uid()` es NULL,
--  `es_super_admin()` devuelve false, y el trigger corta. Como todavía
--  no existe ningún super admin, no hay nadie que pueda crear al
--  primero. La plataforma nace bloqueada: sin super admin no se puede
--  promover a un coach, ni asignar clientes, ni usar ningún RPC de
--  administración.
--
--  LA SOLUCIÓN: distinguir "sin permiso" de "sin sesión".
--
--  `auth.uid() is null` significa que la llamada NO viene de un usuario
--  de la app. Viene del editor SQL, de una migración o de la clave
--  `service_role` — los tres son contextos del servidor, ya de confianza.
--
--  ¿Y no abre esto un agujero con la clave anónima, que tampoco tiene
--  usuario? No. Para llegar al trigger hay que pasar antes por el RLS de
--  `profiles`, cuya política de UPDATE exige `puede_editar_propio(id)`,
--  o sea `id = auth.uid()`. Con auth.uid() nulo eso es false y el UPDATE
--  ni siquiera alcanza ninguna fila. El anónimo no puede modificar nada.
--
--  Depende de 0008.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. El trigger deja pasar los contextos de servidor
-- ---------------------------------------------------------------------
create or replace function public.bloquear_escalada_de_rol()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null           -- hay sesión: es un usuario de la app
     and not public.es_super_admin() then
    raise exception 'Solo un super admin puede cambiar roles';
  end if;
  return new;
end $$;


-- ---------------------------------------------------------------------
-- 2. Lo mismo al dar de alta
--
--    `forzar_rol_inicial` (0002) machaca el rol a 'cliente' en cada
--    INSERT. Con la misma lógica: si no hay sesión, quien inserta es el
--    servidor y se respeta el rol que pida. Es lo que permitirá a la
--    Edge Function de administración crear un entrenador directamente.
--
--    Tampoco abre nada: la política de INSERT de `profiles` exige
--    `id = auth.uid() or es_super_admin()`, y con la clave anónima
--    ninguna de las dos se cumple.
-- ---------------------------------------------------------------------
create or replace function public.forzar_rol_inicial()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and not public.es_super_admin() then
    new.role := 'cliente';
  end if;
  return new;
end $$;


-- ---------------------------------------------------------------------
-- 3. Nombrar al primer super admin, sin escribir SQL a mano
--
--    Se llama con el correo con el que ya te registraste normalmente en
--    la app. Es idempotente: llamarla dos veces no hace daño.
--
--    A propósito NO comprueba permisos: solo se puede ejecutar desde un
--    contexto que ya llegó al editor SQL o tiene la clave de servicio.
--    Por eso mismo se le quita el permiso a `authenticated` al final:
--    nadie desde la app puede llamarla.
-- ---------------------------------------------------------------------
create or replace function public.nombrar_super_admin(p_correo text)
returns text
language plpgsql security definer set search_path = public, pg_temp, auth
as $$
declare v_id uuid;
begin
  if auth.uid() is not null then
    raise exception 'Esta función solo se ejecuta desde el servidor (editor SQL o service_role)';
  end if;

  select id into v_id from auth.users where email = lower(trim(p_correo));
  if v_id is null then
    raise exception 'No hay ninguna cuenta con el correo %. Regístrate primero en la app.', p_correo;
  end if;

  update public.profiles set role = 'super_admin', activo = true where id = v_id;
  if not found then
    raise exception 'La cuenta % existe pero no tiene perfil', p_correo;
  end if;

  return 'Listo: ' || p_correo || ' ya es super admin';
end $$;

revoke execute on function public.nombrar_super_admin(text) from public;
revoke execute on function public.nombrar_super_admin(text) from authenticated;


-- ---------------------------------------------------------------------
-- 4. Cómo se usa
--
--    1. Regístrate en la app con tu correo, como un usuario normal.
--    2. En el editor SQL de Supabase, ejecuta:
--
--         select public.nombrar_super_admin('tu-correo@ejemplo.com');
--
--    3. Cierra sesión y vuelve a entrar para que el token recoja el rol.
--
--    A partir de ahí ya puedes promover entrenadores desde el panel.
-- ---------------------------------------------------------------------


-- ---------------------------------------------------------------------
-- 5. Comprobaciones
-- ---------------------------------------------------------------------
-- Debe funcionar desde el editor SQL:
--   select public.nombrar_super_admin('tu-correo@ejemplo.com');
--   select role from public.profiles where id=(select id from auth.users where email='tu-correo@ejemplo.com');
--
-- Y un usuario de la app NO debe poder ascenderse (debe FALLAR):
--   update public.profiles set role='super_admin' where id = auth.uid();


-- ============================ 0010_borrar_cuenta_sin_huerfanos.sql ============================

-- =====================================================================
--  BORRAR UNA CUENTA NO DEBE DEJAR FILAS HUÉRFANAS
--
--  Fallo encontrado probando el borrado de una cuenta de prueba desde el
--  panel de Supabase:
--
--    antes  → auth.users: 1 · profiles: 1 · diary_entries: 1
--    borrar → auth.users: 0 · profiles: 1 · diary_entries: 0
--
--  El perfil sobrevive. Y no da error, que es lo peor: parece que salió
--  bien.
--
--  POR QUÉ. Las tablas cuelgan de auth.users con ON DELETE CASCADE, así
--  que borrar la cuenta manda un DELETE a cada una. Pero la 0007 les puso
--  un trigger que convierte los DELETE en archivado y CANCELA el borrado.
--  El resultado es una fila que apunta a un usuario que ya no existe.
--
--  `diary_entries` sí se borró porque no es archivable; las siete que sí
--  lo son (profiles, recipes, saved_foods, routine_days,
--  routine_exercises, exercise_sets, progress_photos) quedan huérfanas.
--
--  POR QUÉ IMPORTA. `admin_buscar_usuarios()` hace INNER JOIN contra
--  auth.users, así que esos perfiles no salen en la lista y parecen
--  borrados. Pero `admin_estadisticas()` cuenta directo sobre profiles:
--  las cuentas de prueba borradas seguirían inflando el tablero para
--  siempre, sin que nadie entienda de dónde salen.
--
--  LA SOLUCIÓN. Si el dueño de la fila ya no existe en auth.users, esto
--  no es alguien borrando algo suyo: es la cascada de una cuenta
--  eliminada. Ahí el borrado tiene que pasar.
--
--  Depende de 0009.
-- =====================================================================

create or replace function public.archivar_en_vez_de_borrar()
returns trigger
language plpgsql security definer set search_path = public, pg_temp, auth
as $$
declare
  v_dueno uuid;
begin
  -- Borrado real autorizado (borrar_usuario_definitivo): dejar pasar
  if coalesce(current_setting('app.borrado_definitivo', true), 'off') = 'on' then
    return old;
  end if;

  -- ¿De quién es esta fila? En `profiles` el dueño es la propia clave `id`;
  -- en las demás es `user_id`. Se lee del jsonb para que la misma función
  -- valga para las siete tablas, igual que hace el trigger de auditoría.
  v_dueno := coalesce(
    nullif(to_jsonb(old) ->> 'user_id', '')::uuid,
    nullif(to_jsonb(old) ->> 'id', '')::uuid
  );

  -- La cuenta ya no existe: esto es la cascada de un borrado de cuenta y
  -- cancelarlo dejaría basura apuntando a la nada.
  if v_dueno is not null
     and not exists (select 1 from auth.users u where u.id = v_dueno) then
    return old;
  end if;

  -- Ya estaba archivado: ni rehacer la marca ni volver a auditarlo
  if old.archivado_en is not null then
    return null;
  end if;

  execute format(
    'update public.%I set archivado_en = now(), archivado_por = auth.uid() where id = $1',
    tg_table_name
  ) using old.id;

  return null;   -- cancela el DELETE
end $$;


-- ---------------------------------------------------------------------
--  Limpiar lo que ya quedó huérfano
--
--  Si se borró alguna cuenta de prueba antes de este arreglo, su perfil
--  sigue ahí contando en el tablero. Esto lo barre de una vez.
--
--  Es un borrado de verdad, y es el correcto: son filas de usuarios que
--  ya no existen, no hay a quién devolvérselas.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
  archivables text[] := array[
    'profiles', 'recipes', 'saved_foods',
    'routine_days', 'routine_exercises', 'exercise_sets',
    'progress_photos'
  ];
  v_col text;
  v_borradas int;
begin
  perform set_config('app.borrado_definitivo', 'on', true);

  foreach t in array archivables loop
    if to_regclass('public.' || t) is null then continue; end if;
    v_col := case when t = 'profiles' then 'id' else 'user_id' end;

    execute format(
      'delete from public.%I d
        where not exists (select 1 from auth.users u where u.id = d.%I)', t, v_col);

    get diagnostics v_borradas = row_count;
    if v_borradas > 0 then
      raise notice 'Huérfanas eliminadas en %: %', t, v_borradas;
    end if;
  end loop;

  perform set_config('app.borrado_definitivo', 'off', true);
end $$;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- No debe quedar ningún perfil sin cuenta (debe dar 0):
--   select count(*) from public.profiles p
--    where not exists (select 1 from auth.users u where u.id = p.id);
--
-- Y borrar una cuenta desde el panel debe llevarse todo lo suyo:
--   -- borrar el usuario en Authentication > Users, y después:
--   select count(*) from public.profiles;   -- una menos


-- ============================ 0011_fotos_seis_meses.sql ============================

-- =====================================================================
--  LAS FOTOS SE GUARDAN SEIS MESES
--
--  Son con diferencia lo que más pesa: cuatro por semana y persona, a
--  unos 300 KB cada una, son ~30 MB al año por cliente. Con doscientos
--  clientes eso es 6 GB al año creciendo sin freno, y son además el dato
--  más sensible que guarda la app.
--
--  Guardarlas para siempre no aporta —nadie compara con hace tres años—
--  y sí acumula coste y riesgo. Seis meses cubre de sobra un proceso de
--  cambio físico.
--
--  Depende de 0010.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Qué fotos ya pasaron de tiempo
--
--    `week_key` es texto ('2026-W31'), así que no se puede comparar con
--    una fecha directamente. Se convierte al lunes de esa semana ISO,
--    que es la misma cuenta que hace la app.
-- ---------------------------------------------------------------------
create or replace function public.lunes_de_clave(p_clave text)
returns date
language sql immutable
as $$
  select (
    -- lunes de la semana 1 del año (la que contiene el 4 de enero)
    date_trunc('week', make_date(split_part(p_clave, '-W', 1)::int, 1, 4))
    + ((split_part(p_clave, '-W', 2)::int - 1) * interval '7 days')
  )::date
$$;


-- ---------------------------------------------------------------------
-- 2. La limpieza
--
--    Borra de verdad, no archiva: el sentido de esto es dejar de guardar.
--    Por eso abre la compuerta de 0007 antes de borrar.
--
--    Devuelve cuántas quitó y qué rutas tenían, para que quien la llame
--    pueda borrar también los archivos del bucket. Eso NO se puede hacer
--    desde SQL: los archivos los gestiona la API de Storage. Sin ese
--    segundo paso las fichas desaparecen pero los archivos siguen
--    ocupando, así que la limpieza completa necesita las dos mitades.
-- ---------------------------------------------------------------------
create or replace function public.limpiar_fotos_viejas(p_meses int default 6)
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

revoke execute on function public.limpiar_fotos_viejas(int) from public;
grant  execute on function public.limpiar_fotos_viejas(int) to authenticated;


-- ---------------------------------------------------------------------
-- 3. Cómo dejarlo automático
--
--    Esta función hay que llamarla cada cierto tiempo. Dos caminos:
--
--    a) pg_cron, si está disponible en el proyecto:
--         select cron.schedule('fotos-6-meses', '0 4 * * 0',
--                              $q$select public.limpiar_fotos_viejas()$q$);
--       Limpia las fichas, pero NO los archivos del bucket.
--
--    b) Una Edge Function programada, que es lo completo: llama a esta
--       función, recoge las rutas que devuelve y las borra del bucket
--       con la clave de servicio.
--
--    Mientras no exista ninguna de las dos, la app ya deja de MOSTRAR lo
--    que pasa de seis meses (filtra por week_key al cargar), así que el
--    comportamiento visible es el correcto desde ya; lo que falta es
--    dejar de pagar por lo que nadie ve.
-- ---------------------------------------------------------------------


-- ---------------------------------------------------------------------
-- 4. Comprobaciones
-- ---------------------------------------------------------------------
-- La conversión de clave a lunes (debe dar 2026-07-27):
--   select public.lunes_de_clave('2026-W31');
--
-- Qué se borraría, sin borrar nada:
--   select count(*) from public.progress_photos
--    where public.lunes_de_clave(week_key) < (current_date - interval '6 months')::date;
--
-- Y la limpieza (solo super admin):
--   select * from public.limpiar_fotos_viejas();


-- ============================ 0012_alimentos_sugeridos.sql ============================

-- =====================================================================
--  SUGERENCIAS DE ALIMENTOS, ALIMENTADAS POR QUIEN USA LA APP
--
--  Al escribir en el buscador aparecen alimentos que otras personas ya
--  crearon. No es un catálogo comprado ni una base mundial: es lo que la
--  gente de ESTA app ha ido registrando.
--
--  LA REGLA QUE LO HACE VIABLE: un alimento no se sugiere hasta que
--  varias personas lo han creado por separado. Eso resuelve dos problemas
--  a la vez:
--
--    1. PRIVACIDAD. Si se sugiriera todo lo que alguien guarda, el primero
--       que apunte "Pastel de cumpleaños de mi mamá" o "Batido de la dieta
--       del Dr. X" se lo estaría enseñando a desconocidos. Exigiendo que
--       coincidan varias personas, lo que se sugiere es solo lo que ya es
--       de dominio común.
--
--    2. CALIDAD. Si uno se equivoca tecleando los macros, su error no se
--       propaga: hacen falta varios que coincidan, y de sus valores se
--       toma la MEDIANA, que ignora los extremos.
--
--  El umbral se ajusta desde system_settings sin tocar código.
--
--  Depende de 0011.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Normalizar un nombre
--
--    "Avena", "avena ", "AVENA" y "Aveña" tienen que ser lo mismo, o la
--    agrupación no juntaría nada y nunca se alcanzaría el umbral.
--
--    Se hace con translate() y no con la extensión unaccent porque esta
--    no está garantizada en todos los proyectos, y para español basta.
--    IMMUTABLE es obligatorio para poder indexar por esta función.
-- ---------------------------------------------------------------------
create or replace function public.normalizar_texto(p_texto text)
returns text
language sql immutable
as $$
  select regexp_replace(
           translate(lower(coalesce(p_texto, '')),
                     'áàäâéèëêíìïîóòöôúùüûñç',
                     'aaaaeeeeiiiioooouuuunc'),
           '\s+', ' ', 'g')
$$;

-- Sin este índice, cada búsqueda recorrería la tabla entera de alimentos
-- de todo el mundo.
create index if not exists idx_saved_foods_normalizado
  on public.saved_foods (public.normalizar_texto(name))
  where archivado_en is null;


-- ---------------------------------------------------------------------
-- 2. Cuántas personas hacen falta para que algo se sugiera
-- ---------------------------------------------------------------------
insert into public.system_settings (clave, valor, descripcion) values
  ('min_personas_alimento', '3'::jsonb,
   'Cuántas personas distintas deben haber creado un alimento para que empiece a sugerirse a los demás.')
on conflict (clave) do nothing;


-- ---------------------------------------------------------------------
-- 3. La búsqueda
--
--    SECURITY DEFINER a propósito: tiene que mirar los alimentos de TODA
--    la gente, y el RLS de saved_foods solo deja ver los propios. Por eso
--    la función devuelve únicamente datos agregados —nombre, unidad y
--    macros— y NUNCA de quién son. No hay forma de saber quién guardó qué.
--
--    Devuelve la mediana de cada macro y la forma de escribir el nombre
--    más repetida.
-- ---------------------------------------------------------------------
create or replace function public.buscar_alimentos(p_texto text, p_limite int default 12)
returns table (
  nombre     text,
  unit       text,
  protein_g  numeric,
  carbs_g    numeric,
  fat_g      numeric,
  personas   int
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_min int;
  v_busca text := public.normalizar_texto(p_texto);
begin
  -- Menos de dos letras devuelve vacío: con una sola, la lista sería ruido
  if length(trim(v_busca)) < 2 then
    return;
  end if;

  select coalesce((valor)::text::int, 3) into v_min
    from public.system_settings where clave = 'min_personas_alimento';

  return query
  select
    mode() within group (order by f.name)                                    as nombre,
    f.unit,
    round(percentile_cont(0.5) within group (order by f.protein_g)::numeric, 1) as protein_g,
    round(percentile_cont(0.5) within group (order by f.carbs_g)::numeric, 1)   as carbs_g,
    round(percentile_cont(0.5) within group (order by f.fat_g)::numeric, 1)     as fat_g,
    count(distinct f.user_id)::int                                           as personas
  from public.saved_foods f
  where f.archivado_en is null
    and public.normalizar_texto(f.name) like '%' || v_busca || '%'
  group by public.normalizar_texto(f.name), f.unit
  having count(distinct f.user_id) >= v_min
  -- Primero lo que más gente tiene; a igualdad, lo que más se usa
  order by count(distinct f.user_id) desc, sum(f.veces_usado) desc
  limit least(greatest(p_limite, 1), 25);
end $$;

revoke execute on function public.buscar_alimentos(text, int) from public;
grant  execute on function public.buscar_alimentos(text, int) to authenticated;


-- ---------------------------------------------------------------------
-- 4. Comprobaciones
-- ---------------------------------------------------------------------
-- La normalización junta lo que debe (las tres deben dar 'avena'):
--   select public.normalizar_texto('Avena'), public.normalizar_texto('  AVENA '),
--          public.normalizar_texto('Aveña');
--
-- Buscar (vacío mientras no haya suficientes personas con ese alimento):
--   select * from public.buscar_alimentos('pollo');
--
-- Cuánto falta para que algo empiece a sugerirse:
--   select public.normalizar_texto(name) alimento, count(distinct user_id) personas
--     from public.saved_foods where archivado_en is null
--    group by 1 order by 2 desc limit 20;
--
-- Y para aflojar o endurecer el umbral:
--   update public.system_settings set valor = '2'::jsonb
--    where clave = 'min_personas_alimento';


-- ============================ 0013_cantidad_de_comidas_viejas.sql ============================

-- =====================================================================
--  ARREGLAR LA CANTIDAD DE LAS COMIDAS ANTERIORES A LA EDICIÓN
--
--  Antes de que la app permitiera editar cuánto se comió, todas las
--  entradas del diario se guardaban con `quantity = 1`, queriendo decir
--  "una porción". Los macros se guardaban ya multiplicados, así que la
--  cifra era correcta y ese 1 no molestaba a nadie.
--
--  Al aparecer la edición, `quantity` pasó a significar "cuánto se comió
--  en su unidad": 124 gramos, 2 piezas. Con ese significado nuevo, las
--  filas viejas dicen "me comí 1 gramo y me aportó 20 g de proteína", y
--  al recalcular una porción de 100 g salían 2000 g de proteína y 13.000
--  calorías. Se vio en pantalla antes de que rompiera nada.
--
--  Esto pone la cantidad que de verdad representaban esas filas. Los
--  macros NO se tocan: siempre estuvieron bien.
--
--  Depende de 0012.
-- =====================================================================

update public.diary_entries
   set quantity = 100
 where quantity = 1
   and unit in ('Gramos', 'Onzas');

-- Las unidades que se cuentan de una en una (pieza, taza, cucharada,
-- servicio) ya estaban bien: ahí `1` sí quería decir una unidad.


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- No debería quedar ninguna entrada en gramos con cantidad 1 (dará 0
-- ahora, y si algún día vuelve a aparecer será porque alguien apuntó de
-- verdad un gramo de algo):
--   select count(*) from public.diary_entries
--    where quantity = 1 and unit in ('Gramos','Onzas');
--
-- Y que las calorías por gramo tengan sentido (nada por encima de ~9):
--   select food_name, quantity, unit, round(calories / nullif(quantity,0), 2) cal_por_unidad
--     from public.diary_entries
--    where unit in ('Gramos','Onzas')
--    order by 4 desc nulls last limit 10;


-- ============================ 0014_planes_de_comida.sql ============================

-- =====================================================================
--  PLANES DE COMIDA
--
--  No todo el mundo quiere contar macros. Para mucha gente —los padres de
--  uno, por ejemplo— lo útil es abrir la app y que le diga qué comer hoy,
--  sin pesar nada ni apuntar nada.
--
--  Un plan lo escribe el entrenador (o el super admin) PARA un cliente.
--  El cliente solo lo lee.
--
--  OJO CON ESTA TABLA. 0002 y 0004 generan las políticas recorriendo
--  listas fijas de nombres, y `planes` no está en ellas: si no se le
--  escriben aquí sus políticas, nace sin RLS y la lee cualquiera con la
--  clave anónima. Por eso van explícitas más abajo, y por eso las comidas
--  van en jsonb en vez de en una tabla hija —una tabla hija tendría el
--  mismo problema—.
--
--  Depende de 0013.
-- =====================================================================

create table if not exists public.planes (
  id          uuid primary key default gen_random_uuid(),

  -- De quién es el plan (el cliente), no quién lo escribió
  user_id     uuid not null references auth.users(id) on delete cascade,
  org_id      uuid references public.organizations(id),

  nombre      text not null default 'Mi plan',
  nota        text,

  -- [{ "momento": "Desayuno", "texto": "2 huevos, pan integral, café" }, …]
  -- El orden del array es el orden en que se muestra.
  comidas     jsonb not null default '[]'::jsonb,

  -- Un solo plan vigente por persona; los anteriores quedan de historial
  activo      boolean not null default true,

  creado_por  uuid references auth.users(id),
  archivado_en  timestamptz,
  archivado_por uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_planes_user on public.planes(user_id) where activo;
create index if not exists idx_planes_org  on public.planes(org_id, user_id);


-- ---------------------------------------------------------------------
--  Los mismos automatismos que el resto de tablas de datos
-- ---------------------------------------------------------------------
drop trigger if exists trg_org_planes on public.planes;
create trigger trg_org_planes
  before insert or update of user_id on public.planes
  for each row execute function public.rellenar_org();

drop trigger if exists trg_tocar_planes on public.planes;
create trigger trg_tocar_planes before update on public.planes
  for each row execute function public.tocar_actualizado();

-- Borrar un plan lo archiva, como todo lo demás desde la 0007
drop trigger if exists trg_archivar_planes on public.planes;
create trigger trg_archivar_planes before delete on public.planes
  for each row execute function public.archivar_en_vez_de_borrar();

-- Y queda registrado quién lo cambió y qué decía antes
drop trigger if exists ztrg_auditoria_planes on public.planes;
create trigger ztrg_auditoria_planes
  after update or delete on public.planes
  for each row execute function public.registrar_auditoria();


-- ---------------------------------------------------------------------
--  Quién ve y quién escribe
--
--  Leer: el dueño del plan, su entrenador y el super admin — que es lo
--  que hace puede_ver().
--
--  Escribir: puede_editar_entreno(), la misma regla que las rutinas. El
--  entrenador SÍ puede escribir el plan de su cliente; es justo el
--  sentido de tener entrenador. Un cliente no puede escribirle el plan a
--  otro, aunque conozca su id.
-- ---------------------------------------------------------------------
alter table public.planes enable row level security;

drop policy if exists "planes: ver" on public.planes;
create policy "planes: ver" on public.planes
  for select using (
    (archivado_en is null or public.ver_archivados())
    and public.org_visible(org_id)
    and public.puede_ver(user_id)
  );

drop policy if exists "planes: crear" on public.planes;
create policy "planes: crear" on public.planes
  for insert with check ( public.puede_editar_entreno(user_id) );

drop policy if exists "planes: actualizar" on public.planes;
create policy "planes: actualizar" on public.planes
  for update using ( public.org_visible(org_id) and public.puede_editar_entreno(user_id) )
             with check ( public.puede_editar_entreno(user_id) );

drop policy if exists "planes: borrar" on public.planes;
create policy "planes: borrar" on public.planes
  for delete using ( public.org_visible(org_id) and public.puede_editar_entreno(user_id) );

grant select, insert, update, delete on public.planes to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- La tabla NO debe quedarse sin RLS (debe dar true):
--   select relrowsecurity from pg_class where relname = 'planes';
--
-- Un cliente no puede escribirle el plan a otro (debe FALLAR):
--   insert into public.planes(user_id, nombre) values ('<otro-cliente>', 'X');
--
-- Y el suyo sí lo ve:
--   select nombre, comidas from public.planes where user_id = auth.uid() and activo;


-- ============================ 0015_uso_del_asistente.sql ============================

-- =====================================================================
--  CUÁNTO USA CADA QUIEN EL ASISTENTE
--
--  Cada consulta al asistente cuesta dinero de verdad, y se paga con una
--  sola clave: la del dueño de la app. Sin un tope, a un solo usuario
--  -o a alguien que consiga un token válido- le basta un bucle para
--  vaciar la cuenta en una noche.
--
--  Esta tabla lleva la cuenta por persona y día. Quien la escribe es la
--  Edge Function con la clave de servicio; desde la API nadie puede
--  tocarla, solo leer lo suyo para ver cuánto le queda.
--
--  Depende de 0014.
-- =====================================================================

create table if not exists public.ia_uso (
  user_id    uuid not null references auth.users(id) on delete cascade,
  dia        date not null default current_date,
  consultas  integer not null default 0,
  ultima_en  timestamptz not null default now(),
  primary key (user_id, dia)
);

-- Para barrer los días viejos sin recorrer la tabla entera
create index if not exists idx_ia_uso_dia on public.ia_uso(dia);


-- ---------------------------------------------------------------------
--  El tope
--
--  Sube uno y dice si se pasó. Va en SECURITY DEFINER porque la llama la
--  Edge Function, y así el tope no depende de que quien llame tenga
--  permisos de escritura sobre la tabla.
--
--  Devuelve las consultas que quedan; si ya no quedan, devuelve -1 y NO
--  suma. Así la función no puede "gastar" una consulta al rechazarla.
-- ---------------------------------------------------------------------
create or replace function public.gastar_consulta_ia(
  usuario uuid,
  tope    integer default 40
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  usadas integer;
begin
  select consultas into usadas
    from public.ia_uso
   where user_id = usuario and dia = current_date
   for update;

  if usadas is null then
    insert into public.ia_uso(user_id, dia, consultas)
    values (usuario, current_date, 1);
    return tope - 1;
  end if;

  if usadas >= tope then
    return -1;                       -- se acabó por hoy; no se suma nada
  end if;

  update public.ia_uso
     set consultas = consultas + 1, ultima_en = now()
   where user_id = usuario and dia = current_date;

  return tope - usadas - 1;
end;
$$;

revoke all on function public.gastar_consulta_ia(uuid, integer) from public, anon, authenticated;


-- ---------------------------------------------------------------------
--  Limpieza: el historial de uso no sirve de nada pasado un mes
-- ---------------------------------------------------------------------
create or replace function public.limpiar_uso_ia()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare borradas integer;
begin
  delete from public.ia_uso where dia < current_date - 30;
  get diagnostics borradas = row_count;
  return borradas;
end;
$$;


-- ---------------------------------------------------------------------
--  Quién ve qué
--
--  Cada quien ve solo su propio consumo, para poder enseñarle "te quedan
--  N consultas hoy". NADIE escribe desde la API: sumar es cosa de la
--  Edge Function, que usa la clave de servicio y se salta RLS. Sin
--  política de insert/update, cualquier intento de escritura falla.
-- ---------------------------------------------------------------------
alter table public.ia_uso enable row level security;

drop policy if exists "ia_uso: ver lo mio" on public.ia_uso;
create policy "ia_uso: ver lo mio" on public.ia_uso
  for select using ( user_id = auth.uid() or public.es_super_admin() );

grant select on public.ia_uso to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Gastar 3 consultas con tope 3: la tercera deja 0 y la cuarta da -1
--   select public.gastar_consulta_ia('<uuid>', 3);  -- 2
--   select public.gastar_consulta_ia('<uuid>', 3);  -- 1
--   select public.gastar_consulta_ia('<uuid>', 3);  -- 0
--   select public.gastar_consulta_ia('<uuid>', 3);  -- -1
--
-- Y que nadie pueda escribirla desde la API (debe FALLAR):
--   insert into public.ia_uso(user_id, consultas) values (auth.uid(), 0);


-- ============================ 0016_permiso_del_tope.sql ============================

-- =====================================================================
--  DEVOLVERLE A LA EDGE FUNCTION EL PERMISO DE CONTAR CONSULTAS
--
--  La 0015 termina con:
--      revoke all on function gastar_consulta_ia(...) from public, anon,
--             authenticated;
--
--  La intención era que ningún usuario pudiera llamarla y regalarse
--  consultas. Eso está bien. El problema es que `service_role` -la
--  identidad con la que la Edge Function habla con la base- no tenía
--  permiso propio: dependía del que Postgres le da a `public` por
--  defecto en toda función nueva. Al quitárselo a `public`, se lo quité
--  también a ella.
--
--  Resultado: la función arrancaba, pedía el tope, la base le decía que
--  no, y devolvía "No se pudo comprobar tu uso" por un camino que NO
--  escribe en el registro. De ahí que el asistente fallara sin dejar ni
--  una línea de error, que fue lo que costó encontrarlo.
--
--  SECURITY DEFINER decide con qué privilegios corre el cuerpo de la
--  función. No exime a quien la llama de tener permiso para llamarla.
--  Son dos cosas distintas y aquí se confundieron.
--
--  Depende de 0015.
-- =====================================================================

grant execute on function public.gastar_consulta_ia(uuid, integer) to service_role;

-- anon y authenticated siguen SIN permiso, que era el objetivo real: el
-- tope solo lo mueve el servidor, nunca el teléfono de nadie.

-- La de limpieza la llamará una tarea programada con la misma identidad.
grant execute on function public.limpiar_uso_ia() to service_role;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- El servidor sí, los usuarios no (debe dar true, false, false):
--   select has_function_privilege('service_role',
--            'public.gastar_consulta_ia(uuid,integer)','execute'),
--          has_function_privilege('authenticated',
--            'public.gastar_consulta_ia(uuid,integer)','execute'),
--          has_function_privilege('anon',
--            'public.gastar_consulta_ia(uuid,integer)','execute');


-- ============================ 0017_poderes_del_super_admin.sql ============================

-- =====================================================================
--  PODERES DEL SUPER ADMIN SOBRE LAS CUENTAS
--
--  Tres cosas:
--    1. Un interruptor de IA por persona.
--    2. Que esos interruptores solo los mueva el super admin -y no el
--       propio interesado, que es el agujero que había-.
--    3. Invitar por correo a gente que todavía no tiene cuenta.
--
--  La suspensión NO se inventa aquí: la 0007 ya trae `estado` con
--  'suspendido' y un trigger que apaga el acceso. Esto solo pone quién
--  puede tocarlo.
--
--  Depende de 0016.
-- =====================================================================

-- ---------------------------------------------------------------------
--  1. Interruptor de IA
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists ia_habilitada boolean not null default true;

comment on column public.profiles.ia_habilitada is
  'Si es false, la Edge Function del asistente rechaza a esta persona. '
  'Sirve para cortarle el gasto a alguien concreto sin suspenderle la cuenta.';


-- ---------------------------------------------------------------------
--  2. Quién mueve los interruptores
--
--  La política de UPDATE de profiles usa puede_editar_propio(), o sea
--  que cada quien puede editar su propia fila. Eso está bien para el
--  nombre o los macros, pero NO para estos tres campos: si alguien puede
--  escribir su propio `activo`, se quita la suspensión solo; si puede
--  escribir `ia_habilitada`, se vuelve a encender la IA que le apagué.
--
--  El trigger de roles (0002) ya protegía `role` de la misma forma.
--  Esto extiende la misma idea a los campos que deciden acceso y gasto.
-- ---------------------------------------------------------------------
create or replace function public.bloquear_cambios_de_cuenta()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if public.es_super_admin() then
    return new;                       -- el super admin manda
  end if;

  -- auth.uid() nulo = contexto de servidor de confianza (una función con
  -- la clave de servicio, un script de mantenimiento). Mismo criterio que
  -- en 0009 para poder nombrar al primer super admin.
  if auth.uid() is null then
    return new;
  end if;

  if new.ia_habilitada is distinct from old.ia_habilitada then
    raise exception 'Solo un super admin puede cambiar el acceso a la IA';
  end if;
  if new.estado is distinct from old.estado then
    raise exception 'Solo un super admin puede cambiar el estado de la cuenta';
  end if;
  if new.activo is distinct from old.activo then
    raise exception 'Solo un super admin puede activar o desactivar una cuenta';
  end if;

  return new;
end $$;

-- Debe correr ANTES que trg_sincronizar_estado (b < s): si alguien no
-- autorizado toca `estado`, se corta aquí y el otro ni llega a apagar
-- `activo`.
drop trigger if exists trg_bloquear_cambios_de_cuenta on public.profiles;
create trigger trg_bloquear_cambios_de_cuenta
  before update on public.profiles
  for each row execute function public.bloquear_cambios_de_cuenta();


-- ---------------------------------------------------------------------
--  3. Invitaciones por correo
--
--  Se apunta el correo con el rol y el entrenador que le tocan. Cuando
--  esa persona se registra, un trigger lo aplica. Si nunca se registra,
--  la fila se queda ahí sin hacer nada.
--
--  OJO: tabla nueva. 0002 y 0004 generan políticas recorriendo listas
--  fijas de nombres y esta no está en ellas, así que van escritas aquí.
--  Sin esto naceria sin RLS y cualquiera leeria los correos.
-- ---------------------------------------------------------------------
create table if not exists public.invitaciones (
  id           uuid primary key default gen_random_uuid(),
  correo       text not null,
  rol          public.app_role not null default 'cliente',
  org_id       uuid references public.organizations(id),
  coach_id     uuid references auth.users(id) on delete set null,
  nota         text,
  invitado_por uuid references auth.users(id),
  creado_en    timestamptz not null default now(),
  aceptada_en  timestamptz,
  aceptada_por uuid references auth.users(id)
);

-- El correo se guarda en minúsculas y sin espacios: "Ana@X.com " y
-- "ana@x.com" son la misma persona, y si no se normaliza aquí la
-- invitación no encontraría a quien se registra.
create or replace function public.normalizar_correo_invitacion()
returns trigger
language plpgsql
as $$
begin
  new.correo := lower(btrim(new.correo));
  return new;
end $$;

drop trigger if exists trg_normalizar_correo on public.invitaciones;
create trigger trg_normalizar_correo
  before insert or update of correo on public.invitaciones
  for each row execute function public.normalizar_correo_invitacion();

-- Una invitación viva por correo. Parcial, como en 0007: si se acepta,
-- se puede volver a invitar al mismo correo más adelante.
create unique index if not exists idx_invitacion_correo_viva
  on public.invitaciones(correo) where aceptada_en is null;


-- Al registrarse, aplicar la invitación que le tocara.
--
-- Va en AFTER INSERT y actualiza la fila, en vez de en BEFORE. Los
-- triggers BEFORE de profiles ya son cuatro y su orden es alfabético;
-- meter uno más ahí obligaría a razonar dónde encaja respecto al rol
-- forzado, la organización y el cupo. Actualizar después evita todo eso
-- al precio de una escritura más.
create or replace function public.aplicar_invitacion()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  inv public.invitaciones%rowtype;
  correo_usuario text;
begin
  select lower(btrim(email)) into correo_usuario
    from auth.users where id = new.id;
  if correo_usuario is null then
    return new;
  end if;

  select * into inv from public.invitaciones
   where correo = correo_usuario and aceptada_en is null
   order by creado_en desc limit 1;
  if not found then
    return new;
  end if;

  update public.profiles
     set role   = inv.rol,
         org_id = coalesce(inv.org_id, org_id)
   where id = new.id;

  if inv.coach_id is not null and inv.rol = 'cliente' then
    insert into public.coach_clientes(coach_id, cliente_id)
    values (inv.coach_id, new.id)
    on conflict do nothing;
  end if;

  update public.invitaciones
     set aceptada_en = now(), aceptada_por = new.id
   where id = inv.id;

  return new;
end $$;

drop trigger if exists ztrg_aplicar_invitacion on public.profiles;
create trigger ztrg_aplicar_invitacion
  after insert on public.profiles
  for each row execute function public.aplicar_invitacion();


-- Solo el super admin ve y crea invitaciones. Son correos de terceros:
-- que un entrenador cualquiera pudiera listarlos seria una fuga.
alter table public.invitaciones enable row level security;

drop policy if exists "invitaciones: solo super admin" on public.invitaciones;
create policy "invitaciones: solo super admin" on public.invitaciones
  for all using ( public.es_super_admin() ) with check ( public.es_super_admin() );

grant select, insert, update, delete on public.invitaciones to authenticated;


-- ---------------------------------------------------------------------
--  4. Acciones del panel
--
--  Mismo patrón que admin_activar() de la 0003: comprobar el rol en la
--  base, actuar, y dejarlo anotado. Se hace por función y no con un
--  UPDATE desde la app para que la bitácora recoja quién y cuándo.
-- ---------------------------------------------------------------------
create or replace function public.admin_ia(p_usuario uuid, p_habilitada boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede cambiar el acceso a la IA';
  end if;

  update public.profiles set ia_habilitada = p_habilitada where id = p_usuario;
  perform public.anotar(
    case when p_habilitada then 'ia_on' else 'ia_off' end, p_usuario, '{}'::jsonb);
end $$;

create or replace function public.admin_estado(p_usuario uuid, p_estado public.estado_cliente)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede cambiar el estado de una cuenta';
  end if;
  if p_usuario = auth.uid() then
    raise exception 'No puedes suspenderte a ti mismo';
  end if;

  -- Suspender apaga el acceso solo (lo hace trg_sincronizar_estado de la
  -- 0007). Reactivar NO lo enciende: eso es deliberado allí, así que hay
  -- que encenderlo aquí a mano o la cuenta quedaría 'activa' pero sin
  -- poder entrar, que es la peor combinación posible.
  update public.profiles
     set estado = p_estado,
         activo = case when p_estado = 'activo' then true else activo end,
         desactivado_en  = case when p_estado = 'activo' then null else desactivado_en end,
         desactivado_por = case when p_estado = 'activo' then null else desactivado_por end
   where id = p_usuario;

  perform public.anotar('estado', p_usuario, jsonb_build_object('estado', p_estado));
end $$;

revoke execute on function public.admin_ia(uuid, boolean)                      from public;
revoke execute on function public.admin_estado(uuid, public.estado_cliente)    from public;
grant  execute on function public.admin_ia(uuid, boolean)                      to authenticated;
grant  execute on function public.admin_estado(uuid, public.estado_cliente)    to authenticated;


-- La búsqueda del panel necesita los campos nuevos para poder pintarlos.
-- Se redefine entera porque cambia el `returns table`.
drop function if exists public.admin_buscar_usuarios(text, int);
create or replace function public.admin_buscar_usuarios(p_texto text default '', p_limite int default 50)
returns table (
  id uuid, nombre text, correo text, rol public.app_role, activo boolean,
  coach text, ultima_actividad date, creado_en timestamptz,
  ia_habilitada boolean, estado public.estado_cliente
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede buscar usuarios';
  end if;

  return query
  select p.id, p.full_name, u.email, p.role, p.activo,
         c.full_name as coach,
         greatest(
           (select max(d.entry_date) from public.diary_entries d where d.user_id = p.id),
           (select max(w.session_date) from public.workout_sessions w where w.user_id = p.id)
         ) as ultima_actividad,
         p.created_at,
         p.ia_habilitada, p.estado
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.coach_clientes cc on cc.cliente_id = p.id and cc.activo
    left join public.profiles c on c.id = cc.coach_id
   where p_texto = ''
      or p.full_name ilike '%' || p_texto || '%'
      or u.email    ilike '%' || p_texto || '%'
   order by p.created_at desc
   limit p_limite;
end $$;

revoke execute on function public.admin_buscar_usuarios(text, int) from public;
grant  execute on function public.admin_buscar_usuarios(text, int) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Un usuario NO puede encenderse la IA (debe FALLAR):
--   update public.profiles set ia_habilitada = true where id = auth.uid();
--
-- Ni quitarse una suspensión (debe FALLAR):
--   update public.profiles set estado = 'activo' where id = auth.uid();
--
-- La tabla de invitaciones no debe quedarse sin RLS (debe dar true):
--   select relrowsecurity from pg_class where relname = 'invitaciones';


-- ============================ 0018_catalogo_de_alimentos.sql ============================

-- =====================================================================
--  CATÁLOGO DE ALIMENTOS (base USDA SR Legacy, en español de México)
--
--  Un catálogo curado: alimentos base, sin marcas, con nombres de aquí.
--  Los datos nutricionales vienen de USDA SR Legacy, que son 7.793
--  alimentos GENÉRICOS -ni una sola marca- y ya trae crudo y cocido como
--  registros distintos. De ahí se selecciona lo que de verdad se come.
--
--  DOS COSAS QUE NO SE HACEN, A PROPÓSITO:
--
--  1. Crudo y cocido NO se convierten. Son filas independientes con sus
--     propios valores. 100 g de arroz crudo y 100 g de arroz cocido no
--     tienen nada que ver -uno absorbió agua- y calcular uno desde el
--     otro es la fuente de error más común en las apps de conteo.
--
--  2. No se guarda "por porción" como dato aparte. Todo va por 100 g,
--     que es como lo publica USDA, y la porción casera se guarda como
--     cuántos gramos pesa. Así solo hay una fuente de verdad y la app
--     multiplica; guardar las dos cosas invita a que se contradigan.
--
--  QUIÉN LO VE:
--     El catálogo entero, solo el super admin. Todos los demás no pueden
--     ni listarlo: lo usan a través de buscar_catalogo(), que devuelve
--     resultados pero no deja descargarse la tabla. Es trabajo de
--     curación y no tiene por qué ser público.
--
--  Depende de 0017.
-- =====================================================================

-- pg_trgm acelera las búsquedas por "contiene" (ver el índice más abajo).
-- Va en un bloque que traga el error a propósito: Supabase la tiene, pero
-- el Postgres en WASM con el que corren las pruebas no. Sin ella todo
-- funciona igual — con mil alimentos, recorrer la tabla entera tarda
-- décimas de milisegundo — así que no vale la pena bloquear por esto.
do $$ begin
  create extension if not exists pg_trgm;
exception when others then
  raise notice 'pg_trgm no disponible; se seguirá sin índice de similitud';
end $$;

do $$ begin
  create type public.estado_alimento as enum ('crudo', 'cocido', 'unico');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.categoria_alimento as enum (
    'carnes', 'aves', 'pescados', 'mariscos', 'huevos', 'lacteos',
    'verduras', 'frutas', 'legumbres', 'cereales', 'pastas', 'arroces',
    'tuberculos', 'semillas', 'frutos_secos', 'aceites', 'grasas',
    'condimentos', 'bebidas', 'harinas', 'panes', 'azucares', 'otros');
exception when duplicate_object then null;
end $$;


create table if not exists public.alimentos_catalogo (
  id            bigint generated always as identity primary key,

  nombre        text not null,
  categoria     public.categoria_alimento not null,
  -- 'unico' para lo que no cambia al cocinarse (un aceite, una manzana).
  -- Obliga a decidirlo en vez de dejarlo en blanco y que la app adivine.
  estado        public.estado_alimento not null default 'unico',

  -- Siempre por 100 g. Ver la nota de arriba sobre por qué solo esto.
  kcal          numeric(6,1) not null check (kcal >= 0),
  proteina      numeric(5,1) not null check (proteina >= 0),
  carbos        numeric(5,1) not null check (carbos  >= 0),
  grasas        numeric(5,1) not null check (grasas  >= 0),

  -- La medida de casa: "1 pieza mediana", "1 taza". Lo que pesa va aparte.
  porcion       text,
  porcion_g     integer check (porcion_g is null or porcion_g > 0),

  -- De dónde salió el dato, para poder auditarlo contra la fuente.
  fdc_id        integer,
  nombre_usda   text,

  activo        boolean not null default true,
  creado_en     timestamptz not null default now(),

  -- El mismo alimento en el mismo estado no se repite.
  unique (nombre, estado)
);

comment on table public.alimentos_catalogo is
  'Catálogo curado de alimentos base. Valores por 100 g, de USDA SR Legacy. '
  'Crudo y cocido son filas independientes: nunca se convierte de uno a otro.';


-- ---------------------------------------------------------------------
--  Búsqueda
--
--  normalizar_texto() viene de la 0012: quita acentos y baja a
--  minúsculas, para que "platano" encuentre "plátano". La columna es
--  generada y va indexada, así que normalizar no cuesta en cada consulta.
--
--  El índice es trigram (pg_trgm) y no de prefijo: quien escribe "pechuga"
--  espera encontrar "Pechuga de pollo", pero quien escribe "pollo"
--  también. Un índice de prefijo solo sirve para lo primero.
-- ---------------------------------------------------------------------
alter table public.alimentos_catalogo
  add column if not exists nombre_norm text
  generated always as (public.normalizar_texto(nombre)) stored;

-- El índice trigram solo si la extensión está. Donde no esté, la búsqueda
-- funciona igual recorriendo la tabla.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_trgm') then
    create index if not exists idx_catalogo_norm
      on public.alimentos_catalogo using gin (nombre_norm gin_trgm_ops);
  end if;
end $$;

create index if not exists idx_catalogo_cat
  on public.alimentos_catalogo(categoria) where activo;


-- ---------------------------------------------------------------------
--  Sinónimos
--
--  Tabla aparte y no una columna con lista dentro: así cada sinónimo se
--  indexa y buscar por él cuesta lo mismo que buscar por el nombre.
--  "papa"→"patata", "elote"→"maíz", "jitomate"→"tomate".
-- ---------------------------------------------------------------------
create table if not exists public.alimentos_sinonimos (
  id          bigint generated always as identity primary key,
  alimento_id bigint not null references public.alimentos_catalogo(id) on delete cascade,
  termino     text not null,
  termino_norm text generated always as (public.normalizar_texto(termino)) stored,
  unique (alimento_id, termino)
);

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_trgm') then
    create index if not exists idx_sinonimos_norm
      on public.alimentos_sinonimos using gin (termino_norm gin_trgm_ops);
  end if;
end $$;


-- ---------------------------------------------------------------------
--  buscar_catalogo(texto)
--
--  La única puerta de entrada para todo el que no sea super admin.
--  Devuelve filas, pero no permite listar la tabla entera: con texto
--  vacío no devuelve nada, y el límite está acotado.
--
--  Ordena por: coincidencia exacta primero, luego los que empiezan por
--  el texto, luego el resto por parecido. Sin eso, buscar "pollo"
--  devolvía antes "Ensalada de pollo" que "Pollo".
-- ---------------------------------------------------------------------
create or replace function public.buscar_catalogo(
  p_texto  text,
  p_limite integer default 25
)
returns table (
  id bigint, nombre text, categoria public.categoria_alimento,
  estado public.estado_alimento, kcal numeric, proteina numeric,
  carbos numeric, grasas numeric, porcion text, porcion_g integer
)
language sql stable security definer set search_path = public, pg_temp
as $$
  with q as (select public.normalizar_texto(coalesce(p_texto, '')) t)
  select distinct on (a.id)
         a.id, a.nombre, a.categoria, a.estado,
         a.kcal, a.proteina, a.carbos, a.grasas, a.porcion, a.porcion_g
    from public.alimentos_catalogo a
    left join public.alimentos_sinonimos s on s.alimento_id = a.id
   cross join q
   where a.activo
     and length(q.t) >= 2
     and (a.nombre_norm like '%' || q.t || '%' or s.termino_norm like '%' || q.t || '%')
   order by a.id,
            (a.nombre_norm = q.t) desc,
            (a.nombre_norm like q.t || '%') desc,
            length(a.nombre)
   limit least(greatest(p_limite, 1), 50);
$$;

revoke execute on function public.buscar_catalogo(text, integer) from public, anon;
grant  execute on function public.buscar_catalogo(text, integer) to authenticated;


-- ---------------------------------------------------------------------
--  Quién ve la tabla
--
--  Solo el super admin. Los demás no tienen política de SELECT, así que
--  para ellos la tabla no existe: solo llegan a los datos por la función
--  de arriba, que devuelve resultados sueltos y nunca el catálogo entero.
-- ---------------------------------------------------------------------
alter table public.alimentos_catalogo  enable row level security;
alter table public.alimentos_sinonimos enable row level security;

drop policy if exists "catalogo: solo super admin" on public.alimentos_catalogo;
create policy "catalogo: solo super admin" on public.alimentos_catalogo
  for all using ( public.es_super_admin() ) with check ( public.es_super_admin() );

drop policy if exists "sinonimos: solo super admin" on public.alimentos_sinonimos;
create policy "sinonimos: solo super admin" on public.alimentos_sinonimos
  for all using ( public.es_super_admin() ) with check ( public.es_super_admin() );

grant select, insert, update, delete on public.alimentos_catalogo  to authenticated;
grant select, insert, update, delete on public.alimentos_sinonimos to authenticated;
grant usage, select on sequence public.alimentos_catalogo_id_seq  to authenticated;
grant usage, select on sequence public.alimentos_sinonimos_id_seq to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Un usuario normal NO puede listar el catálogo (debe dar 0 filas):
--   select count(*) from public.alimentos_catalogo;
--
-- Pero sí buscar:
--   select nombre, kcal from public.buscar_catalogo('pollo');
--
-- Y con texto vacío no se descarga nada (debe dar 0):
--   select count(*) from public.buscar_catalogo('');


-- ============================ 0019_datos_catalogo.sql ============================

-- =====================================================================
--  DATOS DEL CATÁLOGO DE ALIMENTOS
--
--  Generado por supabase/alimentos/resolver.mjs el 2026-11-15.
--  NO editar a mano: se regenera desde curado.mjs + USDA SR Legacy.
--
--  232 alimentos. Los macros son de USDA, por 100 g, sin tocar.
--  Cada fila lleva su fdc_id y la descripción original para poder
--  auditarla contra la fuente.
--
--  Depende de 0018.
-- =====================================================================

insert into public.alimentos_catalogo
  (nombre, categoria, estado, kcal, proteina, carbos, grasas,
   porcion, porcion_g, fdc_id, nombre_usda)
values
  ('Pechuga de pollo', 'aves', 'crudo', 120, 22.5, 0, 2.6, 'oz', 113, 171077, 'Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw'),
  ('Pechuga de pollo', 'aves', 'cocido', 165, 31, 0, 3.6, 'cup, chopped or diced', 140, 171477, 'Chicken, broilers or fryers, breast, meat only, cooked, roasted'),
  ('Pierna de pollo', 'aves', 'cocido', 174, 24.2, 0, 7.8, 'oz', 85, 172380, 'Chicken, broilers or fryers, leg, meat only, cooked, roasted'),
  ('Muslo de pollo', 'aves', 'cocido', 179, 24.8, 0, 8.2, 'oz', 85, 172388, 'Chicken, broilers or fryers, thigh, meat only, cooked, roasted'),
  ('Pollo entero con piel', 'aves', 'cocido', 239, 27.3, 0, 13.6, 'oz', 85, 171450, 'Chicken, broilers or fryers, meat and skin, cooked, roasted'),
  ('Pechuga de pavo', 'aves', 'cocido', 127, 27, 0, 2.1, 'oz', 85, 174519, 'Turkey, breast, from whole bird, meat only, with added solution, roasted'),
  ('Pavo molido', 'aves', 'cocido', 203, 27.4, 0, 10.4, 'oz', 85, 171506, 'Turkey, Ground, cooked'),
  ('Hígado de pollo', 'aves', 'cocido', 167, 24.5, 0.9, 6.5, 'oz', 85, 171061, 'Chicken, liver, all classes, cooked, simmered'),
  ('Carne molida de res 90%', 'carnes', 'crudo', 176, 20, 0, 10, 'oz', 113, 174030, 'Beef, ground, 90% lean meat / 10% fat, raw'),
  ('Carne molida de res 90%', 'carnes', 'cocido', 204, 25.2, 0, 10.7, 'oz', 85, 171793, 'Beef, ground, 90% lean meat / 10% fat, patty, cooked, pan-broiled'),
  ('Carne molida de res 80%', 'carnes', 'cocido', 246, 24, 0, 15.9, 'oz', 85, 171798, 'Beef, ground, 80% lean meat / 20% fat, patty, cooked, pan-broiled'),
  ('Bistec de res', 'carnes', 'cocido', 187, 29.5, 0, 6.7, 'oz', 85, 173118, 'Beef, top sirloin, steak, separable lean only, trimmed to 1/8" fat, choice, cooked, broiled'),
  ('Arrachera', 'carnes', 'cocido', 194, 27.8, 0, 8.3, 'oz', 85, 168611, 'Beef, flank, steak, separable lean only, trimmed to 0" fat, choice, cooked, broiled'),
  ('Filete de res', 'carnes', 'cocido', 206, 29, 0, 9.1, 'oz', 85, 173117, 'Beef, tenderloin, steak, separable lean only, trimmed to 1/8" fat, choice, cooked, broiled'),
  ('Lomo de cerdo', 'carnes', 'crudo', 109, 21, 0, 2.2, 'oz', 113, 168249, 'Pork, fresh, loin, tenderloin, separable lean only, raw'),
  ('Lomo de cerdo', 'carnes', 'cocido', 143, 26.2, 0, 3.5, 'oz', 85, 168250, 'Pork, fresh, loin, tenderloin, separable lean only, cooked, roasted'),
  ('Chuleta de cerdo', 'carnes', 'cocido', 180, 26.8, 0, 7.3, 'chop without refuse (Yield from 1 cooked chop, with refuse, weighing 209g)', 146, 168240, 'Pork, fresh, loin, center loin (chops), bone-in, separable lean only, cooked, broiled'),
  ('Tocino', 'carnes', 'cocido', 548, 35.7, 1.4, 43.3, 'oz', 85, 167914, 'Pork, cured, bacon, cooked, baked'),
  ('Jamón de pierna', 'carnes', 'unico', 107, 16.9, 0.7, 4, 'slice', 13, 173863, 'Ham, sliced, pre-packaged, deli meat (96%fat free, water added)'),
  ('Carne seca', 'carnes', 'unico', 153, 31.1, 2.8, 1.9, 'slices', 28, 170604, 'Beef, cured, dried'),
  ('Chorizo', 'carnes', 'crudo', 296, 13.6, 3.8, 25.1, 'oz', 28, 173859, 'Sausage, pork, chorizo, link or ground, raw'),
  ('Salchicha', 'carnes', 'cocido', 322, 11.7, 2.7, 29.4, 'frankfurter', 48, 174614, 'Frankfurter, beef, heated'),
  ('Jamón de pavo', 'carnes', 'unico', 134, 19.6, 0.9, 5.8, 'cup pieces', 138, 168092, 'Ham, turkey, sliced, extra lean, prepackaged or deli'),
  ('Maciza de cerdo', 'carnes', 'cocido', 233, 26.6, 0, 13.2, 'oz', 85, 168261, 'Pork, fresh, shoulder, (Boston butt), blade (steaks), separable lean only, cooked, braised'),
  ('Hígado de res', 'carnes', 'cocido', 175, 26.5, 5.2, 4.7, 'oz', 85, 168627, 'Beef, variety meats and by-products, liver, cooked, pan-fried'),
  ('Salmón', 'pescados', 'crudo', 208, 20.4, 0, 13.4, 'oz', 85, 175167, 'Fish, salmon, Atlantic, farmed, raw'),
  ('Salmón', 'pescados', 'cocido', 206, 22.1, 0, 12.4, 'oz', 85, 175168, 'Fish, salmon, Atlantic, farmed, cooked, dry heat'),
  ('Atún en agua', 'pescados', 'unico', 116, 25.5, 0, 0.8, 'oz', 85, 171986, 'Fish, tuna, light, canned in water, without salt, drained solids'),
  ('Atún en aceite', 'pescados', 'unico', 198, 29.1, 0, 8.2, 'oz', 85, 174227, 'Fish, tuna, light, canned in oil, without salt, drained solids'),
  ('Tilapia', 'pescados', 'cocido', 128, 26.2, 0, 2.7, 'fillet', 87, 175177, 'Fish, tilapia, cooked, dry heat'),
  ('Mojarra', 'pescados', 'crudo', 96, 20.1, 0, 1.7, 'fillet', 116, 175176, 'Fish, tilapia, raw'),
  ('Bacalao', 'pescados', 'cocido', 105, 22.8, 0, 0.9, 'oz', 85, 171956, 'Fish, cod, Atlantic, cooked, dry heat'),
  ('Huachinango', 'pescados', 'cocido', 128, 26.3, 0, 1.7, 'oz', 85, 173699, 'Fish, snapper, mixed species, cooked, dry heat'),
  ('Sardina en aceite', 'pescados', 'unico', 208, 24.6, 0, 11.5, 'cup, drained', 149, 175139, 'Fish, sardine, Atlantic, canned in oil, drained solids with bone'),
  ('Camarón', 'mariscos', 'crudo', 85, 20.1, 0, 0.5, 'oz', 85, 175179, 'Crustaceans, shrimp, raw'),
  ('Camarón', 'mariscos', 'cocido', 119, 22.8, 1.5, 1.7, 'oz', 85, 171971, 'Crustaceans, shrimp, mixed species, cooked, moist heat (may contain additives to retain moisture)'),
  ('Pulpo', 'mariscos', 'cocido', 164, 29.8, 4.4, 2.1, 'oz', 85, 174249, 'Mollusks, octopus, common, cooked, moist heat'),
  ('Callo de hacha', 'mariscos', 'cocido', 216, 18.1, 10.1, 10.9, 'large', 31, 174221, 'Mollusks, scallop, mixed species, cooked, breaded and fried'),
  ('Almeja', 'mariscos', 'cocido', 148, 25.6, 5.1, 2, 'oz', 85, 171975, 'Mollusks, clam, mixed species, cooked, moist heat'),
  ('Mejillón', 'mariscos', 'cocido', 172, 23.8, 7.4, 4.5, 'oz', 85, 174217, 'Mollusks, mussel, blue, cooked, moist heat'),
  ('Huevo entero', 'huevos', 'crudo', 143, 12.6, 0.7, 9.5, 'large', 50, 171287, 'Egg, whole, raw, fresh'),
  ('Huevo cocido', 'huevos', 'cocido', 155, 12.6, 1.1, 10.6, 'cup, chopped', 136, 173424, 'Egg, whole, cooked, hard-boiled'),
  ('Huevo estrellado', 'huevos', 'cocido', 196, 13.6, 0.8, 14.8, 'large', 46, 173423, 'Egg, whole, cooked, fried'),
  ('Huevo revuelto', 'huevos', 'cocido', 149, 10, 1.6, 11, 'large', 61, 172187, 'Egg, whole, cooked, scrambled'),
  ('Clara de huevo', 'huevos', 'crudo', 52, 10.9, 0.7, 0.2, 'large', 33, 172183, 'Egg, white, raw, fresh'),
  ('Yema de huevo', 'huevos', 'crudo', 322, 15.9, 3.6, 26.5, 'large', 17, 172184, 'Egg, yolk, raw, fresh'),
  ('Leche entera', 'lacteos', 'unico', 61, 3.2, 4.8, 3.3, 'cup', 244, 171265, 'Milk, whole, 3.25% milkfat, with added vitamin D'),
  ('Leche light', 'lacteos', 'unico', 42, 3.4, 5, 1, 'cup', 244, 170872, 'Milk, lowfat, fluid, 1% milkfat, with added vitamin A and vitamin D'),
  ('Leche descremada', 'lacteos', 'unico', 34, 3.4, 5, 0.1, 'cup', 245, 171269, 'Milk, nonfat, fluid, with added vitamin A and vitamin D (fat free or skim)'),
  ('Yogur griego natural', 'lacteos', 'unico', 59, 10.2, 3.6, 0.4, 'container', 170, 170894, 'Yogurt, Greek, plain, nonfat (Includes foods for USDA''s Food Distribution Program)'),
  ('Yogur natural', 'lacteos', 'unico', 63, 5.3, 7, 1.6, 'container (6 oz)', 170, 170886, 'Yogurt, plain, low fat'),
  ('Queso panela', 'lacteos', 'unico', 299, 18.1, 3, 23.8, 'cup, crumbled', 122, 172223, 'Cheese, fresh, queso fresco'),
  ('Queso Oaxaca', 'lacteos', 'unico', 254, 24.3, 2.8, 15.9, 'oz', 28, 170847, 'Cheese, mozzarella, part skim milk'),
  ('Queso Chihuahua', 'lacteos', 'unico', 374, 21.6, 5.6, 29.7, 'cup, diced', 132, 173438, 'Cheese, mexican, queso chihuahua'),
  ('Queso cotija', 'lacteos', 'unico', 366, 20, 4, 30, 'tsp', 5, 170898, 'Cheese, mexican, queso cotija'),
  ('Queso cottage', 'lacteos', 'unico', 72, 12.4, 2.7, 1, 'oz', 113, 173417, 'Cheese, cottage, lowfat, 1% milkfat'),
  ('Queso crema', 'lacteos', 'unico', 350, 6.2, 5.5, 34.4, 'tbsp', 15, 173418, 'Cheese, cream'),
  ('Crema', 'lacteos', 'unico', 292, 2.2, 3, 30.9, 'cup, whipped', 120, 170858, 'Cream, fluid, light whipping'),
  ('Mantequilla', 'grasas', 'unico', 717, 0.9, 0.1, 81.1, 'pat (1" sq, 1/3" high)', 5, 173410, 'Butter, salted'),
  ('Queso fresco', 'lacteos', 'unico', 299, 18.1, 3, 23.8, 'cup, crumbled', 122, 172223, 'Cheese, fresh, queso fresco'),
  ('Queso añejo', 'lacteos', 'unico', 373, 21.4, 4.6, 30, 'cup, crumbled', 132, 172201, 'Cheese, mexican, queso anejo'),
  ('Queso asadero', 'lacteos', 'unico', 356, 22.6, 4.1, 25, 'cup, diced', 132, 173437, 'Cheese, mexican, queso asadero'),
  ('Queso blanco', 'lacteos', 'unico', 310, 20.4, 2.5, 24.3, 'cup, crumbled', 118, 172224, 'Cheese, white, queso blanco'),
  ('Requesón', 'lacteos', 'unico', 138, 11.4, 5.1, 7.9, 'cup', 124, 171248, 'Cheese, ricotta, part skim milk'),
  ('Queso amarillo', 'lacteos', 'unico', 330, 16.9, 8.6, 25.6, 'cup', 113, 171291, 'Cheese food, pasteurized process, American, without added vitamin D'),
  ('Brócoli', 'verduras', 'crudo', 34, 2.8, 6.6, 0.4, 'cup chopped', 91, 170379, 'Broccoli, raw'),
  ('Brócoli', 'verduras', 'cocido', 35, 2.4, 7.2, 0.4, 'cup, chopped', 78, 169967, 'Broccoli, cooked, boiled, drained, without salt'),
  ('Espinaca', 'verduras', 'crudo', 23, 2.9, 3.6, 0.4, 'cup', 30, 168462, 'Spinach, raw'),
  ('Espinaca', 'verduras', 'cocido', 23, 3, 3.8, 0.3, 'cup', 180, 168463, 'Spinach, cooked, boiled, drained, without salt'),
  ('Jitomate', 'verduras', 'crudo', 18, 0.9, 3.9, 0.2, 'cup cherry tomatoes', 149, 170457, 'Tomatoes, red, ripe, raw, year round average'),
  ('Tomate verde', 'verduras', 'crudo', 32, 1, 5.8, 1, 'medium', 34, 168566, 'Tomatillos, raw'),
  ('Cebolla', 'verduras', 'crudo', 40, 1.1, 9.3, 0.1, 'cup, chopped', 160, 170000, 'Onions, raw'),
  ('Chile poblano', 'verduras', 'crudo', 345, 12.4, 51.1, 15.9, 'pepper', 7, 168579, 'Peppers, pasilla, dried'),
  ('Chile jalapeño', 'verduras', 'crudo', 29, 0.9, 6.5, 0.4, 'cup, sliced', 90, 168576, 'Peppers, jalapeno, raw'),
  ('Pimiento morrón', 'verduras', 'crudo', 26, 1, 6, 0.3, 'cup, chopped', 149, 170108, 'Peppers, sweet, red, raw'),
  ('Calabacita', 'verduras', 'crudo', 17, 1.2, 3.1, 0.3, 'cup, chopped', 124, 169291, 'Squash, summer, zucchini, includes skin, raw'),
  ('Zanahoria', 'verduras', 'crudo', 41, 0.9, 9.6, 0.2, 'cup chopped', 128, 170393, 'Carrots, raw'),
  ('Lechuga romana', 'verduras', 'crudo', 17, 1.2, 3.3, 0.3, 'cup shredded', 47, 169247, 'Lettuce, cos or romaine, raw'),
  ('Pepino', 'verduras', 'crudo', 15, 0.7, 3.6, 0.1, 'cup slices', 52, 168409, 'Cucumber, with peel, raw'),
  ('Nopal', 'verduras', 'crudo', 16, 1.3, 3.3, 0.1, 'cup, sliced', 86, 168571, 'Nopales, raw'),
  ('Nopal', 'verduras', 'cocido', 15, 1.4, 3.3, 0.1, 'cup', 149, 169388, 'Nopales, cooked, without salt'),
  ('Chayote', 'verduras', 'crudo', 19, 0.8, 4.5, 0.1, 'cup (1" pieces)', 132, 170402, 'Chayote, fruit, raw'),
  ('Champiñón', 'verduras', 'crudo', 22, 3.1, 3.3, 0.3, 'cup, pieces or slices', 70, 169251, 'Mushrooms, white, raw'),
  ('Ejote', 'verduras', 'cocido', 35, 1.9, 7.9, 0.3, 'cup', 125, 169141, 'Beans, snap, green, cooked, boiled, drained, without salt'),
  ('Elote', 'verduras', 'cocido', 96, 3.4, 21, 1.5, 'ear small (5-1/2" to 6-1/2" long)', 89, 169999, 'Corn, sweet, yellow, cooked, boiled, drained, without salt'),
  ('Coliflor', 'verduras', 'crudo', 25, 1.9, 5, 0.3, 'cup chopped (1/2" pieces)', 107, 169986, 'Cauliflower, raw'),
  ('Apio', 'verduras', 'crudo', 14, 0.7, 3, 0.2, 'cup chopped', 101, 169988, 'Celery, raw'),
  ('Betabel', 'verduras', 'cocido', 44, 1.7, 10, 0.2, 'cup slices', 85, 169146, 'Beets, cooked, boiled, drained'),
  ('Col', 'verduras', 'crudo', 25, 1.3, 5.8, 0.1, 'cup, chopped', 89, 169975, 'Cabbage, raw'),
  ('Acelga', 'verduras', 'crudo', 19, 1.8, 3.7, 0.2, 'cup', 36, 169991, 'Chard, swiss, raw'),
  ('Acelga', 'verduras', 'cocido', 20, 1.9, 4.1, 0.1, 'cup, chopped', 175, 170401, 'Chard, swiss, cooked, boiled, drained, without salt'),
  ('Rábano', 'verduras', 'unico', 16, 0.7, 3.4, 0.1, 'cup slices', 116, 169276, 'Radishes, raw'),
  ('Cilantro', 'verduras', 'unico', 23, 2.1, 3.7, 0.5, 'cup', 4, 169997, 'Coriander (cilantro) leaves, raw'),
  ('Berenjena', 'verduras', 'crudo', 25, 1, 5.9, 0.2, 'cup, cubes', 82, 169228, 'Eggplant, raw'),
  ('Berenjena', 'verduras', 'cocido', 35, 0.8, 8.7, 0.2, 'cup (1" cubes)', 99, 169229, 'Eggplant, cooked, boiled, drained, without salt'),
  ('Poro', 'verduras', 'crudo', 61, 1.5, 14.2, 0.3, 'cup', 89, 169246, 'Leeks, (bulb and lower leaf-portion), raw'),
  ('Chile serrano', 'verduras', 'unico', 32, 1.7, 6.7, 0.4, 'cup, chopped', 105, 169395, 'Peppers, serrano, raw'),
  ('Jícama', 'verduras', 'unico', 38, 0.7, 8.8, 0.1, 'cup slices', 120, 170073, 'Yambean (jicama), raw'),
  ('Espárrago', 'verduras', 'crudo', 20, 2.2, 3.9, 0.1, 'cup', 134, 168389, 'Asparagus, raw'),
  ('Espárrago', 'verduras', 'cocido', 22, 2.4, 4.1, 0.2, 'cup', 90, 168390, 'Asparagus, cooked, boiled, drained'),
  ('Calabaza de castilla', 'verduras', 'crudo', 26, 1, 6.5, 0.1, 'cup (1" cubes)', 116, 168448, 'Pumpkin, raw'),
  ('Chícharo', 'verduras', 'crudo', 81, 5.4, 14.5, 0.4, 'cup', 145, 170419, 'Peas, green, raw'),
  ('Chícharo', 'verduras', 'cocido', 78, 5.2, 14.3, 0.3, 'cup', 80, 170017, 'Peas, green, frozen, cooked, boiled, drained, without salt'),
  ('Plátano', 'frutas', 'unico', 89, 1.1, 22.8, 0.3, 'cup, mashed', 225, 173944, 'Bananas, raw'),
  ('Manzana', 'frutas', 'unico', 57, 0.3, 13.7, 0.1, 'cup, sliced', 109, 168204, 'Apples, raw, gala, with skin (Includes foods for USDA''s Food Distribution Program)'),
  ('Naranja', 'frutas', 'unico', 47, 0.9, 11.8, 0.1, 'cup, sections', 180, 169097, 'Oranges, raw, all commercial varieties'),
  ('Fresa', 'frutas', 'unico', 32, 0.7, 7.7, 0.3, 'cup, halves', 152, 167762, 'Strawberries, raw'),
  ('Papaya', 'frutas', 'unico', 43, 0.5, 10.8, 0.3, 'cup 1" pieces', 145, 169926, 'Papayas, raw'),
  ('Piña', 'frutas', 'unico', 50, 0.5, 13.1, 0.1, 'cup, chunks', 165, 169124, 'Pineapple, raw, all varieties'),
  ('Mango', 'frutas', 'unico', 60, 0.8, 15, 0.4, 'cup pieces', 165, 169910, 'Mangos, raw'),
  ('Sandía', 'frutas', 'unico', 30, 0.6, 7.6, 0.2, 'cup, balls', 154, 167765, 'Watermelon, raw'),
  ('Melón', 'frutas', 'unico', 34, 0.8, 8.2, 0.2, 'cup, balls', 177, 169092, 'Melons, cantaloupe, raw'),
  ('Uva', 'frutas', 'unico', 69, 0.7, 18.1, 0.2, 'cup', 151, 174683, 'Grapes, red or green (European type, such as Thompson seedless), raw'),
  ('Aguacate', 'frutas', 'unico', 160, 2, 8.5, 14.7, 'cup, cubes', 150, 171705, 'Avocados, raw, all commercial varieties'),
  ('Limón', 'frutas', 'unico', 29, 1.1, 9.3, 0.3, 'cup, sections', 212, 167746, 'Lemons, raw, without peel'),
  ('Guayaba', 'frutas', 'unico', 68, 2.6, 14.3, 1, 'cup', 165, 173044, 'Guavas, common, raw'),
  ('Toronja', 'frutas', 'unico', 32, 0.6, 8.1, 0.1, 'cup sections, with juice', 230, 173033, 'Grapefruit, raw, pink and red and white, all areas'),
  ('Durazno en jugo', 'frutas', 'unico', 44, 0.6, 11.6, 0, 'cup', 250, 169930, 'Peaches, canned, juice pack, solids and liquids'),
  ('Pera', 'frutas', 'unico', 57, 0.4, 15.2, 0.1, 'cup, slices', 140, 169118, 'Pears, raw'),
  ('Arándano', 'frutas', 'unico', 57, 0.7, 14.5, 0.3, 'cup', 148, 171711, 'Blueberries, raw'),
  ('Ciruela', 'frutas', 'unico', 46, 0.7, 11.4, 0.3, 'cup, sliced', 165, 169949, 'Plums, raw'),
  ('Kiwi', 'frutas', 'unico', 61, 1.1, 14.7, 0.5, 'cup, sliced', 180, 168153, 'Kiwifruit, green, raw'),
  ('Mandarina', 'frutas', 'unico', 53, 0.8, 13.3, 0.3, 'cup, sections', 195, 169105, 'Tangerines, (mandarin oranges), raw'),
  ('Mamey', 'frutas', 'unico', 124, 1.5, 32.1, 0.5, 'cup 1" pieces', 175, 167760, 'Sapote, mamey, raw'),
  ('Guanábana', 'frutas', 'unico', 66, 1, 16.8, 0.3, 'cup, pulp', 225, 167761, 'Soursop, raw'),
  ('Granada', 'frutas', 'unico', 83, 1.7, 18.7, 1.2, 'cup arils (seed/juice sacs)', 87, 169134, 'Pomegranates, raw'),
  ('Higo', 'frutas', 'unico', 74, 0.8, 19.2, 0.3, 'large (2-1/2" dia)', 64, 173021, 'Figs, raw'),
  ('Zarzamora', 'frutas', 'unico', 43, 1.4, 9.6, 0.5, 'cup', 144, 173946, 'Blackberries, raw'),
  ('Frambuesa', 'frutas', 'unico', 52, 1.2, 11.9, 0.7, 'cup', 123, 167755, 'Raspberries, raw'),
  ('Cereza', 'frutas', 'unico', 63, 1.1, 16, 0.2, 'cup, with pits, yields', 138, 171719, 'Cherries, sweet, raw'),
  ('Tuna', 'frutas', 'unico', 41, 0.7, 9.6, 0.5, 'cup', 149, 167750, 'Prickly pears, raw'),
  ('Ciruela pasa', 'frutas', 'unico', 240, 2.2, 63.9, 0.4, 'cup, pitted', 174, 168162, 'Plums, dried (prunes), uncooked'),
  ('Pasas', 'frutas', 'unico', 301, 3.3, 80, 0.2, 'cup, packed', 165, 168164, 'Raisins, golden, seedless'),
  ('Frijol negro', 'legumbres', 'crudo', 341, 21.6, 62.4, 1.4, 'cup', 194, 173734, 'Beans, black, mature seeds, raw'),
  ('Frijol negro', 'legumbres', 'cocido', 132, 8.9, 23.7, 0.5, 'cup', 172, 173735, 'Beans, black, mature seeds, cooked, boiled, without salt'),
  ('Frijol pinto', 'legumbres', 'cocido', 143, 9, 26.2, 0.7, 'cup', 171, 175200, 'Beans, pinto, mature seeds, cooked, boiled, without salt'),
  ('Lenteja', 'legumbres', 'crudo', 352, 24.6, 63.4, 1.1, 'cup', 192, 172420, 'Lentils, raw'),
  ('Lenteja', 'legumbres', 'cocido', 116, 9, 20.1, 0.4, 'cup', 198, 172421, 'Lentils, mature seeds, cooked, boiled, without salt'),
  ('Garbanzo', 'legumbres', 'cocido', 164, 8.9, 27.4, 2.6, 'cup', 164, 173757, 'Chickpeas (garbanzo beans, bengal gram), mature seeds, cooked, boiled, without salt'),
  ('Haba', 'legumbres', 'cocido', 110, 7.6, 19.7, 0.4, 'cup', 170, 173753, 'Broadbeans (fava beans), mature seeds, cooked, boiled, without salt'),
  ('Soya', 'legumbres', 'cocido', 172, 18.2, 8.4, 9, 'cup', 172, 174299, 'Soybeans, mature seeds, cooked, boiled, with salt'),
  ('Frijoles refritos', 'legumbres', 'unico', 90, 5, 13.6, 2, 'cup', 238, 172438, 'Refried beans, canned, traditional style'),
  ('Avena', 'cereales', 'crudo', 379, 13.2, 67.7, 6.5, 'cup', 81, 173904, 'Cereals, oats, regular and quick, not fortified, dry'),
  ('Avena cocida', 'cereales', 'cocido', 71, 2.5, 12, 1.5, 'cup', 234, 173905, 'Cereals, oats, regular and quick, unenriched, cooked with water (includes boiling and microwaving), without salt'),
  ('Quinoa', 'cereales', 'crudo', 368, 14.1, 64.2, 6.1, 'cup', 170, 168874, 'Quinoa, uncooked'),
  ('Quinoa', 'cereales', 'cocido', 120, 4.4, 21.3, 1.9, 'cup', 185, 168917, 'Quinoa, cooked'),
  ('Amaranto', 'cereales', 'crudo', 371, 13.6, 65.3, 7, 'cup', 193, 170682, 'Amaranth grain, uncooked'),
  ('Granola', 'cereales', 'unico', 489, 13.7, 53.9, 24.3, 'cup', 122, 171646, 'Cereals ready-to-eat, granola, homemade'),
  ('Totopos', 'cereales', 'unico', 472, 7.1, 67.8, 20.7, 'oz', 28, 167558, 'Snacks, tortilla chips, plain, white corn, salted'),
  ('Arroz blanco', 'arroces', 'crudo', 365, 7.1, 80, 0.7, 'cup', 185, 169756, 'Rice, white, long-grain, regular, raw, unenriched'),
  ('Arroz blanco', 'arroces', 'cocido', 130, 2.7, 28.2, 0.3, 'cup', 158, 168935, 'Rice, white, long-grain, regular, cooked, unenriched, with salt'),
  ('Arroz integral', 'arroces', 'crudo', 367, 7.5, 76.3, 3.2, 'cup', 185, 169703, 'Rice, brown, long-grain, raw (Includes foods for USDA''s Food Distribution Program)'),
  ('Arroz integral', 'arroces', 'cocido', 123, 2.7, 25.6, 1, 'cup', 202, 169704, 'Rice, brown, long-grain, cooked (Includes foods for USDA''s Food Distribution Program)'),
  ('Pasta', 'pastas', 'crudo', 371, 13, 74.7, 1.5, 'cup spaghetti', 91, 168927, 'Pasta, dry, unenriched'),
  ('Pasta', 'pastas', 'cocido', 158, 5.8, 30.9, 0.9, 'cup spaghetti not packed', 124, 168928, 'Pasta, cooked, unenriched, without added salt'),
  ('Pasta integral', 'pastas', 'cocido', 149, 6, 30.1, 1.7, 'cup spaghetti not packed', 117, 168910, 'Pasta, whole-wheat, cooked (Includes foods for USDA''s Food Distribution Program)'),
  ('Papa', 'tuberculos', 'crudo', 77, 2.1, 17.5, 0.1, 'cup, diced', 75, 170026, 'Potatoes, flesh and skin, raw'),
  ('Papa cocida', 'tuberculos', 'cocido', 86, 1.7, 20, 0.1, 'cup', 78, 170440, 'Potatoes, boiled, cooked without skin, flesh, without salt'),
  ('Camote', 'tuberculos', 'crudo', 86, 1.6, 20.1, 0.1, 'cup, cubes', 133, 168482, 'Sweet potato, raw, unprepared (Includes foods for USDA''s Food Distribution Program)'),
  ('Camote cocido', 'tuberculos', 'cocido', 76, 1.4, 17.7, 0.1, 'cup, mashed', 328, 168484, 'Sweet potato, cooked, boiled, without skin'),
  ('Yuca', 'tuberculos', 'crudo', 160, 1.4, 38.1, 0.3, 'cup', 206, 169985, 'Cassava, raw'),
  ('Papa a la francesa', 'tuberculos', 'cocido', 168, 2.7, 28.7, 5.2, 'strip', 74, 170118, 'Potatoes, french fried, all types, salt not added in processing, frozen, oven-heated'),
  ('Almendra', 'frutos_secos', 'unico', 579, 21.2, 21.6, 49.9, 'cup, whole', 143, 170567, 'Nuts, almonds'),
  ('Nuez', 'frutos_secos', 'unico', 654, 15.2, 13.7, 65.2, 'cup, chopped', 117, 170187, 'Nuts, walnuts, english'),
  ('Cacahuate', 'frutos_secos', 'unico', 567, 25.8, 16.1, 49.2, 'oz', 28, 172430, 'Peanuts, all types, raw'),
  ('Pistache', 'frutos_secos', 'unico', 560, 20.2, 27.2, 45.3, 'cup', 123, 170184, 'Nuts, pistachio nuts, raw'),
  ('Nuez de la India', 'frutos_secos', 'unico', 553, 18.2, 30.2, 43.9, 'oz', 28, 170162, 'Nuts, cashew nuts, raw'),
  ('Crema de cacahuate', 'frutos_secos', 'unico', 598, 22.2, 22.3, 51.4, 'tbsp', 32, 172470, 'Peanut butter, smooth style, without salt'),
  ('Chía', 'semillas', 'unico', 486, 16.5, 42.1, 30.7, 'oz', 28, 170554, 'Seeds, chia seeds, dried'),
  ('Linaza', 'semillas', 'unico', 534, 18.3, 28.9, 42.2, 'tbsp, whole', 10, 169414, 'Seeds, flaxseed'),
  ('Pepita de calabaza', 'semillas', 'unico', 559, 30.2, 10.7, 49.1, 'cup', 129, 170556, 'Seeds, pumpkin and squash seed kernels, dried'),
  ('Ajonjolí', 'semillas', 'unico', 573, 17.7, 23.5, 49.7, 'cup', 144, 170150, 'Seeds, sesame seeds, whole, dried'),
  ('Semilla de girasol', 'semillas', 'unico', 584, 20.8, 20, 51.5, 'cup, with hulls, edible yield', 46, 170562, 'Seeds, sunflower seed kernels, dried'),
  ('Coco', 'frutos_secos', 'unico', 354, 3.3, 15.2, 33.5, 'cup, shredded', 80, 170169, 'Nuts, coconut meat, raw'),
  ('Aceite de oliva', 'aceites', 'unico', 884, 0, 0, 100, 'tablespoon', 14, 171413, 'Oil, olive, salad or cooking'),
  ('Aceite de aguacate', 'aceites', 'unico', 884, 0, 0, 100, 'tbsp', 14, 173573, 'Oil, avocado'),
  ('Aceite de coco', 'aceites', 'unico', 892, 0, 0, 99.1, 'tbsp', 14, 171412, 'Oil, coconut'),
  ('Aceite vegetal', 'aceites', 'unico', 884, 0, 0, 100, 'tbsp', 14, 172336, 'Oil, canola'),
  ('Manteca de cerdo', 'grasas', 'unico', 902, 0, 0, 100, 'tbsp', 13, 171401, 'Lard'),
  ('Aceitunas', 'grasas', 'unico', 116, 0.8, 6, 10.9, 'tbsp', 8, 169094, 'Olives, ripe, canned (small-extra large)'),
  ('Harina de trigo', 'harinas', 'crudo', 364, 10.3, 76.3, 1, 'cup', 125, 169761, 'Wheat flour, white, all-purpose, unenriched'),
  ('Harina de maíz', 'harinas', 'crudo', 363, 8.5, 76.6, 3.7, 'cup', 114, 169696, 'Corn flour, masa, unenriched, white'),
  ('Harina de avena', 'harinas', 'crudo', 379, 11.4, 77.8, 4.8, 'cup (1 NLEA serving)', 56, 174622, 'Cereals ready-to-eat, QUAKER, Oatmeal Squares'),
  ('Tortilla de maíz', 'panes', 'unico', 222, 5.7, 46.6, 2.5, 'oz', 28, 173241, 'Tortillas, ready-to-bake or -fry, corn, without added salt'),
  ('Tortilla de harina', 'panes', 'unico', 306, 8.2, 49.4, 8, 'tortilla', 48, 175037, 'Tortillas, ready-to-bake or -fry, flour, refrigerated'),
  ('Pan blanco', 'panes', 'unico', 266, 8.9, 49.4, 3.3, 'slice', 29, 174924, 'Bread, white, commercially prepared (includes soft bread crumbs)'),
  ('Pan integral', 'panes', 'unico', 252, 12.5, 42.7, 3.5, 'slice', 32, 172688, 'Bread, whole-wheat, commercially prepared'),
  ('Bolillo', 'panes', 'unico', 293, 9.9, 52.7, 4.3, 'oz', 28, 175031, 'Rolls, hard (includes kaiser)'),
  ('Bolillo (pieza)', 'panes', 'unico', 293, 9.9, 52.7, 4.3, 'oz', 28, 175031, 'Rolls, hard (includes kaiser)'),
  ('Hot cakes', 'panes', 'cocido', 227, 6.4, 28.3, 9.7, 'oz', 28, 175009, 'Pancakes, plain, prepared from recipe'),
  ('Galletas saladas', 'panes', 'unico', 418, 9.5, 74.1, 8.6, 'crackers', 15, 172746, 'Crackers, saltines (includes oyster, soda, soup)'),
  ('Azúcar', 'azucares', 'unico', 387, 0, 100, 0, 'serving packet', 3, 169655, 'Sugars, granulated'),
  ('Miel', 'azucares', 'unico', 304, 0.3, 82.4, 0, 'cup', 339, 169640, 'Honey'),
  ('Piloncillo', 'azucares', 'unico', 380, 0.1, 98.1, 0, 'tsp unpacked', 3, 168833, 'Sugars, brown'),
  ('Chocolate amargo', 'azucares', 'unico', 642, 14.3, 28.4, 52.3, 'oz square Bakers', 29, 167568, 'Baking chocolate, unsweetened, squares'),
  ('Helado de vainilla', 'azucares', 'unico', 207, 3.5, 23.6, 11, 'serving 1/2 cup', 66, 167575, 'Ice creams, vanilla'),
  ('Cajeta', 'azucares', 'unico', 315, 6.8, 55.4, 7.4, 'tbsp', 19, 173461, 'Dulce de Leche'),
  ('Mermelada', 'azucares', 'unico', 278, 0.4, 68.9, 0.1, 'tbsp', 20, 169641, 'Jams and preserves'),
  ('Chocolate con leche', 'azucares', 'unico', 535, 7.7, 59.4, 29.7, 'bar, miniature', 7, 167587, 'Candies, milk chocolate'),
  ('Crema de avellana', 'azucares', 'unico', 539, 5.4, 62.4, 29.7, 'serving 2 TBSP', 37, 168000, 'Chocolate-flavored hazelnut spread'),
  ('Sal', 'condimentos', 'unico', 0, 0, 0, 0, 'tsp', 6, 173468, 'Salt, table'),
  ('Salsa de soya', 'condimentos', 'unico', 53, 8.1, 4.9, 0.6, 'tbsp', 16, 174277, 'Soy sauce made from soy and wheat (shoyu)'),
  ('Vinagre', 'condimentos', 'unico', 18, 0, 0, 0, 'tbsp', 15, 172237, 'Vinegar, distilled'),
  ('Mayonesa', 'condimentos', 'unico', 680, 1, 0.6, 74.9, 'tbsp', 14, 171009, 'Salad dressing, mayonnaise, regular'),
  ('Mostaza', 'condimentos', 'unico', 60, 3.7, 5.8, 3.3, 'tsp or 1 packet', 5, 172234, 'Mustard, prepared, yellow'),
  ('Catsup', 'condimentos', 'unico', 101, 1, 27.4, 0.1, 'tbsp', 17, 168556, 'Catsup'),
  ('Ajo', 'condimentos', 'crudo', 149, 6.4, 33.1, 0.5, 'cup', 136, 169230, 'Garlic, raw'),
  ('Salsa roja', 'condimentos', 'unico', 29, 1.5, 6.6, 0.2, 'tbsp', 36, 174524, 'Sauce, salsa, ready-to-serve'),
  ('Salsa verde', 'condimentos', 'unico', 38, 1.1, 6.4, 0.9, 'Tbsp', 30, 171824, 'Sauce, salsa, verde, ready-to-serve'),
  ('Café negro', 'bebidas', 'unico', 1, 0.1, 0, 0, 'fl oz', 30, 171890, 'Beverages, coffee, brewed, prepared with tap water'),
  ('Té negro', 'bebidas', 'unico', 1, 0, 0.3, 0, 'fl oz', 30, 173227, 'Beverages, tea, black, brewed, prepared with tap water'),
  ('Cerveza', 'bebidas', 'unico', 43, 0.5, 3.6, 0, 'fl oz', 30, 168746, 'Alcoholic beverage, beer, regular, all'),
  ('Cerveza light', 'bebidas', 'unico', 29, 0.2, 1.6, 0, 'fl oz', 30, 168749, 'Alcoholic beverage, beer, light'),
  ('Vino tinto', 'bebidas', 'unico', 85, 0.1, 2.6, 0, 'fl oz', 29, 173190, 'Alcoholic beverage, wine, table, red'),
  ('Vino blanco', 'bebidas', 'unico', 82, 0.1, 2.6, 0, 'fl oz', 29, 174837, 'Alcoholic beverage, wine, table, white'),
  ('Vino rosado', 'bebidas', 'unico', 83, 0.4, 3.8, 0, 'fl oz', 30, 171908, 'Alcoholic beverages, wine, rose'),
  ('Tequila', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Mezcal', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Ron', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Vodka', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Whisky', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Refresco de cola', 'bebidas', 'unico', 42, 0, 10.4, 0.3, 'fl oz', 31, 174852, 'Beverages, carbonated, cola, regular'),
  ('Jugo de naranja', 'bebidas', 'unico', 47, 0.7, 11, 0.2, 'cup', 249, 169099, 'Orange juice, canned, unsweetened'),
  ('Agua mineral', 'bebidas', 'unico', 0, 0, 0, 0, 'fl oz', 30, 171922, 'Beverages, water, bottled, non-carbonated, EVIAN'),
  ('Leche de almendra', 'bebidas', 'unico', 15, 0.4, 1.3, 1, 'cup', 262, 174832, 'Beverages, almond milk, unsweetened, shelf stable'),
  ('Leche de soya', 'bebidas', 'unico', 33, 2.9, 1.7, 1.6, 'cup', 243, 175215, 'Soymilk (all flavors), unsweetened, with added calcium, vitamins A and D'),
  ('Jugo de manzana', 'bebidas', 'unico', 46, 0.1, 11.3, 0.1, 'cup', 248, 173933, 'Apple juice, canned or bottled, unsweetened, without added ascorbic acid'),
  ('Agua de coco', 'bebidas', 'unico', 18, 0.2, 4.2, 0, 'cup', 245, 174831, 'Beverages, Coconut water, ready-to-drink, unsweetened'),
  ('Proteína de suero', 'otros', 'unico', 359, 58.1, 29.1, 1.2, 'scoop', 86, 173177, 'Beverages, Whey protein powder isolate'),
  ('Tofu', 'otros', 'unico', 144, 17.3, 2.8, 8.7, 'cup', 126, 172475, 'Tofu, raw, firm, prepared with calcium sulfate'),
  ('Gelatina', 'otros', 'unico', 335, 85.6, 0, 0.1, 'envelope (1 tbsp)', 7, 169599, 'Gelatins, dry powder, unsweetened'),
  ('Caldo de pollo', 'otros', 'unico', 4, 0.3, 0.3, 0.2, 'cup 8 fl oz', 241, 172924, 'Soup, chicken broth or bouillon, dry, prepared with water')
on conflict (nombre, estado) do update set
  kcal = excluded.kcal, proteina = excluded.proteina,
  carbos = excluded.carbos, grasas = excluded.grasas,
  porcion = excluded.porcion, porcion_g = excluded.porcion_g,
  fdc_id = excluded.fdc_id, nombre_usda = excluded.nombre_usda;


-- Sinónimos. Se resuelven por nombre+estado para no depender de los id,
-- que los asigna la base al insertar.
insert into public.alimentos_sinonimos (alimento_id, termino)
select a.id, v.termino
  from (values
    ('Pechuga de pollo', 'crudo', 'pollo'),
    ('Pechuga de pollo', 'crudo', 'pechuga'),
    ('Pechuga de pollo', 'cocido', 'pollo'),
    ('Pechuga de pollo', 'cocido', 'pechuga'),
    ('Pierna de pollo', 'cocido', 'pollo'),
    ('Muslo de pollo', 'cocido', 'pollo'),
    ('Pollo entero con piel', 'cocido', 'pollo'),
    ('Pechuga de pavo', 'cocido', 'pavo'),
    ('Pavo molido', 'cocido', 'pavo'),
    ('Hígado de pollo', 'cocido', 'higado'),
    ('Hígado de pollo', 'cocido', 'pollo'),
    ('Carne molida de res 90%', 'crudo', 'res'),
    ('Carne molida de res 90%', 'crudo', 'molida'),
    ('Carne molida de res 90%', 'crudo', 'carne molida'),
    ('Carne molida de res 90%', 'cocido', 'res'),
    ('Carne molida de res 90%', 'cocido', 'molida'),
    ('Carne molida de res 80%', 'cocido', 'res'),
    ('Carne molida de res 80%', 'cocido', 'molida'),
    ('Bistec de res', 'cocido', 'res'),
    ('Bistec de res', 'cocido', 'bistec'),
    ('Bistec de res', 'cocido', 'sirloin'),
    ('Arrachera', 'cocido', 'res'),
    ('Arrachera', 'cocido', 'flank'),
    ('Arrachera', 'cocido', 'arrachera'),
    ('Filete de res', 'cocido', 'res'),
    ('Filete de res', 'cocido', 'filete'),
    ('Lomo de cerdo', 'crudo', 'cerdo'),
    ('Lomo de cerdo', 'crudo', 'puerco'),
    ('Lomo de cerdo', 'crudo', 'lomo'),
    ('Lomo de cerdo', 'cocido', 'cerdo'),
    ('Lomo de cerdo', 'cocido', 'puerco'),
    ('Lomo de cerdo', 'cocido', 'lomo'),
    ('Chuleta de cerdo', 'cocido', 'cerdo'),
    ('Chuleta de cerdo', 'cocido', 'puerco'),
    ('Chuleta de cerdo', 'cocido', 'chuleta'),
    ('Tocino', 'cocido', 'tocino'),
    ('Tocino', 'cocido', 'bacon'),
    ('Jamón de pierna', 'unico', 'jamon'),
    ('Carne seca', 'unico', 'machaca'),
    ('Carne seca', 'unico', 'cecina'),
    ('Carne seca', 'unico', 'carne seca'),
    ('Chorizo', 'crudo', 'chorizo'),
    ('Chorizo', 'crudo', 'longaniza'),
    ('Salchicha', 'cocido', 'salchicha'),
    ('Salchicha', 'cocido', 'hot dog'),
    ('Salchicha', 'cocido', 'hotdog'),
    ('Jamón de pavo', 'unico', 'jamon'),
    ('Jamón de pavo', 'unico', 'pavo'),
    ('Maciza de cerdo', 'cocido', 'carnitas'),
    ('Maciza de cerdo', 'cocido', 'maciza'),
    ('Maciza de cerdo', 'cocido', 'cerdo'),
    ('Maciza de cerdo', 'cocido', 'puerco'),
    ('Hígado de res', 'cocido', 'higado'),
    ('Hígado de res', 'cocido', 'res'),
    ('Salmón', 'crudo', 'salmon'),
    ('Salmón', 'cocido', 'salmon'),
    ('Atún en agua', 'unico', 'atun'),
    ('Atún en agua', 'unico', 'lata'),
    ('Atún en aceite', 'unico', 'atun'),
    ('Atún en aceite', 'unico', 'lata'),
    ('Tilapia', 'cocido', 'tilapia'),
    ('Tilapia', 'cocido', 'mojarra'),
    ('Mojarra', 'crudo', 'tilapia'),
    ('Mojarra', 'crudo', 'mojarra'),
    ('Bacalao', 'cocido', 'bacalao'),
    ('Huachinango', 'cocido', 'huachinango'),
    ('Huachinango', 'cocido', 'pargo'),
    ('Sardina en aceite', 'unico', 'sardina'),
    ('Camarón', 'crudo', 'camaron'),
    ('Camarón', 'cocido', 'camaron'),
    ('Pulpo', 'cocido', 'pulpo'),
    ('Callo de hacha', 'cocido', 'callo'),
    ('Callo de hacha', 'cocido', 'scallop'),
    ('Almeja', 'cocido', 'almeja'),
    ('Mejillón', 'cocido', 'mejillon'),
    ('Huevo entero', 'crudo', 'huevo'),
    ('Huevo entero', 'crudo', 'blanquillo'),
    ('Huevo cocido', 'cocido', 'huevo'),
    ('Huevo cocido', 'cocido', 'duro'),
    ('Huevo estrellado', 'cocido', 'huevo'),
    ('Huevo estrellado', 'cocido', 'frito'),
    ('Huevo revuelto', 'cocido', 'huevo'),
    ('Huevo revuelto', 'cocido', 'revuelto'),
    ('Clara de huevo', 'crudo', 'clara'),
    ('Yema de huevo', 'crudo', 'yema'),
    ('Leche entera', 'unico', 'leche'),
    ('Leche light', 'unico', 'leche'),
    ('Leche light', 'unico', 'descremada'),
    ('Leche descremada', 'unico', 'leche'),
    ('Yogur griego natural', 'unico', 'yogur'),
    ('Yogur griego natural', 'unico', 'yoghurt'),
    ('Yogur griego natural', 'unico', 'griego'),
    ('Yogur natural', 'unico', 'yogur'),
    ('Yogur natural', 'unico', 'yoghurt'),
    ('Queso panela', 'unico', 'queso'),
    ('Queso panela', 'unico', 'panela'),
    ('Queso panela', 'unico', 'fresco'),
    ('Queso Oaxaca', 'unico', 'queso'),
    ('Queso Oaxaca', 'unico', 'oaxaca'),
    ('Queso Oaxaca', 'unico', 'quesillo'),
    ('Queso Chihuahua', 'unico', 'queso'),
    ('Queso Chihuahua', 'unico', 'chihuahua'),
    ('Queso Chihuahua', 'unico', 'menonita'),
    ('Queso cotija', 'unico', 'queso'),
    ('Queso cotija', 'unico', 'cotija'),
    ('Queso cotija', 'unico', 'anejo'),
    ('Queso cottage', 'unico', 'queso'),
    ('Queso cottage', 'unico', 'cottage'),
    ('Queso cottage', 'unico', 'requeson'),
    ('Queso crema', 'unico', 'queso'),
    ('Queso crema', 'unico', 'philadelphia'),
    ('Crema', 'unico', 'crema'),
    ('Mantequilla', 'unico', 'mantequilla'),
    ('Queso fresco', 'unico', 'queso'),
    ('Queso fresco', 'unico', 'fresco'),
    ('Queso fresco', 'unico', 'ranchero'),
    ('Queso añejo', 'unico', 'queso'),
    ('Queso añejo', 'unico', 'anejo'),
    ('Queso asadero', 'unico', 'queso'),
    ('Queso asadero', 'unico', 'asadero'),
    ('Queso blanco', 'unico', 'queso'),
    ('Queso blanco', 'unico', 'blanco'),
    ('Requesón', 'unico', 'requeson'),
    ('Requesón', 'unico', 'ricotta'),
    ('Queso amarillo', 'unico', 'queso'),
    ('Queso amarillo', 'unico', 'amarillo'),
    ('Queso amarillo', 'unico', 'americano'),
    ('Brócoli', 'crudo', 'brocoli'),
    ('Brócoli', 'cocido', 'brocoli'),
    ('Espinaca', 'crudo', 'espinaca'),
    ('Espinaca', 'cocido', 'espinaca'),
    ('Jitomate', 'crudo', 'tomate'),
    ('Jitomate', 'crudo', 'jitomate'),
    ('Tomate verde', 'crudo', 'tomatillo'),
    ('Tomate verde', 'crudo', 'tomate verde'),
    ('Cebolla', 'crudo', 'cebolla'),
    ('Chile poblano', 'crudo', 'chile'),
    ('Chile poblano', 'crudo', 'poblano'),
    ('Chile jalapeño', 'crudo', 'chile'),
    ('Chile jalapeño', 'crudo', 'jalapeno'),
    ('Pimiento morrón', 'crudo', 'pimiento'),
    ('Pimiento morrón', 'crudo', 'morron'),
    ('Calabacita', 'crudo', 'calabacita'),
    ('Calabacita', 'crudo', 'calabaza'),
    ('Calabacita', 'crudo', 'zucchini'),
    ('Zanahoria', 'crudo', 'zanahoria'),
    ('Lechuga romana', 'crudo', 'lechuga'),
    ('Lechuga romana', 'crudo', 'romana'),
    ('Pepino', 'crudo', 'pepino'),
    ('Nopal', 'crudo', 'nopal'),
    ('Nopal', 'crudo', 'nopales'),
    ('Nopal', 'cocido', 'nopal'),
    ('Nopal', 'cocido', 'nopales'),
    ('Chayote', 'crudo', 'chayote'),
    ('Champiñón', 'crudo', 'champinon'),
    ('Champiñón', 'crudo', 'hongo'),
    ('Champiñón', 'crudo', 'seta'),
    ('Ejote', 'cocido', 'ejote'),
    ('Ejote', 'cocido', 'judia'),
    ('Elote', 'cocido', 'elote'),
    ('Elote', 'cocido', 'maiz'),
    ('Elote', 'cocido', 'choclo'),
    ('Coliflor', 'crudo', 'coliflor'),
    ('Apio', 'crudo', 'apio'),
    ('Betabel', 'cocido', 'betabel'),
    ('Betabel', 'cocido', 'remolacha'),
    ('Col', 'crudo', 'col'),
    ('Col', 'crudo', 'repollo'),
    ('Acelga', 'crudo', 'acelga'),
    ('Acelga', 'cocido', 'acelga'),
    ('Rábano', 'unico', 'rabano'),
    ('Cilantro', 'unico', 'cilantro'),
    ('Berenjena', 'crudo', 'berenjena'),
    ('Berenjena', 'cocido', 'berenjena'),
    ('Poro', 'crudo', 'poro'),
    ('Poro', 'crudo', 'puerro'),
    ('Chile serrano', 'unico', 'chile'),
    ('Chile serrano', 'unico', 'serrano'),
    ('Jícama', 'unico', 'jicama'),
    ('Espárrago', 'crudo', 'esparrago'),
    ('Espárrago', 'cocido', 'esparrago'),
    ('Calabaza de castilla', 'crudo', 'calabaza'),
    ('Calabaza de castilla', 'crudo', 'castilla'),
    ('Chícharo', 'crudo', 'chicharo'),
    ('Chícharo', 'crudo', 'guisante'),
    ('Chícharo', 'cocido', 'chicharo'),
    ('Chícharo', 'cocido', 'guisante'),
    ('Plátano', 'unico', 'platano'),
    ('Plátano', 'unico', 'banana'),
    ('Plátano', 'unico', 'banano'),
    ('Manzana', 'unico', 'manzana'),
    ('Naranja', 'unico', 'naranja'),
    ('Fresa', 'unico', 'fresa'),
    ('Fresa', 'unico', 'frutilla'),
    ('Papaya', 'unico', 'papaya'),
    ('Piña', 'unico', 'pina'),
    ('Piña', 'unico', 'ananas'),
    ('Mango', 'unico', 'mango'),
    ('Sandía', 'unico', 'sandia'),
    ('Melón', 'unico', 'melon'),
    ('Uva', 'unico', 'uva'),
    ('Aguacate', 'unico', 'aguacate'),
    ('Aguacate', 'unico', 'palta'),
    ('Limón', 'unico', 'limon'),
    ('Limón', 'unico', 'lima'),
    ('Guayaba', 'unico', 'guayaba'),
    ('Toronja', 'unico', 'toronja'),
    ('Toronja', 'unico', 'pomelo'),
    ('Durazno en jugo', 'unico', 'durazno'),
    ('Durazno en jugo', 'unico', 'melocoton'),
    ('Pera', 'unico', 'pera'),
    ('Arándano', 'unico', 'arandano'),
    ('Arándano', 'unico', 'blueberry'),
    ('Ciruela', 'unico', 'ciruela'),
    ('Kiwi', 'unico', 'kiwi'),
    ('Mandarina', 'unico', 'mandarina'),
    ('Mamey', 'unico', 'mamey'),
    ('Mamey', 'unico', 'zapote'),
    ('Guanábana', 'unico', 'guanabana'),
    ('Granada', 'unico', 'granada'),
    ('Higo', 'unico', 'higo'),
    ('Zarzamora', 'unico', 'zarzamora'),
    ('Zarzamora', 'unico', 'mora'),
    ('Frambuesa', 'unico', 'frambuesa'),
    ('Cereza', 'unico', 'cereza'),
    ('Tuna', 'unico', 'tuna'),
    ('Tuna', 'unico', 'nopal'),
    ('Ciruela pasa', 'unico', 'ciruela'),
    ('Ciruela pasa', 'unico', 'pasa'),
    ('Pasas', 'unico', 'pasas'),
    ('Pasas', 'unico', 'uva pasa'),
    ('Frijol negro', 'crudo', 'frijol'),
    ('Frijol negro', 'crudo', 'frijoles'),
    ('Frijol negro', 'cocido', 'frijol'),
    ('Frijol negro', 'cocido', 'frijoles'),
    ('Frijol pinto', 'cocido', 'frijol'),
    ('Frijol pinto', 'cocido', 'frijoles'),
    ('Frijol pinto', 'cocido', 'bayo'),
    ('Lenteja', 'crudo', 'lenteja'),
    ('Lenteja', 'cocido', 'lenteja'),
    ('Garbanzo', 'cocido', 'garbanzo'),
    ('Haba', 'cocido', 'haba'),
    ('Haba', 'cocido', 'fava'),
    ('Soya', 'cocido', 'soya'),
    ('Soya', 'cocido', 'soja'),
    ('Frijoles refritos', 'unico', 'frijol'),
    ('Frijoles refritos', 'unico', 'frijoles'),
    ('Frijoles refritos', 'unico', 'refritos'),
    ('Avena', 'crudo', 'avena'),
    ('Avena', 'crudo', 'hojuelas'),
    ('Avena cocida', 'cocido', 'avena'),
    ('Avena cocida', 'cocido', 'atole'),
    ('Quinoa', 'crudo', 'quinoa'),
    ('Quinoa', 'crudo', 'quinua'),
    ('Quinoa', 'cocido', 'quinoa'),
    ('Quinoa', 'cocido', 'quinua'),
    ('Amaranto', 'crudo', 'amaranto'),
    ('Amaranto', 'crudo', 'alegria'),
    ('Granola', 'unico', 'granola'),
    ('Totopos', 'unico', 'totopos'),
    ('Totopos', 'unico', 'tostada'),
    ('Totopos', 'unico', 'nachos'),
    ('Arroz blanco', 'crudo', 'arroz'),
    ('Arroz blanco', 'cocido', 'arroz'),
    ('Arroz integral', 'crudo', 'arroz'),
    ('Arroz integral', 'crudo', 'integral'),
    ('Arroz integral', 'cocido', 'arroz'),
    ('Arroz integral', 'cocido', 'integral'),
    ('Pasta', 'crudo', 'pasta'),
    ('Pasta', 'crudo', 'espagueti'),
    ('Pasta', 'crudo', 'spaghetti'),
    ('Pasta', 'crudo', 'fideo'),
    ('Pasta', 'cocido', 'pasta'),
    ('Pasta', 'cocido', 'espagueti'),
    ('Pasta', 'cocido', 'spaghetti'),
    ('Pasta', 'cocido', 'fideo'),
    ('Pasta integral', 'cocido', 'pasta'),
    ('Pasta integral', 'cocido', 'integral'),
    ('Papa', 'crudo', 'papa'),
    ('Papa', 'crudo', 'patata'),
    ('Papa cocida', 'cocido', 'papa'),
    ('Papa cocida', 'cocido', 'patata'),
    ('Camote', 'crudo', 'camote'),
    ('Camote', 'crudo', 'batata'),
    ('Camote', 'crudo', 'boniato'),
    ('Camote cocido', 'cocido', 'camote'),
    ('Camote cocido', 'cocido', 'batata'),
    ('Yuca', 'crudo', 'yuca'),
    ('Yuca', 'crudo', 'mandioca'),
    ('Papa a la francesa', 'cocido', 'papa'),
    ('Papa a la francesa', 'cocido', 'papas'),
    ('Papa a la francesa', 'cocido', 'frita'),
    ('Papa a la francesa', 'cocido', 'francesa'),
    ('Almendra', 'unico', 'almendra'),
    ('Nuez', 'unico', 'nuez'),
    ('Nuez', 'unico', 'nogal'),
    ('Cacahuate', 'unico', 'cacahuate'),
    ('Cacahuate', 'unico', 'mani'),
    ('Pistache', 'unico', 'pistache'),
    ('Pistache', 'unico', 'pistacho'),
    ('Nuez de la India', 'unico', 'nuez de la india'),
    ('Nuez de la India', 'unico', 'cashew'),
    ('Nuez de la India', 'unico', 'maranon'),
    ('Crema de cacahuate', 'unico', 'crema de cacahuate'),
    ('Crema de cacahuate', 'unico', 'mantequilla de mani'),
    ('Chía', 'unico', 'chia'),
    ('Linaza', 'unico', 'linaza'),
    ('Linaza', 'unico', 'lino'),
    ('Pepita de calabaza', 'unico', 'pepita'),
    ('Pepita de calabaza', 'unico', 'calabaza'),
    ('Ajonjolí', 'unico', 'ajonjoli'),
    ('Ajonjolí', 'unico', 'sesamo'),
    ('Semilla de girasol', 'unico', 'girasol'),
    ('Semilla de girasol', 'unico', 'pipa'),
    ('Coco', 'unico', 'coco'),
    ('Aceite de oliva', 'unico', 'aceite'),
    ('Aceite de oliva', 'unico', 'oliva'),
    ('Aceite de aguacate', 'unico', 'aceite'),
    ('Aceite de aguacate', 'unico', 'aguacate'),
    ('Aceite de coco', 'unico', 'aceite'),
    ('Aceite de coco', 'unico', 'coco'),
    ('Aceite vegetal', 'unico', 'aceite'),
    ('Aceite vegetal', 'unico', 'canola'),
    ('Aceite vegetal', 'unico', 'vegetal'),
    ('Manteca de cerdo', 'unico', 'manteca'),
    ('Aceitunas', 'unico', 'aceituna'),
    ('Aceitunas', 'unico', 'aceitunas'),
    ('Harina de trigo', 'crudo', 'harina'),
    ('Harina de trigo', 'crudo', 'trigo'),
    ('Harina de maíz', 'crudo', 'harina'),
    ('Harina de maíz', 'crudo', 'maiz'),
    ('Harina de maíz', 'crudo', 'masa'),
    ('Harina de maíz', 'crudo', 'maseca'),
    ('Harina de avena', 'crudo', 'harina'),
    ('Harina de avena', 'crudo', 'avena'),
    ('Tortilla de maíz', 'unico', 'tortilla'),
    ('Tortilla de maíz', 'unico', 'maiz'),
    ('Tortilla de harina', 'unico', 'tortilla'),
    ('Tortilla de harina', 'unico', 'harina'),
    ('Pan blanco', 'unico', 'pan'),
    ('Pan blanco', 'unico', 'bolillo'),
    ('Pan integral', 'unico', 'pan'),
    ('Pan integral', 'unico', 'integral'),
    ('Bolillo', 'unico', 'bolillo'),
    ('Bolillo', 'unico', 'telera'),
    ('Bolillo', 'unico', 'pan'),
    ('Bolillo (pieza)', 'unico', 'bolillo'),
    ('Bolillo (pieza)', 'unico', 'telera'),
    ('Bolillo (pieza)', 'unico', 'pan'),
    ('Bolillo (pieza)', 'unico', 'pieza'),
    ('Hot cakes', 'cocido', 'hot cakes'),
    ('Hot cakes', 'cocido', 'hotcakes'),
    ('Hot cakes', 'cocido', 'panqueque'),
    ('Galletas saladas', 'unico', 'galleta'),
    ('Galletas saladas', 'unico', 'galletas'),
    ('Galletas saladas', 'unico', 'saladas'),
    ('Azúcar', 'unico', 'azucar'),
    ('Miel', 'unico', 'miel'),
    ('Piloncillo', 'unico', 'piloncillo'),
    ('Piloncillo', 'unico', 'panela'),
    ('Piloncillo', 'unico', 'azucar morena'),
    ('Chocolate amargo', 'unico', 'chocolate'),
    ('Chocolate amargo', 'unico', 'cacao'),
    ('Helado de vainilla', 'unico', 'helado'),
    ('Helado de vainilla', 'unico', 'nieve'),
    ('Cajeta', 'unico', 'cajeta'),
    ('Cajeta', 'unico', 'dulce de leche'),
    ('Mermelada', 'unico', 'mermelada'),
    ('Chocolate con leche', 'unico', 'chocolate'),
    ('Crema de avellana', 'unico', 'avellana'),
    ('Crema de avellana', 'unico', 'nutella'),
    ('Crema de avellana', 'unico', 'untable'),
    ('Sal', 'unico', 'sal'),
    ('Salsa de soya', 'unico', 'soya'),
    ('Salsa de soya', 'unico', 'soja'),
    ('Salsa de soya', 'unico', 'salsa'),
    ('Vinagre', 'unico', 'vinagre'),
    ('Mayonesa', 'unico', 'mayonesa'),
    ('Mostaza', 'unico', 'mostaza'),
    ('Catsup', 'unico', 'catsup'),
    ('Catsup', 'unico', 'ketchup'),
    ('Catsup', 'unico', 'salsa de tomate'),
    ('Ajo', 'crudo', 'ajo'),
    ('Salsa roja', 'unico', 'salsa'),
    ('Salsa roja', 'unico', 'roja'),
    ('Salsa roja', 'unico', 'picante'),
    ('Salsa verde', 'unico', 'salsa'),
    ('Salsa verde', 'unico', 'verde'),
    ('Salsa verde', 'unico', 'picante'),
    ('Café negro', 'unico', 'cafe'),
    ('Té negro', 'unico', 'te'),
    ('Cerveza', 'unico', 'cerveza'),
    ('Cerveza light', 'unico', 'cerveza light'),
    ('Cerveza light', 'unico', 'light'),
    ('Vino tinto', 'unico', 'vino'),
    ('Vino tinto', 'unico', 'tinto'),
    ('Vino blanco', 'unico', 'vino'),
    ('Vino blanco', 'unico', 'blanco'),
    ('Vino rosado', 'unico', 'vino'),
    ('Vino rosado', 'unico', 'rosado'),
    ('Tequila', 'unico', 'tequila'),
    ('Mezcal', 'unico', 'mezcal'),
    ('Ron', 'unico', 'ron'),
    ('Vodka', 'unico', 'vodka'),
    ('Whisky', 'unico', 'whisky'),
    ('Whisky', 'unico', 'whiskey'),
    ('Refresco de cola', 'unico', 'refresco'),
    ('Refresco de cola', 'unico', 'coca'),
    ('Refresco de cola', 'unico', 'soda'),
    ('Jugo de naranja', 'unico', 'jugo'),
    ('Jugo de naranja', 'unico', 'naranja'),
    ('Agua mineral', 'unico', 'agua'),
    ('Leche de almendra', 'unico', 'leche'),
    ('Leche de almendra', 'unico', 'almendra'),
    ('Leche de almendra', 'unico', 'vegetal'),
    ('Leche de soya', 'unico', 'leche'),
    ('Leche de soya', 'unico', 'soya'),
    ('Leche de soya', 'unico', 'vegetal'),
    ('Jugo de manzana', 'unico', 'jugo'),
    ('Jugo de manzana', 'unico', 'manzana'),
    ('Agua de coco', 'unico', 'agua'),
    ('Agua de coco', 'unico', 'coco'),
    ('Proteína de suero', 'unico', 'proteina'),
    ('Proteína de suero', 'unico', 'whey'),
    ('Proteína de suero', 'unico', 'suero'),
    ('Tofu', 'unico', 'tofu'),
    ('Gelatina', 'unico', 'gelatina'),
    ('Gelatina', 'unico', 'grenetina'),
    ('Caldo de pollo', 'unico', 'caldo'),
    ('Caldo de pollo', 'unico', 'consome'),
    ('Caldo de pollo', 'unico', 'pollo')
       ) as v(nombre, estado, termino)
  join public.alimentos_catalogo a
    on a.nombre = v.nombre and a.estado::text = v.estado
on conflict (alimento_id, termino) do nothing;

-- EL ALCOHOL NO SE EMITE AQUÍ, Y ES LA TERCERA VEZ QUE PASA LO MISMO.
--
-- Su columna la crea la 0073 y esta migración es la 0019: cualquier
-- cosa que la mencione revienta con «column "alcohol" does not exist»,
-- igual que pasó al intentar meter `unidad` y `pieza_g`.
--
-- Esta migración es la PRIMERA que toca el catálogo. Todo lo que no
-- existía ya en la 0018 tiene que ponerlo una migración posterior, y es
-- lo que hacen la 0023 con el peso del huevo, la 0072 con el del
-- bolillo y la 0073 con el alcohol de la cerveza.
--
-- `extraer.mjs` SÍ saca el alcohol de USDA —nutriente 1018, 73 de los
-- 7.793 lo traen— y lo deja en el volcado. Está ahí para el día que
-- haga falta, y para que el número no tenga que teclearlo nadie:
-- Cerveza 3.9 g, Cerveza light 3.1 g, Vino tinto 10.6 g, Vino blanco 10.3 g, Vino rosado 9.6 g, Tequila 33.4 g, Mezcal 33.4 g, Ron 33.4 g, Vodka 33.4 g, Whisky 33.4 g.

-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Cuántos quedaron y de qué tipo:
--   select categoria, estado, count(*) from public.alimentos_catalogo
--    group by 1,2 order by 1,2;
--
-- Que ninguno tenga macros imposibles (debe dar 0 filas):
--
--   El tope eran 900 y NUNCA daba cero: la manteca de cerdo son 902 kcal
--   por 100 g, que es lo que pesa una grasa pura, y salía marcada desde
--   el primer día. Una comprobación que siempre enseña la misma fila no
--   la mira nadie.
--
--   select nombre, kcal, proteina, carbos, grasas
--     from public.alimentos_catalogo
--    where kcal > 920 or proteina > 100 or carbos > 100 or grasas > 100;



-- ============================ 0020_condiciones_de_salud.sql ============================

-- ---------------------------------------------------------------------
--  CONDICIONES DE SALUD
--
--  Para qué: una persona con diabetes, hipertensión o embarazo no debería
--  recibir las mismas calorías que calcula la fórmula a secas. Guardarlo
--  permite ajustar el objetivo y, sobre todo, avisar de lo que la app NO
--  puede decidir por nadie.
--
--  DÓNDE ESTÁ EL LÍMITE. Esto no convierte la app en consejo médico y no
--  debe presentarse así. La fórmula (Mifflin-St Jeor) sigue mandando y el
--  suelo de seguridad -nunca por debajo del metabolismo basal ni de 1200
--  calorías- se aplica igual, tenga la condición que tenga. Lo que la
--  condición cambia es el margen del ajuste y el aviso que se enseña.
--
--  Por qué una lista cerrada y no texto libre: sobre una lista se puede
--  razonar (ajustar, avisar, medir cuánta gente hay de cada tipo). Sobre
--  texto libre no. El texto libre existe aparte, para lo que no encaje, y
--  NO se usa para calcular nada.
--
--  Privacidad: esto es dato de salud. Lo protegen las mismas políticas RLS
--  de `profiles` que ya existen -cada quien ve lo suyo, el entrenador ve a
--  los suyos-. No se añade ninguna vista nueva que lo exponga.
-- ---------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'condicion_salud') then
    create type public.condicion_salud as enum (
      'diabetes_1',
      'diabetes_2',
      'prediabetes',
      'hipertension',
      'colesterol_alto',
      'hipotiroidismo',
      'higado_graso',
      'enfermedad_renal',
      'celiaquia',
      'embarazo',
      'lactancia'
    );
  end if;
end $$;

alter table public.profiles
  add column if not exists condiciones public.condicion_salud[] not null default '{}',
  -- Para lo que no está en la lista. Se enseña a quien corresponda, pero
  -- no entra en ningún cálculo: no hay forma honesta de razonar sobre
  -- texto libre sin inventarse lo que dice.
  add column if not exists nota_salud text
    check (nota_salud is null or length(nota_salud) <= 300);

-- Sin duplicados en el array: 'diabetes_2' dos veces no significa nada y
-- complicaría cualquier cuenta que se haga después.
--
-- Va en una función y no directo en el CHECK porque PostgreSQL no admite
-- subconsultas dentro de una restricción. Marcarla `immutable` es correcto
-- y necesario: solo depende de lo que se le pasa.
create or replace function public.sin_condiciones_repetidas(a public.condicion_salud[])
returns boolean
language sql immutable
as $$
  select a is null
      or cardinality(a) = cardinality(array(select distinct unnest(a)))
$$;

alter table public.profiles
  drop constraint if exists profiles_condiciones_sin_repetir;
alter table public.profiles
  add constraint profiles_condiciones_sin_repetir
  check (public.sin_condiciones_repetidas(condiciones));

-- Los dos tipos de diabetes a la vez no existen: es uno u otro. Se rechaza
-- en la base y no solo en la pantalla, porque la pantalla no es la única
-- puerta -la app habla por PostgREST y cualquiera puede llamar directo-.
alter table public.profiles
  drop constraint if exists profiles_una_sola_diabetes;
alter table public.profiles
  add constraint profiles_una_sola_diabetes
  check (not ('diabetes_1' = any(condiciones) and 'diabetes_2' = any(condiciones)));

comment on column public.profiles.condiciones is
  'Condiciones declaradas por la persona. Ajustan el margen del calculo y el aviso; NO sustituyen criterio medico.';
comment on column public.profiles.nota_salud is
  'Texto libre de salud. Se enseña, no se calcula con el.';


-- ============================ 0021_arreglo_lista_usuarios.sql ============================

-- ---------------------------------------------------------------------
--  ARREGLO: admin_buscar_usuarios reventaba
--
--  Sintoma: el panel de super admin se quedaba en "Cargando usuarios..."
--  para siempre, y la pestana Plan mostraba
--      "structure of query does not match function result type".
--  Las dos pantallas comen de esta misma funcion, por eso fallaban juntas.
--
--  Causa: la funcion declara `returns table (... correo text ...)` pero
--  devuelve `u.email`, y en Supabase `auth.users.email` es
--  `character varying(255)`, no `text`. PostgreSQL no lo convierte solo en
--  el tipo de retorno de una funcion: compara los tipos exactos y aborta.
--
--  El error solo aparece AL EJECUTARLA, no al crearla, asi que la 0017 se
--  aplico sin quejarse y el fallo salio meses despues, en produccion.
--
--  Arreglo: castear a text lo que la firma dice que es text. Se castean
--  tambien los otros dos campos de texto que salen de columnas ajenas
--  (`full_name`), por si alguna vez cambian de tipo: cuesta nada y cierra
--  la misma clase de fallo.
-- ---------------------------------------------------------------------

create or replace function public.admin_buscar_usuarios(p_texto text default '', p_limite int default 50)
returns table (
  id uuid, nombre text, correo text, rol public.app_role, activo boolean,
  coach text, ultima_actividad date, creado_en timestamptz,
  ia_habilitada boolean, estado public.estado_cliente
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede buscar usuarios';
  end if;

  return query
  select p.id,
         p.full_name::text,
         u.email::text,          -- varchar(255) en auth.users: hay que castear
         p.role,
         p.activo,
         c.full_name::text as coach,
         greatest(
           (select max(d.entry_date)   from public.diary_entries    d where d.user_id = p.id),
           (select max(w.session_date) from public.workout_sessions w where w.user_id = p.id)
         ) as ultima_actividad,
         p.created_at,
         p.ia_habilitada,
         p.estado
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.coach_clientes cc on cc.cliente_id = p.id and cc.activo
    left join public.profiles c on c.id = cc.coach_id
   where p_texto = ''
      or p.full_name ilike '%' || p_texto || '%'
      or u.email    ilike '%' || p_texto || '%'
   order by p.created_at desc
   limit p_limite;
end $$;

revoke execute on function public.admin_buscar_usuarios(text, int) from public;
grant  execute on function public.admin_buscar_usuarios(text, int) to authenticated;


-- ---------------------------------------------------------------------
--  Cuanto se ha gastado hoy en el asistente
--
--  El tope diario impide que se dispare, pero no avisa de nada. Esto
--  devuelve el gasto de hoy para poder verlo en el panel sin entrar a
--  Anthropic.
--
--  Cuenta consultas, no dinero: el precio depende del modelo y cambia, y
--  guardar un precio en la base seria mentira en cuanto se toque. El coste
--  aproximado lo pone la app, que es donde ya vive el modelo.
-- ---------------------------------------------------------------------
create or replace function public.admin_uso_ia_hoy()
returns table (consultas int, personas int, tope_por_persona int)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede ver el uso';
  end if;

  return query
  select coalesce(sum(iu.consultas), 0)::int,
         count(*)::int,
         -- El tope real vive en la Edge Function; aqui va como referencia
         -- para que el panel pueda decir "3 de 5" sin inventarselo.
         5::int
    from public.ia_uso iu
   where iu.dia = current_date;
end $$;

revoke execute on function public.admin_uso_ia_hoy() from public;
grant  execute on function public.admin_uso_ia_hoy() to authenticated;


-- ============================ 0022_sexo_y_dias_de_entreno.sql ============================

-- ---------------------------------------------------------------------
--  Guardar lo que faltaba de la formula: sexo y dias de entreno
--
--  Sintoma: quien INICIA SESION (no quien se registra) y cambia su objetivo
--  desde Perfil recalculaba sus macros sobre casillas vacias. Salian 1.200
--  calorias y 0 g de proteina, y se guardaban asi en la base.
--
--  Causa: calcularMacros() lee los campos de la pantalla de REGISTRO. Al
--  iniciar sesion el perfil se restauraba a los <span> de Perfil, que son
--  otros elementos, y esos campos se quedaban en blanco.
--
--  Al ir a arreglarlo aparecio lo de verdad: aunque se rellenen peso, altura
--  y edad, `profiles` nunca guardo las otras dos entradas de la formula.
--
--    sexo         Mifflin-St Jeor suma +5 a un hombre y -161 a una mujer.
--                 166 calorias de diferencia que se decidian por el valor
--                 por defecto de la pantalla, no por la persona.
--    dias_entreno El factor de actividad va de 1,2 a 1,9. Es el multiplicador
--                 de TODO el gasto: quien entrena 6 dias y se recalculaba
--                 como si entrenara 3 perdia ~11% de sus calorias.
--
--  Sin estas dos columnas el arreglo de la pantalla dejaria el mismo fallo
--  con un numero menos escandaloso, que es peor: deja de notarse.
--
--  Ambas admiten null a proposito. Las seis cuentas que ya existen no las
--  tienen y no hay forma honesta de adivinarlas; la app usa su valor por
--  defecto hasta que esa persona pase por Perfil. Poner un default en la
--  columna seria afirmar algo que nadie ha dicho.
-- ---------------------------------------------------------------------

alter table public.profiles
  -- 'h' | 'm'. Un check y no un enum: son dos valores que no van a crecer,
  -- y un enum obliga a una migracion para cualquier retoque.
  add column if not exists sexo text
    check (sexo is null or sexo in ('h', 'm')),
  add column if not exists dias_entreno int
    check (dias_entreno is null or dias_entreno between 0 and 7);

comment on column public.profiles.sexo is
  'Para Mifflin-St Jeor. null = nunca lo dijo; la app usa su valor por defecto.';
comment on column public.profiles.dias_entreno is
  'Dias de entreno por semana, 0-7. Da el factor de actividad del gasto.';


-- ============================ 0023_huevo_por_piezas.sql ============================

-- ---------------------------------------------------------------------
--  El huevo se cuenta en piezas, no en gramos
--
--  Nadie pesa un huevo. Se dicen "dos huevos", y obligar a escribir 100 g
--  es pedirle a la persona que haga una cuenta que la app puede hacer sola.
--
--  POR QUE UNA COLUMNA NUEVA Y NO `porcion_g`
--
--  Las piezas ya existieron y se quitaron. La razon esta escrita en app.js:
--  la porcion de USDA no es una pieza. Son cosas como 'cup, chopped', 'oz' o
--  'chop without refuse'. Al ofrecerlas como piezas, "1 Pieza" de espagueti
--  acababa significando una taza y nadie podia saberlo mirando la pantalla.
--
--  `porcion` y `porcion_g` siguen siendo lo que USDA dice, sin tocar: son el
--  dato auditable contra la fuente. `pieza_g` es otra cosa y por eso va
--  aparte: cuanto pesa UNA unidad de comer, y solo se rellena donde una
--  pieza es algo que existe y no admite discusion.
--
--  Hoy: los seis huevos. Nada mas. Un aguacate o un platano tambien serian
--  candidatos, pero varian tanto de tamano que la pieza mentiria; el huevo
--  no, porque se vende por calibre.
--
--  Los pesos son los de USDA para 'large', que es el huevo que se vende en
--  Mexico como blanquillo mediano-grande. El cocido llevaba 136 g de
--  'cup, chopped': eso no es un huevo, es una taza de huevo picado.
-- ---------------------------------------------------------------------

alter table public.alimentos_catalogo
  add column if not exists pieza_g integer
    check (pieza_g is null or pieza_g between 1 and 2000);

comment on column public.alimentos_catalogo.pieza_g is
  'Cuanto pesa UNA unidad de comer, en gramos. null = este alimento no se '
  'cuenta por piezas y va en gramos. No confundir con porcion_g, que es la '
  'porcion de referencia de USDA y puede ser una taza o una onza.';

update public.alimentos_catalogo set pieza_g = 50 where nombre = 'Huevo entero';
update public.alimentos_catalogo set pieza_g = 50 where nombre = 'Huevo cocido';
update public.alimentos_catalogo set pieza_g = 46 where nombre = 'Huevo estrellado';
update public.alimentos_catalogo set pieza_g = 61 where nombre = 'Huevo revuelto';
update public.alimentos_catalogo set pieza_g = 33 where nombre = 'Clara de huevo';
update public.alimentos_catalogo set pieza_g = 17 where nombre = 'Yema de huevo';

-- La busqueda tiene que devolverlo o la app no puede saber que hay pieza.
--
-- Hay que SOLTARLA antes: `create or replace` no puede cambiar el tipo que
-- devuelve una funcion, y aqui se le anade una columna.
--   ERROR: cannot change return type of existing function
--   DETAIL: Row type defined by OUT parameters is different.
-- Los permisos se van con la funcion, por eso el grant de abajo no sobra.
drop function if exists public.buscar_catalogo(text, integer);

create or replace function public.buscar_catalogo(
  p_texto  text,
  p_limite integer default 25
)
returns table (
  id bigint, nombre text, categoria public.categoria_alimento,
  estado public.estado_alimento, kcal numeric, proteina numeric,
  carbos numeric, grasas numeric, porcion text, porcion_g integer,
  pieza_g integer
)
language sql stable security definer set search_path = public, pg_temp
as $$
  with q as (select public.normalizar_texto(coalesce(p_texto, '')) t)
  select distinct on (a.id)
         a.id, a.nombre, a.categoria, a.estado,
         a.kcal, a.proteina, a.carbos, a.grasas, a.porcion, a.porcion_g,
         a.pieza_g
    from public.alimentos_catalogo a
    left join public.alimentos_sinonimos s on s.alimento_id = a.id
   cross join q
   where a.activo
     and length(q.t) >= 2
     and (a.nombre_norm like '%' || q.t || '%' or s.termino_norm like '%' || q.t || '%')
   order by a.id,
            (a.nombre_norm = q.t) desc,
            (a.nombre_norm like q.t || '%') desc,
            length(a.nombre)
   limit least(greatest(p_limite, 1), 50);
$$;

revoke execute on function public.buscar_catalogo(text, integer) from public, anon;
grant  execute on function public.buscar_catalogo(text, integer) to authenticated;


-- ============================ 0024_eventos_y_chequeo_semanal.sql ============================

-- ---------------------------------------------------------------------
--  Eventos y chequeo semanal
--
--  Dos cosas que la app no sabia hacer y que son la misma idea: dejar de
--  tratar la semana como siete dias iguales.
--
--  EVENTOS. Una boda, una cena fuera, un asado. Hoy la persona llega al
--  sabado, se pasa 1.500 calorias y la app le dice que fallo. Pero no fallo:
--  iba a una boda y lo sabia desde el martes. Guardar el evento antes
--  permite repartir esas calorias por los dias de ANTES, que es lo que hace
--  cualquiera que sepa comer.
--
--  No hay lista de tipos de evento, y es a proposito. Una tabla de 'boda',
--  'cumpleanos', 'asado' obliga a mantenerla y siempre le falta el caso de
--  alguien. El titulo es texto libre porque la persona lo escribe con sus
--  palabras y quien lo interpreta es el asistente.
--
--  CHEQUEO. Antes de moverle las calorias a alguien hay que saber como
--  esta. El peso solo no lo dice: bajar 800 g pasando hambre y sin energia
--  no es lo mismo que bajarlos comodo. Sin estos tres numeros, subir o
--  bajar calorias es adivinar.
--
--  El chequeo tambien guarda la DECISION que se tomo con el, incluida la de
--  no tocar nada. Eso importa: si a alguien no se le ajustan las calorias
--  tres semanas seguidas por falta de registros, esa historia tiene que
--  poder leerse en algun sitio.
-- ---------------------------------------------------------------------

-- Que se prioriza cuando no cabe todo. En una boda casi nadie quiere las
-- dos cosas: o se come o se bebe.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'prioridad_evento') then
    create type public.prioridad_evento as enum ('comida', 'bebida', 'ambas');
  end if;
end $$;

create table if not exists public.eventos (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,

  fecha       date not null,
  -- Texto libre: lo escribe la persona y lo lee el asistente.
  titulo      text not null check (length(btrim(titulo)) between 1 and 120),

  -- Cuanto se aparta para ese dia, POR ENCIMA de su meta normal. El tope de
  -- 4.000 no es un juicio moral: por encima de ahi la semana no puede
  -- absorberlo sin dejar dias por debajo del minimo seguro, y entonces el
  -- reparto deja de ser sano y pasa a ser un ayuno con otro nombre.
  calorias    integer not null default 0 check (calorias between 0 and 4000),
  -- Se cuentan aparte porque el alcohol no se administra como la comida:
  -- son 7 cal/g que no alimentan y que ademas frenan la quema de grasa esa
  -- noche. Saber cuantas van cambia el consejo, no solo la suma.
  bebidas     integer not null default 0 check (bebidas between 0 and 30),
  prioridad   public.prioridad_evento not null default 'ambas',

  creado_en   timestamptz not null default now(),
  -- Se cancela, no se borra: si alguien apunta una boda, se le reparte la
  -- semana y luego la quita, hay que poder explicar por que sus calorias
  -- del miercoles fueron las que fueron.
  cancelado_en timestamptz
);

create index if not exists eventos_persona_fecha
  on public.eventos (user_id, fecha desc) where cancelado_en is null;

-- Un evento por dia y persona. Dos cenas el mismo viernes son una cena con
-- mas calorias; permitir dos filas solo sirve para sumar dos veces.
create unique index if not exists eventos_uno_por_dia
  on public.eventos (user_id, fecha) where cancelado_en is null;


create table if not exists public.chequeos_semanales (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,
  -- El lunes de la semana a la que se refiere.
  semana    date not null,

  -- Del 1 al 5, y el 3 es "normal". Tres preguntas y no diez: un
  -- cuestionario largo se contesta en diagonal y entonces no mide nada.
  hambre    smallint check (hambre  is null or hambre  between 1 and 5),
  energia   smallint check (energia is null or energia between 1 and 5),
  apetito   smallint check (apetito is null or apetito between 1 and 5),
  nota      text check (nota is null or length(nota) <= 300),

  -- La decision que se tomo con esto, incluida la de no tocar nada.
  ajusto      boolean not null default false,
  motivo      text check (motivo is null or length(motivo) <= 500),
  cal_antes   integer check (cal_antes   is null or cal_antes   between 800 and 8000),
  cal_despues integer check (cal_despues is null or cal_despues between 800 and 8000),

  creado_en timestamptz not null default now(),

  -- Un chequeo por semana. El segundo actualiza al primero.
  unique (user_id, semana)
);

create index if not exists chequeos_persona_semana
  on public.chequeos_semanales (user_id, semana desc);


-- ---------------------------------------------------------------------
--  Quien ve que
--
--  Mismo trato que el resto de datos personales: el coach los VE, solo el
--  dueno los EDITA. Se escribe con las funciones que ya existen en la 0002
--  en vez de repetir la logica: si algun dia cambia lo que puede ver un
--  coach, cambia en un sitio.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['eventos', 'chequeos_semanales'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: ver" on public.%I', t, t);
    execute format('create policy "%s: ver" on public.%I for select using (public.puede_ver(user_id))', t, t);
    execute format('drop policy if exists "%s: insertar" on public.%I', t, t);
    execute format('create policy "%s: insertar" on public.%I for insert with check (public.puede_editar_propio(user_id))', t, t);
    execute format('drop policy if exists "%s: actualizar" on public.%I', t, t);
    execute format('create policy "%s: actualizar" on public.%I for update using (public.puede_editar_propio(user_id)) with check (public.puede_editar_propio(user_id))', t, t);
    execute format('drop policy if exists "%s: borrar" on public.%I', t, t);
    execute format('create policy "%s: borrar" on public.%I for delete using (public.puede_editar_propio(user_id))', t, t);
  end loop;
end $$;

grant select, insert, update, delete on public.eventos            to authenticated;
grant select, insert, update, delete on public.chequeos_semanales to authenticated;


-- ============================ 0025_niveles_de_ia.sql ============================

-- ---------------------------------------------------------------------
--  La IA deja de ser un interruptor y pasa a tener tres niveles
--
--  Hasta ahora `ia_habilitada` era si o no. Con eso no se puede vender la
--  diferencia entre "te reconozco un plato por foto" y "te llevo la semana
--  como un entrenador": o se da todo o no se da nada.
--
--    apagada  Sin IA. La app sigue entera: apuntar a mano, rutinas, peso,
--             fotos. Solo no hay asistente.
--    normal   El chat y la foto del platillo. Lo que resuelve el dia a dia.
--    plus     Todo lo anterior mas lo que necesita seguimiento: eventos que
--             reparten la semana, chequeo semanal y ajuste de calorias.
--             Esto es lo que cuesta tokens de verdad y lo que se parece a
--             tener un coach.
--
--  Se guarda el nivel y no dos booleanos. Dos booleanos permiten estados
--  que no existen -"plus si, normal no"- y tarde o temprano alguien los
--  crea sin querer.
--
--  `ia_habilitada` se queda por ahora y se mantiene en sintonia con un
--  trigger: la Edge Function desplegada todavia la lee, y apagarla de golpe
--  dejaria sin asistente a todo el mundo hasta el siguiente despliegue.
--  Migrar y romper a la vez es como se pierden usuarios un martes.
-- ---------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'nivel_ia') then
    -- El orden importa: `order by nivel` los saca de menos a mas, y hay
    -- comparaciones que se leen mucho mejor asi.
    create type public.nivel_ia as enum ('apagada', 'normal', 'plus');
  end if;
end $$;

alter table public.profiles
  add column if not exists nivel_ia public.nivel_ia not null default 'normal';

-- Quien tenia la IA apagada se queda apagado. El resto entra en 'normal':
-- subir a alguien a 'plus' es una decision, no un efecto secundario de una
-- migracion.
update public.profiles
   set nivel_ia = case when ia_habilitada then 'normal' else 'apagada' end::public.nivel_ia
 where nivel_ia = 'normal' and not ia_habilitada;

comment on column public.profiles.nivel_ia is
  'apagada | normal (chat y foto) | plus (ademas eventos, chequeo y ajuste semanal).';


-- ---------------------------------------------------------------------
--  Que los dos no se contradigan
--
--  Mientras convivan, `ia_habilitada` tiene que ser exactamente "el nivel
--  no es apagada". Se hace con un trigger y no a mano en cada UPDATE porque
--  la app no es la unica puerta: se puede escribir por PostgREST directo.
-- ---------------------------------------------------------------------
create or replace function public.sincronizar_ia_habilitada()
returns trigger language plpgsql as $$
begin
  new.ia_habilitada := (new.nivel_ia <> 'apagada');
  return new;
end $$;

drop trigger if exists profiles_sincronizar_ia on public.profiles;
create trigger profiles_sincronizar_ia
  before insert or update of nivel_ia on public.profiles
  for each row execute function public.sincronizar_ia_habilitada();

-- Y se cuadra lo que ya estaba escrito antes del trigger.
update public.profiles
   set ia_habilitada = (nivel_ia <> 'apagada')
 where ia_habilitada <> (nivel_ia <> 'apagada');


-- ---------------------------------------------------------------------
--  El super admin lo cambia
--
--  Funcion propia y no un UPDATE suelto: cambiarle el nivel a otra persona
--  es un poder, y los poderes se ejercen por una puerta que comprueba quien
--  llama. Las politicas de `profiles` no dejan editar filas ajenas, asi que
--  sin esto el panel no podria hacerlo aunque quisiera.
-- ---------------------------------------------------------------------
create or replace function public.admin_nivel_ia(p_usuario uuid, p_nivel public.nivel_ia)
returns public.nivel_ia
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_nivel public.nivel_ia;
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede cambiar el nivel de IA';
  end if;

  update public.profiles set nivel_ia = p_nivel
   where id = p_usuario
   returning nivel_ia into v_nivel;

  -- Un UPDATE que no encaja con ninguna fila NO da error: sale bien sin
  -- tocar nada. Sin esto, el panel diria "hecho" ante un id inventado.
  if v_nivel is null then
    raise exception 'No existe esa persona';
  end if;
  return v_nivel;
end $$;

revoke execute on function public.admin_nivel_ia(uuid, public.nivel_ia) from public;
grant  execute on function public.admin_nivel_ia(uuid, public.nivel_ia) to authenticated;


-- La lista de usuarios tiene que traerlo o el panel no sabe que pintar.
--
-- Se suelta antes: `create or replace` no puede cambiar el tipo que
-- devuelve una funcion, y aqui se le anade una columna.
drop function if exists public.admin_buscar_usuarios(text, int);

create or replace function public.admin_buscar_usuarios(p_texto text default '', p_limite int default 50)
returns table (
  id uuid, nombre text, correo text, rol public.app_role, activo boolean,
  coach text, ultima_actividad date, creado_en timestamptz,
  ia_habilitada boolean, estado public.estado_cliente, nivel_ia public.nivel_ia
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede buscar usuarios';
  end if;

  return query
  select p.id,
         p.full_name::text,
         u.email::text,          -- varchar(255) en auth.users: hay que castear
         p.role,
         p.activo,
         c.full_name::text as coach,
         greatest(
           (select max(d.entry_date)   from public.diary_entries    d where d.user_id = p.id),
           (select max(w.session_date) from public.workout_sessions w where w.user_id = p.id)
         ) as ultima_actividad,
         p.created_at,
         p.ia_habilitada,
         p.estado,
         p.nivel_ia
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.coach_clientes cc on cc.cliente_id = p.id and cc.activo
    left join public.profiles c on c.id = cc.coach_id
   where p_texto = ''
      or p.full_name ilike '%' || p_texto || '%'
      or u.email    ilike '%' || p_texto || '%'
   order by p.created_at desc
   limit p_limite;
end $$;

revoke execute on function public.admin_buscar_usuarios(text, int) from public;
grant  execute on function public.admin_buscar_usuarios(text, int) to authenticated;


-- ============================ 0026_borrar_cuenta.sql ============================

-- ---------------------------------------------------------------------
--  Borrar una cuenta de verdad
--
--  Hasta ahora no habia forma de irse. La 0007 convirtio los DELETE en
--  archivado, que esta bien para no perder el historial cuando alguien
--  quita una receta por error, pero significa que quien queria borrar su
--  cuenta no podia: se quedaba marcada y ahi seguia todo.
--
--  Esto es distinto y es definitivo. No hay papelera, no hay deshacer.
--
--  DONDE VIVEN LOS DATOS DE UNA PERSONA
--
--  Borrar `auth.users` arrastra en cascada casi todo, pero no todo, y lo
--  que queda fuera es justo lo que haria inutil el borrado:
--
--    auditoria     Guarda `datos_antes` en jsonb: una copia COMPLETA de
--                  cada fila borrada. Sin purgarla, borrar la cuenta deja
--                  el expediente entero dentro, con nombre y medidas. Es
--                  el sitio menos evidente y el mas grave.
--    versiones     Lo mismo con el historial de metas.
--    storage       Las fotos de progreso. La fila se borra aqui; el
--                  archivo en el bucket queda huerfano hasta que pase una
--                  limpieza. Eso es una limitacion real y conviene saberla
--                  en vez de suponer que ya no existe.
--
--  El flag `app.borrado_definitivo` ya existia en la 0007 para esto: es la
--  puerta que deja pasar un DELETE de verdad por delante del archivado. Se
--  pone `true` en el tercer argumento para que sea LOCAL a la transaccion:
--  si se quedara puesto en la sesion, el siguiente borrado normal de esa
--  conexion borraria de verdad sin que nadie lo pidiera.
-- ---------------------------------------------------------------------

create or replace function public.purgar_persona(p_usuario uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  -- El orden importa. Primero la cascada, que dispara los triggers de
  -- auditoria y escribe las copias; y despues se purgan esas copias. Al
  -- reves, la auditoria del propio borrado sobreviviria.
  perform set_config('app.borrado_definitivo', 'on', true);

  -- Las filas de Storage. El archivo del bucket es otra historia: esto
  -- solo suelta la referencia.
  delete from storage.objects where owner = p_usuario;

  delete from auth.users where id = p_usuario;

  delete from public.auditoria where user_id = p_usuario or actor_id = p_usuario;
  if to_regclass('public.metas_macros_versiones') is not null then
    execute 'delete from public.metas_macros_versiones where user_id = $1'
      using p_usuario;
  end if;
end $$;

revoke execute on function public.purgar_persona(uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------
--  Que alguien borre SU cuenta
--
--  No lleva parametro a proposito: el unico id que acepta es el de quien
--  llama. Un parametro seria una forma de borrar la cuenta de otro.
-- ---------------------------------------------------------------------
create or replace function public.borrar_mi_cuenta()
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_yo uuid := auth.uid();
begin
  if v_yo is null then
    raise exception 'Necesitas sesion para borrar tu cuenta';
  end if;

  -- El ultimo super admin no puede irse: dejaria el panel sin nadie que
  -- pueda entrar, y recuperarlo requiere tocar la base a mano.
  if public.es_super_admin() and
     (select count(*) from public.profiles where role = 'super_admin') <= 1 then
    raise exception 'Eres el unico super admin: nombra a otro antes de borrarte';
  end if;

  perform public.purgar_persona(v_yo);
end $$;

revoke execute on function public.borrar_mi_cuenta() from public, anon;
grant  execute on function public.borrar_mi_cuenta() to authenticated;


-- ---------------------------------------------------------------------
--  Que el super admin borre la de otro
-- ---------------------------------------------------------------------
create or replace function public.admin_borrar_cuenta(p_usuario uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin puede borrar cuentas';
  end if;
  -- Borrarse a uno mismo desde el panel de administracion es siempre un
  -- accidente. Para irse de verdad esta borrar_mi_cuenta(), que ademas
  -- comprueba que quede otro super admin.
  if p_usuario = auth.uid() then
    raise exception 'No puedes borrar tu propia cuenta desde aqui';
  end if;
  if not exists (select 1 from public.profiles where id = p_usuario) then
    raise exception 'No existe esa persona';
  end if;

  perform public.purgar_persona(p_usuario);
end $$;

revoke execute on function public.admin_borrar_cuenta(uuid) from public, anon;
grant  execute on function public.admin_borrar_cuenta(uuid) to authenticated;


-- ============================ 0027_inscritos_en_plan.sql ============================

-- ---------------------------------------------------------------------
--  Plan deja de ser "todo el mundo"
--
--  Hasta ahora Plan listaba a TODAS las personas registradas: al super
--  admin le salian los seis usuarios y al coach todos sus asignados. Pero
--  no todo el mundo lleva plan de comidas. La lista crecia con cada alta y
--  se llenaba de gente a la que nadie iba a armarle nada, con lo cual
--  encontrar a quien si lo lleva costaba mas cada semana.
--
--  Ahora hay que inscribir a alguien. Es una decision, no una consecuencia
--  de haberse registrado.
--
--  POR CORREO Y NO POR UNA LISTA DESPLEGABLE
--
--  Un desplegable con todos los usuarios es la misma lista larga en otro
--  sitio. Escribir el correo obliga a saber a quien se esta inscribiendo,
--  y el correo es lo unico que distingue de verdad a dos personas que se
--  llamen igual.
--
--  SE DA DE BAJA, NO SE BORRA
--
--  Si alguien deja el plan y vuelve en marzo, interesa saber que ya estuvo.
--  `baja_en` guarda esa historia; el indice unico parcial permite volver a
--  inscribirle sin chocar con la fila vieja.
-- ---------------------------------------------------------------------

create table if not exists public.plan_inscritos (
  id           bigint generated always as identity primary key,
  cliente_id   uuid not null references auth.users(id) on delete cascade,
  inscrito_por uuid references auth.users(id) on delete set null,
  inscrito_en  timestamptz not null default now(),
  baja_en      timestamptz
);

-- Uno solo activo por persona. Parcial, para que las bajas antiguas no
-- impidan volver a inscribir a quien regresa.
create unique index if not exists plan_inscritos_uno_activo
  on public.plan_inscritos (cliente_id) where baja_en is null;

create index if not exists plan_inscritos_quien
  on public.plan_inscritos (inscrito_por) where baja_en is null;


-- ---------------------------------------------------------------------
--  Quien ve y quien toca
--
--  Se apoya en `puede_ver`, que ya sabe que un coach ve a los suyos y el
--  super admin a todos. Repetir esa logica aqui garantizaria que un dia se
--  corrija en un sitio y no en el otro.
-- ---------------------------------------------------------------------
alter table public.plan_inscritos enable row level security;

drop policy if exists "plan_inscritos: ver" on public.plan_inscritos;
create policy "plan_inscritos: ver" on public.plan_inscritos
  for select using (public.puede_ver(cliente_id));

-- Escribir va por las funciones de abajo, no directo: inscribir requiere
-- buscar por correo en auth.users, que la app no puede leer.
revoke all on public.plan_inscritos from anon, authenticated;
grant select on public.plan_inscritos to authenticated;


-- ---------------------------------------------------------------------
--  Inscribir por correo
-- ---------------------------------------------------------------------
create or replace function public.plan_inscribir(p_correo text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_id  uuid;
  v_rol public.app_role;
begin
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    raise exception 'No puedes inscribir a nadie en Plan';
  end if;

  select u.id, p.role into v_id, v_rol
    from auth.users u
    join public.profiles p on p.id = u.id
   where lower(u.email) = lower(btrim(p_correo));

  if v_id is null then
    raise exception 'No hay ninguna cuenta con ese correo';
  end if;

  -- Un coach solo inscribe a los suyos. Sin esto podria meter en su Plan a
  -- cualquiera con solo saberle el correo.
  if not public.es_super_admin() and not public.puede_ver(v_id) then
    raise exception 'Esa persona no es cliente tuyo';
  end if;

  insert into public.plan_inscritos (cliente_id, inscrito_por)
  values (v_id, auth.uid())
  on conflict (cliente_id) where baja_en is null do nothing;

  return v_id;
end $$;

revoke execute on function public.plan_inscribir(text) from public, anon;
grant  execute on function public.plan_inscribir(text) to authenticated;


-- ---------------------------------------------------------------------
--  Dar de baja
-- ---------------------------------------------------------------------
create or replace function public.plan_dar_baja(p_cliente uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes tocar el plan de esa persona';
  end if;
  update public.plan_inscritos
     set baja_en = now()
   where cliente_id = p_cliente and baja_en is null;
end $$;

revoke execute on function public.plan_dar_baja(uuid) from public, anon;
grant  execute on function public.plan_dar_baja(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  La lista de Plan
--
--  Una sola funcion para los dos roles. `puede_ver` ya filtra: el super
--  admin recibe a todos los inscritos y el coach solo a los suyos, sin que
--  la app tenga que pedir cosas distintas segun quien mire.
--
--  Devuelve el correo, que es lo que un coach nunca habia podido ver: la
--  vista `mis_clientes` no lo trae porque vive en auth.users. Y va casteado
--  a text a proposito: `auth.users.email` es varchar(255), y una funcion
--  que declare `correo text` y devuelva la columna a pelo revienta AL
--  EJECUTARSE, no al crearse. Ya paso una vez y tumbo esta misma pantalla.
-- ---------------------------------------------------------------------
create or replace function public.plan_lista()
returns table (
  id uuid, nombre text, correo text, inscrito_en timestamptz, tiene_plan boolean
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  -- Esta lista es de quien entrena. Un cliente se veria a si mismo -no es
  -- una fuga, son sus datos- pero su plan lo lee por otro sitio, y una
  -- lista de una persona en la pantalla de coach solo confunde.
  --
  -- Devuelve vacio en vez de reventar: la app la pide en la misma carga
  -- para todos los roles, y una excepcion aqui llenaria de errores rojos
  -- la pantalla de gente que no ha hecho nada mal.
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    return;
  end if;

  return query
  select p.id,
         p.full_name::text,
         u.email::text,
         i.inscrito_en,
         exists (select 1 from public.planes pl
                  where pl.user_id = p.id and pl.activo) as tiene_plan
    from public.plan_inscritos i
    join public.profiles p on p.id = i.cliente_id
    join auth.users u on u.id = p.id
   where i.baja_en is null
     and public.puede_ver(i.cliente_id)
   order by p.full_name;
end $$;

revoke execute on function public.plan_lista() from public, anon;
grant  execute on function public.plan_lista() to authenticated;


-- ============================ 0028_tortilla_por_piezas.sql ============================

-- ---------------------------------------------------------------------
--  La tortilla también se cuenta en piezas
--
--  Mismo caso que el huevo (0023) y con la misma regla: `pieza_g` solo se
--  rellena donde una pieza es algo que existe y no admite discusion. Nadie
--  pesa las tortillas; se dicen "tres tortillas".
--
--  LOS PESOS
--
--  Maiz: 30 g. USDA da 26 g para una de 6 pulgadas, pero la tortilla que se
--  come en Mexico es algo mas gruesa. A 30 g salen ~67 calorias por pieza,
--  que es lo que se mide en la realidad. Quedarse en los 26 de USDA seria
--  fiel a la fuente y falso en la mesa.
--
--  Harina: 48 g, el numero de USDA tal cual. Ahi su `porcion` ya era
--  'tortilla' y no una onza, o sea que la fuente si esta hablando de una
--  pieza. Es la mas variable de las dos -de taco a burrito hay el doble de
--  peso- pero 48 g es la medida corriente y es auditable.
--
--  `porcion` y `porcion_g` se quedan intactos: son el dato contra el que se
--  audita. `pieza_g` es otra cosa y por eso vive aparte.
-- ---------------------------------------------------------------------

update public.alimentos_catalogo set pieza_g = 30 where nombre = 'Tortilla de maíz';
update public.alimentos_catalogo set pieza_g = 48 where nombre = 'Tortilla de harina';


-- ============================ 0029_memoria_del_asistente.sql ============================

-- ---------------------------------------------------------------------
--  Lo que el asistente sabe de cada persona
--
--  Hoy olvida todo entre conversaciones: guarda los ultimos doce turnos y
--  se acabo. Cada vez hay que volver a contarle que odias el brocoli, que
--  entrenas de noche o que los martes viajas.
--
--  Un entrenador no funciona asi, y es exactamente lo que separa "una app
--  que responde" de "alguien que me conoce". Esto es lo mas parecido a un
--  coach que se puede construir por unos centimos de tokens.
--
--  POR QUE UN TEXTO Y NO UNA TABLA DE HECHOS
--
--  Una tabla obligaria a decidir de antemano que categorias existen
--  -alergias, horarios, gustos, lesiones- y siempre faltaria una. El texto
--  libre lo escribe el propio asistente con sus palabras y lo vuelve a leer
--  el mismo. No hay nada que consultar por SQL aqui.
--
--  SE REESCRIBE ENTERA, NO SE AÑADE
--
--  Si cada dato nuevo se anadiera al final, en tres meses seria un ladrillo
--  de mil lineas que cuesta tokens en CADA mensaje y donde lo importante
--  queda enterrado. El asistente devuelve la version completa y actualizada,
--  ya depurada. El limite de 1200 caracteres no es decoracion: es lo que
--  fuerza a que elija.
--
--  DATO PERSONAL
--
--  Aqui acaban cosas como "le cuesta comer despues de discutir con su
--  madre". Va en `profiles`, que ya tiene sus politicas: el coach lo ve,
--  solo el dueno lo edita. Y se borra con la cuenta, como todo lo demas.
-- ---------------------------------------------------------------------

alter table public.profiles
  add column if not exists memoria_ia text
    check (memoria_ia is null or length(memoria_ia) <= 1200);

comment on column public.profiles.memoria_ia is
  'Lo que el asistente ha aprendido de esta persona. Lo escribe el modelo, '
  'se reescribe entero en cada actualizacion y se le inyecta en el sistema.';


-- ============================ 0030_avisos_del_coach.sql ============================

-- ---------------------------------------------------------------------
--  Que el asistente escriba primero
--
--  Un entrenador te busca. Una app espera a que le abras. Esa es toda la
--  diferencia, y es lo que separa "una herramienta" de "alguien que me
--  lleva".
--
--  QUIEN DECIDE QUE
--
--  El motivo lo decide SQL, no el modelo. Preguntarle a una IA "¿merece
--  esta persona un mensaje?" cuesta dinero en cada revision, da respuestas
--  distintas el martes y el jueves, y no se puede probar. Aqui las
--  situaciones son cinco, estan escritas, y salen igual siempre.
--
--  El modelo solo pone las palabras. Eso es lo que hace bien.
--
--  POR QUE UNO SOLO Y CON PRIORIDAD
--
--  Si alguien lleva tres dias sin apuntar Y ademas se le estanco el peso,
--  mandarle dos mensajes es acoso. Sale el mas urgente y nada mas. El orden
--  del CASE es la prioridad, y esta pensado: primero lo que hace que alguien
--  vuelva, despues lo que le anima, al final lo que le corrige.
--
--  Y NUNCA DOS VECES POR LO MISMO
--
--  Un aviso por motivo cada siete dias. Sin eso, quien lleve dos semanas
--  sin aparecer recibiria el mismo "¿todo bien?" cada mañana, que es como
--  se consigue que alguien silencie una app para siempre.
-- ---------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'motivo_aviso') then
    create type public.motivo_aviso as enum (
      'ausente',        -- lleva dias sin apuntar y antes si apuntaba
      'racha',          -- siete dias seguidos apuntando
      'semana_buena',   -- cerro la semana cerca de su meta
      'estancado'       -- quiere bajar y el peso no se mueve
    );
    -- No hay 'progreso' (subir peso en los ejercicios) a proposito:
    -- calcularlo aqui obligaria a replicar en SQL la logica de volumen que
    -- ya vive en la app, y dos copias de una regla se separan. Cuando esa
    -- cuenta baje a la base, se anade el valor y su rama.
  end if;
end $$;

create table if not exists public.avisos_coach (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,
  motivo    public.motivo_aviso not null,
  -- Lo escribe el modelo. Corto a proposito: un parrafo no se lee.
  texto     text not null check (length(btrim(texto)) between 1 and 400),
  creado_en timestamptz not null default now(),
  visto_en  timestamptz
);

create index if not exists avisos_pendientes
  on public.avisos_coach (user_id, creado_en desc) where visto_en is null;
create index if not exists avisos_por_motivo
  on public.avisos_coach (user_id, motivo, creado_en desc);

alter table public.avisos_coach enable row level security;

drop policy if exists "avisos: ver" on public.avisos_coach;
create policy "avisos: ver" on public.avisos_coach
  for select using (public.puede_ver(user_id));
-- Marcarlo como visto es lo unico que hace la app. El texto lo escribe la
-- funcion de abajo, que comprueba el motivo antes de dejar guardar nada.
drop policy if exists "avisos: marcar visto" on public.avisos_coach;
create policy "avisos: marcar visto" on public.avisos_coach
  for update using (public.puede_editar_propio(user_id))
           with check (public.puede_editar_propio(user_id));

revoke all on public.avisos_coach from anon, authenticated;
grant select, update on public.avisos_coach to authenticated;


-- ---------------------------------------------------------------------
--  ¿Tengo algo que decirle a esta persona?
--
--  Devuelve el motivo mas urgente, o null. Todo lo que mira son fechas y
--  numeros que ya estan en la base: no cuesta un centimo llamarla.
-- ---------------------------------------------------------------------
create or replace function public.motivo_de_aviso(p_usuario uuid)
returns public.motivo_aviso
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_ultimo_diario  date;
  v_dias_con_datos int;
  v_dias_seguidos  int;
  v_objetivo       text;
  v_peso_viejo     numeric;
  v_peso_nuevo     numeric;
  v_dias_peso      int;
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
  if v_ultimo_diario < current_date - 3 then
    return 'ausente';
  end if;

  -- 2. ESTANCADO. Quiere bajar, lleva dos semanas y el peso no se mueve.
  --    Va antes que los animos: es lo que de verdad necesita saber.
  select goal into v_objetivo from public.profiles where id = p_usuario;
  if v_objetivo = 'bajar' then
    select weight_kg, log_date into v_peso_nuevo, v_ultimo_diario
      from public.weight_logs where user_id = p_usuario
      order by log_date desc limit 1;
    select weight_kg into v_peso_viejo
      from public.weight_logs
     where user_id = p_usuario and log_date <= current_date - 14
     order by log_date desc limit 1;
    if v_peso_viejo is not null and v_peso_nuevo is not null
       and abs(v_peso_nuevo - v_peso_viejo) < 0.3 then
      return 'estancado';
    end if;
  end if;

  -- 3. RACHA. Siete dias seguidos apuntando.
  select count(*) into v_dias_seguidos
    from generate_series(current_date - 6, current_date, '1 day') d
   where exists (select 1 from public.diary_entries e
                  where e.user_id = p_usuario and e.entry_date = d::date);
  if v_dias_seguidos = 7 then
    return 'racha';
  end if;

  -- 4. SEMANA BUENA. Cinco de los ultimos siete dias apuntados. Es el
  --    ultimo porque es el mas prescindible: esta bien oirlo, pero nadie
  --    cambia su semana por ello.
  if v_dias_seguidos >= 5 then
    return 'semana_buena';
  end if;

  return null;
end $$;

revoke execute on function public.motivo_de_aviso(uuid) from public, anon;
grant  execute on function public.motivo_de_aviso(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  ¿Toca mandarlo, o ya se lo dije?
--
--  Un aviso por motivo cada siete dias. Separado de la deteccion para
--  poder probar las dos cosas por su cuenta.
-- ---------------------------------------------------------------------
create or replace function public.aviso_pendiente(p_usuario uuid)
returns public.motivo_aviso
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare v_motivo public.motivo_aviso;
begin
  v_motivo := public.motivo_de_aviso(p_usuario);
  if v_motivo is null then return null; end if;

  -- Ya hay uno sin leer: no se amontonan.
  if exists (select 1 from public.avisos_coach
              where user_id = p_usuario and visto_en is null) then
    return null;
  end if;

  if exists (select 1 from public.avisos_coach
              where user_id = p_usuario and motivo = v_motivo
                and creado_en > now() - interval '7 days') then
    return null;
  end if;

  return v_motivo;
end $$;

revoke execute on function public.aviso_pendiente(uuid) from public, anon;
grant  execute on function public.aviso_pendiente(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  Guardar el aviso ya escrito
--
--  Funcion y no INSERT directo: si la app pudiera insertar, cualquiera se
--  escribiria sus propios avisos. Aqui se vuelve a comprobar que el motivo
--  sea de verdad el que toca antes de dejar guardar nada.
-- ---------------------------------------------------------------------
create or replace function public.guardar_aviso(p_motivo public.motivo_aviso, p_texto text)
returns bigint
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_yo uuid := auth.uid();
  v_id bigint;
begin
  if v_yo is null then
    raise exception 'Necesitas sesion';
  end if;
  if public.aviso_pendiente(v_yo) is distinct from p_motivo then
    raise exception 'Ese aviso no toca ahora';
  end if;

  insert into public.avisos_coach (user_id, motivo, texto)
  values (v_yo, p_motivo, left(btrim(p_texto), 400))
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.guardar_aviso(public.motivo_aviso, text) from public, anon;
grant  execute on function public.guardar_aviso(public.motivo_aviso, text) to authenticated;


-- ============================ 0031_consentimiento.sql ============================

-- ---------------------------------------------------------------------
--  Constancia de que aceptaron, y de QUE aceptaron
--
--  La app recoge peso, medidas, fotos del cuerpo y condiciones medicas, y
--  va a cobrar por ello. En Mexico eso cae bajo la LFPDPPP, y las
--  condiciones de salud son DATOS SENSIBLES: no basta con que nadie se
--  queje, hace falta consentimiento expreso y por separado.
--
--  DOS FECHAS Y NO UNA
--
--  `consentimiento_en` es el aviso de privacidad y los terminos, que valen
--  para todos. `consentimiento_salud_en` es aparte porque el consentimiento
--  para datos sensibles tiene que ser expreso y distinguible: una sola
--  casilla que mezcle "acepto los terminos" con "y que guarden mis datos
--  medicos" no sirve. Quien no declare ninguna condicion no necesita la
--  segunda, y por eso admite null.
--
--  LA VERSION
--
--  Sin ella, "acepto" no significa nada dentro de un ano: el texto habra
--  cambiado y no habra forma de saber que leyo esa persona. Se guarda cual
--  era, y cuando el texto cambie se vuelve a pedir a quien tenga una vieja.
--
--  NO SE BORRA AL DARSE DE BAJA DE NADA. Se va con la cuenta y nada mas:
--  es la prueba de que hubo consentimiento, y borrarla antes dejaria a
--  todos sin poder demostrar nada.
-- ---------------------------------------------------------------------

alter table public.profiles
  add column if not exists consentimiento_en       timestamptz,
  add column if not exists consentimiento_version  text
    check (consentimiento_version is null or length(consentimiento_version) <= 20),
  add column if not exists consentimiento_salud_en timestamptz;

comment on column public.profiles.consentimiento_en is
  'Cuando acepto el aviso de privacidad y los terminos.';
comment on column public.profiles.consentimiento_version is
  'Que version del texto acepto. Sin esto, "acepto" no significa nada dentro de un ano.';
comment on column public.profiles.consentimiento_salud_en is
  'Consentimiento EXPRESO para datos de salud. Aparte porque son datos sensibles.';


-- ---------------------------------------------------------------------
--  Sin consentimiento expreso no se guardan condiciones de salud
--
--  La restriccion vive aqui y no solo en la pantalla porque la pantalla no
--  es la unica puerta: la app habla por PostgREST y se puede llamar
--  directo. Si alguien mete condiciones sin haber aceptado, la base dice
--  que no.
-- ---------------------------------------------------------------------
--  Va como NOT VALID a proposito.
--
--  Quien declaro sus condiciones ANTES de que existiera esta casilla no
--  tiene fecha de consentimiento, y sin `not valid` el propio ALTER TABLE
--  fallaria al validar esas filas: la migracion no entraria y nadie sabria
--  por que.
--
--  Rellenarles una fecha inventada tampoco vale: seria escribir que
--  consintieron algo que nunca se les enseño, que es justo lo contrario de
--  lo que esta restriccion existe para conseguir. Se les vuelve a pedir la
--  proxima vez que toquen sus condiciones, y hasta entonces la fila se
--  queda como esta.
--
--  NOT VALID no es un agujero: las filas NUEVAS y las que se actualicen si
--  se comprueban. Solo se deja en paz lo que ya estaba.
alter table public.profiles
  drop constraint if exists profiles_salud_con_consentimiento;
alter table public.profiles
  add constraint profiles_salud_con_consentimiento
  check (
    condiciones is null
    or cardinality(condiciones) = 0
    or consentimiento_salud_en is not null
  ) not valid;


-- ============================ 0032_contar_uso_alimento.sql ============================

-- Contar cuántas veces se usa cada alimento guardado.
--
-- La columna `veces_usado` existe desde la migración 0001, con su índice y
-- todo... y nunca la subía nadie. Se quedaba en 0 para siempre, así que la
-- pestaña "Frecuentes" estaba vacía para todo el mundo desde el primer día.
-- Esto es lo que faltaba.
--
-- Por qué una función y no un PATCH normal: PostgREST solo sabe poner un
-- valor fijo, no sabe decir "lo que haya más uno". Mandar veces+1 desde el
-- teléfono significaría leer, sumar y escribir; si apuntas lo mismo en el
-- móvil y en el ordenador a la vez, los dos leen 4, los dos escriben 5, y
-- un uso se pierde. Aquí la suma la hace la base y eso no puede pasar.

create or replace function public.registrar_uso_alimento(p_alimento uuid)
returns int
language plpgsql
security invoker          -- a propósito: que mande RLS, no la función
set search_path = public
as $$
declare
  v_veces int;
begin
  update public.saved_foods
     set veces_usado = veces_usado + 1,
         ultimo_uso  = now()
   -- El `user_id` va aquí aunque RLS ya lo exija. RLS dice lo que PUEDES
   -- tocar; esto dice lo que QUIERES tocar. Un coach ve a sus clientes, y
   -- sin esta línea un id ajeno pasaría el filtro y le subiría el contador
   -- a otra persona.
   where id = p_alimento
     and user_id = auth.uid()
  returning veces_usado into v_veces;

  -- Si no era tuyo o ya no existe, no es un error: el alimento se pudo
  -- borrar desde otro dispositivo mientras lo apuntabas. Se devuelve 0 y
  -- la app sigue: perder un contador no vale reventar el registro de una
  -- comida que la persona ya dio por hecha.
  return coalesce(v_veces, 0);
end;
$$;

comment on function public.registrar_uso_alimento(uuid) is
  'Suma uno a veces_usado del alimento guardado, si es de quien llama. '
  'Devuelve el total; 0 si no era suyo.';

-- `from public` NO basta, y esto se comprobó mirándolo, no suponiéndolo:
-- Supabase le da execute a `anon` por permisos por defecto del esquema, y
-- esa concesión es suya, no la hereda de PUBLIC. Quitando solo PUBLIC, un
-- has_function_privilege('anon', ...) seguía diciendo `true`.
--
-- No llegaba a abrir nada -sin sesión auth.uid() es null, ningún user_id
-- casa con null, y encima RLS corta antes-, pero un permiso que no hace
-- falta es un permiso que sobra: el día que alguien toque el `where`, la
-- puerta ya estaría abierta.
revoke all on function public.registrar_uso_alimento(uuid) from public;
revoke all on function public.registrar_uso_alimento(uuid) from anon;
grant execute on function public.registrar_uso_alimento(uuid) to authenticated;


-- ============================ 0033_unidad_del_catalogo.sql ============================

-- Decir en qué se registra cada alimento del catálogo: gramos, piezas o
-- servicios.
--
--  QUÉ HABÍA
--  El catálogo guarda los macros SIEMPRE por 100 g -así vienen de USDA- y
--  `pieza_g` dice cuánto pesa una unidad de comer. La app deducía la unidad
--  del propio dato: si había `pieza_g`, lo ofrecía en piezas; si no, en
--  gramos. Funcionaba mientras la única unidad que no era gramos fuese la
--  pieza, y mientras solo la pusiera una migración a mano.
--
--  QUÉ CAMBIA
--  Ahora el panel puede darlo de alta, y "pieza" no es la única forma de
--  contar: un batido o un suplemento se cuentan por servicio. Cuánto pesa
--  una unidad y cómo se llama esa unidad son dos datos distintos, así que
--  se guardan por separado en vez de adivinar uno del otro.
--
--  LOS MACROS NO SE TOCAN: siguen siendo por 100 g. `unidad` solo dice cómo
--  se le enseña y se le pide la cantidad a la persona; la conversión la
--  hace la app con `pieza_g`. Guardar los macros ya multiplicados haría el
--  dato imposible de auditar contra USDA.

alter table public.alimentos_catalogo
  add column if not exists unidad text not null default 'Gramos';

comment on column public.alimentos_catalogo.unidad is
  'Como se le pide la cantidad a la persona: Gramos, Pieza o Servicio. '
  'Los macros de la fila siguen siendo por 100 g pase lo que pase; para '
  'Pieza y Servicio, pieza_g dice cuanto pesa una y la app convierte.';

-- El relleno va ANTES del check, y no es un detalle: hasta hoy la app
-- ofrecia en piezas todo lo que tuviera `pieza_g` -huevos y tortilla-.
-- Si se quedaran en 'Gramos' por defecto, esos alimentos volverian a
-- pedirse en gramos y seria una regresion silenciosa: nadie veria un
-- error, simplemente el huevo dejaria de contarse por huevos.
update public.alimentos_catalogo
   set unidad = 'Pieza'
 where pieza_g is not null
   and unidad = 'Gramos';

alter table public.alimentos_catalogo
  drop constraint if exists alimentos_catalogo_unidad_valida;

alter table public.alimentos_catalogo
  add constraint alimentos_catalogo_unidad_valida check (
    unidad in ('Gramos', 'Pieza', 'Servicio')
    -- Contar por piezas sin saber cuanto pesa una es imposible: los macros
    -- estan por 100 g y sin ese peso no hay forma de convertir. Mejor que
    -- lo impida la base a que la app ensene "1 pieza = 0 calorias".
    and (unidad = 'Gramos' or pieza_g is not null)
  );

-- La busqueda tiene que devolver la unidad o la app no puede saberla.
--
-- Hay que SOLTARLA antes: `create or replace` no puede cambiar el tipo que
-- devuelve una funcion, y aqui se le anade una columna.
--   ERROR: cannot change return type of existing function
-- Los permisos se van con la funcion, por eso el grant de abajo no sobra.
drop function if exists public.buscar_catalogo(text, integer);

create or replace function public.buscar_catalogo(
  p_texto  text,
  p_limite integer default 25
)
returns table (
  id bigint, nombre text, categoria public.categoria_alimento,
  estado public.estado_alimento, kcal numeric, proteina numeric,
  carbos numeric, grasas numeric, porcion text, porcion_g integer,
  pieza_g integer, unidad text
)
language sql stable security definer set search_path = public, pg_temp
as $$
  with q as (select public.normalizar_texto(coalesce(p_texto, '')) t)
  select distinct on (a.id)
         a.id, a.nombre, a.categoria, a.estado,
         a.kcal, a.proteina, a.carbos, a.grasas, a.porcion, a.porcion_g,
         a.pieza_g, a.unidad
    from public.alimentos_catalogo a
    left join public.alimentos_sinonimos s on s.alimento_id = a.id
   cross join q
   where a.activo
     and length(q.t) >= 2
     and (a.nombre_norm like '%' || q.t || '%' or s.termino_norm like '%' || q.t || '%')
   order by a.id,
            (a.nombre_norm = q.t) desc,
            (a.nombre_norm like q.t || '%') desc,
            length(a.nombre)
   limit least(greatest(p_limite, 1), 50);
$$;

revoke execute on function public.buscar_catalogo(text, integer) from public, anon;
grant  execute on function public.buscar_catalogo(text, integer) to authenticated;


-- ============================ 0034_soltar_tablas_muertas.sql ============================

-- Soltar dos tablas que no usa nadie, y lo que las sujetaba.
--
--  ESTO BORRA COSAS Y NO SE DESHACE. Por eso empieza con una guarda que
--  cuenta filas y ABORTA si encuentra una sola. No es desconfianza del
--  analisis: es que el analisis se hizo un dia y esto se ejecuta otro, y
--  entre medias puede haber entrado un dato.
--
--  QUE SE VA Y POR QUE
--
--  exercise_library — la pantalla de ejercicios de la app NO sale de aqui:
--    lleva 36 ejercicios escritos en el codigo, con sus mapas musculares.
--    La tabla se creo en la 0001 para eso y se quedo vacia.
--
--  exercise_notes NO SE VA, y estuvo a punto de irse. Se saco de la lista
--    al volver atras con las notas por ejercicio, y ahora ademas se USA: la
--    app las guarda aqui en vez de en memoria, asi que la tabla se va a
--    llenar. No hizo falta migracion para eso -la tabla y sus cuatro
--    politicas estan desde la 0001 y la 0002, solo estaban sin usar-.
--
--    Vale la pena quedarse con esto: la tabla estaba vacia el dia que se
--    escribio esta migracion, y una guarda que solo mira si esta vacia
--    habria dicho que si. Vacia no significa muerta; significa que todavia
--    nadie la ha usado.
--
--  consentimientos — la sustituyo la 0031, que puso el consentimiento en
--    columnas de `profiles`. Se queda el dato donde se lee y se va la tabla
--    que ya no lee nadie.
--
--  LO QUE LAS SUJETABA, Y QUE NO ERA OBVIO
--
--  1) `routine_exercises.exercise_id` apunta a exercise_library con una
--     clave foranea. `routine_exercises` esta MUY viva -es la rutina de la
--     gente-, pero la app nunca pide ni escribe esa columna: los ejercicios
--     se guardan por `name`. Comprobado en la base: 16 ejercicios de rutina
--     y 0 con exercise_id. Se suelta la columna primero, y asi la tabla se
--     puede soltar sin `cascade`.
--
--  2) `acepto(text, text)` lee consentimientos. Es de la 0007 y la app no
--     la llama desde que existe la 0031. Se va con su tabla: una funcion
--     que consulta algo que ya no existe es una bomba de relojeria.
--
--  NADA DE `CASCADE`, a proposito. Si manana algo depende de estas tablas
--  y no lo vimos, quiero que el borrado falle y lo diga, no que se lleve
--  por delante lo que sea que dependia.

do $guarda$
declare
  t          text;
  n          bigint;
  con_dato   bigint;
begin
  -- ---- Las tablas, una por una ----
  -- exercise_notes no esta: las notas por ejercicio se quedan.
  foreach t in array array['exercise_library', 'consentimientos'] loop
    if to_regclass('public.' || t) is null then
      raise notice 'public.% ya no existe, nada que hacer', t;
      continue;
    end if;
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then
      raise exception
        'ABORTADO: public.% tiene % fila(s). No se borra NADA. '
        'Si de verdad sobra, vacíala a mano y vuelve a ejecutar esto.', t, n;
    end if;
  end loop;

  -- ---- La columna que sujeta la clave foranea ----
  -- Se pregunta si la columna existe antes de contarla: sin esto, volver a
  -- ejecutar la migracion reventaria al compilar la consulta.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'routine_exercises'
       and column_name  = 'exercise_id'
  ) then
    execute 'select count(*) from public.routine_exercises where exercise_id is not null'
      into con_dato;
    if con_dato > 0 then
      raise exception
        'ABORTADO: % ejercicio(s) de rutina usan exercise_id. '
        'Esa columna se iba a soltar por no usarse; si se usa, para todo.', con_dato;
    end if;
  end if;

  raise notice 'Guarda pasada: las tres tablas vacías y exercise_id sin usar.';
end
$guarda$;

-- ---- A partir de aqui se borra ----
-- El orden importa: primero lo que apunta, despues lo apuntado.

alter table public.routine_exercises drop column if exists exercise_id;

drop function if exists public.acepto(text, text);

drop table if exists public.consentimientos;
drop table if exists public.exercise_library;

-- Aviso para quien monte un proyecto nuevo: `supabase/instalar.sql` sigue
-- creando estas tablas, porque es la foto de la 0001 en adelante. Un
-- proyecto nuevo las creara y esta migracion volvera a soltarlas, que es
-- el comportamiento correcto de una cadena de migraciones. No se toca
-- instalar.sql para no reescribir historia que ya se ejecuto.


-- ============================ 0035_cerrar_escalada_de_privilegios.sql ============================

-- URGENTE: cerrar una escalada de privilegios sin sesión.
--
--  QUE PASABA
--  `nombrar_super_admin(correo)` convierte una cuenta en super admin. Es la
--  funcion de arranque: se pensó para ejecutarse UNA vez desde el editor
--  SQL, al montar el proyecto.
--
--  Su guarda era:
--      if auth.uid() is not null then raise exception ...
--
--  O sea: aborta SI HAY SESION. La intencion era "solo desde el servidor",
--  pero esta al reves para el caso que importa: `anon` no tiene sesion, asi
--  que auth.uid() es null y la guarda LE DEJA PASAR.
--
--  Y los revoke eran `from public` y `from authenticated`. Ninguno alcanza a
--  `anon`: Supabase le concede execute por permisos por defecto del esquema,
--  y esa concesion es suya, no la hereda de PUBLIC. (Es el mismo fallo que
--  ya aparecio en la 0032 con registrar_uso_alimento.)
--
--  Resultado: cualquiera que abriera la app publicada -donde la clave
--  publishable esta a la vista, como debe estar- podia hacer
--
--      POST /rest/v1/rpc/nombrar_super_admin  {"p_correo":"..."}
--
--  y convertir en super admin la cuenta que quisiera. Comprobado contra la
--  base real con un correo inexistente: la funcion se ejecuto y llego hasta
--  el "no hay ninguna cuenta con ese correo". Con un correo de verdad habria
--  hecho el update.
--
--  QUE SE HACE
--  Dos capas, porque una sola ya fallo una vez.

-- ---- Capa 1: que no la pueda llamar nadie desde la API ----
-- Los tres nombrados, en una sola orden. `from public` NO implica a `anon`
-- ni a `authenticated`: Supabase les concede execute por permisos por
-- defecto del esquema, y esa concesion es suya. Escribir solo `from public`
-- -que es lo que habia- es exactamente el fallo que se esta arreglando.
revoke execute on function public.nombrar_super_admin(text) from public, anon, authenticated;

-- ---- Capa 2: que la guarda mire lo que toca ----
-- No "¿hay sesion?" sino "¿quien eres?". Los roles con los que entra la API
-- son anon y authenticated; desde el editor SQL se entra como postgres, y
-- una funcion de servidor entra como service_role. Asi, aunque manana
-- alguien vuelva a conceder el permiso por error, la funcion se niega.
create or replace function public.nombrar_super_admin(p_correo text)
returns text
language plpgsql security definer set search_path = public, pg_temp, auth
as $$
declare v_id uuid;
begin
  if current_user in ('anon', 'authenticated') then
    raise exception
      'Esta funcion solo se ejecuta desde el servidor (editor SQL o service_role), '
      'nunca desde la app.';
  end if;

  select id into v_id from auth.users where email = lower(trim(p_correo));
  if v_id is null then
    raise exception 'No hay ninguna cuenta con el correo %. Registrate primero en la app.', p_correo;
  end if;

  update public.profiles set role = 'super_admin', activo = true where id = v_id;
  if not found then
    raise exception 'La cuenta % existe pero no tiene perfil', p_correo;
  end if;

  return 'Listo: ' || p_correo || ' ya es super admin';
end $$;

revoke execute on function public.nombrar_super_admin(text) from public, anon, authenticated;


-- ---- Y de paso, la otra que tampoco tenia guarda ----
-- `limpiar_uso_ia()` borra el consumo de IA de hace mas de 30 dias. Es
-- mantenimiento y no filtra nada, pero no hay ninguna razon para que la
-- pueda disparar alguien sin sesion.
revoke execute on function public.limpiar_uso_ia() from public, anon, authenticated;


-- ---- El barrido, que es lo que impide que se repita ----
-- Todas las funciones SECURITY DEFINER de `public` dejan de estar al alcance
-- de `anon`. Saltarse RLS es exactamente su trabajo, asi que ninguna deberia
-- poder llamarla alguien sin identificar.
--
-- Antes de registrarse o entrar, la app no llama a ninguna RPC: el registro
-- y el login van por /auth/v1/, que es otra cosa. Por eso esto no rompe el
-- arranque.
--
-- Se hace en bucle y no a mano para que alcance tambien a las que se
-- anadan manana sin acordarse de revocar.
do $barrido$
declare
  f record;
  n int := 0;
begin
  for f in
    select p.oid::regprocedure as firma
      from pg_proc p
      join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public'
       and p.prosecdef
       and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from anon', f.firma);
    n := n + 1;
  end loop;
  raise notice 'Funciones SECURITY DEFINER cerradas a anon: %', n;
end
$barrido$;


-- ============================ 0036_sueno_y_cintura.sql ============================

-- Dos datos que le faltaban al entrenador para leer bien una semana.
--
--  1. SUEÑO
--
--  El chequeo semanal preguntaba hambre, energia y antojo. Hambre alta con
--  energia baja se leia como "el deficit es demasiado" y se subian
--  calorias. Pero eso mismo lo produce dormir cinco horas, y ahi subir o
--  bajar calorias da igual: el problema no esta en la comida.
--
--  Sin esta pregunta la IA no puede distinguir los dos casos, y va a mover
--  calorias por un problema de descanso. Eso no se arregla nunca.
--
--  Se mete en el hueco que deja el antojo. La columna `apetito` NO se
--  borra: tiene el historico de quien ya lo contesto, y borrarlo seria
--  perder datos de verdad por un cambio de formulario. Simplemente se deja
--  de preguntar.
--
--  2. CINTURA
--
--  Va en weight_logs y no en el chequeo, a proposito: es una medida del
--  cuerpo, no una sensacion, y ahi ya hay una fila por fecha. Asi da
--  tendencia gratis y se apunta cuando toca, no cada semana.
--
--  Por que importa para el cambio fisico: la bascula no distingue grasa de
--  agua de musculo. La cintura si. Y hace medible el mejor caso que el
--  ajuste semanal ya intenta detectar -peso plano con volumen subiendo, o
--  sea recomposicion-, que hoy solo se DEDUCE del entreno.

alter table public.chequeos_semanales
  add column if not exists sueno smallint
    check (sueno is null or sueno between 1 and 5);

comment on column public.chequeos_semanales.sueno is
  'Como durmio, del 1 al 5, con 3 = normal. Sirve para no confundir un '
  'deficit excesivo con falta de descanso: dan las mismas respuestas en '
  'hambre y energia y se arreglan de forma distinta.';

comment on column public.chequeos_semanales.apetito is
  'YA NO SE PREGUNTA. Medía casi lo mismo que `hambre` -la gente las '
  'contestaba igual- y ocupaba una de las tres preguntas del formulario. '
  'La columna se queda por el historico de quien si la contesto.';

alter table public.weight_logs
  add column if not exists cintura_cm numeric(5,1)
    check (cintura_cm is null or cintura_cm between 40 and 200);

comment on column public.weight_logs.cintura_cm is
  'Cintura en centimetros, opcional. Se mide de vez en cuando, no cada '
  'dia. Es lo unico que distingue perder grasa de perder peso: la bascula '
  'baja igual por agua, por musculo o por grasa, y la cintura no.';


-- ============================ 0037_analisis_de_fotos.sql ============================

-- Que la IA compare las fotos de progreso, una vez al mes.
--
--  POR QUE LAS FOTOS Y NO OTRA MEDIDA MAS
--
--  Cada medida que ya hay falla en algo distinto. La bascula no distingue
--  grasa de agua de musculo. La cintura si separa grasa, pero solo en un
--  punto del cuerpo. Las fotos enseñan DONDE esta cambiando, que es lo que
--  ninguna de las dos ve.
--
--  Importa en un caso concreto: peso plano, cintura plana, pero espalda y
--  hombros mas marcados. Eso es recomposicion -gano musculo y perdio grasa
--  a la vez- y las otras dos medidas dirian "estancado" cuando va bien. Es
--  justo el momento en que la gente abandona por leer mal sus datos.
--
--  EL CONSENTIMIENTO NO ES UN FORMALISMO
--
--  Hasta hoy las fotos NUNCA salen de aqui: el bucket es privado y la app
--  las mira con URLs firmadas. Analizarlas las manda a Anthropic, y eso es
--  una cosa distinta de mandar numeros.
--
--  Fotos de cuerpo de una persona identificable son datos personales
--  sensibles bajo la LFPDPPP, y esa ley pide consentimiento EXPRESO. Por
--  eso `fotos_ia_ok` arranca en NULL y no en `true`: null es "todavia no se
--  le ha preguntado", false es "dijo que no". Un `default true` convertiria
--  a todo el que ya subio fotos en alguien que consintio sin que se lo
--  preguntaran, que es exactamente lo que la ley prohibe.
--
--  Quien diga que no sigue subiendo fotos y viendolas. Solo no se analizan.

-- ---------------------------------------------------------------------
--  1. El permiso, por persona
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists fotos_ia_ok boolean;

comment on column public.profiles.fotos_ia_ok is
  'Si acepto que la IA analice sus fotos de progreso. NULL = todavia no se '
  'le ha preguntado; false = dijo que no. Nunca se rellena solo: solo lo '
  'escribe la persona desde la pantalla que explica que se manda y adonde.';

-- Cuando lo dijo. Sin esto no hay forma de demostrar que se pregunto antes
-- de mandar nada, que es justo lo que habria que enseñar si alguien lo
-- reclama.
alter table public.profiles
  add column if not exists fotos_ia_fecha timestamptz;

-- ---------------------------------------------------------------------
--  2. El analisis guardado
-- ---------------------------------------------------------------------
--  Se guarda el TEXTO, nunca las imagenes ni nada derivado de ellas que
--  pueda reconstruirlas. Al sexto mes, poder leer "que se veia en agosto"
--  vale mas que el analisis de este mes: es la unica forma de que alguien
--  vea de verdad cuanto lleva andado.
create table if not exists public.analisis_fotos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,

  -- El mes al que corresponde, como 'AAAA-MM'. Uno por mes y persona: si se
  -- vuelve a pedir el mismo mes se pisa, no se acumula.
  mes           text not null check (mes ~ '^\d{4}-\d{2}$'),

  -- Las dos series que se compararon, en claves de semana ISO. Sirven para
  -- saber DE QUE habla el texto, y para no repetir la misma comparacion.
  semana_nueva  text not null check (semana_nueva ~ '^\d{4}-W\d{2}$'),
  semana_vieja  text not null check (semana_vieja ~ '^\d{4}-W\d{2}$'),
  -- Y contra la primera serie de todas, si habia. Mes a mes casi nunca se
  -- nota nada, y es donde se abandona; contra el punto de partida si.
  semana_base   text check (semana_base is null or semana_base ~ '^\d{4}-W\d{2}$'),

  -- Lo que la IA vio A CIEGAS, sin conocer peso ni cintura. Se guarda
  -- aparte del mensaje final a proposito: es lo unico que se puede volver a
  -- comparar el mes que viene sin mandar las fotos viejas otra vez.
  visto         text,
  -- El mensaje que lee la persona, ya reconciliado con los numeros.
  mensaje       text not null,

  creado        timestamptz not null default now(),

  unique (user_id, mes)
);

create index if not exists analisis_fotos_persona_mes
  on public.analisis_fotos (user_id, mes desc);

alter table public.analisis_fotos enable row level security;

-- Solo lo suyo. `puede_ver` deja tambien al coach que la persona acepto,
-- igual que con el resto de sus datos.
drop policy if exists "analisis fotos: ver" on public.analisis_fotos;
create policy "analisis fotos: ver" on public.analisis_fotos
  for select using ( public.puede_ver(user_id) );

-- NADIE escribe esto desde el navegador. Lo escribe la funcion `asistente`
-- con su clave de servicio, despues de comprobar la sesion y el permiso.
-- Sin insert ni update para `authenticated`, un token robado no puede
-- inventarle a nadie un analisis de sus fotos.
grant select on public.analisis_fotos to authenticated;
revoke insert, update, delete on public.analisis_fotos from authenticated;

-- Y explicitamente fuera del alcance de `anon`. `revoke ... from public` NO
-- alcanza a `anon`: Supabase le concede permisos por las opciones por
-- defecto del esquema, y ese descuido ya aparecio en una revision anterior.
revoke all on public.analisis_fotos from anon;


-- ============================ 0038_avisos_con_la_fecha_del_telefono.sql ============================

-- Los avisos del entrenador miraban el dia equivocado.
--
--  EL FALLO, MEDIDO
--
--  Las tres funciones usaban `current_date`, que en Postgres va en UTC. Las
--  comidas, en cambio, se guardan con `entry_date` = la fecha del TELEFONO.
--
--  Desde las 18:00 de Mexico, para la base ya es mañana. Asi que la ventana
--  de siete dias incluia un dia que todavia no podia tener nada apuntado y
--  descartaba el mas antiguo que si lo tenia.
--
--  Medido en produccion el 13 de agosto de 2026 a las 19:39 hora de Mexico:
--
--    now() en UTC ................................. 2026-08-14 01:39
--    current_date (el que usaban las funciones) ... 2026-08-14
--    la fecha real en Mexico ...................... 2026-08-13
--    dias apuntados en [current_date-6, current_date] ... 6
--    dias apuntados en la ventana correcta ............. 7
--
--  Consecuencia: "racha" es IMPOSIBLE de conseguir si abres la app por la
--  tarde. Desde las 18:00 la ventana siempre incluye un dia vacio, asi que
--  nunca llega a 7 de 7, y sale "semana_buena" en su lugar. Encaja con los
--  datos: el unico aviso de racha salio un dia a las 14:56, cuando en UTC
--  todavia era el mismo dia.
--
--  "ausente" y "estancado" tambien se corrian un dia. Ahi duele menos
--  -esperar 4 dias en vez de 3-, pero es el mismo error.
--
--  EL ARREGLO
--
--  El telefono dice que dia es para el, igual que ya hace al guardar cada
--  comida. Es la unica fuente coherente: si el dato se escribe con la fecha
--  del telefono, tiene que leerse con la fecha del telefono.
--
--  Con un tope: si la fecha que manda se aleja mas de un dia de la del
--  servidor, se ignora. Un dia es todo el margen que necesita cualquier
--  zona horaria del mundo, y asi nadie se fabrica una racha mandando una
--  fecha inventada.
--
--  Se BORRAN y se recrean en vez de `create or replace`: añadir un
--  parametro no reemplaza la funcion, crea otra al lado, y la vieja -la que
--  tiene el fallo- seguiria ahi y seguiria siendo llamable.

-- El orden importa: guardar_aviso llama a aviso_pendiente, que llama a
-- motivo_de_aviso. Se sueltan de fuera hacia dentro.
drop function if exists public.guardar_aviso(public.motivo_aviso, text);
drop function if exists public.aviso_pendiente(uuid);
drop function if exists public.motivo_de_aviso(uuid);

-- ---------------------------------------------------------------------
--  El dia de esta persona, con tope de cordura
-- ---------------------------------------------------------------------
create or replace function public.dia_de_la_persona(p_hoy date)
returns date
language sql immutable
as $$
  select case
           when p_hoy is null then current_date
           when abs(p_hoy - current_date) > 1 then current_date
           else p_hoy
         end;
$$;

comment on function public.dia_de_la_persona(date) is
  'La fecha del telefono, si es creible. Mas de un dia de diferencia con el '
  'servidor no es una zona horaria: es un reloj mal puesto o alguien '
  'intentando fabricarse una racha.';

-- ---------------------------------------------------------------------
--  Que aviso toca, si es que toca alguno
-- ---------------------------------------------------------------------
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
  select goal into v_objetivo from public.profiles where id = p_usuario;
  if v_objetivo = 'bajar' then
    select weight_kg into v_peso_nuevo
      from public.weight_logs where user_id = p_usuario
      order by log_date desc limit 1;
    select weight_kg into v_peso_viejo
      from public.weight_logs
     where user_id = p_usuario and log_date <= v_hoy - 14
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

revoke execute on function public.motivo_de_aviso(uuid, date) from public, anon;
grant  execute on function public.motivo_de_aviso(uuid, date) to authenticated;

-- ---------------------------------------------------------------------
--  Toca mandarlo, o ya se lo dije
-- ---------------------------------------------------------------------
create or replace function public.aviso_pendiente(p_usuario uuid, p_hoy date default null)
returns public.motivo_aviso
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare v_motivo public.motivo_aviso;
begin
  v_motivo := public.motivo_de_aviso(p_usuario, p_hoy);
  if v_motivo is null then return null; end if;

  -- Ya hay uno sin leer: no se amontonan.
  if exists (select 1 from public.avisos_coach
              where user_id = p_usuario and visto_en is null) then
    return null;
  end if;

  -- El mismo motivo, no antes de siete dias. Aqui SI se usa now(): es
  -- tiempo transcurrido de verdad, no "que dia es para esta persona".
  if exists (select 1 from public.avisos_coach
              where user_id = p_usuario and motivo = v_motivo
                and creado_en > now() - interval '7 days') then
    return null;
  end if;

  return v_motivo;
end $$;

revoke execute on function public.aviso_pendiente(uuid, date) from public, anon;
grant  execute on function public.aviso_pendiente(uuid, date) to authenticated;

-- ---------------------------------------------------------------------
--  Guardar el aviso ya escrito
--
--  Funcion y no INSERT directo: si la app pudiera insertar, cualquiera se
--  escribiria sus propios avisos.
--
--  Lleva la MISMA fecha que la comprobacion de antes. Sin ella, el aviso se
--  pedia con la fecha del telefono y se guardaba comprobando con la del
--  servidor: las dos podian dar motivos distintos y el guardado fallaba con
--  "Ese aviso no toca ahora" despues de haber pagado la consulta de IA.
-- ---------------------------------------------------------------------
create or replace function public.guardar_aviso(
  p_motivo public.motivo_aviso, p_texto text, p_hoy date default null)
returns bigint
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_yo uuid := auth.uid();
  v_id bigint;
begin
  if v_yo is null then
    raise exception 'Necesitas sesion';
  end if;
  if public.aviso_pendiente(v_yo, p_hoy) is distinct from p_motivo then
    raise exception 'Ese aviso no toca ahora';
  end if;

  insert into public.avisos_coach (user_id, motivo, texto)
  values (v_yo, p_motivo, left(btrim(p_texto), 400))
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.guardar_aviso(public.motivo_aviso, text, date) from public, anon;
grant  execute on function public.guardar_aviso(public.motivo_aviso, text, date) to authenticated;

revoke execute on function public.dia_de_la_persona(date) from public, anon;
grant  execute on function public.dia_de_la_persona(date) to authenticated;


-- ============================ 0039_el_tope_diario_se_reinicia_a_medianoche.sql ============================

-- El tope diario de IA se reiniciaba a las 6 de la tarde.
--
--  LO MEDIDO, en la cuenta de Eduardo el 13 de agosto de 2026:
--
--    2026-08-14: 3 consultas  (la ultima el 13 ago a las 19:27)
--    2026-08-13: 1 consulta   (la ultima el 13 ago a las 11:xx)
--
--  Dos filas de dias distintos, y las cuatro consultas son del mismo dia
--  mexicano. `gastar_consulta_ia` usaba `current_date`, que va en UTC:
--  desde las 18:00 de Mexico ya es el dia siguiente y el contador vuelve a
--  cero.
--
--  A quien lo usa esto le REGALA consultas, asi que nadie se queja. Pero el
--  tope no esta para racionar: esta para que un token robado no pueda
--  vaciar la cuenta en una noche. Y tal como estaba, se podia gastar el
--  DOBLE del tope en un solo dia usandolo a caballo de las 18:00.
--
--  POR QUE AQUI NO SE USA LA FECHA DEL TELEFONO
--
--  En los avisos del entrenador (0038) el arreglo fue que el telefono
--  mandara su fecha, porque alli el dato que se lee -entry_date- tambien se
--  escribe con la fecha del telefono, y habia que leerlo igual que se
--  escribe.
--
--  Aqui es al reves. Si el cliente dijera que dia es, podria reiniciarse el
--  tope cuando quisiera con solo mandar una fecha distinta, que es
--  exactamente el agujero que este tope existe para tapar. Un limite de
--  gasto no puede depender de lo que diga quien gasta.
--
--  Asi que se fija en la zona horaria de la app, que es mexicana de
--  principio a fin. Para cualquier persona en Mexico el corte pasa a ser la
--  medianoche de verdad, y nadie puede moverlo.

create or replace function public.gastar_consulta_ia(
  usuario uuid,
  tope    integer default 40
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  usadas integer;
  -- El dia de la persona, no el del servidor. Lo decide la base y no quien
  -- llama: de eso depende que el tope signifique algo.
  v_dia  date := (now() at time zone 'America/Mexico_City')::date;
begin
  select consultas into usadas
    from public.ia_uso
   where user_id = usuario and dia = v_dia
   for update;

  if usadas is null then
    insert into public.ia_uso(user_id, dia, consultas)
    values (usuario, v_dia, 1);
    return tope - 1;
  end if;

  if usadas >= tope then
    return -1;                       -- se acabo por hoy; no se suma nada
  end if;

  update public.ia_uso
     set consultas = consultas + 1, ultima_en = now()
   where user_id = usuario and dia = v_dia;

  return tope - usadas - 1;
end;
$$;

-- Se rehacen porque `create or replace` no toca los permisos, pero dejarlo
-- escrito evita que un dia se recree en otro sitio sin ellos. Solo la
-- funcion `asistente` la llama, con su clave de servicio: ni el navegador
-- ni anon tienen por que poder gastar consultas de nadie.
revoke all on function public.gastar_consulta_ia(uuid, integer) from public, anon, authenticated;

-- Las filas que ya quedaron partidas por el corte viejo no se tocan: son el
-- historial de lo que de verdad se gasto, y reescribirlo para que cuadre
-- con el corte nuevo seria falsear el unico registro que hay del consumo.
-- Se limpian solas al mes, como el resto.


-- ============================ 0040_devolver_consulta_ia.sql ============================

-- Que una averia de Anthropic no le cueste una consulta a nadie.
--
--  LO QUE PASO, EN LOS REGISTROS DEL 18 DE AGOSTO DE 2026:
--
--    11:37:16  ERROR  asistente: Error: 529 {"type":"overloaded_error"}
--    11:37:30  ERROR  asistente: Error: 529 {"type":"overloaded_error"}
--    11:37:49  ERROR  asistente: Error: 529 {"type":"overloaded_error"}
--    11:42:48  ERROR  asistente: Error: 529 {"type":"overloaded_error"}
--
--  529 es Anthropic diciendo "estoy saturado". Un tropiezo de un segundo,
--  no una averia. Pero cada uno de esos cuatro intentos gasto una de las
--  quince consultas del dia y no devolvio nada a cambio.
--
--  POR QUE EL TOPE SE COBRA ANTES Y NO DESPUES
--
--  Tiene que ser antes: si se cobrara al terminar, mil peticiones a la vez
--  pasarian todas el filtro antes de que ninguna acabe, y el tope no
--  serviria para lo unico que existe -que un token robado no vacie la
--  cuenta en una noche-.
--
--  Asi que se cobra antes y se DEVUELVE cuando el fallo es del servidor.
--
--  ESTO NO ABRE NINGUN AGUJERO
--
--  Solo la funcion `asistente` puede llamar a esto -con su clave de
--  servicio- y solo cuando la respuesta fue 429, 5xx o 529. Nadie puede
--  provocar un 529 a voluntad, asi que no hay forma de usarlo para
--  regalarse consultas.
--
--  Y nunca sube del tope: si el contador ya esta en cero, se queda en cero.

create or replace function public.devolver_consulta_ia(usuario uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  usadas integer;
  -- El mismo dia que usa gastar_consulta_ia, o se devolveria en la fila
  -- equivocada a partir de las 18:00 de Mexico. Ese fallo ya se arreglo una
  -- vez en la 0039 y no puede volver por aqui.
  v_dia  date := (now() at time zone 'America/Mexico_City')::date;
begin
  select consultas into usadas
    from public.ia_uso
   where user_id = usuario and dia = v_dia
   for update;

  -- Sin fila o ya en cero no hay nada que devolver. `greatest(...,0)` es el
  -- freno de verdad: aunque esto se llamara de mas, el contador nunca baja
  -- de cero y nadie se regala consultas.
  if usadas is null or usadas <= 0 then
    return 0;
  end if;

  update public.ia_uso
     set consultas = greatest(usadas - 1, 0)
   where user_id = usuario and dia = v_dia;

  return usadas - 1;
end;
$$;

-- Igual que gastar_consulta_ia: solo la funcion `asistente` con su clave de
-- servicio. Ni el navegador ni anon tienen por que tocar el contador de
-- nadie.
revoke all on function public.devolver_consulta_ia(uuid) from public, anon, authenticated;


-- ============================ 0041_plan_lista_no_cuenta_archivados.sql ============================

-- La lista de Plan decia «con plan» de gente sin plan.
--
--  LO QUE PASABA
--
--  El entrenador abre Plan, entra en alguien, pulsa «Quitar el plan». La app
--  manda un DELETE, el cliente deja de ver su plan al instante... y en la
--  lista del entrenador esa persona sigue apareciendo como «con plan».
--
--  Comprobado contra Postgres:
--
--    con el plan escrito   ->  tiene_plan: true
--    la fila tras quitarlo ->  activo: true, archivado: true
--    lo que ve el coach    ->  tiene_plan: true   <- miente
--    lo que ve el cliente  ->  0 planes
--
--  POR QUE
--
--  Dos decisiones correctas que juntas fallan:
--
--   1. Borrar no borra. El trigger de la 0007 marca `archivado_en` y cancela
--      el DELETE. Pero NO toca `activo`, asi que la fila archivada sigue
--      teniendo activo = true.
--
--   2. `plan_lista` es SECURITY DEFINER, y eso se salta el RLS. La politica
--      «planes: ver» ya filtra `archivado_en is null`, asi que en cualquier
--      consulta normal lo archivado no existe. Aqui si existe, y el
--      `exists(... where pl.activo)` lo contaba.
--
--  El resto de la app no lo notaba porque todo lo demas pasa por PostgREST,
--  con RLS. Esta funcion era el unico sitio que miraba `planes` por debajo.
--
--  EL ARREGLO
--
--  Anadir `pl.archivado_en is null` al exists. Se prefiere eso a apagar
--  `activo` al archivar: `activo` significa «es el plan vigente de esta
--  persona» y `archivado_en` significa «esto ya no existe». Son dos cosas
--  distintas y mezclarlas haria que restaurar un archivado -que la 0007
--  permite- dejara el plan apagado sin motivo.
--
--  Lo demas de la funcion no cambia. Se reescribe entera porque
--  `create or replace` lo pide.

create or replace function public.plan_lista()
returns table (
  id uuid, nombre text, correo text, inscrito_en timestamptz, tiene_plan boolean
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  -- Esta lista es de quien entrena. Un cliente se veria a si mismo -no es
  -- una fuga, son sus datos- pero su plan lo lee por otro sitio, y una
  -- lista de una persona en la pantalla de coach solo confunde.
  --
  -- Devuelve vacio en vez de reventar: la app la pide en la misma carga
  -- para todos los roles, y una excepcion aqui llenaria de errores rojos
  -- la pantalla de gente que no ha hecho nada mal.
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    return;
  end if;

  return query
  select p.id,
         p.full_name::text,
         u.email::text,
         i.inscrito_en,
         exists (select 1 from public.planes pl
                  where pl.user_id = p.id
                    and pl.activo
                    -- SIN ESTO la lista dice «con plan» de quien ya no lo
                    -- tiene. Aqui hace falta a mano: al ser security
                    -- definer, el RLS que lo filtra en el resto de la app
                    -- no se aplica.
                    and pl.archivado_en is null) as tiene_plan
    from public.plan_inscritos i
    join public.profiles p on p.id = i.cliente_id
    join auth.users u on u.id = p.id
   where i.baja_en is null
     and public.puede_ver(i.cliente_id)
   order by p.full_name;
end $$;

revoke execute on function public.plan_lista() from public, anon;
grant  execute on function public.plan_lista() to authenticated;


-- ---------------------------------------------------------------------
--  Comprobacion
-- ---------------------------------------------------------------------
-- Como coach, tras quitarle el plan a un cliente (debe dar false):
--   select nombre, tiene_plan from public.plan_lista();


-- ============================ 0042_como_va_cada_persona.sql ============================

-- Que el entrenador vea de un vistazo como va cada persona.
--
--  QUE RESUELVE
--
--  Hoy, para saber como va alguien, el entrenador tiene que abrirle el plan
--  y adivinar. No hay ningun sitio donde se vea si esta apuntando, si el
--  peso se mueve, si entrena o si subio sus fotos. Con dos clientes se lleva
--  en la cabeza; con veinte, no.
--
--  Aqui van las dos piezas de servidor:
--
--   1. `plan_metricas(cliente)` — todos sus numeros en una sola llamada.
--   2. `analisis_cliente` — donde se guarda lo que escribe la IA sobre eso.
--
--  POR QUE UNA FUNCION Y NO QUE LA APP PIDA LAS TABLAS
--
--  Son siete tablas y unos cuantos calculos por ventanas de 7 y 30 dias.
--  Hacerlo desde la app serian siete viajes por cliente y la misma
--  aritmetica repetida en JavaScript. Y sobre todo: la app tendria que
--  traerse el diario ENTERO de otra persona para contar dias, cuando lo
--  unico que necesita es el numero.
--
--  Va como SECURITY DEFINER pero con `puede_ver` dentro, que es la misma
--  regla que usa el RLS. Sin esa comprobacion seria una fuga: cualquiera
--  podria pedir las metricas de cualquiera sabiendo su id.

-- ---------------------------------------------------------------------
--  1. Las metricas, en una sola llamada
-- ---------------------------------------------------------------------
create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Por eso van los dos extremos de cada
    -- ventana y no un solo numero.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'hace_7',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date <= v_hoy - 7 order by w.log_date desc limit 1),
        'hace_30',     (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date <= v_hoy - 30 order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30)
      )
    ),
    'cintura', (
      select jsonb_build_object('cm', w.cintura_cm, 'dia', w.log_date)
        from public.weight_logs w
       where w.user_id = p_cliente
         and w.cintura_cm is not null
       order by w.log_date desc limit 1
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    -- Quien deja de apuntar suele haber dejado el plan una semana antes. Es
    -- lo primero que un entrenador quiere ver.
    'diario', (
      select jsonb_build_object(
        'dias_7',   count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 7),
        'dias_30',  count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 30),
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
        ),
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo se cuenta CUANTAS hay y de que semana. Ni rutas ni nada que
    -- permita mirarlas: esto lo lee un entrenador en una lista, y las fotos
    -- tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- Su plan ----
    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  2. Lo que la IA escribe sobre esa persona
-- ---------------------------------------------------------------------
--  Se guarda para no volver a pagarlo. Un analisis cuesta una consulta del
--  tope diario del entrenador, y con veinte clientes abrir la ficha de cada
--  uno se comeria el tope entero antes de terminar la lista.
--
--  Uno por cliente: al pedirlo otra vez se pisa el anterior. No es
--  historial —para eso estan los numeros, que si se guardan enteros— sino
--  "lo ultimo que se penso de esta persona".
create table if not exists public.analisis_cliente (
  cliente_id  uuid primary key references auth.users(id) on delete cascade,

  -- Quien lo pidio. Sirve para saber a quien se le cobro la consulta y,
  -- sobre todo, para no enseñarle a un entrenador el analisis que escribio
  -- otro sobre la misma persona.
  pedido_por  uuid not null references auth.users(id) on delete cascade,

  mensaje     text not null check (length(mensaje) <= 4000),

  -- Los numeros con los que se escribio, tal cual. Sin esto, dentro de dos
  -- semanas el texto dice "va bajando bien" y no hay forma de saber de que
  -- cifras hablaba.
  datos       jsonb not null default '{}'::jsonb,

  creado_en   timestamptz not null default now()
);

alter table public.analisis_cliente enable row level security;

-- Lo ve quien puede ver a esa persona: su entrenador y el super admin.
--
-- EL CLIENTE NO. Es lo unico de la app que se escribe SOBRE alguien y no
-- PARA alguien: son notas de trabajo del entrenador, con el tono que se usa
-- entre profesionales -"lleva tres semanas sin apuntar, probablemente
-- abandono"-. Enseñarselo al cliente cambiaria lo que la IA puede decir.
drop policy if exists "analisis_cliente: ver" on public.analisis_cliente;
create policy "analisis_cliente: ver" on public.analisis_cliente
  for select using (
    cliente_id <> auth.uid() and public.puede_ver(cliente_id)
  );

drop policy if exists "analisis_cliente: escribir" on public.analisis_cliente;
create policy "analisis_cliente: escribir" on public.analisis_cliente
  for insert with check (
    cliente_id <> auth.uid() and public.puede_ver(cliente_id) and pedido_por = auth.uid()
  );

drop policy if exists "analisis_cliente: actualizar" on public.analisis_cliente;
create policy "analisis_cliente: actualizar" on public.analisis_cliente
  for update using ( cliente_id <> auth.uid() and public.puede_ver(cliente_id) )
             with check ( cliente_id <> auth.uid() and public.puede_ver(cliente_id) );

grant select, insert, update on public.analisis_cliente to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Como coach, sobre un cliente suyo (debe devolver el JSON):
--   select public.plan_metricas('<id-del-cliente>');
--
-- Sobre alguien que no es suyo (debe FALLAR):
--   select public.plan_metricas('<id-ajeno>');


-- ============================ 0043_buscar_a_quien_inscribir.sql ============================

-- Inscribir en Plan escribiendo el NOMBRE, no el correo exacto.
--
--  LO QUE HABIA
--
--  Un `prompt()` del navegador pidiendo el correo. Tal cual:
--
--      ¿Que correo? Tiene que ser alguien ya registrado en la app.
--
--  Para inscribir a Lety habia que saberse su correo de memoria y
--  escribirlo entero y sin erratas. Una letra mal y sale «No hay ninguna
--  cuenta con ese correo», sin decir cual de las que hay se le parece.
--
--  Ahora se escribe «lety» y salen las personas que se llaman asi, con su
--  correo debajo para distinguir a dos que se llamen igual.
--
--  A QUIEN DEJA VER
--
--  A los mismos que `plan_inscribir` deja inscribir, y esto NO es un
--  detalle: si buscara entre todos, un entrenador escribiria una letra y
--  leeria los nombres y correos de los clientes de otros. La lista sale de
--  `puede_ver`, la misma regla del RLS, asi que un coach solo ve a los
--  suyos y el super admin a todos.
--
--  Y devuelve `ya_inscrito` para poder decirlo en la lista. Sin eso, quien
--  ya esta dentro se vuelve a tocar, no pasa nada visible —el insert es
--  `on conflict do nothing`— y parece que la app no responde.

create or replace function public.plan_buscar(p_texto text default '', p_limite int default 20)
returns table (id uuid, nombre text, correo text, ya_inscrito boolean)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_busca text := public.normalizar_texto(coalesce(p_texto, ''));
begin
  -- Vacio en vez de excepcion, igual que `plan_lista`: la app la llama al
  -- teclear y un error aqui llenaria la pantalla de rojo a quien solo
  -- estaba escribiendo.
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    return;
  end if;

  -- Sin texto no se devuelve nada. Es a proposito: una lista con TODOS al
  -- abrir es justo lo que hacia inutil la pantalla de clientes del panel,
  -- y aqui ademas se busca para inscribir a alguien concreto.
  if length(v_busca) < 2 then
    return;
  end if;

  return query
  select p.id,
         -- A text los dos: `full_name` es text pero `email` es varchar(255),
         -- y una funcion que declare `correo text` y devuelva la columna a
         -- pelo revienta AL EJECUTARSE, no al crearse. Ya tumbo esta misma
         -- pantalla una vez.
         p.full_name::text,
         u.email::text,
         exists (select 1 from public.plan_inscritos i
                  where i.cliente_id = p.id and i.baja_en is null) as ya_inscrito
    from public.profiles p
    join auth.users u on u.id = p.id
   where public.puede_ver(p.id)
     -- Uno mismo fuera: nadie se inscribe a si mismo en su propia lista de
     -- clientes, y aparecer ahi solo confunde.
     and p.id <> auth.uid()
     -- Una cuenta suspendida no puede llevar plan.
     and coalesce(p.activo, true)
     -- Por nombre O por correo, las dos sin acentos ni mayusculas: quien
     -- busca "lety" tiene que encontrar a "Leticia" y a "LETY".
     and (public.normalizar_texto(p.full_name) like '%' || v_busca || '%'
       or public.normalizar_texto(u.email::text) like '%' || v_busca || '%')
   order by p.full_name
   limit least(greatest(coalesce(p_limite, 20), 1), 50);
end $$;

revoke execute on function public.plan_buscar(text, int) from public, anon;
grant  execute on function public.plan_buscar(text, int) to authenticated;


-- ---------------------------------------------------------------------
--  Y que se pueda inscribir por id, no solo por correo
-- ---------------------------------------------------------------------
--  `plan_inscribir(correo)` se queda como esta —la usa quien prefiera
--  teclear el correo, y no hay motivo para romperla—. Esta es para cuando
--  ya se eligio a alguien de la lista: mandar su correo de vuelta para que
--  el servidor lo busque otra vez seria dar un rodeo y, si dos cuentas
--  compartieran correo por lo que fuera, elegir a ciegas.
create or replace function public.plan_inscribir_id(p_cliente uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    raise exception 'No puedes inscribir a nadie en Plan';
  end if;

  -- LA MISMA PUERTA QUE LA OTRA. Un id se adivina peor que un correo, pero
  -- "peor" no es "no": sin esto, un coach inscribiria en su Plan a
  -- cualquiera cuyo id se hubiera cruzado por delante.
  if not public.puede_ver(p_cliente) then
    raise exception 'Esa persona no es cliente tuyo';
  end if;

  insert into public.plan_inscritos (cliente_id, inscrito_por)
  values (p_cliente, auth.uid())
  on conflict (cliente_id) where baja_en is null do nothing;

  return p_cliente;
end $$;

revoke execute on function public.plan_inscribir_id(uuid) from public, anon;
grant  execute on function public.plan_inscribir_id(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Como coach, buscando a alguien suyo (debe devolver filas):
--   select * from public.plan_buscar('lety');
--
-- Buscando a alguien de otro entrenador (debe devolver VACIO):
--   select * from public.plan_buscar('<nombre-ajeno>');


-- ============================ 0044_el_coach_ve_los_ajustes.sql ============================

-- Que el entrenador vea QUE calorias se le cambiaron y POR QUE.
--
--  LO QUE YA HABIA
--
--  El cierre de semana lleva funcionando desde la 0024: cada persona
--  contesta como le fue -hambre, energia, sueño-, la IA decide si tocarle
--  las calorias de la semana que entra, y TODO queda guardado:
--
--      ajusto       ¿se le movieron las calorias?
--      cal_antes    con cuantas venia
--      cal_despues  con cuantas se queda
--      motivo       por que se hizo lo que se hizo
--
--  El `motivo` se guarda literalmente «para el historial, no para la
--  pantalla». Y ahi lleva desde entonces: guardado y sin que nadie lo lea.
--
--  LO QUE FALTABA
--
--  El entrenador nunca lo vio. La politica de la 0024 le deja leer los
--  chequeos —«el coach los VE, solo el dueño los EDITA»— pero
--  `plan_metricas` solo devolvia el ultimo hambre, energia, sueño y nota.
--  Los cuatro campos del ajuste no salian por ningun lado.
--
--  Asi que la app le cambiaba las calorias a alguien cada lunes, con un
--  motivo escrito, y su entrenador no tenia forma de enterarse. Se lo
--  encontraba comiendo distinto sin saber por que.
--
--  Ahora `plan_metricas` devuelve tambien los ultimos seis chequeos
--  enteros. Seis y no todos: es lo que cabe en una pantalla y mes y medio
--  es tiempo de sobra para ver una tendencia; el historial completo sigue
--  en la tabla para quien lo necesite.

create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Por eso van los dos extremos de cada
    -- ventana y no un solo numero.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'hace_7',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date <= v_hoy - 7 order by w.log_date desc limit 1),
        'hace_30',     (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date <= v_hoy - 30 order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30)
      )
    ),
    'cintura', (
      select jsonb_build_object('cm', w.cintura_cm, 'dia', w.log_date)
        from public.weight_logs w
       where w.user_id = p_cliente
         and w.cintura_cm is not null
       order by w.log_date desc limit 1
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    'diario', (
      select jsonb_build_object(
        'dias_7',   count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 7),
        'dias_30',  count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 30),
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
        ),
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo el RECUENTO. Ni rutas ni nada que permita mirarlas: esto lo lee
    -- un entrenador en una lista, y las fotos tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente, la ultima semana ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- LOS CIERRES DE SEMANA, CON SUS AJUSTES ----
    -- Esto es lo nuevo. Cada lunes la app le puede cambiar las calorias, y
    -- hasta ahora el entrenador no tenia forma de enterarse: veia a alguien
    -- comiendo distinto sin saber por que ni desde cuando.
    --
    -- Van los seis ultimos y no solo el ultimo: un ajuste suelto no dice
    -- nada, y lo que un entrenador necesita ver es la secuencia -«le
    -- subimos dos semanas seguidas por hambre y siguio subiendo»-.
    'chequeos', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'semana',      x.semana,
                 'hambre',      x.hambre,
                 'energia',     x.energia,
                 'sueno',       x.sueno,
                 'nota',        x.nota,
                 'ajusto',      x.ajusto,
                 'motivo',      x.motivo,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues
               ) order by x.semana desc
             ), '[]'::jsonb)
        from (select q.semana, q.hambre, q.energia, q.sueno, q.nota,
                     q.ajusto, q.motivo, q.cal_antes, q.cal_despues
                from public.chequeos_semanales q
               where q.user_id = p_cliente
               order by q.semana desc
               limit 6) x
    ),

    -- ---- Su plan ----
    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobacion
-- ---------------------------------------------------------------------
-- Como entrenador, sobre un cliente suyo (debe traer `chequeos` con los
-- ajustes y su motivo):
--   select jsonb_pretty(public.plan_metricas('<id>') -> 'chequeos');


-- ============================ 0045_cuanto_cuesta_la_ia.sql ============================

-- Cuanto cuesta de verdad la IA, medido y no estimado.
--
--  POR QUE
--
--  Eduardo pregunto cuanto le cuesta armar un plan. La respuesta fue un
--  calculo: precio por token por una estimacion de cuantos tokens gasta
--  cada accion. Los precios son reales; los tokens eran a ojo.
--
--  Y la respuesta de Anthropic SIEMPRE trae los numeros exactos
--  -`usage.input_tokens` y `usage.output_tokens`- en cada llamada. Se
--  estaban tirando.
--
--  Esto no es para cobrarle a nadie: la app es para su familia. Es para
--  poder decidir con datos si conviene cambiar de modelo o bajar el
--  esfuerzo, en vez de con una estimacion mia.
--
--  QUE SE GUARDA Y QUE NO
--
--  Los tokens y el modelo. NO el contenido: ni el mensaje, ni la respuesta,
--  ni nada de la comida o el peso de nadie. Es una tabla de contabilidad,
--  no un registro de conversaciones.
--
--  El MODELO va guardado porque los precios son por modelo y cambian: sin
--  el, dentro de tres meses no habria forma de saber cuanto costo aquella
--  llamada. Y el precio NO se guarda: se calcula al mirar, con la tabla de
--  precios del momento. Guardar pesos congelaria un tipo de cambio.

create table if not exists public.ia_gasto (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,

  -- El dia en la zona de Mexico, igual que `ia_uso`. Con la fecha del
  -- servidor -que va en UTC- todo lo de despues de las 18:00 caeria en el
  -- dia siguiente y los totales por dia no cuadrarian con lo que se vivio.
  dia       date not null default (now() at time zone 'America/Mexico_City')::date,

  accion    text not null,
  modelo    text not null,
  entrada   integer not null default 0 check (entrada >= 0),
  salida    integer not null default 0 check (salida  >= 0),

  creado_en timestamptz not null default now()
);

create index if not exists idx_ia_gasto_dia on public.ia_gasto (dia desc);
create index if not exists idx_ia_gasto_user on public.ia_gasto (user_id, dia desc);

alter table public.ia_gasto enable row level security;

-- SOLO EL SUPER ADMIN. Esto es la factura, no un dato de la persona: a
-- quien usa la app no le sirve de nada saber cuantos tokens gasto, y
-- ensenarselo solo invita a racionarse por miedo a costar dinero.
--
-- No hay politica de INSERT a proposito: lo escribe la Edge Function con la
-- clave de servicio, que se salta el RLS. Sin politica, nadie mas puede
-- meter filas ni falsear el consumo.
drop policy if exists "ia_gasto: ver" on public.ia_gasto;
create policy "ia_gasto: ver" on public.ia_gasto
  for select using ( public.es_super_admin() );

grant select on public.ia_gasto to authenticated;


-- ---------------------------------------------------------------------
--  El resumen, ya sumado
-- ---------------------------------------------------------------------
--  Se devuelven TOKENS, no pesos. El precio por millon y el tipo de cambio
--  viven en la app, donde se cambian editando dos numeros; metidos aqui
--  harian falta una migracion cada vez que Anthropic ajuste una tarifa.
create or replace function public.ia_gasto_resumen(p_dias int default 30)
returns table (
  accion text, modelo text, llamadas bigint, entrada bigint, salida bigint
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_desde date := (now() at time zone 'America/Mexico_City')::date
                  - least(greatest(coalesce(p_dias, 30), 1), 365);
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin ve el gasto';
  end if;

  return query
  select g.accion, g.modelo,
         count(*)::bigint,
         sum(g.entrada)::bigint,
         sum(g.salida)::bigint
    from public.ia_gasto g
   where g.dia >= v_desde
   group by g.accion, g.modelo
   order by sum(g.salida) desc;   -- lo caro es la salida: eso manda
end $$;

revoke execute on function public.ia_gasto_resumen(int) from public, anon;
grant  execute on function public.ia_gasto_resumen(int) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Como super admin (debe traer una fila por accion y modelo):
--   select * from public.ia_gasto_resumen(30);
--
-- Como cualquier otro (debe FALLAR):
--   select * from public.ia_gasto_resumen(30);


-- ============================ 0046_llaves_de_la_ia.sql ============================

-- Poder apagarle la IA a cada persona, pieza por pieza.
--
--  POR QUE
--
--  La app no cobra: es para la familia de Eduardo. Cada respuesta de la IA
--  la paga el. Hasta ahora era todo o nada: o la IA estaba encendida para
--  todos, o para nadie.
--
--  Pero no todo cuesta igual, ni de lejos. Y lo importante es que lo que
--  MAS cuesta al mes no es lo que mas cuesta por uso:
--
--    * armar la SEMANA entera es lo mas caro de una sola vez -veinticuatro
--      mil tokens de salida y esfuerzo alto-, pero se hace una vez por
--      semana;
--    * apuntar comida con foto es barato por uso, pero se usa cinco veces
--      al dia todos los dias: sumado, es el gasto de verdad;
--    * el analisis de "como va" lo pide el entrenador a mano y se guarda,
--      asi que cuesta una vez por persona y no cada vez que se mira.
--
--  Por eso las llaves no son una por accion tecnica sino una por COSA QUE
--  SE APAGA, y cada una junta las acciones que van siempre juntas.
--
--  LAS SEIS LLAVES
--
--    foto         apuntar comida con foto        (accion `apuntar`)
--    chat         preguntarle a la app y avisos  (`chat`, `aviso`)
--    semanal      cierre del lunes y comparar fotos (`semana`, `fotos`)
--    plan_dia     armar el plan de un dia        (`plan`)
--    plan_semana  armar la semana entera         (`plan` con semana=true)
--    analisis     el resumen para el entrenador  (`cliente`)
--
--  TODO ENCENDIDO POR DEFECTO, y a proposito: quien ya usa la app no puede
--  despertarse un dia con la mitad apagada porque se anadio una tabla.
--  Sin fila = todo encendido. La fila solo existe si alguien apago algo.

create table if not exists public.ia_permisos (
  user_id      uuid primary key references auth.users(id) on delete cascade,

  foto         boolean not null default true,
  chat         boolean not null default true,
  semanal      boolean not null default true,
  plan_dia     boolean not null default true,
  plan_semana  boolean not null default true,
  analisis     boolean not null default true,

  -- Quien lo cambio y cuando. No es burocracia: si a alguien se le apaga la
  -- foto y no sabe por que, esto dice quien fue.
  cambiado_por uuid references auth.users(id) on delete set null,
  cambiado_en  timestamptz not null default now()
);

alter table public.ia_permisos enable row level security;

-- VER: uno mismo, y quien pueda verte.
--
-- Que uno mismo VEA sus llaves es necesario, no un extra: la app esconde el
-- boton de la foto cuando esta apagado, y para esconderlo tiene que saberlo.
-- Ensenar un boton que siempre contesta "no puedes" es peor que no tenerlo.
drop policy if exists "ia_permisos: ver" on public.ia_permisos;
create policy "ia_permisos: ver" on public.ia_permisos
  for select using ( user_id = auth.uid() or public.puede_ver(user_id) );

-- Y NO HAY POLITICA DE ESCRITURA. Ninguna, ni siquiera para uno mismo.
--
-- Esto es lo que sostiene todo: si una persona pudiera escribir su propia
-- fila, se volveria a encender lo que su entrenador apago y la llave no
-- valdria nada. Se cambia solo por `ia_permisos_guardar`, que comprueba que
-- quien llama sea su entrenador.
grant select on public.ia_permisos to authenticated;


-- ---------------------------------------------------------------------
--  Leer las llaves de alguien
-- ---------------------------------------------------------------------
--  Devuelve SIEMPRE las seis, aunque no haya fila. Sin esto, la app tendria
--  que saber que "no hay fila" significa "todo encendido" y esa regla
--  acabaria escrita en tres sitios distintos y mal en alguno.
create or replace function public.ia_permisos_ver(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v jsonb;
begin
  if not (p_cliente = auth.uid() or public.puede_ver(p_cliente)) then
    raise exception 'No puedes ver eso';
  end if;

  select jsonb_build_object(
           'foto', p.foto, 'chat', p.chat, 'semanal', p.semanal,
           'plan_dia', p.plan_dia, 'plan_semana', p.plan_semana,
           'analisis', p.analisis
         )
    into v
    from public.ia_permisos p
   where p.user_id = p_cliente;

  return coalesce(v, jsonb_build_object(
    'foto', true, 'chat', true, 'semanal', true,
    'plan_dia', true, 'plan_semana', true, 'analisis', true));
end $$;

revoke execute on function public.ia_permisos_ver(uuid) from public, anon;
grant  execute on function public.ia_permisos_ver(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  Cambiarlas
-- ---------------------------------------------------------------------
--  Se guardan LAS SEIS de golpe y no una a una, porque la pantalla tiene
--  atajos -"lo justo", "solo apuntar", "nada"- que mueven varias a la vez.
--  Guardando de una en una, tocar un atajo serian seis peticiones y una
--  pantalla que se va encendiendo a trozos.
create or replace function public.ia_permisos_guardar(p_cliente uuid, p_llaves jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_out jsonb;
begin
  -- SOLO ENTRENADORES Y ADMINS. Esto decide lo que puede hacer otra
  -- persona; no es una preferencia propia.
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    raise exception 'No puedes cambiar eso';
  end if;

  -- Y solo sobre los suyos. La misma puerta que el resto de Plan: sin esto,
  -- un entrenador le apagaria la IA a los clientes de otro.
  if not public.puede_ver(p_cliente) then
    raise exception 'Esa persona no es cliente tuyo';
  end if;

  -- Lo que no venga en el jsonb se queda como estaba. Asi la pantalla puede
  -- mandar una sola llave al mover un interruptor, o las seis al tocar un
  -- atajo, sin dos funciones distintas.
  insert into public.ia_permisos as t (
    user_id, foto, chat, semanal, plan_dia, plan_semana, analisis,
    cambiado_por, cambiado_en)
  values (
    p_cliente,
    coalesce((p_llaves->>'foto')::boolean, true),
    coalesce((p_llaves->>'chat')::boolean, true),
    coalesce((p_llaves->>'semanal')::boolean, true),
    coalesce((p_llaves->>'plan_dia')::boolean, true),
    coalesce((p_llaves->>'plan_semana')::boolean, true),
    coalesce((p_llaves->>'analisis')::boolean, true),
    auth.uid(), now())
  on conflict (user_id) do update set
    foto        = coalesce((p_llaves->>'foto')::boolean,        t.foto),
    chat        = coalesce((p_llaves->>'chat')::boolean,        t.chat),
    semanal     = coalesce((p_llaves->>'semanal')::boolean,     t.semanal),
    plan_dia    = coalesce((p_llaves->>'plan_dia')::boolean,    t.plan_dia),
    plan_semana = coalesce((p_llaves->>'plan_semana')::boolean, t.plan_semana),
    analisis    = coalesce((p_llaves->>'analisis')::boolean,    t.analisis),
    cambiado_por = auth.uid(),
    cambiado_en  = now();

  select jsonb_build_object(
           'foto', p.foto, 'chat', p.chat, 'semanal', p.semanal,
           'plan_dia', p.plan_dia, 'plan_semana', p.plan_semana,
           'analisis', p.analisis
         )
    into v_out
    from public.ia_permisos p
   where p.user_id = p_cliente;

  return v_out;
end $$;

revoke execute on function public.ia_permisos_guardar(uuid, jsonb) from public, anon;
grant  execute on function public.ia_permisos_guardar(uuid, jsonb) to authenticated;


-- ---------------------------------------------------------------------
--  Y que la lista de Plan diga quien tiene algo apagado
-- ---------------------------------------------------------------------
--  Sin esto habria que pedir las llaves de cada persona por separado al
--  pintar la lista: con diez clientes, diez peticiones para pintar diez
--  renglones. Se anade `ia_apagadas` -cuantas de las seis estan apagadas-
--  a lo que ya devuelve `plan_lista`.
-- Hay que TIRARLA antes: anadir una columna cambia el tipo que devuelve, y
-- `create or replace` no puede con eso -«cannot change return type of
-- existing function»-. Anadirla AL FINAL y no en medio es lo que hace que
-- esto no rompa nada: la app la llama por RPC y recibe objetos con nombre,
-- asi que una columna de mas la ignora hasta que se actualice.
drop function if exists public.plan_lista();

create function public.plan_lista()
returns table (
  id uuid, nombre text, correo text, inscrito_en timestamptz, tiene_plan boolean,
  ia_apagadas int
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
begin
  -- Esta lista es de quien entrena. Devuelve vacio en vez de reventar: la
  -- app la pide en la misma carga para todos los roles.
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    return;
  end if;

  return query
  select p.id,
         p.full_name::text,
         u.email::text,
         i.inscrito_en,
         exists (select 1 from public.planes pl
                  where pl.user_id = p.id
                    and pl.activo
                    -- Aqui hace falta a mano: al ser security definer, el
                    -- RLS que lo filtra en el resto de la app no se aplica.
                    and pl.archivado_en is null) as tiene_plan,
         -- Cuantas de las seis llaves estan apagadas. Sin fila, cero.
         --
         -- Va aqui y no en una peticion por persona: con diez clientes,
         -- preguntar una a una serian diez peticiones para pintar diez
         -- renglones, y la lista se pintaria a trozos.
         coalesce(
           (case when k.foto        then 0 else 1 end) +
           (case when k.chat        then 0 else 1 end) +
           (case when k.semanal     then 0 else 1 end) +
           (case when k.plan_dia    then 0 else 1 end) +
           (case when k.plan_semana then 0 else 1 end) +
           (case when k.analisis    then 0 else 1 end), 0) as ia_apagadas
    from public.plan_inscritos i
    join public.profiles p on p.id = i.cliente_id
    join auth.users u on u.id = p.id
    left join public.ia_permisos k on k.user_id = p.id
   where i.baja_en is null
     and public.puede_ver(i.cliente_id)
   order by p.full_name;
end $$;

revoke execute on function public.plan_lista() from public, anon;
grant  execute on function public.plan_lista() to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Como entrenador, apagarle la semana a alguien suyo:
--   select public.ia_permisos_guardar('<id>', '{"plan_semana": false}');
--
-- Y que la lista lo cuente:
--   select nombre, ia_apagadas from public.plan_lista();
--
-- Como esa persona, intentando volver a encendersela (debe FALLAR):
--   select public.ia_permisos_guardar(auth.uid(), '{"plan_semana": true}');


-- ============================ 0047_las_calorias_las_llevo_yo.sql ============================

-- Que el entrenador pueda mover las calorias de alguien, semana a semana.
--
--  LO QUE HABIA
--
--  Las calorias de una persona viven en tres columnas de su perfil
--  -`goal_protein_g`, `goal_carbs_g`, `goal_fat_g`- y las calorias son lo
--  que sale de ellas: P*4 + C*4 + G*9. Se movian de dos formas:
--
--    1. la persona, recalculando sus macros en su propia pantalla;
--    2. la IA, cada lunes, en el cierre de semana.
--
--  Su entrenador NO podia. La politica de `profiles` dice
--  `puede_editar_propio(id)`: un coach ve el perfil de sus clientes pero no
--  lo escribe. Podia mirar la grafica de peso, leer el chequeo, decidir que
--  hacian falta doscientas calorias menos... y no tenia como ponerlas.
--
--  POR QUE UNA FUNCION Y NO ABRIR LA POLITICA
--
--  Abrir el UPDATE de `profiles` a los entrenadores les daria tambien el
--  nombre, el correo, el rol, el nivel de IA y todo lo demas. Aqui hace
--  falta una cosa muy concreta: tres numeros. Una funcion con permisos
--  propios deja mover esos tres y nada mas.
--
--  LA PROTEINA NO SE MUEVE
--
--  Y esto es lo unico discutible del archivo, asi que va escrito.
--
--  El ajuste automatico de los lunes escala los tres macros a la vez: si
--  baja un 10% las calorias, baja un 10% la proteina. Eso es lo que NO se
--  quiere al hacer un deficit: la proteina se calcula por el peso de la
--  persona, no por lo que come; bajarla mientras se recorta es justo como
--  se pierde musculo en vez de grasa.
--
--  Asi que el ajuste a mano sostiene la proteina y reparte la diferencia
--  entre carbohidratos y grasas. Los dos caminos se comportan distinto a
--  proposito, y el automatico se deja como estaba porque cambiarlo de
--  paso movia las calorias de gente que no habia pedido nada.
--
--  Con un suelo para la grasa: por debajo del 20% de las calorias empieza a
--  ser un problema hormonal, no una dieta agresiva.

create table if not exists public.ajustes_calorias (
  id          bigint generated always as identity primary key,
  cliente_id  uuid not null references auth.users(id) on delete cascade,
  hecho_por   uuid references auth.users(id) on delete set null,

  -- Los seis numeros, antes y despues. No solo las calorias: sin los macros
  -- no se puede saber DE DONDE salieron esas doscientas menos, ni deshacerlo.
  cal_antes   integer, p_antes integer, c_antes integer, g_antes integer,
  cal_despues integer not null,
  p_despues   integer not null, c_despues integer not null, g_despues integer not null,

  -- POR QUE. Es la mitad del valor de esto: dentro de un mes, «le baje 200»
  -- no dice nada y «le baje 200 porque llevaba tres semanas sin bajar de
  -- peso apuntando todo» lo dice todo.
  motivo      text,

  creado_en   timestamptz not null default now()
);

create index if not exists idx_ajustes_cal_cliente
  on public.ajustes_calorias (cliente_id, creado_en desc);

alter table public.ajustes_calorias enable row level security;

-- VER: la persona y quien pueda verla. Que ella lo vea es a proposito: son
-- SUS calorias, y enterarse de que le cambiaron la comida sin saber quien ni
-- por que es la forma mas rapida de dejar de fiarse de la app.
drop policy if exists "ajustes_calorias: ver" on public.ajustes_calorias;
create policy "ajustes_calorias: ver" on public.ajustes_calorias
  for select using ( cliente_id = auth.uid() or public.puede_ver(cliente_id) );

-- Sin politica de escritura: solo por `ajustar_calorias`.
grant select on public.ajustes_calorias to authenticated;


-- ---------------------------------------------------------------------
--  Mover las calorias
-- ---------------------------------------------------------------------
create or replace function public.ajustar_calorias(
  p_cliente uuid, p_calorias int, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v         public.profiles%rowtype;
  v_cal_ant numeric;
  v_p int; v_c int; v_g int;
  v_resto   numeric;    -- calorias que quedan tras pagar la proteina
  v_gcal    numeric;    -- las que se lleva la grasa
  v_rat     numeric;    -- que parte de lo no-proteico era grasa antes
begin
  if not (public.es_super_admin() or public.mi_rol() in ('coach', 'org_admin')) then
    raise exception 'No puedes cambiarle las calorias a nadie';
  end if;

  -- La misma puerta que el resto de Plan. Es security definer: sin esto, un
  -- entrenador le cambiaria la comida a los clientes de otro.
  if not public.puede_ver(p_cliente) then
    raise exception 'Esa persona no es cliente tuyo';
  end if;

  select * into v from public.profiles where id = p_cliente;
  if not found then raise exception 'No existe esa persona'; end if;

  if v.goal_protein_g is null or v.goal_protein_g <= 0 then
    raise exception 'Esa persona todavia no tiene sus macros calculados';
  end if;

  -- Los mismos limites que el plan. Fuera de aqui no es una decision
  -- agresiva: es un dedo que resbalo en el teclado.
  if p_calorias < 800 or p_calorias > 6000 then
    raise exception 'Esas calorias no tienen sentido (800 a 6000)';
  end if;

  v_cal_ant := v.goal_protein_g * 4 + v.goal_carbs_g * 4 + v.goal_fat_g * 9;

  -- 1. La proteina se queda como esta. Ver la nota de arriba.
  v_p := v.goal_protein_g;

  -- Salvo que no quepa: con muy pocas calorias, la proteina sola se las
  -- comeria todas y no quedaria nada para lo demas. Se le deja el 40% como
  -- mucho, que ya es una dieta muy proteica.
  if v_p * 4 > p_calorias * 0.40 then
    v_p := floor(p_calorias * 0.40 / 4);
  end if;

  v_resto := p_calorias - v_p * 4;

  -- 2. La grasa mantiene la proporcion que tenia dentro de lo no-proteico,
  --    para que el reparto se parezca a lo que esa persona ya venia
  --    comiendo y no a una plantilla.
  v_rat := case
             when (v.goal_carbs_g * 4 + v.goal_fat_g * 9) > 0
               then (v.goal_fat_g * 9)::numeric / (v.goal_carbs_g * 4 + v.goal_fat_g * 9)
             else 0.35
           end;
  v_gcal := v_resto * v_rat;

  -- 3. Y el suelo y el techo de la grasa, sobre las calorias TOTALES.
  --    Por debajo del 20% deja de ser una dieta y empieza a ser un problema.
  if v_gcal < p_calorias * 0.20 then v_gcal := p_calorias * 0.20; end if;
  if v_gcal > p_calorias * 0.45 then v_gcal := p_calorias * 0.45; end if;
  if v_gcal > v_resto           then v_gcal := v_resto;           end if;

  v_g := round(v_gcal / 9);
  if v_g > 400 then v_g := 400; end if;

  v_c := round((v_resto - v_g * 9) / 4);
  if v_c < 0 then v_c := 0; end if;

  -- 4. Y los topes de las propias columnas del perfil: 0-600 de proteina,
  --    0-900 de carbos, 0-400 de grasa, que estan puestos desde la 0001.
  --
  --    SIN ESTO REVIENTA. Con 6000 calorias y alguien que venia comiendo
  --    poca grasa, el reparto pide 1071 g de carbos, el `update` choca con
  --    `profiles_goal_carbs_g_check` y a quien pulso le sale un error de
  --    Postgres en crudo. Lo encontro la prueba que compara este reparto con
  --    el de la pantalla, probando las dos puntas del rango.
  --
  --    Lo que no cabe en carbos se pasa a la grasa en vez de perderse: si no,
  --    pedir 6000 dejaria 5300 sin decir por que.
  if v_c > 900 then
    v_g := least(400, v_g + floor((v_c - 900) * 4.0 / 9));
    v_c := 900;
  end if;

  update public.profiles
     set goal_protein_g = v_p, goal_carbs_g = v_c, goal_fat_g = v_g
   where id = p_cliente;

  insert into public.ajustes_calorias (
    cliente_id, hecho_por,
    cal_antes, p_antes, c_antes, g_antes,
    cal_despues, p_despues, c_despues, g_despues, motivo)
  values (
    p_cliente, auth.uid(),
    round(v_cal_ant), v.goal_protein_g, v.goal_carbs_g, v.goal_fat_g,
    round(v_p * 4 + v_c * 4 + v_g * 9), v_p, v_c, v_g,
    nullif(btrim(coalesce(p_motivo, '')), ''));

  -- Se devuelve lo que quedo de verdad, no lo que se pidio: el redondeo de
  -- los gramos mueve las calorias unas pocas arriba o abajo, y la pantalla
  -- tiene que ensenar el numero real y no el deseado.
  return jsonb_build_object(
    'cal', round(v_p * 4 + v_c * 4 + v_g * 9),
    'p', v_p, 'c', v_c, 'g', v_g,
    'cal_antes', round(v_cal_ant));
end $$;

revoke execute on function public.ajustar_calorias(uuid, int, text) from public, anon;
grant  execute on function public.ajustar_calorias(uuid, int, text) to authenticated;


-- ---------------------------------------------------------------------
--  ¿Se las movio una persona hace poco?
-- ---------------------------------------------------------------------
--  Esto es lo que impide que las dos manos se peleen.
--
--  Si el entrenador le baja 200 calorias el miercoles y el lunes siguiente
--  la IA se las vuelve a mover, la decision del entrenador dura cinco dias y
--  nadie se entera de que se deshizo. Peor: el lunes la IA compara contra
--  unas calorias que ella misma no puso.
--
--  Siete dias y no «esta semana natural»: cada persona puede tener su semana
--  empezando en un dia distinto, y «hace menos de siete dias» significa lo
--  mismo para todas.
create or replace function public.calorias_movidas_a_mano(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  if not (p_cliente = auth.uid() or public.puede_ver(p_cliente)) then
    raise exception 'No puedes ver eso';
  end if;

  select jsonb_build_object(
           'cuando', a.creado_en, 'cal_antes', a.cal_antes,
           'cal_despues', a.cal_despues, 'motivo', a.motivo)
    into v
    from public.ajustes_calorias a
   where a.cliente_id = p_cliente
     and a.creado_en > now() - interval '7 days'
   order by a.creado_en desc limit 1;

  return v;   -- null si nadie las ha tocado a mano
end $$;

revoke execute on function public.calorias_movidas_a_mano(uuid) from public, anon;
grant  execute on function public.calorias_movidas_a_mano(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  Y que salgan en la ficha, junto a los ajustes de la IA
-- ---------------------------------------------------------------------
--  `plan_metricas` ya devolvia los seis ultimos chequeos con sus ajustes
--  automaticos. Ahora devuelve tambien los que se hicieron a mano.
--
--  Va copiada entera de la 0044 con la clave nueva anadida, que es como se
--  ha ido rehaciendo siempre en este repo: una funcion en Postgres se
--  reemplaza completa, no por trozos. La version buena es la ultima.
create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Por eso van los dos extremos de cada
    -- ventana y no un solo numero.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'hace_7',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date <= v_hoy - 7 order by w.log_date desc limit 1),
        'hace_30',     (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date <= v_hoy - 30 order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30)
      )
    ),
    'cintura', (
      select jsonb_build_object('cm', w.cintura_cm, 'dia', w.log_date)
        from public.weight_logs w
       where w.user_id = p_cliente
         and w.cintura_cm is not null
       order by w.log_date desc limit 1
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    'diario', (
      select jsonb_build_object(
        'dias_7',   count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 7),
        'dias_30',  count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 30),
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
        ),
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo el RECUENTO. Ni rutas ni nada que permita mirarlas: esto lo lee
    -- un entrenador en una lista, y las fotos tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente, la ultima semana ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- LOS CIERRES DE SEMANA, CON SUS AJUSTES ----
    -- Esto es lo nuevo. Cada lunes la app le puede cambiar las calorias, y
    -- hasta ahora el entrenador no tenia forma de enterarse: veia a alguien
    -- comiendo distinto sin saber por que ni desde cuando.
    --
    -- Van los seis ultimos y no solo el ultimo: un ajuste suelto no dice
    -- nada, y lo que un entrenador necesita ver es la secuencia -«le
    -- subimos dos semanas seguidas por hambre y siguio subiendo»-.
    'chequeos', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'semana',      x.semana,
                 'hambre',      x.hambre,
                 'energia',     x.energia,
                 'sueno',       x.sueno,
                 'nota',        x.nota,
                 'ajusto',      x.ajusto,
                 'motivo',      x.motivo,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues
               ) order by x.semana desc
             ), '[]'::jsonb)
        from (select q.semana, q.hambre, q.energia, q.sueno, q.nota,
                     q.ajusto, q.motivo, q.cal_antes, q.cal_despues
                from public.chequeos_semanales q
               where q.user_id = p_cliente
               order by q.semana desc
               limit 6) x
    ),

    -- ---- Su plan ----
    -- ---- LOS AJUSTES A MANO ----
    -- Esto es lo nuevo. Los del cierre de semana ya salian arriba, en
    -- `chequeos`. Faltaban los que hace una persona, y sin ellos la ficha
    -- contaba media historia: se veian unas calorias que nadie habia
    -- decidido, porque quien las decidio fue el entrenador un miercoles.
    --
    -- Van juntos a proposito: unas calorias tienen UNA historia, no una de
    -- la maquina y otra de las personas que hay que juntar de cabeza.
    'ajustes_mano', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'cuando',      x.creado_en,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues,
                 'motivo',      x.motivo,
                 -- El nombre de quien lo hizo, no su id: esto lo lee una
                 -- persona en una lista, no un programa.
                 'quien',       coalesce(q.full_name, 'alguien')
               ) order by x.creado_en desc), '[]'::jsonb)
        from (select a.* from public.ajustes_calorias a
               where a.cliente_id = p_cliente
               order by a.creado_en desc limit 6) x
        left join public.profiles q on q.id = x.hecho_por
    ),

    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Como entrenador, sobre un cliente suyo:
--   select public.ajustar_calorias('<id>', 1800, 'tres semanas sin bajar');
--
-- Y que la proteina NO se haya movido:
--   select goal_protein_g, goal_carbs_g, goal_fat_g from public.profiles
--    where id = '<id>';
--
-- Como esa persona, intentando cambiarselas (debe FALLAR):
--   select public.ajustar_calorias(auth.uid(), 3000, 'quiero comer mas');


-- ============================ 0048_la_llamada_sin_sesion.sql ============================

-- Dos correcciones de la revision: el freno del cierre y las llaves de IA.
--
-- ======================================================================
--  1. LO QUE LA 0046 DOCUMENTA MAL
-- ======================================================================
--
--  La 0046 dice que la llave `foto` cubre la accion `apuntar`, y que
--  `chat` cubre `chat` y `aviso`. Es FALSO, y no por poco:
--
--  La app NUNCA llama a `apuntar`. La camara vive dentro del asistente, asi
--  que mandar la foto de un plato es un `chat` que lleva imagenes. O sea:
--
--    * apagar «apuntar comida con foto» no paraba absolutamente nada;
--    * apagar «preguntas y avisos» paraba tambien las fotos de comida.
--
--  Justo al reves de lo que dicen los dos interruptores. Se arregla en la
--  Edge Function, que ahora mira si la peticion trae imagenes:
--
--    foto  ->  `chat` CON imagenes   (y `apuntar`, si algun dia se usa)
--    chat  ->  `chat` sin imagenes, y `aviso`
--
--  Aqui no hay nada que cambiar -las llaves son las mismas seis- pero queda
--  escrito, porque el comentario de la 0046 ya esta aplicado y quien lo lea
--  dentro de un ano se creera lo que dice.
--
-- ======================================================================
--  2. Que el freno del cierre de los lunes deje de funcionar por accidente
-- ======================================================================
--
--  QUE PASABA
--
--  `calorias_movidas_a_mano` la llama la Edge Function con la CLAVE DE
--  SERVICIO. Ahi dentro `auth.uid()` vale null, y con uid nulo:
--
--      acceso_permitido()  ->  false   (cuenta_habilitada hace coalesce a false)
--      puede_ver(x)        ->  false
--
--  Asi que la comprobacion era
--
--      if not (p_cliente = auth.uid() or public.puede_ver(p_cliente))
--
--  y lo que la salvaba era que `uuid = null` no da false: da NULL. NULL or
--  false es NULL, `not NULL` es NULL, y un `if NULL` no entra. Funcionaba.
--
--  POR QUE HAY QUE ARREGLARLO SI FUNCIONA
--
--  Porque funcionaba SIN QUERER. `plan_metricas`, que hace lo mismo pero
--  escrito como `if not public.puede_ver(...)` -sin el termino que da NULL-,
--  SI revienta con la clave de servicio; se comprobo en el panel.
--
--  O sea que las dos formas de escribir la misma comprobacion se comportan
--  distinto, y la que funciona lo hace por una regla de tres valores que no
--  esta escrita en ningun sitio. El dia que alguien "ordene" esa linea
--  dejando solo `puede_ver`, el freno del cierre de los lunes muere en
--  silencio: la IA volveria a moverle las calorias a quien se las acaba de
--  ajustar su entrenador, y nadie se enteraria hasta verlo comiendo otra
--  cosa.
--
--  Ahora se dice en voz alta: sin sesion es el servidor, y al servidor se le
--  deja pasar. `anon` no puede llegar aqui -no tiene el EXECUTE- y
--  `authenticated` siempre trae un uid, asi que el unico que entra por esa
--  puerta es la clave de servicio.

create or replace function public.calorias_movidas_a_mano(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  -- SIN SESION = LA EDGE FUNCTION. Es lo unico que puede llegar aqui sin
  -- uid: `anon` no tiene permiso de ejecucion y quien inicia sesion siempre
  -- trae uno. Con sesion, la regla de siempre.
  if auth.uid() is not null
     and not (p_cliente = auth.uid() or public.puede_ver(p_cliente)) then
    raise exception 'No puedes ver eso';
  end if;

  select jsonb_build_object(
           'cuando', a.creado_en, 'cal_antes', a.cal_antes,
           'cal_despues', a.cal_despues, 'motivo', a.motivo)
    into v
    from public.ajustes_calorias a
   where a.cliente_id = p_cliente
     and a.creado_en > now() - interval '7 days'
   order by a.creado_en desc limit 1;

  return v;   -- null si nadie las ha tocado a mano
end $$;

revoke execute on function public.calorias_movidas_a_mano(uuid) from public, anon;
grant  execute on function public.calorias_movidas_a_mano(uuid) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Desde el editor SQL, que corre sin sesion igual que la Edge Function
-- (debe DEVOLVER algo o null, no reventar):
--   select public.calorias_movidas_a_mano('<id>');
--
-- Y como una persona cualquiera sobre alguien ajeno (debe FALLAR):
--   select public.calorias_movidas_a_mano('<id-ajeno>');


-- ============================ 0049_el_gasto_por_llave.sql ============================

-- Que el gasto se cuente por LLAVE y no por accion tecnica.
--
--  EL FALLO
--
--  `ia_gasto` guarda la accion: 'chat', 'plan', 'semana'... Parecia lo
--  natural. Pero la revision saco que la foto de comida VIAJA COMO `chat`,
--  asi que las dos cosas mas distintas de la app -preguntar por texto, que
--  es lo mas barato, y apuntar comida con foto, que es el 67% de la
--  factura- caian en el mismo saco.
--
--  El registro se monto justo para responder «¿en que se me va el dinero?».
--  Contestando «chat: $180» no responde nada: no se sabe si eso es la foto
--  o son preguntas, que es lo unico que hay que saber para decidir cual
--  apagar.
--
--  Y lo mismo con el plan: un dia y la semana entera son la misma accion
--  con cinco veces de diferencia en el precio.
--
--  LA SOLUCION
--
--  Guardar tambien la LLAVE, que es la unidad en la que se decide: las seis
--  de `ia_permisos`, las mismas seis que salen en la pantalla de
--  interruptores. Asi el informe y los interruptores hablan del mismo
--  idioma: «la foto son $156 al mes» y el interruptor de la foto esta justo
--  al lado.
--
--  La accion se queda: sirve para saber POR DONDE entro, y el dia que
--  cambien los repartos, lo apuntado sigue siendo cierto.
--
--  Se puede anadir sin cuidado: la tabla esta vacia. Se creo hace unas
--  horas y todavia no ha pasado por ella una sola respuesta.

alter table public.ia_gasto add column if not exists llave text;

create index if not exists idx_ia_gasto_llave on public.ia_gasto (llave, dia desc);


-- ---------------------------------------------------------------------
--  El resumen, ahora por llave
-- ---------------------------------------------------------------------
--  Sigue devolviendo TOKENS y no pesos. El precio por millon y el tipo de
--  cambio viven en la app, donde se cambian editando dos numeros; metidos
--  aqui harian falta una migracion cada vez que Anthropic ajuste una tarifa
--  o se mueva el dolar.
drop function if exists public.ia_gasto_resumen(int);

create function public.ia_gasto_resumen(p_dias int default 30)
returns table (
  llave text, accion text, modelo text,
  llamadas bigint, entrada bigint, salida bigint
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_desde date := (now() at time zone 'America/Mexico_City')::date
                  - least(greatest(coalesce(p_dias, 30), 1), 365);
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin ve el gasto';
  end if;

  return query
  select coalesce(g.llave, g.accion) as llave,   -- lo viejo, sin llave, cae en su accion
         g.accion, g.modelo,
         count(*)::bigint,
         sum(g.entrada)::bigint,
         sum(g.salida)::bigint
    from public.ia_gasto g
   where g.dia >= v_desde
   group by coalesce(g.llave, g.accion), g.accion, g.modelo
   order by sum(g.salida) desc;   -- lo caro es la salida: eso manda
end $$;

revoke execute on function public.ia_gasto_resumen(int) from public, anon;
grant  execute on function public.ia_gasto_resumen(int) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Como super admin (debe traer una fila por llave, accion y modelo):
--   select * from public.ia_gasto_resumen(30);
--
-- Y que la foto y el chat de texto salgan SEPARADOS:
--   select llave, accion, llamadas from public.ia_gasto_resumen(30)
--    where accion = 'chat';


-- ============================ 0050_medir_la_cache.sql ============================

-- Poder ver si la cache de prompt esta funcionando.
--
--  EL PROBLEMA
--
--  `apuntarGasto` suma los tokens de cache DENTRO de `entrada`:
--
--      entrada = input_tokens + cache_read + cache_creation
--
--  Se hizo asi para que la cifra no se fuera a cero el dia que se
--  encendiera la cache. Pero eso mismo la vuelve ciega: con todo sumado no
--  hay forma de saber si la cache acerta o no, y una cache que no acierta
--  no ahorra: CUESTA UN 25% MAS.
--
--  Y no es una diferencia pequena. Los tres tipos de token valen distinto:
--
--      entrada normal   1x
--      escribir cache   1.25x   (se paga al fallar)
--      leer cache       0.1x    (se paga al acertar)
--
--  Con 5 minutos de vida, la cuenta sale a favor a partir del 22% de
--  aciertos: 1.25 - 1.15h < 1 cuando h > 0.217. Por debajo de eso, se paga
--  mas que sin cache. Sin separar las tres columnas es imposible saber de
--  que lado se esta.
--
--  Se puede anadir sin cuidado: `ia_gasto` sigue vacia.

alter table public.ia_gasto add column if not exists cache_lee     integer not null default 0;
alter table public.ia_gasto add column if not exists cache_escribe integer not null default 0;

alter table public.ia_gasto add constraint ia_gasto_cache_lee_no_negativo
  check (cache_lee >= 0) not valid;
alter table public.ia_gasto add constraint ia_gasto_cache_escribe_no_negativo
  check (cache_escribe >= 0) not valid;


-- ---------------------------------------------------------------------
--  El resumen, con las tres clases de token separadas
-- ---------------------------------------------------------------------
--  Sigue devolviendo TOKENS y no pesos: los precios y el tipo de cambio
--  viven en la app, que es donde se editan sin una migracion.
drop function if exists public.ia_gasto_resumen(int);

create function public.ia_gasto_resumen(p_dias int default 30)
returns table (
  llave text, accion text, modelo text,
  llamadas bigint, entrada bigint, salida bigint,
  cache_lee bigint, cache_escribe bigint
)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_desde date := (now() at time zone 'America/Mexico_City')::date
                  - least(greatest(coalesce(p_dias, 30), 1), 365);
begin
  if not public.es_super_admin() then
    raise exception 'Solo el super admin ve el gasto';
  end if;

  return query
  select coalesce(g.llave, g.accion) as llave,   -- lo viejo, sin llave, cae en su accion
         g.accion, g.modelo,
         count(*)::bigint,
         sum(g.entrada)::bigint,
         sum(g.salida)::bigint,
         sum(g.cache_lee)::bigint,
         sum(g.cache_escribe)::bigint
    from public.ia_gasto g
   where g.dia >= v_desde
   group by coalesce(g.llave, g.accion), g.accion, g.modelo
   order by sum(g.salida) desc;   -- lo caro es la salida: eso manda
end $$;

revoke execute on function public.ia_gasto_resumen(int) from public, anon;
grant  execute on function public.ia_gasto_resumen(int) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Cuantos aciertos lleva la cache del chat (por debajo del 22%, estorba):
--   select llave,
--          cache_lee, cache_escribe,
--          round(100.0 * cache_lee / nullif(cache_lee + cache_escribe, 0)) as pct_acierto
--     from public.ia_gasto_resumen(30);


-- ============================ 0051_restaurar_mira_de_quien_es.sql ============================

-- ---------------------------------------------------------------------
--  `restaurar()` no miraba de quien era la fila
--
--  En esta base un DELETE no borra: un trigger archiva la fila (0007) para
--  que haya una papelera. `restaurar(tabla, id)` es lo que la saca de ahi, y
--  esta concedida a `authenticated`, o sea a cualquiera con sesion.
--
--  La inyeccion por el nombre de la tabla SI estaba tapada -lista blanca y
--  `%I`- y eso engaña, porque parece una funcion pensada. Lo que no habia era
--  comprobacion de DUEÑO: con el id de una fila ajena, cualquiera con sesion
--  la devolvia a la vida.
--
--  Y `profiles` esta en la lista blanca. Archivar un perfil es como se da de
--  baja una cuenta, asi que restaurarlo es REACTIVAR UNA CUENTA DADA DE BAJA.
--  Los ids de perfil no son ningun secreto: son los de usuario, un entrenador
--  ve los de su gente y `plan_buscar` los devuelve.
--
--  Se comprobo: Ana, una clienta cualquiera, reactivaba la cuenta de Beto que
--  el super admin acababa de dar de baja.
--
--  QUE REGLA SE APLICA. No una nueva: la MISMA que ya tiene cada tabla para
--  escribir, porque restaurar es escribir. Inventarse aqui otra distinta seria
--  una segunda regla que se desvia de la primera sin que nadie lo note.
--
--    - `profiles`         -> solo el super admin. Dar de baja lo decide el, y
--                            si el interesado pudiera deshacerlo no seria una
--                            baja.
--    - lo de entreno      -> `puede_editar_entreno`, que incluye a su coach.
--    - lo demas (personal) -> `puede_editar_propio`.
--
--  Nadie la llama todavia desde la app. Da igual: esta concedida, y una
--  funcion concedida es alcanzable escriba lo que escriba la app.
-- ---------------------------------------------------------------------

create or replace function public.restaurar(p_tabla text, p_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_permitidas text[] := array[
    'profiles','recipes','saved_foods',
    'routine_days','routine_exercises','exercise_sets','progress_photos'];
  -- Las que un entrenador tambien puede escribir, para armar rutinas.
  v_entreno text[] := array['routine_days','routine_exercises','exercise_sets'];
  v_dueno uuid;
begin
  -- Lista blanca: p_tabla llega desde fuera y se interpola en SQL.
  -- Sin esta comprobacion seria una inyeccion de manual.
  if not (p_tabla = any(v_permitidas)) then
    raise exception 'Tabla no restaurable: %', p_tabla;
  end if;

  -- DE QUIEN ES LA FILA. En `profiles` el dueño es la fila misma.
  if p_tabla = 'profiles' then
    select id into v_dueno from public.profiles where id = p_id;
  else
    execute format('select user_id from public.%I where id = $1', p_tabla)
      into v_dueno using p_id;
  end if;

  -- Sin fila no hay nada que restaurar, y callarlo deja creer que si lo hubo.
  if v_dueno is null then
    raise exception 'No hay nada que restaurar con ese id';
  end if;

  if p_tabla = 'profiles' then
    if not public.es_super_admin() then
      raise exception 'Solo el super admin reactiva una cuenta';
    end if;
  elsif p_tabla = any(v_entreno) then
    if not public.puede_editar_entreno(v_dueno) then
      raise exception 'No puedes restaurar lo que no es tuyo';
    end if;
  else
    if not public.puede_editar_propio(v_dueno) then
      raise exception 'No puedes restaurar lo que no es tuyo';
    end if;
  end if;

  execute format('update public.%I set archivado_en = null, archivado_por = null
                   where id = $1', p_tabla) using p_id;
end $$;

revoke execute on function public.restaurar(text, uuid) from public, anon;
grant  execute on function public.restaurar(text, uuid) to authenticated;


-- ============================ 0052_macros_de_una_pieza.sql ============================

-- ---------------------------------------------------------------------
--  Dar de alta algo por piezas sin saber cuanto pesa una
--
--  Hasta hoy la base lo prohibia, y con buena razon: los macros del catalogo
--  van por 100 g, asi que sin el peso de una pieza no hay forma de convertir.
--  El check de la 0033 lo dice tal cual: «mejor que lo impida la base a que la
--  app ensene "1 pieza = 0 calorias"».
--
--  Pero eso obliga a saber un dato que casi nunca se tiene. De un huevo o de
--  una barrita sabes lo que dice la caja -los macros de UNA- y no lo que pesa.
--  Y quien lo da de alta acaba inventandose un peso para poder pasar, que es
--  peor que no pedirlo: un peso inventado se propaga a todas las cantidades.
--
--  LO QUE CAMBIA. Se hace EXPLICITO a que se refieren los macros de la fila,
--  con una columna nueva en vez de deducirlo:
--
--    macros_por = '100g'   -> lo de siempre. Necesita pieza_g si se cuenta
--                             por piezas, porque hay que convertir.
--    macros_por = 'unidad' -> los macros de la fila son los de UNA unidad.
--                             No hace falta ningun peso: no hay nada que
--                             convertir.
--
--  Se anade una columna en vez de dejar que `pieza_g is null` signifique
--  «son por unidad». Sobrecargar un nulo con un significado es lo que ya
--  costo caro en la 0033 -la app deducia la unidad de si habia pieza_g- y la
--  leccion esta escrita ahi: cuanto pesa una unidad y que representan los
--  macros son dos datos distintos, y cada uno quiere su columna.
--
--  OJO CON `kcal`: se calcula de los macros de la fila, asi que en una fila
--  'unidad' son las calorias DE UNA UNIDAD, no de 100 g. Quien las ensene
--  tiene que decir de que son.
-- ---------------------------------------------------------------------

alter table public.alimentos_catalogo
  add column if not exists macros_por text not null default '100g';

comment on column public.alimentos_catalogo.macros_por is
  'A que se refieren proteina/carbos/grasas/kcal de esta fila: "100g" (lo '
  'normal, viene asi de USDA) o "unidad" (son los de UNA pieza o servicio, '
  'y entonces pieza_g no hace falta).';

-- El check viejo exigia pieza_g para todo lo que no fuera gramos.
alter table public.alimentos_catalogo
  drop constraint if exists alimentos_catalogo_unidad_valida;

alter table public.alimentos_catalogo
  add constraint alimentos_catalogo_unidad_valida check (
    unidad in ('Gramos', 'Pieza', 'Servicio')
    and macros_por in ('100g', 'unidad')
    -- «Por unidad» solo significa algo si se cuenta por unidades. Con gramos
    -- la unidad ES el gramo y «los macros de un gramo» no es como se escribe
    -- ni como viene de ninguna fuente.
    and (macros_por = '100g' or unidad <> 'Gramos')
    -- Y si los macros van por 100 g, contar por piezas sigue necesitando
    -- saber cuanto pesa una: eso no ha cambiado.
    and (macros_por = 'unidad' or unidad = 'Gramos' or pieza_g is not null)
  );

-- ---------------------------------------------------------------------
--  La busqueda tiene que decirlo, o quien la lea no sabe que hacer con los
--  numeros. Hay que SOLTAR la funcion antes: `create or replace` no puede
--  cambiar el tipo que devuelve, y aqui se le anade una columna.
--    ERROR: cannot change return type of existing function
--  Los permisos se van con la funcion, por eso el grant de abajo no sobra.
-- ---------------------------------------------------------------------
drop function if exists public.buscar_catalogo(text, integer);

create or replace function public.buscar_catalogo(
  p_texto  text,
  p_limite integer default 25
)
returns table (
  id bigint, nombre text, categoria public.categoria_alimento,
  estado public.estado_alimento, kcal numeric, proteina numeric,
  carbos numeric, grasas numeric, porcion text, porcion_g integer,
  pieza_g integer, unidad text, macros_por text
)
language sql stable security definer set search_path = public, pg_temp
as $$
  with q as (select public.normalizar_texto(coalesce(p_texto, '')) t)
  select distinct on (a.id)
         a.id, a.nombre, a.categoria, a.estado,
         a.kcal, a.proteina, a.carbos, a.grasas, a.porcion, a.porcion_g,
         a.pieza_g, a.unidad, a.macros_por
    from public.alimentos_catalogo a
    left join public.alimentos_sinonimos s on s.alimento_id = a.id
   cross join q
   where a.activo
     and length(q.t) >= 2
     and (a.nombre_norm like '%' || q.t || '%' or s.termino_norm like '%' || q.t || '%')
   order by a.id,
            (a.nombre_norm = q.t) desc,
            (a.nombre_norm like q.t || '%') desc,
            length(a.nombre)
   limit least(greatest(p_limite, 1), 50);
$$;

revoke execute on function public.buscar_catalogo(text, integer) from public, anon;
grant  execute on function public.buscar_catalogo(text, integer) to authenticated;


-- ============================ 0053_el_catalogo_en_su_unidad.sql ============================

-- ---------------------------------------------------------------------
--  El catalogo, en cualquiera de las unidades que ya usa la app
--
--  La pantalla de «Agregar alimento» ofrece seis: Gramos, Pieza, Servicio,
--  Taza, Cucharada y Onzas. El catalogo solo admitia tres, asi que el super
--  admin no podia dar de alta «una cucharada de aceite de oliva» ni «una taza
--  de arroz cocido» sin traducirlo antes a gramos de cabeza.
--
--  No hay nada que inventar para las tres nuevas: la app ya sabe contarlas
--  -`baseDeUnidad` las trata como unidades sueltas, igual que la pieza- y ya
--  sabe escribirlas en singular y en plural. Lo unico que faltaba era que la
--  base las dejara entrar.
--
--  El resto del check no se toca: sigue exigiendo el peso cuando los macros
--  van por 100 g y se cuenta por unidades, porque ahi si hay que convertir.
-- ---------------------------------------------------------------------

alter table public.alimentos_catalogo
  drop constraint if exists alimentos_catalogo_unidad_valida;

alter table public.alimentos_catalogo
  add constraint alimentos_catalogo_unidad_valida check (
    unidad in ('Gramos', 'Pieza', 'Servicio', 'Taza', 'Cucharada', 'Onzas')
    and macros_por in ('100g', 'unidad')
    -- «Por unidad» solo significa algo si se cuenta por unidades. Con gramos
    -- la unidad ES el gramo y «los macros de un gramo» no es como se escribe
    -- ni como viene de ninguna fuente.
    and (macros_por = '100g' or unidad <> 'Gramos')
    -- Y si los macros van por 100 g, contar por unidades sigue necesitando
    -- saber cuanto pesa una: eso no ha cambiado.
    and (macros_por = 'unidad' or unidad = 'Gramos' or pieza_g is not null)
  );

comment on column public.alimentos_catalogo.unidad is
  'Como se le pide la cantidad a quien lo apunta: Gramos, Pieza, Servicio, '
  'Taza, Cucharada u Onzas. Con Gramos los macros van por 100 g; con el '
  'resto, mira macros_por.';


-- ============================ 0054_mis_semanas.sql ============================

-- ---------------------------------------------------------------------
--  MIS SEMANAS: que el cierre deje huella.
--
--  Cada lunes se calcula un montón de cosas para decidir si se mueven las
--  calorías —lo que comió de media, su peso medio, si el volumen del gym
--  subió— y en cuanto se toma la decisión se tiran todas. Lo único que
--  quedaba guardado era el hambre, la energía, el sueño, la nota y la
--  decisión.
--
--  Así que no había forma de mirar atrás. Y mirar atrás es justo donde se
--  ve el patrón que ninguna semana suelta enseña: que las semanas en que
--  falta proteína son las mismas en que el peso no se mueve.
--
--  NO ES UNA TABLA NUEVA. `chequeos_semanales` ya es una fila por persona
--  y por semana, con su `unique (user_id, semana)`, su índice y sus
--  políticas —el dueño edita, su coach ve—. Todo eso se hereda añadiendo
--  columnas; una tabla aparte habría que volver a protegerla entera y
--  sería otro sitio donde equivocarse.
--
--  LOS `_antes` NO SON REDUNDANTES. Se podría sacar el peso de la semana
--  anterior leyendo la fila anterior, pero solo si esa fila existe: quien
--  se salta un chequeo no tiene fila, y entonces «la anterior» es de hace
--  dos semanas y la resta miente sin avisar. Guardar lo que se comparó en
--  el momento cuesta dos columnas pequeñas y no puede desalinearse.
--
--  TODO ES OPCIONAL. Las filas que ya existen se quedan sin estos datos y
--  la pantalla las enseña con un guion. Rellenarlas hacia atrás pediría
--  reconstruir el diario de meses que el teléfono ya no tiene, y un número
--  inventado en un historial es peor que un hueco.
-- ---------------------------------------------------------------------

alter table public.chequeos_semanales
  -- Cuántos de los siete apuntó. Es lo que da o quita valor a todo lo demás.
  add column if not exists dias_apuntados smallint
    check (dias_apuntados is null or dias_apuntados between 0 and 7),

  -- Lo que comió DE VERDAD, de media, entre los días que apuntó. La meta
  -- que tenía esa semana ya está en `cal_antes`, así que el porcentaje sale
  -- de dividir estas dos y no hace falta guardarlo.
  add column if not exists media_cal integer
    check (media_cal is null or media_cal between 0 and 20000),
  add column if not exists media_p smallint
    check (media_p is null or media_p between 0 and 1000),
  add column if not exists media_c smallint
    check (media_c is null or media_c between 0 and 2000),
  add column if not exists media_g smallint
    check (media_g is null or media_g between 0 and 1000),

  -- Y las metas de los tres. Las calorías tienen `cal_antes`; los macros no
  -- tenían dónde, y un promedio sin su meta al lado no dice nada.
  add column if not exists meta_p smallint
    check (meta_p is null or meta_p between 0 and 600),
  add column if not exists meta_c smallint
    check (meta_c is null or meta_c between 0 and 900),
  add column if not exists meta_g smallint
    check (meta_g is null or meta_g between 0 and 400),

  -- El peso MEDIO de la semana, no el del día que se pesó: es lo que quita
  -- el ruido del agua y la sal. Es la misma cuenta que ya hace la app para
  -- decidir, aquí solo se guarda.
  add column if not exists peso_medio numeric(5,1)
    check (peso_medio is null or peso_medio between 20 and 400),
  add column if not exists peso_medio_antes numeric(5,1)
    check (peso_medio_antes is null or peso_medio_antes between 20 and 400),

  -- El gym. El volumen es lo que dice si progresó; las sesiones, si fue.
  add column if not exists volumen integer
    check (volumen is null or volumen >= 0),
  add column if not exists volumen_antes integer
    check (volumen_antes is null or volumen_antes >= 0),
  add column if not exists sesiones smallint
    check (sesiones is null or sesiones between 0 and 21),

  -- La cintura de esa semana, si se midió. La báscula no distingue grasa de
  -- agua ni de músculo; esto sí.
  add column if not exists cintura numeric(5,1)
    check (cintura is null or cintura between 40 and 200);


-- ---------------------------------------------------------------------
--  DOCE MESES Y SE BORRA SOLO
--
--  Se limpia AL ESCRIBIR y no con un programador de tareas, por dos
--  razones. La primera, práctica: `pg_cron` no está en todos los planes y
--  esto tiene que funcionar sin depender de eso. La segunda es mejor: a
--  quien deja de usar la app no se le vacía el historial por su cuenta
--  mientras no está. Se limpia cuando vuelve a haber algo que guardar.
--
--  `after insert or update` y no solo insert: la app escribe esto con
--  `on_conflict=user_id,semana` y `merge-duplicates`, o sea un
--  `insert ... on conflict do update`. Contestar dos veces el mismo lunes
--  entra por la rama del update, y con el disparador solo en insert la
--  limpieza no llegaría a saltar nunca para quien repite.
--
--  Y borra SOLO lo de esa persona (`user_id = new.user_id`). Sin esa
--  condición, el lunes de cualquiera limpiaría el historial de todos, que
--  es la clase de error que no se nota hasta que ya pasó.
--
--  No se recursiona: el disparador es de insert/update y lo que hace es un
--  delete.
-- ---------------------------------------------------------------------

create or replace function public.limpiar_chequeos_viejos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.chequeos_semanales
   where user_id = new.user_id
     and semana < (current_date - interval '12 months');
  return null;              -- after trigger: lo que devuelva da igual
end $$;

comment on function public.limpiar_chequeos_viejos() is
  'Deja doce meses de historial por persona. Salta al guardar un chequeo.';

drop trigger if exists chequeos_limpiar on public.chequeos_semanales;
create trigger chequeos_limpiar
  after insert or update on public.chequeos_semanales
  for each row execute function public.limpiar_chequeos_viejos();


-- ============================ 0055_el_historial_no_se_borra.sql ============================

-- ======================================================================
--  0055 — El historial de semanas ya no se borra solo
--
--  La 0054 dejó un disparador que, al guardar tu chequeo, borraba los
--  tuyos de más de doce meses. La intención era buena: no guardar
--  indefinidamente lo que come y pesa una persona. Pero medido en la base
--  de verdad, el 27 de octubre de 2026, no se sostiene:
--
--   · SON 52 FILAS AL AÑO POR PERSONA. La tabla entera, con el historial
--     de todo el mundo, ocupaba 96 kB. Una sola foto de progreso pesa
--     182 kB: el doble que todo el historial junto de todos.
--
--   · ES JUSTO EL DATO QUE SOLO VALE PASADO UN AÑO. Comparar este octubre
--     con el anterior es la pregunta que ningún otro sitio de la app sabe
--     contestar, y el plazo la borraba el día antes de que se pudiera
--     hacer por primera vez.
--
--   · Y ESTABA AL REVÉS. El borrado saltaba al ESCRIBIR tu chequeo, o sea
--     que a quien sigue contestando cada lunes se le llevaba su primer
--     año, y a quien dejó la app no se le tocaba nada. Castigaba al
--     constante y perdonaba al que se fue.
--
--  LO QUE NO CAMBIA, y es donde el «no guardar para siempre» tiene que
--  vivir: borrar la cuenta se lo sigue llevando todo (`purgar_persona`).
--  La decisión es de la persona, no de un plazo que nadie pidió.
--
--  Si algún día hace falta podar de verdad —por volumen o porque lo pida
--  una norma—, que sea una tarea explícita y anunciada, no un disparador
--  silencioso en mitad de un guardado.
-- ======================================================================

drop trigger if exists chequeos_limpiar on public.chequeos_semanales;
drop function if exists public.limpiar_chequeos_viejos();

-- El índice de la 0054 se queda: con más historial, hace más falta, no
-- menos. Es el que hace que pedir las últimas semanas cueste lo mismo
-- tengas uno o diez años guardados.


-- ============================ 0056_lo_que_el_cierre_aprende.sql ============================

-- ======================================================================
--  0056 — Lo que el cierre aprende, y los pesajes de cada semana
--
--  DOS COLUMNAS, las dos para lo mismo: que la app vaya conociendo a cada
--  persona en vez de empezar de cero cada lunes.
--
--  1. profiles.aprendido_cierre
--
--  Hasta ahora la única memoria larga de la app -`memoria_ia`- la escribía
--  SOLO el chat. Quien no conversa con el asistente nunca llegaba a ser
--  conocido, y el cierre semanal —que es el momento con más información de
--  toda la app: el peso, lo comido, el gym, el sueño, la cintura— no dejaba
--  nada. Cada lunes concluía algo y lo tiraba.
--
--  Va SEPARADA de `memoria_ia` a propósito. Las dos se reescriben enteras
--  cada vez, y con dos escritores sobre el mismo texto se pisan: eso está
--  documentado en el código desde que el cierre empezó a leer la memoria
--  del chat sin escribirla. Separadas, cada una tiene su dueño.
--
--  Ochocientos caracteres, menos que los mil doscientos del chat. Aquí no
--  se guardan gustos ni costumbres sino qué se probó y cómo respondió el
--  cuerpo, y eso cabe en menos.
--
--  2. chequeos_semanales.dias_con_peso
--
--  La 0054 guardó `dias_apuntados` pero no cuántas veces se pesó esa
--  semana, y es la otra mitad de si una semana sirve para medir: sin dos
--  pesajes, el peso medio es un peso suelto con otro nombre.
--
--  Hacía falta ahora porque `gastoMedido()` pasó a medir sobre el
--  historial largo y no sobre los 60 días que caben en el teléfono. A las
--  filas viejas no se les puede pedir —no existe el dato— así que se les
--  exige peso medio y ya; de las nuevas se sabrá, y el hueco se cierra
--  solo según se vayan guardando semanas.
-- ======================================================================

alter table public.profiles
  add column if not exists aprendido_cierre text
    check (aprendido_cierre is null or length(aprendido_cierre) <= 800);

comment on column public.profiles.aprendido_cierre is
  'Lo que el cierre semanal ha aprendido de esta persona: qué ajustes se '
  'probaron y cómo respondió. Lo escribe y lo reescribe entero el cierre; '
  'el chat solo lo lee. Separado de memoria_ia para que no se pisen.';

alter table public.chequeos_semanales
  add column if not exists dias_con_peso smallint
    check (dias_con_peso is null or dias_con_peso between 0 and 7);

comment on column public.chequeos_semanales.dias_con_peso is
  'Cuántos días de esa semana se pesó. Con menos de dos, el peso medio de '
  'la semana no es una media: es un peso suelto, y no sirve para medir el '
  'gasto. Nulo en las filas anteriores a la 0056.';

-- Las políticas no se tocan: las dos columnas viven en tablas que ya las
-- tienen, y `profiles` solo deja escribir la fila propia. Una columna nueva
-- hereda eso; si se creara una tabla aparte habría que repetirlo todo y
-- sería una ocasión más de equivocarse.


-- ============================ 0057_renombrar_ejercicio.sql ============================

-- ---------------------------------------------------------------------
-- RENOMBRAR UN EJERCICIO SIN PERDER LO QUE LLEVA DETRÁS
--
-- Hasta ahora el nombre de un ejercicio se escribía al crearlo y ya: la
-- tarjeta lo pinta como texto pelado y no hay forma de cambiarlo. Para
-- corregir una falta había que borrar el ejercicio y volver a crearlo.
--
-- Y eso es justo lo que no se puede hacer a la ligera, porque del nombre
-- cuelgan TRES cosas, cada una en su sitio:
--
--   1. `routine_exercises.name` — el de la rutina. Puede estar en varios
--      días: el mismo press va el lunes y el jueves.
--   2. `workout_sessions.exercises[].nombre` — DENTRO del JSON de cada
--      sesión ya guardada. De ahí sale `HISTORIAL[nombre]`, que es lo que
--      dibuja la gráfica de progreso.
--   3. `exercise_notes.exercise_name` — la nota, con su `unique
--      (user_id, exercise_name)`.
--
-- Cambiar solo el primero —que es lo que haría un campo editable— deja
-- huérfana la nota y PARTE LA GRÁFICA EN DOS: la app trataría el nombre
-- nuevo como un ejercicio recién nacido y la progresión de meses se
-- quedaría colgando del nombre viejo, sin nada que la enseñe. Quien
-- renombra quiere arreglar una falta, no empezar de cero.
--
-- Por eso va en una función y no en tres peticiones desde el teléfono: o
-- se mueven las tres o no se mueve ninguna. Tres PATCH sueltos pueden
-- fallar a la mitad y dejar la rutina con un nombre y el historial con
-- otro, que es peor que no poder renombrar.
--
-- QUÉ NO HACE FALTA VIGILAR: `routine_exercises` no tiene índice único
-- sobre el nombre, así que renombrar nunca choca ahí. Dos ejercicios
-- pueden llamarse igual en días distintos, que es justo lo normal.
-- ---------------------------------------------------------------------

create or replace function public.renombrar_ejercicio(p_viejo text, p_nuevo text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_yo       uuid := auth.uid();
  v_viejo    text := btrim(coalesce(p_viejo, ''));
  v_nuevo    text := btrim(coalesce(p_nuevo, ''));
  v_rutina   int  := 0;
  v_sesiones int  := 0;
  v_nota     text;
  v_destino  text;
begin
  if v_yo is null then
    raise exception 'Necesitas sesion';
  end if;
  if v_viejo = '' or v_nuevo = '' then
    raise exception 'Hace falta un nombre';
  end if;
  -- El mismo tope que el campo de crear ejercicio. Sin esto, un nombre de
  -- mil letras se cuela en el JSON de todas las sesiones.
  if length(v_nuevo) > 80 then
    raise exception 'Ese nombre es demasiado largo';
  end if;
  -- Sin cambios no se toca nada. No es un error: es lo que pasa cuando
  -- alguien abre el campo, no cambia nada y acepta.
  if v_viejo = v_nuevo then
    return jsonb_build_object('rutina', 0, 'sesiones', 0, 'nota', false);
  end if;

  -- 1. LA RUTINA. Todos los días donde esté, y solo los vivos: uno
  --    archivado está borrado para quien lo mira, y reescribir algo que la
  --    persona ya quitó sorprende más que dejarlo.
  update public.routine_exercises
     set name = v_nuevo
   where user_id = v_yo and name = v_viejo and archivado_en is null;
  get diagnostics v_rutina = row_count;

  -- 2. EL HISTORIAL, que es lo que de verdad se perdería.
  --
  --    Se reconstruye el array entero conservando el ORDEN —`with
  --    ordinality`—, porque `jsonb_agg` sin orden puede devolver los
  --    ejercicios barajados y la sesión guardada dejaría de contar la
  --    historia en el orden en que se hizo.
  --
  --    El `@>` de la condición usa el índice GIN si lo hay y, sobre todo,
  --    evita reescribir el JSON de todas las sesiones del usuario para
  --    cambiar una.
  update public.workout_sessions s
     set exercises = (
           select coalesce(jsonb_agg(
                    case when e->>'nombre' = v_viejo
                         then jsonb_set(e, '{nombre}', to_jsonb(v_nuevo))
                         else e end
                    order by idx), '[]'::jsonb)
             from jsonb_array_elements(s.exercises) with ordinality as t(e, idx))
   where s.user_id = v_yo
     and s.exercises @> jsonb_build_array(jsonb_build_object('nombre', v_viejo));
  get diagnostics v_sesiones = row_count;

  -- 3. LA NOTA. Lleva `unique (user_id, exercise_name)`, así que mover el
  --    nombre a secas revienta si ya había una nota con ese nombre.
  select body into v_nota
    from public.exercise_notes
   where user_id = v_yo and exercise_name = v_viejo;

  if v_nota is not null then
    select body into v_destino
      from public.exercise_notes
     where user_id = v_yo and exercise_name = v_nuevo;

    if v_destino is null then
      update public.exercise_notes
         set exercise_name = v_nuevo
       where user_id = v_yo and exercise_name = v_viejo;
    else
      -- LAS DOS TENÍAN NOTA: se juntan, no se elige.
      --
      --  Pasa cuando alguien renombra para UNIR dos ejercicios que escribió
      --  distinto -«Press banca» y «Press de banca»-. Quedarse con una y
      --  tirar la otra borra en silencio algo que la persona escribió a
      --  mano, y eso no se puede deshacer desde la app.
      update public.exercise_notes
         set body = v_destino || E'\n\n' || v_nota
       where user_id = v_yo and exercise_name = v_nuevo;
      delete from public.exercise_notes
       where user_id = v_yo and exercise_name = v_viejo;
    end if;
  end if;

  return jsonb_build_object(
    'rutina', v_rutina, 'sesiones', v_sesiones, 'nota', v_nota is not null);
end $$;

revoke execute on function public.renombrar_ejercicio(text, text) from public, anon;
grant  execute on function public.renombrar_ejercicio(text, text) to authenticated;

comment on function public.renombrar_ejercicio(text, text) is
  'Cambia el nombre de un ejercicio en la rutina, en el historial de '
  'sesiones y en su nota, todo a la vez. Solo sobre lo de quien llama.';


-- ============================ 0058_el_descanso_se_guarda.sql ============================

-- ---------------------------------------------------------------------
-- EL DESCANSO ENTRE SERIES, GUARDADO
--
-- El cronómetro de la rutina se podía cambiar —3:00, 2:00, lo que fuera—,
-- decía «Descanso: 2:00» como si se hubiera guardado, y al cerrar y abrir
-- la app volvía a 3:00. No era un fallo al guardar: NO SE GUARDABA EN
-- NINGÚN SITIO. `restSeconds` era una variable que nacía valiendo 180 en
-- cada arranque, y el aviso de abajo se enseñaba igual.
--
-- Es la peor forma de perder un ajuste: el que te dice que lo hizo.
--
-- POR QUÉ AQUÍ Y NO EN `routine_exercises.rest_seconds`, que existe desde
-- la 0001 y no la usa nadie: esa columna es POR EJERCICIO y la pantalla
-- tiene un solo cronómetro para toda la rutina. Guardar el mismo número en
-- cada ejercicio sería escribir veinte veces lo mismo y dejar abierta la
-- pregunta de cuál gana cuando dos no coincidan. El ajuste es de la
-- persona, así que va con la persona.
--
-- La columna vieja se deja quieta: un día puede querer descansos distintos
-- por ejercicio —no es lo mismo una sentadilla pesada que un curl—, y ese
-- día está donde tiene que estar.
--
-- EL RANGO ES EL MISMO QUE ACOTA LA PANTALLA (5 a 900). La 0001 puso
-- `between 0 and 3600` en la otra columna, que acepta un descanso de cero
-- segundos y otro de una hora; ninguno de los dos es un descanso. Y los
-- dos topes tienen que seguir siendo el mismo número: si se separan, o se
-- pierde lo tecleado o rebota la fila entera. Hay una prueba que los
-- compara.
-- ---------------------------------------------------------------------

alter table public.profiles
  -- Nulo quiere decir «nunca lo ha tocado», y entonces manda el valor con
  -- el que arranca la pantalla. No se pone un `default` para no inventar
  -- una preferencia que la persona no ha expresado.
  add column if not exists descanso_seg smallint
    check (descanso_seg is null or descanso_seg between 5 and 900);

comment on column public.profiles.descanso_seg is
  'Segundos de descanso entre series que eligio la persona. Null = no lo '
  'ha tocado y vale el de la pantalla.';


-- ============================ 0059_una_sesion_por_dia.sql ============================

-- ---------------------------------------------------------------------
-- UNA SESIÓN POR DÍA Y POR DÍA DE RUTINA
--
-- `workout_sessions` era la única tabla de «una fila por día» sin nada que
-- lo impidiera. Las hermanas sí lo tienen desde la 0001:
--
--     weight_logs        unique (user_id, log_date)
--     progress_photos    unique (user_id, week_key, pose)
--     chequeos_semanales unique (user_id, semana)       -- 0024
--     analisis_fotos     unique (user_id, mes)          -- 0037
--     workout_sessions   nada
--
-- Y la app guarda la sesión con un buscar-y-si-no-insertar escrito en
-- JavaScript, que es exactamente lo que una restricción hace bien y un
-- cliente hace mal: entre la búsqueda y la inserción cabe otra inserción.
--
-- Tres caminos reales para acabar con dos filas del mismo día:
--
--   · La búsqueda falla —un 5xx, una cortada que vuelve— y el cliente la
--     tomaba por «no hay fila». Eso ya está arreglado en la app, pero un
--     arreglo en el teléfono llega cuando cada teléfono se actualiza.
--   · Guardar desde dos sitios a la vez.
--   · Guardar sin señal (se encola) y volver a guardar con señal antes de
--     que la cola se vacíe.
--
-- POR QUÉ IMPORTA: la pantalla se ve IGUAL con una fila que con dos. Donde
-- sale es en el cierre del lunes, que cuenta filas y suma volúmenes. Ese
-- día aparecería como dos sesiones, con el volumen contado dos veces y la
-- duración media torcida. Son los números con los que se decide si ajustar
-- calorías.
--
-- DOS ÍNDICES PARCIALES Y NO UNO CON `nulls not distinct`: en SQL dos NULL
-- no son iguales, así que un único índice sobre las tres columnas dejaría
-- pasar todas las filas con `routine_day_id` nulo —que son justo las de
-- quien entrena sin rutina guardada—. `nulls not distinct` lo arreglaría,
-- pero es de PostgreSQL 15 para arriba; dos índices parciales funcionan en
-- cualquier versión y dicen lo mismo con más letras.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. LO QUE YA ESTÉ DUPLICADO, PRIMERO
--
--    Un índice único no se crea si hay filas que lo violan. Y aunque se
--    pudiera, dejarlas sería dejar el cierre del lunes mintiendo sobre las
--    semanas pasadas.
--
--    SE QUEDA LA MÁS RECIENTE, y a igualdad de hora la de más volumen.
--
--    La primera versión de esto se quedaba con la de MÁS VOLUMEN, con el
--    razonamiento de que las copias son guardados a medias del mismo
--    entrenamiento y la más gorda es la completa. Mirar los datos de
--    verdad antes de borrar lo desmintió. Hay de los dos tipos:
--
--      3 de agosto, PIERNA, seis copias en hora y cuarto:
--        1200 (1 ejercicio) → 1480 (2) → 1480 → 1480 → 1240 → 1840 (3)
--        Aquí sí: fue añadiendo ejercicios y le dio a guardar cada vez.
--
--      8 de agosto, SABADO, cinco copias:
--        1920 (1 ejercicio) → 1440 → 1440 → 1440 → 1440
--        Aquí NO: el primero es el más gordo y es el equivocado. Corrigió
--        un peso hacia abajo y volvió a guardar. Quedarse con el mayor
--        sería quedarse justo con el error que fue a arreglar.
--
--    La más reciente acierta en los dos, y además es lo que hace la app
--    arreglada: el PATCH escribe lo que hay en pantalla, así que el último
--    guardado manda. Una limpieza que contradiga a la app de hoy deja dos
--    reglas distintas para la misma pregunta.
--
--    Antes de ejecutar esto conviene mirar qué hay, con el SELECT de
--    abajo: si no devuelve nada, no hay nada que borrar.
--
--        select user_id, session_date, routine_day_id, count(*)
--          from public.workout_sessions
--         group by 1, 2, 3
--        having count(*) > 1;
-- ---------------------------------------------------------------------
--    Y `partition by` agrupa los NULL JUNTOS, al revés que `=`. Por eso
--    aquí no hace falta tratarlos aparte y en los índices sí.
with ordenadas as (
  select id,
         row_number() over (
           partition by user_id, session_date, routine_day_id
           order by created_at desc, total_volume desc, id
         ) as puesto
    from public.workout_sessions
)
delete from public.workout_sessions s
 using ordenadas o
 where s.id = o.id
   and o.puesto > 1;


-- ---------------------------------------------------------------------
-- 2. Y QUE NO VUELVA A PASAR
-- ---------------------------------------------------------------------

-- Con día de rutina: una sesión por día y por día de rutina. Dos días de
-- rutina distintos el mismo día son legítimos —quien parte el entreno en
-- mañana y tarde—, así que el día de rutina entra en la clave.
--
-- El `where` de este no es lo que lo hace correcto —las filas con nulo no
-- chocarían aquí de todas formas, que es el problema—: es para que no se
-- indexen dos veces las filas que ya cubre el de abajo.
create unique index if not exists uq_sesion_por_dia_de_rutina
  on public.workout_sessions (user_id, session_date, routine_day_id)
  where routine_day_id is not null;

-- Y sin día de rutina: una por fecha. Aquí no hay nada que distinga dos
-- filas, así que dos filas son un duplicado y nada más.
create unique index if not exists uq_sesion_por_dia_suelto
  on public.workout_sessions (user_id, session_date)
  where routine_day_id is null;


-- ---------------------------------------------------------------------
-- 3. COMPROBAR QUE QUEDÓ
--
--     select indexname from pg_indexes
--      where tablename = 'workout_sessions'
--        and indexname like 'uq_sesion%';
--
--   Tienen que salir las dos. Y el duplicado ya no entra:
--
--     select user_id, session_date, routine_day_id, count(*)
--       from public.workout_sessions
--      group by 1, 2, 3
--     having count(*) > 1;      -- 0 filas
-- ---------------------------------------------------------------------


-- ============================ 0060_la_semana_se_guarda_sin_ia.sql ============================

-- ---------------------------------------------------------------------
-- LA SEMANA SE GUARDA AUNQUE LA IA ESTÉ APAGADA
--
-- `chequeos_semanales` es la ÚNICA memoria de lo que pasó pasados 60 días.
-- El diario solo se descarga de dos meses atrás, así que de más atrás no
-- hay nada que recomponer: lo que no esté en esta tabla, no existe para el
-- cierre del lunes ni para la medición del gasto.
--
-- Y la fila se escribía DENTRO del `then` del cierre, que es una llamada a
-- la IA. Apagada la IA no hay llamada, no hay fila, y esas semanas se
-- pierden. Quien la apaga unos meses sigue apuntando su comida y pesándose
-- todo ese tiempo —los datos están—; lo único que faltaba era guardarlos.
--
-- Ahora la app escribe la fila con los números por su cuenta y la marca
-- `auto`. Esta columna existe por dos razones concretas:
--
--  1. PARA QUE EL BLOQUE VUELVA A SALIR. Lo único que apaga el chequeo
--     pendiente es que exista fila de esa semana. Sin poder distinguirlas,
--     el día que vuelvan a encender la IA se quedarían sin su primer
--     cierre —justo el que más falta hace— porque ya habría una fila que
--     nadie contestó. La consulta del pendiente mira `auto = false`.
--
--  2. PARA QUE EL MODELO NO SE LO INVENTE. En el historial, una fila sin
--     ajuste se lee como «no se tocó», que afirma que hubo una decisión.
--     En una semana automática no hubo ninguna: no se miró. Con la marca,
--     la función dice «sin cierre» y el modelo sabe que ahí no falta
--     disciplina, falta el cierre.
--
-- La encuesta se queda NULA a propósito. Hambre, energía y sueño no se
-- preguntaron, y un tres de relleno sería peor que el hueco: el hueco se
-- lee como lo que es, y el tres se promedia con los de verdad.
--
-- `default false` y `not null` para que las filas que ya existen —todas
-- escritas por un cierre de verdad— queden marcadas como lo que son sin
-- tocar una sola.
-- ---------------------------------------------------------------------

alter table public.chequeos_semanales
  add column if not exists auto boolean not null default false;

comment on column public.chequeos_semanales.auto is
  'true = la escribió la app sola porque la IA estaba apagada: lleva los '
  'números de la semana, pero nadie contestó la encuesta ni se decidió nada.';


-- ---------------------------------------------------------------------
-- COMPROBAR
--
--   select column_name, data_type, column_default, is_nullable
--     from information_schema.columns
--    where table_name = 'chequeos_semanales' and column_name = 'auto';
--
--   -- Y que lo que ya había siga contando como cierre de verdad:
--   select auto, count(*) from public.chequeos_semanales group by 1;
-- ---------------------------------------------------------------------


-- ============================ 0061_los_interruptores_hacen_algo.sql ============================

-- ---------------------------------------------------------------------
-- LOS INTERRUPTORES DEL PANEL HACEN ALGO
--
-- En Ajustes hay ocho interruptores. Guardan en `feature_flags`, se
-- vuelven a pintar, y debajo pone «se aplican al instante para todos». De
-- los ocho, UNO se aplicaba de verdad:
--
--   · `modo_mantenimiento` SÍ. `flag()` lo lee desde `acceso_permitido()`,
--     que está dentro de `puede_ver()`, `puede_editar_propio()` y
--     `puede_editar_entreno()`, y esas tres las llaman 73 políticas. Es
--     decir: encenderlo cierra la base entera salvo para el super admin.
--     Esto ya estaba y está bien.
--
--   · Los otros siete, no. `flag()` tiene UN solo sitio que la llama, y es
--     el del mantenimiento. Nadie pregunta por el resto.
--
-- Esta migración pone lo único que falta EN LA BASE para que tres de ellos
-- puedan funcionar; el resto del cableado va en la app, que es donde vive
-- lo que encienden y apagan.
--
-- POR QUÉ `anon` TAMBIÉN: `registro_clientes` decide si alguien puede
-- darse de alta, y quien se está dando de alta todavía NO tiene sesión. Con
-- el permiso solo para `authenticated`, la pantalla de registro no puede
-- preguntar si las altas están abiertas, que es justo cuando hace falta
-- saberlo.
--
-- Y SE ABRE LA FUNCIÓN, NO LA TABLA. `flag()` devuelve un sí o un no sobre
-- una clave concreta y nada más: ni los títulos, ni los grupos, ni qué
-- otros interruptores existen. Dar `select` sobre `feature_flags` a quien
-- no ha entrado sería enseñarle el panel de ajustes entero a cualquiera que
-- abra la pantalla de alta.
-- ---------------------------------------------------------------------

grant execute on function public.flag(text) to anon;

-- Y a `service_role`, que es con quien entra la Edge Function. El rol de
-- servicio se salta las políticas RLS, pero NO el permiso de ejecutar una
-- función: sin esto, el asistente pregunta por el interruptor global de la
-- IA, le contestan con un error de permisos, y como ante un fallo se deja
-- pasar, el interruptor no apagaría nada.
grant execute on function public.flag(text) to service_role;


-- ---------------------------------------------------------------------
-- Y LOS CUATRO QUE NO ENCIENDEN NADA, DICHO EN LA BASE
--
-- `chat`, `notificaciones` y `suscripciones` prometen funciones que no
-- existen: no hay tabla de mensajes, no hay ni una línea de `PushManager`
-- en la app, y no hay cobros. `registro_entrenadores` tampoco: no existe
-- alta de entrenador por su cuenta, a los coach los crea el super admin.
--
-- No se borran: la intención es buena y el día que eso exista, el
-- interruptor está. Se marcan, y la app los enseña apagados y con un
-- «Próximamente», que es lo que ya hace con «Explorar recetas de la
-- comunidad». Un interruptor que se puede mover y no mueve nada es peor
-- que uno que dice que todavía no.
-- ---------------------------------------------------------------------

alter table public.feature_flags
  add column if not exists listo boolean not null default true;

comment on column public.feature_flags.listo is
  'false = el interruptor existe pero lo que enciende todavía no. La app lo '
  'enseña apagado y con «Próximamente» en vez de dejar moverlo.';

update public.feature_flags
   set listo = false
 where clave in ('chat', 'notificaciones', 'suscripciones', 'registro_entrenadores');


-- ---------------------------------------------------------------------
-- COMPROBAR
--
--   -- Los cuatro marcados, y solo esos cuatro:
--   select clave, activo, listo from public.feature_flags order by listo, clave;
--
--   -- Y que `flag()` conteste sin sesión (desde la pantalla de alta):
--   select public.flag('registro_clientes');
-- ---------------------------------------------------------------------


-- ============================ 0062_el_asistente_estaba_apagado.sql ============================

-- ---------------------------------------------------------------------
--  El asistente llevaba apagado desde el primer día, y nadie lo sabía
--
--  SÍNTOMA: «el botón de asistente ya ni sale». De golpe, sin tocar nada.
--
--  QUÉ PASÓ. El interruptor `ia` se sembró en `false` en la 0003:
--
--    ('ia', false, 'Funciones de IA', 'Asistente, foto de plato y ...')
--
--  y ahí se quedó, inofensivo, porque NADIE LO LEÍA. La app enseñaba el
--  asistente a todo el mundo sin preguntar por él.
--
--  Hasta que los interruptores del panel empezaron a hacer algo (0061). Ese
--  día la app pasó a obedecer un flag que llevaba meses diciendo «apagado»,
--  y el asistente desapareció para todos a la vez. No lo rompió el cambio:
--  lo destapó. El cambio hizo lo que prometía.
--
--  Y es el peor tipo de apagado que hay. `public.flag()` hace:
--
--    coalesce((select activo from feature_flags where clave = p_clave), false)
--
--  o sea que un flag en `false` y un flag que NO EXISTE dan exactamente lo
--  mismo. Desde fuera, «lo apagué» y «nunca lo encendí» son el mismo
--  silencio: ningún error, ningún aviso, solo un botón que ya no está.
--
--  POR QUÉ UNA MIGRACIÓN Y NO UN UPDATE A MANO. Porque esto no es un dato
--  de alguien: es la configuración de la app, y la configuración se versiona
--  igual que el código. Un `update` suelto en el editor arregla hoy y se
--  pierde el día que alguien levante el proyecto de cero — que volvería a
--  nacer con el asistente apagado y con el mismo silencio.
--
--  OJO: ESTA VA DESPUÉS DE LA 0061. La 0061 añade la columna `listo`, y sin
--  ella el panel de interruptores no carga —pide `listo` en su `select` y la
--  base contesta con un error—. O sea que ahora mismo el asistente está
--  apagado Y la pantalla donde se encendería no abre. Aplicar solo esta deja
--  el asistente arreglado pero el panel seguirá sin pintar sus interruptores.
-- ---------------------------------------------------------------------

update public.feature_flags
   set activo = true
 where clave = 'ia'
   and activo = false;


-- ---------------------------------------------------------------------
--  Y QUE NO VUELVA A NACER APAGADO
--
--  La 0003 sigue sembrando `false`, así que un proyecto nuevo arrancaría con
--  el mismo problema. No se edita aquella —una migración aplicada no se
--  reescribe— : se corrige aquí, que es donde se mira la historia.
--
--  `fotografias` nació en `true` y `ia` en `false`, en la misma lista y el
--  mismo día. No hay ninguna razón escrita para esa diferencia, y la app
--  trata las dos igual: las dos esconden una pantalla entera. Era un
--  descuido, y estuvo meses sin notarse porque el código no las miraba.
-- ---------------------------------------------------------------------

comment on column public.feature_flags.activo is
  'Si la función está encendida. OJO: public.flag() devuelve false tanto si '
  'está apagada como si la fila NO EXISTE, así que un flag que la app lee y '
  'que nadie sembró apaga esa función en silencio. Si añades un interruptor '
  'nuevo, siémbralo en la misma migración que lo empieza a leer.';


-- ============================ 0063_la_app_no_sabia_avisar.sql ============================

-- ---------------------------------------------------------------------
--  LA APP NO TENÍA FORMA DE DECIR QUE ALGO LE SALIÓ MAL
--
--  Todos los fallos encontrados hasta hoy se encontraron igual: alguien
--  mirando su teléfono y diciéndolo. El interruptor `ia` llevaba MESES
--  apagado. La cintura se descartaba en silencio cuando el peso estaba
--  vacío. «Guardar sesión» se quedaba muerto por un candado que no se
--  soltaba. El objetivo no volvía al iniciar sesión, y eso borraba meses
--  de ajuste. La comparación de fotos se guardó cortada a media frase.
--
--  Ninguno levantó la mano en ningún sitio, porque NO HAY SITIO DONDE
--  LEVANTARLA. No es que los errores se traguen —los `catch` mudos de la
--  app son sondeos de `localStorage` y están bien puestos—: es que cuando
--  algo falla de verdad, lo único que pasa es que no pasa nada.
--
--  Esta tabla es ese sitio. No arregla ningún fallo: hace que el
--  siguiente se encuentre en días en vez de en meses.
--
--  QUÉ NO LLEVA. Ni comida, ni pesos, ni medidas, ni nada que alguien
--  teclee. Lleva DÓNDE se rompió y QUÉ dijo el error, los dos recortados.
--  Un registro de fallos que acaba guardando datos personales es un
--  problema nuevo, no una herramienta.
--
--  QUIÉN LA LEE. Solo el super admin. Una persona no puede hacer nada con
--  esto y enseñárselo solo preocupa; el valor está en que alguien pueda
--  mirar la lista y ver que hay treinta iguales de esta semana.
-- ---------------------------------------------------------------------

create table if not exists public.errores (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,

  -- Un nombre corto y estable del sitio: 'guardar_sesion', 'subir_foto'.
  -- Es lo que permite contar «van treinta de estos», que es la señal.
  donde     text not null check (length(donde) between 1 and 60),

  -- El mensaje del error, recortado. 300 caracteres es de sobra para
  -- saber qué pasó y poco para que quepa algo que alguien escribió.
  que       text not null check (length(que) between 1 and 300),

  -- El sello de la app. Sin esto, «esto ya lo arreglé» no se puede
  -- comprobar: un error de hace una semana y uno de ahora se leen igual.
  version   text check (version is null or length(version) <= 40),

  creado_en timestamptz not null default now()
);

-- Se lee siempre igual: lo último primero.
create index if not exists idx_errores_recientes
  on public.errores (creado_en desc);

alter table public.errores enable row level security;

-- VER: solo el super admin. A quien le pasó no le sirve de nada.
drop policy if exists "errores: ver" on public.errores;
create policy "errores: ver" on public.errores
  for select using (public.es_super_admin());

-- Y NADIE ESCRIBE DIRECTO. Se entra por `apuntar_error()`, que es donde
-- está el freno. Sin política de insert, un cliente no puede meter filas
-- aunque lo intente: la función `security definer` sí.

-- EL GRANT, que no es lo mismo que la política. Sin él, `authenticated` ni
-- llega a que se evalúe RLS: Postgres corta antes con «permission denied».
-- Solo `select` — el insert va por la función de arriba.
grant select on public.errores to authenticated;


-- ---------------------------------------------------------------------
--  APUNTAR UNO, CON FRENO
--
--  Un fallo que se repite en bucle —un reintento dentro de un bucle, una
--  pantalla que repinta— escribiría miles de filas iguales en un minuto.
--  Y sería justo el fallo más grave el que llenara la tabla.
--
--  Tope de 50 al día por persona. Pasado eso se descarta en silencio y
--  se devuelve `false`: ya hay cincuenta diciendo lo mismo, el cincuenta
--  y uno no añade nada. Lo que no puede hacer esta función es fallar y
--  romper por encima lo que estaba fallando por debajo.
-- ---------------------------------------------------------------------

create or replace function public.apuntar_error(
  p_donde   text,
  p_que     text,
  p_version text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  hoy_van integer;
begin
  if auth.uid() is null then
    return false;
  end if;

  select count(*) into hoy_van
    from public.errores
   where user_id = auth.uid()
     and creado_en >= current_date;

  if hoy_van >= 50 then
    return false;
  end if;

  insert into public.errores (user_id, donde, que, version)
  values (
    auth.uid(),
    left(coalesce(nullif(trim(p_donde), ''), 'sin_sitio'), 60),
    left(coalesce(nullif(trim(p_que),   ''), 'sin mensaje'), 300),
    left(nullif(trim(p_version), ''), 40)
  );
  return true;
end;
$$;

revoke all on function public.apuntar_error(text, text, text) from public;
grant execute on function public.apuntar_error(text, text, text) to authenticated;


-- ---------------------------------------------------------------------
--  Y QUE NO CREZCA PARA SIEMPRE
--
--  Un error de hace cuatro meses no se va a investigar. Igual que
--  `limpiar_fotos_viejas()`: se llama cuando se quiera, no hay nada
--  programado que dependa de esto.
-- ---------------------------------------------------------------------

create or replace function public.limpiar_errores_viejos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.errores where creado_en < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end;
$$;

comment on table public.errores is
  'Dónde y qué falló, sin datos de nadie. Solo lo lee el super admin: '
  'sirve para ver que hay treinta iguales esta semana, no para enseñárselo '
  'a quien le pasó. Se escribe por apuntar_error(), que topa a 50 al día.';


-- ---------------------------------------------------------------------
--  COMPROBAR
--
--    select public.apuntar_error('prueba', 'esto es una prueba', 'x');
--    select donde, que, version, creado_en
--      from public.errores order by creado_en desc limit 20;
--
--    -- Y que nadie más los vea: con la clave anónima, esto da 0 filas.
--    select count(*) from public.errores;
-- ---------------------------------------------------------------------


-- ============================ 0064_reemplazar_una_foto_sin_perderla.sql ============================

-- ---------------------------------------------------------------------
--  REEMPLAZAR UNA FOTO PODÍA PERDERLA
--
--  Cambiar la foto de un hueco son tres pasos:
--
--    1. subir el archivo nuevo al bucket (ruta nueva, con marca de tiempo)
--    2. BORRAR la ficha de la vieja  → un trigger la archiva (0007)
--    3. INSERTAR la ficha de la nueva
--
--  Entre el 2 y el 3 no hay nada. Si el 3 no llega —se cae la red, se
--  cierra la app, la base contesta un error— la vieja ya está archivada,
--  o sea invisible, y la nueva no tiene ficha. El hueco queda VACÍO y el
--  archivo nuevo, huérfano en el bucket.
--
--  Y es un hueco de los que no se repone: una foto de progreso de hace
--  tres meses no se vuelve a tomar.
--
--  La app ya sabía que esto podía pasar —marca el error con
--  `laAnteriorSeAparto` para no decirle a nadie que no perdió nada— pero
--  saberlo no era arreglarlo.
--
--  AQUÍ LOS DOS PASOS SON UNO. Una función de Postgres corre dentro de
--  una transacción: o se hacen el borrado y la inserción, o no se hace
--  ninguno. No hay estado intermedio que pueda quedarse.
--
--  LA SUBIDA AL BUCKET SE QUEDA FUERA, y no es un descuido: el
--  almacenamiento es otro servicio y no entra en esta transacción. Pero
--  un archivo sin ficha es inofensivo —no se enseña, no se cuenta, y
--  `limpiar_fotos_viejas()` acaba llevándoselo—. Lo que no era inofensivo
--  era el par de fichas.
-- ---------------------------------------------------------------------

create or replace function public.reemplazar_foto(
  p_semana text,
  p_pose   text,
  p_ruta   text,
  p_bytes  bigint  default 0,
  p_ancho  integer default null,
  p_alto   integer default null
)
returns public.progress_photos
language plpgsql
security definer
set search_path = public
as $$
declare
  fila public.progress_photos;
begin
  if auth.uid() is null then
    raise exception 'Hace falta una sesión para guardar una foto.';
  end if;

  -- SOLO LAS SUYAS. La función es `security definer`, o sea que corre con
  -- permisos que se saltan RLS: si el usuario viniera de un parámetro en
  -- vez de `auth.uid()`, cualquiera borraría las fotos de otro cambiando
  -- una cadena. Es la misma puerta que ya se cerró en la función del
  -- asistente al no aceptar rutas del cliente.
  delete from public.progress_photos
   where user_id  = auth.uid()
     and week_key = p_semana
     and pose     = p_pose;

  insert into public.progress_photos
    (user_id, week_key, pose, storage_path, bytes, width, height)
  values
    (auth.uid(), p_semana, p_pose, p_ruta, coalesce(p_bytes, 0), p_ancho, p_alto)
  returning * into fila;

  -- Si la inserción revienta —una pose que no existe, una clave de semana
  -- mal formada, una ruta repetida— la excepción deshace también el
  -- borrado de arriba. La vieja sigue donde estaba.
  return fila;
end;
$$;

revoke all on function public.reemplazar_foto(text, text, text, bigint, integer, integer) from public;
grant execute on function public.reemplazar_foto(text, text, text, bigint, integer, integer) to authenticated;

comment on function public.reemplazar_foto(text, text, text, bigint, integer, integer) is
  'Archiva la foto que hubiera en ese hueco y mete la nueva, las dos en la '
  'misma transacción. Por separado, un fallo entre medias dejaba el hueco '
  'vacío: la vieja archivada y la nueva sin ficha.';


-- ---------------------------------------------------------------------
--  COMPROBAR
--
--    -- Con sesión de alguien que ya tenga una foto en ese hueco:
--    select id, storage_path from public.progress_photos
--     where week_key = '2026-W44' and pose = 'frente';
--
--    select public.reemplazar_foto('2026-W44', 'frente', 'prueba/x.jpg');
--
--    -- La vieja archivada, la nueva viva, y ni un hueco vacío en medio:
--    select storage_path, archivado_en from public.progress_photos
--     where week_key = '2026-W44' and pose = 'frente';
--
--    -- Y que una mala no se lleve la buena por delante:
--    select public.reemplazar_foto('esto-no-es-una-semana', 'frente', 'y.jpg');
--    -- ...falla, y la de antes tiene que seguir ahí.
-- ---------------------------------------------------------------------


-- ============================ 0065_la_app_sabe_cuando_cumples.sql ============================

-- ---------------------------------------------------------------------
--  LA APP SABE CUÁNDO CUMPLES, Y TE DICE ALGO
--
--  La app guardaba `age`, un número suelto que se tecleó una vez. Con eso
--  se calcula la fórmula y no se puede hacer nada más: no se sabe qué día
--  es, no se sabe cuándo llega, y además envejece mal —quien se registró
--  con 40 sigue teniendo 40 tres años después—.
--
--  Aquí se guarda la FECHA. Solo para felicitar: el cálculo sigue usando
--  `age` exactamente igual que hasta ahora, porque cambiar de dónde sale
--  la edad movería las calorías de todo el mundo, y eso no es un regalo
--  de cumpleaños. Esa deuda queda apuntada aparte.
--
--  Es opcional, y de verdad: quien no la ponga no recibe nada y no se le
--  vuelve a preguntar. Un dato que solo sirve para una cosa bonita no se
--  cobra a la fuerza.
-- ---------------------------------------------------------------------

alter table public.profiles
  add column if not exists nacimiento date;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_nacimiento_sensata'
  ) then
    -- Sin `current_date`: un CHECK no admite nada que cambie con el
    -- tiempo, y una fila válida hoy no puede dejar de serlo mañana sola.
    -- El límite de arriba lo pone la app, que sí sabe qué día es.
    alter table public.profiles
      add constraint profiles_nacimiento_sensata
      check (nacimiento is null or nacimiento > date '1900-01-01');
  end if;
end;
$$;

comment on column public.profiles.nacimiento is
  'Fecha de nacimiento, opcional. SOLO para felicitar: la fórmula sigue '
  'usando age. Si está en nulo, no se felicita y no se vuelve a preguntar.';


-- ---------------------------------------------------------------------
--  Y LO QUE SE LE DIJO CADA AÑO
--
--  Dos razones para guardarlo, y las dos importan:
--
--  1. UNA POR AÑO. El mensaje lo escribe el modelo, y abrir la app cuatro
--     veces el día de tu cumpleaños no puede costar cuatro felicitaciones
--     distintas —ni cuatro llamadas—. El `unique (user_id, anio)` es el
--     freno, en la base y no en el navegador.
--
--  2. PARA QUE NO SE REPITA. Al escribir la del año que viene se le pasan
--     las de los años anteriores con el encargo de no parecerse. Sin
--     guardarlas, el modelo escribiría la misma felicitación genérica
--     cada año y dejaría de ser una sorpresa al segundo.
-- ---------------------------------------------------------------------

create table if not exists public.felicitaciones (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  anio      integer not null check (anio between 2020 and 2200),
  mensaje   text not null check (length(mensaje) between 1 and 1200),
  creado_en timestamptz not null default now(),

  unique (user_id, anio)
);

create index if not exists idx_felicitaciones_mias
  on public.felicitaciones (user_id, anio desc);

alter table public.felicitaciones enable row level security;

-- Cada quien ve las suyas, y las de antes también: son un recuerdo.
drop policy if exists "felicitaciones: ver" on public.felicitaciones;
create policy "felicitaciones: ver" on public.felicitaciones
  for select using (public.puede_ver(user_id));

-- El grant, que no es la política: sin él `authenticated` ni llega a que
-- se evalúe RLS. Solo `select`.
grant select on public.felicitaciones to authenticated;

-- NADIE LAS ESCRIBE DESDE EL NAVEGADOR. Las escribe la función del
-- asistente con la clave de servicio, que se salta RLS. Sin política de
-- insert, un cliente no puede meterse una felicitación a mano — y el
-- `unique` de arriba no serviría de nada si pudiera.

comment on table public.felicitaciones is
  'Una por persona y año. Guardadas para que no se repitan: al escribir la '
  'del año que viene se le pasan las anteriores con el encargo de no '
  'parecerse a ninguna.';


-- ---------------------------------------------------------------------
--  COMPROBAR
--
--    -- Ponte la tuya (la app también lo hace desde Perfil):
--    update public.profiles set nacimiento = date '1990-11-05'
--     where id = auth.uid();
--
--    select id, nacimiento from public.profiles where nacimiento is not null;
--
--    -- Y que no quepan dos del mismo año:
--    insert into public.felicitaciones (user_id, anio, mensaje)
--    values (auth.uid(), 2026, 'una'), (auth.uid(), 2026, 'otra');
--    -- ...tiene que fallar por el unique.
-- ---------------------------------------------------------------------


-- ============================ 0066_el_coach_cabe_entero.sql ============================

-- ---------------------------------------------------------------------
--  LO QUE ESCRIBE EL COACH SE CORTABA A MEDIA FRASE
--
--  `motivo` es el razonamiento del cierre de los lunes: por qué se movieron
--  las calorías o por qué no. Nació como un apunte «para el historial, no
--  para la pantalla» y por eso se le puso un tope de 500 caracteres.
--
--  Después se empezó a ENSEÑAR, en «Mis semanas», desplegando «Tu coach de
--  Macros». Es la parte que convierte una tabla de números en algo que se
--  lee. Y el tope se quedó donde estaba.
--
--  Resultado, en su pantalla:
--
--    «...Bajar escalón ya se probó (2250→1850, sep-oct) sin efecto y con
--     hambre 4/5; no se repite. El margen está en la…»
--
--  Y ahí se acabó. Justo en la frase que decía dónde está el margen, que es
--  lo único que esa persona quería saber.
--
--  Nadie le había dicho al modelo que tenía 500 caracteres: escribía lo que
--  hacía falta y la app cortaba al guardar. Un tope del que solo se entera
--  un lado es un tope que siempre se pasa.
--
--  Mil es sitio de sobra para el razonamiento de una semana, y sigue siendo
--  un tope: esto se guarda una vez por semana y por persona, no es un campo
--  donde quepa un libro. El prompt pide 700 para que quede holgura y no se
--  corte nunca por los pelos.
-- ---------------------------------------------------------------------

alter table public.chequeos_semanales
  drop constraint if exists chequeos_semanales_motivo_check;

alter table public.chequeos_semanales
  add constraint chequeos_semanales_motivo_check
  check (motivo is null or length(motivo) <= 1000);

comment on column public.chequeos_semanales.motivo is
  'Por qué el cierre hizo lo que hizo. SE ENSEÑA en Mis semanas, desplegando '
  '«Tu coach de Macros» — no es solo historial. Mil caracteres: el prompt '
  'pide 700 para que haya holgura y no se corte a media frase.';


-- ---------------------------------------------------------------------
--  COMPROBAR
--
--    -- Los que ya se guardaron cortados se quedan cortados: el texto que
--    -- faltaba no está en ninguna parte, no hay de dónde sacarlo. Se ven
--    -- así, y a partir de la semana que viene dejan de salir:
--    select semana, length(motivo) largo, right(motivo, 30) final
--      from public.chequeos_semanales
--     where motivo is not null and length(motivo) >= 499
--     order by semana desc;
--
--    -- Y que el tope nuevo acepta lo que antes no:
--    select length(repeat('x', 900)) <= 1000 as cabe;
-- ---------------------------------------------------------------------


-- ============================ 0067_mas_alimentos.sql ============================

-- =====================================================================
--  MÁS ALIMENTOS EN EL CATÁLOGO
--
--  58 alimentos nuevos y 113 sinónimos. Mismo origen que los 164
--  de la 0019: USDA SR Legacy, por 100 g, sin tocar, cada uno con su
--  fdc_id y la descripción original para poder auditarlo.
--
--  POR QUÉ ESTA MIGRACIÓN Y NO REGENERAR LA 0019
--
--  La 0019 es el fichero generado y ya tiene estos dentro: se regeneró
--  entera desde curado.mjs el 2026-11-13. Pero en producción ya corrió, y
--  volver a pegarla haría un `on conflict do update` sobre los 164 que
--  ya estaban. Eso normalmente no cambia nada —los números de USDA son
--  los mismos— salvo en un caso: un alimento que alguien haya corregido
--  a mano desde el panel de admin. Ese se perdería, y en silencio.
--
--  Así que aquí van SOLO los nuevos. El delta se sacó comparando la 0019
--  regenerada contra la que estaba en el repo, no a mano.
--
--  Generado por supabase/alimentos/delta (ver el commit) el 2026-11-13.
--  Depende de 0018 y 0019.
-- =====================================================================

insert into public.alimentos_catalogo
  (nombre, categoria, estado, kcal, proteina, carbos, grasas,
   porcion, porcion_g, fdc_id, nombre_usda)
values
  ('Hígado de pollo', 'aves', 'cocido', 167, 24.5, 0.9, 6.5, 'oz', 85, 171061, 'Chicken, liver, all classes, cooked, simmered'),
  ('Chorizo', 'carnes', 'crudo', 296, 13.6, 3.8, 25.1, 'oz', 28, 173859, 'Sausage, pork, chorizo, link or ground, raw'),
  ('Salchicha', 'carnes', 'cocido', 322, 11.7, 2.7, 29.4, 'frankfurter', 48, 174614, 'Frankfurter, beef, heated'),
  ('Jamón de pavo', 'carnes', 'unico', 134, 19.6, 0.9, 5.8, 'cup pieces', 138, 168092, 'Ham, turkey, sliced, extra lean, prepackaged or deli'),
  ('Maciza de cerdo', 'carnes', 'cocido', 233, 26.6, 0, 13.2, 'oz', 85, 168261, 'Pork, fresh, shoulder, (Boston butt), blade (steaks), separable lean only, cooked, braised'),
  ('Hígado de res', 'carnes', 'cocido', 175, 26.5, 5.2, 4.7, 'oz', 85, 168627, 'Beef, variety meats and by-products, liver, cooked, pan-fried'),
  ('Almeja', 'mariscos', 'cocido', 148, 25.6, 5.1, 2, 'oz', 85, 171975, 'Mollusks, clam, mixed species, cooked, moist heat'),
  ('Mejillón', 'mariscos', 'cocido', 172, 23.8, 7.4, 4.5, 'oz', 85, 174217, 'Mollusks, mussel, blue, cooked, moist heat'),
  ('Queso fresco', 'lacteos', 'unico', 299, 18.1, 3, 23.8, 'cup, crumbled', 122, 172223, 'Cheese, fresh, queso fresco'),
  ('Queso añejo', 'lacteos', 'unico', 373, 21.4, 4.6, 30, 'cup, crumbled', 132, 172201, 'Cheese, mexican, queso anejo'),
  ('Queso asadero', 'lacteos', 'unico', 356, 22.6, 4.1, 25, 'cup, diced', 132, 173437, 'Cheese, mexican, queso asadero'),
  ('Queso blanco', 'lacteos', 'unico', 310, 20.4, 2.5, 24.3, 'cup, crumbled', 118, 172224, 'Cheese, white, queso blanco'),
  ('Requesón', 'lacteos', 'unico', 138, 11.4, 5.1, 7.9, 'cup', 124, 171248, 'Cheese, ricotta, part skim milk'),
  ('Queso amarillo', 'lacteos', 'unico', 330, 16.9, 8.6, 25.6, 'cup', 113, 171291, 'Cheese food, pasteurized process, American, without added vitamin D'),
  ('Acelga', 'verduras', 'crudo', 19, 1.8, 3.7, 0.2, 'cup', 36, 169991, 'Chard, swiss, raw'),
  ('Acelga', 'verduras', 'cocido', 20, 1.9, 4.1, 0.1, 'cup, chopped', 175, 170401, 'Chard, swiss, cooked, boiled, drained, without salt'),
  ('Rábano', 'verduras', 'unico', 16, 0.7, 3.4, 0.1, 'cup slices', 116, 169276, 'Radishes, raw'),
  ('Cilantro', 'verduras', 'unico', 23, 2.1, 3.7, 0.5, 'cup', 4, 169997, 'Coriander (cilantro) leaves, raw'),
  ('Berenjena', 'verduras', 'crudo', 25, 1, 5.9, 0.2, 'cup, cubes', 82, 169228, 'Eggplant, raw'),
  ('Berenjena', 'verduras', 'cocido', 35, 0.8, 8.7, 0.2, 'cup (1" cubes)', 99, 169229, 'Eggplant, cooked, boiled, drained, without salt'),
  ('Poro', 'verduras', 'crudo', 61, 1.5, 14.2, 0.3, 'cup', 89, 169246, 'Leeks, (bulb and lower leaf-portion), raw'),
  ('Chile serrano', 'verduras', 'unico', 32, 1.7, 6.7, 0.4, 'cup, chopped', 105, 169395, 'Peppers, serrano, raw'),
  ('Jícama', 'verduras', 'unico', 38, 0.7, 8.8, 0.1, 'cup slices', 120, 170073, 'Yambean (jicama), raw'),
  ('Espárrago', 'verduras', 'crudo', 20, 2.2, 3.9, 0.1, 'cup', 134, 168389, 'Asparagus, raw'),
  ('Espárrago', 'verduras', 'cocido', 22, 2.4, 4.1, 0.2, 'cup', 90, 168390, 'Asparagus, cooked, boiled, drained'),
  ('Calabaza de castilla', 'verduras', 'crudo', 26, 1, 6.5, 0.1, 'cup (1" cubes)', 116, 168448, 'Pumpkin, raw'),
  ('Chícharo', 'verduras', 'crudo', 81, 5.4, 14.5, 0.4, 'cup', 145, 170419, 'Peas, green, raw'),
  ('Chícharo', 'verduras', 'cocido', 78, 5.2, 14.3, 0.3, 'cup', 80, 170017, 'Peas, green, frozen, cooked, boiled, drained, without salt'),
  ('Mamey', 'frutas', 'unico', 124, 1.5, 32.1, 0.5, 'cup 1" pieces', 175, 167760, 'Sapote, mamey, raw'),
  ('Guanábana', 'frutas', 'unico', 66, 1, 16.8, 0.3, 'cup, pulp', 225, 167761, 'Soursop, raw'),
  ('Granada', 'frutas', 'unico', 83, 1.7, 18.7, 1.2, 'cup arils (seed/juice sacs)', 87, 169134, 'Pomegranates, raw'),
  ('Higo', 'frutas', 'unico', 74, 0.8, 19.2, 0.3, 'large (2-1/2" dia)', 64, 173021, 'Figs, raw'),
  ('Zarzamora', 'frutas', 'unico', 43, 1.4, 9.6, 0.5, 'cup', 144, 173946, 'Blackberries, raw'),
  ('Frambuesa', 'frutas', 'unico', 52, 1.2, 11.9, 0.7, 'cup', 123, 167755, 'Raspberries, raw'),
  ('Cereza', 'frutas', 'unico', 63, 1.1, 16, 0.2, 'cup, with pits, yields', 138, 171719, 'Cherries, sweet, raw'),
  ('Tuna', 'frutas', 'unico', 41, 0.7, 9.6, 0.5, 'cup', 149, 167750, 'Prickly pears, raw'),
  ('Ciruela pasa', 'frutas', 'unico', 240, 2.2, 63.9, 0.4, 'cup, pitted', 174, 168162, 'Plums, dried (prunes), uncooked'),
  ('Pasas', 'frutas', 'unico', 301, 3.3, 80, 0.2, 'cup, packed', 165, 168164, 'Raisins, golden, seedless'),
  ('Frijoles refritos', 'legumbres', 'unico', 90, 5, 13.6, 2, 'cup', 238, 172438, 'Refried beans, canned, traditional style'),
  ('Granola', 'cereales', 'unico', 489, 13.7, 53.9, 24.3, 'cup', 122, 171646, 'Cereals ready-to-eat, granola, homemade'),
  ('Totopos', 'cereales', 'unico', 472, 7.1, 67.8, 20.7, 'oz', 28, 167558, 'Snacks, tortilla chips, plain, white corn, salted'),
  ('Papa a la francesa', 'tuberculos', 'cocido', 168, 2.7, 28.7, 5.2, 'strip', 74, 170118, 'Potatoes, french fried, all types, salt not added in processing, frozen, oven-heated'),
  ('Coco', 'frutos_secos', 'unico', 354, 3.3, 15.2, 33.5, 'cup, shredded', 80, 170169, 'Nuts, coconut meat, raw'),
  ('Aceitunas', 'grasas', 'unico', 116, 0.8, 6, 10.9, 'tbsp', 8, 169094, 'Olives, ripe, canned (small-extra large)'),
  ('Hot cakes', 'panes', 'cocido', 227, 6.4, 28.3, 9.7, 'oz', 28, 175009, 'Pancakes, plain, prepared from recipe'),
  ('Galletas saladas', 'panes', 'unico', 418, 9.5, 74.1, 8.6, 'crackers', 15, 172746, 'Crackers, saltines (includes oyster, soda, soup)'),
  ('Helado de vainilla', 'azucares', 'unico', 207, 3.5, 23.6, 11, 'serving 1/2 cup', 66, 167575, 'Ice creams, vanilla'),
  ('Cajeta', 'azucares', 'unico', 315, 6.8, 55.4, 7.4, 'tbsp', 19, 173461, 'Dulce de Leche'),
  ('Mermelada', 'azucares', 'unico', 278, 0.4, 68.9, 0.1, 'tbsp', 20, 169641, 'Jams and preserves'),
  ('Chocolate con leche', 'azucares', 'unico', 535, 7.7, 59.4, 29.7, 'bar, miniature', 7, 167587, 'Candies, milk chocolate'),
  ('Crema de avellana', 'azucares', 'unico', 539, 5.4, 62.4, 29.7, 'serving 2 TBSP', 37, 168000, 'Chocolate-flavored hazelnut spread'),
  ('Salsa roja', 'condimentos', 'unico', 29, 1.5, 6.6, 0.2, 'tbsp', 36, 174524, 'Sauce, salsa, ready-to-serve'),
  ('Salsa verde', 'condimentos', 'unico', 38, 1.1, 6.4, 0.9, 'Tbsp', 30, 171824, 'Sauce, salsa, verde, ready-to-serve'),
  ('Leche de almendra', 'bebidas', 'unico', 15, 0.4, 1.3, 1, 'cup', 262, 174832, 'Beverages, almond milk, unsweetened, shelf stable'),
  ('Leche de soya', 'bebidas', 'unico', 33, 2.9, 1.7, 1.6, 'cup', 243, 175215, 'Soymilk (all flavors), unsweetened, with added calcium, vitamins A and D'),
  ('Jugo de manzana', 'bebidas', 'unico', 46, 0.1, 11.3, 0.1, 'cup', 248, 173933, 'Apple juice, canned or bottled, unsweetened, without added ascorbic acid'),
  ('Agua de coco', 'bebidas', 'unico', 18, 0.2, 4.2, 0, 'cup', 245, 174831, 'Beverages, Coconut water, ready-to-drink, unsweetened'),
  ('Caldo de pollo', 'otros', 'unico', 4, 0.3, 0.3, 0.2, 'cup 8 fl oz', 241, 172924, 'Soup, chicken broth or bouillon, dry, prepared with water')
on conflict (nombre, estado) do nothing;


-- Sinónimos. Se resuelven por nombre+estado para no depender de los id.
--
-- `do nothing` y no `do update`: si esto se corre dos veces no pasa nada,
-- y si alguien añadió un sinónimo suyo desde el panel, se queda.
insert into public.alimentos_sinonimos (alimento_id, termino)
select a.id, v.termino
  from (values
    ('Hígado de pollo', 'cocido', 'higado'),
    ('Hígado de pollo', 'cocido', 'pollo'),
    ('Chorizo', 'crudo', 'chorizo'),
    ('Chorizo', 'crudo', 'longaniza'),
    ('Salchicha', 'cocido', 'salchicha'),
    ('Salchicha', 'cocido', 'hot dog'),
    ('Salchicha', 'cocido', 'hotdog'),
    ('Jamón de pavo', 'unico', 'jamon'),
    ('Jamón de pavo', 'unico', 'pavo'),
    ('Maciza de cerdo', 'cocido', 'carnitas'),
    ('Maciza de cerdo', 'cocido', 'maciza'),
    ('Maciza de cerdo', 'cocido', 'cerdo'),
    ('Maciza de cerdo', 'cocido', 'puerco'),
    ('Hígado de res', 'cocido', 'higado'),
    ('Hígado de res', 'cocido', 'res'),
    ('Almeja', 'cocido', 'almeja'),
    ('Mejillón', 'cocido', 'mejillon'),
    ('Queso fresco', 'unico', 'queso'),
    ('Queso fresco', 'unico', 'fresco'),
    ('Queso fresco', 'unico', 'ranchero'),
    ('Queso añejo', 'unico', 'queso'),
    ('Queso añejo', 'unico', 'anejo'),
    ('Queso asadero', 'unico', 'queso'),
    ('Queso asadero', 'unico', 'asadero'),
    ('Queso blanco', 'unico', 'queso'),
    ('Queso blanco', 'unico', 'blanco'),
    ('Requesón', 'unico', 'requeson'),
    ('Requesón', 'unico', 'ricotta'),
    ('Queso amarillo', 'unico', 'queso'),
    ('Queso amarillo', 'unico', 'amarillo'),
    ('Queso amarillo', 'unico', 'americano'),
    ('Acelga', 'crudo', 'acelga'),
    ('Acelga', 'cocido', 'acelga'),
    ('Rábano', 'unico', 'rabano'),
    ('Cilantro', 'unico', 'cilantro'),
    ('Berenjena', 'crudo', 'berenjena'),
    ('Berenjena', 'cocido', 'berenjena'),
    ('Poro', 'crudo', 'poro'),
    ('Poro', 'crudo', 'puerro'),
    ('Chile serrano', 'unico', 'chile'),
    ('Chile serrano', 'unico', 'serrano'),
    ('Jícama', 'unico', 'jicama'),
    ('Espárrago', 'crudo', 'esparrago'),
    ('Espárrago', 'cocido', 'esparrago'),
    ('Calabaza de castilla', 'crudo', 'calabaza'),
    ('Calabaza de castilla', 'crudo', 'castilla'),
    ('Chícharo', 'crudo', 'chicharo'),
    ('Chícharo', 'crudo', 'guisante'),
    ('Chícharo', 'cocido', 'chicharo'),
    ('Chícharo', 'cocido', 'guisante'),
    ('Mamey', 'unico', 'mamey'),
    ('Mamey', 'unico', 'zapote'),
    ('Guanábana', 'unico', 'guanabana'),
    ('Granada', 'unico', 'granada'),
    ('Higo', 'unico', 'higo'),
    ('Zarzamora', 'unico', 'zarzamora'),
    ('Zarzamora', 'unico', 'mora'),
    ('Frambuesa', 'unico', 'frambuesa'),
    ('Cereza', 'unico', 'cereza'),
    ('Tuna', 'unico', 'tuna'),
    ('Tuna', 'unico', 'nopal'),
    ('Ciruela pasa', 'unico', 'ciruela'),
    ('Ciruela pasa', 'unico', 'pasa'),
    ('Pasas', 'unico', 'pasas'),
    ('Pasas', 'unico', 'uva pasa'),
    ('Frijoles refritos', 'unico', 'frijol'),
    ('Frijoles refritos', 'unico', 'frijoles'),
    ('Frijoles refritos', 'unico', 'refritos'),
    ('Granola', 'unico', 'granola'),
    ('Totopos', 'unico', 'totopos'),
    ('Totopos', 'unico', 'tostada'),
    ('Totopos', 'unico', 'nachos'),
    ('Papa a la francesa', 'cocido', 'papa'),
    ('Papa a la francesa', 'cocido', 'papas'),
    ('Papa a la francesa', 'cocido', 'frita'),
    ('Papa a la francesa', 'cocido', 'francesa'),
    ('Coco', 'unico', 'coco'),
    ('Aceitunas', 'unico', 'aceituna'),
    ('Aceitunas', 'unico', 'aceitunas'),
    ('Hot cakes', 'cocido', 'hot cakes'),
    ('Hot cakes', 'cocido', 'hotcakes'),
    ('Hot cakes', 'cocido', 'panqueque'),
    ('Galletas saladas', 'unico', 'galleta'),
    ('Galletas saladas', 'unico', 'galletas'),
    ('Galletas saladas', 'unico', 'saladas'),
    ('Helado de vainilla', 'unico', 'helado'),
    ('Helado de vainilla', 'unico', 'nieve'),
    ('Cajeta', 'unico', 'cajeta'),
    ('Cajeta', 'unico', 'dulce de leche'),
    ('Mermelada', 'unico', 'mermelada'),
    ('Chocolate con leche', 'unico', 'chocolate'),
    ('Crema de avellana', 'unico', 'avellana'),
    ('Crema de avellana', 'unico', 'nutella'),
    ('Crema de avellana', 'unico', 'untable'),
    ('Salsa roja', 'unico', 'salsa'),
    ('Salsa roja', 'unico', 'roja'),
    ('Salsa roja', 'unico', 'picante'),
    ('Salsa verde', 'unico', 'salsa'),
    ('Salsa verde', 'unico', 'verde'),
    ('Salsa verde', 'unico', 'picante'),
    ('Leche de almendra', 'unico', 'leche'),
    ('Leche de almendra', 'unico', 'almendra'),
    ('Leche de almendra', 'unico', 'vegetal'),
    ('Leche de soya', 'unico', 'leche'),
    ('Leche de soya', 'unico', 'soya'),
    ('Leche de soya', 'unico', 'vegetal'),
    ('Jugo de manzana', 'unico', 'jugo'),
    ('Jugo de manzana', 'unico', 'manzana'),
    ('Agua de coco', 'unico', 'agua'),
    ('Agua de coco', 'unico', 'coco'),
    ('Caldo de pollo', 'unico', 'caldo'),
    ('Caldo de pollo', 'unico', 'consome'),
    ('Caldo de pollo', 'unico', 'pollo')
  ) as v(nombre, estado, termino)
  join public.alimentos_catalogo a
    on a.nombre = v.nombre and a.estado::text = v.estado
on conflict (alimento_id, termino) do nothing;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Cuántos ingredientes hay ahora (debe dar 222):
--
--   Este número se calcula al generar, no se escribe a mano. Llegó a
--   decir 224 cuando eran 222, porque se quitaron dos alimentos de la
--   lista DESPUÉS de generar el comentario. Un número de comprobación
--   que no cuadra enseña a desconfiar de la comprobación.
--
--   Cuenta solo los ingredientes: los platillos de la 0069 suman aparte.
--   select count(*) from public.alimentos_catalogo;
--
-- Que ninguno tenga macros imposibles (debe dar 0 filas):
--   select nombre, kcal, proteina, carbos, grasas
--     from public.alimentos_catalogo
--    where kcal > 900 or proteina > 100 or carbos > 100 or grasas > 100;
--
-- Y que los nuevos se encuentren al buscar:
--   select * from public.buscar_catalogo('chorizo', 5);
--   select * from public.buscar_catalogo('refritos', 5);


-- ============================ 0068_platillos_hechos_de_ingredientes.sql ============================

-- =====================================================================
--  SITIO PARA LOS PLATILLOS
--
--  El catálogo tenía 222 alimentos y todos eran INGREDIENTES. Nadie
--  apunta «100 g de maíz nixtamalizado»: apunta unos chilaquiles, un
--  pozole, una torta. Para registrar la comida del domingo había que
--  desglosarla en seis ingredientes o escribirla a mano con macros a
--  ojo, que es justo donde entran los números inventados.
--
--  DE DÓNDE SALEN LAS MACROS DE UN PLATILLO
--
--  No de una tabla. USDA tiene «taco», «burrito» y «enchilada», pero en
--  su sección de comida rápida: son la versión americana y un taco de
--  ahí no es un taco de aquí. Copiar esas cifras habría sido poner un
--  número con pinta de auditado que no describe lo que nadie se comió.
--
--  Un platillo es UNA RECETA: qué ingredientes del catálogo y cuántos
--  gramos de cada uno. Las macros se suman de ahí, y cada ingrediente ya
--  trae su `fdc_id`. La cuenta se puede rehacer entera.
--
--  Esa receta es lo que guarda `composicion`. No es decoración: es lo
--  que hace que la fila sea auditable, igual que `fdc_id` lo hace en las
--  de USDA. Por eso el `check` de abajo exige una de las dos cosas.
--
--  Y se puede discutir: si en tu casa los chilaquiles llevan más queso,
--  se cambia el gramaje en `platillos.mjs` y se regenera. Discutir un
--  gramaje es una conversación; discutir un «273 kcal» sacado de una
--  tabla de otro país no lo es.
--
--  Depende de 0018.
-- =====================================================================

-- ---------------------------------------------------------------------
--  1. NO HAY CATEGORÍA NUEVA, Y NO POR PEREZA
--
--  Lo primero que se intentó fue `alter type categoria_alimento add
--  value 'platillos'`, que es lo que pide el cuerpo. No se puede:
--
--    ERROR: unsafe use of new value "platillos" of enum type
--
--  Postgres añade el valor, pero NO deja usarlo hasta que la transacción
--  que lo añadió haya terminado. Y aquí eso no es un detalle: el editor
--  SQL de Supabase envuelve el script que pegas en una transacción, y
--  `instalar.sql` —el fichero de instalación desde cero— concatena todas
--  las migraciones y las corre juntas. O sea que la categoría nueva y la
--  primera fila que la usara nunca pueden ir en el mismo viaje. Lo cazó
--  `generar`, que aplica el instalador entero.
--
--  Se podría partir en dos migraciones con un aviso de «esta córrela
--  sola». Un aviso que hay que recordar es un fallo esperando su turno.
--
--  Así que los platillos van en 'otros' y lo que los distingue es tener
--  `composicion`, que además es la verdad: un platillo ES una fila hecha
--  de otras filas. Para separarlos no hace falta una etiqueta nueva,
--  basta con mirar si tiene receta.
-- ---------------------------------------------------------------------


-- ---------------------------------------------------------------------
--  2. De qué está hecho
--
--  Forma:
--    { "porcion_g": 275,
--      "ingredientes": [ {"nombre":"Totopos","estado":"unico","gramos":60}, ... ] }
--
--  Null en todo lo que viene de USDA, que se audita por `fdc_id`.
-- ---------------------------------------------------------------------
alter table public.alimentos_catalogo
  add column if not exists composicion jsonb;

comment on column public.alimentos_catalogo.composicion is
  'Solo en los platillos: los ingredientes y gramos de los que salen sus '
  'macros. Lo que hace la fila auditable cuando no hay fdc_id.';


-- ---------------------------------------------------------------------
--  3. AQUÍ IBA UNA RESTRICCIÓN, Y HABRÍA ROTO EL PANEL
--
--  La idea era: toda fila del catálogo tiene que poder auditarse, o por
--  `fdc_id` o por su receta.
--
--    check (fdc_id is not null or composicion is not null)
--
--  Suena bien y en el repo pasaba: las 222 filas que generan curado.mjs
--  y platillos.mjs cumplen. En la base de verdad hay 321, y CIEN de
--  ellas no tienen `fdc_id` ni lo van a tener nunca: son alimentos
--  añadidos a mano desde el panel de admin, leyendo la etiqueta.
--  «Arroz con leche», «Atún Dolores», «crema alpura». Comida de verdad
--  que alguien se come.
--
--  Con el `check` puesto, esas cien no se borran —`not valid` no las
--  toca— pero NO SE PUEDE AÑADIR NI UNA MÁS: el panel guardaría y la
--  base diría que no. Se habría roto una función que se usa, para
--  defender una regla que yo me inventé mirando solo el repo.
--
--  La lección es la de siempre en este proyecto: lo que dice el
--  repositorio no es lo que hay en producción. Y la provenencia de un
--  alimento tecleado de una etiqueta es «lo leí en el paquete», que es
--  perfectamente válida y no cabe en ninguna columna.
--
--  Lo que sí se vigila, y en su sitio: que los PLATILLOS tengan receta.
--  Eso lo comprueba `el-catalogo-crecio` contra el esquema, sin
--  impedirle nada a nadie.
-- ---------------------------------------------------------------------


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Cuántos alimentos hay y de qué procedencia:
--   select case when composicion is not null then 'platillo'
--               when fdc_id is not null      then 'usda'
--               else 'a mano' end as de_donde,
--          count(*)
--     from public.alimentos_catalogo group by 1 order by 2 desc;


-- ============================ 0069_platillos.sql ============================

-- =====================================================================
--  PLATILLOS
--
--  18 platos mexicanos de diario. Generado por
--  supabase/alimentos/platillos.mjs el 2026-11-12. NO editar a mano.
--
--  NO LLEVAN MACROS COPIADAS DE NINGUNA TABLA. Cada uno es una receta
--  —qué ingredientes del catálogo y cuántos gramos— y sus macros se
--  suman de ahí. La receta va en `composicion`, así que la cuenta se
--  puede rehacer entera, y cada ingrediente trae su propio fdc_id.
--
--  USDA tiene «taco» y «enchilada», pero en su sección de comida rápida:
--  son la versión americana. Copiar esas cifras habría sido poner un
--  número con pinta de auditado que no describe lo que nadie se comió.
--
--  Van en la categoría 'otros': lo que los distingue es tener
--  `composicion`, no una etiqueta. El porqué está en la 0068.
--
--  Depende de 0019 (los ingredientes) y de 0068 (la columna).
-- =====================================================================

insert into public.alimentos_catalogo
  (nombre, categoria, estado, kcal, proteina, carbos, grasas,
   porcion, porcion_g, unidad, pieza_g, composicion)
values
  ('Chilaquiles verdes con pollo', 'otros', 'unico', 207.3, 11.6, 17.7, 10.1, '1 plato', 275, 'Servicio', 275, '{"porcion_g":275,"ingredientes":[{"nombre":"Totopos","estado":"unico","gramos":60},{"nombre":"Salsa verde","estado":"unico","gramos":90},{"nombre":"Pechuga de pollo","estado":"cocido","gramos":70},{"nombre":"Crema","estado":"unico","gramos":20},{"nombre":"Queso fresco","estado":"unico","gramos":25},{"nombre":"Cebolla","estado":"crudo","gramos":10}]}'::jsonb),
  ('Huevos con chorizo', 'otros', 'unico', 201.3, 12.6, 1.6, 15.8, '1 plato', 143, 'Servicio', 143, '{"porcion_g":143,"ingredientes":[{"nombre":"Huevo entero","estado":"crudo","gramos":100},{"nombre":"Chorizo","estado":"crudo","gramos":40},{"nombre":"Aceite vegetal","estado":"unico","gramos":3}]}'::jsonb),
  ('Huevos a la mexicana', 'otros', 'unico', 113, 7.3, 2.8, 8, '1 plato', 183, 'Servicio', 183, '{"porcion_g":183,"ingredientes":[{"nombre":"Huevo entero","estado":"crudo","gramos":100},{"nombre":"Jitomate","estado":"crudo","gramos":50},{"nombre":"Cebolla","estado":"crudo","gramos":20},{"nombre":"Chile serrano","estado":"unico","gramos":8},{"nombre":"Aceite vegetal","estado":"unico","gramos":5}]}'::jsonb),
  ('Taco de pollo', 'otros', 'unico', 151.5, 15.8, 16.2, 2.5, '1 taco', 90, 'Servicio', 90, '{"porcion_g":90,"ingredientes":[{"nombre":"Tortilla de maíz","estado":"unico","gramos":28},{"nombre":"Pechuga de pollo","estado":"cocido","gramos":40},{"nombre":"Salsa verde","estado":"unico","gramos":15},{"nombre":"Cebolla","estado":"crudo","gramos":5},{"nombre":"Cilantro","estado":"unico","gramos":2}]}'::jsonb),
  ('Taco de carne asada', 'otros', 'unico', 164.5, 15.2, 15.3, 4.7, '1 taco', 95, 'Servicio', 95, '{"porcion_g":95,"ingredientes":[{"nombre":"Tortilla de maíz","estado":"unico","gramos":28},{"nombre":"Arrachera","estado":"cocido","gramos":45},{"nombre":"Salsa roja","estado":"unico","gramos":15},{"nombre":"Cebolla","estado":"crudo","gramos":5},{"nombre":"Cilantro","estado":"unico","gramos":2}]}'::jsonb),
  ('Quesadilla de queso', 'otros', 'unico', 240.8, 16.6, 20.8, 10.4, '1 quesadilla', 68, 'Servicio', 68, '{"porcion_g":68,"ingredientes":[{"nombre":"Tortilla de maíz","estado":"unico","gramos":28},{"nombre":"Queso Oaxaca","estado":"unico","gramos":40}]}'::jsonb),
  ('Sincronizada', 'otros', 'unico', 248.5, 14.7, 25.6, 9.4, '1 pieza', 140, 'Servicio', 140, '{"porcion_g":140,"ingredientes":[{"nombre":"Tortilla de harina","estado":"unico","gramos":70},{"nombre":"Queso Oaxaca","estado":"unico","gramos":40},{"nombre":"Jamón de pierna","estado":"unico","gramos":30}]}'::jsonb),
  ('Torta de jamón', 'otros', 'unico', 223.8, 10.6, 21.7, 10.6, '1 torta', 240, 'Servicio', 240, '{"porcion_g":240,"ingredientes":[{"nombre":"Bolillo","estado":"unico","gramos":90},{"nombre":"Jamón de pierna","estado":"unico","gramos":60},{"nombre":"Queso panela","estado":"unico","gramos":30},{"nombre":"Aguacate","estado":"unico","gramos":30},{"nombre":"Jitomate","estado":"crudo","gramos":20},{"nombre":"Mayonesa","estado":"unico","gramos":10}]}'::jsonb),
  ('Molletes', 'otros', 'unico', 208.2, 10.8, 28.3, 5.6, '2 mitades', 210, 'Servicio', 210, '{"porcion_g":210,"ingredientes":[{"nombre":"Bolillo","estado":"unico","gramos":90},{"nombre":"Frijoles refritos","estado":"unico","gramos":80},{"nombre":"Queso Oaxaca","estado":"unico","gramos":40}]}'::jsonb),
  ('Pozole de pollo', 'otros', 'unico', 55.7, 6.2, 6, 1.1, '1 plato hondo', 485, 'Servicio', 485, '{"porcion_g":485,"ingredientes":[{"nombre":"Elote","estado":"cocido","gramos":120},{"nombre":"Pechuga de pollo","estado":"cocido","gramos":80},{"nombre":"Caldo de pollo","estado":"unico","gramos":220},{"nombre":"Lechuga romana","estado":"crudo","gramos":30},{"nombre":"Rábano","estado":"unico","gramos":20},{"nombre":"Cebolla","estado":"crudo","gramos":15}]}'::jsonb),
  ('Enchiladas verdes', 'otros', 'unico', 162.8, 11.5, 14.8, 6.5, '3 piezas', 319, 'Servicio', 319, '{"porcion_g":319,"ingredientes":[{"nombre":"Tortilla de maíz","estado":"unico","gramos":84},{"nombre":"Pechuga de pollo","estado":"cocido","gramos":80},{"nombre":"Salsa verde","estado":"unico","gramos":100},{"nombre":"Crema","estado":"unico","gramos":25},{"nombre":"Queso fresco","estado":"unico","gramos":30}]}'::jsonb),
  ('Arroz a la mexicana', 'otros', 'unico', 125, 2.5, 21.7, 3, '1 taza', 221, 'Servicio', 221, '{"porcion_g":221,"ingredientes":[{"nombre":"Arroz blanco","estado":"cocido","gramos":150},{"nombre":"Jitomate","estado":"crudo","gramos":25},{"nombre":"Chícharo","estado":"cocido","gramos":20},{"nombre":"Zanahoria","estado":"crudo","gramos":20},{"nombre":"Aceite vegetal","estado":"unico","gramos":6}]}'::jsonb),
  ('Sopa de fideo', 'otros', 'unico', 76.6, 2.4, 12.1, 2, '1 plato', 325, 'Servicio', 325, '{"porcion_g":325,"ingredientes":[{"nombre":"Pasta","estado":"cocido","gramos":120},{"nombre":"Jitomate","estado":"crudo","gramos":50},{"nombre":"Caldo de pollo","estado":"unico","gramos":150},{"nombre":"Aceite vegetal","estado":"unico","gramos":5}]}'::jsonb),
  ('Frijoles charros', 'otros', 'unico', 162.8, 9.8, 19, 5.6, '1 taza', 225, 'Servicio', 225, '{"porcion_g":225,"ingredientes":[{"nombre":"Frijol pinto","estado":"cocido","gramos":150},{"nombre":"Tocino","estado":"cocido","gramos":15},{"nombre":"Chorizo","estado":"crudo","gramos":20},{"nombre":"Jitomate","estado":"crudo","gramos":25},{"nombre":"Cebolla","estado":"crudo","gramos":15}]}'::jsonb),
  ('Guacamole', 'otros', 'unico', 115.4, 1.7, 7.7, 9.9, '1/2 taza', 150, 'Servicio', 150, '{"porcion_g":150,"ingredientes":[{"nombre":"Aguacate","estado":"unico","gramos":100},{"nombre":"Jitomate","estado":"crudo","gramos":25},{"nombre":"Cebolla","estado":"crudo","gramos":15},{"nombre":"Cilantro","estado":"unico","gramos":5},{"nombre":"Limón","estado":"unico","gramos":5}]}'::jsonb),
  ('Pico de gallo', 'otros', 'unico', 25.2, 1.1, 5.7, 0.2, '1/2 taza', 103, 'Servicio', 103, '{"porcion_g":103,"ingredientes":[{"nombre":"Jitomate","estado":"crudo","gramos":60},{"nombre":"Cebolla","estado":"crudo","gramos":25},{"nombre":"Chile serrano","estado":"unico","gramos":8},{"nombre":"Cilantro","estado":"unico","gramos":5},{"nombre":"Limón","estado":"unico","gramos":5}]}'::jsonb),
  ('Licuado de plátano', 'otros', 'unico', 85.9, 3.1, 13.6, 2.5, '1 vaso', 390, 'Servicio', 390, '{"porcion_g":390,"ingredientes":[{"nombre":"Leche entera","estado":"unico","gramos":250},{"nombre":"Plátano","estado":"unico","gramos":120},{"nombre":"Avena","estado":"crudo","gramos":20}]}'::jsonb),
  ('Ensalada de nopales', 'otros', 'unico', 52, 3.3, 4, 3, '1 taza', 210, 'Servicio', 210, '{"porcion_g":210,"ingredientes":[{"nombre":"Nopal","estado":"cocido","gramos":120},{"nombre":"Jitomate","estado":"crudo","gramos":40},{"nombre":"Cebolla","estado":"crudo","gramos":20},{"nombre":"Queso fresco","estado":"unico","gramos":25},{"nombre":"Cilantro","estado":"unico","gramos":5}]}'::jsonb)
on conflict (nombre, estado) do update set
  kcal = excluded.kcal, proteina = excluded.proteina,
  carbos = excluded.carbos, grasas = excluded.grasas,
  porcion = excluded.porcion, porcion_g = excluded.porcion_g,
  unidad = excluded.unidad, pieza_g = excluded.pieza_g,
  composicion = excluded.composicion;


-- Sinónimos: «chilaquil», «taco», «licuado».
insert into public.alimentos_sinonimos (alimento_id, termino)
select a.id, v.termino
  from (values
    ('Chilaquiles verdes con pollo', 'chilaquiles'),
    ('Chilaquiles verdes con pollo', 'chilaquil'),
    ('Huevos con chorizo', 'huevo'),
    ('Huevos con chorizo', 'chorizo'),
    ('Huevos con chorizo', 'huevos'),
    ('Huevos a la mexicana', 'huevo'),
    ('Huevos a la mexicana', 'huevos'),
    ('Huevos a la mexicana', 'mexicana'),
    ('Taco de pollo', 'taco'),
    ('Taco de pollo', 'tacos'),
    ('Taco de pollo', 'pollo'),
    ('Taco de carne asada', 'taco'),
    ('Taco de carne asada', 'tacos'),
    ('Taco de carne asada', 'asada'),
    ('Taco de carne asada', 'carne'),
    ('Quesadilla de queso', 'quesadilla'),
    ('Quesadilla de queso', 'queso'),
    ('Sincronizada', 'sincronizada'),
    ('Sincronizada', 'jamon'),
    ('Sincronizada', 'queso'),
    ('Torta de jamón', 'torta'),
    ('Torta de jamón', 'jamon'),
    ('Molletes', 'molletes'),
    ('Molletes', 'mollete'),
    ('Pozole de pollo', 'pozole'),
    ('Enchiladas verdes', 'enchilada'),
    ('Enchiladas verdes', 'enchiladas'),
    ('Arroz a la mexicana', 'arroz'),
    ('Arroz a la mexicana', 'mexicana'),
    ('Sopa de fideo', 'sopa'),
    ('Sopa de fideo', 'fideo'),
    ('Frijoles charros', 'frijol'),
    ('Frijoles charros', 'frijoles'),
    ('Frijoles charros', 'charros'),
    ('Guacamole', 'guacamole'),
    ('Guacamole', 'aguacate'),
    ('Pico de gallo', 'pico de gallo'),
    ('Pico de gallo', 'salsa'),
    ('Licuado de plátano', 'licuado'),
    ('Licuado de plátano', 'platano'),
    ('Licuado de plátano', 'malteada'),
    ('Ensalada de nopales', 'nopal'),
    ('Ensalada de nopales', 'nopales'),
    ('Ensalada de nopales', 'ensalada')
  ) as v(nombre, termino)
  join public.alimentos_catalogo a
    on a.nombre = v.nombre and a.composicion is not null
on conflict (alimento_id, termino) do nothing;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Los platillos y de qué están hechos:
--   select nombre, porcion, porcion_g, kcal,
--          jsonb_array_length(composicion->'ingredientes') as ingredientes
--     from public.alimentos_catalogo where composicion is not null
--    order by nombre;
--
-- Y que se encuentren:
--   select * from public.buscar_catalogo('chilaquiles', 5);
--   select * from public.buscar_catalogo('pozole', 5);


-- ============================ 0070_de_quien_es_cada_alimento.sql ============================

-- =====================================================================
--  DE QUIÉN ES CADA ALIMENTO DEL CATÁLOGO
--
--  El catálogo tiene dos clases de alimento mezcladas y la app las
--  enseñaba juntas, bajo un solo rótulo que decía «Base de datos»:
--
--    · Los de la app: 222 de USDA, medidos, con su fdc_id, más 18
--      platillos con su receta.
--    · Los que dio de alta una persona desde el panel, leyendo la
--      etiqueta: hoy 100. «Arroz con leche», «Atún Dolores», «crema
--      alpura». Comida de verdad, con marca y todo.
--
--  No son lo mismo y conviene saber cuál estás eligiendo. Los primeros
--  son un dato medido en laboratorio; los segundos, lo que decía un
--  paquete. Los dos sirven —el de la marca a veces sirve más— pero
--  mezclados no se puede distinguir, y él lo pidió con estas palabras:
--  «que se separara un poquito más y apareciera como otra cosa».
--
--  No hace falta columna nueva: la diferencia YA está en los datos.
--  Tiene `fdc_id` quien vino de USDA y `composicion` quien es un
--  platillo. Quien no tiene ninguna de las dos lo escribió alguien.
--  Añadir una bandera aparte sería un tercer sitio donde guardar lo
--  mismo, y el tercero siempre acaba diciendo otra cosa.
--
--  Lo único que faltaba era que `buscar_catalogo` lo dijera.
--
--  Depende de 0052 (la versión anterior de la función) y de 0068 (la
--  columna `composicion`).
-- =====================================================================

-- `drop` y no `create or replace`: cambia la lista de columnas que
-- devuelve, y eso Postgres no lo deja reemplazar en caliente. Se vuelve
-- a crear aquí mismo, en la misma migración.
drop function if exists public.buscar_catalogo(text, integer);

create or replace function public.buscar_catalogo(
  p_texto  text,
  p_limite integer default 25
)
returns table (
  id bigint, nombre text, categoria public.categoria_alimento,
  estado public.estado_alimento, kcal numeric, proteina numeric,
  carbos numeric, grasas numeric, porcion text, porcion_g integer,
  pieza_g integer, unidad text, macros_por text,
  -- true  = lo trae la app (USDA o platillo)
  -- false = lo dio de alta una persona
  de_la_app boolean
)
language sql stable security definer set search_path = public, pg_temp
as $$
  with q as (select public.normalizar_texto(coalesce(p_texto, '')) t)
  select distinct on (a.id)
         a.id, a.nombre, a.categoria, a.estado,
         a.kcal, a.proteina, a.carbos, a.grasas, a.porcion, a.porcion_g,
         a.pieza_g, a.unidad, a.macros_por,
         (a.fdc_id is not null or a.composicion is not null) as de_la_app
    from public.alimentos_catalogo a
    left join public.alimentos_sinonimos s on s.alimento_id = a.id
   cross join q
   where a.activo
     and length(q.t) >= 2
     and (a.nombre_norm like '%' || q.t || '%' or s.termino_norm like '%' || q.t || '%')
   order by a.id,
            (a.nombre_norm = q.t) desc,
            (a.nombre_norm like q.t || '%') desc,
            length(a.nombre)
   limit least(greatest(p_limite, 1), 50);
$$;

revoke execute on function public.buscar_catalogo(text, integer) from public, anon;
grant  execute on function public.buscar_catalogo(text, integer) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Que la bandera salga y separe bien:
--   select de_la_app, count(*) from public.buscar_catalogo('a', 50)
--    group by 1;
--
-- Y de dónde viene cada alimento del catálogo entero:
--   select case when composicion is not null then 'platillo de la app'
--               when fdc_id is not null      then 'USDA'
--               else 'dado de alta a mano' end as de_donde,
--          count(*)
--     from public.alimentos_catalogo group by 1 order by 2 desc;


-- ============================ 0071_el_bolillo_por_piezas.sql ============================

-- =====================================================================
--  MÁS ALIMENTOS EN EL CATÁLOGO
--
--  1 alimentos nuevos y 4 sinónimos. Mismo origen que los 164
--  de la 0019: USDA SR Legacy, por 100 g, sin tocar, cada uno con su
--  fdc_id y la descripción original para poder auditarlo.
--
--  POR QUÉ ESTA MIGRACIÓN Y NO REGENERAR LA 0019
--
--  La 0019 es el fichero generado y ya tiene estos dentro: se regeneró
--  entera desde curado.mjs el 2026-11-13. Pero en producción ya corrió, y
--  volver a pegarla haría un `on conflict do update` sobre los 164 que
--  ya estaban. Eso normalmente no cambia nada —los números de USDA son
--  los mismos— salvo en un caso: un alimento que alguien haya corregido
--  a mano desde el panel de admin. Ese se perdería, y en silencio.
--
--  Así que aquí van SOLO los nuevos. El delta se sacó comparando la 0019
--  regenerada contra la que estaba en el repo, no a mano.
--
--  Generado por supabase/alimentos/delta (ver el commit) el 2026-11-13.
--  Depende de 0018 y 0019.
-- =====================================================================

insert into public.alimentos_catalogo
(nombre, categoria, estado, kcal, proteina, carbos, grasas,
   porcion, porcion_g, fdc_id, nombre_usda)
values
  ('Bolillo (pieza)', 'panes', 'unico', 293, 9.9, 52.7, 4.3, 'oz', 28, 175031, 'Rolls, hard (includes kaiser)')
on conflict (nombre, estado) do nothing;


-- Sinónimos. Se resuelven por nombre+estado para no depender de los id.
--
-- `do nothing` y no `do update`: si esto se corre dos veces no pasa nada,
-- y si alguien añadió un sinónimo suyo desde el panel, se queda.
insert into public.alimentos_sinonimos (alimento_id, termino)
select a.id, v.termino
  from (values
    ('Bolillo (pieza)', 'unico', 'bolillo'),
    ('Bolillo (pieza)', 'unico', 'telera'),
    ('Bolillo (pieza)', 'unico', 'pan'),
    ('Bolillo (pieza)', 'unico', 'pieza')
  ) as v(nombre, estado, termino)
  join public.alimentos_catalogo a
    on a.nombre = v.nombre and a.estado::text = v.estado
on conflict (alimento_id, termino) do nothing;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Cuántos ingredientes hay ahora (debe dar 223):
--
--   Este número se calcula al generar, no se escribe a mano. Llegó a
--   decir 224 cuando eran 222, porque se quitaron dos alimentos de la
--   lista DESPUÉS de generar el comentario. Un número de comprobación
--   que no cuadra enseña a desconfiar de la comprobación.
--
--   Cuenta solo los ingredientes: los platillos de la 0069 suman aparte.
--   select count(*) from public.alimentos_catalogo;
--
-- Que ninguno tenga macros imposibles (debe dar 0 filas):
--   select nombre, kcal, proteina, carbos, grasas
--     from public.alimentos_catalogo
--    where kcal > 900 or proteina > 100 or carbos > 100 or grasas > 100;
--
-- Y que los nuevos se encuentren al buscar:
--   select * from public.buscar_catalogo('chorizo', 5);
--   select * from public.buscar_catalogo('refritos', 5);


-- ============================ 0072_el_bolillo_pesa_57.sql ============================

-- =====================================================================
--  EL BOLILLO, POR PIEZAS
--
--  El mismo pan, pedido de dos formas:
--
--    · «Bolillo»          → en gramos, para quien lo pesa
--    · «Bolillo (pieza)»  → de uno en uno, para quien se come un bolillo
--
--  Dos filas y no una porque la base tiene `unique (nombre, estado)` y
--  porque una fila solo puede pedirse de una forma. Que el nombre diga
--  cuál es cada una es lo que permite distinguirlas al buscar; las dos
--  salen con «bolillo», «telera» y «pan».
--
--  LOS 57 g NO ME LOS INVENTÉ. Salen del mismo registro de USDA que ya
--  da los macros —«Rolls, hard (includes kaiser)», fdc 175031—, de su
--  tabla de porciones. Ese registro trae dos:
--
--      seq 1   oz                     28.35 g
--      seq 2   roll (3-1/2" dia)      57 g
--
--  La tubería se queda siempre con la de menor `seq_num`, que aquí es
--  la onza; por eso la fila de arriba tiene `porcion = 'oz'` y por eso
--  no servía de nada: nadie se come una onza de pan.
--
--  OJO CON LO QUE ES: 57 g es el panecillo duro de USDA, no el bolillo
--  de tu panadería, que suele andar entre 60 y 80. Para quien pesa el
--  suyo está la fila en gramos, que es la buena.
--
--  POR QUÉ ESTA MIGRACIÓN APARTE Y NO EN LA 0019
--
--  Se intentó meter `unidad` y `pieza_g` en lo que genera la tubería.
--  No se puede: la 0019 corre antes que la 0023 y la 0033, que son las
--  que crean esas dos columnas. Al regenerar, el esquema reventaba con
--  «column "unidad" does not exist».
--
--  Así que la fila nace en gramos en la 0071 y aquí se le pone el peso,
--  que es exactamente lo que hacen la 0023 con el huevo y la 0028 con
--  la tortilla. El patrón ya estaba; solo había que verlo.
--
--  Depende de 0071 (la fila), 0023 (`pieza_g`) y 0033 (`unidad`).
-- =====================================================================

update public.alimentos_catalogo
   set pieza_g = 57,
       unidad  = 'Pieza'
 where nombre = 'Bolillo (pieza)';


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Los dos bolillos, uno en gramos y otro por piezas:
--   select nombre, unidad, pieza_g, kcal,
--          round(kcal * coalesce(pieza_g, 100) / 100) as kcal_de_una
--     from public.alimentos_catalogo
--    where nombre like 'Bolillo%' order by nombre;
--
--   Debe dar:  Bolillo         Gramos  null  293  ->  293 por 100 g
--              Bolillo (pieza) Pieza     57  293  ->  167 por pieza


-- ============================ 0073_el_alcohol_tambien_cuenta.sql ============================

-- =====================================================================
--  EL ALCOHOL TAMBIÉN SON CALORÍAS
--
--  Una cerveza son 43 kcal por 100 g y el anillo contaba 16. Un tarro de
--  355 ml son unas 153 reales y se apuntaban 58.
--
--  No era un error de los datos: el catálogo siempre dijo 43. Era que la
--  app no sabe contar lo que no es proteína, carbohidrato o grasa, y las
--  calorías del diario son una columna GENERADA con esas tres:
--
--      calories = protein_g*4 + carbs_g*4 + fat_g*9
--
--  El alcohol tiene 7 kcal por gramo y no es ninguna de las tres. Para
--  la base, una cerveza es agua con 3,6 g de carbohidrato.
--
--  LO QUE ESTO ROMPÍA, QUE NO ERA SOLO EL NÚMERO EN PANTALLA
--
--  `gastoMedido()` saca su gasto real cruzando lo que come con cómo se
--  mueve su peso. Si comió más de lo que quedó apuntado, la medición le
--  atribuye el cambio de peso a una ingesta menor y le calcula un gasto
--  MÁS BAJO del que tiene. Y de ese gasto salen las calorías que le pone
--  el cierre de los lunes. O sea que la cerveza no contada le apretaba
--  la dieta, en silencio, semana a semana.
--
--  POR QUÉ UNA COLUMNA Y NO UN APAÑO
--
--  Se pensó en meter las calorías del alcohol en el carbohidrato: la
--  cuenta de calorías saldría bien y no habría que tocar nada. Pero
--  entonces el número de carbohidratos sería falso, y sus metas son POR
--  MACRO: el cierre de los lunes lee los carbos. Se cambiaría una
--  mentira sobre las calorías por otra sobre los carbos.
--
--  El alcohol es un macronutriente más, con sus 7 kcal por gramo. Lo
--  honesto es que la base lo sepa.
--
--  LO VIEJO NO SE MUEVE. La columna entra con `default 0`, así que todo
--  lo apuntado hasta hoy cuenta exactamente lo mismo que contaba ayer.
--  No se va a reescribir el historial para que cuadre con una regla
--  nueva: lo que esa persona vio en su día es lo que vio.
--
--  Depende de 0001.
-- =====================================================================

-- ---------------------------------------------------------------------
--  1. La columna, en las tres tablas que llevan macros
-- ---------------------------------------------------------------------
alter table public.diary_entries
  add column if not exists alcohol_g numeric(8,2) not null default 0
  check (alcohol_g >= 0);

alter table public.saved_foods
  add column if not exists alcohol_g numeric(8,2) not null default 0
  check (alcohol_g >= 0);

alter table public.recipes
  add column if not exists alcohol_g numeric(8,2) not null default 0
  check (alcohol_g >= 0);

comment on column public.diary_entries.alcohol_g is
  'Gramos de alcohol. 7 kcal cada uno, y no es ninguno de los otros tres '
  'macros. Casi siempre 0.';


-- ---------------------------------------------------------------------
--  2. Y las calorías vuelven a contarse con él dentro
--
--  Una columna generada no se puede modificar: hay que soltarla y
--  volver a crearla. Se puede hacer sin miedo porque NADIE LA GUARDA
--  APARTE: no hay vista ni índice encima, y las funciones que la usan
--  —`metricas_cliente`, `admin_estadisticas` y las del coach— la leen
--  por su nombre cuando corren, así que siguen funcionando.
--
--  Y no se pierde nada al soltarla: es generada, o sea que su valor
--  siempre se puede volver a calcular de las otras columnas. Eso es
--  justo lo que la hace segura de rehacer.
-- ---------------------------------------------------------------------
alter table public.diary_entries drop column if exists calories;
alter table public.diary_entries
  add column calories numeric(9,2)
  generated always as (protein_g*4 + carbs_g*4 + fat_g*9 + alcohol_g*7) stored;

alter table public.saved_foods drop column if exists calories;
alter table public.saved_foods
  add column calories numeric(9,2)
  generated always as (protein_g*4 + carbs_g*4 + fat_g*9 + alcohol_g*7) stored;

alter table public.recipes drop column if exists calories;
alter table public.recipes
  add column calories numeric(9,2)
  generated always as (protein_g*4 + carbs_g*4 + fat_g*9 + alcohol_g*7) stored;


-- ---------------------------------------------------------------------
--  3. Y el catálogo puede decir cuánto alcohol lleva cada cosa
-- ---------------------------------------------------------------------
alter table public.alimentos_catalogo
  add column if not exists alcohol numeric(5,1) not null default 0
  check (alcohol >= 0);

comment on column public.alimentos_catalogo.alcohol is
  'Gramos de alcohol por 100 g. De USDA, nutriente 1018 («Alcohol, ethyl»).';


-- ---------------------------------------------------------------------
--  4. La cerveza, que es la única que hay hoy
--
--  3,9 g por 100 g, del mismo registro de USDA que ya da sus macros
--  —«Alcoholic beverage, beer, regular, all», fdc 168746—, nutriente
--  1018. La cuenta cierra sola:
--
--      3,9 × 7  =  27,3   del alcohol
--      0,5 × 4  =   2,0   de proteína
--      3,6 × 4  =  14,4   de carbohidrato
--                  -----
--                  43,7   y USDA dice 43
--
--  No hay vino ni destilados en el catálogo, y es a propósito: entraban
--  en la tanda de los 58 y se quitaron al ver esto, porque habrían
--  contado 11 y 0 calorías. Ahora ya podrían entrar; se decidirá
--  aparte, que es una conversación distinta.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set alcohol = 3.9
 where nombre = 'Cerveza' and fdc_id = 168746;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Que la cerveza cuadre (debe dar 43,7 y ~43):
--   select nombre, kcal as dice_usda,
--          proteina*4 + carbos*4 + grasas*9            as solo_macros,
--          proteina*4 + carbos*4 + grasas*9 + alcohol*7 as con_alcohol
--     from public.alimentos_catalogo where nombre = 'Cerveza';
--
-- Que lo de antes no se movió (debe dar 0 filas):
--   select count(*) from public.diary_entries where alcohol_g <> 0;
--
-- Y que la columna generada ya lo suma:
--   select (100*4 + 0*4 + 0*9 + 10*7) = 1070;  -- 100 g prote + 10 g alcohol


-- ============================ 0074_la_busqueda_devuelve_el_alcohol.sql ============================

-- =====================================================================
--  LA BÚSQUEDA TAMBIÉN TIENE QUE DEVOLVER EL ALCOHOL
--
--  La 0073 puso el alcohol en la tabla y la app lo lee (`x.alcohol`),
--  pero entre las dos va `buscar_catalogo()`, que devuelve una lista
--  FIJA de columnas. El alcohol no estaba en esa lista, así que a la
--  app le llegaba `undefined`, su `|| 0` lo convertía en cero y la
--  cerveza seguía saliendo en 16 kcal con todo lo demás ya arreglado.
--
--  Se vio en la app de verdad, buscando «cerveza» en producción con la
--  0073 ya aplicada. Las pruebas no lo habían cazado porque
--  comprobaban los dos extremos —que la tabla tenga el dato y que el
--  diario lo sume— y no la tubería que los une. Una función con lista
--  de columnas fija es justo donde se pierden las cosas en silencio:
--  no da error, da `undefined`.
--
--  `create or replace` no vale para esto: cambiar lo que devuelve una
--  función pide soltarla antes («cannot change return type of existing
--  function»). Es lo mismo que hizo la 0070 al añadir `de_la_app`.
--
--  Y HAY QUE VOLVER A DAR EL PERMISO. Al soltar la función se va con
--  ella su `grant`, así que sin las dos últimas líneas la búsqueda
--  dejaría de funcionar para todo el mundo.
--
--  Depende de 0070 y de 0073.
-- =====================================================================

drop function if exists public.buscar_catalogo(text, integer);

create or replace function public.buscar_catalogo(
  p_texto  text,
  p_limite integer default 25
)
returns table (
  id bigint, nombre text, categoria public.categoria_alimento,
  estado public.estado_alimento, kcal numeric, proteina numeric,
  carbos numeric, grasas numeric, porcion text, porcion_g integer,
  pieza_g integer, unidad text, macros_por text,
  -- true  = lo trae la app (USDA o platillo)
  -- false = lo dio de alta una persona
  de_la_app boolean,
  -- Gramos de alcohol por 100 g. Casi siempre 0; hoy solo la cerveza.
  alcohol numeric
)
language sql stable security definer set search_path = public, pg_temp
as $$
  with q as (select public.normalizar_texto(coalesce(p_texto, '')) t)
  select distinct on (a.id)
         a.id, a.nombre, a.categoria, a.estado,
         a.kcal, a.proteina, a.carbos, a.grasas, a.porcion, a.porcion_g,
         a.pieza_g, a.unidad, a.macros_por,
         (a.fdc_id is not null or a.composicion is not null) as de_la_app,
         a.alcohol
    from public.alimentos_catalogo a
    left join public.alimentos_sinonimos s on s.alimento_id = a.id
   cross join q
   where a.activo
     and length(q.t) >= 2
     and (a.nombre_norm like '%' || q.t || '%' or s.termino_norm like '%' || q.t || '%')
   order by a.id,
            (a.nombre_norm = q.t) desc,
            (a.nombre_norm like q.t || '%') desc,
            length(a.nombre)
   limit least(greatest(p_limite, 1), 50);
$$;

revoke execute on function public.buscar_catalogo(text, integer) from public, anon;
grant  execute on function public.buscar_catalogo(text, integer) to authenticated;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Que la cerveza salga con su alcohol (debe dar 3.9 y 43.7):
--   select nombre, alcohol,
--          proteina*4 + carbos*4 + grasas*9 + alcohol*7 as calorias
--     from public.buscar_catalogo('cerveza', 5);
--
-- Y que el permiso siguió ahí (debe dar una fila, 'authenticated'):
--   select grantee from information_schema.role_routine_grants
--    where routine_name = 'buscar_catalogo';


-- ============================ 0075_vino_y_destilados.sql ============================

-- =====================================================================
--  MÁS ALIMENTOS EN EL CATÁLOGO
--
--  9 alimentos nuevos y 14 sinónimos. Mismo origen que los 164
--  de la 0019: USDA SR Legacy, por 100 g, sin tocar, cada uno con su
--  fdc_id y la descripción original para poder auditarlo.
--
--  POR QUÉ ESTA MIGRACIÓN Y NO REGENERAR LA 0019
--
--  La 0019 es el fichero generado y ya tiene estos dentro: se regeneró
--  entera desde curado.mjs el 2026-11-15. Pero en producción ya corrió, y
--  volver a pegarla haría un `on conflict do update` sobre los 164 que
--  ya estaban. Eso normalmente no cambia nada —los números de USDA son
--  los mismos— salvo en un caso: un alimento que alguien haya corregido
--  a mano desde el panel de admin. Ese se perdería, y en silencio.
--
--  Así que aquí van SOLO los nuevos. El delta se sacó comparando la 0019
--  regenerada contra la que estaba en el repo, no a mano.
--
--  Generado por supabase/alimentos/delta (ver el commit) el 2026-11-15.
--  Depende de 0018 y 0019, y de 0073 por la columna `alcohol`.
-- =====================================================================

insert into public.alimentos_catalogo
(nombre, categoria, estado, kcal, proteina, carbos, grasas,
   porcion, porcion_g, fdc_id, nombre_usda)
values
  ('Cerveza light', 'bebidas', 'unico', 29, 0.2, 1.6, 0, 'fl oz', 30, 168749, 'Alcoholic beverage, beer, light'),
  ('Vino tinto', 'bebidas', 'unico', 85, 0.1, 2.6, 0, 'fl oz', 29, 173190, 'Alcoholic beverage, wine, table, red'),
  ('Vino blanco', 'bebidas', 'unico', 82, 0.1, 2.6, 0, 'fl oz', 29, 174837, 'Alcoholic beverage, wine, table, white'),
  ('Vino rosado', 'bebidas', 'unico', 83, 0.4, 3.8, 0, 'fl oz', 30, 171908, 'Alcoholic beverages, wine, rose'),
  ('Tequila', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Mezcal', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Ron', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Vodka', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof'),
  ('Whisky', 'bebidas', 'unico', 231, 0, 0, 0, 'fl oz', 28, 174815, 'Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof')
on conflict (nombre, estado) do nothing;


-- Sinónimos. Se resuelven por nombre+estado para no depender de los id.
--
-- `do nothing` y no `do update`: si esto se corre dos veces no pasa nada,
-- y si alguien añadió un sinónimo suyo desde el panel, se queda.
insert into public.alimentos_sinonimos (alimento_id, termino)
select a.id, v.termino
  from (values
    ('Cerveza light', 'unico', 'cerveza light'),
    ('Cerveza light', 'unico', 'light'),
    ('Vino tinto', 'unico', 'vino'),
    ('Vino tinto', 'unico', 'tinto'),
    ('Vino blanco', 'unico', 'vino'),
    ('Vino blanco', 'unico', 'blanco'),
    ('Vino rosado', 'unico', 'vino'),
    ('Vino rosado', 'unico', 'rosado'),
    ('Tequila', 'unico', 'tequila'),
    ('Mezcal', 'unico', 'mezcal'),
    ('Ron', 'unico', 'ron'),
    ('Vodka', 'unico', 'vodka'),
    ('Whisky', 'unico', 'whisky'),
    ('Whisky', 'unico', 'whiskey')
  ) as v(nombre, estado, termino)
  join public.alimentos_catalogo a
    on a.nombre = v.nombre and a.estado::text = v.estado
on conflict (alimento_id, termino) do nothing;


-- ---------------------------------------------------------------------
--  El alcohol de los que lo llevan
--
--  Gramos por 100 g, del nutriente 1018 de la misma ficha de USDA que da
--  sus macros. Se cruza por `fdc_id` y lo escribe el generador: si
--  alguien cambia la bebida, el número se mueve solo con ella.
--
--  Hace falta porque `alimentos_catalogo.kcal` viene de USDA pero las
--  calorías que cuenta la app se calculan de los macros, y sin esto un
--  tequila de 231 kcal entra al anillo como CERO.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo set alcohol = 3.1
 where nombre = 'Cerveza light' and fdc_id = 168749;
update public.alimentos_catalogo set alcohol = 10.6
 where nombre = 'Vino tinto' and fdc_id = 173190;
update public.alimentos_catalogo set alcohol = 10.3
 where nombre = 'Vino blanco' and fdc_id = 174837;
update public.alimentos_catalogo set alcohol = 9.6
 where nombre = 'Vino rosado' and fdc_id = 171908;
update public.alimentos_catalogo set alcohol = 33.4
 where nombre = 'Tequila' and fdc_id = 174815;
update public.alimentos_catalogo set alcohol = 33.4
 where nombre = 'Mezcal' and fdc_id = 174815;
update public.alimentos_catalogo set alcohol = 33.4
 where nombre = 'Ron' and fdc_id = 174815;
update public.alimentos_catalogo set alcohol = 33.4
 where nombre = 'Vodka' and fdc_id = 174815;
update public.alimentos_catalogo set alcohol = 33.4
 where nombre = 'Whisky' and fdc_id = 174815;


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Cuántos ingredientes hay ahora (debe dar 232):
--
--   Este número se calcula al generar, no se escribe a mano. Llegó a
--   decir 224 cuando eran 222, porque se quitaron dos alimentos de la
--   lista DESPUÉS de generar el comentario. Un número de comprobación
--   que no cuadra enseña a desconfiar de la comprobación.
--
--   Cuenta solo los ingredientes: los platillos de la 0069 suman aparte.
--   select count(*) from public.alimentos_catalogo;
--
-- Que ninguno tenga macros imposibles (debe dar 0 filas):
--   select nombre, kcal, proteina, carbos, grasas
--     from public.alimentos_catalogo
--    where kcal > 900 or proteina > 100 or carbos > 100 or grasas > 100;
--
-- Y que los nuevos se encuentren al buscar:
--   select * from public.buscar_catalogo('chorizo', 5);
--   select * from public.buscar_catalogo('refritos', 5);


-- ============================ 0076_las_bebidas_por_medidas.sql ============================

-- =====================================================================
--  LAS BEBIDAS SE APUNTAN POR MEDIDAS, NO POR GRAMOS
--
--  Entraron en gramos, como todo lo que viene de USDA. Y él lo vio al
--  primer intento: tecleó 200 en el tequila y 500 en el vino, que son
--  cifras de quien no sabe cuánto pesa lo que se está sirviendo — un
--  caballito son 43 g y una copa 147.
--
--  Nadie pesa una bebida. Se sirve un caballito, una copa, una lata.
--
--  POR QUÉ MEDIDAS Y NO MILILITROS
--
--  Parecía que lo que faltaba era una unidad «Mililitros». Pero los
--  gramos y los mililitros aquí casi coinciden: USDA da el peso de una
--  onza líquida de cada bebida y sale 30 g la cerveza, 29 el vino y 28
--  el destilado, o sea densidad 1,01 · 0,98 · 0,95. Una unidad nueva en
--  toda la app —formulario de alta, panel de admin, varias
--  migraciones— para corregir un 5 % en destilados y nada en lo demás.
--
--  El problema no era la unidad, era tener que saber la cantidad. Así
--  que se usa lo que la app ya hace desde la 0023 con el huevo y la
--  0028 con la tortilla: `unidad = 'Pieza'` y el peso de una.
--
--  LOS PESOS, Y DE DÓNDE SALEN
--
--  Cada uno es la medida de la casa convertida con la densidad de su
--  PROPIA fila de USDA, no con un 1 g/ml a ojo:
--
--    caballito  45 ml  ×  28/29,57  =  42,6  →  43 g
--    copa      150 ml  ×  29/29,57  = 147,1  → 147 g
--    lata      355 ml  ×  30/29,57  = 360,2  → 360 g
--
--  Y SE LES PONE LA MEDIDA EN EL NOMBRE. Sin eso la tarjeta diría
--  «Tequila · 1 pieza», que no significa nada: una pieza de tequila no
--  existe. Los sinónimos no se tocan, así que buscar «tequila», «vino»
--  o «cerveza» los sigue encontrando igual.
--
--  LO APUNTADO NO SE MUEVE. El diario guarda el nombre y los macros
--  copiados, no un enlace a esta tabla: las cervezas que ya estén
--  apuntadas en gramos siguen diciendo lo mismo que decían.
--
--  Depende de 0033 (`unidad`), 0052 (`pieza_g`) y 0075.
-- =====================================================================

-- ---------------------------------------------------------------------
--  Los destilados: un caballito
--
--  Los cinco salen de la misma ficha de USDA porque a 40 grados son lo
--  mismo, así que les toca el mismo peso.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set nombre  = nombre || ' (caballito)',
       pieza_g = 43,
       unidad  = 'Pieza'
 where nombre in ('Tequila', 'Mezcal', 'Ron', 'Vodka', 'Whisky');


-- ---------------------------------------------------------------------
--  El vino: una copa
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set nombre  = nombre || ' (copa)',
       pieza_g = 147,
       unidad  = 'Pieza'
 where nombre in ('Vino tinto', 'Vino blanco', 'Vino rosado');


-- ---------------------------------------------------------------------
--  La cerveza: una lata o botella de 355 ml
--
--  Una caguama son 940 ml, o sea 2,6 de estas. El teclado de la hoja de
--  la cantidad admite decimales, así que se pone 2.6 y ya.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set nombre  = nombre || ' (lata)',
       pieza_g = 360,
       unidad  = 'Pieza'
 where nombre in ('Cerveza', 'Cerveza light');


-- ---------------------------------------------------------------------
--  Comprobaciones
-- ---------------------------------------------------------------------
-- Que las diez quedaran por pieza y con su peso:
--   select nombre, unidad, pieza_g,
--          round((proteina*4 + carbos*4 + grasas*9 + alcohol*7) * pieza_g / 100) as cal_una
--     from public.alimentos_catalogo
--    where alcohol > 0 order by nombre;
--
--   Debe dar: caballito 99 · copa de tinto 125 · lata 157 · light 104.
--
-- Y que se sigan encontrando por su nombre de siempre:
--   select nombre, unidad, pieza_g from public.buscar_catalogo('tequila', 5);
--   select nombre, unidad, pieza_g from public.buscar_catalogo('vino', 5);


-- ============================ 0077_la_ficha_ensena_la_grafica.sql ============================

-- La ficha del cliente enseñaba dos días sueltos y ningún volumen.
--
-- Mirando una ficha para armarle el plan a alguien, lo que hacía falta y no
-- estaba:
--
--   · LA GRÁFICA DEL PESO Y LA DE LA CINTURA. Había números, no dibujo. Y el
--     peso se comparaba como «el último contra el de hace 7 días» y «contra
--     el de hace 30»: dos días sueltos, que es justo lo que no se puede hacer
--     con un peso. Si el de hace siete cayó seco, la ficha dice que subió
--     ochocientos gramos cuando no subió nada. En la pantalla de la persona
--     eso ya se arregló con una recta por todos los puntos; aquí seguía.
--
--   · LA CINTURA, QUE SOLO SALÍA LA ÚLTIMA. Y una cintura suelta no dice
--     nada —«88 no significa nada, 91 → 88 significa que está perdiendo
--     grasa», lo dice el propio código de la app—. Es además la única medida
--     que distingue grasa de músculo, que es lo que la báscula no sabe hacer.
--
--   · EL VOLUMEN, QUE NO ESTABA EN NINGUNA PARTE. Ni aquí, ni en la tarjeta,
--     ni en el análisis de la IA, que recibe exactamente este paquete. No
--     había forma de saber si esa persona subió, mantuvo o bajó sin entrar a
--     mirarle las sesiones una por una.
--
-- Así que esta versión manda SERIES y no resúmenes: los pesajes de 90 días y
-- las cinturas de un año, con sus fechas. La recta y el dibujo los hace la
-- app, con el mismo código que ya usa en las pantallas de esa persona —una
-- sola forma de calcular una tendencia, y no dos que se separan—.
--
-- `hace_7` y `hace_30` se van. Eran los dos días sueltos, y dejarlos sería
-- dejar a mano la cuenta que acabamos de quitar.
--
-- EL VOLUMEN SE CUENTA COMO EN LA APP, que es como se arregló hace poco: los
-- kilos por su lado y las repeticiones sin peso por el suyo. Sumarlos sería
-- decir que cambiar press de banca por dominadas es un derrumbe del 98 %.
-- Y solo las series MARCADAS, porque las filas vienen rellenas con lo que
-- dice la rutina: contarlas todas es contar lo que esa persona pensaba hacer.
-- Si no marcó ninguna se cuentan todas, que es la misma regla que ya usa el
-- peso máximo de cada ejercicio.

-- ---------------------------------------------------------------------
--  El volumen de una sesión
-- ---------------------------------------------------------------------
--  Hermana de `volumenDeSesion` en app.js, y tiene que seguir dándole lo
--  mismo: si se separan, la ficha del entrenador y la pantalla de la persona
--  dirían números distintos del mismo entrenamiento.
--
--  `total_volume` es el respaldo para las sesiones viejas, de antes de que se
--  guardara el detalle de las series. Tirarlas sería borrarle semanas.
create or replace function public.volumen_de_sesion(p_ex jsonb, p_total numeric)
returns jsonb
language sql
immutable
as $vol$
  with series as (
    select nullif(s->>'reps', '')::numeric            as reps,
           coalesce(nullif(s->>'peso', '')::numeric, 0) as peso,
           coalesce((s->>'hecho')::boolean, false)     as hecho
      from jsonb_array_elements(case when jsonb_typeof(p_ex) = 'array'
                                     then p_ex else '[]'::jsonb end) e,
           jsonb_array_elements(case when jsonb_typeof(e->'series') = 'array'
                                     then e->'series' else '[]'::jsonb end) s
  ),
  hechas as (
    select * from series
     where hecho or not exists (select 1 from series where hecho)
  )
  select case when not exists (select 1 from series)
              then jsonb_build_object('kg', coalesce(p_total, 0), 'libres', 0)
              else jsonb_build_object(
                     'kg',     coalesce(sum(reps * peso) filter (where peso > 0), 0),
                     'libres', coalesce(sum(reps)        filter (where peso <= 0), 0))
         end
    from hechas;
$vol$;

revoke execute on function public.volumen_de_sesion(jsonb, numeric) from public, anon;
grant  execute on function public.volumen_de_sesion(jsonb, numeric) to authenticated;

create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Antes aqui iban «el ultimo contra el de
    -- hace 7» y «contra el de hace 30», que son DOS DIAS SUELTOS y por tanto
    -- el mismo problema con otro nombre. Ahora va la serie entera y la recta
    -- la hace la app, con el mismo codigo que usa en las pantallas de esa
    -- persona.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30),
        -- NOVENTA DIAS. Suficiente para ver una tendencia de verdad y para
        -- dibujarla, y poco para que esto siga siendo una respuesta pequena:
        -- quien se pesa a diario manda noventa pares de numeros.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'kg', w.weight_kg)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.log_date > v_hoy - 90
             and w.weight_kg is not null
        )
      )
    ),
    'cintura', (
      select jsonb_build_object(
        'cm',  (select w.cintura_cm from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        'dia', (select w.log_date   from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        -- UN ANO, y no noventa dias como el peso: la cintura se mide cada
        -- quince dias, asi que noventa dias son seis puntos y con seis
        -- puntos no se ve nada. Un ano son veinticuatro, que siguen siendo
        -- menos que un mes de pesajes.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'cm', w.cintura_cm)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.cintura_cm is not null
             and w.log_date > v_hoy - 365
        )
      )
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    'diario', (
      select jsonb_build_object(
        'dias_7',   count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 7),
        'dias_30',  count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 30),
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
        ),
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),

    -- ---- EL VOLUMEN, QUE NO ESTABA ----
    --
    --  «Subio, mantuvo o bajo» es la pregunta que no se podia contestar
    --  desde aqui. Cada ventana contra la de antes: los ultimos 7 dias
    --  contra los 7 anteriores, y los 30 contra los 30 anteriores.
    --
    --  VA EN SU PROPIA CONSULTA y limitada a 60 dias. La de arriba recorre
    --  las sesiones de siempre para sacar `ultima`, y abrirle a cada una el
    --  jsonb de sus series seria pagar un recorrido entero del historial por
    --  cuatro numeros de los ultimos dos meses.
    --
    --  Kilos y repeticiones sin peso SEPARADOS, como en la app. Quien pasa
    --  de press de banca a dominadas no se derrumbo un 98 %.
    'volumen', (
      select jsonb_build_object(
        'kg_7',       coalesce(sum(kg)     filter (where reciente), 0),
        'kg_7_antes', coalesce(sum(kg)     filter (where previa7),  0),
        'kg_30',      coalesce(sum(kg)     filter (where mes),      0),
        'kg_30_antes',coalesce(sum(kg)     filter (where mes_antes),0),
        'libres_7',       coalesce(sum(libres) filter (where reciente), 0),
        'libres_7_antes', coalesce(sum(libres) filter (where previa7),  0),
        'libres_30',      coalesce(sum(libres) filter (where mes),      0),
        'libres_30_antes',coalesce(sum(libres) filter (where mes_antes),0)
      )
      from (
        select (public.volumen_de_sesion(s.exercises, s.total_volume)->>'kg')::numeric     as kg,
               (public.volumen_de_sesion(s.exercises, s.total_volume)->>'libres')::numeric as libres,
               s.session_date >  v_hoy - 7                                 as reciente,
               s.session_date <= v_hoy - 7  and s.session_date > v_hoy - 14 as previa7,
               s.session_date >  v_hoy - 30                                as mes,
               s.session_date <= v_hoy - 30 and s.session_date > v_hoy - 60 as mes_antes
          from public.workout_sessions s
         where s.user_id = p_cliente
           and s.session_date > v_hoy - 60
      ) v
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo el RECUENTO. Ni rutas ni nada que permita mirarlas: esto lo lee
    -- un entrenador en una lista, y las fotos tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente, la ultima semana ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- LOS CIERRES DE SEMANA, CON SUS AJUSTES ----
    -- Esto es lo nuevo. Cada lunes la app le puede cambiar las calorias, y
    -- hasta ahora el entrenador no tenia forma de enterarse: veia a alguien
    -- comiendo distinto sin saber por que ni desde cuando.
    --
    -- Van los seis ultimos y no solo el ultimo: un ajuste suelto no dice
    -- nada, y lo que un entrenador necesita ver es la secuencia -«le
    -- subimos dos semanas seguidas por hambre y siguio subiendo»-.
    'chequeos', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'semana',      x.semana,
                 'hambre',      x.hambre,
                 'energia',     x.energia,
                 'sueno',       x.sueno,
                 'nota',        x.nota,
                 'ajusto',      x.ajusto,
                 'motivo',      x.motivo,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues
               ) order by x.semana desc
             ), '[]'::jsonb)
        from (select q.semana, q.hambre, q.energia, q.sueno, q.nota,
                     q.ajusto, q.motivo, q.cal_antes, q.cal_despues
                from public.chequeos_semanales q
               where q.user_id = p_cliente
               order by q.semana desc
               limit 6) x
    ),

    -- ---- Su plan ----
    -- ---- LOS AJUSTES A MANO ----
    -- Esto es lo nuevo. Los del cierre de semana ya salian arriba, en
    -- `chequeos`. Faltaban los que hace una persona, y sin ellos la ficha
    -- contaba media historia: se veian unas calorias que nadie habia
    -- decidido, porque quien las decidio fue el entrenador un miercoles.
    --
    -- Van juntos a proposito: unas calorias tienen UNA historia, no una de
    -- la maquina y otra de las personas que hay que juntar de cabeza.
    'ajustes_mano', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'cuando',      x.creado_en,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues,
                 'motivo',      x.motivo,
                 -- El nombre de quien lo hizo, no su id: esto lo lee una
                 -- persona en una lista, no un programa.
                 'quien',       coalesce(q.full_name, 'alguien')
               ) order by x.creado_en desc), '[]'::jsonb)
        from (select a.* from public.ajustes_calorias a
               where a.cliente_id = p_cliente
               order by a.creado_en desc limit 6) x
        left join public.profiles q on q.id = x.hecho_por
    ),

    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;



-- ============================ 0078_el_coach_ve_el_gasto_medido.sql ============================

-- Al entrenador le faltaba lo que de verdad decide: el gasto medido.
--
-- La ficha ya enseña su peso, su cintura y su volumen. Pero lo que mueve
-- las calorías no es nada de eso: es el GASTO MEDIDO, el mantenimiento real
-- restado de lo que comió y de cómo se movió su peso durante semanas. Eso
-- se calcula en el teléfono de cada quien, con su diario de 60 días, y el
-- teléfono del entrenador no tiene el diario de ella. Así que la ficha no
-- lo tenía, y el análisis de la IA tampoco: le quedaba juzgar con la
-- fórmula de población, que es justo la que se sabe que falla en cada
-- persona concreta.
--
-- Lo que sí existe de otra persona son sus SEMANAS GUARDADAS. Cada cierre
-- deja una fila con lo que comió de media, su peso medio, cuántos días
-- apuntó y cuántas veces se pesó: exactamente las cuatro cosas que pide la
-- medición. Con eso en la mano, la app mide su gasto con el MISMO cálculo
-- que usa conmigo —`medirGasto`, una sola implementación— y su estimación
-- sale de la MISMA fórmula de Mifflin, pasándole su cuerpo en vez de leer
-- la pantalla de registro.
--
-- Por eso van también `peso`, `altura`, `edad` y `sexo`: no son adorno, son
-- las entradas del tope de cordura que decide si una medición se cree o se
-- descarta. Sin ellas habría que copiar la fórmula aquí, en SQL, y el día
-- que se corrija una las dos dirían cosas distintas.
--
-- Y `aprendido_cierre`: lo que el cierre del lunes fue aprendiendo de esa
-- persona. Lo escribe el modelo y lo leía solo el propio cierre; su
-- entrenador se encontraba decisiones tomadas sin saber sobre qué.
--
-- DIECISÉIS SEMANAS Y NO SESENTA. Esto viaja a la IA dentro del mismo
-- paquete, que se corta a 6.000 caracteres: cuatro meses son de sobra para
-- medir —la medición pondera por antigüedad y a las ocho semanas lo de
-- atrás ya pesa la mitad— y caben sin empujar nada fuera.
--
-- Va copiada entera de la 0077 con lo nuevo añadido, que es como se rehace
-- una función en Postgres en este repo: completa, nunca por trozos.

create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- SU CUERPO, PARA EL TOPE DE CORDURA ----
    --  No es adorno: son las entradas de Mifflin-St Jeor, y de ahi sale la
    --  estimacion contra la que se compara el gasto medido para decidir si
    --  creerselo. La formula NO se calcula aqui a proposito: vive en un
    --  solo sitio de la app y la ficha la llama pasandole esto.
    'cuerpo', jsonb_build_object(
      'peso',   v_perfil.weight_kg,
      'altura', v_perfil.height_cm,
      'edad',   v_perfil.age,
      'sexo',   v_perfil.sexo
    ),

    -- ---- LO QUE EL CIERRE DEL LUNES APRENDIO DE ELLA ----
    --  Lo escribe el modelo cada semana y hasta ahora lo leia solo el
    --  propio cierre. Su entrenador se encontraba decisiones tomadas sobre
    --  esta persona sin saber con que.
    'aprendido', v_perfil.aprendido_cierre,

    -- ---- SUS SEMANAS, LAS QUE SIRVEN PARA MEDIR ----
    --  Las cuatro cosas que pide la medicion y nada mas: lo que comio de
    --  media, su peso medio, cuantos dias apunto y cuantas veces se peso.
    --  El filtro de cuales cuentan —cinco dias, dos pesajes— NO se hace
    --  aqui: lo hace la app, con las mismas reglas que usa para las mias.
    --  Duplicarlo seria tener dos definiciones de «semana completa».
    --
    --  Dieciseis, que son cuatro meses. La medicion pondera por antiguedad
    --  y a las ocho semanas lo de atras ya pesa la mitad, asi que mas no
    --  afina; y esto viaja a la IA en un paquete que se corta a 6.000
    --  caracteres.
    'semanas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'semana',         x.semana,
               'media_cal',      x.media_cal,
               'peso_medio',     x.peso_medio,
               'dias_apuntados', x.dias_apuntados,
               'dias_con_peso',  x.dias_con_peso
             ) order by x.semana), '[]'::jsonb)
        from (select q.semana, q.media_cal, q.peso_medio,
                     q.dias_apuntados, q.dias_con_peso
                from public.chequeos_semanales q
               where q.user_id = p_cliente
                 and q.media_cal is not null
                 and q.peso_medio is not null
               order by q.semana desc
               limit 16) x
    ),

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Antes aqui iban «el ultimo contra el de
    -- hace 7» y «contra el de hace 30», que son DOS DIAS SUELTOS y por tanto
    -- el mismo problema con otro nombre. Ahora va la serie entera y la recta
    -- la hace la app, con el mismo codigo que usa en las pantallas de esa
    -- persona.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30),
        -- NOVENTA DIAS. Suficiente para ver una tendencia de verdad y para
        -- dibujarla, y poco para que esto siga siendo una respuesta pequena:
        -- quien se pesa a diario manda noventa pares de numeros.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'kg', w.weight_kg)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.log_date > v_hoy - 90
             and w.weight_kg is not null
        )
      )
    ),
    'cintura', (
      select jsonb_build_object(
        'cm',  (select w.cintura_cm from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        'dia', (select w.log_date   from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        -- UN ANO, y no noventa dias como el peso: la cintura se mide cada
        -- quince dias, asi que noventa dias son seis puntos y con seis
        -- puntos no se ve nada. Un ano son veinticuatro, que siguen siendo
        -- menos que un mes de pesajes.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'cm', w.cintura_cm)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.cintura_cm is not null
             and w.log_date > v_hoy - 365
        )
      )
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    'diario', (
      select jsonb_build_object(
        'dias_7',   count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 7),
        'dias_30',  count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 30),
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
        ),
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),

    -- ---- EL VOLUMEN, QUE NO ESTABA ----
    --
    --  «Subio, mantuvo o bajo» es la pregunta que no se podia contestar
    --  desde aqui. Cada ventana contra la de antes: los ultimos 7 dias
    --  contra los 7 anteriores, y los 30 contra los 30 anteriores.
    --
    --  VA EN SU PROPIA CONSULTA y limitada a 60 dias. La de arriba recorre
    --  las sesiones de siempre para sacar `ultima`, y abrirle a cada una el
    --  jsonb de sus series seria pagar un recorrido entero del historial por
    --  cuatro numeros de los ultimos dos meses.
    --
    --  Kilos y repeticiones sin peso SEPARADOS, como en la app. Quien pasa
    --  de press de banca a dominadas no se derrumbo un 98 %.
    'volumen', (
      select jsonb_build_object(
        'kg_7',       coalesce(sum(kg)     filter (where reciente), 0),
        'kg_7_antes', coalesce(sum(kg)     filter (where previa7),  0),
        'kg_30',      coalesce(sum(kg)     filter (where mes),      0),
        'kg_30_antes',coalesce(sum(kg)     filter (where mes_antes),0),
        'libres_7',       coalesce(sum(libres) filter (where reciente), 0),
        'libres_7_antes', coalesce(sum(libres) filter (where previa7),  0),
        'libres_30',      coalesce(sum(libres) filter (where mes),      0),
        'libres_30_antes',coalesce(sum(libres) filter (where mes_antes),0)
      )
      from (
        select (public.volumen_de_sesion(s.exercises, s.total_volume)->>'kg')::numeric     as kg,
               (public.volumen_de_sesion(s.exercises, s.total_volume)->>'libres')::numeric as libres,
               s.session_date >  v_hoy - 7                                 as reciente,
               s.session_date <= v_hoy - 7  and s.session_date > v_hoy - 14 as previa7,
               s.session_date >  v_hoy - 30                                as mes,
               s.session_date <= v_hoy - 30 and s.session_date > v_hoy - 60 as mes_antes
          from public.workout_sessions s
         where s.user_id = p_cliente
           and s.session_date > v_hoy - 60
      ) v
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo el RECUENTO. Ni rutas ni nada que permita mirarlas: esto lo lee
    -- un entrenador en una lista, y las fotos tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente, la ultima semana ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- LOS CIERRES DE SEMANA, CON SUS AJUSTES ----
    -- Esto es lo nuevo. Cada lunes la app le puede cambiar las calorias, y
    -- hasta ahora el entrenador no tenia forma de enterarse: veia a alguien
    -- comiendo distinto sin saber por que ni desde cuando.
    --
    -- Van los seis ultimos y no solo el ultimo: un ajuste suelto no dice
    -- nada, y lo que un entrenador necesita ver es la secuencia -«le
    -- subimos dos semanas seguidas por hambre y siguio subiendo»-.
    'chequeos', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'semana',      x.semana,
                 'hambre',      x.hambre,
                 'energia',     x.energia,
                 'sueno',       x.sueno,
                 'nota',        x.nota,
                 'ajusto',      x.ajusto,
                 'motivo',      x.motivo,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues
               ) order by x.semana desc
             ), '[]'::jsonb)
        from (select q.semana, q.hambre, q.energia, q.sueno, q.nota,
                     q.ajusto, q.motivo, q.cal_antes, q.cal_despues
                from public.chequeos_semanales q
               where q.user_id = p_cliente
               order by q.semana desc
               limit 6) x
    ),

    -- ---- Su plan ----
    -- ---- LOS AJUSTES A MANO ----
    -- Esto es lo nuevo. Los del cierre de semana ya salian arriba, en
    -- `chequeos`. Faltaban los que hace una persona, y sin ellos la ficha
    -- contaba media historia: se veian unas calorias que nadie habia
    -- decidido, porque quien las decidio fue el entrenador un miercoles.
    --
    -- Van juntos a proposito: unas calorias tienen UNA historia, no una de
    -- la maquina y otra de las personas que hay que juntar de cabeza.
    'ajustes_mano', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'cuando',      x.creado_en,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues,
                 'motivo',      x.motivo,
                 -- El nombre de quien lo hizo, no su id: esto lo lee una
                 -- persona en una lista, no un programa.
                 'quien',       coalesce(q.full_name, 'alguien')
               ) order by x.creado_en desc), '[]'::jsonb)
        from (select a.* from public.ajustes_calorias a
               where a.cliente_id = p_cliente
               order by a.creado_en desc limit 6) x
        left join public.profiles q on q.id = x.hecho_por
    ),

    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;



-- ============================ 0079_el_plan_sabe_para_cuanto_se_escribio.sql ============================

-- El plan no se enteraba de que le habías movido las calorías.
--
-- El cierre del lunes le puede bajar de 2.001 a 1.850, y su pantalla queda
-- así: arriba la tira con los 1.850 nuevos, debajo la comida escrita para
-- 2.001. Nada dice que ya no cuadran. Esa persona come lo que pone el plan
-- —para eso está— y el plan lleva ciento cincuenta calorías de más todos
-- los días sin que nadie lo note.
--
-- Pasa sin que nadie se equivoque: el plan es texto y las calorías son una
-- columna del perfil, y las mueve otra cosa —el cierre, o su entrenador a
-- mano— días o semanas después de escribirlo.
--
-- Así que el plan guarda PARA CUÁNTAS CALORÍAS SE ESCRIBIÓ. Con eso, la
-- ficha puede decir «se escribió para 2.001 y ahora come 1.850: rearma», y
-- el editor lo avisa al abrirlo, que es donde se arregla.
--
-- NULL ES «NO SE SABE», no cero: los planes escritos antes de esta columna
-- existen y no hay forma de saber con qué número se hicieron. De esos no se
-- avisa nada — inventar una comparación sería peor que no tenerla.
--
-- El rango es el mismo que acepta el servidor al armar un plan: por debajo
-- de 800 o por encima de 6.000 no es una meta, es un dato roto.
alter table public.planes
  add column if not exists cal_objetivo int
  check (cal_objetivo is null or cal_objetivo between 800 and 6000);

comment on column public.planes.cal_objetivo is
  'Las calorías de esa persona CUANDO se escribió el plan. Sirve para avisar '
  'de que el plan se quedó viejo si luego se le movieron. Null en los planes '
  'anteriores a esta columna: no se sabe, y no se inventa.';

-- Y la ficha del entrenador lo recibe con lo demás del plan. Va copiada
-- entera de la 0078, que es como se rehace una función en Postgres aquí.

create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- SU CUERPO, PARA EL TOPE DE CORDURA ----
    --  No es adorno: son las entradas de Mifflin-St Jeor, y de ahi sale la
    --  estimacion contra la que se compara el gasto medido para decidir si
    --  creerselo. La formula NO se calcula aqui a proposito: vive en un
    --  solo sitio de la app y la ficha la llama pasandole esto.
    'cuerpo', jsonb_build_object(
      'peso',   v_perfil.weight_kg,
      'altura', v_perfil.height_cm,
      'edad',   v_perfil.age,
      'sexo',   v_perfil.sexo
    ),

    -- ---- LO QUE EL CIERRE DEL LUNES APRENDIO DE ELLA ----
    --  Lo escribe el modelo cada semana y hasta ahora lo leia solo el
    --  propio cierre. Su entrenador se encontraba decisiones tomadas sobre
    --  esta persona sin saber con que.
    'aprendido', v_perfil.aprendido_cierre,

    -- ---- SUS SEMANAS, LAS QUE SIRVEN PARA MEDIR ----
    --  Las cuatro cosas que pide la medicion y nada mas: lo que comio de
    --  media, su peso medio, cuantos dias apunto y cuantas veces se peso.
    --  El filtro de cuales cuentan —cinco dias, dos pesajes— NO se hace
    --  aqui: lo hace la app, con las mismas reglas que usa para las mias.
    --  Duplicarlo seria tener dos definiciones de «semana completa».
    --
    --  Dieciseis, que son cuatro meses. La medicion pondera por antiguedad
    --  y a las ocho semanas lo de atras ya pesa la mitad, asi que mas no
    --  afina; y esto viaja a la IA en un paquete que se corta a 6.000
    --  caracteres.
    'semanas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'semana',         x.semana,
               'media_cal',      x.media_cal,
               'peso_medio',     x.peso_medio,
               'dias_apuntados', x.dias_apuntados,
               'dias_con_peso',  x.dias_con_peso
             ) order by x.semana), '[]'::jsonb)
        from (select q.semana, q.media_cal, q.peso_medio,
                     q.dias_apuntados, q.dias_con_peso
                from public.chequeos_semanales q
               where q.user_id = p_cliente
                 and q.media_cal is not null
                 and q.peso_medio is not null
               order by q.semana desc
               limit 16) x
    ),

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Antes aqui iban «el ultimo contra el de
    -- hace 7» y «contra el de hace 30», que son DOS DIAS SUELTOS y por tanto
    -- el mismo problema con otro nombre. Ahora va la serie entera y la recta
    -- la hace la app, con el mismo codigo que usa en las pantallas de esa
    -- persona.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30),
        -- NOVENTA DIAS. Suficiente para ver una tendencia de verdad y para
        -- dibujarla, y poco para que esto siga siendo una respuesta pequena:
        -- quien se pesa a diario manda noventa pares de numeros.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'kg', w.weight_kg)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.log_date > v_hoy - 90
             and w.weight_kg is not null
        )
      )
    ),
    'cintura', (
      select jsonb_build_object(
        'cm',  (select w.cintura_cm from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        'dia', (select w.log_date   from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        -- UN ANO, y no noventa dias como el peso: la cintura se mide cada
        -- quince dias, asi que noventa dias son seis puntos y con seis
        -- puntos no se ve nada. Un ano son veinticuatro, que siguen siendo
        -- menos que un mes de pesajes.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'cm', w.cintura_cm)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.cintura_cm is not null
             and w.log_date > v_hoy - 365
        )
      )
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    'diario', (
      select jsonb_build_object(
        'dias_7',   count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 7),
        'dias_30',  count(distinct d.entry_date) filter (where d.entry_date > v_hoy - 30),
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
        ),
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),

    -- ---- EL VOLUMEN, QUE NO ESTABA ----
    --
    --  «Subio, mantuvo o bajo» es la pregunta que no se podia contestar
    --  desde aqui. Cada ventana contra la de antes: los ultimos 7 dias
    --  contra los 7 anteriores, y los 30 contra los 30 anteriores.
    --
    --  VA EN SU PROPIA CONSULTA y limitada a 60 dias. La de arriba recorre
    --  las sesiones de siempre para sacar `ultima`, y abrirle a cada una el
    --  jsonb de sus series seria pagar un recorrido entero del historial por
    --  cuatro numeros de los ultimos dos meses.
    --
    --  Kilos y repeticiones sin peso SEPARADOS, como en la app. Quien pasa
    --  de press de banca a dominadas no se derrumbo un 98 %.
    'volumen', (
      select jsonb_build_object(
        'kg_7',       coalesce(sum(kg)     filter (where reciente), 0),
        'kg_7_antes', coalesce(sum(kg)     filter (where previa7),  0),
        'kg_30',      coalesce(sum(kg)     filter (where mes),      0),
        'kg_30_antes',coalesce(sum(kg)     filter (where mes_antes),0),
        'libres_7',       coalesce(sum(libres) filter (where reciente), 0),
        'libres_7_antes', coalesce(sum(libres) filter (where previa7),  0),
        'libres_30',      coalesce(sum(libres) filter (where mes),      0),
        'libres_30_antes',coalesce(sum(libres) filter (where mes_antes),0)
      )
      from (
        select (public.volumen_de_sesion(s.exercises, s.total_volume)->>'kg')::numeric     as kg,
               (public.volumen_de_sesion(s.exercises, s.total_volume)->>'libres')::numeric as libres,
               s.session_date >  v_hoy - 7                                 as reciente,
               s.session_date <= v_hoy - 7  and s.session_date > v_hoy - 14 as previa7,
               s.session_date >  v_hoy - 30                                as mes,
               s.session_date <= v_hoy - 30 and s.session_date > v_hoy - 60 as mes_antes
          from public.workout_sessions s
         where s.user_id = p_cliente
           and s.session_date > v_hoy - 60
      ) v
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo el RECUENTO. Ni rutas ni nada que permita mirarlas: esto lo lee
    -- un entrenador en una lista, y las fotos tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente, la ultima semana ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- LOS CIERRES DE SEMANA, CON SUS AJUSTES ----
    -- Esto es lo nuevo. Cada lunes la app le puede cambiar las calorias, y
    -- hasta ahora el entrenador no tenia forma de enterarse: veia a alguien
    -- comiendo distinto sin saber por que ni desde cuando.
    --
    -- Van los seis ultimos y no solo el ultimo: un ajuste suelto no dice
    -- nada, y lo que un entrenador necesita ver es la secuencia -«le
    -- subimos dos semanas seguidas por hambre y siguio subiendo»-.
    'chequeos', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'semana',      x.semana,
                 'hambre',      x.hambre,
                 'energia',     x.energia,
                 'sueno',       x.sueno,
                 'nota',        x.nota,
                 'ajusto',      x.ajusto,
                 'motivo',      x.motivo,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues
               ) order by x.semana desc
             ), '[]'::jsonb)
        from (select q.semana, q.hambre, q.energia, q.sueno, q.nota,
                     q.ajusto, q.motivo, q.cal_antes, q.cal_despues
                from public.chequeos_semanales q
               where q.user_id = p_cliente
               order by q.semana desc
               limit 6) x
    ),

    -- ---- Su plan ----
    -- ---- LOS AJUSTES A MANO ----
    -- Esto es lo nuevo. Los del cierre de semana ya salian arriba, en
    -- `chequeos`. Faltaban los que hace una persona, y sin ellos la ficha
    -- contaba media historia: se veian unas calorias que nadie habia
    -- decidido, porque quien las decidio fue el entrenador un miercoles.
    --
    -- Van juntos a proposito: unas calorias tienen UNA historia, no una de
    -- la maquina y otra de las personas que hay que juntar de cabeza.
    'ajustes_mano', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'cuando',      x.creado_en,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues,
                 'motivo',      x.motivo,
                 -- El nombre de quien lo hizo, no su id: esto lo lee una
                 -- persona en una lista, no un programa.
                 'quien',       coalesce(q.full_name, 'alguien')
               ) order by x.creado_en desc), '[]'::jsonb)
        from (select a.* from public.ajustes_calorias a
               where a.cliente_id = p_cliente
               order by a.creado_en desc limit 6) x
        left join public.profiles q on q.id = x.hecho_por
    ),

    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at,
        -- PARA CUÁNTAS CALORÍAS SE ESCRIBIÓ. La ficha lo compara con las que
        -- come hoy: si se le movieron por el cierre del lunes, el plan se
        -- quedó viejo y nadie lo decía.
        'cal_objetivo', pl.cal_objetivo
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     -- El más nuevo, por lo mismo que en `sbPlanDe`: nada impide dos
     -- activos, y sin orden cuál se lee lo decide la base.
     order by pl.created_at desc
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;



-- ============================ 0080_el_mismo_alimento_no_se_da_de_alta_dos_veces.sql ============================

-- =====================================================================
--  0080 — El mismo alimento no se da de alta dos veces por una mayúscula
--
--  Buscó «Chicharron» y le salieron TRES tarjetas con la misma letra:
--
--      chicharron de cerdo   P 61g · C 0g · G 35g · 559kcal · Gramos
--      chicharron de cerdo   P 61g · C 0g · G 35g · 559kcal · Gramos
--      Chicharron de cerdo   P 61g · C 0g · G 35g · 559kcal · Gramos
--
--  Dos causas a la vez. Una es de la app —esa franja junta la despensa
--  con lo dado de alta en el catálogo, y ya deduplica lo que se lee
--  igual—. La otra es de aquí:
--
--  EL ÍNDICE ÚNICO ERA `(nombre, estado)`, y Postgres compara el texto
--  tal cual. «chicharron de cerdo» y «Chicharron de cerdo» son dos filas
--  distintas para él, igual que lo serían con un espacio de más al
--  final. En todo el catálogo había dos pares así.
--
--  Depende de 0018 (que creó la tabla y el único viejo).
-- =====================================================================


-- ---------------------------------------------------------------------
--  1. La barbacoa NO era la misma fila dos veces
--
--  Al mirarlas antes de tocar nada, los números no coincidían:
--
--      177  barbacoa   172.3 kcal   P20.8  C0.9  G9.5
--      256  Barbacoa   228.2 kcal   P23.0  C0.3  G15.0
--
--  Cincuenta y seis calorías y cinco gramos y medio de grasa. Eso no es
--  un duplicado, son dos cosas distintas compartiendo nombre, y apagar
--  una habría cambiado en silencio lo que cuenta cualquiera que apunte
--  «barbacoa». Se quedan las dos, con el nombre que las distingue.
--
--  Por nombre y no por id: en otra base los ids serían otros.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set nombre = 'Barbacoa de res'
 where nombre = 'barbacoa' and estado = 'unico';

update public.alimentos_catalogo
   set nombre = 'Barbacoa de borrego'
 where nombre = 'Barbacoa' and estado = 'unico';


-- ---------------------------------------------------------------------
--  2. El chicharrón SÍ lo era
--
--      179  chicharron de cerdo   559 kcal  P61 C0 G35   porcion_g 100
--      206  Chicharron de cerdo   559 kcal  P61 C0 G35   porcion_g —
--
--  Mismos macros y encima sin `porcion_g`, que es lo que permite
--  convertir una porción a gramos. Sobra entera.
--
--  SE APAGA, NO SE BORRA: `buscar_catalogo` filtra por `activo`, así que
--  deja de salir, y la fila sigue ahí por si alguien la quiere de vuelta.
--  Es lo mismo que hace la 0007 con todo lo demás.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set activo = false
 where nombre = 'Chicharron de cerdo' and estado = 'unico';


-- ---------------------------------------------------------------------
--  3. Y que no vuelva a entrar ninguno
--
--  PARCIAL SOBRE `activo`, como los únicos de la 0007 sobre lo no
--  archivado. Una fila apagada ya no se busca, así que no tiene por qué
--  seguir reservando su nombre — y es justo lo que permite apagar un
--  duplicado en vez de borrarlo.
--
--  El `unique (nombre, estado)` de la 0018 se queda: cubre también las
--  apagadas y no estorba a este.
-- ---------------------------------------------------------------------
create unique index if not exists uq_catalogo_nombre_llano
    on public.alimentos_catalogo (lower(btrim(nombre)), estado)
 where activo;

comment on index public.uq_catalogo_nombre_llano is
  'El mismo alimento no se da de alta dos veces por una mayúscula o un espacio.';


-- ============================ 0081_el_chile_poblano_era_el_seco.sql ============================

-- =====================================================================
--  0081 — El chile poblano del catálogo era el SECO
--
--  Salió repasando el catálogo con una pregunta sencilla: ¿hay alguna
--  fruta o verdura con más calorías de las que puede tener? Lo fresco
--  no pasa de 90 kcal por 100 g salvo el aguacate. Saltó una sola:
--
--      Chile poblano · verduras · crudo
--      345 kcal · P12.4 · C51.1 · G15.9
--
--  Doce gramos de proteína y cincuenta de carbohidrato en algo que es
--  casi todo agua. Esos son los números del chile ANCHO, que es el
--  poblano seco. Un poblano fresco anda por las 20 kcal: apuntar 100 g
--  daba 397 por la cuenta de la app, veinte veces de más.
--
--  Y NO FUE UN DEDAZO AL TECLEAR. La fila traía `fdc_id = 168579`, que
--  es la entrada de USDA del chile seco: el error fue elegir mal al
--  importarlo. Por eso se le quita el identificador —dejarlo apuntando
--  al seco con números de fresco sería mentir en la pista de auditoría
--  que esa columna existe para dar— y se deja escrito en `nombre_usda`
--  de dónde salen los nuevos.
--
--  Los demás chiles del catálogo ya estaban bien y sirven de referencia:
--  jalapeño 29 kcal, serrano 32, pimiento morrón 26. El poblano a 20
--  queda donde tiene que quedar.
--
--  No hay nada que corregir en los diarios: el único «poblano» apuntado
--  es «Mole poblano preparado», que es un platillo y lleva sus propios
--  macros.
--
--  Depende de 0018.
-- =====================================================================

update public.alimentos_catalogo
   set kcal        = 20,
       proteina    = 0.9,
       carbos      = 4.6,
       grasas      = 0.2,
       fdc_id      = null,
       nombre_usda = 'Pepper, raw, poblano (FNDDS 75121400)'
 where nombre = 'Chile poblano'
   and estado = 'crudo'
   and kcal > 300;        -- solo si todavía tiene los números del seco


-- ============================ 0082_el_chile_seco_recupera_su_nombre.sql ============================

-- =====================================================================
--  0082 — El chile seco recupera su nombre
--
--  La 0081 le devolvió al «Chile poblano» sus números de fresco. Los que
--  tenía —345 kcal, P12.4, C51.1, G15.9— eran de un chile seco de
--  verdad, y no tenían por qué perderse: se dan de alta como su propia
--  fila.
--
--  NO SE LLAMA «CHILE ANCHO», que era el nombre obvio y es el
--  equivocado. El ancho es el poblano seco y anda por las 281 kcal con
--  8.2 g de grasa. Estos números —345 y 15.85 de grasa— son los de la
--  PASILLA, que es el chilaca seco, y coinciden al decimal con la
--  entrada de USDA que la fila ya traía: `fdc_id = 168579`, «Peppers,
--  pasilla, dried».
--
--  O sea que el `fdc_id` nunca estuvo mal: lo que estaba mal era el
--  nombre encima de él. Ponerle «ancho» habría sido repetir el fallo de
--  la 0081 con otra etiqueta.
--
--  EN `condimentos` Y NO EN `verduras`. Un chile seco no se come como
--  verdura: se usa para el mole y las salsas, en cantidades de gramos.
--  Y de paso, la comprobación de «ninguna fruta ni verdura pasa de 95
--  kcal» —que es la que encontró el fallo del poblano— sigue valiendo
--  sin tener que hacerle una excepción.
--
--  Depende de 0018 y de 0081.
-- =====================================================================

insert into public.alimentos_catalogo
  (nombre, categoria, estado, kcal, proteina, carbos, grasas,
   unidad, macros_por, fdc_id, nombre_usda, activo)
values
  ('Chile pasilla', 'condimentos', 'unico', 345, 12.4, 51.1, 15.9,
   'Gramos', '100g', 168579, 'Peppers, pasilla, dried', true)
on conflict (nombre, estado) do nothing;


-- ============================ 0083_de_donde_venia_cada_ajuste.sql ============================

-- =====================================================================
--  0083 — De dónde venía cada ajuste
--
--  `chequeos_semanales.cal_antes` guardaba el valor de DESPUÉS.
--
--  El cierre hacía esto, en el mismo `then` y por este orden:
--
--      if(r.ajusto && r.cal_nueva) aplicarCaloriasNuevas(r.cal_nueva);
--      guardarChequeo(r, laFoto);
--
--  y dentro de `guardarChequeo`, `cal_antes` se leía de las metas con
--  un `datosDeLaSemana().meta_cal`. Para entonces las metas ya estaban
--  cambiadas, así que la columna «de dónde venía» guardaba a dónde
--  acababa de llegar.
--
--  La app ya no lo hace: desde hoy `cal_antes` sale de la misma foto
--  que lleva `meta_p/c/g`, tomada antes de hablar con el modelo. Esta
--  migración arregla las filas que ya estaban escritas.
--
--  QUÉ SE ESCRIBIÓ Y QUÉ ERA. Solo las semanas que ajustaron: en las
--  que no cambian nada, antes y después son lo mismo y la columna
--  quedó bien.
--
--      semana        guardado         de verdad
--      2026-09-01    2253 -> 2250     2451 -> 2250    (-201, no -3)
--      2026-09-15    2100 -> 2100     2253 -> 2100    (-153, no  0)
--      2026-09-29    2001 -> 2000     2100 -> 2000    (-100, no -1)
--      2026-10-13    1848 -> 1850     2001 -> 1850    (-151, no +2)
--      2026-10-20    1947 -> 1950     1848 -> 1950    (+99,  no +3)
--      2026-11-24    2046 -> 2047     1947 -> 2047    (+99,  no +1)
--
--  NO SE INVENTA NADA. El valor bueno está en la propia fila: son sus
--  `meta_p`, `meta_c` y `meta_g`, que son las metas de la semana que se
--  cerró y se guardaron ANTES de aplicar el cambio. La cuenta es la
--  misma que hace la app, 4/4/9.
--
--  POR QUÉ IMPORTA Y NO ES COSMÉTICO. Dos sitios lo leen:
--
--   · La tarjeta de «Mis semanas» pinta `cal_antes` como la meta de esa
--     semana, al lado de unos macros que suman otra cosa. En la pantalla
--     del 24 de noviembre: «Calorías 1958 / 2046» con macros de 1947.
--   · Y el cierre del lunes se lo manda al modelo bajo el rótulo
--     «AJUSTES QUE YA SE LE HICIERON: de X a Y». Con esto, el modelo
--     leía que cada escalón había movido tres calorías y decidía el
--     siguiente sobre esa base.
--
--  SOLO DONDE HAY CON QUÉ. Las filas sin `meta_p/c/g` —las de agosto,
--  anteriores a que la foto se guardara— se quedan como están: no hay
--  de dónde sacar el número bueno y escribir una estimación en una
--  columna de historial es peor que dejar lo que hay.
--
--  Y SOLO SI NO CUADRA YA. El `where` compara: una fila correcta no se
--  toca, y volver a correr esto no cambia nada.
-- =====================================================================

update public.chequeos_semanales
   set cal_antes = round(meta_p * 4 + meta_c * 4 + meta_g * 9)
 where ajusto = true
   and meta_p is not null
   and meta_c is not null
   and meta_g is not null
   and cal_antes is distinct from round(meta_p * 4 + meta_c * 4 + meta_g * 9);


-- ---------------------------------------------------------------------
--  Comprobación
--
--    select semana, cal_antes, cal_despues,
--           round(meta_p*4 + meta_c*4 + meta_g*9) as segun_sus_metas
--      from public.chequeos_semanales
--     where ajusto and meta_p is not null
--     order by semana;
--
--  Las dos últimas columnas tienen que coincidir en todas las filas.
-- ---------------------------------------------------------------------


-- ============================ 0084_los_gramos_a_mano.sql ============================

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


-- ============================ 0085_un_dia_a_medias_tampoco_en_la_ficha.sql ============================

-- Esta migración se escribió y se aplicó como 0079 y se renumeró a 0085.
-- Iba segunda con ese número: ya había una 0079 —«el plan sabe para cuánto
-- se escribió»— y esta se escribió sin verla, copiando el cuerpo de
-- `plan_metricas` de la 0078. Copiar «la anterior» cuando la anterior no es
-- la última le quita a la función lo que le añadieron en medio, y eso fue
-- lo que pasó: se cayó `'cal_objetivo', pl.cal_objetivo` y la ficha dejó de
-- avisar de que el plan se había quedado viejo. Lo repone la 0086.
--
-- El número nuevo es el de verdad: se aplicó después de la 0084.

-- 0079 — Un dia a medias no es un dia, tampoco en la ficha
--
--  La ficha que ve el entrenador decia que su papa come 1.042 calorias al
--  dia. Come 1.542.
--
--  `cal_dia_7` y `cal_dia_30` promedian sobre TODO dia con un apunte. La
--  mitad de los dias apuntados de su papa son dias en que solo apunto algo
--  suelto antes de que se le olvidara, y esos entraban como dias de
--  trescientas calorias.
--
--  Y eso no es un numero feo: es el numero que se mira para decidir si
--  subirle o bajarle la comida a alguien. Un 1.042 pide a gritos subirle
--  calorias a quien ya come 1.542.
--
--  MEDIDO EN SU BASE, treinta dias:
--
--      su papa     4 dias, 2 a medias    1.042  ->  1.542
--      su mama     6 dias, 2 a medias    1.163  ->  1.483
--      Ingrid      3 dias, 1 a medias      741  ->    856
--      el         27 dias, 1 a medias    1.964  ->  2.013
--
--  LA REGLA YA EXISTIA, PERO SOLO EN EL TELEFONO. El cierre del lunes tira
--  los dias por debajo de medio basal desde hace tiempo -`sueloDeDiaCreible`
--  en la app-, y hoy tambien lo hacen el resumen de las cuatro semanas
--  anteriores, los huecos del plan y la reconstruccion de las semanas
--  viejas. El servidor era el unico que contaba a su manera.
--
--  Asi que aqui se calcula el MISMO suelo: Mifflin-St Jeor partido por dos,
--  con el peso, la altura, la edad y el sexo del perfil. Es la misma formula
--  que usa `gastoEstimado` en la app.
--
--  SIN PERFIL COMPLETO, EL SUELO ES CERO y no se tira nada. Es lo mismo que
--  hace el telefono: sin basal no hay con que juzgar, y es mejor una media
--  floja que una media inventada.
--
--  Y LOS DIAS SE CUENTAN IGUAL QUE SE PROMEDIAN. Dejar `dias_7` contando
--  cuatro mientras la media se saca de dos es peor que cualquiera de las
--  dos cifras por separado: no hay forma de leer «4 dias - 1.542 al dia»
--  sin equivocarse.
--
--  Lo unico que NO se filtra es `ultimo`: «cuando apunto por ultima vez» es
--  cuando abrio la app, aunque solo apuntara el cafe. Esa pregunta es otra.

create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_tmb      numeric;
  v_suelo    numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  -- MEDIO BASAL: el suelo de lo que se cree que alguien comio en un dia.
  -- Mifflin-St Jeor, la misma formula que `gastoEstimado` en la app, y la
  -- misma mitad que `sueloDeDiaCreible`.
  --
  --  El `> 800` es el mismo cinturon que lleva el telefono: un basal
  --  absurdo -por un peso o una altura mal puestos- daria un suelo absurdo,
  --  y tirar dias buenos es peor que dejar entrar los malos.
  --  'm' es mujer: Mifflin resta 161 a una mujer y suma 5 a un hombre.
  --  Sin sexo no se adivina, porque entre las dos van 166 calorias.
  v_tmb := case
    when v_perfil.weight_kg is null or v_perfil.height_cm is null
      or v_perfil.age is null or v_perfil.sexo is null then 0
    else 10 * v_perfil.weight_kg
       + 6.25 * v_perfil.height_cm
       - 5 * v_perfil.age
       + case when v_perfil.sexo = 'm' then -161 else 5 end
  end;
  v_suelo := case when v_tmb > 800 then v_tmb / 2 else 0 end;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- SU CUERPO, PARA EL TOPE DE CORDURA ----
    --  No es adorno: son las entradas de Mifflin-St Jeor, y de ahi sale la
    --  estimacion contra la que se compara el gasto medido para decidir si
    --  creerselo. La formula NO se calcula aqui a proposito: vive en un
    --  solo sitio de la app y la ficha la llama pasandole esto.
    'cuerpo', jsonb_build_object(
      'peso',   v_perfil.weight_kg,
      'altura', v_perfil.height_cm,
      'edad',   v_perfil.age,
      'sexo',   v_perfil.sexo
    ),

    -- ---- LO QUE EL CIERRE DEL LUNES APRENDIO DE ELLA ----
    --  Lo escribe el modelo cada semana y hasta ahora lo leia solo el
    --  propio cierre. Su entrenador se encontraba decisiones tomadas sobre
    --  esta persona sin saber con que.
    'aprendido', v_perfil.aprendido_cierre,

    -- ---- SUS SEMANAS, LAS QUE SIRVEN PARA MEDIR ----
    --  Las cuatro cosas que pide la medicion y nada mas: lo que comio de
    --  media, su peso medio, cuantos dias apunto y cuantas veces se peso.
    --  El filtro de cuales cuentan —cinco dias, dos pesajes— NO se hace
    --  aqui: lo hace la app, con las mismas reglas que usa para las mias.
    --  Duplicarlo seria tener dos definiciones de «semana completa».
    --
    --  Dieciseis, que son cuatro meses. La medicion pondera por antiguedad
    --  y a las ocho semanas lo de atras ya pesa la mitad, asi que mas no
    --  afina; y esto viaja a la IA en un paquete que se corta a 6.000
    --  caracteres.
    'semanas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'semana',         x.semana,
               'media_cal',      x.media_cal,
               'peso_medio',     x.peso_medio,
               'dias_apuntados', x.dias_apuntados,
               'dias_con_peso',  x.dias_con_peso
             ) order by x.semana), '[]'::jsonb)
        from (select q.semana, q.media_cal, q.peso_medio,
                     q.dias_apuntados, q.dias_con_peso
                from public.chequeos_semanales q
               where q.user_id = p_cliente
                 and q.media_cal is not null
                 and q.peso_medio is not null
               order by q.semana desc
               limit 16) x
    ),

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Antes aqui iban «el ultimo contra el de
    -- hace 7» y «contra el de hace 30», que son DOS DIAS SUELTOS y por tanto
    -- el mismo problema con otro nombre. Ahora va la serie entera y la recta
    -- la hace la app, con el mismo codigo que usa en las pantallas de esa
    -- persona.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30),
        -- NOVENTA DIAS. Suficiente para ver una tendencia de verdad y para
        -- dibujarla, y poco para que esto siga siendo una respuesta pequena:
        -- quien se pesa a diario manda noventa pares de numeros.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'kg', w.weight_kg)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.log_date > v_hoy - 90
             and w.weight_kg is not null
        )
      )
    ),
    'cintura', (
      select jsonb_build_object(
        'cm',  (select w.cintura_cm from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        'dia', (select w.log_date   from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        -- UN ANO, y no noventa dias como el peso: la cintura se mide cada
        -- quince dias, asi que noventa dias son seis puntos y con seis
        -- puntos no se ve nada. Un ano son veinticuatro, que siguen siendo
        -- menos que un mes de pesajes.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'cm', w.cintura_cm)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.cintura_cm is not null
             and w.log_date > v_hoy - 365
        )
      )
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    'diario', (
      select jsonb_build_object(
        -- LOS DIAS QUE CUENTAN, que no son los dias que tienen algo. Un dia
        -- en que solo se apunto el desayuno no es un dia de 420 calorias:
        -- es un dia que no se apunto. `v_suelo` es medio basal.
        'dias_7', (
          select count(*)
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        'dias_30', (
          select count(*)
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        -- «Cuando apunto por ultima vez» SI cuenta el cafe suelto: esa
        -- pregunta es si abrio la app, no si comio.
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        -- La proteina se promedia sobre los MISMOS dias que las calorias.
        -- Filtrada por sus propios gramos saldria otra lista de dias, y
        -- entonces «2.013 cal con 145 g» serian dos semanas distintas.
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p,
                         sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),

    -- ---- EL VOLUMEN, QUE NO ESTABA ----
    --
    --  «Subio, mantuvo o bajo» es la pregunta que no se podia contestar
    --  desde aqui. Cada ventana contra la de antes: los ultimos 7 dias
    --  contra los 7 anteriores, y los 30 contra los 30 anteriores.
    --
    --  VA EN SU PROPIA CONSULTA y limitada a 60 dias. La de arriba recorre
    --  las sesiones de siempre para sacar `ultima`, y abrirle a cada una el
    --  jsonb de sus series seria pagar un recorrido entero del historial por
    --  cuatro numeros de los ultimos dos meses.
    --
    --  Kilos y repeticiones sin peso SEPARADOS, como en la app. Quien pasa
    --  de press de banca a dominadas no se derrumbo un 98 %.
    'volumen', (
      select jsonb_build_object(
        'kg_7',       coalesce(sum(kg)     filter (where reciente), 0),
        'kg_7_antes', coalesce(sum(kg)     filter (where previa7),  0),
        'kg_30',      coalesce(sum(kg)     filter (where mes),      0),
        'kg_30_antes',coalesce(sum(kg)     filter (where mes_antes),0),
        'libres_7',       coalesce(sum(libres) filter (where reciente), 0),
        'libres_7_antes', coalesce(sum(libres) filter (where previa7),  0),
        'libres_30',      coalesce(sum(libres) filter (where mes),      0),
        'libres_30_antes',coalesce(sum(libres) filter (where mes_antes),0)
      )
      from (
        select (public.volumen_de_sesion(s.exercises, s.total_volume)->>'kg')::numeric     as kg,
               (public.volumen_de_sesion(s.exercises, s.total_volume)->>'libres')::numeric as libres,
               s.session_date >  v_hoy - 7                                 as reciente,
               s.session_date <= v_hoy - 7  and s.session_date > v_hoy - 14 as previa7,
               s.session_date >  v_hoy - 30                                as mes,
               s.session_date <= v_hoy - 30 and s.session_date > v_hoy - 60 as mes_antes
          from public.workout_sessions s
         where s.user_id = p_cliente
           and s.session_date > v_hoy - 60
      ) v
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo el RECUENTO. Ni rutas ni nada que permita mirarlas: esto lo lee
    -- un entrenador en una lista, y las fotos tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente, la ultima semana ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- LOS CIERRES DE SEMANA, CON SUS AJUSTES ----
    -- Esto es lo nuevo. Cada lunes la app le puede cambiar las calorias, y
    -- hasta ahora el entrenador no tenia forma de enterarse: veia a alguien
    -- comiendo distinto sin saber por que ni desde cuando.
    --
    -- Van los seis ultimos y no solo el ultimo: un ajuste suelto no dice
    -- nada, y lo que un entrenador necesita ver es la secuencia -«le
    -- subimos dos semanas seguidas por hambre y siguio subiendo»-.
    'chequeos', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'semana',      x.semana,
                 'hambre',      x.hambre,
                 'energia',     x.energia,
                 'sueno',       x.sueno,
                 'nota',        x.nota,
                 'ajusto',      x.ajusto,
                 'motivo',      x.motivo,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues
               ) order by x.semana desc
             ), '[]'::jsonb)
        from (select q.semana, q.hambre, q.energia, q.sueno, q.nota,
                     q.ajusto, q.motivo, q.cal_antes, q.cal_despues
                from public.chequeos_semanales q
               where q.user_id = p_cliente
               order by q.semana desc
               limit 6) x
    ),

    -- ---- Su plan ----
    -- ---- LOS AJUSTES A MANO ----
    -- Esto es lo nuevo. Los del cierre de semana ya salian arriba, en
    -- `chequeos`. Faltaban los que hace una persona, y sin ellos la ficha
    -- contaba media historia: se veian unas calorias que nadie habia
    -- decidido, porque quien las decidio fue el entrenador un miercoles.
    --
    -- Van juntos a proposito: unas calorias tienen UNA historia, no una de
    -- la maquina y otra de las personas que hay que juntar de cabeza.
    'ajustes_mano', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'cuando',      x.creado_en,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues,
                 'motivo',      x.motivo,
                 -- El nombre de quien lo hizo, no su id: esto lo lee una
                 -- persona en una lista, no un programa.
                 'quien',       coalesce(q.full_name, 'alguien')
               ) order by x.creado_en desc), '[]'::jsonb)
        from (select a.* from public.ajustes_calorias a
               where a.cliente_id = p_cliente
               order by a.creado_en desc limit 6) x
        left join public.profiles q on q.id = x.hecho_por
    ),

    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;



-- ============================ 0086_la_ficha_vuelve_a_avisar_del_plan_viejo.sql ============================

-- La ficha dejó de avisar de que el plan se quedó viejo, y fue al arreglar
-- otra cosa.
--
-- LO QUE PASÓ, QUE ES LO QUE HAY QUE NO REPETIR. La 0079 «el plan sabe para
-- cuánto se escribió» le añadió a `plan_metricas` una línea:
-- `'cal_objetivo', pl.cal_objetivo`. Al día siguiente, para meterle a esa
-- MISMA función el suelo del día creíble, se copió su cuerpo entero de la
-- 0078 —la anterior— y se volvió a crear con `create or replace`.
--
-- Nadie borró nada. La función se reescribió desde una copia que no tenía
-- esa línea, y en Postgres eso es lo mismo que borrarla. La columna
-- `cal_objetivo` siguió ahí, llenándose a cada plan; lo que se perdió fue
-- el único sitio que la leía para la ficha.
--
-- Y SALIÓ CON DOS NÚMEROS 0079: dos archivos con el mismo número, y el
-- segundo escrito sin ver el primero. Rehacer una función copiando «la
-- anterior» funciona mientras la anterior sea de verdad la última. La
-- repetida ya se renumeró a 0085, que es cuando se aplicó de verdad.
--
-- Así que esta se escribe desde la ÚLTIMA, con las dos cosas dentro: el
-- suelo del día creíble y el para-cuántas-calorías-se-escribió. Lo que se
-- comprueba al terminar no es que la línea esté en el archivo, sino que
-- esté en la función que vive en la base.

create or replace function public.plan_metricas(p_cliente uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_perfil   public.profiles%rowtype;
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_meta_cal numeric;
  v_tmb      numeric;
  v_suelo    numeric;
  v_out      jsonb;
begin
  -- LA COMPROBACION QUE SOSTIENE TODO. Es security definer: sin esto,
  -- cualquiera leeria el peso y la comida de cualquiera con solo su id.
  if not public.puede_ver(p_cliente) then
    raise exception 'No puedes ver a esa persona';
  end if;

  select * into v_perfil from public.profiles where id = p_cliente;
  if not found then
    raise exception 'No existe esa persona';
  end if;

  v_meta_cal := v_perfil.goal_protein_g * 4
              + v_perfil.goal_carbs_g   * 4
              + v_perfil.goal_fat_g     * 9;

  -- MEDIO BASAL: el suelo de lo que se cree que alguien comio en un dia.
  -- Mifflin-St Jeor, la misma formula que `gastoEstimado` en la app, y la
  -- misma mitad que `sueloDeDiaCreible`.
  --
  --  El `> 800` es el mismo cinturon que lleva el telefono: un basal
  --  absurdo -por un peso o una altura mal puestos- daria un suelo absurdo,
  --  y tirar dias buenos es peor que dejar entrar los malos.
  --  'm' es mujer: Mifflin resta 161 a una mujer y suma 5 a un hombre.
  --  Sin sexo no se adivina, porque entre las dos van 166 calorias.
  v_tmb := case
    when v_perfil.weight_kg is null or v_perfil.height_cm is null
      or v_perfil.age is null or v_perfil.sexo is null then 0
    else 10 * v_perfil.weight_kg
       + 6.25 * v_perfil.height_cm
       - 5 * v_perfil.age
       + case when v_perfil.sexo = 'm' then -161 else 5 end
  end;
  v_suelo := case when v_tmb > 800 then v_tmb / 2 else 0 end;

  select jsonb_build_object(

    'nombre',    coalesce(v_perfil.full_name, ''),
    'objetivo',  coalesce(v_perfil.goal, ''),
    'meta_cal',  round(v_meta_cal),
    'meta_p',    v_perfil.goal_protein_g,
    'meta_c',    v_perfil.goal_carbs_g,
    'meta_g',    v_perfil.goal_fat_g,
    'dias_entreno',  v_perfil.dias_entreno,
    'meta_cardio',   v_perfil.cardio_goal_min,

    -- ---- SU CUERPO, PARA EL TOPE DE CORDURA ----
    --  No es adorno: son las entradas de Mifflin-St Jeor, y de ahi sale la
    --  estimacion contra la que se compara el gasto medido para decidir si
    --  creerselo. La formula NO se calcula aqui a proposito: vive en un
    --  solo sitio de la app y la ficha la llama pasandole esto.
    'cuerpo', jsonb_build_object(
      'peso',   v_perfil.weight_kg,
      'altura', v_perfil.height_cm,
      'edad',   v_perfil.age,
      'sexo',   v_perfil.sexo
    ),

    -- ---- LO QUE EL CIERRE DEL LUNES APRENDIO DE ELLA ----
    --  Lo escribe el modelo cada semana y hasta ahora lo leia solo el
    --  propio cierre. Su entrenador se encontraba decisiones tomadas sobre
    --  esta persona sin saber con que.
    'aprendido', v_perfil.aprendido_cierre,

    -- ---- SUS SEMANAS, LAS QUE SIRVEN PARA MEDIR ----
    --  Las cuatro cosas que pide la medicion y nada mas: lo que comio de
    --  media, su peso medio, cuantos dias apunto y cuantas veces se peso.
    --  El filtro de cuales cuentan —cinco dias, dos pesajes— NO se hace
    --  aqui: lo hace la app, con las mismas reglas que usa para las mias.
    --  Duplicarlo seria tener dos definiciones de «semana completa».
    --
    --  Dieciseis, que son cuatro meses. La medicion pondera por antiguedad
    --  y a las ocho semanas lo de atras ya pesa la mitad, asi que mas no
    --  afina; y esto viaja a la IA en un paquete que se corta a 6.000
    --  caracteres.
    'semanas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'semana',         x.semana,
               'media_cal',      x.media_cal,
               'peso_medio',     x.peso_medio,
               'dias_apuntados', x.dias_apuntados,
               'dias_con_peso',  x.dias_con_peso
             ) order by x.semana), '[]'::jsonb)
        from (select q.semana, q.media_cal, q.peso_medio,
                     q.dias_apuntados, q.dias_con_peso
                from public.chequeos_semanales q
               where q.user_id = p_cliente
                 and q.media_cal is not null
                 and q.peso_medio is not null
               order by q.semana desc
               limit 16) x
    ),

    -- ---- Peso y cintura ----
    -- El peso de un dia suelto no dice nada: la gente amanece con dos kilos
    -- de diferencia por agua y sal. Antes aqui iban «el ultimo contra el de
    -- hace 7» y «contra el de hace 30», que son DOS DIAS SUELTOS y por tanto
    -- el mismo problema con otro nombre. Ahora va la serie entera y la recta
    -- la hace la app, con el mismo codigo que usa en las pantallas de esa
    -- persona.
    'peso', (
      select jsonb_build_object(
        'ultimo',      (select w.weight_kg from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'ultimo_dia',  (select w.log_date  from public.weight_logs w
                         where w.user_id = p_cliente
                         order by w.log_date desc limit 1),
        'apuntes_30',  (select count(*) from public.weight_logs w
                         where w.user_id = p_cliente
                           and w.log_date > v_hoy - 30),
        -- NOVENTA DIAS. Suficiente para ver una tendencia de verdad y para
        -- dibujarla, y poco para que esto siga siendo una respuesta pequena:
        -- quien se pesa a diario manda noventa pares de numeros.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'kg', w.weight_kg)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.log_date > v_hoy - 90
             and w.weight_kg is not null
        )
      )
    ),
    'cintura', (
      select jsonb_build_object(
        'cm',  (select w.cintura_cm from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        'dia', (select w.log_date   from public.weight_logs w
                 where w.user_id = p_cliente and w.cintura_cm is not null
                 order by w.log_date desc limit 1),
        -- UN ANO, y no noventa dias como el peso: la cintura se mide cada
        -- quince dias, asi que noventa dias son seis puntos y con seis
        -- puntos no se ve nada. Un ano son veinticuatro, que siguen siendo
        -- menos que un mes de pesajes.
        'serie', (
          select coalesce(jsonb_agg(jsonb_build_object('d', w.log_date, 'cm', w.cintura_cm)
                                    order by w.log_date), '[]'::jsonb)
            from public.weight_logs w
           where w.user_id = p_cliente
             and w.cintura_cm is not null
             and w.log_date > v_hoy - 365
        )
      )
    ),

    -- ---- Adherencia: apuntar es la senal mas honesta que hay ----
    'diario', (
      select jsonb_build_object(
        -- LOS DIAS QUE CUENTAN, que no son los dias que tienen algo. Un dia
        -- en que solo se apunto el desayuno no es un dia de 420 calorias:
        -- es un dia que no se apunto. `v_suelo` es medio basal.
        'dias_7', (
          select count(*)
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        'dias_30', (
          select count(*)
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        -- «Cuando apunto por ultima vez» SI cuenta el cafe suelto: esa
        -- pregunta es si abrio la app, no si comio.
        'ultimo',   max(d.entry_date),
        -- Media por DIA APUNTADO, no por dia del calendario: dividir entre 7
        -- cuando solo apunto dos dias da una media falsa de la mitad.
        'cal_dia_7', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        'cal_dia_30', (
          select round(avg(t.cal))
            from (select d2.entry_date, sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 30
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        ),
        -- La proteina se promedia sobre los MISMOS dias que las calorias.
        -- Filtrada por sus propios gramos saldria otra lista de dias, y
        -- entonces «2.013 cal con 145 g» serian dos semanas distintas.
        'prot_dia_7', (
          select round(avg(t.p))
            from (select d2.entry_date, sum(d2.protein_g) as p,
                         sum(d2.calories) as cal
                    from public.diary_entries d2
                   where d2.user_id = p_cliente
                     and d2.entry_date > v_hoy - 7
                   group by d2.entry_date) t
           where t.cal >= v_suelo
        )
      )
      from public.diary_entries d
     where d.user_id = p_cliente
    ),

    -- ---- Entrenamiento ----
    'entreno', (
      select jsonb_build_object(
        'sesiones_7',  count(*) filter (where s.session_date > v_hoy - 7),
        'sesiones_30', count(*) filter (where s.session_date > v_hoy - 30),
        'ultima',      max(s.session_date)
      )
      from public.workout_sessions s
     where s.user_id = p_cliente
    ),

    -- ---- EL VOLUMEN, QUE NO ESTABA ----
    --
    --  «Subio, mantuvo o bajo» es la pregunta que no se podia contestar
    --  desde aqui. Cada ventana contra la de antes: los ultimos 7 dias
    --  contra los 7 anteriores, y los 30 contra los 30 anteriores.
    --
    --  VA EN SU PROPIA CONSULTA y limitada a 60 dias. La de arriba recorre
    --  las sesiones de siempre para sacar `ultima`, y abrirle a cada una el
    --  jsonb de sus series seria pagar un recorrido entero del historial por
    --  cuatro numeros de los ultimos dos meses.
    --
    --  Kilos y repeticiones sin peso SEPARADOS, como en la app. Quien pasa
    --  de press de banca a dominadas no se derrumbo un 98 %.
    'volumen', (
      select jsonb_build_object(
        'kg_7',       coalesce(sum(kg)     filter (where reciente), 0),
        'kg_7_antes', coalesce(sum(kg)     filter (where previa7),  0),
        'kg_30',      coalesce(sum(kg)     filter (where mes),      0),
        'kg_30_antes',coalesce(sum(kg)     filter (where mes_antes),0),
        'libres_7',       coalesce(sum(libres) filter (where reciente), 0),
        'libres_7_antes', coalesce(sum(libres) filter (where previa7),  0),
        'libres_30',      coalesce(sum(libres) filter (where mes),      0),
        'libres_30_antes',coalesce(sum(libres) filter (where mes_antes),0)
      )
      from (
        select (public.volumen_de_sesion(s.exercises, s.total_volume)->>'kg')::numeric     as kg,
               (public.volumen_de_sesion(s.exercises, s.total_volume)->>'libres')::numeric as libres,
               s.session_date >  v_hoy - 7                                 as reciente,
               s.session_date <= v_hoy - 7  and s.session_date > v_hoy - 14 as previa7,
               s.session_date >  v_hoy - 30                                as mes,
               s.session_date <= v_hoy - 30 and s.session_date > v_hoy - 60 as mes_antes
          from public.workout_sessions s
         where s.user_id = p_cliente
           and s.session_date > v_hoy - 60
      ) v
    ),
    'cardio', (
      select jsonb_build_object(
        'min_7',  coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 7), 0),
        'min_30', coalesce(sum(c.minutes) filter (where c.log_date > v_hoy - 30), 0)
      )
      from public.cardio_logs c
     where c.user_id = p_cliente
    ),

    -- ---- Fotos ----
    -- Solo el RECUENTO. Ni rutas ni nada que permita mirarlas: esto lo lee
    -- un entrenador en una lista, y las fotos tienen su propio permiso.
    'fotos', (
      select jsonb_build_object(
        'semanas_completas_90', count(*) filter (where t.n >= 4),
        'ultima_semana',        max(t.week_key) filter (where t.n >= 4)
      )
      from (select f.week_key, count(*) as n
              from public.progress_photos f
             where f.user_id = p_cliente and f.archivado_en is null
               and f.taken_at > now() - interval '90 days'
             group by f.week_key) t
    ),

    -- ---- Como se siente, la ultima semana ----
    'chequeo', (
      select jsonb_build_object(
        'semana', q.semana, 'hambre', q.hambre,
        'energia', q.energia, 'sueno', q.sueno, 'nota', q.nota
      )
      from public.chequeos_semanales q
     where q.user_id = p_cliente
     order by q.semana desc limit 1
    ),

    -- ---- LOS CIERRES DE SEMANA, CON SUS AJUSTES ----
    -- Esto es lo nuevo. Cada lunes la app le puede cambiar las calorias, y
    -- hasta ahora el entrenador no tenia forma de enterarse: veia a alguien
    -- comiendo distinto sin saber por que ni desde cuando.
    --
    -- Van los seis ultimos y no solo el ultimo: un ajuste suelto no dice
    -- nada, y lo que un entrenador necesita ver es la secuencia -«le
    -- subimos dos semanas seguidas por hambre y siguio subiendo»-.
    'chequeos', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'semana',      x.semana,
                 'hambre',      x.hambre,
                 'energia',     x.energia,
                 'sueno',       x.sueno,
                 'nota',        x.nota,
                 'ajusto',      x.ajusto,
                 'motivo',      x.motivo,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues
               ) order by x.semana desc
             ), '[]'::jsonb)
        from (select q.semana, q.hambre, q.energia, q.sueno, q.nota,
                     q.ajusto, q.motivo, q.cal_antes, q.cal_despues
                from public.chequeos_semanales q
               where q.user_id = p_cliente
               order by q.semana desc
               limit 6) x
    ),

    -- ---- Su plan ----
    -- ---- LOS AJUSTES A MANO ----
    -- Esto es lo nuevo. Los del cierre de semana ya salian arriba, en
    -- `chequeos`. Faltaban los que hace una persona, y sin ellos la ficha
    -- contaba media historia: se veian unas calorias que nadie habia
    -- decidido, porque quien las decidio fue el entrenador un miercoles.
    --
    -- Van juntos a proposito: unas calorias tienen UNA historia, no una de
    -- la maquina y otra de las personas que hay que juntar de cabeza.
    'ajustes_mano', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'cuando',      x.creado_en,
                 'cal_antes',   x.cal_antes,
                 'cal_despues', x.cal_despues,
                 'motivo',      x.motivo,
                 -- El nombre de quien lo hizo, no su id: esto lo lee una
                 -- persona en una lista, no un programa.
                 'quien',       coalesce(q.full_name, 'alguien')
               ) order by x.creado_en desc), '[]'::jsonb)
        from (select a.* from public.ajustes_calorias a
               where a.cliente_id = p_cliente
               order by a.creado_en desc limit 6) x
        left join public.profiles q on q.id = x.hecho_por
    ),

    'plan', (
      select jsonb_build_object(
        'nombre',  pl.nombre,
        'comidas', jsonb_array_length(pl.comidas),
        'desde',   pl.created_at,
        -- PARA CUÁNTAS CALORÍAS SE ESCRIBIÓ. Esta línea es la que se cayó.
        -- La ficha la compara con las que come hoy; sin ella, el aviso de
        -- «su plan se quedó viejo» no se pinta nunca, porque la condición
        -- que lo enciende pide los dos números y solo le llega uno.
        'cal_objetivo', pl.cal_objetivo
      )
      from public.planes pl
     where pl.user_id = p_cliente and pl.activo and pl.archivado_en is null
     limit 1
    )
  ) into v_out;

  return v_out;
end $$;

revoke execute on function public.plan_metricas(uuid) from public, anon;
grant  execute on function public.plan_metricas(uuid) to authenticated;



-- ============================ 0087_el_pan_dulce_y_el_gusto_del_snack.sql ============================

-- =====================================================================
--  0087 — El pan de dulce, y dos filas que mentían
--
--  Un plan que solo sabe a yogur y almendras se abandona a la tercera
--  semana, y un plan abandonado no adelgaza a nadie. El snack puede ser
--  un pan de dulce con café si se pone EN GRAMOS y se descuenta del
--  día. Pero para eso hay que saber qué pesa una concha, y el catálogo
--  no lo sabía.
--
--  TRES COSAS, Y LA PRIMERA NO LA BUSCÁBAMOS.
--
--  1. DOS FILAS ESTABAN MAL, y mal de la peor manera: sus macros
--     cuadran con sus calorías —desvío 0%—, así que ninguna
--     comprobación interna las ve. Están mal de ESCALA.
--
--       Conchas Tía Rosa        198.4 kcal/100 g   (la etiqueta: 386)
--       Galletas Sponch         57.0 kcal/100 g    (la etiqueta: 380)
--
--     La concha vale casi el DOBLE de lo que decía. Quien apuntaba una
--     concha de 100 g se guardaba 188 calorías sin enterarse. El Sponch
--     es peor en proporción: 57 kcal por cien gramos no lo cumple ni la
--     lechuga, y la harina sola ya son 364.
--
--     De dónde salen los buenos: de la etiqueta del producto, cruzada
--     contra la suma de sus propios macros. Donde la fuente se
--     contradecía —el Sponch aparece con 380 y con 500 y los mismos
--     macros— se toma el que CUADRA con sus macros (6.7·4 + 73.3·4 +
--     6.7·9 = 380), no el otro.
--
--  2. LOS QUE YA ESTABAN NO SABÍAN LO QUE PESAN. Dieciocho productos
--     en el catálogo y casi ninguno con `porcion_g`. Sin eso la IA no
--     puede escribir «una concha de 65 g»: solo sabe lo que valen cien
--     gramos de concha, que no es como se come el pan.
--
--  3. Y VEINTIUNO NUEVOS, los que se compran de verdad en México.
--
--  SOBRE LA PROCEDENCIA. El resto del catálogo viene de USDA SR Legacy
--  y lleva su `fdc_id`. Esto no: son productos comerciales mexicanos y
--  sus números vienen de la tabla nutrimental del empaque. Por eso van
--  con `fdc_id` nulo, que es la forma honesta de decir «esto no es
--  USDA». Cada uno se admitió solo si proteína·4 + carbos·4 + grasas·9
--  queda a menos del 12% de las calorías declaradas; los que no, se
--  quedaron fuera.
--
--  Depende de 0018 (la tabla) y de 0080 (el único por nombre).
-- =====================================================================


-- ---------------------------------------------------------------------
--  1. Las dos que mentían
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set kcal = 386.0, proteina = 10.1, carbos = 52.1, grasas = 15.2,
       categoria = 'panes', porcion = '1 concha', porcion_g = 65
 where nombre = 'Conchas Tía Rosa';

update public.alimentos_catalogo
   set kcal = 380.0, proteina = 6.7, carbos = 73.3, grasas = 6.7,
       categoria = 'panes', porcion = '1 galleta', porcion_g = 20
 where nombre = 'Galletas Sponch de marinela';


-- ---------------------------------------------------------------------
--  2. Lo que pesa una pieza
--
--  Solo donde la etiqueta da el peso. Donde no lo da, se queda sin
--  porción: inventarse el peso de la pieza es exactamente el fallo que
--  arregla el apartado 1.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo c
   set porcion = v.p, porcion_g = v.g, categoria = 'panes'
  from (values
    ('Barritas Marinela',              '1 barrita',  34),
    ('Bigotes de chocolate - Tia Rosa','1 pieza',    80),
    ('Dona de chocolate',              '1 dona',     60),
    ('Galleta chokis clásica - Gamesa','1 galleta',  13),
    ('Galletas Orejitas',              '1 oreja',    25),
    ('Gansito - marinela',             '1 gansito',  50),
    ('pinguinos marinela',             '1 pingüino', 40)
  ) as v(n, p, g)
 where c.nombre = v.n;


-- ---------------------------------------------------------------------
--  3. Los nuevos
--
--  `estado` es 'unico': un pan de dulce no se cocina en casa, se compra
--  hecho, así que crudo y cocido no son dos cosas distintas.
--
--  Donde el peso de la pieza no está claro en la etiqueta —Canelitas,
--  Doraditas, que vienen en paquete y la porción declarada son varias—
--  la porción va NULA a propósito. Por cien gramos sigue sirviendo, que
--  es como se apunta.
-- ---------------------------------------------------------------------
insert into public.alimentos_catalogo
  (nombre, categoria, estado, kcal, proteina, carbos, grasas, porcion, porcion_g)
values
  -- Pan de panadería y de caja
  ('Mantecada',                     'panes', 'unico', 398.0,  5.8, 46.2, 21.2, '1 mantecada', 52),
  ('Cuernito',                      'panes', 'unico', 347.0,  6.9, 39.3, 18.0, '1 cuernito',  75),
  ('Croissant de mantequilla',      'panes', 'unico', 402.0,  8.7, 42.9, 21.6, '1 pieza',     55),
  ('Donita espolvoreada',           'panes', 'unico', 411.0,  5.4, 54.1, 19.2, '1 donita',    18),
  ('Rol de canela',                 'panes', 'unico', 309.0,  5.9, 55.6,  7.3, '1 rol',       68),
  ('Panqué de chocolate',           'panes', 'unico', 381.0,  6.2, 46.9, 18.8, '1 rebanada',  32),
  ('Nito',                          'panes', 'unico', 403.0,  6.5, 58.1, 16.1, '1 nito',      62),
  ('Pastitas con mantequilla',      'panes', 'unico', 503.0,  4.8, 62.1, 26.2, '1 pieza',     54),

  -- Pastelitos
  ('Submarinos',                    'panes', 'unico', 370.0,  6.2, 53.0, 14.8, '1 submarino', 35),
  ('Choco Roles',                   'panes', 'unico', 358.0,  5.0, 57.5, 12.5, '1 pieza',     40),
  ('Pastelito de canela',           'panes', 'unico', 439.0,  5.0, 58.3, 20.6, '1 pastelito', 58),
  ('Mobi',                          'panes', 'unico', 419.0,  3.9, 68.0, 14.6, '1 pieza',     45),
  ('Rocko',                         'panes', 'unico', 417.0,  4.1, 68.9, 13.9, '1 pieza',     44),
  ('Tartinas',                      'panes', 'unico', 408.0,  3.9, 67.5, 13.6, '1 tartina',   33),

  -- Galletas
  ('Polvorones',                    'panes', 'unico', 498.0,  5.5, 67.6, 22.8, '1 polvorón',  19),
  ('Suavicremas',                   'panes', 'unico', 576.0,  8.0, 64.0, 32.0, '1 galleta',   13),
  ('Galletas Príncipe',             'panes', 'unico', 479.0,  5.3, 68.2, 20.6, '1 galleta',   11),
  ('Triki Trakes',                  'panes', 'unico', 504.0,  4.5, 70.0, 22.9, '1 galleta',   10),
  ('Galletas Emperador chocolate',  'panes', 'unico', 473.0,  6.7, 66.7, 20.0, '1 galleta',   15),
  ('Canelitas',                     'panes', 'unico', 466.0,  5.9, 72.6, 16.9, null,        null),
  ('Doraditas Tía Rosa',            'panes', 'unico', 509.0,  5.1, 63.3, 26.2, null,        null),

  -- Y el gusto que pidió por su nombre: la barra de 70 g, 24 cuadritos.
  -- Cuatro cuadritos son 12 g y unas 63 calorías: eso entra en
  -- cualquier día sin despeinarlo.
  ('Chocolate amargo 70% cacao',    'azucares', 'unico', 523.0, 9.0, 35.0, 39.0, '4 cuadritos', 12)
on conflict (nombre, estado) do update
   set kcal      = excluded.kcal,
       proteina  = excluded.proteina,
       carbos    = excluded.carbos,
       grasas    = excluded.grasas,
       categoria = excluded.categoria,
       porcion   = excluded.porcion,
       porcion_g = excluded.porcion_g,
       activo    = true;


-- ---------------------------------------------------------------------
--  4. Que se encuentren como se llaman en la calle
-- ---------------------------------------------------------------------
insert into public.alimentos_sinonimos (alimento_id, termino)
select c.id, v.s
  from (values
    ('Conchas Tía Rosa',           'concha'),
    ('Conchas Tía Rosa',           'pan de dulce'),
    ('Donita espolvoreada',        'dona'),
    ('Cuernito',                   'cuerno'),
    ('Rol de canela',              'rol'),
    ('Chocolate amargo 70% cacao', 'chocolate oscuro'),
    ('Chocolate amargo 70% cacao', 'lancelot'),
    ('Galletas Emperador chocolate','emperador'),
    ('Galletas Príncipe',          'principe'),
    ('Nito',                       'bizcocho de chocolate')
  ) as v(n, s)
  join public.alimentos_catalogo c on c.nombre = v.n
 where not exists (
   select 1 from public.alimentos_sinonimos s2
    where s2.alimento_id = c.id and s2.termino = v.s);


-- ---------------------------------------------------------------------
--  5. Que se vea que quedó
-- ---------------------------------------------------------------------
select
  (select count(*) from public.alimentos_catalogo
    where categoria = 'panes' and activo)                           as panes_ahora,
  (select count(*) from public.alimentos_catalogo
    where categoria = 'panes' and activo and porcion_g is not null) as con_peso_de_pieza,
  (select kcal from public.alimentos_catalogo
    where nombre = 'Conchas Tía Rosa')                              as concha_arreglada,
  (select kcal from public.alimentos_catalogo
    where nombre = 'Galletas Sponch de marinela')                   as sponch_arreglado,
  -- NINGUNO CON LOS MACROS PELEADOS CON SUS CALORÍAS, pero la cuenta
  -- hay que hacerla bien o acusa a quien no debe:
  --
  --   EL ALCOHOL son 7 kcal/g y no es proteína, carbo ni grasa. Un
  --   caballito de mezcal son 231 kcal con los tres macros a cero, y
  --   eso es CORRECTO: lleva su columna `alcohol` desde la 0075.
  --
  --   LA FIBRA. En verdura, fruta y legumbre los carbos declarados la
  --   llevan dentro y las calorías no, así que la suma siempre sale
  --   alta. La espinaca dice 23 y suma 30, y las dos cosas están bien.
  --
  -- Sin estas dos salvedades salían 55 acusados y ninguno culpable, y
  -- una lista así se mira una vez y no se vuelve a mirar.
  (select count(*) from public.alimentos_catalogo
    where activo and kcal > 0
      and categoria not in ('verduras','frutas','legumbres','bebidas','condimentos')
      and abs((proteina*4 + carbos*4 + grasas*9 + coalesce(alcohol,0)*7) - kcal)
          / kcal > 0.12) as siguen_sin_cuadrar;


-- ============================ 0088_las_fotos_y_la_app_cuentan_igual.sql ============================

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


-- ============================ 0089_sin_pesarse_no_se_esta_estancado.sql ============================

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


-- ============================ 0090_avisos_en_el_telefono.sql ============================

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


-- ============================ 0091_la_ia_se_pausa_sola.sql ============================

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


-- ============================ 0092_los_codigos_de_barras_en_la_cuenta.sql ============================

-- =====================================================================
--  0092 - Los codigos de barras se guardan en la cuenta
-- =====================================================================
--
--  Que producto es cada codigo vivia solo en el telefono: al cambiarlo se
--  perdia, y lo que copiaba uno de la etiqueta tenia que copiarlo tambien
--  el de al lado.
--
--  SE COMPARTE EL PRODUCTO, NO QUIEN LO ESCANEO. A los de la misma
--  organizacion se les devuelve lo que dice la etiqueta, sin nombre ni
--  fecha; y la app lo ensena para revisarlo, no lo apunta sola.

create table if not exists public.codigos_barras (
  user_id   uuid not null references auth.users(id) on delete cascade,
  codigo    text not null check (codigo ~ '^[0-9]{8,14}$'),
  nombre    text not null check (length(btrim(nombre)) between 1 and 200),
  unidad    text not null check (unidad in ('Gramos','Pieza','Servicio','Taza','Cucharada','Onzas')),
  protein_g numeric(8,2) not null default 0 check (protein_g between 0 and 1000),
  carbs_g   numeric(8,2) not null default 0 check (carbs_g   between 0 and 1000),
  fat_g     numeric(8,2) not null default 0 check (fat_g     between 0 and 1000),
  alcohol_g numeric(8,2) not null default 0 check (alcohol_g between 0 and 1000),
  actualizado_en timestamptz not null default now(),
  primary key (user_id, codigo)
);
create index if not exists codigos_por_codigo on public.codigos_barras (codigo, actualizado_en desc);

alter table public.codigos_barras enable row level security;
revoke all on public.codigos_barras from public, anon, authenticated;
grant select on public.codigos_barras to authenticated;
drop policy if exists codigos_ver on public.codigos_barras;
create policy codigos_ver on public.codigos_barras for select to authenticated
  using (user_id = auth.uid());

create or replace function public.codigo_guardar(
  p_codigo text, p_nombre text, p_unidad text,
  p_p numeric, p_c numeric, p_g numeric, p_a numeric default 0)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Sin sesion'; end if;
  insert into public.codigos_barras as k
    (user_id, codigo, nombre, unidad, protein_g, carbs_g, fat_g, alcohol_g)
  values (auth.uid(), p_codigo, btrim(p_nombre), p_unidad,
          coalesce(p_p, 0), coalesce(p_c, 0), coalesce(p_g, 0), coalesce(p_a, 0))
  on conflict (user_id, codigo) do update
    set nombre = excluded.nombre, unidad = excluded.unidad,
        protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
        fat_g = excluded.fat_g, alcohol_g = excluded.alcohol_g,
        actualizado_en = now();
end $$;

-- El tuyo manda; si no, el mas reciente de tu organizacion. Lo que lleva
-- alcohol no se pasa a otros: el formulario no tiene casilla para el, y se
-- guardaria con menos calorias de las que tiene.
create or replace function public.codigo_buscar(p_codigo text)
returns table (nombre text, unidad text, protein_g numeric, carbs_g numeric, fat_g numeric, alcohol_g numeric, mio boolean)
language sql stable security definer set search_path = public, pg_temp
as $$
  select k.nombre, k.unidad, k.protein_g, k.carbs_g, k.fat_g, k.alcohol_g, k.user_id = auth.uid()
    from public.codigos_barras k
    join public.profiles p on p.id = k.user_id
   where k.codigo = p_codigo
     and auth.uid() is not null
     and (k.user_id = auth.uid() or (p.org_id = public.mi_org() and k.alcohol_g = 0))
   order by k.user_id = auth.uid() desc, k.actualizado_en desc
   limit 1
$$;

revoke execute on function public.codigo_guardar(text,text,text,numeric,numeric,numeric,numeric) from public, anon;
revoke execute on function public.codigo_buscar(text) from public, anon;
grant execute on function public.codigo_guardar(text,text,text,numeric,numeric,numeric,numeric) to authenticated;
grant execute on function public.codigo_buscar(text) to authenticated;


-- ---------------------------------------------------------------------
--  Nadie se cambia solo de organizacion
--
--  `org_id` esta en la fila propia, que cada quien puede editar. De el
--  depende lo que se comparte, asi que se protege como el rol y el nivel.
-- ---------------------------------------------------------------------
create or replace function public.bloquear_cambio_de_org()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.org_id is distinct from old.org_id
     and auth.uid() is not null and not public.es_super_admin() then
    raise exception 'Solo un super admin puede cambiar la organizacion';
  end if;
  return new;
end $$;
drop trigger if exists trg_bloquear_cambio_de_org on public.profiles;
create trigger trg_bloquear_cambio_de_org
  before update on public.profiles
  for each row execute function public.bloquear_cambio_de_org();
revoke execute on function public.bloquear_cambio_de_org() from public, anon, authenticated;


-- ============================ 0093_casa_y_gimnasio.sql ============================

-- =====================================================================
--  0093 - Una rutina para casa y otra para el gimnasio
-- =====================================================================
--
--  Quien se cambia de lugar por unos meses tenia que deshacer su rutina
--  para armar la otra. Cada dia dice ahora de donde es, y la app ensena
--  solo los del lugar elegido.
--
--  `lugar` vacio = la de siempre. No se rellena nada: cual de los dos
--  sitios era se sabe cuando la persona arma la otra.
--
--  `unidad` es solo como se ESCRIBE en ese dia. `exercise_sets.weight_kg`
--  y `workout_sessions` siguen en kilos: el historial es uno solo.

alter table public.routine_days
  add column if not exists lugar  text check (lugar in ('casa', 'gimnasio')),
  add column if not exists unidad text not null default 'kg' check (unidad in ('kg', 'lb'));
