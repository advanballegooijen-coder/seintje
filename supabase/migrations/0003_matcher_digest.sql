-- Stap 2: matcher, import en wekelijkse samenvatting

-- Prijs per kilo / liter / stuk -----------------------------------------------
create or replace function public.per_unit(price numeric, size_value numeric, size_unit text)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when price is null or size_value is null or size_value <= 0 then null
    when size_unit in ('g', 'ml') then round(price / size_value * 1000, 3)
    else round(price / size_value, 3)
  end
$$;

-- Aanbiedingen importeren (bron-onafhankelijk) ---------------------------------
-- Verwacht een JSON-array met objecten:
-- { external_id, product_external_id?, title, promo_text?, promo_price?, quantity_required?,
--   regular_price?, starts_on?, ends_on?, requires_card?, app_only?, source_url? }
create or replace function public.ingest_promotions(p_chain_id text, p_items jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.promotions as pr (
    chain_id, external_id, product_id, title, promo_text, promo_price, quantity_required,
    unit_price, regular_price, starts_on, ends_on, requires_card, app_only, source_url, fetched_at
  )
  select
    p_chain_id,
    i->>'external_id',
    (select p.id from public.products p
       where p.chain_id = p_chain_id and p.external_id = i->>'product_external_id' limit 1),
    i->>'title',
    i->>'promo_text',
    nullif(i->>'promo_price', '')::numeric,
    greatest(coalesce(nullif(i->>'quantity_required', '')::int, 1), 1),
    round(nullif(i->>'promo_price', '')::numeric
          / greatest(coalesce(nullif(i->>'quantity_required', '')::int, 1), 1), 3),
    nullif(i->>'regular_price', '')::numeric,
    nullif(i->>'starts_on', '')::date,
    nullif(i->>'ends_on', '')::date,
    coalesce((i->>'requires_card')::boolean, false),
    coalesce((i->>'app_only')::boolean, false),
    i->>'source_url',
    now()
  from jsonb_array_elements(p_items) i
  where coalesce(i->>'external_id', '') <> '' and coalesce(i->>'title', '') <> ''
  on conflict (chain_id, external_id) do update set
    product_id = excluded.product_id, title = excluded.title, promo_text = excluded.promo_text,
    promo_price = excluded.promo_price, quantity_required = excluded.quantity_required,
    unit_price = excluded.unit_price, regular_price = excluded.regular_price,
    starts_on = excluded.starts_on, ends_on = excluded.ends_on,
    requires_card = excluded.requires_card, app_only = excluded.app_only,
    source_url = excluded.source_url, fetched_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Matcher --------------------------------------------------------------------
-- Koppelt lopende aanbiedingen aan actieve wensen, alleen bij winkels die de gebruiker volgt.
--   exact : zelfde product                                    -> score 1
--   soort : alle zoekwoorden in de titel, geen uitsluitingen  -> score = gelijkenis
-- Status 'twijfel' als een prijsgrens niet te controleren is (inhoud onbekend).
-- Klantenkaart- en app-acties gaan (nog) niet mee.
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
      and not pr.requires_card and not pr.app_only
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

-- Wat er in de volgende mail moet ---------------------------------------------
create or replace function public.pending_digest()
returns table (
  user_id uuid, email text, first_name text, wish_label text,
  promotion_id bigint, chain_name text, title text, promo_text text,
  promo_price numeric, quantity_required int, regular_price numeric,
  ends_on date, source_url text
)
language sql stable security definer set search_path = '' as $$
  select distinct on (w.user_id, pr.id)
    w.user_id, u.email::text, pf.first_name, w.label,
    pr.id, c.name, pr.title, pr.promo_text, pr.promo_price, pr.quantity_required,
    pr.regular_price, pr.ends_on, pr.source_url
  from public.matches m
  join public.wishes w on w.id = m.wish_id and w.status = 'active'
  join public.promotions pr on pr.id = m.promotion_id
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

-- Alleen de server (service role) mag deze functies aanroepen.
revoke execute on function public.ingest_promotions(text, jsonb) from public, anon, authenticated;
revoke execute on function public.run_matcher() from public, anon, authenticated;
revoke execute on function public.pending_digest() from public, anon, authenticated;
grant execute on function public.ingest_promotions(text, jsonb) to service_role;
grant execute on function public.run_matcher() to service_role;
grant execute on function public.pending_digest() to service_role;

-- Matcher elke ochtend om 06:30 (Nederlandse tijd, cron draait in UTC)
create extension if not exists pg_cron;
select cron.schedule('seintje-matcher', '30 5 * * *', $$select public.run_matcher()$$);
