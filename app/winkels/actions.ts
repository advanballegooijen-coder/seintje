'use server'

import { revalidatePath } from 'next/cache'
import { getUser } from '@/lib/supabase/server'

export async function toggleChain(chainId: string, on: boolean) {
  const { supabase, user } = await getUser()
  if (!user) return { error: 'Niet ingelogd' }
  const { error } = on
    ? await supabase.from('user_chains').upsert({ user_id: user.id, chain_id: chainId })
    : await supabase.from('user_chains').delete().eq('user_id', user.id).eq('chain_id', chainId)
  if (error) return { error: 'Opslaan lukte niet' }
  revalidatePath('/winkels')
  revalidatePath('/lijst')
  revalidatePath(`/winkel/${chainId}`)
  return { ok: true }
}
