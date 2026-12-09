// HTTP Signatures (draft-cavage-http-signatures-12), the variant Mastodon speaks, with node:crypto.
import { createHash, sign, verify, type KeyObject } from 'node:crypto'

const MAX_CLOCK_SKEW_MS = 12 * 60 * 60 * 1000

export const digestOf = (body: string) => `SHA-256=${createHash('sha256').update(body).digest('base64')}`

function signingString(names: string[], method: string, path: string, header: (name: string) => string | undefined): string {
  return names.map(name => name === '(request-target)'
    ? `${name}: ${method.toLowerCase()} ${path}`
    : `${name}: ${header(name) ?? ''}`).join('\n')
}

/** The headers to add to a request; fetch sends the matching Host itself. */
export function signedHeaders(method: 'GET' | 'POST', url: string, keyId: string, privateKey: KeyObject, body?: string) {
  const { host, pathname, search } = new URL(url)
  const values: Record<string, string> = { host, date: new Date().toUTCString() }
  if (body !== undefined) values.digest = digestOf(body)
  const names = ['(request-target)', ...Object.keys(values)]
  const signature = sign('sha256', Buffer.from(signingString(names, method, pathname + search, n => values[n])), privateKey)
  return {
    Date: values.date!,
    ...(values.digest ? { Digest: values.digest } : {}),
    Signature: `keyId="${keyId}",algorithm="rsa-sha256",headers="${names.join(' ')}",signature="${signature.toString('base64')}"`,
  }
}

export interface SignatureParams {
  keyId: string
  headers: string[]
  signature: string
}

export function parseSignature(header: string | undefined): SignatureParams | null {
  const fields = Object.fromEntries([...(header ?? '').matchAll(/(\w+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))
  if (!fields.keyId || !fields.signature) return null
  return { keyId: fields.keyId, headers: (fields.headers ?? 'date').toLowerCase().split(/\s+/), signature: fields.signature }
}

/** Checks the parts a forged or replayed POST would get wrong, then the signature itself. */
export function verifyRequest(params: SignatureParams, request: {
  method: string
  path: string
  header: (name: string) => string | undefined
  body: string
}, publicKeyPem: string): boolean {
  if (!['(request-target)', 'host', 'date', 'digest'].every(name => params.headers.includes(name))) return false
  if (request.header('digest') !== digestOf(request.body)) return false
  const date = Date.parse(request.header('date') ?? '')
  if (!(Math.abs(Date.now() - date) < MAX_CLOCK_SKEW_MS)) return false
  const signed = signingString(params.headers, request.method, request.path, request.header)
  return verify('sha256', Buffer.from(signed), publicKeyPem, Buffer.from(params.signature, 'base64'))
}
