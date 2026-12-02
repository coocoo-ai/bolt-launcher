import { useEffect, useState } from 'react'

interface Props {
  onDone: (account: LauncherAccount) => void
  onClose: () => void
}

export function SignInDialog({ onDone, onClose }: Props) {
  const [code, setCode] = useState<DeviceCodeInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [copied, setCopied] = useState(false)

  // Starts the sign-in, and cancels it if the dialog closes.
  useEffect(() => {
    let active = true
    setCode(null)
    setError(null)
    const stopListening = window.launcher.auth.onDeviceCode((c) => active && setCode(c))
    window.launcher.auth.signIn().then((result) => {
      if (!active) return
      if (result.ok) onDone(result.account)
      else if (!result.cancelled) setError(result.error)
    })
    return () => {
      active = false
      stopListening()
      window.launcher.auth.cancel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function copyCode() {
    if (!code) return
    navigator.clipboard.writeText(code.userCode).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-title"
        className="w-full max-w-md rounded-2xl border border-line bg-panel p-6"
      >
        <h2 id="signin-title" className="font-display text-2xl font-semibold">
          Sign in with Microsoft
        </h2>

        {error ? (
          <>
            <p className="mt-4 text-snow">{error}</p>
            <div className="mt-6 flex gap-2">
              <button
                onClick={() => setAttempt((n) => n + 1)}
                className="rounded-lg bg-snow px-4 py-2 text-sm font-medium text-ink transition-[filter] hover:brightness-90"
              >
                Try again
              </button>
              <button
                onClick={onClose}
                className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-snow transition-colors hover:border-mute"
              >
                Close
              </button>
            </div>
          </>
        ) : !code ? (
          <p className="mt-4 text-mute">Getting your code…</p>
        ) : (
          <>
            <p className="mt-4 text-mute">
              Enter this code on the Microsoft page. We opened it in your browser. If it did not open, go to{' '}
              <span className="text-snow">{code.verificationUri}</span>.
            </p>
            <div className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-line bg-ink px-5 py-4">
              <span className="select-text font-display text-3xl font-semibold tracking-widest">{code.userCode}</span>
              <button
                onClick={copyCode}
                className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-snow transition-colors hover:border-mute"
              >
                {copied ? 'Copied' : 'Copy code'}
              </button>
            </div>
            <p className="mt-4 text-sm text-mute">This window closes by itself once you finish signing in.</p>
            <button
              onClick={onClose}
              autoFocus
              className="mt-5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-snow transition-colors hover:border-mute"
            >
              Cancel
            </button>
          </>
        )}
      </div>
    </div>
  )
}
