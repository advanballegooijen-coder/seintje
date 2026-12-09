import Link from 'next/link'
import Header from '@/components/Header'
import { getUser } from '@/lib/supabase/server'

export default async function Home() {
  const { user } = await getUser()
  const cta = user ? '/lijst' : '/aanmelden'

  return (
    <div className="wrap">
      <Header loggedIn={!!user} />

      <section className="hero">
        <p className="eyebrow">Minder zoeken. Meer meepakken.</p>
        <h1>
          Jouw favorieten.
          <br />
          Op het juiste <span className="mark">moment.</span>
        </h1>
        <p className="lead">
          Die ene koffie. Goede olijfolie. Je vaste shampoo. Jij zegt wat je gebruikt, Seintje geeft een seintje als
          het in de aanbieding is.
        </p>
        <p>
          <Link className="btn" href={cta}>
            {user ? 'Naar mijn lijst' : 'Begin gratis'}
          </Link>
        </p>
        <p className="muted small">Gratis. Geen app nodig. Geen wachtwoord.</p>
      </section>

      <h2>Zo werkt het</h2>
      <ol className="steps">
        <li>
          <span className="num">1</span>
          <div>
            <strong>Zet je vaste boodschappen op je lijst.</strong>
            <div className="muted">Typ bijvoorbeeld &ldquo;decaf&rdquo; en tik op het plusje.</div>
          </div>
        </li>
        <li>
          <span className="num">2</span>
          <div>
            <strong>Kies je winkels.</strong>
            <div className="muted">Jumbo, Albert Heijn, Kruidvat, Etos en meer.</div>
          </div>
        </li>
        <li>
          <span className="num">3</span>
          <div>
            <strong>Krijg één bericht per week.</strong>
            <div className="muted">Alleen als er iets van jouw lijst in de aanbieding is. Per e-mail, binnenkort ook via WhatsApp.</div>
          </div>
        </li>
      </ol>

      <div className="example" aria-label="Voorbeeld van een seintje">
        <p className="ex-title">Hoi Ad, deze week 2 seintjes 🔔</p>
        <p>Douwe Egberts Lungo Decaf · Jumbo · € 4,33 (was € 6,19)</p>
        <p>Andrélon Oil &amp; Care · Kruidvat · 1+1 gratis</p>
        <p className="small" style={{ opacity: 0.75, marginTop: 10 }}>Voorbeeld, geen echte aanbieding.</p>
      </div>

      <h2>Bij jouw winkels</h2>
      <div className="chains">
        <span>Jumbo</span><span>Albert Heijn</span><span>PLUS</span><span>Lidl</span><span>Dirk</span><span>SPAR</span>
        <span>Kruidvat (binnenkort)</span><span>Etos (binnenkort)</span>
      </div>

      <footer className="footer">Seintje · voor de boodschappen die je écht gebruikt · regio Altena</footer>
    </div>
  )
}
