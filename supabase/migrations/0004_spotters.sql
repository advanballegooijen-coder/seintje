-- Stap 3: spotters, foto's, stemmen en winkelprofielen

-- Rollen --------------------------------------------------------------------
alter table public.profiles
  add column role text not null default 'gebruiker' check (role in ('gebruiker', 'beheerder', 'ondernemer')),
  add column spotter_label text,                       -- "Ad uit Veen", "Kaasmarkt Andel"
  add column store_chain_id text references public.chains(id);  -- voor een ondernemer: zijn winkel

-- Wie beheerder wordt bij aanmelden (op e-mailadres)
create table public.app_admins (email text primary key);
alter table public.app_admins enable row level security;  -- geen policies: alleen de server
insert into public.app_admins (email) values ('info@faimmous.nl');

-- Lokale winkels krijgen een plaats
alter table public.chains add column town text;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare is_admin boolean;
begin
  select exists (select 1 from public.app_admins a where lower(a.email) = lower(new.email)) into is_admin;
  insert into public.profiles (id, first_name, role)
  values (new.id, new.raw_user_meta_data ->> 'first_name', case when is_admin then 'beheerder' else 'gebruiker' end);
  insert into public.user_chains (user_id, chain_id)
  select new.id, c from unnest(array['jumbo', 'ah', 'kruidvat', 'etos']) as c;
  return new;
end $$;

-- Gebruikers mogen hun eigen rol niet wijzigen
create or replace function public.protect_profile_role() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.role()) = 'authenticated' then
    new.role := old.role;
    new.store_chain_id := old.store_chain_id;
  end if;
  return new;
end $$;
create trigger protect_profile_role before update on public.profiles
  for each row execute function public.protect_profile_role();

-- Spots (een foto met daarin een of meer acties) -------------------------------
create table public.spots (
  id bigint generated always as identity primary key,
  spotter_id uuid not null references auth.users(id) on delete cascade,
  chain_id text not null references public.chains(id),
  image_path text not null,
  status text not null default 'nieuw' check (status in ('nieuw', 'voorstel', 'gepubliceerd', 'afgewezen', 'fout')),
  proposal jsonb,
  error text,
  created_at timestamptz not null default now()
);
create index spots_spotter on public.spots (spotter_id);
create index spots_chain on public.spots (chain_id);
alter table public.spots enable row level security;

create or replace function public.can_spot(p_chain_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and (p.role = 'beheerder' or (p.role = 'ondernemer' and p.store_chain_id = p_chain_id))
  )
$$;

create policy "eigen spots lezen" on public.spots for select to authenticated
  using ((select auth.uid()) = spotter_id);
create policy "spotten mag" on public.spots for insert to authenticated
  with check ((select auth.uid()) = spotter_id and public.can_spot(chain_id));
create policy "eigen spot afwijzen" on public.spots for update to authenticated
  using ((select auth.uid()) = spotter_id) with check ((select auth.uid()) = spotter_id);

-- Foto-opslag: privé, ieder in een eigen map
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('spots', 'spots', false, 8388608, array['image/jpeg', 'image/png', 'image/webp']);

