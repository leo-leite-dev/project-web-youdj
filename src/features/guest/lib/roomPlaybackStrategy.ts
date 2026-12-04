import type { RoomPlaybackMode } from '../../rooms/roomTypes'
import type { QueueTrack } from '../services/djMusicQueueStore'

export type NextTrackSelection =
  | { status: 'selected'; track: QueueTrack }
  | { status: 'empty' }

const trustedGenreFamilies: Readonly<Record<string, string>> = {
  sertanejo: 'sertanejo',
  'sertanejo universitário': 'sertanejo',
  'sertanejo raiz': 'sertanejo',
  forró: 'forró',
  pagode: 'pagode',
  samba: 'samba',
  funk: 'funk',
  pop: 'pop',
  rock: 'rock',
  eletrônico: 'eletrônico',
}

function trustedGenreFamily(genre: string | null | undefined): string | null {
  if (!genre) return null
  const normalized = genre.normalize('NFKC').trim().toLocaleLowerCase('pt-BR')
  return trustedGenreFamilies[normalized] ?? null
}

export function chooseNextTrack(
  tracks: QueueTrack[],
  currentId: string | null,
  playedIds: ReadonlySet<string>,
  mode: RoomPlaybackMode,
  currentTrackOverride?: QueueTrack | null,
): NextTrackSelection {
  const currentIndex = currentId ? tracks.findIndex((track) => track.requestId === currentId) : -1
  const isPlayablePending = (track: QueueTrack) =>
    track.videoId !== null && /^[A-Za-z0-9_-]{11}$/.test(track.videoId)
      && track.requestId !== currentId && !playedIds.has(track.requestId)
  const orderedCandidates = tracks
    .slice(currentIndex + 1)
    .filter(isPlayablePending)
  const eligibleCandidates = orderedCandidates.length > 0
    ? orderedCandidates
    : tracks.filter(isPlayablePending)
  const candidates = mode === 'mixer'
    ? eligibleCandidates.filter((track) => track.source === 'request')
    : eligibleCandidates

  if (candidates.length === 0) return { status: 'empty' }

  if (mode === 'mixer') {
    const current = currentTrackOverride ?? tracks.find((track) => track.requestId === currentId)
    const currentFamily = trustedGenreFamily(current?.genre)
    if (currentFamily) {
      const similar = candidates.find((track) => trustedGenreFamily(track.genre) === currentFamily)
      if (similar) return { status: 'selected', track: similar }
    }
  }

  return { status: 'selected', track: candidates[0]! }
}
