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
