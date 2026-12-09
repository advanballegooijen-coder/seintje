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

## Volgende stap (stap 2)

1. Ophalers per keten (`ingest/promotions/jumbo.py`, `ah.py`, `kruidvat.py`), dagelijks via GitHub Actions → tabel `promotions`.
2. Matcher (Edge Function + `pg_cron`): exacte match op product, soort-match op zoekwoorden + prijs per eenheid; twijfel naar beheer-inbox; bron ouder dan 48 uur = geen meldingen.
3. Wekelijkse e-mail via Resend; `notifications_sent` voorkomt dubbele meldingen.
