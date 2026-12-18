import { redirect } from 'next/navigation'
import Header from '@/components/Header'
import ListClient from '@/components/ListClient'
import Deals, { type Deal } from '@/components/Deals'
import type { Wish } from '@/components/WishCard'
import { getUser } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

type MatchRow = {
  id: number
  feedback: string | null
  wish: { label: string } | null
  promotion: {
    id: number
    chain_id: string
    title: string
    promo_text: string | null
    promo_price: number | null
    quantity_required: number
    regular_price: number | null
    ends_on: string | null
    source: string
    spotter_label: string | null
    votes_up: number
    hidden: boolean
  } | null
}

export default async function Lijst() {
  const { supabase, user } = await getUser()
  if (!user) redirect('/aanmelden')

  const today = new Date().toISOString().slice(0, 10)

  const [{ data: profile }, { data: chains }, { data: wishes }, { data: matches }, { data: votes }, { data: savings }] =
    await Promise.all([
      supabase.from('profiles').select('first_name, role').eq('id', user.id).maybeSingle(),
      supabase.from('user_chains').select('chain_id').eq('user_id', user.id),
      supabase
        .from('wishes')
        .select(
          'id, kind, label, query, max_unit_price, status, product:products(chain_id, name, size_text, size_value, size_unit, price)',
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('matches')
        .select(
          'id, feedback, wish:wishes(label), promotion:promotions(id, chain_id, title, promo_text, promo_price, quantity_required, regular_price, ends_on, source, spotter_label, votes_up, hidden)',
        )
        .eq('status', 'ok')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase.from('promotion_votes').select('promotion_id, vote').eq('user_id', user.id),
      supabase.rpc('my_savings'),
    ])

  const myVotes = new Map((votes ?? []).map((v) => [v.promotion_id as number, v.vote as number]))
  const seen = new Set<number>()
  const deals: Deal[] = []
  for (const m of (matches ?? []) as unknown as MatchRow[]) {
    const p = m.promotion
    if (!p || p.hidden || (p.ends_on && p.ends_on < today) || seen.has(p.id)) continue
    seen.add(p.id)
    deals.push({
      match_id: m.id,
      bought: m.feedback === 'gekocht',
      wish_label: m.wish?.label ?? '',
      promotion_id: p.id,
      chain_id: p.chain_id,
      title: p.title,
      promo_text: p.promo_text,
      promo_price: p.promo_price,
      quantity_required: p.quantity_required,
      regular_price: p.regular_price,
      ends_on: p.ends_on,
      source: p.source,
      spotter_label: p.spotter_label,
      votes_up: p.votes_up,
      my_vote: myVotes.get(p.id) ?? null,
    })
  }

  const chainIds = (chains ?? []).map((c) => c.chain_id as string)
  const name = profile?.first_name
  const canSpot = profile?.role === 'beheerder' || profile?.role === 'ondernemer'

  return (
    <div className="wrap">
      <Header loggedIn canSpot={canSpot} active="lijst" />
      <h1 style={{ fontSize: 'clamp(30px, 6vw, 42px)' }}>{name ? `Hoi ${name}, wat gebruik je?` : 'Wat gebruik je?'}</h1>
      <p className="lead" style={{ marginTop: 0 }}>
        Zet je vaste boodschappen op je lijst. Je krijgt één bericht per week als er iets in de aanbieding is.
      </p>
      <Deals deals={deals} savings={Number(savings ?? 0)} />
      <ListClient wishes={(wishes ?? []) as unknown as Wish[]} chainIds={chainIds} />
      <footer className="footer">
        Seintje zoekt bij {chainIds.length} {chainIds.length === 1 ? 'winkel' : 'winkels'}.{' '}
        <a href="/winkels">Winkels aanpassen</a>
      </footer>
    </div>
  )
}
