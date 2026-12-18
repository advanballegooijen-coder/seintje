'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { toggleChain } from '@/app/winkels/actions'

export default function FollowButton({
  chainId,
  loggedIn,
  following,
}: {
  chainId: string
  loggedIn: boolean
  following: boolean
}) {
  const [on, setOn] = useState(following)
  const [pending, start] = useTransition()

  if (!loggedIn) {
    return (
      <Link className="btn" href="/aanmelden">
        🔔 Volgen
      </Link>
    )
  }

  return (
    <button
      className={on ? 'btn btn-light' : 'btn'}
      disabled={pending}
      aria-pressed={on}
      onClick={() => {
        const next = !on
        setOn(next)
        start(async () => {
          const res = await toggleChain(chainId, next)
          if (res.error) setOn(!next)
        })
      }}
    >
      {on ? '✓ Je volgt deze winkel' : '🔔 Volgen'}
    </button>
  )
}
