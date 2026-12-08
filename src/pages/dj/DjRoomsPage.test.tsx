import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AuthContext } from '../../features/auth/AuthContext'
import type { AuthContextValue } from '../../features/auth/authTypes'
import { makeAuthUser, makeDjProfile } from '../../test/authTestDoubles'
import { FakeRoomStore, makeRoom } from '../../test/roomTestDoubles'
import { DjRoomsPage } from './DjRoomsPage'

function makeAuthValue(signOut: AuthContextValue['signOut'] = () => Promise.resolve()): AuthContextValue {
  return {
    canRecoverPassword: false,
    error: null,
    profile: makeDjProfile(),
    profileError: null,
    profileStatus: 'ready',
    refreshSession: () => {},
    requestPasswordReset: async () => {},
    retryProfile: () => {},
    signIn: async () => {},
    signInWithGoogle: async () => {},
    signOut,
    signUp: async () => ({ needsEmailConfirmation: false }),
    status: 'authenticated',
    updatePassword: async () => {},
    user: makeAuthUser(),
  }
}

function renderRoomsPage(store: FakeRoomStore, signOut?: AuthContextValue['signOut']) {
  return render(
    <AuthContext.Provider value={makeAuthValue(signOut)}>
      <MemoryRouter><DjRoomsPage roomStore={store} /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('DjRoomsPage', () => {
  it('reuses room sharing and updates active and paused status after confirmation', async () => {
    const room = makeRoom()
    const store = new FakeRoomStore({ rooms: [room] })
    renderRoomsPage(store)

    expect(await screen.findByRole('heading', { name: 'Salas' })).toBeInTheDocument()
    expect(screen.getByLabelText('Link público da sala Festa Teste')).toHaveValue(
      `${window.location.origin}/sala/${room.code}`,
    )
    expect(screen.getAllByText('DJ: DJ Teste').length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Entrar na sala Festa Teste' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Gerenciar sala Festa Teste' })).toHaveAttribute('href', `/dj/painel/salas/${room.id}`)
    expect(screen.queryByRole('button', { name: 'Copiar link' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar link da sala Festa Teste' })).toBeInTheDocument()
    const profileButton = screen.getByRole('button', { name: 'DJ: DJ Teste' })
    expect(profileButton.closest('.rooms-hero')).toBeInTheDocument()
    expect(document.querySelector('button.rooms-mobile-logout')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Pausar sala' }))

    expect(await screen.findByText('Pausada')).toBeInTheDocument()
    expect(store.updateCalls).toEqual([{ roomId: room.id, status: 'paused' }])

    fireEvent.click(screen.getByRole('button', { name: 'Ativar sala' }))

    expect(await screen.findByText('Ativa')).toBeInTheDocument()
    expect(store.updateCalls).toEqual([
      { roomId: room.id, status: 'paused' },
      { roomId: room.id, status: 'active' },
    ])
  })

  it('keeps the persisted status when the update is rejected', async () => {
    const store = new FakeRoomStore({
      rooms: [makeRoom()],
      updateError: { code: '42501' },
    })
    renderRoomsPage(store)

    fireEvent.click(await screen.findByRole('button', { name: 'Pausar sala' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sua conta não tem permissão para esta sala. Confirme se você é o proprietário ou moderador convidado.',
    )
    expect(screen.getByText('Ativa')).toBeInTheDocument()
  })

})
