import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthField } from '../../features/auth/components/AuthField'
import { DjAuthShell } from '../../features/auth/components/DjAuthShell'
import { useAuth } from '../../features/auth/AuthContext'
import { getEmailError } from '../../features/auth/lib/authValidation'

export function DjPasswordResetRequestPage() {
  const { requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [requestFailed, setRequestFailed] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submitting) {
      return
    }

    const nextEmailError = getEmailError(email)
    setEmailError(nextEmailError)

    if (nextEmailError) {
      return
    }

    setSubmitting(true)

    try {
      await requestPasswordReset(email)
      setRequestFailed(false)
    } catch {
      setRequestFailed(true)
    } finally {
      setSubmitted(true)
      setSubmitting(false)
    }
  }

  return (
    <DjAuthShell
      panelTitle="Recuperar senha"
      panelDescription="Informe o e-mail usado na sua conta de DJ."
    >
      {submitted ? (
        <div className="mt-6 space-y-4" role="status">
          {requestFailed ? (
            <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-3.5 py-3 text-sm leading-6 text-amber-100">
              Não foi possível processar a solicitação agora. Tente novamente em instantes.
            </p>
          ) : (
            <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-3.5 py-3 text-sm leading-6 text-emerald-100">
              Se houver uma conta que possa receber a recuperação, enviaremos as instruções para o
              endereço informado. Verifique também a pasta de spam.
            </p>
          )}
          <button
            type="button"
            className="min-h-11 text-sm font-semibold text-accent-300 underline underline-offset-4"
            onClick={() => {
              setSubmitted(false)
              setRequestFailed(false)
            }}
          >
            Tentar outro e-mail
          </button>
        </div>
      ) : (
        <form className="mt-6 space-y-4" noValidate onSubmit={(event) => void handleSubmit(event)}>
          <AuthField
            id="dj-reset-email"
            name="email"
            type="email"
            label="E-mail"
            required
            maxLength={254}
            autoComplete="email"
            placeholder="voce@exemplo.com"
            value={email}
            error={emailError}
            disabled={submitting}
            onChange={(event) => {
              setEmail(event.target.value)
              setEmailError(null)
            }}
          />
          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded-xl bg-linear-to-r from-accent-500 to-accent-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Enviando...' : 'Enviar instruções'}
          </button>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-zinc-500">
        <Link to="/dj" className="font-semibold text-accent-300 hover:text-accent-200">
          Voltar ao login
        </Link>
      </p>
    </DjAuthShell>
  )
}
