# Seintje

Jouw favorieten, op het juiste moment. Zet je vaste boodschappen op een lijst; Seintje laat het weten als ze in de aanbieding zijn.

**Stack:** Next.js 16 (App Router) · Supabase (Postgres, Auth, RLS) · Vercel.

## Wat er nu staat (stap 1)

- Startpagina, aanmelden zonder wachtwoord (inloglink of code per mail).
- **Mijn lijst:** zoeken in ruim 107.000 producten van 10 supermarkten (Checkjebon-dataset), toevoegen met één tik, per product "alleen dit product" of "elk merk is goed", optionele prijsgrens per kilo/liter/stuk, pauzeren, verwijderen. Ook vrije wensen ("olijfolie, merk maakt niet uit").
- **Mijn winkels:** ketens aan/uit. Nieuwe gebruikers krijgen standaard Jumbo, AH, Kruidvat en Etos.
- Database met RLS: iedereen ziet alleen eigen lijst en profiel. Tabellen voor aanbiedingen, matches en verzonden meldingen staan klaar voor stap 2.
- Zoeken: `search_products(q, chain_ids, lim)`, ca. 30 ms.

Ontwerpregels (65+): minimaal 18 px tekst, knoppen 52 px hoog, één hoofdhandeling per scherm, geen wachtwoord.

## Supabase

Project `seintje` (ref `ytopbcawvnkyiavtojtk`, eu-central-1).

- `supabase/migrations/` — schema en helper `parse_size`.
- `ingest/import_catalog.sql` — catalogus opnieuw importeren (ophalen via `pg_net`, daarna upsert).

### Eenmalig instellen in het Supabase-dashboard

1. **Authentication → URL Configuration**
   - Site URL: je Vercel-adres, bijv. `https://seintje.vercel.app`
   - Redirect URLs: `https://seintje.vercel.app/auth/callback` en `http://localhost:3000/auth/callback`
2. **Authentication → Emails → Magic Link** (optioneel, maar fijn voor 65+): zet de code in de mail, bijv.
   `<p>Je inlogcode: <strong>{{ .Token }}</strong></p><p><a href="{{ .ConfirmationURL }}">Of klik hier om in te loggen</a></p>`
3. **E-mail versturen:** de ingebouwde mailservice van Supabase verstuurt maar een paar mails per uur. Koppel Resend via
   **Authentication → Emails → SMTP Settings** zodra je testers uitnodigt (dit is ook nodig voor de wekelijkse seintjes).

## Lokaal draaien

```bash
npm install
cp .env.example .env.local   # bevat URL + publishable key (geen geheimen)
npm run dev
```

## Op Vercel zetten

Importeer de GitHub-repo in Vercel en zet twee environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## Stap 2: aanbiedingen, matcher en seintje-mail

Staat klaar (migratie `0003_matcher_digest.sql` + twee Edge Functions):

- **`ingest_promotions(chain_id, items)`** – slaat aanbiedingen op in één vast formaat, koppelt aan de catalogus, rekent multikoop om naar prijs per stuk.
- **`run_matcher()`** – koppelt lopende aanbiedingen aan actieve wensen, alleen bij winkels die de gebruiker volgt. Exact = zelfde product; "elk merk" = alle zoekwoorden in de titel, zonder uitsluitingen. Prijsgrens per kilo/liter/stuk; niet te controleren = `twijfel`. Klantenkaart- en app-acties gaan niet mee. Draait elke ochtend om 06:30 (pg_cron).
- **Edge Function `ingest-promotions`** – voordeur voor elke bron (eigen ophaler, Apify, handmatig). Header `x-ingest-token`.
- **Edge Function `send-digest`** – één mail per gebruiker met nieuwe matches; nooit dezelfde aanbieding twee keer. Zonder Resend-sleutel of met `?dry=1` alleen een proefweergave. Header `x-digest-token`.

### Nog in te stellen (Supabase → Edge Functions → Secrets)

| Secret | Waarde |
| --- | --- |
| `INGEST_TOKEN` | lange willekeurige tekst (wachtwoord voor de import) |
| `DIGEST_TOKEN` | lange willekeurige tekst (wachtwoord voor de mail) |
| `RESEND_API_KEY` | uit je Resend-account |
| `RESEND_FROM` | bijv. `Seintje <seintje@jouwdomein.nl>` (domein eerst verifiëren in Resend) |

### Voorbeeld import

```bash
curl -X POST https://ytopbcawvnkyiavtojtk.supabase.co/functions/v1/ingest-promotions \
  -H "x-ingest-token: $INGEST_TOKEN" -H "Content-Type: application/json" \
  -d '{"chain_id":"jumbo","promotions":[{"external_id":"wk50-123","product_external_id":"<jumbo-slug>",
       "title":"Douwe Egberts Lungo Decaf","promo_text":"30% korting","promo_price":4.33,
       "regular_price":6.19,"starts_on":"2026-12-09","ends_on":"2026-12-15"}]}'
```

### Nog open: de bron van de aanbiedingen

Bewust nog niet gebouwd. Opties: een kant-en-klare dienst (Apify) die naar `ingest-promotions` stuurt, eigen ophalers van de openbare aanbiedingspagina's, of een afspraak met een databron. Zie het conceptdocument.
