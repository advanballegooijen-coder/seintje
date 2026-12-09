import Link from 'next/link'

type Props = { active?: 'lijst' | 'winkels'; loggedIn: boolean }

export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="Seintje, naar de startpagina">
      <span className="logo-mark" aria-hidden>🔔</span>
      <span>
        seintje<span className="logo-dot">.</span>
      </span>
    </Link>
  )
}

export default function Header({ active, loggedIn }: Props) {
  return (
    <header className="top">
      <Logo />
      <nav className="nav" aria-label="Hoofdmenu">
        {loggedIn ? (
          <>
            <Link href="/lijst" aria-current={active === 'lijst' ? 'page' : undefined}>Mijn lijst</Link>
            <Link href="/winkels" aria-current={active === 'winkels' ? 'page' : undefined}>Mijn winkels</Link>
            <form action="/uitloggen" method="post">
              <button type="submit">Uitloggen</button>
            </form>
          </>
        ) : (
          <Link href="/aanmelden">Inloggen</Link>
        )}
      </nav>
    </header>
  )
}
