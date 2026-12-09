'use server'

import { revalidatePath } from 'next/cache'
import { getUser } from '@/lib/supabase/server'

async function authed() {
  const { supabase, user } = await getUser()
  if (!user) throw new Error('Niet ingelogd')
  return { supabase, user }
}

export async function addProductWish(productId: number) {
  const { supabase, user } = await authed()
  const { data: product, error } = await supabase
    .from('products')
    .select('id, name')
    .eq('id', productId)
    .single()
  if (error || !product) return { error: 'Product niet gevonden' }

  const { data: existing } = await supabase
    .from('wishes')
    .select('id')
    .eq('user_id', user.id)
    .eq('product_id', productId)
    .maybeSingle()
  if (existing) return { ok: true, already: true }

  const { error: insErr } = await supabase
    .from('wishes')
    .insert({ user_id: user.id, kind: 'exact', product_id: product.id, label: product.name })
  if (insErr) return { error: 'Toevoegen lukte niet' }
  revalidatePath('/lijst')
  return { ok: true }
}

export async function addFreeWish(text: string) {
  const { supabase, user } = await authed()
  const label = text.trim().slice(0, 120)
  if (label.length < 2) return { error: 'Typ wat je zoekt' }
  const { error } = await supabase
    .from('wishes')
    .insert({ user_id: user.id, kind: 'soort', label, query: label.toLowerCase() })
  if (error) return { error: 'Toevoegen lukte niet' }
  revalidatePath('/lijst')
  return { ok: true }
}

export async function updateWish(
  id: number,
  patch: { kind?: 'exact' | 'soort'; query?: string; max_unit_price?: number | null; status?: 'active' | 'paused' },
) {
  const { supabase, user } = await authed()
  const clean: Record<string, unknown> = {}
  if (patch.kind) clean.kind = patch.kind
  if (patch.query !== undefined) clean.query = patch.query.trim().toLowerCase().slice(0, 120) || null
  if (patch.max_unit_price !== undefined) {
    const v = patch.max_unit_price
    clean.max_unit_price = v === null || Number.isNaN(v) || v <= 0 ? null : Math.round(v * 100) / 100
  }
  if (patch.status) clean.status = patch.status
  const { error } = await supabase.from('wishes').update(clean).eq('id', id).eq('user_id', user.id)
  if (error) return { error: 'Opslaan lukte niet' }
  revalidatePath('/lijst')
  return { ok: true }
}

export async function deleteWish(id: number) {
  const { supabase, user } = await authed()
  const { error } = await supabase.from('wishes').delete().eq('id', id).eq('user_id', user.id)
  if (error) return { error: 'Verwijderen lukte niet' }
  revalidatePath('/lijst')
  return { ok: true }
}
