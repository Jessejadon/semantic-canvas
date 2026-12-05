// GET /api/search?q=vaas → DMG works whose title or maker name contains the term.
import type { WorkSearchResult } from '#shared/types/route'
import { sparqlConfig } from '../utils/sparql/config'
import { searchWorks } from '../utils/sparql/dmg'

export default defineEventHandler(async (event): Promise<WorkSearchResult[]> => {
  const q = String(getQuery(event).q ?? '').trim()
  if (q.length < 2 || q.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'q must be 2 to 100 characters' })
  }
  try {
    return await searchWorks(sparqlConfig(event).dmg, q)
  }
  catch (err) {
    console.error('[search]', err)
    throw createError({ statusCode: 502, statusMessage: 'De collectie van Design Museum Gent is niet bereikbaar' })
  }
})
