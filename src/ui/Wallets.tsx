import { useEffect, useRef } from 'react'
import { useWallet } from '../data/wallet'
import { ALLOWANCE } from '../data/world'
import { usd } from '../data/words'
import { stopAsking } from './dock'

const WHY: Record<string, string> = {
  board: 'to board',
  launch: 'to launch a ship',
  me: 'to see your ships',
  pay: 'to be paid',
}

/** Choosing a wallet. It takes the place of the pier until it is done, or stays there when the page is nothing without one. */
export function Wallets({ what, stay = false }: { what: string; stay?: boolean }) {
  const wallets = useWallet()
  const { connection, choices } = wallets
  const title = useRef<HTMLHeadingElement>(null)
  const on = connection.state === 'on'
  useEffect(() => {
    if (!stay) title.current?.focus()
  }, [stay])
  useEffect(() => {
    if (on) stopAsking()
  }, [on])
  const waiting = connection.state === 'asking' ? connection.name : null
  const close = () => {
    if (waiting) wallets.cancel()
    stopAsking()
  }
  return (
    <div
      className="wallets"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <h2 ref={title} className="title verdict" tabIndex={-1}>
        Connect a wallet{WHY[what] ? ` ${WHY[what]}` : ''}
      </h2>
      <div className="demo-wallet">
        <button type="button" className="slab go" onClick={() => wallets.useDemo()}>
          Borrow a demo wallet
        </button>
        <p className="small">It has {usd(ALLOWANCE)} of demo money, a ship of its own and a seat on another one. Nothing to install.</p>
      </div>
      <ul className="wallet-list">
        {choices.map((w) => (
          <li key={w.name}>
            {w.here ? (
              <button type="button" disabled={waiting !== null} onClick={() => void wallets.connect(w.name)}>
                {w.icon?.startsWith('data:image/') && <img src={w.icon} alt="" width={28} height={28} />}
                <b>{w.name}</b>
                <span>{waiting === w.name ? 'Answer in the wallet' : 'In this browser'}</span>
              </button>
            ) : (
              <a href={w.link} target={w.link.includes('/browse/') ? undefined : '_blank'} rel="noreferrer">
                <b>{w.name}</b>
                <span>{w.link.includes('/browse/') ? 'Open this page in it' : 'Get it'}</span>
              </a>
            )}
          </li>
        ))}
      </ul>
      {connection.state === 'refused' && (
        <p className="refusal" role="alert">
          {connection.why}
        </p>
      )}
      <p className="small soft">Your own wallet shows us its address and nothing else. We never ask it to sign: until the program is live, every trade here is a demo.</p>
      {(!stay || waiting) && (
        <button type="button" className="link back" onClick={close}>
          {waiting ? 'Stop waiting' : 'Not now'}
        </button>
      )}
    </div>
  )
}
