import { onRequestPost as submitSingleRequest } from './guest-requests'

interface Env { SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string }
type PagesFunction<E> = (context: { request: Request; env: E }) => Response | Promise<Response>
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const GUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/
const MAX_BATCH_SIZE = 5

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: unknown
  try {
    const raw = await request.text()
    if (raw.length > 8192) return json({ error: 'Solicitação inválida.' }, 413)
    body = JSON.parse(raw) as unknown
  } catch { return json({ error: 'Solicitação inválida.' }, 400) }

  if (!isRecord(body) || typeof body.roomCode !== 'string' || !/^[A-Za-z0-9]{10}$/.test(body.roomCode)
    || typeof body.guestId !== 'string' || !GUEST_ID_PATTERN.test(body.guestId)
    || typeof body.guestCredential !== 'string' || !/^[a-f0-9]{64}$/.test(body.guestCredential)
    || body.acceptedLegal !== true || !Array.isArray(body.videoIds)
    || body.videoIds.length < 1 || body.videoIds.length > MAX_BATCH_SIZE
    || body.videoIds.some((id) => typeof id !== 'string' || !VIDEO_ID_PATTERN.test(id))
    || new Set(body.videoIds).size !== body.videoIds.length) {
    return json({ error: 'Selecione de 1 a 5 músicas diferentes e aceite os termos antes de enviar.' }, 400)
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Envio temporariamente indisponível.' }, 503)

  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '')
  const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, 'content-type': 'application/json' }
  const internalRequestHeaders = new Headers({ 'content-type': 'application/json' })
  const clientIp = request.headers.get('CF-Connecting-IP')
  if (clientIp) internalRequestHeaders.set('CF-Connecting-IP', clientIp)
  const items: Array<{ videoId: string; received: true; privateCode: string; autoApproved: boolean } | { videoId: string; received: false; error: string }> = []

  const requestedVideoIds = body.videoIds as string[]
  for (let index = 0; index < requestedVideoIds.length; index += 1) {
    const videoId = requestedVideoIds[index]!
    try {
      const eligibility = await fetch(`${baseUrl}/rest/v1/rpc/guest_can_select_multiple`, {
        method: 'POST', headers,
        body: JSON.stringify({ p_code: body.roomCode.trim().toUpperCase(), p_guest_id: body.guestId.toLowerCase(), p_guest_credential: body.guestCredential }),
      })
      if (!eligibility.ok) {
        const error = 'A seleção múltipla VIP está temporariamente indisponível.'
        for (const remainingVideoId of requestedVideoIds.slice(index)) items.push({ videoId: remainingVideoId, received: false, error })
        break
      }
      if (await eligibility.json().catch(() => false) !== true) {
        const error = 'A seleção múltipla está disponível somente para VIPs ativos desta sala.'
        for (const remainingVideoId of requestedVideoIds.slice(index)) items.push({ videoId: remainingVideoId, received: false, error })
        break
      }

      const singleResponse = await submitSingleRequest({
        request: new Request('https://internal.example/api/guest-requests', {
          method: 'POST', headers: internalRequestHeaders,
          body: JSON.stringify({
            roomCode: body.roomCode,
            guestId: body.guestId,
            guestCredential: body.guestCredential,
            acceptedLegal: true,
            request: { kind: 'youtube', video: { videoId } },
          }),
        }),
        env,
      })
      const result: unknown = await singleResponse.json().catch(() => null)
      if (!singleResponse.ok || !isRecord(result) || result.received !== true || typeof result.privateCode !== 'string') {
        const message = isRecord(result) && typeof result.error === 'string' ? result.error : 'Não foi possível enviar esta música.'
        items.push({ videoId, received: false, error: message })
        if (singleResponse.status === 429 || singleResponse.status === 503) {
          for (const remainingVideoId of requestedVideoIds.slice(index + 1)) items.push({ videoId: remainingVideoId, received: false, error: message })
          break
        }
        continue
      }
      items.push({ videoId, received: true, privateCode: result.privateCode, autoApproved: result.autoApproved === true })
    } catch {
      const error = 'Falha de conexão ao enviar esta música.'
      for (const remainingVideoId of requestedVideoIds.slice(index)) items.push({ videoId: remainingVideoId, received: false, error })
      break
    }
  }

  return json({ items }, 200)
}
