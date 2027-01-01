import { HEADSTART_SECS } from '@lastout/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { isFramed } from '../../shared/plain-page'
import LandingPage, { metadata } from '../../../app/(trade)/landing/page'
import { Landing, Refusal } from './landing'
import { CLOSES, LIST } from './vote'

vi.mock('next/navigation', () => ({ usePathname: () => '/landing' }))

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('the landing', () => {
  const page = (now: number, fromList = false) => renderToStaticMarkup(<Landing now={now} fromList={fromList} />)
  const html = page(CLOSES - 3 * 86_400_000)
  const over = page(CLOSES)

  it('leads to the ships and to the launch', () => {
    expect(html).toMatch(/<a class="slab" href="\/ships">See the ships</)
    expect(over).toMatch(/<a class="slab yours" href="\/ships">See the ships</)
    expect(html).toMatch(/href="\/launch"[^>]*>Launch</)
    expect(html).toMatch(/<a class="slab" href="\/launch">Launch a ship</)
  })

  it('asks for the vote in the first scene and in the last one, while there is a vote', () => {
    const votes = [...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*>Vote for LastOut</g)]
    expect(votes.map((v) => v[1])).toEqual([LIST, LIST])
    expect(text(html)).toContain('Voting closes in 3 days')
  })

  it('stops asking at the second the vote closes', () => {
    expect(page(CLOSES - 1)).toContain(LIST)
    expect(over).not.toContain(LIST)
    expect(text(over)).not.toContain('Voting closes in')
    expect(over).toContain('aria-label="The vote is over."')
    expect(over).toMatch(/<a class="slab yours" href="\/ships">Go aboard</)
  })

  it('sends a visitor from the list back to it', async () => {
    expect(page(0, true).match(/>Back to the vote</g)).toHaveLength(2)
    for (const [from, fromList] of [['list', true], ['lists', false], [['list', 'list'], false], [undefined, false]] as const) {
      const searchParams = Promise.resolve({ from: from as string | string[] | undefined })
      expect((await LandingPage({ searchParams })).props).toMatchObject({ fromList })
    }
  })

  it('starts the clock of the horn at the shortest headstart', () => {
    expect(html).toMatch(/data-part="clock" class="clock">1:00</)
  })

  it('promises no more than the shortest headstart a captain may choose', () => {
    const said = [...text(html).matchAll(/(at least )?(\d+) seconds/g)]
    expect(said.length).toBeGreaterThanOrEqual(3)
    for (const [, least, seconds] of said) {
      expect(least).toBe('at least ')
      expect(Number(seconds)).toBe(HEADSTART_SECS.min)
    }
  })

  it('says for readers what the two lanes show', () => {
    expect(html).toMatch(/data-part="lanes" class="lanes" aria-hidden="true"/)
    expect(text(html)).toContain('Anywhere else the captain can sell first')
    expect(html).toMatch(/data-for="before" aria-pressed="true"/)
    expect(html).toMatch(/data-for="after" aria-pressed="false"/)
  })

  it('has one title, and a name for every part after it', () => {
    expect(html.match(/<h1/g)).toHaveLength(1)
    for (const id of ['order', 'cut', 'ballot']) {
      expect(html).toContain(`aria-labelledby="${id}"`)
      expect(html).toMatch(new RegExp(`<h2 id="${id}"[^>]*aria-label="`))
    }
    expect(html).toContain('aria-labelledby="horn"')
    expect(html).toContain('<h2 id="horn">The captain wants out</h2>')
  })

  it('stands in its own frame and stays out of search engines', () => {
    expect(isFramed('/landing')).toBe(true)
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })
})

describe('the refusal', () => {
  const html = renderToStaticMarkup(<Refusal onClose={() => undefined} />)

  it('is a dialog that names the error and admits that nothing was sent', () => {
    expect(html).toContain('role="alertdialog"')
    expect(text(html)).toContain('withdraw() fails: PassengersAboard')
    expect(text(html)).toContain('nothing was sent')
  })

  it('leads back to the ship and on to the real ones', () => {
    expect(html).toMatch(/<button[^>]*>Back to the ship</)
    expect(html).toContain('href="/ships"')
  })
})
