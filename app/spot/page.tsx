import { redirect } from 'next/navigation'
import Header from '@/components/Header'
import SpotClient from '@/components/SpotClient'
import AddLocalStore from '@/components/AddLocalStore'
import { getUser } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export default async function Spot() {
  const { supabase, user } = await getUser()
  if (!user) redirect('/aanmelden')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, store_chain_id, spotter_label, first_name')
    .eq('id', user.id)
    .maybeSingle()

  if (!profile || (profile.role !== 'beheerder' && profile.role !== 'ondernemer')) {
    return (
      <div className="wrap">
        <Header loggedIn active="spot" />
        <h1 style={{ fontSize: 'clamp(30px, 6vw, 42px)' }}>Spot een deal</h1>
        <p className="lead">
          Spotten kan nu nog alleen op uitnodiging. Binnenkort kan iedereen een deal delen met de buurt.
        </p>
      </div>
    )
  }

  let chainsQuery = supabase.from('chains').select('id, name, kind, town').eq('active', true).order('sort_order')
  if (profile.role === 'ondernemer' && profile.store_chain_id) chainsQuery = chainsQuery.eq('id', profile.store_chain_id)
  const [{ data: chains }, { data: recent }] = await Promise.all([
    chainsQuery,
    supabase
      .from('spots')
      .select('id, chain_id, status, created_at')
      .eq('spotter_id', user.id)
      .order('created_at', { ascending: false })
      .limit(5),
  ])

  const label = profile.spotter_label ?? profile.first_name ?? 'Seintje'

  return (
    <div className="wrap">
      <Header loggedIn canSpot active="spot" />
      <h1 style={{ fontSize: 'clamp(30px, 6vw, 42px)' }}>Spot een deal</h1>
      <p className="lead" style={{ marginTop: 0 }}>
        Maak een foto van een folderpagina, een schap of een screenshot uit de app. Seintje leest de acties, jij
        controleert ze, en iedereen met dat product op de lijst krijgt een seintje.
      </p>
      <p className="muted small">
        Je deelt als <strong>{profile.role === 'ondernemer' ? `${label} (de winkel zelf)` : label}</strong>.
      </p>
      <SpotClient
        userId={user.id}
        chains={chains ?? []}
        fixedChain={profile.role === 'ondernemer' ? profile.store_chain_id : null}
        recent={recent ?? []}
      />
      {profile.role === 'beheerder' && (
        <div style={{ marginTop: 24 }}>
          <AddLocalStore />
        </div>
      )}
    </div>
  )
}
