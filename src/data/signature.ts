/**
 * The signature of a webhook: HMAC-SHA256 of the raw body, in hex. In the sandbox the
 * browser signs and checks with a key that is public, to show what the server will do
 * with the secret one.
 */
const SANDBOX_KEY = 'lastout-sandbox'

const bytes = (text: string) => new TextEncoder().encode(text)
const keyOf = (secret: string, use: 'sign' | 'verify') => crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [use])

export async function signatureOf(body: string, secret: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await keyOf(secret, 'sign'), bytes(body))
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function verify(body: string, signature: string, secret: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(signature)) return false
  const mac = Uint8Array.from(signature.match(/../g)!, (pair) => parseInt(pair, 16))
  return crypto.subtle.verify('HMAC', await keyOf(secret, 'verify'), mac, bytes(body))
}

/** Sign an event of the sandbox and check it. False where the browser has no crypto for it. */
export async function checked(body: string): Promise<boolean> {
  try {
    return await verify(body, await signatureOf(body, SANDBOX_KEY), SANDBOX_KEY)
  } catch {
    return false
  }
}
