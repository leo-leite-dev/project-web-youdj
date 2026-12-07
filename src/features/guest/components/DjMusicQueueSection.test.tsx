import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DjMusicQueueStore } from '../services/djMusicQueueStore'
import type { YouTubePlayerCallbacks, YouTubePlayerFactory } from '../services/youtubeIframePlayer'
import * as youtubePlayer from '../services/youtubeIframePlayer'
import * as requestApi from '../services/guestRequestApi'
import { DjPlaybackHost, DjPlaybackProvider } from './DjPlaybackProvider'
import { DjQueuePlayer } from './DjQueuePlayer'
import { DjMusicQueueSection } from './DjMusicQueueSection'

const queue = [
  { requestId: 'request-a', source: 'request' as const, title: 'Primeira', artist: 'Artista A', videoId: 'abcdefghijk', submittedUrl: null, guestName: 'Convidado A', genre: 'sertanejo' },
  { requestId: 'request-b', source: 'request' as const, title: 'Segunda', artist: 'Artista B', videoId: 'abcdefghijl', submittedUrl: null, guestName: 'Convidado B' },
  { requestId: 'request-c', source: 'request' as const, title: 'Terceira', artist: 'Artista C', videoId: 'abcdefghijm', submittedUrl: null, guestName: 'Convidado C', genre: 'sertanejo universitário' },
]

function createPlayerHarness() {
  let callbacks: YouTubePlayerCallbacks | undefined
  const loadedVideoIds = new Set<string>()
  const startedVideoIds = new Set<string>()
  function emitPlayingFor(videoId: string): boolean {
    if (!callbacks || !loadedVideoIds.has(videoId) || startedVideoIds.has(videoId)) return false
    startedVideoIds.add(videoId)
    callbacks.onStateChange('playing')
    return true
  }
  const player = {
    playVideo: vi.fn(() => callbacks?.onStateChange('playing')),
    pauseVideo: vi.fn(() => callbacks?.onStateChange('paused')),
    loadVideoById: vi.fn((videoId: string) => { loadedVideoIds.add(videoId) }),
    getCurrentTime: vi.fn(() => 0),
    getDuration: vi.fn(() => 180),
    getVolume: vi.fn(() => 100),
    setVolume: vi.fn(),
    seekTo: vi.fn(),
    destroy: vi.fn(),
  }
  const playerFactory: YouTubePlayerFactory = vi.fn(async (_element, videoId, handlers) => {
    callbacks = handlers
    loadedVideoIds.add(videoId)
    window.setTimeout(() => { emitPlayingFor(videoId) }, 0)
    return player
  })
  return {
    player,
    playerFactory,
    callbacks: () => callbacks,
    emitPlayingFor,
    startedVideoIds: () => [...startedVideoIds],
  }
}

async function clickEnabledButton(name: string) {
  const button = await screen.findByRole('button', { name })
  await waitFor(() => expect(button).toBeEnabled())
  fireEvent.click(button)
}

