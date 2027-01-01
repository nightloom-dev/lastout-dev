import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { harbour } from './data/harbour'
import { wallets } from './data/wallet'
import { placeFrom, titleOf, type Place } from './routes'
import { Captains } from './screens/captains/Captains'
import { Profile } from './screens/captains/Profile'
import { Card } from './screens/card/Card'
import { Landing } from './screens/Landing'
import { Launch } from './screens/launch/Launch'
import { Me } from './screens/me/Me'
import { System } from './screens/system/System'
import { VoyagePage } from './screens/voyage/Voyage'
import { useAlarm } from './ui/Alarm'
import { stopAsking } from './ui/dock'

/** For whoever builds with it, not for visitors, so nobody else has to wait for it. */
const Design = lazy(() => import('./screens/design/Design').then((m) => ({ default: m.Design })))

const here = () => placeFrom(window.location.hash)

export function App() {
  const [place, setPlace] = useState<Place>(here)
  useEffect(() => {
    const change = () => {
      stopAsking()
      setPlace(here())
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])

  useEffect(() => {
    // First the sea this browser remembers, then the wallet that sails on it.
    const stop = harbour.run()
    wallets.start()
    return stop
  }, [])

  // A new page starts at its top. From one ship to the next the page rolls back up to the picture.
  const before = useRef(place.page)
  useLayoutEffect(() => {
    const same = before.current === place.page
    before.current = place.page
    if ((place.page === 'voyage' && place.at === 'ships') || (place.page === 'system' && place.part)) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: same && !calm ? 'smooth' : 'instant' })
  }, [place])

  const title = titleOf(place)
  useAlarm(place.page === 'landing' ? title : `${title} | LastOut`)

  switch (place.page) {
    case 'landing':
      return <Landing />
    case 'launch':
      return <Launch symbol={place.symbol} />
    case 'me':
      return <Me />
    case 'captains':
      return <Captains />
    case 'captain':
      return <Profile key={place.who} who={place.who} />
    case 'card':
      return <Card />
    case 'system':
      return <System part={place.part} />
    case 'design':
      return (
        <Suspense>
          <Design />
        </Suspense>
      )
    case 'voyage':
      return <VoyagePage address={place.ship} ships={place.at === 'ships'} />
  }
}
