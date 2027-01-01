import { HEADSTART_SECS } from '@lastout/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { isFramed } from '../../shared/plain-page'
import { metadata } from '../../../app/(trade)/landing/page'
import { Landing } from './landing'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('the landing', () => {
  const html = renderToStaticMarkup(<Landing />)

  it('leads to the ships and to the launch', () => {
    expect(html).toMatch(/<a class="slab yours" href="\/ships">See the ships</)
    expect(html).toMatch(/href="\/launch"[^>]*>Launch</)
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
    for (const id of ['order']) {
      expect(html).toContain(`aria-labelledby="${id}"`)
      expect(html).toMatch(new RegExp(`<h2 id="${id}"[^>]*aria-label="`))
    }
  })

  it('stands in its own frame and stays out of search engines', () => {
    expect(isFramed('/landing')).toBe(true)
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })
})
