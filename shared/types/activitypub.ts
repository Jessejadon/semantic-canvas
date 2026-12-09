/** An artwork posted to the Fediverse by the bot. */
export interface ArtworkShare {
  /** Our own Note: the post's ID on the Fediverse. */
  noteUrl: string
  sharedAt: string
  /** The account it was delivered to, e.g. @you@mastodon.social. */
  target: string | null
  /** HTTP status from that account's inbox. */
  status: number | null
  /** The post opened on the target's own instance. */
  permalink: string | null
}
