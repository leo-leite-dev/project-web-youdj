import { createContext } from 'react'
import type { QueueTrack } from '../services/djMusicQueueStore'
import type { RoomPlaybackMode } from '../../rooms/roomTypes'

export interface PlaybackQueue {
  roomId: string
  tracks: QueueTrack[]
  playbackMode: RoomPlaybackMode
  onTrackStarted: (requestId: string) => void
}

export interface DjPlaybackContextValue {
  queue: PlaybackQueue | null
  currentTrackId: string | null
  currentTrack: QueueTrack | null
  playedTrackIds: ReadonlySet<string>
  hasPlaybackStarted: boolean
  fullViewRoomId: string | null
  registerQueue(roomId: string, tracks: QueueTrack[], playbackMode: RoomPlaybackMode, onTrackStarted: (requestId: string) => void): void
  setFullView(roomId: string, active: boolean): void
  updatePlayback(currentId: string | null, playedIds: ReadonlySet<string>, hasStarted: boolean, currentTrack: QueueTrack | null): void
}

export const DjPlaybackContext = createContext<DjPlaybackContextValue | null>(null)
