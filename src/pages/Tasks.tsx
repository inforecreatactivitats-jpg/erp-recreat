import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDate, toISO } from '../lib/constants'
import { useProfiles, useSchools, downloadCSV } from '../lib/hooks'
import { Empty, ErrorMsg, Modal } from '../components/ui'

interface Task {
  id: string; title: string; description: string | null; category: string | null; assigned_to: string | null; created_by: string | null
  school_id: string | null; due_date: string | null; status: string; done_at: string | null; hours: number | null
}
const CATS: Record<string, string> = {
  visita: 'Visita a monitor', programacio: 'Programació', families: 'Famílies', escola: 'Escola / AFA', monitors: 'Gestió de monitors',
  substitucio: 'Substitució', material: 'Material', administracio: 'Administració', altres: 'Altres',
}

export default function Tasks() {
  const { profile, can } = useAuth()
  const staff = useProfiles()
  const schools = useSchools()
  const [rows, setRows] = useState<Task[]>([])
  const [error, setError] = useState<string | null>(null)
  const [who, setWho] = useState<string>('meves')
  const [view, setView] = useState<'obertes' | 'fetes'>('obertes')
  const [editing, setEditing] = useState<Partial<Task> | null>(null)
  const [quick, setQuick] = useState('')
  const [month, setMonth] = useState(toISO(new Date()).slice(0, 7))
  const all = can('tasques')
  const name = (id: string | null) => staff.find((s) => s.id === id)?.full_name ?? (id === profile?.id ? profile?.full_name : '') ?? ''

  const load = () => supabase.from('tasks').select('*').order('due_date', { nullsFirst: false }).order('created_at').then(({ data, error }) => {
    if (error) setError(error.message)
    setRows((data ?? []) as Task[])
  })
  useEffect(() => { load() }, [])

  const visible = useMemo(() => rows.filter((t) =>
    (who === 'totes' || (who === 'meves' ? t.assigned_to === profile?.id : t.assigned_to === who)) &&
    (view === 'obertes' ? t.status !== 'feta' : t.status === 'feta' && (t.done_at ?? '').startsWith(month))
  ).sort((a, b) => view === 'fetes' ? (b.done_at ?? '').localeCompare(a.done_at ?? '') : 0), [rows, who, view, month, profile])

  const today = toISO(new Date())
  const addQuick = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quick.trim()) return
    const { error } = await supabase.from('tasks').insert({ title: quick.trim(), assigned_to: who !== 'meves' && who !== 'totes' ? who : profile?.id, due_date: today })
    if (error) setError(error.message); else { setQuick(''); load() }
  }
  const toggle = async (t: Task) => {
    const done = t.status !== 'feta'
    await supabase.from('tasks').update({ status: done ? 'feta' : 'pendent', done_at: done ? today : null }).eq('id', t.id)
    load()
  }
  const hours = visible.reduce((n, t) => n + Number(t.hours ?? 0), 0)

  return (
    <div>
      <div className="page-head">
        <h1>Tasques de coordinació</h1>
        <button className="primary" onClick={() => setEditing({ assigned_to: profile?.id, due_date: today, status: 'pendent', category: 'altres' })}>+ Nova tasca</button>
      </div>
      <div className="toolbar">
        <div className="tabs">
          <button className={view === 'obertes' ? 'on' : ''} onClick={() => setView('obertes')}>Per fer</button>
          <button className={view === 'fetes' ? 'on' : ''} onClick={() => setView('fetes')}>Fetes</button>
        </div>
        <select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 'auto' }}>
          <option value="meves">Les meves</option>
          {all && <option value="totes">Tot l'equip</option>}
          {all && staff.filter((s) => s.id !== profile?.id).map((s) => <option key={s.id} value={s.id}>{s.full_name || s.email}</option>)}
        </select>
        {view === 'fetes' && <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 'auto' }} />}
        {view === 'fetes' && <span className="muted">{visible.length} tasques · {hours.toFixed(1)} h</span>}
        {view === 'fetes' && visible.length > 0 && <button className="small" onClick={() => downloadCSV(`tasques_${month}.csv`,
          [['Data', 'Persona', 'Categoria', 'Tasca', 'Escola', 'Hores', 'Descripció'],
            ...visible.map((t) => [t.done_at, name(t.assigned_to), CATS[t.category ?? ''] ?? t.category, t.title, schools.find((s) => s.id === t.school_id)?.name, t.hours, t.description])])}>Exportar CSV</button>}
      </div>
      {view === 'obertes' && (
        <form onSubmit={addQuick} className="quick-add">
          <input placeholder="Afegeix una tasca per avui i prem Enter…" value={quick} onChange={(e) => setQuick(e.target.value)} />
        </form>
      )}
      <ErrorMsg error={error} />
      {visible.length === 0 ? <Empty>{view === 'obertes' ? 'Cap tasca pendent.' : 'Cap tasca feta aquest mes.'}</Empty> : (
        <ul className="list tasks">
          {visible.map((t) => {
            const late = t.status !== 'feta' && t.due_date && t.due_date < today
            return (
              <li key={t.id} className="list-item">
                <input type="checkbox" checked={t.status === 'feta'} onChange={() => toggle(t)} />
                <div className="grow clickable" onClick={() => setEditing(t)}>
                  <strong className={t.status === 'feta' ? 'done' : ''}>{t.title}</strong>
                  <div className="muted">
                    {[CATS[t.category ?? ''], schools.find((s) => s.id === t.school_id)?.name, who !== 'meves' && name(t.assigned_to),
                      t.hours ? `${t.hours} h` : null].filter(Boolean).join(' · ')}
                  </div>
                </div>
                {t.status === 'en_curs' && <span className="tag warn">En curs</span>}
                {t.status === 'feta' ? <span className="muted">{t.done_at && fmtDate(t.done_at)}</span> :
                  t.due_date && <span className={'tag ' + (late ? 'bad' : t.due_date === today ? 'warn' : '')}>{t.due_date === today ? 'Avui' : fmtDate(t.due_date)}</span>}
              </li>
            )
          })}
        </ul>
      )}
      {editing && <TaskForm value={editing} staff={staff} schools={schools} canAssign={can('tasques', 'write')}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

function TaskForm({ value, staff, schools, canAssign, onClose, onSaved }: {
  value: Partial<Task>; staff: { id: string; full_name: string | null; email: string }[]; schools: { id: string; name: string }[]
  canAssign: boolean; onClose: () => void; onSaved: () => void
}) {
  const [v, setV] = useState<Partial<Task>>(value)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof Task, x: unknown) => setV((o) => ({ ...o, [k]: x }))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = {
      title: v.title, description: v.description || null, category: v.category || null, assigned_to: v.assigned_to || null,
      school_id: v.school_id || null, due_date: v.due_date || null, status: v.status, hours: v.hours === undefined || (v.hours as unknown) === '' ? null : v.hours,
      done_at: v.status === 'feta' ? v.done_at || toISO(new Date()) : null,
    }
    const res = v.id ? await supabase.from('tasks').update(payload).eq('id', v.id) : await supabase.from('tasks').insert(payload)
    if (res.error) setError(res.error.message); else onSaved()
  }
  const remove = async () => {
    if (!confirm('Esborrar la tasca?')) return
    const { error } = await supabase.from('tasks').delete().eq('id', v.id!)
    if (error) setError(error.message); else onSaved()
  }
  return (
    <Modal title={v.id ? 'Editar tasca' : 'Nova tasca'} onClose={onClose}>
      <form onSubmit={save} className="form-grid">
        <label className="full"><span>Tasca *</span><input required value={v.title ?? ''} onChange={(e) => set('title', e.target.value)} /></label>
        <label><span>Categoria</span>
          <select value={v.category ?? ''} onChange={(e) => set('category', e.target.value)}>
            {Object.entries(CATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        <label><span>Escola</span>
          <select value={v.school_id ?? ''} onChange={(e) => set('school_id', e.target.value)}>
            <option value="">—</option>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        {canAssign && <label><span>Assignada a</span>
          <select value={v.assigned_to ?? ''} onChange={(e) => set('assigned_to', e.target.value)}>
            <option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name || s.email}</option>)}
          </select></label>}
        <label><span>Data límit</span><input type="date" value={v.due_date ?? ''} onChange={(e) => set('due_date', e.target.value)} /></label>
        <label><span>Estat</span>
          <select value={v.status} onChange={(e) => set('status', e.target.value)}>
            <option value="pendent">Pendent</option><option value="en_curs">En curs</option><option value="feta">Feta</option>
          </select></label>
        <label><span>Hores dedicades</span><input type="number" step="0.25" value={v.hours ?? ''} onChange={(e) => set('hours', e.target.value)} /></label>
        {v.status === 'feta' && <label><span>Feta el</span><input type="date" value={v.done_at ?? ''} onChange={(e) => set('done_at', e.target.value)} /></label>}
        <label className="full"><span>Descripció / què s'ha fet</span><textarea rows={3} value={v.description ?? ''} onChange={(e) => set('description', e.target.value)} /></label>
        <ErrorMsg error={error} />
        <div className="form-actions full">
          {v.id && <button type="button" className="danger" onClick={remove}>Esborrar</button>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onClose}>Cancel·lar</button>
          <button className="primary">Desar</button>
        </div>
      </form>
    </Modal>
  )
}
