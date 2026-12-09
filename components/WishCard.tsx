'use client'

import { useState, useTransition } from 'react'
import { CHAIN_NAMES, euro, unitLabel, unitPrice } from '@/lib/format'
import { deleteWish, updateWish } from '@/app/lijst/actions'

export type Wish = {
  id: number
  kind: 'exact' | 'soort'
  label: string
  query: string | null
  max_unit_price: number | null
  status: 'active' | 'paused'
  product: {
    chain_id: string
    name: string
    size_text: string | null
    size_value: number | null
    size_unit: string | null
    price: number | null
  } | null
}

/** "Jumbo Olijfolie Extra Vierge 500 ml" -> "olijfolie extra vierge" (zonder huismerk en inhoud). */
function defaultQuery(label: string) {
  return label
    .toLowerCase()
    .replace(/\b(jumbo|ah|plus|lidl|dirk|spar|kruidvat|etos)\b/g, '')
    .replace(/\d+([.,]\d+)?\s*(x\s*\d+\s*)?(kg|g|gram|l|liter|ml|cl|stuks?|st)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export default function WishCard({ wish, onMessage }: { wish: Wish; onMessage?: (m: string) => void }) {
  const [pending, startTransition] = useTransition()
  const [query, setQuery] = useState(wish.query ?? defaultQuery(wish.label))
  const [maxPrice, setMaxPrice] = useState(wish.max_unit_price ? String(wish.max_unit_price).replace('.', ',') : '')
  const p = wish.product
  const unit = p?.size_unit ?? null
  const currentUnitPrice = p ? unitPrice(p.price, p.size_value, unit) : null

  function save(patch: Parameters<typeof updateWish>[1], msg = 'Opgeslagen') {
    startTransition(async () => {
      const res = await updateWish(wish.id, patch)
      onMessage?.(res.error ?? msg)
    })
  }

  return (
    <article className={`card wish${wish.status === 'paused' ? ' paused' : ''}`}>
      <div className="wish-head">
        <div>
          <h3 className="wish-title">{wish.kind === 'soort' && !p ? wish.label : p?.name ?? wish.label}</h3>
          {p && (
            <div className="muted small">
              <span className="chip">{CHAIN_NAMES[p.chain_id] ?? p.chain_id}</span>{' '}
              {p.size_text ? `${p.size_text} · ` : ''}normaal {euro(p.price)}
            </div>
          )}
          {wish.status === 'paused' && <div className="chip" style={{ marginTop: 6 }}>Gepauzeerd</div>}
        </div>
      </div>

      {p && (
        <div className="choice" role="group" aria-label="Welk product?">
          <button aria-pressed={wish.kind === 'exact'} disabled={pending} onClick={() => save({ kind: 'exact' })}>
            Alleen dit product
          </button>
          <button
            aria-pressed={wish.kind === 'soort'}
            disabled={pending}
            onClick={() => save({ kind: 'soort', query: query || defaultQuery(wish.label) })}
          >
            Elk merk is goed
          </button>
        </div>
      )}

      {wish.kind === 'soort' && (
        <div>
          <label htmlFor={`q-${wish.id}`} style={{ marginTop: 4 }}>Waar zoek je naar?</label>
          <div className="row">
            <input
              id={`q-${wish.id}`}
              className="input"
              style={{ flex: 1, minWidth: 200 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="btn btn-light" disabled={pending || query.trim().length < 2} onClick={() => save({ query })}>
              Bewaar
            </button>
          </div>
        </div>
      )}

      <div>
        <label htmlFor={`m-${wish.id}`} style={{ marginTop: 4 }}>
          Seintje als het goedkoper is dan <span className="muted">(mag leeg)</span>
        </label>
        <div className="row">
          <span aria-hidden>€</span>
          <input
            id={`m-${wish.id}`}
            className="input price-input"
            inputMode="decimal"
            placeholder="0,00"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value.replace(/[^\d,.]/g, ''))}
          />
          <span>{unitLabel(unit)}</span>
          <button
            className="btn btn-light"
            disabled={pending}
            onClick={() => save({ max_unit_price: maxPrice ? Number(maxPrice.replace(',', '.')) : null })}
          >
            Bewaar
          </button>
        </div>
        <p className="hint">
          Leeg = een seintje bij elke aanbieding.
          {currentUnitPrice ? ` Nu normaal ${euro(currentUnitPrice)} ${unitLabel(unit)}.` : ''}
        </p>
      </div>

      <div className="actions">
        <button
          className="link-btn"
          disabled={pending}
          onClick={() =>
            save(
              { status: wish.status === 'active' ? 'paused' : 'active' },
              wish.status === 'active' ? 'Gepauzeerd' : 'Weer actief',
            )
          }
        >
          {wish.status === 'active' ? 'Even pauzeren' : 'Weer aanzetten'}
        </button>
        <button
          className="link-btn danger"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const res = await deleteWish(wish.id)
              onMessage?.(res.error ?? 'Verwijderd')
            })
          }
        >
          Verwijderen
        </button>
      </div>
    </article>
  )
}
