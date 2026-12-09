// The bot's inbox: only signed activities from the actor that sent them get in.
import { apContext } from '../../../utils/activitypub/bot'
import { handleActivity } from '../../../utils/activitypub/inbox'
import { fetchActor } from '../../../utils/activitypub/remote'
import { parseSignature, verifyRequest } from '../../../utils/activitypub/signature'

const MAX_BODY_BYTES = 256 * 1024

function reject(statusCode: number, message: string): never {
  throw createError({ statusCode, statusMessage: message })
}

export default defineEventHandler(async (event) => {
  if (Number(getRequestHeader(event, 'content-length') ?? 0) > MAX_BODY_BYTES) reject(413, 'Too large')
  const body = (await readRawBody(event)) ?? ''
  let activity: Record<string, unknown>
  try {
    activity = JSON.parse(body) as Record<string, unknown>
  }
  catch {
    reject(400, 'Not JSON')
  }
  // Instances announce every deleted account; its key is already gone, and there is nothing to do.
  if (activity.type === 'Delete' && activity.actor === activity.object) {
    setResponseStatus(event, 202)
    return ''
  }

  const params = parseSignature(getRequestHeader(event, 'signature'))
  if (!params) reject(401, 'Missing HTTP signature')
  const ctx = apContext(event)
  const sender = await fetchActor(params.keyId.replace(/#.*$/, ''), ctx).catch(() => null)
  const key = sender?.publicKeys.find(k => k.id === params.keyId && k.owner === sender.id)
  if (!sender || !key || activity.actor !== sender.id) reject(401, 'Unknown signing key')
  const valid = verifyRequest(params, {
    method: event.method,
    path: event.path,
    header: name => getRequestHeader(event, name),
    body,
  }, key.publicKeyPem)
  if (!valid) reject(401, 'Invalid HTTP signature')

  handleActivity(activity, sender, ctx)
  setResponseStatus(event, 202)
  return ''
})