create policy "spotfoto uploaden" on storage.objects for insert to authenticated
  with check (bucket_id = 'spots' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "eigen spotfoto lezen" on storage.objects for select to authenticated
  using (bucket_id = 'spots' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Aanbiedingen: herkomst en stemmen -------------------------------------------
alter table public.promotions
  add column source text not null default 'feed' check (source in ('feed', 'spot', 'winkel')),
  add column spot_id bigint references public.spots(id) on delete set null,
  add column spotter_label text,
  add column votes_up int not null default 0,
  add column votes_down int not null default 0,
  add column hidden boolean not null default false;
create index promotions_spot on public.promotions (spot_id);

create table public.promotion_votes (
  user_id uuid not null references auth.users(id) on delete cascade,
  promotion_id bigint not null references public.promotions(id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (user_id, promotion_id)
);
create index promotion_votes_promotion on public.promotion_votes (promotion_id);
alter table public.promotion_votes enable row level security;
create policy "eigen stemmen lezen" on public.promotion_votes for select to authenticated
  using ((select auth.uid()) = user_id);

-- Stemmen: 1 = klopt, -1 = klopt niet. Drie keer "klopt niet" verbergt de actie.
create or replace function public.vote_promotion(p_promotion_id bigint, p_vote smallint)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Niet ingelogd'; end if;
  if p_vote not in (-1, 1) then raise exception 'Ongeldige stem'; end if;
  insert into public.promotion_votes (user_id, promotion_id, vote) values (uid, p_promotion_id, p_vote)
  on conflict (user_id, promotion_id) do update set vote = excluded.vote, created_at = now();
  update public.promotions pr set
    votes_up = (select count(*) from public.promotion_votes v where v.promotion_id = pr.id and v.vote = 1),
    votes_down = (select count(*) from public.promotion_votes v where v.promotion_id = pr.id and v.vote = -1)
  where pr.id = p_promotion_id;
  update public.promotions set hidden = true where id = p_promotion_id and votes_down >= 3 and votes_down > votes_up;
end $$;

-- "Gekocht" registreren (voor de bespaarteller)
create or replace function public.mark_bought(p_match_id bigint, p_bought boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.matches m set feedback = case when p_bought then 'gekocht' else null end
  where m.id = p_match_id
    and exists (select 1 from public.wishes w where w.id = m.wish_id and w.user_id = (select auth.uid()));
end $$;

-- Een spot publiceren: de spotter keurt de herkende acties goed --------------------
-- p_items: [{ title, promo_text?, promo_price?, quantity_required?, regular_price?, ends_on?, starts_on? }]
create or replace function public.publish_spot(p_spot_id bigint, p_items jsonb)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  s public.spots;
  prof public.profiles;
  n integer := 0;
  item jsonb;
  pid bigint;
  qty int;
begin
  select * into s from public.spots where id = p_spot_id;
  if s.id is null or s.spotter_id <> (select auth.uid()) then raise exception 'Geen toegang'; end if;
  if not public.can_spot(s.chain_id) then raise exception 'Je mag voor deze winkel niet spotten'; end if;
  if s.status = 'gepubliceerd' then raise exception 'Al gepubliceerd'; end if;
  select * into prof from public.profiles where id = s.spotter_id;

  for item in select * from jsonb_array_elements(p_items) loop
    continue when coalesce(trim(item->>'title'), '') = '';
    qty := greatest(coalesce(nullif(item->>'quantity_required', '')::int, 1), 1);
    -- koppelen aan de catalogus als de naam goed lijkt
    select p.id into pid from public.products p
      where p.chain_id = s.chain_id and p.active
        and similarity(lower(p.name), lower(item->>'title')) > 0.45
      order by similarity(lower(p.name), lower(item->>'title')) desc limit 1;
    insert into public.promotions (
      chain_id, external_id, product_id, title, promo_text, promo_price, quantity_required, unit_price,
      regular_price, starts_on, ends_on, source, spot_id, spotter_label
    ) values (
      s.chain_id,
      'spot-' || s.id || '-' || n,
      pid,
      trim(item->>'title'),
      nullif(trim(item->>'promo_text'), ''),
      nullif(item->>'promo_price', '')::numeric,
      qty,
      round(nullif(item->>'promo_price', '')::numeric / qty, 3),
      nullif(item->>'regular_price', '')::numeric,
      coalesce(nullif(item->>'starts_on', '')::date, current_date),
      coalesce(nullif(item->>'ends_on', '')::date, current_date + 6),
      case when prof.role = 'ondernemer' then 'winkel' else 'spot' end,
      s.id,
      coalesce(prof.spotter_label, prof.first_name, 'Seintje')
    );
    n := n + 1;
    pid := null;
  end loop;

  update public.spots set status = 'gepubliceerd' where id = s.id;
  perform public.run_matcher();
  return n;
end $$;

-- Matcher: verborgen acties overslaan --------------------------------------------
create or replace function public.run_matcher()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare n integer;
begin
  with live as (
    select pr.*,
           coalesce(p.size_value, ps.size_value) as sv,
           coalesce(p.size_unit, ps.size_unit) as su
    from public.promotions pr
    left join public.products p on p.id = pr.product_id
    left join lateral public.parse_size(pr.title) ps on true
    where (pr.ends_on is null or pr.ends_on >= current_date)
      and (pr.starts_on is null or pr.starts_on <= current_date + 1)
      and not pr.requires_card and not pr.app_only and not pr.hidden
  ),
  cand as (
    select w.id as wish_id, w.max_unit_price, l.*, 1.0::numeric as score
    from public.wishes w
    join live l on l.product_id = w.product_id
    where w.kind = 'exact' and w.status = 'active'
    union all
    select w.id, w.max_unit_price, l.*, similarity(lower(l.title), w.query)::numeric
    from public.wishes w
    join live l on true
    where w.kind = 'soort' and w.status = 'active'
      and not exists (
        select 1 from regexp_split_to_table(w.query, '\s+') t
        where length(t) >= 2 and lower(l.title) not like '%' || t || '%')
      and not exists (
        select 1 from unnest(w.exclude_terms) e where lower(l.title) like '%' || lower(e) || '%')
  ),
  allowed as (
    select c.* from cand c
    join public.wishes w on w.id = c.wish_id
    join public.user_chains uc on uc.user_id = w.user_id and uc.chain_id = c.chain_id
  ),
  judged as (
    select wish_id, id as promotion_id, score,
      case
        when max_unit_price is null then 'ok'
        when public.per_unit(unit_price, sv, su) is null then 'twijfel'
        when public.per_unit(unit_price, sv, su) <= max_unit_price then 'ok'
        else null
      end as status
    from allowed
  )
  insert into public.matches (wish_id, promotion_id, score, status)
  select wish_id, promotion_id, round(score, 3), status from judged where status is not null
  on conflict (wish_id, promotion_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Mail: verborgen acties overslaan, spotter erbij ----------------------------------
drop function public.pending_digest();
create function public.pending_digest()
returns table (
  user_id uuid, email text, first_name text, wish_label text,
  promotion_id bigint, chain_name text, title text, promo_text text,
  promo_price numeric, quantity_required int, regular_price numeric,
  ends_on date, source_url text, source text, spotter_label text
)
language sql stable security definer set search_path = '' as $$
  select distinct on (w.user_id, pr.id)
    w.user_id, u.email::text, pf.first_name, w.label,
    pr.id, c.name, pr.title, pr.promo_text, pr.promo_price, pr.quantity_required,
    pr.regular_price, pr.ends_on, pr.source_url, pr.source, pr.spotter_label
  from public.matches m
  join public.wishes w on w.id = m.wish_id and w.status = 'active'
  join public.promotions pr on pr.id = m.promotion_id and not pr.hidden
  join public.chains c on c.id = pr.chain_id
  join auth.users u on u.id = w.user_id
  join public.profiles pf on pf.id = w.user_id and pf.notify_email
  where m.status = 'ok'
    and (pr.ends_on is null or pr.ends_on >= current_date)
    and not exists (
      select 1 from public.notifications_sent ns
      where ns.user_id = w.user_id and ns.promotion_id = pr.id and ns.channel = 'email')
  order by w.user_id, pr.id, m.score desc
$$;

-- Bespaarteller per gebruiker
create or replace function public.my_savings()
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(pr.regular_price - pr.unit_price, 0)), 0)
  from public.matches m
  join public.wishes w on w.id = m.wish_id and w.user_id = (select auth.uid())
  join public.promotions pr on pr.id = m.promotion_id
  where m.feedback = 'gekocht' and pr.regular_price is not null and pr.unit_price is not null
$$;

-- Rechten ----------------------------------------------------------------------
revoke execute on function public.pending_digest() from public, anon, authenticated;
grant execute on function public.pending_digest() to service_role;
revoke execute on function public.run_matcher() from public, anon, authenticated;
revoke execute on function public.publish_spot(bigint, jsonb) from public, anon;
revoke execute on function public.vote_promotion(bigint, smallint) from public, anon;
revoke execute on function public.mark_bought(bigint, boolean) from public, anon;
revoke execute on function public.my_savings() from public, anon;
revoke execute on function public.can_spot(text) from public, anon;
grant execute on function public.publish_spot(bigint, jsonb) to authenticated;
grant execute on function public.vote_promotion(bigint, smallint) to authenticated;
grant execute on function public.mark_bought(bigint, boolean) to authenticated;
grant execute on function public.my_savings() to authenticated;
grant execute on function public.can_spot(text) to authenticated;
