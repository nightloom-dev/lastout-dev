import { useHarbour } from '../data/harbour'
import { useWallet } from '../data/wallet'
import { count, short, usd } from '../data/words'
import type { Page } from '../routes'
import { askWallet } from './dock'
import { Wordmark } from './Wordmark'

interface Link {
  to: string
  name: string
  pages: Page[]
}

const LINKS: Link[] = [
  { to: '#terminal', name: 'Terminal', pages: ['voyage'] },
  { to: '#launch', name: 'Captain', pages: ['launch', 'me', 'captains', 'captain'] },
  { to: '#card', name: 'Virtual card', pages: ['card'] },
  { to: '#system', name: 'System', pages: ['system', 'design'] },
]
/** What belongs to a captain is on three pages, and they stand next to each other. */
const CAPTAIN: Link[] = [
  { to: '#launch', name: 'Launch', pages: ['launch'] },
  { to: '#me', name: 'Your ships', pages: ['me'] },
  { to: '#captains', name: 'All captains', pages: ['captains', 'captain'] },
]

interface Props {
  page: Page
  night?: boolean
  /** The pier is not at the side, so the wallet button has to stand here. */
  wallet?: boolean
}

export function Header({ page, night = false, wallet = false }: Props) {
  // The front page asks for one thing. The way in stays, the rest is at its end.
  const front = page === 'landing'
  const links = front ? LINKS.slice(0, 1) : LINKS
  return (
    <header className="header" data-night={night || undefined}>
      <a className="brand" href="#" aria-label="LastOut, front page">
        <Wordmark small night={night} />
      </a>
      <nav aria-label="Main">
        <Links of={links} page={page} />
      </nav>
      {LINKS[1].pages.includes(page) && (
        <nav className="sub-nav" aria-label="Captain">
          <Links of={CAPTAIN} page={page} />
        </nav>
      )}
      {wallet && <WalletButton short />}
    </header>
  )
}

const Links = ({ of, page }: { of: Link[]; page: Page }) =>
  of.map(({ to, name, pages }) => (
    <a key={to} href={to} aria-current={pages.includes(page) ? 'page' : undefined}>
      {name}
    </a>
  ))

/** Connect, or who you are and what is waiting for you. */
export function WalletButton({ short: brief = false }: { short?: boolean }) {
  const { connection } = useWallet()
  const harbour = useHarbour()
  if (connection.state !== 'on') {
    const asking = connection.state === 'asking'
    return (
      <button type="button" className="slab purse-button" disabled={asking} onClick={() => askWallet()}>
        {asking ? 'Connecting' : brief ? 'Connect' : 'Connect wallet'}
      </button>
    )
  }
  const aboard = harbour.aboard.length
  const due = harbour.fees?.due ?? 0
  const notes = [aboard ? count(aboard, 'ship') : '', due >= 0.01 ? `${usd(due)} due` : ''].filter(Boolean)
  return (
    <a className="purse" href="#me" aria-label={`Your ships. Wallet ${short(connection.address)}. ${notes.join(', ')}`}>
      <i className={`pane ${aboard ? 'you' : 'off'}`} />
      <b>{short(connection.address)}</b>
      {!brief && notes.length > 0 && <span>{notes.join(', ')}</span>}
    </a>
  )
}
