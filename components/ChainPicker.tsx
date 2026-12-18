'use client'

import { useOptimistic, useTransition } from 'react'
import { toggleChain } from '@/app/winkels/actions'

type Chain = { id: string; name: string; kind: string }

export default function ChainPicker({ chains, selected }: { chains: Chain[]; selected: string[] }) {
  const [, startTransition] = useTransition()
  const [sel, setSel] = useOptimistic(new Set(selected), (s: Set<string>, a: { id: string; on: boolean }) => {
    const n = new Set(s)
    if (a.on) n.add(a.id)
    else n.delete(a.id)
    return n
  })

  const groups: [string, string][] = [
    ['supermarkt', 'Supermarkten'],
    ['drogist', 'Drogisterijen'],
    ['lokaal', 'Lokale winkels'],
  ]

  return (
    <>
      {groups.map(([kind, title]) => (
        chains.some((c) => c.kind === kind) && (
        <section key={kind}>
          <h2>{title}</h2>
          <div className="grid2">
            {chains
              .filter((c) => c.kind === kind)
              .map((c) => {
                const on = sel.has(c.id)
                return (
                  <label key={c.id} className={`check${on ? ' on' : ''}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => {
                        const next = e.target.checked
                        startTransition(async () => {
                          setSel({ id: c.id, on: next })
                          await toggleChain(c.id, next)
                        })
                      }}
                    />
                    {c.name}
                  </label>
                )
              })}
          </div>
        </section>
        )
      ))}
    </>
  )
}
