'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Logo } from '@/components/Header'
import { createClient } from '@/lib/supabase/client'

type Step = 'email' | 'code'

export default function Aanmelden() {
  const router = useRouter()
  const supabase = createClient()
  const [step, setStep] = useState<Step>('email')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: true,
        data: name.trim() ? { first_name: name.trim() } : undefined,
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    })
    setBusy(false)
    if (error) {
      setError(
        error.status === 429
          ? 'Er zijn net te veel mails verstuurd. Probeer het over een paar minuten opnieuw.'
          : 'Dat lukte niet. Klopt je e-mailadres?',
      )
      return
    }
    setStep('code')
  }

  async function checkCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    setBusy(false)
    if (error) {
      setError('Die code klopt niet of is verlopen. Kijk nog eens in je mail.')
      return
    }
    router.push('/lijst')
    router.refresh()
  }

  return (
    <div className="wrap" style={{ maxWidth: 520 }}>
      <header className="top">
        <Logo />
      </header>

      {step === 'email' ? (
        <form onSubmit={sendCode}>
          <h1>Welkom bij Seintje</h1>
          <p className="lead">Vul je naam en e-mailadres in. Je krijgt een mail om in te loggen. Geen wachtwoord nodig.</p>

          <label htmlFor="name">Je voornaam</label>
          <input id="name" className="input" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />

          <label htmlFor="email">Je e-mailadres</label>
          <input
            id="email"
            className="input"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          {error && <p className="error" role="alert">{error}</p>}

          <p style={{ marginTop: 24 }}>
            <button className="btn btn-block" disabled={busy || !email}>
              {busy ? 'Even geduld…' : 'Stuur mij een mail'}
            </button>
          </p>
          <p className="muted small">Al eerder aangemeld? Vul gewoon je e-mailadres in.</p>
        </form>
      ) : (
        <form onSubmit={checkCode}>
          <h1>Kijk in je mail</h1>
          <p className="lead">
            We hebben een mail gestuurd naar <strong>{email}</strong>. Klik op de knop in die mail. Staat er een code in?
            Vul die dan hieronder in.
          </p>

          <label htmlFor="code">Code uit de mail</label>
          <input
            id="code"
            className="input input-big"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />

          {error && <p className="error" role="alert">{error}</p>}

          <p style={{ marginTop: 24 }}>
            <button className="btn btn-block" disabled={busy || code.length < 6}>
              {busy ? 'Even geduld…' : 'Inloggen'}
            </button>
          </p>
          <p>
            <button type="button" className="link-btn" onClick={() => setStep('email')}>
              Ander e-mailadres of opnieuw sturen
            </button>
          </p>
          <p className="muted small">Geen mail gezien? Kijk ook even bij ongewenste e-mail.</p>
        </form>
      )}
    </div>
  )
}
