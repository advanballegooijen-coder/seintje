'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { CHAIN_NAMES, euro } from '@/lib/format'

export type Deal = {
  match_id: number
  bought: boolean
  wish_label: string
  promotion_id: number
  chain_id: string
  chain_name?: string
  title: string
  promo_text: string | null
  promo_price: number | null
  quantity_required: number
  regular_price: number | null
  ends_on: string | null
  source: string
  spotter_label: string | null
  votes_up: number
  my_vote: number | null
}

function priceLine(d: Deal) {
  const parts: string[] = []
  if (d.promo_text) parts.push(d.promo_text)
  if (d.promo_price != null) {
    parts.push(d.quantity_required > 1 ? `${euro(d.promo_price / d.quantity_required)} per stuk` : euro(d.promo_price))
  }
  if (d.regular_price != null) parts.push(`normaal ${euro(d.regular_price)}`)
  return parts.join(' · ')
}

function DealCard({ deal, onSaved }: { deal: Deal; onSaved: (delta: number) => void }) {
  const supabase = createClient()
  const [vote, setVote] = useState(deal.my_vote)
  const [up, setUp] = useState(deal.votes_up)
  const [bought, setBought] = useState(deal.bought)
  const [, start] = useTransition()

  const saving =
    deal.regular_price != null && deal.promo_price != null
      ? Math.max(deal.regular_price - deal.promo_price / deal.quantity_required, 0)
      : 0

  function doVote(v: 1 | -1) {
    const prev = vote
    setVote(v)
    if (v === 1 && prev !== 1) setUp((n) => n + 1)
    if (v === -1 && prev === 1) setUp((n) => n - 1)
    start(async () => {
      await supabase.rpc('vote_promotion', { p_promotion_id: deal.promotion_id, p_vote: v })
    })
  }

  function toggleBought() {
    const next = !bought
    setBought(next)
    onSaved(next ? saving : -saving)
    start(async () => {
      await supabase.rpc('mark_bought', { p_match_id: deal.match_id, p_bought: next })
    })
  }

  const ends = deal.ends_on
    ? new Date(deal.ends_on).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })
    : null

  return (
    <article className="card wish">
      <div>
        <Link href={`/winkel/${deal.chain_id}`} className="chip" style={{ textDecoration: 'none' }}>
          {CHAIN_NAMES[deal.chain_id] ?? deal.chain_name ?? deal.chain_id}
        </Link>
        {ends && <span className="muted small"> · t/m {ends}</span>}
      </div>
      <h3 className="wish-title">{deal.title}</h3>
      <div style={{ fontSize: 20, fontWeight: 700 }}>{priceLine(deal)}</div>
      {deal.spotter_label && (
        <div className="muted small">
          {deal.source === 'winkel' ? `Van ${deal.spotter_label} zelf` : `Gespot door ${deal.spotter_label}`}
          {up > 0 ? ` · ${up} ${up === 1 ? 'buurtgenoot zegt' : 'buurtgenoten zeggen'}: klopt` : ''}
        </div>
      )}
      <div className="choice" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
        <button aria-pressed={bought} onClick={toggleBought}>{bought ? '✓ Gekocht' : 'Gekocht'}</button>
        <button aria-pressed={vote === 1} onClick={() => doVote(1)} aria-label="Klopt">👍 Klopt</button>
        <button aria-pressed={vote === -1} onClick={() => doVote(-1)} aria-label="Klopt niet">👎 Klopt niet</button>
      </div>
    </article>
  )
}

export default function Deals({ deals, savings }: { deals: Deal[]; savings: number }) {
  const [total, setTotal] = useState(savings)
  return (
    <section>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2>Deze week voor jou {deals.length > 0 && <span className="muted">({deals.length})</span>}</h2>
        {total > 0 && <span className="chip" style={{ background: '#e2f57a', fontSize: 16 }}>Al {euro(total)} bespaard</span>}
      </div>
      {deals.length === 0 ? (
        <p className="muted">Nog geen aanbiedingen voor jouw lijst. Zodra er iets gespot wordt, zie je het hier en krijg je een seintje.</p>
      ) : (
        <div className="stack">
          {deals.map((d) => (
            <DealCard key={d.match_id} deal={d} onSaved={(delta) => setTotal((t) => Math.max(t + delta, 0))} />
          ))}
        </div>
      )}
    </section>
  )
}
