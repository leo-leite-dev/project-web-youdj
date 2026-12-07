import { AuthApiError, createClient } from '@supabase/supabase-js'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../features/auth/AuthProvider'
import { createSupabaseAuthGateway, type AuthGateway } from '../../features/auth/services/authGateway'
import type { Database } from '../../integrations/supabase/database.types'
import { FakeAuthGateway, FakeDjProfileStore } from '../../test/authTestDoubles'
import { DjLoginPage } from './DjLoginPage'
import { DjSignUpPage } from './DjSignUpPage'

function renderSignUp(gateway: AuthGateway) {
  render(
    <MemoryRouter initialEntries={['/dj/cadastro']}>
      <AuthProvider authGateway={gateway} profileStore={new FakeDjProfileStore()}>
        <Routes>
          <Route path="/dj/cadastro" element={<DjSignUpPage />} />
          <Route path="/dj" element={<DjLoginPage />} />
          <Route path="/dj/painel" element={<div>Painel autenticado</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

function submitSignUp(confirmation = 'senha-de-teste') {
  fireEvent.change(screen.getByLabelText('Nome de DJ'), { target: { value: '  DJ   Teste  ' } })
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: ' DJ@Example.com ' } })
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-de-teste' } })
  fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: confirmation } })
  fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
}

async function expectNeutralNextSteps() {
  const heading = await screen.findByRole('heading', { name: 'Próximos passos' })
  expect(heading).toHaveFocus()
  expect(heading).toHaveAccessibleDescription(
    'Se você receber um link de confirmação, use-o antes de entrar. Confira também a pasta de spam. ' +
    'Se já tem uma conta, entre com o mesmo método de acesso: e-mail e senha ou Google.',
  )
  expect(screen.queryByText(/enviamos|já existe|dj@example\.com/i)).not.toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument()
  expect(screen.queryByText('Painel autenticado')).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('link', { name: 'Ir para o login' }))
  expect(await screen.findByRole('heading', { name: 'Acesso do DJ' })).toBeInTheDocument()
}

describe('DjSignUpPage', () => {
  it('validates password confirmation before creating an account', async () => {
    const gateway = new FakeAuthGateway()
    renderSignUp(gateway)

    submitSignUp('outra-senha')

    expect(await screen.findByText('As senhas não coincidem.')).toBeInTheDocument()
    expect(gateway.signUpCalls).toHaveLength(0)
  })

  it.each([
    { scenario: 'a new account awaiting confirmation', identities: [{ provider: 'email' }] },
    { scenario: 'an obfuscated response for an existing account', identities: [] },
  ])('gives the same guidance without a session for $scenario', async ({ identities }) => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({
      id: '11111111-1111-4111-8111-111111111111',
      aud: 'authenticated',
      email: 'dj@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { display_name: 'DJ Teste' },
      identities,
      created_at: '2026-11-02T12:00:00.000Z',
    }))
    const client = createClient<Database>('https://youdj.example.test', 'sb_publishable_test', {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
        storageKey: `signup-test-${identities.length}`,
      },
      global: { fetch: fetcher },
    })
    renderSignUp(createSupabaseAuthGateway(client))

    submitSignUp()

    await expectNeutralNextSteps()
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      'https://youdj.example.test/auth/v1/signup',
      expect.objectContaining({ method: 'POST' }),
    )
    const body = fetcher.mock.calls[0]?.[1]?.body
    expect(JSON.parse(typeof body === 'string' ? body : 'null')).toMatchObject({
      data: { display_name: 'DJ Teste' },
      email: 'dj@example.com',
      password: 'senha-de-teste',
    })
  })

  it.each(['email_exists', 'user_already_exists'])('keeps the guidance neutral for %s', async (code) => {
    renderSignUp(new FakeAuthGateway({
      signUpError: new AuthApiError('Provider duplicate account message', 422, code),
    }))

    submitSignUp()

    await expectNeutralNextSteps()
  })

  it('keeps rate-limit feedback and allows retrying', async () => {
    const gateway = new FakeAuthGateway({
      signUpError: new AuthApiError('Provider rate limit message', 429, 'over_email_send_rate_limit'),
    })
    renderSignUp(gateway)

    submitSignUp()

    expect(await screen.findByRole('alert')).toHaveTextContent('Aguarde alguns minutos e tente novamente.')
    expect(screen.getByRole('button', { name: 'Criar conta' })).toBeEnabled()
  })

  it('opens the dashboard when signup establishes an authenticated session', async () => {
    renderSignUp(new FakeAuthGateway())

    submitSignUp()

    expect(await screen.findByText('Painel autenticado')).toBeInTheDocument()
  })
})
