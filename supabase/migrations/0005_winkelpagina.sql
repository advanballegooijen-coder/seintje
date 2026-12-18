-- Stap 4: winkelpagina, cijfers voor de ondernemer, lokale winkels toevoegen

-- Openbaar: aantal volgers en lopende deals (alleen totalen, geen personen)
create or replace function public.store_public(p_chain_id text)
returns table (followers bigint, active_deals bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) from public.user_chains uc where uc.chain_id = p_chain_id),
    (select count(*) from public.promotions pr
      where pr.chain_id = p_chain_id and not pr.hidden
        and (pr.ends_on is null or pr.ends_on >= current_date))
$$;

-- Alleen voor de beheerder en de eigen ondernemer: wat leverden de deals op?
create or replace function public.store_stats(p_chain_id text, p_days int default 30)
returns table (
  deals bigint, people_notified bigint, bought bigint, votes_up bigint, votes_down bigint,
  wishes_matching bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and (p.role = 'beheerder' or (p.role = 'ondernemer' and p.store_chain_id = p_chain_id))
  ) then
    raise exception 'Geen toegang';
  end if;

  return query
  with recent as (
    select pr.id, pr.votes_up, pr.votes_down from public.promotions pr
    where pr.chain_id = p_chain_id and pr.fetched_at >= now() - make_interval(days => p_days)
  )
  select
    (select count(*) from recent),
    (select count(distinct w.user_id) from public.matches m
       join public.wishes w on w.id = m.wish_id
       where m.promotion_id in (select id from recent) and m.status = 'ok'),
    (select count(*) from public.matches m
       where m.promotion_id in (select id from recent) and m.feedback = 'gekocht'),
    (select coalesce(sum(r.votes_up), 0)::bigint from recent r),
    (select coalesce(sum(r.votes_down), 0)::bigint from recent r),
    -- actieve wensen bij volgers van deze winkel: de vraag waar de ondernemer op kan inspelen
    (select count(*) from public.wishes w
       join public.user_chains uc on uc.user_id = w.user_id and uc.chain_id = p_chain_id
       where w.status = 'active');
end $$;

-- Beheerder voegt een lokale winkel toe (bijv. een kaasmarkt)
create or replace function public.add_local_chain(p_name text, p_town text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  base text;
  new_id text;
  i int := 1;
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'beheerder') then
    raise exception 'Alleen de beheerder kan winkels toevoegen';
  end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Naam is verplicht'; end if;
  base := 'lokaal-' || trim(both '-' from regexp_replace(lower(trim(p_name) || '-' || coalesce(trim(p_town), '')), '[^a-z0-9]+', '-', 'g'));
  new_id := base;
  while exists (select 1 from public.chains c where c.id = new_id) loop
    i := i + 1;
    new_id := base || '-' || i;
  end loop;
  insert into public.chains (id, name, kind, town, sort_order)
  values (new_id, trim(p_name), 'lokaal', nullif(trim(p_town), ''), 50);
  return new_id;
end $$;

revoke execute on function public.store_public(text) from public;
revoke execute on function public.store_stats(text, int) from public, anon;
revoke execute on function public.add_local_chain(text, text) from public, anon;
grant execute on function public.store_public(text) to anon, authenticated;
grant execute on function public.store_stats(text, int) to authenticated;
grant execute on function public.add_local_chain(text, text) to authenticated;
