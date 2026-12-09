'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { createClient } from '@/lib/supabase/client'
import { CHAIN_NAMES, euro } from '@/lib/format'
import { addFreeWish, addProductWish } from '@/app/lijst/actions'

type Result = { id: number; chain_id: string; name: string; size_text: string | null; price: number | null }

export default function ProductSearch({ chainIds, onAdded }: { chainIds: string[]; onAdded?: (msg: string) => void }) {
  const supabase = useRef(createClient()).current
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [loading, setLoading] = useState(false)
  const [added, setAdded] = useState<Set<number>>(new Set())
  const [, startTransition] = useTransition()
  const reqId = useRef(0)

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setResults([])
      return
    }
    const id = ++reqId.current
    setLoading(true)
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('search_products', {
        q: term,
        chain_ids: chainIds.length ? chainIds : null,
        lim: 20,
      })
      if (id === reqId.current) {
        setResults((data as Result[]) ?? [])
        setLoading(false)
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q, chainIds, supabase])

  function add(r: Result) {
    setAdded((s) => new Set(s).add(r.id))
    startTransition(async () => {
      const res = await addProductWish(r.id)
      onAdded?.(res.error ? res.error : res.already ? 'Staat al op je lijst' : 'Op je lijst gezet')
    })
  }

  function addFree() {
    const text = q.trim()
    startTransition(async () => {
      const res = await addFreeWish(text)
      onAdded?.(res.error ?? `"${text}" staat op je lijst`)
      if (!res.error) setQ('')
    })
  }

  return (
    <div>
      <label htmlFor="zoek" style={{ marginTop: 0 }}>Wat gebruik je vaak?</label>
      <input
        id="zoek"
        className="input input-big"
        type="search"
        placeholder="Bijvoorbeeld decaf, olijfolie of tandpasta"
        autoComplete="off"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {q.trim().length >= 2 && (
        <>
          <ul className="results" aria-live="polite">
            {results.map((r) => {
              const isAdded = added.has(r.id)
              return (
                <li key={r.id}>
                  <button className={`result${isAdded ? ' added' : ''}`} onClick={() => add(r)} disabled={isAdded}>
                    <span>
                      <span className="r-name">{r.name}</span>
                      <br />
                      <span className="r-meta">
                        <span className="chip">{CHAIN_NAMES[r.chain_id] ?? r.chain_id}</span>{' '}
                        {r.size_text ? `${r.size_text} · ` : ''}
                        {euro(r.price)}
                      </span>
                    </span>
                    <span className="r-add" aria-label={isAdded ? 'Toegevoegd' : 'Toevoegen'}>{isAdded ? '✓' : '+'}</span>
                  </button>
                </li>
              )
            })}
            {!loading && results.length === 0 && (
              <li style={{ padding: 16 }} className="muted">Niets gevonden bij jouw winkels.</li>
            )}
          </ul>
          <p>
            <button className="link-btn" onClick={addFree}>
              Merk maakt niet uit? Zet &ldquo;{q.trim()}&rdquo; op je lijst
            </button>
          </p>
        </>
      )}
    </div>
  )
}
