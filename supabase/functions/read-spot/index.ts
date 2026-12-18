// Leest een spotfoto (folderpagina, schap, app-screenshot) en stelt de acties voor.
//
// POST /functions/v1/read-spot   { "spot_id": 123 }
// Header: Authorization: Bearer <gebruikerssessie>   (alleen beheerders en ondernemers)
//
// Zet het voorstel in spots.proposal; de spotter keurt het daarna goed met publish_spot().
import { createClient } from 'npm:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

function prompt(chainName: string, today: string) {
  return `Je ziet een foto of screenshot van aanbiedingen bij ${chainName} (folder, schap of app). Vandaag is het ${today}.

Haal ELKE afzonderlijke aanbieding eruit. Geef alleen JSON terug, zonder uitleg, in deze vorm:
{"acties":[{"title":"...","promo_text":"...","promo_price":0.00,"quantity_required":1,"regular_price":null,"starts_on":null,"ends_on":null,"zeker":true}]}

Regels:
- title: product zoals vermeld, met merk, soort en inhoud als die er staan. Bijv. "Douwe Egberts Lungo Decaf 20 capsules".
  Geldt de actie voor een hele groep ("alle Jumbo roerbakmixen"), schrijf dan precies dat.
- promo_text: de actie in gewone woorden, bijv. "1+1 gratis", "2 voor € 5", "25% korting", "2e halve prijs".
- promo_price: wat je samen betaalt voor quantity_required stuks, als getal. "2 voor € 5" -> 5.00 en quantity_required 2.
  "1+1 gratis" bij € 3,49 per stuk -> 3.49 en quantity_required 2. Alleen een percentage zonder prijs -> null.
- regular_price: de normale prijs per stuk, alleen als die erop staat.
- starts_on / ends_on: als JJJJ-MM-DD, alleen als de looptijd zichtbaar is.
- zeker: false als je iets moest raden of slecht kon lezen.
- Verzin niets. Onleesbaar = weglaten of null. Geen reclame zonder product of prijs.`
}

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Gebruik POST' }, 405)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json({ error: 'Foto-herkenning is nog niet ingesteld (ANTHROPIC_API_KEY ontbreekt).' }, 503)

  // Als de gebruiker zelf: RLS bepaalt wat hij mag zien
  const asUser = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: auth } = await asUser.auth.getUser()
  if (!auth.user) return json({ error: 'Niet ingelogd' }, 401)

  const { spot_id } = await req.json().catch(() => ({}))
  const { data: spot } = await asUser.from('spots').select('id, chain_id, image_path, status').eq('id', spot_id).single()
  if (!spot) return json({ error: 'Spot niet gevonden' }, 404)
  const { data: allowed } = await asUser.rpc('can_spot', { p_chain_id: spot.chain_id })
  if (!allowed) return json({ error: 'Je mag voor deze winkel niet spotten' }, 403)

  const { data: chain } = await admin.from('chains').select('name').eq('id', spot.chain_id).single()
  const { data: file, error: dlErr } = await admin.storage.from('spots').download(spot.image_path)
  if (dlErr || !file) return json({ error: 'Foto niet gevonden' }, 404)
  const mediaType = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg'

  const today = new Date().toISOString().slice(0, 10)
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: toBase64(await file.arrayBuffer()) } },
            { type: 'text', text: prompt(chain?.name ?? spot.chain_id, today) },
          ],
        },
      ],
    }),
  })

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500)
    await admin.from('spots').update({ status: 'fout', error: detail }).eq('id', spot.id)
    return json({ error: 'Foto lezen lukte niet', detail }, 502)
  }

  const out = await res.json()
  const text: string = (out.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('')
  let acties: unknown[] = []
  try {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    acties = JSON.parse(text.slice(start, end + 1)).acties ?? []
  } catch {
    await admin.from('spots').update({ status: 'fout', error: 'Geen geldige JSON: ' + text.slice(0, 300) }).eq('id', spot.id)
    return json({ error: 'Kon de acties niet uit de foto halen' }, 422)
  }

  await admin.from('spots').update({ status: 'voorstel', proposal: acties, error: null }).eq('id', spot.id)
  return json({ acties })
})
