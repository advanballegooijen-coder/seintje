-- Inhoud uit tekst halen: "6 x 330 ml" -> 1980 ml, "0,5 l" -> 500 ml, "Per 350 g" -> 350 g
create or replace function public.parse_size(t text, out size_value numeric, out size_unit text)
language plpgsql immutable set search_path = '' as $$
declare
  units constant text := '(kilogram|kilo|kg|gram|grm|gr|g|liter|ltr|l|centiliter|cl|milliliters?|mililiters?|ml|stuks|stuk|st)';
  m text[];
  n numeric;
  mult numeric := 1;
  u text;
begin
  if t is null then return; end if;
  m := regexp_match(lower(t), '(\d+)\s*x\s*(\d+(?:[.,]\d+)?)\s*' || units || '\y');
  if m is not null then
    mult := m[1]::numeric;
    n := replace(m[2], ',', '.')::numeric;
    u := m[3];
  else
    m := regexp_match(lower(t), '(\d+(?:[.,]\d+)?)\s*' || units || '\y');
    if m is null then
      if lower(t) ~ 'per stuk' then size_value := 1; size_unit := 'st'; end if;
      return;
    end if;
    n := replace(m[1], ',', '.')::numeric;
    u := m[2];
  end if;
  n := n * mult;
  case
    when u in ('kilogram', 'kilo', 'kg') then size_value := n * 1000; size_unit := 'g';
    when u in ('gram', 'grm', 'gr', 'g') then size_value := n; size_unit := 'g';
    when u in ('liter', 'ltr', 'l') then size_value := n * 1000; size_unit := 'ml';
    when u in ('centiliter', 'cl') then size_value := n * 10; size_unit := 'ml';
    when u like 'mil%' or u = 'ml' then size_value := n; size_unit := 'ml';
    else size_value := n; size_unit := 'st';
  end case;
  if size_value <= 0 then size_value := null; size_unit := null; end if;
end $$;

-- Import uit de Checkjebon-dataset, opgehaald met:
--   select net.http_get('https://raw.githubusercontent.com/supermarkt/checkjebon/main/data/supermarkets.json');
-- Zie ingest/import_catalog.sql voor de herhaalbare import.
