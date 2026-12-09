-- Herhaalbare catalogusimport (draai in Supabase SQL editor of via pg_cron).
-- Stap 1: ophalen (asynchroon, geeft een request-id terug)
--   select net.http_get('https://raw.githubusercontent.com/supermarkt/checkjebon/main/data/supermarkets.json',
--                       timeout_milliseconds := 60000);
-- Stap 2: na een paar seconden importeren uit de laatste geslaagde response:

with latest as (
  select content::jsonb as body
  from net._http_response
  where status_code = 200 and content like '[{%'
  order by id desc limit 1
),
rows as (
  select distinct on (s->>'n', p->>'l')
    s->>'n' as chain_id,
    p->>'l' as external_id,
    trim(p->>'n') as name,
    nullif(trim(p->>'s'), '') as size_text,
    nullif(p->>'p', '')::numeric as price,
    (s->>'u') || (p->>'l') as url
  from latest,
       jsonb_array_elements(latest.body) s,
       jsonb_array_elements(s->'d') p
  where s->>'n' in (select id from public.chains)
    and coalesce(p->>'l', '') <> ''
    and coalesce(p->>'n', '') <> ''
)
insert into public.products (chain_id, external_id, name, size_text, size_value, size_unit, price, url, updated_at)
select r.chain_id, r.external_id, r.name, r.size_text, ps.size_value, ps.size_unit, r.price, r.url, now()
from rows r, lateral public.parse_size(coalesce(r.size_text, r.name)) ps
on conflict (chain_id, external_id) do update set
  name = excluded.name,
  size_text = excluded.size_text,
  size_value = excluded.size_value,
  size_unit = excluded.size_unit,
  price = excluded.price,
  url = excluded.url,
  active = true,
  updated_at = now();
