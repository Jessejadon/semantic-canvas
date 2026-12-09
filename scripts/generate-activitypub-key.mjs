// A fresh RSA key for the ActivityPub bot. Changing it later breaks existing followers.
//   pnpm ap:keygen               → one .env line (NUXT_ACTIVITYPUB_PRIVATE_KEY)
//   pnpm ap:keygen <file.pem>    → a PEM file, for NUXT_ACTIVITYPUB_PRIVATE_KEY_FILE
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})

const file = process.argv[2]
if (!file) {
  console.log(`NUXT_ACTIVITYPUB_PRIVATE_KEY="${privateKey.trim().replace(/\n/g, String.raw`\n`)}"`)
}
else if (existsSync(file)) {
  console.error(`${file} already exists; not overwriting the bot's key.`)
  process.exit(1)
}
else {
  writeFileSync(file, privateKey, { mode: 0o600 })
  console.log(`Wrote ${file}. Upload it next to .output and set NUXT_ACTIVITYPUB_PRIVATE_KEY_FILE=${file}`)
}
