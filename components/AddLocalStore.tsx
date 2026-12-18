'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

/** Alleen voor de beheerder: een lokale winkel toevoegen (bijv. een kaasmarkt). */
export default function AddLocalStore() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [town, setTown] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    const { data, error } = await createClient().rpc('add_local_chain', { p_name: name, p_town: town })
    setBusy(false)
    if (error) {
      setMsg('Toevoegen lukte niet: ' + error.message)
      return
    }
    setMsg(`${name} staat erin. Winkelpagina: /winkel/${data}`)
    setName('')
    setTown('')
    router.refresh()
  }

  if (!open) {
    return (
      <button className="link-btn" onClick={() => setOpen(true)}>
        + Lokale winkel toevoegen
      </button>
    )
  }

  return (
    <form onSubmit={save} className="card" style={{ marginTop: 12 }}>
      <label htmlFor="ls-name" style={{ marginTop: 0 }}>Naam van de winkel</label>
      <input id="ls-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Bijvoorbeeld Kaasmarkt" />
      <label htmlFor="ls-town">Plaats</label>
      <input id="ls-town" className="input" value={town} onChange={(e) => setTown(e.target.value)} placeholder="Bijvoorbeeld Andel" />
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" disabled={busy || !name.trim()}>Toevoegen</button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)}>Annuleren</button>
      </div>
      {msg && <p className="hint">{msg}</p>}
    </form>
  )
}
