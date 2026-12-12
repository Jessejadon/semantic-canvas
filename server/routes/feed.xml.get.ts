import { recentArtworks } from '../utils/artworks'
import { rssFeed } from '../utils/rss'

const FEED_SIZE = 50

export default defineEventHandler((event) => {
  const { siteUrl } = useRuntimeConfig(event).public
  setResponseHeaders(event, {
    'Content-Type': 'application/rss+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  })
  return rssFeed(recentArtworks(siteUrl, FEED_SIZE), siteUrl)
})
