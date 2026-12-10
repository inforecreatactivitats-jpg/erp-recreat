import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { ErrorMsg } from '../components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error.message === 'Invalid login credentials' ? 'Correu o contrasenya incorrectes' : error.message)
    setBusy(false)
  }
  const reset = async () => {
    if (!email) return setError('Escriu el teu correu i torna a clicar')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/contrasenya' })
    if (error) setError(error.message); else setInfo('T\'hem enviat un correu per canviar la contrasenya.')
  }

  return (
    <div className="login">
      <form onSubmit={login}>
        <div className="brand big"><img src="/logo.png" alt="Recrea't" /><div className="muted">Espai intern</div></div>
        <label><span>Correu</span><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label><span>Contrasenya</span><input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <ErrorMsg error={error} />
        {info && <div className="info">{info}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Entrant…' : 'Entrar'}</button>
        <button type="button" className="link" onClick={reset}>He oblidat la contrasenya</button>
      </form>
    </div>
  )
}

export function ChangePassword() {
  const [p, setP] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null)
    const { error } = await supabase.auth.updateUser({ password: p })
    if (error) setError(error.message); else { setMsg('Contrasenya canviada.'); setP('') }
  }
  return (
    <div>
      <div className="page-head"><h1>Canviar contrasenya</h1></div>
      <form onSubmit={save} className="form-grid narrow">
        <label className="full"><span>Nova contrasenya</span><input type="password" minLength={8} required value={p} onChange={(e) => setP(e.target.value)} /></label>
        <ErrorMsg error={error} />{msg && <div className="info full">{msg}</div>}
        <div className="form-actions full"><button className="primary">Desar</button></div>
      </form>
    </div>
  )
}
