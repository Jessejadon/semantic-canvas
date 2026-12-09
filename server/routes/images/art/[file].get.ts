// Outside /art/*, which belongs to the artwork pages.
import { readArtworkImage } from '../../../utils/artworks'

export default defineEventHandler((event) => {
  const [, id] = getRouterParam(event, 'file')?.match(/^(.+)\.png$/) ?? []
  const png = id ? readArtworkImage(id) : null
  if (!png) throw createError({ statusCode: 404, statusMessage: 'Afbeelding niet gevonden' })
  setResponseHeaders(event, {
    'Content-Type': 'image/png',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Access-Control-Allow-Origin': '*',
  })
  return png
})
