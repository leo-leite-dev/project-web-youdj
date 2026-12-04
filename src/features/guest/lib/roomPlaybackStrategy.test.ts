import { describe, expect, it } from 'vitest'
import type { QueueTrack } from '../services/djMusicQueueStore'
import { chooseNextTrack } from './roomPlaybackStrategy'

const tracks: QueueTrack[] = [
  { requestId: 'a', source: 'request', title: 'Atual', artist: 'Um', videoId: 'abcdefghijk', submittedUrl: null, guestName: 'G', genre: 'sertanejo' },
  { requestId: 'b', source: 'request', title: 'FIFO', artist: 'Dois', videoId: 'abcdefghijl', submittedUrl: null, guestName: 'G', genre: null },
  { requestId: 'c', source: 'request', title: 'Sugestão', artist: 'Três', videoId: 'abcdefghijm', submittedUrl: null, guestName: 'DJ', genre: 'sertanejo universitário' },
]

describe('chooseNextTrack', () => {
  it('uses FIFO by default without mutating or consuming queue entries', () => {
    const queueBefore = structuredClone(tracks)
    expect(chooseNextTrack(tracks, 'a', new Set(), 'fifo')).toEqual({ status: 'selected', track: tracks[1] })
    expect(tracks).toEqual(queueBefore)
  })

  it('ignores already played and non-playable requests', () => {
    const fixture = [{ ...tracks[0]!, videoId: null }, tracks[1]!, tracks[2]!]
    expect(chooseNextTrack(fixture, 'a', new Set(['b']), 'mixer')).toEqual({ status: 'selected', track: tracks[2] })
  })

  it('prefers the earliest pending request with a matching or trusted-affinity genre', () => {
    const fixture = [
      tracks[0]!,
      { ...tracks[1]!, requestId: 'unrelated', genre: 'rock' },
      { ...tracks[2]!, requestId: 'sertanejo-first', genre: 'sertanejo universitário' },
      { ...tracks[2]!, requestId: 'sertanejo-second', genre: 'sertanejo' },
    ]
    const before = structuredClone(fixture)

    expect(chooseNextTrack(fixture, 'a', new Set(), 'mixer')).toEqual({
      status: 'selected',
      track: fixture[2],
    })
    expect(fixture).toEqual(before)
  })

  it.each([
    ['no similar genre', { ...tracks[1]!, genre: 'rock' }],
    ['missing genre metadata', { ...tracks[1]!, genre: null }],
  ])('uses the first pending request in arrival order when there is %s', (_case, firstPending) => {
    const fixture = [tracks[0]!, firstPending, { ...tracks[2]!, requestId: 'also-not-similar', genre: 'pop' }]

    expect(chooseNextTrack(fixture, 'a', new Set(), 'mixer')).toEqual({
      status: 'selected',
      track: firstPending,
    })
  })

  it('uses FIFO when the current track has no reliable genre', () => {
    const fixture = [{ ...tracks[0]!, genre: null }, tracks[2]!, tracks[1]!]

    expect(chooseNextTrack(fixture, 'a', new Set(), 'mixer')).toEqual({
      status: 'selected',
      track: fixture[1],
    })
  })

  it('lets a DJ-added sertanejo track in fifth place skip unrelated queued tracks only in Mixer', () => {
    const gusttavo: QueueTrack = { ...tracks[0]!, source: 'dj', title: 'Gusttavo Lima', genre: 'sertanejo' }
    const queen: QueueTrack = { ...tracks[1]!, source: 'request', title: 'Queen', genre: 'rock' }
    const unrelatedDj: QueueTrack = { ...tracks[2]!, requestId: 'pop', source: 'dj', genre: 'pop' }
    const unrelatedGuest: QueueTrack = { ...tracks[2]!, requestId: 'unknown', source: 'request', genre: null }
    const zeze: QueueTrack = { ...tracks[2]!, requestId: 'zeze', source: 'dj', title: 'Zeze Di Camargo & Luciano', genre: 'sertanejo' }
    const queue = [gusttavo, queen, unrelatedDj, unrelatedGuest, zeze]
    const snapshot = structuredClone(queue)

    expect(chooseNextTrack(queue, gusttavo.requestId, new Set(), 'mixer')).toEqual({ status: 'selected', track: zeze })
    expect(chooseNextTrack(queue, gusttavo.requestId, new Set(), 'fifo')).toEqual({ status: 'selected', track: queen })
    expect(chooseNextTrack(queue.slice(1), gusttavo.requestId, new Set([gusttavo.requestId]), 'mixer', gusttavo))
      .toEqual({ status: 'selected', track: zeze })
    expect(queue).toEqual(snapshot)
  })

  it('falls back to a DJ-added track in queue order if there is no compatible genre', () => {
    const djTrack: QueueTrack = { ...tracks[1]!, source: 'dj', genre: 'rock' }
    const request: QueueTrack = { ...tracks[2]!, genre: 'pop' }
    expect(chooseNextTrack([tracks[0]!, djTrack, request], 'a', new Set(), 'mixer'))
      .toEqual({ status: 'selected', track: djTrack })
  })

  it('falls back to the first unplayed queued request when the current item is last', () => {
    const firstPending = { ...tracks[1]!, genre: 'rock' }
    const current = tracks[0]!

    expect(chooseNextTrack([firstPending, current], current.requestId, new Set([current.requestId]), 'fifo')).toEqual({
      status: 'selected',
      track: firstPending,
    })
  })
})
