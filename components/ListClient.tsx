'use client'

import { useEffect, useState } from 'react'
import ProductSearch from './ProductSearch'
import WishCard, { type Wish } from './WishCard'

export default function ListClient({ wishes, chainIds }: { wishes: Wish[]; chainIds: string[] }) {
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <>
      <section className="panel">
        <ProductSearch chainIds={chainIds} onAdded={setToast} />
      </section>

      <h2>
        Op je lijst <span className="muted">({wishes.length})</span>
      </h2>
      {wishes.length === 0 ? (
        <p className="muted">
          Nog leeg. Zoek hierboven je eerste product, bijvoorbeeld je vaste koffie of shampoo, en tik op het plusje.
        </p>
      ) : (
        <div className="stack">
          {wishes.map((w) => (
            <WishCard key={w.id} wish={w} onMessage={setToast} />
          ))}
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
