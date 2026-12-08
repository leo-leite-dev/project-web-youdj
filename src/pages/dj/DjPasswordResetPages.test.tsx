import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AuthProvider } from '../../features/auth/AuthProvider'
import { FakeAuthGateway, FakeDjProfileStore, makeAuthSession } from '../../test/authTestDoubles'
import { DjPasswordResetPage } from './DjPasswordResetPage'
import { DjPasswordResetRequestPage } from './DjPasswordResetRequestPage'

function renderPasswordResetPages(
  gateway: FakeAuthGateway,
  initialPath: '/dj/esqueci-senha' | '/dj/redefinir-senha',
) {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider authGateway={gateway} profileStore={new FakeDjProfileStore()}>
        <Routes>
          <Route path="/dj/esqueci-senha" element={<DjPasswordResetRequestPage />} />
          <Route path="/dj/redefinir-senha" element={<DjPasswordResetPage />} />
          <Route path="/dj" element={<h1>Login do DJ</h1>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

function fillPasswords(confirmation = 'senha-segura') {
  fireEvent.change(screen.getByLabelText('Nova senha'), {
    target: { value: 'senha-segura' },
  })
  fireEvent.change(screen.getByLabelText('Confirmar nova senha'), {
    target: { value: confirmation },
  })
}

describe('DJ password recovery pages', () => {
  it('shows the same neutral message when reset request succeeds', async () => {
    const gateway = new FakeAuthGateway()
    renderPasswordResetPages(gateway, '/dj/esqueci-senha')

    fireEvent.change(screen.getByLabelText('E-mail'), {
      target: { value: '  DJ@Example.com ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar instruções' }))

    expect(
      await screen.findByText(/se houver uma conta que possa receber a recuperação/i),
    ).toBeInTheDocument()
    expect(gateway.passwordResetCalls).toEqual([
      {
        email: 'dj@example.com',
        redirectTo: 'http://localhost:3000/dj/redefinir-senha',
      },
    ])
  })

  it('shows a generic processing error without exposing the account or provider error', async () => {
    const gateway = new FakeAuthGateway({ passwordResetError: new Error('private failure') })
    renderPasswordResetPages(gateway, '/dj/esqueci-senha')

    fireEvent.change(screen.getByLabelText('E-mail'), {
      target: { value: 'dj@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar instruções' }))

    expect(await screen.findByText(/não foi possível processar a solicitação/i)).toBeInTheDocument()
    expect(screen.queryByText(/se houver uma conta/i)).not.toBeInTheDocument()
    expect(screen.queryByText('private failure')).not.toBeInTheDocument()
  })

  it('does not request recovery for an invalid email', () => {
    const gateway = new FakeAuthGateway()
    renderPasswordResetPages(gateway, '/dj/esqueci-senha')

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'email-invalido' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar instruções' }))

    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(gateway.passwordResetCalls).toHaveLength(0)
  })

  it('does not offer password updates to an ordinary signed-in DJ', async () => {
    const gateway = new FakeAuthGateway({ session: makeAuthSession() })
    renderPasswordResetPages(gateway, '/dj/redefinir-senha')

    expect(await screen.findByRole('link', { name: 'Solicitar novo link' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument()
    expect(gateway.updatePasswordCalls).toHaveLength(0)
  })

  it('does not carry the recovery form over to another signed-in account', () => {
    const gateway = new FakeAuthGateway()
    renderPasswordResetPages(gateway, '/dj/redefinir-senha')

    act(() => gateway.emit(makeAuthSession(), 'PASSWORD_RECOVERY'))
    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument()

    act(() => gateway.emit(makeAuthSession({ id: '22222222-2222-4222-8222-222222222222' })))
    expect(screen.getByRole('link', { name: 'Solicitar novo link' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument()
    expect(gateway.updatePasswordCalls).toHaveLength(0)
  })

  it('validates confirmation and updates the password after valid input', async () => {
    const gateway = new FakeAuthGateway()
    renderPasswordResetPages(gateway, '/dj/redefinir-senha')
    const recoverySession = makeAuthSession()
    act(() => gateway.emit(recoverySession, 'PASSWORD_RECOVERY'))
    act(() => gateway.emit(recoverySession, 'TOKEN_REFRESHED'))

    fillPasswords('senha-diferente')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar senha' }))

    expect(await screen.findByText('As senhas não coincidem.')).toBeInTheDocument()
    expect(gateway.updatePasswordCalls).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('Confirmar nova senha'), {
      target: { value: 'senha-segura' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar senha' }))

    expect(await screen.findByText('Senha atualizada.')).toBeInTheDocument()
    expect(gateway.updatePasswordCalls).toEqual(['senha-segura'])
  })

  it('does not display success or raw error details when the password update fails', async () => {
    const gateway = new FakeAuthGateway({ updatePasswordError: new Error('internal detail') })
    renderPasswordResetPages(gateway, '/dj/redefinir-senha')
    act(() => gateway.emit(makeAuthSession(), 'PASSWORD_RECOVERY'))

    fillPasswords()
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar senha' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível concluir a operação.')
    expect(screen.queryByText('internal detail')).not.toBeInTheDocument()
    expect(screen.queryByText('Senha atualizada.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Atualizar senha' })).toBeEnabled()
  })
})
