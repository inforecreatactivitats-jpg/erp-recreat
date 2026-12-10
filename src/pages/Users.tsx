import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MODULES, type Level, type Role } from '../lib/constants'
import { useMonitors, useSchools } from '../lib/hooks'
import type { Profile } from '../lib/types'
import { Empty, ErrorMsg, Modal } from '../components/ui'

const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador', coordinador: 'Coordinador/a', monitor: 'Monitor/a' }

export default function Users() {
  const [users, setUsers] = useState<Profile[]>([])
  const [editing, setEditing] = useState<Partial<Profile> & { password?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const schools = useSchools()

  const load = () => supabase.from('profiles').select('*').order('created_at').then(({ data, error }) => {
    if (error) setError(error.message)
    setUsers((data ?? []) as Profile[])
  })
  useEffect(() => { load() }, [])

  return (
    <div>
      <div className="page-head">
        <h1>Usuaris i permisos</h1>
        <button className="primary" onClick={() => setEditing({ role: 'coordinador', permissions: {}, school_ids: null, active: true })}>+ Nou usuari</button>
      </div>
      <p className="muted">L'administrador ho veu tot. Als coordinadors els tries quins mòduls poden veure o editar i, si vols, a quines escoles. Els monitors només poden passar llista de les seves activitats.</p>
      <ErrorMsg error={error} />
      {users.length === 0 ? <Empty>Carregant…</Empty> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Nom</th><th>Correu</th><th>Rol</th><th>Accés</th><th>Estat</th><th /></tr></thead>
            <tbody>{users.map((u) => (
              <tr key={u.id}>
                <td><strong>{u.full_name}</strong></td><td>{u.email}</td>
                <td><span className={'tag r-' + u.role}>{ROLE_LABEL[u.role]}</span></td>
                <td className="small-text">
                  {u.role === 'admin' ? 'Tot' : u.role === 'monitor' ? 'Les seves activitats' :
                    MODULES.filter((m) => (u.permissions?.[m.key] ?? 'none') !== 'none').map((m) => `${m.label}${u.permissions[m.key] === 'read' ? ' (lectura)' : ''}`).join(', ') || 'Cap mòdul'}
                  {u.role === 'coordinador' && u.school_ids?.length ? ` · ${u.school_ids.length} escoles` : ''}
                </td>
                <td>{u.active ? <span className="tag ok">Actiu</span> : <span className="tag bad">Desactivat</span>}</td>
                <td className="actions"><button className="small" onClick={() => setEditing({ ...u })}>Editar</button></td>
              </tr>))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <UserForm value={editing} schools={schools} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

function UserForm({ value, schools, onClose, onSaved }: {
  value: Partial<Profile> & { password?: string }; schools: { id: string; name: string }[]; onClose: () => void; onSaved: () => void
}) {
  const [v, setV] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const monitors = useMonitors()
  const isNew = !v.id
  const perms = v.permissions ?? {}
  const setPerm = (k: string, l: Level) => setV({ ...v, permissions: { ...perms, [k]: l } })
  const allSchools = v.school_ids == null

  const call = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('admin-users', { body })
    if (error) {
      const ctx = (error as { context?: Response }).context
      const msg = ctx ? (await ctx.json().catch(() => null))?.error : null
      throw new Error(msg ?? error.message)
    }
    return data
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      if (isNew) {
        await call({ action: 'create', email: v.email, password: v.password, full_name: v.full_name, role: v.role,
          permissions: v.permissions, school_ids: v.school_ids, monitor_id: v.monitor_id || null })
      } else {
        const { error } = await supabase.from('profiles').update({
          full_name: v.full_name, role: v.role, permissions: v.permissions, school_ids: v.school_ids,
          monitor_id: v.monitor_id || null, active: v.active,
        }).eq('id', v.id!)
        if (error) throw error
        if (v.password) await call({ action: 'update_password', user_id: v.id, password: v.password })
      }
      onSaved()
    } catch (err) { setError((err as Error).message) }
    setBusy(false)
  }

  return (
    <Modal title={isNew ? 'Nou usuari' : `Editar ${v.full_name}`} onClose={onClose} wide>
      <form onSubmit={save} className="form-grid">
        <label><span>Nom *</span><input required value={v.full_name ?? ''} onChange={(e) => setV({ ...v, full_name: e.target.value })} /></label>
        <label><span>Correu *</span><input type="email" required disabled={!isNew} value={v.email ?? ''} onChange={(e) => setV({ ...v, email: e.target.value })} /></label>
        <label><span>{isNew ? 'Contrasenya inicial *' : 'Nova contrasenya (opcional)'}</span>
          <input type="text" minLength={8} required={isNew} value={v.password ?? ''} onChange={(e) => setV({ ...v, password: e.target.value })} placeholder="mínim 8 caràcters" /></label>
        <label><span>Rol</span>
          <select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value as Role })}>
            {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        {v.role === 'monitor' && (
          <label className="full"><span>Fitxa de monitor vinculada</span>
            <select value={v.monitor_id ?? ''} onChange={(e) => setV({ ...v, monitor_id: e.target.value })}>
              <option value="">—</option>
              {monitors.map((m) => <option key={m.id} value={m.id}>{m.full_name} {m.email && `(${m.email})`}</option>)}
            </select>
            <small className="muted">Podrà passar llista de les activitats on aquest monitor està assignat.</small>
          </label>
        )}
        {v.role === 'coordinador' && (
          <>
            <div className="full">
              <span className="label">Permisos per mòdul</span>
              <table className="perm">
                <thead><tr><th>Mòdul</th><th>Cap</th><th>Veure</th><th>Editar</th></tr></thead>
                <tbody>{MODULES.map((m) => (
                  <tr key={m.key}>
                    <td>{m.label} {m.soon && <span className="tag">properament</span>}</td>
                    {(['none', 'read', 'write'] as Level[]).map((l) => (
                      <td key={l}><input type="radio" name={'p-' + m.key} checked={(perms[m.key] ?? 'none') === l} onChange={() => setPerm(m.key, l)} /></td>
                    ))}
                  </tr>))}
                </tbody>
              </table>
            </div>
            <div className="full">
              <span className="label">Escoles que pot veure</span>
              <label className="inline"><input type="checkbox" checked={allSchools}
                onChange={(e) => setV({ ...v, school_ids: e.target.checked ? null : [] })} /> Totes les escoles</label>
              {!allSchools && (
                <div className="checks">
                  {schools.map((s) => (
                    <label key={s.id} className="inline"><input type="checkbox" checked={v.school_ids!.includes(s.id)}
                      onChange={(e) => setV({ ...v, school_ids: e.target.checked ? [...v.school_ids!, s.id] : v.school_ids!.filter((x) => x !== s.id) })} /> {s.name}</label>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
        {!isNew && <label className="inline full"><input type="checkbox" checked={!!v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> Usuari actiu (si el desactives, no podrà entrar a res)</label>}
        <ErrorMsg error={error} />
        <div className="form-actions full"><span style={{ flex: 1 }} /><button type="button" onClick={onClose}>Cancel·lar</button><button className="primary" disabled={busy}>{busy ? 'Desant…' : 'Desar'}</button></div>
      </form>
    </Modal>
  )
}
