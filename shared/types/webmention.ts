/** A page that links to an artwork, checked by fetching it. */
export interface Mention {
  source: string
  title: string | null
  author: string | null
  excerpt: string | null
  verifiedAt: string
}

export type SentStatus = 'sending' | 'accepted' | 'failed' | 'no-endpoint'

/** A page this artwork sent a Webmention to when it was saved. */
export interface SentMention {
  target: string
  status: SentStatus
  sentAt: string
  httpStatus: number | null
  error: string | null
}
