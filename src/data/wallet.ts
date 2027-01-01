/**
 * The wallet button. It speaks the Wallet Standard directly: every Solana wallet
 * in the browser answers to two events, so no library is needed.
 *
 * Connecting is real and gives us an address. Nothing is ever signed yet: the
 * program is not connected, so every trade happens in the demo.
 */
import { useSyncExternalStore } from 'react'
import { DEMO_WALLET } from './demo'
import { harbour } from './harbour'
import { keep, readKept } from './keep'

interface Account {
  address: string
  chains: readonly string[]
}

interface StandardWallet {
  name: string
  icon?: string
  chains: readonly string[]
  accounts: readonly Account[]
  features: Record<string, unknown>
}

interface ConnectFeature {
  connect(input?: { silent?: boolean }): Promise<{ accounts: readonly Account[] }>
}
interface DisconnectFeature {
  disconnect(): Promise<void>
}
interface EventsFeature {
  on(event: 'change', fn: (change: { accounts?: readonly Account[] }) => void): () => void
}

export interface WalletChoice {
  name: string
  icon?: string
  /** It is in this browser. */
  here: boolean
  /** Where to get it, or on a phone the link that opens this page inside it. */
  link: string
}

export type Connection =
  | { state: 'none' }
  | { state: 'asking'; name: string }
  | { state: 'refused'; name: string; why: string }
  | { state: 'on'; name: string; address: string; demo: boolean }

interface Kept {
  name: string
  demo: boolean
}

/** Ways to open a page inside the browser of a wallet, as their docs give them. */
const KNOWN = [
  { name: 'Phantom', site: 'https://phantom.com/download', inside: 'https://phantom.com/ul/browse/' },
  { name: 'Solflare', site: 'https://www.solflare.com/download/', inside: 'https://solflare.com/ul/v1/browse/' },
  { name: 'Backpack', site: 'https://backpack.app/download', inside: 'https://backpack.app/ul/v1/browse/' },
] as const

export function insideLink(base: string, page: string): string {
  const { origin } = new URL(page)
  return `${base}${encodeURIComponent(page)}?ref=${encodeURIComponent(origin)}`
}

const solana = (chains: readonly string[]) => chains.some((c) => c.startsWith('solana:'))

class Wallets {
  connection: Connection = { state: 'none' }
  private found: StandardWallet[] = []
  private listeners = new Set<() => void>()
  private version = 0
  private forget: (() => void) | null = null
  private take = 0

  /** Ask who is there, and go back to the wallet that was used last time. */
  start() {
    const register = (...wallets: StandardWallet[]) => {
      for (const w of wallets) {
        if (this.found.includes(w) || !solana(w.chains) || !w.features['standard:connect']) continue
        this.found.push(w)
        this.back(w)
      }
      this.changed()
      return () => {
        this.found = this.found.filter((w) => !wallets.includes(w))
        this.changed()
      }
    }
    const api = Object.freeze({ register })
    window.addEventListener('wallet-standard:register-wallet', (e) => {
      const { detail } = e as CustomEvent<(api: { register: typeof register }) => void>
      if (typeof detail === 'function') detail(api)
    })
    window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }))
    if (readKept<Kept>('wallet')?.demo) this.useDemo()
  }

  /** Silently: a wallet that has forgotten us shows no window of its own. */
  private back(wallet: StandardWallet) {
    const kept = readKept<Kept>('wallet')
    if (!kept || kept.demo || kept.name !== wallet.name || this.connection.state !== 'none') return
    const feature = wallet.features['standard:connect'] as ConnectFeature
    feature.connect({ silent: true }).then(
      ({ accounts }) => {
        const account = accounts.find((a) => solana(a.chains))
        if (account && this.connection.state === 'none') this.settle(wallet, account)
      },
      () => {},
    )
  }

  get choices(): WalletChoice[] {
    const phone = window.matchMedia('(pointer: coarse)').matches
    const here = this.found.map((w) => ({ name: w.name, icon: w.icon, here: true, link: '' }))
    const rest = KNOWN.filter((k) => !this.found.some((w) => w.name.startsWith(k.name))).map((k) => ({
      name: k.name,
      here: false,
      link: phone ? insideLink(k.inside, window.location.href) : k.site,
    }))
    return [...here, ...rest]
  }

  async connect(name: string) {
    const wallet = this.found.find((w) => w.name === name)
    if (!wallet) return
    const take = ++this.take
    this.set({ state: 'asking', name })
    try {
      const { accounts } = await (wallet.features['standard:connect'] as ConnectFeature).connect()
      if (take !== this.take) return
      const account = accounts.find((a) => solana(a.chains))
      if (!account) throw new Error('no account')
      this.settle(wallet, account)
    } catch {
      if (take === this.take) this.set({ state: 'refused', name, why: `${name} did not connect. Nothing was signed. Try again, or look around with the demo wallet.` })
    }
  }

  private settle(wallet: StandardWallet, account: Account) {
    this.forget?.()
    keep('wallet', { name: wallet.name, demo: false } satisfies Kept)
    this.set({ state: 'on', name: wallet.name, address: account.address, demo: false })
    const events = wallet.features['standard:events'] as EventsFeature | undefined
    this.forget =
      events?.on('change', ({ accounts }) => {
        if (!accounts) return
        const next = accounts.find((a) => solana(a.chains))
        if (next) this.set({ state: 'on', name: wallet.name, address: next.address, demo: false })
        else this.leave(false)
      }) ?? null
  }

  /** A wallet for looking around: it has a past, and no money that is real. */
  useDemo() {
    this.take++
    this.forget?.()
    this.forget = null
    keep('wallet', { name: 'Demo wallet', demo: true } satisfies Kept)
    this.set({ state: 'on', name: 'Demo wallet', address: DEMO_WALLET, demo: true })
  }

  leave(tell = true) {
    this.take++
    const was = this.connection
    this.forget?.()
    this.forget = null
    keep('wallet', null)
    this.set({ state: 'none' })
    if (!tell || was.state !== 'on' || was.demo) return
    const wallet = this.found.find((w) => w.name === was.name)
    const feature = wallet?.features['standard:disconnect'] as DisconnectFeature | undefined
    feature?.disconnect().catch(() => {})
  }

  /** Stop waiting for a wallet that does not answer. */
  cancel() {
    this.take++
    this.set({ state: 'none' })
  }

  private set(connection: Connection) {
    this.connection = connection
    harbour.greet(connection.state === 'on' ? connection.address : null)
    this.changed()
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  snapshot = () => this.version

  private changed() {
    this.version++
    for (const fn of this.listeners) fn()
  }
}

export const wallets = new Wallets()

export function useWallet(): Wallets {
  useSyncExternalStore(wallets.subscribe, wallets.snapshot)
  return wallets
}
