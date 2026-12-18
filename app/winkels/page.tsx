import { redirect } from 'next/navigation'
import Header from '@/components/Header'
import ChainPicker from '@/components/ChainPicker'
import { getUser } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export default async function Winkels() {
  const { supabase, user } = await getUser()
  if (!user) redirect('/aanmelden')

  const [{ data: chains }, { data: mine }, { data: profile }] = await Promise.all([
    supabase.from('chains').select('id, name, kind').eq('active', true).order('sort_order'),
    supabase.from('user_chains').select('chain_id').eq('user_id', user.id),
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
  ])
  const canSpot = profile?.role === 'beheerder' || profile?.role === 'ondernemer'

  return (
    <div className="wrap">
      <Header loggedIn canSpot={canSpot} active="winkels" />
      <h1 style={{ fontSize: 'clamp(30px, 6vw, 42px)' }}>Waar doe je boodschappen?</h1>
      <p className="lead" style={{ marginTop: 0 }}>
        Vink de winkels aan waar je graag komt. Seintje zoekt alleen daar. Wijzigingen worden meteen bewaard.
      </p>
      <ChainPicker chains={chains ?? []} selected={(mine ?? []).map((m) => m.chain_id as string)} />
      <p className="hint" style={{ marginTop: 24 }}>
        Aanbiedingen uit de folder gelden meestal in alle winkels van een keten. Kijk in de winkel zelf voor de
        voorwaarden.
      </p>
    </div>
  )
}
