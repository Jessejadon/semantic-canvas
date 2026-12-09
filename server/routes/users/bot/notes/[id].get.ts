import { artworkPath } from '../../../../utils/artworks'
import { sendActivityJson, wantsActivityJson } from '../../../../utils/activitypub/bot'
import { getNote } from '../../../../utils/activitypub/store'

/** The shared post's ID; people who open it in a browser land on the artwork. */
export default defineEventHandler((event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const note = getNote(id)
  if (!note) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  if (!wantsActivityJson(event)) return sendRedirect(event, artworkPath(id))
  return sendActivityJson(event, note)
})
