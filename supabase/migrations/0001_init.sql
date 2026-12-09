-- Seintje: basisschema (stap 1 + voorbereiding stap 2)

create extension if not exists pg_trgm with schema extensions;

-- Ketens -------------------------------------------------------------------
create table public.chains (
  id text primary key,                         -- 'jumbo', 'ah', 'kruidvat'
  name text not null,
  kind text not null check (kind in ('supermarkt', 'drogist', 'lokaal')),
  active boolean not null default true,
  sort_order int not null default 100
);

insert into public.chains (id, name, kind, sort_order) values
  ('jumbo', 'Jumbo', 'supermarkt', 1),
  ('ah', 'Albert Heijn', 'supermarkt', 2),
  ('plus', 'PLUS', 'supermarkt', 3),
  ('lidl', 'Lidl', 'supermarkt', 4),
  ('aldi', 'ALDI', 'supermarkt', 5),
  ('dirk', 'Dirk', 'supermarkt', 6),
  ('spar', 'SPAR', 'supermarkt', 7),
  ('hoogvliet', 'Hoogvliet', 'supermarkt', 8),
  ('dekamarkt', 'DekaMarkt', 'supermarkt', 9),
  ('poiesz', 'Poiesz', 'supermarkt', 10),
  ('vomar', 'Vomar', 'supermarkt', 11),
  ('kruidvat', 'Kruidvat', 'drogist', 20),
  ('etos', 'Etos', 'drogist', 21);

-- Producten (catalogus) ------------------------------------------------------
create table public.products (
  id bigint generated always as identity primary key,
  chain_id text not null references public.chains(id),
  external_id text not null,
  name text not null,
  brand text,
  size_text text,
  size_value numeric,                           -- genormaliseerd: gram, milliliter of stuks
  size_unit text check (size_unit in ('g', 'ml', 'st')),
  price numeric(8,2),
  url text,
  image_url text,
  category text,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (chain_id, external_id)
);

create index products_name_trgm on public.products
  using gin (lower(name) extensions.gin_trgm_ops);
create index products_chain on public.products (chain_id) where active;

-- Profielen ----------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text,
  postcode text,
  notify_email boolean not null default true,
  whatsapp_phone text,
  notify_whatsapp boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.user_chains (
  user_id uuid not null references auth.users(id) on delete cascade,
  chain_id text not null references public.chains(id),
  primary key (user_id, chain_id)
);

-- Zoekwensen ---------------------------------------------------------------
create table public.wishes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('exact', 'soort')),
  product_id bigint references public.products(id) on delete set null,
  label text not null,                          -- wat de gebruiker ziet: "Douwe Egberts Lungo Decaf"
  query text,                                   -- zoektermen voor 'soort'
  brand text,
  exclude_terms text[] not null default '{}',
  max_unit_price numeric(8,2),                  -- per kg, liter of stuk
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now(),
  check (kind <> 'soort' or query is not null)
);
create index wishes_user on public.wishes (user_id);
create index wishes_product on public.wishes (product_id);

-- Aanbiedingen (stap 2) ----------------------------------------------------
create table public.promotions (
  id bigint generated always as identity primary key,
  chain_id text not null references public.chains(id),
  external_id text not null,
  product_id bigint references public.products(id) on delete set null,
  title text not null,
  promo_text text,                              -- "2 voor € 4,99", "1+1 gratis"
  promo_price numeric(8,2),                     -- totaalprijs van de actie
  quantity_required int not null default 1,
  unit_price numeric(8,3),                      -- effectieve prijs per verpakking
  regular_price numeric(8,2),
  starts_on date,
  ends_on date,
  requires_card boolean not null default false,
  app_only boolean not null default false,
  source_url text,
  fetched_at timestamptz not null default now(),
  unique (chain_id, external_id)
);
create index promotions_active on public.promotions (ends_on);
create index promotions_product on public.promotions (product_id);

create table public.matches (
  id bigint generated always as identity primary key,
  wish_id bigint not null references public.wishes(id) on delete cascade,
  promotion_id bigint not null references public.promotions(id) on delete cascade,
  score numeric not null,
  status text not null default 'ok' check (status in ('ok', 'twijfel', 'afgekeurd')),
  feedback text check (feedback in ('gekocht', 'klopt_niet', 'niet_meer')),
  created_at timestamptz not null default now(),
  unique (wish_id, promotion_id)
);
create index matches_promotion on public.matches (promotion_id);

create table public.notifications_sent (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  promotion_id bigint not null references public.promotions(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp')),
  sent_at timestamptz not null default now(),
  unique (user_id, promotion_id, channel)
);
create index notifications_promotion on public.notifications_sent (promotion_id);

-- Profiel automatisch aanmaken bij registratie ------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, first_name)
  values (new.id, new.raw_user_meta_data ->> 'first_name');
  -- standaard winkels voor Altena
  insert into public.user_chains (user_id, chain_id)
  select new.id, c from unnest(array['jumbo', 'ah', 'kruidvat', 'etos']) as c;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Zoeken -------------------------------------------------------------------
-- Alle woorden moeten voorkomen (substring, dus 'olie' vindt 'olijfolie').
-- Het langste woord gebruikt de trigram-index, de rest filtert daarna.
create function public.search_products(q text, chain_ids text[] default null, lim int default 20)
returns table (
  id bigint, chain_id text, name text, size_text text, price numeric,
  url text, image_url text
)
language sql stable set search_path = public, extensions as $$
  with words as (
    select w from regexp_split_to_table(lower(trim(q)), '\s+') as w where length(w) >= 2
  ),
  longest as (select w from words order by length(w) desc limit 1)
  select p.id, p.chain_id, p.name, p.size_text, p.price, p.url, p.image_url
  from public.products p
  where p.active
    and (chain_ids is null or p.chain_id = any(chain_ids))
    and lower(p.name) like '%' || (select w from longest) || '%'
    and not exists (select 1 from words where lower(p.name) not like '%' || words.w || '%')
  order by
    (lower(p.name) like lower(trim(q)) || '%') desc,
    similarity(lower(p.name), lower(trim(q))) desc,
    length(p.name)
  limit least(coalesce(lim, 20), 50);
$$;

-- Beveiliging (RLS) --------------------------------------------------------
alter table public.chains enable row level security;
alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.user_chains enable row level security;
alter table public.wishes enable row level security;
alter table public.promotions enable row level security;
alter table public.matches enable row level security;
alter table public.notifications_sent enable row level security;

create policy "ketens zijn openbaar" on public.chains for select using (true);
create policy "producten zijn openbaar" on public.products for select using (true);
create policy "aanbiedingen zijn openbaar" on public.promotions for select using (true);

create policy "eigen profiel lezen" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "eigen profiel wijzigen" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "eigen winkels lezen" on public.user_chains for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "eigen winkels toevoegen" on public.user_chains for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "eigen winkels verwijderen" on public.user_chains for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "eigen wensen lezen" on public.wishes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "eigen wensen toevoegen" on public.wishes for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "eigen wensen wijzigen" on public.wishes for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "eigen wensen verwijderen" on public.wishes for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "eigen matches lezen" on public.matches for select to authenticated
  using (exists (select 1 from public.wishes w where w.id = wish_id and w.user_id = (select auth.uid())));

create policy "eigen meldingen lezen" on public.notifications_sent for select to authenticated
  using ((select auth.uid()) = user_id);

revoke execute on function public.handle_new_user() from anon, authenticated, public;
