import { artworkImageBytes, recentArtworks } from '../utils/artworks'
import { rssFeed } from '../utils/rss'

const FEED_SIZE = 50

export default defineEventHandler((event) => {
  const { siteUrl } = useRuntimeConfig(event).public
  const items = recentArtworks(siteUrl, FEED_SIZE).map(artwork => ({ artwork, imageBytes: artworkImageBytes(artwork.id) }))
  setResponseHeaders(event, {
    'Content-Type': 'application/rss+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  })
  return rssFeed(items, siteUrl)
})
