import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from './browser'

const SOLANA = ['solana:mainnet']
const flush = () => new Promise((done) => setTimeout(done))

interface Fake {
  name?: string
  chains?: readonly string[]
  connect?: (input?: { silent?: boolean }) => Promise<unknown>
}

/** A wallet the way the Wallet Standard describes one. */
function wallet({ name = 'Phantom', chains = SOLANA, connect }: Fake = {}) {
  const changes: ((change: unknown) => void)[] = []
  const calls = { connect: [] as unknown[], disconnect: 0 }
  const account = { address: 'Fake111111111111111111111111111111111111111', chains: SOLANA }
  return {
    calls,
    account,
    change: (accounts: unknown[]) => changes.forEach((fn) => fn({ accounts })),
    standard: {
      name,
      chains,
      accounts: [],
      features: {
        'standard:connect': {
          connect: (input?: { silent?: boolean }) => {
            calls.connect.push(input)
            return connect ? connect(input) : Promise.resolve({ accounts: [account] })
          },
        },
        'standard:disconnect': { disconnect: async () => void calls.disconnect++ },
        'standard:events': {
          on: (_: string, fn: (change: unknown) => void) => {
            changes.push(fn)
            return () => void changes.splice(changes.indexOf(fn), 1)
          },
        },
      },
    },
  }
}

type Register = (api: { register: (...wallets: unknown[]) => () => void }) => void

/** Wallets come either before the page is ready or after it, so both have to work. */
function announce(window: EventTarget, standard: unknown) {
  const register: Register = (api) => void api.register(standard)
  window.addEventListener('wallet-standard:app-ready', (e) => register((e as CustomEvent).detail))
  window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }))
}

async function open(kept: Record<string, unknown> = {}) {
  const browser = fakeBrowser(kept)
  vi.resetModules()
  const [{ wallets, insideLink }, { harbour }, { DEMO_WALLET }] = await Promise.all([import('../src/data/wallet'), import('../src/data/harbour'), import('../src/data/demo')])
  return { ...browser, wallets, harbour, insideLink, DEMO_WALLET }
}

afterEach(() => vi.unstubAllGlobals())

describe('the wallet button', () => {
  it('finds a wallet that was there before the page, and one that came after it', async () => {
    const { window, wallets } = await open()
    announce(window, wallet().standard)
    wallets.start()
    announce(window, wallet({ name: 'Solflare' }).standard)
    expect(wallets.choices.filter((c) => c.here).map((c) => c.name)).toEqual(['Phantom', 'Solflare'])
    expect(wallets.choices.filter((c) => !c.here).map((c) => c.name)).toEqual(['Backpack'])
  })

  it('leaves out wallets of other chains', async () => {
    const { window, wallets } = await open()
    wallets.start()
    announce(window, wallet({ name: 'Other', chains: ['eip155:1'] }).standard)
    expect(wallets.choices.some((c) => c.name === 'Other')).toBe(false)
  })

  it('connects, tells the harbour, and remembers only the name', async () => {
    const { window, wallets, harbour, read, store } = await open()
    const fake = wallet()
    wallets.start()
    announce(window, fake.standard)
    const asking = wallets.connect('Phantom')
    expect(wallets.connection.state).toBe('asking')
    await asking
    expect(wallets.connection).toEqual({ state: 'on', name: 'Phantom', address: fake.account.address, demo: false })
    expect(harbour.me).toBe(fake.account.address)
    expect(read('wallet')).toEqual({ name: 'Phantom', demo: false })
    expect(store.get('lastout.wallet')).not.toContain(fake.account.address)
  })

  it('says so when the wallet does not want to', async () => {
    const { window, wallets, harbour } = await open()
    wallets.start()
    announce(window, wallet({ connect: () => Promise.reject(new Error('no')) }).standard)
    await wallets.connect('Phantom')
    expect(wallets.connection).toMatchObject({ state: 'refused', name: 'Phantom' })
    expect(harbour.me).toBeNull()
  })

  it('does not listen to an answer that comes after you gave up', async () => {
    const { window, wallets } = await open()
    const fake = wallet()
    let answer = (_: unknown) => {}
    wallets.start()
    announce(window, wallet({ connect: () => new Promise((done) => (answer = done)) }).standard)
    const asking = wallets.connect('Phantom')
    wallets.cancel()
    answer({ accounts: [fake.account] })
    await asking
    expect(wallets.connection.state).toBe('none')
  })

  it('follows the account you pick in the wallet, and lets go when there is none', async () => {
    const { window, wallets, harbour } = await open()
    const fake = wallet()
    wallets.start()
    announce(window, fake.standard)
    await wallets.connect('Phantom')
    fake.change([{ address: 'Other', chains: SOLANA }])
    expect(harbour.me).toBe('Other')
    fake.change([])
    expect(wallets.connection.state).toBe('none')
    expect(harbour.me).toBeNull()
    expect(fake.calls.disconnect).toBe(0)
  })

  it('goes back to the last wallet without asking, and not to another one', async () => {
    const { window, wallets } = await open({ wallet: { name: 'Phantom', demo: false } })
    const [phantom, other] = [wallet(), wallet({ name: 'Solflare' })]
    announce(window, other.standard)
    announce(window, phantom.standard)
    wallets.start()
    await flush()
    expect(phantom.calls.connect).toEqual([{ silent: true }])
    expect(other.calls.connect).toEqual([])
    expect(wallets.connection).toMatchObject({ state: 'on', name: 'Phantom' })
  })

  it('tells the wallet when you leave', async () => {
    const { window, wallets, read } = await open()
    const fake = wallet()
    wallets.start()
    announce(window, fake.standard)
    await wallets.connect('Phantom')
    wallets.leave()
    expect(fake.calls.disconnect).toBe(1)
    expect(read('wallet')).toBeNull()
  })

  it('lends a demo wallet to whoever has none, also after a reload', async () => {
    const first = await open()
    first.wallets.start()
    first.wallets.useDemo()
    expect(first.wallets.connection).toEqual({ state: 'on', name: 'Demo wallet', address: first.DEMO_WALLET, demo: true })
    const again = await open({ wallet: first.read('wallet') })
    again.wallets.start()
    expect(again.harbour.me).toBe(again.DEMO_WALLET)
  })

  it('opens this very page inside a wallet on a phone', async () => {
    const { insideLink } = await open()
    const link = insideLink('https://phantom.com/ul/browse/', 'https://ship.example/app/#v/abc')
    expect(link).toBe('https://phantom.com/ul/browse/https%3A%2F%2Fship.example%2Fapp%2F%23v%2Fabc?ref=https%3A%2F%2Fship.example')
  })
})
