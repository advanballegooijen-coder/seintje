import { redirect } from 'next/navigation'
import Header from '@/components/Header'
import ListClient from '@/components/ListClient'
import type { Wish } from '@/components/WishCard'
import { getUser } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export default async function Lijst() {
  const { supabase, user } = await getUser()
  if (!user) redirect('/aanmelden')

  const [{ data: profile }, { data: chains }, { data: wishes }] = await Promise.all([
    supabase.from('profiles').select('first_name').eq('id', user.id).maybeSingle(),
    supabase.from('user_chains').select('chain_id').eq('user_id', user.id),
    supabase
      .from('wishes')
      .select(
        'id, kind, label, query, max_unit_price, status, product:products(chain_id, name, size_text, size_value, size_unit, price)',
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
  ])

  const chainIds = (chains ?? []).map((c) => c.chain_id as string)
  const name = profile?.first_name

  return (
    <div className="wrap">
      <Header loggedIn active="lijst" />
      <h1 style={{ fontSize: 'clamp(30px, 6vw, 42px)' }}>{name ? `Hoi ${name}, wat gebruik je?` : 'Wat gebruik je?'}</h1>
      <p className="lead" style={{ marginTop: 0 }}>
        Zet je vaste boodschappen op je lijst. Je krijgt één bericht per week als er iets in de aanbieding is.
      </p>
      <ListClient wishes={(wishes ?? []) as unknown as Wish[]} chainIds={chainIds} />
      <footer className="footer">
        Seintje zoekt bij {chainIds.length} {chainIds.length === 1 ? 'winkel' : 'winkels'}.{' '}
        <a href="/winkels">Winkels aanpassen</a>
      </footer>
    </div>
  )
}
