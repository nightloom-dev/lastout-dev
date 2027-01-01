import { describe, expect, it } from 'vitest'
import { checked, signatureOf, verify } from '../src/data/signature'

describe('the signature of a webhook', () => {
  it('is HMAC-SHA256 in hex: the second case of RFC 4231', async () => {
    expect(await signatureOf('what do ya want for nothing?', 'Jefe')).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843')
  })

  it('fits one body and one key', async () => {
    const body = '{"type":"card.issued"}'
    const signature = await signatureOf(body, 'key')
    expect(await verify(body, signature, 'key')).toBe(true)
    expect(await verify(`${body} `, signature, 'key')).toBe(false)
    expect(await verify(body, signature, 'other')).toBe(false)
  })

  it('is refused when it is not one', async () => {
    for (const wrong of ['', 'zz', 'ab'.repeat(31), `0x${'ab'.repeat(31)}`, 'AB'.repeat(32)]) expect(await verify('{}', wrong, 'key')).toBe(false)
  })

  it('can be made and checked in the sandbox', async () => {
    expect(await checked('{}')).toBe(true)
  })
})