describe('DjMusicQueueSection', () => {
  beforeEach(() => window.sessionStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('loads, reorders and removes queue entries without changing their order during playback', async () => {
    const listByRoom = vi.fn().mockResolvedValue(queue.slice(0, 2))
    const store: DjMusicQueueStore = { listByRoom, addYoutubeTrack: vi.fn(), reorder: vi.fn().mockResolvedValue(undefined), remove: vi.fn().mockResolvedValue(undefined) }
    const { playerFactory } = createPlayerHarness()
    render(<DjMusicQueueSection roomId="room-a" store={store} playerFactory={playerFactory} />)

    const move = await screen.findByRole('button', { name: 'Mover Segunda para cima' })
    expect(document.querySelector('.room-upcoming-list li')).toHaveClass('room-queue-track--next')
    fireEvent.click(move)
    expect(store.reorder).toHaveBeenCalledWith('room-a', ['request-b', 'request-a'])
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Remover' })[0]).toBeEnabled())
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover' })[0])
    await waitFor(() => expect(store.remove).toHaveBeenCalledWith('room-a', 'request-b'))
    expect(listByRoom).toHaveBeenCalledWith('room-a')
    expect(screen.getByRole('region', { name: 'Player oficial do YouTube' })).toBeInTheDocument()
    expect(playerFactory).not.toHaveBeenCalled()
  })

  it('moves the second track to third place in the normal FIFO queue', async () => {
    let persistedQueue = [...queue]
    const reorder = vi.fn(async (_roomId: string, requestIds: string[]) => {
      persistedQueue = requestIds
        .map((requestId) => persistedQueue.find((track) => track.requestId === requestId))
        .filter((track): track is (typeof queue)[number] => track !== undefined)
    })
    const store: DjMusicQueueStore = {
      listByRoom: vi.fn().mockImplementation(async () => persistedQueue),
      addYoutubeTrack: vi.fn(),
      reorder,
      remove: vi.fn(),
    }
    const view = render(<DjMusicQueueSection roomId="room-fifo-order" store={store} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Mover Segunda para baixo' }))

    await waitFor(() => expect(reorder).toHaveBeenCalledWith('room-fifo-order', [
      'request-a', 'request-c', 'request-b',
    ]))
    const visibleOrder = [...document.querySelectorAll('.room-upcoming-list ol > li .room-queue-track-copy > p:first-child')]
      .map((title) => title.textContent)
    expect(visibleOrder).toEqual(['Primeira', 'Terceira', 'Segunda'])

    view.unmount()
    render(<DjMusicQueueSection roomId="room-fifo-order" store={store} />)
    await screen.findByRole('button', { name: 'Mover Segunda para cima' })
    const reloadedOrder = [...document.querySelectorAll('.room-upcoming-list ol > li .room-queue-track-copy > p:first-child')]
      .map((title) => title.textContent)
    expect(reloadedOrder).toEqual(['Primeira', 'Terceira', 'Segunda'])
  })

  it('does not let an older queue read undo a confirmed second-to-third reorder', async () => {
    let resolveStaleRefresh: ((tracks: typeof queue) => void) | undefined
    const listByRoom = vi.fn()
      .mockResolvedValueOnce(queue)
      .mockImplementationOnce(() => new Promise<typeof queue>((resolve) => { resolveStaleRefresh = resolve }))
    const reorder = vi.fn().mockResolvedValue(undefined)
    const store: DjMusicQueueStore = {
      listByRoom,
      addYoutubeTrack: vi.fn(),
      reorder,
      remove: vi.fn(),
    }
    render(<DjMusicQueueSection roomId="room-order-stale-read" store={store} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mover Segunda para baixo' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar fila' }))
    await waitFor(() => expect(resolveStaleRefresh).toBeTypeOf('function'))

    fireEvent.click(screen.getByRole('button', { name: 'Mover Segunda para baixo' }))
    await waitFor(() => expect(reorder).toHaveBeenCalledWith('room-order-stale-read', [
      'request-a', 'request-c', 'request-b',
    ]))
    const queueList = document.querySelector('.room-upcoming-list')
    expect(queueList?.querySelectorAll('ol > li')[1]).toHaveTextContent('Terceira')
    expect(queueList?.querySelectorAll('ol > li')[2]).toHaveTextContent('Segunda')

    await act(async () => {
      resolveStaleRefresh?.(queue)
      await Promise.resolve()
    })
    expect(queueList?.querySelectorAll('ol > li')[1]).toHaveTextContent('Terceira')
    expect(queueList?.querySelectorAll('ol > li')[2]).toHaveTextContent('Segunda')
  })

  it('keeps a confirmed direct addition visible when the immediate queue read is stale', async () => {
    const addYoutubeTrack = vi.fn().mockResolvedValue('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
    const listByRoom = vi.fn().mockResolvedValue([])
    const store: DjMusicQueueStore = {
      listByRoom,
      addYoutubeTrack,
      reorder: vi.fn(),
      remove: vi.fn(),
    }
    vi.spyOn(requestApi, 'searchGuestVideos').mockResolvedValue({
      available: true,
      videos: [{
        videoId: 'abcdefghijk',
        title: 'Confirmed direct addition',
        channel: 'Queen',
        thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg',
      }],
    })

    render(<DjMusicQueueSection roomId="room-direct-add-stale" roomCode="FESTA00001" store={store} />)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar músicas no YouTube' }), { target: { value: 'Queen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar à fila' }))

    await waitFor(() => expect(addYoutubeTrack).toHaveBeenCalledWith('room-direct-add-stale', 'abcdefghijk'))
    expect(await screen.findByText('Adicionada ao final da fila.')).toBeInTheDocument()
    expect(document.querySelector('.room-upcoming-list')).toHaveTextContent('Confirmed direct addition')
    expect(listByRoom).toHaveBeenCalledOnce()
  })

  it('renders the persistent official player in the active room slot', async () => {
    const store: DjMusicQueueStore = { listByRoom: vi.fn().mockResolvedValue(queue), addYoutubeTrack: vi.fn(), reorder: vi.fn(), remove: vi.fn() }
    render(<DjPlaybackProvider><DjMusicQueueSection roomId="room-portal" roomCode="FESTA00001" store={store} /><DjPlaybackHost /></DjPlaybackProvider>)

    expect(await screen.findByRole('region', { name: 'Player oficial do YouTube' })).toBeInTheDocument()
    expect(document.querySelector('#dj-playback-slot [data-testid="youtube-player-frame"]')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Buscar no YouTube' })).toBeInTheDocument()
  })

  it('adds a selected video to the real room queue without starting playback', async () => {
    const directTrack = { requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', source: 'dj' as const, title: 'DJ selection', artist: 'YouTube channel', videoId: 'abcdefghijk', submittedUrl: null, guestName: 'DJ' }
    const listByRoom = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([directTrack])
    const addYoutubeTrack = vi.fn().mockResolvedValue(directTrack.requestId)
    const store: DjMusicQueueStore = { listByRoom, addYoutubeTrack, reorder: vi.fn(), remove: vi.fn() }
    const playerFactory = vi.fn()
    vi.spyOn(requestApi, 'searchGuestVideos').mockResolvedValue({ available: true, videos: [{ videoId: 'abcdefghijk', title: 'DJ selection', channel: 'YouTube channel', thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg' }] })
    render(<DjMusicQueueSection roomId="room-direct-add" roomCode="FESTA00001" store={store} playerFactory={playerFactory} />)

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar músicas no YouTube' }), { target: { value: 'dj selection' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar à fila' }))

    await waitFor(() => expect(addYoutubeTrack).toHaveBeenCalledWith('room-direct-add', 'abcdefghijk'))
    expect(await screen.findByText('Adicionada ao final da fila.')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('.room-upcoming-list')).toHaveTextContent('DJ selection'))
    expect(playerFactory).not.toHaveBeenCalled()
  })

  it('keeps the queue usable if the optional persistent playback-history RPC is unavailable', async () => {
    const store: DjMusicQueueStore = {
      listByRoom: vi.fn().mockResolvedValue(queue.slice(0, 2)),
      listPlayedRequestIds: vi.fn().mockRejectedValue({ code: 'PGRST202' }),
      addYoutubeTrack: vi.fn(),
      reorder: vi.fn(),
      remove: vi.fn(),
    }
    render(<DjMusicQueueSection roomId="room-history-unavailable" store={store} />)

    expect(await screen.findByText('Primeira')).toBeInTheDocument()
    expect(screen.getByText('Segunda')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Fila de reprodução \(2\)/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover Segunda para cima' })).toBeEnabled()
  })


  it('waits for the room history and does not start a queued guest request already played in another session', async () => {
    const harness = createPlayerHarness()
    let resolveHistory!: (ids: string[]) => void
    const history = new Promise<string[]>((resolve) => { resolveHistory = resolve })
    const store: DjMusicQueueStore = {
      listByRoom: vi.fn().mockResolvedValue(queue.slice(0, 2)),
      listPlayedRequestIds: vi.fn().mockReturnValue(history),
      addYoutubeTrack: vi.fn(),
      reorder: vi.fn(),
      remove: vi.fn(),
    }
    render(<DjMusicQueueSection roomId="room-history-replay" store={store} playerFactory={harness.playerFactory} />)
    await waitFor(() => expect(store.listPlayedRequestIds).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Iniciar reprodução' })).toBeDisabled()
    resolveHistory(['request-a'])
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.startedVideoIds()).toEqual(['abcdefghijl']))
    expect(harness.playerFactory).not.toHaveBeenCalledWith(expect.anything(), 'abcdefghijk', expect.anything())
  })

  it('does not reset played IDs at queue end and starts a newly added item instead', async () => {
    const harness = createPlayerHarness()
    const { rerender } = render(<DjQueuePlayer roomId="room-ended-no-repeat" tracks={queue.slice(0, 1)} playerFactory={harness.playerFactory} />)
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.startedVideoIds()).toEqual(['abcdefghijk']))
    act(() => harness.callbacks()?.onStateChange('ended'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continuar fila' })).toBeDisabled())
    expect(window.sessionStorage.getItem('youdj:played-queue:v2:room-ended-no-repeat')).toContain('request-a')
    rerender(<DjQueuePlayer roomId="room-ended-no-repeat" tracks={queue.slice(0, 2)} playerFactory={harness.playerFactory} />)
    await clickEnabledButton('Continuar fila')
    expect(harness.player.loadVideoById).toHaveBeenCalledExactlyOnceWith('abcdefghijl')
    expect(window.sessionStorage.getItem('youdj:played-queue:v2:room-ended-no-repeat')).toContain('request-a')
  })

  it('does not present an initial load error as an empty queue', async () => {
    const store: DjMusicQueueStore = {
      listByRoom: vi.fn().mockRejectedValue(new Error('RPC unavailable')),
      addYoutubeTrack: vi.fn(),
      reorder: vi.fn(),
      remove: vi.fn(),
    }
    render(<DjMusicQueueSection roomId="room-load-error" store={store} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a fila. Tente novamente.')
    expect(screen.getByRole('heading', { name: /Fila de reprodução \(—\)/ })).toBeInTheDocument()
    expect(screen.queryByText(/A fila está vazia/)).not.toBeInTheDocument()
  })

  it('left-aligns the no-selection message in the current-track panel', async () => {
    const store: DjMusicQueueStore = { listByRoom: vi.fn().mockResolvedValue([]), addYoutubeTrack: vi.fn(), reorder: vi.fn(), remove: vi.fn() }
    render(<DjMusicQueueSection roomId="room-empty" store={store} />)

    const emptyTrack = await screen.findByText('Nenhuma música selecionada')
    expect(emptyTrack).toHaveClass('room-player-track-title', 'room-player-track-title--empty')
    expect(emptyTrack).not.toHaveClass('truncate')
  })

  it('uses atomic DOM moves for the persistent iframe when switching room tabs', async () => {
    const store: DjMusicQueueStore = { listByRoom: vi.fn().mockResolvedValue(queue), addYoutubeTrack: vi.fn(), reorder: vi.fn(), remove: vi.fn() }
    const harness = createPlayerHarness()
    vi.spyOn(youtubePlayer, 'createYouTubeIframePlayer').mockImplementation(harness.playerFactory)
    const renderRoom = (active: boolean) => <DjPlaybackProvider><DjMusicQueueSection roomId="room-atomic" store={store} active={active} /><DjPlaybackHost /></DjPlaybackProvider>
    const view = render(renderRoom(true))
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.playerFactory).toHaveBeenCalledOnce())
    const frame = screen.getByTestId('youtube-player-frame')
    const slot = document.getElementById('dj-playback-slot')
    const fallback = document.querySelector('.dj-playback-fallback')
    if (!(slot instanceof HTMLElement) || !(fallback instanceof HTMLElement)) throw new Error('Playback containers missing')
    const moveBefore = vi.fn(function (this: HTMLElement, node: Node, child: Node | null) { this.insertBefore(node, child) })
    Object.assign(slot, { moveBefore })
    Object.assign(fallback, { moveBefore })

    view.rerender(renderRoom(false))
    expect(moveBefore).toHaveBeenCalledTimes(1)
    expect(fallback).toContainElement(frame)
    view.rerender(renderRoom(true))
    expect(moveBefore).toHaveBeenCalledTimes(2)
    expect(slot).toContainElement(frame)
    expect(harness.playerFactory).toHaveBeenCalledOnce()
    expect(harness.player.destroy).not.toHaveBeenCalled()
  })

  it('keeps the same YouTube iframe host when changing between full and mini mode', async () => {
    const harness = createPlayerHarness()
    const view = render(<DjQueuePlayer roomId="room-mode" tracks={queue} playerFactory={harness.playerFactory} />)
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.playerFactory).toHaveBeenCalledOnce())
    const frame = document.querySelector('[data-testid="youtube-player-frame"]')
    const iframeHost = frame?.firstElementChild
    expect(frame).toBeInTheDocument()
    expect(iframeHost).toBeInTheDocument()

    view.rerender(<DjQueuePlayer roomId="room-mode" tracks={queue} playerFactory={harness.playerFactory} active={false} mode="mini" />)
    expect(document.querySelector('[data-testid="youtube-player-frame"]')).toBe(frame)
    expect(frame?.firstElementChild).toBe(iframeHost)
    view.rerender(<DjQueuePlayer roomId="room-mode" tracks={queue} playerFactory={harness.playerFactory} active mode="full" />)

    expect(document.querySelector('[data-testid="youtube-player-frame"]')).toBe(frame)
    expect(frame?.firstElementChild).toBe(iframeHost)
    expect(harness.playerFactory).toHaveBeenCalledOnce()
  })

  it('opens a volume popover, controls the player and closes when clicking outside', async () => {
    const harness = createPlayerHarness()
    render(<DjQueuePlayer roomId="room-volume" tracks={queue} playerFactory={harness.playerFactory} mode="mini" />)
    await clickEnabledButton('Iniciar reprodução')

    fireEvent.click(screen.getByRole('button', { name: 'Abrir controle de volume' }))
    expect(screen.getByRole('group', { name: 'Volume do player' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '45' } })
    expect(harness.player.setVolume).toHaveBeenCalledWith(45)
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }))
    expect(harness.player.setVolume).toHaveBeenCalledWith(0)
    fireEvent.click(screen.getByRole('button', { name: 'Ativar som' }))
    expect(harness.player.setVolume).toHaveBeenLastCalledWith(45)

    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('group', { name: 'Volume do player' })).not.toBeInTheDocument()
  })

  it('animates only a title that overflows its mini-player window', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('room-mini-player__title-window') ? 90 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('room-mini-player__title-text') ? 260 : 90
    })
    const harness = createPlayerHarness()
    const longTitle = 'Uma música com título muito longo para testar o marquee'
    render(<DjQueuePlayer roomId="room-marquee" tracks={[{ ...queue[0], title: longTitle }]} playerFactory={harness.playerFactory} mode="mini" />)
    await clickEnabledButton('Iniciar reprodução')

    await waitFor(() => expect(document.querySelector('.room-mini-player__title-text')).toHaveClass('room-mini-player__title-text--scroll'))
  })

  it('keeps a short mini-player title static', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('room-mini-player__title-window') ? 90 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('room-mini-player__title-text') ? 70 : 90
    })
    window.sessionStorage.setItem('youdj:current-queue-track:room-short-title', queue[0].requestId)
    render(<DjQueuePlayer roomId="room-short-title" tracks={queue} mode="mini" />)

    const title = await screen.findByText('Primeira', { selector: '.room-mini-player__title-text' })
    expect(title).not.toHaveClass('room-mini-player__title-text--scroll')
  })

  it('starts only after the DJ action, pauses, resumes and advances when a track ends', async () => {
    const remove = vi.fn()
    const store: DjMusicQueueStore = { listByRoom: vi.fn().mockResolvedValue(queue), addYoutubeTrack: vi.fn(), reorder: vi.fn(), remove }
    const harness = createPlayerHarness()
    render(<DjMusicQueueSection roomId="room-play" store={store} playerFactory={harness.playerFactory} />)

    expect(harness.playerFactory).not.toHaveBeenCalled()
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.playerFactory).toHaveBeenCalledWith(expect.any(HTMLElement), 'abcdefghijk', expect.any(Object)))
    expect(await screen.findByRole('button', { name: 'Pausar' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Segunda').closest('li')).toHaveClass('room-queue-track--next'))

    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    expect(harness.player.pauseVideo).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar fila' }))
    expect(harness.player.playVideo).toHaveBeenCalledOnce()

    harness.player.loadVideoById.mockClear()
    remove.mockClear()
    act(() => harness.callbacks()?.onStateChange('ended'))
    await waitFor(() => expect(harness.player.loadVideoById).toHaveBeenCalledWith('abcdefghijl'))
    expect(harness.player.loadVideoById).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalled()

    act(() => harness.callbacks()?.onStateChange('ended'))
    expect(harness.player.loadVideoById).toHaveBeenCalledOnce()
    act(() => {
      expect(harness.emitPlayingFor('abcdefghijl')).toBe(true)
      expect(harness.emitPlayingFor('abcdefghijl')).toBe(false)
    })
    await waitFor(() => expect(harness.startedVideoIds()).toEqual(['abcdefghijk', 'abcdefghijl']))
    await waitFor(() => expect(remove).toHaveBeenCalledWith('room-play', 'request-b'))
    expect(remove).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalledWith('room-play', 'request-c')
    expect(screen.queryByText('Tocando: Segunda — Artista B')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tocando agora' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Player do YouTube' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pausar' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Próxima música' })).toBeEnabled()
    act(() => harness.callbacks()?.onStateChange('ended'))
    await waitFor(() => expect(harness.player.loadVideoById).toHaveBeenCalledWith('abcdefghijm'))
    expect(harness.player.loadVideoById).toHaveBeenCalledTimes(2)
    act(() => { expect(harness.emitPlayingFor('abcdefghijm')).toBe(true) })
    await waitFor(() => expect(harness.startedVideoIds()).toEqual(['abcdefghijk', 'abcdefghijl', 'abcdefghijm']))
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByText('Terceira')).toBeInTheDocument()
  })

  it('keeps Mixer affinity after retiring the current track and retires the selected item only on PLAYING', async () => {
    const retirePlayed = vi.fn().mockResolvedValue(undefined)
    const store: DjMusicQueueStore = {
      listByRoom: vi.fn().mockResolvedValue(queue),
      addYoutubeTrack: vi.fn(),
      retirePlayed,
      reorder: vi.fn(),
      remove: vi.fn(),
    }
    const harness = createPlayerHarness()
    render(<DjMusicQueueSection roomId="room-mixer-ended" store={store} playerFactory={harness.playerFactory} playbackMode="mixer" />)

    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(retirePlayed).toHaveBeenCalledWith('room-mixer-ended', 'request-a'))
    retirePlayed.mockClear()

    await waitFor(() => expect(screen.getByText('Terceira').closest('li')).toHaveAttribute('aria-current', 'true'))
    act(() => harness.callbacks()?.onStateChange('ended'))
    await waitFor(() => expect(harness.player.loadVideoById).toHaveBeenCalledWith('abcdefghijm'))
    expect(harness.player.loadVideoById).toHaveBeenCalledOnce()
    expect(retirePlayed).not.toHaveBeenCalled()

    act(() => harness.callbacks()?.onStateChange('ended'))
    expect(harness.player.loadVideoById).toHaveBeenCalledOnce()
    act(() => { expect(harness.emitPlayingFor('abcdefghijm')).toBe(true) })
    await waitFor(() => expect(retirePlayed).toHaveBeenCalledWith('room-mixer-ended', 'request-c'))
    expect(retirePlayed).toHaveBeenCalledOnce()
    expect(retirePlayed).not.toHaveBeenCalledWith('room-mixer-ended', 'request-b')
    expect(store.reorder).not.toHaveBeenCalled()
    expect(screen.getByText('Segunda').closest('li')).toHaveAttribute('aria-current', 'true')
  })

  it('starts the next queue item on explicit skip and does not replay completed items after remount', async () => {
    const store: DjMusicQueueStore = { listByRoom: vi.fn().mockResolvedValue(queue), addYoutubeTrack: vi.fn(), reorder: vi.fn(), remove: vi.fn() }
    const firstHarness = createPlayerHarness()
    const view = render(<DjMusicQueueSection roomId="room-resume" store={store} playerFactory={firstHarness.playerFactory} />)
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(firstHarness.playerFactory).toHaveBeenCalledOnce())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pausar' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Próxima música' }))
    await waitFor(() => expect(firstHarness.player.loadVideoById).toHaveBeenCalledWith('abcdefghijl'))
    act(() => firstHarness.callbacks()?.onStateChange('playing'))

    view.unmount()
    const secondHarness = createPlayerHarness()
    render(<DjMusicQueueSection roomId="room-resume" store={store} playerFactory={secondHarness.playerFactory} />)
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(secondHarness.playerFactory).toHaveBeenCalledWith(expect.any(HTMLElement), 'abcdefghijm', expect.any(Object)))
  })

  it('automatically classifies known YouTube artists and leaves unknowns without a manual genre control', async () => {
    const store: DjMusicQueueStore = {
      listByRoom: vi.fn().mockResolvedValue([
        { ...queue[0]!, artist: 'Gusttavo Lima', videoId: 'abcdefghijk', genre: null },
        { ...queue[1]!, artist: 'Canal de músicas variadas', videoId: 'abcdefghijl', genre: null },
        { ...queue[2]!, artist: 'Taylor Swift', videoId: null, genre: null },
      ]),
      addYoutubeTrack: vi.fn(),
      reorder: vi.fn(),
      remove: vi.fn(),
    }
    render(<DjMusicQueueSection roomId="room-genre" store={store} />)

    expect(await screen.findByText('Gênero: Sertanejo')).toBeInTheDocument()
    expect(screen.getAllByText('Gênero: Sem classificação')).toHaveLength(2)
    expect(screen.queryByRole('combobox', { name: /gênero/i })).not.toBeInTheDocument()
  })

  it('selects an affine genre only after the current track ends and leaves queue order intact', async () => {
    const harness = createPlayerHarness()
    const view = render(<DjQueuePlayer roomId="room-mixer-next-only" tracks={queue} playbackMode="mixer" playerFactory={harness.playerFactory} />)
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.playerFactory).toHaveBeenCalledOnce())

    view.rerender(<DjQueuePlayer roomId="room-mixer-next-only" tracks={queue} playbackMode="mixer" playerFactory={harness.playerFactory} />)
    expect(harness.player.loadVideoById).not.toHaveBeenCalled()
    expect(queue.map((track) => track.requestId)).toEqual(['request-a', 'request-b', 'request-c'])

    act(() => harness.callbacks()?.onStateChange('ended'))
    await waitFor(() => expect(harness.player.loadVideoById).toHaveBeenCalledWith('abcdefghijm'))
    expect(queue).toHaveLength(3)
  })

  it('uses the first pending request normally when no genre metadata is available', async () => {
    const harness = createPlayerHarness()
    const fixture = queue.map((track) => ({ ...track, genre: null }))
    const view = render(<DjQueuePlayer roomId="room-mixer-unavailable" tracks={fixture} playerFactory={harness.playerFactory} />)
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.playerFactory).toHaveBeenCalledOnce())
    view.rerender(<DjQueuePlayer roomId="room-mixer-unavailable" tracks={fixture} playbackMode="mixer" playerFactory={harness.playerFactory} />)
    act(() => harness.callbacks()?.onStateChange('ended'))

    await waitFor(() => expect(harness.player.loadVideoById).toHaveBeenCalledWith('abcdefghijl'))
    expect(fixture.map((track) => track.requestId)).toEqual(['request-a', 'request-b', 'request-c'])
  })

  it('retires only the request that actually starts and preserves the remaining arrival order', async () => {
    const remove = vi.fn().mockResolvedValue(undefined)
    const store: DjMusicQueueStore = {
      listByRoom: vi.fn().mockResolvedValue(queue),
      addYoutubeTrack: vi.fn(),
      remove,
      reorder: vi.fn(),
    }
    const harness = createPlayerHarness()
    render(<DjMusicQueueSection roomId="room-retire-played" store={store} playerFactory={harness.playerFactory} />)

    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(remove).toHaveBeenCalledWith('room-retire-played', 'request-a'))
    expect(remove).toHaveBeenCalledTimes(1)
    expect(remove).not.toHaveBeenCalledWith('room-retire-played', 'request-b')
    expect(remove).not.toHaveBeenCalledWith('room-retire-played', 'request-c')
  })

  it('reports unavailable videos and lets the DJ skip; retries when autoplay is blocked', async () => {
    const store: DjMusicQueueStore = { listByRoom: vi.fn().mockResolvedValue(queue), addYoutubeTrack: vi.fn(), reorder: vi.fn(), remove: vi.fn() }
    const harness = createPlayerHarness()
    render(<DjMusicQueueSection roomId="room-errors" store={store} playerFactory={harness.playerFactory} />)
    await clickEnabledButton('Iniciar reprodução')
    await waitFor(() => expect(harness.playerFactory).toHaveBeenCalledOnce())

    act(() => harness.callbacks()?.onError(150))
    expect(await screen.findByRole('alert')).toHaveTextContent('não permite a reprodução deste vídeo incorporado')
    fireEvent.click(screen.getByRole('button', { name: 'Próxima música' }))
    await waitFor(() => expect(harness.player.loadVideoById).toHaveBeenCalledWith('abcdefghijl'))

    act(() => harness.callbacks()?.onAutoplayBlocked())
    expect(await screen.findByRole('alert')).toHaveTextContent('O navegador bloqueou o início automático')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar fila' }))
    expect(harness.player.playVideo).toHaveBeenCalledOnce()
  })
})
