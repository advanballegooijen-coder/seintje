// Ontvangt aanbiedingen van een bron (eigen ophaler, Apify, handmatig) in één vast formaat.
//
// POST /functions/v1/ingest-promotions
// Header: x-ingest-token: <INGEST_TOKEN>
// Body:   { "chain_id": "jumbo", "promotions": [ { external_id, product_external_id?, title,
//           promo_text?, promo_price?, quantity_required?, regular_price?, starts_on?, ends_on?,
//           requires_card?, app_only?, source_url? } ] }
//
// Slaat op, koppelt aan de catalogus en draait daarna de matcher.
import { createClient } from 'npm:@supabase/supabase-js@2'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Gebruik POST' }, 405)

  const expected = Deno.env.get('INGEST_TOKEN')
  if (!expected || req.headers.get('x-ingest-token') !== expected) return json({ error: 'Geen toegang' }, 401)

  let body: { chain_id?: string; promotions?: unknown[] }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Ongeldige JSON' }, 400)
  }
  if (!body.chain_id || !Array.isArray(body.promotions)) {
    return json({ error: 'chain_id en promotions zijn verplicht' }, 400)
  }
  if (body.promotions.length > 5000) return json({ error: 'Maximaal 5000 aanbiedingen per keer' }, 400)

  const { data: saved, error } = await supabase.rpc('ingest_promotions', {
    p_chain_id: body.chain_id,
    p_items: body.promotions,
  })
  if (error) return json({ error: error.message }, 400)

  const { data: matched, error: mErr } = await supabase.rpc('run_matcher')
  if (mErr) return json({ saved, error: `Matcher: ${mErr.message}` }, 500)

  return json({ saved, new_matches: matched })
})
