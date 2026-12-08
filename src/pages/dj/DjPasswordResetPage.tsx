import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthField } from '../../features/auth/components/AuthField'
import { DjAuthShell } from '../../features/auth/components/DjAuthShell'
import { useAuth } from '../../features/auth/AuthContext'
import { getAuthErrorMessage } from '../../features/auth/lib/authErrors'
import {
  getPasswordConfirmationError,
  getSignUpPasswordError,
} from '../../features/auth/lib/authValidation'

interface PasswordErrors {
  confirmation: string | null
  password: string | null
}

const initialErrors: PasswordErrors = { confirmation: null, password: null }

export function DjPasswordResetPage() {
  const { canRecoverPassword, status, updatePassword } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errors, setErrors] = useState<PasswordErrors>(initialErrors)
  const [formError, setFormError] = useState<string | null>(null)
  const [updated, setUpdated] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canRecoverPassword || submitting) {
      return
    }

    const nextErrors = {
      confirmation: getPasswordConfirmationError(password, confirmation),
      password: getSignUpPasswordError(password),
    }
    setErrors(nextErrors)
    setFormError(null)

    if (nextErrors.password || nextErrors.confirmation) {
      return
    }

    setSubmitting(true)

    try {
      await updatePassword(password)
      setPassword('')
      setConfirmation('')
      setUpdated(true)
    } catch (error) {
      setFormError(getAuthErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DjAuthShell
      panelTitle="Criar nova senha"
      panelDescription="Escolha uma nova senha para acessar sua conta de DJ."
    >
      {updated ? (
        <div className="mt-6 space-y-4" role="status">
          <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-3.5 py-3 text-sm leading-6 text-emerald-100">
            Senha atualizada.
          </p>
          <Link
            to="/dj"
            className="inline-flex min-h-11 items-center font-semibold text-accent-300 underline underline-offset-4"
          >
            Ir para o login
          </Link>
        </div>
      ) : status === 'loading' ? (
        <p className="mt-6 text-sm text-zinc-400" role="status">
          Verificando o link de recuperação…
        </p>
      ) : !canRecoverPassword ? (
        <div className="mt-6 space-y-4 text-sm text-zinc-400">
          <p role="status">O link de recuperação está inválido, expirou ou já foi usado.</p>
          <Link
            to="/dj/esqueci-senha"
            className="inline-flex min-h-11 items-center font-semibold text-accent-300 underline underline-offset-4"
          >
            Solicitar novo link
          </Link>
        </div>
      ) : (
        <form className="mt-6 space-y-4" noValidate onSubmit={(event) => void handleSubmit(event)}>
          <AuthField
            id="dj-new-password"
            name="password"
            type="password"
            label="Nova senha"
            required
            maxLength={72}
            autoComplete="new-password"
            value={password}
            error={errors.password}
            disabled={submitting}
            onChange={(event) => {
              setPassword(event.target.value)
              setErrors((current) => ({ ...current, password: null }))
            }}
          />
          <AuthField
            id="dj-confirm-password"
            name="passwordConfirmation"
            type="password"
            label="Confirmar nova senha"
            required
            maxLength={72}
            autoComplete="new-password"
            value={confirmation}
            error={errors.confirmation}
            disabled={submitting}
            onChange={(event) => {
              setConfirmation(event.target.value)
              setErrors((current) => ({ ...current, confirmation: null }))
            }}
          />
          {formError ? (
            <p
              role="alert"
              className="rounded-xl border border-red-400/20 bg-red-400/5 px-3.5 py-3 text-xs leading-5 text-red-200"
            >
              {formError}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded-xl bg-linear-to-r from-accent-500 to-accent-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Salvando...' : 'Atualizar senha'}
          </button>
        </form>
      )}
    </DjAuthShell>
  )
}
