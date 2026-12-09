// Prints a fresh RSA key for the ActivityPub bot as one .env line. Changing it later breaks existing followers.
import { generateKeyPairSync } from 'node:crypto'

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
console.log(`NUXT_ACTIVITYPUB_PRIVATE_KEY="${privateKey.trim().replace(/\n/g, String.raw`\n`)}"`)
