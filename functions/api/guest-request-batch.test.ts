import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequestPost } from './guest-request-batch'

const env = { SUPABASE_URL: 'https://supabase.example.test', SUPABASE_SERVICE_ROLE_KEY: 'batch-server-key' }
const guestId = 'a1111111-1111-4111-8111-111111111111'
const credential = 'a'.repeat(64)
const videoIds = ['abcdefghijk', 'abcdefghijl']

function request(body: unknown) {
  return new Request('https://example.test/api/guest-request-batch', { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' }, body: JSON.stringify(body) })
}

function body(ids = videoIds) {
  return { roomCode: 'ROOM000001', guestId, guestCredential: credential, acceptedLegal: true, videoIds: ids }
}

afterEach(() => vi.restoreAllMocks())

describe('guest request batch endpoint', () => {
  it('rejects repeated video IDs and oversized batches before contacting the backend', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const duplicate = await onRequestPost({ request: request(body([videoIds[0]!, videoIds[0]!])), env })
    const tooMany = await onRequestPost({ request: request(body([...videoIds, 'abcdefghijm', 'abcdefghijn', 'abcdefghijo', 'abcdefghijp'])), env })
    expect(duplicate.status).toBe(400)
    expect(tooMany.status).toBe(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('requires the server-confirmed VIP capability and submits each track through the existing request RPC', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const rpc = JSON.parse(String(init?.body)) as { p_private_code?: string; p_ip?: string }
      if (String(_input).includes('guest_can_select_multiple')) return Response.json(true)
      expect(rpc.p_ip).toBe('203.0.113.10')
      return Response.json({ received: true, private_code: rpc.p_private_code, auto_approved: true })
    })
    const response = await onRequestPost({ request: request(body()), env })
    const payload = await response.json() as { items: Array<{ received: boolean; privateCode?: string }> }
    expect(response.status).toBe(200)
    expect(payload.items).toHaveLength(2)
    expect(payload.items.every((item) => item.received && /^[a-f0-9]{64}$/.test(item.privateCode ?? ''))).toBe(true)
    expect(fetchSpy.mock.calls.filter(([url]) => String(url).includes('guest_can_select_multiple'))).toHaveLength(2)
    expect(fetchSpy.mock.calls.filter(([url]) => String(url).includes('submit_guest_request_with_identity'))).toHaveLength(2)
    expect(JSON.stringify(payload)).not.toContain(env.SUPABASE_SERVICE_ROLE_KEY)
  })

  it('does not submit if the server does not confirm an active VIP grant', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(false))
    const response = await onRequestPost({ request: request(body()), env })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ items: [
      { videoId: videoIds[0], received: false },
      { videoId: videoIds[1], received: false },
    ] })
    expect(fetchSpy).toHaveBeenCalledOnce()
  })

  it('returns prior individual receipts and stops when the existing per-item limit rejects a later request', async () => {
    let submitted = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (String(_input).includes('guest_can_select_multiple')) return Response.json(true)
      submitted += 1
      if (submitted > 1) return Response.json({ error: 'rate_limited' })
      const rpc = JSON.parse(String(init?.body)) as { p_private_code: string }
      return Response.json({ received: true, private_code: rpc.p_private_code })
    })
    const response = await onRequestPost({ request: request(body()), env })
    const payload = await response.json() as { items: Array<{ received: boolean; error?: string }> }
    expect(payload.items).toHaveLength(2)
    expect(payload.items[0]?.received).toBe(true)
    expect(payload.items[1]).toMatchObject({ received: false, error: 'Sala indisponível ou limite de pedidos atingido.' })
  })
})
