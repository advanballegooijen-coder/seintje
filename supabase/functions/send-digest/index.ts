// Verstuurt per gebruiker één seintje-mail met alle nieuwe passende aanbiedingen.
//
// POST /functions/v1/send-digest            -> versturen (vereist RESEND_API_KEY en RESEND_FROM)
// POST /functions/v1/send-digest?dry=1      -> proefmodus: geeft de mails terug, verstuurt niets
// Header: x-digest-token: <DIGEST_TOKEN>
//
// Elke aanbieding wordt per gebruiker maar één keer gemeld (tabel notifications_sent).
import { createClient } from 'npm:@supabase/supabase-js@2'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const SITE = Deno.env.get('SITE_URL') ?? 'https://seintje-xi.vercel.app'

type Row = {
  user_id: string
  email: string
  first_name: string | null
  wish_label: string
  promotion_id: number
  chain_name: string
  title: string
  promo_text: string | null
  promo_price: number | null
  quantity_required: number
  regular_price: number | null
  ends_on: string | null
  source_url: string | null
  source: string | null
  spotter_label: string | null
}

const eur = (n: number) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const day = (d: string) =>
  new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d))

function line(r: Row) {
  const parts: string[] = []
  if (r.promo_text) parts.push(esc(r.promo_text))
  if (r.promo_price != null) {
    parts.push(r.quantity_required > 1 ? `${eur(r.promo_price / r.quantity_required)} per stuk` : eur(r.promo_price))
  }
  if (r.regular_price != null && r.quantity_required === 1) parts.push(`was ${eur(r.regular_price)}`)
  if (r.ends_on) parts.push(`t/m ${day(r.ends_on)}`)
  return parts.join(' · ')
}

function buildMail(rows: Row[]) {
  const name = rows[0].first_name ? `Hoi ${esc(rows[0].first_name)}` : 'Hoi'
  const n = rows.length
  const subject = `${n} ${n === 1 ? 'seintje' : 'seintjes'} voor deze week 🔔`
  const items = rows
    .map(
      (r) => `
      <tr><td style="padding:16px 0;border-top:1px solid #dde2d6">
        <div style="font-size:20px;font-weight:700;color:#1f3529">${esc(r.title)}</div>
        <div style="font-size:18px;color:#1f3529;margin-top:4px"><strong>${esc(r.chain_name)}</strong> · ${line(r)}</div>
        ${r.spotter_label ? `<div style="font-size:16px;color:#4b5a51;margin-top:4px">${r.source === 'winkel' ? 'Van ' + esc(r.spotter_label) + ' zelf' : 'Gespot door ' + esc(r.spotter_label)}</div>` : ''}
        ${r.source_url ? `<div style="margin-top:6px"><a href="${esc(r.source_url)}" style="color:#1f3529;font-size:17px">Bekijk de aanbieding</a></div>` : ''}
      </td></tr>`,
    )
    .join('')
  const html = `<!doctype html><html lang="nl"><body style="margin:0;background:#fbfcf6;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 16px">
  <table role="presentation" width="100%" style="max-width:560px" cellpadding="0" cellspacing="0">
    <tr><td style="font-size:26px;font-weight:800;color:#1f3529;padding-bottom:8px">🔔 seintje.</td></tr>
    <tr><td style="font-size:22px;color:#1f3529;padding:8px 0 4px"><strong>${name}, deze week ${n === 1 ? 'is er 1 product' : `zijn er ${n} producten`} van jouw lijst in de aanbieding.</strong></td></tr>
    ${items}
    <tr><td style="padding:20px 0;border-top:1px solid #dde2d6;font-size:16px;color:#4b5a51">
      Folderacties gelden meestal in alle winkels van de keten. Kijk in de winkel voor de voorwaarden.<br><br>
      <a href="${SITE}/lijst" style="color:#1f3529">Mijn lijst aanpassen</a>
    </td></tr>
  </table></td></tr></table></body></html>`
  const text = `${name}, deze week ${n} ${n === 1 ? 'seintje' : 'seintjes'}:\n\n` +
    rows.map((r) => `- ${r.title} – ${r.chain_name} – ${line(r).replace(/<[^>]+>/g, '')}${r.spotter_label ? ` (${r.source === 'winkel' ? 'van ' + r.spotter_label + ' zelf' : 'gespot door ' + r.spotter_label})` : ''}`).join('\n') +
    `\n\nMijn lijst aanpassen: ${SITE}/lijst`
  return { subject, html, text }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), { status, headers: { 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  const expected = Deno.env.get('DIGEST_TOKEN')
  if (!expected || req.headers.get('x-digest-token') !== expected) return json({ error: 'Geen toegang' }, 401)

  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('RESEND_FROM')
  const dry = new URL(req.url).searchParams.get('dry') === '1' || !apiKey || !from

  const { data, error } = await supabase.rpc('pending_digest')
  if (error) return json({ error: error.message }, 500)

  const byUser = new Map<string, Row[]>()
  for (const r of (data ?? []) as Row[]) {
    byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r])
  }

  const report: unknown[] = []
  for (const [userId, rows] of byUser) {
    const mail = buildMail(rows)
    if (dry) {
      report.push({ to: rows[0].email, subject: mail.subject, text: mail.text })
      continue
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: rows[0].email, subject: mail.subject, html: mail.html, text: mail.text }),
    })
    if (!res.ok) {
      report.push({ to: rows[0].email, error: await res.text() })
      continue
    }
    await supabase
      .from('notifications_sent')
      .upsert(
        rows.map((r) => ({ user_id: userId, promotion_id: r.promotion_id, channel: 'email' })),
        { onConflict: 'user_id,promotion_id,channel', ignoreDuplicates: true },
      )
    report.push({ to: rows[0].email, sent: rows.length })
  }

  return json({ dry_run: dry, users: byUser.size, report })
})
