import Link from 'next/link'
import { notFound } from 'next/navigation'
import Header from '@/components/Header'
import FollowButton from '@/components/FollowButton'
import { euro } from '@/lib/format'
import { getUser } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

type Promo = {
  id: number
  title: string
  promo_text: string | null
  promo_price: number | null
  quantity_required: number
  regular_price: number | null
  ends_on: string | null
  source: string
  spotter_label: string | null
  votes_up: number
}

function priceLine(p: Promo) {
  const parts: string[] = []
  if (p.promo_text) parts.push(p.promo_text)
  if (p.promo_price != null) {
    parts.push(p.quantity_required > 1 ? `${euro(p.promo_price / p.quantity_required)} per stuk` : euro(p.promo_price))
  }
  if (p.regular_price != null) parts.push(`normaal ${euro(p.regular_price)}`)
  return parts.join(' · ')
}

export default async function Winkel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user } = await getUser()

  const { data: chain } = await supabase.from('chains').select('id, name, kind, town').eq('id', id).maybeSingle()
  if (!chain) notFound()

  const today = new Date().toISOString().slice(0, 10)
  const [{ data: pub }, { data: promos }, profileRes, followRes] = await Promise.all([
    supabase.rpc('store_public', { p_chain_id: id }).single(),
    supabase
      .from('promotions')
      .select('id, title, promo_text, promo_price, quantity_required, regular_price, ends_on, source, spotter_label, votes_up')
      .eq('chain_id', id)
      .eq('hidden', false)
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order('fetched_at', { ascending: false })
      .limit(30),
    user
      ? supabase.from('profiles').select('role, store_chain_id').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    user
      ? supabase.from('user_chains').select('chain_id').eq('user_id', user.id).eq('chain_id', id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const profile = profileRes.data as { role: string; store_chain_id: string | null } | null
  const canSpot = profile?.role === 'beheerder' || profile?.role === 'ondernemer'
  const isOwner = profile?.role === 'beheerder' || (profile?.role === 'ondernemer' && profile.store_chain_id === id)
  const stats = isOwner ? (await supabase.rpc('store_stats', { p_chain_id: id, p_days: 30 }).single()).data : null
  const followers = Number((pub as { followers?: number } | null)?.followers ?? 0)
  const s = stats as {
    deals: number
    people_notified: number
    bought: number
    votes_up: number
    votes_down: number
    wishes_matching: number
  } | null

  return (
    <div className="wrap">
      <Header loggedIn={!!user} canSpot={canSpot} />

      <p className="eyebrow">{chain.kind === 'lokaal' ? 'Lokale winkel' : chain.kind === 'drogist' ? 'Drogisterij' : 'Supermarkt'}</p>
      <h1 style={{ fontSize: 'clamp(32px, 6vw, 46px)', marginBottom: 4 }}>{chain.name}</h1>
      {chain.town && <p className="lead" style={{ marginTop: 0 }}>{chain.town}</p>}

      <div className="row" style={{ margin: '16px 0 8px' }}>
        <FollowButton chainId={id} loggedIn={!!user} following={!!followRes.data} />
        {followers >= 3 && (
          <span className="muted">
            {followers} {followers === 1 ? 'volger' : 'volgers'} via Seintje
          </span>
        )}
      </div>
      <p className="hint">Wie volgt, krijgt een seintje als een deal van {chain.name} past bij zijn lijst.</p>

      {s && (
        <section className="panel" style={{ marginTop: 24 }}>
          <h2 style={{ marginTop: 0 }}>Wat leverden de deals op? <span className="muted small">(laatste 30 dagen)</span></h2>
          <div className="grid2">
            <div className="card"><div style={{ fontSize: 34, fontWeight: 800 }}>{s.deals}</div>deals gedeeld</div>
            <div className="card"><div style={{ fontSize: 34, fontWeight: 800 }}>{s.people_notified}</div>mensen kregen een seintje</div>
            <div className="card"><div style={{ fontSize: 34, fontWeight: 800 }}>{s.bought}</div>keer &ldquo;Gekocht&rdquo;</div>
            <div className="card">
              <div style={{ fontSize: 34, fontWeight: 800 }}>{s.votes_up} 👍 · {s.votes_down} 👎</div>beoordelingen
            </div>
            <div className="card"><div style={{ fontSize: 34, fontWeight: 800 }}>{followers}</div>volgers</div>
            <div className="card"><div style={{ fontSize: 34, fontWeight: 800 }}>{s.wishes_matching}</div>producten op de lijsten van volgers</div>
          </div>
          <p className="hint">Alleen zichtbaar voor jou{profile?.role === 'beheerder' ? ' als beheerder' : ''}. Bezoekers zien alleen het aantal volgers.</p>
          <p>
            <Link className="btn btn-light" href="/spot">Spot een deal voor deze winkel</Link>
          </p>
        </section>
      )}

      <h2>Deals van nu</h2>
      {(promos ?? []).length === 0 ? (
        <p className="muted">Op dit moment geen deals. Volg de winkel, dan krijg je een seintje als er iets voor jou bij zit.</p>
      ) : (
        <div className="stack">
          {(promos as Promo[]).map((p) => (
            <article key={p.id} className="card wish">
              <h3 className="wish-title">{p.title}</h3>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{priceLine(p)}</div>
              <div className="muted small">
                {p.ends_on
                  ? `t/m ${new Date(p.ends_on).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })}`
                  : ''}
                {p.spotter_label
                  ? ` · ${p.source === 'winkel' ? `van ${p.spotter_label} zelf` : `gespot door ${p.spotter_label}`}`
                  : ''}
                {p.votes_up > 0 ? ` · ${p.votes_up}× klopt` : ''}
              </div>
            </article>
          ))}
        </div>
      )}

      <footer className="footer">
        Folderacties gelden meestal in alle winkels van een keten. Kijk in de winkel voor de voorwaarden.
      </footer>
    </div>
  )
}
