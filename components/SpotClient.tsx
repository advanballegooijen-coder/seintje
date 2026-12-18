'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { CHAIN_NAMES } from '@/lib/format'

type Chain = { id: string; name: string; kind: string; town: string | null }
type Actie = {
  title: string
  promo_text: string | null
  promo_price: number | null
  quantity_required: number | null
  regular_price: number | null
  starts_on: string | null
  ends_on: string | null
  zeker?: boolean
  mee: boolean
}
type Step = 'kies' | 'bezig' | 'controle' | 'klaar'

/** Verkleint een foto tot max 2000 px en maakt er een JPEG van (sneller en goedkoper lezen). */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 2000 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.85))
}

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
const show = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','))

export default function SpotClient({
  userId,
  chains,
  fixedChain,
  recent,
}: {
  userId: string
  chains: Chain[]
  fixedChain: string | null
  recent: { id: number; chain_id: string; status: string; created_at: string }[]
}) {
  const supabase = useRef(createClient()).current
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [chainId, setChainId] = useState(fixedChain ?? '')
  const [step, setStep] = useState<Step>('kies')
  const [spotId, setSpotId] = useState<number | null>(null)
  const [acties, setActies] = useState<Actie[]>([])
  const [error, setError] = useState('')
  const [result, setResult] = useState(0)
  const [preview, setPreview] = useState('')

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !chainId) return
    setError('')
    setStep('bezig')
    try {
      const blob = await shrink(file)
      setPreview(URL.createObjectURL(blob))
      const path = `${userId}/${crypto.randomUUID()}.jpg`
      const up = await supabase.storage.from('spots').upload(path, blob, { contentType: 'image/jpeg' })
      if (up.error) throw new Error('Uploaden lukte niet')
      const { data: spot, error: insErr } = await supabase
        .from('spots')
        .insert({ spotter_id: userId, chain_id: chainId, image_path: path })
        .select('id')
        .single()
      if (insErr || !spot) throw new Error('Opslaan lukte niet')
      setSpotId(spot.id)
      const { data, error: fnErr } = await supabase.functions.invoke('read-spot', { body: { spot_id: spot.id } })
      if (fnErr) {
        const detail = await fnErr.context?.json?.().catch(() => null)
        throw new Error(detail?.error ?? 'De foto kon niet gelezen worden')
      }
      const list = ((data?.acties ?? []) as Omit<Actie, 'mee'>[]).map((a) => ({ ...a, mee: true }))
      if (list.length === 0) throw new Error('Er zijn geen acties op de foto gevonden. Probeer een scherpere foto.')
      setActies(list)
      setStep('controle')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Er ging iets mis')
      setStep('kies')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function update(i: number, patch: Partial<Actie>) {
    setActies((a) => a.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  }

  async function publish() {
    if (!spotId) return
    setError('')
    setStep('bezig')
    const items = acties
      .filter((a) => a.mee && a.title.trim())
      .map(({ mee: _mee, zeker: _zeker, ...rest }) => rest)
    const { data, error } = await supabase.rpc('publish_spot', { p_spot_id: spotId, p_items: items })
    if (error) {
      setError('Publiceren lukte niet: ' + error.message)
      setStep('controle')
      return
    }
    setResult(Number(data ?? 0))
    setStep('klaar')
    router.refresh()
  }

  function reset() {
    setStep('kies')
    setActies([])
    setSpotId(null)
    setPreview('')
  }

  if (step === 'bezig') {
    return (
      <section className="panel" aria-live="polite">
        <h2 style={{ marginTop: 0 }}>Even geduld…</h2>
        <p>Seintje leest de foto. Dat duurt meestal 10 tot 30 seconden.</p>
        {preview && <img src={preview} alt="Jouw foto" style={{ maxHeight: 240, borderRadius: 12 }} />}
      </section>
    )
  }

  if (step === 'klaar') {
    return (
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Gedeeld! 🔔</h2>
        <p className="lead">
          {result} {result === 1 ? 'actie staat' : 'acties staan'} nu in Seintje. Iedereen met een passend product op de
          lijst krijgt een seintje.
        </p>
        <p>
          <button className="btn" onClick={reset}>Nog een foto</button>
        </p>
      </section>
    )
  }

  if (step === 'controle') {
    return (
      <section>
        <h2>Klopt dit?</h2>
        <p className="muted">Pas aan wat niet klopt. Haal het vinkje weg bij wat niet mee moet.</p>
        {preview && (
          <details style={{ marginBottom: 16 }}>
            <summary className="link-btn">Foto bekijken</summary>
            <img src={preview} alt="Jouw foto" style={{ marginTop: 8, borderRadius: 12 }} />
          </details>
        )}
        <div className="stack">
          {acties.map((a, i) => (
            <article key={i} className={`card${a.mee ? '' : ' paused'}`} style={a.mee ? undefined : { opacity: 0.55 }}>
              <label className="row" style={{ margin: 0, fontWeight: 700 }}>
                <input
                  type="checkbox"
                  checked={a.mee}
                  onChange={(e) => update(i, { mee: e.target.checked })}
                  style={{ width: 26, height: 26, accentColor: '#1f3529' }}
                />
                Meenemen
                {a.zeker === false && <span className="chip" style={{ background: '#f9eeda' }}>Even checken</span>}
              </label>
              <label htmlFor={`t-${i}`}>Product</label>
              <input id={`t-${i}`} className="input" value={a.title} onChange={(e) => update(i, { title: e.target.value })} />
              <label htmlFor={`a-${i}`}>Actie</label>
              <input
                id={`a-${i}`}
                className="input"
                placeholder="Bijvoorbeeld 1+1 gratis of 2 voor € 5"
                value={a.promo_text ?? ''}
                onChange={(e) => update(i, { promo_text: e.target.value })}
              />
              <div className="row" style={{ marginTop: 8 }}>
                <div>
                  <label htmlFor={`p-${i}`}>Je betaalt (€)</label>
                  <input
                    id={`p-${i}`}
                    className="input price-input"
                    inputMode="decimal"
                    value={show(a.promo_price)}
                    onChange={(e) => update(i, { promo_price: num(e.target.value) })}
                  />
                </div>
                <div>
                  <label htmlFor={`q-${i}`}>Voor aantal</label>
                  <input
                    id={`q-${i}`}
                    className="input price-input"
                    inputMode="numeric"
                    value={a.quantity_required ?? 1}
                    onChange={(e) => update(i, { quantity_required: Number(e.target.value) || 1 })}
                  />
                </div>
                <div>
                  <label htmlFor={`e-${i}`}>Geldig t/m</label>
                  <input
                    id={`e-${i}`}
                    className="input"
                    type="date"
                    value={a.ends_on ?? ''}
                    onChange={(e) => update(i, { ends_on: e.target.value || null })}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={publish} disabled={!acties.some((a) => a.mee)}>
            Delen met Seintje ({acties.filter((a) => a.mee).length})
          </button>
          <button className="link-btn" onClick={reset}>Annuleren</button>
        </div>
      </section>
    )
  }

  return (
    <section>
      {!fixedChain && (
        <>
          <h2>1. Welke winkel?</h2>
          <div className="grid2">
            {chains.map((c) => (
              <label key={c.id} className={`check${chainId === c.id ? ' on' : ''}`}>
                <input type="radio" name="chain" checked={chainId === c.id} onChange={() => setChainId(c.id)} />
                {c.name}
                {c.town ? <span className="muted small">{c.town}</span> : null}
              </label>
            ))}
          </div>
        </>
      )}

      <h2>{fixedChain ? 'Maak een foto' : '2. Maak een foto'}</h2>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} hidden id="foto" />
      <button className="btn btn-block" disabled={!chainId} onClick={() => fileRef.current?.click()}>
        📷 Foto maken of kiezen
      </button>
      {!chainId && <p className="hint">Kies eerst een winkel.</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {recent.length > 0 && (
        <>
          <h2>Jouw laatste spots</h2>
          <ul className="muted" style={{ paddingLeft: 20 }}>
            {recent.map((r) => (
              <li key={r.id}>
                {CHAIN_NAMES[r.chain_id] ?? r.chain_id} ·{' '}
                {new Date(r.created_at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })} · {r.status}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
